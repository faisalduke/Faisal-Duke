import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle } from "@/lib/api"
import { cancelDispatch } from "@/lib/delivery"

export const POST = merchantHandle(async (req: Request, ctx: RouteContext<"/api/merchant/dispatch/[id]/cancel">) => {
  const { id } = await ctx.params
  const { reason } = z.object({ reason: z.string().max(200).optional() }).parse(await req.json().catch(() => ({})))
  return NextResponse.json(await cancelDispatch(id, reason))
})
