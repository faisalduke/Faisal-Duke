import { NextResponse } from "next/server"
import { merchantHandle } from "@/lib/api"
import { db } from "@/lib/db"
import { publish } from "@/lib/realtime/bus"
import { menuItemSchema, optionGroupsCreate } from "./schema"

export const GET = merchantHandle(async () => {
  const categories = await db.menuCategory.findMany({
    orderBy: { sortOrder: "asc" },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        include: { optionGroups: { orderBy: { sortOrder: "asc" }, include: { options: { orderBy: { sortOrder: "asc" } } } } },
      },
    },
  })
  return NextResponse.json({ categories })
})

export const POST = merchantHandle(async (req: Request) => {
  const { optionGroups = [], ...data } = menuItemSchema.parse(await req.json())
  const last = await db.menuItem.findFirst({ where: { categoryId: data.categoryId }, orderBy: { sortOrder: "desc" } })
  const item = await db.menuItem.create({
    data: { ...data, sortOrder: (last?.sortOrder ?? -1) + 1, optionGroups: { create: optionGroupsCreate(optionGroups) } },
  })
  await publish(db, { type: "shop.updated" })
  return NextResponse.json(item, { status: 201 })
})
