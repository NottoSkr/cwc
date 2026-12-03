import { UpstreamError } from '@/lib/errors'
import { EVM_CHAINS, type EvmChain } from './chains'

export interface EvmChainData {
  chainId: number
  oldestTime: number | null
  reachedOldest: boolean
  lastOutgoingTime: number | null
  code: string
  /** Outgoing transaction count (nonce). Used by canary alerts. */
  txCount: number
}
export type EvmChainResult = EvmChainData | { chainId: number; error: string }

const BLOCKSCOUT = 'https://api.blockscout.com/v2/api'

async function scout(chainId: number, params: Record<string, string>): Promise<any[]> {
  const u = new URL(BLOCKSCOUT)
  u.searchParams.set('chain_id', String(chainId))
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  if (process.env.BLOCKSCOUT_API_KEY) u.searchParams.set('apikey', process.env.BLOCKSCOUT_API_KEY)
  let res: Response
  try {
    res = await fetch(u.toString(), { headers: { accept: 'application/json' } })
  } catch (e) {
    throw new UpstreamError(`evm:${chainId}`, (e as Error).message)
  }
  if (!res.ok) throw new UpstreamError(`evm:${chainId}`, `HTTP ${res.status}`)
  const json = await res.json()
  if (Array.isArray(json?.result)) return json.result
  if (json?.status === '0' && /no (transactions|token transfers|records)/i.test(json?.message ?? '')) return []
  throw new UpstreamError(`evm:${chainId}`, json?.result ?? json?.message ?? 'bad response')
}

async function rpc(chain: EvmChain, address: string): Promise<{ code: string; nonce: number }> {
  let res: Response
  try {
    res = await fetch(chain.rpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [address, 'latest'] },
        { jsonrpc: '2.0', id: 2, method: 'eth_getTransactionCount', params: [address, 'latest'] },
      ]),
    })
  } catch (e) {
    throw new UpstreamError(`evm:${chain.id}`, (e as Error).message)
  }
  if (!res.ok) throw new UpstreamError(`evm:${chain.id}`, `HTTP ${res.status}`)
  const arr: any[] = await res.json()
  const code = arr.find((r) => r.id === 1)
  const nonce = arr.find((r) => r.id === 2)
  if (!code || code.error || !nonce || nonce.error) throw new UpstreamError(`evm:${chain.id}`, 'rpc error')
  return { code: String(code.result ?? '0x').toLowerCase(), nonce: parseInt(nonce.result, 16) || 0 }
}

async function fetchChain(chain: EvmChain, address: string): Promise<EvmChainData> {
  const page = { module: 'account', address, page: '1' }
  const [oldestNormal, oldestToken, recent, recentTokens, onchain] = await Promise.all([
    scout(chain.id, { ...page, action: 'txlist', sort: 'asc', offset: '1' }),
    scout(chain.id, { ...page, action: 'tokentx', sort: 'asc', offset: '1' }),
    scout(chain.id, { ...page, action: 'txlist', sort: 'desc', offset: '100' }),
    scout(chain.id, { ...page, action: 'tokentx', sort: 'desc', offset: '100' }),
    rpc(chain, address),
  ])
  const times = [...oldestNormal, ...oldestToken].map((x) => Number(x.timeStamp)).filter((n) => Number.isFinite(n))
  // Outgoing = txs this wallet sent OR tokens that left it (approval/Permit2/7702 drains never touch the nonce)
  const out = [...recent, ...recentTokens].filter((x) => String(x.from).toLowerCase() === address).map((x) => Number(x.timeStamp)).filter((n) => Number.isFinite(n))
  return {
    chainId: chain.id,
    oldestTime: times.length ? Math.min(...times) : null,
    reachedOldest: true,
    lastOutgoingTime: out.length ? Math.max(...out) : null,
    code: onchain.code,
    txCount: onchain.nonce,
  }
}

export async function fetchEvmData(address: string): Promise<EvmChainResult[]> {
  const a = address.toLowerCase()
  return Promise.all(
    EVM_CHAINS.map((c) => fetchChain(c, a).catch((e: unknown) => ({ chainId: c.id, error: e instanceof Error ? e.message : String(e) }))),
  )
}

/**
 * Canary fingerprint: per chain, the nonce (txs the wallet sent) plus the latest outgoing token transfer
 * (catches approval / Permit2 / 7702 drains that don't change the nonce). Changes → alert. Throws if a chain can't be read.
 */
export async function fetchEvmFingerprint(address: string): Promise<string> {
  const a = address.toLowerCase()
  const parts = await Promise.all(
    EVM_CHAINS.map(async (c) => {
      const [{ nonce }, tokens] = await Promise.all([
        rpc(c, a),
        scout(c.id, { module: 'account', address: a, page: '1', action: 'tokentx', sort: 'desc', offset: '50' }),
      ])
      const lastOut = tokens.find((x) => String(x.from).toLowerCase() === a)?.hash ?? ''
      return `${c.id}:${nonce}:${lastOut}`
    }),
  )
  return parts.join('|')
}
