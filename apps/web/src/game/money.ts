import type { Lang } from './types'

const formatters: Record<Lang, Intl.NumberFormat> = {
  vi: new Intl.NumberFormat('vi-VN'),
  en: new Intl.NumberFormat('en-US'),
}

/**
 * Full money string, e.g. 1500 -> "$1.500" (vi) / "$1,500" (en).
 * Negative amounts get a leading minus before the dollar sign.
 */
export function formatMoney(amount: number, lang: Lang = 'vi'): string {
  const abs = formatters[lang].format(Math.abs(amount))
  return amount < 0 ? `-$${abs}` : `$${abs}`
}

/**
 * Compact money for tight board tiles: 1500 -> "$1.5k", 60 -> "$60".
 * Rounds down to one decimal so prices stay short but honest.
 */
export function formatMoneyCompact(amount: number, lang: Lang = 'vi'): string {
  if (Math.abs(amount) < 1000) return formatMoney(amount, lang)
  const k = Math.floor(Math.abs(amount) / 100) / 10
  const sign = amount < 0 ? '-' : ''
  const sep = lang === 'vi' ? ',' : '.'
  const body = `${k}`.replace('.', sep)
  return `${sign}$${body}k`
}
