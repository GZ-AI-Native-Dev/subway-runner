---
name: game-architecture-diagram
description: Draw this repo's hand-drawn cream-paper architecture diagram (docs/architecture.svg → PNG) in the dsh-commerce-plugin visual style — wobbly ink cards, Ma Shan Zheng titles, LXGW WenKai body, pastel palette, serpentine numbered pipeline. Use when creating or updating the game's architecture diagram, icon, or any diagram that must match the README brand. NOT the dark-themed generic architecture-diagram style.
---

# Hand-drawn architecture diagram (commerce style)

Reference: `docs/architecture.svg` in this repo (1900×1200), exported to
`docs/architecture.png` at 2850×1800 (1.5×). Visual ancestor:
`GZ-AI-Native-Dev/dsh-commerce-plugin/docs/architecture.svg`. Keep the family resemblance.

## Fonts (install once, macOS)

```bash
mkdir -p ~/Library/Fonts && cd ~/Library/Fonts
curl -sLO https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/MaShanZheng-Regular.ttf
curl -sLO https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Regular.ttf
curl -sLO https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Medium.ttf
```

- **Ma Shan Zheng** — brush titles (main title 60px, panel tabs 24px).
- **LXGW WenKai** — everything else (card title 21 bold, body 13.2, tags 10.5, arrows 11).

## Export

```bash
node tools/svg2png.mjs docs/architecture.svg docs/architecture.png 1.5   # diagram
node tools/svg2png.mjs docs/icon.svg docs/icon.png 1                     # 512×512 icon
```

`tools/svg2png.mjs` renders the SVG in headless Chrome at intrinsic size × scale, waits for
`document.fonts.status === "loaded"`, then captures. Same CDP plumbing as `tools/cdp.mjs`;
needs Chrome at /Applications and `ws` in /tmp/node_modules.

## Design system

Canvas 1900×1200. Paper `#FDFAF2` + dot pattern (24px grid, r1.1 `#D9D2C0` op .55) +
3 blurred pastel blobs (`#DCEBF7` / `#FBE1DA` / `#FFF4DC`, feGaussianBlur 26) + grain overlay
(feTurbulence 0.9, saturate 0, feFuncA slope .05, rect op .5) on top of everything.

Palette (stroke / fill-light pairs):

| Role | Ink | Light |
| --- | --- | --- |
| blue | `#3E7CB1` | `#DCEBF7` |
| amber | `#D99A34` | `#FBEFD2` |
| purple | `#7C6BCB` | `#E9E4FA` |
| green | `#3E9E84` | `#DCF2E7` |
| red | `#DE6A5C` | `#FBE1DA` |

Ink `#2B2B33`, muted `#6D6D78`, body `#3A3A44`, card fill `#FFFDF8`, panel fill `#FFFDF6` op .7.

Hand-drawn wobble: `filter#rough` = feTurbulence fractalNoise 0.017 / 3 octaves / seed 11 +
feDisplacementMap scale 3.2. Apply to pills, gate, delivery bar, mascot — NOT to every card
(cards get micro-rotations ±0.2–0.35° instead, cheaper and crisper).

Arrow marker `#ah`: open chevron `M1.4,1.4 L10.6,6 L1.4,10.6`, ink stroke 1.9, orient auto-start-reverse.
Sparkle: four-point star `M0,-11 L3,-3 L11,0 L3,3 L0,11 L-3,3 L-11,0 L-3,-3 Z`.

## Layout grid (copy these coordinates)

- **Title** centered x950 y78, red brush underline `Q` curve op .55; subtitle pill 960×40 rx20
  centered y112 (amber fill, 17.5px `#5A4A2A`). Mascot `<use href="#runner">` top-right
  translate(1668,6) scale(0.40) — the runner group is defined in `<defs>` (same character as `docs/icon.svg`).
- **Left panel** x40 y185 w1090 h780, dashed border (1.8, dasharray 9 8), tab label at (60,170)
  + rotated tape rect `#FFE9A8`.
  - Input pills row y218 h40 rx20, 6 pills (jump / roll / lane / hoverboard / pause / touch),
    bracket line y268 converging via one arrow into the gate.
  - **Hard-rule gate** y300 h44: red dashed (10 7) banner, shield icon, `#8A3F34` text,
    solid red tag pill on the right. Content = the repo's non-negotiables.
  - **9 numbered cards** 290×126 at x65/435/805, y428/592/756, serpentine:
    row 1 L→R (1,2,3), down, row 2 R→L (4,5,6), down, row 3 L→R (7,8,9).
    Arrows between cards carry 2-char labels (事件 / play / 前进 / 出块 / 拾取 / 快照 / 绘制 / 叠加).
  - **Delivery bar** y902 h46, blue `#EFF7FF` + `#3E7CB1` border, bold 14px line + 11.5px subline.
- **Right panel** x1190 y185 w670 h780: 4 stacked cards 630×143 at x1210, y248/401/554/707,
  each with a line icon (cube / braces / shield-check / camera), title + tag + 3 body lines.
- **Cross arrows** in the 60px gutter: right→left "资产供给" (blue) y320, left→right "像素取证" (red) y560.
- **Bottom band** x40 y982 w1820 h146: 5 cards 340×100 at x70/425/780/1135/1490 y1010
  (palette dot + 18px bold title + 2 lines 12.5px).
- **Footer** centered y1166, 13.6px muted, sparkles at both ends.

## Card anatomy

Shadow rect offset (+5,+7) in the palette light @ .45 → main rect rx14 fill `#FFFDF8`
stroke ink 2.4 → number circle r14.5 palette fill, white bold 15 → title 21 bold at +48 →
English tag 10.5 muted right-aligned → dashed separator (dasharray 2 6, `#C9C2B0`) →
two body lines 13.2 `#3A3A44` at +72 / +96. Whole card group rotated ±0.2–0.35°.

## Text budget (avoid overflow)

- 290px card, 16px padding → keep body lines ≤ ~250px (≈19 CJK chars at 13.2px; mixed
  Latin counts ~7px/char). Right 630px cards → ≤ ~590px.
- After ANY text edit: re-export and **look at the PNG** (`read_image`). Check overflow,
  arrow directions, serpentine numbering, and that the mascot doesn't collide with the right panel.

## Content rules

- The diagram describes THIS repo's real architecture — grep `app/src/` before labeling a card
  (e.g. Space = hoverboard, not jump; 11 UI states; 37 level chunks; tolerance 2.5).
- Keep the gate banner's hard rules in sync with `FLOW_SPEC.md` and the clone-workflow skill.
- Chinese labels are intentional (README primary language is Chinese); the EN README notes this.