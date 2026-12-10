# Subway Runner

A browser 3D endless runner in the spirit of *Subway Surfers*, built with **Three.js + Vite** — no game engine, no framework. Jump, roll and weave down the subway line, dodge oncoming trains, grab coins and power-ups, and keep your high score climbing.

Fully client-side. The whole game is a few thousand lines of hand-rolled JavaScript driving Three.js scenes, a small state machine, and a procedural level generator. UI art is painted from a single sprite atlas; the title, high-score, and "save me" screens each have their own little 3D scene.

## It runs

<table>
  <tr>
    <td align="center"><img src="video/title.png" width="40%" alt="Title screen — graffiti wall + Jake + PRESS TO PLAY"/></td>
    <td align="center"><img src="video/play.png" width="40%" alt="In-run — three-lane track, barriers, Super Sneakers pickup, live HUD"/></td>
  </tr>
</table>

**A ~15 s auto-piloted run** (lane / jump / roll cadence driven over CDP):

<video src="video/gameplay.mp4" controls width="100%"></video>

## Play it

```bash
cd app
npm install
./node_modules/.bin/vite --host 127.0.0.1 --port 5199   # → http://127.0.0.1:5199
```

Build a static bundle:

```bash
cd app
npm run build      # → app/dist  (serve it with any static host)
```

### Controls

| Input | Action |
|---|---|
| `↑` / `W` / `Space` / tap | Jump |
| `↓` / `S` / swipe down | Roll (or dive if airborne) |
| `←` / `→` / `A` / `D` / swipe | Change lane |
| `Esc` / `P` / tap ⏸ | Pause |

Jumping has a short **input buffer** and **coyote time**, so a tap right before you land still launches you — it should always *feel* responsive.

## Project layout

```
app/
  index.html         shell — boots the game and sets --ui-atlas
  src/
    main.js          game loop, physics, pools, economy, save, input, state handlers
    level.js         procedural chunk generator (trains, barriers, coins, ramps, pickups)
    level-data.js    generated level data
    pk.js            .pk model/clip loader + skinned-mesh bake
    assets.js        asset loading, characters, textures
    flow.js          tiny state machine
    ui.js            atlas → CSS sprite helpers (single source of UI art truth)
    audio.js         SFX + blips
    title3d.js       title-scene (graffiti wall + Jake)
    highscore3d.js   "New High Score!" splash scene
    saveme3d.js      the guard-and-dog "Save me!" scene
    style.css        the UI skin (torn-paper notepad, panels, buttons)
  public/game/       models, clips, textures, audio, the ui.webp atlas
tools/
  flow-shots.mjs     headless regression harness (11 states + golden pixels + a live run)
  goldendiff.py      per-panel pixel comparator
  record.mjs         CDP screencast auto-pilot → video/frames → gameplay.mp4 (ffmpeg)
  goldens/           committed golden baselines
.claude/skills/      agent playbooks: game-clone-workflow / -verify / game-asset-pipeline
FLOW_SPEC.md         how every screen was measured off the original
```

The `video/` clip is produced by `node tools/record.mjs http://127.0.0.1:5199/ video` —
it boots a SwiftShader headless Chrome, navigates to the page, then replays a lane /
jump / roll cadence through `Input.dispatchKeyEvent` while `Page.startScreencast` writes
JPEG frames, which ffmpeg assembles into `gameplay.mp4`.

## Tests

The harness drives a headless browser through all 11 flow states, asserts the DOM
landmarks each screen must show, takes a **golden-image pixel diff** of the five
static panels, then runs a real ~20 s play session to prove the loop still works.
Any failed state, pixel regression, broken run, or console error exits non-zero.

```bash
npm test                  # run the harness against a running dev server
npm run test:update-golden # regenerate the golden baselines
```

## Notes

- The three overlay scenes (title / high-score / save-me) are **lazily built** on
  first entry, so they never block the first frame.
- Save data lives in `localStorage`; boost usage, character unlocks, and the high
  score all persist across reloads.
- Art is a sprite atlas; `style.css` paints most panels and `ui.js` sprites the icons.
  The two are kept as a single source of truth per element (see the registry comment
  at the top of `style.css`).

## License

MIT — see [LICENSE](LICENSE).
