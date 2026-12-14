import { NextResponse } from "next/server"
import { merchantHandle } from "@/lib/api"
import { listBoardOrders } from "@/lib/orders/queries"

export const GET = merchantHandle(async () => {
  return NextResponse.json({ orders: await listBoardOrders(), serverTime: new Date().toISOString() })
})
