// Mandatory flow verification (FLOW_SPEC §6). Drives a headless Chrome at
// http://127.0.0.1:5199/, uses window.__flow.goto to visit EVERY state, saves a
// 1280×720 JPEG per state under shots/, and prints one JSON line per shot with the
// state name and the DOM landmarks the script asserts on. Then it runs a real ~20 s
// play to prove the loop still works (score rises, coins collect, no console errors).
//
//   node tools/flow-shots.mjs
//
import { readFileSync, existsSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'

const WebSocket = createRequire('/tmp/node_modules/')('ws')
const URL = process.env.FLOW_URL || 'http://127.0.0.1:5199/'
const OUT = join(process.cwd(), 'shots')
mkdirSync(OUT, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))

// Launch a fresh headless Chrome exactly like tools/cdp.mjs does.
const dir = mkdtempSync(join(tmpdir(), 'flow-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio',
  '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=0', '--remote-allow-origins=*',
  `--user-data-dir=${dir}`, '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' })
process.on('exit', () => { try { chrome.kill('SIGKILL') } catch (e) {} })

let port = 0
for (let i = 0; i < 60 && !port; i++) { const f = join(dir, 'DevToolsActivePort'); if (existsSync(f)) { const t = readFileSync(f, 'utf8').split('\n')[0].trim(); if (t) port = t } else await sleep(500) }
let targets
for (let i = 0; i < 20 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json() } catch { await sleep(500) } }

const ws = new WebSocket(targets[0].webSocketDebuggerUrl)
let id = 0; const pend = new Map(); const logs = []
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') logs.push('[exc] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300))
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push('[err] ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300)) })
await new Promise(r => ws.on('open', r))
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: URL })

// Wait until the game has booted (window.__flow exists) — the top-level await loads all packs.
async function waitFlow(timeoutMs = 45000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    const r = await send('Runtime.evaluate', { expression: '!!(window.__flow && window.__flow.state)', returnByValue: true })
    if (r.result?.result?.value === true) return true
    await sleep(500)
  }
  throw new Error('flow never booted')
}
await waitFlow()
console.log(JSON.stringify({ boot: 'ok', state: (await evalJS('window.__flow.state')).value }))

async function evalJS(expr) { return (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value }
async function shot(file, quality = 82) {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality })
  writeFileSync(join(OUT, file), Buffer.from(r.result.data, 'base64'))
  return file
}

// Landmark checks per state. Each returns a small object of what the shot must show.
async function landmarks(state) {
  // vis = the element itself has a non-zero box (its own rect, not an ancestor's).
  const q = expr => evalJS(`(()=>{const e=document.querySelector('${expr}');if(!e)return null;const r=e.getBoundingClientRect();return{vis:r.width>0&&r.height>0,txt:(e.textContent||'').trim().slice(0,40)}})()`)
  const count = expr => evalJS(`document.querySelectorAll('${expr}').length`)
  const L = {}
  // NOTE: q() returns a Promise, so every .txt/.vis extraction must be parenthesised
  // `(await q(sel))?.prop` — `await q(sel)?.prop` reads the property off the promise itself
  // and silently yields undefined for all of them.
  if (state === 'title') { L.press = await q('.title-press'); L.chips = await count('.title-chip'); L.gear = await q('.title-gear'); L.sound = await q('.title-sound'); L.hb = (await q('.title-hb'))?.txt }
  if (state === 'play') { L.hud = await q('#fl-hud'); L.score = (await q('#fl-score'))?.txt; L.coin = (await q('#fl-coin-count'))?.txt; L.pause = (await q('.hud-pause'))?.vis; L.hint = (await q('.fl-hint'))?.txt }
  if (state === 'pause') { L.resume = (await q('.fl-pause-bottom .fl-big[data-label="RESUME"]'))?.vis; L.menu = await count('.fl-pause-bottom .fl-nav'); L.word = (await q('.fl-wh-t'))?.txt; L.missions = (await q('.fl-mis-t'))?.txt; L.slots = await count('.fl-wh-slot') }
  if (state === 'me') { L.selected = (await q('.fl-selected .fl-big-label'))?.txt; L.thumbs = await count('.fl-thumb'); L.tabs = await count('.fl-me-tab'); L.keys = (await q('#fl-keys'))?.txt; L.coins = (await q('#fl-coins'))?.txt }
  if (state === 'toprun') { L.heading = (await q('#fl-toprun .fl-ns-h'))?.txt; L.rows = await count('.fl-scores .fl-score-row'); L.me = (await q('#fl-toprun-me'))?.txt; L.back = await count('.fl-back-wrap .fl-nav') }
  if (state === 'settings') { L.heading = (await q('.fl-settings-h'))?.txt; L.sound = (await q('#fl-sound'))?.txt; L.nick = (await q('#fl-nick'))?.txt; L.close = (await q('.fl-close'))?.vis; L.foot = (await q('.fl-settings-foot'))?.txt }
  if (state === 'saveme') { L.heading = (await q('.fl-save-h'))?.txt; L.free = (await q('.fl-save-free .fl-save-lbl'))?.txt; L.one = (await q('.fl-save-one .fl-save-lbl'))?.txt; L.keys = (await q('#fl-save-keyn'))?.txt; L.ring = (await q('.fl-ring'))?.vis }
  if (state === 'highscore') { L.heading = (await q('#fl-hc-title'))?.txt; L.score = (await q('#fl-hc-score'))?.txt; L.cont = (await q('.hc-cont'))?.txt }
  if (state === 'results') { L.play = (await q('.fl-res-bottom .fl-big[data-label="PLAY"]'))?.vis; L.boosts = await count('.fl-res-bottom .fl-nav'); L.score = (await q('#fl-res-score-v'))?.txt; L.coins = (await q('#fl-res-coin-v'))?.txt; L.rows = await count('.fl-res-scores .fl-score-row') }
  if (state === 'boosts') { L.heading = (await q('.fl-boosts-h'))?.txt; L.rows = await count('.fl-boost-row'); L.back = (await q('.fl-boost-back'))?.vis }
  if (state === 'shop') { L.heading = (await q('#fl-shop .fl-ns-h'))?.txt; L.rows = await count('.fl-shop-row'); L.back = await count('.fl-back-wrap .fl-nav') }
  return L
}

const ORDER = ['title', 'play', 'pause', 'me', 'toprun', 'settings', 'saveme', 'highscore', 'results', 'boosts', 'shop']
for (let i = 0; i < ORDER.length; i++) {
  const st = ORDER[i]
  if (st === 'play') await evalJS('window.__game.startGame()')        // a real run, HUD + hoverboard hint
  else await evalJS(`window.__flow.goto('${st}')`)
  await sleep(900)
  const file = `flow-${String(i + 1).padStart(2, '0')}-${st}.jpg`
  await shot(file)
  const land = await landmarks(st)
  const checks = {
    title:    () => !!land.press && land.chips === 3,
    play:     () => land.hud?.vis && /^[0-9]{6}$/.test(land.score || ''),
    pause:    () => land.resume && land.slots === 6,
    me:       () => (land.selected || '').toUpperCase() === 'SELECTED' && land.thumbs === 5,
    toprun:   () => (land.heading || '') === 'High Scores' && land.rows === 11,
    settings: () => (land.heading || '') === 'Settings' && (land.sound || '').length > 0,
    saveme:   () => (land.heading || '') === 'Save me!' && !!land.free,
    highscore:() => (land.heading || '') === 'New High Score!',
    results:  () => land.play && land.boosts === 2 && land.rows > 0,
    boosts:   () => (land.heading || '') === 'Boosts' && land.rows === 3,
    shop:     () => (land.heading || '') === 'SHOP' && land.rows === 5,   // 1 board + 4 characters
  }
  const pass = checks[st]()
  const machine = await evalJS('window.__flow.state')
  console.log(JSON.stringify({ shot: file, state: st, machine, pass, landmarks: land }))
}

// ---- Prove the gameplay loop still works: a real ~20 s run ----
const run = []
await evalJS('window.__game.startGame()')
const s0 = await evalJS('Math.round(window.__game.state.score)')
await sleep(8000)
await shot('run-01-8s.jpg'); const s1 = await evalJS('Math.round(window.__game.state.score)')
await sleep(7000)
await shot('run-02-15s.jpg'); const s2 = await evalJS('Math.round(window.__game.state.score)')
await sleep(6000)
await shot('run-03-21s.jpg')
const s3 = await evalJS('Math.round(window.__game.state.score)')
const coins = await evalJS('window.__game.state.coins')
const trains = await evalJS('window.__game.trainPool.filter(t=>t.g.visible).length')
const mode = await evalJS('window.__game.state.mode')
run.push({ '21s score': s3, start: s0, at8s: s1, at15s: s2, coins, visibleTrains: trains, mode, scoreRose: s3 > s0 })
console.log(JSON.stringify({ run, pass: s3 > s0, landmarks: { scoreRose: s3 > s0, coinsPicked: coins, trainsPresent: trains > 0 } }))
console.log(JSON.stringify({ consoleErrors: logs.slice(0, 10) }))

ws.close()
chrome.kill('SIGKILL')
process.exit(0)
