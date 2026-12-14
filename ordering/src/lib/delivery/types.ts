import type { DeliveryProviderType, DispatchStatus } from "@prisma/client"

export type Stop = {
  latitude: number
  longitude: number
  address: string
  name: string
  phone: string // E.164
}

export type QuoteResult = {
  quotationId?: string
  feeSen: number
  distanceMeters: number
  etaPickupMinutes: number
  expiresAt: Date
  /** provider-specific data needed to place the order (e.g. Lalamove stopIds) */
  meta?: Record<string, unknown>
}

export type RiderInfo = {
  riderId?: string
  riderName: string
  riderPhone: string
  vehiclePlate: string
  riderPhotoUrl?: string | null
}

export type PlaceOrderResult = {
  externalOrderId: string
  status: DispatchStatus
  shareLink?: string | null
  rider?: RiderInfo | null
  raw?: unknown
}

export type RemoteOrderState = {
  status: DispatchStatus
  driverId?: string | null
  shareLink?: string | null
}

export interface DeliveryProvider {
  readonly type: DeliveryProviderType
  readonly label: string
  /** false when running against a local simulator */
  readonly isLive: boolean
  quote(pickup: Stop, dropoff: Stop): Promise<QuoteResult>
  placeOrder(input: {
    quote: { quotationId: string | null; meta: Record<string, unknown> }
    pickup: Stop
    dropoff: Stop
    orderNumber: string
    remarks?: string | null
  }): Promise<PlaceOrderResult>
  getOrder?(externalOrderId: string): Promise<RemoteOrderState>
  getDriver?(externalOrderId: string, driverId: string): Promise<RiderInfo | null>
  cancel(externalOrderId: string): Promise<void>
}

export class DeliveryError extends Error {
  status = 502
}
