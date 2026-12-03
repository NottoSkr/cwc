import { PublicKey } from '@solana/web3.js'
import { validate as validateBtc, Network } from 'bitcoin-address-validation'
import type { Chain } from './types'

export type DetectResult = { ok: true; chain: Chain; address: string } | { ok: false; reason: string }

const INVALID = "That doesn't look like a valid address."

export function detectAddress(raw: string): DetectResult {
  const s = (raw ?? '').trim()
  if (!s) return { ok: false, reason: INVALID }
  if (/^[xyzt]pub[1-9A-HJ-NP-Za-km-z]{100,}$/.test(s) || /^(Ypub|Zpub|vpub|upub)/.test(s)) {
    return { ok: false, reason: 'Paste a single address, not an xpub. Full-wallet scans are coming later.' }
  }
  if (/^0x/i.test(s)) {
    return /^0x[0-9a-fA-F]{40}$/.test(s) ? { ok: true, chain: 'evm', address: s.toLowerCase() } : { ok: false, reason: INVALID }
  }
  const btc = /^bc1/i.test(s) ? s.toLowerCase() : s
  if (validateBtc(btc, Network.mainnet)) return { ok: true, chain: 'bitcoin', address: btc }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) {
    try {
      const pk = new PublicKey(s)
      if (pk.toBase58() === s) return { ok: true, chain: 'solana', address: s }
    } catch {
      /* fall through */
    }
  }
  return { ok: false, reason: INVALID }
}
