import { useEffect } from 'react'
import { FEATURED_TOKENS, getTokenSpec, TOKEN_SWATCHES } from '../game/tokens'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { PawnSvg, UiIcon } from './SvgIcons'

interface TokenPickerTrayProps {
  lang: Lang
  token: string
  color: string
  usedTokens: ReadonlySet<string>
  onChange: (token: string, color: string) => void
  onClose: () => void
}

export function TokenPickerTray({
  lang,
  token,
  color,
  usedTokens,
  onChange,
  onClose,
}: TokenPickerTrayProps) {
  const activeSpec = getTokenSpec(token) ?? FEATURED_TOKENS[0]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function handleRandom() {
    const altTokens = FEATURED_TOKENS.filter((s) => s.id !== token)
    const freeTokens = altTokens.filter((s) => !usedTokens.has(s.id))
    const tokenPool = freeTokens.length > 0 ? freeTokens : altTokens
    const pickedToken = tokenPool[Math.floor(Math.random() * tokenPool.length)]?.id ?? token

    const altColors = TOKEN_SWATCHES.filter((c) => c.hex.toUpperCase() !== color.toUpperCase())
    const pickedColor = altColors[Math.floor(Math.random() * altColors.length)]?.hex ?? color
    onChange(pickedToken, pickedColor)
  }

  return (
    <div className="pop-in mt-2 flex flex-col gap-3 rounded-xl border-2 border-ink bg-paper p-3 shadow-[0_3px_0_#b59268]">
      {/* Preview header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-white/95 shadow-[inset_0_-2px_0_#e5d5bc]">
            <PawnSvg token={token} color={color} size={38} />
          </span>
          <div className="min-w-0">
            <div className="font-display truncate text-sm font-extrabold text-ink">
              {activeSpec ? pickText(activeSpec.name, lang) : token}
            </div>
            {activeSpec && (
              <p className="truncate text-[11px] font-medium text-ink-soft">
                {pickText(activeSpec.tagline, lang)}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleRandom}
            className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
          >
            <UiIcon name="shuffle" className="h-3.5 w-3.5" />
            <span>{t(lang, 'token.random')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile btn-tactile-felt inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
          >
            <UiIcon name="check" className="h-3.5 w-3.5" />
            <span>{t(lang, 'token.done')}</span>
          </button>
        </div>
      </div>

      {/* 12 sculpted shapes */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-extrabold text-ink-soft">
          {t(lang, 'token.shapeLabel')}
        </span>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6">
          {FEATURED_TOKENS.map((spec) => {
            const selected = spec.id === token
            const takenByOther = !selected && usedTokens.has(spec.id)
            return (
              <button
                key={spec.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(spec.id, color)}
                className={`relative flex flex-col items-center gap-1 rounded-xl border-2 px-1.5 py-2 text-center transition ${
                  selected
                    ? 'border-ink bg-grass shadow-[0_2px_0_#1f2933]'
                    : 'border-line bg-white/85 hover:border-ink/70 hover:bg-white'
                }`}
              >
                {takenByOther && (
                  <span
                    title={t(lang, 'token.inUse')}
                    className="absolute top-1 right-1 h-2 w-2 rounded-full border border-ink/40 bg-gold-bright"
                  />
                )}
                <PawnSvg token={spec.id} color={color} size={28} />
                <span className="line-clamp-1 font-display text-[10px] font-extrabold text-ink">
                  {pickText(spec.name, lang)}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 12 enamel paint swatches */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-extrabold text-ink-soft">
          {t(lang, 'token.colorLabel')}
        </span>
        <div className="flex flex-wrap gap-2">
          {TOKEN_SWATCHES.map((swatch) => {
            const selected = swatch.hex.toUpperCase() === color.toUpperCase()
            return (
              <button
                key={swatch.hex}
                type="button"
                aria-label={pickText(swatch.name, lang)}
                aria-pressed={selected}
                title={pickText(swatch.name, lang)}
                onClick={() => onChange(token, swatch.hex)}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-ink transition active:scale-90 ${
                  selected
                    ? 'scale-110 ring-2 ring-gold-bright ring-offset-2 ring-offset-paper'
                    : 'hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.hex }}
              >
                {selected && <UiIcon name="check" className="h-3.5 w-3.5 text-white" />}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
