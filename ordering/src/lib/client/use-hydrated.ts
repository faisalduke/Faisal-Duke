"use client"

import { useSyncExternalStore } from "react"

const noop = () => () => {}
/** true after hydration; avoids SSR mismatches for localStorage-backed state. */
export function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false)
}
