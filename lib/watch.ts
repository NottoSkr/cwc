import { detectAddress } from '@/lib/address'
import type { Store } from '@/lib/store'
import type { Limiter } from '@/lib/ratelimit'

export async function handleWatchRequest(
  body: { address?: unknown },
  ip: string,
  deps: { store: Store; limiter: Limiter | null; botUsername: string | undefined },
): Promise<{ status: number; body: { id: string; telegramLink: string } | { error: string } }> {
  const d = detectAddress(typeof body.address === 'string' ? body.address : '')
  if (!d.ok) return { status: 400, body: { error: d.reason } }
  if (!deps.botUsername) return { status: 503, body: { error: 'Alerts are not set up yet.' } }
  if (deps.limiter && !(await deps.limiter.limit(`watch:${ip}`)).success) return { status: 429, body: { error: 'Too many requests. Try again in an hour.' } }
  const w = await deps.store.createWatch(d.chain, d.address)
  return { status: 200, body: { id: w.id, telegramLink: `https://t.me/${deps.botUsername}?start=${w.id}` } }
}
