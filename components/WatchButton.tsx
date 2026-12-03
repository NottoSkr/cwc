'use client'

import { useState } from 'react'
import type { Chain } from '@/lib/types'

export function WatchButton({ address }: { chain: Chain; address: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')

  async function start() {
    setState('loading')
    try {
      const res = await fetch('/api/watch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Something went wrong.')
      setLink(json.telegramLink)
      setState('ready')
    } catch (e) {
      setError((e as Error).message)
      setState('error')
    }
  }

  return (
    <section className="card watch">
      <h2>🐤 Step 2: the canary test</h2>
      <p className="muted">
        A tampered device&apos;s seed sits quiet until you fund it, so a clean scan isn&apos;t enough. Send a small test amount, turn on alerts, and
        wait a few days. If anything moves that you didn&apos;t do, you&apos;ll get a Telegram message and you&apos;ve only lost the test money. Free during beta.
      </p>
      {state === 'ready' ? (
        <a className="btn btn-telegram" href={link} target="_blank" rel="noopener noreferrer">Open Telegram and tap Start →</a>
      ) : (
        <button className="btn btn-telegram" onClick={start} disabled={state === 'loading'}>
          {state === 'loading' ? 'Setting up…' : 'Turn on alerts'}
        </button>
      )}
      {state === 'error' && <p className="small" style={{ color: 'var(--red)' }}>{error}</p>}
    </section>
  )
}
