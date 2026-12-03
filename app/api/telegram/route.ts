import { handleTelegramUpdate } from '@/lib/telegram'
import { getStore, getKV } from '@/lib/store'
import { sendTelegram } from '@/lib/telegram'
import { syncHeliusAddresses } from '@/lib/helius-sync'
import { fetchTokenAccounts } from '@/lib/solana/client'

export async function POST(request: Request) {
  const update = await request.json().catch(() => null)
  const store = getStore()
  try {
    const res = await handleTelegramUpdate(update, request.headers.get('x-telegram-bot-api-secret-token'), {
      secret: process.env.TELEGRAM_WEBHOOK_SECRET,
      store,
      send: sendTelegram,
      sync: () => syncHeliusAddresses(store, process.env, getKV()),
      tokenAccounts: (a) => fetchTokenAccounts(a, `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY ?? ''}`),
    })
    return new Response(null, { status: res.status })
  } catch (e) {
    console.error('telegram update failed', e)
    // 200 so Telegram doesn't retry forever; the error is logged.
    return new Response(null, { status: 200 })
  }
}
