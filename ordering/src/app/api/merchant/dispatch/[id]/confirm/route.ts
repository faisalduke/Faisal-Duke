import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle } from "@/lib/api"
import { confirmDispatch } from "@/lib/delivery"

const schema = z.object({ riderId: z.string().optional(), simulate: z.boolean().optional() })

export const POST = merchantHandle(async (req: Request, ctx: RouteContext<"/api/merchant/dispatch/[id]/confirm">) => {
  const { id } = await ctx.params
  const opts = schema.parse(await req.json().catch(() => ({})))
  return NextResponse.json(await confirmDispatch(id, opts))
})
