import { existsSync, readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { join } from 'node:path'
import { type EfectoEncima, normalizarEfectos } from '../../shared/efectos.ts'
import {
  type AjusteClip,
  calcularPosiciones,
  duracionesDe,
  type EstadoPista,
  type EstadoPistaAudio,
  type EstiloSubtitulo,
  type ExportPreset,
  type FormatoVideo,
  type ImagenEncima,
  largoDelProyecto,
  lineasDeVoz,
  normalizarAudioPistas,
  normalizarEstadoPista,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarFormato,
  normalizarFuentes,
  normalizarImagenes,
  normalizarOrden,
  normalizarRecortes,
  normalizarSubtitulos,
  normalizarTextos,
  type OverlayTexto,
  type PistaAudio,
  proyectarSubtitulos,
  type RecortesDoc,
  type SubtituloItem,
  subtitulosGuardados
} from '../../shared/recortes.ts'
import { limpiarCopias } from '../biblioteca-medios.ts'
import { json } from '../http.ts'
import { declaracionPost, pistasDeclaradas, pistasParaVer } from './declaracion.ts'
import { estadoDe, estadoParaElAgente, exportando } from './exportar.ts'
import { audiosDelDoc } from './fuentes.ts'
import { conFalta } from './medios.ts'
import { comoConsulta, type Donde, type ProyectoPedido } from './peticion.ts'
import type { planDelEditor } from './plan.ts'
import type { portadaDelEditor } from './portada.ts'
import { clipsMedidos, huellaGuardada, leerDocumento } from './proyecto.ts'
import { leerVoces, subtitulosDeLaLinea, vozEnMp4 } from './voz.ts'

/**
 * Las dos lecturas de un proyecto entero: la del Editor al abrirlo (`GET /api/recortes`) y la línea de tiempo que lee el
 * agente (`/api/recortes/timeline`). Este archivo nunca importa `server/recortes.ts`.
 */
export function lecturasDelEditor({
  portadaDelExport,
  infoPortada
}: Pick<ReturnType<typeof planDelEditor>, 'portadaDelExport'> &
  Pick<ReturnType<typeof portadaDelEditor>, 'infoPortada'>) {
  async function abrirProyecto(
    res: ServerResponse,
    url: URL,
    p: ProyectoPedido,
    cardId: string | undefined,
    donde: Donde
  ): Promise<boolean> {
    const { proyecto } = p
    // Al abrir el proyecto (la primera lectura del Editor, aún sin historial de deshacer) se borran las copias del
    // panel Medios que ya no usa ningún audio guardado. Nunca mientras se exporta: el export las está leyendo.
    if (url.searchParams.get('abrir') === '1' && !exportando.has(proyecto)) await limpiarCopias(proyecto)
    // Antes de leer: si algo cambia a mitad de la lectura, la marca es la vieja y el siguiente guardado vuelve a leer.
    const huella = huellaGuardada(proyecto)
    const { modo, clips } = await clipsMedidos(proyecto)
    const nombres = new Set(clips.map((c) => c.nombre))
    const duraciones = duracionesDe(clips)
    let audios: PistaAudio[] = []
    let orden: string[] = []
    let fuentes: RecortesDoc['fuentes']
    let copias: Record<string, AjusteClip> = {}
    let textos: OverlayTexto[] = []
    let imagenes: ImagenEncima[] = []
    let efectos: EfectoEncima[] = []
    let subtitulos: SubtituloItem[] = []
    let subEstilo: EstiloSubtitulo | undefined
    let formato: FormatoVideo | undefined
    let exportar: ExportPreset | undefined
    let pistaVideo: EstadoPista | undefined
    let pistaAudio: EstadoPista | undefined
    let audioPistas: Record<string, EstadoPistaAudio> | undefined
    let guardado: unknown
    let clipsGuardados: Record<string, AjusteClip> = {}
    try {
      const crudo = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
      guardado = crudo
      fuentes = normalizarFuentes(crudo)
      audios = audiosDelDoc(proyecto, crudo)
      clipsGuardados = normalizarRecortes(crudo, nombres, duraciones)
      for (const [k, v] of Object.entries(clipsGuardados)) {
        if (!nombres.has(k)) copias[k] = v
      }
      orden = normalizarOrden(crudo, new Set([...nombres, ...Object.keys(copias)]))
      textos = normalizarTextos(crudo)
      imagenes = normalizarImagenes(crudo)
      efectos = normalizarEfectos(crudo)
      subtitulos = normalizarSubtitulos(crudo)
      subEstilo = normalizarEstiloSubtitulo(crudo)
      formato = normalizarFormato(crudo)
      exportar = normalizarExport(crudo)
      pistaVideo = normalizarEstadoPista(crudo?.pistaVideo)
      pistaAudio = normalizarEstadoPista(crudo?.pistaAudio)
      audioPistas = normalizarAudioPistas(crudo?.audioPistas)
    } catch {}
    // Los subtítulos tampoco se inventan: solo salen los de `recortes.json` (los que el usuario puso a mano o con
    // «Auto-subtítulos») más los de la skill, que son de referencia (`ref`) y los rellena la declaración de abajo —
    // ya quemados en el MP4, así que la previa no los dibuja. Lo que la skill declaró al montar el video
    // (`src/edicion.json`) rellena lo que `recortes.json` todavía no tiene, y así el Editor muestra el video por
    // partes —voz, música, efectos, textos, subtítulos— sin que la skill cambie nada. Frutinovela (modo `clips`)
    // manda con su `recortes.json`, y lo ya guardado no se toca.
    let clipsRespuesta = clips
    let escenasDecl: { nombre: string; desde: number; hasta: number }[] = []
    let subtitulosPropios = false
    if (modo === 'post') {
      const decl = declaracionPost(proyecto, clips)
      if (decl) {
        const declaradas = pistasDeclaradas(decl, guardado, clips, clipsGuardados)
        if (declaradas) {
          audios = declaradas.audios
          clipsRespuesta = declaradas.clips
        }
        // Los textos van quemados en el MP4: sus filas son de referencia (`ref`) —se ven y se recorren, pero ni se
        // guardan ni se vuelven a quemar— así que siempre se rearman de la declaración vigente.
        textos = [...textos.filter((t) => !t.ref), ...decl.textos]
        // Los subtítulos de la skill son de referencia (`ref`): los declarados entran mientras el usuario no tenga
        // los suyos guardados, y los `ref` guardados de antes se descartan —la declaración vigente manda.
        if (decl.subtitulos.length) subtitulos = [...subtitulos.filter((s) => !s.ref), ...decl.subtitulos]
        // El estilo propio de esos subtítulos (el karaoke del explicativo): es la base de la previa fiel; lo que
        // el usuario guarde en `recortes.json` manda sobre él, y el `edicion.json` del video (V8) manda en el render.
        // El contenido no se edita a mano (lo mide la voz), así que la declaración es siempre la verdad.
        if (decl.estiloSubtitulos) {
          subtitulosPropios = true
          if (decl.subtitulos.length) subtitulos = decl.subtitulos
          if (!subEstilo) subEstilo = decl.estiloSubtitulos
          // Si el Editor guardó las frases (`edicion.json` → `subtitulos.frases`), esas son las que el render
          // dibuja: la línea y el inspector muestran el contenido efectivo, no el medido por la voz.
          const edicionFile = join(proyecto, 'public', 'edicion.json')
          if (existsSync(edicionFile)) {
            try {
              const ed = JSON.parse(readFileSync(edicionFile, 'utf8')) as {
                subtitulos?: {
                  frases?: {
                    palabras?: {
                      t?: unknown
                      s?: unknown
                      e?: unknown
                      clave?: unknown
                      caja?: unknown
                      icono?: unknown
                    }[]
                  }[]
                }
              }
              const frases = ed?.subtitulos?.frases
              if (Array.isArray(frases) && frases.length) {
                const items = frases
                  .map((fr, i) => {
                    const palabras = (fr?.palabras ?? []).filter(
                      (p): p is { t: string; s: number; e: number; clave?: unknown; caja?: unknown; icono?: unknown } =>
                        !!p && typeof p.t === 'string' && typeof p.s === 'number' && typeof p.e === 'number'
                    )
                    if (!palabras.length) return null
                    return {
                      id: `sub-${i + 1}`,
                      inicio: palabras[0].s,
                      fin: palabras[palabras.length - 1].e,
                      texto: palabras.map((p) => p.t).join(' '),
                      palabras: palabras.map((p) => ({
                        t: p.t,
                        s: p.s,
                        e: p.e,
                        ...(p.clave ? { clave: true } : {}),
                        ...(p.caja ? { caja: true } : {}),
                        ...(p.icono != null ? { icono: String(p.icono) } : {})
                      })),
                      ref: true as const
                    }
                  })
                  .filter((x): x is NonNullable<typeof x> => !!x)
                if (items.length) subtitulos = items
              }
            } catch {}
          }
        }
        // Las escenas del montaje: la línea las marca aunque el motor en vivo ya no corra.
        escenasDecl = decl.escenas
      }
    }
    const voces = modo === 'clips' ? leerVoces(proyecto, [...nombres]) : undefined
    // La pista de subtítulos (Spec 15.E): la que quema el export, en su segundo de salida. Sin la clave guardada, la
    // automática; guardarla (`subtitulosAuto` del Editor) la hace de la persona.
    let subtitulosAuto = false
    const posSubs = calcularPosiciones(clipsRespuesta, clipsGuardados, orden)
    if (modo === 'clips') {
      const linea = await subtitulosDeLaLinea(proyecto, modo, clips, subtitulosGuardados(guardado), posSubs)
      subtitulos = linea.subtitulos
      subtitulosAuto = linea.auto
    } else subtitulos = proyectarSubtitulos(subtitulos, posSubs)
    return (
      json(res, 200, {
        proyecto,
        huella,
        modo,
        ...(p.videos ? { video: p.video, videos: p.videos } : {}),
        clips: clipsRespuesta,
        ...(fuentes ? { fuentes } : {}),
        ...(voces ? { voces, vozEnMp4: await vozEnMp4(proyecto, voces) } : {}),
        ...(Object.keys(copias).length ? { copias } : {}),
        ...(orden.length ? { orden } : {}),
        audios: pistasParaVer(audios),
        textos,
        ...(imagenes.length ? { imagenes: conFalta(proyecto, imagenes) } : {}),
        ...(efectos.length ? { efectos } : {}),
        subtitulos,
        ...(subtitulosAuto ? { subtitulosAuto: true } : {}),
        ...(escenasDecl.length ? { escenas: escenasDecl } : {}),
        ...(subtitulosPropios ? { subtitulosPropios: true } : {}),
        ...(subEstilo ? { subEstilo } : {}),
        ...(formato ? { formato } : {}),
        ...(exportar ? { exportar } : {}),
        ...(pistaVideo ? { pistaVideo } : {}),
        ...(pistaAudio ? { pistaAudio } : {}),
        ...(audioPistas ? { audioPistas } : {}),
        portada: infoPortada(await portadaDelExport(proyecto, cardId), comoConsulta({ ...donde, video: p.video })),
        estado: estadoDe(proyecto)
      }),
      true
    )
  }

  async function leerTimeline(res: ServerResponse, proyecto: string): Promise<boolean> {
    const { modo, clipsBase, doc } = await leerDocumento(proyecto)
    const pos = calcularPosiciones(clipsBase, doc.clips, doc.orden)
    const linea = await subtitulosDeLaLinea(proyecto, modo, clipsBase, doc.subtitulos, pos)
    const { estado } = estadoParaElAgente(proyecto)
    return (
      json(res, 200, {
        proyecto,
        total: Math.round(largoDelProyecto(pos.total, doc) * 100) / 100,
        orden: doc.orden ?? clipsBase.map((c) => c.nombre),
        clips: clipsBase.map((c) => ({
          nombre: c.nombre,
          duracion: c.duracion,
          finAuto: c.finAuto,
          ...(c.tipo ? { tipo: c.tipo } : {})
        })),
        ...(doc.fuentes ? { fuentes: doc.fuentes } : {}),
        bloques: pos.eff.map((e, i) => ({
          id: e.id,
          clip: e.c.nombre,
          inicio: Math.round(pos.S[i] * 100) / 100,
          fin: Math.round((pos.S[i] + e.d) * 100) / 100,
          duracion: Math.round(e.d * 100) / 100,
          segs: e.segs,
          transicion: e.transicion,
          transicionDur: e.transicionDur,
          ...(e.transicionParams ? { transicionParams: e.transicionParams } : {})
        })),
        audios: doc.audios ?? [],
        textos: doc.textos ?? [],
        ...(doc.imagenes ? { imagenes: conFalta(proyecto, doc.imagenes) } : {}),
        ...(doc.efectos ? { efectos: doc.efectos } : {}),
        // Los que quema el export, en segundos de salida: sin guardar, los automáticos (`subtitulosAuto`).
        subtitulos: linea.subtitulos,
        ...(linea.auto ? { subtitulosAuto: true } : {}),
        // Las líneas de la voz generada, en segundos de salida (`setVoiceLine` y `regenVoiceLine` las cambian).
        lineasVoz: await (async () => {
          const voces = leerVoces(
            proyecto,
            clipsBase.map((c) => c.nombre)
          )
          return lineasDeVoz(pos, doc.clips, voces, await vozEnMp4(proyecto, voces), doc.audios ?? []).map((l) => ({
            clip: l.clip,
            indice: l.indice,
            quien: l.quien,
            texto: l.texto,
            ...(l.voz ? { voz: l.voz } : {}),
            sinRegenerar: l.sinRegenerar,
            tramos: l.tramos
          }))
        })(),
        formato: doc.formato ?? 'vertical',
        exportar: doc.exportar ?? null,
        estado
      }),
      true
    )
  }

  return { abrirProyecto, leerTimeline }
}
