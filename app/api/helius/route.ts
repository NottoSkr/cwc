import { handleHeliusWebhook } from '@/lib/alerts'
import { getStore } from '@/lib/store'
import { sendTelegram } from '@/lib/telegram'

export async function POST(request: Request) {
  const body = await request.json().catch(() => [])
  const res = await handleHeliusWebhook(body, request.headers.get('authorization'), {
    secret: process.env.HELIUS_WEBHOOK_SECRET,
    store: getStore(),
    send: sendTelegram,
    baseUrl: process.env.PUBLIC_BASE_URL ?? '',
  })
  return new Response(null, { status: res.status })
}
