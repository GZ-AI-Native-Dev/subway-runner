---
name: clone-workflow
description: Drive an unattended browser-game clone build loop — feed CDP-verified bugs, hand off across context windows without state loss, and distinguish "builder says done" from "the game is actually right." Use when iterating on a Three.js/WebGL game recreation, when a clone session is getting long, or when you need to feed a fix back into an unattended rebuild loop.
---

# Clone build loop — handoff, bug feedback, "done"

Three skills work together for a 1:1 browser-game clone:
- **clone-workflow** (this one) — how to iterate, hand off, and feed bugs.
- **clone-verify** — the three-layer proof that a screen is actually right.
- **clone-assets** — wiring real Unity `.pk` art instead of procedural geometry.

"Done" is defined by clone-verify, not by the builder's self-report. Never
conflate a `rebuild_check` similarity number with "matches the original."

## The `rebuild_check` number is a dead metric — ignore it

Any automated "similarity" score that diffs the **game app** against the
**publisher's landing page** is measuring game-vs-website. That score sits at
~14–18% forever with `passed: true` and is unresolvable by design. Do not
chase it. The real verification is clone-verify's harness against screenshots
of the actual game. If a report says "15% similar, passed" — read that as
"the check ran, it's the wrong check, ignore the number."

## Feeding a bug back — evidence only, never a guess

The unattended builder accepts fix notes two ways:

| Situation | Command | Why |
|---|---|---|
| A build is **currently running** | `craft-anything-cli rebuild-note --project <repo> --text "<bug>"` | Builder reads it at the next step |
| **No build** is running (`rebuild-status` → `running:false`) | `craft-anything-cli rebuild-start --project <repo> --request "<bug>" --unattended` | Starts a fresh follow-up round |

Using `rebuild-note` when no build is running fails with:
`"No build is running for this project in this session."` — switch to
`rebuild-start` instead.

The note/request text **must be CDP-verified**, not a screenshot guess. State:
- what you actually did (e.g. "dispatched `Input.dispatchMouseEvent` at
  (640, 446), the center of the PRESS TO PLAY label")
- what did NOT change (e.g. "canvas click listener never fired; label has no
  handler of its own, the click passes through to a `canvas.addEventListener`
  fallback at `main.js:1327`")
- a concrete fix direction (e.g. "make the label itself clickable with
  `stopPropagation` so it doesn't double-trigger the canvas fallback")
- the acceptance criteria (e.g. "CDP click on the label → `window.__flow.state`
  changes `title` → `play`; `npm test` all green; `npm run build` green")

A guess in the note costs a whole unattended round.

**Consent gate:** `rebuild-start` (and `rebuild-note` when it triggers a
rebuild) returns `consent_required` — "runs code or changes a device, needs
your OK first." A subagent cannot approve on the owner's behalf. The owner
must approve in the UI, or the project must be pre-authorized in settings.

## Context handoff — the state source is not where you'd expect

When a clone session bloats (agent-session.jsonl growing past ~50% of the
model's context window), the correct move is: **distill to the durable state
files and start a fresh session.** "继续" into an over-full history is a
guaranteed `context_length_exceeded` 400, unrecoverable in place.

The durable state lives in **two files**, both written atomically by the
builder's `core_handoff_write`:

| File | Contents | Who reads it |
|---|---|---|
| `investigation.cany/investigation/state.json` | Machine state: `brief`, `plan` (done/pending items), `findings` (fnd_*), `handoff` (one paragraph: where you are, what's next, what NOT to touch) | The next builder round, via `--resume` |
| `investigation.cany/investigation/handoff.md` | Human-readable version of the same | You, the owner, before deciding what to ask next |

**Do NOT hand the next builder the 21 MB `agent-session.jsonl` or the 105 KB
`feed.json`.** Those are raw event streams, not an entry point. Read
`state.json` + `handoff.md` + the project's `REPORT.md` — three files is
enough to pick up where the last round left off.

`craft.json` is the **check log** (rebuild_check rounds, similarity numbers —
mostly the dead metric). It is not the state source.

## The builder round

`craft-anything-cli rebuild --unattended --rounds N --existing
start-from <URL> "<brief>"` runs unattended builder rounds.

The brief must describe **the game itself, not the portal/landing page**.
If the brief says "clone this URL" and the URL is a game publisher's page
with navigation, footer, and article teasers — the builder will faithfully
recreate the landing page, not the game. Give it the engine (Three.js), the
core mechanic (endless runner, lane switching), and the required screen list
(title / play / pause / crash / results / shop / settings …) explicitly. The
builder will not infer them.

## "Done" is defined by clone-verify, not the builder

The builder says "round complete" or "all 11 screens match." That is not done.

Done = every screen passes clone-verify's three-layer proof:
1. The state tour visits it and the shot matches the reference.
2. Its static panel passes the golden pixel-diff, **or** its live panel
   passes the DOM landmark assertions.
3. The ~20 s timed play run is clean (score rises, world objects present,
   zero console errors).

Plus: `npm run build` is green, and the interaction was **actually exercised**
(a CDP click that changes `window.__flow.state`), not just rendered. Record
the gap honestly in the project's `REPORT.md` §3 ("what is NOT done, specific").
A clone that claims 1:1 while silently dropping a screen is a regression, not
a feature.

## Common CDP pitfalls (learned the hard way)

- **Port from stderr, not stdout.** Headless Chrome prints
  `"DevTools listening on ws://127.0.0.1:<port>"` to **stderr**. If your
  probe only listens to stdout, `fetch` to the DevTools endpoint will fail
  with "fetch failed." Capture both streams.
- **Bind the dev server to `127.0.0.1` explicitly.** Vite defaults to
  `localhost` or IPv6 `[::1]`. The harness speaks `127.0.0.1`. A server bound
  only to `[::1]:5199` returns HTTP 000 on `curl http://127.0.0.1:5199/`.
  Start with `--host 127.0.0.1`.
- **`/tmp/node_modules` for `ws`.** The CDP driver resolves `ws` from
  `/tmp/node_modules/` via `createRequire('/tmp/node_modules/')('ws')`. If
  that directory doesn't exist, the driver crashes on import. Verify it's
  there before running any CDP script.
