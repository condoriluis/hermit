import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CARD, crearLazo, servirEditor, vigilarProgramas } from '../scripts/editor-de-prueba.ts'
import { argsProxy, carpetaProxies, claveProxy, GOP, LADO } from './proxies.ts'

/*
 * Los proxies de la vista previa (Spec 14, fase C): la receta, la clave, y la API sobre un proyecto como el de
 * `npm run medir-editor` pero de tres clips cortos (corre junto a los demás tests y no debe quitarles la CPU): se
 * hacen en segundo plano sin detener el servidor, tienen los mismos cuadros y la misma duración que su fuente, y se
 * borran cuando su fuente cambia. Sin FFmpeg, lo que lo usa se salta.
 */

test('la clave cambia con la ruta, el tamaño o la fecha de la fuente, y con nada más', () => {
  const k = claveProxy('/a/clips/esc-01.mp4', 1000, 1700000000000.5)
  assert.match(k, /^[0-9a-f]{16}$/)
  assert.equal(claveProxy('/a/clips/esc-01.mp4', 1000, 1700000000000.5), k)
  assert.notEqual(claveProxy('/a/clips/esc-02.mp4', 1000, 1700000000000.5), k)
  assert.notEqual(claveProxy('/a/clips/esc-01.mp4', 1001, 1700000000000.5), k)
  assert.notEqual(claveProxy('/a/clips/esc-01.mp4', 1000, 1700000000001.5), k)
})

test('la receta: H.264 con AAC en MP4, cuadro clave cada GOP, sin agrandar la fuente', () => {
  const a = argsProxy('fuente.mp4', 'salida.parte', 3)
  const tras = (op: string) => a[a.indexOf(op) + 1]
  assert.equal(tras('-i'), 'fuente.mp4')
  assert.equal(a.at(-1), 'salida.parte')
  assert.equal(tras('-f'), 'mp4')
  assert.equal(tras('-c:v'), 'libx264')
  assert.equal(tras('-pix_fmt'), 'yuv420p')
  assert.equal(tras('-c:a'), 'aac')
  assert.equal(tras('-g'), String(GOP))
  assert.equal(tras('-bf'), '0')
  assert.equal(tras('-threads'), '3')
  assert.match(tras('-vf'), new RegExp(`min\\(${LADO},iw\\).*min\\(${LADO},ih\\).*decrease`))
  assert.ok(!argsProxy('f', 's').includes('-threads'))
})

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
/** Los clips, de 2 s y con un cuadro clave cada 250 como los de `unir.py`, y el tamaño que debe tener su proxy. */
const TAMANOS = [
  ['720x1280', '540,960'],
  ['1280x720', '960,540'],
  ['360x640', '360,640']
]
const CLIPS = TAMANOS.length
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-proxies-'))
  proyecto = join(carpeta, 'trabajo', CARD, 'proxies')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  TAMANOS.forEach(([tam], i) => {
    execFileSync('ffmpeg', [
      ...['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${tam}:rate=30:duration=2`],
      ...['-f', 'lavfi', '-i', 'sine=duration=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '250'],
      ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(proyecto, 'clips', `esc-0${i + 1}.mp4`)]
    ])
  })
  editor = await servirEditor(join(carpeta, 'trabajo'))
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

type Lista = { proxies: Record<string, string>; faltan: number }
const q = () => `proyecto=${encodeURIComponent(proyecto)}`
async function pedir(ruta: string, init?: RequestInit) {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const r = await fetch(`${editor.base}${ruta}`, init)
  return { r, cuerpo: Buffer.from(await r.arrayBuffer()) }
}
const lista = async (): Promise<Lista> => JSON.parse((await pedir(`/api/recortes/proxies?${q()}`)).cuerpo.toString())
/** Pide la lista hasta que no falte ninguno. */
async function esperar(): Promise<Lista> {
  for (let i = 0; i < 600; i++) {
    const l = await lista()
    if (!l.faltan) return l
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Los proxies no terminaron en 60 s')
}
/** Sin detener el hilo, que es también el del servidor (como en `recortes-servidor.test.ts`). */
const probar = (ruta: string, args: string[]) =>
  new Promise<string>((listo) =>
    execFile('ffprobe', ['-v', 'error', ...args, ruta], (_e, stdout) => listo(String(stdout ?? '').trim()))
  )
const cuadros = (ruta: string) =>
  probar(ruta, [
    '-select_streams',
    'v:0',
    '-count_packets',
    '-show_entries',
    'stream=nb_read_packets',
    '-of',
    'csv=p=0'
  ])
const duracionDe = async (ruta: string) =>
  Number(await probar(ruta, ['-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0']))

// Va primero, con todo en frío.
test('los proxies se hacen en segundo plano sin detener el servidor', { skip: !hayFfmpeg }, async (t) => {
  // Lo mismo que cuenta `recortes-servidor.test.ts`: ningún programa síncrono ni más de 4 lanzados sin soltar el hilo.
  // Lo que se detenga en ms de reloj se apunta; lo da `npm run medir-editor`, en su propio proceso.
  const programas = vigilarProgramas()
  try {
    const lazo = crearLazo()
    await lazo.paso()
    const primera = await lista()
    // La primera respuesta no espera a FFmpeg: dice cuántos faltan.
    assert.equal(primera.faltan, CLIPS)
    assert.deepEqual(primera.proxies, {})
    const l = await esperar()
    const b = await lazo.paso()
    t.diagnostic(
      `reloj ${Math.round(b.max)} ms, CPU ${Math.round(b.cpu)} ms, ${programas.porVuelta()} programas a la vez`
    )
    assert.deepEqual(programas.sincronos, [])
    assert.ok(programas.porVuelta() <= 4, `${programas.porVuelta()} programas lanzados sin soltar el servidor`)
    assert.equal(Object.keys(l.proxies).length, CLIPS)
  } finally {
    programas.soltar()
  }
})

test('cada proxy tiene los cuadros y la duración de su fuente, y no pasa de LADO px', {
  skip: !hayFfmpeg
}, async () => {
  const { proxies } = await esperar()
  for (const [fuente, url] of Object.entries(proxies)) {
    assert.ok(fuente.endsWith('.mp4') && existsSync(fuente), fuente)
    const clave = new URL(url, 'http://x').searchParams.get('v')
    const archivo = join(carpetaProxies(proyecto), `${clave}.mp4`)
    const [, tamano] = TAMANOS[Number(/esc-(\d+)/.exec(fuente)?.[1]) - 1]
    assert.equal(
      await probar(archivo, ['-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0']),
      tamano
    )
    assert.equal(await cuadros(archivo), await cuadros(fuente))
    const [da, df] = [await duracionDe(archivo), await duracionDe(fuente)]
    assert.ok(Math.abs(da - df) < 0.04, `${da} ≠ ${df}`)
    // Ningún cuadro queda a más de GOP de un cuadro clave.
    const claves = (
      await probar(archivo, ['-select_streams', 'v:0', '-show_entries', 'packet=flags', '-of', 'csv=p=0'])
    )
      .split('\n')
      .map((f) => f.includes('K'))
    let tras = 0
    for (const k of claves) {
      tras = k ? 0 : tras + 1
      assert.ok(tras < GOP, `${tras} cuadros sin cuadro clave`)
    }
    assert.equal(
      await probar(archivo, ['-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0']),
      'aac'
    )
  }
})

test('el proxy se sirve por tramos y con caché larga', { skip: !hayFfmpeg }, async () => {
  const [url] = Object.values((await esperar()).proxies)
  const { r, cuerpo } = await pedir(url, { headers: { range: 'bytes=0-99' } })
  assert.equal(r.status, 206)
  assert.equal(r.headers.get('content-type'), 'video/mp4')
  assert.match(r.headers.get('cache-control') ?? '', /immutable/)
  assert.equal(cuerpo.length, 100)
  assert.equal((await pedir(`/api/recortes/proxy?${q()}&v=../../x`)).r.status, 400)
  assert.equal((await pedir(`/api/recortes/proxy?${q()}&v=0123456789abcdef`)).r.status, 404)
  assert.equal((await pedir(`/api/recortes/proxies?proyecto=${encodeURIComponent(carpeta)}`)).r.status, 404)
})

test('el GET del Editor sigue dando las fuentes, no los proxies', { skip: !hayFfmpeg }, async () => {
  await esperar()
  const d = JSON.parse((await pedir(`/api/recortes?${q()}`)).cuerpo.toString())
  for (const c of d.clips) assert.match(c.ruta, /\/clips\/esc-\d+\.mp4$/)
})

test('si una fuente cambia, su proxy viejo se borra y se hace otro', { skip: !hayFfmpeg }, async () => {
  const antes = await esperar()
  const fuente = Object.keys(antes.proxies)[0]
  const basura = join(carpetaProxies(proyecto), 'fedcba9876543210.mp4.parte')
  writeFileSync(basura, '')
  const t = new Date(Date.now() + 5000)
  utimesSync(fuente, t, t)
  const l = await lista()
  assert.equal(l.faltan, 1)
  assert.ok(!existsSync(basura), 'lo que dejó un FFmpeg cortado se borra')
  const despues = await esperar()
  assert.notEqual(despues.proxies[fuente], antes.proxies[fuente])
  assert.equal(readdirSync(carpetaProxies(proyecto)).length, CLIPS)
})
