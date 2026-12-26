import { useEffect } from 'react'
import type { LogEntry } from '../game/eventText'
import type { Lang } from '../i18n'
import { t } from '../i18n'
import { UiIcon } from './SvgIcons'

interface HistoryDrawerProps {
  open: boolean
  logs: LogEntry[]
  lang: Lang
  onClose: () => void
}

export function HistoryDrawer({ open, logs, lang, onClose }: HistoryDrawerProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
      className="fixed inset-0 z-40 flex justify-end bg-ink/40 backdrop-blur-[2px]"
    >
      <button
        type="button"
        aria-label={t(lang, 'history.close')}
        onClick={onClose}
        className="flex-1 cursor-default"
      />
      <div className="paper-card flex h-full w-full max-w-sm flex-col rounded-none rounded-l-2xl border-r-0 p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b-2 border-line pb-3">
          <div className="flex items-center gap-2">
            <UiIcon name="history" className="h-5 w-5 text-felt" />
            <h3 id="history-drawer-title" className="font-display text-lg font-extrabold text-ink">
              {t(lang, 'history.title')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-2.5 py-1 text-xs"
          >
            <UiIcon name="close" className="h-3.5 w-3.5" />
            {t(lang, 'history.close')}
          </button>
        </div>

        <div className="mt-3 flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {logs.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-soft">
              {t(lang, 'history.empty')}
            </div>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start gap-2.5 rounded-xl border border-line bg-white/80 px-3 py-2 text-sm text-ink"
              >
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-ink/20 bg-paper-warm text-felt">
                  <UiIcon name={entry.icon} className="h-3.5 w-3.5" />
                </span>
                <span className="leading-snug">{entry.text}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
