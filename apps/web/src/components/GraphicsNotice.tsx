import { useState } from 'react'
import { accelerationSettings } from '../game/graphicsHelp'
import { copyText } from '../game/invite'
import type { Lang } from '../i18n'
import { t } from '../i18n'
import { UiIcon } from './SvgIcons'

export type GraphicsReason = 'software' | 'slow' | 'help'

/** Tells the player how to switch hardware acceleration on; browsers forbid linking to settings. */
export function GraphicsNotice({
  reason,
  lang,
  force3d,
  onForce3d,
  onClose,
}: {
  reason: GraphicsReason
  lang: Lang
  force3d: boolean
  onForce3d: () => void
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const settings = accelerationSettings(navigator.userAgent)
  return (
    <section
      aria-labelledby="graphics-notice-title"
      className="banner-in paper-card fixed top-32 right-2.5 left-2.5 z-[25] lg:top-16 ml-auto max-w-md sm:right-4 rounded-2xl p-4 text-ink"
    >
      <div className="flex items-start gap-3">
        <h2 id="graphics-notice-title" className="font-display flex-1 text-base font-extrabold">
          {t(lang, `graphics.title_${reason}`)}
        </h2>
        <button
          type="button"
          aria-label={t(lang, 'graphics.close')}
          onClick={onClose}
          className="-mt-2 -mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-grass hover:text-ink"
        >
          <UiIcon name="close" className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{t(lang, `graphics.body_${reason}`)}</p>
      <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm font-medium">
        {settings.address ? (
          <li>
            {t(lang, 'graphics.stepOpen')}{' '}
            <button
              type="button"
              onClick={() => {
                void copyText(settings.address ?? '').then((ok) => setCopied(ok))
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2 py-0.5 font-bold hover:bg-grass"
            >
              {settings.address}
              <UiIcon name={copied ? 'check' : 'copy'} className="h-3.5 w-3.5" />
              <span className="sr-only">{t(lang, 'graphics.copy')}</span>
            </button>
          </li>
        ) : (
          <li>{t(lang, 'graphics.stepFind')}</li>
        )}
        <li>
          {t(lang, settings.browser === 'firefox' ? 'graphics.stepFirefox' : 'graphics.stepOn')}
        </li>
        <li>{t(lang, 'graphics.stepRestart')}</li>
      </ol>
      {reason === 'software' && !force3d && (
        <button
          type="button"
          onClick={onForce3d}
          className="mt-3 text-sm font-bold text-felt underline underline-offset-4"
        >
          {t(lang, 'graphics.force3d')}
        </button>
      )}
    </section>
  )
}
