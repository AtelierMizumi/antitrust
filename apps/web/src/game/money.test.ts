import { describe, expect, it } from 'vitest'
import { formatMoney, formatMoneyCompact } from './money'

describe('formatMoney', () => {
  it('groups thousands in Vietnamese', () => {
    expect(formatMoney(1500, 'vi')).toBe('$1.500')
  })

  it('groups thousands in English', () => {
    expect(formatMoney(1500, 'en')).toBe('$1,500')
  })

  it('renders zero and small amounts without grouping', () => {
    expect(formatMoney(0, 'vi')).toBe('$0')
    expect(formatMoney(60, 'vi')).toBe('$60')
  })

  it('marks negative amounts', () => {
    expect(formatMoney(-250, 'vi')).toBe('-$250')
    expect(formatMoney(-2500, 'en')).toBe('-$2,500')
  })
})

describe('formatMoneyCompact', () => {
  it('keeps small amounts verbatim', () => {
    expect(formatMoneyCompact(60, 'vi')).toBe('$60')
    expect(formatMoneyCompact(999, 'vi')).toBe('$999')
  })

  it('abbreviates thousands', () => {
    expect(formatMoneyCompact(1500, 'vi')).toBe('$1,5k')
    expect(formatMoneyCompact(1500, 'en')).toBe('$1.5k')
    expect(formatMoneyCompact(2000, 'vi')).toBe('$2k')
  })

  it('keeps the sign', () => {
    expect(formatMoneyCompact(-1200, 'vi')).toBe('-$1,2k')
  })
})
