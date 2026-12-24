// Temporal (#368): FFmpeg muere al codificar el único fotograma de la portada con libx265. Con qué señal, dónde y cuándo.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
const base = mkdtempSync(join(tmpdir(), 'caida-')), JUNTOS = Number(process.argv[2] ?? 6), factor = Number(process.argv[3] ?? 1)
const correr = (a) => new Promise((ok) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...a]); let err = ''
  p.stderr.on('data', (d) => (err += d)); p.on('close', (status, senal) => ok({ status, senal, err }))
})
const imagen = join(base, 'portada.png')
await correr(['-v', 'error', '-f', 'lavfi', '-i', 'color=c=orange:s=720x1280', '-frames:v', '1', imagen])
const filtro = 'scale=360:640:force_original_aspect_ratio=increase:out_range=tv,crop=360:640,setsar=1/1,format=yuv420p,setparams=range=tv'
const png = ['-framerate', '30/1', '-i', imagen], x265 = (x = '') => ['-c:v', 'libx265', '-preset', 'medium', '-crf', '22.0', '-x265-params', `log-level=error${x}`, '-tag:v', 'hvc1']
const cola = ['-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', '30/1', '-video_track_timescale', '15360']
const casos = [
  ['1 fotograma, como portada.mjs', 90, [...png, '-vf', filtro, '-frames:v', '1', ...x265(), ...cola]],
  ['30 fotogramas', 50, ['-loop', '1', ...png, '-vf', filtro, '-frames:v', '30', ...x265(), ...cola]],
  ['1 fotograma, sin grupo de hilos', 60, [...png, '-vf', filtro, '-frames:v', '1', ...x265(':pools=none'), ...cola]],
  ['1 fotograma, libx264', 40, [...png, '-vf', filtro, '-frames:v', '1', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22.0', ...cola]],
  ['1 fotograma, ultrafast', 40, [...png, '-vf', filtro, '-frames:v', '1', ...x265().map((x) => (x === 'medium' ? 'ultrafast' : x)), ...cola]]
]
let n = 0
for (const [nombre, segundos, args] of casos) {
  const fin = Date.now() + segundos * 1000 * factor; let hechos = 0; const caidas = []
  await Promise.all(Array.from({ length: JUNTOS }, async () => {
    while (Date.now() < fin) {
      const f = join(base, `${++n}.mp4`), t = Date.now(), r = await correr(['-v', 'verbose', ...args, f]); hechos++
      if (r.status !== 0) {
        caidas.push(r.senal ?? r.status)
        console.log(`  CAÍDA ${r.senal ?? r.status} a los ${Date.now() - t} ms; archivo: ${existsSync(f) ? statSync(f).size : 'no hay'}`)
        if (caidas.length <= 3) console.log(r.err.slice(-1500).replace(/^/gm, '    | '))
      }
      rmSync(f, { force: true })
    }
  }))
  console.log(`CASO ${nombre}: ${hechos} veces, ${caidas.length} caídas ${caidas.join(' ')}`)
}
rmSync(base, { recursive: true, force: true })
// Los informes de macOS: la excepción, el hilo que cayó y lo que hacían los demás.
const informes = join(homedir(), 'Library/Logs/DiagnosticReports')
if (existsSync(informes)) {
  await new Promise((ok) => setTimeout(ok, 15000))
  const lista = readdirSync(informes).filter((x) => /^ffmpeg.*\.ips$/.test(x))
  console.log(`INFORMES: ${lista.length}`)
  const vistas = new Map()
  for (const x of lista) try {
    const t = readFileSync(join(informes, x), 'utf8'), j = JSON.parse(t.slice(t.indexOf('\n')))
    const cuadro = (c) => `${j.usedImages?.[c.imageIndex]?.name ?? '?'} ${c.symbol ?? ''}+${c.symbolLocation ?? c.imageOffset}`
    const hilos = j.threads.map((h, i) => `${i === j.faultingThread ? '>>' : '  '} ${h.name ?? h.queue ?? i}: ${h.frames.slice(0, i === j.faultingThread ? 25 : 7).map(cuadro).join(' < ')}`)
    const clave = `${j.exception?.type} ${j.exception?.signal} | ${hilos.find((h) => h.startsWith('>>'))}`
    if (vistas.has(clave)) { vistas.set(clave, vistas.get(clave) + 1); continue }
    vistas.set(clave, 1)
    if (vistas.size <= 4) console.log(x, JSON.stringify(j.exception), JSON.stringify(j.termination), JSON.stringify(j.asi ?? null), '\n' + hilos.join('\n'))
  } catch (e) { console.log(x, 'no se lee:', e.message) }
  for (const [k, c] of vistas) console.log(`PILA ${c} × ${k}`)
}
