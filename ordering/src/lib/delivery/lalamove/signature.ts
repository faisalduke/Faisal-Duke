import { createHmac, timingSafeEqual } from "node:crypto"

/** Lalamove v3 request signature: HMAC-SHA256 over "time\r\nMETHOD\r\npath\r\n\r\nbody", hex encoded. */
export function signRequest(secret: string, timestamp: string, method: string, path: string, body: string) {
  const raw = `${timestamp}\r\n${method.toUpperCase()}\r\n${path}\r\n\r\n${body}`
  return createHmac("sha256", secret).update(raw).digest("hex")
}

export function authorizationHeader(apiKey: string, secret: string, method: string, path: string, body: string) {
  const ts = Date.now().toString()
  return `hmac ${apiKey}:${ts}:${signRequest(secret, ts, method, path, body)}`
}

/**
 * Webhook signature check. The webhook body carries `timestamp` and `signature`;
 * the signature covers the same string format as requests, with the webhook
 * path and the JSON of `data` as body.
 * Confirm this format against the Lalamove Partner Portal before going live.
 * The handler re-fetches the order from the Lalamove API when this check
 * fails, so a forged webhook can never change an order on its own.
 */
export function verifyWebhookSignature(
  secret: string,
  path: string,
  body: { timestamp?: number | string; signature?: string; data?: unknown },
): boolean {
  if (!body.signature || body.timestamp == null) return false
  const expected = signRequest(secret, String(body.timestamp), "POST", path, JSON.stringify(body.data ?? {}))
  const a = Buffer.from(expected)
  const b = Buffer.from(String(body.signature))
  return a.length === b.length && timingSafeEqual(a, b)
}
