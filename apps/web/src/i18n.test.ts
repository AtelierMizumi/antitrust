import { describe, expect, it } from 'vitest'
import { interpolate, nextLang, pickText, t } from './i18n'

describe('interpolate', () => {
  it('replaces named params', () => {
    expect(interpolate('Đến lượt {name}', { name: 'Lan' })).toBe('Đến lượt Lan')
  })

  it('replaces several params including money amounts', () => {
    expect(
      interpolate('{from} trả {to} {amount} tiền thuê', { from: 'A', to: 'B', amount: 40 }),
    ).toBe('A trả B 40 tiền thuê')
  })

  it('leaves unknown placeholders untouched', () => {
    expect(interpolate('chào {name} và {other}', { name: 'A' })).toBe('chào A và {other}')
  })
})

describe('t', () => {
  it('translates in both languages', () => {
    expect(t('vi', 'action.roll')).toBe('Gieo xúc xắc')
    expect(t('en', 'action.roll')).toBe('Roll dice')
  })

  it('interpolates params', () => {
    expect(t('vi', 'lobby.botName', { n: 2 })).toBe('Bot 2')
  })
})

describe('pickText / nextLang', () => {
  it('picks the requested language from content strings', () => {
    expect(pickText({ vi: 'Xuất phát', en: 'Start' }, 'en')).toBe('Start')
    expect(pickText({ vi: 'Xuất phát', en: 'Start' }, 'vi')).toBe('Xuất phát')
  })

  it('toggles language', () => {
    expect(nextLang('vi')).toBe('en')
    expect(nextLang('en')).toBe('vi')
  })
})
