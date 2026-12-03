import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchEvmData } from '@/lib/evm/client'
import { evmChecks } from '@/lib/evm/checks'
import { EVM_CHAINS } from '@/lib/evm/chains'

const A = '0x742d35cc6634c0532925a3b844bc454e4438f44e'
const NOW = new Date('2026-12-03T12:00:00Z')
const t = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)

type ChainSetup = { normal?: any[]; tokens?: any[]; code?: string; nonce?: number; fail?: boolean }

function mock(setup: Record<number, ChainSetup>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
    if (url.startsWith('https://api.blockscout.com')) {
      const u = new URL(url)
      const s = setup[Number(u.searchParams.get('chain_id'))] ?? {}
      if (s.fail) return new Response('down', { status: 503 })
      const action = u.searchParams.get('action')
      let list = (action === 'tokentx' ? s.tokens : s.normal) ?? []
      if (u.searchParams.get('sort') === 'desc') list = [...list].reverse()
      return Response.json(list.length ? { status: '1', message: 'OK', result: list } : { status: '0', message: 'No transactions found', result: [] })
    }
    const chain = EVM_CHAINS.find((c) => c.rpc === url)!
    const s = setup[chain.id] ?? {}
    if (s.fail) return new Response('down', { status: 503 })
    const body = JSON.parse(init.body)
    return Response.json(body.map((r: any) => ({ jsonrpc: '2.0', id: r.id, result: r.method === 'eth_getCode' ? (s.code ?? '0x') : '0x' + (s.nonce ?? 0).toString(16) })))
  }))
}
const ntx = (time: number, from = 'someone') => ({ timeStamp: String(time), from, to: A, hash: '0x' + time })

afterEach(() => vi.unstubAllGlobals())

describe('evm', () => {
  it('flags EIP-7702 delegation on Base', async () => {
    mock({ 8453: { code: '0xef0100' + 'ab'.repeat(20), nonce: 1 } })
    const d = await fetchEvmData(A)
    const del = evmChecks(A, d, NOW).find((c) => c.id === 'delegation')!
    expect(del.status).toBe('red')
    expect(del.detail).toContain('Base')
  })
  it('fresh wallet red when BNB was used before purchase, and names the chain', async () => {
    mock({ 56: { tokens: [ntx(t('2026-09-01'))] }, 1: { normal: [ntx(t('2026-11-20'))] } })
    const fresh = evmChecks(A, await fetchEvmData(A), NOW, '2026-11-01').find((c) => c.id === 'fresh-wallet')!
    expect(fresh.status).toBe('red')
    expect(fresh.detail).toContain('BNB Chain')
  })
  it('all chains empty → green, approvals green', async () => {
    mock({})
    const cs = evmChecks(A, await fetchEvmData(A), NOW, '2026-11-01')
    expect(cs.find((c) => c.id === 'fresh-wallet')!.status).toBe('green')
    expect(cs.find((c) => c.id === 'delegation')!.status).toBe('green')
    expect(cs.find((c) => c.id === 'approvals')!.status).toBe('green')
    expect(cs.find((c) => c.id === 'time-bomb')!.status).toBe('na')
  })
  it('approvals yellow with revoke.cash link once the wallet has sent a tx', async () => {
    mock({ 1: { nonce: 3, normal: [ntx(t('2026-10-01'), A)] } })
    const ap = evmChecks(A, await fetchEvmData(A), NOW).find((c) => c.id === 'approvals')!
    expect(ap.status).toBe('yellow')
    expect(ap.detail).toContain(`https://revoke.cash/address/${A}`)
  })
  it('dormancy picks up a recent outgoing tx', async () => {
    mock({ 42161: { nonce: 1, normal: [ntx(t('2026-11-29'), A)] } })
    const dm = evmChecks(A, await fetchEvmData(A), NOW).find((c) => c.id === 'dormancy')!
    expect(dm.status).toBe('yellow')
    expect(dm.detail).toContain('Arbitrum')
  })
  it('a failing chain makes checks error instead of green', async () => {
    mock({ 8453: { fail: true } })
    const cs = evmChecks(A, await fetchEvmData(A), NOW, '2026-11-01')
    for (const id of ['fresh-wallet', 'dormancy', 'delegation']) expect(cs.find((c) => c.id === id)!.status).toBe('error')
  })
})
