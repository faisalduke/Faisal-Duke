import { NextResponse } from "next/server"
import { handle, HttpError } from "@/lib/api"
import { findOrderForCustomer, toCustomerDTO } from "@/lib/orders/queries"

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/orders/[orderNumber]">) => {
  const { orderNumber } = await ctx.params
  const url = new URL(req.url)
  const order = await findOrderForCustomer(orderNumber, {
    token: url.searchParams.get("t"),
    phone: url.searchParams.get("phone"),
  })
  if (!order) throw new HttpError(404, "Order not found. Check the order number and phone number.")
  return NextResponse.json(toCustomerDTO(order), { headers: { "Cache-Control": "no-store" } })
})
