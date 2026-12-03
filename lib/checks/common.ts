import type { Chain, CheckResult, Status } from '@/lib/types'

export const ALL_CHAINS: Chain[] = ['solana', 'bitcoin', 'evm']
const DAY = 86400

export function short(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a
}

export function fmtDate(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 10)
}

function fresh(status: Status, detail: string): CheckResult {
  return { id: 'fresh-wallet', title: 'Brand-new wallet check', status, detail, chains: ALL_CHAINS }
}

/** oldestTime in unix seconds. `where` names the chain when several are scanned (EVM). */
export function freshWalletResult(oldestTime: number | null, reachedOldest: boolean, purchaseDate?: string, where?: string): CheckResult {
  if (!purchaseDate) {
    if (oldestTime !== null) {
      const on = where ? ` on ${where}` : ''
      return fresh('yellow', `This address has been in use${on} since ${fmtDate(oldestTime)}. If your device is new, that's a red flag: the seed may have been made before you got it. Add your purchase date to check.`)
    }
    return fresh('na', 'Add the date you bought the device to run this check.')
  }
  const start = Date.parse(`${purchaseDate}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate) || Number.isNaN(start)) return fresh('na', 'That purchase date looks wrong. Use the date picker and try again.')
  const on = where ? ` on ${where}` : ''
  if (oldestTime !== null && oldestTime * 1000 < start) {
    return fresh('red', `This address was used${on} on ${fmtDate(oldestTime)}, before you bought the device. The seed may have been made before you got it. Do not fund it.`)
  }
  if (!reachedOldest) {
    return fresh('yellow', "This address has too much history for us to reach its first transaction, so we couldn't confirm it's brand-new. A new device should give you an address with no history.")
  }
  if (oldestTime === null) return fresh('green', "No history yet, which is what a new wallet should look like. But a pre-made seed looks exactly the same until someone funds it, so this alone doesn't prove your seed is clean. Turn on canary alerts and test with a small amount first.")
  return fresh('green', `First activity${on} was on ${fmtDate(oldestTime)}, after you bought the device.`)
}

export function dormancyResult(lastOutgoing: number | null, now: Date, where?: string): CheckResult {
  const base = { id: 'dormancy', title: 'Recent outgoing activity', chains: ALL_CHAINS }
  if (lastOutgoing !== null && now.getTime() / 1000 - lastOutgoing <= 30 * DAY) {
    const on = where ? ` on ${where}` : ''
    return { ...base, status: 'yellow', detail: `Money or a signed transaction left this wallet${on} on ${fmtDate(lastOutgoing)}. If this wasn't you, treat it as a red flag.` }
  }
  return { ...base, status: 'green', detail: 'No outgoing activity in the last 30 days.' }
}

export function naResult(id: string, title: string, chains: Chain[], why: string): CheckResult {
  return { id, title, status: 'na', detail: why, chains }
}

export const SOLANA_ONLY: [string, string][] = [
  ['time-bomb', 'Pre-signed "time bomb" transactions'],
  ['owner-hijack', 'Wallet owner hijack'],
  ['hidden-permissions', 'Hidden token permissions'],
  ['authority-changes', 'Control handed to someone else'],
]
export const EVM_ONLY: [string, string][] = [
  ['delegation', 'Secret smart-contract takeover (EIP-7702)'],
  ['approvals', 'Token approvals'],
]
