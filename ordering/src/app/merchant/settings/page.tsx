import type { Metadata } from "next"
import { MerchantNav } from "@/components/merchant/merchant-nav"
import { SettingsForm } from "@/components/merchant/settings-form"

export const metadata: Metadata = { title: "Settings" }

export default function MerchantSettingsPage() {
  return (
    <>
      <MerchantNav />
      <SettingsForm />
    </>
  )
}
