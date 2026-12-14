import { ceil10 } from "@/lib/money"

export type FeeSettings = {
  sstEnabled: boolean
  sstRateBps: number
  packagingFeeSen: number
  deliveryRadiusKm: number
  baseDeliveryFeeSen: number
  baseDistanceKm: number
  perKmFeeSen: number
  freeDeliveryMinSen: number | null
  minOrderSen: number
}

export type DeliveryQuote =
  | { deliverable: true; distanceKm: number; feeSen: number; isFree: boolean }
  | { deliverable: false; distanceKm: number; reason: string }

/** In-house delivery fee: base covers the first `baseDistanceKm`, then per-km, rounded up to 10 sen. */
export function quoteDelivery(s: FeeSettings, distanceKm: number, subtotalSen = 0): DeliveryQuote {
  if (distanceKm > s.deliveryRadiusKm) {
    return {
      deliverable: false,
      distanceKm,
      reason: `Sorry, this address is ${distanceKm.toFixed(1)} km away. We deliver within ${s.deliveryRadiusKm} km.`,
    }
  }
  if (s.freeDeliveryMinSen != null && subtotalSen >= s.freeDeliveryMinSen) {
    return { deliverable: true, distanceKm, feeSen: 0, isFree: true }
  }
  const extraKm = Math.max(0, distanceKm - s.baseDistanceKm)
  const feeSen = ceil10(s.baseDeliveryFeeSen + extraKm * s.perKmFeeSen)
  return { deliverable: true, distanceKm, feeSen, isFree: false }
}

export type Totals = {
  subtotalSen: number
  packagingFeeSen: number
  sstRateBps: number
  sstSen: number
  deliveryFeeSen: number
  totalSen: number
}

/** SST is charged on food + packaging (not on delivery), rounded to the nearest sen. */
export function computeTotals(s: FeeSettings, subtotalSen: number, deliveryFeeSen: number): Totals {
  const packagingFeeSen = subtotalSen > 0 ? s.packagingFeeSen : 0
  const sstRateBps = s.sstEnabled ? s.sstRateBps : 0
  const sstSen = Math.round(((subtotalSen + packagingFeeSen) * sstRateBps) / 10000)
  return {
    subtotalSen,
    packagingFeeSen,
    sstRateBps,
    sstSen,
    deliveryFeeSen,
    totalSen: subtotalSen + packagingFeeSen + sstSen + deliveryFeeSen,
  }
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`
}
