import { NextResponse } from "next/server"
import { z } from "zod"
import { handle, HttpError } from "@/lib/api"
import { retryPayment } from "@/lib/payments"
import { findOrderForCustomer } from "@/lib/orders/queries"

const schema = z.object({ t: z.string(), method: z.enum(["FPX", "DUITNOW_QR", "TNG_EWALLET", "GRABPAY", "COD"]) })

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/orders/[orderNumber]/retry-payment">) => {
  const { orderNumber } = await ctx.params
  const { t, method } = schema.parse(await req.json())
  const order = await findOrderForCustomer(orderNumber, { token: t })
  if (!order) throw new HttpError(404, "Order not found")
  const next = await retryPayment(order.id, method)
  return NextResponse.json({
    redirectUrl: next.kind === "redirect" ? next.url : `/orders/${order.orderNumber}?t=${order.trackingToken}`,
  })
})
