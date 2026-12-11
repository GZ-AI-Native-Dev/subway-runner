// SVG → PNG exporter for the hand-drawn docs diagrams (docs/architecture.svg).
// Renders the SVG in headless Chrome at its intrinsic size × scale, so installed
// local fonts (Ma Shan Zheng / LXGW WenKai) and SVG filters resolve exactly as
// authored. Same CDP plumbing as tools/cdp.mjs / tools/record.mjs.
//
//   node tools/svg2png.mjs docs/architecture.svg docs/architecture.png [scale]
//
// scale defaults to 1.5 (1900×1200 → 2850×1800, same as the reference plugin).
// Requires: Google Chrome at /Applications, `ws` in /tmp/node_modules, and the
// two fonts installed in ~/Library/Fonts (see .claude/skills/architecture-diagram).
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const WebSocket = createRequire('/tmp/node_modules/')('ws');
const [,, svgPath, outPath, scaleArg] = process.argv;
if (!svgPath || !outPath) { console.error('usage: node tools/svg2png.mjs <in.svg> <out.png> [scale=1.5]'); process.exit(2); }
const scale = Number(scaleArg || 1.5);
const svg = readFileSync(svgPath, 'utf8');
const wm = svg.match(/<svg[^>]*\bwidth="(\d+(?:\.\d+)?)"/);
const hm = svg.match(/<svg[^>]*\bheight="(\d+(?:\.\d+)?)"/);
if (!wm || !hm) { console.error('svg root must carry numeric width/height'); process.exit(2); }
const W = Math.round(Number(wm[1])), H = Math.round(Number(hm[1]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'svg2png-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio',
  '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=0', '--remote-allow-origins=*',
  `--user-data-dir=${dir}`, `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

let port = 0;
for (let i = 0; i < 60 && !port; i++) {
  const f = join(dir, 'DevToolsActivePort');
  if (existsSync(f)) { const t = readFileSync(f, 'utf8').split('\n')[0].trim(); if (t) port = t; }
  else await sleep(500);
}
let targets;
for (let i = 0; i < 20 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(500); } }
const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
let id = 0; const pend = new Map();
ws.on('message', d => { const m = JSON.parse(d); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
await new Promise(r => ws.on('open', r));
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false });
await send('Page.navigate', { url: pathToFileURL(svgPath).href });
// Wait for the document (and its fonts) to be fully ready before capturing.
for (let i = 0; i < 40; i++) {
  const r = await send('Runtime.evaluate', { expression: 'document.readyState === "complete" && document.fonts.status === "loaded"', returnByValue: true });
  if (r.result?.result?.value === true) break;
  await sleep(250);
}
await sleep(600); // let filters / displacement settle
const r = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(outPath, Buffer.from(r.result.data, 'base64'));
console.log(JSON.stringify({ wrote: outPath, width: Math.round(W * scale), height: Math.round(H * scale), scale }));
ws.close(); chrome.kill('SIGKILL');