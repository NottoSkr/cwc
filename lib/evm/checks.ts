import type { CheckResult, Status } from '@/lib/types'
import type { EvmChainData, EvmChainResult } from './client'
import { chainName } from './chains'
import { freshWalletResult, dormancyResult, naResult, SOLANA_ONLY } from '@/lib/checks/common'

const isOk = (r: EvmChainResult): r is EvmChainData => !('error' in r)

function withErrors(result: CheckResult, failed: string[]): CheckResult {
  if (!failed.length || result.status === 'red') return result
  return { ...result, status: 'error', detail: `Couldn't check ${failed.join(', ')} right now. Try again in a minute.` }
}

export function evmChecks(address: string, data: EvmChainResult[], now: Date, purchaseDate?: string): CheckResult[] {
  const ok = data.filter(isOk)
  const failed = data.filter((r) => !isOk(r)).map((r) => chainName(r.chainId))

  // Fresh wallet: earliest activity across chains
  const oldest = ok.filter((c) => c.oldestTime !== null).sort((x, y) => x.oldestTime! - y.oldestTime!)[0]
  const fresh = freshWalletResult(oldest?.oldestTime ?? null, true, purchaseDate, oldest ? chainName(oldest.chainId) : undefined)

  const latest = ok.filter((c) => c.lastOutgoingTime !== null).sort((x, y) => y.lastOutgoingTime! - x.lastOutgoingTime!)[0]
  const dorm = dormancyResult(latest?.lastOutgoingTime ?? null, now, latest ? chainName(latest.chainId) : undefined)

  const delegation = (): CheckResult => {
    const base = { id: 'delegation', title: 'Secret smart-contract takeover (EIP-7702)', chains: ['evm' as const] }
    const delegated = ok.find((c) => c.code.startsWith('0xef0100'))
    if (delegated) {
      const target = '0x' + delegated.code.slice(8, 48)
      return { ...base, status: 'red' as Status, detail: `This wallet has been delegated to a smart contract (${target}) on ${chainName(delegated.chainId)}. Drainers use this to take everything. If you didn't do this, move your funds.` }
    }
    const contract = ok.find((c) => c.code && c.code !== '0x')
    if (contract) return { ...base, status: 'yellow' as Status, detail: `This address is a contract on ${chainName(contract.chainId)}, not a normal wallet.` }
    return { ...base, status: 'green' as Status, detail: 'A normal wallet on all four chains. No contract code attached.' }
  }

  const sent = ok.reduce((s, c) => s + c.txCount, 0)
  const approvals: CheckResult = sent === 0
    ? { id: 'approvals', title: 'Token approvals', status: 'green', detail: 'This wallet has never sent a transaction, so it has never approved anyone on-chain.', chains: ['evm'] }
    : { id: 'approvals', title: 'Token approvals', status: 'yellow', detail: `This wallet has sent transactions, so it may have token approvals. Check and revoke them at https://revoke.cash/address/${address}`, chains: ['evm'] }

  return [
    withErrors(fresh, failed),
    withErrors(dorm, failed),
    withErrors(delegation(), failed),
    withErrors(approvals, failed),
    ...SOLANA_ONLY.map(([id, title]) => naResult(id, title, ['solana'], 'Solana-only check. It does not apply to EVM chains.')),
  ]
}
