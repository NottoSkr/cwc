import advisoriesJson from '@/data/advisories.json'
import type { CheckResult, Status } from '@/lib/types'

interface Advisory { brand: string; models: string[]; severity: 'red' | 'yellow'; summary: string; sourceUrl: string }
const advisories = advisoriesJson as Advisory[]

function result(status: Status, detail: string): CheckResult {
  return { id: 'device-advisory', title: 'Known device problems', status, detail, chains: ['solana', 'bitcoin', 'evm'] }
}

export function checkAdvisory(brand?: string, model?: string): CheckResult {
  const b = (brand ?? '').trim().toLowerCase()
  if (!b) return result('na', 'Pick your device to check for known problems.')
  const m = (model ?? '').trim().toLowerCase()
  const hit = advisories.find(
    (a) => a.brand.toLowerCase() === b && (a.models.length === 0 || a.models.some((x) => m.includes(x.toLowerCase()))),
  )
  if (!hit) return result('green', 'No known published problems for this device in our list.')
  return result(hit.severity, `${hit.summary} Source: ${hit.sourceUrl}`)
}
