import type { Settings } from '@antitrust/content'
import { classicMode } from '@antitrust/content'
import type { LobbyEmoteKind, WarmupScore } from '@antitrust/net'
import { useRef, useState } from 'react'
import { ENVIRONMENTS, type EnvironmentId } from '../game/environments'
import { buildInviteUrl, type P2pRoomSnapshot } from '../game/p2pRoom'
import { playSound } from '../game/sound'
import { defaultAppearance, pickNextUnusedAppearance } from '../game/tokens'
import type { BotDifficulty, Seat } from '../game/types'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'
import type { ChatEntry } from './ChatDrawer'
import { LobbyLounge, type SeatEmoteBurst, type WarmupRollSnapshot } from './LobbyLounge'
import { RulesCustomizer } from './RulesCustomizer'
import { LobbyEmoteBubbleSvg, PawnSvg, UiIcon, type UiIconName } from './SvgIcons'
import { TokenPickerTray } from './TokenPickerTray'

const SEAT_INTERACT_BUTTONS: Array<{ emote: LobbyEmoteKind; icon: UiIconName; labelKey: TKey }> = [
  { emote: 'cheers', icon: 'cheers', labelKey: 'emote.cheers' },
  { emote: 'poke', icon: 'poke', labelKey: 'emote.poke' },
  { emote: 'wave', icon: 'users', labelKey: 'emote.wave' },
  { emote: 'applause', icon: 'applause', labelKey: 'emote.applause' },
]

export type LobbyMode = 'local' | 'online'

interface LobbyProps {
  lang: Lang
  seats: Seat[]
  settings: Settings
  environment: EnvironmentId
  muted: boolean
  mode: LobbyMode
  initialJoinCode?: string
  p2p: P2pRoomSnapshot | null
  onModeChange: (mode: LobbyMode) => void
  onCreateRoom: (name: string) => void
  onJoinRoom: (name: string, code: string) => void
  onLeaveRoom: () => void
  onKickPeer: (peerId: string) => void
  onOpenChat: () => void
  chatUnread: number
  chatMessages: ChatEntry[]
  readyPeers: ReadonlySet<string>
  myReady: boolean
  warmupScores: WarmupScore[]
  lastWarmupRoll: WarmupRollSnapshot | null
  seatBursts: Record<string, SeatEmoteBurst>
  onToggleReady: () => void
  onSendLobbyChat: (text: string) => void
  onInteractSeat: (targetKey: string, targetName: string, emote: LobbyEmoteKind) => void
  onRollWarmupDice: () => void
  onBotRollWarmup: () => void
  onQuickEmoteAll: (emote: LobbyEmoteKind) => void
  onSelectMyAppearance: (token: string, color: string) => void
  onSeatsChange: (seats: Seat[]) => void
  onSettingsChange: (settings: Settings) => void
  boardId?: string
  onBoardIdChange?: (boardId: string) => void
  modeId?: string
  onModeIdChange?: (modeId: string) => void
  onEnvironmentChange: (env: EnvironmentId) => void
  onStart: () => void
}

function p2pErrorText(lang: Lang, code: string | null): string | null {
  if (!code) return null
  switch (code) {
    case 'invalid_room_code':
      return t(lang, 'p2p.errInvalidCode')
    case 'room_not_found':
      return t(lang, 'p2p.errNotFound')
    case 'room_exists':
      return t(lang, 'p2p.errExists')
    case 'room_full':
      return t(lang, 'p2p.errFull')
    case 'kicked':
      return t(lang, 'p2p.errKicked')
    case 'peer_id_taken':
      return t(lang, 'p2p.errPeerIdTaken')
    default:
      return t(lang, 'p2p.errGeneric', { code })
  }
}

export function Lobby({
  lang,
  seats,
  settings,
  environment,
  muted,
  mode,
  initialJoinCode = '',
  p2p,
  onModeChange,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onKickPeer,
  onOpenChat,
  chatUnread,
  chatMessages,
  readyPeers,
  myReady,
  warmupScores,
  lastWarmupRoll,
  seatBursts,
  onToggleReady,
  onSendLobbyChat,
  onInteractSeat,
  onRollWarmupDice,
  onBotRollWarmup,
  onQuickEmoteAll,
  onSelectMyAppearance,
  onSeatsChange,
  onSettingsChange,
  boardId = 'hanoi',
  onBoardIdChange,
  modeId = classicMode.id,
  onModeIdChange,
  onEnvironmentChange,
  onStart,
}: LobbyProps) {
  const hasHuman = seats.some((s) => s.kind === 'human')
  const maxSeats = 30
  const nextSeatKey = useRef(seats.length)
  const [seatKeys, setSeatKeys] = useState<string[]>(() => seats.map((_, i) => `seat-${i}`))
  const [onlineName, setOnlineName] = useState(() => {
    if (initialJoinCode.trim()) return t(lang, 'p2p.roleGuest')
    return seats[0]?.name || t(lang, 'lobby.namePlaceholder')
  })
  const [joinCode, setJoinCode] = useState(initialJoinCode)
  const [copied, setCopied] = useState(false)
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null)

  const inOnlineRoom =
    mode === 'online' &&
    p2p !== null &&
    p2p.roomCode !== '' &&
    p2p.status !== 'idle' &&
    p2p.status !== 'error'
  const isOnlineHost = inOnlineRoom && p2p.isHost
  const isOnlineGuest = inOnlineRoom && !p2p.isHost
  const botSeats = seats.filter((s) => s.kind === 'bot')
  const onlineTotalSeats = p2p?.seats.length ?? 0
  const canStartLocal = seats.length >= 2 && hasHuman
  const canStartOnline = isOnlineHost && onlineTotalSeats >= 2
  const rulesEditable = mode === 'local' || isOnlineHost
  const errorBanner = p2p?.status === 'error' ? p2pErrorText(lang, p2p.errorCode) : null

  function updateSeat(idx: number, patch: Partial<Seat>) {
    onSeatsChange(seats.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
  }

  function addSeat() {
    if (seats.length >= maxSeats) return
    playSound('click', muted)
    const usedTokens = new Set(seats.map((s, i) => s.token ?? defaultAppearance(i).token))
    const usedColors = new Set(seats.map((s, i) => s.color ?? defaultAppearance(i).color))
    const picked = pickNextUnusedAppearance(usedTokens, usedColors, seats.length)
    nextSeatKey.current += 1
    setSeatKeys((prev) => [...prev, `seat-${nextSeatKey.current}`])
    onSeatsChange([
      ...seats,
      {
        kind: 'bot',
        name: t(lang, 'lobby.botName', { n: seats.length }),
        difficulty: 'normal',
        token: picked.token,
        color: picked.color,
      },
    ])
  }

  function addBotOnly() {
    if (onlineTotalSeats >= maxSeats) return
    playSound('click', muted)
    const usedTokens = new Set<string>()
    const usedColors = new Set<string>()
    for (const [i, s] of (p2p?.seats ?? []).entries()) {
      const def = defaultAppearance(i)
      usedTokens.add(s.token ?? def.token)
      usedColors.add(s.color ?? def.color)
    }
    const picked = pickNextUnusedAppearance(usedTokens, usedColors, onlineTotalSeats)
    nextSeatKey.current += 1
    setSeatKeys((prev) => [...prev, `seat-${nextSeatKey.current}`])
    onSeatsChange([
      ...seats,
      {
        kind: 'bot',
        name: t(lang, 'lobby.botName', { n: botSeats.length + 1 }),
        difficulty: 'normal',
        token: picked.token,
        color: picked.color,
      },
    ])
  }

  function togglePicker(key: string) {
    playSound('click', muted)
    setOpenPickerKey((prev) => (prev === key ? null : key))
  }

  function removeSeat(idx: number, allowBelowTwo = false) {
    if (!allowBelowTwo && seats.length <= 2) return
    playSound('click', muted)
    setSeatKeys((prev) => prev.filter((_, i) => i !== idx))
    onSeatsChange(seats.filter((_, i) => i !== idx))
  }

  async function copyInviteLink() {
    if (!p2p?.roomCode) return
    const url = buildInviteUrl(window.location.origin, window.location.pathname, p2p.roomCode)
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // ignore clipboard errors in restricted contexts
    }
    playSound('click', muted)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="lobby-panel flex min-h-0 flex-col overflow-hidden rounded-2xl bg-paper shadow-2xl">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
        {/* Mode switch pills: Local vs Online P2P */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              playSound('click', muted)
              onModeChange('local')
            }}
            className={`btn-tactile inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm ${
              mode === 'local' ? 'btn-tactile-primary' : 'btn-tactile-neutral'
            }`}
          >
            <UiIcon name="dice" className="h-4 w-4" />
            {t(lang, 'p2p.modeLocal')}
          </button>
          <button
            type="button"
            onClick={() => {
              playSound('click', muted)
              onModeChange('online')
            }}
            className={`btn-tactile inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm ${
              mode === 'online' ? 'btn-tactile-primary' : 'btn-tactile-neutral'
            }`}
          >
            <UiIcon name="users" className="h-4 w-4" />
            {t(lang, 'p2p.modeOnline')}
          </button>
        </div>

        <div className="flex flex-col gap-6">
          {/* Seats / online room */}
          <div className="flex min-w-0 flex-col gap-5">
            {mode === 'local' ? (
              <section className="flex flex-col gap-3">
                <div>
                  <h2 className="font-display text-xl font-extrabold text-ink">
                    {t(lang, 'lobby.seats')}
                  </h2>
                  <p className="text-sm text-ink-soft">
                    {t(lang, 'lobby.seatsHint', { max: maxSeats })}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  {seats.map((seat, idx) => {
                    const seatKey = `local-${idx}`
                    const burst = seatBursts[seatKey]
                    const fallback = defaultAppearance(idx)
                    const seatToken = seat.token ?? fallback.token
                    const seatColor = seat.color ?? fallback.color
                    const pickerOpen = openPickerKey === seatKey
                    const otherUsedTokens = new Set<string>()
                    seats.forEach((other, j) => {
                      if (j !== idx) otherUsedTokens.add(other.token ?? defaultAppearance(j).token)
                    })
                    return (
                      <div
                        key={seatKeys[idx] ?? `seat-fallback-${seat.name}`}
                        className="flex flex-col"
                      >
                        <div
                          className={`relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 bg-white/85 px-3 py-2 sm:flex sm:flex-wrap ${
                            pickerOpen ? 'border-ink bg-white' : 'border-line'
                          } ${burst ? 'seat-nudge border-ink' : ''}`}
                        >
                          {burst && (
                            <LobbyEmoteBubbleSvg
                              key={burst.id}
                              emote={burst.emote}
                              fromName={burst.fromName}
                              label={t(lang, `emote.${burst.emote}` as TKey)}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => togglePicker(seatKey)}
                            aria-label={`${t(lang, 'token.pickHint')} — ${seat.name || `Seat ${idx + 1}`}`}
                            title={t(lang, 'token.pickHint')}
                            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 transition hover:scale-105 active:scale-95 ${
                              pickerOpen
                                ? 'border-coral-dark bg-grass shadow-sm'
                                : 'border-line bg-paper/80 hover:border-ink'
                            }`}
                          >
                            <PawnSvg token={seatToken} color={seatColor} size={28} />
                          </button>
                          <input
                            type="text"
                            value={seat.name}
                            aria-label={`${t(lang, 'lobby.yourName')} ${idx + 1}`}
                            onChange={(e) => updateSeat(idx, { name: e.target.value })}
                            placeholder={t(lang, 'lobby.namePlaceholder')}
                            className="min-w-0 flex-1 rounded-lg border border-line bg-paper/60 px-2.5 py-1.5 text-sm font-semibold text-ink focus:border-ink focus:outline-none sm:min-w-[120px]"
                          />
                          <button
                            type="button"
                            disabled={seats.length <= 2}
                            onClick={() => removeSeat(idx)}
                            className="rounded-lg border border-transparent p-1.5 text-ink-soft hover:border-debt/40 hover:bg-debt/10 hover:text-debt disabled:opacity-30 sm:order-last"
                            aria-label={`Remove seat ${idx + 1}`}
                          >
                            <UiIcon name="close" className="h-4 w-4" />
                          </button>
                          <div className="col-span-3 flex flex-wrap items-center gap-2 sm:contents">
                            <select
                              value={seat.kind}
                              aria-label={`${t(lang, 'lobby.seats')} ${idx + 1}`}
                              onChange={(e) =>
                                updateSeat(idx, {
                                  kind: e.target.value === 'human' ? 'human' : 'bot',
                                })
                              }
                              className="flex-1 rounded-lg border border-line bg-paper px-2 py-1.5 text-sm font-semibold text-ink sm:flex-none"
                            >
                              <option value="human">{t(lang, 'lobby.human')}</option>
                              <option value="bot">{t(lang, 'lobby.bot')}</option>
                            </select>
                            {seat.kind === 'bot' && (
                              <select
                                value={seat.difficulty}
                                aria-label={t(lang, 'lobby.difficulty')}
                                onChange={(e) =>
                                  updateSeat(idx, { difficulty: e.target.value as BotDifficulty })
                                }
                                className="flex-1 rounded-lg border border-line bg-paper px-2 py-1.5 text-sm font-semibold text-ink sm:flex-none"
                              >
                                <option value="easy">{t(lang, 'lobby.diff_easy')}</option>
                                <option value="normal">{t(lang, 'lobby.diff_normal')}</option>
                                <option value="hard">{t(lang, 'lobby.diff_hard')}</option>
                              </select>
                            )}
                            {idx > 0 && pickerOpen && (
                              <div className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-paper/75 px-1 py-0.5">
                                {SEAT_INTERACT_BUTTONS.map((btn) => (
                                  <button
                                    key={btn.emote}
                                    type="button"
                                    title={`${t(lang, btn.labelKey)} ${seat.name}`}
                                    aria-label={`${t(lang, btn.labelKey)} ${seat.name}`}
                                    onClick={() =>
                                      onInteractSeat(
                                        seatKey,
                                        seat.name || `Seat ${idx + 1}`,
                                        btn.emote,
                                      )
                                    }
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-felt transition hover:bg-grass active:scale-90"
                                  >
                                    <UiIcon name={btn.icon} className="h-3.5 w-3.5" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        {pickerOpen && (
                          <TokenPickerTray
                            lang={lang}
                            token={seatToken}
                            color={seatColor}
                            usedTokens={otherUsedTokens}
                            onChange={(nextToken, nextColor) =>
                              updateSeat(idx, { token: nextToken, color: nextColor })
                            }
                            onClose={() => setOpenPickerKey(null)}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={seats.length >= maxSeats}
                    onClick={addSeat}
                    className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1.5 px-4 py-2 text-sm"
                  >
                    <UiIcon name="plus" className="h-4 w-4" />
                    {t(lang, 'lobby.addSeat')}
                  </button>
                  <div className="text-xs font-bold text-debt">
                    {seats.length < 2
                      ? t(lang, 'lobby.minSeats')
                      : !hasHuman
                        ? t(lang, 'lobby.needHuman')
                        : null}
                  </div>
                </div>
              </section>
            ) : !inOnlineRoom ? (
              /* Online pre-room Create / Join card */
              <section className="flex flex-col gap-3">
                <div>
                  <h2 className="font-display text-xl font-extrabold text-ink">
                    {t(lang, 'p2p.modeOnline')}
                  </h2>
                  <p className="text-sm text-ink-soft">{t(lang, 'p2p.onlineHint')}</p>
                </div>

                {errorBanner && (
                  <div className="rounded-xl border-2 border-debt/40 bg-debt/10 px-3 py-2 text-xs font-bold text-debt">
                    {errorBanner}
                  </div>
                )}

                <label className="flex flex-col gap-1.5 text-xs font-bold text-ink-soft">
                  <span>{t(lang, 'lobby.yourName')}</span>
                  <input
                    type="text"
                    value={onlineName}
                    maxLength={40}
                    onChange={(e) => setOnlineName(e.target.value)}
                    placeholder={t(lang, 'lobby.namePlaceholder')}
                    className="rounded-xl border border-line bg-white/95 px-3 py-2.5 text-sm font-semibold text-ink focus:border-ink focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-white/75 p-4">
                    <div className="flex items-center gap-2 text-felt">
                      <UiIcon name="crown" className="h-5 w-5" />
                      <span className="font-display text-base font-extrabold text-ink">
                        {t(lang, 'p2p.createRoom')}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!onlineName.trim() || p2p?.status === 'connecting'}
                      onClick={() => {
                        playSound('click', muted)
                        onCreateRoom(onlineName.trim())
                      }}
                      className="btn-tactile btn-tactile-primary inline-flex w-full items-center justify-center gap-1.5 py-2.5 text-sm"
                    >
                      <UiIcon name="plus" className="h-4 w-4" />
                      {t(lang, 'p2p.createRoom')}
                    </button>
                  </div>

                  <form
                    className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-white/75 p-4"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!onlineName.trim() || !joinCode.trim()) return
                      playSound('click', muted)
                      onJoinRoom(onlineName.trim(), joinCode.trim())
                    }}
                  >
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="p2p-join-code"
                        className="font-display text-base font-extrabold text-ink"
                      >
                        {t(lang, 'p2p.roomCode')}
                      </label>
                      <input
                        id="p2p-join-code"
                        type="text"
                        value={joinCode}
                        maxLength={12}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder={t(lang, 'p2p.roomCodePlaceholder')}
                        className="tnum rounded-xl border border-line bg-paper/70 px-3 py-2 text-sm font-extrabold tracking-widest text-ink uppercase focus:border-ink focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={
                        !onlineName.trim() || !joinCode.trim() || p2p?.status === 'connecting'
                      }
                      className="btn-tactile btn-tactile-neutral inline-flex w-full items-center justify-center gap-1.5 py-2.5 text-sm"
                    >
                      <UiIcon name="link" className="h-4 w-4" />
                      {t(lang, 'p2p.joinRoom')}
                    </button>
                  </form>
                </div>
              </section>
            ) : (
              /* Online in-room presence + bots view */
              <section className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-line pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tnum font-display inline-flex items-center gap-1.5 rounded-xl border border-line bg-gold-bright px-3 py-1 text-base font-extrabold tracking-widest text-ink shadow-sm">
                      #{p2p.roomCode}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-felt/30 bg-grass px-2.5 py-1 text-xs font-bold text-felt">
                      <UiIcon name="wifi" className="h-3.5 w-3.5" />
                      {p2p.status === 'connecting'
                        ? t(lang, 'p2p.connecting')
                        : p2p.status === 'reconnecting'
                          ? t(lang, 'p2p.reconnecting')
                          : `${t(lang, p2p.isHost ? 'p2p.roleHost' : 'p2p.roleGuest')} · ${t(lang, 'p2p.connectedPeers', { n: p2p.connectedPeers.length })}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const humanPeers = p2p.seats.filter((s) => !s.isBot && s.peerId !== null)
                      const readyCount = humanPeers.filter(
                        (s) => s.peerId !== null && readyPeers.has(s.peerId),
                      ).length
                      return (
                        <span className="tnum inline-flex items-center gap-1 rounded-full border border-ink/25 bg-paper-warm px-2.5 py-1 text-[11px] font-extrabold text-ink">
                          <UiIcon name="check" className="h-3 w-3 text-cash" />
                          {t(lang, 'lounge.readyCount', {
                            ready: readyCount,
                            total: humanPeers.length,
                          })}
                        </span>
                      )
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        playSound('click', muted)
                        onToggleReady()
                      }}
                      className={`btn-tactile inline-flex items-center gap-1 px-2.5 py-1.5 text-xs ${
                        myReady ? 'btn-tactile-felt' : 'btn-tactile-primary'
                      }`}
                    >
                      <UiIcon name="check" className="h-3.5 w-3.5" />
                      {t(lang, myReady ? 'lounge.unready' : 'lounge.ready')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyInviteLink()}
                      className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                    >
                      <UiIcon name={copied ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                      {t(lang, copied ? 'p2p.copied' : 'p2p.copyInvite')}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenChat}
                      className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                    >
                      <UiIcon name="chat" className="h-3.5 w-3.5" />
                      {t(lang, 'chat.open')}
                      {chatUnread > 0 && (
                        <span className="tnum rounded-full bg-coral px-1.5 py-[1px] text-[10px] font-extrabold text-white">
                          {chatUnread}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playSound('click', muted)
                        onLeaveRoom()
                      }}
                      className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-debt"
                    >
                      <UiIcon name="logout" className="h-3.5 w-3.5" />
                      {t(lang, 'p2p.leaveRoom')}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-2">
                  {p2p.seats.map((seat, idx) => {
                    const isSelf = seat.peerId !== null && seat.peerId === p2p.peerId
                    const p2pReady =
                      seat.isBot ||
                      isSelf ||
                      (seat.peerId !== null && p2p.connectedPeers.includes(seat.peerId))
                    const seatIsReady = seat.peerId !== null && readyPeers.has(seat.peerId)
                    const seatKey = seat.peerId ?? `bot-${idx}`
                    const burst = seatBursts[seatKey]
                    const fallback = defaultAppearance(idx)
                    const seatToken = seat.token ?? fallback.token
                    const seatColor = seat.color ?? fallback.color
                    const pickerOpen = isSelf && openPickerKey === 'online-self'
                    const otherUsedTokens = new Set<string>()
                    p2p.seats.forEach((other, j) => {
                      if (j !== idx) otherUsedTokens.add(other.token ?? defaultAppearance(j).token)
                    })
                    return (
                      <div key={seat.peerId ?? `bot-${idx}-${seat.name}`} className="flex flex-col">
                        <div
                          className={`relative flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 bg-white/85 px-3 py-2 ${
                            pickerOpen ? 'border-ink bg-white' : 'border-line'
                          } ${burst ? 'seat-nudge border-ink' : ''}`}
                        >
                          {burst && (
                            <LobbyEmoteBubbleSvg
                              key={burst.id}
                              emote={burst.emote}
                              fromName={burst.fromName}
                              label={t(lang, `emote.${burst.emote}` as TKey)}
                            />
                          )}
                          <div className="flex min-w-0 items-center gap-2.5">
                            {isSelf ? (
                              <button
                                type="button"
                                onClick={() => togglePicker('online-self')}
                                aria-label={t(lang, 'token.pickHint')}
                                title={t(lang, 'token.pickHint')}
                                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 transition hover:scale-105 active:scale-95 ${
                                  pickerOpen
                                    ? 'border-coral-dark bg-grass shadow-sm'
                                    : 'border-coral/70 bg-paper ring-2 ring-coral/25 hover:border-ink'
                                }`}
                              >
                                <PawnSvg token={seatToken} color={seatColor} size={28} />
                              </button>
                            ) : (
                              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-paper/70">
                                <PawnSvg token={seatToken} color={seatColor} size={26} />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-display truncate text-sm font-extrabold text-ink">
                                  {seat.name}
                                </span>
                                {seat.isHost && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md border border-oak-dark/50 bg-gold-bright/60 px-1.5 py-[1px] text-[10px] font-bold text-ink">
                                    <UiIcon name="crown" className="h-3 w-3" />
                                    {t(lang, 'p2p.roleHost')}
                                  </span>
                                )}
                                {isSelf && (
                                  <span className="rounded-md bg-felt px-1.5 py-[1px] text-[10px] font-bold text-paper">
                                    {t(lang, 'panel.you')}
                                  </span>
                                )}
                                {seat.isBot && (
                                  <span className="rounded-md border border-line bg-paper-warm px-1.5 py-[1px] text-[10px] font-bold text-ink-soft">
                                    {t(lang, 'panel.bot')}
                                  </span>
                                )}
                                {!seat.isBot && (
                                  <span
                                    className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-[1px] text-[10px] font-bold ${
                                      seatIsReady
                                        ? 'border-cash/40 bg-grass text-cash'
                                        : 'border-line bg-paper-warm text-ink-soft'
                                    }`}
                                  >
                                    {seatIsReady && <UiIcon name="check" className="h-2.5 w-2.5" />}
                                    {t(
                                      lang,
                                      seatIsReady ? 'lounge.readyBadge' : 'lounge.waitingBadge',
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {isSelf && (
                              <button
                                type="button"
                                onClick={() => togglePicker('online-self')}
                                className="rounded-lg border border-line bg-paper px-2 py-1 text-[11px] font-bold text-ink hover:border-ink hover:bg-grass"
                              >
                                {t(lang, 'token.pickHint')}
                              </button>
                            )}
                            {!isSelf && (
                              <div className="flex items-center gap-1 rounded-lg border border-line bg-paper/75 px-1 py-0.5">
                                {SEAT_INTERACT_BUTTONS.map((btn) => (
                                  <button
                                    key={btn.emote}
                                    type="button"
                                    title={`${t(lang, btn.labelKey)} ${seat.name}`}
                                    aria-label={`${t(lang, btn.labelKey)} ${seat.name}`}
                                    onClick={() => onInteractSeat(seatKey, seat.name, btn.emote)}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-felt transition hover:bg-grass active:scale-90"
                                  >
                                    <UiIcon name={btn.icon} className="h-3.5 w-3.5" />
                                  </button>
                                ))}
                              </div>
                            )}
                            {!seat.isBot && (
                              <span
                                className={`h-2.5 w-2.5 rounded-full border border-ink/30 ${
                                  p2pReady ? 'bg-cash' : 'bg-gold-bright'
                                }`}
                                title={p2pReady ? 'P2P Connected' : 'Connecting'}
                              />
                            )}
                            {isOnlineHost && !seat.isBot && !isSelf && seat.peerId && (
                              <button
                                type="button"
                                onClick={() => onKickPeer(seat.peerId as string)}
                                className="rounded-lg border border-debt/30 bg-debt/10 px-2 py-1 text-[11px] font-bold text-debt hover:bg-debt/20"
                              >
                                {t(lang, 'p2p.kick')}
                              </button>
                            )}
                          </div>
                        </div>
                        {pickerOpen && (
                          <TokenPickerTray
                            lang={lang}
                            token={seatToken}
                            color={seatColor}
                            usedTokens={otherUsedTokens}
                            onChange={(nextToken, nextColor) =>
                              onSelectMyAppearance(nextToken, nextColor)
                            }
                            onClose={() => setOpenPickerKey(null)}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>

                {isOnlineHost && (
                  <div className="rounded-xl border border-line bg-paper-warm/70 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-extrabold text-ink">
                        {t(lang, 'p2p.botSection')} ({botSeats.length})
                      </span>
                      <button
                        type="button"
                        disabled={onlineTotalSeats >= maxSeats}
                        onClick={addBotOnly}
                        className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                      >
                        <UiIcon name="plus" className="h-3.5 w-3.5" />
                        {t(lang, 'p2p.addBot')}
                      </button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {seats.map((seat, idx) => {
                        if (seat.kind !== 'bot') return null
                        const botKey = `online-bot-${idx}`
                        const fallback = defaultAppearance(idx)
                        const botToken = seat.token ?? fallback.token
                        const botColor = seat.color ?? fallback.color
                        const pickerOpen = openPickerKey === botKey
                        const otherUsedTokens = new Set<string>()
                        p2p.seats.forEach((other) => {
                          if (other.token && !(other.isBot && other.name === seat.name)) {
                            otherUsedTokens.add(other.token)
                          }
                        })
                        return (
                          <div
                            key={seatKeys[idx] ?? `bot-cfg-${idx}-${seat.name}`}
                            className="flex flex-col"
                          >
                            <div className="flex items-center gap-2 rounded-lg border border-line bg-white/85 px-2.5 py-1.5">
                              <button
                                type="button"
                                onClick={() => togglePicker(botKey)}
                                aria-label={`${t(lang, 'token.pickHint')} — ${seat.name}`}
                                title={t(lang, 'token.pickHint')}
                                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition hover:scale-105 ${
                                  pickerOpen
                                    ? 'border-felt bg-grass'
                                    : 'border-line bg-paper/75 hover:border-ink'
                                }`}
                              >
                                <PawnSvg token={botToken} color={botColor} size={20} />
                              </button>
                              <input
                                type="text"
                                value={seat.name}
                                onChange={(e) => updateSeat(idx, { name: e.target.value })}
                                className="min-w-0 flex-1 rounded-md border border-line bg-paper/60 px-2 py-1 text-xs font-semibold text-ink focus:border-ink focus:outline-none"
                              />
                              <select
                                value={seat.difficulty}
                                onChange={(e) =>
                                  updateSeat(idx, { difficulty: e.target.value as BotDifficulty })
                                }
                                className="rounded-md border border-line bg-paper px-1.5 py-1 text-xs font-semibold text-ink"
                              >
                                <option value="easy">{t(lang, 'lobby.diff_easy')}</option>
                                <option value="normal">{t(lang, 'lobby.diff_normal')}</option>
                                <option value="hard">{t(lang, 'lobby.diff_hard')}</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => removeSeat(idx, true)}
                                aria-label={`Remove bot ${idx + 1}`}
                                className="rounded p-1 text-ink-soft hover:bg-debt/10 hover:text-debt"
                              >
                                <UiIcon name="close" className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            {pickerOpen && (
                              <TokenPickerTray
                                lang={lang}
                                token={botToken}
                                color={botColor}
                                usedTokens={otherUsedTokens}
                                onChange={(nextToken, nextColor) =>
                                  updateSeat(idx, { token: nextToken, color: nextColor })
                                }
                                onClose={() => setOpenPickerKey(null)}
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {isOnlineGuest && !p2p.hostPresent && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-debt/40 bg-debt/10 px-3 py-2 text-xs font-bold text-debt">
                    <span>{t(lang, 'p2p.hostDisconnected')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        playSound('click', muted)
                        onLeaveRoom()
                      }}
                      className="btn-tactile btn-tactile-danger px-2.5 py-1 text-[11px]"
                    >
                      {t(lang, 'p2p.leaveRoom')}
                    </button>
                  </div>
                )}

                {isOnlineGuest && p2p.hostPresent && (
                  <p className="rounded-xl border border-felt/25 bg-grass/70 px-3 py-2 text-xs font-bold text-felt">
                    {t(lang, 'p2p.waitingHost')}
                  </p>
                )}
              </section>
            )}
          </div>

          {/* Mode & rules column */}
          <RulesCustomizer
            lang={lang}
            boardId={boardId}
            settings={settings}
            modeId={modeId}
            rulesEditable={rulesEditable}
            isOnlineGuest={isOnlineGuest}
            muted={muted}
            onBoardIdChange={onBoardIdChange}
            onModeIdChange={onModeIdChange}
            onSettingsChange={onSettingsChange}
          />
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-ink">{t(lang, 'env.title')}</h2>
            <div className="grid grid-cols-3 gap-2">
              {ENVIRONMENTS.map((env) => {
                const selected = environment === env.id
                const icon =
                  env.id === 'park-day' ? 'leaf' : env.id === 'cafe-evening' ? 'lantern' : 'sunset'
                return (
                  <button
                    key={env.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      playSound('click', muted)
                      onEnvironmentChange(env.id)
                    }}
                    className={`choice flex flex-col items-start gap-1.5 p-2.5 text-left ${selected ? 'choice-on' : ''}`}
                  >
                    <UiIcon name={icon} className="h-5 w-5" />
                    <span className="text-xs leading-tight font-bold">
                      {t(lang, env.labelKey as TKey)}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
          {(mode === 'local' || inOnlineRoom) && (
            <LobbyLounge
              lang={lang}
              isOnline={inOnlineRoom}
              messages={chatMessages}
              scores={warmupScores}
              lastRoll={lastWarmupRoll}
              myActorKey={inOnlineRoom ? p2p.peerId : 'local-0'}
              onSendChat={onSendLobbyChat}
              onRollDice={onRollWarmupDice}
              onBotRoll={mode === 'local' ? onBotRollWarmup : undefined}
              onQuickEmoteAll={onQuickEmoteAll}
            />
          )}
        </div>
      </div>
      {(mode === 'local' || isOnlineHost) && (
        <div className="border-t border-line bg-paper p-3 sm:px-5 sm:py-4">
          <button
            type="button"
            disabled={mode === 'local' ? !canStartLocal : !canStartOnline}
            onClick={onStart}
            className="btn-tactile btn-tactile-primary inline-flex w-full items-center justify-center gap-2 py-3 text-lg"
          >
            <UiIcon name="dice" className="h-5 w-5" />
            {t(lang, 'lobby.start')}
          </button>
        </div>
      )}
    </div>
  )
}
