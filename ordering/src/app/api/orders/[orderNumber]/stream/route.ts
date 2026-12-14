import { handle, HttpError } from "@/lib/api"
import { findOrderForCustomer } from "@/lib/orders/queries"
import { sseResponse } from "@/lib/realtime/bus"

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/orders/[orderNumber]/stream">) => {
  const { orderNumber } = await ctx.params
  const order = await findOrderForCustomer(orderNumber, { token: new URL(req.url).searchParams.get("t") })
  if (!order) throw new HttpError(404, "Order not found")
  return sseResponse(req, (e) => e.orderId === order.id)
})
