import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type RecortesDoc, renombrarClip, rutaDeFuente, soloDelClip, videoQueNombra } from '../../shared/recortes.ts'
import { copiarA, guardar } from '../disco.ts'
import {
  carpetaDelVideo,
  conBarras,
  leerMaestro,
  type MaestroDoc,
  nombreDelSolo,
  recortesCrudos,
  type VideoTerminado
} from './fuentes.ts'
import { clipsMedidos, leerDocumento } from './proyecto.ts'

/**
 * El reparto, una sola vez, de lo que se editó cuando una carpeta con varios MP4 terminados era un solo proyecto (issue
 * 351). Escribe datos de la persona: su orden importa, y si algo falla vuelve atrás (`recortes-repartir.test.ts`). Este
 * archivo nunca importa `server/recortes.ts`.
 */
export function repartoDelEditor() {
  /** Los repartos en marcha, por carpeta: el Editor pide varias cosas a la vez, y todas esperan al mismo. */
  const repartiendo = new Map<string, Promise<void>>()
  function repartirEdicion(padre: string, videos: VideoTerminado[]): Promise<void> {
    const enMarcha = repartiendo.get(padre)
    if (enMarcha) return enMarcha
    const reparto = repartir(padre, videos).finally(() => repartiendo.delete(padre))
    repartiendo.set(padre, reparto)
    return reparto
  }

  /**
   * Lo que se editó cuando la carpeta era un solo proyecto pasa una vez a la carpeta de cada video: su edición
   * (`soloDelClip`), los medios que usa y su copia sin editar. Lo de antes se queda donde estaba, sin tocar. Primero se
   * copia todo y después se escriben los `recortes.json` seguidos, sin esperas en medio: con uno escrito ya está hecho,
   * y nada pisa lo que se edite después.
   */
  async function repartir(padre: string, videos: VideoTerminado[]): Promise<void> {
    const deVideo = (nombre: string) => join(carpetaDelVideo(padre, nombre), 'recortes.json')
    // Un clip que ya salió con su copia limpia (issue 371) nació con lo suyo: ni cuenta como repartido ni se le pisa.
    const deAntes = videos.filter((v) => !leerMaestro(carpetaDelVideo(padre, v.nombre))?.limpia)
    const hecho = () => !deAntes.length || deAntes.some((v) => existsSync(deVideo(v.nombre)))
    const editado = existsSync(join(padre, 'recortes.json'))
    const maestro = leerMaestro(padre)
    if ((!editado && !maestro) || hecho()) return
    const { modo, clips: enLinea } = await clipsMedidos(padre)
    if (modo !== 'post' && !maestro?.limpia) return
    // Mientras estuvo solo, el video se llamaba `video-01` en lo guardado y en su copia sin editar.
    const solo = 'video-01'
    const nuevo = nombreDelSolo(padre, videos, maestro?.fuentes.find((f) => f.nombre === solo)?.origen)
    const seLlama = enLinea.some((c) => c.nombre === solo)
    const crudo = recortesCrudos(padre) as RecortesDoc | undefined
    const linea = await leerDocumento(
      padre,
      nuevo && !seLlama && crudo?.clips ? renombrarClip(crudo, solo, nuevo) : crudo
    )
    const clips = linea.clipsBase.map((c) => (nuevo && c.nombre === solo ? { ...c, nombre: nuevo } : c))
    // Sin nada guardado no hay edición que repartir: solo la copia sin editar.
    const guardada: RecortesDoc = editado ? linea.doc : { version: 2, clips: {} }
    const doc = nuevo ? renombrarClip(guardada, solo, nuevo) : guardada
    const suyos = deAntes.filter((v) => clips.some((c) => c.nombre === v.nombre))
    // El audio separado de un MP4 sigue saliendo de él, que se queda en `out/`: no es un medio que copiar.
    const conSuVideo = (d: RecortesDoc): RecortesDoc => {
      const audios = d.audios?.map((a) => {
        const clip = videoQueNombra(resolve(padre, a.src), clips)
        const suyo = videos.find((v) => v.nombre === clip?.nombre)
        return suyo ? { ...a, src: conBarras(suyo.ruta) } : a
      })
      return audios ? { ...d, audios } : d
    }
    const partes = suyos.map((v) => ({
      v,
      carpeta: carpetaDelVideo(padre, v.nombre),
      doc: conSuVideo(soloDelClip(doc, clips, v.nombre))
    }))
    const copias: { ruta: string; maestro: MaestroDoc }[] = []
    for (const { v, carpeta, doc: suya } of partes) {
      const medios = [...(suya.audios ?? []), ...(suya.imagenes ?? [])].map((m) => m.src)
      for (const src of new Set([...medios, ...(suya.fuentes ?? []).map((f) => f.ruta)])) {
        const rel = rutaDeFuente(src)
        if (rel && statSync(join(padre, rel), { throwIfNoEntry: false })?.isFile())
          await copiarA(join(padre, rel), join(carpeta, rel))
      }
      // Solo el MP4 que escribió el export de la carpeta tiene su original en la copia; los demás lo son ellos mismos.
      const original = clips.find((c) => c.nombre === v.nombre)?.ruta ?? v.ruta
      if (!maestro || resolve(original) === resolve(v.ruta) || resolve(maestro.salida) !== resolve(v.ruta)) continue
      const nombreCopia = join('revision', 'maestro-01.mp4')
      await copiarA(original, join(carpeta, nombreCopia))
      const de = maestro.fuentes.find((f) => resolve(padre, f.maestro) === resolve(original))
      copias.push({
        ruta: join(carpeta, 'revision', 'maestro.json'),
        maestro: {
          modo: 'post',
          salida: v.ruta,
          exportadoMtime: maestro.exportadoMtime,
          exportado: maestro.exportado,
          ...(maestro.limpia ? { limpia: true } : {}),
          fuentes: [{ nombre: v.nombre, origen: v.ruta, maestro: nombreCopia, origenMtime: de?.origenMtime ?? 0 }]
        }
      })
    }
    if (hecho()) return
    try {
      for (const c of copias) guardar(c.ruta, JSON.stringify(c.maestro, null, 2))
      for (const { v, carpeta, doc: suya } of partes) {
        mkdirSync(carpeta, { recursive: true })
        guardar(deVideo(v.nombre), JSON.stringify(suya, null, 1))
      }
    } catch (e) {
      // A medias (un disco lleno) parecería hecho: se quita lo escrito, y la próxima petición lo intenta entero.
      for (const { v } of partes) rmSync(deVideo(v.nombre), { force: true })
      throw e
    }
  }

  return { repartirEdicion }
}
