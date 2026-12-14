import { NextResponse } from "next/server"
import { handleLalamoveWebhook, type LalamoveWebhookBody } from "@/lib/delivery/lalamove/webhook"

export async function POST(req: Request) {
  let body: LalamoveWebhookBody = {}
  try {
    const text = await req.text()
    body = text ? JSON.parse(text) : {}
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 })
  }
  try {
    const res = await handleLalamoveWebhook(body)
    return NextResponse.json({ message: res.message }, { status: res.status })
  } catch (e) {
    console.error("[lalamove-webhook]", e)
    // 5xx makes Lalamove retry later
    return NextResponse.json({ error: "temporary failure" }, { status: 500 })
  }
}
