import type { CheckResult } from '@/lib/types'

const LABEL: Record<CheckResult['status'], string> = {
  red: 'Red flag',
  yellow: 'Check this',
  green: 'Clear',
  error: "Couldn't check",
  na: 'Not for this chain',
}

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g)
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p.replace(/[.,]$/, '')} target="_blank" rel="noopener noreferrer">
            {new URL(p.replace(/[.,]$/, '')).hostname}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

export function CheckCard({ check }: { check: CheckResult }) {
  return (
    <article className={`check check-${check.status}`}>
      <header>
        <h3>{check.title}</h3>
        <span className={`pill pill-${check.status}`}>{LABEL[check.status]}</span>
      </header>
      <p>
        <Linkified text={check.detail} />
      </p>
    </article>
  )
}
