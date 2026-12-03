import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

export interface Limiter { limit(key: string): Promise<{ success: boolean }> }

let cached: Limiter | null | undefined

/** Returns null when Upstash isn't configured (local dev). */
export function getLimiter(): Limiter | null {
  if (cached !== undefined) return cached
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  cached = url && token
    ? new Ratelimit({ redis: new Redis({ url, token }), limiter: Ratelimit.slidingWindow(20, '1 h'), prefix: 'rl' })
    : null
  return cached
}

export function clientIp(headers: Headers): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'unknown'
}
