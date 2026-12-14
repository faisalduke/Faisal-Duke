import { randomUUID } from "node:crypto"
import { authorizationHeader } from "@/lib/delivery/lalamove/signature"
import { DeliveryError } from "@/lib/delivery/types"

export type LalamoveConfig = { apiKey: string; secret: string; baseUrl: string; market: string }

export function lalamoveConfig(): LalamoveConfig | null {
  const apiKey = process.env.LALAMOVE_API_KEY
  const secret = process.env.LALAMOVE_API_SECRET
  if (!apiKey || !secret) return null
  return {
    apiKey,
    secret,
    baseUrl: process.env.LALAMOVE_BASE_URL || "https://rest.sandbox.lalamove.com",
    market: process.env.LALAMOVE_MARKET || "MY",
  }
}

/** Thin signed HTTP client for Lalamove API v3. */
export async function lalamoveRequest<T>(cfg: LalamoveConfig, method: string, path: string, body?: unknown): Promise<T> {
  const bodyStr = body === undefined ? "" : JSON.stringify(body)
  const res = await fetch(cfg.baseUrl + path, {
    method,
    headers: {
      Authorization: authorizationHeader(cfg.apiKey, cfg.secret, method, path, bodyStr),
      Market: cfg.market,
      "Request-ID": randomUUID(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: bodyStr || undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  })
  const text = await res.text()
  if (!res.ok) {
    let message = `Lalamove ${method} ${path} failed (${res.status})`
    try {
      const j = JSON.parse(text)
      const first = j?.errors?.[0]
      if (first) message += `: ${first.id ?? ""} ${first.message ?? ""}`.trimEnd()
    } catch {
      /* not JSON */
    }
    throw new DeliveryError(message)
  }
  return (text ? JSON.parse(text) : {}) as T
}
