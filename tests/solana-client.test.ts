import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchSolanaData } from '@/lib/solana/client'
import { UpstreamError } from '@/lib/errors'

const ADDR = 'So11111111111111111111111111111111111111112'
type Handler = (method: string, params: any[]) => any

function mockRpc(handler: Handler, status = 200) {
  const calls: { method: string; params: any[] }[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: any) => {
    const body = JSON.parse(init.body)
    const one = (req: any) => {
      calls.push({ method: req.method, params: req.params })
      return { jsonrpc: '2.0', id: req.id, result: handler(req.method, req.params) }
    }
    const out = Array.isArray(body) ? body.map(one) : one(body)
    return new Response(JSON.stringify(out), { status })
  }))
  return calls
}

const emptyHandler: Handler = (m) => {
  if (m === 'getAccountInfo') return { value: null }
  if (m === 'getSignaturesForAddress') return []
  if (m === 'getTokenAccountsByOwner') return { value: [] }
  return null
}

afterEach(() => vi.unstubAllGlobals())

describe('fetchSolanaData', () => {
  it('handles an unfunded address', async () => {
    mockRpc(emptyHandler)
    const d = await fetchSolanaData(ADDR, 'https://rpc.test')
    expect(d.account).toBeNull()
    expect(d.signatures).toEqual([])
    expect(d.tokenAccounts).toEqual([])
    expect(d.recentTxs).toEqual([])
    expect(d.reachedOldest).toBe(true)
  })

  it('pages signatures when a page is full and parses txs', async () => {
    const page = (n: number, offset: number) => Array.from({ length: n }, (_, i) => ({ signature: `s${offset + i}`, blockTime: 1000 - offset - i, err: null }))
    const calls = mockRpc((m, p) => {
      if (m === 'getAccountInfo') return { value: { owner: '11111111111111111111111111111111', lamports: 5 } }
      if (m === 'getSignaturesForAddress') return p[1].before ? page(3, 1000) : page(1000, 0)
      if (m === 'getTokenAccountsByOwner') return { value: [{ pubkey: 'T1', account: { data: { parsed: { info: { mint: 'M1', delegate: 'D1', delegatedAmount: { amount: '7' } } } } } }] }
      if (m === 'getTransaction') return {
        blockTime: 99,
        transaction: { signatures: [p[0]], message: {
          accountKeys: [{ pubkey: 'PAYER', signer: true }, { pubkey: ADDR, signer: true }, { pubkey: 'X', signer: false }],
          instructions: [{ program: 'system', parsed: { type: 'transfer', info: { a: 1 } } }, { program: 'spl-memo', parsed: 'hi' }],
        } },
        meta: { innerInstructions: [{ instructions: [{ program: 'spl-token', parsed: { type: 'setAuthority', info: { b: 2 } } }] }] },
      }
      return null
    })
    const d = await fetchSolanaData(ADDR, 'https://rpc.test')
    expect(calls.filter((c) => c.method === 'getSignaturesForAddress' && c.params[0] === ADDR)).toHaveLength(2)
    expect(d.signatures).toHaveLength(1003)
    expect(d.reachedOldest).toBe(true)
    expect(d.recentTxs).toHaveLength(200)
    expect(d.recentTxs[0]).toEqual({
      signature: 's0', blockTime: 99, feePayer: 'PAYER', signers: ['PAYER', ADDR],
      instructions: [{ program: 'system', type: 'transfer', info: { a: 1 } }, { program: 'spl-token', type: 'setAuthority', info: { b: 2 } }],
    })
    expect(d.tokenAccounts[0]).toEqual({ pubkey: 'T1', mint: 'M1', delegate: 'D1', delegatedAmount: '7' })
    expect(d.account).toEqual({ owner: '11111111111111111111111111111111', lamports: 5 })
  })

  it('stops after 5 full pages and reports oldest not reached', async () => {
    mockRpc((m, p) => {
      if (m === 'getSignaturesForAddress') return Array.from({ length: 1000 }, (_, i) => ({ signature: `${p[1].before ?? 'a'}-${i}`, blockTime: 1, err: null }))
      if (m === 'getTransaction') return null
      return emptyHandler(m, p)
    })
    const d = await fetchSolanaData(ADDR, 'https://rpc.test')
    expect(d.signatures).toHaveLength(5000)
    expect(d.reachedOldest).toBe(false)
  })

  it('throws UpstreamError on non-2xx', async () => {
    mockRpc(emptyHandler, 429)
    await expect(fetchSolanaData(ADDR, 'https://rpc.test')).rejects.toBeInstanceOf(UpstreamError)
    await expect(fetchSolanaData(ADDR, 'https://rpc.test')).rejects.toMatchObject({ service: 'helius' })
  })
})
