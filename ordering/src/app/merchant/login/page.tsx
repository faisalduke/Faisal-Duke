"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useEffect, useState } from "react"
import { Delete, Loader2, Store } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/client/api"

function PinPad() {
  const router = useRouter()
  const next = useSearchParams().get("next") || "/merchant"
  const [pin, setPin] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(value: string) {
    setBusy(true)
    setError(null)
    try {
      await api("/api/merchant/login", { method: "POST", json: { pin: value } })
      router.replace(next.startsWith("/merchant") ? next : "/merchant")
      router.refresh()
    } catch (e) {
      setError((e as Error).message)
      setPin("")
      setBusy(false)
    }
  }

  const press = (d: string) => {
    if (busy) return
    setError(null)
    setPin((p) => (p.length < 8 ? p + d : p))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1))
      else if (e.key === "Enter" && pin.length >= 4) submit(pin)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  return (
    <div className="flex flex-1 items-center justify-center bg-muted/50 p-4">
      <div className="w-full max-w-xs rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Store />
          </span>
          <h1 className="text-xl font-bold">Shop login</h1>
          <p className="text-sm text-muted-foreground">Enter the staff PIN</p>
        </div>
        <div className="my-5 flex justify-center gap-2" aria-live="polite" aria-label={`${pin.length} digits entered`}>
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span key={i} className={`size-3.5 rounded-full border-2 ${i < pin.length ? "border-primary bg-primary" : "border-border"}`} />
          ))}
        </div>
        {error && <p className="mb-3 text-center text-sm text-destructive">{error}</p>}
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <Button key={d} variant="outline" className="h-14 text-xl" onClick={() => press(d)}>
              {d}
            </Button>
          ))}
          <Button variant="ghost" className="h-14" aria-label="Delete" onClick={() => setPin((p) => p.slice(0, -1))}>
            <Delete />
          </Button>
          <Button variant="outline" className="h-14 text-xl" onClick={() => press("0")}>
            0
          </Button>
          <Button className="h-14" disabled={pin.length < 4 || busy} onClick={() => submit(pin)}>
            {busy ? <Loader2 className="animate-spin" /> : "OK"}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function MerchantLoginPage() {
  return (
    <Suspense>
      <PinPad />
    </Suspense>
  )
}
