import { NextResponse } from "next/server"
import { merchantHandle } from "@/lib/api"
import { quoteAll } from "@/lib/delivery"

export const POST = merchantHandle(async (_req: Request, ctx: RouteContext<"/api/merchant/orders/[id]/quote">) => {
  const { id } = await ctx.params
  return NextResponse.json({ quotes: await quoteAll(id) })
})
