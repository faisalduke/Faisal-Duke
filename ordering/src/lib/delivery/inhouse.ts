import { randomBytes } from "node:crypto"
import { estimateRoadKm } from "@/lib/geo"
import { getShopSettings } from "@/lib/menu"
import { quoteDelivery } from "@/lib/pricing"
import type { DeliveryProvider } from "@/lib/delivery/types"

/**
 * In-house / mock riders. Quote = the shop's own distance-based fee (used as
 * rider payout). Riders are assigned by the merchant (or auto-simulated).
 */
export const inhouseProvider: DeliveryProvider = {
  type: "INHOUSE",
  label: "In-house rider",
  isLive: false,
  async quote(pickup, dropoff) {
    const km = estimateRoadKm(pickup, dropoff)
    const s = await getShopSettings()
    const q = quoteDelivery({ ...s, freeDeliveryMinSen: null, deliveryRadiusKm: Number.POSITIVE_INFINITY }, km)
    return {
      feeSen: q.deliverable ? q.feeSen : 0,
      distanceMeters: Math.round(km * 1000),
      etaPickupMinutes: 8,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    }
  },
  async placeOrder() {
    return { externalOrderId: `INH${Date.now()}${randomBytes(2).toString("hex")}`, status: "ASSIGNING_DRIVER" }
  },
  async cancel() {},
}
