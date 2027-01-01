import type { Game, PlayerId, TileIndex } from '@antitrust/engine'
import { formatMoney } from '../game/money'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'

/** What you need to decide on a purchase, shown while the camera rests on the tile. */
export function LandingDeed({
  game,
  tileIndex,
  player,
  lang,
}: {
  game: Game
  tileIndex: TileIndex
  player: PlayerId
  lang: Lang
}) {
  const tile = game.board.tiles[tileIndex]
  const me = game.state.players[player]
  if (!tile || !me || !('price' in tile)) return null
  const group = game.board.groups[tile.group]
  const inGroup = game.board.tiles.flatMap((x, i) =>
    'group' in x && x.group === tile.group ? [i] : [],
  )
  const owned = inGroup.filter((i) => game.state.tiles[i]?.owner === player).length
  const baseRent = 'rent' in tile ? tile.rent[0] : null
  const left = me.cash - tile.price
  return (
    <div className="landing-deed pointer-events-auto flex items-stretch overflow-hidden rounded-xl bg-paper text-ink shadow-xl">
      <div
        className="w-3 shrink-0"
        style={{ backgroundColor: group?.color ?? '#44536F' }}
        aria-hidden="true"
      />
      <div className="px-4 py-2.5">
        <div className="font-display text-xl leading-tight font-extrabold">
          {pickText(tile.name, lang)}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-soft">
          {group ? pickText(group.name, lang) : ''}
          <span className="inline-flex gap-1" role="img" aria-label={`${owned}/${inGroup.length}`}>
            {inGroup.map((i) => (
              <span
                key={i}
                className="h-2 w-2 rounded-full border"
                style={{
                  borderColor: group?.color,
                  backgroundColor:
                    game.state.tiles[i]?.owner === player ? group?.color : 'transparent',
                }}
              />
            ))}
          </span>
        </div>
      </div>
      <dl className="tnum flex items-center gap-4 border-l border-line px-4 py-2.5 text-xs">
        {baseRent !== null && (
          <div>
            <dt className="text-ink-soft">{t(lang, 'landing.rent')}</dt>
            <dd className="text-base font-extrabold">{formatMoney(baseRent, lang)}</dd>
          </div>
        )}
        <div>
          <dt className="text-ink-soft">{t(lang, 'landing.cashAfter')}</dt>
          <dd className={`text-base font-extrabold ${left < 0 ? 'text-debt' : 'text-cash'}`}>
            {formatMoney(left, lang)}
          </dd>
        </div>
      </dl>
    </div>
  )
}
