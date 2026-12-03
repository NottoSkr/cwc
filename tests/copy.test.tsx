import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { COPY } from '@/lib/copy'
import { Banner } from '@/components/Banner'
import { RescueSteps } from '@/components/RescueSteps'
import { GradeHeader } from '@/components/GradeHeader'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|json)$/.test(f) ? [p] : []
  })
}

describe('copy rules', () => {
  it('banner text is exact', () => {
    expect(renderToStaticMarkup(<Banner />)).toContain('We will never ask for your seed phrase or private key. Anyone who does is scamming you.')
  })
  it('green grade uses the exact wording plus the device disclaimer', () => {
    const html = renderToStaticMarkup(<GradeHeader overall="green" />)
    expect(html).toContain('No red flags found.')
    expect(html).toContain("This scan can&#x27;t see inside your device. A tampered device can still leak your seed.")
  })
  it('red grade sends people to the rescue steps', () => {
    const html = renderToStaticMarkup(<GradeHeader overall="red" />)
    expect(html).toContain(COPY.redHeading)
    expect(html).toContain('href="/rescue"')
  })
  it('rescue steps are in order and repeat the seed warning', () => {
    const html = renderToStaticMarkup(<RescueSteps />)
    const order = ['Stop sending', 'Buy a new device', 'Set it up yourself', 'Move your funds', 'Report the seller']
    const idx = order.map((s) => html.indexOf(s))
    expect(idx.every((i) => i >= 0)).toBe(true)
    expect([...idx].sort((a, b) => a - b)).toEqual(idx)
    expect(html).toContain('We will never ask for your seed phrase or private key.')
  })
  it('never calls a wallet "safe" anywhere in user-facing code', () => {
    const all = [...files('lib'), ...files('components'), ...files('app'), ...files('data')]
    for (const f of all) expect({ f, hit: /\bsafe\b/i.test(readFileSync(f, 'utf8')) }).toEqual({ f, hit: false })
  })
})
