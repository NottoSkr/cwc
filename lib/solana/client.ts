import { UpstreamError } from '@/lib/errors'

export const SYSTEM_PROGRAM = '11111111111111111111111111111111'
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
const SIG_PAGE = 1000
const MAX_SIG_PAGES = 5
const MAX_PARSED = 200
const BATCH = 50
const MAX_TOKEN_ACTIVITY = 20

export interface ParsedTx {
  signature: string
  blockTime: number | null
  feePayer: string
  signers: string[]
  instructions: { program: string; type: string; info: Record<string, any> }[]
}

export interface SolanaData {
  account: { owner: string; lamports: number } | null
  signatures: { signature: string; blockTime: number | null; err: unknown }[]
  reachedOldest: boolean
  tokenAccounts: { pubkey: string; mint: string; delegate?: string; delegatedAmount?: string }[]
  recentTxs: ParsedTx[]
  /** Nonce accounts whose authority is this wallet. null = the search wasn't available. */
  nonceAccounts: string[] | null
  /** Latest activity on each token account (catches delegate drains the wallet never signed). */
  tokenActivity: { pubkey: string; mint: string; lastTime: number }[]
}

type Call = { method: string; params: unknown[] }

async function rpcBatch(rpcUrl: string, calls: Call[]): Promise<any[]> {
  if (calls.length === 0) return []
  const body = calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c.method, params: c.params }))
  let res: Response
  try {
    res = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch (e) {
    throw new UpstreamError('helius', (e as Error).message)
  }
  if (!res.ok) throw new UpstreamError('helius', `HTTP ${res.status}`)
  const json = await res.json()
  const arr: any[] = Array.isArray(json) ? json : [json]
  const byId = new Map(arr.map((r) => [r.id, r]))
  return calls.map((_, i) => {
    const r = byId.get(i)
    if (!r || r.error) throw new UpstreamError('helius', r?.error?.message ?? 'missing response')
    return r.result
  })
}

const rpc = async (url: string, method: string, params: unknown[]) => (await rpcBatch(url, [{ method, params }]))[0]

function toParsedTx(signature: string, tx: any): ParsedTx | null {
  if (!tx?.transaction?.message) return null
  const keys: { pubkey: string; signer: boolean }[] = tx.transaction.message.accountKeys ?? []
  const raw = [
    ...(tx.transaction.message.instructions ?? []),
    ...((tx.meta?.innerInstructions ?? []) as any[]).flatMap((ii) => ii.instructions ?? []),
  ]
  const instructions = raw
    .filter((ix: any) => ix?.parsed && typeof ix.parsed === 'object' && typeof ix.parsed.type === 'string')
    .map((ix: any) => ({ program: ix.program as string, type: ix.parsed.type as string, info: (ix.parsed.info ?? {}) as Record<string, any> }))
  return {
    signature,
    blockTime: tx.blockTime ?? null,
    feePayer: keys[0]?.pubkey ?? '',
    signers: keys.filter((k) => k.signer).map((k) => k.pubkey),
    instructions,
  }
}

export async function fetchSolanaData(address: string, rpcUrl: string): Promise<SolanaData> {
  const [info, ...tokenResults] = await rpcBatch(rpcUrl, [
    { method: 'getAccountInfo', params: [address, { encoding: 'base64' }] },
    ...TOKEN_PROGRAMS.map((programId) => ({ method: 'getTokenAccountsByOwner', params: [address, { programId }, { encoding: 'jsonParsed' }] })),
  ])
  const account = info?.value ? { owner: info.value.owner as string, lamports: info.value.lamports as number } : null

  const tokenAccounts = tokenResults.flatMap((r: any) =>
    (r?.value ?? []).map((a: any) => {
      const i = a.account?.data?.parsed?.info ?? {}
      const out: SolanaData['tokenAccounts'][number] = { pubkey: a.pubkey, mint: i.mint }
      if (i.delegate) {
        out.delegate = i.delegate
        out.delegatedAmount = i.delegatedAmount?.amount ?? '0'
      }
      return out
    }),
  )

  const signatures: SolanaData['signatures'] = []
  let reachedOldest = false
  let before: string | undefined
  for (let page = 0; page < MAX_SIG_PAGES; page++) {
    const opts: Record<string, unknown> = { limit: SIG_PAGE }
    if (before) opts.before = before
    const batch: any[] = (await rpc(rpcUrl, 'getSignaturesForAddress', [address, opts])) ?? []
    signatures.push(...batch.map((s) => ({ signature: s.signature, blockTime: s.blockTime ?? null, err: s.err ?? null })))
    if (batch.length < SIG_PAGE) {
      reachedOldest = true
      break
    }
    before = batch[batch.length - 1].signature
  }

  const recentSigs = signatures.slice(0, MAX_PARSED).map((s) => s.signature)
  const recentTxs: ParsedTx[] = []
  for (let i = 0; i < recentSigs.length; i += BATCH) {
    const chunk = recentSigs.slice(i, i + BATCH)
    const txs = await rpcBatch(rpcUrl, chunk.map((sig) => ({ method: 'getTransaction', params: [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }] })))
    txs.forEach((tx, j) => {
      const p = toParsedTx(chunk[j], tx)
      if (p) recentTxs.push(p)
    })
  }

  let nonceAccounts: string[] | null = null
  try {
    const found = await rpc(rpcUrl, 'getProgramAccounts', [
      SYSTEM_PROGRAM,
      { encoding: 'base64', dataSlice: { offset: 0, length: 0 }, filters: [{ dataSize: 80 }, { memcmp: { offset: 8, bytes: address } }] },
    ])
    nonceAccounts = Array.isArray(found) ? found.map((a: any) => a.pubkey as string) : null
  } catch {
    nonceAccounts = null
  }

  let tokenActivity: SolanaData['tokenActivity'] = []
  try {
    const accts = tokenAccounts.slice(0, MAX_TOKEN_ACTIVITY)
    const latest = await rpcBatch(rpcUrl, accts.map((a) => ({ method: 'getSignaturesForAddress', params: [a.pubkey, { limit: 1 }] })))
    tokenActivity = accts
      .map((a, i) => ({ pubkey: a.pubkey, mint: a.mint, lastTime: (latest[i]?.[0]?.blockTime ?? null) as number | null }))
      .filter((x): x is { pubkey: string; mint: string; lastTime: number } => typeof x.lastTime === 'number')
  } catch {
    tokenActivity = []
  }

  return { account, signatures, reachedOldest, tokenAccounts, recentTxs, nonceAccounts, tokenActivity }
}

/** Token account addresses owned by a wallet (both token programs). */
export async function fetchTokenAccounts(address: string, rpcUrl: string): Promise<string[]> {
  const results = await rpcBatch(rpcUrl, TOKEN_PROGRAMS.map((programId) => ({ method: 'getTokenAccountsByOwner', params: [address, { programId }, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }] })))
  return results.flatMap((r: any) => (r?.value ?? []).map((a: any) => a.pubkey as string))
}
