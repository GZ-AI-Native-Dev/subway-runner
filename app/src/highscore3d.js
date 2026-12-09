// "New High Score!" splash backdrop: gradient + speed lines + Jake running.
//
// The reference (refs/orig/14-highscore-splash.jpg, 1280x720) was measured pixel by pixel:
//   * the backdrop is NOT a vertical gradient - every colour band and every speed line converges
//     on one vanishing point at (1925, 432) px, i.e. right of the frame and 72 px below centre.
//     So the colour is a 1-D function of the angle to that point, which is what the table below is.
//   * the runner is seen from his front-left, running towards screen-left and towards the camera,
//     174 px tall (24% of the frame), feet at y=523, centred on x=731, with a soft dark-green
//     contact shadow (about 126 x 26 px) just below the feet.
//   * six speed lines: thick, almost opaque white at the head, thinning and fading towards the tail.
//
// The module owns its own scene/camera. It builds its OWN Jake instance from the same packs
// (assets.avatarPk / assets.movementPk) instead of calling makeCharacter(assets) a second time:
// makeCharacter re-parents the shared baked meshes, which would rip them away from the game's
// character. Nothing here touches the game world.
import * as THREE from 'three'
import { buildPK, buildClips } from './pk.js'
import { makeCharacter, tex } from './assets.js'
import clipTable from './clips.json'

// ------------------------------------------------------------------ reference measurements --
const REF_W = 1280
const REF_H = 720
const REF_VP = { x: 1925 / REF_W, y: 432 / REF_H }          // vanishing point, normalised
const REF_VP_PX = [1925, 432]
const REF_RUNNER = { cx: 731 / REF_W, feet: 523 / REF_H, h: 174 / REF_H }
const REF_SHADOW = { w: 126, h: 26, dx: -4, dy: 13 }         // px, offset from the feet line

// backdrop colour as a function of u = (y - 432) / (1925 - x) in the reference frame:
//   dark red -> orange-red -> orange -> yellow -> yellow-green -> green -> dark green
// (sampled from the reference; plateaus are stored as two stops so linear interpolation is exact)
const BG_STOPS = [
  [-0.655, '#ba0816'], [-0.49, '#ba0816'], [-0.485, '#ba0915'], [-0.48, '#ba0915'], [-0.475, '#ba0814'],
  [-0.46, '#ba0814'], [-0.455, '#ba0914'], [-0.45, '#ba0914'], [-0.445, '#ba0915'], [-0.44, '#ba0915'],
  [-0.435, '#bb0915'], [-0.43, '#bb0916'], [-0.425, '#bc0916'], [-0.42, '#bc0916'], [-0.415, '#bd0916'],
  [-0.41, '#bd0815'], [-0.405, '#be0914'], [-0.4, '#c00a12'], [-0.395, '#c30d11'], [-0.39, '#c7110f'],
  [-0.385, '#cb140d'], [-0.38, '#ce180a'], [-0.375, '#d21b08'], [-0.37, '#d72106'], [-0.365, '#de2706'],
  [-0.36, '#e32c07'], [-0.355, '#e62f05'], [-0.35, '#e73002'], [-0.345, '#e93002'], [-0.34, '#e93002'],
  [-0.335, '#e93001'], [-0.23, '#e93001'], [-0.225, '#ea3001'], [-0.22, '#ea3002'], [-0.215, '#ea3002'],
  [-0.21, '#e93002'], [-0.205, '#e73201'], [-0.2, '#e73a00'], [-0.195, '#eb4c01'], [-0.19, '#ef6302'],
  [-0.185, '#f47a03'], [-0.18, '#f78c04'], [-0.175, '#f59101'], [-0.17, '#f29200'], [-0.105, '#f29200'],
  [-0.1, '#f39200'], [-0.095, '#f39200'], [-0.09, '#f29300'], [-0.085, '#f09700'], [-0.08, '#f0a601'],
  [-0.075, '#f0bc02'], [-0.07, '#f0d104'], [-0.065, '#edd901'], [-0.06, '#ecd900'], [-0.025, '#ecd900'],
  [-0.02, '#edd801'], [-0.015, '#edd801'], [-0.01, '#e8d903'], [-0.005, '#d9d802'], [0.0, '#c6d400'],
  [0.005, '#bcd500'], [0.01, '#b5d701'], [0.015, '#b3d600'], [0.02, '#b4d500'], [0.025, '#b4d500'],
  [0.03, '#b4d502'], [0.035, '#b4d500'], [0.065, '#b4d500'], [0.07, '#b4d600'], [0.075, '#b1d602'],
  [0.08, '#a1d303'], [0.085, '#81c501'], [0.09, '#62bb01'], [0.095, '#55b801'], [0.1, '#53b902'],
  [0.105, '#53b902'], [0.11, '#53b900'], [0.16, '#53b900'], [0.165, '#50b902'], [0.17, '#4eb903'],
  [0.175, '#47b804'], [0.18, '#39b406'], [0.185, '#29b106'], [0.19, '#1bac05'], [0.195, '#12aa07'],
  [0.2, '#0dab09'], [0.205, '#0cab09'], [0.21, '#0cab0b'], [0.215, '#0caa0b'], [0.33, '#0caa0b'],
  [0.335, '#0caa0d'], [0.34, '#0ca910'], [0.345, '#0ca716'], [0.35, '#0ca61e'], [0.355, '#0ca327'],
  [0.36, '#0da132'], [0.365, '#0d9f3b'], [0.37, '#0c9d44'], [0.375, '#0c9c4b'], [0.38, '#0c9a52'],
  [0.385, '#0c9956'], [0.39, '#0c9859'], [0.395, '#0c985b'], [0.4, '#0c985b'], [0.405, '#0c975c'],
  [0.41, '#0d975c'], [0.415, '#0d975c'], [0.42, '#0c975d'], [0.425, '#0c955d'], [0.43, '#0d965d'],
]
const BG = BG_STOPS.map(([u, hex]) => {
  const n = parseInt(hex.slice(1), 16)
  return [u, (n >> 16) & 255, (n >> 8) & 255, n & 255]
})
const BG_U0 = BG[0][0]
const BG_U1 = BG[BG.length - 1][0]
const BG_LUT_N = 2048
const BG_LUT = new Uint8Array(BG_LUT_N * 3)
for (let i = 0; i < BG_LUT_N; i++) {
  const u = BG_U0 + (BG_U1 - BG_U0) * i / (BG_LUT_N - 1)
  let k = 0
  while (k < BG.length - 2 && BG[k + 1][0] <= u) k++
  const a = BG[k], b = BG[k + 1]
  const t = b[0] > a[0] ? Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))) : 0
  for (let c = 0; c < 3; c++) BG_LUT[i * 3 + c] = Math.round(a[1 + c] + (b[1 + c] - a[1 + c]) * t)
}

// Speed lines, measured in the reference (px). head = leading end (towards the vanishing point),
// tail = trailing end (always on the line through the head and the vanishing point),
// w = thickness in px, a = opacity, both piecewise linear along u (0 = head, 1 = tail).
// The first six are the ones visible in the reference frame at t = 0; the five extra ones start
// nearer than the reference frame (z0 < 1), so they are off-screen at t = 0 and cycle in afterwards.
const tailOn = (hx, hy, tx) => [tx, hy + (REF_VP_PX[1] - hy) * (tx - hx) / (REF_VP_PX[0] - hx)]
const STREAKS = [
  { head: [605, 470], tailX: 32, speed: 0.62,
    w: [[0, 8.2], [0.5, 6.6], [1, 5.2]], a: [[0, 0.92], [0.5, 0.83], [0.88, 0.36], [1, 0.26]] },
  { head: [108, 456], tailX: -420, speed: 0.7,
    w: [[0, 10], [1, 7.5]], a: [[0, 0.95], [1, 0.55]] },
  { head: [340, 594], tailX: -40, speed: 0.66,
    w: [[0, 7.8], [0.5, 7.0], [1, 6.4]], a: [[0, 0.9], [0.5, 0.87], [1, 0.78]] },
  { head: [1279, 258], tailX: 966, speed: 0.58,
    w: [[0, 7.5], [0.5, 6.2], [1, 5.0]], a: [[0, 1.0], [0.5, 1.0], [0.62, 0.33], [1, 0.24]] },
  { head: [1279, 327], tailX: 1136, speed: 0.52,
    w: [[0, 12], [0.5, 12], [1, 11]], a: [[0, 0.44], [0.5, 0.29], [1, 0.18]] },
  { head: [1279, 503], tailX: 1000, speed: 0.6,
    w: [[0, 7.0], [0.5, 6.8], [1, 6.0]], a: [[0, 1.0], [0.5, 0.86], [1, 0.68]] },
  // extra lines: their z0 keeps them off-screen in the reference frame (t = 0) and their phases
  // are spread so that roughly five to ten lines are on screen at any moment
  { head: [700, 92], tailX: 380, speed: 1.32, z0: 0.512,
    w: [[0, 7], [1, 5]], a: [[0, 0.9], [1, 0.3]] },
  { head: [260, 250], tailX: -140, speed: 0.6, z0: 0.538,
    w: [[0, 8], [1, 5.5]], a: [[0, 0.9], [1, 0.35]] },
  { head: [820, 690], tailX: 500, speed: 0.46, z0: 0.694,
    w: [[0, 8], [1, 5]], a: [[0, 0.88], [1, 0.3]] },
  { head: [1180, 610], tailX: 880, speed: 0.91, z0: 0.512,
    w: [[0, 7], [1, 5]], a: [[0, 0.85], [1, 0.3]] },
  { head: [980, 130], tailX: 660, speed: 0.58, z0: 0.474,
    w: [[0, 6], [1, 4.5]], a: [[0, 0.8], [1, 0.25]] },
]
const Z_NEAR = 0.45        // depth multiplier: < 1 = closer than the reference frame (off-screen)
const Z_FAR = 2.7          // > 1 = further away, shrunk towards the vanishing point
const STREAK_SEG = 14

const DEFAULTS = {
  clip: 'run_HighScore_main', // the clip the original plays on this screen; 'run' also works
  rate: 1,
  phase: 1.54,             // clip time of the first frame - 1.54 s is the pose of the reference
  fit: 'phase',            // 'phase' = fit the silhouette of that pose, 'union' = the whole cycle
  facing: 'left',          // 'left' = the reference; 'right' = mirrored (runner runs to the right)
  jakeYaw: 6,              // extra degrees he turns towards the camera
  jakeHeight: 1,           // multiplies the reference height (174 px of 720)
  jakeCenterX: null,       // normalised; default = the reference
  jakeFeetY: null,         // normalised; default = the reference
  fov: 32,
  distance: 18,
  streaks: true,
  streakDirection: 'recede', // 'recede' = away from the camera (matches the reference framing)
  rimColor: 0xffd49a,
  rimStrength: 0.42,
  rimPower: 2.4,
  shade: 0.4,              // how much a fixed key light darkens the side away from it
  shadow: true,
  shadowColor: 0x1f3d00,
  shadowStrength: 0.42,
  background: true,
}

// ------------------------------------------------------------------ small helpers ----------
function hexRGB(n) { return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] }

function sampleProfile(p, u) {
  if (u <= p[0][0]) return p[0][1]
  for (let i = 1; i < p.length; i++) {
    if (u <= p[i][0]) {
      const a = p[i - 1], b = p[i]
      return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0])
    }
  }
  return p[p.length - 1][1]
}

function paintBackground(canvas, mirror) {
  const cw = canvas.width, ch = canvas.height
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(cw, ch)
  const d = img.data
  const vpX = mirror ? 1 - REF_VP.x : REF_VP.x
  const kx = 1 / cw, ky = 1 / ch
  const scale = BG_LUT_N - 1
  const inv = scale / (BG_U1 - BG_U0)
  for (let j = 0; j < ch; j++) {
    const ny = (j + 0.5) * ky
    const dy = 0.5625 * (ny - REF_VP.y)
    for (let i = 0; i < cw; i++) {
      const nx = (i + 0.5) * kx
      const den = mirror ? nx - vpX : vpX - nx
      let idx = Math.round((dy / den - BG_U0) * inv)
      if (idx < 0) idx = 0; else if (idx > scale) idx = scale
      const o = (j * cw + i) * 4
      d[o] = BG_LUT[idx * 3]; d[o + 1] = BG_LUT[idx * 3 + 1]; d[o + 2] = BG_LUT[idx * 3 + 2]; d[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

// the same frame fix loadAssets() applies when the page is opened with ?fix=1
function frameFixFor(assets) {
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('fix') !== '1') return null
  const rest = pk => {
    const out = {}
    for (const j of pk.meta.skins?.[0]?.joints || []) {
      const n = pk.meta.nodes[j]
      const m = new THREE.Matrix4().fromArray(n.transform || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
      m.decompose(p, q, s)
      out[n.name] = { q, p }
    }
    return out
  }
  const meshRest = rest(assets.avatarPk), animRest = rest(assets.movementPk)
  const fix = {}
  for (const [name, va] of Object.entries(meshRest)) {
    const an = animRest[name]
    if (an) fix[name] = { q: va.q.clone().multiply(an.q.clone().invert()), meshRest: va.p, animRest: an.p }
  }
  return fix
}

function buildRunner(assets, clip, rate) {
  const built = buildPK(assets.avatarPk, {
    resolveTexture: m => (m.name === 'jake_outfit1_shader' ? tex('jake-tex-1@2x.png')
      : m.name === 'jake_outfit2_shader' ? tex('jake-tex-2@2x.png') : tex('jake-tex@2x.png')),
  })
  const table = clipTable.movement
  const want = {}
  for (const n of ['run', clip]) if (table.clips[n]) want[n] = table.clips[n]
  const clips = buildClips(assets.movementPk, built.root, { fps: table.fps, clips: want, frameFix: frameFixFor(assets) })
  const jake = makeCharacter({ character: built, clips })
  // the hand props are baked into the same skinned set - keep them out of the splash
  jake.wrap.traverse(o => { if (/^(Jake_sandwich|Jake_sprayCan)/.test(o.name)) o.visible = false })
  const name = clips[clip] ? clip : 'run'
  // makeCharacter() uncaches the 'run' action after sampling the foot height. With only a couple
  // of clips bound, three r169 then drops that action's bindings from the mixer without clearing
  // their cache index, so re-playing the very same action object throws in _lendBinding. Asking
  // the mixer for the clip again gives a fresh action with fresh bindings.
  const fresh = jake.mixer.clipAction(clips[name])
  if (fresh && fresh !== jake.actions[name]) jake.actions[name] = fresh
  jake.play(name, { rate, fade: 0 })
  return { jake, built, clipName: name }
}

// unlit atlas colour, shaped by a fixed key light and finished with a warm fresnel rim, so he
// reads against the bright backdrop without depending on the packs' own (unlit) materials
function applyLook(built, o) {
  const [r, g, b] = hexRGB(o.rimColor)
  const power = o.rimPower, strength = o.rimStrength, shade = o.shade
  const done = new Map()
  for (const bk of built.bakes) {
    const src = bk.mesh.material
    if (!src || done.has(src)) continue
    const mat = new THREE.MeshPhongMaterial({
      name: `hs_${src.name || 'jake'}`,
      map: src.map, emissiveMap: src.map, emissive: 0xffffff,
      color: 0x000000, specular: 0x000000, shininess: 1,
      transparent: src.transparent, opacity: src.opacity, alphaTest: src.alphaTest,
      side: src.side, depthWrite: src.depthWrite,
    })
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 hsN = normalize( vNormal );
          float hsL = clamp( dot( hsN, normalize( vec3( -0.45, 0.55, 0.70 ) ) ), 0.0, 1.0 );
          totalEmissiveRadiance *= ( ${(1 - shade * 0.55).toFixed(3)} + ${(shade * 1.35).toFixed(3)} * hsL );
          float hsF = pow( 1.0 - clamp( abs( dot( hsN, normalize( vViewPosition ) ) ), 0.0, 1.0 ), ${power.toFixed(3)} );
          totalEmissiveRadiance += vec3( ${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)} ) * hsF * ${strength.toFixed(4)};
        }`)
    }
    mat.customProgramCacheKey = () => `hs-look-${power}-${strength}-${shade}-${r}-${g}-${b}`
    done.set(src, mat)
    bk.mesh.material = mat
  }
  return [...done.values()]
}

// semi-transparent, alpha-blended, but still in the opaque render list (so it draws before the
// runner and never needs depth sorting): transparent:false + CustomBlending keeps three.js from
// defining OPAQUE, so the fragment alpha survives.
function blendOverlay(params) {
  return new THREE.ShaderMaterial({
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...params,
  })
}

// ------------------------------------------------------------------------------- factory ----
/**
 * createHighscore3D({ assets, renderer, ...options })
 *   assets   result of loadAssets() (needs .avatarPk and .movementPk)
 *   renderer the shared WebGLRenderer (only read for the canvas size)
 * options (all optional) are listed in DEFAULTS above.
 * returns { scene, camera, update(dt), resize(w, h), dispose(), setTime(t), debugBoxes(n), jake, info }
 *   resize(w, h) takes the canvas size in CSS pixels (the same values main.js passes to
 *   renderer.setSize); everything is laid out relative to it.
 */
export async function createHighscore3D({ assets, renderer, ...options } = {}) {
  const o = { ...DEFAULTS, ...options }
  const mirror = o.facing === 'right'
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(o.fov, REF_W / REF_H, 0.5, 400)

  let W = REF_W, H = REF_H
  const canvas = renderer?.domElement
  if (canvas?.clientWidth > 0 && canvas?.clientHeight > 0) { W = canvas.clientWidth; H = canvas.clientHeight }
  else if (renderer?.getDrawingBufferSize) {
    const s = renderer.getDrawingBufferSize(new THREE.Vector2())
    if (s.x > 0 && s.y > 0) { W = s.x; H = s.y }
  }

  // ---- backdrop -------------------------------------------------------------------------
  const bgCanvas = document.createElement('canvas')
  const bgTex = new THREE.CanvasTexture(bgCanvas)
  bgTex.colorSpace = THREE.SRGBColorSpace
  bgTex.minFilter = THREE.LinearFilter
  bgTex.magFilter = THREE.LinearFilter
  bgTex.generateMipmaps = false
  if (o.background) scene.background = bgTex

  // ---- runner ---------------------------------------------------------------------------
  const { jake, built, clipName } = buildRunner(assets, o.clip, o.rate)
  const lookMats = applyLook(built, o)
  jake.wrap.rotation.y = (mirror ? -1 : 1) * THREE.MathUtils.degToRad(o.jakeYaw)
  scene.add(jake.rig)      // must stay untransformed: the CPU skinning uses these world matrices
  scene.add(jake.wrap)

  // ---- contact shadow: a soft blob in screen space, pinned under the feet ------------------
  const shadowGeo = new THREE.BufferGeometry()
  const shadowPos = new Float32Array(12)
  shadowGeo.setAttribute('position', new THREE.BufferAttribute(shadowPos, 3))
  shadowGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
  shadowGeo.setIndex([0, 1, 2, 1, 3, 2])
  const shadowMat = blendOverlay({
    uniforms: { uColor: { value: new THREE.Color(o.shadowColor) }, uStrength: { value: o.shadowStrength } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying vec2 vUv;
      void main(){
        float r = length( vUv * 2.0 - 1.0 );
        float a = pow( clamp( 1.0 - r, 0.0, 1.0 ), 1.6 );
        gl_FragColor = vec4( uColor, a * uStrength );
      }`,
  })
  const shadow = new THREE.Mesh(shadowGeo, shadowMat)
  shadow.renderOrder = -5
  shadow.frustumCulled = false
  shadow.visible = !!o.shadow
  scene.add(shadow)

  // ---- speed lines (screen space, so they always converge on the same point) ---------------
  const streakCount = o.streaks ? STREAKS.length : 0
  const streakPos = new Float32Array(streakCount * (STREAK_SEG + 1) * 2 * 3)
  const streakCol = new Float32Array(streakCount * (STREAK_SEG + 1) * 2 * 4)
  const streakIdx = new Uint16Array(streakCount * STREAK_SEG * 6)
  const streakGeo = new THREE.BufferGeometry()
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3))
  streakGeo.setAttribute('aColor', new THREE.BufferAttribute(streakCol, 4))
  streakGeo.setIndex(new THREE.BufferAttribute(streakIdx, 1))
  const streakMat = blendOverlay({
    vertexShader: 'attribute vec4 aColor; varying vec4 vColor; void main(){ vColor = aColor; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: 'varying vec4 vColor; void main(){ gl_FragColor = vColor; }',
  })
  const streakMesh = new THREE.Mesh(streakGeo, streakMat)
  streakMesh.renderOrder = -10
  streakMesh.frustumCulled = false
  streakMesh.visible = streakCount > 0
  scene.add(streakMesh)

  const streaks = STREAKS.map(s => {
    const tail = tailOn(s.head[0], s.head[1], s.tailX)
    return {
      hx: mirror ? REF_W - s.head[0] : s.head[0], hy: s.head[1],
      tx: mirror ? REF_W - tail[0] : tail[0], ty: tail[1],
      w: s.w, a: s.a, speed: s.speed, z0: s.z0 ?? 1,
    }
  })

  // ---- layout ---------------------------------------------------------------------------
  const info = { clip: clipName, facing: o.facing, fov: o.fov, jakeYaw: o.jakeYaw, fit: o.fit, phase: o.phase }
  const _v = new THREE.Vector3()
  const camRight = new THREE.Vector3()
  const camUp = new THREE.Vector3()
  const camDir = new THREE.Vector3()

  function placeCamera(phi, pitch) {
    const D = o.distance
    camera.position.set((mirror ? 1 : -1) * Math.sin(phi) * D, 1.25, -Math.cos(phi) * D)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, 1.25, 0)
    camera.rotateX(pitch)                       // look up, so the horizon sits at the VP row
    camera.updateMatrixWorld(true)
  }

  function projectPx(x, y, z) {
    _v.set(x, y, z).project(camera)
    return [(_v.x * 0.5 + 0.5) * W, (0.5 - _v.y * 0.5) * H]
  }

  function visibleIn(mesh) {
    for (let n = mesh; n; n = n.parent) if (!n.visible) return false
    return true
  }

  function measure() {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const b of built.bakes) {
      if (!visibleIn(b.mesh)) continue
      const arr = b.bakedPos
      const mw = b.mesh.matrixWorld
      for (let i = 0; i < arr.length; i += 3) {
        _v.set(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(mw).project(camera)
        const px = (_v.x * 0.5 + 0.5) * W, py = (0.5 - _v.y * 0.5) * H
        if (px < minX) minX = px
        if (px > maxX) maxX = px
        if (py < minY) minY = py
        if (py > maxY) maxY = py
      }
    }
    return { minX, maxX, minY, maxY }
  }

  function pose(t) {
    const act = jake.actions[clipName]
    if (t != null) act.time = t
    jake.mixer.update(0)
    jake.normalizeBones()
    jake.rig.updateMatrixWorld(true)
    built.updateSkins()
    jake.wrap.updateMatrixWorld(true)
  }

  function measureUnion(samples = 12) {
    const act = jake.actions[clipName]
    const dur = act.getClip().duration
    const keep = act.time
    const u = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
    for (let i = 0; i < samples; i++) {
      pose(dur * i / samples)
      const m = measure()
      u.minX = Math.min(u.minX, m.minX); u.maxX = Math.max(u.maxX, m.maxX)
      u.minY = Math.min(u.minY, m.minY); u.maxY = Math.max(u.maxY, m.maxY)
    }
    pose(keep)
    return u
  }

  function measureFit() {
    if (o.fit === 'union' || o.phase == null) return measureUnion()
    const keep = jake.actions[clipName].time
    pose(o.phase)
    const m = measure()
    pose(keep)
    return m
  }

  let vpX = 0, vpY = 0, fpx = 1
  function layout() {
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    fpx = (H / 2) / Math.tan(THREE.MathUtils.degToRad(o.fov) / 2)
    const pitch = Math.atan((REF_VP.y - 0.5) * H / fpx)
    const wantX = (mirror ? 1 - REF_VP.x : REF_VP.x) * W
    // the mirrored layout only flips the sign of the screen x, so solve with absolute values
    const target = Math.atan(Math.abs(wantX - W / 2) / fpx)
    let phi = target
    for (let i = 0; i < 8; i++) {
      placeCamera(phi, pitch)
      const p = projectPx(camera.position.x, camera.position.y, camera.position.z + 1e5)
      phi += target - Math.atan(Math.abs(p[0] - W / 2) / fpx)
    }
    placeCamera(phi, pitch)
    const vp = projectPx(camera.position.x, camera.position.y, camera.position.z + 1e5)
    vpX = vp[0]; vpY = vp[1]
    camRight.setFromMatrixColumn(camera.matrixWorld, 0)
    camUp.setFromMatrixColumn(camera.matrixWorld, 1)
    camDir.setFromMatrixColumn(camera.matrixWorld, 2).negate()

    // fit the runner: scale + position him so his silhouette matches the reference
    const wantH = REF_RUNNER.h * H * o.jakeHeight
    const wantCx = (o.jakeCenterX ?? (mirror ? 1 - REF_RUNNER.cx : REF_RUNNER.cx)) * W
    const wantFeet = (o.jakeFeetY ?? REF_RUNNER.feet) * H
    jake.wrap.scale.setScalar(1)
    jake.wrap.position.set(0, 0, 0)
    for (let pass = 0; pass < 3; pass++) {
      const u0 = measureFit()
      const k = wantH / Math.max(1, u0.maxY - u0.minY)
      jake.wrap.scale.multiplyScalar(k)
      jake.wrap.updateMatrixWorld(true)
      const u1 = measureFit()
      const dx = wantCx - (u1.minX + u1.maxX) / 2
      const dy = wantFeet - u1.maxY
      const depth = _v.copy(jake.wrap.position).sub(camera.position).dot(camDir)
      const wpp = depth / fpx
      jake.wrap.position.addScaledVector(camRight, dx * wpp).addScaledVector(camUp, -dy * wpp)
      jake.wrap.updateMatrixWorld(true)
    }
    const box = measureFit()

    // contact shadow: a soft blob pinned just below the feet line
    const sk = (H / REF_H) * o.jakeHeight
    const scx = (box.minX + box.maxX) / 2 + (mirror ? -1 : 1) * REF_SHADOW.dx * sk
    const scy = box.maxY + REF_SHADOW.dy * sk
    const shw = REF_SHADOW.w * 0.5 * sk, shh = REF_SHADOW.h * 0.5 * sk
    const x0 = (scx - shw) / W * 2 - 1, x1 = (scx + shw) / W * 2 - 1
    const y0 = 1 - (scy - shh) / H * 2, y1 = 1 - (scy + shh) / H * 2
    shadowPos.set([x0, y0, 0, x1, y0, 0, x0, y1, 0, x1, y1, 0])
    shadowGeo.attributes.position.needsUpdate = true

    // backdrop
    const bh = 360
    const bw = Math.max(2, Math.min(1280, Math.round(bh * W / H)))
    if (bgCanvas.width !== bw || bgCanvas.height !== bh) { bgCanvas.width = bw; bgCanvas.height = bh }
    paintBackground(bgCanvas, mirror)
    bgTex.needsUpdate = true

    Object.assign(info, {
      frame: [W, H],
      vanishingPointPx: [+vpX.toFixed(1), +vpY.toFixed(1)],
      cameraPhiDeg: +(THREE.MathUtils.radToDeg(phi)).toFixed(2),
      cameraPitchDeg: +(THREE.MathUtils.radToDeg(pitch)).toFixed(2),
      cameraPosition: camera.position.toArray().map(n => +n.toFixed(3)),
      runnerScale: +jake.wrap.scale.x.toFixed(4),
      runnerPosition: jake.wrap.position.toArray().map(n => +n.toFixed(3)),
      runnerBoxPx: { x: [+box.minX.toFixed(1), +box.maxX.toFixed(1)], y: [+box.minY.toFixed(1), +box.maxY.toFixed(1)] },
      runnerHeightPx: +(box.maxY - box.minY).toFixed(1),
      shadowPx: { cx: +scx.toFixed(1), cy: +scy.toFixed(1), w: +(shw * 2).toFixed(1), h: +(shh * 2).toFixed(1) },
    })
  }

  // ---- speed lines ----------------------------------------------------------------------
  let streakTime = 0
  function buildStreaks() {
    if (!streakCount) return
    const dir = o.streakDirection === 'advance' ? -1 : 1
    const zRange = Z_FAR - Z_NEAR
    const sx = W / REF_W, sy = H / REF_H
    const px = H / REF_H
    let v = 0, ii = 0, used = 0
    for (const s of streaks) {
      const z = Z_NEAR + ((((s.z0 - Z_NEAR + dir * s.speed * streakTime) % zRange) + zRange) % zRange)
      const k = 1 / z
      const hx = vpX + (s.hx * sx - vpX) * k, hy = vpY + (s.hy * sy - vpY) * k
      const tx = vpX + (s.tx * sx - vpX) * k, ty = vpY + (s.ty * sy - vpY) * k
      const len = Math.hypot(tx - hx, ty - hy)
      if (len < 3) continue
      const p = (z - Z_NEAR) / zRange
      const fade = Math.min(1, p / 0.14) * Math.min(1, (1 - p) / 0.3)
      const dx = (tx - hx) / len, dy = (ty - hy) / len
      const nx = -dy, ny = dx
      const cap = Math.min(0.5, (sampleProfile(s.w, 0) * px * 0.5) / len)
      const base = used
      for (let i = 0; i <= STREAK_SEG; i++) {
        // the first three vertices shape the rounded head, the rest run evenly to the tail
        const u = i < 3 ? cap * (i === 0 ? 0 : i === 1 ? 0.35 : 0.7) : cap + (1 - cap) * (i - 3) / (STREAK_SEG - 3)
        const px0 = hx + (tx - hx) * u, py0 = hy + (ty - hy) * u
        const shape = u < cap ? Math.sqrt(Math.max(0, 1 - ((cap - u) / cap) ** 2)) : 1
        const hw = sampleProfile(s.w, u) * px * 0.5 * shape
        const a = sampleProfile(s.a, u) * fade
        const x0 = (px0 + nx * hw) / W * 2 - 1, y0 = 1 - (py0 + ny * hw) / H * 2
        const x1 = (px0 - nx * hw) / W * 2 - 1, y1 = 1 - (py0 - ny * hw) / H * 2
        streakPos[v * 3] = x0; streakPos[v * 3 + 1] = y0; streakPos[v * 3 + 2] = 0
        streakCol[v * 4] = 1; streakCol[v * 4 + 1] = 1; streakCol[v * 4 + 2] = 1; streakCol[v * 4 + 3] = a
        v++
        streakPos[v * 3] = x1; streakPos[v * 3 + 1] = y1; streakPos[v * 3 + 2] = 0
        streakCol[v * 4] = 1; streakCol[v * 4 + 1] = 1; streakCol[v * 4 + 2] = 1; streakCol[v * 4 + 3] = a
        v++
      }
      for (let i = 0; i < STREAK_SEG; i++) {
        const a = base + i * 2
        streakIdx[ii++] = a; streakIdx[ii++] = a + 1; streakIdx[ii++] = a + 2
        streakIdx[ii++] = a + 1; streakIdx[ii++] = a + 3; streakIdx[ii++] = a + 2
      }
      used += (STREAK_SEG + 1) * 2
    }
    streakGeo.setDrawRange(0, ii)
    streakGeo.attributes.position.needsUpdate = true
    streakGeo.attributes.aColor.needsUpdate = true
    streakGeo.index.needsUpdate = true
  }

  // ---- public ---------------------------------------------------------------------------
  function update(dt = 0) {
    jake.mixer.update(dt)
    jake.normalizeBones()
    jake.rig.updateMatrixWorld(true)
    built.updateSkins()
    streakTime += dt
    buildStreaks()
  }

  function resize(w, h) {
    if (!(w > 0 && h > 0)) return
    W = w; H = h
    layout()
    buildStreaks()
  }

  function setTime(t) {
    const act = jake.actions[clipName]
    act.time = ((o.phase ?? 0) + t) % act.getClip().duration
    jake.mixer.update(0)
    jake.normalizeBones()
    jake.rig.updateMatrixWorld(true)
    built.updateSkins()
    streakTime = t
    buildStreaks()
  }

  function debugBoxes(samples = 12) {
    const act = jake.actions[clipName]
    const dur = act.getClip().duration
    const keep = act.time
    const out = []
    for (let i = 0; i < samples; i++) {
      pose(dur * i / samples)
      const m = measure()
      out.push([+m.minX.toFixed(1), +m.maxX.toFixed(1), +m.minY.toFixed(1), +m.maxY.toFixed(1)])
    }
    pose(keep)
    return { duration: +dur.toFixed(4), boxes: out }
  }

  function dispose() {
    jake.stop()
    jake.mixer.stopAllAction()
    scene.remove(jake.rig, jake.wrap, shadow, streakMesh)
    for (const b of built.bakes) b.mesh.geometry.dispose()
    for (const m of lookMats) m.dispose()
    shadowGeo.dispose(); shadowMat.dispose()
    streakGeo.dispose(); streakMat.dispose()
    bgTex.dispose()
    scene.background = null
  }

  if (o.phase != null) jake.actions[clipName].time = o.phase % jake.actions[clipName].getClip().duration
  layout()
  buildStreaks()
  update(0)

  return { scene, camera, update, resize, dispose, setTime, debugBoxes, jake, info }
}
