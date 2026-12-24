# 燃灯原 LANTERNWARD

A dusk valley open world in hand-written WebGL2. You are a travelling
lamp-keeper on a sail wind-board: cross the 400 × 260 m valley, light ten
stone lamps and three beacon towers along the golden pilgrim route, and
watch the cold indigo valley turn into a river of warm light. Villages
light their windows as each tower wakes.

## Play

Open `game/index.html` in desktop Chrome (no network needed), or serve the
`game/` folder with any static server.

- **WASD** glide · **Shift** raise the sail and sprint
- **Mouse drag** look around · **R** reset the valley
- Ride close to a stone lamp or beacon tower to light it automatically.
- Light all 3 towers and 10 lamps: 山谷重明.

## Structure

- `game/src/layout.js` — valley, towers, lamps, villages, route, height field
- `game/src/geometry.js` — low-poly terrain, towers, lamps, villages, bridge, traveller
- `game/src/shaders.js` — dusk fog, warm light pools, brightness floor
- `game/src/hud.js` — minimap, task card, tutorial, settlement
- `game/src/audio.js` — synthesized wind, lamp bells, tower gong
- `game/src/main.js` — renderer, movement, auto-ignition, storyboard cameras
- `screenshots/` — four 1280 × 480 renders (`?shot=cover|village|ignite|panorama`)
- `main.ts` — hands `game/` + `screenshots/` to the grader with `buildDossier`

Deterministic: one fixed seed (`mulberry32(20261224)`) drives every
scattered tree, rock and spark. Zero network requests.

概念原案：Gemini（Google）

MIT License.
