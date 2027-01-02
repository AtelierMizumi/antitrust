import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ENVIRONMENTS, type EnvironmentId } from '../game/environments'
import { playSound } from '../game/sound'
import { type Lang, nextLang, type TKey, t } from '../i18n'
import { UiIcon, type UiIconName } from './SvgIcons'
import { usePresence } from './usePresence'

interface GameMenuProps {
  lang: Lang
  environment: EnvironmentId
  muted: boolean
  ambienceOn: boolean
  customRules: number
  leaveLabel: string
  onEnvironmentChange: (env: EnvironmentId) => void
  onToggleMuted: () => void
  onToggleAmbience: () => void
  onToggleLang: () => void
  onOpenRules: () => void
  onOpenGraphicsHelp: () => void
  onLeave: () => void
}

export function envIcon(id: EnvironmentId): UiIconName {
  if (id === 'cafe-evening') return 'lantern'
  if (id === 'rooftop-sunset') return 'sunset'
  return 'leaf'
}

function MenuRow({
  icon,
  label,
  onClick,
  checked,
  danger = false,
  children,
}: {
  icon: UiIconName
  label: string
  onClick: () => void
  checked?: boolean
  danger?: boolean
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      {...(checked === undefined ? {} : { role: 'switch', 'aria-checked': checked })}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-semibold transition-colors ${
        danger ? 'text-debt hover:bg-debt/10' : 'text-ink hover:bg-grass'
      }`}
    >
      <UiIcon name={icon} className="h-[18px] w-[18px] shrink-0" />
      <span className="flex-1">{label}</span>
      {checked !== undefined && (
        <span
          aria-hidden="true"
          className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
            checked ? 'bg-felt' : 'bg-line'
          }`}
        >
          <span
            className={`h-4 w-4 rounded-full bg-white transition-transform ${
              checked ? 'translate-x-4' : ''
            }`}
          />
        </span>
      )}
      {children}
    </button>
  )
}

/** Everything that is set once and then forgotten, kept away from the actions of a turn. */
export function GameMenu({
  lang,
  environment,
  muted,
  ambienceOn,
  customRules,
  leaveLabel,
  onEnvironmentChange,
  onToggleMuted,
  onToggleAmbience,
  onToggleLang,
  onOpenRules,
  onOpenGraphicsHelp,
  onLeave,
}: GameMenuProps) {
  const [open, setOpen] = useState(false)
  const { mounted, leaving } = usePresence(open, 140)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const closeThen = (action: () => void) => () => {
    playSound('click', muted)
    setOpen(false)
    action()
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        onClick={() => {
          playSound('click', muted)
          setOpen((o) => !o)
        }}
        className="hud-button"
      >
        <UiIcon name="sliders" className="h-4 w-4" />
        <span>{t(lang, 'menu.open')}</span>
      </button>

      {mounted && (
        <div
          data-leaving={leaving}
          className="menu-pop paper-card absolute top-full right-0 z-50 mt-3 max-h-[calc(100dvh-84px)] w-72 overflow-y-auto rounded-2xl p-2"
        >
          <div className="px-2.5 pt-2 pb-3">
            <div className="pb-2 text-sm font-semibold text-ink">{t(lang, 'env.title')}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {ENVIRONMENTS.map((env) => (
                <button
                  key={env.id}
                  type="button"
                  aria-pressed={env.id === environment}
                  onClick={() => {
                    playSound('click', muted)
                    onEnvironmentChange(env.id)
                  }}
                  className={`choice flex flex-col items-center gap-1.5 px-1 py-2.5 text-center ${
                    env.id === environment ? 'choice-on' : ''
                  }`}
                >
                  <UiIcon name={envIcon(env.id)} className="h-5 w-5" />
                  <span className="text-[11px] leading-tight font-bold">
                    {t(lang, env.labelKey as TKey)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-line py-1">
            <MenuRow
              icon={muted ? 'volumeOff' : 'volumeOn'}
              label={t(lang, 'menu.sound')}
              checked={!muted}
              onClick={onToggleMuted}
            />
            <MenuRow
              icon="music"
              label={t(lang, 'menu.ambience')}
              checked={ambienceOn}
              onClick={onToggleAmbience}
            />
            <MenuRow icon="globe" label={t(lang, 'menu.language')} onClick={onToggleLang}>
              <span className="text-xs font-bold text-ink-soft">
                {lang.toUpperCase()} → {nextLang(lang).toUpperCase()}
              </span>
            </MenuRow>
          </div>
          <div className="border-t border-line py-1">
            <MenuRow icon="info" label={t(lang, 'rules.title')} onClick={closeThen(onOpenRules)}>
              {customRules > 0 && (
                <span className="tnum text-xs font-bold text-ink-soft">
                  {t(lang, 'menu.customRules', { n: customRules })}
                </span>
              )}
            </MenuRow>
            <MenuRow
              icon="cube"
              label={t(lang, 'graphics.help')}
              onClick={closeThen(onOpenGraphicsHelp)}
            />
          </div>
          <div className="border-t border-line pt-1">
            <MenuRow icon="logout" label={leaveLabel} danger onClick={closeThen(onLeave)} />
          </div>
        </div>
      )}
    </div>
  )
}
