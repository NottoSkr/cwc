import { COPY } from '@/lib/copy'

const STEPS: [string, string][] = [
  ['Stop sending anything to this wallet.', "Don't top it up, don't \"test\" it, and don't sign anything with it."],
  ["Buy a new device directly from the manufacturer's own website.", 'Not a reseller, marketplace, social media seller, or a store return.'],
  ['Set it up yourself and write down the new seed.', 'Never use a seed that came in the box, on a card, or from an app or website.'],
  ['Move your funds to the new wallet yourself.', 'Send a small test amount first and confirm it arrives, then move the rest.'],
  ['Report the seller to the manufacturer and local police.', 'Keep the box, receipt, and device. They are evidence.'],
]

export function RescueSteps() {
  return (
    <div className="rescue">
      <ol>
        {STEPS.map(([title, body]) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{body}</span>
          </li>
        ))}
      </ol>
      <p className="rescue-warn">{COPY.banner.split('. Anyone')[0]}.</p>
    </div>
  )
}
