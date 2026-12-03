import { describe, it, expect } from 'vitest'
import { checkSeller } from '@/lib/checks/seller'
import { checkAdvisory } from '@/lib/checks/advisory'

describe('checkSeller', () => {
  it('na when not given', () => expect(checkSeller(undefined).status).toBe('na'))
  it('red for reported sellers', () => {
    expect(checkSeller('cryptobilis', 'Ledger').status).toBe('red')
    expect(checkSeller('Virgin Megastore Dubai').status).toBe('red')
    expect(checkSeller('bought it off TikTok').status).toBe('red')
    expect(checkSeller('Virgin Megastore Dubai').detail).toContain('Source: https://cointelegraph.com/')
  })
  it('green for manufacturer stores', () => {
    expect(checkSeller('ledger.com').status).toBe('yellow')
    expect(checkSeller('official').status).toBe('green')
  })
  it('yellow for unknown', () => expect(checkSeller('some guy on telegram').status).toBe('yellow'))
  it('applies to every chain', () => expect(checkSeller('x').chains).toEqual(['solana', 'bitcoin', 'evm']))
})

describe('checkAdvisory', () => {
  it('flags coldcard', () => expect(checkAdvisory('Coldcard', 'Mk4').status).toBe('yellow'))
  it('green when no advisory', () => expect(checkAdvisory('Ledger', 'Nano X').status).toBe('green'))
  it('na when no device', () => expect(checkAdvisory(undefined).status).toBe('na'))
})
