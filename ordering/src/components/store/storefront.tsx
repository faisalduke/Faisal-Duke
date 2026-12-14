"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Bike, Clock, Flame, MapPin, Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { CartBar, CartDrawer } from "@/components/store/cart-drawer"
import { ItemDialog } from "@/components/store/item-dialog"
import { foodEmoji } from "@/lib/client/emoji"
import { useLive } from "@/lib/client/use-live"
import type { getPublicShop, MenuData, MenuItemData } from "@/lib/menu"
import { formatRM } from "@/lib/money"
import { formatBps } from "@/lib/pricing"
import { cn } from "@/lib/utils"

type Shop = Awaited<ReturnType<typeof getPublicShop>>

export function Storefront({ shop, menu }: { shop: Shop; menu: MenuData }) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(menu[0]?.slug ?? "")
  const [selected, setSelected] = useState<MenuItemData | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const sections = useRef<Record<string, HTMLElement | null>>({})
  const tabsRef = useRef<HTMLDivElement>(null)

  // Menu / open-closed changes made by the shop show up without a reload.
  useLive("/api/menu/stream", {
    onEvent: (e) => e.type === "shop.updated" && router.refresh(),
    onPoll: () => router.refresh(),
  }, 30000)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return menu
    return menu
      .map((c) => ({
        ...c,
        items: c.items.filter((i) => i.name.toLowerCase().includes(q) || i.description?.toLowerCase().includes(q)),
      }))
      .filter((c) => c.items.length)
  }, [menu, query])

  // Highlight the category tab of the section in view.
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visible) setActive(visible.target.id.replace("cat-", ""))
      },
      { rootMargin: "-120px 0px -60% 0px" },
    )
    Object.values(sections.current).forEach((el) => el && obs.observe(el))
    return () => obs.disconnect()
  }, [filtered])

  useEffect(() => {
    tabsRef.current?.querySelector(`[data-slug="${active}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" })
  }, [active])

  function jump(slug: string) {
    setActive(slug)
    const el = sections.current[slug]
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 112, behavior: "smooth" })
  }

  return (
    <div className="pb-28">
      <header className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-5xl px-4 pt-6 pb-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm opacity-80">Bangsar · Kuala Lumpur</p>
              <h1 className="text-3xl font-extrabold tracking-tight">{shop.name}</h1>
            </div>
            <Link href="/track" className="rounded-full bg-primary-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-primary-foreground/25">
              Track order
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <span className={cn("rounded-full px-3 py-1 font-semibold", shop.isOpen ? "bg-white text-secondary-foreground" : "bg-black/30")}>
              {shop.isOpen ? "● Open now" : "● Closed"}
            </span>
            <span className="flex items-center gap-1 rounded-full bg-primary-foreground/15 px-3 py-1">
              <Clock className="size-4" /> ~{shop.defaultPrepMinutes + 15} min
            </span>
            <span className="flex items-center gap-1 rounded-full bg-primary-foreground/15 px-3 py-1">
              <Bike className="size-4" /> from {formatRM(shop.baseDeliveryFeeSen)}
              {shop.freeDeliveryMinSen != null && ` · free above ${formatRM(shop.freeDeliveryMinSen)}`}
            </span>
            <span className="flex items-center gap-1 rounded-full bg-primary-foreground/15 px-3 py-1">
              <MapPin className="size-4" /> within {shop.deliveryRadiusKm} km
            </span>
          </div>
        </div>
      </header>

      {!shop.isOpen && (
        <div className="bg-foreground px-4 py-3 text-center text-sm text-background">
          We&apos;re closed right now. You can browse the menu, but ordering is paused.
        </div>
      )}

      <div className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-5xl px-4 pt-3">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search nasi lemak, teh tarik…"
              className="h-10 rounded-full bg-card pl-9"
              aria-label="Search menu"
            />
            {query && (
              <button className="absolute top-1/2 right-3 -translate-y-1/2" onClick={() => setQuery("")} aria-label="Clear search">
                <X className="size-4 text-muted-foreground" />
              </button>
            )}
          </div>
          <div ref={tabsRef} className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-3" role="tablist">
            {filtered.map((c) => (
              <button
                key={c.slug}
                data-slug={c.slug}
                role="tab"
                aria-selected={active === c.slug}
                onClick={() => jump(c.slug)}
                className={cn(
                  "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                  active === c.slug ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-4">
        {filtered.length === 0 && <p className="py-16 text-center text-muted-foreground">No dishes match “{query}”.</p>}
        {filtered.map((c) => (
          <section key={c.slug} id={`cat-${c.slug}`} ref={(el) => void (sections.current[c.slug] = el)} className="pt-6">
            <h2 className="mb-3 text-xl font-bold">{c.name}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {c.items.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSelected(item)}
                  className={cn(
                    "flex gap-3 rounded-xl border bg-card p-3 text-left transition-shadow hover:shadow-md",
                    !item.isAvailable && "opacity-60",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 font-semibold">
                      {item.name}
                      {item.isSpicy && <Flame className="size-4 shrink-0 text-primary" aria-label="Spicy" />}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                    <p className="mt-2 font-semibold">{formatRM(item.priceSen)}</p>
                  </div>
                  <div className="relative flex size-24 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-secondary text-5xl">
                    {foodEmoji(item.name)}
                    {!item.isAvailable && (
                      <span className="absolute inset-x-1 bottom-1 rounded bg-foreground/80 py-0.5 text-center text-xs font-semibold text-background">
                        Sold out
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}

        <footer className="mt-10 border-t py-6 text-center text-xs text-muted-foreground">
          Prices in RM. {shop.sstEnabled && `SST ${formatBps(shop.sstRateBps)} and `}packaging {formatRM(shop.packagingFeeSen)} added at checkout.
          <br />
          <Link href="/merchant" className="underline">
            Shop staff login
          </Link>
        </footer>
      </main>

      <ItemDialog item={selected} open={!!selected} onOpenChange={(o) => !o && setSelected(null)} disabled={!shop.isOpen} />
      <CartBar onOpen={() => setCartOpen(true)} />
      <CartDrawer open={cartOpen} onOpenChange={setCartOpen} minOrderSen={shop.minOrderSen} isOpen={shop.isOpen} />
    </div>
  )
}
