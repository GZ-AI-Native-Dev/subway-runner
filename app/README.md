# Subway Runner

A full-screen 3D endless-runner game built with Three.js: three railway tracks,
dodge parked and oncoming trains and barriers, jump and roll, collect coins,
speed ramps over time, with a start screen, in-game HUD and a game-over screen.

## Build

```bash
npm install
npm run build
```

The output is static files in `dist/` (`index.html` at the top).

## Run (without Craft Anything)

Serve the built folder with any static web server:

```bash
npx serve dist
```

Then open the printed URL in a browser. Opening `index.html` straight from disk
may not load the ES modules, so serve the folder instead.

## Controls

- Move: ← / → (or A / D), swipe left/right
- Jump: ↑ (or W / Space), swipe up
- Roll: ↓ (or S), swipe down
- Pause: P / Escape
