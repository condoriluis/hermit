/**
 * El proyecto fijo con que se mide el Editor (Spec 14), la API que lo atiende y el recorrido de peticiones que hace al
 * abrirse y al recortar. Lo usan `npm run medir-editor` (la API en otro proceso) y `server/recortes-servidor.test.ts`
 * (en el mismo). Los clips se hacen al momento con FFmpeg (`testsrc2` y `sine`): no se sube ningún video al repo.
 *
 * La API es la de `server/recortes.ts`, la misma que monta `server/index.ts`, con la card de la frutinovela apuntando al
 * proyecto de medida. No se levanta `server/index.ts` entero: usa el `data/` de la copia (hilos, cuentas, agentes que
 * retomar) y medir no debe tocar nada de eso.
 */
import childProcess, { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { monitorEventLoopDelay, PerformanceObserver, performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { mensaje } from '../shared/errores.ts'
import { json } from '../server/http.ts'
import { recortes } from '../server/recortes.ts'
import type { Sessions } from '../server/sessions.ts'
import { readCards } from '../server/skills.ts'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')

const execFileP = promisify(execFile)

/** Clips del proyecto de medida. */
export const CLIPS = 20
/** La card cuyo `cwd` (`<trabajo>/frutinovela`) contiene el proyecto: es de clips y produce video. */
export const CARD = 'frutinovela'

/**
 * Lo que se detuvo el hilo del servidor, en ms: en tiempo de reloj (`p50`, `p99`, `max`) y lo más que trabajó sin
 * soltarse, en CPU del hilo (`cpu`; sin `process.threadCpuUsage`, el `max`). La CPU de lanzar programas no está en
 * `cpu` si el lazo la descuenta: va aparte, en `lanzar` (lo más que gastó en eso sin soltarse).
 */
export type Bloqueo = { p50: number; p99: number; max: number; cpu: number; lanzar: number; pico?: Pico }
/**
 * Lo que pasó en el rato de más CPU, para saber de qué era: cuánto duró en el reloj, su CPU en el código (`usuario`) y
 * en el sistema, las vueltas del hilo y los avisos de disco, red y programas que atendió (muchos en una vuelta: trabajos
 * cortos juntados, no uno largo), y los ms de reloj que se llevó la recolección de basura.
 */
export type Pico = {
  reloj: number
  usuario: number
  sistema: number
  vueltas: number
  avisos: number
  basura: number
}
/** Cómo pedirle al servidor lo que se detuvo: desde la última vez (`paso`) y desde que empezó la medida (`total`). */
export type Lazo = { paso: () => Promise<Bloqueo> | Bloqueo; total: () => Promise<Bloqueo> | Bloqueo }
export type Paso = { nombre: string; ms: number; bloqueo: number; cpu?: number; lanzar?: number; pico?: Pico }

const nombre = (i: number) => `esc-${String(i + 1).padStart(2, '0')}`

/**
 * Los clips como los de una frutinovela: verticales de 720×1280 a 30 cuadros, con audio, en H.264 con un cuadro clave
 * cada 250 (como `unir.py`), de 5 a 8 s. Más `audio/musica.wav` para la onda. Devuelve la carpeta del proyecto.
 */
export async function hacerProyecto(trabajo: string, clips = CLIPS): Promise<string> {
  const proyecto = join(trabajo, CARD, 'medir-editor')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  const ffmpeg = (args: string[]) =>
    execFileP('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { windowsHide: true })
  const trabajos = Array.from({ length: clips }, (_, i) => () => {
    const s = 5 + (i % 4)
    return ffmpeg([
      ...['-f', 'lavfi', '-i', `testsrc2=size=720x1280:rate=30:duration=${s}`],
      ...['-f', 'lavfi', '-i', `sine=frequency=${220 + i * 20}:duration=${s}`],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '250', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
      join(proyecto, 'clips', `${nombre(i)}.mp4`)
    ])
  })
  trabajos.push(() =>
    ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=30', join(proyecto, 'audio', 'musica.wav')])
  )
  // De varios en varios, sin pasar de los núcleos que hay.
  const libres = Math.max(1, availableParallelism())
  await Promise.all(
    Array.from({ length: libres }, async () => {
      for (let t = trabajos.shift(); t; t = trabajos.shift()) await t()
    })
  )
  return proyecto
}

/**
 * La API del Editor sobre `trabajo` (donde `hacerProyecto` dejó el proyecto), en un puerto libre de esta computadora.
 * Sin hilos ni agentes: el proyecto se pide por `?proyecto=`, como un video abierto desde su galería. `scripts` es la
 * carpeta de la app de donde salen las skills que corre (`unir.py`): la de esta copia, salvo en un test. `antes` corre
 * al llegar cada petición, dentro de su ruta: con él un test mete un cálculo que detiene el hilo.
 */
export async function servirEditor(
  trabajo: string,
  scripts = APP,
  antes?: (ruta: string) => void
): Promise<{ base: string; cerrar: () => Promise<void> }> {
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === CARD)
  if (!card) throw new Error(`cards.json no tiene la card ${CARD}`)
  const cards = [{ ...card, cwd: join(trabajo, CARD) }]
  const { api } = recortes(
    scripts,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
  )
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      antes?.(url.pathname)
      if (!(await api(req, res, url))) json(res, 404, { error: 'No existe' })
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: mensaje(e) })
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const { port } = servidor.address() as AddressInfo
  return {
    base: `http://127.0.0.1:${port}`,
    cerrar: () =>
      new Promise((listo) => {
        servidor.close(() => listo())
        servidor.closeAllConnections()
      })
  }
}

/** La CPU que ha gastado este hilo, en ms; `undefined` en un Node sin `process.threadCpuUsage`. */
function cpuDelHilo(): number | undefined {
  if (typeof process.threadCpuUsage !== 'function') return undefined
  const { user, system } = process.threadCpuUsage()
  return (user + system) / 1000
}

/** Trabaja `ms` de CPU de este hilo sin soltarlo: lo que hace una ruta con un cálculo largo. */
export function trabajarSinSoltar(ms: number) {
  const ahora = () => cpuDelHilo() ?? performance.now()
  for (const desde = ahora(); ahora() - desde < ms; );
}

/**
 * Un `Lazo` para medir el hilo de este mismo proceso. `descontar` da la CPU del hilo que no cuenta como trabajo propio
 * (la de lanzar programas, de `vigilarProgramas`), en ms acumulados.
 */
export function crearLazo(descontar: () => number = () => 0): Lazo {
  const total = monitorEventLoopDelay({ resolution: 5 })
  const paso = monitorEventLoopDelay({ resolution: 5 })
  total.enable()
  paso.enable()
  // Lo mismo en CPU del hilo: la que gastó entre dos vueltas de un reloj de 5 ms. Con la máquina ocupada, el sistema
  // le quita el núcleo al hilo y el reloj llega tarde aunque el código no haga nada; la CPU que gastó casi nunca crece
  // (en una máquina virtual sí, a ratos: `cpuSostenida`).
  type Medida = { cpu: number; lanzar: number; pico?: Pico & { desde: number; hasta: number } }
  const cero: Medida = { cpu: 0, lanzar: 0 }
  let enPaso = { ...cero }
  const enTotal = { ...cero }
  let antes = cpuDelHilo()
  let lanzadoAntes = descontar()
  const foto = () => {
    const { loopCount, events } = performance.nodeTiming.uvMetricsInfo
    return { t: performance.now(), usuario: process.threadCpuUsage().user / 1000, vueltas: loopCount, avisos: events }
  }
  let fotoAntes = antes === undefined ? undefined : foto()
  // Las pausas de la basura llegan al observador después de ocurrir: se cruzan con el pico al leerlo.
  const basura: { desde: number; ms: number }[] = []
  const anotar = (l: { startTime: number; duration: number }[]) => {
    for (const g of l) basura.push({ desde: g.startTime, ms: g.duration })
  }
  const observador = new PerformanceObserver((l) => anotar(l.getEntries()))
  observador.observe({ entryTypes: ['gc'] })
  const reloj =
    antes === undefined
      ? undefined
      : setInterval(() => {
          const ahora = cpuDelHilo() ?? 0
          const lanzado = descontar()
          const lanzar = lanzado - lanzadoAntes
          const cpu = ahora - (antes ?? 0) - lanzar
          const f = foto()
          const a = fotoAntes ?? f
          antes = ahora
          lanzadoAntes = lanzado
          fotoAntes = f
          for (const m of [enPaso, enTotal]) {
            m.lanzar = Math.max(m.lanzar, lanzar)
            if (cpu <= m.cpu) continue
            m.cpu = cpu
            const usuario = f.usuario - a.usuario
            m.pico = {
              desde: a.t,
              hasta: f.t,
              reloj: f.t - a.t,
              usuario,
              sistema: cpu + lanzar - usuario,
              vueltas: f.vueltas - a.vueltas,
              avisos: f.avisos - a.avisos,
              basura: 0
            }
          }
        }, 5)
  reloj?.unref()
  const picoDe = (m: Medida): Pico | undefined => {
    if (!m.pico) return undefined
    anotar(observador.takeRecords())
    const { desde, hasta, ...pico } = m.pico
    for (const g of basura) if (g.desde >= desde && g.desde < hasta) pico.basura += g.ms
    return pico
  }
  const leer = (h: ReturnType<typeof monitorEventLoopDelay>, m: Medida): Bloqueo => ({
    p50: h.percentile(50) / 1e6,
    p99: h.percentile(99) / 1e6,
    max: h.max / 1e6,
    cpu: reloj ? m.cpu : h.max / 1e6,
    lanzar: m.lanzar,
    pico: picoDe(m)
  })
  return {
    paso: () => {
      const r = leer(paso, enPaso)
      paso.reset()
      enPaso = { ...cero }
      return r
    },
    total: () => leer(total, enTotal)
  }
}

/**
 * Los programas que se lanzan en este proceso mientras se vigila: los síncronos (`spawnSync` y los suyos), que detienen
 * el hilo lo que dure el programa, y los más que se lanzaron en una misma vuelta del hilo, sin soltarlo entre uno y otro.
 * Lanzar uno, aunque sea asíncrono, detiene al que lo lanza hasta que el programa arranca: en Linux, 20 de golpe lo
 * detenían 280–320 ms, más en Windows (`docs/agents/rendimiento.md`). Es tiempo de espera, no de CPU, y crece con la
 * máquina ocupada: por eso se cuenta en vez de medirse. Lanzarlo también gasta CPU del hilo, y cuánto cambia mucho de
 * un sistema a otro: `cpu()` da la que se fue en eso, para que `crearLazo` no la cuente dos veces. `soltar()` deja todo
 * como estaba.
 */
export function vigilarProgramas(): {
  sincronos: string[]
  porVuelta: () => number
  cpu: () => number
  soltar: () => void
} {
  const sincronos: string[] = []
  const originales = new Map<string, unknown>()
  for (const f of ['spawnSync', 'execFileSync', 'execSync'] as const) {
    const original = childProcess[f] as (...a: unknown[]) => unknown
    originales.set(f, original)
    Object.assign(childProcess, {
      [f]: (...a: unknown[]) => {
        sincronos.push(`${f} ${String(a[0])}`)
        return original(...a)
      }
    })
  }
  syncBuiltinESMExports()
  // `spawn`, `execFile` y `exec` pasan todos por aquí, en los tres sistemas (no está en los tipos de Node). La vuelta
  // acaba en el siguiente `setImmediate`.
  const proto = childProcess.ChildProcess.prototype as unknown as { spawn: (...a: unknown[]) => unknown }
  const lanzar = proto.spawn
  let enVuelta = 0
  let max = 0
  let cpu = 0
  proto.spawn = function (this: unknown, ...a: unknown[]) {
    if (!enVuelta)
      setImmediate(() => {
        enVuelta = 0
      })
    max = Math.max(max, ++enVuelta)
    const antes = cpuDelHilo() ?? 0
    try {
      return lanzar.apply(this, a)
    } finally {
      cpu += (cpuDelHilo() ?? 0) - antes
    }
  }
  return {
    sincronos,
    porVuelta: () => max,
    cpu: () => cpu,
    soltar: () => {
      Object.assign(childProcess, Object.fromEntries(originales))
      syncBuiltinESMExports()
      proto.spawn = lanzar
    }
  }
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))
const mediana = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]

/**
 * Lo que pide el Editor al abrir el proyecto y al recortar un clip, en orden, con el tiempo de cada paso y lo que más se
 * detuvo el servidor mientras. Falla si una respuesta no es la esperada: medir un error no sirve.
 */
export async function recorrer(base: string, proyecto: string, lazo: Lazo): Promise<{ pasos: Paso[]; total: Bloqueo }> {
  const q = `proyecto=${encodeURIComponent(proyecto)}`
  const pasos: Paso[] = []
  const pedir = async (ruta: string, init?: RequestInit) => {
    const r = await fetch(`${base}${ruta}`, init)
    const cuerpo = Buffer.from(await r.arrayBuffer())
    if (!r.ok) throw new Error(`${ruta}: ${r.status} ${cuerpo.toString('utf8').slice(0, 200)}`)
    return { tipo: r.headers.get('content-type') ?? '', cuerpo }
  }
  const json = async (ruta: string, init?: RequestInit) => JSON.parse((await pedir(ruta, init)).cuerpo.toString('utf8'))
  // Lo que hace la línea de tiempo (`web/src/TiraClip.tsx`): pide el índice de las fuentes, que pone en la cola las
  // hojas que faltan, y baja cada hoja cuando está. Aquí se vuelve a preguntar cada 100 ms, no cada 600 como la web,
  // para medir cuándo está lista cada hoja y no cuándo se pregunta.
  type Indice = { v: string; listas: number[]; pendientes: number }
  const hoja = async (v: string, i: number) => {
    const { tipo, cuerpo } = await pedir(`/api/recortes/tiras/hoja?${q}&v=${v}&hoja=${i}`)
    if (tipo !== 'image/jpeg' || cuerpo.subarray(0, 2).toString('hex') !== 'ffd8')
      throw new Error(`La hoja ${i} de ${v} no es una imagen (${tipo})`)
  }
  const tiras = async (alVer: (clip: string) => void) => {
    const bajadas = new Set<string>()
    for (;;) {
      const { fuentes } = (await json(`/api/recortes/tiras?${q}`)) as { fuentes: Record<string, Indice> }
      if (Object.keys(fuentes).length !== CLIPS)
        throw new Error(`El índice trae ${Object.keys(fuentes).length} fuentes`)
      const nuevas = Object.entries(fuentes).flatMap(([clip, f]) =>
        f.listas.filter((i) => !bajadas.has(`${f.v}/${i}`)).map((i) => ({ clip, v: f.v, i }))
      )
      await Promise.all(
        nuevas.map(async ({ clip, v, i }) => {
          bajadas.add(`${v}/${i}`)
          await hoja(v, i)
          alVer(clip)
        })
      )
      if (Object.values(fuentes).every((f) => !f.pendientes)) {
        if (Object.values(fuentes).some((f) => !f.listas.length)) throw new Error('Una fuente se quedó sin tira')
        return
      }
      await dormir(100)
    }
  }
  const medir = async (nombre: string, hacer: () => Promise<unknown>) => {
    await lazo.paso()
    const t0 = performance.now()
    const r = await hacer()
    const ms = typeof r === 'number' ? r : performance.now() - t0
    const b = await lazo.paso()
    pasos.push({ nombre, ms, bloqueo: b.max, cpu: b.cpu, lanzar: b.lanzar, pico: b.pico })
  }
  await lazo.paso()

  await medir('GET /api/recortes, en frío', async () => {
    const d = await json(`/api/recortes?${q}`)
    if (d.clips?.length !== CLIPS) throw new Error(`El proyecto trae ${d.clips?.length} clips, no ${CLIPS}`)
  })
  const nombres = Array.from({ length: CLIPS }, (_, i) => nombre(i))
  let primera = 0
  await medir('Las 20 tiras a la vez (en frío)', async () => {
    const t0 = performance.now()
    await tiras(() => {
      primera ||= performance.now() - t0
    })
  })
  pasos.push({ nombre: 'La primera de esas tiras', ms: primera, bloqueo: Number.NaN })
  await medir('GET /api/recortes, de nuevo (mediana de 10)', async () => {
    const ms: number[] = []
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now()
      await json(`/api/recortes?${q}`)
      ms.push(performance.now() - t0)
    }
    return mediana(ms)
  })
  await medir('Audios y onda', async () => {
    await Promise.all([json(`/api/recortes/audios?${q}`), json(`/api/recortes/onda?${q}&src=audio/musica.wav`)])
  })
  let tiraNueva = 0
  await medir('Recortar un clip y pedir su tira', async () => {
    const recortes = { version: 2, clips: { [nombres[0]]: { desde: 1 } } }
    await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
    // La web ya tiene la hoja (caché `immutable`): solo vuelve a pedir el índice. Aquí también la hoja, sin caché.
    const t0 = performance.now()
    const { fuentes } = (await json(`/api/recortes/tiras?${q}`)) as { fuentes: Record<string, Indice> }
    const f = fuentes[nombres[0]]
    if (!f?.listas.includes(0) || f.pendientes) throw new Error('Recortar no debe rehacer la tira')
    await hoja(f.v, 0)
    tiraNueva = performance.now() - t0
  })
  pasos.push({ nombre: 'La tira tras recortar', ms: tiraNueva, bloqueo: Number.NaN })
  return { pasos, total: await lazo.total() }
}

/**
 * La CPU sin soltarse de cada paso en varias pasadas iguales, y su mediana. Lo que trabaja una ruta se repite en todas
 * las pasadas, así que sube la mediana; un pico suelto sale en una y no la mueve (sí se ve en `veces`).
 */
export function cpuSostenida(pasadas: Paso[][]): { nombre: string; veces: number[]; mediana: number }[] {
  return pasadas[0].flatMap(({ nombre, cpu }, i) => {
    if (cpu === undefined) return []
    const veces = pasadas.map((p) => p[i].cpu ?? Number.NaN)
    return [{ nombre, veces, mediana: mediana(veces) }]
  })
}

/** La tabla en Markdown, para pegarla en el PR. */
export function tabla({ pasos, total }: { pasos: Paso[]; total: Bloqueo }): string {
  const ms = (n: number) => (Number.isNaN(n) ? '—' : `${Math.round(n)} ms`)
  return [
    '| Paso | Tiempo | Bloqueo máx. |',
    '| --- | ---: | ---: |',
    ...pasos.map((p) => `| ${p.nombre} | ${ms(p.ms)} | ${ms(p.bloqueo)} |`),
    `| **Bloqueo del servidor (p50 / p99 / máx.)** | | **${ms(total.p50)} / ${ms(total.p99)} / ${ms(total.max)}** |`
  ].join('\n')
}
