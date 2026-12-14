import { db } from "@/lib/db"
import { updateDispatch } from "@/lib/orders/service"
import { lalamoveProvider, lalamoveWebhookSecret } from "@/lib/delivery/lalamove/adapter"
import { mapLalamoveStatus } from "@/lib/delivery/lalamove/mapper"
import { verifyWebhookSignature } from "@/lib/delivery/lalamove/signature"
import type { RiderInfo } from "@/lib/delivery/types"

export const WEBHOOK_PATH = "/api/webhooks/lalamove"

export type LalamoveWebhookBody = {
  apiKey?: string
  timestamp?: number | string
  signature?: string
  eventId?: string
  eventType?: string // ORDER_STATUS_CHANGED | DRIVER_ASSIGNED | ORDER_AMOUNT_CHANGED | ...
  eventVersion?: string
  data?: {
    order?: { orderId?: string; status?: string; driverId?: string; shareLink?: string }
    driver?: { driverId?: string; name?: string; phone?: string; plateNumber?: string; photo?: string }
    updatedAt?: string
  }
}

export type WebhookResult = { ok: boolean; status: number; message: string }

export async function handleLalamoveWebhook(body: LalamoveWebhookBody): Promise<WebhookResult> {
  // Lalamove sends an empty test POST when the webhook URL is registered.
  const orderId = body.data?.order?.orderId
  if (!orderId) return { ok: true, status: 200, message: "ignored: no order" }

  const dispatch = await db.deliveryDispatch.findUnique({ where: { externalOrderId: orderId } })
  if (!dispatch) return { ok: true, status: 200, message: "ignored: unknown order" }

  const provider = lalamoveProvider()
  const signatureOk = verifyWebhookSignature(lalamoveWebhookSecret(), WEBHOOK_PATH, body)

  let status = body.data?.order?.status
  let driverId = body.data?.order?.driverId || body.data?.driver?.driverId || null
  let shareLink = body.data?.order?.shareLink || null

  if (!signatureOk) {
    // Never trust an unsigned payload. Live: re-sync from the API. Simulator: reject.
    if (!provider.isLive || !provider.getOrder) return { ok: false, status: 401, message: "invalid signature" }
    const remote = await provider.getOrder(orderId)
    status = remote.status === "DRIVER_ASSIGNED" ? "ON_GOING" : remote.status
    driverId = remote.driverId ?? null
    shareLink = remote.shareLink ?? null
  }

  const mapped = status ? mapLalamoveStatus(status) : null
  const next = mapped ?? dispatch.status

  let rider: RiderInfo | null = null
  if (driverId && (next === "DRIVER_ASSIGNED" || next === "PICKED_UP") && driverId !== dispatch.riderId) {
    const d = body.data?.driver
    rider =
      signatureOk && d?.name && d.phone && d.plateNumber
        ? { riderId: driverId, riderName: d.name, riderPhone: d.phone, vehiclePlate: d.plateNumber, riderPhotoUrl: d.photo ?? null }
        : ((await provider.getDriver?.(orderId, driverId)) ?? null)
  }

  try {
    await updateDispatch(dispatch.id, next, {
      actor: "lalamove",
      externalId: body.eventId ? `lalamove:${body.eventId}` : undefined,
      payload: { eventType: body.eventType ?? null, status: status ?? null, verified: signatureOk },
      data: { ...(rider ?? {}), ...(shareLink ? { shareLink } : {}) },
    })
  } catch (e) {
    // Out-of-order / stale events are acknowledged so Lalamove stops retrying.
    return { ok: true, status: 200, message: `ignored: ${(e as Error).message}` }
  }
  return { ok: true, status: 200, message: `dispatch ${next}` }
}
