/**
 * «Deshacer» el último turno de un hilo, y «Rehacer» (20.G). Solo devuelve la edición del video (`EDICION`): archivos
 * chicos que la vista previa lee tal cual. De lo demás (la voz, los renders, lo que genera un guion) no hay vuelta segura,
 * y un turno que lo tocó no se deshace.
 *
 * Nunca se lleva el trabajo de la persona: ante la duda se niega y dice por qué (`MOTIVOS`). Se mira dos veces: al acabar
 * el turno (`acaba`), con lo que pasó mientras tanto, y al pedirlo (`hacer`), justo antes de escribir y sin esperas en
 * medio: los tres archivos tienen que estar byte a byte como los dejó el turno.
 *
 * No es un historial. Se guarda solo el último turno de cada hilo, en memoria: reiniciar Hermit lo olvida. El Ctrl+Z del
 * Editor es otra cosa y no se toca: esto le llega como un cambio de otro, igual que una edición del agente.
 *
 * Lo que no se puede saber: un archivo que la persona cambió a mano, fuera de Hermit, durante el turno parece del agente.
 */
import { appendFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { mensaje } from '../shared/errores.ts'
import type { CambiosTurno } from '../shared/types.ts'
import { mismaCwd, seTocan } from './carpetas.ts'
import { aLaPapelera, guardar } from './disco.ts'
import { edicionEscrita } from './motor.ts'

/** Lo que se devuelve, por su ruta en la carpeta del hilo. */
export const EDICION = ['recortes.json', 'public/edicion.json', 'src/edicion.json']
/** El contenido de cada uno: `null` si no estaba; sin la clave, no se supo. */
export type Edicion = Record<string, Uint8Array | null | undefined>

export type AccionTurno = 'deshacer' | 'rehacer'

/** Lo que pasó durante el turno (`server/cambios-turno.ts`). */
export interface Durante {
  /** Cuándo empezó. */
  desde: number
  antes: Edicion
  despues: Edicion
  /** Cambió algo que no es de `EDICION`, o pudo cambiar. */
  otros: boolean
  /** La persona guardó en la carpeta. */
  persona: boolean
  /** Trabajó otro hilo en ella. */
  compartida: boolean
  /** Hermit escribía en ella sin agente. */
  hermit: boolean
}

/** Por qué no se puede, como lo lee la persona. */
export const MOTIVOS = {
  // Al acabar el turno:
  otros: 'Este turno cambió algo más que la edición del video, y eso no se puede deshacer.',
  persona: 'También guardaste cambios tuyos durante este turno, y deshacerlo se los llevaría.',
  compartida: 'Otro hilo trabajó en esta carpeta durante el turno, y deshacerlo se llevaría lo suyo.',
  hermit: 'Durante el turno se renderizaba, exportaba o subtitulaba un video de esta carpeta.',
  fondo: 'El agente dejó algo trabajando en segundo plano, que pudo seguir cambiando el video.',
  sinCopia: 'No se pudo leer cómo estaba la edición del video en este turno.',
  nada: 'La edición del video quedó como estaba: no hay nada que deshacer.',
  // Al pedirlo:
  trabajando: 'El agente está trabajando. Espera a que termine.',
  mirando: 'Aún se está mirando qué cambió en este turno. Prueba otra vez en un momento.',
  enFondo: 'El agente sigue trabajando en segundo plano. Espera a que termine.',
  otroHilo: 'Otro hilo está trabajando en esta carpeta. Espera a que termine.',
  escribiendo: 'Se está renderizando, exportando o subtitulando un video de esta carpeta. Espera a que termine.',
  noUltimo: 'Solo se puede deshacer el último turno.',
  olvidado: 'Hermit se reinició después de este turno y ya no guarda cómo estaba el video antes.',
  carpeta: 'Este hilo ya trabaja en otra carpeta.',
  deshecho: 'Este turno ya está deshecho.',
  sinDeshacer: 'Este turno no está deshecho.',
  cambio: 'La edición del video cambió después, y seguir se llevaría esos cambios.',
  sinLeer: 'No se pudo leer la edición del video, y no se tocó nada.'
}

/* ---------- Dónde guarda la persona ---------- */

/** Cuántas veces ha guardado la persona, y en cuál lo hizo por última vez en cada carpeta. */
let veces = 0
const guardados = new Map<string, number>()
/** La persona guardó algo suyo en la carpeta de un video (el Editor, la edición a mano). Se dice al escribirlo. */
export const guardoPersona = (carpeta: string) => void guardados.set(carpeta, ++veces)
/** La marca de ahora, para preguntar después con `personaGuardo`. */
export const marcaPersona = () => veces
/** Si la persona guardó en esa carpeta, dentro de ella o en una que la contiene, después de la marca. */
export const personaGuardo = (carpeta: string, marca: number) =>
  [...guardados].some(([donde, vez]) => vez > marca && seTocan(donde, carpeta))

/* ---------- El último turno de cada hilo ---------- */

/** El último turno de un hilo. Sin `copia` no se puede deshacer, y `motivo` dice por qué. */
interface Ultimo {
  carpeta: string
  cambios: CambiosTurno
  motivo?: string
  copia?: { desde: number; antes: Edicion; despues: Edicion; deshecho: boolean }
}

const igual = (a: Uint8Array | null | undefined, b: Uint8Array | null | undefined) =>
  a && b ? Buffer.compare(a, b) === 0 : a === b

function motivoDe(d: Durante, fondo?: boolean): string | undefined {
  if (d.otros) return MOTIVOS.otros
  if (d.persona) return MOTIVOS.persona
  if (d.compartida) return MOTIVOS.compartida
  if (d.hermit) return MOTIVOS.hermit
  if (fondo) return MOTIVOS.fondo
  if (EDICION.some((r) => d.antes[r] === undefined || d.despues[r] === undefined)) return MOTIVOS.sinCopia
  if (EDICION.every((r) => igual(d.antes[r], d.despues[r]))) return MOTIVOS.nada
}

export class DeshacerTurnos {
  private ultimos = new Map<string, Ultimo>()
  private papelera: typeof aLaPapelera

  // Sin `private` en el parámetro: `recortes.ts` carga esto, y Node también lo abre sin tsx, que no lo admite.
  constructor(papelera = aLaPapelera) {
    this.papelera = papelera
  }

  /** El hilo empieza otro turno, o se borra: el de antes ya no se deshace. */
  olvida(id: string) {
    this.ultimos.delete(id)
  }

  /**
   * Acabó un turno que cambió algo: sus `cambios`, con `deshacer`. Si dejó la edición como estaba va sin él: no hay nada que
   * ofrecer, y el motivo solo lo da la ruta.
   */
  acaba(id: string, carpeta: string, cambios: CambiosTurno, durante: Durante): CambiosTurno {
    const motivo = motivoDe(durante, cambios.fondo)
    const { desde, antes, despues } = durante
    const u: Ultimo = {
      carpeta,
      cambios:
        motivo === MOTIVOS.nada ? cambios : { ...cambios, deshacer: motivo ? { motivo } : { accion: 'deshacer' } },
      ...(motivo ? { motivo } : { copia: { desde, antes, despues, deshecho: false } })
    }
    this.ultimos.set(id, u)
    return u.cambios
  }

  /**
   * Deshace el turno, o lo rehace. Todo lo que mira y escribe va seguido, sin esperas: de dos peticiones a la vez, la
   * segunda ya lo ve hecho. Si no se puede, lanza el motivo y no cambia nada. `impide`: lo que trabaja ahora en la carpeta;
   * `posterior`: si el hilo tuvo otro turno después. Da los `cambios` de ahora y, en `limpio`, el aviso de lo que no se
   * pudo recoger, si lo hay: lo que sobra ya está fuera de su sitio, y llevarlo a la Papelera tarda.
   */
  hacer(
    id: string,
    turno: number,
    accion: AccionTurno,
    ahora: { carpeta: string; impide?: string; posterior: boolean }
  ): { cambios: CambiosTurno; limpio: Promise<string | undefined> } {
    if (ahora.impide) throw new Error(ahora.impide)
    const u = this.ultimos.get(id)
    if (u?.cambios.turno !== turno) throw new Error(ahora.posterior ? MOTIVOS.noUltimo : MOTIVOS.olvidado)
    const { copia, carpeta } = u
    if (!copia) throw new Error(u.motivo)
    if (copia.deshecho !== (accion === 'rehacer'))
      throw new Error(copia.deshecho ? MOTIVOS.deshecho : MOTIVOS.sinDeshacer)
    if (!mismaCwd(carpeta, ahora.carpeta)) throw new Error(MOTIVOS.carpeta)
    const [desde, hacia] = copia.deshecho ? [copia.antes, copia.despues] : [copia.despues, copia.antes]
    const disco = EDICION.map((r) => leer(carpeta, r))
    if (disco.includes(undefined)) throw new Error(MOTIVOS.sinLeer)
    if (EDICION.some((r, i) => !igual(disco[i], desde[r]))) throw new Error(MOTIVOS.cambio)
    const archivos = EDICION.filter((r) => !igual(desde[r], hacia[r]))
    const apartado = cambiarPor(carpeta, archivos, desde, hacia)
    copia.deshecho = !copia.deshecho
    u.cambios = { ...u.cambios, deshacer: { accion: copia.deshecho ? 'rehacer' : 'deshacer' } }
    const sinApuntar = apuntar(carpeta, accion, copia.desde, turno, archivos)
    const limpio = this.recoger(apartado).then((aviso) => [aviso, sinApuntar].filter(Boolean).join(' ') || undefined)
    return { cambios: u.cambios, limpio }
  }

  /** Lleva a la Papelera lo apartado. Si no se deja, se queda en `revision/`: nunca se borra. */
  private async recoger(apartado: string | undefined): Promise<string | undefined> {
    if (!apartado) return
    const rutas = EDICION.map((r) => join(apartado, r)).filter((r) => lstatSync(r, { throwIfNoEntry: false }))
    let quedan = rutas
    try {
      quedan = await this.papelera(rutas)
    } catch (error) {
      console.error(`papelera: ${mensaje(error)}`)
    }
    if (quedan.length)
      return `Lo que sobraba no se pudo mandar a la Papelera: se quedó en revision/${basename(apartado)}.`
    // Solo se van vacías.
    for (const c of [...new Set(rutas.map((r) => dirname(r))), apartado])
      try {
        rmdirSync(c)
      } catch {}
  }
}

/** Cómo está ahora un archivo de la edición: `null` si no está; `undefined` si no se puede leer o es un enlace. */
function leer(carpeta: string, ruta: string): Uint8Array | null | undefined {
  const archivo = join(carpeta, ruta)
  try {
    // Una subcarpeta que es un enlace lleva fuera del video.
    if (ruta.includes('/') && !lstatSync(dirname(archivo)).isDirectory()) return undefined
    return lstatSync(archivo).isFile() ? readFileSync(archivo) : undefined
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined
  }
}

/**
 * Deja esos archivos como dice `hacia`. El que no debe estar se aparta en `revision/`, y da dónde. Si uno falla (en
 * uso, el disco lleno), los que ya se cambiaron vuelven a como estaban.
 */
function cambiarPor(carpeta: string, archivos: string[], desde: Edicion, hacia: Edicion): string | undefined {
  let apartado: string | undefined
  const poner = (ruta: string, contenido: Uint8Array) => {
    const archivo = join(carpeta, ruta)
    // Sin `recursive`: la carpeta de un video que ya no está no se revive.
    if (ruta.includes('/') && !lstatSync(dirname(archivo), { throwIfNoEntry: false })) mkdirSync(dirname(archivo))
    guardar(archivo, contenido)
  }
  const tocados: string[] = []
  try {
    for (const ruta of archivos) {
      tocados.push(ruta)
      // La vista en vivo no relee lo que cree que escribió ella (`edicionEscrita`), y esto pudo escribirlo antes.
      if (ruta === 'public/edicion.json') edicionEscrita(carpeta, `${ruta}: ${Date.now()}`)
      const contenido = hacia[ruta]
      if (contenido) {
        poner(ruta, contenido)
        continue
      }
      mkdirSync(join(carpeta, 'revision'), { recursive: true })
      apartado ??= mkdtempSync(join(carpeta, 'revision', 'deshecho-'))
      mkdirSync(dirname(join(apartado, ruta)), { recursive: true })
      renameSync(join(carpeta, ruta), join(apartado, ruta))
    }
    return apartado
  } catch (error) {
    const aMedias = tocados.filter((ruta) => {
      try {
        const antes = desde[ruta]
        if (igual(leer(carpeta, ruta), antes)) return false
        if (antes) poner(ruta, antes)
        else rmSync(join(carpeta, ruta), { force: true })
        return false
      } catch {
        return true
      }
    })
    // Lo apartado ya volvió a su sitio, salvo que algo quedara a medias.
    if (apartado && !aMedias.length) rmSync(apartado, { recursive: true, force: true })
    throw new Error(
      aMedias.length
        ? `No se pudo escribir la edición del video, y ${aMedias.join(' y ')} quedó a medias: ${mensaje(error)}`
        : `No se pudo escribir la edición del video, y quedó como estaba: ${mensaje(error)}`
    )
  }
}

/**
 * Un renglón en el registro de las acciones del agente. `llaves`: las de lo que hizo en ese turno, que al deshacerlo
 * dejan de contar como hechas y al rehacerlo vuelven (`llavesApuntadas`, `recortes/rutas-acciones.ts`). Da el aviso si no
 * se pudo.
 */
function apuntar(
  carpeta: string,
  accion: AccionTurno,
  desde: number,
  turno: number,
  archivos: string[]
): string | undefined {
  const registro = join(carpeta, 'revision', 'acciones.jsonl')
  const detalle = `La persona ${accion === 'deshacer' ? 'deshizo' : 'rehízo'} lo que el turno cambió en ${archivos.join(' y ')}.`
  try {
    mkdirSync(dirname(registro), { recursive: true })
    let hay = ''
    try {
      hay = readFileSync(registro, 'utf8')
    } catch {}
    const llaves = hay.split(/\r?\n/).flatMap((ln) => {
      try {
        const { ts, idempotencyKey } = JSON.parse(ln)
        return idempotencyKey && ts >= desde && ts <= turno ? [idempotencyKey] : []
      } catch {
        return []
      }
    })
    const renglon = { ts: Date.now(), tipo: `${accion}Turno`, cambiado: true, detalle, turno, llaves }
    const aMedias = !/(^|\n)$/.test(hay)
    appendFileSync(registro, `${aMedias ? '\n' : ''}${JSON.stringify(renglon)}\n`)
  } catch (error) {
    return `No se pudo apuntar en revision/acciones.jsonl: ${mensaje(error)}`
  }
}
