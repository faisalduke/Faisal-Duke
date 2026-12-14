import { EventEmitter } from "node:events"
import { Client } from "pg"
import { Prisma } from "@prisma/client"

/**
 * Realtime fan-out backed by Postgres LISTEN/NOTIFY, so every app instance
 * receives every event. Publishing inside a Prisma transaction means the
 * notification is only delivered if the transaction commits.
 */
export const CHANNEL = "order_events"

export type RealtimeEvent = {
  type: "order.created" | "order.updated" | "dispatch.updated" | "dispatch.alert" | "shop.updated"
  orderId?: string
  orderNumber?: string
  status?: string
  message?: string
  at: string
}

type Tx = Prisma.TransactionClient | { $executeRaw: Prisma.TransactionClient["$executeRaw"] }

export async function publish(tx: Tx, event: Omit<RealtimeEvent, "at">) {
  const payload = JSON.stringify({ ...event, at: new Date().toISOString() })
  await tx.$executeRaw`SELECT pg_notify(${CHANNEL}, ${payload})`
}

type BusState = { emitter: EventEmitter; client: Client | null; connecting: Promise<void> | null }
const g = globalThis as unknown as { __orderBus?: BusState }
const state: BusState = (g.__orderBus ??= { emitter: new EventEmitter().setMaxListeners(0), client: null, connecting: null })

async function ensureListening() {
  if (state.client) return
  if (state.connecting) return state.connecting
  state.connecting = (async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL })
    client.on("notification", (msg) => {
      if (msg.channel !== CHANNEL || !msg.payload) return
      try {
        state.emitter.emit("event", JSON.parse(msg.payload) as RealtimeEvent)
      } catch {
        /* ignore malformed */
      }
    })
    const reset = () => {
      state.client = null
      state.connecting = null
      client.removeAllListeners()
      client.end().catch(() => {})
    }
    client.on("error", reset)
    client.on("end", reset)
    await client.connect()
    await client.query(`LISTEN ${CHANNEL}`)
    state.client = client
  })().finally(() => {
    state.connecting = null
  })
  return state.connecting
}

export async function subscribe(listener: (e: RealtimeEvent) => void): Promise<() => void> {
  await ensureListening()
  state.emitter.on("event", listener)
  return () => state.emitter.off("event", listener)
}

/** Builds an SSE Response that forwards matching events, with heartbeats. */
export function sseResponse(request: Request, filter: (e: RealtimeEvent) => boolean): Response {
  const encoder = new TextEncoder()
  let cleanup = () => {}
  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          cleanup()
        }
      }
      send(`retry: 3000\n: connected\n\n`)
      let unsubscribe = () => {}
      try {
        unsubscribe = await subscribe((e) => {
          if (filter(e)) send(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
        })
      } catch {
        send(`event: error\ndata: {"message":"realtime unavailable"}\n\n`)
        controller.close()
        return
      }
      const heartbeat = setInterval(() => send(`: ping\n\n`), 15000)
      cleanup = () => {
        clearInterval(heartbeat)
        unsubscribe()
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }
      request.signal.addEventListener("abort", cleanup)
    },
    cancel() {
      cleanup()
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
