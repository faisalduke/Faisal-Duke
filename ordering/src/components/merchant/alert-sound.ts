"use client"

/** Two-tone chime via Web Audio (no asset needed). Browsers require a user gesture before first play. */
let ctx: AudioContext | null = null

export function unlockAudio() {
  ctx ??= new AudioContext()
  if (ctx.state === "suspended") void ctx.resume()
  return ctx.state !== "closed"
}

export function audioReady() {
  return !!ctx && ctx.state === "running"
}

export function playChime() {
  if (!ctx || ctx.state !== "running") return false
  const now = ctx.currentTime
  ;[
    [880, 0],
    [1320, 0.18],
    [880, 0.5],
    [1320, 0.68],
  ].forEach(([freq, at]) => {
    const osc = ctx!.createOscillator()
    const gain = ctx!.createGain()
    osc.type = "sine"
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, now + at)
    gain.gain.exponentialRampToValueAtTime(0.4, now + at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.25)
    osc.connect(gain).connect(ctx!.destination)
    osc.start(now + at)
    osc.stop(now + at + 0.3)
  })
  return true
}
