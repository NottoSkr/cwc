import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createStore, type KV } from '@/lib/store'
import { handleHeliusWebhook, runCanaryCron } from '@/lib/alerts'
import { syncHeliusAddresses } from '@/lib/helius-sync'

function fakeKV(): KV {
  const data = new Map<string, any>()
  return {
    async get(k) { return data.has(k) ? structuredClone(data.get(k)) : null },
    async set(k, v) { data.set(k, structuredClone(v)); return 'OK' },
    async del(k) { data.delete(k); return 1 },
    async sadd(k, m) { const s: Set<string> = data.get(k) ?? new Set(); s.add(m); data.set(k, s); return 1 },
    async srem(k, m) { (data.get(k) as Set<string> | undefined)?.delete(m); return 1 },
    async smembers(k) { return [...((data.get(k) as Set<string>) ?? [])] },
  }
}

const SOL = 'So11111111111111111111111111111111111111112'
const BTC = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const BTC2 = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'
const BASE = 'https://check.example'
let store: ReturnType<typeof createStore>
let send: any

beforeEach(() => { store = createStore(fakeKV()); send = vi.fn(async () => {}) })
afterEach(() => vi.unstubAllGlobals())

async function linked(chain: 'solana' | 'bitcoin' | 'evm', address: string, chatId: number) {
  const w = await store.createWatch(chain, address)
  await store.linkChat(w.id, chatId)
  return w
}

describe('helius webhook', () => {
  it('401 on wrong auth', async () => {
    expect((await handleHeliusWebhook([], 'nope', { secret: 'h', store, send, baseUrl: BASE })).status).toBe(401)
  })
  it('alerts each linked chat once per touched watched address', async () => {
    await linked('solana', SOL, 1)
    await linked('solana', SOL, 2)
    const body = [{ transaction: { signatures: ['SIG1'], message: { accountKeys: ['X', SOL] } }, meta: { loadedAddresses: { writable: [], readonly: [] } } }]
    const r = await handleHeliusWebhook(body, 'h', { secret: 'h', store, send, baseUrl: BASE })
    expect(r.status).toBe(200)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[0][1]).toContain(`${BASE}/rescue`)
    expect(send.mock.calls[0][1]).toContain('https://solscan.io/tx/SIG1')
  })
})

describe('canary cron', () => {
  it('401 on wrong auth', async () => {
    expect((await runCanaryCron('Bearer x', { secret: 'c', store, send, baseUrl: BASE, btcCount: vi.fn(), evmCount: vi.fn() })).status).toBe(401)
  })
  it('first run stores counts, later increase alerts, one failure does not stop others', async () => {
    const a = await linked('bitcoin', BTC, 7)
    await linked('bitcoin', BTC2, 8)
    await linked('evm', '0x742d35cc6634c0532925a3b844bc454e4438f44e', 9)
    let n = 1
    const btcCount = vi.fn(async (addr: string) => { if (addr === BTC2) throw new Error('429'); return n })
    const evmCount = vi.fn(async () => 0)
    const deps = { secret: 'c', store, send, baseUrl: BASE, btcCount, evmCount }
    await runCanaryCron('Bearer c', deps)
    expect(send).not.toHaveBeenCalled()
    expect((await store.getWatch(a.id))!.lastTxCount).toBe(1)
    n = 2
    await runCanaryCron('Bearer c', deps)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toBe(7)
    expect(send.mock.calls[0][1]).toContain(`https://mempool.space/address/${BTC}`)
    expect(evmCount).toHaveBeenCalledTimes(2)
  })
})

describe('syncHeliusAddresses', () => {
  it('PUTs the linked solana addresses with the auth header', async () => {
    await linked('solana', SOL, 1)
    const f = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', f)
    await syncHeliusAddresses(store, { HELIUS_API_KEY: 'k', HELIUS_WEBHOOK_ID: 'w', HELIUS_WEBHOOK_SECRET: 'h', PUBLIC_BASE_URL: BASE })
    const [url, init] = f.mock.calls[0] as any
    expect(url).toBe('https://api.helius.xyz/v0/webhooks/w?api-key=k')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({ webhookURL: `${BASE}/api/helius`, webhookType: 'raw', transactionTypes: ['ANY'], accountAddresses: [SOL], authHeader: 'h' })
  })
})
