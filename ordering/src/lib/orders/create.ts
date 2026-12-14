import { randomInt } from "node:crypto"
import { z } from "zod"
import { Prisma, type PaymentMethod } from "@prisma/client"
import { db } from "@/lib/db"
import { HttpError } from "@/lib/api"
import { addressSchema } from "@/lib/address"
import { estimateRoadKm, geocoder } from "@/lib/geo"
import { getShopSettings } from "@/lib/menu"
import { formatRM } from "@/lib/money"
import { normalizeMyPhone } from "@/lib/phone"
import { computeTotals, quoteDelivery } from "@/lib/pricing"
import { publish } from "@/lib/realtime/bus"
import { providerFor } from "@/lib/payments"
import { verifyPhoneToken } from "@/lib/sms"

export const cartLineSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().min(1).max(50),
  optionIds: z.array(z.string()).max(30).default([]),
  remarks: z.string().trim().max(140).optional(),
})
export type CartLineInput = z.infer<typeof cartLineSchema>

export const checkoutSchema = z.object({
  customerName: z.string().trim().min(2, "Enter your name").max(60),
  phone: z.string().refine((v) => normalizeMyPhone(v) !== null, "Enter a valid Malaysian mobile number, e.g. 012-3456789"),
  phoneToken: z.string().optional(),
  address: addressSchema,
  items: z.array(cartLineSchema).min(1, "Your cart is empty").max(40),
  paymentMethod: z.enum(["FPX", "DUITNOW_QR", "TNG_EWALLET", "GRABPAY", "COD"]),
})
export type CheckoutInput = z.infer<typeof checkoutSchema>

export type ResolvedLine = {
  menuItemId: string
  nameSnapshot: string
  unitPriceSen: number
  quantity: number
  options: { group: string; name: string; priceDeltaSen: number }[]
  remarks: string | null
  lineTotalSen: number
}

/** Validates cart lines against the live menu and prices them server-side. */
export async function resolveCart(lines: CartLineInput[]): Promise<ResolvedLine[]> {
  const ids = [...new Set(lines.map((l) => l.menuItemId))]
  const items = await db.menuItem.findMany({
    where: { id: { in: ids }, isActive: true },
    include: { optionGroups: { include: { options: true } } },
  })
  const byId = new Map(items.map((i) => [i.id, i]))

  return lines.map((line) => {
    const item = byId.get(line.menuItemId)
    if (!item) throw new HttpError(422, "An item in your cart is no longer on the menu.")
    if (!item.isAvailable) throw new HttpError(422, `${item.name} is sold out. Please remove it from your cart.`)

    const chosen = new Set(line.optionIds)
    const options: ResolvedLine["options"] = []
    for (const group of item.optionGroups) {
      const picked = group.options.filter((o) => chosen.has(o.id))
      picked.forEach((o) => chosen.delete(o.id))
      if (picked.length < group.minSelect) throw new HttpError(422, `Please choose ${group.name} for ${item.name}.`)
      if (picked.length > group.maxSelect) throw new HttpError(422, `Too many choices for ${group.name} (${item.name}).`)
      for (const o of picked) {
        if (!o.isAvailable) throw new HttpError(422, `${o.name} is unavailable for ${item.name}.`)
        options.push({ group: group.name, name: o.name, priceDeltaSen: o.priceDeltaSen })
      }
    }
    if (chosen.size > 0) throw new HttpError(422, `Invalid option for ${item.name}.`)

    const unitPriceSen = item.priceSen + options.reduce((s, o) => s + o.priceDeltaSen, 0)
    return {
      menuItemId: item.id,
      nameSnapshot: item.name,
      unitPriceSen,
      quantity: line.quantity,
      options,
      remarks: line.remarks || null,
      lineTotalSen: unitPriceSen * line.quantity,
    }
  })
}

/** Distance + delivery fee for a postcode. */
export async function quoteForPostcode(postcode: string, subtotalSen: number) {
  const shop = await getShopSettings()
  const geo = await geocoder.geocode({ postcode })
  if (!geo) {
    return {
      deliverable: false as const,
      reason: "Sorry, we don't deliver to this postcode yet.",
      geo: null,
      shop,
    }
  }
  const km = estimateRoadKm(shop, geo)
  const q = quoteDelivery(shop, km, subtotalSen)
  return q.deliverable
    ? { ...q, geo, shop }
    : { deliverable: false as const, reason: q.reason, distanceKm: q.distanceKm, geo, shop }
}

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
function orderNumber() {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kuala_Lumpur" }))
  const mmdd = `${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`
  const rand = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")
  return `DK-${mmdd}-${rand}`
}

export async function createOrder(input: CheckoutInput) {
  const phone = normalizeMyPhone(input.phone)!
  if (!(await verifyPhoneToken(input.phoneToken, phone))) {
    throw new HttpError(401, "Please verify your phone number.")
  }

  const shop = await getShopSettings()
  if (!shop.isOpen) throw new HttpError(409, "Sorry, the shop is closed right now.")
  if (!shop.enabledPaymentMethods.includes(input.paymentMethod as PaymentMethod)) {
    throw new HttpError(422, "That payment method is not available.")
  }

  const lines = await resolveCart(input.items)
  const subtotalSen = lines.reduce((s, l) => s + l.lineTotalSen, 0)
  if (subtotalSen < shop.minOrderSen) {
    throw new HttpError(422, `Minimum order is ${formatRM(shop.minOrderSen)} before fees.`)
  }

  const quote = await quoteForPostcode(input.address.postcode, subtotalSen)
  if (!quote.deliverable) throw new HttpError(422, quote.reason)
  const totals = computeTotals(shop, subtotalSen, quote.feeSen)

  const isCod = input.paymentMethod === "COD"
  const a = input.address

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            orderNumber: orderNumber(),
            status: isCod ? "PLACED" : "PENDING_PAYMENT",
            placedAt: isCod ? new Date() : null,
            customerName: input.customerName,
            customerPhone: phone,
            phoneVerifiedAt: new Date(),
            addressLine1: a.addressLine1,
            addressLine2: a.addressLine2 || null,
            area: a.area,
            postcode: a.postcode,
            city: a.city,
            state: a.state,
            deliveryNotes: a.deliveryNotes || null,
            latitude: quote.geo.latitude,
            longitude: quote.geo.longitude,
            distanceKm: quote.distanceKm,
            ...totals,
            paymentMethod: input.paymentMethod,
            paymentStatus: isCod ? "COD_PENDING" : "PENDING",
            items: { create: lines },
          },
        })
        const payment = await tx.payment.create({
          data: {
            orderId: order.id,
            method: input.paymentMethod,
            provider: providerFor(input.paymentMethod).id,
            status: isCod ? "COD_PENDING" : "PENDING",
            amountSen: order.totalSen,
          },
        })
        await tx.orderEvent.create({
          data: { orderId: order.id, type: "STATUS_CHANGED", toStatus: order.status, actor: "customer" },
        })
        if (isCod) {
          await publish(tx, { type: "order.created", orderId: order.id, orderNumber: order.orderNumber, status: "PLACED" })
        }
        const next = await providerFor(input.paymentMethod).initiate(order, payment)
        return { order, next }
      })
    } catch (e) {
      // Retry on the (rare) order number collision only.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue
      throw e
    }
  }
  throw new HttpError(503, "Could not create order. Please try again.")
}
