import type { Metadata } from "next"

export const metadata: Metadata = {
  title: { default: "Shop dashboard", template: "%s · Shop dashboard" },
  robots: { index: false },
}

export default function MerchantLayout({ children }: LayoutProps<"/merchant">) {
  return <div className="flex min-h-dvh flex-col bg-muted/40">{children}</div>
}
