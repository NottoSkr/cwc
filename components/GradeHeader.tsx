import { COPY } from '@/lib/copy'

export function GradeHeader({ overall }: { overall: 'red' | 'yellow' | 'green' }) {
  if (overall === 'red') {
    return (
      <section className="grade grade-red">
        <div className="grade-icon" aria-hidden>🚨</div>
        <h1>{COPY.redHeading}</h1>
        <a className="btn btn-red" href="/rescue">What to do now →</a>
      </section>
    )
  }
  if (overall === 'yellow') {
    return (
      <section className="grade grade-yellow">
        <div className="grade-icon" aria-hidden>⚠️</div>
        <h1>{COPY.yellowHeading}</h1>
        <p>{COPY.deviceDisclaimer}</p>
      </section>
    )
  }
  return (
    <section className="grade grade-green">
      <div className="grade-icon" aria-hidden>✅</div>
      <h1>{COPY.greenHeading}</h1>
      <p>{COPY.deviceDisclaimer}</p>
    </section>
  )
}
