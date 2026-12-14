import type { Metadata } from "next"
import { Suspense } from "react"
import { MerchantNav } from "@/components/merchant/merchant-nav"
import { OrderBoard } from "@/components/merchant/order-board"

export const metadata: Metadata = { title: "Orders" }

export default function MerchantOrdersPage() {
  return (
    <>
      <MerchantNav />
      {/* Suspense: the board reads the current time, so it renders per request */}
      <Suspense>
        <OrderBoard />
      </Suspense>
    </>
  )
}
