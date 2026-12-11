<p align="center">
  <img src="docs/icon.png" width="76" alt="Subway Runner icon">
</p>

<h1 align="center">Subway Runner</h1>

<p align="center">
  <a href="README.md">中文</a> | English
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Three.js-r169-3E7CB1?style=flat-square" alt="Three.js r169">
  <img src="https://img.shields.io/badge/Vite-5-D99A34?style=flat-square" alt="Vite 5">
  <img src="https://img.shields.io/badge/frontend--only-zero%20runtime%20network-3E9E84?style=flat-square" alt="Frontend-only, zero runtime network">
  <img src="https://img.shields.io/badge/UI%20states-11-7C6BCB?style=flat-square" alt="11 UI states">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-DE6A5C?style=flat-square" alt="MIT License"></a>
</p>

<p align="center"><b>A browser clone of Subway Surfers: three lanes, jump / roll / dodge, trains and coins — hand-written with Three.js + Vite. No game engine, no UI framework, zero runtime network requests.</b></p>

<p align="center">
  <img src="docs/banner.jpg" width="1000" alt="Subway Runner: title screen and in-run gameplay">
</p>

<p align="center">
  <a href="#architecture">Architecture</a> ·
  <a href="#screens">Screens</a> ·
  <a href="#run">Run</a> ·
  <a href="#gameplay">Gameplay</a> ·
  <a href="#project-layout">Project layout</a> ·
  <a href="#tests">Tests</a> ·
  <a href="#agent-skills">Agent skills</a>
</p>

---

## Architecture

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" width="1080" alt="Subway Runner architecture: per-frame pipeline, asset & tooling pipeline, foundation"></a>
</p>

<sub>Click to enlarge · editable source [docs/architecture.svg](docs/architecture.svg) (requires Ma Shan Zheng / LXGW WenKai fonts installed locally; re-export with `node tools/svg2png.mjs docs/architecture.svg docs/architecture.png`). Diagram labels are in Chinese.</sub>

- **A frame's journey**: input → state machine → physics & collision → procedural level → object pools → economy & save → render → UI/audio → overlay 3D. Nine hand-written stages, no game engine.
- **Offline pipeline**: original `.pk` model packs, the `ui.webp` atlas and ogg audio all ship in the repo and load locally; `pk.js` reverse-engineers the original pack format. No network requests at runtime.
- **Golden-pixel guard**: headless Chrome walks all 11 UI states with DOM assertions, diffs 5 static panels against committed baselines, and plays a real 21-second run that must score points.

## Screens

### Title

<p align="center"><img src="docs/showcase-title.jpg" width="1080" alt="Title screen: Las Vegas graffiti wall, Jake and PRESS TO PLAY"></p>

<sub>Las Vegas graffiti wall and PRESS TO PLAY; TOP RUN / ME / SHOP entries at the bottom, settings and hoverboard count top-left.</sub>

### In run

<p align="center"><img src="docs/showcase-run.png" width="1080" alt="In run: three-lane track, barriers, coin arc and a Super Sneakers pickup"></p>

<sub>Three-lane track, barriers and trains, coin arcs; a Super Sneakers pickup on the left, live score and coin counter top-right.</sub>

### Save me!

<p align="center"><img src="docs/showcase-saveme.png" width="1080" alt="Save me! panel: free revive or spend one key"></p>

<sub>The post-crash Save me! panel: revive for free within the 5-second countdown, or spend 1 key to keep running.</sub>

### Auto-play demo

https://github.com/user-attachments/assets/ed7e3de6-c889-404f-8518-fe52acbb630e

<sub>▶ 14 seconds of scripted auto-play (keyboard driven, not hand-played), recorded by `tools/record.mjs`; the player above is embedded by GitHub. 720p60 master: [stream](https://github.com/user-attachments/assets/ea50a80f-27c5-4581-a265-97d59d70f64b) / [repo file](video/gameplay-hq.mp4).</sub>

## Run

Requirements: Node 18+, any modern browser (desktop or mobile). All assets ship in the repo — **nothing extra to download**.

```bash
cd app
npm install
npm run dev        # http://localhost:5173
```

Build static output (host `app/dist` anywhere):

```bash
npm run build      # → app/dist
npm run preview
```

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Jump | ↑ / W | tap / swipe up |
| Roll | ↓ / S | swipe down |
| Change lane | ← → / A D | swipe left / right |
| Hoverboard | Space | — |
| Pause | Esc / P | pause button |

<sub>Input buffering + coyote time: a jump pressed just before landing or just after leaving a train roof still counts. Held keys never auto-repeat.</sub>

## Gameplay

- **Three-lane track**: jump or roll barriers, dodge trains, ride ramps onto train roofs; some trains move. A crash ends the run — unless a hoverboard is shielding you.
- **Coins & keys**: coins buy shop items; keys are the rare currency used by Save me!.
- **Pickups** (collected in run):

  | Pickup | Effect |
  | --- | --- |
  | Coin Magnet | 10 s auto-collect coins |
  | 2× Multiplier | 15 s double score |
  | Super Sneakers | 15 s super jump |
  | Rocket Pogo | 8 s bouncing pogo |
  | Jetpack | fly over the rooftops |
  | Mystery Box | random reward |
  | Key | added to your wallet |

- **Hoverboard**: Space activates it, consuming 1 board (3 to start, 150 coins each in the shop). Lasts 10 s and makes you crash-immune while active.
- **Start boosts** (bought in the shop, spent automatically at run start): Head Start jetpack blast-off, 2× Score for the first 20 s, Score Booster for the whole run.
- **Save me!**: after a crash, a 5-second countdown offers a free revive or 1 key.
- **Shop & collection**: 5 unlockable characters, hoverboards, nickname editing; TOP RUN keeps your local best.

## Project layout

```
app/
  public/game/        # original assets: .pk model packs, ui.webp atlas, ogg audio (all local)
  src/
    main.js           # scene / camera / run loop / state wiring (~1600 lines)
    flow.js           # UI state machine: 11 states + crash transition, no recursive switches
    level.js          # procedural level: 37 original chunks + seeded branches + solvability check
    level-data.js     # Unity-exported route data (1 Unity unit = 0.215 world units)
    pk.js             # original .pk pack-format decoder + CPU skin baking
    assets.js         # texture / model cache and character assembly
    ui.js             # ui.webp 138-frame atlas → CSS sprites
    audio.js          # WebAudio SFX and theme
    title3d.js        # title overlay 3D scene (lazy-built)
    highscore3d.js    # new-highscore overlay 3D scene (lazy-built)
    saveme3d.js       # Save me! overlay 3D scene (lazy-built)
    style.css         # panel / note styles (single source of truth)
  index.html
tools/
  flow-shots.mjs      # headless regression: 11 states + golden pixels + real run
  goldendiff.py       # golden-pixel diff (python3)
  record.mjs          # auto-play recording → mp4
  cdp.mjs             # generic CDP step driver
  svg2png.mjs         # architecture SVG → PNG export
  goldens/            # 5 committed panel baselines
docs/                 # architecture diagram / showcase shots / banner / icon
video/                # gameplay.mp4 (web preview) / gameplay-hq.mp4 (HQ master) and screenshots
.claude/skills/       # agent skills (below)
```

## Tests

```bash
cd app
npm test                  # full headless-Chrome regression
npm run test:update-golden  # refresh baselines after intentional UI changes
```

- Walks all 11 UI states via `goto` with DOM landmark assertions (11 leaderboard rows, 5 shop rows, 5 character thumbs…).
- Diffs 5 static panels against `tools/goldens/` baselines, mean per-channel tolerance 2.5.
- Plays a real 21-second run: score must rise, coins non-negative, trains must be visible.
- Any console error fails the suite.

## Agent skills

Reusable clone-workflow skills live in `.claude/skills/` and can be loaded by an agent:

| Skill | Purpose |
| --- | --- |
| [game-clone-workflow](.claude/skills/game-clone-workflow/SKILL.md) | Clone workflow master plan: hard rules, module boundaries, delivery cadence |
| [game-clone-verify](.claude/skills/game-clone-verify/SKILL.md) | Verification: headless regression, golden pixels, real run |
| [game-asset-pipeline](.claude/skills/game-asset-pipeline/SKILL.md) | Asset pipeline: .pk decoding, atlas, audio localization |
| [readme-refresh](.claude/skills/readme-refresh/SKILL.md) | Rewrite / refresh the bilingual README in this layout |
| [game-architecture-diagram](.claude/skills/game-architecture-diagram/SKILL.md) | Hand-drawn architecture diagrams: SVG design system + fonts + export |

## Notes

- The three overlay 3D scenes (title / new highscore / Save me!) are lazy-built on first entry so they never block the first frame.
- Saves live in localStorage with NaN-proof and corrupt-JSON-proof reads (a NaN bug once made hoverboards unlimited).
- `window.__game` / `window.__flow` are the debug & automation hooks used by the regression and the recorder.
- UI art may only come from the real `ui.webp` atlas; per-state specs and measured notes live in [FLOW_SPEC.md](FLOW_SPEC.md).

## License

[MIT](LICENSE) © 2026 GZ-AI-Native-Dev

<sub>Keywords: Subway Surfers clone · Three.js · Vite · endless runner · procedural level · golden-pixel regression · frontend-only · offline playable</sub>