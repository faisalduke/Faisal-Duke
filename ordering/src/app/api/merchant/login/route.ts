import bcrypt from "bcryptjs"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { z } from "zod"
import { handle, HttpError } from "@/lib/api"
import { rateLimit } from "@/lib/auth/merchant"
import { MERCHANT_COOKIE, MERCHANT_SESSION_HOURS, signToken } from "@/lib/auth/session"
import { getShopSettings } from "@/lib/menu"

export const POST = handle(async (req: Request) => {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  if (!rateLimit(`pin:${ip}`, 5, 15 * 60 * 1000)) {
    throw new HttpError(429, "Too many attempts. Try again in 15 minutes.")
  }
  const { pin } = z.object({ pin: z.string().regex(/^\d{4,8}$/, "PIN is 4-8 digits") }).parse(await req.json())
  const shop = await getShopSettings()
  if (!(await bcrypt.compare(pin, shop.merchantPinHash))) throw new HttpError(401, "Incorrect PIN")
  const token = await signToken({ role: "merchant" }, `${MERCHANT_SESSION_HOURS}h`)
  ;(await cookies()).set(MERCHANT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MERCHANT_SESSION_HOURS * 3600,
  })
  return NextResponse.json({ ok: true })
})
