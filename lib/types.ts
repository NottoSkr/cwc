export type Chain = 'solana' | 'bitcoin' | 'evm'
export type Status = 'red' | 'yellow' | 'green' | 'na' | 'error'

export interface CheckResult {
  id: string
  title: string
  status: Status
  detail: string
  chains: Chain[]
}

export interface ScanInput {
  chain: Chain
  address: string
  /** YYYY-MM-DD */
  purchaseDate?: string
  deviceBrand?: string
  deviceModel?: string
  seller?: string
}

export interface Report {
  chain: Chain
  address: string
  overall: 'red' | 'yellow' | 'green'
  checks: CheckResult[]
  scannedAt: string
}
