// El taller: esculpe las personas y los objetos del estilo y los deja en `assets/`, sin imprimir (la tinta, la trama y el
// corte del papel son de cada video: `components/papel.py`). Los assets ya van en el repo; esto solo se corre para cambiarlos.
//
//   node esculpir.mjs personas [maika,rulo] [parado,patea] [--alto 900] [--salida <carpeta>]
//   node esculpir.mjs objetos [cucaracha,sarten] [--alto 700] [--salida <carpeta>]
//
// Dibuja con WebGL en el Chrome de `video-base/scripts/chrome.mjs`, por software: no pide tarjeta de video.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buscarChrome } from '../../video-base/scripts/chrome.mjs'
import { PERSONAS, TELA, TELAS } from './personas.mjs'
import { BUSTO, GESTOS, POSES } from './poses.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const glsl = (n) => readFileSync(join(AQUI, `${n}.glsl`), 'utf8')

// ---------------------------------------------------------------- vectores
const v = { mas: (a, b, k = 1) => a.map((x, i) => x + b[i] * k), menos: (a, b) => a.map((x, i) => x - b[i]), por: (a, k) => a.map((x) => x * k), punto: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cruz: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], largo: (a) => Math.hypot(...a) }
v.uno = (a) => v.por(a, 1 / (v.largo(a) || 1))
/** Tres giros (yaw, inclinación al frente, de lado) como columnas x, y, z del marco. */
const marco = (yaw, frente = 0, lado = 0) => {
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw), Math.sin(yaw), Math.cos(frente), Math.sin(frente), Math.cos(lado), Math.sin(lado)]
  const r = (p) => { let [x, y, z] = p; [x, y] = [x * cz - y * sz, x * sz + y * cz]; [y, z] = [y * cx - z * sx, y * sx + z * cx]; return [x * cy + z * sy, y, -x * sy + z * cy] }
  return [r([1, 0, 0]), r([0, 1, 0]), r([0, 0, 1])]
}
const usa = (m, p) => [0, 1, 2].map((i) => m[0][i] * p[0] + m[1][i] * p[1] + m[2][i] * p[2])
/** mat3 de GLSL (por columnas) que lleva del mundo al marco. */
const alMarco = (m) => [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]]
/** Dos huesos de `a` hacia `meta`: el codo o la rodilla dobla hacia `polo`. */
function doblar(a, meta, l1, l2, polo) {
  let d = v.menos(meta, a), L = v.largo(d); const max = (l1 + l2) * 0.995
  if (L > max) { d = v.por(d, max / L); L = max }
  const e = v.uno(d), k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  const w = v.uno(v.menos(polo, v.por(e, v.punto(polo, e))))
  return [v.mas(v.mas(a, e, k), w, h), v.mas(a, d)]
}

/** De una pose a las articulaciones y los marcos que pide `personas.glsl`. */
export function armar(per, pose, cara) {
  const { largo: l, talla: t } = per
  const g = t[4], esc = (l.muslo + l.pierna) / 0.82, bra = (l.brazo + l.ante) / 0.5
  const cad = pose.cadera ?? [0, 0, 0], pe = pose.pecho ?? [0, 0, 0]
  const F = marco(pose.yaw), fren = marco(pose.yaw, pe[0], pe[2]), tors = marco(pose.yaw + pe[1], pe[0], pe[2])
  const cadera = [cad[0], (l.muslo + l.pierna) * 0.985 + 0.075 + cad[1] * esc, cad[2]]
  const pecho = v.mas(cadera, fren[1], l.torso * 0.86)
  const cuello = v.mas(pecho, tors[1], 0.155)
  const cab = marco(pose.yaw + pe[1] * 0.5 + pose.cabeza[0], pe[0] * 0.35 + pose.cabeza[1], pe[2] * 0.4 + pose.cabeza[2])
  const cabeza = v.mas(v.mas(cuello, cab[1], 0.045 + t[5] * 0.84), cab[2], 0.025)
  const J = [cadera, pecho, cuello, cabeza], manos = [], dedos = [], pies = []
  for (const [k, s] of [['izq', 1], ['der', -1]]) {
    const b = pose[k], hom = v.mas(pecho, usa(tors, [s * 0.178 * t[1], 0.098, 0]))
    const meta = v.mas(pecho, [b.mano[0] * bra * (1 + (t[1] - 1) * 0.5), b.mano[1] * bra, b.mano[2] * bra * (1 + (t[2] - 1) * 0.7)])
    const [codo, mu] = doblar(hom, meta, l.brazo, l.ante, b.codo)
    J.push(hom, codo, mu)
    const y = b.m ? v.uno(b.m[0]) : v.uno(v.mas(v.uno(v.menos(mu, codo)), [0, 0, 0.1]))
    let z = b.m ? b.m[1] : v.cruz(y, [0, 0, 1]).map((x) => x * -s)
    if (!b.m && v.largo(z) < 0.2) z = [s, 0, 0]
    z = v.uno(v.menos(z, v.por(y, v.punto(z, y))))
    manos.push(alMarco([v.cruz(y, z), y, z])); dedos.push(...b.dedos)
  }
  for (const [k, s] of [['izq', 1], ['der', -1]]) {
    const [px, pz, giro, alto = 0, punta = 0] = pose[k].pie
    const ing = v.mas(cadera, usa(F, [s * 0.082 * t[0], -0.03, 0]))
    const tob = [px * esc * (1 + (t[0] - 1) * 0.8) , 0.075 * t[7] + alto * esc, pz * esc]
    const [rod, to] = doblar(ing, tob, l.muslo, l.pierna, usa(marco(giro * 0.6 + pose.yaw * 0.4), [0, 0.05, 1]))
    J.push(ing, rod, to); pies.push(alMarco(marco(giro, -punta)))
  }
  return { J: J.flat(), uCabeza: alMarco(cab), uPecho: alMarco(tors), uCadera: alMarco(F), uMano: manos.flat(), uPie: pies.flat(), uDedos: dedos, uTalla: t, uCara: cara ?? pose.cara, grueso: g }
}

// ---------------------------------------------------------------- el dibujo
const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2)
export function sombreadoDe(per) {
  const def = Object.entries(per.def).map(([k, x]) => `#define ${k} ${x}`).join('\n')
  const plano = (s) => s.replace(/\n/g, ' ')
  return glsl('comun').replace('out vec4 sale;', `out vec4 sale;\n${def}`) + glsl('personas').replace(/^(\s*)PELO$/m, plano(per.PELO)).replace(/^(\s*)ABAJO$/m, plano(per.ABAJO)).replace(/^(\s*)ROPA$/m, plano(per.ROPA)) +
    TELAS.replace('TELA\n', `${TELA[per.tela]}\n`) + glsl('luz')
}

/** La página que dibuja: compila un sombreado y devuelve el PNG de cada pedido, a 2x y reducido. */
const PAGINA = `<!doctype html><canvas id="c"></canvas><script>
let gl, prog, src;
window.compila = (fs) => { const c = document.getElementById('c'); if (!gl) gl = c.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false, alpha: true });
  if (src === fs) return ''; const s = (t, x) => { const o = gl.createShader(t); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o };
  prog = gl.createProgram(); gl.attachShader(prog, s(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 p=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(p,0,1);}')); gl.attachShader(prog, s(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog)); gl.useProgram(prog); src = fs; return '' };
window.dibuja = async (w, h, u, x2, ajusta) => { const c = gl.canvas; c.width = w * x2; c.height = h * x2; gl.viewport(0, 0, c.width, c.height); const L = (n) => gl.getUniformLocation(prog, n);
  gl.uniform2f(L('uRes'), c.width, c.height); for (const [n, [t, x]] of Object.entries(u)) { const l = L(n); if (l) t === 'm3' ? gl.uniformMatrix3fv(l, false, x) : gl['uniform' + t + 'v'](l, x) }
  gl.enable(gl.SCISSOR_TEST); for (let y = 0; y < c.height; y += 256) for (let x = 0; x < c.width; x += 256) { gl.scissor(x, y, 256, 256); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish() }
  const o = new OffscreenCanvas(w, h), k = o.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(c, 0, 0, w, h);
  let r = o; if (ajusta) { const d = k.getImageData(0, 0, w, h).data; let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) window.cortado = true; r = new OffscreenCanvas(x1 - x0 + 1, y1 - y0 + 1); r.getContext('2d').drawImage(o, -x0, -y0) }
  const b = await r.convertToBlob({ type: 'image/webp', quality: 0.92 }); const a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s) };
</script>`

export async function abrir() {
  const { chromium } = createRequire(join(process.cwd(), 'x.js'))('playwright')
  const nav = await chromium.launch({ executablePath: buscarChrome(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const pag = await nav.newPage(); await pag.setContent(PAGINA)
  return {
    async dibujar(fs, w, h, u, x2 = 2, ajusta = false) { await pag.evaluate((f) => window.compila(f), fs); return Buffer.from(await pag.evaluate(([w, h, u, x2, a]) => window.dibuja(w, h, u, x2, a), [w, h, u, x2, ajusta]), 'base64') },
    cortado: () => pag.evaluate(() => { const c = window.cortado; window.cortado = false; return c }),
    cerrar: () => nav.close()
  }
}

async function main() {
  const args = process.argv.slice(2), op = {}
  for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) { op[args[i].slice(2)] = args[i + 1]; args.splice(i, 2); i-- }
  const [que, quienes, cuales] = args
  const x2 = Number(op.x ?? 2), casa = op.salida ?? join(AQUI, '..', 'assets')
  const T = await abrir(); const t0 = Date.now()
  const guarda = (f, b) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${f} ${(b.length / 1024).toFixed(0)} KB`) }
  if (que === 'personas') {
    for (const n of quienes && quienes !== 'todas' ? quienes.split(',') : Object.keys(PERSONAS)) {
      const per = PERSONAS[n], fs = sombreadoDe(per), col = ['3f', per.col.flatMap(rgb)]
      const hace = async (nombre, pose, cara, cam, w, h) => {
        const a = armar(per, pose, cara), u = { uJ: ['3f', a.J], uCol: col, uCabeza: ['m3', a.uCabeza], uPecho: ['m3', a.uPecho], uCadera: ['m3', a.uCadera], uMano: ['m3', a.uMano], uPie: ['m3', a.uPie], uDedos: ['4f', a.uDedos], uTalla: ['1f', a.uTalla], uCara: ['1f', a.uCara], ...cam(a) }
        guarda(join(casa, 'personas', n, `${nombre}.webp`), await T.dibujar(fs, w, h, u, x2))
      }
      const alto = Number(op.alto ?? 860), ventana = 2.5
      const lista = cuales ? cuales.split(',') : [...Object.keys(POSES), ...Object.keys(GESTOS)]
      for (const p of lista) {
        if (POSES[p]) await hace(p, POSES[p], null, () => ({ uOjo: ['3f', [0, 1.35, 8]], uMira: ['3f', [0.03, 1.0, 0]], uLargo: ['1f', [ventana]] }), Math.round(alto * 0.88), alto)
        else if (GESTOS[p]) await hace(`busto-${p}`, BUSTO, GESTOS[p], (a) => { const y = a.J[10] - 0.14; return { uOjo: ['3f', [0, y + 0.1, 6]], uMira: ['3f', [0.0, y, 0]], uLargo: ['1f', [1.06]] } }, Math.round(alto * 1.1), Math.round(alto * 1.2))
      }
    }
  } else {
    const { OBJETOS, sombreadoObjeto } = await import('./objetos.mjs')
    for (const n of quienes && quienes !== 'todos' ? quienes.split(',') : Object.keys(OBJETOS)) {
      const o = OBJETOS[n], alto = Math.round(Number(op.alto ?? 700) * (o.k ?? 1))
      const u = { uCol: ['3f', [...o.col, ...Array(16).fill('#808080')].slice(0, 16).flatMap(rgb)], uOjo: ['3f', o.ojo ?? [0, 0.5, 6]], uMira: ['3f', o.mira ?? [0, 0, 0]], uLargo: ['1f', [(o.largo ?? 2.2) * 1.18]] }
      guarda(join(casa, 'objetos', `${n}.webp`), await T.dibujar(sombreadoObjeto(o), Math.round(alto * (o.ancho ?? 1) * 1.08), alto, u, x2, true))
      if (await T.cortado()) console.log(`  ⚠ ${n}: se sale de su cuadro`)
    }
  }
  await T.cerrar()
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
