import type { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { normalizeMyPhone } from "@/lib/phone"
import { boardColumn, trackerStep } from "@/lib/orders/state-machine"

const orderInclude = {
  items: true,
  dispatches: { orderBy: { createdAt: "desc" } },
} satisfies Prisma.OrderInclude

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>

/** Order lookup for the customer tracking page: tracking token, or order number + phone. */
export async function findOrderForCustomer(orderNumber: string, auth: { token?: string | null; phone?: string | null }) {
  const order = await db.order.findUnique({ where: { orderNumber }, include: orderInclude })
  if (!order) return null
  if (auth.token && auth.token === order.trackingToken) return order
  const phone = auth.phone ? normalizeMyPhone(auth.phone) : null
  if (phone && phone === order.customerPhone) return order
  return null
}

function activeDispatch(o: OrderWithRelations) {
  return o.dispatches.find((d) => d.isActive) ?? null
}

export function toCustomerDTO(o: OrderWithRelations) {
  const d = activeDispatch(o)
  const showRider = d && ["DRIVER_ASSIGNED", "PICKED_UP", "COMPLETED"].includes(d.status) && d.riderName
  return {
    orderNumber: o.orderNumber,
    trackingToken: o.trackingToken,
    status: o.status,
    step: trackerStep(o.status, d?.status),
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    address: {
      addressLine1: o.addressLine1,
      addressLine2: o.addressLine2,
      area: o.area,
      postcode: o.postcode,
      city: o.city,
      state: o.state,
      deliveryNotes: o.deliveryNotes,
    },
    distanceKm: o.distanceKm,
    items: o.items.map((i) => ({
      id: i.id,
      name: i.nameSnapshot,
      quantity: i.quantity,
      unitPriceSen: i.unitPriceSen,
      lineTotalSen: i.lineTotalSen,
      options: i.options as { group: string; name: string; priceDeltaSen: number }[],
      remarks: i.remarks,
    })),
    subtotalSen: o.subtotalSen,
    packagingFeeSen: o.packagingFeeSen,
    sstSen: o.sstSen,
    sstRateBps: o.sstRateBps,
    deliveryFeeSen: o.deliveryFeeSen,
    totalSen: o.totalSen,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    prepMinutes: o.prepMinutes,
    estimatedReadyAt: o.estimatedReadyAt,
    rejectReason: o.rejectReason,
    cancelReason: o.cancelReason,
    timestamps: {
      createdAt: o.createdAt,
      placedAt: o.placedAt,
      confirmedAt: o.confirmedAt,
      preparingAt: o.preparingAt,
      readyAt: o.readyAt,
      pickedUpAt: o.pickedUpAt,
      deliveredAt: o.deliveredAt,
    },
    delivery: d
      ? {
          status: d.status,
          provider: d.provider,
          shareLink: d.shareLink,
          rider: showRider
            ? { name: d.riderName!, phone: d.riderPhone, vehiclePlate: d.vehiclePlate, photoUrl: d.riderPhotoUrl }
            : null,
        }
      : null,
  }
}
export type CustomerOrderDTO = ReturnType<typeof toCustomerDTO>

// ───── Merchant ─────
export async function listBoardOrders() {
  const startOfDay = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const orders = await db.order.findMany({
    where: {
      OR: [
        { status: { in: ["PLACED", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"] } },
        { status: { in: ["DELIVERED", "REJECTED", "CANCELLED"] }, updatedAt: { gte: startOfDay } },
      ],
    },
    include: orderInclude,
    orderBy: { placedAt: "asc" },
  })
  return orders.map(toMerchantDTO)
}

export function toMerchantDTO(o: OrderWithRelations) {
  const active = activeDispatch(o)
  const quotes = o.dispatches.filter((d) => d.status === "QUOTED")
  const lastFailed = !active ? o.dispatches.find((d) => ["CANCELLED", "REJECTED", "EXPIRED", "FAILED"].includes(d.status)) : null
  return {
    ...toCustomerDTO(o),
    id: o.id,
    column: boardColumn(o.status, !!active),
    updatedAt: o.updatedAt,
    activeDispatch: active,
    quotes,
    lastFailedDispatch: lastFailed ?? null,
  }
}
export type MerchantOrderDTO = ReturnType<typeof toMerchantDTO>

export async function getMerchantOrder(id: string) {
  const o = await db.order.findUnique({ where: { id }, include: orderInclude })
  return o ? toMerchantDTO(o) : null
}
