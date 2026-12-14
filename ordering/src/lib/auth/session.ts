import { SignJWT, jwtVerify } from "jose"

const secret = () => {
  const s = process.env.SESSION_SECRET
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars)")
  return new TextEncoder().encode(s)
}

export const MERCHANT_COOKIE = "merchant_session"
export const MERCHANT_SESSION_HOURS = 12

export async function signToken(payload: Record<string, unknown>, expiresIn: string) {
  return new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(expiresIn).sign(secret())
}

export async function verifyToken<T extends Record<string, unknown>>(token: string | undefined | null): Promise<T | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] })
    return payload as T
  } catch {
    return null
  }
}
