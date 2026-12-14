import { connection } from "next/server"
import { sseResponse } from "@/lib/realtime/bus"

/** Public stream: only menu / open-closed changes. */
export async function GET(req: Request) {
  await connection()
  return sseResponse(req, (e) => e.type === "shop.updated")
}
