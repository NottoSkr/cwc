import { describe, it, expect } from 'vitest'
import { detectAddress } from '@/lib/address'

describe('detectAddress', () => {
  it('trims and detects solana', () => {
    expect(detectAddress('  So11111111111111111111111111111111111111112 ')).toEqual({ ok: true, chain: 'solana', address: 'So11111111111111111111111111111111111111112' })
  })
  it('detects bitcoin', () => {
    expect(detectAddress('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toMatchObject({ ok: true, chain: 'bitcoin' })
    expect(detectAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toMatchObject({ ok: true, chain: 'bitcoin' })
  })
  it('rejects xpubs', () => {
    expect(detectAddress('xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWKiKrhko4egpiMZbpiaQL2jkwSB1icqYh2cfDfVxdx4df189oLKnC5fSwqPfgyP3hooxujYzAu3fDVmz')).toEqual({ ok: false, reason: 'Paste a single address, not an xpub. Full-wallet scans are coming later.' })
  })
  it('detects evm and lowercases', () => {
    expect(detectAddress('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')).toEqual({ ok: true, chain: 'evm', address: '0x742d35cc6634c0532925a3b844bc454e4438f44e' })
  })
  it('rejects junk', () => {
    expect(detectAddress('0x123')).toEqual({ ok: false, reason: "That doesn't look like a valid address." })
    expect(detectAddress('hello')).toEqual({ ok: false, reason: "That doesn't look like a valid address." })
    expect(detectAddress('')).toEqual({ ok: false, reason: "That doesn't look like a valid address." })
  })
})
