import { cookies } from "next/headers"
import { MERCHANT_COOKIE, verifyToken } from "@/lib/auth/session"

export class UnauthorizedError extends Error {
  status = 401
}

/** Full check for Route Handlers / Server Components (proxy.ts only does an optimistic check). */
export async function requireMerchant() {
  const jar = await cookies()
  const session = await verifyToken<{ role: string }>(jar.get(MERCHANT_COOKIE)?.value)
  if (session?.role !== "merchant") throw new UnauthorizedError("Merchant login required")
  return session
}

/** Simple in-memory limiter: max `limit` hits per `windowMs` per key. */
const buckets = new Map<string, number[]>()
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs)
  if (hits.length >= limit) {
    buckets.set(key, hits)
    return false
  }
  hits.push(now)
  buckets.set(key, hits)
  return true
}
