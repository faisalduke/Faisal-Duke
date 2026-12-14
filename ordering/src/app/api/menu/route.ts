import { connection, NextResponse } from "next/server"
import { handle } from "@/lib/api"
import { getMenu, getPublicShop } from "@/lib/menu"

export const GET = handle(async () => {
  await connection()
  const [shop, menu] = await Promise.all([getPublicShop(), getMenu()])
  return NextResponse.json({ shop, menu })
})
