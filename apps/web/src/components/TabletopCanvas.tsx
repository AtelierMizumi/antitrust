import type { Game, TileIndex } from '@antitrust/engine'
import { useEffect, useRef, useState } from 'react'
import type { EnvironmentId } from '../game/environments'
import type { LogEntry } from '../game/eventText'
import { playSound } from '../game/sound'
import type { Lang } from '../i18n'
import { t } from '../i18n'
import {
  type DiceRollInput,
  type MoveAnimInput,
  type TabletopCameraSnapshot,
  TabletopEngine,
} from '../scene/TabletopEngine'
import { Board } from './Board'
import { EnvironmentScene } from './EnvironmentScene'
import { UiIcon } from './SvgIcons'

interface TabletopCanvasProps {
  game: Game
  lang: Lang
  environment: EnvironmentId
  muted: boolean
  banner: LogEntry | null
  logCount: number
  diceKey: number
  lastMoved: MoveAnimInput | null
  diceRoll: DiceRollInput | null
  rollChargePower: number
  onOpenHistory: () => void
  onSelectTile: (tileIndex: TileIndex) => void
  onDiceTrayClick: () => void
}

export function TabletopCanvas({
  game,
  lang,
  environment,
  muted,
  banner,
  logCount,
  diceKey,
  lastMoved,
  diceRoll,
  rollChargePower,
  onOpenHistory,
  onSelectTile,
  onDiceTrayClick,
}: TabletopCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<TabletopEngine | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [camState, setCamState] = useState<TabletopCameraSnapshot>({
    mode: '3d',
    followMode: true,
  })

  const callbacksRef = useRef({ onSelectTile, onDiceTrayClick })
  callbacksRef.current = { onSelectTile, onDiceTrayClick }

  const initialPropsRef = useRef({ game, lang, environment, muted })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const init = initialPropsRef.current
    const engine = new TabletopEngine({
      container,
      game: init.game,
      lang: init.lang,
      environment: init.environment,
      muted: init.muted,
      callbacks: {
        onSelectTile: (tileIndex) => callbacksRef.current.onSelectTile(tileIndex),
        onDiceTrayClick: () => callbacksRef.current.onDiceTrayClick(),
        onCameraStateChange: (snapshot) => setCamState(snapshot),
        onWebGLUnavailable: () => setWebglFailed(true),
      },
    })
    engineRef.current = engine

    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    engineRef.current?.syncGame(game, lang, muted)
  }, [game, lang, muted])

  useEffect(() => {
    engineRef.current?.setEnvironment(environment)
  }, [environment])

  useEffect(() => {
    engineRef.current?.syncMoveAnimation(lastMoved)
  }, [lastMoved])

  useEffect(() => {
    engineRef.current?.syncDiceRoll(diceRoll)
  }, [diceRoll])

  useEffect(() => {
    engineRef.current?.setRollCharge(rollChargePower)
  }, [rollChargePower])

  if (webglFailed) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-auto px-3 pt-20 pb-28">
        <EnvironmentScene environment={environment} />
        <div className="rounded-full border border-oak-dark bg-paper/95 px-3 py-1 text-xs font-bold text-ink">
          {t(lang, 'webgl.fallback')}
        </div>
        <Board
          game={game}
          lang={lang}
          banner={banner}
          logCount={logCount}
          diceKey={diceKey}
          lastMoved={lastMoved}
          muted={muted}
          onOpenHistory={onOpenHistory}
          onSelectTile={onSelectTile}
        />
      </div>
    )
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Antitrust 3D Tabletop"
        role="application"
      />

      {/* Floating MOBA-style Camera Controls Dock */}
      <div className="pointer-events-auto fixed right-2.5 bottom-28 z-20 flex flex-col gap-1.5 sm:right-4 sm:bottom-4">
        <button
          type="button"
          onClick={() => {
            playSound('click', muted)
            engineRef.current?.toggleFollow()
          }}
          title={t(lang, 'camera.hint')}
          className={`btn-tactile inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs ${
            camState.followMode ? 'btn-tactile-primary' : 'btn-tactile-neutral'
          }`}
        >
          <UiIcon name="crosshair" className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">
            {t(lang, camState.followMode ? 'camera.follow' : 'camera.free')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            playSound('click', muted)
            engineRef.current?.toggleMode()
          }}
          className="btn-tactile btn-tactile-neutral inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs"
        >
          <UiIcon name="cube" className="h-3.5 w-3.5" />
          <span>{t(lang, camState.mode === '3d' ? 'camera.view3d' : 'camera.view2d')}</span>
        </button>

        <div className="flex gap-1.5">
          <button
            type="button"
            aria-label={t(lang, 'camera.zoomIn')}
            onClick={() => {
              playSound('click', muted)
              engineRef.current?.zoomBy(0.84)
            }}
            className="btn-tactile btn-tactile-neutral inline-flex h-8 w-8 items-center justify-center"
          >
            <UiIcon name="zoomIn" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={t(lang, 'camera.zoomOut')}
            onClick={() => {
              playSound('click', muted)
              engineRef.current?.zoomBy(1.19)
            }}
            className="btn-tactile btn-tactile-neutral inline-flex h-8 w-8 items-center justify-center"
          >
            <UiIcon name="zoomOut" className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          aria-label={t(lang, 'camera.reset')}
          title={t(lang, 'camera.reset')}
          onClick={() => {
            playSound('click', muted)
            engineRef.current?.resetView()
          }}
          className="btn-tactile btn-tactile-neutral inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs"
        >
          <UiIcon name="reset" className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t(lang, 'camera.reset')}</span>
        </button>
      </div>
    </div>
  )
}
