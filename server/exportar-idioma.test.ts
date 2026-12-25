import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { type Idioma, idioma, ponerIdioma } from '../shared/idioma.ts'
import type { EstadoRearme } from '../shared/recortes.ts'
import type { Card, ServerPush } from '../shared/types.ts'
import { catalogoSonidos } from './biblioteca-medios.ts'
import { json, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { dePython, enEspanol, errorDePython } from './textos/exportar/de-python.ts'
import { enIdioma } from './textos/index.ts'

/*
 * Lo que el servidor del Editor dice en el idioma de la app (issue 562): los errores, por dónde va un export y por qué no
 * salió, también lo que dice Python. Ningún test exporta un video: `unir.py` es uno de mentira que solo escribe lo que
 * escribiría el de verdad, y espera a que exista `seguir` en `revision/` para acabar.
 */

const UNIR = `import sys, time
from pathlib import Path
en = Path(sys.argv[sys.argv.index("--en") + 1])
print("HERMIT_PROGRESO: 40|Mezclando el audio", flush=True)
for _ in range(1200):
    if (en / "revision" / "seguir").exists():
        break
    time.sleep(0.05)
print("HERMIT_PROGRESO: 41|Una etapa que nadie conoce", flush=True)
print("HERMIT_MOTIVO: \\"No suena nada: a\\u00f1ade m\\u00fasica o una voz, o sube el volumen.\\"", flush=True)
sys.exit(1)
`
const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
/** Lo que manda el navegador con cada petición, y `curl` no: así el servidor sabe si lee la ventana o el agente. */
const VENTANA = { 'sec-fetch-site': 'same-origin' }

const conPython = !spawnSync(rutaPython(), ['--version']).error
const empezo: Idioma = idioma()
let raiz = ''
let base = ''
let cerrar = () => {}
const avisos: ServerPush[] = []

const escribir = (ruta: string, datos: string | object) => {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, typeof datos === 'string' ? datos : JSON.stringify(datos))
}
/** Un proyecto armado a mano, sin ningún archivo que medir. */
function nuevo(nombre: string, recs: object = {}): string {
  const proyecto = join(raiz, 'trabajo', nombre)
  escribir(join(proyecto, 'recortes.json'), { version: 2, clips: {}, fuentes: [], subtitulos: [], ...recs })
  return proyecto
}

before(async () => {
  raiz = mkdtempSync(join(tmpdir(), 'hermit-exportar-idioma-'))
  escribir(join(raiz, 'app', 'skills', 'video-base', 'scripts', 'unir.py'), UNIR)
  const card = { id: 'v', title: 'V', skill: 'video-x', produce: 'video', cwd: join(raiz, 'trabajo') } as Card
  const { api } = recortes(
    join(raiz, 'app'),
    () => [card],
    { meta: () => undefined, list: () => [] } as unknown as Sessions,
    () => false,
    () => '',
    (a) => avisos.push(a)
  )
  const servidor = createServer((req, res) => {
    api(req, res, new URL(req.url ?? '/', 'http://localhost')).then(
      (suya) => suya || json(res, 404, { error: 'Nadie la atiende' }),
      (e) => responderError(res, e)
    )
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  cerrar = () => {
    servidor.close()
    servidor.closeAllConnections()
  }
})
after(() => {
  cerrar()
  rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})
afterEach(() => ponerIdioma(empezo))

const leer = async (ruta: string, proyecto: string, headers: Record<string, string> = VENTANA) =>
  (await fetch(`${base}${ruta}?proyecto=${encodeURIComponent(proyecto)}`, { headers })).json()
const mandar = async (ruta: string, cuerpo: object) => {
  const r = await fetch(`${base}${ruta}`, { method: 'POST', headers: VENTANA, body: JSON.stringify(cuerpo) })
  return { status: r.status, datos: await r.json() }
}
/** Espera a que el estado cumpla algo; un minuto como mucho. */
async function hasta(proyecto: string, listo: (e: EstadoRearme) => boolean) {
  for (let i = 0; i < 1200; i++) {
    const e = await leer('/api/recortes/estado', proyecto)
    if (listo(e)) return e
    await new Promise((sigue) => setTimeout(sigue, 50))
  }
  throw new Error('el export no llegó ahí')
}

test('un export que empezó en español dice su etapa y su motivo en inglés, y al agente en español', {
  skip: !conPython
}, async () => {
  ponerIdioma('es-419')
  const proyecto = nuevo('en-curso')
  const pedido = await mandar('/api/recortes/rearmar', { proyecto })
  assert.equal(pedido.status, 200, JSON.stringify(pedido.datos))
  const antes = await hasta(proyecto, (e) => e.progreso === 40)
  assert.equal(antes.etapa, 'Mezclando el audio')

  ponerIdioma('en')
  const enIngles = await leer('/api/recortes/estado', proyecto)
  assert.deepEqual([enIngles.etapa, enIngles.clave], ['Mixing the audio', dePython('Mezclando el audio')?.clave])
  assert.equal((await leer('/api/recortes', proyecto)).estado.etapa, 'Mixing the audio')
  for (const agente of [
    await leer('/api/recortes/estado', proyecto, {}),
    await leer('/estado', proyecto, {}),
    (await leer('/api/recortes/timeline', proyecto, {})).estado
  ]) {
    assert.equal(agente.etapa, 'Mezclando el audio')
    assert.equal(agente.clave, undefined)
  }
  const otra = await mandar('/api/recortes/rearmar', { proyecto })
  assert.deepEqual(otra, {
    status: 409,
    datos: { error: 'This video is already being exported.', clave: 'exportar.yaSeExporta' }
  })

  escribir(join(proyecto, 'revision', 'seguir'), '')
  const fin = await hasta(proyecto, (e) => e.estado !== 'corriendo')
  assert.equal(fin.estado, 'error')
  assert.equal(fin.motivo, 'There’s no sound: add music or a voice, or turn up the volume.')
  // Una etapa que nadie conoce se enseña como llega, y no se queda con la de antes.
  assert.equal(fin.etapa, 'Una etapa que nadie conoce')
  assert.equal((fin as { clave?: string }).clave, undefined)
  // El registro es lo que dijo Python, tal cual.
  assert.match(readFileSync(join(proyecto, 'revision', 'rearmar.log'), 'utf8'), /40\|Mezclando el audio/)
  const ultimo = avisos.findLast((a) => a.type === 'recortes' && a.evento === 'render')
  assert.match(JSON.stringify(ultimo), /There’s no sound/)

  const agente = await leer('/api/recortes/estado', proyecto, {})
  assert.equal(agente.motivo, 'No suena nada: añade música o una voz, o sube el volumen.')
  ponerIdioma('es-419')
  assert.equal((await leer('/api/recortes/estado', proyecto)).motivo, agente.motivo)
})

test('un estado guardado antes, sin `clave`, se abre y enseña su frase', async () => {
  const proyecto = nuevo('de-antes')
  const viejo = { estado: 'error', progreso: 30, etapa: 'Renderizando video', motivo: 'Se cayó.', codigo: 1 }
  escribir(join(proyecto, 'revision', 'rearmar.json'), viejo)
  for (const lengua of ['es-419', 'en'] as const) {
    ponerIdioma(lengua)
    for (const quien of [VENTANA, {}]) {
      const { proyecto: _p, log: _l, ...estado } = await leer('/api/recortes/estado', proyecto, quien)
      assert.deepEqual(estado, viejo, lengua)
    }
    assert.deepEqual((await leer('/api/recortes', proyecto)).estado, viejo, lengua)
  }
})

test('los errores salen en el idioma de la app; los que lee el agente, siempre en español', async () => {
  const proyecto = nuevo('errores')
  const fuera = join(raiz, 'fuera')
  ponerIdioma('en')
  assert.deepEqual(await mandar('/api/recortes/cancelar', { proyecto }), {
    status: 409,
    datos: { error: 'This video isn’t being exported.', clave: 'exportar.noSeExporta' }
  })
  assert.deepEqual(await leer('/api/recortes', fuera), {
    error: 'Outside the folders of your videos and images',
    clave: 'exportar.fueraDeTusPiezas'
  })
  const comoAntes = { error: 'Fuera de las carpetas de tus piezas' }
  assert.deepEqual(await leer('/api/recortes/estado', fuera, {}), comoAntes)
  assert.deepEqual(await leer('/api/recortes/timeline', fuera), comoAntes)
  assert.deepEqual((await mandar('/timeline/acciones', { proyecto: fuera })).datos, comoAntes)
  // Lo que se niega a mitad de un lote del agente, también.
  const lote = await mandar('/api/recortes/acciones', {
    proyecto,
    accion: { tipo: 'render', soloAudio: 'wav', audioId: 'no-hay' }
  })
  assert.equal(lote.status, 400)
  assert.equal(lote.datos.error, 'No hay un audio «no-hay» en la línea de tiempo.')
  assert.equal(lote.datos.clave, undefined)
})

test('las pistas que declara el estilo se ven en inglés y se guardan en español', async () => {
  const audio = (id: string, nombre: string, en = 0) => ({
    ...{ id, nombre, src: `audio/${id}.wav`, inicio: 0, fin: 2, en, volumen: 1 }
  })
  const audios = [audio('dec-voz', 'Voz'), audio('dec-musica', 'Mi música'), audio('dec-sfx-0', 'Efecto', 3)]
  const proyecto = nuevo('pistas', { audios })
  ponerIdioma('en')
  const abierto = await leer('/api/recortes', proyecto)
  const nombres = (l: { nombre: string }[]) => l.map((a) => a.nombre)
  assert.deepEqual(nombres(abierto.audios), ['Voice', 'Mi música', 'Effect'])
  assert.deepEqual(nombres((await leer('/api/recortes/timeline', proyecto, {})).audios), ['Voz', 'Mi música', 'Efecto'])
  const recs = { version: 2, clips: {}, fuentes: [], audios: abierto.audios }
  const guardado = await mandar('/api/recortes', { proyecto, recortes: recs })
  assert.equal(guardado.status, 200, JSON.stringify(guardado.datos))
  assert.deepEqual(nombres(guardado.datos.audios), ['Voice', 'Mi música', 'Effect'])
  const enDisco = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
  assert.deepEqual(nombres(enDisco.audios), ['Voz', 'Mi música', 'Efecto'])
})

test('el catálogo de sonidos cambia de idioma sin volver a leerse', async () => {
  const skills = join(raiz, 'sonidos')
  for (const [archivo, dentro] of [
    ['whoosh_1.wav', 'a'],
    ['impact_1.wav', 'b'],
    ['impact_2.wav', 'cc'],
    ['raro.wav', 'd']
  ])
    escribir(join(skills, 'video-x', 'sfx', archivo), dentro)
  const ver = async () => (await catalogoSonidos(skills)).map((s) => `${s.grupo}: ${s.nombre}`)
  ponerIdioma('es-419')
  assert.deepEqual(await ver(), [
    'Golpes e impactos: Impacto 1',
    'Golpes e impactos: Impacto 2',
    'Transiciones: Barrido',
    'Otros: Raro'
  ])
  ponerIdioma('en')
  assert.deepEqual(await ver(), [
    'Hits and impacts: Impact 1',
    'Hits and impacts: Impact 2',
    'Transitions: Whoosh',
    'Other: Raro'
  ])
})

/** Cada frase con datos de verdad, y cómo se dice en inglés. */
const FRASES: [frase: string, ingles: string][] = [
  ['Midiendo clips 3/12', 'Measuring clips 3/12'],
  ['Generando voces 0/8', 'Generating voices 0/8'],
  ['Componiendo y codificando 2 de 9 tramos', 'Compositing and encoding 2 of 9 segments'],
  ['Transcribo 1:05 de voz; en este equipo, unos 40 s.', 'Transcribing 1:05 of speech; on this computer, about 40 s.'],
  ['Transcribiendo: 45 % (faltan unos 2 min).', 'Transcribing: 45% (about 2 min left).'],
  ['esc-01: no tiene la línea 4 (tiene 3).', 'esc-01: there’s no line 4 (it has 3).'],
  [
    'Ese audio no suena: quítale el silencio o súbele el volumen.',
    'That audio is silent: unmute it or turn up its volume.'
  ]
]

test('lo que dice Python se reconoce entero y se dice en inglés; lo demás queda como llega', () => {
  ponerIdioma('en')
  for (const [frase, ingles] of FRASES) {
    const dicho = dePython(frase)
    assert.equal(enIdioma(frase, dicho), ingles)
    assert.equal(enEspanol(ingles, dicho), frase)
  }
  for (const rara of ['', 'Mezclando el audio…', 'Midiendo clips 03/12', 'Midiendo clips 3/12 y más', 'toString'])
    assert.equal(dePython(rara), undefined, rara)
  assert.equal(errorDePython(500, 'KeyError: x').message, 'KeyError: x')
  assert.equal(errorDePython(500, 'KeyError: x').clave, undefined)
})

test('cada etapa y cada motivo que escriben `unir.py` y `voz_tts.py` se reconoce', () => {
  /** Las frases entre comillas de esas líneas, con un 1 en cada dato. */
  const dichas = (archivo: string, patron: RegExp) =>
    [...readFileSync(join(SCRIPTS, archivo), 'utf8').matchAll(patron)].flatMap((m) =>
      [...m[0].matchAll(/"((?:[^"\\]|\\.)*)"/g)]
        .map((t) => t[1].replace(/^HERMIT_PROGRESO: (\{.*?\}|\d+)\|/, '').replace(/\{[^{}]*\}/g, '1'))
        .filter((t) => /\p{L}{3}/u.test(t))
    )
  const etapas = [
    ...dichas('unir.py', /^ +_emitir_progreso\(.*\)$/gm),
    ...dichas('unir.py', /^ +_parar\([^)]*\)$/gm),
    ...dichas('voz_tts.py', /^ +print\(f?"HERMIT_PROGRESO.*$/gm)
  ]
  assert.ok(etapas.length >= 18, `solo se leyeron ${etapas.length}`)
  assert.deepEqual(
    etapas.filter((e) => !dePython(e)),
    []
  )
})
