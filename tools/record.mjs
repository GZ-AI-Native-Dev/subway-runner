// Record a short auto-piloted gameplay clip: headless Chrome (SwiftShader WebGL),
// cast the page with Page.startScreencast, dispatch a lane/jump/roll cadence so the
// character keeps running, and write JPEG frames to <out>/frame-NNNN.jpg.
// Then ffmpeg assembles them into <out>.mp4. Usage: node tools/record.mjs [url] [outdir]
import { writeFileSync, mkdirSync, existsSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
const WebSocket = createRequire('/tmp/node_modules/')('ws');
const URL = process.argv[2] || 'http://127.0.0.1:5199/';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', process.argv[3] || 'video');
const DUR_MS = 14000, W = 1280, H = 720;
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
// Clear stale frames so a shorter new recording doesn't get extended by old tail frames.
for (const f of readdirSync(OUT)) if (/^frame-\d+\.jpg$/.test(f)) unlinkSync(join(OUT, f));
const dir = join(tmpdir(), 'rec-'+Date.now()); mkdirSync(dir, { recursive: true });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio',
  '--no-first-run','--hide-scrollbars','--remote-debugging-port=0','--remote-allow-origins=*',
  `--user-data-dir=${dir}`,`--window-size=${W},${H}`,'about:blank'], { stdio:'ignore' });
process.on('exit',()=>{ try{chrome.kill('SIGKILL')}catch{} });
let port=0; for(let i=0;i<60&&!port;i++){ const f=join(dir,'DevToolsActivePort'); if(existsSync(f)){const t=readFileSync(f,'utf8').split('\n')[0].trim(); if(t)port=t} else await sleep(500)}
let targets; for(let i=0;i<20&&!targets;i++){ try{targets=await (await fetch(`http://127.0.0.1:${port}/json`)).json()}catch{await sleep(500)} }
const ws=new WebSocket(targets[0].webSocketDebuggerUrl); let id=0; let frame=0; const pend=new Map();
ws.on('message',d=>{
  const m=JSON.parse(d);
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}
  if(m.method==='Page.screencastFrame'){
    const f=m.params;
    writeFileSync(join(OUT,'frame-'+String(frame).padStart(4,'0')+'.jpg'), Buffer.from(f.data,'base64'));
    frame++;
    ws.send(JSON.stringify({id:++id,method:'Page.screencastFrameAck',params:{sessionId:f.sessionId}}));
  }
});
await new Promise(r=>ws.on('open',r));
const send=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url:URL});
await sleep(9000);
const key=async k=>{ const code={Escape:'Escape',Space:'Space',Enter:'Enter',ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight'}[k]||k; const vk={Escape:27,Space:32,Enter:13,ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39}[k]||0; await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk}); await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk}); };
await send('Page.startScreencast',{format:'jpeg',quality:80,maxWidth:W,maxHeight:H});
// start the run, then auto-pilot: jump/roll to clear obstacles, shuffle lanes to stay alive.
await key('Space'); await key('Enter'); await sleep(400); await key('Enter'); await sleep(600);
const seq=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
for(let i=0;i<seq.length;i++){ await key(seq[i]); await sleep(DUR_MS/seq.length); }
await send('Page.stopScreencast'); await sleep(300);
ws.close(); chrome.kill();
console.log('frames written to', OUT);
// Assemble browser/GitHub-safe mp4s: H.264 yuv420p TV-range (JPEG frames are full-range),
// moov atom up front (+faststart). GitHub's blob page shows "can't show files that are
// this big" and refuses a player for videos around 1 MB+, so gameplay.mp4 is a compact
// 480p30 preview (<1 MB) and gameplay-hq.mp4 keeps the full-quality 720p60 master.
const frames = join(OUT, 'frame-%04d.jpg');
const encode = (args, out) => new Promise(r => {
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-framerate', '60', '-i', frames, ...args, '-an', out], { stdio: 'inherit' });
  ff.on('close', r);
});
const safe = ['-pix_fmt', 'yuv420p', '-color_range', 'tv', '-movflags', '+faststart'];
await encode(['-vf', 'scale=in_range=full:out_range=tv', '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.0', '-crf', '20', '-preset', 'slow', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', ...safe], join(OUT, 'gameplay-hq.mp4'));
await encode(['-vf', 'scale=854:480,fps=30', '-c:v', 'libx264', '-profile:v', 'main', '-level', '3.1', '-crf', '27', '-preset', 'slow', ...safe], join(OUT, 'gameplay.mp4'));
console.log('wrote', join(OUT, 'gameplay.mp4'), '(GitHub-previewable) and', join(OUT, 'gameplay-hq.mp4'));
