import { describe, it, expect, vi, afterEach } from 'vitest'
import { createStore, type KV } from '@/lib/store'
import { syncHeliusAddresses } from '@/lib/helius-sync'
import { ensureTelegramWebhook } from '@/lib/telegram'

function fakeKV(): KV {
  const m = new Map<string, any>()
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null },
    async set(k, v) { m.set(k, structuredClone(v)); return 'OK' },
    async del(k) { m.delete(k); return 1 },
    async sadd(k, x) { const s: Set<string> = m.get(k) ?? new Set(); s.add(x); m.set(k, s); return 1 },
    async srem(k, x) { (m.get(k) as Set<string> | undefined)?.delete(x); return 1 },
    async smembers(k) { return [...((m.get(k) as Set<string>) ?? [])] },
  }
}
const SOL = 'So11111111111111111111111111111111111111112'
const ENV = { HELIUS_API_KEY: 'k', HELIUS_WEBHOOK_SECRET: 'h', PUBLIC_BASE_URL: 'https://x.app' }
afterEach(() => vi.unstubAllGlobals())

describe('helius webhook auto-create', () => {
  it('creates the webhook on first sync, saves its id, then updates it', async () => {
    const kv = fakeKV()
    const store = createStore(kv)
    const w = await store.createWatch('solana', SOL)
    await store.linkChat(w.id, 1)
    const f = vi.fn(async (url: string, init: any) => Response.json(init.method === 'POST' ? { webhookID: 'wh_1' } : {}))
    vi.stubGlobal('fetch', f)
    await syncHeliusAddresses(store, ENV, kv)
    expect(f.mock.calls[0][0]).toBe('https://api.helius.xyz/v0/webhooks?api-key=k')
    expect((f.mock.calls[0][1] as any).method).toBe('POST')
    await syncHeliusAddresses(store, ENV, kv)
    expect(f.mock.calls[1][0]).toBe('https://api.helius.xyz/v0/webhooks/wh_1?api-key=k')
    expect((f.mock.calls[1][1] as any).method).toBe('PUT')
  })
  it('does nothing when there are no addresses and no webhook yet', async () => {
    const kv = fakeKV()
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    await syncHeliusAddresses(createStore(kv), ENV, kv)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('telegram webhook auto-register', () => {
  it('registers once with the secret, then skips', async () => {
    const kv = fakeKV()
    const f = vi.fn(async () => Response.json({ ok: true }))
    vi.stubGlobal('fetch', f)
    const env = { TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_WEBHOOK_SECRET: 'S', PUBLIC_BASE_URL: 'https://x.app' }
    await ensureTelegramWebhook(kv, env)
    await ensureTelegramWebhook(kv, env)
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0] as any
    expect(url).toBe('https://api.telegram.org/botT/setWebhook')
    expect(JSON.parse(init.body)).toEqual({ url: 'https://x.app/api/telegram', secret_token: 'S', allowed_updates: ['message'] })
  })
})
