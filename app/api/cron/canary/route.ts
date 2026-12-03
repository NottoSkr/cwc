import { runCanaryCron } from '@/lib/alerts'
import { getStore, getKV } from '@/lib/store'
import { sendTelegram, ensureTelegramWebhook } from '@/lib/telegram'
import { fetchTxCount } from '@/lib/bitcoin/client'
import { fetchEvmFingerprint } from '@/lib/evm/client'

export const maxDuration = 60

export async function GET(request: Request) {
  if (process.env.CRON_SECRET && request.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`) {
    // First runs after deploy: connect the Telegram bot automatically.
    await ensureTelegramWebhook(getKV()).catch((e) => console.error('telegram setup failed', e))
  }
  const res = await runCanaryCron(request.headers.get('authorization'), {
    secret: process.env.CRON_SECRET,
    store: getStore(),
    send: sendTelegram,
    baseUrl: process.env.PUBLIC_BASE_URL ?? '',
    btcCount: (a) => fetchTxCount(a),
    evmCount: (a) => fetchEvmFingerprint(a),
  })
  return Response.json(res, { status: res.status })
}
