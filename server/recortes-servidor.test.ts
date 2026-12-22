import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import {
  CLIPS,
  crearLazo,
  hacerProyecto,
  recorrer,
  servirEditor,
  vigilarProgramas
} from '../scripts/editor-de-prueba.ts'
import { ajusteBase } from '../shared/recortes.ts'

/*
 * La API del Editor (`server/recortes.ts`) sobre el proyecto de `npm run medir-editor`: lo que contesta cada ruta,
 * comparado con lo que dice ffprobe del disco, y que atenderlo no detenga el servidor (Spec 14, fase A). Sin FFmpeg,
 * se salta.
 */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-editor-'))
  proyecto = await hacerProyecto(join(carpeta, 'trabajo'))
  editor = await servirEditor(join(carpeta, 'trabajo'))
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function base(): string {
  if (!editor) throw new Error('La API del Editor no arrancó')
  return editor.base
}
const q = () => `proyecto=${encodeURIComponent(proyecto)}`
async function pedir(ruta: string, init?: RequestInit) {
  const r = await fetch(`${base()}${ruta}`, init)
  return { status: r.status, tipo: r.headers.get('content-type'), cuerpo: Buffer.from(await r.arrayBuffer()) }
}
const json = async (ruta: string, init?: RequestInit) => JSON.parse((await pedir(ruta, init)).cuerpo.toString('utf8'))

/**
 * Lo que ffprobe dice del archivo, como lo preguntaba `recortes.ts` antes de Spec 14. Sin detener el hilo, que es
 * también el del servidor: con la máquina ocupada, unos segundos detenido y el servidor cerraba la conexión que el
 * `fetch` siguiente iba a reusar (ECONNRESET).
 */
const ffprobe = (ruta: string, args: string[]) =>
  new Promise<string>((listo) =>
    execFile('ffprobe', ['-v', 'error', ...args, ruta], (_e, stdout) => listo(stdout ?? ''))
  )
const duracionDelVideo = async (ruta: string) =>
  (
    await ffprobe(ruta, [
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=duration:format=duration',
      '-of',
      'default=nw=1:nk=1'
    ])
  )
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)[0] ?? 0
const duracion = async (ruta: string) =>
  Math.max(0, Number((await ffprobe(ruta, ['-show_entries', 'format=duration', '-of', 'csv=p=0'])).trim()) || 0)

// Va primero, con todo en frío: lo que el servidor ya midió no cuenta.
//
// Lo que detiene al servidor se cuenta en unidades que no cambian con la máquina: con la CPU ocupada por otros (los
// demás tests de `npm test` corren a la vez), el sistema le quita el núcleo al hilo y el reloj pasaba de 50 ms aunque el
// código estuviera bien. `npm run medir-editor` sigue dando los milisegundos de reloj, en su propio proceso.
test('atender las peticiones del Editor no detiene el servidor más de 50 ms', { skip: !hayFfmpeg }, async (t) => {
  const programas = vigilarProgramas()
  try {
    const { pasos, total } = await recorrer(base(), proyecto, crearLazo(programas.cpu))
    const ms = (n: number | undefined) => `${Math.round(n ?? Number.NaN)} ms`
    const detalle = pasos
      .map((p) =>
        p.cpu === undefined
          ? `${p.nombre}: ${ms(p.ms)}`
          : `${p.nombre}: ${ms(p.ms)}, reloj ${ms(p.bloqueo)}, CPU ${ms(p.cpu)} (lanzando ${ms(p.lanzar)})`
      )
      .join('\n')
    t.diagnostic(
      `sin soltarse: ${ms(total.cpu)} de CPU propia, ${programas.porVuelta()} programas lanzados (${ms(total.lanzar)} de CPU); ${ms(total.max)} de reloj\n${detalle}`
    )
    // Un programa síncrono detiene todo lo que dure el programa.
    const cuales = [...new Set(programas.sincronos)].join(', ')
    assert.equal(programas.sincronos.length, 0, `${programas.sincronos.length} programas síncronos (${cuales})`)
    // Lanzar uno detiene de 10 a 15 ms en Linux: más de 4 seguidos pasan de 50 ms (`fila` de `server/medios.ts`).
    assert.ok(programas.porVuelta() <= 4, `${programas.porVuelta()} programas lanzados sin soltar el servidor`)
    // El trabajo del propio hilo (JSON, lecturas síncronas, cálculos): su CPU no crece con la máquina ocupada. La de
    // lanzar los programas no entra: ya se cuentan arriba, y lo que cuesta cada uno cambia mucho con el sistema.
    assert.ok(total.cpu < 50, `el servidor trabajó ${ms(total.cpu)} de CPU sin soltarse:\n${detalle}`)
  } finally {
    programas.soltar()
    // Lo que guardó el recorrido (un recorte) no entra en las demás pruebas.
    rmSync(join(proyecto, 'recortes.json'), { force: true })
  }
})

test('GET /api/recortes contesta los clips con la duración y la fecha de su archivo', {
  skip: !hayFfmpeg
}, async () => {
  const nombres = readdirSync(join(proyecto, 'clips')).sort()
  assert.equal(nombres.length, CLIPS)
  const clips = await Promise.all(
    nombres.map(async (f) => {
      const ruta = join(proyecto, 'clips', f)
      return {
        nombre: f.replace('.mp4', ''),
        ruta: ruta.replaceAll('\\', '/'),
        duracion: await duracionDelVideo(ruta),
        mtime: Math.round(statSync(ruta).mtimeMs),
        ...ajusteBase()
      }
    })
  )
  const d = await json(`/api/recortes?${q()}`)
  assert.deepEqual(d, {
    proyecto,
    modo: 'clips',
    clips,
    audios: [],
    textos: [],
    subtitulos: [],
    portada: { existe: false, vertical: true },
    estado: { estado: 'listo' }
  })
  // Otra vez, igual: lo que ya se midió se reusa sin cambiar la respuesta.
  assert.deepEqual(await json(`/api/recortes?${q()}`), d)
})

test('guardar un recorte cambia lo que contestan el GET y la línea de tiempo', { skip: !hayFfmpeg }, async () => {
  const recortes = { version: 2, clips: { 'esc-02': { desde: 1, hasta: 4 } }, orden: ['esc-02', 'esc-01'] }
  const g = await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  assert.equal(g.ok, true)
  const d = await json(`/api/recortes?${q()}`)
  const c = d.clips.find((x: { nombre: string }) => x.nombre === 'esc-02')
  assert.equal(c.desde, 1)
  assert.equal(c.hasta, 4)
  assert.equal(d.orden[0], 'esc-02')
  const t = await json(`/api/recortes/timeline?${q()}`)
  assert.equal(t.clips.length, CLIPS)
  assert.equal(t.bloques[0].clip, 'esc-02')
  assert.equal(t.bloques[0].duracion, 3)
  rmSync(join(proyecto, 'recortes.json'), { force: true })
})

// Sin la clave `subtitulos`, el export los saca de la transcripción; con `[]`, va sin ellos (`unir.py`). Guardar desde
// el Editor (que manda la lista aunque esté vacía) o con una acción del agente no la inventa: solo quitar a propósito
// los subtítulos que había deja `[]`.
test('guardar sin tocar los subtítulos no los apaga; quitarlos todos sí', { skip: !hayFfmpeg }, async () => {
  const archivo = join(proyecto, 'recortes.json')
  const enDisco = () => JSON.parse(readFileSync(archivo, 'utf8'))
  const guardarRec = (recortes: object) =>
    json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  const accion = (a: object) =>
    json('/api/recortes/acciones', { method: 'POST', body: JSON.stringify({ proyecto, accion: a }) })
  try {
    // Lo que manda el autoguardado del Editor tras recortar un clip en un proyecto sin subtítulos guardados.
    assert.equal(
      (await guardarRec({ version: 2, clips: { 'esc-01': { desde: 1, hasta: 0 } }, textos: [], subtitulos: [] })).ok,
      true
    )
    assert.equal('subtitulos' in enDisco(), false, 'el Editor guardó `subtitulos: []` sin que nadie los quitara')
    assert.equal((await accion({ tipo: 'trim', clipId: 'esc-02', desde: 1 })).ok, true)
    assert.equal('subtitulos' in enDisco(), false, 'una acción del agente guardó `subtitulos: []`')

    // Con subtítulos guardados, quitarlos todos a propósito sí guarda `[]`, y una acción después lo conserva.
    const sub = { id: 'sub-1', texto: 'hola', inicio: 0, fin: 1 }
    await guardarRec({ version: 2, clips: {}, subtitulos: [sub] })
    assert.equal(enDisco().subtitulos.length, 1)
    await guardarRec({ version: 2, clips: {}, subtitulos: [] })
    assert.deepEqual(enDisco().subtitulos, [])
    assert.equal((await accion({ tipo: 'trim', clipId: 'esc-02', desde: 2 })).ok, true)
    assert.deepEqual(enDisco().subtitulos, [])
  } finally {
    rmSync(archivo, { force: true })
    rmSync(join(proyecto, 'revision', 'acciones.jsonl'), { force: true })
  }
})

// Una escena con voz generada (`voces/esc-NN.json` y su `revision/esc-NN-voz.mp4`, como las deja `voz_tts.py`): el
// GET lo dice en el clip, y separar su audio (aquí, la acción del agente) da esa voz, no el audio del clip.
test('una escena con voz generada: el GET la nombra y separar su audio da esa voz', { skip: !hayFfmpeg }, async () => {
  const voces = join(proyecto, 'voces')
  const revision = join(proyecto, 'revision')
  mkdirSync(voces, { recursive: true })
  mkdirSync(revision, { recursive: true })
  const voz = join(revision, 'esc-03-voz.mp4')
  try {
    writeFileSync(join(voces, 'personajes.json'), JSON.stringify({ Ana: 'voz-1' }))
    writeFileSync(join(voces, 'esc-03.json'), JSON.stringify([{ quien: 'Ana', texto: 'Hola.' }]))
    // Sin el MP4 de la voz todavía (no se ha armado), no hay voz que separar.
    const antes = await json(`/api/recortes?${q()}`)
    assert.equal(antes.clips.find((c: { nombre: string }) => c.nombre === 'esc-03').voz, undefined)
    copyFileSync(join(proyecto, 'clips', 'esc-03.mp4'), voz)
    const d = await json(`/api/recortes?${q()}`)
    assert.deepEqual(
      d.clips.filter((c: { voz?: string }) => c.voz).map((c: { nombre: string; voz: string }) => [c.nombre, c.voz]),
      [['esc-03', 'revision/esc-03-voz.mp4']]
    )
    const r = await json('/api/recortes/acciones', {
      method: 'POST',
      body: JSON.stringify({ proyecto, accion: { tipo: 'detachAudio', clipId: 'esc-03' } })
    })
    assert.equal(r.ok, true)
    const guardado = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    assert.deepEqual(
      guardado.audios.map((a: { src: string; origenClip: string }) => [a.origenClip, a.src]),
      [['esc-03', 'revision/esc-03-voz.mp4']]
    )
  } finally {
    rmSync(voces, { recursive: true, force: true })
    rmSync(voz, { force: true })
    rmSync(join(proyecto, 'recortes.json'), { force: true })
    rmSync(join(revision, 'acciones.jsonl'), { force: true })
  }
})

test('los audios del proyecto y su onda', { skip: !hayFfmpeg }, async () => {
  const musica = join(proyecto, 'audio', 'musica.wav')
  assert.deepEqual(await json(`/api/recortes/audios?${q()}`), {
    audios: [{ nombre: 'musica', src: musica.replaceAll('\\', '/'), duracion: await duracion(musica) }]
  })
  const onda = await json(`/api/recortes/onda?${q()}&src=audio/musica.wav`)
  assert.equal(onda.porSegundo, 50)
  assert.ok(Math.abs(onda.picos.length - 30 * 50) <= 2, `${onda.picos.length} picos`)
})

test('las tiras: un índice por fuente, hojas con caché larga, y recortar no rehace nada', {
  skip: !hayFfmpeg
}, async () => {
  // El recorrido de la primera prueba ya dejó hechos los índices.
  const { fuentes } = await json(`/api/recortes/tiras?${q()}`)
  assert.equal(Object.keys(fuentes).length, CLIPS)
  const ruta = join(proyecto, 'clips', 'esc-03.mp4')
  const f = fuentes['esc-03']
  // 720×1280 a 80 px de alto: 45 px, que FFmpeg deja en 46 (par). Un cuadro cada medio segundo.
  assert.deepEqual(
    { ...f, v: '' },
    {
      v: '',
      cada: 0.5,
      n: Math.ceil((await duracionDelVideo(ruta)) / 0.5),
      porHoja: 60,
      ancho: 46,
      alto: 80,
      listas: [0],
      pendientes: 0
    }
  )
  const hoja = await fetch(`${base()}/api/recortes/tiras/hoja?${q()}&v=${f.v}&hoja=0`)
  assert.equal(hoja.status, 200)
  assert.equal(hoja.headers.get('content-type'), 'image/jpeg')
  assert.match(hoja.headers.get('cache-control') ?? '', /immutable/)
  const jpg = Buffer.from(await hoja.arrayBuffer())
  assert.equal(jpg.subarray(0, 2).toString('hex'), 'ffd8')
  assert.equal((await pedir(`/api/recortes/tiras/hoja?${q()}&v=${f.v}&hoja=1`)).status, 404)
  assert.equal((await pedir(`/api/recortes/tiras/hoja?${q()}&v=../x&hoja=0`)).status, 400)
  // Recortar no cambia el índice: la web ya tiene lo que necesita.
  const recortes = { version: 2, clips: { 'esc-03': { desde: 2, hasta: 4 } } }
  await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  assert.deepEqual((await json(`/api/recortes/tiras?${q()}`)).fuentes['esc-03'], f)
  rmSync(join(proyecto, 'recortes.json'), { force: true })
})

// El panel Medios: un sonido de las skills se copia al proyecto una vez, la copia que nadie usa se borra al abrirlo, y
// lo que no es del panel (los clips, la música del proyecto, lo importado) se queda.
test('el panel Medios: catálogo, copia única, limpieza al abrir e importar crudo', { skip: !hayFfmpeg }, async () => {
  const audio = join(proyecto, 'audio')
  const antes = readdirSync(audio).sort()
  try {
    const { sonidos } = await json('/api/recortes/sonidos')
    assert.equal(sonidos.length, 54)
    assert.ok(
      sonidos.every((s: object) => !('ruta' in s)),
      'el catálogo no expone rutas del disco'
    )
    const sonido = await pedir(`/api/recortes/sonido?id=${sonidos[0].id}`)
    assert.equal(sonido.status, 200)
    assert.equal(sonido.cuerpo.subarray(0, 4).toString('ascii'), 'RIFF')
    assert.equal((await pedir('/api/recortes/sonido?id=nada')).status, 404)

    // Añadir dos veces el mismo sonido: una copia.
    const medio = () =>
      json('/api/recortes/medio', {
        method: 'POST',
        body: JSON.stringify({ proyecto, origen: 'sonido', id: sonidos[0].id })
      })
    const a = await medio()
    const b = await medio()
    assert.equal(a.audio.src, b.audio.src)
    assert.equal(a.audio.nombre, sonidos[0].nombre)
    assert.match(a.audio.src, /^audio\/medio-[0-9a-f]{16}\.wav$/)
    assert.deepEqual(readdirSync(audio).sort(), [...antes, a.audio.src.slice('audio/'.length)].sort())
    const otro = await json('/api/recortes/medio', {
      method: 'POST',
      body: JSON.stringify({ proyecto, origen: 'musica', id: '../../etc/passwd' })
    })
    assert.match(otro.error, /no está/)

    // Importar: el cuerpo crudo, a `audio/` del proyecto; lo que no es audio o pasa del tope no queda.
    const wav = readFileSync(join(audio, 'musica.wav'))
    const imp = await json(`/api/recortes/importar?${q()}&nombre=${encodeURIComponent('Mi voz.wav')}`, {
      method: 'POST',
      body: wav
    })
    assert.equal(imp.ok, true)
    assert.equal(imp.audio.src, 'audio/Mi-voz.wav')
    assert.ok(imp.audio.duracion > 29)
    const falso = await pedir(`/api/recortes/importar?${q()}&nombre=x.mp3`, { method: 'POST', body: 'no es audio' })
    assert.equal(falso.status, 400)
    const grande = await pedir(`/api/recortes/importar?${q()}&nombre=x.wav`, {
      method: 'POST',
      body: wav,
      headers: { 'content-length': String(100_000_001) }
    }).catch(() => ({ status: 400 }))
    assert.equal(grande.status, 400)
    // La ruta vieja en base64 ya no existe.
    const vieja = await pedir('/api/recortes/audio', {
      method: 'POST',
      body: JSON.stringify({ proyecto, nombre: 'a.wav', base64: wav.toString('base64') })
    })
    assert.equal(vieja.status, 404)

    // Al abrir: la copia no la usa ningún audio guardado y se borra; lo importado y la música del proyecto se quedan.
    await json(`/api/recortes?${q()}&abrir=1`)
    assert.deepEqual(readdirSync(audio).sort(), [...antes, 'Mi-voz.wav'].sort())
    assert.equal(readdirSync(join(proyecto, 'clips')).length, CLIPS)
    // Una copia que sí se usa no se borra.
    const c = await medio()
    const recortes = { version: 2, clips: {}, audios: [{ id: 'm1', src: c.audio.src, inicio: 0, fin: 1, en: 0 }] }
    await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
    await json(`/api/recortes?${q()}&abrir=1`)
    assert.ok(readdirSync(audio).includes(c.audio.src.slice('audio/'.length)))
    // Sin `abrir`, una lectura no limpia nada (el Editor abierto puede deshacer el borrado de su audio).
    await json('/api/recortes', {
      method: 'POST',
      body: JSON.stringify({ proyecto, recortes: { version: 2, clips: {} } })
    })
    await json(`/api/recortes?${q()}`)
    assert.ok(readdirSync(audio).includes(c.audio.src.slice('audio/'.length)))
  } finally {
    for (const f of readdirSync(audio)) if (!antes.includes(f)) rmSync(join(audio, f), { force: true })
    rmSync(join(proyecto, 'recortes.json'), { force: true })
  }
})
