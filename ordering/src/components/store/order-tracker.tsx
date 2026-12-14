"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import {
  Bike,
  Check,
  ChefHat,
  CircleAlert,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  Receipt,
  UserCheck,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PaymentMethodPicker } from "@/components/store/payment-method-picker"
import { formatAddress } from "@/lib/address"
import { api } from "@/lib/client/api"
import { useLive } from "@/lib/client/use-live"
import { formatRM } from "@/lib/money"
import type { CustomerOrderDTO } from "@/lib/orders/queries"
import { TRACKER_STEPS } from "@/lib/orders/state-machine"
import { PAYMENT_METHOD_LABEL } from "@/lib/payments/types"
import { formatMyPhone, phoneDigits } from "@/lib/phone"
import { formatBps } from "@/lib/pricing"
import { cn } from "@/lib/utils"

const STEP_ICONS = [Receipt, ClipboardCheck, ChefHat, UserCheck, Bike, PackageCheck]

const time = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleTimeString("en-MY", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" }) : null

export function OrderTracker({ orderNumber, paymentMethods }: { orderNumber: string; paymentMethods: CustomerOrderDTO["paymentMethod"][] }) {
  const params = useSearchParams()
  const router = useRouter()
  const [token, setToken] = useState<string | null>(params.get("t"))
  const [order, setOrder] = useState<CustomerOrderDTO | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [phone, setPhone] = useState("")
  const [loading, setLoading] = useState(!!token)

  const load = useCallback(
    async (auth: { t?: string; phone?: string }) => {
      const qs = new URLSearchParams(auth.t ? { t: auth.t } : { phone: auth.phone ?? "" })
      try {
        const o = await api<CustomerOrderDTO>(`/api/orders/${encodeURIComponent(orderNumber)}?${qs}`)
        setOrder(o)
        setError(null)
        if (!auth.t) {
          // Found via phone: switch to the token for live updates.
          setToken(o.trackingToken)
          router.replace(`/orders/${o.orderNumber}?t=${o.trackingToken}`)
        }
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setLoading(false)
      }
    },
    [orderNumber, router],
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch; state is set after the request resolves
    if (token) load({ t: token })
  }, [token, load])

  const mode = useLive(token && order ? `/api/orders/${encodeURIComponent(orderNumber)}/stream?t=${token}` : null, {
    onEvent: () => token && load({ t: token }),
    onPoll: () => token && load({ t: token }),
  })

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-10">
        <h1 className="text-2xl font-bold">Track order {orderNumber}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter the mobile number used for this order.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setLoading(true)
            load({ phone })
          }}
        >
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="012-345 6789" aria-label="Mobile number" />
          <Button type="submit">Track</Button>
        </form>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </div>
    )
  }

  const terminal = order.status === "REJECTED" || order.status === "CANCELLED"
  const unpaid = order.status === "PENDING_PAYMENT" || order.status === "PAYMENT_FAILED"
  const rider = order.delivery?.rider

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm font-medium text-primary">
          ← Menu
        </Link>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn("size-2 rounded-full", mode === "live" ? "bg-success" : "bg-warning")} />
          {mode === "live" ? "Live" : mode === "polling" ? "Updating every 5s" : "Connecting"}
        </span>
      </div>

      <div>
        <p className="text-sm text-muted-foreground">Order {order.orderNumber}</p>
        <h1 className="text-2xl font-bold">{headline(order)}</h1>
        {order.estimatedReadyAt && order.step >= 1 && order.step < 4 && !terminal && (
          <p className="mt-1 text-sm text-muted-foreground">Food ready by about {time(order.estimatedReadyAt)}</p>
        )}
      </div>

      {terminal && (
        <div className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="text-sm">
            <p className="font-semibold">{order.status === "REJECTED" ? "The shop couldn't take this order" : "This order was cancelled"}</p>
            <p className="text-muted-foreground">Reason: {order.rejectReason || order.cancelReason || "—"}</p>
            {order.paymentStatus === "REFUNDED" && <p className="mt-1">Your payment of {formatRM(order.totalSen)} has been refunded.</p>}
          </div>
        </div>
      )}

      {unpaid && <RetryPayment order={order} token={token!} methods={paymentMethods} />}

      {!unpaid && !terminal && (
        <ol className="rounded-xl border bg-card p-4 sm:p-5" aria-label="Order progress">
          {TRACKER_STEPS.map((label, i) => {
            const Icon = STEP_ICONS[i]
            const done = i < order.step || order.step === 5
            const current = i === order.step && order.step !== 5
            const at = stepTime(order, i)
            return (
              <li key={label} className="relative flex gap-3 pb-5 last:pb-0" aria-current={current ? "step" : undefined}>
                {i < TRACKER_STEPS.length - 1 && (
                  <span className={cn("absolute top-9 left-[17px] h-[calc(100%-2.25rem)] w-0.5", i < order.step ? "bg-success" : "bg-border")} />
                )}
                <span
                  className={cn(
                    "relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full border-2",
                    done && "border-success bg-success text-white",
                    current && "border-primary bg-primary text-primary-foreground ring-4 ring-primary/15",
                    !done && !current && "border-border bg-card text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-4" /> : <Icon className={cn("size-4", current && "animate-pulse")} />}
                </span>
                <div className="pt-1.5">
                  <p className={cn("text-sm font-semibold", !done && !current && "text-muted-foreground")}>{label}</p>
                  {at && <p className="text-xs text-muted-foreground">{at}</p>}
                  {current && i === 3 && order.status !== "READY_FOR_PICKUP" && (
                    <p className="text-xs text-muted-foreground">Rider is on the way to the shop; kitchen is still preparing.</p>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {order.delivery && ["ASSIGNING_DRIVER"].includes(order.delivery.status) && !rider && (
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm">
          <Loader2 className="size-5 animate-spin text-primary" /> Finding a rider near the shop…
        </div>
      )}

      {rider && (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Your rider {order.delivery?.provider === "LALAMOVE" ? "· Lalamove" : ""}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-lg font-bold text-secondary-foreground">
              {rider.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{rider.name}</p>
              {rider.vehiclePlate && (
                <p className="mt-0.5 inline-block rounded bg-foreground px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-background">
                  {rider.vehiclePlate}
                </p>
              )}
            </div>
            {rider.phone && (
              <div className="flex gap-2">
                <Button size="icon" variant="outline" asChild>
                  <a href={`https://wa.me/${phoneDigits(rider.phone)}`} target="_blank" rel="noreferrer" aria-label="WhatsApp rider">
                    <MessageCircle />
                  </a>
                </Button>
                <Button size="icon" asChild>
                  <a href={`tel:${rider.phone}`} aria-label={`Call rider ${formatMyPhone(rider.phone)}`}>
                    <Phone />
                  </a>
                </Button>
              </div>
            )}
          </div>
          {order.delivery?.shareLink && (
            <a href={order.delivery.shareLink} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1 text-sm font-medium text-primary">
              Live map tracking <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
      )}

      <div className="rounded-xl border bg-card p-4">
        <p className="mb-3 flex items-center gap-2 font-semibold">
          <Receipt className="size-4" /> Receipt
        </p>
        <ul className="space-y-2 text-sm">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span>
                <span className="font-medium">{i.quantity}×</span> {i.name}
                {i.options.length > 0 && <span className="block text-xs text-muted-foreground">{i.options.map((o) => o.name).join(", ")}</span>}
                {i.remarks && <span className="block text-xs text-muted-foreground italic">“{i.remarks}”</span>}
              </span>
              <span className="tabular-nums">{formatRM(i.lineTotalSen)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t pt-3 text-sm">
          <Line label="Subtotal" v={order.subtotalSen} />
          <Line label="Packaging" v={order.packagingFeeSen} />
          {order.sstRateBps > 0 && <Line label={`SST (${formatBps(order.sstRateBps)})`} v={order.sstSen} />}
          <Line label={`Delivery (${order.distanceKm.toFixed(1)} km)`} v={order.deliveryFeeSen} />
          <div className="flex justify-between border-t pt-2 text-base font-bold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatRM(order.totalSen)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">
          {PAYMENT_METHOD_LABEL[order.paymentMethod]} · {paymentLabel(order.paymentStatus)}
        </p>
      </div>

      <div className="rounded-xl border bg-card p-4 text-sm">
        <p className="mb-2 flex items-center gap-2 font-semibold">
          <MapPin className="size-4" /> Delivering to
        </p>
        <p>
          {order.customerName} · {formatMyPhone(order.customerPhone)}
        </p>
        <p className="text-muted-foreground">{formatAddress(order.address).join(", ")}</p>
        {order.address.deliveryNotes && <p className="mt-1 text-muted-foreground italic">Note: {order.address.deliveryNotes}</p>}
      </div>
    </div>
  )
}

function Line({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{v === 0 && label.startsWith("Delivery") ? "FREE" : formatRM(v)}</dd>
    </div>
  )
}

function headline(o: CustomerOrderDTO) {
  switch (o.status) {
    case "PENDING_PAYMENT":
      return "Waiting for payment"
    case "PAYMENT_FAILED":
      return "Payment didn't go through"
    case "REJECTED":
      return "Order rejected"
    case "CANCELLED":
      return "Order cancelled"
    case "DELIVERED":
      return "Delivered. Selamat menjamu selera! 🍛"
  }
  return ["Waiting for the shop to confirm", "Order confirmed", "Preparing your food", "Rider assigned", "Your food is on the way", "Delivered"][o.step] ?? "Order placed"
}

function stepTime(o: CustomerOrderDTO, i: number) {
  const t = o.timestamps
  const v = [t.placedAt, t.confirmedAt, t.preparingAt, null, t.pickedUpAt, t.deliveredAt][i]
  return time(v)
}

function paymentLabel(s: CustomerOrderDTO["paymentStatus"]) {
  return { PENDING: "Pending", PAID: "Paid", FAILED: "Failed", REFUNDED: "Refunded", COD_PENDING: "Pay rider on delivery", COD_COLLECTED: "Paid in cash" }[s]
}

function RetryPayment({ order, token, methods }: { order: CustomerOrderDTO; token: string; methods: CustomerOrderDTO["paymentMethod"][] }) {
  const router = useRouter()
  const [method, setMethod] = useState(methods.includes(order.paymentMethod) ? order.paymentMethod : methods[0])
  const [busy, setBusy] = useState(false)
  async function retry() {
    setBusy(true)
    try {
      const res = await api<{ redirectUrl: string }>(`/api/orders/${order.orderNumber}/retry-payment`, {
        method: "POST",
        json: { t: token, method },
      })
      router.push(res.redirectUrl)
    } catch (e) {
      toast.error((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <p className="text-sm">
        {order.status === "PAYMENT_FAILED"
          ? "Your payment was declined or cancelled. No money was taken. Try again or pick another method."
          : "This order hasn't been paid yet."}
      </p>
      <PaymentMethodPicker methods={methods} value={method} onChange={setMethod} />
      <Button className="w-full" onClick={retry} disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} {method === "COD" ? "Switch to Cash on Delivery" : `Pay ${formatRM(order.totalSen)}`}
      </Button>
    </div>
  )
}
