"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, CheckCircle2, Loader2, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { PaymentMethodPicker } from "@/components/store/payment-method-picker"
import { MALAYSIAN_STATES, type MalaysianStateKey } from "@/lib/address"
import { api } from "@/lib/client/api"
import { useHydrated } from "@/lib/client/use-hydrated"
import type { getPublicShop } from "@/lib/menu"
import { formatRM } from "@/lib/money"
import { formatMyPhone, normalizeMyPhone } from "@/lib/phone"
import { computeTotals, formatBps } from "@/lib/pricing"
import { cartSubtotal, useCart } from "@/stores/cart"

type Shop = Awaited<ReturnType<typeof getPublicShop>>
type PaymentMethod = Shop["enabledPaymentMethods"][number]
type Quote =
  | { deliverable: true; distanceKm: number; feeSen: number; isFree: boolean; geo: Geo }
  | { deliverable: false; reason: string; geo: Geo | null }
type Geo = { area: string; city: string; state: MalaysianStateKey }

const SAVED_KEY = "warung-deuk-customer"

type Form = {
  customerName: string
  phone: string
  addressLine1: string
  addressLine2: string
  area: string
  postcode: string
  city: string
  state: MalaysianStateKey | ""
  deliveryNotes: string
}
const EMPTY: Form = { customerName: "", phone: "", addressLine1: "", addressLine2: "", area: "", postcode: "", city: "", state: "", deliveryNotes: "" }

function readSaved<T>(storage: "local" | "session", key: string): T | null {
  try {
    const store = storage === "local" ? localStorage : sessionStorage
    return JSON.parse(store.getItem(key) || "null")
  } catch {
    return null
  }
}

/** Renders the form only on the client, so saved details can be read from storage on first render. */
export function CheckoutForm({ shop }: { shop: Shop }) {
  const hydrated = useHydrated()
  if (!hydrated) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin text-muted-foreground" />
      </div>
    )
  }
  return <CheckoutFormInner shop={shop} />
}

function CheckoutFormInner({ shop }: { shop: Shop }) {
  const router = useRouter()
  const { lines, clear } = useCart()
  const subtotal = cartSubtotal(lines)

  const [form, setForm] = useState<Form>(() => ({ ...EMPTY, ...readSaved<Partial<Form>>("local", SAVED_KEY) }))
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const [method, setMethod] = useState<PaymentMethod>(shop.enabledPaymentMethods[0])
  const [quoteState, setQuote] = useState<Quote | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Phone verification
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState("")
  const [phoneToken, setPhoneToken] = useState<{ phone: string; token: string } | null>(() =>
    readSaved("session", `${SAVED_KEY}-token`),
  )
  const [otpBusy, setOtpBusy] = useState(false)

  const e164 = normalizeMyPhone(form.phone)
  const verified = !!phoneToken && phoneToken.phone === e164

  // Last postcode lookup. Area/city/state still equal to it were auto-filled, so they follow a new postcode.
  const lastGeo = useRef<Geo | null>(null)

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  // Quote delivery whenever the postcode or subtotal changes.
  const postcodeValid = /^\d{5}$/.test(form.postcode)
  useEffect(() => {
    if (!postcodeValid) return
    let cancelled = false
    const t = setTimeout(async () => {
      setQuoting(true)
      try {
        const q = await api<Quote>("/api/quote", { method: "POST", json: { postcode: form.postcode, subtotalSen: subtotal } })
        if (cancelled) return
        setQuote(q)
        if (q.geo) {
          const geo = q.geo
          const prev = lastGeo.current
          setForm((f) => {
            const next = { ...f }
            for (const k of ["area", "city", "state"] as const) {
              if (!f[k] || f[k] === prev?.[k]) next[k] = geo[k] as never
            }
            return next
          })
          lastGeo.current = geo
        }
      } catch (e) {
        if (!cancelled) toast.error((e as Error).message)
      } finally {
        if (!cancelled) setQuoting(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [form.postcode, postcodeValid, subtotal])

  // Stale quotes for an incomplete postcode are hidden rather than cleared.
  const quote = postcodeValid ? quoteState : null
  const totals = useMemo(
    () => computeTotals(shop, subtotal, quote?.deliverable ? quote.feeSen : 0),
    [shop, subtotal, quote],
  )

  async function sendCode() {
    if (!e164) {
      setErrors((e) => ({ ...e, phone: "Enter a valid Malaysian mobile number, e.g. 012-3456789" }))
      return
    }
    setOtpBusy(true)
    try {
      const res = await api<{ sandboxCode?: string }>("/api/otp/send", { method: "POST", json: { phone: e164 } })
      setOtpSent(true)
      if (res.sandboxCode) {
        setOtp(res.sandboxCode)
        toast.info(`Sandbox SMS: your code is ${res.sandboxCode}`, { duration: 8000 })
      } else {
        toast.success(`Code sent to ${formatMyPhone(e164)}`)
      }
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setOtpBusy(false)
    }
  }

  async function verifyCode() {
    if (!e164) return
    setOtpBusy(true)
    try {
      const { phoneToken: token } = await api<{ phoneToken: string }>("/api/otp/verify", { method: "POST", json: { phone: e164, code: otp } })
      const tok = { phone: e164, token }
      setPhoneToken(tok)
      sessionStorage.setItem(`${SAVED_KEY}-token`, JSON.stringify(tok))
      setOtpSent(false)
      toast.success("Phone number verified")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setOtpBusy(false)
    }
  }

  function validate(): boolean {
    const e: Partial<Record<keyof Form, string>> = {}
    if (form.customerName.trim().length < 2) e.customerName = "Enter your name"
    if (!e164) e.phone = "Enter a valid Malaysian mobile number, e.g. 012-3456789"
    else if (!verified) e.phone = "Please verify your phone number"
    if (form.addressLine1.trim().length < 3) e.addressLine1 = "Enter unit / house no. and street"
    if (form.area.trim().length < 2) e.area = "Enter Taman / area"
    if (!/^\d{5}$/.test(form.postcode)) e.postcode = "Postcode must be 5 digits"
    if (form.city.trim().length < 2) e.city = "Enter city"
    if (!form.state) e.state = "Select state"
    setErrors(e)
    const first = Object.keys(e)[0]
    if (first) document.getElementById(first)?.focus()
    return !first
  }

  async function placeOrder() {
    if (!validate()) return
    if (!quote?.deliverable) {
      toast.error(quote && !quote.deliverable ? quote.reason : "Please enter a deliverable postcode")
      return
    }
    setSubmitting(true)
    try {
      const { addressLine1, addressLine2, area, postcode, city, state, deliveryNotes, customerName, phone } = form
      const res = await api<{ redirectUrl: string; orderNumber: string }>("/api/orders", {
        method: "POST",
        json: {
          customerName,
          phone,
          phoneToken: phoneToken?.token,
          paymentMethod: method,
          address: { addressLine1, addressLine2, area, postcode, city, state, deliveryNotes },
          items: lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity, optionIds: l.optionIds, remarks: l.remarks })),
        },
      })
      localStorage.setItem(SAVED_KEY, JSON.stringify({ customerName, phone, addressLine1, addressLine2, area, postcode, city, state }))
      clear()
      router.push(res.redirectUrl)
    } catch (e) {
      const err = e as Error & { status?: number }
      if (err.status === 401) setPhoneToken(null)
      toast.error(err.message)
      setSubmitting(false)
    }
  }

  if (lines.length === 0 && !submitting) {
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-lg font-semibold">Your cart is empty</p>
        <Button asChild>
          <Link href="/">Browse the menu</Link>
        </Button>
      </div>
    )
  }

  const field = (k: keyof Form) => ({
    id: k,
    value: form[k],
    "aria-invalid": !!errors[k] || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value as never),
  })

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-32 lg:pb-10">
      <div className="flex items-center gap-2 py-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/" aria-label="Back to menu">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold">Checkout</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">1. Contact</h2>
            <div className="space-y-1.5">
              <Label htmlFor="customerName">Name</Label>
              <Input {...field("customerName")} autoComplete="name" placeholder="e.g. Aisyah Rahman" />
              <FieldError msg={errors.customerName} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">Mobile number</Label>
              <div className="flex gap-2">
                <Input {...field("phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="012-345 6789" className="flex-1" />
                {verified ? (
                  <span className="flex items-center gap-1 px-2 text-sm font-medium text-success">
                    <CheckCircle2 className="size-4" /> Verified
                  </span>
                ) : (
                  <Button variant="outline" onClick={sendCode} disabled={otpBusy || !e164}>
                    {otpBusy && !otpSent ? <Loader2 className="animate-spin" /> : null}
                    {otpSent ? "Resend" : "Verify"}
                  </Button>
                )}
              </div>
              <FieldError msg={errors.phone} />
              {otpSent && !verified && (
                <div className="flex gap-2 pt-1">
                  <Input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6-digit code"
                    aria-label="Verification code"
                    className="flex-1 tracking-widest"
                  />
                  <Button onClick={verifyCode} disabled={otp.length !== 6 || otpBusy}>
                    {otpBusy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Confirm
                  </Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground">We&apos;ll SMS a code, and use this number for rider contact and order tracking.</p>
            </div>
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">2. Delivery address</h2>
            <div className="space-y-1.5">
              <Label htmlFor="addressLine1">Unit / house no. & street</Label>
              <Input {...field("addressLine1")} autoComplete="address-line1" placeholder="e.g. No. 8, Jalan Kemuning 2/3" />
              <FieldError msg={errors.addressLine1} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="addressLine2">Building / condo (optional)</Label>
              <Input {...field("addressLine2")} autoComplete="address-line2" placeholder="e.g. Block B, Residensi Bangsar" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="postcode">Postcode</Label>
                <Input
                  {...field("postcode")}
                  onChange={(e) => set("postcode", e.target.value.replace(/\D/g, "").slice(0, 5))}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="59100"
                />
                <FieldError msg={errors.postcode} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="area">Taman / area</Label>
                <Input {...field("area")} placeholder="e.g. Bangsar Baru" />
                <FieldError msg={errors.area} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <Input {...field("city")} autoComplete="address-level2" placeholder="Kuala Lumpur" />
                <FieldError msg={errors.city} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="state">State</Label>
                <Select value={form.state} onValueChange={(v) => set("state", v as MalaysianStateKey)}>
                  <SelectTrigger id="state" className="w-full" aria-invalid={!!errors.state || undefined}>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(MALAYSIAN_STATES).map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError msg={errors.state} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="deliveryNotes">Note for rider (optional)</Label>
              <Textarea {...field("deliveryNotes")} maxLength={200} placeholder="e.g. Guardhouse: leave with guard" />
            </div>
            <DeliveryStatus quote={quote} quoting={quoting} postcode={form.postcode} />
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">3. Payment</h2>
            <PaymentMethodPicker methods={shop.enabledPaymentMethods} value={method} onChange={setMethod} />
          </section>
        </div>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <div className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">Order summary</h2>
            <ul className="space-y-2 text-sm">
              {lines.map((l) => (
                <li key={l.key} className="flex justify-between gap-3">
                  <span>
                    <span className="font-medium">{l.quantity}×</span> {l.name}
                    {l.optionLabels.length > 0 && <span className="block text-xs text-muted-foreground">{l.optionLabels.join(", ")}</span>}
                  </span>
                  <span className="tabular-nums">{formatRM(l.unitPriceSen * l.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t pt-3 text-sm">
              <Row label="Subtotal" value={formatRM(totals.subtotalSen)} />
              <Row label="Packaging" value={formatRM(totals.packagingFeeSen)} />
              {totals.sstRateBps > 0 && <Row label={`SST (${formatBps(totals.sstRateBps)})`} value={formatRM(totals.sstSen)} />}
              <Row
                label={quote?.deliverable ? `Delivery (${quote.distanceKm.toFixed(1)} km)` : "Delivery"}
                value={quote?.deliverable ? (quote.isFree ? "FREE" : formatRM(quote.feeSen)) : "—"}
              />
            </dl>
            <div className="flex justify-between border-t pt-3 text-lg font-bold">
              <span>Total</span>
              <span className="tabular-nums">{formatRM(totals.totalSen)}</span>
            </div>
            <Button className="hidden h-12 w-full rounded-full text-base lg:flex" onClick={placeOrder} disabled={submitting || !shop.isOpen}>
              {submitting && <Loader2 className="animate-spin" />}
              {placeLabel(method, totals.totalSen, shop.isOpen)}
            </Button>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background p-3 lg:hidden">
        <Button className="h-12 w-full rounded-full text-base" onClick={placeOrder} disabled={submitting || !shop.isOpen}>
          {submitting && <Loader2 className="animate-spin" />}
          {placeLabel(method, totals.totalSen, shop.isOpen)}
        </Button>
      </div>
    </div>
  )
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-destructive">{msg}</p> : null
}

function placeLabel(method: PaymentMethod, totalSen: number, isOpen: boolean) {
  if (!isOpen) return "Shop is closed"
  return method === "COD" ? `Place order · ${formatRM(totalSen)}` : `Pay ${formatRM(totalSen)}`
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

function DeliveryStatus({ quote, quoting, postcode }: { quote: Quote | null; quoting: boolean; postcode: string }) {
  if (postcode.length < 5) return null
  if (quoting) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Checking delivery…
      </p>
    )
  }
  if (!quote) return null
  if (!quote.deliverable) return <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{quote.reason}</p>
  return (
    <p className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">
      We deliver here · {quote.distanceKm.toFixed(1)} km · {quote.isFree ? "Free delivery 🎉" : `Delivery ${formatRM(quote.feeSen)}`}
    </p>
  )
}
