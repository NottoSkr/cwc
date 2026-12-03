import { headers } from 'next/headers'
import { parseScanInput, runScan } from '@/lib/scan'
import { getLimiter, clientIp } from '@/lib/ratelimit'
import { GradeHeader } from '@/components/GradeHeader'
import { CheckCard } from '@/components/CheckCard'
import { WatchButton } from '@/components/WatchButton'
import type { CheckResult } from '@/lib/types'

export const maxDuration = 60

const ORDER: Record<CheckResult['status'], number> = { red: 0, yellow: 1, error: 2, green: 3, na: 4 }
const CHAIN_LABEL = { solana: 'Solana', bitcoin: 'Bitcoin', evm: 'Ethereum · Base · BNB Chain · Arbitrum' }
const SELLER_LABEL: Record<string, string> = { retail: 'store', marketplace: 'marketplace', social: 'social media', secondhand: 'secondhand' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function ReportPage({ searchParams }: PageProps<'/report'>) {
  const q = await searchParams
  const sellerType = one(q.sellerType)
  const sellerName = one(q.sellerName)?.trim()
  const seller = sellerType === 'official' ? 'official' : [sellerName, sellerType ? SELLER_LABEL[sellerType] : undefined].filter(Boolean).join(' ') || undefined

  const parsed = parseScanInput({
    address: one(q.address),
    purchaseDate: one(q.purchaseDate),
    deviceBrand: one(q.brand),
    deviceModel: one(q.model),
    seller,
  })

  if (!parsed.ok) {
    return (
      <main className="card">
        <h1>Hmm.</h1>
        <p>{parsed.error}</p>
        <a className="btn btn-primary" href="/">Try again</a>
      </main>
    )
  }

  const limiter = getLimiter()
  if (limiter && !(await limiter.limit(`scan:${clientIp(await headers())}`)).success) {
    return (
      <main className="card">
        <h1>Slow down a little</h1>
        <p>Too many scans. Try again in an hour.</p>
      </main>
    )
  }

  const report = await runScan(parsed.input)
  const checks = [...report.checks].sort((a, b) => ORDER[a.status] - ORDER[b.status])
  const applicable = checks.filter((c) => c.status !== 'na')
  const notApplicable = checks.filter((c) => c.status === 'na')

  return (
    <main>
      <GradeHeader overall={report.overall} />

      <section className="card meta">
        <div><span className="muted">Chain</span> {CHAIN_LABEL[report.chain]}</div>
        <div className="addr"><span className="muted">Address</span> <code>{report.address}</code></div>
        <div><span className="muted">Scanned</span> {new Date(report.scannedAt).toUTCString()}</div>
      </section>

      {report.overall !== 'red' && <WatchButton chain={report.chain} address={report.address} />}

      <section className="checks">
        {applicable.map((c) => <CheckCard key={c.id} check={c} />)}
      </section>

      {notApplicable.length > 0 && (
        <details className="card na">
          <summary>{notApplicable.length} checks don&apos;t apply to this chain</summary>
          {notApplicable.map((c) => <CheckCard key={c.id} check={c} />)}
        </details>
      )}

      <p className="muted small center">Screenshot this report to share it. The link works too: it re-runs the scan live.</p>
      <p className="center"><a href="/">Scan another wallet</a></p>
    </main>
  )
}
