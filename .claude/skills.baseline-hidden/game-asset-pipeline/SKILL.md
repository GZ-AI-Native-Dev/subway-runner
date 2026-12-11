---
name: game-asset-pipeline
description: Wire real Unity .pk game art/animation into a Three.js browser clone — decode, viewer-page inspection, and the placeholder-art ≠ 1:1 rule. Use when a game clone looks "wrong" or "not 1:1" and the fix is real assets, not procedural geometry. Pairs with game-clone-workflow (build loop) and game-clone-verify (proof).
---

# Real asset pipeline for game clones

A "clean-room original low-poly" pass is a starting point, not the deliverable. The reference
session's #1 recurring complaint across 45 user messages was **placeholder art ≠ original** —
procedural geometry where the real `.pk` assets exist. When told "1:1 / 一比一," wire the real
art. Reference implementation: `/Users/mac/Downloads/出海小游戏插件/subway-surfers-game/`.

## The `.pk` format

Unity-exported archives holding models, textures, bones, and pose clips:
- `real-assets/assets/game-full/props.pk` — props, trains, barriers, environment geometry
- `real-assets/assets/characters-idle/avatar_jake.pk` — character with a 26-joint rig
- pose clips: `idle-jake.pk`, `catch.pk`, `movement.pk` (contains `run_HighScore_main`)

Decode in-app with `app/src/pk.js` (`readPK` / `decodePK`). Inspect before wiring — never guess
node layout:

```
node -e 'import("/tmp/pk.mjs").then(({readPK})=>{ const {meta}=readPK("assets/game-full/props.pk");
  console.log(meta.geometry.map((g,i)=>i+":"+g.name).join("  "));
  console.log(meta.nodes.filter(n=>n.type==="model").map(n=>n.name+"->g"+n.geometry).join("  ")); })'
```

Skinned models carry `inverseBindMatrix` / `bindMatrix` on their bone node — build clips from the
rig via `buildClips(frameFix:null)` exactly like the existing movement clips. Adding pose clips is
additive: don't change any exported function's behavior, or every prior call site breaks.

## The viewer page is the right tool for a single model

Before committing a model or scene to the running game, inspect it in isolation with a dedicated
viewer page — the reference has `viewer-pose.html` (a model + pose clip with `az/el/dist/f`
camera params and `hide=Props&showall=1`) and `env-viewer.html` (a scene from a chosen camera
and look-at). Driving these with the CDP probe is how the reference diagnosed "the character's
run pose is wrong" and "the building is 6 units too far from the track." A single isolated view
beats twenty screenshots of the full game when the question is about one asset.

## Level layout — real, not hand-placed

`chunks-full.json` (1.3 MB, Unity scene description + randomizer + block counts) drives the
original's level generation. Hand-placing a track with real ground and scenery is "the assets
are real but the layout isn't original." The reference left gates / pillars / station pieces
unbuilt because they only read correctly with the original layout, and skipped `epic_*` (1500
unit wide background boards) because they bleed. Wire `chunks-full.json` if the user wants true
1:1; otherwise record the gap in `REPORT.md` §3.

## Don't force what doesn't fit

`gates_*` is a tunnel doorway frame with no tube mesh (the original generates it procedurally in
Unity) — placing it alone produces a void + a lone frame. `epic_*` boards are too wide to place
standalone. Record these in `REPORT.md` as "intentionally not wired, reason: X" rather than
silently dropping them or forcing them in. A clone that claims 1:1 while silently skipping the
guard-and-dog or the real title backdrop is a regression, not a feature.
