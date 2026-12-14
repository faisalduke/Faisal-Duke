import { NextResponse } from "next/server"
import { handle } from "@/lib/api"
import { getMenu, getPublicShop } from "@/lib/menu"

export const GET = handle(async () => {
  const [shop, menu] = await Promise.all([getPublicShop(), getMenu()])
  return NextResponse.json({ shop, menu })
})
