import { z } from "zod"

const sen = z.number().int().min(0).max(1_000_000)

export const optionGroupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  minSelect: z.number().int().min(0).max(10),
  maxSelect: z.number().int().min(1).max(20),
  options: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        priceDeltaSen: sen,
        isDefault: z.boolean().default(false),
        isAvailable: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(20),
})

export const menuItemSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().nullable(),
  priceSen: sen.min(1),
  isAvailable: z.boolean().default(true),
  isActive: z.boolean().default(true),
  isSpicy: z.boolean().default(false),
  optionGroups: z.array(optionGroupSchema).max(10).optional(),
})

export function optionGroupsCreate(groups: z.infer<typeof optionGroupSchema>[]) {
  return groups.map((g, gi) => ({
    name: g.name,
    minSelect: Math.min(g.minSelect, g.maxSelect),
    maxSelect: g.maxSelect,
    sortOrder: gi,
    options: { create: g.options.map((o, oi) => ({ ...o, sortOrder: oi })) },
  }))
}
