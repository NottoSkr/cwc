import type { Chain, CheckResult, Report, ScanInput, Status } from '@/lib/types'
import { detectAddress } from '@/lib/address'
import { UpstreamError } from '@/lib/errors'
import { checkSeller } from '@/lib/checks/seller'
import { checkAdvisory } from '@/lib/checks/advisory'
import { SOLANA_ONLY, EVM_ONLY, ALL_CHAINS, naResult } from '@/lib/checks/common'
import { fetchSolanaData } from '@/lib/solana/client'
import { solanaChecks } from '@/lib/solana/checks'
import { fetchBitcoinData } from '@/lib/bitcoin/client'
import { bitcoinChecks } from '@/lib/bitcoin/checks'
import { fetchEvmData } from '@/lib/evm/client'
import { evmChecks } from '@/lib/evm/checks'
import { getLimiter, type Limiter } from '@/lib/ratelimit'

export interface ScanDeps {
  solana?: (address: string) => ReturnType<typeof fetchSolanaData>
  bitcoin?: typeof fetchBitcoinData
  evm?: typeof fetchEvmData
  now?: Date
}

export function overallGrade(checks: CheckResult[]): 'red' | 'yellow' | 'green' {
  if (checks.some((c) => c.status === 'red')) return 'red'
  if (checks.some((c) => c.status === 'yellow' || c.status === 'error')) return 'yellow'
  return 'green'
}

const COULDNT = "Couldn't check right now. Try again in a minute."

function errorChecks(chain: Chain): CheckResult[] {
  const err = (id: string, title: string, chains: Chain[]): CheckResult => ({ id, title, status: 'error' as Status, detail: COULDNT, chains })
  const shared = [err('fresh-wallet', 'Brand-new wallet check', ALL_CHAINS), err('dormancy', 'Recent outgoing activity', ALL_CHAINS)]
  const sol = SOLANA_ONLY.map(([id, t]) => (chain === 'solana' ? err(id, t, ['solana']) : naResult(id, t, ['solana'], 'Solana-only check.')))
  const evm = EVM_ONLY.map(([id, t]) => (chain === 'evm' ? err(id, t, ['evm']) : naResult(id, t, ['evm'], 'Ethereum/EVM-only check.')))
  return [...shared, ...sol, ...evm]
}

const defaultSolana = (address: string) =>
  fetchSolanaData(address, `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY ?? ''}`)

export async function runScan(input: ScanInput, deps: ScanDeps = {}): Promise<Report> {
  const now = deps.now ?? new Date()
  const base = [checkSeller(input.seller, input.deviceBrand), checkAdvisory(input.deviceBrand, input.deviceModel)]
  let chainChecks: CheckResult[]
  try {
    if (input.chain === 'solana') {
      chainChecks = solanaChecks(input.address, await (deps.solana ?? defaultSolana)(input.address), now, input.purchaseDate)
    } else if (input.chain === 'bitcoin') {
      chainChecks = bitcoinChecks(input.address, await (deps.bitcoin ?? fetchBitcoinData)(input.address), now, input.purchaseDate)
    } else {
      chainChecks = evmChecks(input.address, await (deps.evm ?? fetchEvmData)(input.address), now, input.purchaseDate)
    }
  } catch (e) {
    if (!(e instanceof UpstreamError)) console.error('scan failed', e)
    chainChecks = errorChecks(input.chain)
  }
  const checks = [...chainChecks, ...base]
  return { chain: input.chain, address: input.address, overall: overallGrade(checks), checks, scannedAt: now.toISOString() }
}

export interface RawScanBody {
  address?: unknown
  purchaseDate?: unknown
  deviceBrand?: unknown
  deviceModel?: unknown
  seller?: unknown
}

const str = (v: unknown, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

/** Validates raw input. Returns a ScanInput or a user-facing error. */
export function parseScanInput(body: RawScanBody): { ok: true; input: ScanInput } | { ok: false; error: string } {
  const d = detectAddress(typeof body.address === 'string' ? body.address : '')
  if (!d.ok) return { ok: false, error: d.reason }
  const purchaseDate = str(body.purchaseDate, 10)
  return {
    ok: true,
    input: { chain: d.chain, address: d.address, purchaseDate, deviceBrand: str(body.deviceBrand, 40), deviceModel: str(body.deviceModel, 40), seller: str(body.seller) },
  }
}

export async function handleScanRequest(
  body: RawScanBody,
  ip: string,
  deps: ScanDeps & { limiter?: Limiter | null } = {},
): Promise<{ status: number; body: Report | { error: string } }> {
  const parsed = parseScanInput(body)
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } }
  const limiter = deps.limiter === undefined ? getLimiter() : deps.limiter
  if (limiter && !(await limiter.limit(`scan:${ip}`)).success) return { status: 429, body: { error: 'Too many scans. Try again in an hour.' } }
  return { status: 200, body: await runScan(parsed.input, deps) }
}
