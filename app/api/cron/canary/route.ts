import { runCanaryCron } from '@/lib/alerts'
import { getStore } from '@/lib/store'
import { sendTelegram } from '@/lib/telegram'
import { fetchTxCount } from '@/lib/bitcoin/client'
import { fetchEvmFingerprint } from '@/lib/evm/client'

export const maxDuration = 60

export async function GET(request: Request) {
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
