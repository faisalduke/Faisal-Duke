import { Suspense } from "react"
import { Storefront } from "@/components/store/storefront"
import { getMenu, getPublicShop } from "@/lib/menu"

async function StoreLoader() {
  const [shop, menu] = await Promise.all([getPublicShop(), getMenu()])
  return <Storefront shop={shop} menu={menu} />
}

function MenuSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-44 bg-primary/80" />
      <div className="mx-auto grid max-w-5xl gap-3 p-4 sm:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-28 rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  )
}

export default function HomePage() {
  return (
    <Suspense fallback={<MenuSkeleton />}>
      <StoreLoader />
    </Suspense>
  )
}
