import { NextResponse } from "next/server"
import { z } from "zod"
import { handle, HttpError } from "@/lib/api"
import { completePayment } from "@/lib/payments"

const schema = z.object({ outcome: z.enum(["success", "fail"]), bankCode: z.string().max(20).optional() })

/** Sandbox gateway callback. Disabled in production unless explicitly allowed. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/payments/[id]/simulate">) => {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_SANDBOX_PAYMENTS !== "true") {
    throw new HttpError(403, "Sandbox payments are disabled")
  }
  const { id } = await ctx.params
  const { outcome, bankCode } = schema.parse(await req.json())
  const order = await completePayment(id, outcome, { bankCode })
  return NextResponse.json({
    status: order.status,
    returnUrl: `/orders/${order.orderNumber}?t=${order.trackingToken}`,
  })
})
