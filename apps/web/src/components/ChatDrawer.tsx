import { type FormEvent, useEffect, useRef, useState } from 'react'
import type { ReactionKind } from '../game/reactions'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'
import { UiIcon, type UiIconName } from './SvgIcons'

export interface ChatEntry {
  id: string
  from: string
  text: string
  ts: number
}

interface ChatDrawerProps {
  open: boolean
  messages: ChatEntry[]
  lang: Lang
  onSendChat: (text: string) => void
  onSendReaction: (kind: ReactionKind) => void
  onClose: () => void
}

const PRESET_KEYS: TKey[] = ['chat.preset1', 'chat.preset2', 'chat.preset3', 'chat.preset4']

const QUICK_REACTIONS: Array<{ kind: ReactionKind; labelKey: TKey; icon: UiIconName }> = [
  { kind: 'wave', labelKey: 'reaction.wave', icon: 'users' },
  { kind: 'celebrate', labelKey: 'reaction.celebrate', icon: 'cash' },
  { kind: 'ouch', labelKey: 'reaction.ouch', icon: 'pay' },
  { kind: 'gg', labelKey: 'reaction.gg', icon: 'win' },
  { kind: 'crown', labelKey: 'reaction.crown', icon: 'crown' },
]

function formatTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function ChatDrawer({
  open,
  messages,
  lang,
  onSendChat,
  onSendReaction,
  onClose,
}: ChatDrawerProps) {
  const [draft, setDraft] = useState('')
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (open && messages.length > 0) {
      endRef.current?.scrollIntoView({ block: 'end' })
    }
  }, [open, messages.length])

  if (!open) return null

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const clean = draft.trim()
    if (!clean) return
    onSendChat(clean)
    setDraft('')
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-drawer-title"
      className="fixed inset-0 z-40 flex justify-end bg-ink/40 backdrop-blur-[2px]"
    >
      <button
        type="button"
        aria-label={t(lang, 'chat.close')}
        onClick={onClose}
        className="flex-1 cursor-default"
      />
      <div className="paper-card flex h-full w-full max-w-sm flex-col rounded-none rounded-l-2xl border-r-0 p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b-2 border-line pb-3">
          <div className="flex items-center gap-2">
            <UiIcon name="chat" className="h-5 w-5 text-felt" />
            <div>
              <h3 id="chat-drawer-title" className="font-display text-lg font-extrabold text-ink">
                {t(lang, 'chat.title')}
              </h3>
              <p className="text-[11px] font-medium text-ink-soft">{t(lang, 'chat.note')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1 text-xs"
          >
            <UiIcon name="close" className="h-3.5 w-3.5" />
            {t(lang, 'chat.close')}
          </button>
        </div>

        <div className="mt-3 flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-soft">{t(lang, 'chat.empty')}</div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-line bg-white/85 px-3 py-2 text-sm text-ink"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-display font-extrabold text-felt">{m.from}</span>
                  <span className="tnum text-ink-soft">{formatTime(m.ts)}</span>
                </div>
                <p className="mt-0.5 break-words leading-snug text-ink">{m.text}</p>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        {/* Synced SVG reaction strip */}
        <div className="mt-3 border-t-2 border-line pt-2.5">
          <div className="mb-1.5 text-[11px] font-bold text-ink-soft">
            {t(lang, 'chat.reactTitle')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REACTIONS.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => onSendReaction(item.kind)}
                className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2 py-1 text-[11px]"
              >
                <UiIcon name={item.icon} className="h-3.5 w-3.5 text-felt" />
                <span>{t(lang, item.labelKey)}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Quick chat presets */}
        <div className="mt-2.5">
          <div className="mb-1.5 text-[11px] font-bold text-ink-soft">
            {t(lang, 'chat.quickTitle')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_KEYS.map((key) => {
              const phrase = t(lang, key)
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSendChat(phrase)}
                  className="rounded-full border border-line bg-paper-warm px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink hover:bg-grass"
                >
                  {phrase}
                </button>
              )
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={draft}
            maxLength={300}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t(lang, 'chat.placeholder')}
            aria-label={t(lang, 'chat.placeholder')}
            className="min-w-0 flex-1 rounded-xl border-2 border-line bg-white/95 px-3 py-2 text-sm font-medium text-ink focus:border-ink focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="btn-tactile btn-tactile-primary inline-flex shrink-0 items-center gap-1 px-3 py-2 text-xs"
          >
            <UiIcon name="send" className="h-3.5 w-3.5" />
            {t(lang, 'chat.send')}
          </button>
        </form>
      </div>
    </div>
  )
}
