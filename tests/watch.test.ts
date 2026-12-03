import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createStore, type KV } from '@/lib/store'
import { handleTelegramUpdate } from '@/lib/telegram'
import { handleWatchRequest } from '@/lib/watch'

function fakeKV(): KV & { data: Map<string, any> } {
  const data = new Map<string, any>()
  return {
    data,
    async get(k) { return data.has(k) ? structuredClone(data.get(k)) : null },
    async set(k, v) { data.set(k, structuredClone(v)); return 'OK' },
    async del(k) { data.delete(k); return 1 },
    async sadd(k, m) { const s: Set<string> = data.get(k) ?? new Set(); s.add(m); data.set(k, s); return 1 },
    async srem(k, m) { const s: Set<string> | undefined = data.get(k); s?.delete(m); return 1 },
    async smembers(k) { return [...((data.get(k) as Set<string>) ?? [])] },
  }
}

const SOL = 'So11111111111111111111111111111111111111112'
const SECRET = 's3cret'
let kv: ReturnType<typeof fakeKV>
let store: ReturnType<typeof createStore>
let send: ReturnType<typeof vi.fn>
let sync: ReturnType<typeof vi.fn>

beforeEach(() => {
  kv = fakeKV()
  store = createStore(kv)
  send = vi.fn(async () => {})
  sync = vi.fn(async () => {})
})

const update = (text: string, chatId = 42) => ({ message: { chat: { id: chatId }, text } })

describe('watch + telegram', () => {
  it('rejects a bad webhook secret', async () => {
    const r = await handleTelegramUpdate(update('/start x'), 'wrong', { secret: SECRET, store, send, sync })
    expect(r.status).toBe(401)
    expect(send).not.toHaveBeenCalled()
  })
  it('links a chat with /start <id> and confirms', async () => {
    const w = await store.createWatch('solana', SOL)
    const r = await handleTelegramUpdate(update(`/start ${w.id}`), SECRET, { secret: SECRET, store, send, sync })
    expect(r.status).toBe(200)
    expect(send).toHaveBeenCalledWith(42, expect.stringContaining('✅ Canary on.'))
    expect((await store.watchesForAddress('solana', SOL)).map((x) => x.chatId)).toEqual([42])
    expect(await store.solanaAddresses()).toEqual([SOL])
    expect(sync).toHaveBeenCalledTimes(1)
  })
  it('unknown id gets the expiry message', async () => {
    await handleTelegramUpdate(update('/start nope'), SECRET, { secret: SECRET, store, send, sync })
    expect(send).toHaveBeenCalledWith(42, 'That link expired. Make a new one on the site.')
  })
  it('/stop removes the chat watches', async () => {
    const w = await store.createWatch('bitcoin', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')
    await handleTelegramUpdate(update(`/start ${w.id}`), SECRET, { secret: SECRET, store, send, sync })
    await handleTelegramUpdate(update('/stop'), SECRET, { secret: SECRET, store, send, sync })
    expect(await store.linkedWatches('bitcoin')).toEqual([])
  })
  it('POST /api/watch returns a telegram deep link', async () => {
    const r = await handleWatchRequest({ address: ` ${SOL} ` }, '1.1.1.1', { store, limiter: null, botUsername: 'ColdCheckBot' })
    expect(r.status).toBe(200)
    expect((r.body as any).telegramLink).toMatch(/^https:\/\/t\.me\/ColdCheckBot\?start=[0-9a-f-]{36}$/)
  })
  it('POST /api/watch rejects bad addresses', async () => {
    const r = await handleWatchRequest({ address: 'nope' }, '1.1.1.1', { store, limiter: null, botUsername: 'B' })
    expect(r.status).toBe(400)
  })
})
