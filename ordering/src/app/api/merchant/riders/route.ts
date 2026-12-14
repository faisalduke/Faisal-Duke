import { NextResponse } from "next/server"
import { z } from "zod"
import { merchantHandle, HttpError } from "@/lib/api"
import { db } from "@/lib/db"
import { lalamoveProvider } from "@/lib/delivery/lalamove/adapter"
import { normalizeMyPhone } from "@/lib/phone"

export const GET = merchantHandle(async () => {
  const riders = await db.inHouseRider.findMany({ where: { isActive: true }, orderBy: { name: "asc" } })
  return NextResponse.json({ riders, lalamoveLive: lalamoveProvider().isLive })
})

const schema = z.object({
  name: z.string().trim().min(2).max(60),
  phone: z.string(),
  vehiclePlate: z.string().trim().min(3).max(12).transform((s) => s.toUpperCase()),
})

export const POST = merchantHandle(async (req: Request) => {
  const body = schema.parse(await req.json())
  const phone = normalizeMyPhone(body.phone)
  if (!phone) throw new HttpError(400, "Invalid Malaysian phone number")
  return NextResponse.json(await db.inHouseRider.create({ data: { ...body, phone } }), { status: 201 })
})
