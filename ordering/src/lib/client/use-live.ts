"use client"

import { useEffect, useRef, useState } from "react"

export type LiveEvent = { type: string; orderId?: string; orderNumber?: string; status?: string; message?: string }

/**
 * Subscribes to an SSE endpoint and calls `onEvent` for each event. If the
 * stream drops, falls back to calling `onPoll` every `pollMs` until it reconnects.
 * Returns the connection mode for display.
 */
export function useLive(
  url: string | null,
  handlers: { onEvent: (e: LiveEvent) => void; onPoll: () => void },
  pollMs = 5000,
) {
  const [mode, setMode] = useState<"connecting" | "live" | "polling">("connecting")
  const ref = useRef(handlers)
  useEffect(() => {
    ref.current = handlers
  })

  useEffect(() => {
    if (!url) return
    let es: EventSource | null = null
    let poll: ReturnType<typeof setInterval> | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    let closed = false

    const startPolling = () => {
      setMode("polling")
      if (!poll) poll = setInterval(() => ref.current.onPoll(), pollMs)
    }
    const stopPolling = () => {
      if (poll) clearInterval(poll)
      poll = null
    }
    const connect = () => {
      if (closed) return
      es = new EventSource(url)
      es.onopen = () => {
        setMode("live")
        stopPolling()
        ref.current.onPoll() // catch up on anything missed while disconnected
      }
      const forward = (ev: MessageEvent) => {
        try {
          ref.current.onEvent(JSON.parse(ev.data))
        } catch {
          /* ignore */
        }
      }
      for (const t of ["order.created", "order.updated", "dispatch.updated", "dispatch.alert", "shop.updated"]) {
        es.addEventListener(t, forward)
      }
      es.onerror = () => {
        es?.close()
        startPolling()
        retry = setTimeout(connect, 10000)
      }
    }
    connect()
    return () => {
      closed = true
      es?.close()
      stopPolling()
      if (retry) clearTimeout(retry)
    }
  }, [url, pollMs])

  return mode
}
