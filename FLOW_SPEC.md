# Flow parity spec — bring the whole game flow up to the original

Read this fully before touching code. Everything below was captured from the **real game**
(headless Chrome, real assets) — the reference screenshots are in `refs/orig/`.

## 0. Where things are

- Project root: `/Users/mac/Downloads/出海小游戏插件/subway-surfers-game`
- The app you edit: `app/` (Vite + three, ES modules, top-level await, `vite.config.js` target es2022)
  - `app/index.html`, `app/src/main.js` (819 lines: scene, pools, spawn, state, update, animation)
  - `app/src/pk.js` (`.pk` decoder + `buildPK` + `buildClips` + CPU skinning `updateBakes/updateSkins`)
  - `app/src/assets.js` (`loadAssets`, `tex/texReady`, `SCALE`, `model`, `place`, `makeCharacter`)
  - `app/src/ui.js` (real UI atlas helpers: `loadUiAtlas`, `hasFrame`, `sprite`, `stretch`, `icon`, `applyUi`, `refreshPanels`)
  - `app/src/audio.js`, `app/src/style.css`, `app/src/viewer.js` + `app/viewer.html` (debug viewer, ignore)
- Assets (all local, no network): `app/public/game/`
- Dev server already running: `http://127.0.0.1:5199/` (`npm run dev` inside `app/`). Keep that port.
- Production build: `npm run build` → `app/dist/`, served at `http://127.0.0.1:8767/`.
- Reference screenshots of the ORIGINAL game: `refs/orig/01-title.jpg` … `15-results.jpg` (see the table in §3).
- A CDP driver you can reuse: `tools/cdp.mjs` (`node tools/cdp.mjs <url> <outDir> <steps.json>`; steps support
  `wait`, `shot`, `click`, `key`, `eval`, `nav`). It needs `ws` from `/tmp/node_modules` (already installed).

## 1. Hard rules

1. Edit only `app/**` and `tools/**`. Never touch `real-assets/`, `refs/`, `capture/`, `checks/`,
   `craft.json`, `agent-session.jsonl`, `feed.json`, `inbox/`.
2. Do **not** change the behaviour of what `src/pk.js` and `src/assets.js` already export; you may **add**
   exports/helpers. If you must change an existing function, every current call site must keep working and
   you must say so in your report.
3. Keep the gameplay loop intact: `update()`, `spawnRow()`, collision logic, train/barrier/coin pools,
   environment chunks (`fillEnvChunk`, `CHUNK_TYPES`, `?bt=`), camera, audio hooks.
4. No new npm dependencies, no runtime network requests (everything comes from `app/public/game`).
5. Keep `window.__game` (incl. `startGame`, `state`, `renderer`, `trainPool`…) working. Add
   `window.__flow` with `goto(name)` so a script can jump to any state, plus `window.__flow.state`.
6. `npm run build` must stay green; the dev server must keep working on 5199.
7. UI art must come from the real atlas (`ui.webp` + `ui.webp.json`, 138 frames) through `src/ui.js`
   (`sprite` = natural size × scale, `stretch(el, frame, 'cover'|'width')`, `icon`, `hasFrame`).
   Do not hand-draw substitutes when a frame exists. Never invent frame names — check `ui.webp.json`.

## 2. The flow (state machine)

Model it on OpenGame's Template Skill state machine (read it, borrow the shape — owner + `addState` +
`setState` + `update` + `isState`, no recursive transitions):
`/Users/mac/Downloads/出海小游戏插件/OpenGame/agent-test/template-skill/meta-template/core/StateMachine.ts`
Also skim `.../meta-template/scenes/{TitleScreen,PauseUIScene,GameOverUIScene,UIScene}.ts` for how they
separate "screen UI" from "game world". Put your machine in `app/src/flow.js`.

```
boot → title ──(TOP RUN)──→ toprun ──(back)──→ title
        │──(ME)──────────→ me ──(Menu tab / back)──→ title
        │──(SHOP)────────→ shop ──(back)──→ title
        │──(gear)────────→ settings ──(X)──→ previous state (title or pause)
        └──(PRESS TO PLAY / click / Space)──→ play
play ──(pause button / Esc)──→ pause ──(RESUME)──→ play
pause ──(Menu)──→ title        pause ──(Settings)──→ settings ──(X)──→ pause
play ──(crash)──→ crash (short catch animation) ──→ saveme
saveme ──(1 key / Free!)──→ play (revived, obstacles cleared, ~2 s invulnerable)
saveme ──(countdown ends)──→ highscore (only if score > best) ──(Space / click)──→ results
saveme ──(countdown ends, no new best)──→ results
results ──(Menu)──→ title     results ──(Boosts)──→ boosts ──(back)──→ results
results ──(PLAY)──→ play
```

Exactly one state is active; UI layers are shown/hidden from the state (no stray overlays).

## 3. Screens — match the reference image, same layout and art

| # | State | Reference | What it must show |
|---|-------|-----------|-------------------|
| 1 | title | `refs/orig/01-title.jpg` | 3D backdrop (§4.1) + `PRESS TO PLAY` + three big bottom buttons + gear (top-left) + sound (top-right) |
| 2 | play (HUD) | `refs/orig/03-play-hud.jpg`, `05-play.jpg` | pause button top-left; top-right `x1` badge + 6-digit zero-padded score; coin icon + count under it |
| 3 | hints | `10-hint-hoverboard.jpg`, `11-gate-now-go.jpg`, `12-hint-ramp.jpg` | white bold outlined text, centred at ~55 % height |
| 4 | pause | `refs/orig/04-pause.jpg` | notepad panel: Word Hunt + Missions + Menu / Settings / RESUME |
| 5 | me | `refs/orig/07-me.jpg` | notepad panel: character preview, name, SELECTED, 5 character thumbs, 4 tabs |
| 6 | toprun | `refs/orig/08-toprun.jpg` | notepad panel "High Scores", 10 rows, back button |
| 7 | settings | `refs/orig/09-settings.jpg` | white panel, red X, Nickname / Sound / Privacy Policy |
| 8 | saveme | `refs/orig/13-saveme.jpg` | dimmed scene, white panel, countdown ring, "Save me!", green "Free!" + blue "1 🔑" |
| 9 | highscore | `refs/orig/14-highscore-splash.jpg` | full-screen orange→yellow→green diagonal gradient, "New High Score!" + score, Jake running, "Press Space to continue" |
| 10 | results | `refs/orig/15-results.jpg` | notepad panel: keys/coins, preview + hoverboard, "★ Score ★", score + coin banners, high-score list, Menu / Boosts / PLAY |

### 3.1 title
- Top-left: round button `btn-base.png` with `icon-settings.png` → settings. Top-right: same with
  `icon-sound.png` (toggle mute).
- Bottom centre, three large icon buttons side by side, ~24 px gap, each ~150 px wide:
  `front-icon-top-run.png` (TOP RUN), `front-icon-me.png` (ME), `front-icon-shop.png` (SHOP).
- `PRESS TO PLAY`: white, heavy, ~30 px, dark outline, centred at ~78 % height, slow pulse.
  Clicking the scene / pressing Space / Enter starts a run. No other title text, no hint lines.
- Remove the current "SUBWAY RUNNER" wordmark and the two hint lines.

### 3.2 play HUD
- Top-left: `btn-base.png` + `icon-pause.png`.
- Top-right, stacked: row 1 = `x1` multiplier badge (gold) + score `000000` (6 digits, zero-padded, white,
  heavy, dark outline); row 2 = `icon-coin.png` + coin count. Settings/sound are NOT in the HUD.

### 3.3 hints
- First seconds of the first run: `Press Space for Hoverboard` (shown ~3 s).
- When a jump-only barrier or a ramp is ~1.2 s ahead in the player's lane: `Press Arrow Key Up`.
- When the player passes through a gates chunk: `You rock! Now GO!` (~1.5 s).

### 3.4 pause (notepad panel `notepad-panel.png`, ~430×550 px, centred)
- **Word Hunt** block: `word-hunt-icon.png` + title `Word Hunt` (blue, heavy) + `COLLECT LETTERS`
  (green, small); right side a green pill with `timer-empty-icon.png` + `13h 53m`.
  Below: six letter slots (`box-border-grey.png`, collected ones filled with `box-fill-blue.png`) spelling
  `MAGNET`, then `mystery-box-icon.png` with the label `Mystery`.
- **Missions** block: `missions-splat.png` behind the heading `MISSIONS`, sub-heading `MISSION SET 1`,
  a small progress pill and `icon-star.png`. Three rows (`base-long.png` as row background), each with an
  icon, text and a counter:
  `Collect 500 Coins` (`icon-white-collect-coins.png`), `Score 1000 points in one run`
  (`icon-white-high-scores.png`), `Pick up 2 Powerups` (`icon-item-mystery-box.png`).
  Counters are live (coins collected this run / current score / power-ups picked up) and turn into
  `mission-completed-checkmark.png` when done.
- Bottom row, three buttons: `Menu` (`navigation-button-grey.png` + `icon-white-house.png`),
  `Settings` (`navigation-button-blu.png` + `icon-settings.png`),
  `RESUME` (`large-navigation-button-light-green.png` with the label).

### 3.5 me
- Notepad panel. Top-right inside the panel: `icon-key.png` + key count, `icon-coin.png` + coin count.
- Upper half: the selected character (3D if §4.3 is done, otherwise `previews/preview-<name>.webp`),
  its name, two small square buttons to the right (`base-item.png` + `icon-outfit.png`,
  `base-item.png` + `icon-board.png`).
- `SELECTED` green button (`large-navigation-button-light-green.png`); when another character is picked
  it reads `SELECT` and applies the choice.
- A row of five character thumbnails (`previews/preview-jake.webp`, `-tricky`, `-lucy`, `-fresh`, `-spike`),
  selected one badged with `icon-selected.png`.
- Bottom tabs, four buttons with labels: `Menu` (`icon-white-house.png`), `Characters`
  (`icon-character.png`), `Boards` (`icon-boards.png`), `Awards` (`icon-white-awards.png`) on
  `navigation-button-grey.png` (active tab green). `Boards` shows the hoverboard list
  (`hoverboard-large.png` + name + owned state); `Awards` shows the missions list; `Menu` returns to title.

### 3.6 toprun
- Notepad panel, heading `High Scores` (blue, heavy), ten rows (rank, small avatar, name, score,
  right-aligned) on `base-long.png` / `base-slice.png` backgrounds. Use this list:
  `1 Yutani 999999, 2 Spike 890312, 3 Fresh 555555, 4 Tricky 345678, 5 Lucy 171110, 6 Ninja 123456,
  7 Brody 65900, 8 Tagbot 15505, 9 Tasha 1000, 10 King 500`.
- Bottom-left: back button (`navigation-button-grey.png` + `icon-white-back.png`).

### 3.7 settings
- White rounded panel (~320×430) with a red close button `btn-close.png` overlapping its top-left corner,
  heading `Settings` (blue, heavy). Rows: `icon-user.png` **Nickname** (value from localStorage, default
  `Player`, editable), `icon-sound.png` **Sound** (`On`/`Off`), `icon-info.png` **Privacy Policy**.
  Footer: `v1.0.0-local`. Icons sit on `base-blue.png`.

### 3.8 saveme
- Scene dimmed (~45 % black). White rounded panel (~260×190) centred:
  countdown ring at the top-left corner (`clock-base.png` + `clock-fill.png`, ring drains over ~5 s),
  heading `Save me!` (dark blue, heavy), a green button `Free!` + `icon-tv.png`
  (`navigation-button-green.png`), a blue button `1` + `icon-key.png` (`navigation-button-blu.png`).
- `1` consumes one key (localStorage `keys`, start with 5) and revives; `Free!` revives for free.
  Revive = clear obstacles within ~40 units, 2 s invulnerability, keep score.
- When the countdown ends → highscore/results.

### 3.9 highscore
- Only when the run beat the stored best. Full-screen gradient: red-orange (top) → yellow (middle) →
  green (bottom), diagonal, with a few white diagonal streaks (`background-stripes-hq.png` /
  `celebration-stripe.png`).
- `New High Score!` (dark navy, heavy, ~34 px) and the score (white, heavy, ~42 px) at the top centre.
- Jake running in place (see §4.2) at the centre-right.
- `Press Space to continue` (white, heavy) at the bottom centre. Space / click → results.

### 3.10 results
- Notepad panel. Top-right: keys + coins. Left: the character (idle pose, see §4.2) with
  `hoverboard-large.png` under it.
- `★ Score ★` (`icon-star.png` on both sides, blue heavy), then the score on a blue banner
  (`scoreboard.png` or `base-long.png`), then the coin count on a smaller blue banner with `icon-coin.png`.
- The high-score list (same data as toprun, 8 rows) with the player's own entry inserted and highlighted.
- Bottom row: `Menu` (grey + `icon-white-house.png`), `Boosts` (blue + `icon-white-upgrades.png`),
  `PLAY` (green `large-navigation-button-light-green.png`).
- `Boosts` opens a small panel with three consumables (`boost-headstart.png`, `boost-multiplier.png`,
  `icon-item-scorebooster.png`), counts, and buy-with-coins buttons. Keep it simple.

### 3.11 shop (title → SHOP)
Not captured from the original; build a clean notepad panel with three sections — Boards
(`hoverboard-large.png`, price in coins), Characters (preview thumbs, price), Coins (coin pouches
`coin-pouch-icon.png`) — each row with a green buy button. Buying updates localStorage.

## 4. 3D additions

### 4.1 Title backdrop (nice-to-have, do it after the UI)
Use the real idle assets already copied into `app/public/game`:
`environment-idle.pk` (nodes `med_02_left`, `med_02_left.001`, `track`; texture
`environment-idle-tex@2x.png`), `trains-idle.pk` (`train_start`, `train_start.001`; textures
`train-start@2x.png`, `trains-idle-tex@2x.png`), `props-start.pk` (`props_start`, `misc`, `sprayCan`,
`startScreen_bag`, `startScreen_bag_zipper`, `startScreen_bag_base`, `startScreen_bag_shadowPlane`;
texture `props-idle-tex@2x.png`), and Jake with `idle-jake.pk` (clips, fps 25: `breathe [1,93]`,
`look_01 [500,579]`, `look_02 [580,655]`, `look_03 [663,755]`, `eating_sandwich [760,995]`) or the shared
`idle.pk` (fps 30: `paintIdle [0,707]`, `popupIdle [616,684]`).
Compose a static camera shot: wall/backdrop filling the frame, Jake in front of it spray-painting, a
graffiti train and the bag with spray cans visible. **Fallback** if the composition does not look right
within a reasonable effort: keep the running scene behind a slight blur and add a graffiti-styled
"LAS VEGAS" wordmark — the UI parity matters more than the backdrop.

### 4.2 Character poses used by the UI
- highscore splash: `movement.pk` clip `run_HighScore_main` (frames `[1950,1989]`, fps 24), running in place.
- results / me preview: `idle.pk` `popupIdle` (`[616,684]`, fps 30) or `idle-jake.pk` `breathe`.
- crash: `catch.pk` (fps 25) `Avatar_Caught_Shoulder [300,400]` (or `Avatar_Caught_Fall_on_face [110,130]`).
All of these are the same character rig — reuse `makeCharacter` / `buildClips`, do not fork the skinning.

### 4.3 Guard + dog (do last; skip if it does not work quickly)
- `model-guard.pk` + `enemy-guard-movement.pk` (fps 25): `Guard_run [1,13]`, `Guard_grap_after [24,48]`,
  `Guard_whistle [125,149]`, `Guard_playIntro [-50,-21]`, `Guard_roll [220,228]`;
  `enemy-guard-catch.pk`: `Guard_Caught_Shoulder [300,400]`, `Guard_Caught_Left_Leg [2,100]`,
  `Guard_Caught_Right_Leg [150,248]`. Texture `enemies.webp`.
- `model-dog.pk` + `enemy-dog-movement.pk` (fps 25): `Dog_run [1,12]`, `Dog_Fast Run [20,40]`,
  `Dog_Bite_After [120,145]`, `Dog_playIntro [-50,-21]`; `enemy-dog-catch.pk`: `Dog_Caught_Shoulder
  [300,400]`. Texture `enemies.webp`.
- Behaviour: at run start they chase ~4 s behind Jake then drop out of view; on a side stumble they
  reappear closer; on crash they catch up (guard grab + Jake caught) behind the "Save me!" panel.
- These packs have a different node layout (`guard_gameSkeleton`, `dog_gameSkeleton`); the skinning fix in
  `pk.js` (`M0 = rootWorld · Rx(-90°) · T(0,-hip,0)`, `display`) was derived for `avatar_jake` and may need
  adjusting. Verify with a screenshot. If it is not right after a bounded effort, ship the dialog without
  the guard/dog rather than shipping a broken model.

## 5. Also fix

1. **Ground colour**: in the original the ground between the rails is orange-brown
   (`refs/orig/03-play-hud.jpg`, `05-play.jpg`); ours shows purple because the base plane at `y = -0.9`
   covers the ground slab that ships inside `track_gates`. Lower the base plane (try `y = -1.3`) or drop
   it, and check with a screenshot that the track bed is orange and the outer ground stays purple.
2. **Hoverboard**: Space during a run activates the hoverboard (already modelled: `hoverboard` group under
   the runner) for ~10 s; store a count in localStorage (start with 3), decrement on use, crash protection
   for its duration.
3. **Persistence** (localStorage): `best`, `coins`, `keys` (5), `nickname`, `character`, `boards` (3),
   `boosts`, mission progress, word-hunt letters. Seed sensible defaults on first load.

## 6. Verification (mandatory — do not report success without it)

1. Write `tools/flow-shots.mjs` (reuse `tools/cdp.mjs`): load `http://127.0.0.1:5199/`, use `window.__flow.goto`
   to visit **every** state, save `shots/flow-<nn>-<state>.jpg` (1280×720) and print one JSON line per shot
   with the state name and a few DOM landmarks you assert (e.g. pause has a `RESUME` button, results has a
   `PLAY` button).
2. Run it and look at every shot (use the `read_image` tool; if it returns a stale picture, re-encode the
   file with a 1-pixel change or a new size and read it again). Compare each with the matching
   `refs/orig/*.jpg` and iterate until the layout is recognisably the same.
3. Also capture a normal run (start → 20 s) to prove the gameplay still works: score rises, coins collect,
   trains/barriers still spawn, no console errors.
4. `npm run build` must pass.

## 7. Report back

- Files changed/added (paths), and any existing `pk.js`/`assets.js` export whose behaviour changed.
- The list of shots you verified, and for each whether it matches the reference.
- What is **not** done (be specific; no "everything is fine" if a screen is still a placeholder).
