import { randomBytes } from "node:crypto"
import { estimateRoadKm } from "@/lib/geo"
import { lalamoveConfig, lalamoveRequest, type LalamoveConfig } from "@/lib/delivery/lalamove/client"
import { mapLalamoveStatus, myrToSen } from "@/lib/delivery/lalamove/mapper"
import type { DeliveryProvider, RiderInfo, Stop } from "@/lib/delivery/types"
import { DeliveryError } from "@/lib/delivery/types"

const SERVICE_TYPE = "MOTORCYCLE"
const toStop = (s: Stop) => ({
  coordinates: { lat: s.latitude.toFixed(6), lng: s.longitude.toFixed(6) },
  address: s.address,
})

type QuotationRes = {
  data: {
    quotationId: string
    expiresAt: string
    priceBreakdown: { total: string; currency: string }
    distance: { value: string; unit: string }
    stops: { stopId: string }[]
  }
}
type OrderRes = {
  data: { orderId: string; status: string; shareLink?: string; driverId?: string }
}
type DriverRes = { data: { driverId: string; name: string; phone: string; plateNumber: string; photo?: string } }

function liveAdapter(cfg: LalamoveConfig): DeliveryProvider {
  return {
    type: "LALAMOVE",
    label: "Lalamove",
    isLive: true,
    async quote(pickup, dropoff) {
      const res = await lalamoveRequest<QuotationRes>(cfg, "POST", "/v3/quotations", {
        data: { serviceType: SERVICE_TYPE, language: "en_MY", stops: [toStop(pickup), toStop(dropoff)] },
      })
      const q = res.data
      const meters = q.distance.unit === "km" ? Number(q.distance.value) * 1000 : Number(q.distance.value)
      return {
        quotationId: q.quotationId,
        feeSen: myrToSen(q.priceBreakdown.total),
        distanceMeters: Math.round(meters),
        etaPickupMinutes: 12, // Lalamove does not return a pickup ETA in quotations; typical motorcycle match time
        expiresAt: new Date(q.expiresAt),
        meta: { stopIds: q.stops.map((s) => s.stopId) },
      }
    },
    async placeOrder({ quote, pickup, dropoff, orderNumber, remarks }) {
      const stopIds = (quote.meta.stopIds as string[] | undefined) ?? []
      if (!quote.quotationId || stopIds.length < 2) throw new DeliveryError("Quote is missing Lalamove stop IDs. Please re-quote.")
      const res = await lalamoveRequest<OrderRes>(cfg, "POST", "/v3/orders", {
        data: {
          quotationId: quote.quotationId,
          sender: { stopId: stopIds[0], name: pickup.name, phone: pickup.phone },
          recipients: [{ stopId: stopIds[1], name: dropoff.name, phone: dropoff.phone, remarks: remarks || `Order ${orderNumber}` }],
          isPODEnabled: false,
          metadata: { orderNumber },
        },
      })
      return {
        externalOrderId: res.data.orderId,
        status: mapLalamoveStatus(res.data.status) ?? "ASSIGNING_DRIVER",
        shareLink: res.data.shareLink,
        raw: res.data,
      }
    },
    async getOrder(id) {
      const res = await lalamoveRequest<OrderRes>(cfg, "GET", `/v3/orders/${encodeURIComponent(id)}`)
      return {
        status: mapLalamoveStatus(res.data.status) ?? "ASSIGNING_DRIVER",
        driverId: res.data.driverId || null,
        shareLink: res.data.shareLink,
      }
    },
    async getDriver(orderId, driverId) {
      const res = await lalamoveRequest<DriverRes>(
        cfg,
        "GET",
        `/v3/orders/${encodeURIComponent(orderId)}/drivers/${encodeURIComponent(driverId)}`,
      )
      return {
        riderId: res.data.driverId,
        riderName: res.data.name,
        riderPhone: res.data.phone,
        vehiclePlate: res.data.plateNumber,
        riderPhotoUrl: res.data.photo || null,
      }
    },
    async cancel(id) {
      await lalamoveRequest(cfg, "DELETE", `/v3/orders/${encodeURIComponent(id)}`)
    },
  }
}

/**
 * Local stand-in used when no Lalamove credentials are configured. It behaves
 * like the API (quotation expiry, stop IDs, driver lookup) and is driven by
 * signed webhooks posted to /api/webhooks/lalamove from the merchant screen.
 */
export const SIMULATOR_SECRET = "lalamove-simulator-secret"

const SIM_DRIVERS: RiderInfo[] = [
  { riderId: "SIMDRV1", riderName: "Muhammad Hafiz (Lalamove)", riderPhone: "+60172345678", vehiclePlate: "WVT 6612" },
  { riderId: "SIMDRV2", riderName: "Tan Kok Wai (Lalamove)", riderPhone: "+60134567890", vehiclePlate: "BPK 1903" },
]

function simulatorAdapter(): DeliveryProvider {
  return {
    type: "LALAMOVE",
    label: "Lalamove (simulator)",
    isLive: false,
    async quote(pickup, dropoff) {
      const km = estimateRoadKm(pickup, dropoff)
      // Roughly Lalamove MY motorcycle pricing: base RM5 for 5 km, then ~RM0.80/km
      const feeSen = Math.ceil((500 + Math.max(0, km - 5) * 80) / 10) * 10
      return {
        quotationId: `SIMQ${randomBytes(6).toString("hex")}`,
        feeSen,
        distanceMeters: Math.round(km * 1000),
        etaPickupMinutes: 12,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        meta: { stopIds: ["SIMSTOP1", "SIMSTOP2"] },
      }
    },
    async placeOrder({ quote }) {
      if (!quote.quotationId) throw new DeliveryError("Missing quotation")
      const id = `SIM${Date.now()}${randomBytes(2).toString("hex")}`
      return { externalOrderId: id, status: "ASSIGNING_DRIVER", shareLink: null }
    },
    async getDriver(_orderId, driverId) {
      return SIM_DRIVERS.find((d) => d.riderId === driverId) ?? SIM_DRIVERS[0]
    },
    async cancel() {},
  }
}

export function lalamoveProvider(): DeliveryProvider {
  const cfg = lalamoveConfig()
  return cfg ? liveAdapter(cfg) : simulatorAdapter()
}

export function lalamoveWebhookSecret(): string {
  return lalamoveConfig()?.secret ?? SIMULATOR_SECRET
}

export const SIMULATOR_DRIVER_IDS = SIM_DRIVERS.map((d) => d.riderId!)
