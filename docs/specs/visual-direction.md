# Visual Direction — Living Tabletop

Antitrust is a playful social board game meant to feel like pulling up a chair in a living scene — inspired by _Chess in the Park_ and Discord Activities like _Showdown_ — rather than a dark SaaS dashboard.

## Subject & Mood

- **No AI-slop defaults**: Avoid generic dark slate (`#0F172A`) backgrounds with uniform translucent gray cards, tracked-out ALL-CAPS eyebrow labels everywhere, middle-dot meta chains, or flat neon highlights.
- **Tactile toy-box warmth**: The board sits as a physical wooden/stone tabletop framed by sunlit scenery, crisp shadows, warm cream paper tiles, and punchy chunky controls you want to click.
- **Playful & legible**: Friendly proportions, clear ownership color coding, expressive pawn pieces, and high-contrast ink text (`≥ 4.5:1`) for both Vietnamese diacritics and English.

## Core Palette (v2 — Enamel Street Sign & Lacquer Tray)

The world is a Vietnamese street corner: enamel house-number plates, a red lacquer tray, plastic stools, cement tiles.

| Token        | Hex       | Role                                                     |
| ------------ | --------- | -------------------------------------------------------- |
| Enamel Blue  | `#123C8C` | Street signs, turn announcements, selected state         |
| White Enamel | `#F7F8F4` | Panels, deeds, tile faces                                |
| Lacquer Red  | `#D7261E` | The one primary action on screen (white text), board mat |
| Lantern Gold | `#FFC21A` | Luck deck, dice total, highlights (ink text)             |
| Market Teal  | `#0E7C86` | Market deck                                              |
| Ink          | `#0E1B33` | Text and scrim                                           |

## Typography & Controls

- **Typeface**: `Archivo Variable` (width axis) for both display and UI, with `tabular-nums` on money. Text on 3D tiles is drawn taller than normal so it reads correctly at the table's viewing angle.
- **Controls**: solid enamel buttons that press down on `:active`. One primary button at a time.
- **No emoji icons**: use the inline SVG set.

## Layout

Each part of the screen answers one question, and the red button is the only red control.

| Where        | Question it answers         | What goes there                                                          |
| ------------ | --------------------------- | ------------------------------------------------------------------------ |
| Left         | Who is playing, whose turn? | One list in turn order, one line per player, deeds as small colour chips |
| Bottom       | What can I do now?          | Latest event, the deed being decided, actions                            |
| Top right    | What else can I open?       | Chat, log and one menu for scene, sound, language, rules and leaving     |
| Bottom right | How do I see the table?     | One column of camera controls; on phones it sits under the player strip  |
| Lobby        | What am I about to play?    | Seats, board, mode, scene; one line per seat; fine-tuning stays folded   |

Settings never sit next to turn actions. Lists use dividers, not a card per row.

## Performance

- Without a graphics card (software WebGL) the match starts on the 2D board and a reminder explains how to turn on hardware acceleration. The player can still insist on 3D.
- `renderQuality.ts` lowers quality while the median frame is slower than 22 ms: shadows refresh less often first, then resolution drops, never below 70%. It never climbs back, so the picture cannot flicker.

## Motion Plan

One continuous table: the 3D canvas never unmounts, so lobby and match are the same place.

| Moment            | What happens                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| Lobby to match    | Dock slides away, camera swings to the seat, pawns drop onto Start one by one, HUD slides in         |
| Turn start        | A street sign swings in, and clears at once when the player acts                                     |
| Turn passes       | One blue plate slides down the player list to whoever plays next                                     |
| Dice              | Rigid-body throw recorded up front and ending on the engine's values; total pops when settled        |
| Move              | Pawn hops with squash and stretch, tiles dip under it, camera follows                                |
| Landing on a deed | Deed slides in above the action bar while the tile stays in view                                     |
| Luck / Market     | Card travels from its own deck to the hand; tap, drag or Space opens it                              |
| Live auction      | Time is an incense stick that burns down; every bid lights a new one, and the sale is stamped in red |
| Money             | Coins fly between players and a signed amount floats up                                              |
| Reduced motion    | No camera swings or card travel; results appear in place                                             |

The event log never reveals a dice result before the dice stop.

**Input**: grab the dice on the table and flick them, hold the button, or hold `Space`. `Space`/`Enter` always drives the main action (roll, buy, end turn). Camera: drag, wheel, `V` for top-down, `R` to reset.

## Sound: the Street Ensemble

All audio is synthesised in `apps/web/src/game/synth.ts` from modelled materials. No samples, no stock UI beeps, no looping noise bed.

- **The board is a đàn t'rưng**: every tile has a pentatonic note (`stepDegree`), so each move plays a phrase and a full lap rises and comes home.
- **Money is a đàn bầu**: receiving bends the string up, paying sighs down.
- **Ceremony is drum and chiêng**: match start, a completed street, a win, a bankruptcy.
- **Everything physical is heard from its contact**: dice on lacquered wood by impact strength, pawns, houses, coins, rattan.
- **Each scene has its own scale and echo**: park is Bắc, café is Nam, rooftop is Oán.
- **Ambience is only air**: wind, leaves and distant city whose strength, colour and position drift live. No crickets, birds, bells or other recognisable calls: they nag within minutes.
- A new event needs its own entry in `SOUND_EFFECTS`; do not reuse a sound for a different meaning.

## Signature Effects

Effects must be objects from this street, not generic particles. They live in `apps/web/src/scene/streetFx.ts`.

- **Buy**: the buyer's pawn leaps, turns and stamps the deed with red seal ink. A wooden seal does it when the tile is empty.
- **Jail**: a rattan lồng bàn drops over the pawn and is tossed aside on release.
- **Passing Start**: a lì xì envelope springs up.
- **Full street**: a wave runs through the tiles with peach petals. Winning showers petals from every corner.
- **Bankruptcy**: the pawn keels over and sinks through the board.

## Living Environments

Players can switch the tabletop environment from the lobby or during play:

1. **Hồ Hoàn Kiếm Park (Day)** _(first priority)_ — Wooden table beneath swaying tree canopies, drifting leaf shadows, subtle lake ripples, and optional soft park ambience.
2. **Phố Cổ Café (Evening)** — Warm lantern glow, dark timber tabletop, gentle rising steam from ceramic coffee cups.
3. **Sông Hồng Rooftop (Sunset)** — Amber-to-violet twilight sky, swaying string lights, breezy skyline silhouette.

All ambient animations must respect `prefers-reduced-motion` and keep CPU/GPU usage light so 30-player rooms stay smooth on modest laptops.

## Party-Game Juice (Showdown Energy)

- **Viewport-first board**: The tabletop is the hero and occupies the main frame; player seats hug the perimeter like friends gathered around one table instead of hiding in a spreadsheet sidebar.
- **3D Top-Down Freeform Camera (WebGL / Three.js)**: The active match renders on a full-viewport Three.js 3D tabletop angled like a MOBA camera (~39° tilt, with a quick `3D / 2D` overhead toggle). Players can drag/pan, scroll/pinch zoom, and orbit within safe bounds around any custom-sized world-space board (24, 40, 52+ tiles). A Camera Director smoothly follows moving pawns and dramatic events by default; manual panning switches to `Free cam`, and the Follow pill or `R` snaps back. A 2D fallback board activates automatically if WebGL is unavailable.
- **Direct tactile interactions**: Hold-to-shake/release dice rolls rattle the 3D dice above the lacquer tray (quick tap still works, and the engine RNG remains authoritative), and human-drawn `Luck` / `Market` cards support drag-to-peel reveals (`nặn thẻ`) with a quick-reveal shortcut.
- **Expressive pieces & motion**: Tokens hop arc-by-arc along tiles when moving; dice bounce inside the center tray; auction reveals and card flips land with crisp spring easing.
- **Reaction pops**: Short illustrated SVG reaction bubbles float near a player's seat during big swings (rent spikes, bankruptcies, jail escapes).
- **Compact event banners**: Replace dense scrolling logs with brief punchy banners/toasts anchored near the board center, keeping a toggleable history drawer for players who want the full feed.
