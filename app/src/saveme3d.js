// "Save me!" backdrop: the inspector and his dog standing beside the notepad panel, facing the
// player, on a dimmed violet backdrop. main.js renders { scene, camera } with the shared renderer
// while the `saveme` state is active (behind the DOM panel).
//
// Skinning notes (learned the hard way on the runner, see assets.js makeCharacter):
//  * these packs are CPU-skinned: after mixer.update(dt) the bone quaternions must be normalised
//    and updateSkins() must run every frame, otherwise the pose never changes / the mesh tears;
//  * the bones must stay in the pack's own space (an untransformed group in the scene), only the
//    baked meshes are moved into the oriented/scaled group;
//  * UNLIKE Jake, the guard/dog mesh is already stored in the skeleton chain's world space (the
//    gameSkeleton node's 0.01 scale is baked into both the vertices and the inverse bind
//    matrices), so pk.js's Jake-specific bind correction (b.bindBasis + b.display) has to be
//    switched off - with it the whole guard collapses into a 1 mm dot;
//  * enemy-guard-movement.pk / enemy-dog-movement.pk carry exactly the same rest transforms as
//    model-guard.pk / model-dog.pk (verified per joint), so the clips are bound by name with no
//    retarget and no frameFix.
import * as THREE from 'three'
import { loadPK, buildPK, buildClips } from './pk.js'
import clipTable from './clips.json'

const BASE = './game/'
// pk.js's loadPK() re-fetches every call, so keep the decoded packs (the "Save me!" screen is
// entered many times per session and must not re-download 4 packs each time).
const packCache = new Map()
function loadPack(url) {
  if (!packCache.has(url)) packCache.set(url, loadPK(url).catch((e) => { packCache.delete(url); throw e }))
  return packCache.get(url)
}
export const SAVE_ME_ATLAS = 'enemies@2x.webp'   // both packs use the single material `enemies_shader`
export const SAVE_ME_BG = 0x1a1436            // dark blue-violet clear colour

// Pack units: the guard is ~0.131 tall, the dog ~0.06. PACK_SCALE lifts them to the runner's
// world size (Jake is 2.5 world units for 0.117 pack units).
const PACK_SCALE = 19
const CAM_FOV = 30
const CAM_Y = 3.0          // slightly above the guard's head: we look a little down on him
const LOOK_Y = 2.05        // aim point, so the feet land ~80% down the screen
const GUARD_SCREEN_H = 0.36 // guard height as a fraction of the viewport height
const MIN_VIS_W = 9.5      // keep the pair inside the left third on narrow screens
const PORTRAIT_SCREEN_H = 0.22   // guard height / viewport height when the panel spans the width
const PORTRAIT_FEET = 0.40       // look-at height above the feet, in viewport heights
// `world: true` composites the pair over the dimmed running game (what the original does) instead
// of over the flat violet backdrop: the pair then has to be small and sit under the panel.
const WORLD_SCREEN_H = 0.21      // guard height / viewport height in that layout
const WORLD_FEET = 0.42          // look-at height above the feet, in viewport heights
const DEFAULT_BRIGHTNESS = 1.45  // compensates the .fl-dim overlay; pass 1 if that overlay is removed

// Which pose to play. `sway` holds the action paused and drives its time back and forth between
// two frames of the clip with a cosine, which reads as a repeated gesture (the guard keeps
// blowing his whistle, the dog keeps barking) instead of a frozen statue; `loop: true` plays the
// whole clip; otherwise `time` is a held frame.
export const SAVE_ME_ACTORS = {
  guard: {
    model: 'model-guard.pk',
    anim: 'enemy-guard-movement.pk',
    table: 'enemy-guard-movement',
    clip: 'Guard_whistle',      // frames 125-149: upright, facing the player, whistle at the mouth
    time: 0.5,
    sway: { from: 0.38, to: 0.62, speed: 1.9 },
    loop: false,
    rate: 1,
    yaw: 0.16,          // faces the camera, turned a touch towards the panel
    scale: 1,
  },
  dog: {
    model: 'model-dog.pk',
    anim: 'enemy-dog-movement.pk',
    table: 'enemy-dog-movement',
    clip: 'Dog_playIntro',      // frames -50..-21: 0.2 s is a three-quarter stance, head turned to the player
    time: 0.2,
    sway: { from: 0.16, to: 0.24, speed: 2.4 },
    loop: false,
    rate: 1,
    yaw: 0.2,
    scale: 1.35,
  },
}

// The enemies sheet is stored top-down like the prop sheets, so it needs flipY = false. assets.js
// only flips the files in its FLIP_DOWN set and enemies.webp is not in it, so the shared cache
// would hand out the wrong orientation - this module loads its own copy instead of touching it.
const ATLAS_FLIP_Y = false
let atlasPromise = null

async function loadAtlas(flipY) {
  if (flipY === ATLAS_FLIP_Y && atlasPromise) return atlasPromise
  const p = (async () => {
    const t = await new THREE.TextureLoader().loadAsync(BASE + SAVE_ME_ATLAS)
    t.flipY = flipY
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  })()
  if (flipY === ATLAS_FLIP_Y) atlasPromise = p
  return p
}

// Build one CPU-skinned character (guard or dog) and return the groups the scene needs.
//   rig  - add to the scene UNTRANSFORMED (bones live here, skinning matrices depend on it)
//   body - the baked meshes, oriented / scaled / positioned by the caller
export async function buildSaveMeActor(def, atlas, over = {}) {
  const cfg = { ...def, ...over }
  const [pk, apk] = await Promise.all([loadPack(BASE + cfg.model), loadPack(BASE + (cfg.anim || def.anim))])
  const built = buildPK(pk, { resolveTexture: () => atlas })
  // The mesh is already in the chain's world space: drop pk.js's Jake bind correction.
  for (const b of built.bakes) { b.bindBasis = null; b.bindMatrix = null; b.display = null }
  built.updateSkins()

  const table = clipTable[cfg.table || def.table]
  const clips = buildClips(apk, built.root, { fps: table.fps, clips: table.clips })
  const clip = clips[cfg.clip]
  if (!clip) throw new Error(`[saveme3d] clip ${cfg.clip} not in ${cfg.table}`)

  const mixer = new THREE.AnimationMixer(built.root)
  const bones = built.skeletons[0]?.bones || []
  const rig = new THREE.Group()
  rig.add(built.root)
  const body = new THREE.Group()
  body.rotation.order = 'YXZ'
  const inner = new THREE.Group()
  for (const b of built.bakes) inner.add(b.mesh)
  // main.js draws the .fl-dim overlay (rgba(4,8,24,.55)) over the canvas; a >1 colour multiplier
  // keeps the unlit characters readable underneath it.
  if (cfg.brightness != null) for (const b of built.bakes) b.mesh.material.color.setScalar(cfg.brightness)
  body.add(inner)

  const action = mixer.clipAction(clip)
  action.setLoop(cfg.loop ? THREE.LoopRepeat : THREE.LoopOnce, cfg.loop ? Infinity : 1)
  action.clampWhenFinished = true
  action.timeScale = cfg.rate
  action.play()
  if (!cfg.loop) action.paused = true

  const v = new THREE.Vector3()
  const measure = t => {
    action.time = t
    mixer.update(0)
    for (const b of bones) b.quaternion.normalize()
    rig.updateMatrixWorld(true)
    built.updateSkins()
    const box = new THREE.Box3()
    for (const b of built.bakes) {
      const p = b.bakedPos
      for (let i = 0; i < p.length; i += 3) box.expandByPoint(v.set(p[i], p[i + 1], p[i + 2]))
    }
    return box
  }
  // Put the feet on y = 0 and centre the figure over the range that is actually played.
  const sway = cfg.sway && !cfg.loop ? cfg.sway : null
  const range = sway ? [sway.from, (sway.from + sway.to) / 2, sway.to] : null
  const steps = range ? range.length : cfg.loop ? 12 : 1
  let minY = Infinity, cx = 0, cz = 0, maxY = -Infinity
  for (let i = 0; i < steps; i++) {
    const t = range ? range[i] : cfg.loop ? clip.duration * i / steps : cfg.time
    const box = measure(t)
    minY = Math.min(minY, box.min.y)
    maxY = Math.max(maxY, box.max.y)
    const c = box.getCenter(v)
    cx += c.x; cz += c.z
  }
  inner.position.set(-cx / steps, -minY, -cz / steps)
  body.scale.setScalar(PACK_SCALE * cfg.scale)
  const height = (maxY - minY) * PACK_SCALE * cfg.scale
  // where the feet touch the ground (relative to the body origin, pack units) so the caller can
  // put the contact shadow under them instead of under the bounding box
  const mid = range ? range[1] : cfg.loop ? clip.duration / 2 : cfg.time
  measure(mid)
  let fx = 0, fz = 0, fn = 0
  for (const b of built.bakes) {
    const p = b.bakedPos
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 1] - minY < 0.012) { fx += p[i]; fz += p[i + 2]; fn++ }
    }
  }
  const foot = fn ? { x: fx / fn - cx / steps, z: fz / fn - cz / steps } : { x: 0, z: 0 }

  let clock = 0
  const plant = cfg.plant !== false && !cfg.loop
  function update(dt) {
    clock += dt
    if (sway) action.time = sway.from + (sway.to - sway.from) * (0.5 - 0.5 * Math.cos(clock * sway.speed))
    mixer.update(dt)
    for (const b of bones) b.quaternion.normalize()
    rig.updateMatrixWorld(true)
    built.updateSkins()
    if (plant) {
      // keep the lowest vertex on the ground while the pose breathes, otherwise a held gesture
      // makes the feet hover above the contact shadow
      let low = Infinity
      for (const b of built.bakes) {
        const p = b.bakedPos
        for (let i = 1; i < p.length; i += 3) if (p[i] < low) low = p[i]
      }
      inner.position.y = -low
    }
  }
  function dispose() {
    mixer.stopAllAction()
    mixer.uncacheRoot(built.root)
    for (const b of built.bakes) b.mesh.geometry.dispose()
    for (const m of built.materials || []) m.dispose()
  }
  return { rig, body, inner, mixer, action, clip, built, height, foot, cfg, update, dispose }
}

function gradientTexture(size, stops, spots = []) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  g.clearRect(0, 0, size, size)
  for (const s of spots) {
    const grd = g.createRadialGradient(s.x * size, s.y * size, 0, s.x * size, s.y * size, s.r * size)
    for (const [o, col] of s.stops) grd.addColorStop(o, col)
    g.fillStyle = grd
    g.fillRect(0, 0, size, size)
  }
  void stops
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// The original dims and blurs the running game behind the panel; main.js already puts a 55%
// navy overlay on top of the canvas, so this only needs a soft violet glow behind the pair and a
// vignette to keep the flat clear colour from looking like a hole.
function makeBackdrop() {
  const tex = gradientTexture(512, [], [
    { x: 0.30, y: 0.56, r: 0.62, stops: [[0, 'rgba(104,84,190,0.62)'], [0.55, 'rgba(64,50,140,0.26)'], [1, 'rgba(26,20,54,0)']] },
    { x: 0.5, y: 0.5, r: 0.78, stops: [[0, 'rgba(8,6,24,0)'], [0.62, 'rgba(8,6,24,0)'], [1, 'rgba(6,4,20,0.72)']] },
  ])
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return { mesh, tex, mat }
}

function makeShadow() {
  const tex = gradientTexture(128, [], [
    { x: 0.5, y: 0.5, r: 0.5, stops: [[0, 'rgba(4,3,14,0.62)'], [0.55, 'rgba(4,3,14,0.30)'], [1, 'rgba(4,3,14,0)']] },
  ])
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = -5
  return { mesh, tex, mat }
}

// One instance is reused for the whole session: createSaveMe3D() again while one is alive returns
// the same { scene, camera, ... } (no second download, no second WebGL upload). dispose() drops it.
let live = null

export async function createSaveMe3D(opts = {}) {
  if (!live) live = buildSaveMe3D(opts).catch((e) => { live = null; throw e })
  return live
}

async function buildSaveMe3D({ renderer, debug = {}, brightness = DEFAULT_BRIGHTNESS, world = false } = {}) {
  const scene = new THREE.Scene()
  if (!world) scene.background = new THREE.Color(SAVE_ME_BG)
  const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 200)
  scene.add(camera)

  const atlas = await loadAtlas(debug.flipY ?? ATLAS_FLIP_Y)
  const guard = await buildSaveMeActor(SAVE_ME_ACTORS.guard, atlas, { brightness, ...(debug.guard || {}) })
  const dog = await buildSaveMeActor(SAVE_ME_ACTORS.dog, atlas, { brightness, ...(debug.dog || {}) })
  const actors = [guard, dog]
  for (const a of actors) scene.add(a.rig)

  const stage = new THREE.Group()
  scene.add(stage)
  for (const a of actors) stage.add(a.body)
  // With world:true the dimmed game frame is the backdrop, so the gradient texture is never drawn:
  // build it only when it is actually needed instead of paying for a 512² canvas at boot.
  const back = world ? { mesh: null } : makeBackdrop()
  if (back.mesh) camera.add(back.mesh)
  const shadows = actors.map(() => {
    const s = makeShadow()
    stage.add(s.mesh)
    return s
  })
  const owned = [back, ...shadows]

  let time = 0
  let visW = 12
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2))
  // keep the landscape camera pitch (CAM_Y above LOOK_Y at the landscape distance) in every layout
  const baseDist = (0.131 * PACK_SCALE / GUARD_SCREEN_H) / (2 * tanHalf)
  const pitch = (CAM_Y - LOOK_Y) / baseDist
  function resize(w, h) {
    if (!w || !h) return
    camera.aspect = w / h
    const guardH = guard.cfg.scale * PACK_SCALE * 0.131
    // Landscape: the pair owns the left third, clear of the centred panel. Portrait: the panel
    // spans the whole width, so the pair drops below it and centres instead.
    const portrait = camera.aspect < 1.1
    const bottom = world && !portrait
    let visH = guardH / (portrait ? PORTRAIT_SCREEN_H : bottom ? WORLD_SCREEN_H : GUARD_SCREEN_H)
    if (!portrait && !bottom && visH * camera.aspect < MIN_VIS_W) visH = MIN_VIS_W / camera.aspect
    const dist = visH / (2 * tanHalf)
    const lookY = portrait ? PORTRAIT_FEET * visH : bottom ? WORLD_FEET * visH : LOOK_Y
    camera.position.set(0, lookY + pitch * dist, dist)
    camera.lookAt(0, lookY, 0)
    camera.updateProjectionMatrix()
    visW = visH * camera.aspect
    // backdrop plane rides on the camera so it always fills the frustum
    const D = 60
    const hD = 2 * D * Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2))
    if (back.mesh) {
      back.mesh.position.set(0, 0, -D)
      back.mesh.scale.set(hD * camera.aspect, hD, 1)
    }
    // the pair sits in the left third, guard on the left, dog on his right
    const cx = portrait || bottom ? 0 : -visW / 3 + 0.6
    const gap = bottom ? 0.95 * WORLD_SCREEN_H / GUARD_SCREEN_H : 0.95
    guard.body.position.set(cx - gap, 0, 0)
    dog.body.position.set(cx + gap, 0, 0.35)
    // contact shadows follow the feet, not the bounding box
    const place = (a, s, w, d) => {
      const k = PACK_SCALE * a.cfg.scale
      const fx = a.foot.x * k, fz = a.foot.z * k
      const yaw = a.cfg.yaw
      const c = Math.cos(yaw), sn = Math.sin(yaw)
      const p = a.body.position
      s.mesh.position.set(p.x + fx * c + fz * sn, -0.02, p.z - fx * sn + fz * c)
      s.mesh.scale.set(w, d, 1)
    }
    place(guard, shadows[0], 2.7, 1.7)
    place(dog, shadows[1], 1.7, 1.2)
  }

  function update(dt) {
    time += dt
    for (const a of actors) a.update(dt)
    // a little breathing on top of the clip, so the pair never looks frozen
    const g = guard.body, d = dog.body
    g.position.y = Math.sin(time * 1.7) * 0.018
    g.rotation.y = guard.cfg.yaw + Math.sin(time * 0.8) * 0.03
    g.rotation.z = Math.sin(time * 1.7 + 0.6) * 0.01
    d.position.y = Math.abs(Math.sin(time * 2.6)) * 0.016
    d.rotation.y = dog.cfg.yaw + Math.sin(time * 1.3) * 0.05
    d.rotation.z = Math.sin(time * 2.6) * 0.015
  }

  function dispose() {
    for (const a of actors) { scene.remove(a.rig); a.dispose() }
    for (const o of owned) { o.mesh.geometry.dispose(); o.mat.dispose(); o.tex.dispose() }
    scene.remove(camera)
    scene.clear()
    live = null
  }

  resize(renderer?.domElement?.clientWidth || 1280, renderer?.domElement?.clientHeight || 720)
  update(0)
  return { scene, camera, update, resize, dispose, actors: { guard, dog }, atlas }
}
