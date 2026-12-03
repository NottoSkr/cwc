import sellers from '@/data/sellers.json'
import type { CheckResult, Status } from '@/lib/types'

/** Only the form's "manufacturer's own website" option counts. Free text saying "official" doesn't: scam sellers use that word. */
const OFFICIAL = 'official'

function result(status: Status, detail: string): CheckResult {
  return { id: 'seller', title: 'Where you bought the device', status, detail, chains: ['solana', 'bitcoin', 'evm'] }
}

export function checkSeller(seller?: string, brand?: string): CheckResult {
  const s = (seller ?? '').trim().toLowerCase()
  if (!s) return result('na', 'Tell us where you bought the device to run this check.')
  for (const entry of sellers) {
    const names = [entry.name.toLowerCase(), ...entry.aliases]
    if (names.some((n) => s.includes(n))) {
      const brandNote = brand && entry.brands.length && !entry.brands.some((b) => b.toLowerCase() === brand.toLowerCase())
        ? ` Reports so far involve ${entry.brands.join(', ')} devices, but treat any device from here with caution.`
        : ''
      return result('red', `Owners have reported tampered devices bought from ${entry.name}. ${entry.summary}${brandNote} Until you're sure your device is clean, don't put real money on it. Source: ${entry.sourceUrl}`)
    }
  }
  if (s === OFFICIAL) {
    return result('green', "Bought directly from the manufacturer. That's the best way to buy, but tampering can still happen in shipping, so keep using the other checks.")
  }
  return result('yellow', "We don't know this seller. Tampered devices are mostly sold through resellers, marketplaces and social media. Buying direct from the manufacturer is safest.")
}
