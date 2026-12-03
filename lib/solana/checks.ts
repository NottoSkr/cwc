import type { CheckResult, Status } from '@/lib/types'
import type { SolanaData } from './client'
import { SYSTEM_PROGRAM } from './client'
import { freshWalletResult, dormancyResult, short, naResult, EVM_ONLY, fmtDate } from '@/lib/checks/common'

const TOKEN_PROGRAMS = new Set(['spl-token', 'spl-token-2022'])
const NON_WALLET_OWNERS: Record<string, string> = {
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: 'a token account',
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: 'a token account',
  Stake11111111111111111111111111111111111111: 'a stake account',
  Vote111111111111111111111111111111111111111: 'a vote account',
}

const sol = (id: string, title: string, status: Status, detail: string): CheckResult => ({ id, title, status, detail, chains: ['solana'] })
const SCOPE_NOTE = 'We checked your latest 200 transactions.'

export function checkFreshWallet(_address: string, data: SolanaData, _now: Date, purchaseDate?: string): CheckResult {
  const times = data.signatures.map((s) => s.blockTime).filter((x): x is number => x !== null)
  const oldest = times.length ? Math.min(...times) : null
  return freshWalletResult(oldest, data.reachedOldest, purchaseDate)
}

export function checkDormancy(address: string, data: SolanaData, now: Date): CheckResult {
  const times = data.recentTxs.filter((t) => t.signers.includes(address) && t.blockTime !== null).map((t) => t.blockTime as number)
  const ownerLatest = times.length ? Math.max(...times) : null
  const recent = now.getTime() / 1000 - 30 * 86400
  const unsigned = data.tokenActivity
    .filter((a) => a.lastTime >= recent && (ownerLatest === null || a.lastTime > ownerLatest))
    .sort((x, y) => y.lastTime - x.lastTime)[0]
  if (unsigned) {
    return {
      ...dormancyResult(ownerLatest, now),
      status: 'yellow',
      detail: `Tokens moved in or out of your token account for ${short(unsigned.mint)} on ${fmtDate(unsigned.lastTime)} without this wallet signing. That's normal for a deposit, but if tokens left and you didn't do it, someone with a delegate may have drained it.`,
    }
  }
  return dormancyResult(ownerLatest, now)
}

export function checkOwnerHijack(_address: string, data: SolanaData, _now: Date): CheckResult {
  const title = 'Wallet owner hijack'
  if (!data.account) return sol('owner-hijack', title, 'green', 'No SOL balance right now (empty or emptied), so there is no owner to hijack.')
  const kind = NON_WALLET_OWNERS[data.account.owner]
  if (kind) {
    return sol('owner-hijack', title, 'yellow', `This looks like ${kind}, not a wallet. Paste your wallet address instead (the one your device shows you).`)
  }
  if (data.account.owner !== SYSTEM_PROGRAM) {
    return sol('owner-hijack', title, 'red', `This wallet's owner was changed to the program ${data.account.owner}. That's how "assign" drainers take control. Don't send anything to it.`)
  }
  return sol('owner-hijack', title, 'green', 'Owned by the normal System Program, as it should be.')
}

export function checkDelegates(_address: string, data: SolanaData, _now: Date): CheckResult {
  const title = 'Hidden token permissions'
  const live = data.tokenAccounts.filter((a) => a.delegate && a.delegatedAmount && a.delegatedAmount !== '0')
  if (live.length) {
    const list = live.map((a) => `token ${short(a.mint)} → ${short(a.delegate!)}`).join(', ')
    return sol('hidden-permissions', title, 'red', `Someone else can move some of your tokens: ${list}. A cold wallet should have no delegates. Revoke them or move the funds.`)
  }
  return sol('hidden-permissions', title, 'green', 'No one else is approved to move your tokens.')
}

export function checkTimeBomb(address: string, data: SolanaData, _now: Date): CheckResult {
  const title = 'Pre-signed "time bomb" transactions'
  const drift = "That's the setup used in the Drift drain: a transaction you sign can wait and land later. Don't sign anything you can't fully read."
  const own = new Set<string>()
  for (const tx of data.recentTxs) {
    for (const ix of tx.instructions) {
      if (ix.program !== 'system') continue
      if (ix.type === 'initializeNonce' && ix.info.nonceAuthority === address) {
        if (tx.feePayer !== address) {
          return sol('time-bomb', title, 'red', `Someone else (${short(tx.feePayer)}) created a nonce account that you control (${short(ix.info.nonceAccount ?? '')}). ${drift}`)
        }
        own.add(ix.info.nonceAccount)
      }
      if (ix.type === 'authorizeNonce' && ix.info.newAuthorized === address && ix.info.nonceAuthority !== address) {
        return sol('time-bomb', title, 'red', `Someone handed you control of a nonce account (${short(ix.info.nonceAccount ?? '')}). ${drift}`)
      }
      if (ix.type === 'advanceNonce' && ix.info.nonceAuthority === address && tx.feePayer !== address) {
        return sol('time-bomb', title, 'red', `Someone else (${short(tx.feePayer)}) submitted a pre-signed transaction of yours (signature ${short(tx.signature)}). If you didn't expect that, move your funds now.`)
      }
    }
  }
  if (data.nonceAccounts === null) {
    return sol('time-bomb', title, 'yellow', `We couldn't search every nonce account on Solana right now, so we can't rule this out. ${own.size ? 'You also have a nonce account you set up yourself. ' : ''}${SCOPE_NOTE}`)
  }
  const foreign = data.nonceAccounts.filter((n) => !own.has(n))
  if (foreign.length) {
    return sol('time-bomb', title, 'red', `${foreign.length} nonce account(s) name this wallet as their controller (${foreign.map(short).join(', ')}), and we didn't see you create them. ${drift}`)
  }
  if (data.nonceAccounts.length || own.size) {
    return sol('time-bomb', title, 'yellow', 'You have a durable nonce account. Only keep it if you set it up yourself.')
  }
  return sol('time-bomb', title, 'green', 'No nonce accounts name this wallet, and no pre-signed transactions of yours were submitted by someone else.')
}

export function checkAuthorityChanges(address: string, data: SolanaData, _now: Date): CheckResult {
  const title = 'Control handed to someone else'
  for (const tx of data.recentTxs) {
    for (const ix of tx.instructions) {
      const i = ix.info
      if (TOKEN_PROGRAMS.has(ix.program) && ix.type === 'setAuthority' && (i.authority === address || i.multisigAuthority === address) && i.newAuthority && i.newAuthority !== address) {
        return sol('authority-changes', title, 'red', `Control of a token account (${short(i.account ?? i.mint ?? '')}) was handed from this wallet to ${short(i.newAuthority ?? 'nobody')}. If you didn't do this, move your funds.`)
      }
      const stakeFrom = i.authority ?? i.authorityBase
      const stakeTo = i.newAuthority ?? i.newAuthorized
      if (ix.program === 'stake' && ix.type.startsWith('authorize') && stakeFrom === address && stakeTo && stakeTo !== address) {
        return sol('authority-changes', title, 'red', `Control of a stake account (${short(i.stakeAccount ?? '')}) was handed to ${short(stakeTo)}. If you didn't do this, move your funds.`)
      }
      if (ix.program === 'system' && ix.type === 'assign' && i.account === address) {
        return sol('authority-changes', title, 'red', `This wallet was assigned to the program ${short(i.owner ?? '')}. That's how "assign" drainers take control.`)
      }
    }
  }
  return sol('authority-changes', title, 'green', `No control changes found. ${SCOPE_NOTE}`)
}

export function solanaChecks(address: string, data: SolanaData, now: Date, purchaseDate?: string): CheckResult[] {
  return [
    checkFreshWallet(address, data, now, purchaseDate),
    checkDormancy(address, data, now),
    checkTimeBomb(address, data, now),
    checkOwnerHijack(address, data, now),
    checkDelegates(address, data, now),
    checkAuthorityChanges(address, data, now),
    ...EVM_ONLY.map(([id, title]) => naResult(id, title, ['evm'], 'Ethereum/EVM-only check. It does not apply to Solana.')),
  ]
}
