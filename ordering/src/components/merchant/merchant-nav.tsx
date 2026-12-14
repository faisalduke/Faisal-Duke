"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { ExternalLink, LogOut } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/client/api"
import { cn } from "@/lib/utils"

const LINKS = [
  { href: "/merchant", label: "Orders" },
  { href: "/merchant/menu", label: "Menu" },
  { href: "/merchant/settings", label: "Settings" },
]

export function MerchantNav() {
  const pathname = usePathname()
  const router = useRouter()
  const [shop, setShop] = useState<{ name: string; isOpen: boolean } | null>(null)

  useEffect(() => {
    api<{ name: string; isOpen: boolean }>("/api/merchant/settings").then(setShop).catch(() => {})
  }, [pathname])

  async function toggleOpen(isOpen: boolean) {
    setShop((s) => (s ? { ...s, isOpen } : s))
    try {
      await api("/api/merchant/settings", { method: "PATCH", json: { isOpen } })
      toast.success(isOpen ? "Shop is now OPEN for orders" : "Shop is now CLOSED")
    } catch (e) {
      setShop((s) => (s ? { ...s, isOpen: !isOpen } : s))
      toast.error((e as Error).message)
    }
  }

  async function logout() {
    await api("/api/merchant/logout", { method: "POST" }).catch(() => {})
    router.replace("/merchant/login")
  }

  return (
    <header className="sticky top-0 z-40 border-b bg-card">
      <div className="flex h-14 items-center gap-3 px-3 sm:px-4">
        <p className="hidden font-bold sm:block">{shop?.name ?? "…"}</p>
        <nav className="flex gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                pathname === l.href ? "bg-primary text-primary-foreground" : "hover:bg-accent",
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {shop && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <span className={shop.isOpen ? "text-success" : "text-destructive"}>{shop.isOpen ? "OPEN" : "CLOSED"}</span>
              <Switch checked={shop.isOpen} onCheckedChange={toggleOpen} aria-label="Shop open" />
            </label>
          )}
          <Button variant="ghost" size="icon" asChild>
            <Link href="/" target="_blank" aria-label="Open storefront">
              <ExternalLink />
            </Link>
          </Button>
          <Button variant="ghost" size="icon" onClick={logout} aria-label="Log out">
            <LogOut />
          </Button>
        </div>
      </div>
    </header>
  )
}
