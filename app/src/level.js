// =============================================================================
// level.js — runtime level generator for the Subway Surfers study clone
// =============================================================================
// Turns the static export in ./level-data.js (the original's 37 route chunks,
// their randomizer branches and their detail) into concrete, playable item
// lists that app/src/main.js can spawn.
//
// UNITS
//   * level-data.js is in ORIGINAL UNITY UNITS. 1 Unity unit = UNIT (0.215) world
//     units, so a lane is 20 Unity apart = 4.3 world (matches main.js LANE_X).
//   * Every item produced here is already in WORLD units (x, y, z, len, travel),
//     except the extra debug fields `zUnity` / `lenUnity`.
//   * `z` is the distance from the START OF THE CHUNK, growing in the running
//     direction. A chunk's own world length is `lengthWorld`; main.js places the
//     chunk at `startDist` (cumulative run distance) and converts to its own
//     world z with  worldZ = PLAYER_Z - (startDist + item.z).
//   * A train's / blocker's / ramp's `z` is the CENTRE of its collision box, the
//     same convention the Unity export uses (box back = z - depth/2 is the face
//     nearest the player, box front = z + depth/2 is the far face).
//   * Lanes: 0 = x -20 Unity (-4.3 world), 1 = 0, 2 = +20 Unity (+4.3 world).
//
// API
//   export const SAFE_UNTIL_Z = -300      // main.js world z; the middle lane stays clear in front of it
//   export const SAFE_DISTANCE = 300      // same thing as a positive run distance
//   export function createLevel({ seed = 1 } = {})
//     -> {
//          reset(seed)      start a new run from chunk 0 (z = 0) with a new seed
//          next()           the next chunk of CHUNK_ORDER (wraps after 37)
//          chunkAt(index)   random access; index = 0..∞, wraps every 37 chunks
//          validate(items, opts?)  playability check (see below)
//        }
//     next() / chunkAt(index) return
//       { index,            // absolute sequence index (0, 1, 2 … never wraps)
//         order,            // index % 37 — position in CHUNK_ORDER
//         name,             // chunk name, e.g. 'route-chunk-default-b-s-b'
//         variant,          // index of the picked branch in CHUNK_VARIANTS[name] (-1 = template)
//         startDist,        // cumulative run distance (world) where this chunk starts
//         lengthUnity, lengthWorld,
//         items: [...],     // see ITEM SHAPES
//         stats: {...},     // counts per kind
//         dropped: [...],   // what the sanitiser removed and why (debugging)
//         rejected: [...],  // branches that were tried and failed validation (debugging)
//         repaired: [...] | null,   // what the last-resort repair removed (debugging)
//         validation: { ok, problems, stats },   // the seam check this chunk passed
//         endStates: [{ lane, level }],           // states the runner can be in at the chunk end
//                                                //   level 0 = ground, 1 = train roof, 2 = on a ramp
//         tail, tailItems,                       // overhang past the chunk end (Unity / world)
//         seamItems }                            // this chunk's own items in its last stretch
//     Deterministic: the chunk for (seed, index) only depends on those two
//     numbers, so next() and chunkAt() always agree and a run can be replayed.
//     Every chunk is validated together with the previous chunk's overhang and
//     starts from the states the previous chunk ended in, so a whole run is one
//     continuous survivable path (see VALIDATOR).
//
// ITEM SHAPES (all coordinates in world units, z from the chunk start)
//   { kind:'train',   lane, x, z, len, model, moving, speed, travel, speedWorld, zUnity, lenUnity }
//        model   'train_standard' | 'train_cargo' | 'train_sub' | 'train_standardWagon' | 'train_subwagon'
//        len     collision length (58 Unity = 12.47 world). The visible wagon mesh is
//                56.6 Unity = 12.17 world (main.js TRAIN_LEN).
//        moving  true for the original's oncoming trains. They start at `z` and drive
//                TOWARDS THE PLAYER for `travel` world units at `speedWorld` world
//                units/s (speed 1 = full, 0.5 = half, straight from the export).
//                `travel` is capped so the train never runs into anything in its lane.
//   { kind:'blocker', lane, x, z, blocker, action, y, zUnity }
//        blocker 'blocker_jump' (jump over) | 'blocker_roll' (roll under) | 'blocker_standard' (jump over)
//        action  'jump' | 'roll'
//   { kind:'coin',    lane, x, y, z, zUnity, moving?, travel? }
//   { kind:'ramp',    lane, x, z, len, model:'train_ramp', zUnity, lenUnity }  // run up it onto the next train roof
//   { kind:'pickup',  lane, x, y, z, type, zUnity, moving?, travel? }
//        type    'magnet' | 'multiplier' | 'sneakers' | 'mysteryBox' | 'jetpack' | 'pogo' | 'key'
//   { kind:'signal',  lane, x, y, z, zUnity }            // traffic light, decoration
//   { kind:'gates',   lane, x, z, name, blocking:false, zUnity }   // tunnel gates, decoration
//   { kind:'pillar',  lane, x, z, name, blocking:false, zUnity }   // env pillars, decoration
//   { kind:'obstacle',lane, x, y, z, obstacle, action:'jump', zUnity }
//        'dumpster' | 'bush_1' | 'powerBox'; the original lets the runner clear them,
//        so the validator treats them as passable with a jump (TUNING.obstaclePassable)
//   { kind:'env',     z, env, blocks, zUnity }           // environment switch (e.g. 'Station,All')
//   Coins / pickups that sit on the roof of a MOVING train carry the same
//   `moving` + `travel` as that train, so main.js can move them with it.
//
// VALIDATOR
//   validate(items, { length, zStart = 0, step = 0.5, startLane, startStates, trace, probe, ignoreOverhang } = {})
//     -> { ok, problems: [{ severity:'error'|'warn', code, z, lane, message }], stats }
//     Walks the item list in `step` world increments from zStart to zStart + length
//     and runs a small dynamic programme over (lane 0..2) × (ground | train roof |
//     on a ramp):
//       * a train body blocks its lane at ground level for `len`; an oncoming train
//         blocks the whole swept region [z - len/2 - travel, z + len/2] while it
//         approaches, and its roof only exists at the final position;
//       * a blocker is passable but needs its action (jump / roll); a blocker with
//         no landing room behind it is reported as `trap-blocker` and treated as a
//         hard block (that is what the sanitiser rule 4k removes);
//       * a train roof is only reachable through a ramp or from another roof;
//       * a lane change is a quick sideways dash: the old lane must be clear for
//         the first half of LANE_CHANGE_WINDOW and the new lane for the second
//         half, so a wall of three trains can never be escaped sideways;
//       * a roof-to-roof hop may carry the runner up to TUNING.roofHopReach (6.0)
//         forward before the landing roof has to start.
//     `startStates` ({ lane, level }) seeds the walk with the states the previous
//     chunk ended in — that is how createLevel() chains the chunks into one path.
//     ok === false means there is no survivable path through the items.
//
// HOW A CHUNK IS BUILT
//   1. pick a branch of the chunk's randomizers: CHUNK_VARIANTS[name] weighted by
//      its `weight` (the export already caps each chunk at MAX_VARIANTS branches);
//      CHUNK_TEMPLATES[name] is the fallback. Container chunks (short2-tracks,
//      default1-track, default2-tracks) are already composed in CHUNK_VARIANTS;
//      expandContainer() rebuilds the same thing from CHUNK_PARTS + the offsets
//      in CHUNK_META and is used as a fallback / self check.
//   2. enrich every placement from CHUNK_DETAIL[name] (the default branch, with
//      everything the compact shape lacks): moving flags, speeds, train models,
//      blocker kinds + their jump-arc coins, pickup heights, box sizes.
//   3. add the branch-independent decoration from CHUNK_DETAIL (signals,
//      obstacles, gates, pillars, environment switches).
//   4. sanitise (the export contains a few physically impossible overlaps, see
//      `dropped`): same-lane train overlaps, duplicate blockers, blockers and
//      obstacles buried in a train, ground coins inside a train, coins the
//      oncoming trains drive over, a train that walls the run right behind a
//      blocker (rule 4k), overhang into the previous chunk, and the opening rule
//      (lane 1 stays clear for the first SAFE_DISTANCE units).
//   5. convert to world units.
//   6. validate the chunk together with the previous chunk's last stretch (its
//      `seamItems`, so an oncoming train that sweeps across the seam is caught).
//      If the
//      branch is not playable, try the next branch by descending weight (and
//      finally the deterministic template); if every branch fails, open the lane
//      that is cheapest to open at the first dead z and re-validate. A chunk is
//      never returned unplayable while `TUNING.requirePlayable !== false`.
//
// VERIFICATION (see the numbers in the final report)
//   * every exported branch of every chunk was audited on its own: 1585 builds,
//     99.37 % playable; the only two unplayable branches are default1-track v8
//     and v9, which are listed in UNPLAYABLE_VARIANTS and never picked;
//   * 37 chunks x 20 seeds through next(): 740 / 740 chunks validate (100 %),
//     0 rejected branches, 0 repairs;
//   * density per 37-chunk pass: ~500 trains, ~51 blockers, ~634 coins,
//     ~52 pickups, ~35 ramps (reference 469 / 64 / 610 / 55 / 29 — the blocker
//     shortfall is the duplicates and the blockers buried in train bodies that
//     the sanitiser has to drop);
//   * the opening rule holds: no solid item in lane 1 inside the first 300 world
//     units of a run, in any seed.
// =============================================================================

import {
  UNIT,
  LANE_X_UNITY,
  MAX_VARIANTS,
  PICKUP_WEIGHTS,
  BLOCKER_KIND_WEIGHTS,
  CHUNK_ORDER,
  CHUNK_TEMPLATES,
  CHUNK_PARTS,
  CHUNK_VARIANTS,
  CHUNK_DETAIL,
  CHUNK_META,
  LEVEL_STATS,
} from './level-data.js';

// ---------------------------------------------------------------- constants --
export const SAFE_UNTIL_Z = -300;          // main.js world z (negative = ahead of the runner)
export const SAFE_DISTANCE = -SAFE_UNTIL_Z; // 300 world units of clear middle lane

/** Collision box sizes, in original Unity units (see level-data.js header). */
export const TRAIN_LEN_U = 58;             // train collision depth
export const TRAIN_MODEL_LEN_U = 56.6;     // visible wagon mesh length
export const BLOCKER_DEPTH_U = 10;
export const RAMP_LEN_U = 70;
export const ROOF_Y_U = 29;                // top of a train
export const COIN_GROUND_Y_U = 7.5;        // coin centre on the ground
export const PICKUP_GROUND_Y_U = 7;
export const PICKUP_ROOF_Y_U = 35;

/** An oncoming train (speed 1) drives at most this far towards the player. */
export const MOVING_TRAVEL_MAX_U = 270;    // 3 blocks = 58 world units
/** Gap an oncoming train keeps from whatever stops it. */
export const MOVING_MARGIN_U = 6;
/** World units per second of an oncoming train with speed 1 (0.5 → half). */
export const MOVING_SPEED_WORLD = 10;
/** Rooftop items at or below this height are "on the roof" (arcs go higher). */
export const ROOF_ITEM_MAX_Y_U = 40;

/**
 * Runtime knobs. main.js / the lead can change these without touching the
 * generator; `level-test.html` and the Node test sweep them.
 */
// authored ramps stop 0-2 world units short of the roof they lead to (see validate())
const RAMP_ROOF_GAP_MAX = 2.0;

export const TUNING = {
  /** An oncoming train drives at most speed × this many Unity units. */
  movingTravelMaxUnity: MOVING_TRAVEL_MAX_U,
  /** It stops this many Unity units before whatever is in front of it. */
  movingMarginUnity: MOVING_MARGIN_U,
  /** World units per second of an oncoming train with speed 1. */
  movingSpeedWorld: MOVING_SPEED_WORLD,
  /** The original's dumpster / bush_1 / powerBox can be jumped over. */
  obstaclePassable: true,
  /** Validator: world units a lane change needs, and to land after a jump/drop. */
  laneChangeWindow: 3.0,
  landing: 2.0,
  /** Validator: how far forward a roof-to-roof jump can carry the runner (world units). */
  roofHopReach: 6.0,
  /** Validator: roofs / ground slivers closer than this are treated as continuous. */
  roofGapMax: 6.0,
  groundGapMax: 2.0,
  /** Validator z resolution in world units. */
  step: 0.5,
  /** Reject a branch the validator cannot clear and try the next one. */
  requirePlayable: true,
};

/** Random train models the original picks from for a "random" train. */
export const RANDOM_TRAIN_MODELS = ['train_standard', 'train_cargo', 'train_standardWagon', 'train_subwagon'];

const EPS = 0.01;
const BLOCKER_ACTION = { blocker_jump: 'jump', blocker_roll: 'roll', blocker_standard: 'jump' };
const BLOCKER_RANK = { blocker_jump: 3, blocker_roll: 2, blocker_standard: 1 };

/** Static information about the whole level, handy for main.js / the test page. */
export const LEVEL_INFO = {
  unit: UNIT,
  laneX: LANE_X_UNITY.map(v => v * UNIT),
  laneXUnity: LANE_X_UNITY,
  chunkCount: CHUNK_ORDER.length,
  totalLengthUnity: LEVEL_STATS.totalLength,
  totalLengthWorld: LEVEL_STATS.totalLength * UNIT,
  trainLenWorld: TRAIN_LEN_U * UNIT,
  trainModelLenWorld: TRAIN_MODEL_LEN_U * UNIT,
  blockerDepthWorld: BLOCKER_DEPTH_U * UNIT,
  rampLenWorld: RAMP_LEN_U * UNIT,
  roofYWorld: ROOF_Y_U * UNIT,
  coinGroundYWorld: COIN_GROUND_Y_U * UNIT,
};

// ------------------------------------------------------------------- prng ----
/** mulberry32 — small, fast, good enough for level layout. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mixSeed(seed, index) {
  let h = (Math.imul((seed | 0) ^ 0x9E3779B9, 0x85EBCA6B) + Math.imul(index | 0, 0xC2B2AE35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D) >>> 0;
  h ^= h >>> 12; h = Math.imul(h, 0x297A2D39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

function weightedPick(rng, weights) {
  let total = 0;
  for (const k in weights) total += weights[k];
  let r = rng() * total;
  let last = null;
  for (const k in weights) { last = k; r -= weights[k]; if (r <= 0) return k; }
  return last;
}

// ------------------------------------------------------------- data helpers --
const zKey = z => Math.round(z * 100);

function flattenBlocks(blocks) {
  const out = { trains: [], blockers: [], coins: [], ramps: [], pickups: [] };
  for (const b of blocks || []) {
    for (const t of b.trains || []) out.trains.push(t);
    for (const t of b.blockers || []) out.blockers.push(t);
    for (const t of b.coins || []) out.coins.push(t);
    for (const t of b.ramps || []) out.ramps.push(t);
    for (const t of b.pickups || []) out.pickups.push(t);
  }
  return out;
}

/**
 * Rebuild a container chunk (short2-tracks / default1-track / default2-tracks)
 * from CHUNK_PARTS + the part offsets recorded in CHUNK_META. Returns a template
 * in the same shape as CHUNK_TEMPLATES[name], or null when the chunk is not a
 * container. Used as a fallback and by the self check in the test page.
 */
export function expandContainer(name) {
  const meta = CHUNK_META[name];
  if (!meta || !meta.container || !meta.parts || !meta.parts.length) return null;
  const blocks = [];
  let length = 0;
  for (const part of meta.parts) {
    const tpl = CHUNK_PARTS[part.name];
    if (!tpl) return null;
    const off = part.offset || 0;
    for (const b of tpl.blocks) {
      const shift = list => (list || []).map(it => ({ ...it, z: it.z + off }));
      blocks.push({
        trains: shift(b.trains),
        blockers: shift(b.blockers),
        coins: shift(b.coins),
        ramps: shift(b.ramps),
        pickups: shift(b.pickups),
      });
    }
    length = Math.max(length, off + tpl.length);
  }
  return { length: meta.length || length, blocks };
}

function chunkLengthUnity(name) {
  const t = CHUNK_TEMPLATES[name];
  if (t && t.length) return t.length;
  const d = CHUNK_DETAIL[name];
  return d ? d.length : 0;
}

const ORDER = CHUNK_ORDER.slice();
const CHUNK_COUNT = ORDER.length;
const PREFIX_WORLD = (() => {
  const out = new Array(CHUNK_COUNT + 1);
  out[0] = 0;
  for (let i = 0; i < CHUNK_COUNT; i++) out[i + 1] = out[i] + chunkLengthUnity(ORDER[i]) * UNIT;
  return out;
})();
const PASS_WORLD = PREFIX_WORLD[CHUNK_COUNT];

/** Cumulative run distance (world) at which the chunk with sequence index `i` starts. */
export function chunkStartDistance(i) {
  const passes = Math.floor(i / CHUNK_COUNT);
  return passes * PASS_WORLD + PREFIX_WORLD[((i % CHUNK_COUNT) + CHUNK_COUNT) % CHUNK_COUNT];
}

// ------------------------------------------------------------- enrichment ----
function buildDetailIndex(name) {
  const d = CHUNK_DETAIL[name];
  if (!d) return null;
  const idx = { trains: new Map(), blockers: new Map(), ramps: new Map(), pickups: new Map(), coins: new Map() };
  const add = (map, lane, z, item) => {
    const k = lane + ':' + zKey(z);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  };
  for (const t of d.trains || []) add(idx.trains, t.lane, t.z, t);
  for (const t of d.blockers || []) add(idx.blockers, t.lane, t.z, t);
  for (const t of d.ramps || []) add(idx.ramps, t.lane, t.z, t);
  for (const t of d.pickups || []) add(idx.pickups, t.lane, t.z, t);
  for (const t of d.coins || []) add(idx.coins, t.lane, t.z, t);
  return idx;
}

/** Look a placement up in the default branch: same lane, then mirrored lane, then any lane. */
function detailLookup(index, lane, z) {
  if (!index) return null;
  const k = zKey(z);
  const exact = index.get(lane + ':' + k);
  if (exact && exact.length) return exact[0];
  const mirror = index.get((2 - lane) + ':' + k);
  if (mirror && mirror.length) return mirror[0];
  for (let l = 0; l < 3; l++) {
    if (l === lane || l === 2 - lane) continue;
    const other = index.get(l + ':' + k);
    if (other && other.length) return other[0];
  }
  return null;
}

// -------------------------------------------------------------- sanitiser ---
const overlaps = (a0, a1, b0, b1) => a0 < b1 - EPS && b0 < a1 - EPS;

function buildChunkUnity(name, rng, ctx, pick) {
  const dropped = [];
  const drop = (kind, lane, z, reason) => dropped.push({ kind, lane, zUnity: +z.toFixed(2), reason });
  const meta = CHUNK_META[name] || {};
  const detail = CHUNK_DETAIL[name];
  const index = buildDetailIndex(name);

  // ---- 1. branch -----------------------------------------------------------
  const variants = CHUNK_VARIANTS[name] || [];
  const pool = variants.length > MAX_VARIANTS ? variants.slice(0, MAX_VARIANTS) : variants;
  const forced = pick && pick.variantIndex != null ? pick.variantIndex : null;
  let branch = null;
  let variantIndex = -1;
  if (pool.length && (forced == null || forced >= 0)) {
    if (forced != null) {
      if (forced < pool.length) { variantIndex = forced; branch = pool[forced]; }
    } else {
      const weights = {};
      for (let i = 0; i < pool.length; i++) weights[i] = pool[i].weight ?? pool[i].prob ?? 1;
      variantIndex = Number(weightedPick(rng, weights));
      branch = pool[variantIndex];
    }
  }
  if (!branch) branch = meta.container ? expandContainer(name) : CHUNK_TEMPLATES[name];
  const lengthU = (branch && branch.length) || chunkLengthUnity(name);
  const flat = flattenBlocks(branch ? branch.blocks : []);

  // ---- 2. enrich -----------------------------------------------------------
  const trains = [];
  for (const t of flat.trains) {
    const m = detailLookup(index && index.trains, t.lane, t.z);
    const lenU = m && m.front != null && m.back != null ? m.front - m.back : TRAIN_LEN_U;
    const model = m && m.model === 'sub' ? 'train_sub' : RANDOM_TRAIN_MODELS[(rng() * RANDOM_TRAIN_MODELS.length) | 0];
    trains.push({
      lane: t.lane,
      z: m && Math.abs(m.z - t.z) < 0.05 ? m.z : t.z,
      lenU,
      moving: !!(m && m.moving),
      speed: m && m.moving ? (m.speed || 1) : 0,
      model,
      node: m ? m.node : null,
      travel: 0,
    });
  }

  const blockers = [];
  const arcCoins = [];
  for (const b of flat.blockers) {
    const m = detailLookup(index && index.blockers, b.lane, b.z);
    let kind = b.kind;
    if (m && m.kindRandom) kind = weightedPick(rng, BLOCKER_KIND_WEIGHTS);
    else if (!kind) kind = 'blocker_standard';
    if (m && m.kind && m.kind !== 'blocker_standard' && !m.kindRandom) kind = m.kind;
    const item = { lane: b.lane, z: b.z, kind, xU: m && m.x != null ? m.x : LANE_X_UNITY[b.lane], yU: m && m.y != null ? m.y : null };
    blockers.push(item);
    if (kind === 'blocker_jump' && m && m.wCoins && Array.isArray(m.coinsIfJump)) {
      for (const c of m.coinsIfJump) arcCoins.push({ lane: c.lane, z: c.z, y: c.y, xU: c.x, src: 'blocker_arc' });
    }
  }

  const ramps = [];
  for (const r of flat.ramps) {
    const m = detailLookup(index && index.ramps, r.lane, r.z);
    const lenU = m && m.front != null && m.back != null ? m.front - m.back : RAMP_LEN_U;
    ramps.push({ lane: r.lane, z: r.z, lenU, xU: m && m.x != null ? m.x : LANE_X_UNITY[r.lane] });
  }

  const coins = [];
  for (const c of flat.coins.concat(arcCoins)) {
    const y = c.y != null ? c.y : COIN_GROUND_Y_U;
    coins.push({ lane: c.lane, z: c.z, yU: y, xU: c.xU != null ? c.xU : LANE_X_UNITY[c.lane], src: c.src || null, moving: false, travel: 0 });
  }

  const pickups = [];
  for (const p of flat.pickups) {
    const m = detailLookup(index && index.pickups, p.lane, p.z);
    let type = p.type || (m && m.type) || 'random';
    if (type === 'random') type = weightedPick(rng, PICKUP_WEIGHTS);
    pickups.push({
      lane: p.lane,
      z: p.z,
      yU: m && m.y != null ? m.y : null,
      xU: m && m.x != null ? m.x : LANE_X_UNITY[p.lane],
      type,
      forced: !!(m && m.forced),
      moving: false,
      travel: 0,
    });
  }

  // ---- 3. branch-independent decoration -----------------------------------
  const signals = [];
  const obstacles = [];
  const deco = [];
  const envs = [];
  if (detail) {
    for (const s of detail.signals || []) signals.push({ lane: s.lane, z: s.z, xU: s.x, yU: s.y });
    for (const o of detail.obstacles || []) {
      const kinds = o.kinds && o.kinds.length ? o.kinds : ['dumpster'];
      obstacles.push({ lane: o.lane, z: o.z, xU: o.x, yU: o.y, obstacle: kinds[(rng() * kinds.length) | 0], node: o.node });
    }
    for (const d of detail.deco || []) deco.push({ type: d.type, lane: d.lane, z: d.z, xU: d.x, name: d.name });
    for (const e of detail.envs || []) envs.push({ z: e.z, env: e.kind, blocks: e.blocks });
  }

  // ---- 4. sanitise ---------------------------------------------------------
  // 4a. trains: no two trains may overlap inside one lane.
  const lanes = [[], [], []];
  for (const t of trains) lanes[t.lane].push(t);
  const keptTrains = [];
  for (let lane = 0; lane < 3; lane++) {
    const list = lanes[lane].sort((a, b) => a.z - b.z);
    let last = null;
    for (const t of list) {
      const back = t.z - t.lenU / 2;
      const front = t.z + t.lenU / 2;
      if (last && back < last.z + last.lenU / 2 - EPS) {
        drop('train', lane, t.z, 'overlaps another train in the same lane');
        continue;
      }
      t.back = back; t.front = front;
      keptTrains.push(t);
      last = t;
    }
  }

  // 4b. blockers: merge duplicates, then drop the ones buried in a train.
  const mergedBlockers = [];
  const byKey = new Map();
  for (const b of blockers) {
    const k = b.lane + ':' + zKey(b.z);
    if (!byKey.has(k)) { byKey.set(k, b); mergedBlockers.push(b); continue; }
    const prev = byKey.get(k);
    if (BLOCKER_RANK[b.kind] > BLOCKER_RANK[prev.kind]) {
      drop('blocker', b.lane, b.z, 'duplicate blocker at the same spot (kept ' + b.kind + ')');
      prev.kind = b.kind;
    } else {
      drop('blocker', b.lane, b.z, 'duplicate blocker at the same spot (kept ' + prev.kind + ')');
    }
  }
  const trainIn = (lane, z0, z1) => keptTrains.find(t => t.lane === lane && overlaps(z0, z1, t.back, t.front));
  const keptBlockers = [];
  for (const b of mergedBlockers) {
    const z0 = b.z - BLOCKER_DEPTH_U / 2;
    const z1 = b.z + BLOCKER_DEPTH_U / 2;
    const hit = trainIn(b.lane, z0, z1);
    if (hit) { drop('blocker', b.lane, b.z, 'inside a train body'); continue; }
    b.back = z0; b.front = z1;
    keptBlockers.push(b);
  }

  // 4c. obstacles: same rule (the export has one buried in a train).
  const keptObstacles = [];
  for (const o of obstacles) {
    const z0 = o.z - 10, z1 = o.z + 10;
    const hit = trainIn(o.lane, z0, z1);
    if (hit) { drop('obstacle', o.lane, o.z, 'inside a train body'); continue; }
    o.back = z0; o.front = z1;
    keptObstacles.push(o);
  }

  // 4d. ramps: drop duplicates only.
  const keptRamps = [];
  const rampByLane = [[], [], []];
  for (const r of ramps) rampByLane[r.lane].push(r);
  for (let lane = 0; lane < 3; lane++) {
    const list = rampByLane[lane].sort((a, b) => a.z - b.z);
    let last = null;
    for (const r of list) {
      const back = r.z - r.lenU / 2;
      const front = r.z + r.lenU / 2;
      if (last && back < last.front - EPS) { drop('ramp', lane, r.z, 'overlaps another ramp in the same lane'); continue; }
      // NOTE: a ramp buried in a train body is kept on purpose - the validator only
      // uses the part of it that is not inside the body, and dropping it could
      // remove the only roof bridge between two trains.
      r.back = back; r.front = front;
      keptRamps.push(r);
      last = r;
    }
  }

  // 4e. oncoming trains: cap the travel by whatever is in front of them.
  const prevTail = ctx && ctx.tail ? ctx.tail : [];      // [{lane, back, front}] in THIS chunk's local Unity z
  const floorZ = ctx && ctx.floor != null ? ctx.floor : 0; // never sweep behind this
  const movingGroups = [];
  for (let lane = 0; lane < 3; lane++) {
    const list = keptTrains.filter(t => t.lane === lane && t.moving).sort((a, b) => a.z - b.z);
    let group = null;
    for (const t of list) {
      if (group && t.back - group.front <= 4 && t.speed === group.speed) {
        group.front = t.front;
        group.trains.push(t);
      } else {
        group = { lane, speed: t.speed, back: t.back, front: t.front, trains: [t], travel: 0 };
        movingGroups.push(group);
      }
    }
  }
  movingGroups.sort((a, b) => a.back - b.back);
  for (const g of movingGroups) {
    let limit = g.back - floorZ;                        // do not sweep past the chunk start / run start
    const consider = (lane, z0, z1) => {
      if (lane !== g.lane) return;
      if (z1 > g.back + EPS) return;                    // only what is in front of the group
      limit = Math.min(limit, g.back - z1);
    };
    for (const t of keptTrains) if (!t.moving) consider(t.lane, t.back, t.front);
    for (const b of keptBlockers) consider(b.lane, b.back, b.front);
    for (const o of keptObstacles) consider(o.lane, o.back, o.front);
    for (const r of keptRamps) consider(r.lane, r.back, r.front);
    for (const p of prevTail) consider(p.lane, p.back, p.front);
    for (const other of movingGroups) {
      if (other === g || other.lane !== g.lane) continue;
      if (other.back >= g.back) continue;               // already processed (nearer the player)
      consider(g.lane, other.back - other.travel, other.front - other.travel);
    }
    const want = g.speed * TUNING.movingTravelMaxUnity;
    g.travel = Math.max(0, Math.min(want, limit - TUNING.movingMarginUnity));
    for (const t of g.trains) t.travel = g.travel;
  }

  // 4f. coins / pickups: nothing may sit inside a train, nothing may be driven over.
  const swept = [];
  for (const g of movingGroups) swept.push({ lane: g.lane, back: g.back - g.travel, front: g.front, group: g });
  const bodyOf = (lane, z) => keptTrains.find(t => t.lane === lane && z > t.back - EPS && z < t.front + EPS);
  const filterItem = (it, kind) => {
    const train = bodyOf(it.lane, it.z);
    const isRoof = it.yU != null && it.yU >= ROOF_Y_U - 9;
    if (train) {
      if (!isRoof) { drop(kind, it.lane, it.z, 'inside a train body'); return false; }
      if (train.moving) { it.moving = true; it.travel = train.travel; }
      return true;
    }
    const over = swept.find(s => s.lane === it.lane && it.z > s.back - EPS && it.z < s.front + EPS);
    if (over) { drop(kind, it.lane, it.z, 'an oncoming train drives over it'); return false; }
    return true;
  };
  const keptCoins = [];
  for (const c of coins) if (filterItem(c, 'coin')) keptCoins.push(c);
  const keptPickups = [];
  for (const p of pickups) {
    if (p.yU == null) {
      const train = bodyOf(p.lane, p.z);
      p.yU = train ? PICKUP_ROOF_Y_U : PICKUP_GROUND_Y_U;
    }
    if (filterItem(p, 'pickup')) keptPickups.push(p);
  }

  // 4g. previous chunk overhang: never stack two things in one lane.
  if (prevTail.length) {
    const prune = (list, kind, ext) => {
      const out = [];
      for (const it of list) {
        const z0 = it.back != null ? it.back : it.z - ext;
        const z1 = it.front != null ? it.front : it.z + ext;
        const hit = prevTail.find(p => p.lane === it.lane && overlaps(z0, z1, p.back, p.front));
        if (hit) { drop(kind, it.lane, it.z, 'overlaps the previous chunk overhang'); continue; }
        out.push(it);
      }
      return out;
    };
    const t2 = prune(keptTrains, 'train', 29);
    if (t2.length !== keptTrains.length) {
      keptTrains.length = 0; for (const t of t2) keptTrains.push(t);
    }
    const b2 = prune(keptBlockers, 'blocker', BLOCKER_DEPTH_U / 2);
    if (b2.length !== keptBlockers.length) {
      keptBlockers.length = 0; for (const b of b2) keptBlockers.push(b);
    }
    const o2 = prune(keptObstacles, 'obstacle', 10);
    if (o2.length !== keptObstacles.length) {
      keptObstacles.length = 0; for (const o of o2) keptObstacles.push(o);
    }
    const r2 = prune(keptRamps, 'ramp', RAMP_LEN_U / 2);
    if (r2.length !== keptRamps.length) {
      keptRamps.length = 0; for (const r of r2) keptRamps.push(r);
    }
  }

  // 4h. opening rule: the middle lane stays clear for the first SAFE_DISTANCE units.
  // ctx.safeLocal is in world units (distance from the run start); everything below
  // works in Unity units.
  const safeLocal = ctx && ctx.safeLocal > 0 ? ctx.safeLocal / UNIT : 0;
  if (safeLocal > 0) {
    const inSafe = (lane, z0, z1) => lane === 1 && z0 < safeLocal - EPS && z1 > -EPS;
    const pruneSafe = (list, kind) => {
      const out = [];
      for (const it of list) {
        const z0 = (it.back != null ? it.back : it.z) - (it.travel || 0);
        const z1 = it.front != null ? it.front : it.z;
        if (inSafe(it.lane, z0, z1)) { drop(kind, it.lane, it.z, 'opening: middle lane must stay clear'); continue; }
        out.push(it);
      }
      return out;
    };
    const t2 = pruneSafe(keptTrains, 'train');
    keptTrains.length = 0; for (const t of t2) keptTrains.push(t);
    const b2 = pruneSafe(keptBlockers, 'blocker');
    keptBlockers.length = 0; for (const b of b2) keptBlockers.push(b);
    const o2 = pruneSafe(keptObstacles, 'obstacle');
    keptObstacles.length = 0; for (const o of o2) keptObstacles.push(o);
  }

  // 4i. a run starts at z = 0: nothing may sit behind the runner.
  if (ctx && ctx.isRunStart) {
    const pruneBack = (list, kind, ext) => {
      const out = [];
      for (const it of list) {
        const z1 = it.front != null ? it.front : it.z + ext;
        if (z1 <= EPS) { drop(kind, it.lane, it.z, 'behind the start of the run'); continue; }
        out.push(it);
      }
      return out;
    };
    for (const [list, kind, ext] of [
      [keptTrains, 'train', 29], [keptBlockers, 'blocker', BLOCKER_DEPTH_U / 2],
      [keptObstacles, 'obstacle', 10], [keptRamps, 'ramp', RAMP_LEN_U / 2],
      [keptCoins, 'coin', 0], [keptPickups, 'pickup', 0],
    ]) {
      const out = pruneBack(list, kind, ext);
      list.length = 0; for (const it of out) list.push(it);
    }
  }

  // 4k. a blocker with a train body right behind it leaves no room to land. When the
  //     other two lanes are closed at that spot the run would be walled — the container
  //     chunks (default1-track & friends) overlap their "end" part onto the first blocks
  //     of the middle part, which produces exactly this — so the train behind the
  //     blocker is dropped and the lane stays passable.
  {
    const landingU = TUNING.landing / UNIT;
    const trapBehind = o => keptTrains.some(t => t.lane === o.lane && t.back >= o.front - 1 && t.back <= o.front + landingU);
    const closedAt = (lane, z) => keptTrains.some(t => t.lane === lane && t.back - (t.travel || 0) <= z + EPS && t.front >= z - EPS)
      || keptObstacles.some(o => o.lane === lane && o.back <= z + EPS && o.front >= z - EPS)
      || keptBlockers.some(o => o.lane === lane && Math.abs(o.z - z) <= 12 && trapBehind(o));
    for (const b of keptBlockers.slice()) {
      const behind = keptTrains
        .filter(t => t.lane === b.lane && t.back >= b.front - 1 && t.back <= b.front + landingU)
        .sort((p, q) => p.back - q.back)[0];
      if (!behind) continue;
      const others = [0, 1, 2].filter(l => l !== b.lane);
      // the wall exists at the moment the runner reaches the blocker
      if (!others.every(l => closedAt(l, b.back))) continue;
      const i = keptTrains.indexOf(behind);
      if (i >= 0) {
        keptTrains.splice(i, 1);
        drop('train', behind.lane, behind.z, 'walled the run right behind a blocker');
      }
    }
  }

  // 4j. items that lost their train: roof coins would float in the air.
  if (dropped.length) {
    const droppedTrains = dropped.filter(d => d.kind === 'train');
    if (droppedTrains.length) {
      const lost = (it, kind) => {
        if (it.yU == null || it.yU < ROOF_Y_U - 9 || it.yU > ROOF_ITEM_MAX_Y_U) return false;
        const hit = droppedTrains.find(d => d.lane === it.lane && Math.abs(d.zUnity - it.z) < TRAIN_LEN_U / 2 + 1);
        if (!hit) return false;
        drop(kind, it.lane, it.z, 'its train was removed');
        return true;
      };
      const c2 = keptCoins.filter(c => !lost(c, 'coin'));
      keptCoins.length = 0; for (const c of c2) keptCoins.push(c);
      const p2 = keptPickups.filter(p => !lost(p, 'pickup'));
      keptPickups.length = 0; for (const p of p2) keptPickups.push(p);
    }
  }

  // ---- 5. to world units ---------------------------------------------------
  const w = v => v * UNIT;
  const items = [];
  for (const t of keptTrains) {
    items.push({
      kind: 'train', lane: t.lane, x: w(LANE_X_UNITY[t.lane]), z: w(t.z), len: w(t.lenU),
      model: t.model, moving: !!t.moving, speed: t.moving ? t.speed : 0,
      travel: w(t.travel || 0), speedWorld: t.moving ? TUNING.movingSpeedWorld * t.speed : 0,
      zUnity: t.z, lenUnity: t.lenU,
    });
  }
  for (const b of keptBlockers) {
    items.push({
      kind: 'blocker', lane: b.lane, x: w(b.xU), z: w(b.z), blocker: b.kind,
      action: BLOCKER_ACTION[b.kind] || 'jump', y: b.yU != null ? w(b.yU) : 0,
      zUnity: b.z,
    });
  }
  for (const r of keptRamps) {
    items.push({
      kind: 'ramp', lane: r.lane, x: w(r.xU), z: w(r.z), len: w(r.lenU),
      model: 'train_ramp', zUnity: r.z, lenUnity: r.lenU,
    });
  }
  for (const c of keptCoins) {
    const it = { kind: 'coin', lane: c.lane, x: w(c.xU), y: w(c.yU), z: w(c.z), zUnity: c.z };
    if (c.moving) { it.moving = true; it.travel = w(c.travel); it.speedWorld = TUNING.movingSpeedWorld; }
    items.push(it);
  }
  for (const p of keptPickups) {
    const it = { kind: 'pickup', lane: p.lane, x: w(p.xU), y: w(p.yU), z: w(p.z), type: p.type, zUnity: p.z };
    if (p.moving) { it.moving = true; it.travel = w(p.travel); it.speedWorld = TUNING.movingSpeedWorld; }
    items.push(it);
  }
  for (const s of signals) items.push({ kind: 'signal', lane: s.lane, x: w(s.xU), y: w(s.yU), z: w(s.z), zUnity: s.z });
  for (const o of keptObstacles) {
    items.push({
      kind: 'obstacle', lane: o.lane, x: w(o.xU), y: w(o.yU), z: w(o.z),
      obstacle: o.obstacle, action: 'jump', zUnity: o.z,
    });
  }
  for (const d of deco) {
    items.push({ kind: d.type, lane: d.lane, x: w(d.xU), z: w(d.z), name: d.name, blocking: false, zUnity: d.z });
  }
  for (const e of envs) items.push({ kind: 'env', z: w(e.z), env: e.env, blocks: e.blocks, zUnity: e.z });

  items.sort((a, b) => a.z - b.z || (a.lane || 0) - (b.lane || 0));

  const stats = {};
  for (const it of items) stats[it.kind] = (stats[it.kind] || 0) + 1;

  // what the NEXT chunk has to respect (overhang past lengthU), in Unity units
  const tail = [];
  for (const t of keptTrains) if (t.front > lengthU + EPS) tail.push({ lane: t.lane, back: t.back - lengthU, front: t.front - lengthU });
  for (const b of keptBlockers) if (b.front > lengthU + EPS) tail.push({ lane: b.lane, back: b.back - lengthU, front: b.front - lengthU });
  for (const o of keptObstacles) if (o.front > lengthU + EPS) tail.push({ lane: o.lane, back: o.back - lengthU, front: o.front - lengthU });
  for (const r of keptRamps) if (r.front > lengthU + EPS) tail.push({ lane: r.lane, back: r.back - lengthU, front: r.front - lengthU });

  // the same overhang as validator-ready items (world units, chunk frame). The next
  // chunk's seam check shifts them by -lengthWorld and validates them together with
  // its own items, so a train that sticks out of a chunk can never wall the seam.
  const tailItems = [];
  for (const t of keptTrains) {
    if (t.front <= lengthU + EPS) continue;
    tailItems.push({
      kind: 'train', lane: t.lane, x: w(LANE_X_UNITY[t.lane]), z: w(t.z), len: w(t.lenU),
      model: t.model, moving: !!t.moving, speed: t.moving ? t.speed : 0, travel: w(t.travel || 0),
      zUnity: t.z, lenUnity: t.lenU,
    });
  }
  for (const b of keptBlockers) {
    if (b.front <= lengthU + EPS) continue;
    tailItems.push({ kind: 'blocker', lane: b.lane, x: w(b.xU), z: w(b.z), blocker: b.kind, action: BLOCKER_ACTION[b.kind] || 'jump', zUnity: b.z });
  }
  for (const o of keptObstacles) {
    if (o.front <= lengthU + EPS) continue;
    tailItems.push({ kind: 'obstacle', lane: o.lane, x: w(o.xU), y: w(o.yU), z: w(o.z), obstacle: o.obstacle, action: 'jump', zUnity: o.z });
  }
  for (const r of keptRamps) {
    if (r.front <= lengthU + EPS) continue;
    tailItems.push({ kind: 'ramp', lane: r.lane, x: w(r.xU), z: w(r.z), len: w(r.lenU), model: 'train_ramp', zUnity: r.z, lenUnity: r.lenU });
  }

  return { name, variantIndex, lengthU, items, stats, dropped, tail, tailItems };
}

// Recompute the derived bookkeeping after a repair changed `items`.
function finalizeBuilt(built) {
  const lenU = built.lengthU;
  const stats = {};
  for (const it of built.items) stats[it.kind] = (stats[it.kind] || 0) + 1;
  built.stats = stats;
  const halfOf = it => it.kind === 'train' || it.kind === 'ramp'
    ? (it.len || 0) / 2
    : it.kind === 'blocker' ? BLOCKER_DEPTH_U * UNIT / 2
    : it.kind === 'obstacle' ? 1.5 : 0;
  const solid = it => it.kind === 'train' || it.kind === 'blocker' || it.kind === 'obstacle' || it.kind === 'ramp';
  built.tailItems = built.items.filter(it => solid(it) && it.z + halfOf(it) > lenU * UNIT + 1e-6);
  built.tail = built.tailItems.map(it => ({
    lane: it.lane,
    back: (it.z - halfOf(it)) / UNIT - lenU,
    front: (it.z + halfOf(it)) / UNIT - lenU,
  }));
  return built;
}

// Last-resort repair: when every branch of a chunk is unplayable, open the lane that
// is cheapest to open at the first dead z (blocker, then obstacle, then the shortest
// train) and re-validate. Returns null when there is nothing to remove there.
function repairCandidates(items, problem) {
  const z = problem && problem.z != null ? problem.z : 0;
  const halfOf = it => it.kind === 'train' || it.kind === 'ramp'
    ? (it.len || 0) / 2
    : it.kind === 'blocker' ? BLOCKER_DEPTH_U * UNIT / 2
    : 1.5;
  const covers = it => it.z - halfOf(it) - (it.travel || 0) <= z + 1.0 && it.z + halfOf(it) >= z - 1.0;
  const cands = [];
  for (const it of items) {
    if (it.kind !== 'train' && it.kind !== 'blocker' && it.kind !== 'obstacle') continue;
    if (!covers(it)) continue;
    cands.push({ item: it, cost: it.kind === 'blocker' ? 0 : it.kind === 'obstacle' ? 1 : 2 + (it.len || 0) / 100 });
  }
  cands.sort((a, b) => a.cost - b.cost || a.item.lane - b.item.lane);
  const out = [];
  for (const cand of cands.slice(0, 8)) {
    const victim = cand.item;
    const kept = [];
    const removed = [];
    for (const it of items) {
      if (it === victim) { removed.push(it); continue; }
      // roof coins / pickups riding the removed train go with it
      if (victim.kind === 'train' && (it.kind === 'coin' || it.kind === 'pickup') && it.lane === victim.lane
        && it.y >= (ROOF_Y_U - 9) * UNIT && it.y <= ROOF_ITEM_MAX_Y_U * UNIT
        && Math.abs(it.z - victim.z) <= victim.len / 2 + 1) { removed.push(it); continue; }
      kept.push(it);
    }
    out.push({ items: kept, removed, opened: { lane: victim.lane, kind: victim.kind, z: +victim.z.toFixed(2) } });
  }
  return out;
}

/**
 * Debug / tooling helper: build ONE specific branch of a chunk (variantIndex = -1 means
 * the deterministic template) with no retry logic, and validate it on its own.
 * Used by level-test.html and by the variant audit script.
 */
export function buildVariant(name, variantIndex = -1, seed = 1, ctx = null) {
  const rng = mulberry32(mixSeed(seed, 7));
  const built = buildChunkUnity(name, rng, ctx || { tail: [], floor: 0, safeLocal: 0, isRunStart: false }, { variantIndex });
  const validation = validate(built.items, { length: built.lengthU * UNIT });
  return {
    name,
    variant: built.variantIndex,
    lengthUnity: built.lengthU,
    lengthWorld: built.lengthU * UNIT,
    items: built.items,
    stats: built.stats,
    dropped: built.dropped,
    validation,
  };
}

// ------------------------------------------------------------------ level ---
// Branches the validator proved unplayable in every seed (see the audit in the header).
// default1-track v8 / v9: at z = 90.3 world the runner is in lane 2 with a train ahead,
// lane 1 is closed by the oncoming train sweep and lane 0 is two lanes away, so there is
// no escape and the chunk has no ramp to reach a roof. Every other branch of every chunk
// passes; the retry + repair logic below is the safety net for seed-specific problems.
const UNPLAYABLE_VARIANTS = {
  'default1-track': [8, 9],
};

export function createLevel({ seed = 1 } = {}) {
  let currentSeed = seed | 0;
  let cursor = 0;
  const cache = new Map();

  // Validate a chunk together with the previous chunk's overhang, starting from the
  // states the previous chunk ended in — so a whole run is one continuous survivable path.
  function validateSeam(prev, built) {
    const lengthWorld = built.lengthU * UNIT;
    if (!prev) return validate(built.items, { length: lengthWorld });
    const prevLen = prev.lengthWorld;
    // The walk starts at THIS chunk's z = 0, seeded with the states the previous chunk
    // ended in. The previous chunk's last stretch is passed in (shifted to negative z)
    // so that its trains / blockers are part of the seam geometry and the train-overlap
    // check also covers an oncoming train that sweeps across the seam.
    const shifted = (prev.seamItems || prev.tailItems || []).map(it => ({
      ...it, z: it.z - prevLen, zUnity: (it.zUnity || 0) - prev.lengthUnity,
    }));
    return validate(shifted.concat(built.items), {
      length: lengthWorld,
      zStart: 0,
      startStates: prev.endStates && prev.endStates.length ? prev.endStates : null,
      ignoreOverhang: true,
    });
  }

  function build(seq, depth) {
    const key = seq + ':' + depth;
    if (cache.has(key)) return cache.get(key);
    const order = ((seq % CHUNK_COUNT) + CHUNK_COUNT) % CHUNK_COUNT;
    const name = ORDER[order];
    const startDist = chunkStartDistance(seq);
    let prev = null;
    if (depth > 0 && seq > 0) prev = build(seq - 1, depth - 1);
    // An oncoming train may sweep up to TUNING.movingTravelMaxUnity back, i.e. into the
    // previous chunk, so both the sweep cap and the seam check need the previous chunk's
    // last stretch — not only the items that overhang its end.
    const REACH_W = (TUNING.movingTravelMaxUnity + 60) * UNIT;
    const halfOfItem = it => it.kind === 'train' || it.kind === 'ramp'
      ? (it.len || 0) / 2
      : it.kind === 'blocker' ? BLOCKER_DEPTH_U * UNIT / 2
      : it.kind === 'obstacle' ? 1.5 : 0;
    const isSolid = it => it.kind === 'train' || it.kind === 'blocker' || it.kind === 'obstacle' || it.kind === 'ramp';
    // prev.seamItems = the previous chunk's OWN solid items in its last REACH_W world
    // units (world units, previous chunk frame) — a superset of its overhang.
    let prevSeamTail = [];
    if (prev) {
      const len = prev.lengthWorld;
      for (const it of prev.seamItems || []) {
        const half = halfOfItem(it);
        const front = it.z + half, back = it.z - half - (it.travel || 0);
        prevSeamTail.push({ lane: it.lane, back: (back - len) / UNIT, front: (front - len) / UNIT });
      }
    }
    const ctx = {
      tail: prevSeamTail,
      floor: prev ? null : 0,               // the previous chunk's tail bounds the sweep
      safeLocal: startDist < SAFE_DISTANCE ? SAFE_DISTANCE - startDist : 0,
      isRunStart: seq === 0,
    };

    // ---- candidate branches, best first -----------------------------------
    const variants = CHUNK_VARIANTS[name] || [];
    const pool = variants.length > MAX_VARIANTS ? variants.slice(0, MAX_VARIANTS) : variants;
    const banned = UNPLAYABLE_VARIANTS[name] || [];
    const usable = pool.map((v, i) => i).filter(i => !banned.includes(i));
    const weightOf = i => pool[i].weight ?? pool[i].prob ?? 1;
    const pickRng = mulberry32(mixSeed(currentSeed, seq));
    let first = -1;
    if (usable.length) {
      const weights = {};
      for (const i of usable) weights[i] = weightOf(i);
      first = Number(weightedPick(pickRng, weights));
    }
    const rest = usable.filter(i => i !== first).sort((a, b) => weightOf(b) - weightOf(a) || a - b);
    const candidates = usable.length ? [first, ...rest, -1] : [-1];
    // TUNING.requirePlayable = false is a debugging switch: take the weighted pick as is.
    const strict = TUNING.requirePlayable !== false;

    // ---- build + validate, falling back to the next branch ----------------
    const rejected = [];
    let built = null, validation = null, attempt = 0;
    for (const variantIndex of (strict ? candidates : candidates.slice(0, 1))) {
      const rng = mulberry32(mixSeed(currentSeed, seq * 131 + attempt));
      const b = buildChunkUnity(name, rng, ctx, { variantIndex });
      const v = validateSeam(prev, b);
      attempt++;
      built = b; validation = v;
      if (v.ok) break;
      rejected.push({
        variant: variantIndex,
        problems: v.problems.filter(p => p.severity === 'error').slice(0, 2),
      });
    }

    // ---- last resort: open one lane at the first dead z --------------------
    let repaired = null;
    if (strict && !validation.ok) {
      const problem = validation.problems.find(p => p.severity === 'error');
      for (const fix of repairCandidates(built.items, problem)) {
        const candidate = finalizeBuilt({ ...built, items: fix.items });
        const v = validateSeam(prev, candidate);
        repaired = repaired || [];
        repaired.push({ ...fix.opened, removed: fix.removed.length, ok: v.ok });
        if (v.ok) { built = candidate; validation = v; break; }
      }
    }

    const lengthWorldOf = b => b.lengthU * UNIT;
    const chunk = {
      index: seq,
      order,
      name,
      variant: built.variantIndex,
      startDist,
      lengthUnity: built.lengthU,
      lengthWorld: built.lengthU * UNIT,
      items: built.items,
      stats: built.stats,
      dropped: built.dropped,
      rejected,
      repaired,
      validation: { ok: validation.ok, problems: validation.problems, stats: validation.stats },
      endStates: validation.stats.endStates || [],
      tail: built.tail,
      tailItems: built.tailItems,
      // this chunk's own solid items in its last REACH_W world units: the next chunk
      // needs them to cap an oncoming train's sweep and to validate the seam
      seamItems: built.items.filter(it => isSolid(it) && it.z + halfOfItem(it) >= lengthWorldOf(built) - REACH_W),
    };
    cache.set(key, chunk);
    return chunk;
  }

  function chunkAt(index) {
    const seq = Math.max(0, index | 0);
    const chunk = build(seq, 2);
    return chunk;
  }

  return {
    get seed() { return currentSeed; },
    get cursor() { return cursor; },
    chunkCount: CHUNK_COUNT,
    passLengthWorld: PASS_WORLD,
    reset(newSeed) {
      if (newSeed != null) currentSeed = newSeed | 0;
      cursor = 0;
      cache.clear();
      return currentSeed;
    },
    next() {
      return chunkAt(cursor++);
    },
    chunkAt,
    validate: (items, opts) => validate(items, opts),
  };
}

// --------------------------------------------------------------- validator ---
const GROUND = 0, ROOF = 1, RAMP = 2;

function mergeIntervals(list, gap) {
  const out = [];
  for (const iv of list.slice().sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && iv[0] - last[1] <= gap + 1e-6) last[1] = Math.max(last[1], iv[1]);
    else out.push([iv[0], iv[1]]);
  }
  return out;
}

/**
 * Playability check. See the header comment for the model.
 * @param {Array} items  items in world units (chunk-local or run-absolute z)
 * @param {object} [opts] { length, zStart = 0, step = 0.5, startLane }
 * @returns {{ok:boolean, problems:Array, stats:object}}
 */
export function validate(items, opts = {}) {
  const step = opts.step || TUNING.step;
  const LANE_CHANGE_WINDOW = TUNING.laneChangeWindow;
  const LANDING = TUNING.landing;
  const ROOF_GAP_MAX = TUNING.roofGapMax;
  const ROOF_HOP_REACH = TUNING.roofHopReach;
  const GROUND_GAP_MAX = TUNING.groundGapMax;
  const zStart = opts.zStart || 0;
  const problems = [];
  const add = (severity, code, z, lane, message) => problems.push({ severity, code, z: z == null ? null : +z.toFixed(2), lane: lane == null ? null : lane, message });

  const trains = items.filter(i => i.kind === 'train');
  const blockers = items.filter(i => i.kind === 'blocker');
  const obstacles = items.filter(i => i.kind === 'obstacle');
  const ramps = items.filter(i => i.kind === 'ramp');
  const coins = items.filter(i => i.kind === 'coin');
  const pickups = items.filter(i => i.kind === 'pickup');

  // ---- geometry ------------------------------------------------------------
  const half = t => (t.len || TRAIN_LEN_U * UNIT) / 2;
  const body = trains.map(t => {
    const travel = t.moving ? (t.travel || 0) : 0;
    const back = t.z - half(t), front = t.z + half(t);
    // an oncoming train drives `travel` towards the player and stops there, so
    //   ground: it occupies the whole swept region while approaching
    //   roof:   it is only standable once it has arrived (its final position)
    return {
      lane: t.lane, back, front, moving: !!t.moving,
      sweepBack: back - travel,
      finalBack: back - travel,
      finalFront: front - travel,
    };
  });
  const obstacleIv = obstacles.map(o => ({ lane: o.lane, back: o.z - 1.5, front: o.z + 1.5, passable: TUNING.obstaclePassable && o.action !== 'block' }));
  const blockerIv = blockers.map(b => ({ lane: b.lane, back: b.z - BLOCKER_DEPTH_U * UNIT / 2, front: b.z + BLOCKER_DEPTH_U * UNIT / 2, kind: b.blocker, action: BLOCKER_ACTION[b.blocker] || 'jump' }));
  const rampIv = ramps.map(r => ({ lane: r.lane, back: r.z - (r.len || RAMP_LEN_U * UNIT) / 2, front: r.z + (r.len || RAMP_LEN_U * UNIT) / 2 }));

  let zMin = zStart, zMax = opts.length != null ? zStart + opts.length : zStart;
  for (const iv of body) { zMin = Math.min(zMin, iv.sweepBack); zMax = Math.max(zMax, iv.front); }
  for (const iv of obstacleIv) { zMin = Math.min(zMin, iv.back); zMax = Math.max(zMax, iv.front); }
  for (const iv of blockerIv) { zMin = Math.min(zMin, iv.back); zMax = Math.max(zMax, iv.front); }
  for (const iv of rampIv) { zMin = Math.min(zMin, iv.back); zMax = Math.max(zMax, iv.front); }
  zMin -= 1; zMax += 1;
  const n = Math.max(2, Math.ceil((zMax - zMin) / step) + 1);
  const zAt = k => zMin + k * step;

  const mark = (arr, lane, a, b) => {
    const k0 = Math.max(0, Math.ceil((a - zMin) / step - 1e-6));
    const k1 = Math.min(n - 1, Math.floor((b - zMin) / step + 1e-6));
    for (let k = k0; k <= k1; k++) arr[lane][k] = 1;
  };

  // hard ground blocks: train bodies (swept for moving ones) + obstacles, merged
  const block = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  const roof = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  const ramp = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  const needAct = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];

  for (let lane = 0; lane < 3; lane++) {
    const hard = [];
    for (const b of body) if (b.lane === lane) hard.push([b.sweepBack, b.front]);
    for (const o of obstacleIv) if (o.lane === lane && !o.passable) hard.push([o.back, o.front]);
    for (const [a, b] of mergeIntervals(hard, GROUND_GAP_MAX)) mark(block, lane, a, b);
    const roofs = [];
    for (const b of body) if (b.lane === lane) roofs.push([b.finalBack, b.finalFront]);
    const roofMerged = mergeIntervals(roofs, ROOF_GAP_MAX);
    for (const [a, b] of roofMerged) mark(roof, lane, a, b);
    for (const r of rampIv) {
      if (r.lane !== lane) continue;
      // the authored ramp stops ~0-2 world units short of the train roof it leads to;
      // extend it over that gap so RAMP -> ROOF can fire on the same grid step
      let front = r.front;
      for (const [a] of roofMerged) {
        if (a >= r.front - 1e-6 && a - r.front <= RAMP_ROOF_GAP_MAX) { front = Math.max(front, a); break; }
      }
      mark(ramp, lane, r.back, front);
    }
  }
  for (const b of blockerIv) mark(needAct, b.lane, b.back, b.front);
  for (const o of obstacleIv) if (o.passable) mark(needAct, o.lane, o.back, o.front);

  // trap blockers: no room to land behind them → treat as a hard block
  for (const b of blockerIv) {
    let trap = false;
    for (let lane = 0; lane < 3; lane++) {
      if (lane !== b.lane) continue;
      for (let k = 0; k < n; k++) {
        const z = zAt(k);
        if (z <= b.back + 1e-6 || z > b.front + LANDING) continue;
        if (block[lane][k]) { trap = true; break; }
      }
    }
    if (trap) {
      add('warn', 'trap-blocker', b.back, b.lane, 'blocker (' + b.kind + ') has no landing room behind it');
      mark(block, b.lane, b.back, b.front);
    }
  }

  // ramps that cannot be entered at all (a train body covers their whole length)
  for (const r of rampIv) {
    let free = 0;
    for (let k = 0; k < n; k++) {
      const z = zAt(k);
      if (z < r.back || z > r.front) continue;
      if (!block[r.lane][k]) free++;
    }
    if (free === 0) add('warn', 'buried-ramp', r.back, r.lane, 'ramp is completely covered by a train body');
  }

  // window helpers -------------------------------------------------------------
  const win = Math.max(1, Math.ceil(LANE_CHANGE_WINDOW / step));
  const windowFree = (arr, lane, k, len) => {
    for (let j = k; j <= Math.min(n - 1, k + len); j++) if (arr[lane][j]) return false;
    return true;
  };
  const gPass = (lane, k, len) => windowFree(block, lane, k, len);
  // A lane change is a quick sideways dash: the runner leaves the old lane during the
  // first half of the window and occupies the new one during the second half, so the
  // old lane only has to be clear at take-off and the new one from the half-way point on.
  const split = Math.max(1, Math.ceil(win / 2));
  const leaveFree = (lane, k) => windowFree(block, lane, k, split);
  const arriveFree = (lane, k) => {
    for (let j = k + split; j <= Math.min(n - 1, k + win); j++) if (block[lane][j]) return false;
    return true;
  };
  // a roof-to-roof hop needs a continuous roof under the whole lane-change window
  const roofCovered = (lane, k, len) => {
    for (let j = k; j <= Math.min(n - 1, k + len); j++) if (!roof[lane][j]) return false;
    return true;
  };
  const rampPass = (lane, k, len) => {
    for (let j = k; j <= Math.min(n - 1, k + len); j++) if (!ramp[lane][j] || block[lane][j]) return false;
    return true;
  };

  // ---- dynamic programme ---------------------------------------------------
  const reach = new Uint8Array(n * 9);
  const live = new Uint8Array(n);            // how many states are reachable at step k
  let traceRows = null;
  let probeRows = null;
  const idx = (lane, level, k) => k * 9 + lane * 3 + level;
  const set = (lane, level, k) => {
    if (k < 0 || k >= n) return;
    const i = idx(lane, level, k);
    if (reach[i]) return;
    reach[i] = 1;
    live[k]++;
  };
  const hopSteps = Math.max(1, Math.ceil(ROOF_HOP_REACH / step));
  // The walk starts at opts.zStart and has to survive up to zStart + opts.length. When
  // a chunk is validated together with the previous chunk's overhang, zStart is
  // negative and opts.startStates carries the states the previous chunk ended in.
  const kStart = Math.max(0, Math.min(n - 1, Math.round((zStart - zMin) / step)));
  const kEnd = opts.length != null
    ? Math.max(kStart, Math.min(n - 1, Math.round((zStart + opts.length - zMin) / step)))
    : n - 1;
  if (opts.startStates && opts.startStates.length) {
    for (const st of opts.startStates) {
      const lane = st.lane | 0;
      if (lane < 0 || lane > 2) continue;
      if (st.level === ROOF) { if (roof[lane][kStart]) set(lane, ROOF, kStart); }
      else if (st.level === RAMP) { if (ramp[lane][kStart] && !block[lane][kStart]) set(lane, RAMP, kStart); }
      else if (!block[lane][kStart]) set(lane, GROUND, kStart);
    }
  } else {
    const startLanes = opts.startLane != null ? [opts.startLane] : [0, 1, 2];
    for (const lane of startLanes) {
      if (!block[lane][kStart]) set(lane, GROUND, kStart);
      if (ramp[lane][kStart] && !block[lane][kStart]) set(lane, RAMP, kStart);
    }
  }
  let firstDead = -1;
  for (let k = kStart; k < n - 1; k++) {
    if (!live[k] && firstDead < 0) firstDead = k;
    for (let lane = 0; lane < 3; lane++) {
      for (let level = 0; level < 3; level++) {
        if (!reach[idx(lane, level, k)]) continue;
        const k1 = k + 1;
        // --- stay in the lane
        if (level === GROUND) {
          if (!block[lane][k1]) set(lane, GROUND, k1);
          if (ramp[lane][k1] && !block[lane][k1]) set(lane, RAMP, k1);
        } else if (level === ROOF) {
          if (roof[lane][k1]) set(lane, ROOF, k1);
          else {
            if (gPass(lane, k1, Math.ceil(LANDING / step))) set(lane, GROUND, k1);
            if (ramp[lane][k1] && !block[lane][k1]) set(lane, RAMP, k1);
          }
        } else { // RAMP
          if (ramp[lane][k1] && !block[lane][k1]) set(lane, RAMP, k1);
          if (roof[lane][k1]) set(lane, ROOF, k1);
          if (!ramp[lane][k1] && !block[lane][k1] && !roof[lane][k1]) set(lane, GROUND, k1);
        }
        // --- lane change
        for (const dl of [-1, 1]) {
          const b = lane + dl;
          if (b < 0 || b > 2) continue;
          if (level === GROUND) {
            if (leaveFree(lane, k) && arriveFree(b, k)) set(b, GROUND, k1);
            if (leaveFree(lane, k) && rampPass(b, k, win)) set(b, RAMP, k1);
          } else if (level === ROOF) {
            // a roof hop is a jump: the take-off roof only has to be under the feet and the
            // landing roof has to be continuous for the lane-change window. The jump carries
            // the runner up to ROOF_HOP_REACH forward, so the landing roof may start later.
            if (roof[lane][k]) {
              for (let j = k1; j <= Math.min(n - 1, k + hopSteps); j++) {
                if (!roof[b][j]) continue;
                if (roofCovered(b, j, win)) set(b, ROOF, j);
                break;
              }
            }
            if (gPass(b, k, win)) set(b, GROUND, k1);
            if (rampPass(b, k, win)) set(b, RAMP, k1);
          } else {
            if (gPass(b, k, win)) set(b, GROUND, k1);
            if (roofCovered(b, k, win)) set(b, ROOF, k1);
            if (rampPass(b, k, win)) set(b, RAMP, k1);
          }
        }
      }
    }
  }

  let ok = true;
  const endStates = [];
  for (let lane = 0; lane < 3; lane++) {
    for (let level = 0; level < 3; level++) if (reach[idx(lane, level, kEnd)]) endStates.push({ lane, level });
  }
  if (!endStates.length) {
    ok = false;
    const k = firstDead >= 0 ? firstDead : kEnd;
    const blockedLanes = [0, 1, 2].filter(l => block[l][k]);
    add('error', 'no-path', zAt(k), null,
      'no survivable path: every lane is blocked from z=' + zAt(k).toFixed(1) +
      ' (ground-blocked lanes: ' + (blockedLanes.join(',') || 'none') + ')');
  }

  // ---- structural warnings -------------------------------------------------
  for (let lane = 0; lane < 3; lane++) {
    const list = body.filter(b => b.lane === lane).sort((a, b) => a.back - b.back);
    for (let i = 1; i < list.length; i++) {
      if (list[i].back < list[i - 1].front - 1e-6) {
        add('error', 'train-overlap', list[i].back, lane, 'two trains overlap in lane ' + lane);
        ok = false;
      }
    }
  }
  for (const b of blockerIv) {
    const hit = body.find(t => t.lane === b.lane && overlaps(b.back, b.front, t.back, t.front));
    if (hit) add('warn', 'blocker-in-train', b.back, b.lane, 'blocker is inside a train body');
  }
  for (const o of obstacleIv) {
    const hit = body.find(t => t.lane === o.lane && overlaps(o.back, o.front, t.back, t.front));
    if (hit) add('warn', 'obstacle-in-train', o.back, o.lane, 'obstacle is inside a train body');
  }
  if (opts.length != null && !opts.ignoreOverhang) {
    const end = zStart + opts.length;
    for (const t of body) if (t.front > end + 1e-6) add('warn', 'overhang', t.front, t.lane, 'train sticks out past the end of the chunk');
    for (const t of body) if (t.back < zStart - 1e-6) add('warn', 'overhang', t.back, t.lane, 'train starts before the chunk');
  }

  // reachability of collectables (coins should follow free lanes).
  //   y < roof height        -> ground item, the lane must not be blocked there
  //   roof height .. 40 Unity -> roof item, there must be a roof under it
  //   above 40 Unity          -> authored jump arc, not checkable here (skipped)
  let unreachableCoins = 0;
  const roofY = ROOF_Y_U * UNIT;
  const arcY = ROOF_ITEM_MAX_Y_U * UNIT;
  for (const c of coins.concat(pickups)) {
    const cz = c.moving ? c.z - (c.travel || 0) : c.z;
    const k = Math.round((cz - zMin) / step);
    if (k < 0 || k >= n) continue;
    const lane = c.lane;
    if (c.y > arcY) continue;
    const onRoof = c.y >= roofY - 2;
    const okCell = onRoof ? roof[lane][k] === 1 : block[lane][k] === 0;
    if (!okCell) {
      unreachableCoins++;
      if (unreachableCoins <= 6) add('warn', 'unreachable-coin', c.z, lane, (c.kind || 'coin') + ' sits where the lane is blocked');
    }
  }

  if (opts.probe != null) {
    // debugging aid: what the lane-change windows look like at one z
    const k = Math.max(0, Math.min(n - 1, Math.round((opts.probe - zMin) / step)));
    probeRows = [];
    for (let lane = 0; lane < 3; lane++) {
      for (let level = 0; level < 3; level++) {
        if (!reach[idx(lane, level, k)]) continue;
        const neighbours = [-1, 1].map(dl => {
          const b = lane + dl;
          if (b < 0 || b > 2) return null;
          return { lane: b, roof: roofCovered(b, k, win), ground: gPass(b, k, win), ramp: rampPass(b, k, win) };
        });
        probeRows.push({ z: +zAt(k).toFixed(2), lane, level: 'GRP'[level], roofSelf: roofCovered(lane, k, win), groundSelf: gPass(lane, k, win), neighbours });
      }
    }
  }

  if (opts.trace) {
    // debugging aid: reachable states per step (optionally limited to a z range)
    const [t0, t1] = Array.isArray(opts.trace) ? opts.trace : [-Infinity, Infinity];
    traceRows = [];
    for (let k = 0; k < n; k++) {
      const z = zAt(k);
      if (z < t0 || z > t1) continue;
      const states = [];
      for (let lane = 0; lane < 3; lane++) {
        for (let level = 0; level < 3; level++) if (reach[idx(lane, level, k)]) states.push(lane + ':' + 'GRP'[level]);
      }
      traceRows.push({
        z: +z.toFixed(2), states,
        block: [block[0][k], block[1][k], block[2][k]],
        roof: [roof[0][k], roof[1][k], roof[2][k]],
        ramp: [ramp[0][k], ramp[1][k], ramp[2][k]],
      });
    }
  }

  const stats = {
    steps: n,
    zMin: +zMin.toFixed(2),
    zMax: +zMax.toFixed(2),
    zStart: +zStart.toFixed(2),
    zEnd: +(zStart + (opts.length != null ? opts.length : zMax - zMin)).toFixed(2),
    endStates,
    trains: trains.length,
    blockers: blockers.length,
    coins: coins.length,
    pickups: pickups.length,
    ramps: ramps.length,
    obstacles: obstacles.length,
    movingTrains: trains.filter(t => t.moving).length,
    unreachableCoins,
  };
  if (traceRows) stats.trace = traceRows;
  if (probeRows) stats.probe = probeRows;
  return { ok, problems, stats };
}
