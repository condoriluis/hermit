#!/usr/bin/env node
// capture.mjs — real-media sourcing for Editor V1: web pages, docs, X post cards.
//
//   node capture.mjs <jobs.json> <outdir>
//
// jobs.json = [{ "name": "pricing", "url": "https://…",
//                "w": 1280, "h": 900,        viewport (logical px), default 1280x900
//                "dsf": 2,                   device scale, default 2 (crop ≤ half display width)
//                "mobile": true,             phone emulation (a vertical video's full-frame page: w 432, h 768, dsf 2.5)
//                "selector": "article",      optional: clip to this element's box
//                "pad": 16,                  optional padding around the selector box
//                "clip": [x,y,w,h],          optional: page-coord clip instead of selector
//                "wait": 2500,               ms after load, default 2500
//                "hide": ["header", …],      selectors to display:none before the shot
//                "baja": 600,                px que se baja antes de capturar lo que se ve
//                "marca": "20 dólares",      el texto que se resalta: se baja hasta él y sus cajas van a <name>.marcas.json
//                "full": true }]             full-page capture (tall), default false
//
// Why each step exists (all of them failed silently on earlier videos):
//  - consent walls render a plausible grey page → click Accept/Allow, then strip any
//    leftover position:fixed overlay bigger than 300x200 with z-index > 100
//  - scroll-reveal sites leave sections at opacity:0 → walk the page in 380px steps first
//  - Page.captureScreenshot's clip is PAGE coords → add scrollX/scrollY, captureBeyondViewport
//  - X embeds load emoji as <img> → hidden: no emojis on screen, ever
// Node 22+ has a global WebSocket; nothing to install. Look at every PNG afterwards.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const deBase = (script) => import(pathToFileURL(join(process.env.HERMIT_SKILLS || join(homedir(), '.claude', 'skills'), 'video-base', 'scripts', script)).href);
const { buscarChrome } = await deBase('chrome.mjs');
const { guardar } = await deBase('disco.mjs');

const [jobsPath, outDir] = process.argv.slice(2);
if (!jobsPath || !outDir) { console.error('usage: node capture.mjs <jobs.json> <outdir>'); process.exit(1); }
const jobs = JSON.parse(readFileSync(jobsPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

// Chrome: el que encuentra video-base (CHROME si se puso, el headless shell, el de Hermit, Chrome instalado o Edge).
// Nunca una ruta fija: se rompe con la siguiente actualización.
const CHROME = buscarChrome();
if (!CHROME) { console.error('capture.mjs: no encontré Chrome ni Edge. Pon su ruta en CHROME.'); process.exit(1); }
const PORT = 9300 + Math.floor(Math.random() * 500);
const prof = mkdtempSync(join(tmpdir(), 'ev1cap-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); const l = await r.json();
      const p = l.find((t) => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not start');
}

const ws = new WebSocket(await wsUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send('Page.enable'); await send('Runtime.enable');

const CLEAN = `(() => {
  const re = /^(accept all|allow all( cookies)?|accept|i agree|agree|got it|ok|allow essential.*|reject all|decline optional cookies|aceptar( todo| todas| cookies)?|acepto|permitir( todas| todo)?( las cookies)?|rechazar( todo| todas)?|entendido|de acuerdo)$/i;
  for (const b of document.querySelectorAll('button,[role=button],a')) { const t=(b.innerText||'').trim(); if (re.test(t)) { try{b.click()}catch{} } }
  for (const el of document.querySelectorAll('body *')) { const s=getComputedStyle(el);
    if ((s.position==='fixed'||s.position==='sticky') && el.offsetWidth>300 && el.offsetHeight>200 && (+s.zIndex||0)>100) el.remove(); }
  for (const i of document.querySelectorAll('img[src*="emoji"], img.Emoji, img[alt*="emoji" i]')) i.style.display='none';
  return true; })()`;

// Las cajas de un texto en la página (coordenadas de página): la primera vez que se ve, renglón por renglón.
const MARCA = `(q) => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode, i = n.nodeValue.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) continue;
    const s = getComputedStyle(n.parentElement);
    if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
    const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length);
    const out = [...r.getClientRects()].filter((b) => b.width > 4 && b.height > 4).map((b) => [b.x + scrollX, b.y + scrollY, b.width, b.height]);
    if (out.length) return out;
  }
  return [];
}`;

// El texto que cae dentro de una caja de la página (x, y, ancho, alto).
const LEE = `([x, y, w, h]) => {
  const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = [];
  while (t.nextNode()) {
    const n = t.currentNode;
    if (!n.nodeValue.trim() || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    if ([...r.getClientRects()].some((b) => b.width > 1 && b.x + scrollX < x + w && b.x + scrollX + b.width > x && b.y + scrollY < y + h && b.y + scrollY + b.height > y)) out.push(n.nodeValue.trim());
  }
  return out.join(' ');
}`;

// Cuánto hay que subir para que el borde de arriba no parta un renglón (0: no parte ninguno).
const PARTIDO = `() => {
  const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let sube = 0;
  while (t.nextNode()) {
    const n = t.currentNode;
    if (!n.nodeValue.trim() || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) if (b.width > 1 && b.height > 1 && b.top < 8 && b.bottom > 0) sube = Math.max(sube, 14 - b.top);
  }
  return Math.min(sube, scrollY);
}`;

// Cuánto hay que bajar para dejar fuera el renglón que parte el borde de arriba (0: no parte ninguno).
const SALTA = `() => {
  const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let baja = 0;
  while (t.nextNode()) {
    const n = t.currentNode;
    if (!n.nodeValue.trim() || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) if (b.width > 1 && b.height > 1 && b.top < 0 && b.bottom > 0) baja = Math.max(baja, b.bottom + 4);
  }
  return baja;
}`;

for (const j of jobs) {
  const w = j.w || 1280, h = j.h || 900, dsf = j.dsf || 2;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile: !!j.mobile });
  // De teléfono también se presenta como teléfono: con solo el tamaño, muchos sitios mandan su página de escritorio, encogida.
  await send('Emulation.setUserAgentOverride', { userAgent: j.mobile
    ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'
    : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36' });
  await send('Page.navigate', { url: j.url });
  await sleep(j.wait ?? 2500);
  await evalJs(CLEAN); await sleep(400);
  // walk the page so scroll-reveals fire, then come back to the top
  await evalJs(`(async()=>{const H=document.documentElement.scrollHeight;for(let y=0;y<H;y+=380){scrollTo(0,y);await new Promise(r=>setTimeout(r,160))}scrollTo(0,0);await new Promise(r=>setTimeout(r,400));return H})()`);
  await evalJs(CLEAN);
  if (j.hide) await evalJs(`(()=>{for(const s of ${JSON.stringify(j.hide)})for(const e of document.querySelectorAll(s))e.style.display='none';return 1})()`);
  let clip;
  if (j.selector) {
    const r = await evalJs(`(()=>{const e=document.querySelector(${JSON.stringify(j.selector)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.x+scrollX,b.y+scrollY,b.width,b.height]})()`);
    if (!r) { console.log('MISS selector', j.name, j.selector); continue; }
    const p = j.pad ?? 16; clip = { x: Math.max(0, r[0] - p), y: Math.max(0, r[1] - p), width: r[2] + 2 * p, height: r[3] + 2 * p, scale: 1 };
  } else if (j.clip) clip = { x: j.clip[0], y: j.clip[1], width: j.clip[2], height: j.clip[3], scale: 1 };
  else if (j.full) { const H = await evalJs('document.documentElement.scrollHeight'); clip = { x: 0, y: 0, width: w, height: Math.min(H, 12000), scale: 1 }; }
  // `baja`: los px que se baja antes de capturar lo que se ve. `marca`: el texto que el video resalta; se baja hasta
  // dejarlo a un tercio del alto y sus cajas (medidas del DOM, en px de la captura) van a <name>.marcas.json.
  if (j.baja && !clip) { await evalJs(`scrollTo(0, ${Number(j.baja) || 0})`); await sleep(300); }
  let marcas = [];
  if (j.marca) {
    const cajas = () => evalJs(`(${MARCA})(${JSON.stringify(j.marca)})`);
    let r = await cajas();
    if (r?.length && !clip) { await evalJs(`scrollTo(0, Math.max(0, ${r[0][1]} - innerHeight * 0.33))`); await sleep(350); r = await cajas(); }
    // Con `renglon`, sube hasta que el primer renglón se ve entero (como mucho, un cuarto de la pantalla).
    for (let k = 0, resta = h / 4; j.renglon && r?.length && !clip && k < 5; k++) {
      const sube = await evalJs(`(${PARTIDO})()`);
      if (!(sube > 0) || sube > resta) break;
      resta -= sube;
      await evalJs(`scrollBy(0, ${-sube})`); await sleep(200); r = await cajas();
    }
    // Lo resaltado manda: si su último renglón queda cortado por abajo (en el pie de una página corta no se podía bajar más, o
    // lo empujó el renglón de arriba), se baja hasta verlo entero, y el renglón que parta el borde de arriba se deja fuera.
    if (j.renglon && r?.length && !clip) {
      const bordes = async () => { const y = await evalJs('scrollY'); return [r[0][1] - y, Math.max(...r.map((b) => b[1] + b[3])) - y]; };
      const [, pie] = await bordes(), sobra = pie - h * 0.9;
      if (sobra > 0) {
        await evalJs(`(() => { document.body.style.paddingBottom = innerHeight + 'px'; scrollBy(0, ${sobra}); })()`); await sleep(200); r = await cajas();
        for (let k = 0; k < 5; k++) {
          const baja = await evalJs(`(${SALTA})()`), [techo] = await bordes();
          if (!(baja > 0) || baja > techo - 8) break;
          await evalJs(`scrollBy(0, ${baja})`); await sleep(200); r = await cajas();
        }
      }
    }
    const [ox, oy] = clip ? [clip.x, clip.y] : await evalJs('[scrollX, scrollY]');
    marcas = (r || []).map(([x, y, bw, bh]) => [Math.round((x - ox) * dsf), Math.round((y - oy) * dsf), Math.round(bw * dsf), Math.round(bh * dsf)])
      .filter(([x, y]) => x >= 0 && y >= 0);
    if (!marcas.length) console.log('MISS marca', j.name, j.marca);
  }
  await sleep(300);
  const shot = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) });
  const data = shot.result?.data;
  if (!data) { console.log('FAIL', j.name); continue; }
  const buf = Buffer.from(data, 'base64'); writeFileSync(join(outDir, `${j.name}.png`), buf);
  // Lo que se lee en la captura: con eso se comparan las cifras que se dicen (cuidado.py).
  const caja = clip ? [clip.x, clip.y, clip.width, clip.height] : await evalJs('[scrollX, scrollY, innerWidth, innerHeight]');
  const leido = await evalJs(`(${LEE})(${JSON.stringify(caja)})`);
  if (typeof leido === 'string') guardar(join(outDir, `${j.name}.texto.json`), JSON.stringify(leido.slice(0, 20000)));
  if (j.marca) guardar(join(outDir, `${j.name}.marcas.json`), JSON.stringify(marcas));
  console.log('OK', j.name, buf.length, 'bytes', clip ? `${Math.round(clip.width)}x${Math.round(clip.height)}@${dsf}x` : `${w}x${h}@${dsf}x`);
}
ws.close(); chrome.kill('SIGKILL');
await sleep(500);
try { rmSync(prof, { recursive: true, force: true }); } catch {}
