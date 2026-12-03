import { Redis } from '@upstash/redis'
import type { Chain } from '@/lib/types'

export interface Watch {
  id: string
  chain: Chain
  address: string
  chatId?: number
  createdAt: string
  /** Last canary reading (BTC tx count or EVM fingerprint). */
  lastTxCount?: number | string
  /** Extra Solana addresses watched for this wallet (its token accounts). */
  extra?: string[]
}

/** The slice of the Upstash Redis client we use (easy to fake in tests). */
export interface KV {
  get<T = unknown>(key: string): Promise<T | null>
  set(key: string, value: unknown, opts?: { ex?: number }): Promise<unknown>
  del(key: string): Promise<unknown>
  sadd(key: string, member: string): Promise<unknown>
  srem(key: string, member: string): Promise<unknown>
  smembers(key: string): Promise<string[]>
}

const PENDING_TTL = 60 * 60 * 24 // unlinked watch links expire after a day

const kWatch = (id: string) => `watch:${id}`
const kAddr = (chain: Chain, address: string) => `addr:${chain}:${address}`
const kChain = (chain: Chain) => `chain:${chain}:watches`
const kChat = (chatId: number) => `chat:${chatId}`

export function createStore(kv: KV) {
  async function getWatch(id: string): Promise<Watch | null> {
    return /^[0-9a-f-]{36}$/.test(id) ? kv.get<Watch>(kWatch(id)) : null
  }
  async function many(ids: string[]): Promise<Watch[]> {
    const ws = await Promise.all(ids.map((id) => kv.get<Watch>(kWatch(id))))
    return ws.filter((w): w is Watch => !!w && typeof w.chatId === 'number')
  }
  return {
    getWatch,
    async createWatch(chain: Chain, address: string): Promise<Watch> {
      const w: Watch = { id: crypto.randomUUID(), chain, address, createdAt: new Date().toISOString() }
      await kv.set(kWatch(w.id), w, { ex: PENDING_TTL })
      return w
    },
    async linkChat(id: string, chatId: number): Promise<Watch | null> {
      const w = await getWatch(id)
      if (!w) return null
      const linked: Watch = { ...w, chatId }
      await kv.set(kWatch(id), linked)
      await Promise.all([kv.sadd(kAddr(w.chain, w.address), id), kv.sadd(kChain(w.chain), id), kv.sadd(kChat(chatId), id)])
      return linked
    },
    async unlinkChat(chatId: number): Promise<Watch[]> {
      const ws = await many(await kv.smembers(kChat(chatId)))
      await Promise.all(
        ws.flatMap((w) => [
          kv.del(kWatch(w.id)),
          kv.srem(kChain(w.chain), w.id),
          ...[w.address, ...(w.extra ?? [])].map((a) => kv.srem(kAddr(w.chain, a), w.id)),
        ]),
      )
      await kv.del(kChat(chatId))
      return ws
    },
    async watchesForAddress(chain: Chain, address: string): Promise<Watch[]> {
      return many(await kv.smembers(kAddr(chain, address)))
    },
    async linkedWatches(chain: Chain): Promise<Watch[]> {
      return many(await kv.smembers(kChain(chain)))
    },
    async solanaAddresses(): Promise<string[]> {
      return [...new Set((await many(await kv.smembers(kChain('solana')))).flatMap((w) => [w.address, ...(w.extra ?? [])]))]
    },
    async addExtras(id: string, extra: string[]): Promise<void> {
      const w = await kv.get<Watch>(kWatch(id))
      if (!w || !extra.length) return
      await kv.set(kWatch(id), { ...w, extra })
      await Promise.all(extra.map((e) => kv.sadd(kAddr(w.chain, e), id)))
    },
    async setLastTxCount(id: string, n: number | string): Promise<void> {
      const w = await kv.get<Watch>(kWatch(id))
      if (w) await kv.set(kWatch(id), { ...w, lastTxCount: n })
    },
  }
}

export type Store = ReturnType<typeof createStore>

let cachedKV: KV | undefined
let cached: Store | undefined
export function getKV(): KV {
  if (cachedKV) return cachedKV
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!url || !token) throw new Error('Upstash Redis is not configured')
  cachedKV = new Redis({ url, token }) as unknown as KV
  return cachedKV
}
export function getStore(): Store {
  return (cached ??= createStore(getKV()))
}
