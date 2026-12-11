---
name: game-clone-verify
description: 1:1 browser-game clone workflow — craft-anything rebuild + headless-Chrome (SwiftShader) CDP verification, golden-pixel regression, and real-play proof. Use when recreating an existing web/Three.js game and you need to know it actually matches the original, not just builds green.
---

# 1:1 game clone + verification

For cloning an existing browser game (e.g. Subway Surfers → Three.js) and proving parity.
Working reference implementation: `/Users/mac/Downloads/出海小游戏插件/subway-surfers-game/`.
Read its `tools/` before writing any new harness — the scripts there already solve the hard parts.

## Two different "is it done?" questions — don't conflate them

- **build green** (`npm run build`) ≠ **matches the original**. A build compiles a game that may
  render hollow, wrong-colored, or missing every obstacle.
- **`craft-anything`'s `rebuild_check` number is a dead metric for a game.** It scores the
  **game** directory against the project's **Poki landing-page** `capture/`. Game-vs-website
  is unresolvable by design — it sat at ~14% with `"passed": true` for rounds 1–3. Do NOT chase
  that number. The real check is `flow-shots.mjs` against `refs/orig/` (screenshots of the
  actual game). See `tools/REPORT.md` §4 for the reasoning.

## The verification harness (the load-bearing part)

The harness proves the loop works and each screen matches, in three layers:

1. **Drive every state, not just "it booted."** The app exposes test hooks:
   `window.__game` (start, renderer, scene, camera, score…) and `window.__flow.goto(name)`
   for the full state machine (title, play, pause, crash, saveme, highscore, results, boosts,
   toprun, me, shop, settings). The harness visits **every** state and saves a 1280×720 shot per
   state under `shots/`. A game that only renders the title screen "passes" nothing.
2. **Golden-pixel regression on static panels, clipped to the panel's OWN box.** For each screen
   whose panel is static, clip to the element's opaque bounding box (inset 2px to drop
   anti-aliasing/shadow) and pixel-diff against a committed baseline with
   `tools/goldendiff.py` (mean abs diff over all channels, one tolerance). **Never use a fixed
   rectangle** — it swallows the animated 3D backdrop and turns the test into noise.
   `node tools/flow-shots.mjs --update-golden` regenerates baselines after an intended change.
3. **A real ~20 s play as proof the loop is alive.** After the state tour, run the actual game
   (score rises, coins collect, N trains present, **zero console errors**). This catches what a
   screenshot tour misses — a loop that freezes after the first frame.

Headless Chrome with a **WebGL canvas** needs the software-GL flags or the canvas is black:
`--enable-unsafe-swiftshader --ignore-gpu-blocklist --headless=new`. The craft-anything Study
browser uses the same flags via the `chrome-webgl` wrapper. `tools/cdp.mjs` is the minimal CDP
driver (navigate, `Input.dispatchMouseEvent`/`dispatchKeyEvent` for click/key, `Runtime.evaluate`,
`Page.captureScreenshot`) — reuse it as a template for one-off probes.

## Feeding real bugs back to the builder

`craft-anything-cli rebuild-note` takes a **CDP-verified** bug description and lets the unattended
rebuild loop act on it. The note must state what a real mouse/keyboard did and what didn't change
(e.g. "#start overlay swallows clicks; verified via Input.dispatchMouseEvent — text and HUD
unchanged"), plus a concrete fix direction. Don't hand it a guess from a screenshot.

## Asset pipeline (real, not placeholder)

The clone pulls actual game art/animation from Unity `.pk` archives (props, avatar rigs, pose
clips) and decodes them in the app with `app/src/pk.js` (`readPK` / `decodePK`). A "clean-room
original low-poly" pass is a *starting point*; the user's recurring complaint throughout was
placeholder art ≠ original. When told "1:1 / 一比一," wire the real `.pk` assets, env-idle
composition, and pose clips — not procedural geometry. A 3D **viewer page**
(`viewer-pose.html`, `env-viewer.html`) is the right tool to check a single model or scene in
isolation before committing it to the running game.

## Process hygiene — this session is the warning

The reference session ran **2330 steps, 447M tokens, and died at `context_length_exceeded`**
inside a single 1M model window (its `maxTokens` was mis-set to 1M, zeroing the compaction budget —
fixed in the DSH profile). Two lessons:
- A long multi-round clone does not fit one context window. When it starts to bloat, **summarize
  state into the durable `REPORT.md` / notes and start a fresh session** rather than "继续" into a
  dead one — a 400 on an over-full history is unrecoverable in place.
- Keep `maxTokens` (per-response output) well below `contextWindow`, or the compaction engine
  can't reserve a message budget and silently stops compacting.

## Done = all three, in writing

A screen is "done" only when: (a) `flow-shots` visits it and the shot matches `refs/orig/`,
(b) its static panel passes the golden diff, and (c) the 20 s play still runs clean. Record the
gap honestly in `REPORT.md` §3 ("what is NOT done, specific") — a clone that claims 1:1 while
silently dropping the guard-and-dog or the real title backdrop is a regression, not a feature.
