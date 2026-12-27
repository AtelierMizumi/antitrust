import type { LobbyEmoteKind, WarmupScore } from '@antitrust/net'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import type { DiceRollOutcome } from '../game/lobbyLounge'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'
import type { ChatEntry } from './ChatDrawer'
import { DiceSvg, UiIcon, type UiIconName } from './SvgIcons'

export interface WarmupRollSnapshot {
  seq: number
  actorKey: string
  name: string
  dice: [number, number]
  outcome: DiceRollOutcome
}

export interface SeatEmoteBurst {
  id: string
  fromName: string
  emote: LobbyEmoteKind
}

interface LobbyLoungeProps {
  lang: Lang
  isOnline: boolean
  messages: ChatEntry[]
  scores: WarmupScore[]
  lastRoll: WarmupRollSnapshot | null
  myActorKey: string | null
  onSendChat: (text: string) => void
  onRollDice: () => void
  onBotRoll?: () => void
  onQuickEmoteAll: (emote: LobbyEmoteKind) => void
}

const LOUNGE_PRESET_KEYS: TKey[] = [
  'lounge.preset1',
  'lounge.preset2',
  'lounge.preset3',
  'lounge.preset4',
]

const QUICK_ROOM_EMOTES: Array<{ emote: LobbyEmoteKind; labelKey: TKey; icon: UiIconName }> = [
  { emote: 'cheers', labelKey: 'emote.cheers', icon: 'cheers' },
  { emote: 'wave', labelKey: 'emote.wave', icon: 'users' },
  { emote: 'applause', labelKey: 'emote.applause', icon: 'applause' },
]

function formatTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function LobbyLounge({
  lang,
  isOnline,
  messages,
  scores,
  lastRoll,
  myActorKey,
  onSendChat,
  onRollDice,
  onBotRoll,
  onQuickEmoteAll,
}: LobbyLoungeProps) {
  const [mobileTab, setMobileTab] = useState<'dice' | 'chat'>('dice')
  const [draft, setDraft] = useState('')
  const [cooldown, setCooldown] = useState(false)
  const [seenCount, setSeenCount] = useState(messages.length)
  const listRef = useRef<HTMLDivElement | null>(null)
  const cooldownRef = useRef<number | null>(null)

  const messageCount = messages.length
  const mobileChatUnread = mobileTab === 'dice' ? Math.max(0, messageCount - seenCount) : 0

  useEffect(() => {
    if (mobileTab === 'chat') {
      setSeenCount(messageCount)
    }
  }, [mobileTab, messageCount])

  // Scroll only the inner chat container so mobile/desktop page scroll never jumps.
  useEffect(() => {
    if (messageCount === 0) return
    const el = listRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [messageCount])

  useEffect(() => {
    return () => {
      if (cooldownRef.current !== null) {
        window.clearTimeout(cooldownRef.current)
        cooldownRef.current = null
      }
    }
  }, [])

  function handleRollClick() {
    if (cooldown) return
    setCooldown(true)
    onRollDice()
    cooldownRef.current = window.setTimeout(() => {
      cooldownRef.current = null
      setCooldown(false)
    }, 1200)
  }

  function handleSubmitChat(e: FormEvent) {
    e.preventDefault()
    const clean = draft.trim()
    if (!clean) return
    onSendChat(clean)
    setDraft('')
  }

  const displayedDice: [number, number] = lastRoll?.dice ?? [3, 4]
  const topScores = scores.slice(0, 5)

  return (
    <section
      aria-label={t(lang, 'lounge.title')}
      className="paper-card flex flex-col gap-3 rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display flex items-center gap-1.5 text-lg font-extrabold text-ink">
            <UiIcon name="cheers" className="h-5 w-5 text-felt" />
            <span>{t(lang, 'lounge.title')}</span>
          </h2>
          <p className="text-xs text-ink-soft">
            {t(lang, isOnline ? 'lounge.subtitleOnline' : 'lounge.subtitleLocal')}
          </p>
        </div>

        {/* Mobile tab switcher (< md) */}
        <div className="flex items-center gap-1.5 md:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('dice')}
            className={`btn-tactile inline-flex items-center gap-1 px-2.5 py-1 text-xs ${
              mobileTab === 'dice' ? 'btn-tactile-primary' : 'btn-tactile-neutral'
            }`}
          >
            <UiIcon name="dice" className="h-3.5 w-3.5" />
            {t(lang, 'lounge.tabDice')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab('chat')
              setSeenCount(messages.length)
            }}
            className={`btn-tactile inline-flex items-center gap-1 px-2.5 py-1 text-xs ${
              mobileTab === 'chat' ? 'btn-tactile-primary' : 'btn-tactile-neutral'
            }`}
          >
            <UiIcon name="chat" className="h-3.5 w-3.5" />
            {t(lang, 'lounge.tabChat')}
            {mobileChatUnread > 0 && (
              <span className="tnum rounded-full bg-felt px-1.5 py-[1px] text-[10px] font-extrabold text-paper">
                {mobileChatUnread}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Dice Warm-up Column */}
        <div
          className={`flex-col gap-3 rounded-xl border-2 border-line bg-white/70 p-3.5 ${
            mobileTab === 'dice' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display flex items-center gap-1.5 text-sm font-extrabold text-ink">
              <UiIcon name="dice" className="h-4 w-4 text-coral-dark" />
              {t(lang, 'lounge.diceTitle')}
            </h3>
            {lastRoll && lastRoll.outcome.streak >= 2 && (
              <span className="tnum rounded-full border border-ink bg-gold-bright px-2 py-0.5 text-[10px] font-extrabold text-ink">
                {t(lang, 'lounge.streak', { n: lastRoll.outcome.streak })}
              </span>
            )}
          </div>

          {/* Mini recessed oak & felt dice tray */}
          <div className="oak-frame flex flex-col items-center gap-2.5 rounded-2xl p-2">
            <div className="felt-mat flex w-full flex-col items-center justify-center gap-2.5 rounded-xl px-3 py-4">
              <div className="flex items-center gap-3.5">
                <DiceSvg
                  key={`d1-${lastRoll?.seq ?? 0}`}
                  value={displayedDice[0]}
                  rolling={lastRoll !== null}
                  size={48}
                />
                <DiceSvg
                  key={`d2-${lastRoll?.seq ?? 0}`}
                  value={displayedDice[1]}
                  rolling={lastRoll !== null}
                  size={48}
                />
              </div>

              {lastRoll ? (
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-center">
                  <span className="tnum text-balance rounded-full border border-paper/30 bg-paper/95 px-2.5 py-0.5 text-[11px] font-extrabold leading-snug text-ink sm:text-xs">
                    {t(lang, 'lounge.diceResult', {
                      name: lastRoll.name,
                      a: lastRoll.dice[0],
                      b: lastRoll.dice[1],
                      total: lastRoll.outcome.total,
                    })}
                  </span>
                  {lastRoll.outcome.isBoxcars && (
                    <span className="rounded-full border border-ink bg-gold-bright px-2 py-0.5 text-[10px] font-extrabold text-ink">
                      {t(lang, 'lounge.boxcars')}
                    </span>
                  )}
                  {lastRoll.outcome.isSnakeEyes && (
                    <span className="rounded-full border border-ink bg-paper-warm px-2 py-0.5 text-[10px] font-extrabold text-debt">
                      {t(lang, 'lounge.snakeEyes')}
                    </span>
                  )}
                  {lastRoll.outcome.isDoubles &&
                    !lastRoll.outcome.isBoxcars &&
                    !lastRoll.outcome.isSnakeEyes && (
                      <span className="rounded-full border border-ink bg-grass px-2 py-0.5 text-[10px] font-extrabold text-felt">
                        {t(lang, 'lounge.doubles')}
                      </span>
                    )}
                  {lastRoll.outcome.isNewRecord && (
                    <span className="rounded-full border border-ink bg-coral px-2 py-0.5 text-[10px] font-extrabold text-ink">
                      {t(lang, 'lounge.newRecord')}
                    </span>
                  )}
                </div>
              ) : (
                <p className="max-w-[230px] text-center text-[11px] font-semibold text-paper/85">
                  {t(lang, 'lounge.diceEmpty')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cooldown}
              onClick={handleRollClick}
              className="btn-tactile btn-tactile-primary inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 text-xs sm:text-sm"
            >
              <UiIcon name="dice" className="h-4 w-4 shrink-0" />
              {t(lang, cooldown ? 'lounge.rollingCooldown' : 'lounge.rollBtn')}
            </button>
            {!isOnline && onBotRoll && (
              <button
                type="button"
                onClick={onBotRoll}
                className="btn-tactile btn-tactile-neutral inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap px-2.5 py-2 text-xs"
              >
                <UiIcon name="users" className="h-3.5 w-3.5 shrink-0" />
                {t(lang, 'lounge.botRollBtn')}
              </button>
            )}
          </div>

          {/* Warm-up mini leaderboard */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-paper-warm/65 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-ink">
              <UiIcon name="trophy" className="h-3.5 w-3.5 text-gold" />
              <span>{t(lang, 'lounge.leaderboardTitle')}</span>
            </div>
            {topScores.length === 0 ? (
              <p className="text-[11px] text-ink-soft">{t(lang, 'lounge.leaderboardEmpty')}</p>
            ) : (
              <div className="flex flex-col gap-1">
                {topScores.map((entry, idx) => {
                  const isMe = myActorKey !== null && entry.actorKey === myActorKey
                  return (
                    <div
                      key={entry.actorKey}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-xs ${
                        idx === 0
                          ? 'border-oak-dark/50 bg-gold-bright/45 font-bold text-ink'
                          : isMe
                            ? 'border-felt/40 bg-grass/80 font-semibold text-ink'
                            : 'border-line bg-white/80 text-ink'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="tnum inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ink/10 text-[10px] font-extrabold">
                          {idx === 0 ? (
                            <UiIcon name="crown" className="h-3 w-3 text-gold" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <span className="truncate font-display text-xs font-extrabold">
                          {entry.name}
                        </span>
                      </div>
                      <div className="tnum flex shrink-0 items-center gap-1.5 text-[11px]">
                        <span className="rounded bg-paper px-1.5 py-[1px] font-bold text-ink-soft">
                          {entry.lastDice[0]}+{entry.lastDice[1]}
                        </span>
                        <span className="font-extrabold text-felt">
                          {t(lang, 'lounge.bestScore', { n: entry.bestTotal })}
                        </span>
                        {entry.doublesCount > 0 && (
                          <span className="hidden rounded bg-coral/25 px-1 py-[1px] text-[10px] font-bold text-coral-dark sm:inline">
                            {t(lang, 'lounge.doublesCount', { n: entry.doublesCount })}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Inline Lobby Chat Column */}
        <div
          className={`flex-col gap-2.5 rounded-xl border-2 border-line bg-white/70 p-3.5 ${
            mobileTab === 'chat' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display flex items-center gap-1.5 whitespace-nowrap text-sm font-extrabold text-ink">
              <UiIcon name="chat" className="h-4 w-4 shrink-0 text-felt" />
              {t(lang, 'lounge.chatTitle')}
            </h3>
            <div className="flex items-center gap-1">
              {QUICK_ROOM_EMOTES.map((item) => (
                <button
                  key={item.emote}
                  type="button"
                  title={t(lang, item.labelKey)}
                  aria-label={t(lang, item.labelKey)}
                  onClick={() => onQuickEmoteAll(item.emote)}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-line bg-paper text-felt transition hover:border-ink hover:bg-grass active:scale-95"
                >
                  <UiIcon name={item.icon} className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          </div>

          <div
            ref={listRef}
            className="flex h-[210px] flex-col gap-1.5 overflow-y-auto rounded-xl border border-line bg-paper/75 p-2.5"
          >
            {messages.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4 text-center text-xs text-ink-soft">
                {t(lang, 'lounge.chatEmpty')}
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-line/80 bg-white/90 px-2.5 py-1.5 text-xs text-ink"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-display font-extrabold text-felt">{m.from}</span>
                    <span className="tnum text-ink-soft">{formatTime(m.ts)}</span>
                  </div>
                  <p className="mt-0.5 break-words leading-snug text-ink">{m.text}</p>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LOUNGE_PRESET_KEYS.map((key) => {
              const phrase = t(lang, key)
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSendChat(phrase)}
                  className="rounded-full border border-line bg-paper-warm px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-ink hover:bg-grass"
                >
                  {phrase}
                </button>
              )
            })}
          </div>

          <form onSubmit={handleSubmitChat} className="mt-auto flex items-center gap-2">
            <input
              type="text"
              value={draft}
              maxLength={300}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t(lang, 'lounge.chatPlaceholder')}
              aria-label={t(lang, 'lounge.chatPlaceholder')}
              className="min-w-0 flex-1 rounded-xl border-2 border-line bg-white/95 px-3 py-1.5 text-xs font-medium text-ink focus:border-ink focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="btn-tactile btn-tactile-primary inline-flex shrink-0 items-center gap-1 px-3 py-1.5 text-xs"
            >
              <UiIcon name="send" className="h-3.5 w-3.5" />
              {t(lang, 'chat.send')}
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
