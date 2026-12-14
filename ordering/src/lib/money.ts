/** All money is stored as integer sen (1 RM = 100 sen). */

export function formatRM(sen: number): string {
  const sign = sen < 0 ? "-" : ""
  const abs = Math.abs(Math.round(sen))
  const ringgit = Math.floor(abs / 100).toLocaleString("en-MY")
  const cents = String(abs % 100).padStart(2, "0")
  return `${sign}RM ${ringgit}.${cents}`
}

/** "12.50" | "12.5" | "12" -> 1250. Returns null when not a valid amount. */
export function parseRM(input: string): number | null {
  const s = input.trim().replace(/^RM\s*/i, "")
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const [r, c = ""] = s.split(".")
  return Number(r) * 100 + Number(c.padEnd(2, "0"))
}

/** Round up to the nearest 10 sen. */
export function ceil10(sen: number): number {
  return Math.ceil(sen / 10) * 10
}
