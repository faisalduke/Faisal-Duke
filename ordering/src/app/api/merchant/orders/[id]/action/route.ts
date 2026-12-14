import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle, HttpError } from "@/lib/api"
import { db } from "@/lib/db"
import { cancelDispatch } from "@/lib/delivery"
import { transitionOrder, transitionOrderTx } from "@/lib/orders/service"
import { getMerchantOrder } from "@/lib/orders/queries"

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), prepMinutes: z.number().int().min(5).max(120), startPreparing: z.boolean().default(true) }),
  z.object({ action: z.literal("reject"), reason: z.string().trim().min(3, "Give a reason").max(200) }),
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("ready") }),
  z.object({ action: z.literal("cancel"), reason: z.string().trim().min(3, "Give a reason").max(200) }),
])

export const POST = merchantHandle(async (req: Request, ctx: RouteContext<"/api/merchant/orders/[id]/action">) => {
  const { id } = await ctx.params
  const body = schema.parse(await req.json())
  const order = await db.order.findUnique({ where: { id } })
  if (!order) throw new HttpError(404, "Order not found")
  // A paid order that is rejected or cancelled is refunded (sandbox: marked REFUNDED).
  const refund = order.paymentStatus === "PAID" ? ({ paymentStatus: "REFUNDED" } as const) : {}

  switch (body.action) {
    case "accept":
      await db.$transaction(async (tx) => {
        await transitionOrderTx(tx, id, "CONFIRMED", {
          actor: "merchant",
          data: { prepMinutes: body.prepMinutes, estimatedReadyAt: new Date(Date.now() + body.prepMinutes * 60000) },
          payload: { prepMinutes: body.prepMinutes },
        })
        if (body.startPreparing) await transitionOrderTx(tx, id, "PREPARING", { actor: "merchant" })
      })
      break
    case "reject":
      await transitionOrder(id, "REJECTED", { actor: "merchant", data: { rejectReason: body.reason, ...refund }, payload: { reason: body.reason } })
      break
    case "start":
      await transitionOrder(id, "PREPARING", { actor: "merchant" })
      break
    case "ready":
      await transitionOrder(id, "READY_FOR_PICKUP", { actor: "merchant" })
      break
    case "cancel": {
      const active = await db.deliveryDispatch.findFirst({ where: { orderId: id, isActive: true } })
      if (active) await cancelDispatch(active.id, `Order cancelled: ${body.reason}`)
      await transitionOrder(id, "CANCELLED", { actor: "merchant", data: { cancelReason: body.reason, ...refund }, payload: { reason: body.reason } })
      break
    }
  }
  return NextResponse.json(await getMerchantOrder(id))
})
