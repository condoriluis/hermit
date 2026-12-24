import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CARD, servirEditor } from '../scripts/editor-de-prueba.ts'
import type { EstadoRearme } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'

/*
 * «Cancelar» de «Exportar MP4» (Spec 21.E): para todos los programas del export (`unir.py` y sus FFmpeg), deja el MP4 de
 * antes tal cual y la caché válida, y el export siguiente funciona y reutiliza lo que ya estaba hecho. Corre la API del
 * Editor con el `unir.py` de esta copia sobre un proyecto en modo post (un video en `out/`, partido en cuatro bloques:
 * sin Whisper ni capa de subtítulos), con grano para que codificar tarde lo bastante para cancelar a mitad. Es un solo
 * video porque con varios en `out/` el Editor no exporta (issue 165). Sin FFmpeg ni Python, se salta.
 */

const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

type Estado = EstadoRearme & { log?: string }
/** Los cortes que parten el video en cuatro bloques de 3 s: cada bloque es una pieza y un tramo. */
const CORTES = [3, 6, 9]
const TRAMOS = CORTES.length + 1

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
const md5 = (f: string) => createHash('md5').update(readFileSync(f)).digest('hex')
const espera = (ms: number) => new Promise((listo) => setTimeout(listo, ms))
const q = () => `proyecto=${encodeURIComponent(proyecto)}`

before(async () => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-cancelar-'))
  const trabajo = join(carpeta, 'trabajo')
  proyecto = join(trabajo, CARD, 'cancelar')
  mkdirSync(join(proyecto, 'out'), { recursive: true })
  // Un video de 12 s con grano.
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=12,noise=alls=20:allf=t+u'],
    ...['-f', 'lavfi', '-i', 'sine=f=300:d=12'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(proyecto, 'out', 'a.mp4')
  )
  editor = await servirEditor(trabajo)
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function base(): string {
  if (!editor) throw new Error('La API del Editor no arrancó')
  return editor.base
}
const estado = async (): Promise<Estado> => (await fetch(`${base()}/api/recortes/estado?${q()}`)).json()
const pedir = (ruta: string) => fetch(`${base()}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto }) })

/** Espera a que el export acabe (o a `hasta`) y devuelve su estado. */
async function esperar(hasta: (e: Estado) => boolean = (e) => e.estado !== 'corriendo'): Promise<Estado> {
  for (let i = 0; i < 2400; i++) {
    const e = await estado()
    if (hasta(e)) return e
    await espera(100)
  }
  throw new Error('El export no acabó en 4 minutos')
}

/** Los programas que siguen vivos con algo de la carpeta de la prueba en su línea de órdenes. */
function vivos(): string[] {
  const lista =
    process.platform === 'win32'
      ? spawnSync(
          'powershell',
          ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }'],
          { encoding: 'utf8' }
        ).stdout
      : spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).stdout
  return lista.split(/\r?\n/).filter((l) => l.includes(carpeta) && !l.includes(' ps -eo'))
}

/** Cuántos tramos hizo el export (los demás salieron de la caché) y cuántos hay. */
function tramos(log: string): { hechos: number; total: number } {
  const total = /\|\d+ de (\d+) tramos/.exec(log)
  return { hechos: [...log.matchAll(/^Tramo \d+ de \d+/gm)].length, total: Number(total?.[1] ?? 0) }
}

test('sin export en curso, cancelar no hace nada', { skip: !hay }, async () => {
  const r = await pedir('/api/recortes/cancelar')
  assert.equal(r.status, 409)
})

test('cancelar a mitad para todo, deja el MP4 de antes y la caché, y el siguiente export la reutiliza', {
  skip: !hay
}, async () => {
  // El MP4 de antes es el que el export reemplaza: en modo post, el primero de `out/`.
  const mp4 = join(proyecto, 'out', 'a.mp4')
  const antes = md5(mp4)
  const lugar = join(proyecto, 'recortes.json')
  // Otro color en todo. Se cancela cuando el primer tramo ya está en la caché.
  const nombres = () => {
    try {
      const indice = JSON.parse(readFileSync(join(proyecto, 'revision', 'cache', 'indice.json'), 'utf8'))
      return Object.keys(indice).filter((n) => n.endsWith('.mp4'))
    } catch {
      return []
    }
  }
  const viejos = new Set(nombres())
  writeFileSync(
    lugar,
    JSON.stringify({
      version: 2,
      // Un solo video en `out/` es el clip `video-01` (`mp4DeOut` de `server/recortes.ts`).
      clips: { 'video-01': { color: { brillo: 0.15 }, cortes: CORTES.map((t) => ({ t })) } },
      exportar: { resolucion: '720p' }
    })
  )
  assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
  await esperar((e) => e.estado !== 'corriendo' || nombres().some((n) => !viejos.has(n)))
  const r = await pedir('/api/recortes/cancelar')
  assert.equal(r.status, 200, await r.text())
  const cancelado = await esperar()
  assert.equal(cancelado.estado, 'interrumpido', cancelado.log ?? '')
  assert.equal(cancelado.cancelado, true)
  // Ningún programa del export sigue vivo (unir.py, sus FFmpeg).
  let quedan = vivos()
  for (let i = 0; i < 50 && quedan.length; i++) {
    await espera(100)
    quedan = vivos()
  }
  assert.deepEqual(quedan, [], 'programas del export que siguen vivos')
  // El MP4 de antes, igual byte a byte, y nada a medias que se vea en `out/`.
  assert.equal(md5(mp4), antes)
  assert.deepEqual(
    readdirSync(join(proyecto, 'out')).filter((f) => !f.startsWith('_')),
    ['a.mp4']
  )
  // El siguiente export funciona y no rehace lo que ya estaba hecho antes de cancelar.
  assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
  const despues = await esperar()
  assert.equal(despues.estado, 'listo', despues.log ?? '')
  const { hechos, total } = tramos(despues.log ?? '')
  assert.equal(total, TRAMOS)
  assert.ok(hechos < total, `rehízo ${hechos} de ${total} tramos: lo de antes de cancelar no se reutilizó`)
  assert.notEqual(md5(mp4), antes, 'el MP4 nuevo, con el otro color')
  assert.ok(!existsSync(join(proyecto, 'out', '_a.mp4')))
})
