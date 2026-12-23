import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { hacerProyecto, servirEditor } from '../scripts/editor-de-prueba.ts'
import { type EstadoRearme, leerLineaUnir } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'

/*
 * «Exportar MP4» del Editor (`POST /api/recortes/rearmar`) guarda en `revision/rearmar.json` lo que tardó cada paso de
 * `unir.py` (Spec 21). Aquí `unir.py` es uno de mentira, en una app de prueba, que solo escribe lo que escribiría el de
 * verdad: así se prueba lo que hace el servidor con su salida, en un segundo y sin depender de la máquina. Deja en
 * `revision/args.json` lo que recibió, para ver lo que pide el servidor. Sin FFmpeg (hace el clip) o sin Python (corre
 * `unir.py`), se salta.
 */

const UNIR = `import json, sys
from pathlib import Path
en = Path(sys.argv[sys.argv.index("--en") + 1])
(en / "revision" / "args.json").write_text(json.dumps(sys.argv[1:]), encoding="utf-8")
print("HERMIT_PROGRESO: 10|Analizando clip 1/1", flush=True)
print("Transcribo 0:05 de voz.", flush=True)
print("HERMIT_ETAPA: Whisper|1.250|esc-01", flush=True)
print("HERMIT_PROGRESO: 50|Uniendo clips", flush=True)
print("HERMIT_ETAPA: Montaje|2.500", flush=True)
print("HERMIT_ETAPA: Subtítulos y textos|0.750|ASS", flush=True)
`

const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

before(async () => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-rearmar-'))
  const scripts = join(carpeta, 'app', 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  writeFileSync(join(scripts, 'unir.py'), UNIR)
  proyecto = await hacerProyecto(join(carpeta, 'trabajo'), 1)
  editor = await servirEditor(join(carpeta, 'trabajo'), join(carpeta, 'app'))
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

test('leerLineaUnir distingue el avance, los pasos terminados y lo demás', () => {
  assert.deepEqual(leerLineaUnir('HERMIT_PROGRESO: 74|Masterizando audio\r'), {
    progreso: 74,
    etapa: 'Masterizando audio'
  })
  assert.deepEqual(leerLineaUnir('HERMIT_ETAPA: Whisper|3.210|esc-07'), {
    terminada: { nombre: 'Whisper', seg: 3.21, detalle: 'esc-07' }
  })
  assert.deepEqual(leerLineaUnir('HERMIT_ETAPA: Codificación final|41.5'), {
    terminada: { nombre: 'Codificación final', seg: 41.5 }
  })
  assert.equal(leerLineaUnir('HERMIT_ETAPA: Montaje|rápido'), null)
  assert.equal(leerLineaUnir('Uniendo 3 clips a 1080x1920@30fps (auto): 24.0 s…'), null)
})

test('rearmar.json guarda los pasos de unir.py en orden, con su detalle', { skip: !hay }, async () => {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const r = await fetch(`${editor.base}/api/recortes/rearmar`, { method: 'POST', body: JSON.stringify({ proyecto }) })
  assert.equal(r.status, 200, await r.text())
  let estado: EstadoRearme & { log?: string } = { estado: 'corriendo' }
  for (let i = 0; i < 200 && estado.estado === 'corriendo'; i++) {
    await new Promise((listo) => setTimeout(listo, 50))
    const e = await fetch(`${editor.base}/api/recortes/estado?proyecto=${encodeURIComponent(proyecto)}`)
    estado = await e.json()
  }
  assert.equal(estado.estado, 'listo', estado.log ?? '')
  const esperadas = [
    { nombre: 'Whisper', seg: 1.25, detalle: 'esc-01' },
    { nombre: 'Montaje', seg: 2.5 },
    { nombre: 'Subtítulos y textos', seg: 0.75, detalle: 'ASS' }
  ]
  assert.deepEqual(estado.etapas, esperadas)
  const enDisco = JSON.parse(readFileSync(join(proyecto, 'revision', 'rearmar.json'), 'utf8')) as EstadoRearme
  assert.deepEqual(enDisco.etapas, esperadas)
  assert.equal(enDisco.progreso, 100)
  // El registro sigue teniendo todo lo que dijo `unir.py`, también las líneas de los pasos.
  assert.match(estado.log ?? '', /HERMIT_ETAPA: Montaje\|2\.500/)
  assert.match(estado.log ?? '', /Transcribo 0:05 de voz\./)
})

/** Pide algo a la API del Editor y, si lanza un export, espera a que acabe: devuelve su estado y lo que recibió `unir.py`. */
async function exportar(
  ruta: string,
  cuerpo: object
): Promise<{ status: number; estado?: EstadoRearme & { log?: string }; args?: string[] }> {
  if (!editor) throw new Error('La API del Editor no arrancó')
  rmSync(join(proyecto, 'revision', 'args.json'), { force: true })
  const r = await fetch(`${editor.base}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto, ...cuerpo }) })
  if (r.status !== 200) return { status: r.status }
  let estado: EstadoRearme & { log?: string } = { estado: 'corriendo' }
  for (let i = 0; i < 200 && estado.estado === 'corriendo'; i++) {
    await new Promise((listo) => setTimeout(listo, 50))
    const e = await fetch(`${editor.base}/api/recortes/estado?proyecto=${encodeURIComponent(proyecto)}`)
    estado = await e.json()
  }
  assert.equal(estado.estado, 'listo', estado.log ?? '')
  return { status: 200, estado, args: JSON.parse(readFileSync(join(proyecto, 'revision', 'args.json'), 'utf8')) }
}

test('«Exportar» pide solo el audio con {soloAudio, audioId}, y el estado dice qué archivo deja', {
  skip: !hay
}, async () => {
  const musica = { id: 'mus-1', nombre: 'musica', src: 'audio/musica.wav', inicio: 0, fin: 10, en: 0, volumen: 0.35 }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, audios: [musica] }))
  // La mezcla entera.
  const entera = await exportar('/api/recortes/rearmar', { soloAudio: 'wav' })
  assert.equal(entera.status, 200)
  assert.deepEqual(entera.args?.slice(-2), ['--solo-audio', 'wav'])
  assert.match(entera.estado?.salidaAudio ?? '', /[\\/]out[\\/][^\\/]+-medir-editor\.wav$/)
  // Un audio, en M4A: el mismo nombre con su id.
  const uno = await exportar('/api/recortes/rearmar', { soloAudio: 'm4a', audioId: 'mus-1' })
  assert.deepEqual(uno.args?.slice(-4), ['--solo-audio', 'm4a', '--audio-id', 'mus-1'])
  assert.equal(uno.estado?.salidaAudio, entera.estado?.salidaAudio?.replace(/\.wav$/, '-mus-1.m4a'))
  // El MP4, como siempre: sin nada de audio en lo que recibe `unir.py` ni en el estado.
  const mp4 = await exportar('/api/recortes/rearmar', {})
  assert.ok(!mp4.args?.includes('--solo-audio'), String(mp4.args))
  assert.equal(mp4.estado?.salidaAudio, undefined)
  // Lo que no se exporta: MP3 (todavía no), o un audio que no está en la línea.
  assert.equal((await exportar('/api/recortes/rearmar', { soloAudio: 'mp3' })).status, 400)
  assert.equal((await exportar('/api/recortes/rearmar', { soloAudio: 'wav', audioId: 'mus-9' })).status, 400)
})

test('el agente pide lo mismo con la acción `render {soloAudio, audioId}`', { skip: !hay }, async () => {
  const musica = { id: 'mus-1', nombre: 'musica', src: 'audio/musica.wav', inicio: 0, fin: 10, en: 0, volumen: 0.35 }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, audios: [musica] }))
  const r = await exportar('/api/recortes/acciones', {
    acciones: [{ tipo: 'render', soloAudio: 'wav', audioId: 'mus-1' }]
  })
  assert.equal(r.status, 200)
  assert.deepEqual(r.args?.slice(-4), ['--solo-audio', 'wav', '--audio-id', 'mus-1'])
  assert.match(r.estado?.salidaAudio ?? '', /-mus-1\.wav$/)
})
