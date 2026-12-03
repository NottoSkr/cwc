import { handleScanRequest } from '@/lib/scan'
import { clientIp } from '@/lib/ratelimit'

export const maxDuration = 60

export async function POST(request: Request) {
  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Send JSON with an address.' }, { status: 400 })
  }
  const res = await handleScanRequest(body, clientIp(request.headers))
  return Response.json(res.body, { status: res.status })
}
