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
  // They must stay UNLIT: with lit:true the Phong material plus the 1.25/1.2/1.4 colour boost
  // washed the dark navy wagons out to lavender and turned the cargo sides into white panels.
  const trains = buildPK(trainsPk, {
    resolveTexture: m => (/___trains_low$/.test(m.name || '') ? tex('trains-low@2x.png') : tex('trains-tex@2x.png')),
  })
  // The original does not show the train atlas unlit: measured against a real run, its wagon
  // bodies/roofs come out at ~0.6x the atlas colour while the yellow windows stay at ~0.9x
  // (it is a lit diffuse plus a window emissive). Reproduce that with a per-texel factor: darken
  // everything that is not a bright yellow texel, keep the windows (and their red frames) bright.
  trains.root.traverse(o => {
    const mat = o.material
    if (!mat || !mat.map || mat.userData.trainDim) return
    mat.userData.trainDim = true
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 srgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
          float win = smoothstep(0.45, 0.75, min(srgb.r, srgb.g));
          diffuseColor.rgb *= mix(vec3(0.62, 0.80, 0.62), vec3(0.85), win);
        }`)
    }
    mat.customProgramCacheKey = () => 'train-dim'
  })
  const blockers = buildPK(blockersPk, { resolveTexture: () => tex('environment-tex@2x.png') })
  // Both texture slots of the environment pack sample the top-down sheet (trees, ground,
  // lamps and dumpsters all line up with flipY off; flipping it makes the dumpster and the
  // lamp post pick up black regions).
  const env = buildPK(envPk, { resolveTexture: () => tex('environment-tex@2x.png') })
  // Night grade for the environment pack, measured against a real run of the original: the same
  // atlas comes out far darker and bluer there. Building facades land on a deep blue-violet, the
  // warm wooden sleepers on a dark maroon, while neon texels (yellow windows, magenta signs, cyan
  // tubes) keep their full brightness. Reproduce it per texel instead of per material.
  const gradeEnv = (mat, dark, warm) => {
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 srgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
          float mx = max(srgb.r, max(srgb.g, srgb.b));
          float mn = min(srgb.r, min(srgb.g, srgb.b));
          float sat = mx > 0.001 ? (mx - mn) / mx : 0.0;
          float satT = smoothstep(0.55, 0.80, mx) * smoothstep(0.75, 0.95, sat);
          float minT = smoothstep(0.60, 0.80, min(srgb.r, srgb.g)) * smoothstep(0.35, 0.55, sat);
          float neon = max(satT, minT);
          diffuseColor.rgb *= mix(vec3(${dark}), vec3(1.0), neon);
          float warmT = smoothstep(0.0, 0.15, srgb.r - srgb.b) * (1.0 - neon) * float(${warm});
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.19, 0.16, 0.63), warmT);
        }`)
    }
    mat.customProgramCacheKey = () => `env-grade-${dark}-${warm}`
  }
  env.root.traverse(o => {
    const mat = o.material
    if (!mat || !mat.map || mat.userData.envGrade) return
    mat.userData.envGrade = true
    const name = o.name || ''
    // The original's facades are bright and saturated (blue / yellow / magenta walls, refs/orig/05-play.jpg,
    // 10-hint-hoverboard.jpg) - an earlier night grade that darkened them to (46,36,96) was wrong: the
    // original frame averages (102,70,98) with 17% bright pixels, the darkened one (58,32,76) with 1%.
    if (/^(high|med|low)_/.test(name)) gradeEnv(mat, '1.0, 1.0, 1.0', 1.0)               // facades: atlas colours
    else if (/track|ground|platform|sleeper|rail|shadow/i.test(name)) gradeEnv(mat, '1.0, 1.0, 1.0', 1.0) // only the warm fix
    else gradeEnv(mat, '1.0, 1.0, 1.0', 1.0)                                             // props, trees, lamps
  })
  stripCables(env, tex('environment-tex@2x.png'))
  paintLampPost(env)
  // The facade / track / lamp geometry in these packs is single-sided but wound for the INSIDE of
  // the shells (and place()'s mirrored copies flip the winding again), so with three.js' default
  // FrontSide every street-facing wall was culled: the buildings rendered as hollow frames with
  // only window quads and floating slabs, and mirrored lamp posts were inside-out. The original
  // engine draws this set with culling off, so do the same.
  const cullOff = root => root.traverse(o => {
    if (!o.isMesh) return
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m && 'side' in m) { m.side = THREE.DoubleSide; m.needsUpdate = true }
    }
  })
  cullOff(env.root)
  cullOff(blockers.root)
  cullOff(trains.root)   // open-top cargo cars show their inner walls only with culling off
  const board = buildPK(boardPk, { resolveTexture: () => tex('board-hoverboard-tex@2x.png') })
  const props = buildPK(propsPk, {
    resolveTexture: m => (m.name === 'effects_shader' ? tex('effects-tex@2x.png') : tex('props-tex@2x.png')),
  })
  cullOff(props.root)
  return { character, clips, trains, blockers, env, props, board, avatarPk: charPk, movementPk: movePk }
}

// The lamp post's UVs land on a dark red gradient in the atlas, so the whole post - lamp head
// included - renders as a dark red cone that reads as a red umbrella standing on the track.
// The original has a dark violet pole with a cream lamp head (refs/orig/06-play.jpg), so paint
// the two parts flat by geometry component: the wide flat piece near the top is the lamp head.
function paintLampPost(built) {
  const pole = new THREE.MeshBasicMaterial({ color: 0x3f2257 })
  const head = new THREE.MeshBasicMaterial({ color: 0xcbb08a })
  built.root.traverse(o => {
    if (!o.isMesh || !/^Street_LampPost/.test(o.name)) return
    const geo = o.geometry
    const idx = geo.index && geo.index.array
    const pos = geo.attributes.position
    if (!idx || !pos) return
    // union-find over the triangles to get the connected pieces of this mesh
    const parent = new Int32Array(pos.count)
    for (let i = 0; i < parent.length; i++) parent[i] = i
    const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
    for (let t = 0; t < idx.length; t += 3) {
      const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2])
      parent[b] = a; parent[c] = a
    }
    const comps = new Map()
    for (let t = 0; t < idx.length; t += 3) {
      const root = find(idx[t])
      let c = comps.get(root)
      if (!c) { c = { tris: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; comps.set(root, c) }
      c.tris.push(t)
      for (let k = 0; k < 3; k++) {
        const v = idx[t + k]
        for (let a = 0; a < 3; a++) {
          const p = pos.getComponent(v, a)
          if (p < c.min[a]) c.min[a] = p
          if (p > c.max[a]) c.max[a] = p
        }
      }
    }
    const top = Math.max(...[...comps.values()].map(c => c.max[1]))
    let best = null, bestArea = 0
    for (const c of comps.values()) {
      const cy = (c.min[1] + c.max[1]) / 2
      const area = (c.max[0] - c.min[0]) * (c.max[2] - c.min[2])
      if (cy > top * 0.6 && area > bestArea) { best = c; bestArea = area }
    }
    if (!best) return
    const rest = [...comps.values()].filter(c => c !== best)
    const order = [...rest.flatMap(c => c.tris), ...best.tris]
    const out = new Uint32Array(idx.length)
    order.forEach((t, i) => { out[i * 3] = idx[t]; out[i * 3 + 1] = idx[t + 1]; out[i * 3 + 2] = idx[t + 2] })
    geo.setIndex(new THREE.BufferAttribute(out, 1))
    geo.clearGroups()
    geo.addGroup(0, rest.reduce((n, c) => n + c.tris.length, 0) * 3, 0)
    geo.addGroup(out.length - best.tris.length * 3, best.tris.length * 3, 1)
    o.material = [pole, head]
  })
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
  // Mirroring has to flip the node's own x offset too: scale.x only mirrors the geometry below
  // the node, so a piece that sits off-centre in the pack (the lamp post is at x = 11.57 pack
  // units) would land on the same side as the unmirrored copy - the left lamps ended up standing
  // in the middle of the left lane.
  if (mirror) { c.scale.x *= -1; c.position.x *= -1 }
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

  // The bind pose is a T-pose whose feet sit on the ground, but every animated pose bends the
  // knees and lifts the lowest foot, so the runner would hover. Sample the run cycle and put the
  // lowest point it reaches on the ground instead (pack +z is the runner's up axis).
  const runClip = clips.run
  if (runClip) {
    const act = actions.run
    act.reset(); act.setLoop(THREE.LoopRepeat, Infinity); act.play()
    let minZ = Infinity
    const steps = 16
    for (let i = 0; i <= steps; i++) {
      act.time = runClip.duration * i / steps
      mixer.update(0)
      for (const b of character.skeletons[0]?.bones || []) b.quaternion.normalize()
      rig.updateMatrixWorld(true)
      character.updateSkins()
      for (const b of character.bakes) {
        const p = b.bakedPos
        for (let k = 2; k < p.length; k += 3) if (p[k] < minZ) minZ = p[k]
      }
    }
    act.stop()
    if (Number.isFinite(minZ)) inner.position.z = -minZ
    mixer.uncacheAction(runClip)
  }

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

// The *_left facade pieces carry the black power lines that hang over the street (the *_right
// pieces do not, which is why they were used for a while - but they are also the darker facades).
// The lines are thin dark strips sharing the facade's mesh and primitive, so they cannot be hidden
// by name. Drop the triangles that are both very thin and mapped onto a near-black atlas texel:
// facade walls are large, window frames and trims that are dark stay because they are not thin.
function stripCables(built, tex) {
  const img = tex && tex.image
  if (!img) return
  const c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const px = g.getImageData(0, 0, c.width, c.height).data
  // flipY is false for this atlas, so v maps straight onto the image row
  const darkAt = (u, v) => {
    const x = Math.min(c.width - 1, Math.max(0, Math.floor(u * c.width)))
    const y = Math.min(c.height - 1, Math.max(0, Math.floor(v * c.height)))
    const i = (y * c.width + x) * 4
    return Math.max(px[i], px[i + 1], px[i + 2]) < 60
  }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3()
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3()
  let dropped = 0, total = 0
  built.root.traverse(o => {
    if (!o.isMesh || !/^(high|med|low)_/.test(o.name)) return
    const geo = o.geometry
    const pos = geo.attributes.position, uv = geo.attributes.uv
    if (!pos || !uv) return
    let idx = geo.index && geo.index.array
    if (!idx) {
      idx = new Uint32Array(pos.count)
      for (let i = 0; i < pos.count; i++) idx[i] = i
    }
    const keep = []
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], d = idx[t + 2]
      A.fromBufferAttribute(pos, a); B.fromBufferAttribute(pos, b); C.fromBufferAttribute(pos, d)
      e1.subVectors(B, A); e2.subVectors(C, A); e3.subVectors(C, B)
      const l1 = e1.length(), l2 = e2.length(), l3 = e3.length()
      const longest = Math.max(l1, l2, l3)
      const area = e1.cross(e2).length() * 0.5
      total++
      const thin = longest > 0 && area / (longest * longest) < 0.02
      const dark = darkAt((uv.getX(a) + uv.getX(b) + uv.getX(d)) / 3, (uv.getY(a) + uv.getY(b) + uv.getY(d)) / 3)
      if (thin && dark) { dropped++; continue }
      keep.push(a, b, d)
    }
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1))
    geo.clearGroups()
  })
  if (dropped) console.info(`[assets] stripCables: dropped ${dropped} of ${total} facade triangles`)
}
