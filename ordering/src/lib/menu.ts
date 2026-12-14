import { db } from "@/lib/db"

export async function getShopSettings() {
  const s = await db.shopSettings.findUnique({ where: { id: 1 } })
  if (!s) throw new Error("Shop settings missing. Run `npm run db:seed`.")
  return s
}

/** Public-safe settings (no PIN hash). */
export async function getPublicShop() {
  const { merchantPinHash: _pin, ...rest } = await getShopSettings()
  void _pin
  return rest
}

export async function getMenu() {
  return db.menuCategory.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    include: {
      items: {
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          optionGroups: {
            orderBy: { sortOrder: "asc" },
            include: { options: { orderBy: { sortOrder: "asc" } } },
          },
        },
      },
    },
  })
}

export type MenuData = Awaited<ReturnType<typeof getMenu>>
export type MenuItemData = MenuData[number]["items"][number]
