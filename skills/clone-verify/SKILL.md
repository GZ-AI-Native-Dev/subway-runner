---
name: clone-verify
description: Prove a 1:1 browser-game clone actually matches the original — not just that it builds. Use when the repo has a 3D canvas game and you need to know a screen is right, when "npm run build" is green but you suspect hollow or wrong rendering, or when asked to verify parity between a clone and its source. The symptom you are fixing — "it compiles" being mistaken for "it's correct."
---

# Clone verification — prove parity, not build green

A green build proves the code loads. It does NOT prove the game matches the
original. This skill is the three-layer proof that separates "builds" from
"is the 1:1 clone it claims to be." If you didn't run all three layers, you
haven't verified anything — say so.

## Two different "is it done?" questions — never conflate them

- **Builds** (`npm run build`) = the app compiles and a canvas renders something.
- **Matches** = every screen's layout, colors, and interactive behavior are
  equal to the original's. A game that renders a black canvas, wrong-colored
  HUD, or missing obstacles still builds green.

Any metric that scores the **game** directory against a **landing-page**
screenshot of the game (e.g. a `rebuild_check` that diffs your app against the
publisher's website capture) is measuring the wrong thing — game-vs-website is
unresolvable by design, so that number sits at ~14% forever with `passed:true`.
**Do not chase it.** The real check is the harness below against screenshots of
the actual game.

## The three layers (all three, or nothing is verified)

1. **Visit every state, not just "it booted."** The app must expose test hooks:
   a `goto(name)` that jumps to any UI state and a handle to the renderer/scene.
   The harness walks the full state machine and saves one shot per state. A game
   that only renders the title screen "passes" nothing.
2. **Golden-pixel regression on STATIC panels, clipped to the panel's own box.**
   Pixel-diff each screen whose panel is static against a committed baseline —
   but **clip to the element's opaque bounding box** (inset a couple px to drop
   anti-aliasing/shadow). **Never diff a fixed full-screen rectangle**: it swallows
   the animated 3D backdrop and turns the test into pure noise. Regenerate
   baselines only after an intended change, explicitly.
   - **Live panels are golden-excluded by design.** Any screen with a moving
     timer, score, or random element (a countdown, a coin total) can never have a
     stable golden — pixel-diffing it is flaky. For those, fall back to **DOM
     landmark assertions** (element exists, text correct, N slots rendered) + a
     side-by-side visual check. If the owner wants pixel proof of a live panel,
     pin the live values (via a test flag or hook) so the panel becomes static,
     then add it to the golden set. Don't force a golden on something that moves.
   - **Size mismatch is a hard fail, not a bug to paper over.** If the original
     screenshot and your render are different dimensions, a naive full-image
     pixel diff is impossible and the tool will refuse (exit "size mismatch").
     That's why layer 2 clips to the panel box, and why layer 1's shot is the
     thing you eyeball.
3. **A real timed play run as proof the loop is alive.** After the state tour,
   run the actual game for ~20 s and assert: score rises, the world object count
   is present, and **zero console errors**. This catches what a screenshot tour
   misses — a loop that freezes after frame one.

## Headless WebGL needs the software-GL flags or the canvas is black

A headless browser with a WebGL canvas renders black unless launched with the
software-renderer flags (`--enable-unsafe-swiftshader --ignore-gpu-blocklist
--headless=new`). If your shots come back solid black, that's the cause — not
the game.

## The dev server contract is implicit — check before you blame the harness

The harness hard-codes a URL (typically `http://127.0.0.1:<port>/`). That port
is **not** written into the build config — it's an unspoken contract. Before
running anything:
- Confirm the dev server is up on the **exact** port the harness expects.
- **Bind the server to `127.0.0.1` explicitly.** A bare start may bind only to
  IPv6 `[::1]`, so `curl http://127.0.0.1:port/` returns 000 even though the
  server is "running" (and `http://localhost:port/` works). The harness speaks
  `127.0.0.1`, so you must serve there.
- If the tooling resolves a dependency from an absolute path like
  `/tmp/node_modules`, that's an undocumented setup step — verify it exists
  before the run, and treat "module not found" there as an environment gap,
  not a game bug.

## Done = all three, in writing

A screen is verified only when: (a) the state tour visits it and the shot
matches the original's reference, (b) its static panel passes the golden diff
or its live panel passes the DOM landmarks, and (c) the timed play still runs
clean. Record the gap honestly — "what is NOT verified, and why" — in the
project report. A clone that claims 1:1 while silently skipping a screen is a
regression, not a feature.
