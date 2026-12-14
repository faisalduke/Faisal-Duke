import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle } from "@/lib/api"
import { advanceInhouse } from "@/lib/delivery"

const schema = z.object({ to: z.enum(["DRIVER_ASSIGNED", "PICKED_UP", "COMPLETED"]), riderId: z.string().optional() })

/** In-house riders: shop marks pickup / delivery. */
export const POST = merchantHandle(async (req: Request, ctx: RouteContext<"/api/merchant/dispatch/[id]/advance">) => {
  const { id } = await ctx.params
  const { to, riderId } = schema.parse(await req.json())
  return NextResponse.json(await advanceInhouse(id, to, riderId))
})
