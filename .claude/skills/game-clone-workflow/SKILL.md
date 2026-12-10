---
name: game-clone-workflow
description: Browser-game clone build loop — craft-anything unattended rebuild, CDP-verified bug feedback via rebuild-note, and context-window handoff discipline. Use when recreating an existing web/Three.js game, iterating on builder rounds, or a clone session is getting long. Pairs with game-clone-verify (proof) and game-asset-pipeline (real art).
---

# Game clone build loop

Clone an existing browser game (Subway Surfers → Three.js reference:
`/Users/mac/Downloads/出海小游戏插件/subway-surfers-game/`) and drive the iteration loop.
Proof that it matches lives in `game-clone-verify`; real art wiring lives in `game-asset-pipeline`.

## The builder round

`craft-anything-cli rebuild --unattended --rounds N --existing start-from <URL> "<brief>"`
runs unattended builder rounds. The brief must say **the game itself, not the portal page**
(the first round of the reference session cloned the poki landing page instead). Give it the
WebGL engine, lane mechanic, and the required screens (title / play / pause / crash / saveme /
highscore / results / boosts / toprun / me / shop / settings) explicitly — the builder will not
inference them.

`rebuild_check`'s score is a **dead metric**: it diffs the game directory against the Poki
landing-page capture, sits at ~14% with `"passed": true`, and is unresolvable by design. Do not
chase it. The brief's "no portal" line is why it is so low.

## Feeding bugs back — evidence only

`craft-anything-cli rebuild-note --note "<desc>"` is how the unattended loop gets fixes. The note
must be CDP-verified, not a screenshot guess: state what a real `Input.dispatchMouseEvent` /
`dispatchKeyEvent` did and what did NOT change (text, HUD, score), plus a concrete fix direction.
Example from the reference: "#start overlay swallows every click — verified via CDP, canvas
click listener never fires. Fix: `#start{pointer-events:none}` with `.chip{pointer-events:auto}`."
A guess in the note costs a whole unattended round.

## Context handoff — this session is the warning

The reference clone ran **2330 steps, 447M tokens, then died at
`context_length_exceeded`** inside one 1M window (its DSH model had `maxTokens: 1000000`, zeroing
the compaction message budget — fixed to 65536). Two rules:

- When a clone session bloats past ~50% of the window, write the current state into the durable
  `REPORT.md` (what's done, what's not, specific) and **start a fresh session** pointed at it.
  "继续" into an over-full history is a guaranteed 400, unrecoverable in place.
- Keep `maxTokens` (per-response output) well below `contextWindow` or the compaction engine
  reserves no message budget and silently stops compacting.

## Done is defined by the verify skill, not the builder

The builder says "round complete." That is not done. Done = `game-clone-verify`'s three-layer
proof (every state visited, static panels golden-diffed, a real 20 s play runs clean) and the gap
recorded honestly in `REPORT.md` §3. A clone that claims 1:1 while silently dropping the guard
and dog or the real title backdrop is a regression, not a feature.
