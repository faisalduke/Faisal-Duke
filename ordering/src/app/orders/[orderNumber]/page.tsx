import type { Metadata } from "next"
import { Suspense } from "react"
import { Loader2 } from "lucide-react"
import { OrderTracker } from "@/components/store/order-tracker"
import { getPublicShop } from "@/lib/menu"

export const metadata: Metadata = { title: "Track order" }

async function Inner({ params }: { params: Promise<{ orderNumber: string }> }) {
  const [{ orderNumber }, shop] = await Promise.all([params, getPublicShop()])
  return <OrderTracker orderNumber={decodeURIComponent(orderNumber)} paymentMethods={shop.enabledPaymentMethods} />
}

export default function OrderPage({ params }: PageProps<"/orders/[orderNumber]">) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="animate-spin text-muted-foreground" />
        </div>
      }
    >
      <Inner params={params} />
    </Suspense>
  )
}
