const RULES: [RegExp, string][] = [
  [/teh|kopi/i, "☕"],
  [/milo|sirap|limau/i, "🥤"],
  [/kelapa/i, "🥥"],
  [/cendol|abc|ais batu/i, "🍧"],
  [/pisang/i, "🍌"],
  [/kuih/i, "🍡"],
  [/roti|murtabak/i, "🫓"],
  [/laksa|mee|kuey teow/i, "🍜"],
  [/ayam goreng/i, "🍗"],
  [/sotong/i, "🦑"],
  [/rendang/i, "🥘"],
  [/nasi/i, "🍛"],
]
export function foodEmoji(name: string) {
  return RULES.find(([re]) => re.test(name))?.[1] ?? "🍽️"
}
