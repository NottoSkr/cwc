import { handleWatchRequest } from '@/lib/watch'
import { getStore } from '@/lib/store'
import { getLimiter, clientIp } from '@/lib/ratelimit'

export async function POST(request: Request) {
  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Send JSON with an address.' }, { status: 400 })
  }
  const res = await handleWatchRequest(body, clientIp(request.headers), {
    store: getStore(),
    limiter: getLimiter(),
    botUsername: process.env.TELEGRAM_BOT_USERNAME,
  })
  return Response.json(res.body, { status: res.status })
}
