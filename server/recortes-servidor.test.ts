import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { SHARE_ENV, Worker } from 'node:worker_threads'
import { type Bloqueo, CLIPS, cpuSostenida, hacerProyecto, type Paso, recorrer } from '../scripts/editor-de-prueba.ts'
import { ajusteBase } from '../shared/recortes.ts'

/*
 * La API del Editor (`server/recortes.ts`) sobre el proyecto de `npm run medir-editor`: lo que contesta cada ruta,
 * comparado con lo que dice ffprobe del disco, y que atenderlo no detenga el servidor (Spec 14, fase A). Sin FFmpeg,
 * se salta.
 *
 * La API corre en su propio hilo (un `Worker`) y el test le pide por HTTP, como la web. En el mismo hilo, la CPU del
 * `fetch` del test (el de Node, en JavaScript, que procesa cada respuesta) contaba como trabajo del servidor: era casi
 * todo lo de las vueltas más pesadas, y en el Mac Intel del CI llegó a 61 ms con las 20 tiras (#118). En la app, quien
 * pide es el navegador, en otro proceso.
 */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEnHilo>> | undefined

/**
 * Lo que corre en el hilo de la API: `servirEditor`, y lo que se detuvo ese hilo cuando el test lo pide. Con un
 * `Estorbo`, una ruta trabaja `ms` de CPU sin soltarse las primeras `veces` que la piden.
 */
const EN_HILO = `const { parentPort, workerData } = require('node:worker_threads')
import(workerData.modulo).then(async ({ servirEditor, crearLazo, vigilarProgramas, trabajarSinSoltar }) => {
  let estorbo
  const editor = await servirEditor(workerData.trabajo, undefined, (ruta) => {
    if (ruta === estorbo?.ruta && estorbo.veces-- > 0) trabajarSinSoltar(estorbo.ms)
  })
  let programas
  let lazo
  parentPort.on('message', async (pide) => {
    if (typeof pide === 'object') {
      estorbo = pide
      parentPort.postMessage(null)
    } else if (pide === 'vigilar') {
      programas = vigilarProgramas()
      lazo = crearLazo(programas.cpu)
      parentPort.postMessage(null)
    } else if (pide === 'paso') parentPort.postMessage(await lazo.paso())
    else if (pide === 'total') parentPort.postMessage(await lazo.total())
    else if (pide === 'soltar') {
      programas.soltar()
      parentPort.postMessage({ sincronos: programas.sincronos, porVuelta: programas.porVuelta() })
    } else if (pide === 'cerrar') parentPort.postMessage(await editor.cerrar())
  })
  parentPort.postMessage(editor.base)
})`

type Estorbo = { ruta: string; veces: number; ms: number }

/** `servirEditor` en otro hilo. `pedir` le pregunta y espera su respuesta, de una en una. */
async function servirEnHilo(trabajo: string) {
  const modulo = pathToFileURL(join(import.meta.dirname, '..', 'scripts', 'editor-de-prueba.ts')).href
  // El entorno de este proceso, no una copia: en Windows la copia de un Worker distingue `Path` de `PATH`, y
  // `aplicarEntorno` (`server/almacenamiento.ts`) dejaba un `PATH` nuevo sin FFmpeg.
  const hilo = new Worker(EN_HILO, { eval: true, env: SHARE_ENV, workerData: { modulo, trabajo } })
  const pedir = <T>(que?: string | Estorbo) =>
    new Promise<T>((listo, fallo) => {
      hilo.once('message', listo).once('error', fallo)
      if (que) hilo.postMessage(que)
    }).finally(() => hilo.removeAllListeners('error'))
  const base = await pedir<string>()
  return {
    base,
    pedir,
    cerrar: async () => {
      await pedir('cerrar')
      await hilo.terminate()
    }
  }
}

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-editor-'))
  proyecto = await hacerProyecto(join(carpeta, 'trabajo'))
  editor = await servirEnHilo(join(carpeta, 'trabajo'))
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
const pedirCon = (ruta: string, init?: RequestInit) => fetch(`${base()}${ruta}`, init)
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

/**
 * Pasa una vez por las rutas del recorrido (`recorrer`) sobre otro proyecto, de un clip, que luego se borra: el hilo
 * compila su código, carga lo que carga la primera vez y lanza su primer programa. Eso lo paga una sola vez la app al
 * abrir el Editor, y en el Mac Intel del CI llegó a 66 ms de CPU de una vez (#279). Lo que el servidor guarda de cada
 * proyecto (duraciones, tiras, lo medido) va por su ruta: el proyecto de la medida sigue en frío.
 */
async function calentar() {
  const otro = join(dirname(proyecto), 'calentar')
  for (const n of ['clips/esc-01.mp4', 'audio/musica.wav']) cpSync(join(proyecto, n), join(otro, n))
  const qo = `proyecto=${encodeURIComponent(otro)}`
  const bien = async (ruta: string, init?: RequestInit) => {
    const r = await pedir(ruta, init)
    assert.equal(r.status, 200, `${ruta}: ${r.cuerpo.toString('utf8').slice(0, 200)}`)
    return r.cuerpo
  }
  try {
    await bien(`/api/recortes?${qo}`)
    for (let i = 0; ; i++) {
      const { fuentes } = JSON.parse((await bien(`/api/recortes/tiras?${qo}`)).toString('utf8'))
      const f = fuentes['esc-01'] as { v: string; listas: number[]; pendientes: number }
      if (!f.pendientes) {
        await bien(`/api/recortes/tiras/hoja?${qo}&v=${f.v}&hoja=${f.listas[0]}`)
        break
      }
      assert.ok(i < 600, 'la tira del proyecto de calentar no termina')
      await new Promise((listo) => setTimeout(listo, 100))
    }
    await bien(`/api/recortes/audios?${qo}`)
    await bien(`/api/recortes/onda?${qo}&src=audio/musica.wav`)
    const recortes = { version: 2, clips: { 'esc-01': { desde: 1 } } }
    await bien('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto: otro, recortes }) })
  } finally {
    rmSync(otro, { recursive: true, force: true })
  }
}

/** Las veces que se recorre el Editor para juzgarlo: siempre todas, salgan como salgan. */
const PASADAS = 11
type Medida = { pasadas: Paso[][]; sincronos: string[]; porVuelta: number }

/** Recorre el Editor una vez por proyecto, vigilando el hilo de la API. */
async function medirPasadas(proyectos: string[]): Promise<Medida> {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const { pedir } = editor
  const pasadas: Paso[][] = []
  await pedir('vigilar')
  try {
    for (const p of proyectos) {
      const { pasos } = await recorrer(base(), p, {
        paso: () => pedir<Bloqueo>('paso'),
        total: () => pedir<Bloqueo>('total')
      })
      pasadas.push(pasos)
    }
  } finally {
    // Lo que guardó el recorrido (un recorte) no entra en las demás pruebas.
    for (const p of proyectos) rmSync(join(p, 'recortes.json'), { force: true })
  }
  return { pasadas, ...(await pedir<{ sincronos: string[]; porVuelta: number }>('soltar')) }
}

const ms = (n = Number.NaN) => `${Math.round(n)} ms`

/** Cada paso con lo que dio en cada pasada, y qué estaba haciendo el hilo en la más larga. */
function contar({ pasadas, porVuelta }: Medida): string {
  const lineas = cpuSostenida(pasadas).map(({ nombre, veces, mediana }) => {
    const pasos = pasadas.map((p) => p.find((x) => x.nombre === nombre))
    const peor = pasos.reduce((a, b) => ((b?.cpu ?? 0) > (a?.cpu ?? 0) ? b : a))
    const reloj = Math.max(...pasos.map((p) => p?.bloqueo ?? 0))
    const lanzar = Math.max(...pasos.map((p) => p?.lanzar ?? 0))
    const p = peor?.pico
    const pico = p
      ? `; la más larga: ${ms(p.usuario)} en el código y ${ms(p.sistema)} en el sistema, en ${ms(p.reloj)} de reloj, ` +
        `${p.vueltas} vueltas, ${p.avisos} avisos y ${ms(p.basura)} de basura`
      : ''
    return (
      `${nombre}: ${pasos.map((x) => ms(x?.ms)).join(', ')}; CPU sin soltarse ${veces.map(ms).join(', ')} ` +
      `(mediana ${ms(mediana)}), reloj ${ms(reloj)}, lanzando ${ms(lanzar)}${pico}`
    )
  })
  return [`${porVuelta} programas lanzados sin soltarse`, ...lineas].join('\n')
}

// Temporal (#395): un cálculo fijo en otro hilo, sin memoria ni disco, medido con el mismo reloj de CPU. Si también da
// picos, el reloj cuenta algo que no es trabajo del hilo.
const CONTROL = `const { parentPort } = require('node:worker_threads')
const cpu = () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000 }
const x = new Float64Array(1024)
const fijo = () => { for (let k = 0; k < 4000; k++) for (let i = 0; i < 1024; i++) x[i] = x[i] * 0.5 + i }
for (let i = 0; i < 100; i++) fijo()
const r = []
const reloj = setInterval(() => { const a = cpu(), t = performance.now(); fijo(); r.push([cpu() - a, performance.now() - t]) }, 20)
parentPort.on('message', () => {
  clearInterval(reloj)
  r.sort((a, b) => a[0] - b[0])
  const q = (p) => r[Math.floor((r.length - 1) * p)][0].toFixed(1)
  parentPort.postMessage('control: ' + r.length + ' veces, CPU p50 ' + q(.5) + ', p90 ' + q(.9) + ', p99 ' + q(.99) + ', las mayores ' +
    r.slice(-8).map((v) => v[0].toFixed(0) + '/' + v[1].toFixed(0)).join(' ') + ' (CPU/reloj)')
})`

/** Falla si atender las peticiones detiene el servidor. */
function juzgar(m: Medida) {
  // Un programa síncrono detiene todo lo que dure el programa.
  const cuales = [...new Set(m.sincronos)].join(', ')
  assert.equal(m.sincronos.length, 0, `${m.sincronos.length} programas síncronos (${cuales})`)
  // Lanzar uno detiene de 10 a 15 ms en Linux: más de 4 seguidos pasan de 50 ms (`fila` de `server/medios.ts`).
  assert.ok(m.porVuelta <= 4, `${m.porVuelta} programas lanzados sin soltar el servidor`)
  // El trabajo del propio hilo (JSON, lecturas síncronas, cálculos). La CPU de lanzar los programas no entra: ya se
  // cuentan arriba, y lo que cuesta cada uno cambia mucho con el sistema.
  for (const { nombre, mediana } of cpuSostenida(m.pasadas))
    assert.ok(mediana < 50, `el servidor trabaja ${ms(mediana)} de CPU sin soltarse en «${nombre}»:\n${contar(m)}`)
}

// Va primero, con los datos en frío: lo que el servidor ya midió de este proyecto no cuenta. El código sí va caliente
// (`calentar`): lo que se mide es lo que cada petición detiene al servidor, no lo que cuesta su primera vez en el hilo.
//
// Lo que detiene al servidor se cuenta en unidades que no cambian con la máquina: con la CPU ocupada por otros (los
// demás tests de `npm test` corren a la vez), el sistema le quita el núcleo al hilo y el reloj pasaba de 50 ms aunque el
// código estuviera bien. `npm run medir-editor` sigue dando los milisegundos de reloj, en su propio proceso. Se mide el
// hilo de la API, no el del test (`servirEnHilo`).
//
// Se juzga la mediana de `PASADAS` recorridos iguales, no el peor momento de uno: el trabajo de una ruta (un cálculo, una
// lectura síncrona) se repite en todos, y un pico suelto sale en uno.
test('atender las peticiones del Editor no detiene el servidor más de 50 ms', { skip: !hayFfmpeg }, async (t) => {
  await calentar()
  // Cada pasada con su copia: otra ruta es otro proyecto para el servidor, sin nada medido.
  const copias = Array.from({ length: PASADAS - 1 }, (_, i) => join(dirname(proyecto), `pasada-${i + 1}`))
  try {
    for (const c of copias) cpSync(proyecto, c, { recursive: true })
    const control = new Worker(CONTROL, { eval: true })
    const m = await medirPasadas([...copias, proyecto])
    const dicho = new Promise<string>((listo) => control.once('message', listo))
    control.postMessage('fin')
    t.diagnostic(await dicho)
    await control.terminate()
    t.diagnostic(contar(m))
    for (const [i, p] of m.pasadas.entries())
      for (const x of p) if ((x.cpu ?? 0) > 12) t.diagnostic(`pico: pasada ${i}, ${x.nombre}: ${JSON.stringify(x)}`)
    juzgar(m)
  } finally {
    for (const c of copias) rmSync(c, { recursive: true, force: true })
  }
})

// Los dos sentidos de la medida, con el mismo recorrido y el mismo juicio. El proyecto ya está medido: es rápido.
test('una ruta que trabaja 80 ms sin soltarse falla; un pico suelto, no', { skip: !hayFfmpeg }, async () => {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const { pedir } = editor
  const veces = Array.from({ length: PASADAS }, () => proyecto)
  const ruta = '/api/recortes/tiras'
  try {
    await pedir({ ruta, ms: 80, veces: 1 })
    const suelto = await medirPasadas(veces)
    const picos = suelto.pasadas.flat().filter((p) => (p.cpu ?? 0) >= 80)
    assert.ok(picos.length >= 1, `el pico no se midió:\n${contar(suelto)}`)
    juzgar(suelto)

    await pedir({ ruta, ms: 80, veces: Number.POSITIVE_INFINITY })
    const lenta = await medirPasadas(veces)
    assert.throws(() => juzgar(lenta), /de CPU sin soltarse en «Las 20 tiras/)
  } finally {
    await pedir({ ruta: '', ms: 0, veces: 0 })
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

test('exportar y cancelar no detienen el servidor con programas síncronos', { skip: !hayFfmpeg }, async () => {
  // Un proyecto en modo post (un video en `out/`: sin Whisper ni capa), junto al de las demás pruebas.
  const post = join(carpeta, 'trabajo', 'frutinovela', 'cancelar-servidor')
  mkdirSync(join(post, 'out'), { recursive: true })
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=6'],
      ...['-f', 'lavfi', '-i', 'sine=d=6', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest'],
      join(post, 'out', 'video.mp4')
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  const qp = `proyecto=${encodeURIComponent(post)}`
  if (!editor) throw new Error('La API del Editor no arrancó')
  // Se vigila el hilo de la API (`servirEnHilo`), no el del test.
  const { pedir: alHilo } = editor
  await alHilo('vigilar')
  let programas: { sincronos: string[] } | undefined
  try {
    const pedir = (ruta: string) => pedirCon(ruta, { method: 'POST', body: JSON.stringify({ proyecto: post }) })
    assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
    let e = await json(`/api/recortes/estado?${qp}`)
    for (let i = 0; i < 600 && e.estado === 'corriendo' && (e.progreso ?? 0) < 30; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = await json(`/api/recortes/estado?${qp}`)
    }
    assert.equal(e.estado, 'corriendo', e.log)
    assert.equal((await pedir('/api/recortes/cancelar')).status, 200)
    for (let i = 0; i < 300 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = await json(`/api/recortes/estado?${qp}`)
    }
    assert.equal(e.estado, 'interrumpido', e.log)
    programas = await alHilo<{ sincronos: string[] }>('soltar')
    const cuales = [...new Set(programas.sincronos)].join(', ')
    assert.equal(programas.sincronos.length, 0, `${programas.sincronos.length} programas síncronos (${cuales})`)
  } finally {
    if (!programas) await alHilo('soltar')
    rmSync(post, { recursive: true, force: true })
  }
})
