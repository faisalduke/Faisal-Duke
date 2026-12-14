import bcrypt from "bcryptjs"
import { randomInt } from "node:crypto"
import { db } from "@/lib/db"
import { signToken, verifyToken } from "@/lib/auth/session"
import { HttpError } from "@/lib/api"
import { rateLimit } from "@/lib/auth/merchant"

export interface OtpSender {
  readonly sandbox: boolean
  send(phoneE164: string, message: string): Promise<void>
}

/** Sandbox sender: nothing is sent; the code is returned to the UI. Swap in an SMS provider here. */
export const sandboxSender: OtpSender = {
  sandbox: true,
  async send(phone, message) {
    console.info(`[sms:sandbox] to ${phone}: ${message}`)
  },
}

export const otpSender: OtpSender = sandboxSender

const OTP_TTL_MS = 5 * 60 * 1000

export async function sendOtp(phone: string) {
  if (!rateLimit(`otp:${phone}`, 5, 60 * 60 * 1000)) {
    throw new HttpError(429, "Too many codes requested. Please try again later.")
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  await db.otpCode.create({
    data: { phone, codeHash: await bcrypt.hash(code, 8), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  })
  await otpSender.send(phone, `Your Warung Deuk verification code is ${code}. Valid for 5 minutes.`)
  return { sandboxCode: otpSender.sandbox ? code : undefined }
}

export async function verifyOtp(phone: string, code: string) {
  const otp = await db.otpCode.findFirst({
    where: { phone, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  })
  if (!otp) throw new HttpError(400, "Code expired. Please request a new one.")
  if (otp.attempts >= 5) throw new HttpError(429, "Too many attempts. Please request a new code.")
  const ok = await bcrypt.compare(code, otp.codeHash)
  if (!ok) {
    await db.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } })
    throw new HttpError(400, "Incorrect code.")
  }
  await db.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } })
  return signToken({ purpose: "phone", phone }, "30m")
}

export async function verifyPhoneToken(token: string | undefined, phone: string) {
  const payload = await verifyToken<{ purpose: string; phone: string }>(token)
  return payload?.purpose === "phone" && payload.phone === phone
}
