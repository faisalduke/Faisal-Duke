import { NextResponse } from "next/server"
import { merchantHandle, HttpError } from "@/lib/api"
import { getMerchantOrder } from "@/lib/orders/queries"

export const GET = merchantHandle(async (_req: Request, ctx: RouteContext<"/api/merchant/orders/[id]">) => {
  const order = await getMerchantOrder((await ctx.params).id)
  if (!order) throw new HttpError(404, "Order not found")
  return NextResponse.json(order)
})
