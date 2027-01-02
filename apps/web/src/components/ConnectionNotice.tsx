import { DEFAULT_DISCONNECT_BOT_GRACE_MS, type P2pRoomSnapshot } from '../game/p2pRoom'
import type { Lang } from '../i18n'
import { t } from '../i18n'

interface ConnectionNoticeProps {
  snap: P2pRoomSnapshot
  lang: Lang
  onRetry: () => void
  onLeave: () => void
}

/** A guest without the host cannot play; a host without the room server still can. */
export function isCutOff(snap: P2pRoomSnapshot): boolean {
  return snap.status === 'error' || (!snap.isHost && !snap.p2pOpen)
}

export function ConnectionNotice({ snap, lang, onRetry, onLeave }: ConnectionNoticeProps) {
  const gaveUp = snap.status === 'error'
  const cutOff = isCutOff(snap)
  if (!cutOff && snap.status !== 'reconnecting') return null
  // Kicked or opened elsewhere: trying again would be refused.
  const canRetry = !gaveUp || snap.errorCode === 'reconnect_failed'
  const body = gaveUp
    ? canRetry
      ? t(lang, 'link.gaveUpBody')
      : t(lang, snap.errorCode === 'kicked' ? 'p2p.errKicked' : 'link.closedBody')
    : cutOff
      ? t(lang, 'link.lostBody', { s: DEFAULT_DISCONNECT_BOT_GRACE_MS / 1000 })
      : t(lang, 'link.serverBody')

  return (
    <div className={cutOff ? 'link-notice link-notice-blocking' : 'link-notice'}>
      <div role="alert" className="link-card">
        <p className="flex items-center gap-2 font-display text-base font-extrabold text-ink">
          {!gaveUp && <span aria-hidden="true" className="link-spinner" />}
          {t(lang, gaveUp ? 'link.gaveUp' : cutOff ? 'link.lost' : 'link.server')}
        </p>
        <p className="text-sm text-ink-soft">{body}</p>
        {cutOff && (
          <div className="flex gap-2 pt-1">
            {canRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-tactile btn-tactile-primary px-4 py-2 text-sm"
              >
                {t(lang, 'link.retry')}
              </button>
            )}
            <button
              type="button"
              onClick={onLeave}
              className="btn-tactile btn-tactile-secondary px-4 py-2 text-sm"
            >
              {t(lang, 'p2p.leaveRoom')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
