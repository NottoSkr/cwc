import type { KV, Store } from '@/lib/store'
import { createHash } from 'node:crypto'
import { short } from '@/lib/checks/common'

export async function sendTelegram(chatId: number, text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN missing')
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  })
  if (!res.ok) throw new Error(`telegram sendMessage HTTP ${res.status}`)
}

const CHAIN = { solana: 'Solana', bitcoin: 'Bitcoin', evm: 'Ethereum/Base/BNB/Arbitrum' } as const

const HELP = "Hi! I'm the Cold Wallet Check canary. Scan a wallet on the website and tap \"Turn on alerts\" to link it here. Send /stop to turn off all alerts."

export interface TelegramDeps {
  secret: string | undefined
  store: Store
  send: (chatId: number, text: string) => Promise<void>
  sync: () => Promise<void>
  /** Solana token accounts owned by a wallet, so drains from them trigger alerts too. */
  tokenAccounts?: (address: string) => Promise<string[]>
}

async function safeSync(deps: TelegramDeps) {
  try {
    await deps.sync()
  } catch (e) {
    console.error('helius sync failed', e)
  }
}

export async function handleTelegramUpdate(update: any, headerSecret: string | null, deps: TelegramDeps): Promise<{ status: number }> {
  if (!deps.secret || headerSecret !== deps.secret) return { status: 401 }
  const chatId: number | undefined = update?.message?.chat?.id
  const text: string = (update?.message?.text ?? '').trim()
  if (typeof chatId !== 'number' || !text) return { status: 200 }

  const start = text.match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/)
  if (start) {
    if (!start[1]) {
      await deps.send(chatId, HELP)
      return { status: 200 }
    }
    const w = await deps.store.linkChat(start[1], chatId)
    if (!w) {
      await deps.send(chatId, 'That link expired. Make a new one on the site.')
      return { status: 200 }
    }
    if (w.chain === 'solana' && deps.tokenAccounts) {
      try {
        await deps.store.addExtras(w.id, await deps.tokenAccounts(w.address))
      } catch (e) {
        console.error('token account lookup failed', e)
      }
    }
    await deps.send(chatId, `✅ Canary on. I'll message you the moment ${short(w.address)} (${CHAIN[w.chain]}) changes. Send /stop to turn alerts off.`)
    if (w.chain === 'solana') await safeSync(deps)
    return { status: 200 }
  }
  if (/^\/stop(?:@\w+)?$/.test(text)) {
    const removed = await deps.store.unlinkChat(chatId)
    await deps.send(chatId, removed.length ? `Alerts off for ${removed.length} wallet(s).` : "You don't have any alerts on.")
    if (removed.some((w) => w.chain === 'solana')) await safeSync(deps)
    return { status: 200 }
  }
  await deps.send(chatId, HELP)
  return { status: 200 }
}

/** Registers the bot's webhook with Telegram once (re-registers if the URL or secret changes). */
export async function ensureTelegramWebhook(kv: KV, env: Record<string, string | undefined> = process.env): Promise<void> {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, PUBLIC_BASE_URL } = env
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_WEBHOOK_SECRET || !PUBLIC_BASE_URL) return
  const url = `${PUBLIC_BASE_URL}/api/telegram`
  const fingerprint = createHash('sha256').update(`${TELEGRAM_BOT_TOKEN}|${TELEGRAM_WEBHOOK_SECRET}|${url}`).digest('hex')
  if ((await kv.get<string>('setup:telegram')) === fingerprint) return
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, secret_token: TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message'] }),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.ok) throw new Error(`telegram setWebhook failed: HTTP ${res.status}`)
  await kv.set('setup:telegram', fingerprint)
}
