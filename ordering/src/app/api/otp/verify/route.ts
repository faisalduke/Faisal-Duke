import { NextResponse } from "next/server"
import { z } from "zod"
import { handle, HttpError } from "@/lib/api"
import { normalizeMyPhone } from "@/lib/phone"
import { verifyOtp } from "@/lib/sms"

export const POST = handle(async (req: Request) => {
  const { phone, code } = z.object({ phone: z.string(), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }).parse(await req.json())
  const e164 = normalizeMyPhone(phone)
  if (!e164) throw new HttpError(400, "Invalid phone number")
  const phoneToken = await verifyOtp(e164, code)
  return NextResponse.json({ phoneToken })
})
