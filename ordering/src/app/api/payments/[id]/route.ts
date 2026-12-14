import { NextResponse } from "next/server"
import { handle, HttpError } from "@/lib/api"
import { db } from "@/lib/db"

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/payments/[id]">) => {
  const { id } = await ctx.params
  const p = await db.payment.findUnique({ where: { id }, include: { order: true } })
  if (!p) throw new HttpError(404, "Payment not found")
  const shop = await db.shopSettings.findUnique({ where: { id: 1 }, select: { name: true } })
  return NextResponse.json({
    id: p.id,
    method: p.method,
    status: p.status,
    amountSen: p.amountSen,
    merchantName: shop?.name ?? "Merchant",
    orderNumber: p.order.orderNumber,
    returnUrl: `/orders/${p.order.orderNumber}?t=${p.order.trackingToken}`,
  })
})
