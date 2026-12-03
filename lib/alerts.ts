import type { Store, Watch } from '@/lib/store'
import { short } from '@/lib/checks/common'

interface Base {
  secret: string | undefined
  store: Store
  send: (chatId: number, text: string) => Promise<void>
  baseUrl: string
}

const NAMES = { solana: 'Solana', bitcoin: 'Bitcoin', evm: 'Ethereum/Base/BNB/Arbitrum' } as const

function alertText(w: Watch, baseUrl: string, link: string): string {
  return `🚨 Something just happened on your watched ${NAMES[w.chain]} wallet ${short(w.address)}.\n\nIf this wasn't you, don't send anything to it and follow these steps: ${baseUrl}/rescue\n\nDetails: ${link}`
}

function keysOf(tx: any): string[] {
  const k = (x: any) => (typeof x === 'string' ? x : x?.pubkey)
  const msg = tx?.transaction?.message ?? {}
  const loaded = tx?.meta?.loadedAddresses ?? {}
  return [...(msg.accountKeys ?? []), ...(loaded.writable ?? []), ...(loaded.readonly ?? [])].map(k).filter((x): x is string => typeof x === 'string')
}

export async function handleHeliusWebhook(body: unknown, auth: string | null, deps: Base): Promise<{ status: number }> {
  if (!deps.secret || auth !== deps.secret) return { status: 401 }
  const txs: any[] = Array.isArray(body) ? body : []
  for (const tx of txs) {
    const sig: string = tx?.transaction?.signatures?.[0] ?? ''
    for (const address of new Set(keysOf(tx))) {
      const watches = await deps.store.watchesForAddress('solana', address)
      for (const w of watches) {
        try {
          await deps.send(w.chatId!, alertText(w, deps.baseUrl, `https://solscan.io/tx/${sig}`))
        } catch (e) {
          console.error('alert send failed', w.id, e)
        }
      }
    }
  }
  return { status: 200 }
}

export async function runCanaryCron(
  auth: string | null,
  deps: Base & { btcCount: (a: string) => Promise<number | string>; evmCount: (a: string) => Promise<number | string> },
): Promise<{ status: number; checked?: number; alerted?: number }> {
  if (!deps.secret || auth !== `Bearer ${deps.secret}`) return { status: 401 }
  const watches = [...(await deps.store.linkedWatches('bitcoin')), ...(await deps.store.linkedWatches('evm'))]
  let alerted = 0
  for (const w of watches) {
    try {
      const n = w.chain === 'bitcoin' ? await deps.btcCount(w.address) : await deps.evmCount(w.address)
      if (w.lastTxCount === undefined) {
        await deps.store.setLastTxCount(w.id, n)
        continue
      }
      if (String(n) !== String(w.lastTxCount)) {
        const link = w.chain === 'bitcoin' ? `https://mempool.space/address/${w.address}` : `https://blockscan.com/address/${w.address}`
        await deps.send(w.chatId!, alertText(w, deps.baseUrl, link))
        alerted++
        await deps.store.setLastTxCount(w.id, n)
      }
    } catch (e) {
      console.error('canary check failed', w.id, e)
    }
  }
  return { status: 200, checked: watches.length, alerted }
}
