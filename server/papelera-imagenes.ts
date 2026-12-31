import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { type Dicho, errorDe } from '../shared/errores.ts'
import { aLaPapelera, guardar } from './disco.ts'
import { ID_IMAGEN } from './flow/estudio.ts'
import { falla } from './http.ts'

/**
 * Borrar una imagen de la biblioteca con «Deshacer» (`web/src/MisImagenes.tsx`, la del estudio y las de los chats), y el
 * nombre que le pone quien la renombra.
 *
 * Sacar un archivo de la papelera del sistema no se puede hacer igual en Windows, Mac y Linux (ADR 0006). Por eso borrar
 * primero **aparta**: un `rename` de sus archivos a `<raíz>/.hermit-deshacer/<token>/`, una carpeta oculta en la misma
 * raíz que la imagen y, así, en el mismo disco. Para el estudio la raíz es `data/imagenes`; para un chat, la carpeta de
 * su card (`card.cwd`, que la galería no lista porque empieza por punto). «Deshacer» los devuelve con otro `rename`:
 * los mismos bytes, la misma fecha y los mismos archivos de al lado. Cuando el aviso vence (la página lo dice con
 * `soltar`), o a los `ESPERA_APARTADAS` si la página se fue sin decirlo, van a la papelera del sistema por `aLaPapelera`.
 * Lo que quedó apartado de una caída o un cierre lo manda allí `barrerApartadas` al arrancar el servidor. Nada se borra
 * con `rm`: lo que la papelera no aceptó (un archivo en uso, Linux sin `gio`) se queda apartado para el próximo barrido.
 *
 * Los datos de un pedido que nunca tuvo imagen (falló, o Hermit se cerró con él en la cola) los aparta igual, al arrancar,
 * `apartarHuerfanas`, y ese mismo barrido los lleva a la papelera.
 *
 * El video de una imagen («Pasar a video») no se aparta con ella, venga de donde venga: es una pieza de «Mis videos»,
 * con su propia copia de la imagen, y puede estar en la cola de una red; se borra desde allí.
 *
 * El nombre solo cambia lo que se enseña, nunca el archivo (los chats y los videos apuntan a esas rutas): el de una del
 * estudio va en su `.json` (`nombre`); el de una de un chat, en `data/imagenes-nombres.json` (ruta → nombre).
 */

export const CARPETA_APARTADAS = '.hermit-deshacer'
/** Lo más que algo espera apartado si la página no dijo nada: el aviso dura unos 8 s. */
export const ESPERA_APARTADAS = 60_000
/** El nombre más largo que se acepta (el campo de la página tiene el mismo tope). */
export const NOMBRE_MAXIMO = 120

/** El cuerpo de «Deshacer» y de «soltar», en el estudio y en los chats. */
export const PedidoToken = z.object({ token: z.string() })
/** El cuerpo de «Renombrar»; `limpiarNombre` dice si vale. */
export const PedidoNombre = z.object({ nombre: z.string() })

const TOKEN = /^[a-f0-9-]{36}$/

type Papelera = (rutas: string[]) => Promise<string[]>

/** Un nombre sin espacios de más; vacío o de más de `NOMBRE_MAXIMO`, el error que se enseña. */
export function limpiarNombre(valor: unknown): string | (Dicho & { error: string }) {
  const nombre = typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : ''
  if (!nombre) return errorDe(falla(400, 'imagenes', 'sinNombre'))
  if (nombre.length > NOMBRE_MAXIMO) return errorDe(falla(400, 'imagenes', 'nombreLargo', NOMBRE_MAXIMO))
  return nombre
}

/** Quita la carpeta de un apartado si ya quedó vacía; si no, la deja para el barrido. */
function quitarSiVacia(carpeta: string) {
  try {
    rmdirSync(carpeta)
  } catch {
    // Con algo dentro (la papelera no lo aceptó) o ya quitada.
  }
}

/**
 * Mueve los archivos (los que existen) a una carpeta nueva de lo apartado en `raiz`. Si uno no se puede mover, devuelve los
 * ya movidos y lanza: todo queda como estaba.
 */
function moverAparte(raiz: string, archivos: string[]) {
  const token = randomUUID()
  const carpeta = join(raiz, CARPETA_APARTADAS, token)
  mkdirSync(carpeta, { recursive: true })
  const movidos: { desde: string; en: string }[] = []
  try {
    for (const desde of archivos.filter((f) => existsSync(f))) {
      const en = join(carpeta, basename(desde))
      renameSync(desde, en)
      movidos.push({ desde, en })
    }
  } catch (error) {
    for (const { desde, en } of movidos.reverse()) renameSync(en, desde)
    quitarSiVacia(carpeta)
    throw error
  }
  return { token, carpeta, movidos }
}

/** Lo que está apartado, por su token, hasta que se devuelve o va a la papelera. */
export function apartadero({
  papelera = aLaPapelera,
  espera = ESPERA_APARTADAS
}: {
  papelera?: Papelera
  espera?: number
} = {}) {
  const apartados = new Map<
    string,
    {
      carpeta: string
      archivos: { desde: string; en: string }[]
      reloj: ReturnType<typeof setTimeout>
      alSoltar?: () => void
    }
  >()

  async function soltar(token: string) {
    const a = apartados.get(token)
    if (!a) return
    apartados.delete(token)
    clearTimeout(a.reloj)
    const quedan = await papelera(a.archivos.map((f) => f.en)).catch(() => a.archivos.map((f) => f.en))
    if (quedan.length) console.error('papelera: siguen apartados', quedan)
    quitarSiVacia(a.carpeta)
    a.alSoltar?.()
  }

  return {
    /**
     * Aparta los archivos (los que existen) en `<raíz>/.hermit-deshacer/<token>/` y devuelve el token. Si uno no se
     * puede mover, devuelve los ya movidos y lanza: la imagen queda como estaba.
     */
    apartar(raiz: string, archivos: string[], alSoltar?: () => void): string {
      const { token, carpeta, movidos } = moverAparte(raiz, archivos)
      const reloj = setTimeout(() => void soltar(token), espera)
      reloj.unref?.()
      apartados.set(token, { carpeta, archivos: movidos, reloj, alSoltar })
      return token
    },
    /**
     * Devuelve lo apartado a su sitio. `false` si ese token ya no está (se devolvió, venció o no existe). Si otro archivo
     * ocupó el sitio de alguno, lanza y no mueve nada.
     */
    devolver(token: unknown): boolean {
      const a = typeof token === 'string' && TOKEN.test(token) ? apartados.get(token) : undefined
      if (!a) return false
      if (a.archivos.some((f) => existsSync(f.desde))) throw falla(409, 'imagenes', 'sitioOcupado')
      apartados.delete(token as string)
      clearTimeout(a.reloj)
      for (const { desde, en } of a.archivos) renameSync(en, desde)
      quitarSiVacia(a.carpeta)
      return true
    },
    /** Manda lo apartado a la papelera del sistema ya (el aviso venció o la página se fue). */
    soltar: (token: unknown) => (typeof token === 'string' && TOKEN.test(token) ? soltar(token) : Promise.resolve())
  }
}
export type Apartadero = ReturnType<typeof apartadero>

/**
 * Al arrancar el servidor: lo que quedó apartado en estas raíces (de un cierre o una caída, cuando ya no hay aviso que lo
 * pueda deshacer) va a la papelera del sistema.
 */
export async function barrerApartadas(raices: string[], papelera: Papelera = aLaPapelera) {
  for (const raiz of raices) {
    const apartadas = join(raiz, CARPETA_APARTADAS)
    let carpetas: string[]
    try {
      carpetas = readdirSync(apartadas)
    } catch {
      continue
    }
    for (const nombre of carpetas) {
      const carpeta = join(apartadas, nombre)
      let archivos: string[]
      try {
        archivos = readdirSync(carpeta).map((f) => join(carpeta, f))
      } catch {
        continue
      }
      if (archivos.length) await papelera(archivos).catch(() => [])
      quitarSiVacia(carpeta)
    }
    quitarSiVacia(apartadas)
  }
}

/** Lo que tiene que llevar sin imagen un pedido para darlo por olvidado: el de hoy puede seguir en la cola de otra Hermit. */
const OLVIDADO = 24 * 60 * 60_000
/** Lo único que el estudio deja en la carpeta de un pedido: su referencia (`original.png` o `.jpg`). */
const REFERENCIA = /^original\.(png|jpg)(\.tmp)?$/

/**
 * Al arrancar, antes de aceptar pedidos (las colas están vacías): aparta en `estudio` los datos (`<id>.json`) de los pedidos
 * que nunca tuvieron imagen, con su carpeta de `pedidos`. Es estricta: solo un archivo escrito por el estudio, de hace más
 * de `OLVIDADO`, sin nada más con su id al lado, que ningún otro `.json` nombre (de origen, de raíz o como sea) y con su
 * carpeta vacía o solo con su referencia. Lo que no reconoce o no puede leer se queda como está.
 */
export function apartarHuerfanas(estudio: string, ahora = Date.now()) {
  try {
    const nombres = readdirSync(estudio)
    const candidatas = nombres.flatMap((nombre) => {
      const id = nombre.slice(0, -5)
      if (!nombre.endsWith('.json') || !ID_IMAGEN.test(id) || Number(id.slice(0, 13)) > ahora - OLVIDADO) return []
      return nombres.some((otro) => otro !== nombre && otro.startsWith(id)) ? [] : [id]
    })
    if (!candidatas.length) return
    // Si uno no se puede leer, no se sabe a quién nombra: lanza y no se aparta ninguna.
    const textos = new Map(
      nombres
        .filter((n) => n.endsWith('.json') && lstatSync(join(estudio, n)).isFile())
        .map((n) => [n.slice(0, -5), readFileSync(join(estudio, n), 'utf8')])
    )
    const nombradas = new Set(
      [...textos].flatMap(([id, texto]) => (texto.match(/\d{13}-[a-f0-9]{12}/g) ?? []).filter((otro) => otro !== id))
    )
    for (const id of candidatas) {
      const texto = textos.get(id)
      const carpeta = join(estudio, 'pedidos', id)
      if (nombradas.has(id) || !texto || !esPedido(texto, id) || !soloReferencia(estudio, carpeta)) continue
      try {
        moverAparte(estudio, [join(estudio, `${id}.json`), carpeta])
      } catch (error) {
        console.error('imágenes: no se pudo apartar un pedido sin imagen', error)
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('imágenes: pedidos sin imagen', error)
  }
}

/** Si el texto son los datos que el estudio guarda de ese pedido. */
function esPedido(texto: string, id: string): boolean {
  try {
    const d = JSON.parse(texto)
    return (
      d?.id === id &&
      d.creada === Number(id.slice(0, 13)) &&
      [d.prompt, d.estilo, d.modelo, d.formato].every((v) => typeof v === 'string')
    )
  } catch {
    return false
  }
}

/** Si la carpeta de un pedido no está, o es una de verdad (no un enlace) sin nada más que su referencia. */
function soloReferencia(estudio: string, carpeta: string): boolean {
  const pedidos = lstatSync(join(estudio, 'pedidos'), { throwIfNoEntry: false })
  if (!pedidos) return true
  if (!pedidos.isDirectory()) return false
  const suya = lstatSync(carpeta, { throwIfNoEntry: false })
  if (!suya) return true
  return (
    suya.isDirectory() &&
    readdirSync(carpeta, { withFileTypes: true }).every((f) => f.isFile() && REFERENCIA.test(f.name))
  )
}

/** Los nombres de las imágenes de los chats, por su ruta, en un archivo JSON (`archivo()`; sin él, ninguno). */
export function nombresEn(archivo: () => string | undefined) {
  const leer = (): Record<string, string> => {
    const f = archivo()
    if (!f) return {}
    try {
      const datos: unknown = JSON.parse(readFileSync(f, 'utf8'))
      return datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as Record<string, string>) : {}
    } catch {
      return {}
    }
  }
  const escribir = (nombres: Record<string, string>) => {
    const f = archivo()
    if (f) guardar(f, `${JSON.stringify(nombres, null, 2)}\n`)
  }
  return {
    de: (ruta: string): string | undefined => {
      const n = leer()[ruta]
      return typeof n === 'string' ? n : undefined
    },
    /** Todos de una vez, para la lista de piezas. */
    todos: leer,
    poner(ruta: string, nombre: string) {
      escribir({ ...leer(), [ruta]: nombre })
    },
    quitar(ruta: string) {
      const nombres = leer()
      if (!(ruta in nombres)) return
      delete nombres[ruta]
      escribir(nombres)
    }
  }
}
export type Nombres = ReturnType<typeof nombresEn>

/** Los del servidor: lo apartado de los chats y sus nombres. `iniciarImagenes` les dice dónde está `data/`. */
let archivoNombres: string | undefined
export const deChats = { apartadas: apartadero(), nombres: nombresEn(() => archivoNombres) }

/** Al arrancar: dónde van los nombres de los chats, los pedidos sin imagen y el barrido de lo apartado en estas raíces. */
export function iniciarImagenes(app: string, raices: string[]) {
  archivoNombres = join(app, 'data', 'imagenes-nombres.json')
  apartarHuerfanas(join(app, 'data', 'imagenes'))
  return barrerApartadas(raices)
}
