// Temporal (#368): repite la portada sobre videos HEVC y dice en qué paso se rinde. No llega al PR.
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const fases = (process.argv[2] ?? '1:30,6:90,12:60').split(',').map((x) => x.split(':').map(Number))
const base = mkdtempSync(join(tmpdir(), 'sondeo-'))
const scripts = resolve('skills/video-base/scripts')
const correr = (c, a) => new Promise((ok) => {
  const p = spawn(c, a); let out = '', err = ''
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d))
  p.on('close', (status, senal) => ok({ status, senal, out, err }))
})
// El de antes (el de la rama base), que además cuenta cada intento, y el de ahora, tal cual.
let fuente = execFileSync('git', ['show', 'e93ab40:skills/video-base/scripts/portada.mjs'], { encoding: 'utf8' })
const poner = (a, b) => { if (!fuente.includes(a)) throw new Error(`no está: ${a}`); fuente = fuente.replace(a, () => b) }
poner('  if (!crf) return false', `  console.error('SONDEO ' + JSON.stringify({ paso: 'crf', crf, ajustes: ajustesDelEncoder().slice(0, 300) }))\n  if (!crf) return false`)
poner('    return extradata(portada) === objetivo', `    const suyo = extradata(portada)\n    console.error('SONDEO ' + JSON.stringify({ paso: 'cabeceras', p, propios, igual: suyo === objetivo, suyo, objetivo }))\n    return suyo === objetivo`)
poner('  return Number(hecho.nb_frames)', `  console.error('SONDEO ' + JSON.stringify({ paso: 'cuadros', hecho: hecho.nb_frames, antes: v.nb_frames }))\n  return Number(hecho.nb_frames)`)
const copia = join(scripts, 'portada-sondeo.mjs')
writeFileSync(copia, fuente)
const imagenes = async (f) => {
  const r = await correr('ffmpeg', ['-nostdin', '-v', 'error', '-i', f, '-map', '0:v', '-f', 'framemd5', '-'])
  return { err: r.err.trim(), md5: r.out.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').at(-1).trim()) }
}
const bytes = (x) => Buffer.from((x ?? '').split('\n').map((l) => l.slice(10, 49).replace(/ /g, '')).join(''), 'hex')
/** Las cabeceras de un hvcC por tipo: VPS 32, SPS 33, PPS 34 y SEI 39. */
function partes(b) {
  const r = { config: b.subarray(0, 22).toString('hex') }
  let i = 23
  for (let n = b[22] ?? 0; n > 0; n--) {
    const tipo = b[i] & 63, cuantos = b.readUInt16BE(i + 1); i += 3
    for (let k = 0; k < cuantos; k++) { const l = b.readUInt16BE(i); r[tipo] = b.subarray(i + 2, i + 2 + l); i += 2 + l }
  }
  return r
}
const texto = (b) => /options: ([ -~]*)/.exec(b.toString('latin1'))?.[1] ?? '(sin ajustes)'
const comparar = (x, y) => {
  const [a, b] = [partes(x), partes(y)]
  const distintas = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => String(a[k]?.toString('hex')) !== String(b[k]?.toString('hex')))
  const [ta, tb] = [texto(x).split(' '), texto(y).split(' ')]
  return { distintas, soloA: ta.filter((k) => !tb.includes(k)), soloB: tb.filter((k) => !ta.includes(k)) }
}
const imagen = join(base, 'portada.png')
await correr('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=orange:s=720x1280', '-frames:v', '1', imagen])
console.log('Núcleos para Node:', availableParallelism())
const vistos = new Map()
const contar = (quien, b) => {
  const t = texto(b), k = `${quien} ${createHash('md5').update(b).digest('hex').slice(0, 8)} ${/frame-threads=\S+/.exec(t)?.[0]} ${/numa-pools=\S+/.exec(t)?.[0]} ${/(no-)?wpp/.exec(t)?.[0]}`
  vistos.set(k, (vistos.get(k) ?? 0) + 1)
  if (!primera.has(t)) primera.set(t, b)
}
// Los núcleos que ve x265 (sysctl CTL_HW con HW_AVAILCPU 25 y HW_NCPU 3), mirados cada 2 ms mientras corre todo.
const nucleos = process.platform === 'darwin' && spawn('python3', ['-u', '-c', `
import ctypes, collections, signal, sys, time
c = ctypes.CDLL(None, use_errno=True); vistos = collections.Counter()
def leer(q):
    mib = (ctypes.c_int * 2)(6, q); v = ctypes.c_uint32(0); l = ctypes.c_size_t(4)
    r = c.sysctl(mib, 2, ctypes.byref(v), ctypes.byref(l), None, ctypes.c_size_t(0))
    return (r, ctypes.get_errno() if r else 0, v.value)
def fin(*_):
    print('NUCLEOS (AVAILCPU, NCPU) como (retorno, errno, valor):', dict(vistos)); sys.exit()
signal.signal(signal.SIGTERM, fin)
while True:
    vistos[(leer(25), leer(3))] += 1; time.sleep(0.002)
`], { stdio: 'inherit' })
const primera = new Map()
let n = 0, malos = 0, malosAhora = 0
for (const [juntos, segundos] of fases) {
  const fin = Date.now() + segundos * 1000, antes = [n, malos, malosAhora]
  await Promise.all(Array.from({ length: juntos }, async () => {
    while (Date.now() < fin) {
      const yo = ++n, d = join(base, String(yo)); mkdirSync(d)
      const video = join(d, 'v.mp4'), original = join(d, 'o.mp4')
      const h = await correr('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=f=440:d=1',
        '-c:v', 'libx265', '-crf', '22', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-x265-params', 'log-level=error', '-c:a', 'aac', '-shortest', video])
      if (h.status !== 0) { console.log(`#${yo} el video no salió`, h.status, h.senal, h.err.slice(-500)); continue }
      copyFileSync(video, original)
      const nuevo = join(d, 'n.mp4'); copyFileSync(video, nuevo)
      const r = await correr('node', [copia, video, imagen])
      const ahora = await correr('node', [join(scripts, 'portada.mjs'), nuevo, imagen])
      if (!ahora.out.includes('sin recodificar')) { malosAhora++; console.log(`#${yo} AHORA RECODIFICÓ: ${ahora.status} ${ahora.err.slice(0, 800)}`) }
      const pasos = r.err.split('\n').filter((l) => l.startsWith('SONDEO ')).map((l) => JSON.parse(l.slice(7)))
      const cab = pasos.filter((p) => p.paso === 'cabeceras')
      if (cab[0]) { contar('video', bytes(cab[0].objetivo)); contar('portada', bytes(cab[0].suyo)) }
      if (!r.out.includes('sin recodificar')) {
        malos++
        console.log(`#${yo} (${juntos} a la vez) RECODIFICÓ. Salida: ${r.status} ${r.out.trim()} | ${r.err.split('\n').filter((l) => l && !l.startsWith('SONDEO ')).join(' / ').slice(0, 800)}`)
        const [x, y] = [await imagenes(original), await imagenes(nuevo)]
        console.log(`   el de ahora: ${ahora.out.trim().split(', ').at(-1)}; ${y.md5.length} imágenes, las del video idénticas: ${x.md5.join() === y.md5.slice(1).join()}, errores: [${x.err}${y.err}]`)
        if (malos <= 6) {
          for (const p of pasos) {
            if (p.paso !== 'cabeceras') console.log('  ', JSON.stringify(p))
            else console.log('  ', p.p, p.propios.join(' '), p.igual, JSON.stringify(comparar(bytes(p.objetivo), bytes(p.suyo))))
          }
          if (cab[0]) for (const [q, x] of [['video', cab[0].objetivo], ['portada', cab[0].suyo]]) {
            console.log(`   extradata ${q}: ${bytes(x).toString('hex')}`); console.log(`   ajustes ${q}: ${texto(bytes(x))}`)
          }
        }
      }
      rmSync(d, { recursive: true, force: true })
    }
  }))
  console.log(`${juntos} a la vez: ${n - antes[0]} repeticiones, ${malos - antes[1]} recodificadas antes y ${malosAhora - antes[2]} ahora`)
}
console.log(`TOTAL: ${n} repeticiones, ${malos} recodificadas antes y ${malosAhora} ahora`)
for (const [k, c] of [...vistos].sort((a, b) => b[1] - a[1])) console.log(`  ${c} × ${k}`)
const [uno, ...otros] = [...primera.values()]
if (uno) console.log(`AJUSTES: ${texto(uno).slice(0, 400)}`)
for (const x of otros) console.log('VARIANTE frente a la primera:', JSON.stringify(comparar(uno, x)))
if (nucleos) { nucleos.kill('SIGTERM'); await new Promise((ok) => nucleos.on('close', ok)) }
rmSync(base, { recursive: true, force: true }); rmSync(copia)
