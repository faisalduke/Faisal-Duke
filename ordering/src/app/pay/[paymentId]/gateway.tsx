"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Landmark, Loader2, Lock } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/client/api"
import { formatRM } from "@/lib/money"
import { FPX_BANKS, PAYMENT_METHOD_LABEL } from "@/lib/payments/types"
import { cn } from "@/lib/utils"

type PaymentInfo = {
  id: string
  method: "FPX" | "DUITNOW_QR" | "TNG_EWALLET" | "GRABPAY" | "COD"
  status: string
  amountSen: number
  merchantName: string
  orderNumber: string
  returnUrl: string
}

const BRAND: Record<string, { bg: string; fg: string }> = {
  FPX: { bg: "#1d3a6b", fg: "#fff" },
  DUITNOW_QR: { bg: "#ed2b7a", fg: "#fff" },
  TNG_EWALLET: { bg: "#005abb", fg: "#fff" },
  GRABPAY: { bg: "#00b14f", fg: "#fff" },
}

export function Gateway({ paymentId }: { paymentId: string }) {
  const router = useRouter()
  const [info, setInfo] = useState<PaymentInfo | null>(null)
  const [bank, setBank] = useState<string | null>(null)
  const [step, setStep] = useState<"choose" | "approve">("choose")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<PaymentInfo>(`/api/payments/${paymentId}`)
      .then((p) => {
        if (p.status !== "PENDING") router.replace(p.returnUrl)
        else {
          setInfo(p)
          if (p.method !== "FPX") setStep("approve")
        }
      })
      .catch((e) => toast.error(e.message))
  }, [paymentId, router])

  async function finish(outcome: "success" | "fail") {
    setBusy(true)
    try {
      const res = await api<{ returnUrl: string }>(`/api/payments/${paymentId}/simulate`, {
        method: "POST",
        json: { outcome, bankCode: bank ?? undefined },
      })
      router.replace(res.returnUrl)
    } catch (e) {
      toast.error((e as Error).message)
      setBusy(false)
    }
  }

  if (!info) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin text-muted-foreground" />
      </div>
    )
  }

  const brand = BRAND[info.method]
  return (
    <div className="flex flex-1 items-start justify-center bg-muted/60 px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="px-5 py-4" style={{ background: brand.bg, color: brand.fg }}>
          <p className="text-xs font-semibold tracking-widest uppercase opacity-80">Sandbox · test payment</p>
          <p className="text-lg font-bold">{PAYMENT_METHOD_LABEL[info.method]}</p>
        </div>
        <div className="space-y-1 border-b px-5 py-4">
          <p className="text-sm text-muted-foreground">Pay to {info.merchantName}</p>
          <p className="text-3xl font-bold tabular-nums">{formatRM(info.amountSen)}</p>
          <p className="text-sm text-muted-foreground">Order {info.orderNumber}</p>
        </div>

        <div className="space-y-4 p-5">
          {info.method === "FPX" && step === "choose" && (
            <>
              <p className="text-sm font-semibold">Select your bank</p>
              <div className="grid grid-cols-2 gap-2">
                {FPX_BANKS.map(([code, name]) => (
                  <button
                    key={code}
                    onClick={() => setBank(code)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border p-3 text-left text-sm",
                      bank === code ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
                    )}
                  >
                    <Landmark className="size-4 shrink-0" /> {name}
                  </button>
                ))}
              </div>
              <Button className="w-full" disabled={!bank} onClick={() => setStep("approve")}>
                Proceed to bank
              </Button>
            </>
          )}

          {info.method === "FPX" && step === "approve" && (
            <div className="space-y-2 rounded-lg bg-muted p-4 text-sm">
              <p className="font-semibold">{FPX_BANKS.find(([c]) => c === bank)?.[1]} (simulated)</p>
              <p className="text-muted-foreground">You are now on your bank&apos;s page. Approve the payment of {formatRM(info.amountSen)} to {info.merchantName}?</p>
            </div>
          )}

          {info.method === "DUITNOW_QR" && (
            <div className="flex flex-col items-center gap-3">
              <FakeQr seed={info.id} />
              <p className="text-center text-sm text-muted-foreground">Scan with any Malaysian banking or e-wallet app. In sandbox, tap below to simulate the scan.</p>
            </div>
          )}

          {(info.method === "TNG_EWALLET" || info.method === "GRABPAY") && (
            <div className="rounded-lg bg-muted p-4 text-sm">
              <p className="font-semibold">Approve in your {PAYMENT_METHOD_LABEL[info.method]} app</p>
              <p className="text-muted-foreground">In production the customer is redirected to the e-wallet app. Here you can approve or decline directly.</p>
            </div>
          )}

          {step === "approve" && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" disabled={busy} onClick={() => finish("fail")}>
                Decline
              </Button>
              <Button disabled={busy} onClick={() => finish("success")} style={{ background: brand.bg, color: brand.fg }}>
                {busy && <Loader2 className="animate-spin" />}
                {info.method === "DUITNOW_QR" ? "Simulate scan & pay" : "Approve"}
              </Button>
            </div>
          )}
          <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <Lock className="size-3" /> Simulated gateway. No real money is charged.
          </p>
        </div>
      </div>
    </div>
  )
}

/** Decorative QR-like grid (not a real DuitNow payload). */
function FakeQr({ seed }: { seed: string }) {
  const n = 25
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const cells: boolean[] = []
  for (let i = 0; i < n * n; i++) {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    cells.push((h >>> 0) % 2 === 0)
  }
  const finder = (x: number, y: number) =>
    [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => {
      const dx = x - fx
      const dy = y - fy
      if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return null
      return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)
    })
  const inFinder = (x: number, y: number) =>
    [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x - fx >= -1 && y - fy >= -1 && x - fx <= 7 && y - fy <= 7)
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} className="size-52 rounded-lg border bg-white p-1" role="img" aria-label="DuitNow QR (sandbox)">
      {cells.map((on, i) => {
        const x = i % n
        const y = Math.floor(i / n)
        const fill = inFinder(x, y) ? finder(x, y) : on
        return fill ? <rect key={i} x={x} y={y} width={1.02} height={1.02} fill="#111" /> : null
      })}
    </svg>
  )
}
