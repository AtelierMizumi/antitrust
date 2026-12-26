import { useEffect, useRef, useState } from 'react'
import { ENVIRONMENTS, type EnvironmentId, getEnvironment } from '../game/environments'
import { playSound } from '../game/sound'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'
import { UiIcon, type UiIconName } from './SvgIcons'

interface SceneSwitcherProps {
  environment: EnvironmentId
  lang: Lang
  muted: boolean
  onChange: (env: EnvironmentId) => void
}

function envIcon(id: EnvironmentId): UiIconName {
  if (id === 'cafe-evening') return 'lantern'
  if (id === 'rooftop-sunset') return 'sunset'
  return 'leaf'
}

/**
 * Compact header popover allowing live switching between all 3 living tabletop
 * environments mid-match without interrupting WebGL state or camera position.
 */
export function SceneSwitcher({ environment, lang, muted, onChange }: SceneSwitcherProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const active = getEnvironment(environment)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={t(lang, 'env.switch')}
        aria-expanded={open}
        title={t(lang, 'env.switch')}
        onClick={() => {
          playSound('click', muted)
          setOpen((o) => !o)
        }}
        className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs sm:px-2.5"
      >
        <UiIcon name={envIcon(environment)} className="h-3.5 w-3.5" />
        <span className="hidden md:inline">{t(lang, active.labelKey as TKey)}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="pop-in paper-card absolute top-full right-0 z-50 mt-2 flex w-64 flex-col gap-1.5 rounded-2xl p-2.5"
        >
          <div className="px-1.5 pt-0.5 text-[11px] font-extrabold text-ink-soft">
            {t(lang, 'env.title')}
          </div>
          {ENVIRONMENTS.map((env) => {
            const selected = env.id === environment
            return (
              <button
                key={env.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  playSound('click', muted)
                  onChange(env.id)
                  setOpen(false)
                }}
                className={`flex items-center gap-2.5 rounded-xl border-2 px-2.5 py-2 text-left transition ${
                  selected
                    ? 'border-ink bg-grass shadow-[0_2px_0_#1f2933]'
                    : 'border-line bg-white/85 hover:border-ink'
                }`}
              >
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink"
                  style={{ backgroundColor: env.themeColor }}
                >
                  <UiIcon
                    name={envIcon(env.id)}
                    className={`h-4 w-4 ${env.id === 'park-day' ? 'text-felt' : 'text-paper'}`}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-display truncate text-xs font-extrabold text-ink">
                    {t(lang, env.labelKey as TKey)}
                  </div>
                  <div className="line-clamp-1 text-[10px] font-medium text-ink-soft">
                    {t(lang, env.subtitleKey as TKey)}
                  </div>
                </div>
                {selected && <UiIcon name="check" className="h-3.5 w-3.5 shrink-0 text-felt" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
