import type { Metadata } from "next"
import { MenuManager } from "@/components/merchant/menu-manager"
import { MerchantNav } from "@/components/merchant/merchant-nav"

export const metadata: Metadata = { title: "Menu" }

export default function MerchantMenuPage() {
  return (
    <>
      <MerchantNav />
      <MenuManager />
    </>
  )
}
