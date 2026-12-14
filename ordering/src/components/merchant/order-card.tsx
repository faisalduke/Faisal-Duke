"use client"

import { useState } from "react"
import { Bike, Check, ChefHat, Loader2, MapPin, MoreHorizontal, Phone, Truck, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { formatAddress } from "@/lib/address"
import { api } from "@/lib/client/api"
import { formatRM } from "@/lib/money"
import type { MerchantOrderDTO } from "@/lib/orders/queries"
import { DISPATCH_STATUS_LABEL, ORDER_STATUS_LABEL } from "@/lib/orders/state-machine"
import { PAYMENT_METHOD_LABEL } from "@/lib/payments/types"
import { formatMyPhone } from "@/lib/phone"
import { cn } from "@/lib/utils"

const PREP_CHOICES = [10, 15, 20, 30, 45]
const REJECT_REASONS = ["Item sold out", "Kitchen too busy", "Closing soon", "Address outside delivery area"]

function ago(from: string | Date | null, now: number) {
  if (!from) return ""
  const s = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
}

export function OrderCard({
  order,
  now,
  isNew,
  defaultPrepMinutes,
  onChanged,
  onFindRider,
}: {
  order: MerchantOrderDTO
  now: number
  isNew: boolean
  defaultPrepMinutes: number
  onChanged: () => void
  onFindRider: (o: MerchantOrderDTO) => void
}) {
  const [prep, setPrep] = useState(defaultPrepMinutes)
  const [busy, setBusy] = useState<string | null>(null)
  const [reasonFor, setReasonFor] = useState<"reject" | "cancel" | null>(null)
  const [reason, setReason] = useState("")
  const [details, setDetails] = useState(false)
  const d = order.activeDispatch

  async function act(key: string, url: string, json: unknown, success?: string) {
    setBusy(key)
    try {
      await api(url, { method: "POST", json })
      if (success) toast.success(success)
      onChanged()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  const action = (key: string, body: Record<string, unknown>, success?: string) =>
    act(key, `/api/merchant/orders/${order.id}/action`, body, success)

  const itemCount = order.items.reduce((n, i) => n + i.quantity, 0)
  const overdue = order.estimatedReadyAt && ["CONFIRMED", "PREPARING"].includes(order.status) && new Date(order.estimatedReadyAt).getTime() < now
  const canDispatch = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"].includes(order.status) && !d

  return (
    <article
      className={cn(
        "rounded-lg border bg-card text-sm shadow-xs",
        isNew && "animate-pulse border-primary ring-2 ring-primary",
        order.column === "COMPLETED" && "opacity-75",
      )}
    >
      <button className="w-full p-3 text-left" onClick={() => setDetails(true)}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-bold">{order.orderNumber}</span>
          <span className={cn("text-xs tabular-nums", overdue ? "font-bold text-destructive" : "text-muted-foreground")}>
            {ago(order.timestamps.placedAt ?? order.timestamps.createdAt, now)} ago
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">
            {order.customerName} · {order.address.area}
          </span>
          <span className="shrink-0">{order.distanceKm.toFixed(1)} km</span>
        </div>
        <ul className="mt-2 space-y-0.5">
          {order.items.slice(0, 4).map((i) => (
            <li key={i.id} className="truncate">
              <span className="font-semibold">{i.quantity}×</span> {i.name}
              {i.options.length > 0 && <span className="text-muted-foreground"> · {i.options.map((o) => o.name).join(", ")}</span>}
              {i.remarks && <span className="text-primary"> · “{i.remarks}”</span>}
            </li>
          ))}
          {order.items.length > 4 && <li className="text-muted-foreground">+{order.items.length - 4} more…</li>}
        </ul>
        <div className="mt-2 flex items-center justify-between">
          <span className="font-semibold tabular-nums">
            {formatRM(order.totalSen)} <span className="font-normal text-muted-foreground">· {itemCount} items</span>
          </span>
          <span
            className={cn(
              "rounded px-1.5 py-0.5 text-[11px] font-semibold",
              order.paymentMethod === "COD" ? "bg-warning/25" : "bg-success/15 text-success",
            )}
          >
            {order.paymentMethod === "COD" ? "COD" : order.paymentStatus === "REFUNDED" ? "REFUNDED" : "PAID"}
          </span>
        </div>
      </button>

      {d && (
        <div className="mx-3 mb-3 rounded-md bg-muted p-2 text-xs">
          <div className="flex items-center justify-between font-semibold">
            <span className="flex items-center gap-1">
              {d.provider === "LALAMOVE" ? <Truck className="size-3.5" /> : <Bike className="size-3.5" />}
              {d.provider === "LALAMOVE" ? "Lalamove" : "In-house"} · {DISPATCH_STATUS_LABEL[d.status]}
            </span>
            <span className="tabular-nums">{formatRM(d.quotedFeeSen)}</span>
          </div>
          {d.riderName ? (
            <p className="mt-1">
              {d.riderName} · <span className="font-mono">{d.vehiclePlate}</span> ·{" "}
              {d.riderPhone && (
                <a className="underline" href={`tel:${d.riderPhone}`}>
                  {formatMyPhone(d.riderPhone)}
                </a>
              )}
            </p>
          ) : (
            <p className="mt-1 flex items-center gap-1 text-muted-foreground">
              <Loader2 className="size-3 animate-spin" /> Waiting for a rider to accept…
            </p>
          )}
          <DispatchControls dispatch={d} busy={busy} act={act} />
        </div>
      )}
      {!d && order.lastFailedDispatch && order.column !== "COMPLETED" && (
        <p className="mx-3 mb-3 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          Last rider booking {DISPATCH_STATUS_LABEL[order.lastFailedDispatch.status].toLowerCase()}. Please find a rider again.
        </p>
      )}

      {order.column !== "COMPLETED" && (
        <div className="flex flex-wrap items-center gap-1.5 border-t p-2">
          {order.status === "PLACED" && (
            <>
              <select
                value={prep}
                onChange={(e) => setPrep(Number(e.target.value))}
                className="h-8 rounded-md border bg-background px-1.5 text-xs"
                aria-label="Preparation time"
              >
                {[...new Set([...PREP_CHOICES, defaultPrepMinutes])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
              <Button size="sm" className="flex-1" disabled={!!busy} onClick={() => action("accept", { action: "accept", prepMinutes: prep }, "Order accepted")}>
                {busy === "accept" ? <Loader2 className="animate-spin" /> : <Check />} Accept
              </Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setReasonFor("reject")}>
                <X /> Reject
              </Button>
            </>
          )}
          {order.status === "CONFIRMED" && (
            <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => action("start", { action: "start" })}>
              <ChefHat /> Start preparing
            </Button>
          )}
          {["CONFIRMED", "PREPARING"].includes(order.status) && (
            <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => action("ready", { action: "ready" }, "Marked ready for pickup")}>
              {busy === "ready" ? <Loader2 className="animate-spin" /> : <Check />} Ready for pickup
            </Button>
          )}
          {canDispatch && (
            <Button size="sm" disabled={!!busy} onClick={() => onFindRider(order)}>
              <Bike /> Find Delivery Rider
            </Button>
          )}
          {order.status !== "PLACED" && order.status !== "OUT_FOR_DELIVERY" && (
            <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label="Cancel order" title="Cancel order" onClick={() => setReasonFor("cancel")}>
              <MoreHorizontal />
            </Button>
          )}
        </div>
      )}

      {order.column === "COMPLETED" && (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
          {ORDER_STATUS_LABEL[order.status]}
          {(order.rejectReason || order.cancelReason) && ` · ${order.rejectReason || order.cancelReason}`}
        </p>
      )}

      <Dialog open={!!reasonFor} onOpenChange={(o) => !o && setReasonFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{reasonFor === "reject" ? "Reject" : "Cancel"} order {order.orderNumber}?</DialogTitle>
            <DialogDescription>
              The customer will see this reason.{order.paymentStatus === "PAID" && " The payment will be refunded."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {REJECT_REASONS.map((r) => (
              <Button key={r} size="sm" variant={reason === r ? "default" : "outline"} onClick={() => setReason(r)}>
                {r}
              </Button>
            ))}
          </div>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or type a reason" maxLength={200} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReasonFor(null)}>
              Back
            </Button>
            <Button
              variant="destructive"
              disabled={reason.trim().length < 3 || !!busy}
              onClick={async () => {
                await action(reasonFor!, { action: reasonFor, reason }, reasonFor === "reject" ? "Order rejected" : "Order cancelled")
                setReasonFor(null)
                setReason("")
              }}
            >
              {reasonFor === "reject" ? "Reject order" : "Cancel order"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={details} onOpenChange={setDetails}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-mono">{order.orderNumber}</DialogTitle>
            <DialogDescription>
              {ORDER_STATUS_LABEL[order.status]} · {PAYMENT_METHOD_LABEL[order.paymentMethod]} ({order.paymentStatus.replace("_", " ").toLowerCase()})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="rounded-md bg-muted p-3">
              <p className="font-semibold">{order.customerName}</p>
              <a className="flex items-center gap-1 text-primary" href={`tel:${order.customerPhone}`}>
                <Phone className="size-3.5" /> {formatMyPhone(order.customerPhone)}
              </a>
              <p className="mt-1 flex gap-1 text-muted-foreground">
                <MapPin className="mt-0.5 size-3.5 shrink-0" /> {formatAddress(order.address).join(", ")}
              </p>
              {order.address.deliveryNotes && <p className="mt-1 italic">Rider note: {order.address.deliveryNotes}</p>}
            </div>
            <ul className="divide-y">
              {order.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-2">
                  <span>
                    <span className="font-semibold">{i.quantity}×</span> {i.name}
                    {i.options.map((o) => (
                      <span key={o.group + o.name} className="block text-xs text-muted-foreground">
                        {o.group}: {o.name}
                      </span>
                    ))}
                    {i.remarks && <span className="block text-xs font-medium text-primary">Remarks: {i.remarks}</span>}
                  </span>
                  <span className="tabular-nums">{formatRM(i.lineTotalSen)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t pt-2">
              {(
                [
                  ["Subtotal", order.subtotalSen],
                  ["Packaging", order.packagingFeeSen],
                  ["SST", order.sstSen],
                  ["Delivery (charged)", order.deliveryFeeSen],
                ] as const
              ).map(([l, v]) => (
                <div key={l} className="flex justify-between">
                  <dt className="text-muted-foreground">{l}</dt>
                  <dd className="tabular-nums">{formatRM(v)}</dd>
                </div>
              ))}
              <div className="flex justify-between font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatRM(order.totalSen)}</dd>
              </div>
            </dl>
            <a href={`/orders/${order.orderNumber}?t=${order.trackingToken}`} target="_blank" rel="noreferrer" className="block text-primary underline">
              Open customer tracking page
            </a>
          </div>
        </DialogContent>
      </Dialog>
    </article>
  )
}

function DispatchControls({
  dispatch: d,
  busy,
  act,
}: {
  dispatch: NonNullable<MerchantOrderDTO["activeDispatch"]>
  busy: string | null
  act: (key: string, url: string, json: unknown, success?: string) => Promise<void>
}) {
  const simulate = (d.raw as { simulate?: boolean } | null)?.simulate
  const isSimLalamove = d.provider === "LALAMOVE" && d.externalOrderId?.startsWith("SIM")
  const btn = (key: string, label: string, url: string, json: unknown) => (
    <Button key={key} size="xs" variant="outline" disabled={!!busy} onClick={() => act(key, url, json)}>
      {busy === key && <Loader2 className="animate-spin" />} {label}
    </Button>
  )
  const items: React.ReactNode[] = []

  if (d.provider === "INHOUSE" && !simulate) {
    if (d.status === "DRIVER_ASSIGNED") items.push(btn("pickup", "Rider picked up", `/api/merchant/dispatch/${d.id}/advance`, { to: "PICKED_UP" }))
    if (d.status === "PICKED_UP") items.push(btn("delivered", "Mark delivered", `/api/merchant/dispatch/${d.id}/advance`, { to: "COMPLETED" }))
  }
  if (d.provider === "INHOUSE" && simulate && d.status !== "COMPLETED") {
    items.push(
      <span key="sim" className="text-muted-foreground">
        Auto-simulating trip…
      </span>,
    )
  }
  if (isSimLalamove) {
    const next: Record<string, [string, string] | undefined> = {
      ASSIGNING_DRIVER: ["ON_GOING", "Sim: driver accepts"],
      DRIVER_ASSIGNED: ["PICKED_UP", "Sim: picked up"],
      PICKED_UP: ["COMPLETED", "Sim: completed"],
    }
    const n = next[d.status]
    if (n) items.push(btn(`sim-${n[0]}`, n[1], `/api/merchant/dispatch/${d.id}/simulate-webhook`, { status: n[0] }))
    if (d.status === "ASSIGNING_DRIVER") items.push(btn("sim-expire", "Sim: expire", `/api/merchant/dispatch/${d.id}/simulate-webhook`, { status: "EXPIRED" }))
  }
  if (["ASSIGNING_DRIVER", "DRIVER_ASSIGNED"].includes(d.status)) {
    items.push(btn("cancel-dispatch", "Cancel rider", `/api/merchant/dispatch/${d.id}/cancel`, {}))
  }
  if (!items.length) return null
  return <div className="mt-2 flex flex-wrap items-center gap-1.5">{items}</div>
}
