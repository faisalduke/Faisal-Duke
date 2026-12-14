"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/client/api"

export default function TrackPage() {
  const router = useRouter()
  const [orderNumber, setOrderNumber] = useState("")
  const [phone, setPhone] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const num = orderNumber.trim().toUpperCase()
    try {
      const o = await api<{ orderNumber: string; trackingToken: string }>(
        `/api/orders/${encodeURIComponent(num)}?phone=${encodeURIComponent(phone)}`,
      )
      router.push(`/orders/${o.orderNumber}?t=${o.trackingToken}`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-medium text-primary">
        ← Menu
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Track your order</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="orderNumber">Order number</Label>
          <Input id="orderNumber" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="DK-1214-7QX4" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">Mobile number</Label>
          <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="012-345 6789" required />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          Track order
        </Button>
      </form>
    </div>
  )
}
