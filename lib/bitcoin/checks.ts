import type { CheckResult } from '@/lib/types'
import type { BitcoinData } from './client'
import { freshWalletResult, dormancyResult, naResult, SOLANA_ONLY, EVM_ONLY } from '@/lib/checks/common'

export function bitcoinChecks(_address: string, data: BitcoinData, now: Date, purchaseDate?: string): CheckResult[] {
  return [
    freshWalletResult(data.oldestTime, data.reachedOldest, purchaseDate),
    (() => {
      const d = dormancyResult(data.lastOutgoingTime, now)
      return { ...d, detail: `${d.detail} Note: we watch only this one address. Bitcoin wallets also use new receive and change addresses, so funds on those aren't covered until full-wallet scans arrive.` }
    })(),
    ...SOLANA_ONLY.map(([id, title]) => naResult(id, title, ['solana'], 'Solana-only check. It does not apply to Bitcoin.')),
    ...EVM_ONLY.map(([id, title]) => naResult(id, title, ['evm'], 'Ethereum/EVM-only check. It does not apply to Bitcoin.')),
  ]
}
