import type { Metadata } from "next"
import { MerchantNav } from "@/components/merchant/merchant-nav"
import { OrderBoard } from "@/components/merchant/order-board"

export const metadata: Metadata = { title: "Orders" }

export default function MerchantOrdersPage() {
  return (
    <>
      <MerchantNav />
      <OrderBoard />
    </>
  )
}
