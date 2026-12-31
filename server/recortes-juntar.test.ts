import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { type ClipRecorte, type OverlayTexto } from '../shared/recortes.ts'
import { type EdicionConFuentes, juntarEdiciones } from '../shared/recortes-juntar.ts'
import type { ServerPush } from '../shared/types.ts'
import { ajusteDeClip } from '../web/src/reproduccion-clips.ts'
import { json, responderError } from './http.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Un guardado nunca pisa lo que no ha visto (issue 361), por las rutas de verdad: el GET da la `huella` de lo guardado,
 * el guardado la devuelve, y si el archivo cambió en medio, 409 y nada escrito. El Editor lee otra vez y junta
 * (`shared/recortes-juntar.ts`). El agente es un POST a `/api/recortes/acciones`. Sin FFmpeg se salta.
 */

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const execFileP = promisify(execFile)
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const opciones = { skip: !hayFfmpeg && 'sin FFmpeg' }

let carpeta = ''
let trabajo = ''
let base = ''
let mp4 = ''
let cerrar = async () => {}
const avisos: ServerPush[] = []

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-juntar-'))
  trabajo = join(carpeta, 'trabajo')
  mp4 = join(carpeta, 'video.mp4')
  await execFileP(
    'ffmpeg',
    [
      ...['-v', 'error', '-nostdin', '-y'],
      ...['-f', 'lavfi', '-i', 'testsrc2=size=180x320:rate=30:duration=2'],
      ...['-f', 'lavfi', '-i', 'sine=frequency=220:duration=2'],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
      mp4
    ],
    { windowsHide: true }
  )
  const todas = readCards(join(APP, 'cards.json'), APP)
  const cards = ['video-explicativo', 'frutinovela'].map((id) => {
    const card = todas.find((c) => c.id === id)
    if (!card) throw new Error(`cards.json no tiene la card ${id}`)
    return { ...card, cwd: join(trabajo, id) }
  })
  const { api } = recortes(
    APP,
    () => cards,
    {} as Sessions,
    () => false,
    () => '',
    (m) => avisos.push(m)
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) json(res, 404, { error: 'No existe' })
    } catch (e) {
      responderError(res, e)
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  cerrar = () =>
    new Promise((listo) => {
      servidor.close(() => listo())
      servidor.closeAllConnections()
    })
})

after(async () => {
  await cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** Un proyecto de dos clips. */
function proyectoDeClips(nombre: string): string {
  const dir = join(trabajo, 'frutinovela', nombre)
  mkdirSync(join(dir, 'clips'), { recursive: true })
  for (const c of ['esc-01', 'esc-02']) cpSync(mp4, join(dir, 'clips', `${c}.mp4`))
  return dir
}

type Leido = Omit<EdicionConFuentes, 'ajustes'> & {
  huella: string
  modo: string
  clips: ClipRecorte[]
  copias?: EdicionConFuentes['ajustes']
}
async function pedir<T = Record<string, unknown>>(
  ruta: string,
  cuerpo?: unknown
): Promise<{ status: number; data: T }> {
  const r = await fetch(`${base}${ruta}`, {
    ...(cuerpo !== undefined
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }
      : {})
  })
  return { status: r.status, data: (await r.json()) as T }
}
const agente = async (proyecto: string, ...acciones: unknown[]) => {
  const r = await pedir('/api/recortes/acciones', { proyecto, acciones })
  assert.equal(r.status, 200, JSON.stringify(r.data))
}
const guardado = (proyecto: string) => JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
const textosDe = (l: OverlayTexto[] | undefined) => l?.map((t) => t.texto).sort()

/** Una ventana del Editor, con lo que hace `useRecortes`: lee, guarda con su huella y, si le dicen 409, junta y repite. */
class Ventana {
  edicion!: EdicionConFuentes
  private guardada!: EdicionConFuentes
  huella = ''
  choques: string[] = []
  /** Cada petición que hizo, y lo que le contestaron. */
  peticiones: string[] = []
  constructor(readonly proyecto: string) {}
  private async leer() {
    const { data: d } = await pedir<Leido>(`/api/recortes?proyecto=${encodeURIComponent(this.proyecto)}`)
    this.peticiones.push('leer')
    const { audios, orden, textos, imagenes, subtitulos, subEstilo, formato, voces, fuentes } = d
    const ajustes = { ...Object.fromEntries(d.clips.map((c) => [c.nombre, ajusteDeClip(c)])), ...d.copias }
    const edicion = {
      ...{ ajustes, orden: orden ?? [], audios, textos, imagenes, subtitulos },
      ...{ ...(subEstilo ? { subEstilo } : {}), ...(formato ? { formato } : {}) },
      ...{ ...(voces ? { voces } : {}), ...(fuentes ? { fuentes } : {}) }
    }
    return { d, edicion }
  }
  async abrir() {
    const { d, edicion } = await this.leer()
    this.huella = d.huella
    this.edicion = this.guardada = edicion
    return this
  }
  cambiar(cambio: Partial<EdicionConFuentes>) {
    this.edicion = { ...this.edicion, ...cambio }
  }
  async guardar(): Promise<void> {
    const { ajustes: clips, voces, ...resto } = this.edicion
    const { proyecto, huella } = this
    let r = await pedir<{ huella: string }>('/api/recortes', {
      ...{ proyecto, huella },
      recortes: { version: 2, clips, ...resto }
    })
    this.peticiones.push(`guardar ${r.status}`)
    if (r.status === 200 && JSON.stringify(voces) !== JSON.stringify(this.guardada.voces)) {
      this.huella = r.data.huella
      this.guardada = { ...this.edicion, voces: this.guardada.voces }
      r = await pedir('/api/recortes/voz', { proyecto, huella: this.huella, voces })
      this.peticiones.push(`voz ${r.status}`)
    }
    if (r.status === 409) {
      const { d, edicion } = await this.leer()
      const conAnclas = d.modo === 'clips'
      const { juntas, choques } = juntarEdiciones(this.guardada, [this.edicion], edicion, { clips: d.clips, conAnclas })
      this.choques.push(...choques)
      this.huella = d.huella
      this.guardada = edicion
      this.edicion = juntas[0]
      return this.guardar()
    }
    assert.equal(r.status, 200, JSON.stringify(r.data))
    this.huella = r.data.huella
    this.guardada = this.edicion
  }
}
const TEXTO: OverlayTexto = { id: 'txt-mio', texto: 'De la persona', desde: 0, hasta: 1 }

test('el agente añade un texto con un cambio de la persona sin guardar: quedan los dos', opciones, async () => {
  const proyecto = proyectoDeClips('carrera')
  const editor = await new Ventana(proyecto).abrir()
  editor.cambiar({ textos: [TEXTO] })
  await agente(proyecto, { tipo: 'addText', texto: 'Del agente', desde: 0, hasta: 1 })
  await editor.guardar()
  assert.deepEqual(textosDe(guardado(proyecto).textos), ['De la persona', 'Del agente'])
  assert.deepEqual(textosDe(editor.edicion.textos), ['De la persona', 'Del agente'], 'y se ven los dos')
  assert.deepEqual(editor.choques, [])
  assert.deepEqual(editor.peticiones, ['leer', 'guardar 409', 'leer', 'guardar 200'], 'sin vueltas de más')
})

test('un 409 no escribe nada: ni la edición, ni las capas del estilo, ni la voz', opciones, async () => {
  const proyecto = proyectoDeClips('nada')
  mkdirSync(join(proyecto, 'voces'))
  writeFileSync(join(proyecto, 'voces', 'personajes.json'), JSON.stringify({ ana: 'es-MX-DaliaNeural' }))
  writeFileSync(join(proyecto, 'voces', 'esc-01.json'), JSON.stringify([{ quien: 'ana', texto: 'Hola' }]))
  const editor = await new Ventana(proyecto).abrir()
  assert.ok(editor.edicion.voces, 'el proyecto tiene voz')
  await agente(proyecto, { tipo: 'addText', texto: 'Del agente', desde: 0, hasta: 1 })
  const archivos = ['recortes.json', join('voces', 'esc-01.json')].map((f) => join(proyecto, f))
  const antes = archivos.map((f) => readFileSync(f, 'utf8'))
  const { huella } = editor
  const r = await pedir('/api/recortes', { proyecto, huella, recortes: { version: 2, clips: {}, textos: [] } })
  assert.equal(r.status, 409)
  assert.ok(r.data.huella && r.data.huella !== huella, 'dice cuál es la de ahora')
  const voces = { ...editor.edicion.voces, escenas: { 'esc-01': [{ quien: 'ana', texto: 'Adiós' }] } }
  assert.equal((await pedir('/api/recortes/voz', { proyecto, huella, voces })).status, 409)
  assert.deepEqual(
    archivos.map((f) => readFileSync(f, 'utf8')),
    antes
  )
})

test('la voz: el agente cambia una línea y la persona otra, y quedan las dos', opciones, async () => {
  const proyecto = proyectoDeClips('voz')
  mkdirSync(join(proyecto, 'voces'))
  writeFileSync(join(proyecto, 'voces', 'personajes.json'), JSON.stringify({ ana: 'es-MX-DaliaNeural' }))
  const lineas = [
    { quien: 'ana', texto: 'Uno' },
    { quien: 'ana', texto: 'Dos' }
  ]
  writeFileSync(join(proyecto, 'voces', 'esc-01.json'), JSON.stringify(lineas))
  const editor = await new Ventana(proyecto).abrir()
  const personajes = editor.edicion.voces?.personajes ?? {}
  editor.cambiar({ voces: { personajes, escenas: { 'esc-01': [{ quien: 'ana', texto: 'Uno mío' }, lineas[1]] } } })
  await agente(proyecto, { tipo: 'setVoiceLine', clip: 'esc-01', indice: 1, texto: 'Dos suyo' })
  await editor.guardar()
  assert.deepEqual(
    JSON.parse(readFileSync(join(proyecto, 'voces', 'esc-01.json'), 'utf8')).map((l: { texto: string }) => l.texto),
    ['Uno mío', 'Dos suyo']
  )
  assert.deepEqual(editor.choques, [])
})

test(
  'el mismo clip cambiado por los dos: vale lo de la persona y se dice; lo demás del agente se queda',
  opciones,
  async () => {
    const proyecto = proyectoDeClips('mismo')
    const editor = await new Ventana(proyecto).abrir()
    const { ajustes } = editor.edicion
    editor.cambiar({ ajustes: { ...ajustes, 'esc-01': { ...ajustes['esc-01'], volumen: 0.5 } } })
    await agente(
      proyecto,
      { tipo: 'setVolume', clipId: 'esc-01', volumen: 0.2 },
      { tipo: 'setVolume', clipId: 'esc-02', volumen: 0.3 }
    )
    await editor.guardar()
    const { clips } = guardado(proyecto)
    assert.deepEqual([clips['esc-01'].volumen, clips['esc-02'].volumen], [0.5, 0.3])
    assert.deepEqual(editor.choques, ['el clip «esc-01»'])
  }
)

test('dos ventanas del mismo proyecto: ninguna borra lo de la otra', opciones, async () => {
  const proyecto = proyectoDeClips('ventanas')
  const [una, otra] = await Promise.all([new Ventana(proyecto).abrir(), new Ventana(proyecto).abrir()])
  una.cambiar({ textos: [TEXTO] })
  otra.cambiar({ textos: [{ ...TEXTO, id: 'txt-otra', texto: 'De la otra' }], formato: 'cuadrado' })
  await Promise.all([una.guardar(), otra.guardar()])
  const doc = guardado(proyecto)
  assert.deepEqual(textosDe(doc.textos), ['De la otra', 'De la persona'])
  assert.equal(doc.formato, 'cuadrado')
})

test('un Editor solo: guarda con una petición, y lo que el servidor redondea no parece de otro', opciones, async () => {
  const proyecto = proyectoDeClips('solo')
  const editor = await new Ventana(proyecto).abrir()
  const { ajustes } = editor.edicion
  const crudo = { ...ajustes['esc-01'], desde: 0.123456, hasta: 1.7654321, volumen: 0.33333, fadeIn: 0.111111 }
  const color = { brillo: 0.123456, contraste: 1, saturacion: 1 }
  editor.cambiar({
    ajustes: { ...ajustes, 'esc-01': { ...crudo, color } },
    orden: ['esc-02', 'esc-01'],
    textos: [{ ...TEXTO, desde: 0.123456, x: 0.3333333, y: 0.7777777, escala: 1.23456 }],
    subtitulos: [{ id: 's1', texto: 'hola a todos', inicio: 0.123456, fin: 1.2345678 }],
    subEstilo: { plantilla: 'halo', tamano: 71 }
  })
  avisos.length = 0
  await editor.guardar()
  assert.deepEqual(avisos, [{ type: 'recortes', proyecto, evento: 'timeline', huella: editor.huella }])
  await editor.guardar()
  assert.deepEqual(editor.peticiones, ['leer', 'guardar 200', 'guardar 200'])
  // Lo cambia todo otra vez con algo del agente en medio: nada de lo suyo choca con lo que ella misma guardó.
  await agente(proyecto, { tipo: 'addText', texto: 'Del agente', desde: 0, hasta: 1 })
  editor.cambiar({
    ajustes: { ...editor.edicion.ajustes, 'esc-01': { ...crudo, color, volumen: 0.9 } },
    orden: ['esc-01', 'esc-02'],
    textos: [{ ...editor.edicion.textos![0], texto: 'Otro' }],
    subtitulos: [{ ...editor.edicion.subtitulos![0], texto: 'adiós a todos' }],
    subEstilo: { plantilla: 'placa', tamano: 71 }
  })
  await editor.guardar()
  assert.deepEqual(editor.choques, [])
  assert.deepEqual(textosDe(guardado(proyecto).textos), ['Del agente', 'Otro'])
})

test('sin huella (una página de antes, un script) se guarda como siempre', opciones, async () => {
  const proyecto = proyectoDeClips('sin-huella')
  await agente(proyecto, { tipo: 'addText', texto: 'Del agente', desde: 0, hasta: 1 })
  const r = await pedir('/api/recortes', { proyecto, recortes: { version: 2, clips: {}, textos: [TEXTO] } })
  assert.equal(r.status, 200)
  assert.deepEqual(textosDe(guardado(proyecto).textos), ['De la persona'])
})

test('lo que se cambia a mano en la carpeta también cuenta', opciones, async () => {
  const proyecto = proyectoDeClips('a-mano')
  const editor = await new Ventana(proyecto).abrir()
  const suyo = { version: 2, clips: {}, textos: [{ ...TEXTO, id: 'txt-1', texto: 'A mano' }] }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify(suyo))
  editor.cambiar({ formato: 'cuadrado' })
  await editor.guardar()
  const doc = guardado(proyecto)
  assert.deepEqual([textosDe(doc.textos), doc.formato], [['A mano'], 'cuadrado'])
})

test('el agente mide un video mientras la persona guarda: su acción no borra ese guardado', opciones, async () => {
  const proyecto = proyectoDeClips('medir')
  mkdirSync(join(proyecto, 'videos'))
  const videos = Array.from({ length: 6 }, (_, i) => `videos/v${i}.mp4`)
  for (const v of videos) cpSync(mp4, join(proyecto, v))
  const editor = await new Ventana(proyecto).abrir()
  editor.cambiar({ textos: [TEXTO] })
  let listo = false
  const accion = agente(proyecto, ...videos.map((ruta) => ({ tipo: 'addMedia', medio: 'video', ruta }))).then(() => {
    listo = true
  })
  await new Promise((r) => setTimeout(r, 40))
  await editor.guardar()
  assert.equal(listo, false, 'se guardó mientras el agente medía')
  await accion
  const doc = guardado(proyecto)
  assert.deepEqual(textosDe(doc.textos), ['De la persona'])
  assert.equal(doc.fuentes.length, 6)
})

test('una capa del estilo que cambió mientras tanto no vuelve a su versión vieja', opciones, async () => {
  const proyecto = join(trabajo, 'video-explicativo', 'capas')
  mkdirSync(join(proyecto, 'out'), { recursive: true })
  mkdirSync(join(proyecto, 'src'), { recursive: true })
  cpSync(mp4, join(proyecto, 'out', 'video-explicativo-capas.mp4'))
  const declarar = (html: string) => {
    const clips = [{ id: 'titulo', f0: 0, f1: 30, html, pieza: 'texto', editable: true }]
    writeFileSync(join(proyecto, 'src', 'edicion.json'), JSON.stringify({ fps: 30, duracion: 2, clips }))
  }
  declarar('<p>Antes</p>')
  const editor = await new Ventana(proyecto).abrir()
  assert.equal(editor.edicion.textos?.find((t) => t.id === 'titulo')?.texto, 'Antes')
  declarar('<p>Ahora</p>')
  editor.cambiar({ formato: 'cuadrado' })
  await editor.guardar()
  assert.equal(editor.edicion.textos?.find((t) => t.id === 'titulo')?.texto, 'Ahora')
  assert.equal(existsSync(join(proyecto, 'public', 'edicion.json')), false, 'nadie cambió la capa')
})

test('con varios videos en la carpeta, la marca es de cada uno', opciones, async () => {
  const proyecto = join(trabajo, 'video-explicativo', 'varios')
  mkdirSync(join(proyecto, 'out'), { recursive: true })
  for (const v of ['uno', 'dos']) cpSync(mp4, join(proyecto, 'out', `${v}.mp4`))
  const de = async (video: string) =>
    (await pedir<Leido>(`/api/recortes?proyecto=${encodeURIComponent(proyecto)}&video=${video}`)).data.huella
  const [uno, dos] = [await de('uno'), await de('dos')]
  const accion = { tipo: 'addText', texto: 'Del agente', desde: 0, hasta: 1 }
  assert.equal((await pedir('/api/recortes/acciones', { proyecto, video: 'uno', accion })).status, 200)
  const guardar = async (video: string, huella: string) =>
    (await pedir('/api/recortes', { proyecto, video, huella, recortes: { version: 2, clips: {}, textos: [TEXTO] } }))
      .status
  assert.deepEqual([await guardar('uno', uno), await guardar('dos', dos)], [409, 200])
})
