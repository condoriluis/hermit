/**
 * Qué cambió en la carpeta de un hilo durante un turno (20.F). Una foto de los archivos al empezar (ruta, tamaño, fecha)
 * y otra al acabar; la diferencia va en el evento `cambios`, detrás de su `turn_end`. Ni el mensaje ni el fin del turno
 * la esperan. Antes ninguna lista que un cambio inventado:
 *
 * - Pasado cualquiera de los topes (`TOPES`), sin la foto del principio (Hermit se reinició a mitad), con la carpeta
 *   cambiada o desaparecida, no hay lista. Tampoco evento si nada cambió.
 * - Lo que no se pudo leer en una de las dos fotos (sin permiso, un disco que falla) no se nombra.
 * - Un archivo chico reescrito con lo mismo no cambió: su contenido se compara. De uno grande solo se sabe que se volvió a
 *   escribir, y va como `cambiado`.
 *
 * Los archivos no dicen quién los tocó. Lo que rehace una máquina ni se mira (`NO_CARPETAS`, `out/` salvo los videos);
 * si a la vez trabajaba otro hilo ahí va `compartida`, y si pudo escribir Hermit, `hermit`: porque lo hacía mientras tanto
 * (`escribiendo`) o porque cambió algo que también guarda el Editor en un instante (`DEL_EDITOR`), aunque fuera el agente.
 * Se marca de más antes que de menos: la página dice «Cambió en la carpeta», no quién.
 *
 * Si empieza otro turno del hilo antes de acabar la segunda foto, no hay lista: podría llevar ya lo del nuevo.
 *
 * Las fotos se hacen en un hilo de Node aparte, que vive lo que tarda: ni miles de archivos ni un disco lento detienen
 * el servidor ni ocupan los hilos de libuv. La foto se guarda como texto, sin leerla aquí.
 */
import { resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import { mensaje } from '../shared/errores.ts'
import type { CambioArchivo, CambiosTurno } from '../shared/types.ts'
import { dentroDe } from './borrar-hilo.ts'

/** `archivos` y `ms`, por foto; `nombrados`, los que van en el evento; `espera`, con el arranque del hilo aparte. */
export const TOPES = { archivos: 5000, ms: 200, nombrados: 50, espera: 1000 }
/** Cada cuánto se mira si Hermit escribe en la carpeta mientras un turno está abierto. */
const MIRAR = 1000
/** Con esto sin contestar (un disco de red caído), no se abren más: cada uno está parado en su lectura. */
const ATASCADOS = 2

/** Dependencias, cachés y lo que Hermit y las skills regeneran (proxies, tiras, hojas de revisión). */
const NO_CARPETAS = ['node_modules', '__pycache__', 'revision', 'cache']
/**
 * Lo que el Editor escribe en el proyecto al tocar algo, y el agente también: el montaje, los textos de la voz, los
 * subtítulos, la portada y los medios que se traen. Dura un instante y `escribiendo` no lo ve.
 */
const DEL_EDITOR =
  /(^|\/)(recortes\.json|public\/edicion\.json|portada\.(png|jpe?g|json)|(voces|subtitulos|portada|audio|videos|imagenes)\/.+)$/i

/**
 * Lo que corre aparte. Recibe la carpeta y, al acabar el turno, la foto del principio; contesta la foto o los cambios, o
 * null. Va como texto, igual que en `registro.ts`: así no hace falta un archivo más en la app compilada.
 */
const CODIGO = String.raw`const { parentPort, workerData } = require('node:worker_threads')
const fs = require('node:fs')
const { dirname, join } = require('node:path')
const { createHash } = require('node:crypto')
const { carpeta, antes, archivos: TOPE, ms, nombrados, no, delEditor } = workerData
const fin = performance.now() + ms
const tarde = () => performance.now() > fin
const CHICO = 64 * 1024
const saltar = new Set(no)
const PASO = /^\.|^~\$|^(thumbs\.db|desktop\.ini)$|\.(tmp|parte|part|crdownload|huella)$/i
/** Lo que está en la nube y no en el disco (OneDrive, iCloud) no se abre: leerlo lo bajaría. */
const enNube = new Set()
const CUADRO = /\d{3,}\.(png|jpe?g|webp)$/i

/** [ruta, tamaño, fecha] de cada archivo, sin seguir ningún enlace, y lo que no se dejó leer. */
function listar() {
  const archivos = []
  const dudosos = []
  const pila = ['']
  while (pila.length) {
    const rel = pila.pop()
    if (tarde()) return null
    let hay
    try {
      hay = fs.readdirSync(join(carpeta, rel), { withFileTypes: true })
    } catch (error) {
      // La carpeta del hilo sin crear aún está vacía, pero solo si la que la contiene está (un disco desconectado, no).
      if (!rel) return error.code === 'ENOENT' && fs.existsSync(dirname(carpeta)) ? { archivos, dudosos, falta: true } : null
      if (error.code !== 'ENOENT') dudosos.push(rel)
      continue
    }
    const enOut = /(^|\/)out$/i.test(rel)
    for (const d of hay) {
      const ruta = rel ? rel + '/' + d.name : d.name
      if (d.isDirectory()) {
        const nombre = d.name.toLowerCase()
        if (!nombre.startsWith('.') && !saltar.has(nombre) && (!enOut || nombre === 'redes')) pila.push(ruta)
      } else if (d.isFile() && !PASO.test(d.name) && !(enOut && CUADRO.test(d.name))) {
        if (archivos.length >= TOPE || tarde()) return null
        try {
          const s = fs.lstatSync(join(carpeta, ruta))
          archivos.push([ruta, s.size, s.mtimeMs])
          if (s.size > 1024 && !s.blocks) enNube.add(ruta)
        } catch (error) {
          if (error.code !== 'ENOENT') dudosos.push(ruta)
        }
      }
    }
  }
  return { archivos, dudosos }
}

/** Lo que identifica el contenido de un archivo chico, si sigue siendo el que se listó. */
function huella([ruta, size, fecha]) {
  if (size > CHICO || enNube.has(ruta)) return
  let fd
  try {
    fd = fs.openSync(join(carpeta, ruta), 'r')
    const texto = fs.readFileSync(fd)
    const s = fs.fstatSync(fd)
    if (s.size === size && s.mtimeMs === fecha) return createHash('sha1').update(texto).digest('base64')
  } catch {
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

function foto() {
  const f = listar()
  if (!f) return null
  // Con el tiempo que quede, los de fecha más nueva primero: son los que se siguen tocando.
  for (const a of [...f.archivos].sort((a, b) => b[2] - a[2])) {
    if (tarde()) break
    const h = huella(a)
    if (h) a.push(h)
  }
  return JSON.stringify(f)
}

function cambios() {
  const a = JSON.parse(antes)
  const d = listar()
  if (!d || (d.falta && !a.falta)) return null
  const dudosos = new Set([...a.dudosos, ...d.dudosos])
  const cierto = (ruta) => {
    if (!dudosos.size) return true
    for (let r = ruta; r; r = r.slice(0, Math.max(0, r.lastIndexOf('/')))) if (dudosos.has(r)) return false
    return true
  }
  const viejos = new Map(a.archivos.map((x) => [x[0], x]))
  const lista = []
  for (const x of d.archivos) {
    const v = viejos.get(x[0])
    viejos.delete(x[0])
    if (!v) lista.push({ ruta: x[0], que: 'creado' })
    else if (v[1] !== x[1]) lista.push({ ruta: x[0], que: 'cambiado' })
    else if (v[2] !== x[2]) {
      if (tarde()) return null
      if (!v[3] || huella(x) !== v[3]) lista.push({ ruta: x[0], que: 'cambiado' })
    }
  }
  for (const ruta of viejos.keys()) lista.push({ ruta, que: 'borrado' })
  const buenos = lista.filter((c) => cierto(c.ruta))
  // Lo más cerca de la raíz primero: si no caben todos, se nombra el documento y no los cuadros de una subcarpeta.
  const hondo = (c) => c.ruta.split('/').length
  buenos.sort((x, y) => hondo(x) - hondo(y) || (x.ruta < y.ruta ? -1 : 1))
  return { lista: buenos.slice(0, nombrados), mas: Math.max(0, buenos.length - nombrados), editor: buenos.some((c) => delEditor.test(c.ruta)) }
}

parentPort.postMessage(antes === undefined ? foto() : cambios())`

type Resultado = { lista: CambioArchivo[]; mas: number; editor: boolean }
interface Encargo<T> {
  sale: Promise<T | null>
  cancelar: () => void
}

/** Los hilos a los que se les acabó `espera` y siguen sin cerrarse. */
let atascados = 0

function encargar<T>(carpeta: string, topes: typeof TOPES, antes?: string): Encargo<T> {
  if (atascados >= ATASCADOS) return { sale: Promise.resolve(null), cancelar() {} }
  let cancelar = () => {}
  const sale = new Promise<T | null>((listo) => {
    let hilo: Worker
    try {
      // Sin los argumentos de este proceso: en desarrollo cargarían tsx, que tarda mucho más en arrancar que en listar.
      hilo = new Worker(CODIGO, {
        eval: true,
        execArgv: [],
        workerData: { ...topes, carpeta, antes, no: NO_CARPETAS, delEditor: DEL_EDITOR }
      })
    } catch {
      return listo(null)
    }
    const acabar = (r: T | null) => {
      clearTimeout(reloj)
      listo(r)
      void hilo.terminate()
    }
    let tarde = false
    const reloj = setTimeout(() => {
      tarde = true
      atascados++
      acabar(null)
    }, topes.espera)
    reloj.unref()
    cancelar = () => acabar(null)
    hilo.once('message', acabar)
    hilo.once('error', () => acabar(null))
    hilo.once('exit', () => {
      if (tarde) atascados--
      acabar(null)
    })
  })
  return { sale, cancelar }
}

/** La carpeta para compararla con otra: Mac no distingue mayúsculas y `relative` solo lo sabe de Windows. */
const comparable = (ruta: string) => (process.platform === 'darwin' ? resolve(ruta).toLowerCase() : resolve(ruta))

/** Si lo que se escribe en una puede caer en la otra: son la misma, o una está dentro de la otra. */
export function seTocan(a: string, b: string): boolean {
  const [x, y] = [comparable(a), comparable(b)]
  return dentroDe(x, y) || dentroDe(y, x)
}

interface Turno {
  carpeta: string
  /** La foto del principio: `undefined` hasta que está, null si no la hay. */
  antes?: string | null
  encargo: Encargo<string>
  compartida: boolean
  hermit: boolean
}

/** Los turnos abiertos de todos los hilos. Lo lleva `Sessions`, que sabe qué hilos trabajan y dónde. */
export class CambiosDeTurnos {
  private abiertos = new Map<string, Turno>()
  /** Los que ya acabaron y esperan su segunda foto: uno por hilo, que el siguiente turno cancela. */
  private cerrando = new Map<string, { turno: Turno; encargo: Encargo<Resultado> }>()
  private reloj?: ReturnType<typeof setInterval>
  /**
   * Las carpetas donde Hermit escribe ahora sin que se lo pida el agente (un render, un export, los subtítulos). Se
   * pregunta al abrir el turno, al cerrarlo y cada segundo mientras tanto.
   */
  escribiendo?: () => string[]

  constructor(private topes = TOPES) {}

  /** Empieza un turno. Vuelve enseguida: la foto se hace aparte. Si ya había uno abierto, sigue siendo el mismo. */
  empieza(id: string, carpeta: string, compartida: boolean) {
    if (this.abiertos.has(id)) return
    this.cerrando.get(id)?.encargo.cancelar()
    const encargo = encargar<string>(carpeta, this.topes)
    const turno: Turno = { carpeta, encargo, compartida, hermit: false }
    this.abiertos.set(id, turno)
    void encargo.sale.then((foto) => (turno.antes = foto))
    this.mirar()
    if (this.escribiendo && !this.reloj) {
      this.reloj = setInterval(() => this.mirar(), MIRAR)
      this.reloj.unref()
    }
  }

  /** Cuándo está la foto del principio de un turno abierto; `false` si no la hay. */
  async fotografiado(id: string): Promise<boolean> {
    return (await this.abiertos.get(id)?.encargo.sale) != null
  }

  /** Si el turno del hilo ya acabó y su lista está por llegar. */
  mirando(id: string): boolean {
    return this.cerrando.has(id)
  }

  /** El hilo `id` trabaja en esa carpeta, en su turno o de fondo: los demás turnos abiertos ahí la comparten. */
  trabaja(id: string, carpeta: string) {
    const cerrando = [...this.cerrando].map(([otro, c]) => [otro, c.turno] as const)
    for (const [otro, t] of [...this.abiertos, ...cerrando])
      if (otro !== id && !t.compartida) t.compartida = seTocan(t.carpeta, carpeta)
  }

  private mirar() {
    if (!this.escribiendo || !this.abiertos.size) return
    try {
      const donde = this.escribiendo()
      if (!donde.length) return
      for (const t of this.abiertos.values()) t.hermit ||= donde.some((d) => seTocan(t.carpeta, d))
    } catch (error) {
      console.error(`No se pudo saber si Hermit escribe en la carpeta de un hilo: ${mensaje(error)}`)
    }
  }

  /** Acaba el turno: lo que cambió, o null si no se sabe o no cambió nada. */
  async acaba(id: string, carpeta: string): Promise<Omit<CambiosTurno, 't' | 'turno' | 'fondo'> | null> {
    this.mirar()
    const t = this.abiertos.get(id)
    if (!t) return null
    this.cerrar(id)
    // Un turno más corto que su foto: no se sabe qué había antes.
    if (t.antes === undefined) t.encargo.cancelar()
    if (t.antes == null || t.carpeta !== carpeta) return null
    const encargo = encargar<Resultado>(carpeta, this.topes, t.antes)
    this.cerrando.set(id, { turno: t, encargo })
    const r = await encargo.sale
    if (this.cerrando.get(id)?.encargo === encargo) this.cerrando.delete(id)
    if (!r?.lista.length) return null
    return {
      lista: r.lista,
      ...(r.mas ? { mas: r.mas } : {}),
      ...(t.compartida ? { compartida: true } : {}),
      ...(t.hermit || r.editor ? { hermit: true } : {})
    }
  }

  private cerrar(id: string) {
    this.abiertos.delete(id)
    if (this.abiertos.size) return
    clearInterval(this.reloj)
    this.reloj = undefined
  }

  /** Olvida lo del hilo, que se borra: lo que aún se esté mirando no da lista. */
  olvida(id: string) {
    this.abiertos.get(id)?.encargo.cancelar()
    this.cerrando.get(id)?.encargo.cancelar()
    this.cerrar(id)
  }

  /** Hermit se cierra. */
  olvidaTodo() {
    for (const id of new Set([...this.abiertos.keys(), ...this.cerrando.keys()])) this.olvida(id)
  }
}
