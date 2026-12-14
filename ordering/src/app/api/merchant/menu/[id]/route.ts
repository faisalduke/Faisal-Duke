import { NextResponse } from "next/server"
import { merchantHandle } from "@/lib/api"
import { db } from "@/lib/db"
import { publish } from "@/lib/realtime/bus"
import { menuItemSchema, optionGroupsCreate } from "../schema"

/** Partial update. `optionGroups`, when given, replaces all groups. */
export const PATCH = merchantHandle(async (req: Request, ctx: RouteContext<"/api/merchant/menu/[id]">) => {
  const { id } = await ctx.params
  const { optionGroups, ...data } = menuItemSchema.partial().parse(await req.json())
  const item = await db.$transaction(async (tx) => {
    if (optionGroups) {
      await tx.menuOptionGroup.deleteMany({ where: { menuItemId: id } })
    }
    return tx.menuItem.update({
      where: { id },
      data: { ...data, ...(optionGroups ? { optionGroups: { create: optionGroupsCreate(optionGroups) } } : {}) },
    })
  })
  await publish(db, { type: "shop.updated" })
  return NextResponse.json(item)
})

/** Soft delete: hidden from the menu, kept for order history. */
export const DELETE = merchantHandle(async (_req: Request, ctx: RouteContext<"/api/merchant/menu/[id]">) => {
  const { id } = await ctx.params
  await db.menuItem.update({ where: { id }, data: { isActive: false } })
  await publish(db, { type: "shop.updated" })
  return NextResponse.json({ ok: true })
})
