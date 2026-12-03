import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchBitcoinData } from '@/lib/bitcoin/client'
import { bitcoinChecks } from '@/lib/bitcoin/checks'
import { UpstreamError } from '@/lib/errors'

const A = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const NOW = new Date('2026-12-03T12:00:00Z')
const t = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)

function mockApi(txCount: number, txs: any[], status = 200) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (status !== 200) return new Response('rate limited', { status })
    const u = new URL(url)
    if (/\/address\/[^/]+$/.test(u.pathname)) return Response.json({ chain_stats: { tx_count: txCount } })
    const m = u.pathname.match(/txs\/chain(?:\/(.+))?$/)
    const after = m?.[1]
    const start = after ? txs.findIndex((x) => x.txid === after) + 1 : 0
    return Response.json(txs.slice(start, start + 25))
  }))
}
const mk = (i: number, time: number, outgoing = false) => ({ txid: `tx${i}`, status: { block_time: time }, vin: [{ prevout: { scriptpubkey_address: outgoing ? A : 'other' } }] })

afterEach(() => vi.unstubAllGlobals())

describe('bitcoin', () => {
  it('empty address', async () => {
    mockApi(0, [])
    const d = await fetchBitcoinData(A)
    expect(d).toEqual({ txCount: 0, oldestTime: null, reachedOldest: true, lastOutgoingTime: null })
    const fresh = bitcoinChecks(A, d, NOW, '2026-11-01').find((c) => c.id === 'fresh-wallet')!
    expect(fresh.status).toBe('green')
  })
  it('red when used before purchase', async () => {
    mockApi(2, [mk(1, t('2026-11-10')), mk(2, t('2026-09-01'))])
    const d = await fetchBitcoinData(A)
    expect(d.oldestTime).toBe(t('2026-09-01'))
    expect(bitcoinChecks(A, d, NOW, '2026-11-01').find((c) => c.id === 'fresh-wallet')!.status).toBe('red')
  })
  it('yellow when history is too long to reach the oldest', async () => {
    const txs = Array.from({ length: 600 }, (_, i) => mk(i, t('2026-11-20') - i))
    mockApi(600, txs)
    const d = await fetchBitcoinData(A)
    expect(d.reachedOldest).toBe(false)
    expect(bitcoinChecks(A, d, NOW, '2026-01-01').find((c) => c.id === 'fresh-wallet')!.status).toBe('yellow')
  })
  it('dormancy yellow on a recent spend', async () => {
    mockApi(1, [mk(1, t('2026-11-30'), true)])
    const d = await fetchBitcoinData(A)
    expect(d.lastOutgoingTime).toBe(t('2026-11-30'))
    expect(bitcoinChecks(A, d, NOW).find((c) => c.id === 'dormancy')!.status).toBe('yellow')
  })
  it('solana-only checks are na', async () => {
    mockApi(0, [])
    const cs = bitcoinChecks(A, await fetchBitcoinData(A), NOW)
    for (const id of ['time-bomb', 'owner-hijack', 'hidden-permissions', 'authority-changes']) expect(cs.find((c) => c.id === id)!.status).toBe('na')
  })
  it('throws UpstreamError on 429', async () => {
    mockApi(0, [], 429)
    await expect(fetchBitcoinData(A)).rejects.toMatchObject({ service: 'mempool' })
    await expect(fetchBitcoinData(A)).rejects.toBeInstanceOf(UpstreamError)
  })
})
