"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { BellRing, Volume2, VolumeX } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { audioReady, playChime, unlockAudio } from "@/components/merchant/alert-sound"
import { DispatchDialog } from "@/components/merchant/dispatch-dialog"
import { OrderCard } from "@/components/merchant/order-card"
import { api } from "@/lib/client/api"
import { useLive } from "@/lib/client/use-live"
import type { MerchantOrderDTO } from "@/lib/orders/queries"
import { BOARD_COLUMNS, type BoardColumn } from "@/lib/orders/state-machine"
import { cn } from "@/lib/utils"

type Settings = { defaultPrepMinutes: number; deliveryProvider: "INHOUSE" | "LALAMOVE"; name: string }

export function OrderBoard() {
  const router = useRouter()
  const [orders, setOrders] = useState<MerchantOrderDTO[] | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [unseen, setUnseen] = useState<Set<string>>(new Set())
  const [soundOn, setSoundOn] = useState(false)
  const [tab, setTab] = useState<BoardColumn>("NEW")
  const [dispatchFor, setDispatchFor] = useState<MerchantOrderDTO | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const known = useRef<Set<string> | null>(null)
  const titleBase = useRef<string>("")

  const load = useCallback(async () => {
    try {
      const res = await api<{ orders: MerchantOrderDTO[] }>("/api/merchant/orders")
      // New-order detection also works in polling mode.
      if (known.current) {
        const fresh = res.orders.filter((o) => o.column === "NEW" && !known.current!.has(o.id))
        if (fresh.length) {
          setUnseen((s) => new Set([...s, ...fresh.map((o) => o.id)]))
          fresh.forEach((o) => toast.info(`New order ${o.orderNumber} · ${o.customerName}`, { icon: <BellRing className="size-4" /> }))
        }
      }
      known.current = new Set(res.orders.map((o) => o.id))
      setOrders(res.orders)
    } catch (e) {
      if ((e as { status?: number }).status === 401) router.replace("/merchant/login")
    }
  }, [router])

  useEffect(() => {
    load()
    api<Settings>("/api/merchant/settings").then(setSettings)
    titleBase.current = document.title
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [load])

  const mode = useLive("/api/merchant/stream", {
    onEvent: (e) => {
      if (e.type === "dispatch.alert" && e.message) toast.warning(e.message, { duration: 10000 })
      if (e.type === "shop.updated") api<Settings>("/api/merchant/settings").then(setSettings)
      else load()
    },
    onPoll: load,
  })

  // Ring and flash the tab title while there are unacknowledged new orders.
  useEffect(() => {
    if (!unseen.size) {
      document.title = titleBase.current || document.title
      return
    }
    let flip = false
    const ring = () => {
      if (soundOn) playChime()
    }
    ring()
    const chime = setInterval(ring, 8000)
    const flash = setInterval(() => {
      flip = !flip
      document.title = flip ? `🔔 (${unseen.size}) NEW ORDER` : titleBase.current
    }, 1000)
    return () => {
      clearInterval(chime)
      clearInterval(flash)
    }
  }, [unseen, soundOn])

  const acknowledge = (id?: string) =>
    setUnseen((s) => {
      if (!id) return new Set()
      const n = new Set(s)
      n.delete(id)
      return n
    })

  const byColumn = (c: BoardColumn) => (orders ?? []).filter((o) => o.column === c)
  const sorted = (c: BoardColumn) => {
    const list = byColumn(c)
    return c === "COMPLETED" ? [...list].reverse() : list
  }

  return (
    <div className="flex flex-1 flex-col" onPointerDown={() => unseen.size && acknowledge()}>
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2 sm:px-4">
        <h1 className="text-lg font-bold">Live orders</h1>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn("size-2 rounded-full", mode === "live" ? "bg-success" : "bg-warning")} />
          {mode === "live" ? "Live" : mode === "polling" ? "Polling every 5s" : "Connecting"}
        </span>
        {unseen.size > 0 && (
          <span className="animate-pulse rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
            {unseen.size} new
          </span>
        )}
        <Button
          size="sm"
          variant={soundOn ? "outline" : "default"}
          className="ml-auto"
          onClick={(e) => {
            e.stopPropagation()
            if (soundOn) return setSoundOn(false)
            unlockAudio()
            setTimeout(() => {
              setSoundOn(audioReady())
              playChime()
            }, 50)
          }}
        >
          {soundOn ? <Volume2 /> : <VolumeX />} {soundOn ? "Sound on" : "Enable sound alerts"}
        </Button>
      </div>

      {/* Mobile tabs */}
      <div className="flex gap-1 overflow-x-auto border-b bg-card px-2 py-1.5 lg:hidden">
        {BOARD_COLUMNS.map((c) => (
          <button
            key={c.key}
            onClick={() => setTab(c.key)}
            className={cn(
              "shrink-0 rounded-md px-3 py-1.5 text-sm font-medium",
              tab === c.key ? "bg-primary text-primary-foreground" : "hover:bg-accent",
            )}
          >
            {c.label} <span className="opacity-70">({byColumn(c.key).length})</span>
          </button>
        ))}
      </div>

      <div className="grid flex-1 gap-3 p-3 lg:grid-cols-4 lg:p-4">
        {BOARD_COLUMNS.map((c) => (
          <section key={c.key} className={cn("flex min-w-0 flex-col gap-2", tab !== c.key && "hidden lg:flex")} aria-label={c.label}>
            <h2 className="hidden items-center justify-between px-1 text-sm font-semibold text-muted-foreground lg:flex">
              {c.label}
              <span className="rounded-full bg-muted px-2 text-xs">{byColumn(c.key).length}</span>
            </h2>
            {orders === null ? (
              <div className="h-32 animate-pulse rounded-lg bg-muted" />
            ) : byColumn(c.key).length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                {c.key === "NEW" ? "No new orders. Waiting…" : "Empty"}
              </p>
            ) : (
              sorted(c.key).map((o) => (
                <div key={o.id} onPointerDown={() => acknowledge(o.id)}>
                  <OrderCard
                    order={o}
                    now={now}
                    isNew={unseen.has(o.id)}
                    defaultPrepMinutes={settings?.defaultPrepMinutes ?? 20}
                    onChanged={load}
                    onFindRider={setDispatchFor}
                  />
                </div>
              ))
            )}
          </section>
        ))}
      </div>

      <DispatchDialog
        order={dispatchFor}
        open={!!dispatchFor}
        onOpenChange={(o) => !o && setDispatchFor(null)}
        defaultProvider={settings?.deliveryProvider ?? "INHOUSE"}
        onDone={load}
      />
    </div>
  )
}
