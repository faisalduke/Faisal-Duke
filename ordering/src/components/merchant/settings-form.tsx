"use client"

import { useEffect, useState } from "react"
import { Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/client/api"
import { formatRM, parseRM } from "@/lib/money"
import { PAYMENT_METHOD_LABEL } from "@/lib/payments/types"
import { formatMyPhone } from "@/lib/phone"
import { quoteDelivery } from "@/lib/pricing"

type Method = keyof typeof PAYMENT_METHOD_LABEL
type Settings = {
  name: string
  isOpen: boolean
  sstEnabled: boolean
  sstRateBps: number
  packagingFeeSen: number
  minOrderSen: number
  deliveryRadiusKm: number
  baseDeliveryFeeSen: number
  baseDistanceKm: number
  perKmFeeSen: number
  freeDeliveryMinSen: number | null
  defaultPrepMinutes: number
  deliveryProvider: "INHOUSE" | "LALAMOVE"
  enabledPaymentMethods: Method[]
}
type Rider = { id: string; name: string; phone: string; vehiclePlate: string }

const rm = (sen: number | null) => (sen == null ? "" : (sen / 100).toFixed(2))

export function SettingsForm() {
  const [s, setS] = useState<Settings | null>(null)
  const [money, setMoney] = useState<Record<string, string>>({})
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [riders, setRiders] = useState<Rider[]>([])
  const [lalamoveLive, setLalamoveLive] = useState(false)
  const [newRider, setNewRider] = useState({ name: "", phone: "", vehiclePlate: "" })

  useEffect(() => {
    api<Settings>("/api/merchant/settings").then((x) => {
      setS(x)
      setMoney({
        packagingFeeSen: rm(x.packagingFeeSen),
        minOrderSen: rm(x.minOrderSen),
        baseDeliveryFeeSen: rm(x.baseDeliveryFeeSen),
        perKmFeeSen: rm(x.perKmFeeSen),
        freeDeliveryMinSen: rm(x.freeDeliveryMinSen),
      })
    })
    api<{ riders: Rider[]; lalamoveLive: boolean }>("/api/merchant/riders").then((r) => {
      setRiders(r.riders)
      setLalamoveLive(r.lalamoveLive)
    })
  }, [])

  if (!s) return <div className="m-4 h-96 animate-pulse rounded-lg bg-muted" />

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v })

  async function save() {
    const parsed: Record<string, number | null> = {}
    for (const [k, v] of Object.entries(money)) {
      if (k === "freeDeliveryMinSen" && v.trim() === "") {
        parsed[k] = null
        continue
      }
      const sen = parseRM(v)
      if (sen === null) return toast.error(`Invalid amount: ${v}`)
      parsed[k] = sen
    }
    setBusy(true)
    try {
      const { name, isOpen, sstEnabled, sstRateBps, deliveryRadiusKm, baseDistanceKm, defaultPrepMinutes, deliveryProvider, enabledPaymentMethods } = s!
      await api("/api/merchant/settings", {
        method: "PATCH",
        json: {
          name,
          isOpen,
          sstEnabled,
          sstRateBps,
          deliveryRadiusKm,
          baseDistanceKm,
          defaultPrepMinutes,
          deliveryProvider,
          enabledPaymentMethods,
          ...parsed,
          ...(pin ? { newPin: pin } : {}),
        },
      })
      setPin("")
      toast.success("Settings saved")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function addRider() {
    try {
      const r = await api<Rider>("/api/merchant/riders", { method: "POST", json: newRider })
      setRiders((rs) => [...rs, r])
      setNewRider({ name: "", phone: "", vehiclePlate: "" })
      toast.success("Rider added")
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const MoneyField = ({ k, label, hint }: { k: string; label: string; hint?: string }) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">RM</span>
        <Input id={k} inputMode="decimal" value={money[k] ?? ""} onChange={(e) => setMoney({ ...money, [k]: e.target.value })} />
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
  const NumField = ({ k, label, step = 1 }: { k: "deliveryRadiusKm" | "baseDistanceKm" | "defaultPrepMinutes"; label: string; step?: number }) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} type="number" step={step} value={s[k]} onChange={(e) => set(k, Number(e.target.value))} />
    </div>
  )

  const feeAt = (km: number) => {
    const base = parseRM(money.baseDeliveryFeeSen ?? "") ?? 0
    const perKm = parseRM(money.perKmFeeSen ?? "") ?? 0
    const q = quoteDelivery({ ...s, baseDeliveryFeeSen: base, perKmFeeSen: perKm, freeDeliveryMinSen: null, minOrderSen: 0, packagingFeeSen: 0 }, km)
    return q.deliverable ? formatRM(q.feeSen) : "out of range"
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-3 sm:p-4">
      <h1 className="text-lg font-bold">Shop settings</h1>

      <Card title="Shop">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="name">Shop name</Label>
            <Input id="name" value={s.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          {NumField({ k: "defaultPrepMinutes", label: "Default prep time (min)" })}
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={s.isOpen} onCheckedChange={(v) => set("isOpen", v)} /> Open for orders
          </label>
        </div>
      </Card>

      <Card title="Tax & fees">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={s.sstEnabled} onCheckedChange={(v) => set("sstEnabled", v)} /> Charge SST
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="sst">SST rate (%)</Label>
            <Input
              id="sst"
              type="number"
              step="0.01"
              disabled={!s.sstEnabled}
              value={s.sstRateBps / 100}
              onChange={(e) => set("sstRateBps", Math.round(Number(e.target.value) * 100))}
            />
          </div>
          {MoneyField({ k: "packagingFeeSen", label: "Packaging fee (per order)" })}
          {MoneyField({ k: "minOrderSen", label: "Minimum order (food subtotal)" })}
        </div>
      </Card>

      <Card title="Delivery">
        <div className="grid gap-4 sm:grid-cols-2">
          {NumField({ k: "deliveryRadiusKm", label: "Delivery radius (km)", step: 0.5 })}
          {MoneyField({ k: "freeDeliveryMinSen", label: "Free delivery above", hint: "Leave empty to never waive delivery." })}
          {MoneyField({ k: "baseDeliveryFeeSen", label: "Base delivery fee" })}
          {NumField({ k: "baseDistanceKm", label: "Base fee covers first (km)", step: 0.5 })}
          {MoneyField({ k: "perKmFeeSen", label: "Each extra km" })}
          <div className="space-y-1.5">
            <Label>Default rider provider</Label>
            <div className="flex gap-2">
              {(["INHOUSE", "LALAMOVE"] as const).map((p) => (
                <Button key={p} size="sm" variant={s.deliveryProvider === p ? "default" : "outline"} onClick={() => set("deliveryProvider", p)}>
                  {p === "INHOUSE" ? "In-house" : `Lalamove${lalamoveLive ? "" : " (sim)"}`}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <p className="mt-3 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Customer fee preview: 2 km → {feeAt(2)} · 5 km → {feeAt(5)} · 8 km → {feeAt(8)}
        </p>
      </Card>

      <Card title="Payment methods">
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(PAYMENT_METHOD_LABEL) as Method[]).map((m) => (
            <label key={m} className="flex items-center gap-2 text-sm">
              <Switch
                checked={s.enabledPaymentMethods.includes(m)}
                onCheckedChange={(v) =>
                  set("enabledPaymentMethods", v ? [...s.enabledPaymentMethods, m] : s.enabledPaymentMethods.filter((x) => x !== m))
                }
              />
              {PAYMENT_METHOD_LABEL[m]}
            </label>
          ))}
        </div>
      </Card>

      <Card title="Security">
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="pin">New staff PIN</Label>
          <Input id="pin" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="Leave empty to keep" />
        </div>
      </Card>

      <div className="sticky bottom-0 -mx-3 border-t bg-background/95 p-3 backdrop-blur sm:-mx-4 sm:px-4">
        <Button onClick={save} disabled={busy} className="w-full sm:w-auto">
          {busy && <Loader2 className="animate-spin" />} Save settings
        </Button>
      </div>

      <Card title="In-house riders">
        <ul className="divide-y text-sm">
          {riders.map((r) => (
            <li key={r.id} className="flex justify-between py-2">
              <span className="font-medium">{r.name}</span>
              <span className="text-muted-foreground">
                <span className="font-mono">{r.vehiclePlate}</span> · {formatMyPhone(r.phone)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_140px_110px_auto]">
          <Input placeholder="Name" value={newRider.name} onChange={(e) => setNewRider({ ...newRider, name: e.target.value })} />
          <Input placeholder="012-345 6789" value={newRider.phone} onChange={(e) => setNewRider({ ...newRider, phone: e.target.value })} />
          <Input placeholder="Plate" value={newRider.vehiclePlate} onChange={(e) => setNewRider({ ...newRider, vehiclePlate: e.target.value })} />
          <Button variant="outline" onClick={addRider}>
            <Plus /> Add
          </Button>
        </div>
      </Card>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  )
}
