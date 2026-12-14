"use client"

import type { PaymentMethod } from "@prisma/client"
import { Banknote, Landmark, QrCode, Wallet } from "lucide-react"
import { PAYMENT_METHOD_HINT, PAYMENT_METHOD_LABEL } from "@/lib/payments/types"
import { cn } from "@/lib/utils"

const ICON: Record<PaymentMethod, React.ReactNode> = {
  FPX: <Landmark className="size-5" />,
  DUITNOW_QR: <QrCode className="size-5" />,
  TNG_EWALLET: <Wallet className="size-5 text-[#005abb]" />,
  GRABPAY: <Wallet className="size-5 text-[#00b14f]" />,
  COD: <Banknote className="size-5" />,
}

export function PaymentMethodPicker({
  methods,
  value,
  onChange,
}: {
  methods: PaymentMethod[]
  value: PaymentMethod
  onChange: (m: PaymentMethod) => void
}) {
  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
      {methods.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={cn(
            "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors",
            value === m ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
          )}
        >
          <span className="mt-0.5">{ICON[m]}</span>
          <span>
            <span className="block text-sm font-semibold">{PAYMENT_METHOD_LABEL[m]}</span>
            <span className="block text-xs text-muted-foreground">{PAYMENT_METHOD_HINT[m]}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
