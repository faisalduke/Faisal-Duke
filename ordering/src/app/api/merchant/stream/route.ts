import { merchantHandle } from "@/lib/api"
import { sseResponse } from "@/lib/realtime/bus"

export const GET = merchantHandle(async (req: Request) => sseResponse(req, () => true))
