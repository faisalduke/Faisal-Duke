import bcrypt from "bcryptjs"
import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle } from "@/lib/api"
import { db } from "@/lib/db"
import { getPublicShop } from "@/lib/menu"
import { publish } from "@/lib/realtime/bus"

const sen = z.number().int().min(0).max(1_000_000)
const schema = z
  .object({
    name: z.string().trim().min(2).max(80),
    isOpen: z.boolean(),
    sstEnabled: z.boolean(),
    sstRateBps: z.number().int().min(0).max(2000),
    packagingFeeSen: sen,
    minOrderSen: sen,
    deliveryRadiusKm: z.number().min(0.5).max(50),
    baseDeliveryFeeSen: sen,
    baseDistanceKm: z.number().min(0).max(50),
    perKmFeeSen: sen,
    freeDeliveryMinSen: sen.nullable(),
    defaultPrepMinutes: z.number().int().min(5).max(120),
    deliveryProvider: z.enum(["INHOUSE", "LALAMOVE"]),
    enabledPaymentMethods: z.array(z.enum(["FPX", "DUITNOW_QR", "TNG_EWALLET", "GRABPAY", "COD"])).min(1),
    newPin: z.string().regex(/^\d{4,8}$/, "PIN is 4-8 digits"),
  })
  .partial()

export const GET = merchantHandle(async () => NextResponse.json(await getPublicShop()))

export const PATCH = merchantHandle(async (req: Request) => {
  const { newPin, ...data } = schema.parse(await req.json())
  await db.shopSettings.update({
    where: { id: 1 },
    data: { ...data, ...(newPin ? { merchantPinHash: await bcrypt.hash(newPin, 10) } : {}) },
  })
  await publish(db, { type: "shop.updated" })
  return NextResponse.json(await getPublicShop())
})
