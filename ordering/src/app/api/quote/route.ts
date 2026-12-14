import { NextResponse } from "next/server"
import { z } from "zod"
import { handle } from "@/lib/api"
import { postcodeSchema } from "@/lib/address"
import { quoteForPostcode } from "@/lib/orders/create"

const schema = z.object({ postcode: postcodeSchema, subtotalSen: z.number().int().min(0).default(0) })

export const POST = handle(async (req: Request) => {
  const { postcode, subtotalSen } = schema.parse(await req.json())
  const q = await quoteForPostcode(postcode, subtotalSen)
  const geo = q.geo ? { area: q.geo.area, city: q.geo.city, state: q.geo.state } : null
  if (!q.deliverable) return NextResponse.json({ deliverable: false, reason: q.reason, geo })
  return NextResponse.json({ deliverable: true, distanceKm: q.distanceKm, feeSen: q.feeSen, isFree: q.isFree, geo })
})
