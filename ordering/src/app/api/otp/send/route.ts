import { NextResponse } from "next/server"
import { z } from "zod"
import { handle, HttpError } from "@/lib/api"
import { normalizeMyPhone } from "@/lib/phone"
import { sendOtp } from "@/lib/sms"

export const POST = handle(async (req: Request) => {
  const { phone } = z.object({ phone: z.string() }).parse(await req.json())
  const e164 = normalizeMyPhone(phone)
  if (!e164) throw new HttpError(400, "Enter a valid Malaysian mobile number, e.g. 012-3456789")
  const res = await sendOtp(e164)
  return NextResponse.json({ sent: true, ...res })
})
