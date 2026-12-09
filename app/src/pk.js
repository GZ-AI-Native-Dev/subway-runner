// poki .pk pack loader -> Three.js objects
// Format reverse-engineered from the game's own pk-*.js unpacker, and the object
// construction mirrors the game's ResourceBridge (buildSkeleton / ct / lt):
//   [f32 headerUnits][f32 ?][UTF-16LE JSON header][buffer table: (f32 count, f32 type, data)...]
import * as THREE from 'three'

const TYPE = { UINT16: 0, FLOAT32: 1, STRING: 2, FLOAT32_COMPRESSED: 3, UINT16_COMPRESSED: 4, UINT32: 5, UINT32_COMPRESSED: 6 }
const ATTR_SIZE = { positions: 3, normals: 3, weights: 4, boneIndices: 4, uvs: 2, uvs2: 2, tangents: 4, colors: 4 }
const ANIM_SIZE = { s: 3, t: 3, w: 1, r: 4 }
const ATTR_NAME = { positions: 'position', normals: 'normal', uvs: 'uv', uvs2: 'uv1', tangents: 'tangent', colors: 'color', boneIndices: 'skinIndex', weights: 'skinWeight' }
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

// quantized float stream: [f32 count][f32 nFloats] then (min,size) pairs, then uint16 values
function dequantize(u16) {
  const f = new Float32Array(u16.buffer, u16.byteOffset, 2)
  const count = f[0], nFloats = f[1]
  const hdr = new Float32Array(u16.buffer, u16.byteOffset, 2 + nFloats)
  const comps = []
  for (let k = 0; k < nFloats / 2; k++) comps.push({ min: hdr[2 + k * 2], size: hdr[3 + k * 2] })
  const nComp = comps.length
  let idx = (2 + nFloats) * 2
  const out = new Float32Array(count)
  let s = 0
  for (let e = 0; e < count; e += nComp) {
    for (let c = 0; c < nComp; c++) out[s++] = u16[idx++] / 65535 * comps[c].size + comps[c].min
  }
  return out
}

async function inflate(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))
  return await new Response(stream).arrayBuffer()
}

export async function decodePK(ab) {
  const f32 = new Float32Array(ab)
  const units = f32[0]
  const meta = JSON.parse(new TextDecoder('utf-16le').decode(new Uint8Array(ab, 8, units * 2)))

  let t = 2 + units / 2
  if (t % 1) t += 0.5
  const buffers = []
  while (t < f32.length - 1) {
    const count = f32[t++], type = f32[t++]
    let arr
    if (type === TYPE.FLOAT32) { arr = new Float32Array(ab, 4 * t, count); t += count }
    else if (type === TYPE.UINT16) { arr = new Uint16Array(ab, 4 * t, count); t += count / 2; if (t % 1) t += 0.5 }
    else if (type === TYPE.UINT32) { arr = new Uint32Array(ab, 4 * t, count); t += count }
    else if (type === TYPE.FLOAT32_COMPRESSED || type === TYPE.UINT16_COMPRESSED || type === TYPE.UINT32_COMPRESSED) {
      const raw = await inflate(new Uint8Array(ab, 4 * t, count))
      const u16 = new Uint16Array(raw, 0, raw.byteLength / 2)
      if (type === TYPE.FLOAT32_COMPRESSED) arr = dequantize(u16)
      else if (type === TYPE.UINT16_COMPRESSED) arr = u16
      else arr = new Uint32Array(raw, 0, raw.byteLength / 4)
      t += count / 4; t += 1 - (t % 1)
    } else throw new Error(`[pk] unsupported buffer type ${type}`)
    buffers.push(arr)
  }

  const ref = i => (i === undefined ? undefined : buffers[Number(i)])
  for (const g of meta.geometryBatch || []) {
    if (g.indices !== undefined) g.indices = ref(g.indices)
    for (const k in ATTR_SIZE) if (g.attributes?.[k] !== undefined) g.attributes[k] = ref(g.attributes[k])
  }
  for (const g of meta.geometry || []) for (const p of g.primitives || []) {
    if (p.attributes) {
      if (p.indices !== undefined) p.indices = ref(p.indices)
      for (const k in ATTR_SIZE) if (p.attributes[k] !== undefined) p.attributes[k] = ref(p.attributes[k])
    }
    for (const tg of p.targets || []) for (const k in ATTR_SIZE) if (tg[k] !== undefined) tg[k] = ref(tg[k])
  }
  for (const a of meta.animations || []) for (const d of a.data || []) {
    for (const k in ANIM_SIZE) if (d[k]) { d[k].times = ref(d[k].times); d[k].values = ref(d[k].values) }
  }
  for (const n of meta.nodes || []) {
    const b = Number(n.bindMatrix); n.bindMatrix = b === -1 ? new Float32Array(IDENTITY) : ref(b)
    n.inverseBindMatrix = ref(n.inverseBindMatrix)
    const tr = Number(n.transform); n.transform = tr === -1 ? new Float32Array(IDENTITY) : ref(tr)
  }
  for (const s of meta.skins || []) s.bindMatrix = ref(s.bindMatrix)
  return { meta, buffers }
}

export async function loadPK(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`[pk] HTTP ${res.status} ${url}`)
  return decodePK(await res.arrayBuffer())
}

export function buildGeometry(prim) {
  const g = new THREE.BufferGeometry()
  const a = prim.attributes || {}
  for (const key in ATTR_NAME) {
    let arr = a[key]
    if (!arr) continue
    // the game stores skinIndex as a Float32 attribute (converted from the pack's uint16)
    if (key === 'boneIndices') arr = new Float32Array(arr)
    g.setAttribute(ATTR_NAME[key], new THREE.BufferAttribute(arr, ATTR_SIZE[key]))
  }
  if (prim.indices) g.setIndex(new THREE.BufferAttribute(prim.indices, 1))
  if (prim.targets?.length) {
    const pos = [], nor = []
    for (const tg of prim.targets) {
      if (tg.positions) pos.push(new THREE.BufferAttribute(tg.positions, 3))
      if (tg.normals) nor.push(new THREE.BufferAttribute(tg.normals, 3))
    }
    if (pos.length) g.morphAttributes.position = pos
    if (nor.length) g.morphAttributes.normal = nor
    g.morphTargetsRelative = true     // the game's packs store morph targets as deltas
  }
  g.userData.material = prim.material
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return g
}

function buildMaterial(m, resolveTexture, lit = false) {
  const std = m.standard || {}
  const tex = resolveTexture ? resolveTexture(m) : null
  let mat
  // The game draws its packs unlit (flat, baked textures). ?lit=1 keeps the old lit materials.
  const LIT = lit || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('lit') === '1')
  if (std.emissiveMap !== undefined || !LIT) {
    mat = new THREE.MeshBasicMaterial({ map: tex })            // unlit (emissive map / baked look)
    if (std.emissiveColor !== undefined) mat.color.setHex(std.emissiveColor)
  } else {
    mat = new THREE.MeshPhongMaterial({ map: tex, shininess: 24, specular: 0x1a1a1a })
    if (std.color !== undefined) mat.color.setHex(std.color)
  }
  mat.name = m.name
  mat.side = THREE.FrontSide                                   // the game renders packs with pkBackfaceCull = true
  if (std.alpha !== undefined && std.alpha < 1) { mat.transparent = true; mat.opacity = std.alpha }
  return mat
}

function applyTransform(o, transform) {
  if (!transform) return
  const m = new THREE.Matrix4().fromArray(transform)
  if (m.elements[15] === 0) m.elements[15] = 1
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
  m.decompose(p, q, s)
  if (isNaN(p.x) || isNaN(q.x)) return
  o.position.copy(p); o.quaternion.copy(q)
  if (!s.x) s.x = 1; if (!s.y) s.y = 1; if (!s.z) s.z = 1
  o.scale.copy(s)
}

// Build a Three.js object tree from a decoded pack, mirroring the game's own converter:
//  - skin bones are fresh Bone objects (joint-to-joint hierarchy), never part of the node tree
//  - the root bones are attached under the first SkinnedMesh, bound with an identity bind matrix
//  - animation tracks resolve by node name (see buildClips)
export function buildPK(pk, { resolveTexture, animRig = null, lit = false } = {}) {
  const { meta } = pk
  const nodes = meta.nodes || []
  const materials = (meta.materials || []).map(m => buildMaterial(m, resolveTexture, lit))
  const fallback = new THREE.MeshPhongMaterial({ color: 0xcccccc })
  const matFor = g => materials[g.userData.material] || fallback
  const geoms = (meta.geometry || []).map(g => (g.primitives || []).map(buildGeometry))

  const parentOf = new Array(nodes.length).fill(-1)
  nodes.forEach((n, i) => (n.children || []).forEach(c => { if (c < nodes.length && c !== i) parentOf[c] = i }))
  const isJoint = new Set()
  ;(meta.skins || []).forEach(s => s.joints.forEach(j => isJoint.add(j)))

  // When an animation pack is given, the skeleton comes from THAT pack: its joints use the local
  // axes the animation data was authored for, and its inverseBindMatrix matches the same rig.
  // The mesh's skin indices are remapped by joint name.
  let rigNodes = nodes, rigSkinOf = skinIndex => meta.skins?.[skinIndex]
  let jointMap = null
  if (animRig?.meta?.skins?.length) {
    rigNodes = animRig.meta.nodes
    const aSkin = animRig.meta.skins[0]
    rigSkinOf = () => aSkin
    const aNames = aSkin.joints.map(j => rigNodes[j]?.name)
    const cNames = (meta.skins?.[0]?.joints || []).map(j => nodes[j]?.name)
    jointMap = cNames.map(n => Math.max(0, aNames.indexOf(n)))
  }

  // --- skeletons, shared per joint set (as the game caches them by joint-name key)
  const skelCache = new Map()
  function skeletonFor(skinIndex) {
    const skin = rigSkinOf(skinIndex)
    if (!skin) return null
    const key = skin.joints.map(j => rigNodes[j]?.name ?? j).join('|')
    if (skelCache.has(key)) return skelCache.get(key)
    const bones = [], inverses = []
    skin.joints.forEach((j, a) => {
      const n = rigNodes[j]
      const b = new THREE.Bone()
      b.name = n?.name || `bone_${a}`
      applyTransform(b, n?.transform)
      bones.push(b)
      // The animation pack's inverseBindMatrix matches ITS rest pose (arms down, torso leaning),
      // not the T-pose the avatar mesh is modelled in; using it rotates every limb about the wrong
      // pivot and tears the mesh. The mesh is bound to the avatar's own joint frames, so the skin
      // matrix must be (animation bone world) x (avatar inverse bind) — verified rigid per bone.
      let ibm = n?.inverseBindMatrix
      if (animRig?.meta?.skins?.length) {
        const cj = (meta.skins?.[0]?.joints || []).find(j => nodes[j]?.name === n?.name)
        if (cj !== undefined && nodes[cj]?.inverseBindMatrix) ibm = nodes[cj].inverseBindMatrix
      }
      inverses.push(ibm ? new THREE.Matrix4().fromArray(ibm) : new THREE.Matrix4())
    })
    skin.joints.forEach((j, a) => {
      for (const c of rigNodes[j]?.children || []) {
        const ci = skin.joints.indexOf(c)
        if (ci !== -1) bones[a].add(bones[ci])
      }
    })
    const entry = { skeleton: new THREE.Skeleton(bones, inverses), bones, rootsAttached: false }
    skelCache.set(key, entry)
    return entry
  }

  // --- node objects; joint nodes are represented by the skin bones instead
  // Skinning runs on the CPU (see updateSkins): the packs' GPU skinning path in this Three build
  // distorts the mesh, while CPU skinning with the very same matrices renders correctly.
  const bakes = []
  const worldMeshes = []
  const objs = nodes.map((n, i) => {
    const o = new THREE.Object3D()
    o.name = n.name || `node${i}`
    if (n.visible === false) o.visible = false
    applyTransform(o, n.transform)
    if (n.geometry !== undefined && geoms[n.geometry]) {
      const sk = n.skin === undefined ? null : skeletonFor(n.skin)
      geoms[n.geometry].forEach((g, pi) => {
        const name = `${nodes[i].name || 'mesh'}_${pi}`
        if (!sk) {
          const mesh = new THREE.Mesh(g, matFor(g))
          mesh.name = name
          o.add(mesh)
          return
        }
        const srcPos = g.getAttribute('position'), srcNor = g.getAttribute('normal')
        const bakedPos = new Float32Array(srcPos.array.length)
        const bakedNor = srcNor ? new Float32Array(srcNor.array.length) : null
        const bg = new THREE.BufferGeometry()
        bg.setAttribute('position', new THREE.BufferAttribute(bakedPos, 3))
        if (bakedNor) bg.setAttribute('normal', new THREE.BufferAttribute(bakedNor, 3))
        const uv = g.getAttribute('uv'); if (uv) bg.setAttribute('uv', uv)
        if (g.getIndex()) bg.setIndex(g.getIndex())
        const mesh = new THREE.Mesh(bg, matFor(g))
        mesh.name = name
        mesh.frustumCulled = false
        // bones live under the model node (so boneWorld carries the pack's node scale); the baked
        // mesh itself is rendered in world space, exactly like the game's identity-bind skinning
        if (!sk.rootsAttached) {
          for (const b of sk.bones) if (!b.parent || !(b.parent instanceof THREE.Bone)) o.add(b)
          sk.rootsAttached = true
        }
        worldMeshes.push({ mesh, visible: n.visible !== false })
        let skinIndex = g.getAttribute('skinIndex')
        if (jointMap && skinIndex) {
          const arr = new Float32Array(skinIndex.count * 4)
          for (let v = 0; v < skinIndex.count; v++) {
            for (let k = 0; k < 4; k++) arr[v * 4 + k] = jointMap[skinIndex.getComponent(v, k)] ?? 0
          }
          skinIndex = new THREE.BufferAttribute(arr, 4)
        }
        bakes.push({
          mesh, node: o, skeleton: sk.skeleton,
          skinIndex, skinWeight: g.getAttribute('skinWeight'),
          srcPos, srcNor, bakedPos, bakedNor,
          bindMatrix: null,   // the model node's world matrix at bind time (filled in below)
        })
      })
    }
    o.userData.pkIndex = i
    return o
  })

  const resolveParent = i => { let p = parentOf[i]; while (p !== -1 && isJoint.has(p)) p = parentOf[p]; return p }
  nodes.forEach((n, i) => {
    if (isJoint.has(i)) return
    const p = resolveParent(i)
    if (p !== -1 && objs[p] !== objs[i]) objs[p].add(objs[i])
  })

  const root = new THREE.Group()
  root.name = 'pk-root'
  const scene = meta.scenes?.[0]
  const sceneNodes = scene?.nodes || scene?.children || []
  if (sceneNodes.length) sceneNodes.forEach(c => { if (c < objs.length && !isJoint.has(c)) root.add(objs[c]) })
  else objs.forEach((o, i) => { if (!o.parent && !isJoint.has(i)) root.add(o) })
  for (const { mesh, visible } of worldMeshes) { mesh.visible = visible; root.add(mesh) }

  root.updateMatrixWorld(true)
  // The pack's inverseBindMatrix is the inverse of the node-chain world matrix, and that chain
  // places the joints in a "lying" frame (character height along the chain's local -z, hips at the
  // chain origin) while the mesh vertices are authored standing (height along +y, origin at the
  // feet). Vertices therefore have to be taken into the skeleton frame first:
  //   skinVertex = RootWorld * Rx(-90deg) * T(0, -hipHeight, 0) * v
  // and the baked result (which is in the skeleton frame) is displayed through the inverse
  // correction so the bind pose renders exactly where the model node puts it.
  const RX = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
  nodes.forEach((n, i) => {
    if (n.geometry === undefined || n.skin === undefined) return
    const w = objs[i].matrixWorld.clone()
    const sk = skeletonFor(n.skin)
    const rootBone = sk.bones.find(b => !b.parent || !(b.parent instanceof THREE.Bone)) || sk.bones[0]
    const rootWorld = (rootBone?.parent || objs[i]).matrixWorld
    const s = rootWorld.getMaxScaleOnAxis() || 1
    const hip = new THREE.Vector3().setFromMatrixPosition(rootWorld).y / s
    const M0 = rootWorld.clone().multiply(RX).multiply(new THREE.Matrix4().makeTranslation(0, -hip, 0))
    const display = w.clone().multiply(M0.clone().invert())
    for (const b of bakes) if (b.mesh.name.startsWith(`${n.name || 'mesh'}_`)) {
      b.bindMatrix = M0
      b.bindBasis = M0
      // the skinned result is expressed back in the model node's frame (baked positions stay
      // "upright along the pack's vertical axis" exactly as before this correction)
      b.display = display
    }
  })

  // rig description used to retarget animation packs onto this skeleton
  const rig = { bones: [], baseQuat: new THREE.Quaternion() }
  const firstSkel = [...skelCache.values()][0]
  if (firstSkel) {
    const bones = firstSkel.bones
    const index = new Map(bones.map((b, i) => [b, i]))
    bones.forEach(b => rig.bones.push({
      name: b.name,
      parent: b.parent && index.has(b.parent) ? index.get(b.parent) : -1,
      restP: b.position.clone(), restQ: b.quaternion.clone(), restS: b.scale.clone(),
    }))
    const rootBone = bones.find(b => !b.parent || !index.has(b.parent))
    if (rootBone?.parent) {
      rootBone.parent.updateWorldMatrix(true, false)
      rig.baseQuat.setFromRotationMatrix(rootBone.parent.matrixWorld)
    }
  }

  const updateSkins = () => updateBakes(bakes)
  updateSkins()
  return { root, objs, materials, geometries: geoms, skeletons: [...skelCache.values()], bakes, rig, updateSkins, meta }
}

// Retarget an animation pack onto this character rig.
// The two packs describe the same skeleton but their joints use different local axes, so the
// animation's absolute local rotations cannot be applied directly. We take the world-space
// rotation delta of each joint (animated vs that pack's own rest pose) and re-apply it to the
// character rig's rest pose, then convert back to local rotations.
export function buildRetargetedClips(animPk, rig, { fps = 24, clips, animIndex = 0, sampleRate = 30 } = {}) {
  const anim = animPk.meta.animations?.[animIndex]
  if (!anim || !rig.bones.length) return {}
  const aNodes = animPk.meta.nodes
  const aParent = new Array(aNodes.length).fill(-1)
  aNodes.forEach((n, i) => (n.children || []).forEach(c => { aParent[c] = i }))
  const chan = new Map()
  for (const d of anim.data) chan.set(d.id, d)

  const dec = tr => {
    const m = new THREE.Matrix4().fromArray(tr)
    if (m.elements[15] === 0) m.elements[15] = 1
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
    m.decompose(p, q, s)
    return { p, q, s }
  }
  const aRest = aNodes.map(n => (n.transform ? dec(n.transform) : { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) }))

  // anim joints: every node that has a rotation channel, in hierarchy order
  const aJoints = []
  const visit = i => {
    if (chan.has(i) && chan.get(i).r) aJoints.push(i)
    for (const c of aNodes[i]?.children || []) visit(c)
  }
  aNodes.forEach((n, i) => { if (aParent[i] === -1) visit(i) })
  const aIndex = new Map(aJoints.map((j, i) => [j, i]))
  const aParentJoint = j => { let p = aParent[j]; while (p !== -1 && !aIndex.has(p)) p = aParent[p]; return p === -1 ? -1 : aIndex.get(p) }
  const aBase = new Map()   // world rotation of each anim joint's parent chain outside the joints
  for (const j of aJoints) {
    let q = new THREE.Quaternion(), p = aParent[j]
    while (p !== -1 && !aIndex.has(p)) { q = aRest[p].q.clone().multiply(q); p = aParent[p] }
    aBase.set(j, q)
  }

  const sample = (c, t, size) => {
    const times = c.times, values = c.values
    const n = times.length
    if (n === 1 || t <= times[0]) return Array.from(values.slice(0, size))
    if (t >= times[n - 1]) return Array.from(values.slice((n - 1) * size, n * size))
    let i = 0
    while (i < n - 2 && times[i + 1] < t) i++
    const k = (t - times[i]) / (times[i + 1] - times[i] || 1)
    const a = values.slice(i * size, i * size + size), b = values.slice((i + 1) * size, (i + 1) * size + size)
    if (size === 4) {
      const qa = new THREE.Quaternion(a[0], a[1], a[2], a[3]), qb = new THREE.Quaternion(b[0], b[1], b[2], b[3])
      qa.slerp(qb, k)
      return [qa.x, qa.y, qa.z, qa.w]
    }
    return a.map((v, j) => v + (b[j] - v) * k)
  }

  const cBones = rig.bones
  const cByName = new Map(cBones.map((b, i) => [b.name, i]))
  // character rest world orientations
  const cRestW = cBones.map(() => new THREE.Quaternion())
  cBones.forEach((b, i) => {
    const parentW = b.parent >= 0 ? cRestW[b.parent] : rig.baseQuat
    cRestW[i] = parentW.clone().multiply(b.restQ)
  })

  const out = {}
  const W = new THREE.Quaternion(), tmp = new THREE.Quaternion(), D = new THREE.Quaternion()
  for (const [clipName, def] of Object.entries(clips)) {
    const [f0, f1] = def.frames
    const t0 = f0 / fps, t1 = f1 / fps
    const steps = Math.max(2, Math.ceil((t1 - t0) * sampleRate))
    const times = new Float32Array(steps + 1)
    for (let s = 0; s <= steps; s++) times[s] = (t1 - t0) * (s / steps)
    const qTracks = cBones.map(() => new Float32Array((steps + 1) * 4))
    const rootIdx = cBones.findIndex(b => b.parent === -1)
    const pTrack = new Float32Array((steps + 1) * 3)

    for (let s = 0; s <= steps; s++) {
      const t = t0 + times[s]
      // anim rig world orientations (animated and rest)
      const aW = new Map(), aWrest = new Map()
      for (const j of aJoints) {
        const c = chan.get(j)
        const qv = sample(c.r, t, 4)
        const q = new THREE.Quaternion(qv[0], qv[1], qv[2], qv[3])
        const pj = aParentJoint(j)
        const parentW = pj >= 0 ? aW.get(aJoints[pj]) : aBase.get(j)
        aW.set(j, parentW.clone().multiply(q))
        const parentRest = pj >= 0 ? aWrest.get(aJoints[pj]) : aBase.get(j)
        aWrest.set(j, parentRest.clone().multiply(aRest[j].q))
      }
      // character local rotations from the world-space deltas
      const cW = new Array(cBones.length)
      for (let i = 0; i < cBones.length; i++) {
        const b = cBones[i]
        const aj = aNodes.findIndex(n => n.name === b.name)
        if (aj >= 0 && aW.has(aj)) {
          D.copy(aW.get(aj)).multiply(aWrest.get(aj).invert())
          cW[i] = D.clone().multiply(cRestW[i])
        } else {
          cW[i] = (b.parent >= 0 ? cW[b.parent] : rig.baseQuat).clone().multiply(b.restQ)
        }
        const parentW = b.parent >= 0 ? cW[b.parent] : rig.baseQuat
        tmp.copy(parentW).invert().multiply(cW[i])
        qTracks[i][s * 4] = tmp.x; qTracks[i][s * 4 + 1] = tmp.y; qTracks[i][s * 4 + 2] = tmp.z; qTracks[i][s * 4 + 3] = tmp.w
      }
      // root motion: apply the anim root's translation delta in the shared parent space
      if (rootIdx >= 0) {
        const b = cBones[rootIdx]
        const aj = aNodes.findIndex(n => n.name === b.name)
        const c = aj >= 0 ? chan.get(aj) : null
        const rest = aj >= 0 ? aRest[aj].p : new THREE.Vector3()
        const pv = c?.t ? sample(c.t, t, 3) : [rest.x, rest.y, rest.z]
        pTrack[s * 3] = b.restP.x + (pv[0] - rest.x)
        pTrack[s * 3 + 1] = b.restP.y + (pv[1] - rest.y)
        pTrack[s * 3 + 2] = b.restP.z + (pv[2] - rest.z)
      }
    }

    const tracks = []
    cBones.forEach((b, i) => {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${cBones[i].name}.quaternion`, times, qTracks[i]))
    })
    if (rootIdx >= 0) tracks.push(new THREE.VectorKeyframeTrack(`${cBones[rootIdx].name}.position`, times, pTrack))
    out[clipName] = new THREE.AnimationClip(clipName, Math.max(0.01, t1 - t0), tracks)
  }
  return out
}

// Recompute every CPU-skinned mesh from the current bone matrices.
// position = sum_i w_i * (boneWorld_i * inverseBind_i) * (bindMatrix * vertex), in world space.
export function updateBakes(bakes) {
  if (!bakes.length) return
  const done = new Set()
  for (const b of bakes) if (!done.has(b.skeleton)) { b.skeleton.update(); done.add(b.skeleton) }
  for (const b of bakes) {
    const bm = b.skeleton.boneMatrices
    const M0 = (b.bindBasis || b.bindMatrix)?.elements || null
    const B = b.display?.elements || null
    const si = b.skinIndex, sw = b.skinWeight
    const n = b.srcPos.count
    const sp = b.srcPos.array, bp = b.bakedPos, sn = b.srcNor?.array, bn = b.bakedNor
    for (let i = 0; i < n; i++) {
      let px = sp[i * 3], py = sp[i * 3 + 1], pz = sp[i * 3 + 2]
      let lx = sn ? sn[i * 3] : 0, ly = sn ? sn[i * 3 + 1] : 0, lz = sn ? sn[i * 3 + 2] : 0
      if (M0) {
        const tx = M0[0] * px + M0[4] * py + M0[8] * pz + M0[12]
        const ty = M0[1] * px + M0[5] * py + M0[9] * pz + M0[13]
        const tz = M0[2] * px + M0[6] * py + M0[10] * pz + M0[14]
        px = tx; py = ty; pz = tz
        const nx2 = M0[0] * lx + M0[4] * ly + M0[8] * lz
        const ny2 = M0[1] * lx + M0[5] * ly + M0[9] * lz
        const nz2 = M0[2] * lx + M0[6] * ly + M0[10] * lz
        lx = nx2; ly = ny2; lz = nz2
      }
      let ax = 0, ay = 0, az = 0, nx = 0, ny = 0, nz = 0
      const hasN = !!sn
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k)
        if (!w) continue
        const o = si.getComponent(i, k) * 16
        ax += (bm[o] * px + bm[o + 4] * py + bm[o + 8] * pz + bm[o + 12]) * w
        ay += (bm[o + 1] * px + bm[o + 5] * py + bm[o + 9] * pz + bm[o + 13]) * w
        az += (bm[o + 2] * px + bm[o + 6] * py + bm[o + 10] * pz + bm[o + 14]) * w
        if (hasN) {
          nx += (bm[o] * lx + bm[o + 4] * ly + bm[o + 8] * lz) * w
          ny += (bm[o + 1] * lx + bm[o + 5] * ly + bm[o + 9] * lz) * w
          nz += (bm[o + 2] * lx + bm[o + 6] * ly + bm[o + 10] * lz) * w
        }
      }
      if (B) {
        const tx = B[0] * ax + B[4] * ay + B[8] * az + B[12]
        const ty = B[1] * ax + B[5] * ay + B[9] * az + B[13]
        const tz = B[2] * ax + B[6] * ay + B[10] * az + B[14]
        ax = tx; ay = ty; az = tz
        const mx = B[0] * nx + B[4] * ny + B[8] * nz
        const my = B[1] * nx + B[5] * ny + B[9] * nz
        const mz = B[2] * nx + B[6] * ny + B[10] * nz
        nx = mx; ny = my; nz = mz
      }
      bp[i * 3] = ax; bp[i * 3 + 1] = ay; bp[i * 3 + 2] = az
      if (hasN) {
        const len = Math.hypot(nx, ny, nz) || 1
        bn[i * 3] = nx / len; bn[i * 3 + 1] = ny / len; bn[i * 3 + 2] = nz / len
      }
    }
    b.mesh.geometry.attributes.position.needsUpdate = true
    if (b.bakedNor) b.mesh.geometry.attributes.normal.needsUpdate = true
  }
}

// Slice an animation pack's long "Take" into named clips (frames come from the game's own table).
// frameFix: per joint name, the quaternion that re-expresses the track's absolute orientation
// (authored in the animation pack's joint frame) in the mesh's own joint frame:
// q(mesh) = frameFix * q(track).
export function buildClips(animPk, targetRoot, { fps = 24, clips, animIndex = 0, lockT = [], frameFix = null } = {}) {
  const anim = animPk.meta.animations?.[animIndex]
  if (!anim) return {}
  const byName = new Map()
  targetRoot.traverse(o => { if (o.name && !byName.has(o.name)) byName.set(o.name, o) })
  const nodeName = id => animPk.meta.nodes[id]?.name
  const out = {}
  for (const [clipName, def] of Object.entries(clips)) {
    const [f0, f1] = def.frames
    const t0 = f0 / fps, t1 = f1 / fps
    const tracks = []
    for (const ch of anim.data) {
      const target = byName.get(nodeName(ch.id))
      if (!target) continue
      for (const [key, prop, size] of [['t', 'position', 3], ['r', 'quaternion', 4], ['s', 'scale', 3]]) {
        const c = ch[key]
        if (!c?.times) continue
        // debug: lock listed bones' translation tracks to the bind pose ('*' = every bone)
        if (key === 't' && (lockT.includes('*') || lockT.includes(nodeName(ch.id)))) continue
        const times = c.times, values = c.values
        // Some clips (run, introRun) start before frame 0; the take's times start negative, so
        // a time window is matched as-is (not clamped) so those frames are kept.
        let first = -1, last = -1
        for (let i = 0; i < times.length; i++) {
          if (times[i] >= t0 - 1e-4 && times[i] <= t1 + 1e-4) { if (first < 0) first = i; last = i }
        }
        if (first < 0) continue
        const n = last - first + 1
        const tt = new Float32Array(n), vv = new Float32Array(n * size)
        for (let k = 0; k < n; k++) {
          tt[k] = Math.max(0, times[first + k] - t0)
          for (let j = 0; j < size; j++) vv[k * size + j] = values[(first + k) * size + j]
        }
        // Use the typed track classes: the bare KeyframeTrack lerps quaternions component-wise
        // (which collapses their length and picks the wrong arc), while QuaternionKeyframeTrack
        // slerps and VectorKeyframeTrack lerps — matching the game's own sampling.
        const TrackClass = prop === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack
        // translation tracks are absolute in the animation pack's frame too: keep the mesh's own
        // rest offset and apply only the animated displacement, rotated into the mesh frame
        const pf = prop === 'position' ? frameFix?.[nodeName(ch.id)] : null
        if (pf) {
          const d = new THREE.Vector3()
          for (let k = 0; k < n; k++) {
            d.set(vv[k * 3] - pf.animRest.x, vv[k * 3 + 1] - pf.animRest.y, vv[k * 3 + 2] - pf.animRest.z).applyQuaternion(pf.q)
            vv[k * 3] = pf.meshRest.x + d.x; vv[k * 3 + 1] = pf.meshRest.y + d.y; vv[k * 3 + 2] = pf.meshRest.z + d.z
          }
        }
        const fix = prop === 'quaternion' ? (frameFix?.[nodeName(ch.id)]?.q ?? null) : null
        if (fix) {
          const q = new THREE.Quaternion()
          for (let k = 0; k < n; k++) {
            q.set(vv[k * 4], vv[k * 4 + 1], vv[k * 4 + 2], vv[k * 4 + 3]).premultiply(fix).normalize()
            vv[k * 4] = q.x; vv[k * 4 + 1] = q.y; vv[k * 4 + 2] = q.z; vv[k * 4 + 3] = q.w
          }
        }
        tracks.push(new TrackClass(`${target.uuid}.${prop}`, tt, vv))
      }
    }
    out[clipName] = new THREE.AnimationClip(clipName, Math.max(0.01, t1 - t0), tracks)
  }
  return out
}
