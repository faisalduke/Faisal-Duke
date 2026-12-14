import { NextResponse, type NextRequest } from "next/server"
import { MERCHANT_COOKIE, verifyToken } from "@/lib/auth/session"

/** Optimistic auth gate for the merchant area. Route handlers re-check the session. */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname === "/merchant/login" || pathname === "/api/merchant/login") return NextResponse.next()

  const session = await verifyToken<{ role: string }>(request.cookies.get(MERCHANT_COOKIE)?.value)
  if (session?.role === "merchant") return NextResponse.next()

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Merchant login required" }, { status: 401 })
  }
  const url = new URL("/merchant/login", request.url)
  url.searchParams.set("next", pathname)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ["/merchant/:path*", "/api/merchant/:path*"],
}
