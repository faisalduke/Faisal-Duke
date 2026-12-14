import { db } from "@/lib/db"

export type LatLng = { latitude: number; longitude: number }

export interface Geocoder {
  geocode(input: { postcode: string; addressLine1?: string; city?: string }): Promise<
    (LatLng & { area: string; city: string; state: string }) | null
  >
}

/** Default geocoder: postcode centroid lookup from the seeded Postcode table. */
export const postcodeGeocoder: Geocoder = {
  async geocode({ postcode }) {
    const row = await db.postcode.findUnique({ where: { postcode } })
    return row
      ? { latitude: row.latitude, longitude: row.longitude, area: row.area, city: row.city, state: row.state }
      : null
  },
}

export const geocoder: Geocoder = postcodeGeocoder

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.latitude - a.latitude)
  const dLng = toRad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Straight-line distance is multiplied by this to estimate road distance. */
export const ROAD_FACTOR = 1.3

export function estimateRoadKm(a: LatLng, b: LatLng): number {
  return Math.round(haversineKm(a, b) * ROAD_FACTOR * 10) / 10
}
