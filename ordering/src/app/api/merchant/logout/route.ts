import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { MERCHANT_COOKIE } from "@/lib/auth/session"

export async function POST() {
  ;(await cookies()).delete(MERCHANT_COOKIE)
  return NextResponse.json({ ok: true })
}
