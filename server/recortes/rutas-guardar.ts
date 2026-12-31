import { mkdirSync, readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { join } from 'node:path'
import { normalizarEfectos } from '../../shared/efectos.ts'
import {
  duracionesDe,
  normalizarAudioPistas,
  normalizarEstadoPista,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarFormato,
  normalizarFuentes,
  normalizarImagenes,
  normalizarOrden,
  normalizarRecortes,
  normalizarTextos,
  type SubtituloItem,
  serializarRecortes,
  subtitulosAGuardar,
  subtitulosGuardados
} from '../../shared/recortes.ts'
import type { ServerPush } from '../../shared/types.ts'
import { guardar } from '../disco.ts'
import { falla, json, responderError } from '../http.ts'
import { guardarCapasDelEstilo, pistasParaGuardar, pistasParaVer, textosDeclarados } from './declaracion.ts'
import { audiosDelDoc, fuentesDeProyecto, recortesCrudos } from './fuentes.ts'
import { rutaSegura } from './medios.ts'
import type { ProyectoPedido } from './peticion.ts'
import { cambioEnMedio, huellaGuardada, olvidarMedidas } from './proyecto.ts'

/**
 * Guardar lo que manda el Editor (`POST /api/recortes`) en `recortes.json` y, lo de las capas del estilo, en la edición
 * del video. Este archivo nunca importa `server/recortes.ts`.
 */
export function guardadoDelEditor({ avisar }: { avisar?: (msg: ServerPush) => void }) {
  /** `recs`: lo que se guarda, crudo. `huellaPedida`: la de lo que vio el Editor; si ya no es la de ahora, 409. */
  async function guardarProyecto(
    res: ServerResponse,
    p: ProyectoPedido,
    recs: unknown,
    huellaPedida: string | undefined
  ): Promise<boolean> {
    const { proyecto } = p
    const info = await fuentesDeProyecto(proyecto)
    const clips = info.fuentes
    if (!clips.length && !info.declara) return responderError(res, falla(404, 'exportar', 'sinClipsParaRecortar'))
    const payload =
      recs && typeof recs === 'object' && !Array.isArray(recs) && (recs as any).version === 2
        ? recs
        : { clips: recs, orden: (recs as any)?.orden, audios: (recs as any)?.audios }
    // Las fuentes declaradas: las que manda el Editor si las manda, o las que ya tenía el proyecto.
    const fuentes = normalizarFuentes(payload) ?? normalizarFuentes(recortesCrudos(proyecto))
    const nombres = new Set([...clips.map((c) => c.nombre), ...(fuentes ?? []).map((f) => f.id)])
    const duraciones = duracionesDe([
      ...clips,
      ...(fuentes ?? []).filter((f) => f.tipo === 'imagen').map((f) => ({ nombre: f.id, duracion: 0, tipo: f.tipo }))
    ])
    const limpio = normalizarRecortes(payload, nombres, duraciones)
    const permitidos = new Set([...nombres, ...Object.keys(limpio)])
    const orden = normalizarOrden(payload, permitidos)
    const audios = pistasParaGuardar(audiosDelDoc(proyecto, payload))
    // Las filas de referencia (los textos que la skill ya quemó en el video) se ven en la línea, pero no se guardan:
    // quemarlas otra vez en el export las duplicaría. Vuelven a armarse del `edicion.json` en cada GET. Son de solo
    // lectura: una que llegue cambiada, o sin su marca `ref` pero con el id de una capa declarada, tampoco se guarda.
    const declarados = textosDeclarados(proyecto)
    const textos = normalizarTextos(payload).filter((t) => !t.ref && !declarados.has(t.id))
    // Las imágenes encima: las que manda el Editor si las manda, o las que ya tenía el proyecto (como las fuentes).
    const imagenes = normalizarImagenes('imagenes' in payload ? payload : recortesCrudos(proyecto))
    // Los efectos encima, igual.
    const efectos = normalizarEfectos('efectos' in payload ? payload : recortesCrudos(proyecto))
    // Lo cambiado en las capas editables del estilo va a la edición del video (`public/edicion.json`), que su render
    // lee: no a `recortes.json`, que quemaría la capa otra vez encima.
    const { textos: filas, subtitulos: lineas } = payload as { textos?: unknown; subtitulos?: unknown }
    const cambio = cambioEnMedio(proyecto, huellaPedida)
    if (cambio) return (json(res, 409, cambio), true)
    const edicion = guardarCapasDelEstilo(proyecto, filas, lineas)
    // Las filas de referencia (los subtítulos que la skill ya quemó en el video) tampoco se guardan: vuelven a
    // armarse de la declaración en cada GET, con sus marcas y tiempos de la voz medida. Una lista vacía solo guarda
    // `[]` (sin subtítulos en el export) si el archivo ya tenía la clave o el Editor mostraba la pista automática
    // (`subtitulosAuto`, Spec 15.E: guardarla la hace de la persona) (`subtitulosAGuardar`).
    let previos: SubtituloItem[] | undefined
    try {
      previos = subtitulosGuardados(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')))
    } catch {}
    const subtitulos = subtitulosAGuardar(
      subtitulosGuardados(payload)?.filter((s) => !s.ref),
      previos,
      (payload as { subtitulosAuto?: unknown }).subtitulosAuto === true
    )
    const subEstilo = normalizarEstiloSubtitulo(payload)
    const formato = normalizarFormato(payload)
    const exportar = normalizarExport(payload)
    const pistaVideo = normalizarEstadoPista((payload as any)?.pistaVideo)
    const pistaAudio = normalizarEstadoPista((payload as any)?.pistaAudio)
    const audioPistas = normalizarAudioPistas((payload as any)?.audioPistas)
    for (const a of audios) {
      const fuente = rutaSegura(a.src)
      if (!fuente) return responderError(res, falla(400, 'exportar', 'audioNoPermitido', a.src))
    }
    // La carpeta de un video suelto nace con lo primero que se guarda.
    if (p.videos) mkdirSync(proyecto, { recursive: true })
    guardar(
      join(proyecto, 'recortes.json'),
      JSON.stringify(
        serializarRecortes(limpio, nombres, audios, orden, {
          formato,
          exportar,
          pistaVideo,
          pistaAudio,
          audioPistas,
          textos,
          imagenes,
          efectos,
          subtitulos,
          subEstilo,
          fuentes
        }),
        null,
        1
      )
    )
    olvidarMedidas(proyecto) // lo guardado cambia la huella: la próxima lectura lo mide de nuevo
    const huella = huellaGuardada(proyecto)
    avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella })
    return (
      json(res, 200, {
        ok: true,
        huella,
        orden,
        audios: pistasParaVer(audios),
        formato,
        exportar,
        textos,
        subtitulos: subtitulos ?? [],
        edicion
      }),
      true
    )
  }

  return { guardarProyecto }
}
