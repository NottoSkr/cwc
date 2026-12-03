import type { Store } from '@/lib/store'

/** Replaces the Helius webhook's address list with every linked Solana watch. */
export async function syncHeliusAddresses(store: Store, env: Record<string, string | undefined> = process.env): Promise<void> {
  const { HELIUS_API_KEY, HELIUS_WEBHOOK_ID, HELIUS_WEBHOOK_SECRET, PUBLIC_BASE_URL } = env
  if (!HELIUS_API_KEY || !HELIUS_WEBHOOK_ID || !HELIUS_WEBHOOK_SECRET || !PUBLIC_BASE_URL) throw new Error('Helius webhook env vars missing')
  const res = await fetch(`https://api.helius.xyz/v0/webhooks/${HELIUS_WEBHOOK_ID}?api-key=${HELIUS_API_KEY}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      webhookURL: `${PUBLIC_BASE_URL}/api/helius`,
      webhookType: 'raw',
      transactionTypes: ['ANY'],
      accountAddresses: await store.solanaAddresses(),
      authHeader: HELIUS_WEBHOOK_SECRET,
    }),
  })
  if (!res.ok) throw new Error(`helius webhook update HTTP ${res.status}`)
}
