// Verification harness: render one decoded .pk pack (optionally with an animation clip).
//   ?model=jake|trains|props|env  &pick=<node name>  &clip=run|none  &t=<seconds>
//   &az=180 &el=10 &dist=1.6 &fov=45  &rotx=deg &roty=deg  &hide=a,b  &showall=1  &rig=anim
import * as THREE from 'three'
import { loadPK, buildPK, buildClips } from './pk.js'
import clipTable from './clips.json'

const q = new URLSearchParams(location.search)
const BASE = '/game/'
const model = q.get('model') || 'jake'
const az = (+(q.get('az') ?? 180)) * Math.PI / 180
const el = (+(q.get('el') ?? 12)) * Math.PI / 180
const distK = +(q.get('dist') ?? 1.6)

const texLoader = new THREE.TextureLoader()
const cache = new Map()
function tex(file) {
  if (cache.has(file)) return cache.get(file)
  const t = texLoader.load(BASE + file)
  t.flipY = true
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  cache.set(file, t)
  return t
}

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(1)
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fd6ff)
scene.add(new THREE.HemisphereLight(0xffffff, 0x7a8a99, 1.4))
const sun = new THREE.DirectionalLight(0xffffff, 1.8)
sun.position.set(5, 10, -4)
scene.add(sun)

const MODELS = {
  jake: {
    pk: 'avatar_jake.pk',
    tex: m => (m.name === 'jake_outfit1_shader' ? tex('jake-tex-1@2x.png')
      : m.name === 'jake_outfit2_shader' ? tex('jake-tex-2@2x.png')
      : tex('jake-tex@2x.png')),
    anim: { pk: 'movement.pk', table: 'movement' },
  },
  trains: { pk: 'trains-full.pk', tex: () => tex('trains-tex@2x.png'), pick: q.get('pick') || 'train_standard' },
  blockers: { pk: 'environment-basic.pk', tex: () => tex('environment-tex@2x.png'), pick: q.get('pick') || 'blocker_jump' },
  props: {
    pk: 'props.pk',
    tex: m => (m.name === 'effects_shader' ? tex('effects-tex@2x.png') : tex('props-tex@2x.png')),
    pick: q.get('pick') || 'currency_coin',
  },
  env: { pk: 'environment-full.pk', tex: () => tex('environment-tex@2x.png'), pick: q.get('pick') || null },
}
const cfg = MODELS[model]
const pk = await loadPK(BASE + cfg.pk)
const animPk = cfg.anim ? await loadPK(BASE + cfg.anim.pk) : null
const built = buildPK(pk, { resolveTexture: cfg.tex, animRig: q.get('rig') === 'anim' ? animPk : null })

let shown = built.root
if (cfg.pick) {
  const found = built.objs.find(o => o.name === cfg.pick)
  if (found) { shown = new THREE.Group(); shown.add(found) } else console.warn('pick not found:', cfg.pick)
}
if (q.get('showall')) built.objs.forEach(o => { o.visible = true })
for (const name of (q.get('hide') || '').split(',').filter(Boolean)) {
  built.objs.filter(o => o.name === name).forEach(o => { o.visible = false })
}
const effectivelyVisible = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true }
if (q.get('rotx')) shown.rotation.x = +q.get('rotx') * Math.PI / 180
if (q.get('roty')) shown.rotation.y = +q.get('roty') * Math.PI / 180
scene.add(shown)

let mixer = null, clipName = null
if (animPk) {
  const table = clipTable[cfg.anim.table]
const lockQ = (new URLSearchParams(location.search).get('lockt') || '').split(',').filter(Boolean)
  const clips = buildClips(animPk, built.root, { fps: table.fps, clips: table.clips, lockT: lockQ })
  clipName = q.get('clip') || 'run'
  if (clipName !== 'none' && clips[clipName]) {
    mixer = new THREE.AnimationMixer(built.root)
    const action = mixer.clipAction(clips[clipName])
    action.setLoop(THREE.LoopRepeat)
    action.play()
  } else clipName = null
  window.__clips = Object.keys(clips)
}

function normalizeBones() {
  for (const b of built.skeletons[0]?.bones || []) b.quaternion.normalize()
}

const freezeT = q.get('t') !== null ? +q.get('t') : null
if (mixer && freezeT !== null) mixer.setTime(freezeT)
normalizeBones()
shown.updateMatrixWorld(true)   // bones' world matrices must be current before skinning
built.updateSkins()

shown.updateMatrixWorld(true)
const box = new THREE.Box3()
shown.traverse(o => {
  if (!o.isMesh || !effectivelyVisible(o)) return
  if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
  box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld))
})
const size = box.getSize(new THREE.Vector3())
const centre = box.getCenter(new THREE.Vector3())
const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1
const camera = new THREE.PerspectiveCamera(+(q.get('fov') ?? 45), innerWidth / innerHeight, 0.001, 5000)
const d = radius * distK / Math.tan((camera.fov * Math.PI / 180) / 2)
camera.position.set(
  centre.x + Math.sin(az) * Math.cos(el) * d,
  centre.y + Math.sin(el) * d,
  centre.z + Math.cos(az) * Math.cos(el) * d,
)
camera.lookAt(centre)

const clock = new THREE.Clock()
let frames = 0
window.__mixer = mixer
window.__bones = Object.fromEntries((built.skeletons[0]?.bones || []).map(b => [b.name, b]))
window.__skeleton = built.skeletons[0]?.skeleton || null

function skinReport() {
  const out = []
  for (const b of built.bakes || []) {
    const p = b.bakedPos, s = b.srcPos.array
    const M0 = b.bindMatrix?.elements
    const bindWorld = i => {
      const x = s[i * 3], y = s[i * 3 + 1], z = s[i * 3 + 2]
      if (!M0) return [x, y, z]
      return [M0[0] * x + M0[4] * y + M0[8] * z + M0[12], M0[1] * x + M0[5] * y + M0[9] * z + M0[13], M0[2] * x + M0[6] * y + M0[10] * z + M0[14]]
    }
    let mn = Infinity, mx = -Infinity, nan = 0, worst = 0, wi = -1
    for (let i = 0; i < b.srcPos.count; i++) {
      for (let k = 0; k < 3; k++) { const v = p[i * 3 + k]; if (!isFinite(v)) { nan++; continue } if (v < mn) mn = v; if (v > mx) mx = v }
      const bw = bindWorld(i)
      const d = Math.hypot(p[i * 3] - bw[0], p[i * 3 + 1] - bw[1], p[i * 3 + 2] - bw[2])
      if (d > worst) { worst = d; wi = i }
    }
    const names = b.skeleton.bones.map(x => x.name)
    const row = { mesh: b.mesh.name, verts: b.srcPos.count, bakedRange: [+mn.toFixed(4), +mx.toFixed(4)], nan, worstDisplacement: +worst.toFixed(4) }
    if (wi >= 0) {
      row.worstBones = [0, 1, 2, 3].map(k => `${names[b.skinIndex.getComponent(wi, k)] ?? '?'}(${b.skinWeight.getComponent(wi, k).toFixed(2)})`).join(' ')
    }
    out.push(row)
  }
  return out
}

function loop() {
  if (mixer && freezeT === null) mixer.update(clock.getDelta())
  normalizeBones()
  shown.updateMatrixWorld(true)
  built.updateSkins()
  renderer.render(scene, camera)
  if (++frames === 3) {
    window.__info = {
      model, clip: clipName,
      bbox: { min: box.min.toArray().map(v => +v.toFixed(3)), max: box.max.toArray().map(v => +v.toFixed(3)), size: size.toArray().map(v => +v.toFixed(3)) },
      nodes: pk.meta.nodes?.length, geometries: pk.meta.geometry?.length,
      materials: pk.meta.materials?.map(m => m.name),
      skinned: built.skeletons.length,
      clips: window.__clips || null,
      meshes: (() => {
        const out = []
        shown.traverse(o => {
          if (!o.isMesh) return
          const p = o.geometry.getAttribute('position')
          let mn = Infinity, mx = -Infinity
          for (let i = 0; i < p.array.length; i++) { const v = p.array[i]; if (v < mn) mn = v; if (v > mx) mx = v }
          out.push({ name: o.name, verts: p.count, posRange: [+mn.toFixed(3), +mx.toFixed(3)] })
        })
        return out
      })(),
      skin: skinReport(),
    }
    window.__ready = true
  }
  requestAnimationFrame(loop)
}
loop()
