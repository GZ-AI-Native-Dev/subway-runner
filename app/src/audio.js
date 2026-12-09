// Real game audio: the original .ogg effects and the theme, played through WebAudio.
const BASE = './game/audio/'

// game event -> file
export const SOUNDS = {
  footL: 'hero-foot-l.ogg',
  footR: 'hero-foot-r.ogg',
  jump: 'hero-jump.ogg',
  roll: 'hero-roll.ogg',
  dodge: 'hero-dodge.ogg',
  stumble: 'hero-stumble.ogg',
  death: 'hero-death.ogg',
  deathHitcam: 'hero-death-hitcam.ogg',
  hoverboardCrash: 'hero-hoverboard-crash.ogg',
  revive: 'hero-revive.ogg',
  coin: 'pickup-coin.ogg',
  powerup: 'pickup-powerup.ogg',
  powerdown: 'pickup-powerdown.ogg',
  jetpackStart: 'special-jetpack-start.ogg',
  jetpack: 'special-jetpack.ogg',
  magnet: 'special-magnet.ogg',
  guardStart: 'guard-start.ogg',
  guardCatch: 'guard-catch.ogg',
  unlock: 'unlock.ogg',
  guiTap: 'gui-tap.ogg',
  guiCoin: 'gui-coin.ogg',
  mission: 'mission-notification.ogg',
  prize: 'open-prize.ogg',
}
const THEME = 'theme.ogg'

let ctx = null, master = null
const buffers = new Map()
let muted = false
let music = null, musicGain = null
let themeBuffer = null

function ensureCtx() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    master = ctx.createGain()
    master.gain.value = muted ? 0 : 0.9
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

async function load(file) {
  const res = await fetch(BASE + file)
  if (!res.ok) throw new Error(`HTTP ${res.status} ${file}`)
  return ensureCtx().decodeAudioData(await res.arrayBuffer())
}

export async function preloadAudio(onProgress = () => {}) {
  const entries = [...Object.entries(SOUNDS), ['__theme', THEME]]
  let done = 0
  await Promise.all(entries.map(async ([name, file]) => {
    try {
      const buf = await load(file)
      if (name === '__theme') themeBuffer = buf
      else buffers.set(name, buf)
    } catch (e) {
      console.warn('[audio] failed to load', file, e.message)
    }
    onProgress(++done / entries.length)
  }))
}

export function play(name, { volume = 1, rate = 1 } = {}) {
  if (muted) return
  const buf = buffers.get(name)
  if (!buf) return
  const c = ensureCtx()
  const src = c.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = rate
  const g = c.createGain()
  g.gain.value = volume
  src.connect(g)
  g.connect(master)
  src.start()
}

export function startMusic(volume = 0.45) {
  if (muted || !themeBuffer || music) return
  const c = ensureCtx()
  music = c.createBufferSource()
  music.buffer = themeBuffer
  music.loop = true
  musicGain = c.createGain()
  musicGain.gain.value = volume
  music.connect(musicGain)
  musicGain.connect(master)
  music.start()
}

export function stopMusic() {
  if (!music) return
  try { music.stop() } catch (e) {}
  music.disconnect()
  music = null
  musicGain = null
}

export function setMuted(m) {
  muted = !!m
  if (master) master.gain.value = muted ? 0 : 0.9
  if (muted) stopMusic()
}

export function isMuted() { return muted }
export function hasSound(name) { return buffers.has(name) }
