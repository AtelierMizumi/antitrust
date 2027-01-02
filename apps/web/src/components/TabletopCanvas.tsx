import type { Game, TileIndex } from '@antitrust/engine'
import { useEffect, useRef, useState } from 'react'
import type { EnvironmentId } from '../game/environments'
import { playSound } from '../game/sound'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'
import type { ViewInsets } from '../scene/cameraRig'
import {
  type DiceRollInput,
  type MoveAnimInput,
  type TabletopCameraSnapshot,
  TabletopEngine,
  type TabletopStage,
} from '../scene/TabletopEngine'
import { Board } from './Board'
import { EnvironmentScene } from './EnvironmentScene'
import { UiIcon, type UiIconName } from './SvgIcons'

interface TabletopCanvasProps {
  game: Game
  lang: Lang
  environment: EnvironmentId
  muted: boolean
  diceKey: number
  lastMoved: MoveAnimInput | null
  diceRoll: DiceRollInput | null
  rollChargePower: number
  stage: TabletopStage
  insets: ViewInsets
  rollReady: boolean
  focusTile: TileIndex | null
  onSelectTile: (tileIndex: TileIndex) => void
  onDiceThrow: (power: number) => void
  /** The flat board has no physics to make its own sounds. */
  onFlatBoard: (flat: boolean) => void
  onSlowGraphics: (reason: 'software' | 'slow') => void
  /** The player insists on 3D although the browser draws on the CPU. */
  force3d: boolean
}

export function TabletopCanvas({
  game,
  lang,
  environment,
  muted,
  diceKey,
  lastMoved,
  diceRoll,
  rollChargePower,
  stage,
  insets,
  rollReady,
  focusTile,
  onSelectTile,
  onDiceThrow,
  onFlatBoard,
  onSlowGraphics,
  force3d,
}: TabletopCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<TabletopEngine | null>(null)
  const [flatBoard, setFlatBoard] = useState(false)
  const [camState, setCamState] = useState<TabletopCameraSnapshot>({
    mode: '3d',
    followMode: true,
  })

  const callbacksRef = useRef({ onSelectTile, onDiceThrow, onFlatBoard, onSlowGraphics })
  callbacksRef.current = { onSelectTile, onDiceThrow, onFlatBoard, onSlowGraphics }

  const latestRef = useRef({ game, lang, environment, muted, stage, insets, rollReady, focusTile })
  latestRef.current = { game, lang, environment, muted, stage, insets, rollReady, focusTile }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const init = latestRef.current
    const showFlatBoard = (flat: boolean) => {
      setFlatBoard(flat)
      callbacksRef.current.onFlatBoard(flat)
    }
    showFlatBoard(false)
    const engine = new TabletopEngine({
      container,
      game: init.game,
      lang: init.lang,
      environment: init.environment,
      muted: init.muted,
      stage: init.stage,
      insets: init.insets,
      allowSoftware: force3d,
      callbacks: {
        onSelectTile: (tileIndex) => callbacksRef.current.onSelectTile(tileIndex),
        onDiceThrow: (power) => callbacksRef.current.onDiceThrow(power),
        onCameraStateChange: (snapshot) => setCamState(snapshot),
        onWebGLUnavailable: () => showFlatBoard(true),
        onSlowGraphics: (reason) => {
          callbacksRef.current.onSlowGraphics(reason)
          if (reason === 'software' && !force3d) showFlatBoard(true)
        },
      },
    })
    engineRef.current = engine
    engine.setRollReady(init.rollReady)
    engine.setFocusTile(init.focusTile)

    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [force3d])

  // Insets and stage go first so a new match animates in with the right framing.
  useEffect(() => {
    engineRef.current?.setInsets(insets)
  }, [insets])

  useEffect(() => {
    engineRef.current?.syncGame(game, lang, muted)
  }, [game, lang, muted])

  useEffect(() => {
    engineRef.current?.setStage(stage)
  }, [stage])

  useEffect(() => {
    engineRef.current?.setRollReady(rollReady)
  }, [rollReady])

  useEffect(() => {
    engineRef.current?.setFocusTile(focusTile)
  }, [focusTile])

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

  if (flatBoard && !force3d) {
    // The flat board cannot tilt away from the deed card, so leave room for it.
    const deed = stage === 'play' ? 'clamp(0px, 100dvh - 700px, 84px)' : '0px'
    const side = `min(100dvw - ${insets.left + insets.right + 16}px, 100dvh - ${insets.top + insets.bottom + 16}px - ${deed})`
    return (
      <div
        className="relative flex h-full w-full flex-col items-center justify-center gap-2"
        style={{
          padding: `${insets.top}px ${insets.right}px calc(${insets.bottom}px + ${deed}) ${insets.left}px`,
        }}
      >
        <EnvironmentScene environment={environment} />
        <div className="relative shrink-0" style={{ width: `calc(${side})` }}>
          <Board
            game={game}
            lang={lang}
            diceKey={diceKey}
            lastMoved={lastMoved}
            muted={muted}
            onSelectTile={onSelectTile}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="table-fade relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Antitrust 3D Tabletop"
        role="application"
      />

      {stage === 'play' && (
        <div className="hud-right camera-dock">
          {[
            { key: 'camera.zoomIn', icon: 'zoomIn', run: () => engineRef.current?.zoomBy(0.84) },
            { key: 'camera.zoomOut', icon: 'zoomOut', run: () => engineRef.current?.zoomBy(1.19) },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              aria-label={t(lang, b.key as TKey)}
              title={t(lang, b.key as TKey)}
              onClick={() => {
                playSound('click', muted)
                b.run()
              }}
              className="camera-button camera-zoom"
            >
              <UiIcon name={b.icon as UiIconName} className="h-4 w-4" />
            </button>
          ))}
          <button
            type="button"
            title={t(lang, 'camera.toggleView')}
            aria-label={t(lang, 'camera.toggleView')}
            onClick={() => {
              playSound('click', muted)
              engineRef.current?.toggleMode()
            }}
            className="camera-button text-xs font-extrabold"
          >
            {t(lang, camState.mode === '3d' ? 'camera.view2d' : 'camera.view3d')}
          </button>
          <button
            type="button"
            aria-pressed={camState.followMode}
            aria-label={t(lang, 'camera.follow')}
            title={`${t(lang, 'camera.follow')} · ${t(lang, 'camera.hint')}`}
            onClick={() => {
              playSound('click', muted)
              engineRef.current?.toggleFollow()
            }}
            className={`camera-button ${camState.followMode ? 'bg-felt! text-white!' : ''}`}
          >
            <UiIcon name="crosshair" className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
