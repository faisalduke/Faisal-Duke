import { NextResponse } from "next/server"
import { handle } from "@/lib/api"
import { checkoutSchema, createOrder } from "@/lib/orders/create"

export const POST = handle(async (req: Request) => {
  const input = checkoutSchema.parse(await req.json())
  const { order, next } = await createOrder(input)
  const trackUrl = `/orders/${order.orderNumber}?t=${order.trackingToken}`
  return NextResponse.json(
    {
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
      redirectUrl: next.kind === "redirect" ? next.url : trackUrl,
    },
    { status: 201 },
  )
})
