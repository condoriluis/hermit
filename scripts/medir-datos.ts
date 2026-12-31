// Mide los datos de Hermit en disco (Spec 7.D), para decidir con números qué vale la pena pasar a SQLite. Solo lee: lo
// único que escribe es un archivo suyo en la carpeta temporal del sistema, para medir `fsync`, y lo borra. Solo dice
// cuentas, tamaños y tiempos, nunca nombres, textos, rutas ni llaves: lo que imprime se puede pegar en una issue.
//
//   npm run medir-datos                              los datos de esta copia
//   npm run medir-datos -- <carpeta de Hermit>       los de otra: la que tiene `data/` dentro (la app instalada, su `app`)
//
// No abre `Sessions` ni la cola de las redes: al nacer retoman hilos y publicaciones, y escriben. Lee sus archivos igual
// que ellos y busca con la misma función (`primeroQueMenciona`). Ver docs/agents/rendimiento.md.
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { guardar } from '../server/disco.ts'
import { carpetaTrabajo } from '../server/trabajo.ts'

// Al importarse, el servidor avisa si su módulo nativo no carga, y ese error lleva rutas: aquí se calla.
const { error, warn } = console
console.error = console.warn = () => {}
const { primeroQueMenciona } = await import('../server/sessions.ts')
Object.assign(console, { error, warn })

const VUELTAS = 5
/** Cuántas veces se guarda para medir `fsync`: una sola dice poco, el disco varía mucho. */
const GUARDADOS = 30

const APP = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'))
const DATOS = join(APP, 'data')

const numero = (n: number, decimales = 0) => n.toLocaleString('es', { maximumFractionDigits: decimales })
const cuantos = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`
const tamano = (b: number) =>
  b < 1e3 ? `${numero(b)} B` : b < 1e6 ? `${numero(b / 1e3, 1)} KB` : `${numero(b / 1e6, 1)} MB`
const ms = (n: number) => `${numero(n, n < 10 ? 2 : 0)} ms`
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const maximo = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), 0)
const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
const tamanos = (xs: number[]) =>
  `${tamano(suma(xs))} en total, mediana ${tamano(mediana(xs))}, el mayor ${tamano(maximo(xs))}`

/** Lo que tarda `hacer`, varias veces: la mediana y la peor (la primera suele leer del disco, las demás de la caché). */
function tiempos(hacer: () => void, veces = VUELTAS): string {
  const t = Array.from({ length: veces }, () => {
    const inicio = performance.now()
    hacer()
    return performance.now() - inicio
  })
  return `${ms(mediana(t))} (la peor, ${ms(maximo(t))})`
}

/** El tamaño de un archivo, o `null` si no está: pudo borrarse mientras Hermit trabaja. */
function bytesDe(ruta: string): number | null {
  return statSync(ruta, { throwIfNoEntry: false })?.size ?? null
}

/** Los archivos de una carpeta (y de las de dentro, si se pide), por su ruta. Ninguno si no existe. */
function archivosDe(carpeta: string, recursive = false): string[] {
  if (!existsSync(carpeta)) return []
  return readdirSync(carpeta, { recursive, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name))
}

const hay = (n: number | null): n is number => n !== null

function hilos() {
  const dir = join(DATOS, 'sessions')
  const archivos = archivosDe(dir)
  const fichas = archivos.filter((f) => f.endsWith('.json'))
  const historiales = archivos.filter((f) => f.endsWith('.jsonl'))
  /** Como el arranque del servidor: cada ficha, leída y convertida. */
  const cargar = () => {
    const metas: { id: string; updatedAt: number }[] = []
    for (const f of fichas) {
      try {
        const { id, updatedAt } = JSON.parse(readFileSync(f, 'utf8'))
        metas.push({ id, updatedAt })
      } catch {
        // Hermit también se la salta. Se cuenta abajo.
      }
    }
    return metas
  }
  const metas = cargar()
  const rotas = fichas.length - metas.length
  const pesosFichas = fichas.map(bytesDe).filter(hay)
  const pesos = historiales.map(bytesDe).filter(hay)
  console.log(
    `Hilos: ${numero(metas.length)}${rotas ? ` (${cuantos(rotas, 'no se puede leer', 'no se pueden leer')})` : ''}`
  )
  console.log(`  fichas (.json): ${tamanos(pesosFichas)}`)
  console.log(`  historiales (.jsonl): ${numero(pesos.length)}, ${tamanos(pesos)}`)
  console.log(`  cargar las fichas: ${tiempos(cargar)}`)
  console.log(`  listarlos, en orden: ${tiempos(() => [...metas].sort((a, b) => b.updatedAt - a.updatedAt))}`)

  // Lo peor que le puede tocar: una carpeta que nadie menciona, y se leen todos. Las agujas son las de `recortes.ts`.
  const nombre = randomUUID()
  const ruta = `C:\\trabajo\\${nombre}`
  const ids = metas.map((m) => m.id)
  const buscar = (agujas: string[]) => tiempos(() => primeroQueMenciona(dir, ids, agujas), 3)
  console.log(
    `  buscaEnHistorial sin encontrarlo, por su ruta (3 agujas): ${buscar([ruta, ruta.replaceAll('\\', '\\\\'), ruta.replaceAll('\\', '/')])}`
  )
  console.log(`  buscaEnHistorial sin encontrarlo, por su nombre (1 aguja): ${buscar([nombre])}`)
  return pesosFichas
}

/** Una cola: cuántas entradas tiene, y lo que cuesta leerla y volver a convertirla en texto, que es cada guardado. */
function cola(partes: string[], entradas: (datos: Record<string, unknown>) => unknown, sangria: number): number {
  const archivo = join(DATOS, ...partes)
  const nombre = ['data', ...partes].join('/')
  const bytes = bytesDe(archivo)
  if (bytes === null) {
    console.log(`  ${nombre}: no hay`)
    return 0
  }
  const leer = () => JSON.parse(readFileSync(archivo, 'utf8')) as Record<string, unknown>
  let datos: Record<string, unknown>
  let n: number
  try {
    datos = leer()
    n = Object.keys(entradas(datos) ?? {}).length
  } catch {
    console.log(`  ${nombre}: ${tamano(bytes)}, no se puede leer`)
    return bytes
  }
  console.log(
    `  ${nombre}: ${cuantos(n, 'entrada', 'entradas')}, ${tamano(bytes)}; leerla ${tiempos(leer)}; convertirla ${tiempos(() => JSON.stringify(datos, null, sangria))}`
  )
  return bytes
}

function ideas() {
  const raiz = join(carpetaTrabajo(APP), 'ideas')
  const canales = existsSync(raiz)
    ? readdirSync(raiz, { withFileTypes: true }).filter((d) => d.isDirectory()).length
    : 0
  const pesos = archivosDe(raiz, true).map(bytesDe).filter(hay)
  console.log(`Ideas: ${cuantos(canales, 'canal', 'canales')}, ${cuantos(pesos.length, 'archivo', 'archivos')}`)
  if (pesos.length) console.log(`  ${tamanos(pesos)}`)
}

/** Lo que `fsync` le sumaría a cada `guardar()`: con él, lo guardado aguanta también un corte de luz. */
function sincronizar(casos: [string, number][]) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-medir-datos-'))
  try {
    const mismo = statSync(dir).dev === statSync(DATOS).dev
    console.log(
      `Guardar con y sin fsync, en un archivo temporal ${mismo ? 'del mismo disco' : 'de OTRO disco que los datos'}`
    )
    const archivo = join(dir, 'prueba.json')
    for (const [que, bytes] of casos) {
      const texto = 'x'.repeat(bytes)
      const conFsync = () => {
        const tmp = `${archivo}.tmp`
        const fd = openSync(tmp, 'w')
        try {
          writeFileSync(fd, texto)
          fsyncSync(fd)
        } finally {
          closeSync(fd)
        }
        renameSync(tmp, archivo)
      }
      const sin = tiempos(() => guardar(archivo, texto), GUARDADOS)
      console.log(`  ${que} (${tamano(bytes)}): sin ${sin}; con fsync ${tiempos(conFsync, GUARDADOS)}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function medir() {
  if (!existsSync(DATOS)) {
    console.error('No hay datos de Hermit en esa carpeta: tiene que ser la que lleva `data` dentro.')
    process.exitCode = 1
    return
  }
  console.log(
    `Datos de Hermit · ${process.platform} ${process.arch}, ${cpus().length} núcleos, Node ${process.version}`
  )
  console.log('Cada tiempo es la mediana de varias vueltas.\n')
  const fichas = hilos()
  console.log('Colas')
  const colas = [
    cola(['redes', 'redes.json'], (d) => d.publicaciones, 1),
    cola(['redes', 'youtube.json'], (d) => d.subidas, 1),
    cola(['youtube.json'], (d) => d.subidas, 2)
  ]
  ideas()
  sincronizar([
    ['una ficha', mediana(fichas) || 1000],
    ['la cola mayor', maximo(colas) || 100_000]
  ])
}

try {
  medir()
} catch (e) {
  // El mensaje de un error puede llevar una ruta o un trozo del archivo: solo se dice su código.
  console.error(`No se pudo medir (${(e as NodeJS.ErrnoException).code ?? 'error inesperado'}).`)
  process.exitCode = 1
}
