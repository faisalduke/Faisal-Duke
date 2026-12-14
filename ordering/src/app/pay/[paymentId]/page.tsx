import type { Metadata } from "next"
import { Suspense } from "react"
import { Gateway } from "./gateway"

export const metadata: Metadata = { title: "Payment" }

async function Inner({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params
  return <Gateway paymentId={paymentId} />
}

export default function PayPage({ params }: PageProps<"/pay/[paymentId]">) {
  return (
    <Suspense>
      <Inner params={params} />
    </Suspense>
  )
}
