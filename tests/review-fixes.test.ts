import { describe, it, expect, vi, afterEach } from 'vitest'
import { detectAddress } from '@/lib/address'
import { checkSeller } from '@/lib/checks/seller'
import { freshWalletResult } from '@/lib/checks/common'
import type { SolanaData, ParsedTx } from '@/lib/solana/client'
import { fetchSolanaData } from '@/lib/solana/client'
import { checkTimeBomb, checkAuthorityChanges, checkOwnerHijack, checkDormancy } from '@/lib/solana/checks'
import { evmChecks } from '@/lib/evm/checks'

const A = 'WALLET1111111111111111111111111111111111111'
const NOW = new Date('2026-12-03T12:00:00Z')
const t = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
const data = (o: Partial<SolanaData> = {}): SolanaData => ({ account: { owner: '11111111111111111111111111111111', lamports: 1 }, signatures: [], reachedOldest: true, tokenAccounts: [], recentTxs: [], nonceAccounts: [], tokenActivity: [], ...o })
const tx = (o: Partial<ParsedTx>): ParsedTx => ({ signature: 's', blockTime: t('2026-11-01'), feePayer: A, signers: [A], instructions: [], ...o })

afterEach(() => vi.unstubAllGlobals())

describe('review fix #1: nonce accounts found by state', () => {
  it('red when a nonce account names the wallet and the wallet never created one', () => {
    expect(checkTimeBomb(A, data({ nonceAccounts: ['N1'] }), NOW).status).toBe('red')
  })
  it('yellow when the wallet created its own nonce account', () => {
    const own = tx({ instructions: [{ program: 'system', type: 'initializeNonce', info: { nonceAccount: 'N1', nonceAuthority: A } }] })
    expect(checkTimeBomb(A, data({ nonceAccounts: ['N1'], recentTxs: [own] }), NOW).status).toBe('yellow')
  })
  it('red when someone else submitted a pre-signed nonce tx of yours', () => {
    const adv = tx({ feePayer: 'ATTACKER', signers: ['ATTACKER', A], instructions: [{ program: 'system', type: 'advanceNonce', info: { nonceAccount: 'N1', nonceAuthority: A } }] })
    expect(checkTimeBomb(A, data({ recentTxs: [adv] }), NOW).status).toBe('red')
  })
  it('honest limited wording when the nonce search was unavailable', () => {
    const r = checkTimeBomb(A, data({ nonceAccounts: null }), NOW)
    expect(r.status).toBe('yellow')
    expect(r.detail).toContain("couldn't search")
  })
  it('client searches nonce accounts with dataSize 80 and memcmp at offset 8', async () => {
    const seen: any[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: any) => {
      const body = JSON.parse(init.body)
      const out = body.map((r: any) => {
        seen.push(r)
        const res = r.method === 'getAccountInfo' ? { value: null } : r.method === 'getTokenAccountsByOwner' ? { value: [] } : r.method === 'getProgramAccounts' ? [{ pubkey: 'N9' }] : []
        return { jsonrpc: '2.0', id: r.id, result: res }
      })
      return Response.json(out)
    }))
    const d = await fetchSolanaData(A, 'https://rpc.test')
    expect(d.nonceAccounts).toEqual(['N9'])
    const gpa = seen.find((r) => r.method === 'getProgramAccounts')
    expect(gpa.params[0]).toBe('11111111111111111111111111111111')
    expect(gpa.params[1].filters).toEqual([{ dataSize: 80 }, { memcmp: { offset: 8, bytes: A } }])
  })
})

describe('review fix #2: bech32 case', () => {
  it('lowercases uppercase bech32', () => {
    expect(detectAddress('BC1QAR0SRRR7XFKVY5L643LYDNW9RE59GTZZWF5MDQ')).toEqual({ ok: true, chain: 'bitcoin', address: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq' })
  })
  it('rejects testnet addresses', () => {
    expect(detectAddress('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx').ok).toBe(false)
  })
})

describe('review fix #3: only the official option is green', () => {
  it('"official" inside free text is not green', () => {
    expect(checkSeller('official ledger store marketplace').status).toBe('yellow')
    expect(checkSeller('ledger.com reseller social media').status).toBe('yellow')
    expect(checkSeller('official').status).toBe('green')
  })
})

describe('review fix #4: token-2022', () => {
  it('flags token-2022 setAuthority', () => {
    const ix = { program: 'spl-token-2022', type: 'setAuthority', info: { account: 'T', authority: A, authorityType: 'accountOwner', newAuthority: 'EVIL' } }
    expect(checkAuthorityChanges(A, data({ recentTxs: [tx({ instructions: [ix] })] }), NOW).status).toBe('red')
  })
  it('removing an authority (null) is not red', () => {
    const ix = { program: 'spl-token', type: 'setAuthority', info: { account: 'T', authority: A, authorityType: 'closeAccount', newAuthority: null } }
    expect(checkAuthorityChanges(A, data({ recentTxs: [tx({ instructions: [ix] })] }), NOW).status).toBe('green')
  })
})

describe('review fix #5: drains without the owner signing', () => {
  it('solana: recent token-account activity the wallet did not sign is yellow', () => {
    const d = data({ tokenActivity: [{ pubkey: 'TA', mint: 'MINT', lastTime: t('2026-11-30') }] })
    const r = checkDormancy(A, d, NOW)
    expect(r.status).toBe('yellow')
    expect(r.detail).toContain('token account')
  })
  it('evm: an outgoing token transfer counts as outgoing activity', () => {
    const chain = { chainId: 1, oldestTime: t('2026-01-01'), reachedOldest: true, lastOutgoingTime: t('2026-11-29'), code: '0x', txCount: 0 }
    expect(evmChecks('0xabc', [chain], NOW).find((c) => c.id === 'dormancy')!.status).toBe('yellow')
  })
})

describe('review fix #6: history with no purchase date', () => {
  it('yellow, not na, when the address has history', () => {
    const r = freshWalletResult(t('2024-01-01'), true, undefined)
    expect(r.status).toBe('yellow')
    expect(r.detail).toContain('2024-01-01')
  })
  it('still na when there is no history and no date', () => {
    expect(freshWalletResult(null, true, undefined).status).toBe('na')
  })
})

describe('review fix #7: owner hijack wording', () => {
  it('token accounts get a "paste your wallet" yellow, not a red', () => {
    const r = checkOwnerHijack(A, data({ account: { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', lamports: 1 } }), NOW)
    expect(r.status).toBe('yellow')
    expect(r.detail).toContain('token account')
  })
  it('unknown program owner is still red', () => {
    expect(checkOwnerHijack(A, data({ account: { owner: 'EvilProgram111111111111111111111111111111111', lamports: 1 } }), NOW).status).toBe('red')
  })
  it('empty wallet wording does not claim never funded', () => {
    expect(checkOwnerHijack(A, data({ account: null }), NOW).detail).not.toContain('never')
  })
})

import { createStore, type KV } from '@/lib/store'
import { handleTelegramUpdate } from '@/lib/telegram'
import { runCanaryCron } from '@/lib/alerts'

function fakeKV(): KV {
  const m = new Map<string, any>()
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null },
    async set(k, v) { m.set(k, structuredClone(v)); return 'OK' },
    async del(k) { m.delete(k); return 1 },
    async sadd(k, x) { const s: Set<string> = m.get(k) ?? new Set(); s.add(x); m.set(k, s); return 1 },
    async srem(k, x) { (m.get(k) as Set<string> | undefined)?.delete(x); return 1 },
    async smembers(k) { return [...((m.get(k) as Set<string>) ?? [])] },
  }
}

describe('review fix #5: solana token accounts are watched too', () => {
  it('linking a solana watch indexes its token accounts for the webhook', async () => {
    const store = createStore(fakeKV())
    const w = await store.createWatch('solana', A)
    const send = vi.fn(async () => {})
    await handleTelegramUpdate({ message: { chat: { id: 5 }, text: `/start ${w.id}` } }, 's', { secret: 's', store, send, sync: vi.fn(async () => {}), tokenAccounts: async () => ['TA1', 'TA2'] })
    expect((await store.watchesForAddress('solana', 'TA1')).map((x) => x.id)).toEqual([w.id])
    expect((await store.solanaAddresses()).sort()).toEqual([A, 'TA1', 'TA2'].sort())
  })
  it('evm canary alerts when the fingerprint changes even if it is not a bigger number', async () => {
    const store = createStore(fakeKV())
    const w = await store.createWatch('evm', '0xabc0000000000000000000000000000000000000')
    await store.linkChat(w.id, 3)
    const send = vi.fn(async () => {})
    let fp = '1:0|8453:0'
    const deps = { secret: 'c', store, send, baseUrl: 'https://x', btcCount: vi.fn(), evmCount: async () => fp }
    await runCanaryCron('Bearer c', deps)
    fp = '1:0:0xdeadbeef|8453:0'
    await runCanaryCron('Bearer c', deps)
    expect(send).toHaveBeenCalledTimes(1)
  })
})

import { bitcoinChecks } from '@/lib/bitcoin/checks'

describe('GB notes', () => {
  it('seller red wording reports, not accuses, and always cites a source', () => {
    const r = checkSeller('Virgin Megastore Dubai')
    expect(r.detail).toMatch(/^Owners have reported tampered devices bought from Virgin Megastore Dubai\./)
    expect(r.detail).not.toContain('has reported tampering cases')
    expect(r.detail).toContain('Source: https://')
  })
  it('bitcoin report explains single-address scope', () => {
    const cs = bitcoinChecks('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', { txCount: 0, oldestTime: null, reachedOldest: true, lastOutgoingTime: null }, NOW)
    expect(cs.find((c) => c.id === 'dormancy')!.detail).toContain('only this one address')
  })
})

describe('GB note #1: empty history is not proof', () => {
  it('fresh-wallet green says a pre-made seed looks the same and points to canary mode', () => {
    const r = freshWalletResult(null, true, '2026-11-01')
    expect(r.status).toBe('green')
    expect(r.detail).toContain('pre-made seed')
    expect(r.detail).toContain('canary')
  })
})
