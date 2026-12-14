import type { DeliveryDispatch, DispatchStatus, Order, OrderStatus, Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { publish } from "@/lib/realtime/bus"
import {
  canTransitionDispatch,
  canTransitionOrder,
  FAILED_DISPATCH,
  STATUS_TIMESTAMP,
  TERMINAL_DISPATCH,
} from "@/lib/orders/state-machine"

export type Actor = "customer" | "merchant" | "system" | "lalamove" | "inhouse"

export class TransitionError extends Error {
  status = 409
  constructor(message: string) {
    super(message)
  }
}

type Tx = Prisma.TransactionClient

async function lockOrder(tx: Tx, orderId: string): Promise<Order> {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.order.findUnique({ where: { id: orderId } })
  if (!order) throw new TransitionError("Order not found")
  return order
}

/** Moves an order to `to` inside an existing transaction. */
export async function transitionOrderTx(
  tx: Tx,
  orderId: string,
  to: OrderStatus,
  opts: { actor: Actor; data?: Prisma.OrderUpdateInput; payload?: Prisma.InputJsonValue; externalId?: string } = {
    actor: "system",
  },
): Promise<Order> {
  const order = await lockOrder(tx, orderId)
  if (order.status === to) return order
  if (!canTransitionOrder(order.status, to)) {
    throw new TransitionError(`Cannot move order from ${order.status} to ${to}`)
  }
  const tsField = STATUS_TIMESTAMP[to]
  const updated = await tx.order.update({
    where: { id: orderId },
    data: { ...opts.data, status: to, ...(tsField ? { [tsField]: new Date() } : {}) },
  })
  await tx.orderEvent.create({
    data: {
      orderId,
      type: "STATUS_CHANGED",
      fromStatus: order.status,
      toStatus: to,
      actor: opts.actor,
      externalId: opts.externalId,
      payload: opts.payload,
    },
  })
  await publish(tx, {
    type: to === "PLACED" ? "order.created" : "order.updated",
    orderId,
    orderNumber: order.orderNumber,
    status: to,
  })
  return updated
}

export async function transitionOrder(
  orderId: string,
  to: OrderStatus,
  opts: Parameters<typeof transitionOrderTx>[3] = { actor: "system" },
) {
  return db.$transaction((tx) => transitionOrderTx(tx, orderId, to, opts))
}

/** Statuses (in order) the order must pass through to reach OUT_FOR_DELIVERY / DELIVERED. */
async function advanceOrderForDispatch(tx: Tx, orderId: string, dispatchStatus: DispatchStatus, actor: Actor) {
  const order = await lockOrder(tx, orderId)
  if (dispatchStatus === "PICKED_UP" || dispatchStatus === "COMPLETED") {
    if (["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"].includes(order.status)) {
      await transitionOrderTx(tx, orderId, "OUT_FOR_DELIVERY", { actor })
    }
  }
  if (dispatchStatus === "COMPLETED") {
    const current = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
    if (current.status === "OUT_FOR_DELIVERY") {
      await transitionOrderTx(tx, orderId, "DELIVERED", {
        actor,
        data: current.paymentStatus === "COD_PENDING" ? { paymentStatus: "COD_COLLECTED" } : undefined,
      })
    }
  }
}

/**
 * Updates a dispatch's status (and rider details), applying side effects on
 * the order. Idempotent when `externalId` (e.g. a webhook event id) is given.
 */
export async function updateDispatch(
  dispatchId: string,
  to: DispatchStatus,
  opts: {
    actor: Actor
    data?: Prisma.DeliveryDispatchUpdateInput
    externalId?: string
    payload?: Prisma.InputJsonValue
  },
): Promise<DeliveryDispatch> {
  return db.$transaction(async (tx) => {
    if (opts.externalId) {
      const seen = await tx.orderEvent.findUnique({ where: { externalId: opts.externalId } })
      if (seen) return tx.deliveryDispatch.findUniqueOrThrow({ where: { id: dispatchId } })
    }
    await tx.$queryRaw`SELECT id FROM "DeliveryDispatch" WHERE id = ${dispatchId} FOR UPDATE`
    const dispatch = await tx.deliveryDispatch.findUnique({ where: { id: dispatchId }, include: { order: true } })
    if (!dispatch) throw new TransitionError("Dispatch not found")
    if (!canTransitionDispatch(dispatch.status, to)) {
      throw new TransitionError(`Cannot move dispatch from ${dispatch.status} to ${to}`)
    }

    const updated = await tx.deliveryDispatch.update({
      where: { id: dispatchId },
      data: { ...opts.data, status: to, isActive: !TERMINAL_DISPATCH.includes(to) || to === "COMPLETED" },
    })

    await tx.orderEvent.create({
      data: {
        orderId: dispatch.orderId,
        type: "DISPATCH_UPDATED",
        fromStatus: dispatch.status,
        toStatus: to,
        actor: opts.actor,
        externalId: opts.externalId,
        payload: opts.payload,
      },
    })

    await advanceOrderForDispatch(tx, dispatch.orderId, to, opts.actor)

    const failed = FAILED_DISPATCH.includes(to) && dispatch.status !== to
    await publish(tx, {
      type: failed ? "dispatch.alert" : "dispatch.updated",
      orderId: dispatch.orderId,
      orderNumber: dispatch.order.orderNumber,
      status: to,
      message: failed ? `Rider dispatch ${to.toLowerCase()} for ${dispatch.order.orderNumber}. Please re-dispatch.` : undefined,
    })
    return updated
  })
}

export async function getActiveDispatch(orderId: string) {
  return db.deliveryDispatch.findFirst({
    where: { orderId, isActive: true },
    orderBy: { createdAt: "desc" },
  })
}
