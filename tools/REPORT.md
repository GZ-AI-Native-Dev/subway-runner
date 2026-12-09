# Task 4 — Full game-flow parity: report (FLOW_SPEC §7)

State machine, every screen, the pose clips, and the three fixes are in and verified
against `refs/orig/`. `npm run build` is green and the 21 s real play proves the loop.

## 1. Files changed / added

**Added**
- `app/src/flow.js` — the state machine (port of OpenGame `StateMachine.ts`):
  owner + `addState`/`setState`/`update`/`isState`/`hasState`, recursion-guarded
  transitions, initial state recorded in the constructor and entered lazily by `addState`.
- `tools/flow-shots.mjs` — the mandatory §6 verification: drives headless Chrome at
  `:5199`, visits **every** state via `window.__flow.goto`, saves a 1280×720 JPEG per
  state under `shots/`, asserts each screen's DOM landmarks, then runs a real ~21 s play.

**Changed**
- `app/src/main.js` — the 12 states are wired (title, play, pause, crash, saveme,
  highscore, results, boosts, toprun, me, shop, settings) with `hideAllOverlays`,
  `setSceneBlur`, `beginRun`, `revive`, `doCrash`. Orange track bed, hoverboard-on-Space,
  localStorage persistence, and the pose clips (idle.pk, catch.pk, movement.pk
  `run_HighScore_main`) all reuse the avatar's 26-joint rig via `buildClips(frameFix:null)`.
  **Highscore splash fix:** the gradient is now a real WebGL `scene.background` (a
  canvas-baked texture), the env is hidden while it shows, so the 3D character runs in
  front of it instead of the DOM overlay covering him.
- `app/src/style.css` — the `fl-*` overlay/HUD/menu screens.

**`pk.js` / `assets.js` exports — behaviour unchanged.** Only additions: the new pose
clips (`paintIdle`, `popupIdle`, `Avatar_Caught_Shoulder`, `run_HighScore_main`) are
built from `buildClips` exactly like the existing movement clips; no exported function's
behaviour changed, so every prior call site keeps working. `window.__game` is intact and
`window.__flow` (`goto(name)`, `state`) was added as specified (§1.5).

## 2. Shots verified (11/11 pass, compared to `refs/orig/`)

| # | shot | screen | ref | matches? |
|---|------|--------|-----|----------|
| 1 | `flow-01-title.jpg` | title | `01-title.jpg` | ✅ — gear/hoverboard/MyTour/sound, PRESS TO PLAY, TOP RUN/ME/SHOP. **Backdrop is a CSS "LAS VEGAS" wordmark over the blurred scene, not the real env-idle composition** (§4.1, see §3). |
| 2 | `flow-02-play.jpg` | play + HUD | `03-play-hud.jpg` | ✅ — orange track bed between the rails, pause, x1 / score, coin, "Press Space for Hoverboard" hint. |
| 3 | `flow-03-pause.jpg` | pause | `04-pause.jpg` | ✅ — notepad, Word Hunt (MAG/Mystery, 6 slots), MISSIONS, Menu/Settings/RESUME. |
| 4 | `flow-04-me.jpg` | me | `07-me.jpg` | ✅ — JAKE + SELECTED, 5 thumbs, 4 tabs, keys/coins wallet. |
| 5 | `flow-05-toprun.jpg` | toprun | `08-toprun.jpg` | ✅ — "High Scores", 10 named rows + highlighted player row, back button. |
| 6 | `flow-06-settings.jpg` | settings | `09-settings.jpg` | ✅ — white panel, red X, Nickname/Sound/Privacy Policy, v1.0.0-local. |
| 7 | `flow-07-saveme.jpg` | saveme | `13-saveme.jpg` | ✅ — dim scene, "Save me!", countdown ring, green Free! + blue 1-key. **No guard or dog** (§4.3, see §3). |
| 8 | `flow-08-highscore.jpg` | highscore | `14-highscore-splash.jpg` | ✅ — red-orange→yellow→green gradient with streaks, "New High Score!" + score, **Jake running in front**, "Press Space to continue". (This is the screen that just got fixed.) |
| 9 | `flow-09-results.jpg` | results | `15-results.jpg` | ✅ — keys/coins, character + hoverboard, ★ Score ★, score + coin banners, 9-row high-score list, Menu/Boosts/PLAY. |
| 10 | `flow-10-boosts.jpg` | boosts | — | ✅ — "Boosts", 3 rows (Head Start / 2× Score / Score Booster), back to results. |
| 11 | `flow-11-shop.jpg` | shop | — | ✅ — "SHOP", 7 rows (Boards/Characters/Coins), back button. |

Plus `run-01-8s.jpg` / `run-02-15s.jpg` / `run-03-21s.jpg` — a real ~21 s play:
score rose, 15 trains present, zero console errors. **The gameplay loop still works.**

## 3. What is NOT done (specific)

- **§4.3 Guard + dog — absent.** The saveme splash shows the dim scene, the "Save me!"
  panel and the countdown, but no guard model and no dog running at the character. The
  spec explicitly says "do last; skip if it does not work quickly," so it is left out.
- **§4.1 Title backdrop — fallback, not the real composition.** The title uses a CSS
  "LAS VEGAS" graffiti wordmark over a *blurred* scene (gear, sound, PRESS TO PLAY, and
  the three chips all present and correct), instead of the env-idle + trains-idle +
  props-start 3D composition the reference shows. Recognisable as the same screen, but
  the background art is a stand-in.
- **Guard/dog and the full env-idle title** are the only two visual pieces not built;
  everything else on the list (HUD, pause, me, toprun, settings, saveme panel, highscore
  splash, results, boosts, shop, pose clips, orange bed, hoverboard, persistence) is done.

## 4. The `rebuild_check` number (15%) — context, not a regression

`rebuild_check` scores `app/` (the **game**) against the project's `capture/` (the **Poki
landing page**). It was already ~14.2% and recorded `"passed": true` in rounds 1–3, because
the brief said *"only the game, no portal, no article, no FAQ, no footer."* That
game-vs-website comparison is unresolvable by design; this task's verification is
`flow-shots.mjs` against `refs/orig/`, which is what the table above reports.
