import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle, HttpError } from "@/lib/api"
import { db } from "@/lib/db"
import { lalamoveProvider, SIMULATOR_DRIVER_IDS, SIMULATOR_SECRET } from "@/lib/delivery/lalamove/adapter"
import { signRequest } from "@/lib/delivery/lalamove/signature"
import { WEBHOOK_PATH } from "@/lib/delivery/lalamove/webhook"

const schema = z.object({ status: z.enum(["ASSIGNING_DRIVER", "ON_GOING", "PICKED_UP", "COMPLETED", "CANCELED", "REJECTED", "EXPIRED"]) })

/**
 * Lalamove simulator only: builds a signed webhook exactly like Lalamove would
 * and POSTs it to our real webhook endpoint, exercising the full handler.
 */
export const POST = merchantHandle(async (req: Request, ctx: RouteContext<"/api/merchant/dispatch/[id]/simulate-webhook">) => {
  if (lalamoveProvider().isLive) throw new HttpError(400, "Live Lalamove is configured; webhooks come from Lalamove.")
  const { id } = await ctx.params
  const { status } = schema.parse(await req.json())
  const d = await db.deliveryDispatch.findUnique({ where: { id } })
  if (!d || d.provider !== "LALAMOVE" || !d.externalOrderId) throw new HttpError(404, "No Lalamove dispatch")

  const driverId = d.riderId ?? SIMULATOR_DRIVER_IDS[Math.floor(Math.random() * SIMULATOR_DRIVER_IDS.length)]
  const data = {
    order: {
      orderId: d.externalOrderId,
      status,
      ...(status !== "ASSIGNING_DRIVER" ? { driverId } : {}),
      shareLink: `https://share.sandbox.lalamove.com/?MY${d.externalOrderId}`,
    },
    updatedAt: new Date().toISOString(),
  }
  const timestamp = Math.floor(Date.now() / 1000)
  const body = {
    apiKey: "simulator",
    timestamp,
    signature: signRequest(SIMULATOR_SECRET, String(timestamp), "POST", WEBHOOK_PATH, JSON.stringify(data)),
    eventId: randomUUID(),
    eventType: "ORDER_STATUS_CHANGED",
    eventVersion: "v3",
    data,
  }
  const origin = new URL(req.url).origin
  const res = await fetch(origin + WEBHOOK_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  })
  return NextResponse.json({ webhookStatus: res.status, response: await res.json().catch(() => null) })
})
