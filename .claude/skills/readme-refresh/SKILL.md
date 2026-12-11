---
name: readme-refresh
description: Rewrite or refresh this repo's bilingual README (Chinese primary + English mirror) in the established hand-drawn-brand layout — icon, badges, banner, architecture diagram, real screenshots, run/gameplay/structure/tests/skills sections. Use when the README is stale, poorly structured, mislabeled, or missing the architecture diagram, or when a new clone repo needs the same README treatment.
---

# README refresh (bilingual, commerce-style layout)

Reference implementation: this repo's `README.md` + `README.en.md`. The layout is borrowed
from `GZ-AI-Native-Dev/dsh-commerce-plugin` — keep the two repos visually consistent.

## Hard rules

1. **Facts come from code, never from memory.** Before writing any claim (controls, durations,
   prices, state counts), grep the source. Real bug this rule prevents: Space is the
   **hoverboard** key (`app/src/main.js` `doHoverboard`), NOT jump — jump is ↑/W only.
   A README that says "Space = jump" is wrong even if it sounds plausible.
2. **Captions must match what the image actually shows.** Open every screenshot before
   captioning it. Real bug: `video/play.png` is the **Save me!** panel, but an older README
   captioned it "in-run". Check bytes too: `video/title.png` is JPEG data with a `.png` name —
   re-encode into `docs/` with the correct extension instead of trusting the filename.
3. **Only real screenshots.** No AI-generated "gameplay" art, no mockups. Pull frames from
   `video/gameplay.mp4` (`ffmpeg -i video/gameplay.mp4 -vf select=...`) or run the game headless.
4. **Both languages stay in sync.** Any section added/removed in one README happens in the other.

## Layout template (top → bottom)

1. Centered icon `docs/icon.png` width 76.
2. `<h1 align="center">` repo name.
3. Language switch line: `中文 | [English](README.en.md)` (mirror in the EN file).
4. shields.io `flat-square` badges, brand palette: Three.js `3E7CB1`, Vite `D99A34`,
   frontend-only `3E9E84`, states `7C6BCB`, MIT `DE6A5C`.
5. One bold sentence: what it is + the three differentiators (hand-written, no engine, zero runtime network).
6. Centered banner `docs/banner.jpg` width 1000 (two real shots side by side on cream paper).
7. Centered bold anchor nav: 架构 · 画面 · 运行 · 玩法 · 项目结构 · 测试 · Agent 技能.
8. `---` then sections:
   - **架构**: `docs/architecture.png` width 1080 wrapped in a link to itself; `<sub>` note
     "点击放大 · 可编辑源文件 docs/architecture.svg（字体 + 导出命令）"; 3 bullets
     (per-frame pipeline / offline asset pipeline / golden-pixel guard).
   - **画面**: one `###` per screen (标题屏 / 跑局中 / Save me!), each image width 1080 + `<sub>` caption;
     end with the embedded GitHub video player: a **user-attachments** URL alone on its line
     (see "Video on GitHub" below; do not duplicate a screenshot as a fake video poster).
   - **运行**: env line, `cd app && npm install && npm run dev`, build/preview block, controls table
     (keyboard AND touch columns), buffering/coyote `<sub>` note.
   - **玩法**: bullets + pickup table (name / duration / effect), hoverboard, boosts, Save me!, shop.
   - **项目结构**: annotated tree of `app/src`, `app/public/game`, `tools/`, `docs/`, `.claude/skills/`.
   - **测试**: `npm test` / `npm run test:update-golden` + what the harness asserts.
   - **Agent 技能**: table linking every `.claude/skills/*/SKILL.md`.
   - **其他**: lazy overlay scenes, localStorage hardening, `window.__game/__flow` hooks, FLOW_SPEC.md.
   - **License**: MIT © 2026 GZ-AI-Native-Dev.
9. Trailing `<sub>` keyword line (SEO-ish, both languages).

## Video on GitHub (verified empirically)

- GitHub renders an inline `<video>` player ONLY for **user-attachments** URLs
  (`https://github.com/user-attachments/assets/<uuid>`) alone on a markdown line. Repo blob/raw/
  relative mp4 links and raw `<video>` HTML render as plain links — a probe file confirmed all four fail.
- The blob page refuses preview for videos ~1 MB+ ("can't show files that are this big right now").
  Keep `video/gameplay.mp4` a compact 480p30 H.264 yuv420p TV-range +faststart preview (<1 MB) and
  `video/gameplay-hq.mp4` the 720p60 master; `tools/record.mjs` encodes both from the screencast frames.
- Upload without `gh --attach` (gh ≤2.86 lacks it): POST raw bytes to
  `https://uploads.github.com/user-attachments/assets?name=<file>&content_type=video/mp4&repository_id=<numeric id>`
  with `Authorization: Bearer $(gh auth token)`, `Content-Type: application/octet-stream`,
  `Accept: application/vnd.github+json`; response JSON `url` is the embed URL. Numeric repo id comes
  from the `octolytics-dimension-repository_id` meta tag on the repo HTML page. Record asset URLs in a
  tracking issue (this repo: #1). Full-range `yuvj420p` inherits from JPEG frames unless you
  `scale=in_range=full:out_range=tv`; `-pix_fmt yuv420p` alone is not enough.

## Image production

- Banner: PIL composite, 1280×470 cream `#FDFAF2` + dot grid, two 600×338 shots with 3px ink
  `#2B2B33` rounded borders, caption in LXGW WenKai Medium 34px + sub 20px `#6D6D78`.
- Icon: hand-drawn SVG mascot (`docs/icon.svg`) rendered via `node tools/svg2png.mjs docs/icon.svg docs/icon.png 1`.
  Keep the same mascot as the architecture diagram's top-right character.
- Architecture diagram: load the `game-architecture-diagram` skill.

## Verification checklist (run before committing)

- [ ] Every relative link target exists (`README.en.md`, `LICENSE`, `FLOW_SPEC.md`, images, skill paths).
- [ ] Anchor nav matches actual heading slugs (GitHub keeps CJK headings as-is; EN file uses its own English slugs).
- [ ] Every image opened and caption matches content; extensions match real bytes (`file docs/*`).
- [ ] Controls/durations/prices grepped from `app/src/main.js` this session.
- [ ] `cd app && npm run build` still green (README changes must not touch code, but confirm).
- [ ] CN and EN section lists identical.