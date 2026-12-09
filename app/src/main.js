import * as THREE from 'three';
import { loadAssets, makeCharacter, model, place, SCALE } from './assets.js';
import { preloadAudio, play as sfx, startMusic, stopMusic, setMuted, hasSound } from './audio.js';
import { loadUiAtlas, applyUi, sprite, refreshPanels } from './ui.js';

// The real game assets (character, animation, trains, barriers, props) are loaded before
// anything is built.
const [assets] = await Promise.all([loadAssets(), preloadAudio(), loadUiAtlas()]);
applyUi();

// ------------------------------------------------------------------
// Canvas + renderer
// ------------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// ------------------------------------------------------------------
// Scene, sky, fog, camera
// ------------------------------------------------------------------
const scene = new THREE.Scene();
const NIGHT = 0x5a4a90;
scene.background = new THREE.Color(NIGHT);
scene.fog = new THREE.Fog(NIGHT, 70, 230);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 10.2, 27.0);
camera.lookAt(0, -1.5, -40);

// Lighting — flat, bright "night city" look: the pack's textures carry the colour, so the
// lights are neutral and shadowless like the original.
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7aaa, 1.45));
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
sun.position.set(20, 120, 90);   // from above and ahead of the camera: lights the faces we see
scene.add(sun);
scene.add(new THREE.AmbientLight(0xffffff, 0.75));

// ------------------------------------------------------------------
// World scale. Every real model in the packs is authored in the same Unity units as the
// original level data (lanes at x = -20 / 0 / 20, track pieces 360 long, Jake ~11.7 tall,
// trains 21.4 x 29 x 56.6). One factor maps those units onto our lanes.
// ------------------------------------------------------------------
const LANE_X = [-4.3, 0, 4.3];   // lane 0 = left on screen (camera looks down -z)
const UNIT = LANE_X[2] / 20;    // world units per Unity unit (0.215)

// ------------------------------------------------------------------
// Real environment (Las Vegas bundle) placed in the pack's own coordinates inside a group
// scaled by UNIT: track bed with rails + sleepers, side building facades, lamp posts and the
// distant skyline, tiled as scrolling 360-unit chunks.
// ------------------------------------------------------------------
const envGroup = new THREE.Group();
envGroup.scale.setScalar(UNIT);
scene.add(envGroup);
{
  const base = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ color: 0x3a2a55 }));
  base.rotation.x = -Math.PI / 2; base.position.y = -0.9;   // just under the sleepers
  envGroup.add(base);
}
// Chunk positions live INSIDE envGroup, which is scaled by UNIT, so they are in pack units:
// one chunk = the 360 pack units its composite spans (77.4 world units). Mixing world units in
// here made six chunks overlap 4.6x and scroll at 21% of the world speed.
const ENV_LEN = 360;
const envChunks = [];
let envBlockIndex = 0;
// ---- environment chunks (360 Unity units each) --------------------------------------------------
// The bundle ships several self-contained 360-unit composites plus 180-unit filler facades:
//   environment-basic.pk : gates_base.001 (the "Gates" block: gate structure + side walls),
//                          gates_base / gates_mid(.001) (gate frames), med_02_right, sl_monument_* (skyline)
//   environment-full.pk  : tube_start / tube_mid.001 / tube_end (the "Tube" tunnel),
//                          station_mid, pillars_*, epic_* (1500-wide backdrops)
// A chunk is ONE composite, so nothing overlaps: no fillers inside a tunnel, no tunnel gate
// frames stacked on top of each other (left/right/sides are variants, not layers).
// ?bt=<name> forces one type for every chunk (debug).
const FILLERS = [['high_01_left.001', 'high_01_right'], ['high_02_left.001', 'high_02_right.001'], ['med_01_left.001', 'med_01_right'], ['high_03_left', 'high_03_right'], ['low_02_left', 'low_02_right']]
const INSET = 6                                    // pull the building facades 6 units toward the track
const CHUNK_TYPES = {
  // open city: two 180-unit filler blocks (five facade classes, both sides) + lamp posts
  city: (g, k) => {
    for (let b = 0; b < 2; b++) {
      const z0 = -180 - b * 180
      const [ln, rn] = FILLERS[(k * 2 + b) % FILLERS.length]
      g.add(place(assets.env, ln, { x: -INSET, z: z0 }))
      g.add(place(assets.env, rn, { x: INSET, z: z0 }))
      for (const side of [1, -1]) for (const dz of [45, 135]) g.add(place(assets.env, 'Street_LampPost', { x: side > 0 ? 0 : -23, z: z0 + dz, mirror: side < 0 }))
    }
  },
  // "Gates" block: the 360-unit composite with its gate frame in the middle of the chunk
  // "Gates" block: the full-quality pack only ships the gate frame (x -41..35, no buildings), so it
  // stands in the normal city block; gates_left / gates_right are the two halves, not extra layers.
  gates: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.env, 'gates_sides.001', { z: -360 })) },
  // "Tube" tunnel: entrance portal, two 180-unit tunnel sections, exit portal
  tube: (g) => {
    g.add(place(assets.env, 'tube_start', { z: -11 }))
    g.add(place(assets.env, 'tube_mid.001', { z: -180 }))
    g.add(place(assets.env, 'tube_mid.001', { z: -360 }))
    g.add(place(assets.env, 'tube_end', { z: -373 }))
  },
  tube_open: (g) => {                              // debug: tunnel sections only, no portals
    g.add(place(assets.env, 'tube_mid.001', { z: -180 }))
    g.add(place(assets.env, 'tube_mid.001', { z: -360 }))
  },
  station: (g) => { g.add(place(assets.env, 'station_mid', { z: -360 })) },
  pillars: (g) => { g.add(place(assets.env, 'pillars_mid.001', { z: -360 })) },
  epic: (g) => { g.add(place(assets.env, 'epic_mid.001', { z: -360 })) },
  epic_start: (g) => { g.add(place(assets.env, 'epic_start.001', { z: -360 })) },
  epic_end: (g) => { g.add(place(assets.env, 'epic_end.001', { z: -360 })) },
  epic_near: (g) => { g.add(place(assets.env, 'epic_mid', { z: -360 })) },
  gates_only: (g) => { g.add(place(assets.env, 'gates_sides.001', { z: -360 })) },
  // debug variants: gate structures standing in the normal city environment
  gates2: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.blockers, 'gates_base', { z: -262 })) },
  gates3: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.env, 'gates_sides.001', { z: -360 })) },
  gates4: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.blockers, 'gates_base', { z: -262 })); g.add(place(assets.env, 'gates_mid.001', { z: -360 })) },
  gates_base_only: (g) => { g.add(place(assets.blockers, 'gates_base.001', { z: -360 })) },
}
// One self-contained composite per chunk, in the rhythm the route chunks use: open city with the
// gate frames, the Tube tunnel, and the three Epic boulevard blocks. Nothing is layered on top of
// another block's geometry, which is what made the earlier pillars/station mix look like noise.
const CHUNK_SEQUENCE = ['city', 'city', 'gates', 'city', 'tube', 'city', 'epic_start', 'epic_mid', 'epic_end', 'city', 'city']
const forcedChunkType = new URLSearchParams(location.search).get('bt')

// A chunk is refilled with the next composite every time it is recycled, so the whole sequence
// (city / gates / tube / epic) keeps coming round instead of only the first six types.
function fillEnvChunk(g) {
  for (const ch of [...g.children]) g.remove(ch)
  // track bed (rails + sleepers for the three lanes); the piece runs from z=0 toward +z,
  // so shift it to cover the chunk's [zWorld - 360, zWorld]
  g.add(place(assets.env, 'track_gates', { z: -360 }));
  const type = forcedChunkType || CHUNK_SEQUENCE[envBlockIndex % CHUNK_SEQUENCE.length]
  ;(CHUNK_TYPES[type] || CHUNK_TYPES.city)(g, envBlockIndex)
  envBlockIndex++;
}

function makeEnvChunk(zWorld) {
  const g = new THREE.Group();
  g.position.z = zWorld;
  fillEnvChunk(g);
  envGroup.add(g);
  envChunks.push(g);
  return g;
}
for (let i = 0; i < 6; i++) makeEnvChunk(-i * ENV_LEN);

// ------------------------------------------------------------------
// Character — red hoodie + cap, seen from behind.
// ------------------------------------------------------------------
const character = makeCharacter(assets);
const runner = character.wrap;

// Hoverboard — the real board model (board-hoverboard.pk), parked under the runner's feet
// while the shield is armed. The pack's board is 8.4 x 0.8 x 2.8 in its own units.
const hoverboard = new THREE.Group();
{
  const b = model(assets.board, 'board_default_base', 0.12);
  b.name = 'board';
  hoverboard.add(b);
}
hoverboard.position.set(0, 0.02, 0);
hoverboard.visible = false;
runner.add(hoverboard);

// Jetpack — the real powerups_jetpack body (prim 0; prim 1 is an 80-unit flame quad) with a
// flame cone under it, visible while flying.
const jetpack = new THREE.Group();
{
  const body = model(assets.props, 'powerups_jetpack', 0.1);
  body.traverse(o => { if (o.isMesh && /_1$/.test(o.name)) o.visible = false });
  body.name = 'jetBody';
  jetpack.add(body);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xffd21a }));
  flame.rotation.x = Math.PI; // point down
  flame.position.set(0, -0.25, 0);
  flame.name = 'flame';
  jetpack.add(flame);
}
jetpack.position.set(0, 1.15, 0.32);
jetpack.visible = false;
runner.add(jetpack);
const jetFlame = jetpack.children.find(c => c.name === 'flame');

runner.position.set(0, 0, 2);
scene.add(runner);
scene.add(character.rig);   // bones / node tree, kept in the pack's own space

// ------------------------------------------------------------------
// Obstacles: trains (long boxes with windows + graffiti) and barriers.
// ------------------------------------------------------------------
const TRAIN_LEN = 56.6 * SCALE.train;   // real train length (56.6 Unity units)
const trainPool = [];
const barrierPool = [];
const coinPool = [];
const TRAIN_KINDS = ['train_standard_low', 'train_cargo_low', 'train_sub_low', 'train_standardWagon_low', 'train_subwagon_low'];

function makeTrain() {
  const g = new THREE.Group();
  g.add(model(assets.trains, TRAIN_KINDS[(Math.random() * TRAIN_KINDS.length) | 0], SCALE.train));
  g.visible = false;
  scene.add(g);
  return { g, speed: 0, len: TRAIN_LEN, type: 'train', lane: 0 };
}

function makeBarrier(kind) {
  // kind: 'low' (jump over) or 'high' (roll under)
  const g = new THREE.Group();
  g.add(model(assets.blockers, kind === 'low' ? 'blocker_jump' : 'blocker_roll', SCALE.blocker));
  g.userData.hop = kind === 'low' ? 2.9 : 1.4;
  g.visible = false;
  scene.add(g);
  return { g, kind, type: 'barrier', lane: 0 };
}

function makeCoin() {
  const g = new THREE.Group();
  g.add(model(assets.props, 'currency_coin', SCALE.coin));
  g.visible = false;
  scene.add(g);
  return { g, type: 'coin', lane: 0, taken: false };
}

// pools
for (let i = 0; i < 16; i++) trainPool.push(makeTrain());
for (let i = 0; i < 10; i++) barrierPool.push(makeBarrier(i % 2 ? 'high' : 'low'));
for (let i = 0; i < 40; i++) coinPool.push(makeCoin());

// ------------------------------------------------------------------
// Spawn logic — patterns ahead on the track.
// ------------------------------------------------------------------
let nextSpawnZ = -60;
function pickFreeLanePattern() {
  // Always leave at least one lane runnable. Return a set of lanes to fill.
  const lanes = [0, 1, 2].sort(() => Math.random() - 0.5);
  const fill = 1 + ((Math.random() * 2) | 0); // fill 1 or 2 lanes
  return lanes.slice(0, fill);
}
function spawnRow(z) {
  const lanes = [0, 1, 2].sort(() => Math.random() - 0.5);
  const fill = Math.random() < 0.7 ? 2 : 1;             // 1 or 2 lanes blocked, one always free
  const blocked = lanes.slice(0, fill);
  const useTrains = Math.random() < 0.8;
  const oncomingChance = z < -150 ? 0.3 : 0;
  for (const lane of blocked) {
    const x = LANE_X[lane];
    if (useTrains) {
      const t = trainPool.find(o => !o.g.visible);
      if (t) {
        t.g.visible = true;
        t.g.position.set(x, 0, z - t.len / 2);
        t.lane = lane;
        t.speed = Math.random() < oncomingChance ? (10 + Math.random() * 10) : 0; // 0 = parked, else oncoming (+z)
        // a second car coupled behind, like the original's long rakes
        if (Math.random() < 0.6) {
          const t2 = trainPool.find(o => !o.g.visible)
          if (t2) { t2.g.visible = true; t2.g.position.set(x, 0, z - t.len * 1.5); t2.lane = lane; t2.speed = t.speed }
        }
      }
    } else {
      const b = barrierPool.find(o => !o.g.visible);
      if (b) {
        b.g.visible = true;
        b.g.position.set(x, 0, z);
        b.lane = lane;
      }
    }
  }
  // coins in the free lane(s)
  const free = [0, 1, 2].filter(l => !blocked.includes(l));
  for (const lane of free) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const c = coinPool.find(o => !o.g.visible);
      if (c) {
        c.g.visible = true;
        c.g.position.set(LANE_X[lane], 0.9, z + i * 1.6 - 4);
        c.lane = lane;
        c.taken = false;
      }
    }
  }
}

// ------------------------------------------------------------------
// Game state
// ------------------------------------------------------------------
const state = {
  mode: 'start', // start | playing | paused | over
  speed: 16,
  baseSpeed: 16,
  maxSpeed: 42,
  dist: 0,
  score: 0,
  coins: 0,      // coins collected this run
  wallet: 0,     // persistent bank (spent in the shop)
  best: 0,
  hasHoverboard: false,  // arms one crash-save; re-buy to re-arm
  hasJetpack: false,     // permanent: Up = fly
  flying: false,
  flyT: 0,
  shield: 0,     // hoverboard crash-saves left this run
  lane: 1, // 0 left, 1 mid, 2 right
  laneX: 0,
  y: 0,
  vy: 0,
  onGround: true,
  rolling: false,
  rollT: 0,
  runT: 0,
  shake: 0,
};
try {
  state.best = parseInt(localStorage.getItem('sr_best') || '0', 10) || 0;
  state.wallet = parseInt(localStorage.getItem('sr_wallet') || '0', 10) || 0;
  state.hasHoverboard = localStorage.getItem('sr_hover') === '1';
  state.hasJetpack = localStorage.getItem('sr_jet') === '1';
} catch (e) {}
function saveProgress() {
  try {
    localStorage.setItem('sr_best', String(state.best));
    localStorage.setItem('sr_wallet', String(state.wallet));
    localStorage.setItem('sr_hover', state.hasHoverboard ? '1' : '0');
    localStorage.setItem('sr_jet', state.hasJetpack ? '1' : '0');
  } catch (e) {}
}

// ------------------------------------------------------------------
// Audio — the original .ogg effects through WebAudio; a synth blip only as a fallback.
// ------------------------------------------------------------------
let actx = null;
let soundOn = true;
function sound(name, opts = {}, fallback = null) {
  if (!soundOn) return;
  if (hasSound(name)) sfx(name, opts);
  else if (fallback) blip(...fallback);
}
function blip(freq, dur, type = 'square', vol = 0.14) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g);
    g.connect(actx.destination);
    const t = actx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t);
    o.stop(t + dur);
  } catch (e) {}
}

// ------------------------------------------------------------------
// Input
// ------------------------------------------------------------------
function changeLane(dir) {
  if (state.mode !== 'playing') return;
  const next = Math.max(0, Math.min(2, state.lane + dir));
  if (next === state.lane) return;
  state.lane = next;
  animDodgeT = 0.45;                // the real dodge clip plays once per lane change
  animDodgeDir = dir;
  sound('dodge', { volume: 0.7 }, [dir > 0 ? 420 : 360, 0.05, 'square', 0.06]);
}
function doJump() {
  if (state.mode !== 'playing') return;
  if (state.flying) return;
  if (state.rolling) return;
  if (!state.onGround) return;
  if (state.hasJetpack) {
    state.flyT = 1.6; // hold flight
    sound('jetpackStart', { volume: 0.8 }, [520, 0.12, 'square', 0.1]);
  } else {
    state.vy = 15;
    state.onGround = false;
    sound('jump', { volume: 0.8 }, [660, 0.09, 'square', 0.1]);
  }
}
function doRoll() {
  if (state.mode !== 'playing') return;
  if (state.rolling) return;
  state.rolling = true;
  state.rollT = 0;
  if (!state.onGround) state.vy = Math.min(state.vy, -16); // slam
  sound('roll', { volume: 0.8 }, [240, 0.1, 'sawtooth', 0.1]);
}

window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (state.mode === 'start') { if (k === ' ' || k === 'Enter' || k === 'ArrowUp' || k === 'w' || k === 'W') startGame(); return; }
  if (state.mode === 'over') { if (k.length === 1 || k === 'Enter' || k.startsWith('Arrow')) startGame(); return; }
  if (state.mode === 'paused') { if (k === ' ' || k === 'Enter' || k === 'p') resume(); return; }
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') changeLane(-1);
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') changeLane(1);
  else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') doJump();
  else if (k === 'ArrowDown' || k === 's' || k === 'S') doRoll();
  else if (k === 'p' || k === 'P' || k === 'Escape') pause();
});

// swipe
let touchX = 0, touchY = 0, touchT = 0;
window.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  touchX = t.clientX; touchY = t.clientY; touchT = Date.now();
}, { passive: true });
window.addEventListener('touchend', (e) => {
  const t = e.changedTouches[0];
  const dx = t.clientX - touchX, dy = t.clientY - touchY;
  const adx = Math.abs(dx), ady = Math.abs(dy);
  if (state.mode === 'start') { startGame(); return; }
  if (state.mode === 'over') { startGame(); return; }
  if (state.mode !== 'playing') return;
  if (adx < 24 && ady < 24) { // tap
    doJump(); return;
  }
  if (adx > ady) { changeLane(dx > 0 ? 1 : -1); }
  else { dy < 0 ? doJump() : doRoll(); }
});

// click also starts
canvas.addEventListener('click', () => {
  if (state.mode === 'start') startGame();
});

// ------------------------------------------------------------------
// UI wiring
// ------------------------------------------------------------------
const el = {
  hud: document.getElementById('hud'),
  score: document.getElementById('score'),
  coins: document.getElementById('coins'),
  coinCount: document.getElementById('coin-count'),
  start: document.getElementById('start'),
  panel: document.getElementById('panel'),
  panelTitle: document.getElementById('panel-title'),
  panelBody: document.getElementById('panel-body'),
  pause: document.getElementById('pause'),
  over: document.getElementById('over'),
  finalScore: document.getElementById('final-score'),
  finalCoins: document.getElementById('final-coins'),
  best: document.getElementById('best'),
  newTop: document.getElementById('new-top'),
  sound: document.getElementById('btn-sound'),
};
function show(e, v) { e.classList.toggle('hidden', !v); }

el.sound.addEventListener('click', () => {
  soundOn = !soundOn;
  el.sound.classList.toggle('on', soundOn);
  setMuted(!soundOn);
  if (soundOn) { sound('guiTap', { volume: 0.7 }, [520, 0.08, 'sine', 0.1]); if (state.mode === 'playing') startMusic(); }
});
document.getElementById('btn-pause').addEventListener('click', pause);
document.getElementById('btn-settings').addEventListener('click', () => openPanel('me'));
document.getElementById('resume').addEventListener('click', resume);
document.getElementById('restart-pause').addEventListener('click', () => { closePause(); startGame(); });
document.getElementById('restart').addEventListener('click', startGame);
document.getElementById('panel-close').addEventListener('click', closePanel);

const SHOP_ITEMS = [
  { id: 'hover', sprite: 'icon-item-hoverboard.png', name: 'Hoverboard', sub: 'absorbs one crash per run', cost: 150 },
  { id: 'jet',   sprite: 'icon-item-jetpack.png',    name: 'Jetpack',    sub: 'hold &#8593; to fly over trains', cost: 300 },
];
function openPanel(kind) {
  if (kind === 'toprun') {
    el.panelTitle.textContent = 'TOP RUN';
    el.panelBody.innerHTML =
      `<div class="me-item"><div class="me-avatar" data-sprite="front-icon-top-run.png" data-scale="0.2"></div><div>
        <div class="me-name">Your best</div>
        <div class="me-sub">${Math.round(state.best)} points &middot; Bank ${state.wallet} coins</div></div></div>`;
  } else if (kind === 'me') {
    el.panelTitle.textContent = 'ME';
    el.panelBody.innerHTML =
      `<div class="me-item"><div class="me-avatar" data-sprite="front-icon-me.png" data-scale="0.24"></div><div>
        <div class="me-name">Runner</div>
        <div class="me-sub">Bank ${state.wallet} coins${state.hasHoverboard ? ' &middot; Hoverboard' : ''}${state.hasJetpack ? ' &middot; Jetpack' : ''}</div></div></div>`;
  } else {
    el.panelTitle.textContent = 'SHOP';
    const rows = SHOP_ITEMS.map(it => {
      const owned = it.id === 'hover' ? state.hasHoverboard : state.hasJetpack;
      const afford = state.wallet >= it.cost;
      const label = owned ? 'OWNED' : (afford ? it.cost : it.cost);
      const cls = owned ? 'shop-buy owned' : (afford ? 'shop-buy' : 'shop-buy poor');
      return `<div class="shop-row"><span class="shop-ico" data-sprite="${it.sprite}" data-scale="0.8"></span><div>${it.name}<div class="me-sub">${it.sub}</div></div><button class="${cls}" data-buy="${it.id}">${label}</button></div>`;
    }).join('');
    el.panelBody.innerHTML =
      `<div class="me-sub" style="margin-bottom:10px">Bank: <b style="color:var(--yellow)">${state.wallet}</b> coins &mdash; you earn them by collecting coins while running.</div>${rows}`;
    el.panelBody.querySelectorAll('[data-buy]').forEach(btn =>
      btn.addEventListener('click', () => buyItem(btn.dataset.buy)));
  }
  el.panelBody.querySelectorAll('[data-sprite]').forEach(n => sprite(n, n.dataset.sprite, +n.dataset.scale || 1));
  show(el.panel, true);
  refreshPanels();
}
function buyItem(id) {
  const it = SHOP_ITEMS.find(i => i.id === id);
  const owned = id === 'hover' ? state.hasHoverboard : state.hasJetpack;
  if (owned || state.wallet < it.cost) { sound('guiTap', { rate: 0.6, volume: 0.7 }, [180, 0.12, 'square', 0.1]); return; }
  state.wallet -= it.cost;
  if (id === 'hover') state.hasHoverboard = true;
  else state.hasJetpack = true;
  saveProgress();
  sound('unlock', { volume: 0.8 }, [760, 0.1, 'sine', 0.14]);
  openPanel('shop'); // refresh the panel
}
function closePanel() { show(el.panel, false); }
document.querySelectorAll('.chip').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); openPanel(b.dataset.panel); }));

function pause() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  show(el.pause, true);
  refreshPanels();
}
function resume() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing';
  startMusic();
  sound('guardStart', { volume: 0.5 });
  closePause();
}
function closePause() { show(el.pause, false); }

function startGame() {
  // reset world
  trainPool.forEach(t => t.g.visible = false);
  barrierPool.forEach(b => b.g.visible = false);
  coinPool.forEach(c => c.g.visible = false);
  state.mode = 'playing';
  state.speed = state.baseSpeed;
  state.dist = 0;
  state.score = 0;
  state.coins = 0;
  state.lane = 1;
  state.laneX = 0;
  animDodgeT = 0;
  state.y = 0;
  state.vy = 0;
  state.onGround = true;
  state.rolling = false;
  state.flying = false;
  state.flyT = 0;
  state.shield = state.hasHoverboard ? 1 : 0; // one crash-save per run while the board is bought
  invulnT = 0;
  state.shake = 0;
  nextSpawnZ = -60;
  show(el.start, false);
  show(el.over, false);
  closePause();
  closePanel();
  show(el.hud, true);
  el.best.textContent = state.best;
}

// A crash: if a hoverboard shield is armed, burn it and keep running (brief invulnerability);
// otherwise end the run.
let invulnT = 0;
function crash() {
  const s = state;
  if (s.shield > 0) {
    s.shield--;
    invulnT = 1.2; // brief grace so we don't re-crash into the same obstacle
    s.flying = false; s.flyT = 0;
    s.y = 0; s.vy = 0; s.onGround = true; s.rolling = false;
    sound('hoverboardCrash', { volume: 0.9 }, [120, 0.3, 'sawtooth', 0.16]);
    s.shake = 0.6;
    return;
  }
  gameOver();
}

function gameOver() {
  const s = state;
  s.mode = 'over';
  s.shake = 1;
  stopMusic();
  sound('death', { volume: 0.9 }, [180, 0.5, 'sawtooth', 0.18]);
  sound('deathHitcam', { volume: 0.5 });
  s.wallet += Math.round(s.coins); // bank this run's coins
  const newTop = Math.round(s.score) > s.best;
  if (newTop) s.best = Math.round(s.score); // keep the stored top run a whole number
  saveProgress();
  el.finalScore.textContent = Math.round(s.score);
  el.finalCoins.textContent = s.coins;
  el.best.textContent = s.best;
  show(el.newTop, newTop);
  show(el.hud, false);
  hoverboard.visible = false;
  jetpack.visible = false;
  show(el.over, true);
  refreshPanels();
}

// ------------------------------------------------------------------
// Collision + pickup
// ------------------------------------------------------------------
function playerBox() {
  const px = state.laneX;
  const py = state.y;
  const h = state.rolling ? 0.7 : 1.5; // roll = low
  return { x: px, y: py + h / 2, h, w: 0.6 };
}

// ------------------------------------------------------------------
// Update loop
// ------------------------------------------------------------------
const clock = new THREE.Clock();
let camBase = { x: 0, y: 10.2, z: 27.0 };

function update(dt) {
  const s = state;
  // scroll world
  const scroll = s.speed * dt;

  // idle sway on start/over screens
  if (s.mode !== 'playing') {
    runner.position.y = Math.sin(performance.now() / 300) * 0.05;
    updateCamera(dt, s);
    return;
  }

  // walls + roof + city recycle
  for (const e of envChunks) {
    e.position.z += scroll / UNIT;                 // world scroll -> pack units
    if (e.position.z > 2 * ENV_LEN) {
      e.position.z -= envChunks.length * ENV_LEN;
      fillEnvChunk(e);
    }
  }

  // runner lateral lerp to target lane
  const targetX = LANE_X[s.lane];
  s.laneX += (targetX - s.laneX) * Math.min(1, dt * 12);
  runner.position.x = s.laneX;

  // vertical (jump / fall / fly)
  if (s.flyT > 0) {
    s.flyT -= dt;
    s.flying = true;
    s.y += (5.0 - s.y) * Math.min(1, dt * 8); // rise to and hold at fly height
    s.vy = 0; s.onGround = false;
    if (s.flyT <= 0) { s.flying = false; s.vy = 0; }
  } else if (!s.onGround) {
    s.flying = false;
    s.vy -= 32 * dt;
    s.y += s.vy * dt;
    if (s.y <= 0) { s.y = 0; s.vy = 0; s.onGround = true; }
  }
  runner.position.y = s.y;

  // jetpack flame
  jetpack.visible = s.flying;
  if (s.flying && jetFlame) {
    jetFlame.scale.y = 0.8 + Math.random() * 0.7;
    jetFlame.position.y = -0.25 + Math.random() * 0.06;
  }
  // hoverboard armed → visible and bobbing
  hoverboard.visible = s.shield > 0;
  if (s.shield > 0) hoverboard.position.y = 0.05 + Math.sin(performance.now() / 120) * 0.03;
  // roll timer — the roll itself is the real animation clip
  if (s.rolling) {
    s.rollT += dt;
    if (s.rollT > 0.6) s.rolling = false;
  }
  runner.rotation.z = (targetX - s.laneX) * 0.05; // lean into lane change

  // speed ramp + score
  s.speed = Math.min(s.maxSpeed, s.baseSpeed + s.dist * 0.006);
  s.dist += scroll;
  s.score = s.dist + s.coins * 25;

  // brief invulnerability after a shield crash
  if (invulnT > 0) invulnT -= dt;
  const invuln = invulnT > 0;

  // spawn rows ahead
  // opening rakes: parked trains in both side lanes, centre lane free
  for (const lane of [0, 2]) {
    for (let k = 0; k < 6; k++) {
      const t = trainPool.find(o => !o.g.visible)
      if (t) { t.g.visible = true; t.g.position.set(LANE_X[lane], 0, 26 - t.len / 2 - k * t.len); t.lane = lane; t.speed = 0 }
    }
  }
  while (nextSpawnZ > -120) {
    spawnRow(nextSpawnZ);
    nextSpawnZ -= 14 + Math.random() * 8;
  }

  // trains
  for (const t of trainPool) {
    if (!t.g.visible) continue;
    t.g.position.z += scroll + (t.speed || 0) * dt; // world scroll + oncoming extra
    if (t.g.position.z > 24) { t.g.visible = false; continue; }
    if (invuln) continue; // post-shield grace
    const trainX = t.g.position.x;
    const tz = t.g.position.z;
    const halfLen = t.len / 2 - 1;
    if (Math.abs(s.laneX - trainX) < 2.1 && tz - halfLen < 2.6 && tz + halfLen > 1.4) {
      if (s.y < 2.6) { crash(); if (state.mode !== 'playing') return; }
    }
  }

  // barriers
  for (const b of barrierPool) {
    if (!b.g.visible) continue;
    b.g.position.z += scroll;
    if (b.g.position.z > 24) { b.g.visible = false; continue; }
    if (invuln) continue; // post-shield grace
    const bx = b.g.position.x;
    const bz = b.g.position.z;
    if (Math.abs(s.laneX - bx) < 1.3 && Math.abs(bz - 2) < 0.9) {
      if (b.kind === 'low') {
        if (s.y < 2.6 && !s.flying) { crash(); if (state.mode !== 'playing') return; } // must clear the 2.7-unit barrier
      } else {
        if (!s.rolling && !s.flying) { crash(); if (state.mode !== 'playing') return; } // must roll / fly
      }
    }
  }

  // coins
  for (const c of coinPool) {
    if (!c.g.visible) continue;
    c.g.position.z += scroll;
    if (c.g.position.z > 24) { c.g.visible = false; continue; }
    c.g.rotation.y += dt * 6;
    const cx = c.g.position.x, cz = c.g.position.z;
    if (Math.abs(s.laneX - cx) < 1.2 && Math.abs(cz - 2) < 1.0 && s.y < 2.4) {
      c.g.visible = false;
      c.taken = true;
      s.coins++;
      sound('coin', { volume: 0.5, rate: 1 + ((s.coins % 8) * 0.02) }, [880 + (s.coins * 8) % 600, 0.06, 'sine', 0.12]);
    }
  }

  // UI
  el.score.textContent = String(Math.round(s.score)).padStart(6, '0');
  el.coinCount.textContent = s.coins;

  updateCamera(dt, s);
}

function updateCamera(dt, s) {
  // camera shake on death
  if (s.shake > 0) {
    s.shake -= dt * 2;
    camera.position.x = camBase.x + (Math.random() - 0.5) * s.shake * 0.6;
    camera.position.y = camBase.y + (Math.random() - 0.5) * s.shake * 0.4;
  } else {
    camera.position.x = camBase.x + s.laneX * 0.7;
    camera.position.y = camBase.y + s.y * 0.25;
  }
  camera.lookAt(s.laneX * 0.7, -1.5, -40);
}

// ------------------------------------------------------------------
// Animation — the real clips from the game's movement pack.
// ------------------------------------------------------------------
let animLandT = 0;
let animDodgeT = 0;             // counts down while the dodge clip owns the pose
let animDodgeDir = 1;
let lastFootstep = -1;
function updateAnimation(dt) {
  const s = state;
  if (s.mode === 'start') { character.play('run', { rate: 0 }); return; }
  if (s.mode === 'over') { character.play('death_bounce', { loop: false, fade: 0.05 }); return; }
  if (s.mode !== 'playing') return;
  if (s.flying) { character.play('h_run', { rate: 1.2 }); return; }
  if (s.rolling) { character.play('roll', { loop: false, rate: 1.5 }); return; }
  if (animDodgeT > 0 && s.onGround) {
    animDodgeT -= dt;
    character.play(animDodgeDir > 0 ? 'dodgeRight' : 'dodgeLeft', { loop: false, fade: 0.05 });
    return;
  }
  if (!s.onGround) {
    character.play(s.vy > 2 ? 'jump' : 'hangtime', { loop: false, fade: 0.08 });
    animLandT = 0.16;
    return;
  }
  if (animLandT > 0) {
    animLandT -= dt;
    character.play('landing', { loop: false, fade: 0.06 });
    return;
  }
  character.play('run', { rate: Math.min(1.8, 0.85 + s.speed * 0.022) });
  // footsteps: one per half cycle of the real run clip
  const act = character.actions.run;
  if (act && act.isRunning()) {
    const step = Math.floor((act.time / act.getClip().duration) * 2);
    if (step !== lastFootstep) { lastFootstep = step; sound(step ? 'footL' : 'footR', { volume: 0.45 }); }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  updateAnimation(dt);
  character.mixer.update(dt);
  character.normalizeBones();
  scene.updateMatrixWorld();          // bones' world matrices must be current before skinning
  assets.character.updateSkins();     // CPU skinning of the real character
  renderer.render(scene, camera);
}

// resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();

// debug handle for automated checks
window.__game = {
  renderer, character, assets, scene, camera, state, runner, THREE, startGame, audio: { hasSound, startMusic, stopMusic, setMuted }, trainPool, barrierPool, coinPool, envChunks, LANE_X };
