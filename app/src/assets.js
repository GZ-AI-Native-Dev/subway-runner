// Real game assets: loads the original .pk packs and exposes factories for the game.
import * as THREE from 'three'
import { loadPK, buildPK, buildClips } from './pk.js'
import clipTable from './clips.json'

const BASE = './game/'
const texLoader = new THREE.TextureLoader()
const cache = new Map()

// Texture cache. tex() is synchronous (buildPK builds materials eagerly), so the texture a
// pack uses must already be in the cache with its image loaded when buildPK runs. texReady()
// fills the cache with loaded textures; calling tex() for a file that was never awaited is a
// programming error and is reported instead of silently binding an empty (black) texture.
export function tex(file) {
  if (cache.has(file)) return cache.get(file)
  console.error('[assets] texture used before it was awaited:', file)
  const t = texLoader.load(BASE + file)
  t.flipY = !FLIP_DOWN.has(file) // character sheets are v-up (flip), prop sheets are top-down (no flip)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  cache.set(file, t)
  return t
}
// Character sheets are stored v-up (Unity style) and need WebGL's default flip, but the prop /
// scenery / train sheets are stored top-down: with the flip on, the coin samples the speaker art
// instead of the gold coin. Verified against the coin's uv box in props-tex.
const FLIP_DOWN = new Set(['jake-tex@2x.png', 'jake-tex-1@2x.png', 'jake-tex-2@2x.png', 'props-tex@2x.png', 'trains-tex@2x.png', 'trains-low@2x.png', 'environment-tex@2x.png', 'effects-tex@2x.png', 'board-hoverboard-tex@2x.png'])
export async function texReady(files) {
  await Promise.all(files.map(async f => {
    const t = await texLoader.loadAsync(BASE + f)
    t.flipY = !FLIP_DOWN.has(f)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    t.needsUpdate = true
    cache.set(f, t)
  }))
}

// The packs are authored in their own units. Trains/barriers/props are cloned in model units
// (the runner is ~9.8 units tall there), while the runner's CPU-skinned mesh is baked in the
// pack's world space, where the node chain's 0.01 scale has already been applied (~0.098 tall).
export const SCALE = {
  character: 21.5,   // Jake is ~0.117 in pack units -> 2.5 world units, i.e. 11.7 Unity units
  train: 0.215,      // the packs share the original's Unity units (lanes 20 apart -> 4.3)
  blocker: 0.215,
  coin: 0.12,
  scenery: 0.215,
}

export async function loadAssets(onProgress = () => {}) {
  const files = ['avatar_jake.pk', 'movement.pk', 'trains-full.pk', 'environment-basic.pk', 'environment-full.pk', 'props.pk', 'board-hoverboard.pk']
  let done = 0
  // Textures first: buildPK bakes the material's map object in, so it must be a loaded image.
  await texReady([
    'jake-tex@2x.png', 'jake-tex-1@2x.png', 'jake-tex-2@2x.png',
    'trains-tex@2x.png', 'trains-low@2x.png', 'environment-tex@2x.png', 'props-tex@2x.png', 'effects-tex@2x.png', 'board-hoverboard-tex@2x.png',
  ])
  const pks = await Promise.all(files.map(async f => {
    const pk = await loadPK(BASE + f)
    onProgress(++done / files.length, f)
    return pk
  }))
  const [charPk, movePk, trainsPk, blockersPk, envPk, propsPk, boardPk] = pks

  const character = buildPK(charPk, {
    resolveTexture: m => (m.name === 'jake_outfit1_shader' ? tex('jake-tex-1@2x.png')
      : m.name === 'jake_outfit2_shader' ? tex('jake-tex-2@2x.png')
      : tex('jake-tex@2x.png')),
    // The original game builds the skeleton from the avatar pack's own joints (transform +
    // inverseBindMatrix) and applies the animation tracks to those bones by name; the animation
    // pack's rest pose is a different pose and must not drive the mesh.
    animRig: new URLSearchParams(location.search).get('rig') === 'anim' ? movePk : null,
  })
  const table = clipTable.movement
const lockQ = (new URLSearchParams(location.search).get('lockt') || '').split(',').filter(Boolean)
  // Rotation tracks are authored in the animation pack's joint frames (absolute orientations
  // relative to THAT pack's rest pose), while the mesh is bound to the avatar's joints. Every
  // animated orientation is re-expressed in the avatar frame before it is bound to the bones:
  //   q(avatar) = qRest(avatar) * inverse(qRest(anim)) * q(track)
  // Without this the limbs rotate about the wrong pivots and the mesh tears.
  const restPose = pk => {
    const out = {}
    for (const j of pk.meta.skins?.[0]?.joints || []) {
      const n = pk.meta.nodes[j]
      const q = new THREE.Quaternion(), p = new THREE.Vector3()
      new THREE.Matrix4().fromArray(n.transform || [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]).decompose(p, q, new THREE.Vector3())
      out[n.name] = { q, p }
    }
    return out
  }
  const rAvatar = restPose(charPk), rAnim = restPose(movePk)
  const frameFix = {}
  for (const [name, va] of Object.entries(rAvatar)) {
    const an = rAnim[name]
    if (an) frameFix[name] = { q: va.q.clone().multiply(an.q.clone().invert()), meshRest: va.p, animRest: an.p }
  }
  const noFix = new URLSearchParams(location.search).get('fix') !== '1'   // the joint-frame fix is off by default now that the skinning basis is handled in pk.js
  const clips = buildClips(movePk, character.root, { fps: table.fps, clips: table.clips, lockT: lockQ, frameFix: noFix ? null : frameFix })

  // The game's visible trains are the *_low meshes: they are mapped to the detailed 1024px
  // trains_low atlas (many small yellow windows with red frames), not the 256px trains-tex.
  const trains = buildPK(trainsPk, { resolveTexture: () => tex('trains-low@2x.png'), lit: true })
  trains.root.traverse(o => { if (o.isMesh && o.material.color) o.material.color.setRGB(1.25, 1.2, 1.4) })
  const blockers = buildPK(blockersPk, { resolveTexture: () => tex('environment-tex@2x.png') })
  // Both texture slots of the environment pack sample the top-down sheet (trees, ground,
  // lamps and dumpsters all line up with flipY off; flipping it makes the dumpster and the
  // lamp post pick up black regions).
  const env = buildPK(envPk, { resolveTexture: () => tex('environment-tex@2x.png') })
  const board = buildPK(boardPk, { resolveTexture: () => tex('board-hoverboard-tex@2x.png') })
  const props = buildPK(propsPk, {
    resolveTexture: m => (m.name === 'effects_shader' ? tex('effects-tex@2x.png') : tex('props-tex@2x.png')),
  })
  return { character, clips, trains, blockers, env, props, board, avatarPk: charPk, movementPk: movePk }
}

// Detach one model from a built pack (its parent chain is identity for these packs), scale it and
// re-centre it so it sits on y = 0 and is centred in x/z.
export function model(built, name, scale = 1) {
  const node = built.objs.find(o => o.name === name)
  if (!node) { console.warn('[assets] model not found:', name); return new THREE.Group() }
  const c = node.clone(true)
  c.position.set(0, 0, 0)
  c.scale.setScalar(scale)
  c.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(c)
  if (!box.isEmpty()) {
    const ctr = box.getCenter(new THREE.Vector3())
    c.position.set(-ctr.x, -box.min.y, -ctr.z)
  }
  return c
}

// Clone a pack node keeping the position the pack author gave it (environment pieces are laid out
// relative to the track already), optionally mirrored across x and shifted.
export function place(built, name, { x = 0, y = 0, z = 0, mirror = false } = {}) {
  const node = built.objs.find(o => o.name === name)
  if (!node) { console.warn('[assets] place: model not found:', name); return new THREE.Group() }
  const g = new THREE.Group()
  const c = node.clone(true)
  if (mirror) c.scale.x *= -1
  g.add(c)
  g.position.set(x, y, z)
  return g
}

// The runner: real Jake with the real animation clips, wrapped so the game can place it.
export function makeCharacter(assets) {
  const { character, clips } = assets
  // the pack also carries hand props (sandwich, spray can) that the game keeps hidden
  character.root.traverse(o => { if (/^(Jake_sandwich|Jake_sprayCan)/.test(o.name)) o.visible = false })

  const wrap = new THREE.Group()      // game controls position / lean here
  // The bones and node tree stay in the pack's own space (identity world) so the CPU skinning
  // and its bind matrices agree; only the baked meshes are moved into the oriented group.
  const body = new THREE.Group()
  body.rotation.order = 'YXZ'
  body.rotation.x = -Math.PI / 2
  body.rotation.y = Math.PI          // stands it up and turns it to face down the track (-z)
  body.scale.setScalar(SCALE.character)
  // centre the baked meshes in the pack's own space and put the feet on the ground
  // (in the pack the runner lies along +z, so z is its up axis)
  const box = new THREE.Box3()
  for (const b of character.bakes) {
    b.mesh.geometry.computeBoundingBox()
    box.union(b.mesh.geometry.boundingBox)
  }
  const ctr = box.getCenter(new THREE.Vector3())
  const inner = new THREE.Group()
  inner.position.set(-ctr.x, -ctr.y, -box.min.z)
  for (const b of character.bakes) inner.add(b.mesh)
  body.add(inner)
  wrap.add(body)
  // The bones' world matrices must stay in the pack's own space (identity world), otherwise the
  // wrapper's position leaks into the skinning matrices — so the rig is a separate, untransformed
  // group that the game adds to the scene as-is.
  const rig = new THREE.Group()
  rig.add(character.root)

  const mixer = new THREE.AnimationMixer(character.root)
  const actions = {}
  for (const [name, clip] of Object.entries(clips)) actions[name] = mixer.clipAction(clip)

  let current = null
  function play(name, { loop = true, fade = 0.12, rate = 1 } = {}) {
    const next = actions[name]
    if (!next || next === current) { if (next) next.timeScale = rate; return }
    next.reset()
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1)
    next.clampWhenFinished = !loop
    next.timeScale = rate
    next.play()
    if (current) current.crossFadeTo(next, fade, false)
    current = next
  }
  function stop() {
    if (current) { current.stop(); current = null }
  }
  // the mixer can leave quaternions slightly off unit length; the CPU skinning needs them exact
  function normalizeBones() {
    for (const b of character.skeletons[0]?.bones || []) b.quaternion.normalize()
  }
  return { wrap, body, rig, mixer, actions, play, stop, normalizeBones, built: character }
}
