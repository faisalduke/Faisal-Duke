import { connection, NextResponse } from "next/server"
import { ZodError } from "zod"

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message)
  }
}

/**
 * Wraps a route handler, mapping known errors to JSON responses. Handlers are
 * always per-request (`connection()` runs outside the try so Next.js's own
 * prerender signal is never swallowed).
 */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    await connection()
    try {
      return await fn(...args)
    } catch (err) {
      if (err instanceof ZodError) {
        return NextResponse.json({ error: "Please check the highlighted fields.", issues: err.flatten() }, { status: 400 })
      }
      const status = (err as { status?: number }).status
      if (typeof status === "number" && status >= 400 && status < 500) {
        return NextResponse.json({ error: (err as Error).message, details: (err as HttpError).details }, { status })
      }
      console.error(err)
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 })
    }
  }
}

/** Like `handle`, but requires a merchant session first. */
export function merchantHandle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return handle(async (...args: A) => {
    const { requireMerchant } = await import("@/lib/auth/merchant")
    await requireMerchant()
    return fn(...args)
  })
}
