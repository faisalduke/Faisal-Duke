/**
 * Malaysian mobile numbers.
 *  - 01X-XXXXXXX  (7 digits after prefix)  e.g. 012-3456789
 *  - 011-XXXXXXXX (8 digits after 011)     e.g. 011-23456789
 * Stored in E.164: +60123456789
 */
const MOBILE_RE = /^(?:\+?60|0)(1[02-46-9]\d{7}|11\d{8})$/

export function normalizeMyPhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "")
  const m = MOBILE_RE.exec(digits)
  return m ? `+60${m[1]}` : null
}

export function isValidMyPhone(input: string): boolean {
  return normalizeMyPhone(input) !== null
}

/** +60123456789 -> 012-345 6789 */
export function formatMyPhone(e164: string): string {
  const local = e164.startsWith("+60") ? "0" + e164.slice(3) : e164
  if (local.startsWith("011") && local.length === 11) {
    return `${local.slice(0, 3)}-${local.slice(3, 7)} ${local.slice(7)}`
  }
  return `${local.slice(0, 3)}-${local.slice(3, 6)} ${local.slice(6)}`
}

/** wa.me / tel: friendly digits without "+" */
export function phoneDigits(e164: string): string {
  return e164.replace(/^\+/, "")
}
