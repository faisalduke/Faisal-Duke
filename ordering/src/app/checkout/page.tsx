import type { Metadata } from "next"
import { Suspense } from "react"
import { Loader2 } from "lucide-react"
import { CheckoutForm } from "@/components/store/checkout-form"
import { getPublicShop } from "@/lib/menu"

export const metadata: Metadata = { title: "Checkout" }

async function Loader() {
  return <CheckoutForm shop={await getPublicShop()} />
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="animate-spin text-muted-foreground" />
        </div>
      }
    >
      <Loader />
    </Suspense>
  )
}
