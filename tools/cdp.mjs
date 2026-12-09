import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs'; import { join } from 'node:path'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { tmpdir } from 'node:os';
const WebSocket = createRequire('/tmp/node_modules/')('ws');
const [,, url, outDir, stepsFile] = process.argv;
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dir=mkdtempSync(join(tmpdir(),'cdp-')); const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio','--no-first-run','--hide-scrollbars','--remote-debugging-port=0','--remote-allow-origins=*',`--user-data-dir=${dir}`,'--window-size=1280,720','about:blank'],{stdio:'ignore'});
let port=0; for(let i=0;i<40&&!port;i++){const f=join(dir,'DevToolsActivePort'); if(existsSync(f)){const t=readFileSync(f,'utf8').split('\n')[0].trim(); if(t)port=t}else await sleep(500)}
let targets; for(let i=0;i<20&&!targets;i++){try{targets=await (await fetch(`http://127.0.0.1:${port}/json`)).json()}catch{await sleep(500)}}
const ws=new WebSocket(targets[0].webSocketDebuggerUrl); let id=0; const pend=new Map(); const logs=[];
ws.on('message',d=>{const m=JSON.parse(d); if(m.id&&pend.has(m.id)){pend.get(m.id)(m); pend.delete(m.id)} if(m.method==='Runtime.exceptionThrown') logs.push('[exc] '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text).slice(0,200)); if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error') logs.push('[err] '+m.params.args.map(a=>a.value??a.description??'').join(' ').slice(0,200))});
await new Promise(r=>ws.on('open',r)); const send=(method,params={})=>new Promise(r=>{const i=++id; pend.set(i,r); ws.send(JSON.stringify({id:i,method,params}))});
await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
await send('Page.navigate',{url});
for (const st of steps) {
  if (st.wait) await sleep(st.wait);
  else if (st.nav) { await send('Page.navigate',{url:st.nav}); await sleep(st.navWait||11000); }
  else if (st.shot) { const r=await send('Page.captureScreenshot',{format:'png'}); writeFileSync(join(outDir, st.shot+'.png'), Buffer.from(r.result.data,'base64')); console.log('shot', st.shot); }
  else if (st.click) { const [x,y]=st.click; await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1}); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1}); console.log('click',x,y); }
  else if (st.key) { const k=st.key; const code = {Escape:'Escape',Space:'Space',Enter:'Enter',ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight'}[k]||k;
    const vk = {Escape:27,Space:32,Enter:13,ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39}[k]||0;
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk}); await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk}); console.log('key',k); }
  else if (st.eval) { const r=await send('Runtime.evaluate',{expression:st.eval, returnByValue:true}); console.log('eval', JSON.stringify(r.result?.result?.value)?.slice(0,400)); }
}
console.log(JSON.stringify({logs:logs.slice(0,8)})); ws.close(); chrome.kill();
