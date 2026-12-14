import type { DeliveryProviderType, DispatchStatus, Order, ShopSettings } from "@prisma/client"
import { db } from "@/lib/db"
import { HttpError } from "@/lib/api"
import { formatAddress } from "@/lib/address"
import { getShopSettings } from "@/lib/menu"
import { DISPATCHABLE } from "@/lib/orders/state-machine"
import { updateDispatch } from "@/lib/orders/service"
import { publish } from "@/lib/realtime/bus"
import { inhouseProvider } from "@/lib/delivery/inhouse"
import { lalamoveProvider } from "@/lib/delivery/lalamove/adapter"
import type { DeliveryProvider, RiderInfo, Stop } from "@/lib/delivery/types"

export function getProvider(type: DeliveryProviderType): DeliveryProvider {
  return type === "LALAMOVE" ? lalamoveProvider() : inhouseProvider
}

function pickupStop(shop: ShopSettings): Stop {
  return {
    latitude: shop.latitude,
    longitude: shop.longitude,
    address: formatAddress(shop).join(", "),
    name: shop.name,
    phone: shop.phone,
  }
}

function dropoffStop(order: Order): Stop {
  if (order.latitude == null || order.longitude == null) throw new HttpError(422, "Order has no coordinates")
  return {
    latitude: order.latitude,
    longitude: order.longitude,
    address: formatAddress(order).join(", "),
    name: order.customerName,
    phone: order.customerPhone,
  }
}

async function loadDispatchableOrder(orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId } })
  if (!order) throw new HttpError(404, "Order not found")
  if (!DISPATCHABLE.includes(order.status)) {
    throw new HttpError(409, "Accept the order before finding a rider.")
  }
  const active = await db.deliveryDispatch.findFirst({ where: { orderId, isActive: true } })
  if (active) throw new HttpError(409, "A rider has already been dispatched for this order.")
  return order
}

/** Gets instant quotes from every provider (failures are returned per provider). */
export async function quoteAll(orderId: string) {
  const order = await loadDispatchableOrder(orderId)
  const shop = await getShopSettings()
  const pickup = pickupStop(shop)
  const dropoff = dropoffStop(order)

  // Old unconfirmed quotes are dropped.
  await db.deliveryDispatch.deleteMany({ where: { orderId, status: "QUOTED" } })

  const types: DeliveryProviderType[] = ["INHOUSE", "LALAMOVE"]
  return Promise.all(
    types.map(async (type) => {
      const provider = getProvider(type)
      try {
        const q = await provider.quote(pickup, dropoff)
        const dispatch = await db.deliveryDispatch.create({
          data: {
            orderId,
            provider: type,
            status: "QUOTED",
            isActive: false,
            quotationId: q.quotationId,
            quoteExpiresAt: q.expiresAt,
            quotedFeeSen: q.feeSen,
            distanceMeters: q.distanceMeters,
            etaPickupMinutes: q.etaPickupMinutes,
            raw: { meta: q.meta ?? {} } as object,
          },
        })
        return { provider: type, label: provider.label, isLive: provider.isLive, ok: true as const, dispatch }
      } catch (e) {
        return { provider: type, label: provider.label, isLive: provider.isLive, ok: false as const, error: (e as Error).message }
      }
    }),
  )
}

export type ConfirmOptions = { riderId?: string; simulate?: boolean }

/** Books the quoted provider. In-house: assign a rider now, or auto-simulate the trip. */
export async function confirmDispatch(dispatchId: string, opts: ConfirmOptions = {}) {
  const quote = await db.deliveryDispatch.findUnique({ where: { id: dispatchId }, include: { order: true } })
  if (!quote || quote.status !== "QUOTED") throw new HttpError(404, "Quote not found. Please get a new quote.")
  await loadDispatchableOrder(quote.orderId)
  if (quote.quoteExpiresAt && quote.quoteExpiresAt < new Date()) {
    await db.deliveryDispatch.update({ where: { id: quote.id }, data: { status: "EXPIRED" } })
    throw new HttpError(409, "This quote has expired. Please get a new quote.")
  }

  const shop = await getShopSettings()
  const provider = getProvider(quote.provider)

  let rider: RiderInfo | null = null
  if (quote.provider === "INHOUSE" && !opts.simulate) {
    const r = opts.riderId
      ? await db.inHouseRider.findFirst({ where: { id: opts.riderId, isActive: true } })
      : await db.inHouseRider.findFirst({ where: { isActive: true } })
    if (!r) throw new HttpError(422, "No in-house rider available. Add one or use auto-simulate.")
    rider = { riderId: r.id, riderName: r.name, riderPhone: r.phone, vehiclePlate: r.vehiclePlate }
  }

  const meta = ((quote.raw as { meta?: Record<string, unknown> } | null)?.meta ?? {}) as Record<string, unknown>
  const placed = await provider.placeOrder({
    quote: { quotationId: quote.quotationId, meta },
    pickup: pickupStop(shop),
    dropoff: dropoffStop(quote.order),
    orderNumber: quote.order.orderNumber,
    remarks: quote.order.deliveryNotes,
  })

  // Discard the other provider's quote and activate this one.
  await db.deliveryDispatch.deleteMany({ where: { orderId: quote.orderId, status: "QUOTED", id: { not: quote.id } } })
  await db.deliveryDispatch.update({
    where: { id: quote.id },
    data: {
      isActive: true,
      externalOrderId: placed.externalOrderId,
      shareLink: placed.shareLink ?? null,
      raw: { meta, placed: (placed.raw ?? null) as object | null, simulate: !!opts.simulate } as object,
    },
  })

  let dispatch = await updateDispatch(quote.id, placed.status, { actor: "merchant" })
  if (rider) {
    dispatch = await updateDispatch(quote.id, "DRIVER_ASSIGNED", { actor: "inhouse", data: rider })
  }
  if (quote.provider === "INHOUSE" && opts.simulate) scheduleInhouseSimulation(quote.id)
  return dispatch
}

export async function cancelDispatch(dispatchId: string, reason = "Cancelled by shop") {
  const d = await db.deliveryDispatch.findUnique({ where: { id: dispatchId } })
  if (!d || !d.isActive) throw new HttpError(404, "No active dispatch")
  if (d.status === "PICKED_UP" || d.status === "COMPLETED") {
    throw new HttpError(409, "The rider has already picked up this order.")
  }
  if (d.externalOrderId) await getProvider(d.provider).cancel(d.externalOrderId)
  return updateDispatch(d.id, "CANCELLED", { actor: "merchant", data: { cancelReason: reason } })
}

/** Merchant manually advances an in-house delivery (picked up / delivered). */
export async function advanceInhouse(dispatchId: string, to: DispatchStatus, riderId?: string) {
  const d = await db.deliveryDispatch.findUnique({ where: { id: dispatchId } })
  if (!d || d.provider !== "INHOUSE" || !d.isActive) throw new HttpError(404, "No active in-house dispatch")
  let data: RiderInfo | undefined
  if (to === "DRIVER_ASSIGNED") {
    const r = riderId
      ? await db.inHouseRider.findUnique({ where: { id: riderId } })
      : await db.inHouseRider.findFirst({ where: { isActive: true } })
    if (!r) throw new HttpError(422, "Rider not found")
    data = { riderId: r.id, riderName: r.name, riderPhone: r.phone, vehiclePlate: r.vehiclePlate }
  }
  return updateDispatch(d.id, to, { actor: "inhouse", data })
}

// ───── In-house auto simulation (in-process timers; for local testing) ─────
const SIM_STEPS: [DispatchStatus, number][] = [
  ["DRIVER_ASSIGNED", 4],
  ["PICKED_UP", 12],
  ["COMPLETED", 24],
]

function scheduleInhouseSimulation(dispatchId: string) {
  const speed = Number(process.env.SIMULATION_SPEED || "1") || 1
  for (const [status, seconds] of SIM_STEPS) {
    setTimeout(async () => {
      try {
        const d = await db.deliveryDispatch.findUnique({ where: { id: dispatchId } })
        if (!d || !d.isActive) return
        await advanceInhouse(dispatchId, status)
      } catch (e) {
        console.warn(`[inhouse-sim] ${dispatchId} -> ${status} skipped: ${(e as Error).message}`)
      }
    }, (seconds * 1000) / speed)
  }
}

/** Notifies boards that rider info changed without a status change. */
export async function touchDispatch(orderId: string, orderNumber: string) {
  await publish(db, { type: "dispatch.updated", orderId, orderNumber })
}
