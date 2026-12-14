"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"

export type CartLine = {
  key: string
  menuItemId: string
  name: string
  quantity: number
  optionIds: string[]
  optionLabels: string[]
  unitPriceSen: number
  remarks?: string
}

type CartState = {
  lines: CartLine[]
  add: (line: Omit<CartLine, "key">) => void
  setQty: (key: string, quantity: number) => void
  remove: (key: string) => void
  clear: () => void
}

const lineKey = (l: Pick<CartLine, "menuItemId" | "optionIds" | "remarks">) =>
  [l.menuItemId, [...l.optionIds].sort().join(","), (l.remarks ?? "").trim().toLowerCase()].join("|")

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (line) =>
        set((s) => {
          const key = lineKey(line)
          const existing = s.lines.find((l) => l.key === key)
          if (existing) {
            return {
              lines: s.lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, l.quantity + line.quantity) } : l)),
            }
          }
          return { lines: [...s.lines, { ...line, key }] }
        }),
      setQty: (key, quantity) =>
        set((s) => ({
          lines: quantity <= 0 ? s.lines.filter((l) => l.key !== key) : s.lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, quantity) } : l)),
        })),
      remove: (key) => set((s) => ({ lines: s.lines.filter((l) => l.key !== key) })),
      clear: () => set({ lines: [] }),
    }),
    { name: "warung-deuk-cart", version: 1 },
  ),
)

export const cartCount = (lines: CartLine[]) => lines.reduce((n, l) => n + l.quantity, 0)
export const cartSubtotal = (lines: CartLine[]) => lines.reduce((n, l) => n + l.unitPriceSen * l.quantity, 0)
