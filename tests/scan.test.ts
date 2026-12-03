import { describe, it, expect, vi } from 'vitest'
import { overallGrade, runScan, handleScanRequest } from '@/lib/scan'
import { UpstreamError } from '@/lib/errors'
import type { CheckResult } from '@/lib/types'

const c = (status: CheckResult['status']): CheckResult => ({ id: 'x', title: 'x', status, detail: '', chains: ['solana'] })
const SOL = 'So11111111111111111111111111111111111111112'
const NOW = new Date('2026-12-03T12:00:00Z')

describe('overallGrade', () => {
  it('red wins', () => expect(overallGrade([c('green'), c('red'), c('yellow')])).toBe('red'))
  it('error counts as yellow', () => expect(overallGrade([c('green'), c('error')])).toBe('yellow'))
  it('green and na are green', () => expect(overallGrade([c('green'), c('na')])).toBe('green'))
})

describe('runScan', () => {
  it('upstream failure never gives green', async () => {
    const solana = vi.fn(async () => { throw new UpstreamError('helius', 'HTTP 429') })
    const r = await runScan({ chain: 'solana', address: SOL, purchaseDate: '2026-11-01' }, { solana, now: NOW })
    expect(r.overall).not.toBe('green')
    expect(r.checks.find((x) => x.id === 'fresh-wallet')!.status).toBe('error')
    expect(r.checks.find((x) => x.id === 'seller')).toBeDefined()
    expect(r.checks.find((x) => x.id === 'delegation')!.status).toBe('na')
  })
  it('clean empty solana wallet is green', async () => {
    const solana = vi.fn(async () => ({ account: null, signatures: [], reachedOldest: true, tokenAccounts: [], recentTxs: [], nonceAccounts: [], tokenActivity: [] }))
    const r = await runScan({ chain: 'solana', address: SOL, purchaseDate: '2026-11-01', seller: 'official' }, { solana, now: NOW })
    expect(r.overall).toBe('green')
    expect(r.address).toBe(SOL)
  })
})

describe('handleScanRequest', () => {
  it('400 on a bad address without calling upstream', async () => {
    const solana = vi.fn()
    const res = await handleScanRequest({ address: 'nope' }, '1.2.3.4', { solana, limiter: null })
    expect(res.status).toBe(400)
    expect(solana).not.toHaveBeenCalled()
  })
  it('429 when rate limited', async () => {
    const res = await handleScanRequest({ address: SOL }, '1.2.3.4', { limiter: { limit: async () => ({ success: false }) } })
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ error: 'Too many scans. Try again in an hour.' })
  })
})
