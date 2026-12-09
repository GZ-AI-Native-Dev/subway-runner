// Real UI art: the game's own ui.webp atlas (138 frames) painted as CSS sprites.
const ATLAS_URL = new URL('./game/ui.webp', document.baseURI).href
const ATLAS_JSON = new URL('./game/ui.webp.json', document.baseURI).href
const ATLAS_SIZE = 2048
let frames = {}

export async function loadUiAtlas() {
  try {
    const res = await fetch(ATLAS_JSON)
    const data = await res.json()
    frames = data.frames || {}
    frames.__size = data.meta?.size || { w: ATLAS_SIZE, h: ATLAS_SIZE }
  } catch (e) {
    console.warn('[ui] atlas failed to load', e)
    frames = {}
  }
}

export function hasFrame(name) { return !!frames[name] }

// Paint one frame at its natural size (times scale) into el.
export function sprite(el, name, scale = 1) {
  const f = frames[name]
  if (!f || !el) return false
  const { x, y, w, h } = f.frame
  const size = frames.__size || { w: ATLAS_SIZE, h: ATLAS_SIZE }
  el.style.backgroundImage = `url(${ATLAS_URL})`
  el.style.backgroundRepeat = 'no-repeat'
  el.style.backgroundSize = `${size.w * scale}px ${size.h * scale}px`
  el.style.backgroundPosition = `${-x * scale}px ${-y * scale}px`
  el.style.width = `${w * scale}px`
  el.style.height = `${h * scale}px`
  el.classList.add('atlas-sprite')
  return true
}

// Fill an element with one frame.
//   mode 'cover'  – scale the frame so it covers the element, crop the excess (panels)
//   mode 'width'  – scale the frame to the element's width and set the height to match (buttons)
export function stretch(el, name, mode = 'cover') {
  const f = frames[name]
  if (!f || !el) return false
  const { x, y, w, h } = f.frame
  const size = frames.__size || { w: ATLAS_SIZE, h: ATLAS_SIZE }
  const ew = el.clientWidth || el.offsetWidth || w
  let k
  if (mode === 'width') {
    k = ew / w
    el.style.height = `${h * k}px`      // resize first, then read the real height below
  } else {
    k = Math.max(ew / w, (el.clientHeight || el.offsetHeight || h) / h)
  }
  const eh = el.clientHeight || el.offsetHeight || h * k
  const offX = (ew - w * k) / 2 - x * k
  const offY = (eh - h * k) / 2 - y * k
  el.style.backgroundImage = `url(${ATLAS_URL})`
  el.style.backgroundRepeat = 'no-repeat'
  el.style.backgroundSize = `${size.w * k}px ${size.h * k}px`
  el.style.backgroundPosition = `${offX}px ${offY}px`
  el.classList.add('atlas-stretch')
  return true
}

// Create a sprite span inside parent.
export function icon(parent, name, scale = 1) {
  const s = document.createElement('span')
  s.className = 'atlas-icon'
  sprite(s, name, scale)
  parent.appendChild(s)
  return s
}

// Apply the real art to the game's UI chrome.
export function applyUi() {
  // HUD round buttons
  for (const [id, frame, scale] of [
    ['btn-settings', 'icon-settings.png', 0.5],
    ['btn-pause', 'icon-pause.png', 0.6],
    ['btn-sound', 'icon-sound.png', 0.5],
  ]) {
    const el = document.getElementById(id)
    if (!el || !hasFrame(frame)) continue
    el.textContent = ''
    icon(el, frame, scale)
  }

  // coin counter
  const coin = document.querySelector('#coins .coin')
  if (coin && hasFrame('icon-coin.png')) {
    coin.textContent = ''
    coin.classList.remove('coin')
    sprite(coin, 'icon-coin.png', 0.55)
    coin.style.display = 'inline-block'
  }

  // start-screen chips -> the original front icons
  for (const [panel, frame] of [
    ['toprun', 'front-icon-top-run.png'],
    ['me', 'front-icon-me.png'],
    ['shop', 'front-icon-shop.png'],
  ]) {
    const chip = document.querySelector(`.chip[data-panel="${panel}"]`)
    if (!chip || !hasFrame(frame)) continue
    chip.textContent = ''
    chip.classList.add('atlas-chip')
    sprite(chip, frame, 0.42)
  }

  // buttons and panels
  const close = document.getElementById('panel-close')
  if (close && hasFrame('btn-close.png')) { close.textContent = ''; sprite(close, 'btn-close.png', 0.4) }
  refreshPanels()
}

// Buttons and panels are 0×0 while hidden, so their atlas art is applied when they are shown.
export function refreshPanels() {
  document.querySelectorAll('.big-btn').forEach(el => stretch(el, 'large-navigation-button-light-green.png', 'width'))
  for (const sel of ['.panel-card', '.pause-card']) {
    document.querySelectorAll(sel).forEach(el => stretch(el, 'notepad-panel.png', 'cover'))
  }
}
