import { UpstreamError } from '@/lib/errors'

export interface BitcoinData {
  txCount: number
  oldestTime: number | null
  reachedOldest: boolean
  lastOutgoingTime: number | null
}

const PAGE = 25
const MAX_PAGES = 20

async function get(url: string): Promise<any> {
  let res: Response
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } })
  } catch (e) {
    throw new UpstreamError('mempool', (e as Error).message)
  }
  if (!res.ok) throw new UpstreamError('mempool', `HTTP ${res.status}`)
  return res.json()
}

export async function fetchTxCount(address: string, base = 'https://mempool.space/api'): Promise<number> {
  const info = await get(`${base}/address/${address}`)
  return info?.chain_stats?.tx_count ?? 0
}

export async function fetchBitcoinData(address: string, base = 'https://mempool.space/api'): Promise<BitcoinData> {
  const txCount = await fetchTxCount(address, base)
  if (txCount === 0) return { txCount: 0, oldestTime: null, reachedOldest: true, lastOutgoingTime: null }

  let oldestTime: number | null = null
  let lastOutgoingTime: number | null = null
  let fetched = 0
  let reachedOldest = false
  let lastSeen: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const txs: any[] = await get(`${base}/address/${address}/txs/chain${lastSeen ? `/${lastSeen}` : ''}`)
    for (const tx of txs) {
      const time: number | undefined = tx?.status?.block_time
      if (typeof time !== 'number') continue
      oldestTime = oldestTime === null ? time : Math.min(oldestTime, time)
      const outgoing = (tx.vin ?? []).some((v: any) => v?.prevout?.scriptpubkey_address === address)
      if (outgoing) lastOutgoingTime = lastOutgoingTime === null ? time : Math.max(lastOutgoingTime, time)
    }
    fetched += txs.length
    if (txs.length < PAGE || fetched >= txCount) {
      reachedOldest = true
      break
    }
    lastSeen = txs[txs.length - 1].txid
  }
  return { txCount, oldestTime, reachedOldest, lastOutgoingTime }
}
