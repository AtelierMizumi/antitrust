import type { Command, Game, PlayerId } from '@antitrust/engine'
import { useEffect, useRef, useState } from 'react'
import { formatMoney } from '../game/money'
import { type ButtonVariant, moveButtons } from '../game/moveButtons'
import { playImpact, playSound } from '../game/sound'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'
import { UiIcon } from './SvgIcons'

interface ActionBarProps {
  game: Game
  moves: Command[]
  me: PlayerId | null
  lang: Lang
  muted: boolean
  onCommand: (cmd: Command, meta?: { rollPower?: number }) => void
  onRollChargeChange?: (power: number) => void
  onOpenManage: () => void
  onOpenTrade?: () => void
  busyLabel?: string | null
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-tactile btn-tactile-primary',
  neutral: 'btn-tactile btn-tactile-neutral',
  danger: 'btn-tactile btn-tactile-danger',
}

export function ActionBar({
  game,
  moves,
  me,
  lang,
  muted,
  onCommand,
  onRollChargeChange,
  onOpenManage,
  onOpenTrade,
  busyLabel = null,
}: ActionBarProps) {
  const [charging, setCharging] = useState(false)
  const [chargeLevel, setChargeLevel] = useState(0)
  const chargeStartRef = useRef<number | null>(null)
  const chargeRafRef = useRef<number | null>(null)
  const handledPointerRef = useRef(false)
  const lastSoundTickRef = useRef(0)

  const stopCharge = () => {
    if (chargeRafRef.current !== null) {
      cancelAnimationFrame(chargeRafRef.current)
      chargeRafRef.current = null
    }
    chargeStartRef.current = null
    setCharging(false)
    setChargeLevel(0)
    onRollChargeChange?.(0)
  }

  useEffect(() => {
    return () => {
      if (chargeRafRef.current !== null) cancelAnimationFrame(chargeRafRef.current)
      onRollChargeChange?.(0)
    }
  }, [onRollChargeChange])

  // Space or Enter drives the main action: hold Space to shake, release to throw.
  const keyHandlers = useRef<{ down: () => boolean; up: () => void }>({
    down: () => false,
    up: () => {},
  })
  const spaceHeld = useRef(false)
  useEffect(() => {
    const isBusyTarget = () => {
      const el = document.activeElement
      return (
        document.querySelector('[role="dialog"]') !== null ||
        (el !== null &&
          el !== document.body &&
          ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY'].includes(el.tagName))
      )
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      if (e.repeat || isBusyTarget()) return
      if (keyHandlers.current.down()) {
        e.preventDefault()
        spaceHeld.current = true
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if ((e.key !== ' ' && e.key !== 'Enter') || !spaceHeld.current) return
      spaceHeld.current = false
      keyHandlers.current.up()
    }
    // A button clicked with the mouse must not keep Space for itself; Tab focus still does.
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0 && e.target instanceof Element) e.target.closest('button')?.blur()
    }
    window.addEventListener('click', onClick)
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('click', onClick)
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [])
  keyHandlers.current = { down: () => false, up: () => {} }

  if (busyLabel && game.state.winner === null) {
    return (
      <div className="paper-card inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2 text-xs font-extrabold text-ink sm:text-sm">
        <UiIcon name="dice" className="h-4 w-4 shrink-0 text-coral-dark" />
        <span>{busyLabel}</span>
      </div>
    )
  }

  if (me === null || game.state.winner !== null) return null
  const buttons = moveButtons(game, moves, me)

  if (buttons.length === 0) {
    return (
      <div className="paper-card flex items-center justify-center rounded-2xl px-4 py-2 text-xs font-semibold text-ink-soft sm:text-sm">
        {t(lang, 'reason.notYourTurn')}
      </div>
    )
  }

  const startRollCharge = () => {
    handledPointerRef.current = false
    const now = performance.now()
    chargeStartRef.current = now
    lastSoundTickRef.current = now
    setCharging(true)
    setChargeLevel(0.12)
    onRollChargeChange?.(0.18)

    const tick = (tNow: number) => {
      if (chargeStartRef.current === null) return
      const pct = Math.min(1, 0.15 + (tNow - chargeStartRef.current) / 850)
      setChargeLevel(pct)
      onRollChargeChange?.(pct)
      if (tNow - lastSoundTickRef.current > 130 - pct * 55) {
        lastSoundTickRef.current = tNow
        playImpact('dice', 0.2 + pct * 0.5, muted)
      }
      chargeRafRef.current = requestAnimationFrame(tick)
    }
    chargeRafRef.current = requestAnimationFrame(tick)
  }

  const releaseRollCharge = (cmd: Command) => {
    if (chargeStartRef.current === null) return
    const heldMs = performance.now() - chargeStartRef.current
    const power = heldMs < 160 ? 0.55 : Math.min(1, 0.45 + heldMs / 1000)
    handledPointerRef.current = true
    stopCharge()
    playSound('click', muted)
    onCommand(cmd, { rollPower: power })
  }

  const primary =
    buttons.find((b) => b.variant === 'primary' && !b.disabled && b.command !== null) ??
    buttons.find((b) => b.command?.type === 'endTurn' && !b.disabled)
  const primaryCommand = primary?.command
  if (primaryCommand) {
    const rolling = primaryCommand.type === 'roll'
    keyHandlers.current = {
      down: () => {
        if (rolling) startRollCharge()
        else {
          playSound('click', muted)
          onCommand(primaryCommand)
        }
        return true
      },
      up: () => {
        if (!rolling) return
        releaseRollCharge(primaryCommand)
        handledPointerRef.current = false
      },
    }
  }

  return (
    <div className="paper-card flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2 sm:gap-2.5 sm:px-4 sm:py-2.5">
      {buttons.map((btn) => {
        const formattedParams = btn.params
          ? Object.fromEntries(
              Object.entries(btn.params).map(([k, v]) => [
                k,
                k === 'amount' && typeof v === 'number' ? formatMoney(v, lang) : v,
              ]),
            )
          : undefined
        const label = t(lang, btn.labelKey as TKey, formattedParams)
        const title = btn.reasonKey
          ? t(lang, btn.reasonKey as TKey)
          : btn.command?.type === 'roll'
            ? t(lang, 'action.rollHoldHint')
            : undefined
        const key = btn.command
          ? `${btn.command.type}-${'tile' in btn.command ? btn.command.tile : 'x'}`
          : btn.labelKey
        const isRoll = btn.command?.type === 'roll' && !btn.disabled

        return (
          <button
            key={key}
            type="button"
            disabled={btn.disabled}
            title={title}
            onPointerDown={
              isRoll
                ? (e) => {
                    if (e.button !== 0) return
                    e.currentTarget.setPointerCapture(e.pointerId)
                    startRollCharge()
                  }
                : undefined
            }
            onPointerUp={
              isRoll && btn.command
                ? () => {
                    if (btn.command) releaseRollCharge(btn.command)
                  }
                : undefined
            }
            onPointerCancel={isRoll ? stopCharge : undefined}
            onClick={() => {
              if (isRoll && handledPointerRef.current) {
                handledPointerRef.current = false
                return
              }
              playSound('click', muted)
              if (btn.command === null) {
                if (btn.modal === 'trade') onOpenTrade?.()
                else onOpenManage()
              } else {
                onCommand(btn.command, isRoll ? { rollPower: 0.6 } : undefined)
              }
            }}
            className={`tnum relative inline-flex items-center gap-1.5 overflow-hidden px-4 py-2 text-sm sm:px-5 sm:py-2.5 ${VARIANT_CLASSES[btn.variant]}`}
          >
            {isRoll && charging && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-gold-bright/45"
                style={{ width: `${Math.round(chargeLevel * 100)}%` }}
              />
            )}
            <UiIcon name={btn.icon} className="relative z-10 h-4 w-4 shrink-0" />
            <span className="relative z-10">
              {isRoll && charging ? t(lang, 'action.rolling') : label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
