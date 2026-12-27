import type { Card } from '@antitrust/content'
import { useEffect, useRef, useState } from 'react'
import { playSound } from '../game/sound'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { peelProgressFromDrag, shouldSnapReveal } from '../scene/cardPeel'
import { UiIcon } from './SvgIcons'

interface CardPeelModalProps {
  card: Card
  lang: Lang
  muted: boolean
  secondsLeft?: number | null
  onClose: () => void
}

/**
 * Interactive "nặn thẻ" card reveal modal. Players drag the card cover to peek
 * at the card underneath, or snap/click Reveal Now for instant play.
 */
export function CardPeelModal({
  card,
  lang,
  muted,
  secondsLeft = null,
  onClose,
}: CardPeelModalProps) {
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const [revealed, setRevealed] = useState(reducedMotion)
  const [peel, setPeel] = useState(0)
  const [dragging, setDragging] = useState(false)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const dragOrigin = useRef<{ x: number; y: number; startedSound: boolean } | null>(null)

  const isLuck = card.deck === 'luck'

  const reveal = () => {
    if (revealed) return
    setPeel(1)
    setRevealed(true)
    setDragging(false)
    playSound('card', muted)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && revealed) onClose()
      if (e.key === 'Enter') {
        if (revealed) {
          onClose()
        } else {
          setPeel(1)
          setRevealed(true)
          playSound('card', muted)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, muted, onClose])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (revealed) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragOrigin.current = { x: e.clientX, y: e.clientY, startedSound: false }
    setDragging(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (revealed || !dragOrigin.current || !cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    const dx = e.clientX - dragOrigin.current.x
    const dy = e.clientY - dragOrigin.current.y
    const next = peelProgressFromDrag(dx, dy, rect.width, rect.height)
    if (next > 0.08 && !dragOrigin.current.startedSound) {
      dragOrigin.current.startedSound = true
      playSound('click', muted)
    }
    setPeel(next)
  }

  const handlePointerUp = () => {
    if (revealed) return
    setDragging(false)
    dragOrigin.current = null
    if (shouldSnapReveal(peel)) {
      reveal()
    } else {
      setPeel(0)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-peel-title"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink/55 p-4 backdrop-blur-[3px]"
    >
      <div
        ref={cardRef}
        className="relative h-[340px] w-[264px] select-none overflow-hidden rounded-2xl border-2 border-ink bg-paper shadow-[0_10px_0_#9b6e43,0_24px_48px_rgba(15,29,23,0.45)] sm:h-[370px] sm:w-[288px]"
      >
        {/* Revealed card face underneath */}
        <div className="flex h-full flex-col items-center justify-between p-6 text-center">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-ink px-3 py-1 text-xs font-extrabold ${
              isLuck ? 'bg-coral text-ink' : 'bg-felt text-paper'
            }`}
          >
            <UiIcon name="card" className="h-3.5 w-3.5" />
            <span>{t(lang, isLuck ? 'card.luck' : 'card.market')}</span>
          </div>

          <div className="flex flex-col gap-3">
            <h3 id="card-peel-title" className="font-display text-2xl font-extrabold text-ink">
              {pickText(card.name, lang)}
            </h3>
            <p className="text-sm font-medium leading-relaxed text-ink-soft">
              {pickText(card.text, lang)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-tactile btn-tactile-primary w-full py-2.5 text-sm"
          >
            {t(lang, 'card.ok')}
          </button>
        </div>

        {/* Draggable tactile sleeve cover ("nặn thẻ") */}
        {!revealed && (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              transform: `translate(${peel * -68}%, ${peel * -84}%) rotate(${peel * -18}deg)`,
              opacity: Math.max(0.18, 1 - peel * 0.72),
              transition: dragging
                ? 'none'
                : 'transform 260ms cubic-bezier(0.34,1.4,0.64,1), opacity 220ms ease',
              touchAction: 'none',
            }}
            className={`absolute inset-0 flex cursor-grab flex-col items-center justify-between rounded-2xl border-2 border-ink p-6 text-center active:cursor-grabbing ${
              isLuck
                ? 'bg-gradient-to-br from-[#ff8f58] via-coral to-[#e06127] text-ink'
                : 'bg-gradient-to-br from-[#386050] via-felt to-felt-deep text-paper'
            }`}
          >
            <div className="flex h-full w-full flex-col items-center justify-between rounded-xl border-2 border-dashed border-current/45 p-4">
              <span className="font-display text-xs font-extrabold tracking-widest uppercase opacity-90">
                Antitrust
              </span>
              <div className="flex flex-col items-center gap-2">
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-current/70 bg-black/10">
                  <UiIcon name="card" className="h-9 w-9" />
                </span>
                <span className="font-display text-xl font-extrabold">
                  {t(lang, isLuck ? 'card.luck' : 'card.market')}
                </span>
              </div>
              <span className="rounded-full border border-current/45 bg-black/10 px-3 py-1 text-[11px] font-bold">
                {t(lang, 'card.peelHint')}
              </span>
            </div>
          </div>
        )}
      </div>

      {!revealed && (
        <button
          type="button"
          onClick={reveal}
          className="btn-tactile btn-tactile-neutral px-5 py-2 text-xs"
        >
          {t(lang, 'card.revealNow')}
        </button>
      )}
      {secondsLeft !== null && (
        <span
          className={`tnum inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-extrabold ${
            secondsLeft <= 10 ? 'bg-debt text-white' : 'bg-gold-bright text-ink'
          }`}
        >
          <UiIcon name="clock" className="h-3.5 w-3.5" />
          {t(lang, 'hud.timerSeconds', { s: secondsLeft })}
        </span>
      )}
    </div>
  )
}
