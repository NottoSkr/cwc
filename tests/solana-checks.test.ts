import { describe, it, expect } from 'vitest'
import type { SolanaData, ParsedTx } from '@/lib/solana/client'
import { checkFreshWallet, checkDormancy, checkOwnerHijack, checkDelegates, checkTimeBomb, checkAuthorityChanges } from '@/lib/solana/checks'
import { freshWalletResult, dormancyResult } from '@/lib/checks/common'

const A = 'WALLET1111111111111111111111111111111111111'
const NOW = new Date('2026-12-03T12:00:00Z')
const t = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)

function data(over: Partial<SolanaData> = {}): SolanaData {
  return { account: { owner: '11111111111111111111111111111111', lamports: 1 }, signatures: [], reachedOldest: true, tokenAccounts: [], recentTxs: [], nonceAccounts: [], tokenActivity: [], ...over }
}
function tx(over: Partial<ParsedTx>): ParsedTx {
  return { signature: 'sig', blockTime: t('2026-01-01'), feePayer: A, signers: [A], instructions: [], ...over }
}

describe('common results', () => {
  it('fresh wallet rules', () => {
    expect(freshWalletResult(null, true, undefined).status).toBe('na')
    expect(freshWalletResult(null, true, 'not-a-date').status).toBe('na')
    expect(freshWalletResult(null, true, '2026-11-01').status).toBe('green')
    expect(freshWalletResult(t('2026-10-31T23:59:00Z'), true, '2026-11-01').status).toBe('red')
    expect(freshWalletResult(t('2026-11-02'), false, '2026-11-01').status).toBe('yellow')
    expect(freshWalletResult(t('2026-11-02'), true, '2026-11-01').status).toBe('green')
    expect(freshWalletResult(t('2026-10-01'), true, '2026-11-01', 'Base').detail).toContain('Base')
  })
  it('dormancy rules', () => {
    expect(dormancyResult(t('2026-11-30'), NOW).status).toBe('yellow')
    expect(dormancyResult(t('2026-10-01'), NOW).status).toBe('green')
    expect(dormancyResult(null, NOW).status).toBe('green')
  })
})

describe('solana checks', () => {
  it('fresh wallet uses the oldest signature', () => {
    const d = data({ signatures: [{ signature: 'b', blockTime: t('2026-11-20'), err: null }, { signature: 'a', blockTime: t('2026-10-30'), err: null }] })
    expect(checkFreshWallet(A, d, NOW, '2026-11-01').status).toBe('red')
    expect(checkFreshWallet(A, data({ reachedOldest: false, signatures: [{ signature: 'b', blockTime: t('2026-11-20'), err: null }] }), NOW, '2026-11-01').status).toBe('yellow')
  })
  it('dormancy only counts txs the wallet signed', () => {
    expect(checkDormancy(A, data({ recentTxs: [tx({ blockTime: t('2026-12-01') })] }), NOW).status).toBe('yellow')
    expect(checkDormancy(A, data({ recentTxs: [tx({ blockTime: t('2026-12-01'), signers: ['OTHER'] })] }), NOW).status).toBe('green')
  })
  it('owner hijack', () => {
    expect(checkOwnerHijack(A, data({ account: null }), NOW).status).toBe('green')
    expect(checkOwnerHijack(A, data({ account: { owner: 'EvilProgram111111111111111111111111111111111', lamports: 1 } }), NOW).status).toBe('red')
    expect(checkOwnerHijack(A, data(), NOW).status).toBe('green')
  })
  it('delegates', () => {
    expect(checkDelegates(A, data({ tokenAccounts: [{ pubkey: 'T', mint: 'M', delegate: 'D', delegatedAmount: '5' }] }), NOW).status).toBe('red')
    expect(checkDelegates(A, data({ tokenAccounts: [{ pubkey: 'T', mint: 'M', delegate: 'D', delegatedAmount: '0' }] }), NOW).status).toBe('green')
    expect(checkDelegates(A, data({ tokenAccounts: [{ pubkey: 'T', mint: 'M' }] }), NOW).status).toBe('green')
  })
  it('time bomb', () => {
    const init = (feePayer: string) => tx({ feePayer, instructions: [{ program: 'system', type: 'initializeNonce', info: { nonceAccount: 'N', nonceAuthority: A } }] })
    expect(checkTimeBomb(A, data({ recentTxs: [init('ATTACKER')] }), NOW).status).toBe('red')
    expect(checkTimeBomb(A, data({ recentTxs: [init(A)] }), NOW).status).toBe('yellow')
    expect(checkTimeBomb(A, data({ recentTxs: [tx({ instructions: [{ program: 'system', type: 'authorizeNonce', info: { nonceAccount: 'N', nonceAuthority: 'X', newAuthorized: A } }] })] }), NOW).status).toBe('red')
    const g = checkTimeBomb(A, data(), NOW)
    expect(g.status).toBe('green')
    expect(g.detail).toContain('No nonce accounts')
  })
  it('authority changes', () => {
    expect(checkAuthorityChanges(A, data({ recentTxs: [tx({ instructions: [{ program: 'spl-token', type: 'setAuthority', info: { account: 'T', authority: A, authorityType: 'accountOwner', newAuthority: 'EVIL' } }] })] }), NOW).status).toBe('red')
    expect(checkAuthorityChanges(A, data({ recentTxs: [tx({ instructions: [{ program: 'stake', type: 'authorize', info: { stakeAccount: 'S', authority: A, newAuthority: 'EVIL', authorityType: 'Withdrawer' } }] })] }), NOW).status).toBe('red')
    expect(checkAuthorityChanges(A, data({ recentTxs: [tx({ instructions: [{ program: 'stake', type: 'authorize', info: { stakeAccount: 'S', authority: A, newAuthority: A } }] })] }), NOW).status).toBe('green')
    expect(checkAuthorityChanges(A, data({ recentTxs: [tx({ instructions: [{ program: 'system', type: 'assign', info: { account: A, owner: 'EVILPROG' } }] })] }), NOW).status).toBe('red')
  })
  it('solana-only checks say so', () => {
    expect(checkOwnerHijack(A, data(), NOW).chains).toEqual(['solana'])
  })
})
