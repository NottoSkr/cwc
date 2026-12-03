import { RescueSteps } from '@/components/RescueSteps'

export const metadata = { title: 'Rescue steps: Cold Wallet Check' }

export default function Rescue() {
  return (
    <main>
      <section className="grade grade-red">
        <div className="grade-icon" aria-hidden>🛟</div>
        <h1>Think your wallet is compromised?</h1>
        <p>Move fast, but don&apos;t panic-click anything. Do these in order.</p>
      </section>
      <section className="card">
        <RescueSteps />
      </section>
    </main>
  )
}
