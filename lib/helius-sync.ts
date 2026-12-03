import type { KV, Store } from '@/lib/store'

const ID_KEY = 'helius:webhookId'

/**
 * Points the Helius webhook at every linked Solana address (wallets + their token accounts).
 * Creates the webhook the first time (no dashboard step needed) and remembers its id.
 */
export async function syncHeliusAddresses(store: Store, env: Record<string, string | undefined> = process.env, kv?: KV): Promise<void> {
  const { HELIUS_API_KEY, HELIUS_WEBHOOK_SECRET, PUBLIC_BASE_URL } = env
  if (!HELIUS_API_KEY || !HELIUS_WEBHOOK_SECRET || !PUBLIC_BASE_URL) throw new Error('Helius webhook env vars missing')
  const addresses = await store.solanaAddresses()
  let id = env.HELIUS_WEBHOOK_ID ?? (kv ? await kv.get<string>(ID_KEY) : null)
  if (!id && addresses.length === 0) return
  const body = JSON.stringify({
    webhookURL: `${PUBLIC_BASE_URL}/api/helius`,
    webhookType: 'raw',
    transactionTypes: ['ANY'],
    accountAddresses: addresses,
    authHeader: HELIUS_WEBHOOK_SECRET,
  })
  const url = id
    ? `https://api.helius.xyz/v0/webhooks/${id}?api-key=${HELIUS_API_KEY}`
    : `https://api.helius.xyz/v0/webhooks?api-key=${HELIUS_API_KEY}`
  const res = await fetch(url, { method: id ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body })
  if (!res.ok) throw new Error(`helius webhook ${id ? 'update' : 'create'} HTTP ${res.status}`)
  if (!id) {
    id = (await res.json())?.webhookID
    if (id && kv) await kv.set(ID_KEY, id)
  }
}
