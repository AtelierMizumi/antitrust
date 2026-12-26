# Visual Direction — Living Tabletop

Antitrust is a playful social board game meant to feel like pulling up a chair in a living scene — inspired by _Chess in the Park_ and Discord Activities like _Showdown_ — rather than a dark SaaS dashboard.

## Subject & Mood

- **No AI-slop defaults**: Avoid generic dark slate (`#0F172A`) backgrounds with uniform translucent gray cards, tracked-out ALL-CAPS eyebrow labels everywhere, middle-dot meta chains, or flat neon highlights.
- **Tactile toy-box warmth**: The board sits as a physical wooden/stone tabletop framed by sunlit scenery, crisp shadows, warm cream paper tiles, and punchy chunky controls you want to click.
- **Playful & legible**: Friendly proportions, clear ownership color coding, expressive pawn pieces, and high-contrast ink text (`≥ 4.5:1`) for both Vietnamese diacritics and English.

## Core Palette (v1 — Hồ Hoàn Kiếm Park Day)

| Token        | Hex       | Role                                               |
| ------------ | --------- | -------------------------------------------------- |
| Park Grass   | `#DCEFD8` | Sunlit outer scenery & soft ground wash            |
| Cream Paper  | `#F6EFE2` | Board tile surfaces, deed cards, modals            |
| Oak Rim      | `#C89B6E` | Wooden tabletop frame & dice tray trim             |
| Classic Felt | `#2B4A3E` | Recessed inner board mat                           |
| Action Coral | `#FF7A3D` | Primary call-to-action buttons (Roll, Buy, Start)  |
| Ink Charcoal | `#1F2933` | Primary text, crisp outlines, high-contrast labels |

## Typography & Tactile Controls

- **Typefaces**: Rounded, expressive display/UI face with full Vietnamese glyph support (for example `Nunito` or `Fredoka` paired with `Plus Jakarta Sans`), plus `tabular-nums` on every cash balance, rent value, and bid input.
- **Bevel controls**: Primary and secondary action buttons carry a chunky bottom lip (3D toy-box bevel) that depresses on `:active` with `translateY` and optional light foley audio.
- **No emoji icons**: Use crisp inline SVG illustrations for tokens, deeds, dice, and reaction bubbles.

## Living Environments

Players can switch the tabletop environment from the lobby or during play:

1. **Hồ Hoàn Kiếm Park (Day)** _(first priority)_ — Stone/wood table beneath swaying tree canopies, drifting leaf shadows, subtle lake ripples, and optional soft park ambience.
2. **Phố Cổ Café (Evening)** — Warm lantern glow, dark timber tabletop, gentle rising steam from ceramic coffee cups.
3. **Sông Hồng Rooftop (Sunset)** — Amber-to-violet twilight sky, swaying string lights, breezy skyline silhouette.

All ambient animations must respect `prefers-reduced-motion` and keep CPU/GPU usage light so 30-player rooms stay smooth on modest laptops.

## Party-Game Juice (Showdown Energy)

- **Viewport-first board**: The tabletop is the hero and occupies the main frame; player seats hug the perimeter like friends gathered around one table instead of hiding in a spreadsheet sidebar.
- **3D Top-Down Freeform Camera (WebGL / Three.js)**: The active match renders on a full-viewport Three.js 3D tabletop angled like a MOBA camera (~39° tilt, with a quick `3D / 2D` overhead toggle). Players can drag/pan, scroll/pinch zoom, and orbit within safe bounds around any custom-sized world-space board (24, 40, 52+ tiles). A Camera Director smoothly follows moving pawns and dramatic events by default; manual panning switches to `Free cam`, and `Space` / the Follow pill snaps back. A 2D fallback board activates automatically if WebGL is unavailable.
- **Direct tactile interactions**: Hold-to-shake/release dice rolls rattle the 3D dice inside the wooden tray (quick tap still works, and the engine RNG remains authoritative), and human-drawn `Luck` / `Market` cards support drag-to-peel reveals (`nặn thẻ`) with a quick-reveal shortcut.
- **Expressive pieces & motion**: Tokens hop arc-by-arc along tiles when moving; dice bounce inside a wooden center tray; auction reveals and card flips land with crisp spring easing.
- **Reaction pops**: Short illustrated SVG reaction bubbles float near a player's seat during big swings (rent spikes, bankruptcies, jail escapes).
- **Compact event banners**: Replace dense scrolling logs with brief punchy banners/toasts anchored near the board center, keeping a toggleable history drawer for players who want the full feed.
