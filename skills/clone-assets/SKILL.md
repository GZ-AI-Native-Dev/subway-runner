---
name: clone-assets
description: Wire real exported game art (3D models, textures, rig pose clips, scene/randomizer data) into a browser game clone instead of procedural stand-ins. Use when a clone is told to be "1:1 / 一比一 / original art" but currently looks like a clean-room placeholder, when a model or pose looks "wrong" and the fix is real assets not geometry, or when the track/level layout is hand-placed and doesn't match the original's. Pairs with clone-workflow (build loop) and clone-verify (proof).
---

# Real asset pipeline for game clones

A "clean-room original low-poly" pass is a **starting point, not the deliverable.** The single
most recurring complaint across a reference clone session (45 user messages) was
**placeholder art ≠ original** — procedural geometry standing in for real exported assets. When
someone says "1:1 / 一比一," wire the real art.

## Inspect before you wire — never guess node layout

Exported game assets (`.pk`, `.gltf`, `.fbx`, …) have a structure you cannot infer. Decode it
first and read back the geometry and node list before connecting anything:

```
node -e 'import("/tmp/pk.mjs").then(({readPK})=>{ const {meta}=readPK("assets/game-full/props.pk");
  console.log(meta.geometry.map((g,i)=>i+":"+g.name).join("  "));
  console.log(meta.nodes.filter(n=>n.type==="model").map(n=>n.name+"->g"+n.geometry).join("  ")); })'
```

A reference implementation lives in the subway-runner repo (`app/src/pk.js` exposes `readPK` /
`decodePK`); the point is the pattern, not those exact files.

**Skinned models** carry `inverseBindMatrix` / `bindMatrix` on their bone node. Build pose clips
from that rig the same way the existing movement clips are built. Adding pose clips is
**additive**: never change any exported function's behavior, or every prior call site breaks.

## An isolated viewer page beats twenty full-game screenshots

Before committing a model or scene to the running game, inspect it in isolation on a dedicated
viewer page — one model + one pose clip with `az/el/dist/f` camera params and a
`hide=Props&showall=1` query, or a scene from a chosen camera and look-at. Driving these with the
CDP probe is how the reference diagnosed "the run pose is wrong" and "the building is 6 units too
far from the track." When the question is about **one asset**, a single isolated view is the right
tool.

## Level layout must be data-driven, not hand-placed

The original's level generation is described by a scene/randomizer file (e.g. `chunks-full.json`,
~1.3 MB: Unity scene description + randomizer + block counts). Hand-placing a track with real
ground and scenery is **"the assets are real but the layout isn't original."** If the user wants
true 1:1, wire the layout data; otherwise record the gap honestly.

## Don't force what doesn't fit — record the skip, with a reason

Some assets only make sense with the original's context:
- a doorway frame with **no tube mesh** (the original generates it procedurally in-engine) —
  placed alone it's a void + a lone frame;
- an ultra-wide background board that **bleeds** when placed standalone.

Record these in the project's `REPORT.md` as **"intentionally not wired, reason: X"** — not a
silent drop, not a forced placement. A clone that claims 1:1 while quietly skipping the real title
backdrop or the guard-and-dog is a **regression, not a feature.** The honest gap log is what keeps
"1:1" meanable.
