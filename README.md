# HamsterDamm v1.0

Mobile-first arcade web game inspired by whack-a-mole, built as a static PWA.

## Play Loop
- Tap hamsters to capture them.
- Avoid cats. Tapping a cat ends the run.
- Beat the clock by capturing enough hamsters to level up before time hits zero.
- Fill your cage, then cash out in the market.
- Spend coins on consumables and upgrades.

## Powerups
- `Time Candy`: adds time.
- `Freeze Spray`: slows spawn pressure.
- `Microwave Trap`: place on a hole; it auto-captures hamsters while its LED countdown is active.

## Controls
- Mobile: tap UI and holes.
- Desktop:
  - `Space`: start / whack selected hole
  - `Arrow keys`: move hole selector
  - `1/2/3`: Time Candy / Freeze / Microwave
  - `M`: market
  - `F`: fullscreen

## Run
Serve the folder with any static HTTP server.

```bash
cd /Users/user/hamsterdamm
python3 -m http.server 4173
```

Open: `http://localhost:4173`

## PWA Notes
- Portrait-first canvas locked inside a centered phone frame.
- Manifest + service worker included for standalone install and offline caching.
- Touch-safe viewport + iOS/Android web app meta tags included.

## Automation Hooks
- `window.render_game_to_text()` returns compact JSON state for testing.
- `window.advanceTime(ms)` advances simulation deterministically.

## Main Files
- `index.html`
- `styles.css`
- `src/game.js`
- `manifest.webmanifest`
- `sw.js`
