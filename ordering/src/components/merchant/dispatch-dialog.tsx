"use client"

import { useEffect, useState } from "react"
import { Bike, Clock, Loader2, MapPin, RefreshCw, Truck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api } from "@/lib/client/api"
import { formatRM } from "@/lib/money"
import type { MerchantOrderDTO } from "@/lib/orders/queries"
import { cn } from "@/lib/utils"

type QuoteDispatch = {
  id: string
  quotedFeeSen: number
  distanceMeters: number | null
  etaPickupMinutes: number | null
  quoteExpiresAt: string | null
}
type QuoteRes = {
  quotes: (
    | { provider: "INHOUSE" | "LALAMOVE"; label: string; isLive: boolean; ok: true; dispatch: QuoteDispatch }
    | { provider: "INHOUSE" | "LALAMOVE"; label: string; isLive: boolean; ok: false; error: string }
  )[]
}
type Rider = { id: string; name: string; vehiclePlate: string }

const AUTO = "__auto__"

export function DispatchDialog({
  order,
  open,
  onOpenChange,
  defaultProvider,
  onDone,
}: {
  order: MerchantOrderDTO | null
  open: boolean
  onOpenChange: (o: boolean) => void
  defaultProvider: "INHOUSE" | "LALAMOVE"
  onDone: () => void
}) {
  const [quotes, setQuotes] = useState<QuoteRes["quotes"] | null>(null)
  const [loading, setLoading] = useState(false)
  const [choice, setChoice] = useState<"INHOUSE" | "LALAMOVE">(defaultProvider)
  const [riders, setRiders] = useState<Rider[]>([])
  const [riderId, setRiderId] = useState<string>("")
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  async function fetchQuotes() {
    if (!order) return
    setLoading(true)
    setQuotes(null)
    try {
      const res = await api<QuoteRes>(`/api/merchant/orders/${order.id}/quote`, { method: "POST" })
      setQuotes(res.quotes)
      const preferred = res.quotes.find((q) => q.provider === defaultProvider && q.ok) ?? res.quotes.find((q) => q.ok)
      if (preferred) setChoice(preferred.provider)
    } catch (e) {
      toast.error((e as Error).message)
      onOpenChange(false)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch; state is set after the request resolves
    fetchQuotes()
    api<{ riders: Rider[] }>("/api/merchant/riders").then((r) => {
      setRiders(r.riders)
      setRiderId(r.riders[0]?.id ?? AUTO)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order?.id])

  useEffect(() => {
    if (!open) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [open])

  const selected = quotes?.find((q) => q.provider === choice)
  const expiresIn =
    selected?.ok && selected.dispatch.quoteExpiresAt ? Math.max(0, Math.floor((new Date(selected.dispatch.quoteExpiresAt).getTime() - now) / 1000)) : null

  async function confirm() {
    if (!selected?.ok) return
    setBusy(true)
    try {
      await api(`/api/merchant/dispatch/${selected.dispatch.id}/confirm`, {
        method: "POST",
        json: choice === "INHOUSE" ? (riderId === AUTO ? { simulate: true } : { riderId }) : {},
      })
      toast.success(choice === "LALAMOVE" ? "Lalamove booked. Finding a rider." : riderId === AUTO ? "Simulated rider dispatched" : "Rider assigned")
      onOpenChange(false)
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Find delivery rider</DialogTitle>
          <DialogDescription>
            {order?.orderNumber} · {order?.address.area}, {order?.address.postcode} · customer paid {order ? formatRM(order.deliveryFeeSen) : ""} delivery
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="animate-spin" /> Getting instant quotes…
          </div>
        )}

        {quotes && (
          <div className="grid gap-3">
            {quotes.map((q) => (
              <button
                key={q.provider}
                disabled={!q.ok}
                onClick={() => setChoice(q.provider)}
                className={cn(
                  "rounded-xl border p-4 text-left transition-colors disabled:opacity-60",
                  choice === q.provider && q.ok ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold">
                    {q.provider === "LALAMOVE" ? <Truck className="size-4" /> : <Bike className="size-4" />}
                    {q.label}
                    {q.provider === "LALAMOVE" && !q.isLive && (
                      <span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] font-bold text-foreground uppercase">sim</span>
                    )}
                  </span>
                  {q.ok && <span className="text-lg font-bold tabular-nums">{formatRM(q.dispatch.quotedFeeSen)}</span>}
                </div>
                {q.ok ? (
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5" /> {((q.dispatch.distanceMeters ?? 0) / 1000).toFixed(1)} km
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="size-3.5" /> pickup in ~{q.dispatch.etaPickupMinutes} min
                    </span>
                    {order && (
                      <span>
                        margin {formatRM(order.deliveryFeeSen - q.dispatch.quotedFeeSen)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-destructive">{q.error}</p>
                )}
              </button>
            ))}

            {choice === "INHOUSE" && selected?.ok && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Assign rider</p>
                <Select value={riderId} onValueChange={setRiderId}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {riders.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name} · {r.vehiclePlate}
                      </SelectItem>
                    ))}
                    <SelectItem value={AUTO}>Auto-simulate full trip (testing)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {choice === "LALAMOVE" && expiresIn !== null && (
              <p className={cn("text-sm", expiresIn < 60 ? "text-destructive" : "text-muted-foreground")}>
                Quote valid for {Math.floor(expiresIn / 60)}:{String(expiresIn % 60).padStart(2, "0")}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={fetchQuotes} disabled={loading || busy}>
            <RefreshCw /> Re-quote
          </Button>
          <Button onClick={confirm} disabled={!selected?.ok || busy || loading || expiresIn === 0}>
            {busy && <Loader2 className="animate-spin" />}
            Confirm dispatch{selected?.ok ? ` · ${formatRM(selected.dispatch.quotedFeeSen)}` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
