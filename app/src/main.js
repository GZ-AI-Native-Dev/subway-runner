import * as THREE from 'three';
import { loadAssets, makeCharacter, model, place, SCALE } from './assets.js';
import { loadPK, buildClips } from './pk.js';
import { preloadAudio, play as sfx, startMusic, stopMusic, setMuted, hasSound } from './audio.js';
import { loadUiAtlas, sprite, stretch, icon, hasFrame } from './ui.js';
import { FlowMachine } from './flow.js';
import { createSaveMe3D } from './saveme3d.js';
import { createHighscore3D } from './highscore3d.js';
import { createTitle3D } from './title3d.js';
import { createLevel, LEVEL_INFO } from './level.js';
import clipTable from './clips.json';

// The real game assets (character, animation, trains, barriers, props) are loaded before
// anything is built.
const [assets] = await Promise.all([loadAssets(), preloadAudio(), loadUiAtlas()]);

// ------------------------------------------------------------------
// Canvas + renderer
// ------------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// A lost context (mobile tab eviction, GPU reset) leaves a black canvas while the loop keeps
// advancing the run: pause instead, and repaint when the context comes back.
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (flow.state === 'play' && state.mode === 'playing') goto('pause'); });
canvas.addEventListener('webglcontextrestored', () => { pauseDirty = true; });
// Save me! shows the guard and his dog on their own backdrop instead of the dimmed game world.
// High Score splash is its own scene (radial colour bands + speed lines + a big 3/4 view Jake,
// measured off refs/orig/14-highscore-splash.jpg). The title screen is its own little scene too
// (title3d.js — Jake spray-painting a graffiti wall, the "LAS VEGAS" tag), rendered instead of the
// game world while the title overlay is up.
//
// None of the three is built at boot: buildPK is synchronous CPU and used to top out the first
// frame (bootprof: ~528ms all in these). Instead each is created lazily the first time its state
// is entered, scheduled onto the browser's idle time so the boot frame renders the dimmed world
// immediately and the 3D scene fades in as soon as it is ready. Until then the existing render
// branches (guarded by `!!x3D`) keep drawing the placeholder.
let saveMe3D = null;
let highscore3D = null;
let title3D = null;
let saveMe3DPromise = null;
let highscore3DPromise = null;
let title3DPromise = null;
const titleWordmark = () => document.querySelector('#fl-title .title-wordmark');
// The original keeps the title backdrop (the graffiti wall) behind the menu panels that are
// opened from the title, so those screens render the title scene instead of the game world.
const TITLE_BG_STATES = new Set(['me', 'toprun', 'settings', 'shop']);
function showTitle3D(on) {
  const wm = titleWordmark();
  if (wm) wm.style.display = on ? 'none' : '';
  setSceneBlur(!on);
}
function ensureTitle3D() {
  if (!title3DPromise) title3DPromise = createTitle3D({ assets, renderer }).then((t) => { title3D = t; t.resize(window.innerWidth, window.innerHeight); return t; }).catch((e) => { console.warn('[title3d] unavailable', e); return null; });
  return title3DPromise;
}
function ensureHighscore3D() {
  if (!highscore3DPromise) highscore3DPromise = createHighscore3D({ assets, renderer }).then((h) => { highscore3D = h; h.resize(window.innerWidth, window.innerHeight); return h; }).catch((e) => { console.warn('[highscore3d] unavailable', e); return null; });
  return highscore3DPromise;
}
function ensureSaveMe3D() {
  if (!saveMe3DPromise) saveMe3DPromise = createSaveMe3D({ renderer, world: true }).catch((e) => { console.warn('[saveme3d] unavailable', e); return null; });
  return saveMe3DPromise;
}
// Retina panels get the full 2x buffer; adaptResolution() below steps it back down when the GPU
// cannot hold the frame budget at that size (integrated GPUs, 4K screens).
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
// Nothing casts a real shadow (the runner's and the bag's shadows are painted quads), so the
// shadow pass would only cost a depth render per frame.
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// A paused frame is static (no scrolling, no animation), so it is drawn once and then left alone
// until something asks for a redraw (entering pause, resizing).
let pauseDirty = true;

// ------------------------------------------------------------------
// Scene, sky, fog, camera
// ------------------------------------------------------------------
const scene = new THREE.Scene();
// animate() calls scene.updateMatrixWorld() itself before skinning, so let the renderer skip its
// own traversal instead of walking the whole graph twice per frame.
scene.matrixWorldAutoUpdate = false;
const NIGHT = 0x2e2460;
// The original keeps a dark sky but lets the far end of the street fade into a bright periwinkle
// haze, so the distant skyline reads as a light silhouette against the dark sky.
const HAZE = 0x6361ca;
scene.background = new THREE.Color(NIGHT);
const NIGHT_BG = scene.background;
scene.fog = new THREE.Fog(HAZE, 110, 420);

// High-score splash backdrop — a diagonal red-orange → yellow → green gradient baked
// to a canvas texture. It becomes scene.background for the whole splash (the DOM overlay
// sits over the canvas and can't paint a gradient behind it); the env is hidden so the
// gradient fills the screen and the 3D character runs in front of it.
function makeHsGradient() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#ff5a00');
  grad.addColorStop(0.22, '#ff9d00');
  grad.addColorStop(0.48, '#ffd21a');
  grad.addColorStop(0.74, '#a8e020');
  grad.addColorStop(1, '#2fd14a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const HS_TEX = makeHsGradient();

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 400);
const CAM_LOOK_Y = -2.4;   // the original tilts the chase camera further down than a plain look-at
camera.position.set(0, 7.7, 15.3);
camera.lookAt(0, CAM_LOOK_Y, -30);

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7aaa, 1.45));
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
sun.position.set(20, 120, 90);
scene.add(sun);
scene.add(new THREE.AmbientLight(0xffffff, 0.75));

// ------------------------------------------------------------------
// World scale
// ------------------------------------------------------------------
const LANE_X = [-4.3, 0, 4.3];
const UNIT = LANE_X[2] / 20;

// ------------------------------------------------------------------
// Real environment (Las Vegas bundle)
// ------------------------------------------------------------------
const envGroup = new THREE.Group();
envGroup.scale.setScalar(UNIT);
scene.add(envGroup);
{
  // Ballast under the rails. Measured against a real run of the original, the ground between the
  // rails lands on (110,67,122), so the plane is that purple rather than the old darker slab.
  const base = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshBasicMaterial({ color: 0x6e437a }));
  base.rotation.x = -Math.PI / 2; base.position.y = -1.3;
  envGroup.add(base);
}
const ENV_LEN = 360;
const envChunks = [];
let envBlockIndex = 0;
// The *_left filler variants carry a bundle of thick black cables across the street (the same
// dark texel is used by ~300 of their triangles, against ~4 in the *_right ones). The original
// shows only faint thin wires, so both sides use the *_right piece and the left one is mirrored.
const FILLERS_RIGHT = [['high_01_right', 'high_01_right'], ['high_02_right.001', 'high_02_right.001'], ['med_01_right', 'med_01_right'], ['high_03_right', 'high_03_right'], ['low_02_right', 'low_02_right']]
const FILLERS_LEFT = [['high_01_left.001', 'high_01_right'], ['high_02_left.001', 'high_02_right.001'], ['med_01_left.001', 'med_01_right'], ['high_03_left', 'high_03_right'], ['low_02_left', 'low_02_right']]
// The *_left pieces are the bright, colourful facades the original shows (refs/orig/05-play.jpg);
// the *_right ones are darker. The pack names them by the Unity scene's forward, so *_left sits at
// +x (screen right) and *_right at -x (screen left).
const FILLERS = new URLSearchParams(location.search).get('fillers') === 'right' ? FILLERS_RIGHT : FILLERS_LEFT
const INSET = 6
const CHUNK_TYPES = {
  city: (g, k) => {
    for (let b = 0; b < 2; b++) {
      const z0 = -180 - b * 180
      const [ln, rn] = FILLERS[(k * 2 + b) % FILLERS.length]
      // mirror only when the same node is used on both sides (the *_right piece has to be flipped)
      g.add(place(assets.env, ln, { x: ln === rn ? -INSET : INSET, z: z0, mirror: ln === rn }))
      g.add(place(assets.env, rn, { x: INSET, z: z0 }))
      // the lamps stand on the platform outside the rails, as in the original (the pack puts the
      // node at x = 11.57 pack units, i.e. 2.5 world units, which is in the middle of the track)
      for (const side of [1, -1]) for (const dz of [45, 135]) g.add(place(assets.env, 'Street_LampPost', { x: side > 0 ? 24 : -24, z: z0 + dz, mirror: side < 0 }))
    }
  },
  gates: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.env, 'gates_sides.001', { z: -360 })) },
  tube: (g) => {
    g.add(place(assets.env, 'tube_start', { z: -11 }))
    g.add(place(assets.env, 'tube_mid.001', { z: -180 }))
    g.add(place(assets.env, 'tube_mid.001', { z: -360 }))
    g.add(place(assets.env, 'tube_end', { z: -373 }))
  },
  tube_open: (g) => {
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
  gates2: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.blockers, 'gates_base', { z: -262 })) },
  gates3: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.env, 'gates_sides.001', { z: -360 })) },
  gates4: (g, k) => { CHUNK_TYPES.city(g, k); g.add(place(assets.blockers, 'gates_base', { z: -262 })); g.add(place(assets.env, 'gates_mid.001', { z: -360 })) },
  gates_base_only: (g) => { g.add(place(assets.blockers, 'gates_base.001', { z: -360 })) },
}
// Only the street chunk renders correctly with the single theme atlas: gates_sides / epic_* /
// station / pillars are large surfaces whose UVs span the whole sheet, so they come out as
// stretched yellow walls or a pink plaza. They stay in CHUNK_TYPES (force one with ?bt=) but the
// run itself stays on the street, which is what the original shows for most of a run.
const CHUNK_SEQUENCE = ['city']
const forcedChunkType = new URLSearchParams(location.search).get('bt')

function fillEnvChunk(g) {
  for (const ch of [...g.children]) g.remove(ch)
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

// Pose packs share the avatar's 26-joint rig, so their clips drive the same bones. Build the
// idle (paint/popup) and catch (caught) clips and register them on the character's mixer.
async function poseActions(pkFile, tableKey) {
  const pk = await loadPK('./game/' + pkFile);
  // Built the same way as the working movement clips: frameFix is off by default (null).
  const clips = buildClips(pk, character.built.root, { fps: clipTable[tableKey].fps, clips: clipTable[tableKey].clips, frameFix: null });
  for (const [n, c] of Object.entries(clips)) character.actions[n] = character.mixer.clipAction(c);
}
await poseActions('idle.pk', 'props-start');     // paintIdle / popupIdle
await poseActions('catch.pk', 'catch');           // Avatar_Caught_Shoulder

// Hoverboard — the real board model, parked under the runner's feet while armed.
const hoverboard = new THREE.Group();
{
  const b = model(assets.board, 'board_default_base', 0.12);
  b.name = 'board';
  hoverboard.add(b);
}
hoverboard.position.set(0, 0.02, 0);
hoverboard.visible = false;
runner.add(hoverboard);

// Jetpack — the real powerups_jetpack body with a flame cone under it.
const jetpack = new THREE.Group();
{
  const body = model(assets.props, 'powerups_jetpack', 0.1);
  body.traverse(o => { if (o.isMesh && /_1$/.test(o.name)) o.visible = false });
  body.name = 'jetBody';
  jetpack.add(body);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xffd21a }));
  flame.rotation.x = Math.PI;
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
scene.add(character.rig);

// ------------------------------------------------------------------
// Obstacles: trains and barriers.
// ------------------------------------------------------------------
const TRAIN_LEN = 56.6 * SCALE.train;
const trainPool = [];
const barrierPool = [];
const coinPool = [];
// The original shows the full-detail wagons (dark purple body, big yellow windows with pink
// frames, sampled from the theme trains-tex atlas); the *_low meshes are the low-end LOD and
// come out lavender with small red-framed windows.
const TRAIN_KINDS = ['train_standard', 'train_cargo', 'train_sub', 'train_standardWagon', 'train_subwagon'];

function makeTrain(modelName) {
  const g = new THREE.Group();
  // The pack's cab end sits at -z (train_sub's big yellow cab window is 26 triangles at z=-26 with
  // a -z normal), so the cars have to be turned round for the player to see the cab the way the
  // original shows it (refs/orig/05-play.jpg). model() already centres the car on the origin, so
  // rotating a holder around it keeps the placement.
  const car = new THREE.Group();
  const name = modelName || TRAIN_KINDS[(Math.random() * TRAIN_KINDS.length) | 0];
  car.add(model(assets.trains, name, SCALE.train));
  car.rotation.y = Math.PI;
  g.add(car);
  g.visible = false;
  scene.add(g);
  return { g, car, model: name, speed: 0, len: TRAIN_LEN, colLen: TRAIN_LEN, type: 'train', lane: 0, moving: false, travelLeft: 0 };
}
function takeTrain(modelName) {
  let t = trainPool.find(o => !o.g.visible && o.model === modelName);
  if (!t) {
    t = trainPool.find(o => !o.g.visible);
    if (!t) { t = makeTrain(modelName); trainPool.push(t); }
    else if (t.model !== modelName) { t.car.clear(); t.car.add(model(assets.trains, modelName, SCALE.train)); t.model = modelName; }
  }
  return t;
}
// Jump clearance needed for each barrier kind (world units). blocker_roll is rolled under instead.
const BLOCKER_HOP = { blocker_jump: 2.2, blocker_standard: 2.7 };
function makeBarrier(name) {
  const g = new THREE.Group();
  g.add(model(assets.blockers, name, SCALE.blocker));
  g.visible = false;
  scene.add(g);
  return { g, name, type: 'barrier', lane: 0, action: name === 'blocker_roll' ? 'roll' : 'jump' };
}
function takeBarrier(name) {
  let b = barrierPool.find(o => !o.g.visible && o.name === name);
  if (!b) {
    b = barrierPool.find(o => !o.g.visible);
    if (!b) { b = makeBarrier(name); barrierPool.push(b); }
    else if (b.name !== name) { b.g.clear(); b.g.add(model(assets.blockers, name, SCALE.blocker)); b.name = name; }
  }
  b.action = name === 'blocker_roll' ? 'roll' : 'jump';
  return b;
}
function makeCoin() {
  const g = new THREE.Group();
  g.add(model(assets.props, 'currency_coin', SCALE.coin));
  g.visible = false;
  scene.add(g);
  return { g, type: 'coin', lane: 0, taken: false, moving: false, travelLeft: 0, speed: 0 };
}
const COIN_HALF = 0.28;   // model() grounds the coin, the level gives the centre height
// The ramp the level places in front of a train roof. The pack's ramp rises toward +z, the runner
// runs toward -z, so it is turned round like the cars.
function makeRamp() {
  const g = new THREE.Group();
  const car = new THREE.Group();
  car.add(model(assets.trains, 'train_ramp_low', SCALE.train));
  car.rotation.y = Math.PI;
  g.add(car);
  g.visible = false;
  scene.add(g);
  return { g, type: 'ramp', lane: 0, len: LEVEL_INFO.rampLenWorld };
}
// Pickups: every model in props.pk carries an 80-unit jet flame / arrow child (name ends in _1).
// Hide it, then re-centre and re-ground on the visible body only.
const PICKUP_MODEL = { magnet: 'powerups_coinMagnet', multiplier: 'powerups_2xMultiplier', sneakers: 'powerups_superSneakers', mysteryBox: 'mysteryBox_default', jetpack: 'powerups_jetpack', pogo: 'powerups_rocketPogo', key: 'currency_key' };
const PICKUP_SCALE = { magnet: 0.22, multiplier: 0.18, sneakers: 0.24, mysteryBox: 0.2, jetpack: 0.12, pogo: 0.16, key: 0.16 };
const PICKUP_LABEL = { magnet: 'Coin Magnet', multiplier: '2x Multiplier', sneakers: 'Super Sneakers', mysteryBox: 'Mystery Box', jetpack: 'Jetpack', pogo: 'Pogo', key: 'Key +1' };
function gearModel(name, scale) {
  const c = model(assets.props, name, scale);
  c.traverse(o => { if (o.isMesh && /_1$/.test(o.name)) o.visible = false; });
  c.updateMatrixWorld(true);
  const box = new THREE.Box3();
  c.traverse(o => { if (o.isMesh && o.visible) box.union(new THREE.Box3().setFromObject(o)); });
  if (!box.isEmpty()) {
    const ctr = box.getCenter(new THREE.Vector3());
    c.position.x -= ctr.x; c.position.y -= box.min.y; c.position.z -= ctr.z;
  }
  return c;
}
function makePickup(ptype) {
  const g = new THREE.Group();
  g.add(gearModel(PICKUP_MODEL[ptype] || PICKUP_MODEL.mysteryBox, PICKUP_SCALE[ptype] || 0.2));
  g.visible = false;
  scene.add(g);
  return { g, type: 'pickup', ptype, lane: 0, moving: false, travelLeft: 0, speed: 0 };
}
const OBSTACLE_HOP = { dumpster: 2.4, bush_1: 2.2, powerBox: 1.6 };
// The level's obstacle nodes carry the centre of a 3x3x3 collision box, so the model (whose
// origin is its base) has to be dropped by half of it or it floats above the track.
const OBSTACLE_HALF = 1.5;
function makeObstacle(name) {
  const g = new THREE.Group();
  g.add(model(assets.env, name, SCALE.scenery));
  g.visible = false;
  scene.add(g);
  return { g, name, type: 'obstacle', lane: 0 };
}
function makeDeco(name) {
  const g = new THREE.Group();
  g.add(model(assets.env, name, SCALE.scenery));
  g.visible = false;
  scene.add(g);
  return { g, name, type: 'deco' };
}
const rampPool = [];
const pickupPool = [];
const obstaclePool = [];
const decoPool = [];
for (let i = 0; i < 16; i++) trainPool.push(makeTrain());
for (let i = 0; i < 10; i++) barrierPool.push(makeBarrier(i % 2 ? 'blocker_roll' : 'blocker_jump'));
for (let i = 0; i < 40; i++) coinPool.push(makeCoin());

// ------------------------------------------------------------------
// Spawn logic: the original's 37 route chunks (level.js) instead of random rows.
// ------------------------------------------------------------------
const PLAYER_Z = 2;                      // the runner's world z; the level runs toward -z
const ROOF_Y = LEVEL_INFO.roofYWorld;    // 6.235: the walkable train roof
const FLY_Y = 8.0;                       // jetpack cruise height (just above the roofs)
const SPAWN_AHEAD = 150;                 // world units kept in front of the runner
const level = createLevel({ seed: 1 });
let levelIndex = 0;
let levelStart = 0;                      // world distance where the last spawned chunk ends
const POOLS = [trainPool, barrierPool, coinPool, rampPool, pickupPool, obstaclePool, decoPool];

function resetLevel() {
  level.reset((Math.random() * 1e9) | 0);
  levelIndex = 0; levelStart = 0;
  for (const pool of POOLS) for (const o of pool) o.g.visible = false;
}
function pumpLevel(dist) {
  while (levelStart < dist + SPAWN_AHEAD) {
    const c = level.chunkAt(levelIndex++);
    for (const it of c.items) spawnItem(c, it);
    levelStart = c.startDist + c.lengthWorld;
  }
}
// The original run opens boxed in between two parked trains whose near ends reach back past
// the camera, so both sides of the frame are filled with carriages. level.js starts at
// dist 0, so the two rows behind the runner (and the left gap up to its first train) are
// injected here. Collision still applies: stepping into either outer lane crashes, exactly
// like the original.
function spawnIntroTrains() {
  const chunk0 = { startDist: 0, lengthWorld: 0 };
  const rows = [
    [2, 'train_standardWagon', [-19.3, -6.4]],
    [0, 'train_standard', [-19.3, -6.4, 6.2, 19.1]],
  ];
  for (const [lane, model, zs] of rows) {
    for (const z of zs) spawnItem(chunk0, { kind: 'train', model, lane, x: LANE_X[lane], z, len: 12.47, moving: false });
  }
}
function spawnItem(chunk, it) {
  const z = PLAYER_Z - (chunk.startDist + it.z);   // item.z is the centre of the collision box
  switch (it.kind) {
    case 'train': {
      const t = takeTrain(it.model);
      t.g.visible = true; t.g.position.set(it.x, 0, z);
      t.lane = it.lane; t.colLen = it.len; t.moving = !!it.moving;
      t.speed = it.moving ? (it.speedWorld || 0) : 0;
      t.travelLeft = it.moving ? (it.travel || 0) : 0;
      break;
    }
    case 'blocker': {
      const b = takeBarrier(it.blocker);
      b.g.visible = true; b.g.position.set(it.x, 0, z); b.lane = it.lane; b.action = it.action;
      break;
    }
    case 'coin': {
      const c = coinPool.find(o => !o.g.visible);
      if (!c) { const n = makeCoin(); coinPool.push(n); return spawnItem(chunk, it); }
      c.g.visible = true; c.g.position.set(it.x, it.y - COIN_HALF, z); c.lane = it.lane; c.taken = false;
      c.moving = !!it.moving; c.travelLeft = it.travel || 0; c.speed = it.speedWorld || 0;
      break;
    }
    case 'ramp': {
      let r = rampPool.find(o => !o.g.visible);
      if (!r) { r = makeRamp(); rampPool.push(r); }
      r.g.visible = true; r.g.position.set(it.x, 0, z); r.lane = it.lane; r.len = it.len;
      break;
    }
    case 'pickup': {
      let p = pickupPool.find(o => !o.g.visible && o.ptype === it.type);
      if (!p) { p = makePickup(it.type); pickupPool.push(p); }
      p.g.visible = true; p.g.position.set(it.x, it.y, z); p.lane = it.lane;
      p.moving = !!it.moving; p.travelLeft = it.travel || 0; p.speed = it.speedWorld || 0;
      break;
    }
    case 'obstacle': {
      let o = obstaclePool.find(x => !x.g.visible && x.name === it.obstacle);
      if (!o) { o = makeObstacle(it.obstacle); obstaclePool.push(o); }
      o.g.visible = true; o.g.position.set(it.x, Math.max(0, (it.y || 0) - OBSTACLE_HALF), z); o.lane = it.lane;
      break;
    }
    case 'signal': {
      let d = decoPool.find(x => !x.g.visible && x.name === 'lightSignal');
      if (!d) { d = makeDeco('lightSignal'); decoPool.push(d); }
      d.g.visible = true; d.g.position.set(it.x, 0, z);
      break;
    }
    default: break;   // gates / pillar / env: decoration the current city chunk does not use
  }
}
// The walkable surface under (x, z) for a runner currently at height curY: the ground, a ramp
// (which rises toward -z, the running direction) or a train roof (only when already up there).
function surfaceAt(x, z, curY) {
  let g = 0;
  for (const t of trainPool) {
    if (!t.g.visible || Math.abs(x - t.g.position.x) > 2.1) continue;
    const hz = (t.colLen || t.len) / 2;
    const dz = z - t.g.position.z;
    if (dz > -hz && dz < hz && curY >= ROOF_Y - 0.8) g = Math.max(g, ROOF_Y);
  }
  for (const r of rampPool) {
    if (!r.g.visible || Math.abs(x - r.g.position.x) > 2.1) continue;
    const hz = r.len / 2;
    const dz = z - r.g.position.z;
    if (dz > -hz && dz < hz) {
      const h = ROOF_Y * (hz - dz) / (2 * hz);
      if (h <= curY + 0.9) g = Math.max(g, h);
    }
  }
  return g;
}
function collectPickup(ptype) {
  sound('powerup', { volume: 0.8 }, [520, 0.18, 'triangle', 0.14]);
  state.pickups = (state.pickups || 0) + 1;
  if (ptype === 'magnet') state.magnetT = 10;
  else if (ptype === 'multiplier') state.multT = 15;
  else if (ptype === 'sneakers' || ptype === 'pogo') state.sneakerT = ptype === 'pogo' ? 8 : 15;
  else if (ptype === 'jetpack') {
    state.flyT = 6; state.flying = true;
    // The climb to cruise height takes a moment; do not let a train right at the pickup kill the run.
    state.invulnT = Math.max(state.invulnT, 0.5);
    sound('jetpackStart', { volume: 0.8 }, [520, 0.12, 'square', 0.1]);
  }
  else if (ptype === 'key') { save.keys++; persist(); }
  else if (ptype === 'mysteryBox') { state.coins += 200; state.score += 5000 * ((state.multT > 0 ? 2 : 1) * (state.boostMult || 1)); }
  if (PICKUP_LABEL[ptype]) showHint(PICKUP_LABEL[ptype], 1.6);
}

// ------------------------------------------------------------------
// Persistence
// ------------------------------------------------------------------
function ls(k, v) { try { const x = localStorage.getItem(k); return x == null ? v : x; } catch (e) { return v; } }
function lsv(k, v) { try { localStorage.setItem(k, String(k === 'sr_boosts' || k === 'sr_owned' ? JSON.stringify(v) : v)); } catch (e) {} }
// Stored numbers can be hand-edited or left over from an older build: "abc" must not become NaN
// (NaN made the hoverboard unlimited and the key revive unusable).
const num = (v, d) => { const x = parseInt(v, 10); return Number.isFinite(x) && x >= 0 ? x : d; };
// Stored JSON can be corrupted (hand-edited, truncated, older build) - a bare JSON.parse there
// would throw during module init and the game would never boot.
function jparse(s, fallback, kind) { if (s == null || s === '') return fallback; try { const v = JSON.parse(s); return v != null && (kind === 'array' ? Array.isArray(v) : typeof v === 'object') ? v : fallback; } catch (e) { return fallback; } }
const save = {
  best: num(ls('sr_best', 0), 0),
  coins: num(ls('sr_coins', 0), 0),
  keys: num(ls('sr_keys', 5), 5),
  nickname: ls('sr_nick', 'Player'),
  character: ls('sr_char', 'jake'),
  boards: num(ls('sr_boards', 3), 3),
  owned: jparse(ls('sr_owned', null), ['jake'], 'array'),
  boosts: (() => { const b = { headstart: 0, multiplier: 0, scorebooster: 0, ...jparse(ls('sr_boosts', null), {}) }; for (const k of Object.keys(b)) b[k] = num(b[k], 0); return b; })(),
  wordhunt: jparse(ls('sr_wordhunt', null), ['M', 'A', 'G'], 'array'),
};
if (!save.owned.includes('jake')) save.owned.unshift('jake');
if (!save.owned.includes(save.character)) save.character = 'jake';
function persist() { lsv('sr_best', save.best); lsv('sr_coins', save.coins); lsv('sr_keys', save.keys); lsv('sr_nick', save.nickname); lsv('sr_char', save.character); lsv('sr_boards', save.boards); lsv('sr_boosts', save.boosts); lsv('sr_owned', save.owned); }
persist();

// ------------------------------------------------------------------
// Game state
// ------------------------------------------------------------------
const state = {
  mode: 'start',
  speed: 16, baseSpeed: 16, maxSpeed: 42,
  dist: 0, score: 0,
  coins: 0,
  flying: false, flyT: 0,
  shield: 0,
  hoverT: 0,          // active hoverboard time left this run
  lane: 1, laneX: 0,
  y: 0, vy: 0, onGround: true,
  rolling: false, rollT: 0,
  shake: 0,
};
// ------------------------------------------------------------------
// Mutable game state — consolidated at the top.
// Every screen is built at module load (the buildX() calls below run before any of the
// flow-state handlers are ever fired), and some of those builders read these variables.
// Keeping them declared here — above the first builder — is what makes a temporal-dead-zone
// white screen impossible no matter how the builders are later reordered or extended.
// (Two such bugs were hit before this block existed.)
// ------------------------------------------------------------------
let settingsReturn = 'title';
let savemeT = 0;
let bankedCoins = 0;
let freeRevives = 0;
let lastScore = 0, newHigh = false;
let frameDt = 0.016;        // real frame delta, written by animate() each tick
let ringFill = null;        // cached #fl-ring-fill, set lazily by the saveme updater
let crashT = 0;
let jumpBufT = 0, rollBufT = 0, coyoteT = 0;
let touchX = 0, touchY = 0;
let invulnT = 0;
let camBase = { x: 0, y: 7.7, z: 15.3 };
let animLandT = 0, animDodgeT = 0, animDodgeDir = 1, lastFootstep = -1;
let prAvg = 16.7, prFrames = 0, prHold = 0, lastRaf = 0;
let hintEl = null, hintT = 0, hoverHintShown = false;


// ------------------------------------------------------------------
// Audio
// ------------------------------------------------------------------
let actx = null;
let soundOn = ls('sr_sound', '1') !== '0';
function sound(name, opts = {}, fallback = null) {
  if (!soundOn) return;
  if (hasSound(name)) sfx(name, opts);
  else if (fallback) blip(...fallback);
}
function blip(freq, dur, type = 'square', vol = 0.14) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(); const g = actx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(actx.destination);
    const t = actx.currentTime;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur);
  } catch (e) {}
}
function toggleSound() {
  soundOn = !soundOn;
  setMuted(!soundOn);
  lsv('sr_sound', soundOn ? '1' : '0');
  const b = document.getElementById('fl-sound'); if (b) b.classList.toggle('off', !soundOn);
  const ts = document.querySelector('.title-sound'); if (ts) ts.classList.toggle('off', !soundOn);
  refreshSettings();
  if (soundOn) { sound('guiTap', { volume: 0.7 }, [520, 0.08, 'sine', 0.1]); if (flow.isState('play')) startMusic(); }
}

// ------------------------------------------------------------------
// DOM helpers for the flow UI
// ------------------------------------------------------------------
const app = document.getElementById('app');
function mk(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
function centerOverlay(id) {
  let o = document.getElementById(id);
  if (!o) { o = mk('div', 'fl-overlay hidden', app); o.id = id; }
  return o;
}
// The original's notepad is 468x596 (refs/orig/08-toprun, 15-results); style.css pins the same box.
function notepad(o) {
  o.classList.remove('hidden');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-notepad-wrap';
  // The torn-paper art is painted by CSS (.fl-notepad, style.css), not by a JS stretch() call —
  // this div is left bare so the stylesheet is the single source of truth for its pixels.
  const p = mk('div', 'fl-notepad', o);
  return p;
}
function navBtn(o, frame, iconFrame, onClick, label, w = 120, iconScale = 0.4) {
  const b = mk('button', 'fl-nav', o);
  b.style.width = w + 'px';
  stretch(b, frame, 'width');
  if (iconFrame) icon(b, iconFrame, iconScale);
  if (label) { const l = mk('span', 'fl-nav-label', b); l.textContent = label; }
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}
function bigBtn(o, label, onClick, w = 220) {
  const b = mk('button', 'fl-big', o);
  b.style.width = w + 'px';
  stretch(b, 'large-navigation-button-light-green.png', 'width');
  b.dataset.label = label;
  b.innerHTML = `<span class="fl-big-label">${label}</span>`;
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}
function keyCoinRow(parent) {
  const r = mk('div', 'fl-wallet', parent);
  icon(r, 'icon-key.png', 0.5);
  const k = mk('span', 'fl-wallet-n', r); k.id = 'fl-keys'; k.textContent = save.keys;
  icon(r, 'icon-coin.png', 0.5);
  const c = mk('span', 'fl-wallet-n', r); c.id = 'fl-coins'; c.textContent = save.coins;
  return r;
}
function refreshWallet() { const k = document.getElementById('fl-keys'); if (k) k.textContent = save.keys; const c = document.getElementById('fl-coins'); if (c) c.textContent = save.coins; }

// ------------------------------------------------------------------
// Title screen
// ------------------------------------------------------------------
function buildTitle() {
  const o = centerOverlay('fl-title');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-title';
  // top-left gear + hoverboard count
  const tl = mk('div', 'title-tl', o);
  const gear = mk('button', 'title-gear', tl);
  stretch(gear, 'btn-base.png', 'cover');
  icon(gear, 'icon-settings.png', 0.4);
  gear.addEventListener('click', (e) => { e.stopPropagation(); goto('settings'); });
  const hb = mk('button', 'title-hb', tl);
  sprite(hb, 'base-item.png', 0.857);   // 60x60 tile, as in refs/orig/01-title.jpg
  icon(hb, 'icon-item-hoverboard.png', 0.62);
  const hbN = mk('span', 'title-hb-n', hb); hbN.id = 'fl-title-hb'; hbN.textContent = save.boards;
  // top-center MyTour
  const myt = mk('div', 'title-mytour', o);
  sprite(myt, 'front-icon-mytour.png', 0.5);
  // top-right ad capsule (TV -> arrow -> mystery box) + sound
  const tr = mk('div', 'title-tr', o);
  const ad = mk('button', 'title-ad', tr);
  if (hasFrame('icon-tv.png')) { const tv = mk('span', 'ad-tv', ad); sprite(tv, 'icon-tv.png', 0.58); }
  mk('span', 'ad-arrow', ad);
  if (hasFrame('mystery-box-icon.png')) { const bx = mk('span', 'ad-box', ad); sprite(bx, 'mystery-box-icon.png', 0.28); }
  const snd = mk('button', 'title-sound', tr);
  stretch(snd, 'btn-base.png', 'cover');
  icon(snd, 'icon-sound.png', 0.4);
  snd.addEventListener('click', (e) => { e.stopPropagation(); toggleSound(); });
  // LAS VEGAS graffiti wordmark (fallback title backdrop)
  const wm = mk('div', 'title-wordmark', o);
  wm.innerHTML = `<span class="wv1">LAS</span><span class="wv2">VEGAS</span>`;
  // PRESS TO PLAY
  const press = mk('div', 'title-press', o);
  press.id = 'fl-press'; press.textContent = 'PRESS TO PLAY';
  // bottom buttons
  const bb = mk('div', 'title-bottom', o);
  const mkChip = (frame, label, onClick) => {
    const c = mk('button', 'title-chip', bb);
    // refs/orig/01-title.jpg: 185 / 100 / 150 px wide at 1280 => scale 0.74 of the 260/136/194 frames
    sprite(c, frame, 0.74);
    c.dataset.label = label;
    c.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  };
  mkChip('front-icon-top-run.png', 'TOP RUN', () => goto('toprun'));
  mkChip('front-icon-me.png', 'ME', () => goto('me'));
  mkChip('front-icon-shop.png', 'SHOP', () => goto('shop'));
  // click anywhere (not on a button) starts a run
}
buildTitle();

// ------------------------------------------------------------------
// Play HUD
// ------------------------------------------------------------------
function buildHud() {
  let o = document.getElementById('fl-hud');
  if (!o) { o = mk('div', 'fl-hud hidden', app); o.id = 'fl-hud'; }
  o.innerHTML = '';
  o.className = 'fl-hud';
  const pause = mk('button', 'hud-pause', o);
  stretch(pause, 'btn-base.png', 'cover');
  icon(pause, 'icon-pause.png', 0.4);
  pause.addEventListener('click', (e) => { e.stopPropagation(); goto('pause'); });
  const right = mk('div', 'hud-right', o);
  const row1 = mk('div', 'hud-score-row', right);
  const mult = mk('span', 'mult', row1); mult.id = 'fl-mult'; mult.textContent = 'x1';
  const sc = mk('span', 'hud-score', row1); sc.id = 'fl-score'; sc.textContent = '000000';
  const row2 = mk('div', 'hud-coin-row', right);
  icon(row2, 'icon-coin.png', 0.55);
  const cc = mk('span', 'hud-coins', row2); cc.id = 'fl-coin-count'; cc.textContent = '0';
}
buildHud();
// The HUD is refreshed every frame, so each text node is cached and only written when its value
// actually changes (the score ticks ~20x/s at speed, coins and the multiplier far less).
const hud = { score: null, coins: null, mult: null, scoreV: -1, coinsV: -1, multV: '' };
function refreshHud() {
  if (!hud.score) { hud.score = document.getElementById('fl-score'); hud.coins = document.getElementById('fl-coin-count'); hud.mult = document.getElementById('fl-mult'); }
  const sv = Math.round(state.score);
  if (sv !== hud.scoreV && hud.score) { hud.scoreV = sv; hud.score.textContent = String(sv).padStart(6, '0'); }
  if (state.coins !== hud.coinsV && hud.coins) { hud.coinsV = state.coins; hud.coins.textContent = state.coins; }
  const mv = state.multT > 0 ? 'x2' : 'x1';
  if (mv !== hud.multV && hud.mult) { hud.multV = mv; hud.mult.textContent = mv; }
}

// ------------------------------------------------------------------
// Hints
// ------------------------------------------------------------------
function showHint(text, dur) {
  if (!hintEl) { hintEl = mk('div', 'fl-hint hidden', app); hintEl.id = 'fl-hint'; }
  hintEl.textContent = text;
  hintEl.classList.remove('hidden');
  hintT = dur;
}
function clearHint() { if (hintEl) hintEl.classList.add('hidden'); hintT = 0; }

// ------------------------------------------------------------------
// Settings (returns to the previous screen)
// ------------------------------------------------------------------
function buildSettings() {
  const o = centerOverlay('fl-settings');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-settings-wrap';
  const p = mk('div', 'fl-white-panel', o);
  const close = mk('button', 'fl-close', p);
  sprite(close, 'btn-close.png', 0.4);
  close.addEventListener('click', (e) => { e.stopPropagation(); goto(settingsReturn); });
  const h = mk('div', 'fl-settings-h', p); h.textContent = 'Settings';
  const row = (frame, label, value, onValue) => {
    const r = mk('div', 'fl-set-row', p);
    const ic = mk('span', 'fl-set-ico', r);
    sprite(ic, frame, 0.55);
    const t = mk('div', 'fl-set-txt', r);
    t.innerHTML = `<div class="fl-set-lbl">${label}</div>`;
    if (value) { const v = mk('div', 'fl-set-val', t); v.id = onValue; v.textContent = value; }
  };
  row('icon-user.png', 'Nickname', save.nickname, 'fl-nick');
  const nick = document.getElementById('fl-nick');
  if (nick) {
    nick.contentEditable = true;
    const commit = () => { save.nickname = (nick.textContent.replace(/\s+/g, ' ').trim() || 'Player').slice(0, 12); nick.textContent = save.nickname; persist(); };
    nick.addEventListener('blur', commit);
    nick.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nick.blur(); } e.stopPropagation(); });
  }
  row('icon-sound.png', 'Sound', soundOn ? 'On' : 'Off', 'fl-sound');
  row('icon-info.png', 'Privacy Policy', '');
  const foot = mk('div', 'fl-settings-foot', p); foot.textContent = 'v1.0.0-local';
}
buildSettings();
function refreshSettings() { const s = document.getElementById('fl-sound'); if (s) s.textContent = soundOn ? 'On' : 'Off'; }

// ------------------------------------------------------------------
// Top run (high scores)
// ------------------------------------------------------------------
const TOP_SCORES = [
  ['Yutani', 999999], ['Spike', 890312], ['Fresh', 555555], ['Tricky', 345678], ['Lucy', 171110],
  ['Ninja', 123456], ['Brody', 65900], ['Tagbot', 15505], ['Tasha', 1000], ['King', 500],
];
function buildToprun() {
  const o = centerOverlay('fl-toprun');
  const p = notepad(o);
  const h = mk('div', 'fl-ns-h', p); h.textContent = 'High Scores';
  const list = mk('div', 'fl-scores', p);
  TOP_SCORES.forEach((e, i) => {
    const r = mk('div', 'fl-score-row', list);
    stretch(r, 'base-long.png', 'width');
    const rank = mk('span', 'fl-rank', r); rank.textContent = i + 1;
    const av = mk('span', 'fl-av', r);
    const name = mk('span', 'fl-name', r); name.textContent = e[0];
    const val = mk('span', 'fl-val', r); val.textContent = e[1];
  });
  // the player's own row, highlighted
  const me = mk('div', 'fl-score-row me', list);
  stretch(me, 'base-slice.png', 'width');
  const mr = mk('span', 'fl-rank', me); mr.textContent = '0';
  mk('span', 'fl-av', me);
  const mn = mk('span', 'fl-name', me); mn.textContent = save.nickname;
  const mv = mk('span', 'fl-val', me); mv.id = 'fl-toprun-me'; mv.textContent = '0';
  const back = mk('div', 'fl-back-wrap', p);
  navBtn(back, 'navigation-button-grey.png', 'icon-white-back.png', () => goto('title'), 'Menu', 100, 0.65);
}
buildToprun();

// ------------------------------------------------------------------
// Me (character)
// ------------------------------------------------------------------
const CHARACTERS = ['jake', 'tricky', 'lucy', 'fresh', 'spike'];
function buildMe() {
  const o = centerOverlay('fl-me');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-notepad-wrap';
  const p = mk('div', 'fl-notepad', o);
  p.style.width = '430px'; p.style.height = '550px';
  stretch(p, 'notepad-panel.png', 'cover');
  const head = mk('div', 'fl-me-head', p);
  keyCoinRow(head);
  const body = mk('div', 'fl-me-body', p);
  // the hoverboard lying on the ground at the left of the figure
  if (hasFrame('icon-item-hoverboard.png')) { const hb = mk('span', 'fl-me-hb', body); sprite(hb, 'icon-item-hoverboard.png', 0.98); }
  // "Jake" sits BEHIND the figure in the original, so it is created first (and z-indexed under)
  const name = mk('div', 'fl-me-name', body);
  name.textContent = save.character.charAt(0).toUpperCase() + save.character.slice(1);
  const preview = mk('div', 'fl-me-preview', body);
  const img = mk('img', 'fl-me-img', preview);
  img.src = './game/previews/preview-' + save.character + '.webp';
  // three 36x36 tiles: board (light blue) + two outfit swatches (navy / red)
  const sq = mk('div', 'fl-me-sq', body);
  // The icons on these three tiles are drawn by CSS masks (style.css .fl-sq .atlas-icon), not by
  // a JS icon() call — the span is left bare on purpose so the mask has a canvas to paint.
  const sq0 = mk('button', 'fl-sq', sq); mk('span', 'atlas-icon', sq0);
  const sq1 = mk('button', 'fl-sq', sq); mk('span', 'atlas-icon', sq1);
  const sq2 = mk('button', 'fl-sq', sq); mk('span', 'atlas-icon', sq2);
  const sel = mk('button', 'fl-selected', body);
  sel.dataset.label = 'SELECTED';
  sel.innerHTML = '<span class="fl-big-label">SELECTED</span>';
  const thumbs = mk('div', 'fl-me-thumbs', body);
  CHARACTERS.forEach(c => {
    const locked = !save.owned.includes(c);
    const t = mk('button', 'fl-thumb' + (c === save.character ? ' sel' : '') + (locked ? ' locked' : ''), thumbs);
    const im = mk('img', '', t); im.src = './game/previews/preview-' + c + '.webp';
    if (c === save.character) icon(t, 'icon-selected.png', 0.5);
    t.addEventListener('click', (e) => { e.stopPropagation(); if (!locked) selectChar(c); });
  });
  const tabs = mk('div', 'fl-me-tabs', p);
  const tab = (frame, label, key, scale) => {
    const b = mk('button', 'fl-me-tab' + (key === 'menu' ? ' menu' : ''), tabs);
    icon(b, frame, scale);
    const l = mk('span', 'fl-nav-label', b); l.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (key === 'menu') goto('title'); else buildMe(); });
  };
  tab('icon-white-back.png', 'Menu', 'menu', 0.65);
  tab('icon-user.png', 'Characters', 'characters', 0.72);
  tab('icon-boards.png', 'Boards', 'boards', 0.68);
  tab('icon-white-awards.png', 'Awards', 'awards', 0.64);
}
function selectChar(c) { if (!save.owned.includes(c)) return; save.character = c; persist(); buildMe(); }
buildMe();

// ------------------------------------------------------------------
// Shop
// ------------------------------------------------------------------
const SHOP_BOARDS = [{ id: 'hoverboard', name: 'Hoverboard', price: 150 }];
const SHOP_CHARS = [
  { id: 'tricky', name: 'Tricky', price: 350 }, { id: 'lucy', name: 'Lucy', price: 450 },
  { id: 'fresh', name: 'Fresh', price: 550 }, { id: 'spike', name: 'Spike', price: 650 },
];
function buildShop() {
  const o = centerOverlay('fl-shop');
  const p = notepad(o);
  const h = mk('div', 'fl-ns-h', p); h.textContent = 'SHOP';
  const sec = (title, items) => {
    const st = mk('div', 'fl-shop-sec', p); st.textContent = title;
    items.forEach(it => {
      const r = mk('div', 'fl-shop-row', p);
      stretch(r, 'base-long.png', 'width');
      const ico = mk('span', 'fl-shop-ico', r);
      if (it.board) sprite(ico, 'hoverboard-large.png', 0.5);
      else if (it.char) { const im = mk('img', '', ico); im.src = './game/previews/preview-' + it.char + '.webp'; }
      const nm = mk('span', 'fl-shop-nm', r); nm.textContent = it.name + (it.n ? ' (' + it.n + ')' : '');
      const price = mk('span', 'fl-shop-price', r); price.textContent = it.price;
      const buy = mk('button', 'fl-shop-buy' + (it.owned ? ' owned' : ''), r); buy.textContent = it.owned ? 'OWNED' : 'BUY';
      buy.addEventListener('click', (e) => { e.stopPropagation(); buyShop(it); });
    });
  };
  // Hoverboards are consumables, so the row is never "OWNED"; the coin pouches are gone because
  // there is no second currency to buy them with (they used to mint coins out of nothing).
  sec('Boards', SHOP_BOARDS.map(b => ({ ...b, board: true, owned: false })));
  sec('Characters', SHOP_CHARS.map(c => ({ ...c, char: c.id, owned: save.owned.includes(c.id) })));
  const back = mk('div', 'fl-back-wrap', p);
  navBtn(back, 'navigation-button-grey.png', 'icon-white-back.png', () => goto('title'), 'Menu', 100, 0.65);
}
function buyShop(it) {
  if (it.owned) return;
  if (save.coins < it.price) { sound('guiTap', { rate: 0.6, volume: 0.7 }, [180, 0.12, 'square', 0.1]); return; }
  save.coins -= it.price;
  if (it.board) save.boards += 1;
  if (it.char) { if (!save.owned.includes(it.char)) save.owned.push(it.char); save.character = it.char; }
  persist(); buildShop();
}
buildShop();

// ------------------------------------------------------------------
// Pause
// ------------------------------------------------------------------
function buildPause() {
  const o = centerOverlay('fl-pause');
  const p = notepad(o);
  // Word Hunt block
  const wh = mk('div', 'fl-wh', p);
  const whHead = mk('div', 'fl-wh-head', wh);
  icon(whHead, 'word-hunt-icon.png', 0.5);
  const whT = mk('span', 'fl-wh-t', whHead); whT.textContent = 'Word Hunt';
  const whSub = mk('span', 'fl-wh-sub', whHead); whSub.textContent = 'COLLECT LETTERS';
  const whTimer = mk('span', 'fl-wh-timer', whHead);
  icon(whTimer, 'timer-empty-icon.png', 0.4);
  const whTimerN = mk('span', '', whTimer); whTimerN.textContent = '13h 53m';
  const slots = mk('div', 'fl-wh-slots', wh);
  const word = 'MAGNET';
  for (let i = 0; i < 6; i++) {
    const s = mk('span', 'fl-wh-slot', slots);
    stretch(s, 'box-border-grey.png', 'cover');
    if (save.wordhunt.includes(word[i])) { s.classList.add('filled'); stretch(s, 'box-fill-blue.png', 'cover'); const ch = mk('b', '', s); ch.textContent = word[i]; }
    else { const ch = mk('b', 'empty', s); ch.textContent = word[i]; }
  }
  const my = mk('span', 'fl-wh-mystery', slots);
  icon(my, 'mystery-box-icon.png', 0.42);
  const myL = mk('span', 'fl-wh-myl', slots); myL.textContent = 'Mystery';
  // Missions block
  const mis = mk('div', 'fl-missions', p);
  const misHead = mk('div', 'fl-mis-head', mis);
  icon(misHead, 'missions-splat.png', 0.6);
  const misT = mk('span', 'fl-mis-t', misHead); misT.textContent = 'MISSIONS';
  const misSub = mk('span', 'fl-mis-sub', misHead); misSub.textContent = 'MISSION SET 1';
  icon(misHead, 'icon-star.png', 0.3);
  const mrow = (frame, text, value, done, id) => {
    const r = mk('div', 'fl-mis-row', mis);
    stretch(r, 'base-long.png', 'width');
    icon(r, frame, 0.5);
    const t = mk('span', 'fl-mis-txt', r); t.textContent = text;
    const v = mk('span', 'fl-mis-val', r); v.id = id; v.textContent = value;
    if (done) icon(r, 'mission-completed-checkmark.png', 0.5);
  };
  mrow('icon-white-collect-coins.png', 'Collect 500 Coins', state.coins + '/500', state.coins >= 500, 'fl-mis-coins');
  mrow('icon-white-high-scores.png', 'Score 1000 points in one run', Math.round(state.score) + '/1000', state.score >= 1000, 'fl-mis-score');
  mrow('icon-item-mystery-box.png', 'Pick up 2 Powerups', (state.pickups || 0) + '/2', (state.pickups || 0) >= 2, 'fl-mis-power');
  // bottom row
  const bottom = mk('div', 'fl-pause-bottom', p);
  navBtn(bottom, 'navigation-button-grey.png', 'icon-white-house.png', () => goto('title'), 'Menu', 110);
  navBtn(bottom, 'navigation-button-blu.png', 'icon-settings.png', () => { settingsReturn = 'pause'; goto('settings'); }, 'Settings', 110);
  bigBtn(bottom, 'RESUME', () => goto('play'), 190);
}
buildPause();

// ------------------------------------------------------------------
// Save me!
// ------------------------------------------------------------------
// Declared up here because buildSaveme() runs at module init and reads freeRevives.
// State timers must not assume 60 fps: on a 120 Hz display a hard-coded 1/60 step runs them
// twice as fast. animate() stores the real frame delta here.
function buildSaveme() {
  const o = centerOverlay('fl-saveme');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-dim';
  const p = mk('div', 'fl-save-panel', o);
  const ring = mk('div', 'fl-ring', p);
  sprite(ring, 'clock-base.png', 0.7);
  const fill = mk('div', 'fl-ring-fill', ring);
  stretch(fill, 'clock-fill.png', 'cover');
  fill.id = 'fl-ring-fill';
  const h = mk('div', 'fl-save-h', p); h.textContent = 'Save me!';
  const keyR = mk('div', 'fl-save-keys', p);
  icon(keyR, 'icon-key.png', 0.5);
  const kn = mk('span', '', keyR); kn.id = 'fl-save-keyn'; kn.textContent = save.keys;
  // The rewarded "Free!" revive is offered once per run; after that only keys can save the run.
  if (freeRevives < 1) {
    const free = mk('button', 'fl-save-free', p);
    free.innerHTML = '<span class="fl-save-lbl">Free!</span>';
    free.addEventListener('click', (e) => { e.stopPropagation(); if (freeRevives++ < 1) revive(); });
    // the orange TV / play badge overlaps the top edge of the green button (60x75 at 214,88)
    if (hasFrame('icon-tv.png')) { const tv = mk('span', 'fl-save-tv', p); sprite(tv, 'icon-tv.png', 0.714); }
  }
  const one = mk('button', 'fl-save-one', p);
  one.innerHTML = '<span class="fl-save-lbl">1</span>';
  icon(one, 'icon-key.png', 0.72);
  one.addEventListener('click', (e) => { e.stopPropagation(); if (save.keys > 0) { save.keys--; persist(); revive(); } });
}
buildSaveme();

// ------------------------------------------------------------------
// High score splash
// ------------------------------------------------------------------
function buildHighscore() {
  const o = centerOverlay('fl-highscore');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-highscore';
  const h = mk('div', 'hc-title', o); h.id = 'fl-hc-title'; h.textContent = 'New High Score!';
  const sc = mk('div', 'hc-score', o); sc.id = 'fl-hc-score'; sc.textContent = Math.round(lastScore);
  const cont = mk('div', 'hc-cont', o); cont.textContent = 'Press Space to continue';
  o.onclick = () => goto('results');
}
buildHighscore();

// ------------------------------------------------------------------
// Results
// ------------------------------------------------------------------
function buildResults() {
  const o = centerOverlay('fl-results');
  const p = notepad(o);
  const head = mk('div', 'fl-res-head', p);
  keyCoinRow(head);
  const left = mk('div', 'fl-res-left', p);
  const img = mk('img', 'fl-res-img', left);
  img.src = './game/previews/preview-' + save.character + '.webp';
  if (hasFrame('hoverboard-large.png')) { const hb = mk('span', 'fl-res-hb', left); sprite(hb, 'hoverboard-large.png', 0.22); }
  const score = mk('div', 'fl-res-score', p);
  icon(score, 'icon-star.png', 0.5);
  const st = mk('span', 'fl-res-st', score); st.textContent = 'Score';
  icon(score, 'icon-star.png', 0.5);
  const sb = mk('div', 'fl-res-banner', p);
  sprite(sb, 'scoreboard.png', 0.725);   // one sprite: dotted score plate + plain coin plate + shadows
  const sbv = mk('span', 'fl-res-banval', sb); sbv.id = 'fl-res-score-v'; sbv.textContent = Math.round(lastScore);
  const cb = mk('div', 'fl-res-coinban', p);
  icon(cb, 'icon-coin.png', 0.45);
  const cbv = mk('span', 'fl-res-coinval', cb); cbv.id = 'fl-res-coin-v'; cbv.textContent = state.coins;
  // the top 8 by score; the player's row is only listed (and highlighted) when it makes the cut,
  // exactly as in refs/orig/15-results.jpg where the player sits outside the top 8
  const list = mk('div', 'fl-res-scores', p);
  const entry = [save.nickname, Math.round(lastScore)];
  const rows = [...TOP_SCORES, entry].sort((a, b) => b[1] - a[1]).slice(0, 8);
  rows.forEach((r, i) => {
    const row = mk('div', 'fl-score-row' + (r === entry ? ' me' : ''), list);
    stretch(row, r === entry ? 'base-slice.png' : 'base-long.png', 'width');
    const rank = mk('span', 'fl-rank', row); rank.textContent = i + 1;
    mk('span', 'fl-av', row);
    const name = mk('span', 'fl-name', row); name.textContent = r[0];
    const val = mk('span', 'fl-val', row); val.textContent = r[1];
  });
  const bottom = mk('div', 'fl-res-bottom', p);
  navBtn(bottom, 'navigation-button-grey.png', 'icon-white-house.png', () => goto('title'), 'Menu', 100, 0.6);
  navBtn(bottom, 'navigation-button-blu.png', 'icon-white-upgrades.png', () => goto('boosts'), 'Boosts', 100, 0.65);
  bigBtn(bottom, 'PLAY', () => beginRun(), 191);
}
buildResults();

// ------------------------------------------------------------------
// Boosts
// ------------------------------------------------------------------
const BOOSTS = [
  { id: 'headstart', frame: 'boost-headstart.png', name: 'Head Start', price: 30 },
  { id: 'multiplier', frame: 'boost-multiplier.png', name: '2× Score', price: 60 },
  { id: 'scorebooster', frame: 'icon-item-scorebooster.png', name: 'Score Booster', price: 45 },
];
function buildBoosts() {
  const o = centerOverlay('fl-boosts');
  o.innerHTML = '';
  o.className = 'fl-overlay fl-boosts-wrap';
  const p = mk('div', 'fl-boosts-panel', o);
  const h = mk('div', 'fl-boosts-h', p); h.textContent = 'Boosts';
  BOOSTS.forEach(b => {
    const r = mk('div', 'fl-boost-row', p);
    stretch(r, 'base-long.png', 'width');
    icon(r, b.frame, 0.5);
    const nm = mk('span', 'fl-boost-nm', r); nm.textContent = b.name;
    const cnt = mk('span', 'fl-boost-cnt', r); cnt.textContent = 'x' + (save.boosts[b.id] || 0);
    const buy = mk('button', 'fl-boost-buy', r); buy.textContent = b.price;
    buy.addEventListener('click', (e) => { e.stopPropagation(); buyBoost(b); });
  });
  const back = mk('button', 'fl-boost-back', p);
  stretch(back, 'navigation-button-grey.png', 'width');
  icon(back, 'icon-white-back.png', 0.4);
  back.addEventListener('click', (e) => { e.stopPropagation(); goto('results'); });
}
function buyBoost(b) {
  if (save.coins < b.price) { sound('guiTap', { rate: 0.6, volume: 0.7 }, [180, 0.12, 'square', 0.1]); return; }
  save.coins -= b.price;
  save.boosts[b.id] = (save.boosts[b.id] || 0) + 1;
  persist(); buildBoosts();
}
buildBoosts();

// ------------------------------------------------------------------
// Flow state machine
// ------------------------------------------------------------------
const flow = new FlowMachine(null, 'title');

function hideAllOverlays() {
  for (const id of ['fl-title', 'fl-hud', 'fl-settings', 'fl-toprun', 'fl-me', 'fl-shop', 'fl-pause', 'fl-saveme', 'fl-highscore', 'fl-results', 'fl-boosts']) {
    const e = document.getElementById(id); if (e) e.classList.add('hidden');
  }
  clearHint();
}
function setSceneBlur(on) { canvas.style.filter = on ? 'blur(4px) brightness(.85)' : ''; }

function beginRun() {
  trainPool.forEach(t => t.g.visible = false);
  barrierPool.forEach(b => b.g.visible = false);
  coinPool.forEach(c => c.g.visible = false);
  state.speed = state.baseSpeed; state.dist = 0; state.score = 0; state.coins = 0;
  state.lane = 1; state.laneX = 0; state.y = 0; state.vy = 0; state.onGround = true; jumpBufT = 0; rollBufT = 0; coyoteT = 0;
  state.rolling = false; state.flying = false; state.flyT = 0; state.shield = 0;
  state.hoverT = 0; hoverboard.visible = false; jetpack.visible = false;
  invulnT = 0; resetLevel(); pumpLevel(0); spawnIntroTrains(); hoverHintShown = false;
  state.magnetT = 0; state.sneakerT = 0; state.multT = 0;
  state.shake = 0; animLandT = 0; animDodgeT = 0; lastFootstep = -1; state.pickups = 0;
  state.boostMult = 1; bankedCoins = 0; freeRevives = 0;
  // Bought boosts are spent here: Head Start blasts off on the jetpack, 2x Score doubles the
  // score for 20 s, Score Booster doubles it for the whole run.
  if (save.boosts.headstart > 0) { save.boosts.headstart--; state.flyT = 3; state.flying = true; }
  if (save.boosts.multiplier > 0) { save.boosts.multiplier--; state.multT = 20; }
  if (save.boosts.scorebooster > 0) { save.boosts.scorebooster--; state.boostMult = 2; }
  if (state.flyT > 0 || state.multT > 0 || state.boostMult > 1) persist();
  startMusic();
  goto('play');
  if (save.boards > 0) showHint('Press Space for Hoverboard', 3);
}
function revive() {
  // clear obstacles within ~40 units, 2 s invulnerability, keep score
  for (const t of trainPool) { if (t.g.visible && Math.abs(t.g.position.z - 2) < 40) t.g.visible = false; }
  for (const b of barrierPool) { if (b.g.visible && Math.abs(b.g.position.z - 2) < 40) b.g.visible = false; }
  for (const pool of [rampPool, obstaclePool, decoPool]) for (const o of pool) { if (o.g.visible && Math.abs(o.g.position.z - 2) < 40) o.g.visible = false; }
  invulnT = 2;
  state.y = 0; state.vy = 0; state.onGround = true; state.rolling = false; state.flying = false; jumpBufT = 0; rollBufT = 0; coyoteT = 0;
  startMusic();
  goto('play');
}
// A run can end through several doors (crash, revive, pause -> Menu). Coins and the best score are
// banked here from each of them; bankedCoins makes the calls idempotent.
function bankRun() {
  const d = Math.round(state.coins) - bankedCoins;
  if (d > 0) { save.coins += d; bankedCoins += d; }
  const sc = Math.round(state.score);
  if (state.dist > 0 && sc > save.best) save.best = sc;
  persist();
}
function doCrash() {
  stopMusic();
  sound('death', { volume: 0.9 }, [180, 0.5, 'sawtooth', 0.18]);
  sound('deathHitcam', { volume: 0.5 });
  lastScore = Math.round(state.score);
  newHigh = lastScore > save.best;
  state.shake = 1;
  crashT = 0.7;
  bankRun();
  goto('crash');
}

function goto(name) {
  flow.setState(name);
}

// Register states
flow.addState('title', {
  onEnter: () => {
    state.mode = 'start'; settingsReturn = 'title'; bankRun();
    hideAllOverlays(); document.getElementById('fl-title').classList.remove('hidden');
    const hb = document.getElementById('fl-title-hb'); if (hb) hb.textContent = save.boards;
    character.play('paintIdle', { rate: 0.6 });
    showTitle3D(!!title3D); ensureTitle3D().then((t) => { if (t && flow.state === 'title') showTitle3D(true); });
  },
});
flow.addState('play', {
  onEnter: () => { state.mode = 'playing'; hideAllOverlays(); document.getElementById('fl-hud').classList.remove('hidden'); setSceneBlur(false); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
});
flow.addState('pause', {
  onEnter: () => { state.mode = 'paused'; hideAllOverlays(); buildPause(); document.getElementById('fl-pause').classList.remove('hidden'); pauseDirty = true; },
  onExit: () => { const e = document.getElementById('fl-pause'); if (e) e.classList.add('hidden'); },
});
flow.addState('crash', {
  onEnter: () => { state.mode = 'over'; character.play('Avatar_Caught_Shoulder', { loop: false, rate: 0.6 }); },
  onUpdate: () => { crashT -= frameDt; if (crashT <= 0) goto('saveme'); },
});
flow.addState('saveme', {
  onEnter: () => { state.mode = 'over'; savemeT = 5; ringFill = null; hideAllOverlays(); buildSaveme(); document.getElementById('fl-saveme').classList.remove('hidden'); setSceneBlur(false); document.getElementById('fl-saveme').classList.add('dim'); const kf = document.getElementById('fl-save-keyn'); if (kf) kf.textContent = save.keys; ensureSaveMe3D().then((s) => { if (!s) return; if (!saveMe3D) saveMe3D = s; saveMe3D.resize(window.innerWidth, window.innerHeight); }); },
  onUpdate: () => {
    savemeT -= frameDt;
    if (!ringFill || !ringFill.isConnected) ringFill = document.getElementById('fl-ring-fill');
    if (ringFill) ringFill.style.transform = `scaleY(${Math.max(0, savemeT / 5)})`;
    if (savemeT <= 0) { bankRun(); goto(newHigh ? 'highscore' : 'results'); }
  },
  onExit: () => { const e = document.getElementById('fl-saveme'); if (e) e.classList.add('hidden'); },
});
flow.addState('highscore', {
  onEnter: () => { state.mode = 'over'; hideAllOverlays(); setSceneBlur(false); scene.background = HS_TEX; envGroup.visible = false; buildHighscore(); document.getElementById('fl-highscore').classList.remove('hidden'); document.getElementById('fl-hc-score').textContent = Math.round(lastScore); ensureHighscore3D().then((h) => { if (h && flow.state === 'highscore') h.resize(window.innerWidth, window.innerHeight); }); },
  onExit: () => { const e = document.getElementById('fl-highscore'); if (e) e.classList.add('hidden'); scene.background = NIGHT_BG; envGroup.visible = true; },
});
flow.addState('results', {
  onEnter: () => { state.mode = 'over'; bankRun(); hideAllOverlays(); buildResults(); document.getElementById('fl-results').classList.remove('hidden'); refreshWallet(); character.play('popupIdle', { rate: 1 }); },
  onExit: () => { const e = document.getElementById('fl-results'); if (e) e.classList.add('hidden'); },
});
flow.addState('boosts', {
  onEnter: () => { hideAllOverlays(); buildBoosts(); document.getElementById('fl-boosts').classList.remove('hidden'); },
  onExit: () => { const e = document.getElementById('fl-boosts'); if (e) e.classList.add('hidden'); },
});
flow.addState('toprun', {
  onEnter: () => { hideAllOverlays(); buildToprun(); document.getElementById('fl-toprun').classList.remove('hidden'); const m = document.getElementById('fl-toprun-me'); if (m) m.textContent = save.best; },
  onExit: () => { const e = document.getElementById('fl-toprun'); if (e) e.classList.add('hidden'); },
});
flow.addState('me', {
  onEnter: () => { hideAllOverlays(); buildMe(); document.getElementById('fl-me').classList.remove('hidden'); refreshWallet(); character.play('popupIdle', { rate: 1 }); },
  onExit: () => { const e = document.getElementById('fl-me'); if (e) e.classList.add('hidden'); },
});
flow.addState('shop', {
  onEnter: () => { hideAllOverlays(); buildShop(); document.getElementById('fl-shop').classList.remove('hidden'); },
  onExit: () => { const e = document.getElementById('fl-shop'); if (e) e.classList.add('hidden'); },
});
flow.addState('settings', {
  onEnter: () => { hideAllOverlays(); buildSettings(); document.getElementById('fl-settings').classList.remove('hidden'); refreshSettings(); },
  onExit: () => { const e = document.getElementById('fl-settings'); if (e) e.classList.add('hidden'); },
});

// The machine was constructed with 'title' as its initial state but before it was
// registered, so addState() enters it now that the screen is built.

// ------------------------------------------------------------------
// Input
// ------------------------------------------------------------------
function changeLane(dir) {
  if (state.mode !== 'playing') return;
  const next = Math.max(0, Math.min(2, state.lane + dir));
  if (next === state.lane) return;
  state.lane = next;
  animDodgeT = 0.45;
  animDodgeDir = dir;
  sound('dodge', { volume: 0.7 }, [dir > 0 ? 420 : 360, 0.05, 'square', 0.06]);
}
// Input feel. A jump pressed a moment before landing is remembered and fires on touchdown, a jump
// cancels a roll, and a jump stays alive for a moment after running off a roof (coyote time) -
// without these, inputs pressed slightly early are silently dropped and the run feels sticky.
const JUMP_BUFFER = 0.16, ROLL_BUFFER = 0.16, COYOTE = 0.1;
function launchJump() {
  state.vy = state.sneakerT > 0 ? 21.5 : 15; state.onGround = false;
  sound('jump', { volume: 0.8 }, [660, 0.09, 'square', 0.1]);
  jumpBufT = 0; coyoteT = 0; state.rolling = false;
}
function doJump() {
  if (state.mode !== 'playing') return;
  if (state.flying) return;
  jumpBufT = JUMP_BUFFER;
  if (state.onGround || coyoteT > 0) launchJump();
}
function startRoll() {
  state.rolling = true;
  state.rollT = 0;
  if (!state.onGround) state.vy = Math.min(state.vy, -16);
  rollBufT = 0;
  sound('roll', { volume: 0.8 }, [240, 0.1, 'sawtooth', 0.1]);
}
function doRoll() {
  if (state.mode !== 'playing') return;
  if (state.flying) return;
  rollBufT = ROLL_BUFFER;
  if (!state.rolling) startRoll();
}
function doHoverboard() {
  if (state.mode !== 'playing') return;
  if (state.hoverT > 0 || save.boards <= 0) return;
  save.boards--; persist();
  state.hoverT = 10;
  state.shield = 1; // crash protection while the board is active
  hoverboard.visible = true;
  sound('hoverboardStart', { volume: 0.8 }, [300, 0.2, 'sine', 0.12]);
}

window.addEventListener('keydown', (e) => {
  const k = e.key;
  const st = flow.state;
  // Held keys must not auto-repeat: a held Space would re-arm the hoverboard and a held Up would
  // bunny-hop on every landing.
  if (e.repeat) { if (st === 'play' || st === 'title' || st === 'results' || st === 'highscore' || st === 'pause') e.preventDefault(); return; }
  if (st === 'title') { if (k === ' ' || k === 'Enter') { e.preventDefault(); beginRun(); } return; }
  if (st === 'highscore') { if (k === ' ' || k === 'Enter') { e.preventDefault(); goto('results'); } return; }
  if (st === 'results') { if (k === ' ' || k === 'Enter') { e.preventDefault(); beginRun(); } return; }
  if (st === 'crash' || st === 'saveme') return;
  if (st === 'pause') { if (k === ' ' || k === 'Enter' || k === 'p' || k === 'Escape') { e.preventDefault(); goto('play'); } return; }
  if (st !== 'play') return;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); changeLane(-1); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); changeLane(1); }
  else if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); doJump(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); doRoll(); }
  else if (k === ' ') { e.preventDefault(); doHoverboard(); }   // Space arms the hoverboard (see the in-run hint)
  else if (k === 'p' || k === 'P' || k === 'Escape') { e.preventDefault(); goto('pause'); }
});

// swipe
window.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touchX = t.clientX; touchY = t.clientY; }, { passive: true });
window.addEventListener('touchend', (e) => {
  // A tap that lands on a button is the button's business: without this the global handler also
  // started/resumed the run and the button's own click then fired in the wrong state.
  if (e.target && e.target.closest && e.target.closest('button')) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchX, dy = t.clientY - touchY;
  const adx = Math.abs(dx), ady = Math.abs(dy);
  if (flow.isState('title')) { beginRun(); return; }
  if (flow.isState('results') || flow.isState('highscore')) { flow.isState('highscore') ? goto('results') : beginRun(); return; }
  if (flow.isState('pause')) { goto('play'); return; }
  if (state.mode !== 'playing') return;
  if (adx < 24 && ady < 24) { doJump(); return; }
  if (adx > ady) changeLane(dx > 0 ? 1 : -1);
  else dy < 0 ? doJump() : doRoll();
});
canvas.addEventListener('click', () => { if (flow.isState('title')) beginRun(); });

// ------------------------------------------------------------------
// Collision + pickup
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Update loop
// ------------------------------------------------------------------
const clock = new THREE.Clock();
// Measured off refs/orig/05-play.jpg + 06-play.jpg: the runner is ~16% of the screen height with
// the feet near the bottom edge and the horizon ~19% from the top, so the camera sits closer and
// lower than a plain chase cam and tilts further down.

function update(dt) {
  const s = state;
  const scroll = s.speed * dt;
  if (s.mode !== 'playing') {
    if (flow.isState('title')) runner.position.y = Math.sin(performance.now() / 300) * 0.05;
    updateCamera(dt, s);
    flow.update();
    return;
  }
  for (const e of envChunks) {
    e.position.z += scroll / UNIT;
    if (e.position.z > 2 * ENV_LEN) { e.position.z -= envChunks.length * ENV_LEN; fillEnvChunk(e); }
  }
  const targetX = LANE_X[s.lane];
  // 16/s reaches 90% of the lane offset in ~0.14 s: responsive without the sideways snap of a hard cut.
  s.laneX += (targetX - s.laneX) * Math.min(1, dt * 16);
  runner.position.x = s.laneX;
  const surf = surfaceAt(s.laneX, PLAYER_Z, s.y);
  if (s.flyT > 0) {
    s.flyT -= dt; s.flying = true; s.y += (FLY_Y - s.y) * Math.min(1, dt * 8); s.vy = 0; s.onGround = false;
    if (s.flyT <= 0) { s.flying = false; s.vy = 0; }
  } else if (!s.onGround) {
    s.flying = false; s.vy -= 32 * dt; s.y += s.vy * dt;
    if (s.y <= surf) { s.y = surf; s.vy = 0; s.onGround = true; }
  } else {
    s.flying = false;
    if (surf < s.y - 0.05) { s.onGround = false; s.vy = 0; }   // ran off the end of a roof / ramp
    else s.y = surf;                                          // follow a ramp up
  }
  if (s.magnetT > 0) s.magnetT -= dt;
  if (s.sneakerT > 0) s.sneakerT -= dt;
  if (s.multT > 0) s.multT -= dt;
  // Buffered inputs + coyote time (see launchJump): consumed the moment they become legal.
  if (jumpBufT > 0) jumpBufT -= dt;
  if (rollBufT > 0) rollBufT -= dt;
  if (s.onGround) coyoteT = COYOTE; else if (coyoteT > 0) coyoteT -= dt;
  if (!s.flying && jumpBufT > 0 && (s.onGround || coyoteT > 0)) launchJump();
  if (!s.flying && rollBufT > 0 && !s.rolling) startRoll();
  runner.position.y = s.y;
  jetpack.visible = s.flying;
  if (s.flying && jetFlame) { jetFlame.scale.y = 0.8 + Math.random() * 0.7; jetFlame.position.y = -0.25 + Math.random() * 0.06; }
  hoverboard.visible = s.hoverT > 0;
  if (s.hoverT > 0) { s.hoverT -= dt; hoverboard.position.y = 0.05 + Math.sin(performance.now() / 120) * 0.03; }
  if (s.rolling) { s.rollT += dt; if (s.rollT > 0.6) s.rolling = false; }
  runner.rotation.z = (targetX - s.laneX) * 0.05;
  s.speed = Math.min(s.maxSpeed, s.baseSpeed + s.dist * 0.006);
  s.dist += scroll;
  // Incremental: multiplying the whole running total made the score jump up when 2x was picked up
  // and drop back down when it expired.
  s.score += scroll * ((s.multT > 0 ? 2 : 1) * (s.boostMult || 1));
  if (invulnT > 0) invulnT -= dt;
  const invuln = invulnT > 0 || s.hoverT > 0;   // hoverboard shields for its whole duration
  pumpLevel(s.dist);
  for (const t of trainPool) {
    if (!t.g.visible) continue;
    let adv = scroll;
    if (t.moving && t.travelLeft > 0) { const d = Math.min(t.speed * dt, t.travelLeft); t.travelLeft -= d; adv += d; }
    t.g.position.z += adv;
    if (t.g.position.z > 24) { t.g.visible = false; continue; }
    if (invuln) continue;
    const trainX = t.g.position.x; const tz = t.g.position.z; const halfLen = (t.colLen || t.len) / 2 - 1;
    if (Math.abs(s.laneX - trainX) < 2.1 && tz - halfLen < 2.6 && tz + halfLen > 1.4) {
      if (s.y < ROOF_Y - 0.6) { doCrash(); if (state.mode !== 'playing') return; }
    }
  }
  for (const r of rampPool) {
    if (!r.g.visible) continue;
    r.g.position.z += scroll;
    if (r.g.position.z > 24) { r.g.visible = false; continue; }
    // Running into the side of a ramp that is already high is a crash: surfaceAt() only lifts the
    // runner when the slope is within reach, so without this the solid part was walked through.
    const rhz = r.len / 2, rdz = 2 - r.g.position.z;
    if (!invuln && rdz > -rhz && rdz < rhz && Math.abs(s.laneX - r.g.position.x) < 2.1 && ROOF_Y * (rhz - rdz) / (2 * rhz) > s.y + 0.9) { doCrash(); if (state.mode !== 'playing') return; }
  }
  for (const b of barrierPool) {
    if (!b.g.visible) continue;
    b.g.position.z += scroll;
    if (b.g.position.z > 24) { b.g.visible = false; continue; }
    if (invuln) continue;
    const bx = b.g.position.x; const bz = b.g.position.z;
    if (Math.abs(s.laneX - bx) < 1.3 && Math.abs(bz - 2) < 1.1) {
      if (b.action === 'roll') { if (!s.rolling && !s.flying) { doCrash(); if (state.mode !== 'playing') return; } }
      else if (s.y < (BLOCKER_HOP[b.name] ?? 2.4) && !s.flying) { doCrash(); if (state.mode !== 'playing') return; }
    }
  }
  for (const o of obstaclePool) {
    if (!o.g.visible) continue;
    o.g.position.z += scroll;
    if (o.g.position.z > 24) { o.g.visible = false; continue; }
    if (invuln) continue;
    if (Math.abs(s.laneX - o.g.position.x) < 1.6 && Math.abs(o.g.position.z - 2) < 1.0 && s.y < (OBSTACLE_HOP[o.name] ?? 2.2) && !s.flying) { doCrash(); if (state.mode !== 'playing') return; }
  }
  for (const d of decoPool) {
    if (!d.g.visible) continue;
    d.g.position.z += scroll;
    if (d.g.position.z > 24) d.g.visible = false;
  }
  for (const p of pickupPool) {
    if (!p.g.visible) continue;
    let adv = scroll;
    if (p.moving && p.travelLeft > 0) { const d = Math.min((p.speed || 0) * dt, p.travelLeft); p.travelLeft -= d; adv += d; }
    p.g.position.z += adv;
    if (p.g.position.z > 24) { p.g.visible = false; continue; }
    p.g.rotation.y += dt * 2;
    if (Math.abs(s.laneX - p.g.position.x) < 1.4 && Math.abs(p.g.position.z - 2) < 1.2 && Math.abs(s.y + 1.0 - (p.g.position.y + 0.6)) < 2.2) {
      p.g.visible = false; collectPickup(p.ptype);
    }
  }
  for (const c of coinPool) {
    if (!c.g.visible) continue;
    let adv = scroll;
    if (c.moving && c.travelLeft > 0) { const d = Math.min((c.speed || 0) * dt, c.travelLeft); c.travelLeft -= d; adv += d; }
    c.g.position.z += adv;
    if (c.g.position.z > 24) { c.g.visible = false; continue; }
    c.g.rotation.y += dt * 6;
    const cx = c.g.position.x, cz = c.g.position.z, cy = c.g.position.y + COIN_HALF;
    // 1.3 covers the largest single-frame step (maxSpeed 42 * dt 0.05 = 2.1) so a hitch cannot
    // tunnel a coin.
    const near = Math.abs(s.laneX - cx) < 1.2 && Math.abs(cz - 2) < 1.3 && Math.abs(s.y + 1.0 - cy) < 2.2;
    const pulled = s.magnetT > 0 && Math.abs(cz - 2) < 7 && Math.abs(s.y + 1.0 - cy) < 3;
    if (near || pulled) {
      c.g.visible = false; c.taken = true; s.coins++;
      s.score += 25 * ((s.multT > 0 ? 2 : 1) * (s.boostMult || 1));
      sound('coin', { volume: 0.5, rate: 1 + ((s.coins % 8) * 0.02) }, [880 + (s.coins * 8) % 600, 0.06, 'sine', 0.12]);
    }
  }
  // hints
  if (!hoverHintShown && s.dist > 1) { hoverHintShown = true; if (save.boards > 0) showHint('Press Space for Hoverboard', 3); }
  if (hintT > 0) { hintT -= dt; if (hintT <= 0) clearHint(); }
  refreshHud();  updateCamera(dt, s);
  flow.update();
}
function updateCamera(dt, s) {
  if (s.shake > 0) {
    s.shake -= dt * 2;
    camera.position.x = camBase.x + (Math.random() - 0.5) * s.shake * 0.6;
    camera.position.y = camBase.y + (Math.random() - 0.5) * s.shake * 0.4;
  } else {
    camera.position.x = camBase.x + s.laneX * 0.7;
    camera.position.y = camBase.y + s.y * 0.25;
  }
  camera.lookAt(s.laneX * 0.7, CAM_LOOK_Y, -30);
}

// ------------------------------------------------------------------
// Animation — the real clips + pose clips.
// ------------------------------------------------------------------
// Option objects are module constants: play() ignores them when the action is already running,
// so building a fresh literal every frame would only create garbage.
const ANIM_PAINT = { rate: 0.5 }, ANIM_CAUGHT = { loop: false, rate: 0.5 }, ANIM_HISCORE = { rate: 1 };
const ANIM_POPUP = { rate: 1 }, ANIM_FLY = { rate: 1.2 }, ANIM_ROLL = { loop: false, rate: 1.5 };
const ANIM_DODGE_R = { loop: false, fade: 0.05 }, ANIM_DODGE_L = { loop: false, fade: 0.05 };
const ANIM_JUMP = { loop: false, fade: 0.08 }, ANIM_HANG = { loop: false, fade: 0.08 };
const ANIM_LAND = { loop: false, fade: 0.06 }, FOOT_OPTS = { volume: 0.45 };
const RUN_OPTS = { rate: 1 };
function updateAnimation(dt) {
  const s = state;
  const st = flow.state;
  if (st === 'title') { character.play('paintIdle', ANIM_PAINT); return; }
  if (st === 'crash' || st === 'saveme') { character.play('Avatar_Caught_Shoulder', ANIM_CAUGHT); return; }
  if (st === 'highscore') { character.play('run_HighScore_main', ANIM_HISCORE); return; }
  if (st === 'results' || st === 'me' || st === 'toprun' || st === 'shop' || st === 'boosts' || st === 'settings') { character.play('popupIdle', ANIM_POPUP); return; }
  if (st === 'pause') return; // keep the last gameplay pose frozen
  // play
  if (s.flying) { character.play('h_run', ANIM_FLY); return; }
  if (s.rolling) { character.play('roll', ANIM_ROLL); return; }
  if (animDodgeT > 0 && s.onGround) { animDodgeT -= dt; character.play(animDodgeDir > 0 ? 'dodgeRight' : 'dodgeLeft', animDodgeDir > 0 ? ANIM_DODGE_R : ANIM_DODGE_L); return; }
  if (!s.onGround) { character.play(s.vy > 2 ? 'jump' : 'hangtime', s.vy > 2 ? ANIM_JUMP : ANIM_HANG); animLandT = 0.16; return; }
  if (animLandT > 0) { animLandT -= dt; character.play('landing', ANIM_LAND); return; }
  RUN_OPTS.rate = Math.min(1.8, 0.85 + s.speed * 0.022);
  character.play('run', RUN_OPTS);
  const act = character.actions.run;
  if (act && act.isRunning()) {
    const step = Math.floor((act.time / act.getClip().duration) * 2);
    if (step !== lastFootstep) { lastFootstep = step; sound(step ? 'footL' : 'footR', FOOT_OPTS); }
  }
}
// Adaptive resolution: when the GPU cannot hold the frame budget at the current buffer size the
// pixel ratio steps down, and it steps back up once there is headroom again. This keeps the run
// smooth on integrated GPUs and 4K panels instead of dropping frames.
const PR_MAX = () => Math.min(window.devicePixelRatio || 1, 2);
function adaptResolution(interval) {
  if (interval > 100) return;                     // tab switch / debugger pause, not a slow GPU
  prAvg += (interval - prAvg) * 0.05;
  if (++prFrames < 90 || prHold > 0) { if (prHold > 0) prHold--; return; }
  const max = PR_MAX();
  let next = pixelRatio;
  if (prAvg > 20.5 && pixelRatio > 1) next = Math.max(1, pixelRatio - 0.25);
  else if (prAvg < 12.5 && pixelRatio < max) next = Math.min(max, pixelRatio + 0.25);
  if (next === pixelRatio) return;
  pixelRatio = next;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  prFrames = 0; prHold = 2; pauseDirty = true;
}
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const interval = now - lastRaf; lastRaf = now;
  const dt = Math.min(clock.getDelta(), 0.05);
  frameDt = dt;
  const st = flow.state;
  const useTitle = !!title3D && (st === 'title' || TITLE_BG_STATES.has(st));
  const useHigh = !!highscore3D && st === 'highscore';
  const useSave = !!saveMe3D && st === 'saveme';
  if (st === 'play') adaptResolution(interval);
  // A paused frame is already on screen and nothing moves: skip the world pipeline entirely.
  // (Advancing the mixer here is also what made the runner's pose jump on resume.)
  if (st === 'pause' && !pauseDirty) return;
  // The game world (runner, mixer, skins, matrices) only has to be advanced while it is on screen.
  if (!useTitle && !useHigh) {
    update(dt);
    updateAnimation(dt);
    character.mixer.update(dt);
    character.normalizeBones();
    scene.updateMatrixWorld();
    assets.character.updateSkins();
  } else {
    flow.update();
  }
  if (useSave) {
    // The original keeps the crashed run visible (dimmed) behind the panel, with the inspector
    // standing on the tracks under it: draw the game world, then the pair on top of it.
    saveMe3D.update(dt);
    renderer.render(scene, camera);
    try {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(saveMe3D.scene, saveMe3D.camera);
    } finally {
      renderer.autoClear = true;   // otherwise a single throw leaves every later frame uncleared
    }
  } else if (useHigh) {
    highscore3D.update(dt);
    renderer.render(highscore3D.scene, highscore3D.camera);
  } else if (useTitle) {
    title3D.update(dt);
    renderer.render(title3D.scene, title3D.camera);
  } else {
    pauseDirty = false;
    renderer.render(scene, camera);
  }
}
window.addEventListener('resize', () => {
  // A minimised window reports 0x0: aspect 0/0 would poison the projection matrix with NaN.
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // Moving the window to another display or zooming changes the device pixel ratio.
  pixelRatio = PR_MAX(); renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h);
  pauseDirty = true;
  if (saveMe3D) saveMe3D.resize(window.innerWidth, window.innerHeight);
  if (highscore3D) highscore3D.resize(window.innerWidth, window.innerHeight);
  if (title3D) title3D.resize(window.innerWidth, window.innerHeight);
});
// Leaving the tab mid-run pauses the game instead of letting the run continue unseen.
document.addEventListener('visibilitychange', () => { if (document.hidden && flow.state === 'play' && state.mode === 'playing') goto('pause'); });
animate();

// ------------------------------------------------------------------
// Debug handles
// ------------------------------------------------------------------
window.__game = {
  renderer, character, assets, scene, camera, state, runner, THREE, startGame: beginRun, audio: { hasSound, startMusic, stopMusic, setMuted }, trainPool, barrierPool, coinPool, rampPool, pickupPool, obstaclePool, decoPool, envChunks, LANE_X, level, pumpLevel, get title3D() { return title3D; } };
window.__flow = { goto: (n) => goto(n), get state() { return flow.state; } };
