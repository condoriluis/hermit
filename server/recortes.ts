/**
 * El editor de recortes de los videos de clips (frutinovela y los estilos con `clips: true`): cada `clips/esc-NN.mp4`
 * se puede recortar por dentro —`desde` para quitar el ruido del arranque, `hasta` para fijar el final, `quita`
 * para eliminar pedazos del medio, `cortes` para partirlo en bloques con su propia transición— y unirse con
 * una transición por borde. Los ajustes viven en `recortes.json` de la carpeta del proyecto y `unir.py` los aplica
 * al rearmar. Vive en la pestaña Video del hilo (`Editor.tsx` → `RecortesClip.tsx`), donde la línea de tiempo es la
 * de siempre. Rutas:
 *
 *   GET  /api/recortes?sesion=<id> | ?ruta=<video>   → los clips del proyecto, sus duraciones y lo guardado
 *   POST /api/recortes            {sesion|ruta, recortes, huella?} → guarda recortes.json (409 si cambió desde `huella`)
 *   POST /api/recortes/rearmar    {sesion|ruta, formato?, exportar?, soloAudio?, audioId?} → lanza `unir.py` en
 *                                 segundo plano y devuelve al momento; con `soloAudio` ('wav' | 'm4a') exporta solo el
 *                                 audio (Spec 15.L): la mezcla entera o, con `audioId`, ese audio de la línea
 *   POST /api/recortes/cancelar   {sesion|ruta}             → para el export en curso (todo su árbol de programas)
 *   GET  /api/recortes/estado?sesion=<id> | ?ruta=<video>  → cómo va el rearme (y el final de su registro, con sus avisos)
 *   GET  /api/recortes/reves?…&src=&desde=&hasta=&velocidad=  → un bloque del sonido de un clip al revés, para la vista
 *                                 previa (`server/sonido-reves.ts`)
 *   POST /api/recortes/nuevo      {cardId, nombre?, formato?} → {id, proyecto}: un proyecto vacío (abajo)
 *
 * Varios MP4 terminados en una carpeta (los de «Clips», issue 351): cada uno es su propio proyecto, en
 * `editor/<nombre del MP4>/` (`videosSueltos`), con su edición, su copia sin editar, su portada y su export. Todas las
 * rutas dicen cuál con `video` (o con su MP4 en `ruta`); sin decirlo, el GET abre el primero y trae `videos`, y las demás
 * responden 409 con los nombres. Lo editado cuando la carpeta era un solo proyecto se reparte una vez (`repartir`).
 *
 * Las fuentes declaradas (Spec 15.H): `recortes.json` puede nombrar en `fuentes` videos e imágenes del proyecto que van
 * en la pista principal, detrás de los que se descubren (`fuentesDeProyecto`). Un proyecto que tiene la clave se abre
 * aunque no tenga ninguno: es el proyecto vacío que crea `POST /api/recortes/nuevo` para una card de video, con su hilo
 * y su carpeta, sin mandarle nada al agente. La acción `addMedia` del agente añade videos, imágenes y audios: aquí se
 * comprueba que el archivo está dentro del proyecto, se guarda su ruta relativa y se mide. El MP4 que exporta un
 * proyecto armado solo con ellas no es una fuente suya (`armadoAMano`, issue 344).
 *
 * El panel Medios (`server/biblioteca-medios.ts`): `GET /api/recortes/sonidos` (el catálogo), `GET
 * /api/recortes/sonido?id=` (uno, para escucharlo), `POST /api/recortes/medio {…, origen, id}` (copia música o un sonido
 * a `audio/` del proyecto; con `origen: 'imagen'`, una foto de «Mis imágenes» a `imagenes/`, Spec 15.I) y `POST
 * /api/recortes/importar?…&nombre=` (un audio, un video o una foto de la computadora, cuerpo crudo → `MedioImportado`).
 * `GET /api/recortes?…&abrir=1`, la primera lectura al abrir el proyecto, borra las copias que ya nadie usa. Las que manda
 * «Usar en video» (`/api/recortes/enviadas*`, `server/recortes/usar-en-video.ts`) se quedan hasta que se quitan.
 *
 * La portada (Spec 15.B.1, `skills/video-base/PORTADA.md`): el GET trae `portada` (si hay, su dirección con versión, y si
 * el video es vertical). `GET /api/recortes/portada?…` la sirve; `POST /api/recortes/portada?…` (una imagen, cuerpo
 * crudo) la cambia, escalada y recortada a su tamaño, en el archivo que lee `unir.py` y con la de antes a la Papelera; y
 * `POST /api/recortes/portada/deshacer {sesion|ruta|proyecto}` la devuelve. El agente la cambia con la acción `setCover`.
 * Su código está en `server/recortes/portada.ts`, y sus rutas, en `rutas-portada.ts`.
 *
 * Desde un cuadro del video (15.B.2): `GET /api/recortes/portada/ajustes?…` (lo de `portada.json`, el largo de la línea
 * de tiempo y sus cuadros por segundo), `GET /api/recortes/portada/cuadro?…&t=` (el cuadro del clip bajo el cabezal, al
 * tamaño de la portada), `GET /api/recortes/portada/fuente?…` (la letra del estilo) y `POST /api/recortes/portada/aplicar
 * {…, ajustes}`, que la dibuja con `portada_sin_ia.mjs` (la misma página de la vista previa, `portada_html.mjs`) y la
 * cambia como una importada: la de antes a la Papelera, con «Deshacer», que también devuelve el `portada.json` de antes.
 *
 * La voz generada (Spec 15.D, `skills/video-base/scripts/voz_tts.py`): el GET trae `voces` (el elenco y las líneas de
 * cada escena con TTS) y `vozEnMp4` (lo que suena en cada `revision/esc-NN-voz.mp4`, línea por línea). `POST
 * /api/recortes/voz {…, voces}` guarda `voces/*.json`; `POST /api/recortes/voz/regenerar {…, clip, indice}` regenera
 * esa línea sola (`voz_tts.py linea`) y vuelve a armar el MP4 de su escena, nunca mientras se exporta (409), y `GET
 * /api/recortes/voz/estado?…` dice cómo va. El agente usa `setVoiceLine` y `regenVoiceLine`.
 *
 * El export: `server/recortes/exportar.ts` lo lanza, sigue cómo va y lo cancela; qué se le pide a `unir.py` lo dice
 * `plan.ts`, y regenerar una línea de voz, que no va a la vez, está en `regenerar.ts`. Aquí, sus rutas.
 *
 * Este archivo es la puerta: arma las partes, decide en qué orden se miran las rutas, lee lo que comparten las del
 * proyecto (el cuerpo, de qué proyecto habla y sus negativas) y contesta las de pocas líneas. Lo demás, en
 * `server/recortes/`: de qué proyecto habla una petición (`peticion.ts`), el reparto (`repartir.ts`), los medios de la
 * carpeta (`medios.ts`) y cada grupo de rutas, en su `rutas-….ts`. Ninguno importa este archivo.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import { normalizarSoloAudio } from '../shared/recortes.ts'
import type { AccionTimeline } from '../shared/recortes-acciones.ts'
import type { Card, ServerPush } from '../shared/types.ts'
import { conNombresDeCopias } from './biblioteca-medios.ts'
import { guardoPersona } from './deshacer-turno.ts'
import { aLaPapelera } from './disco.ts'
import { finalDe } from './etapas.ts'
import { cuerpo, ErrorHttp, falla, json, responderError } from './http.ts'
import { servirOnda } from './motor.ts'
import { proxiesApi } from './proxies.ts'
import { cancelar, estadoConLog, estadoParaElAgente, exportando, exportDelEditor } from './recortes/exportar.ts'
import {
  carpetaDelVideo,
  clipsDe,
  quitarExportPropio,
  tieneFuentesProyecto,
  videosSueltos
} from './recortes/fuentes.ts'
import { archivoPedido, audiosDe } from './recortes/medios.ts'
import { DONDE, type Donde, dondeDeUrl, paraElAgente, proyectosDelEditor } from './recortes/peticion.ts'
import { planDelEditor } from './recortes/plan.ts'
import { ejecutarNode, portadaDelEditor } from './recortes/portada.ts'
import { huellaGuardada, leerDocumento } from './recortes/proyecto.ts'
import { vozDelEditor } from './recortes/regenerar.ts'
import { repartoDelEditor } from './recortes/repartir.ts'
import { accionesDelEditor } from './recortes/rutas-acciones.ts'
import { guardadoDelEditor } from './recortes/rutas-guardar.ts'
import { rutasDeHilo } from './recortes/rutas-hilo.ts'
import { lecturasDelEditor } from './recortes/rutas-lecturas.ts'
import { rutasDeMedios } from './recortes/rutas-medios.ts'
import { rutasDePortada } from './recortes/rutas-portada.ts'
import { subtitulosDelEditor } from './recortes/rutas-subtitulos.ts'
import { rutasDeVoz } from './recortes/rutas-voz.ts'
import { usarEnVideoApi } from './recortes/usar-en-video.ts'
import type { Sessions } from './sessions.ts'
import { servirReves } from './sonido-reves.ts'
import { indicesDe, servirHoja } from './tiras.ts'

export { guardarCapasDelEstilo, leerDeclaracion } from './recortes/declaracion.ts'
export { fuentesDeProyecto } from './recortes/fuentes.ts'
export { cuadroEn, portadaDe, RUTAS_PORTADA } from './recortes/portada.ts'
export { leerVoces, vocesAGuardar, wavDeLinea } from './recortes/voz.ts'

/*
 * Los cuerpos de las rutas del Editor, con esquema y tope como pide la Spec 5 (`cuerpo(req, esquema)`). El esquema dice
 * la forma; lo demás de cada campo lo comprueba su ruta, como antes.
 */
const OBJETO = z.record(z.string(), z.unknown())
/** Guardar, las acciones del agente, un medio de la biblioteca, «Auto», «Rearmar» y «Cancelar». */
const PedidoEditor = z.object({
  ...DONDE,
  cardId: z.string().optional(),
  recortes: OBJETO.optional(),
  origen: z.string().optional(),
  id: z.string().optional(),
  formato: z.unknown().optional(),
  exportar: z.unknown().optional(),
  soloAudio: z.unknown().optional(),
  audioId: z.unknown().optional(),
  accion: OBJETO.nullish(),
  acciones: z.array(OBJETO).nullish()
})
/**
 * Guardar pide `recortes`: sin él se escribiría un proyecto vacío encima del bueno. Dentro cabe cualquier campo, de una
 * versión vieja o de una que aún no existe: las funciones `normalizar…` guardan lo que conocen y dejan fuera lo demás.
 */
const PedidoGuardar = PedidoEditor.extend({ recortes: OBJETO, huella: z.string().optional() })
/** El tope de lo que guarda el Editor: un video de horas, con sus subtítulos línea a línea, son pocos MB. */
const MAX_EDITOR = 16 * 1024 * 1024

export function recortes(
  app: string,
  cards: () => Card[],
  sessions: Sessions,
  trabajaEnPieza: (ruta: string) => boolean,
  modeloDefecto: () => string,
  avisar?: (msg: ServerPush) => void,
  /**
   * `papelera`: a dónde va la portada que se cambia (la del sistema; los tests ponen la suya). `ejecutarPortada`: corre
   * Node con estos argumentos (el script de la portada y lo suyo); los tests ponen uno que no abre Chrome.
   */
  {
    papelera = aLaPapelera,
    ejecutarPortada = ejecutarNode,
    finalDe: finalDelEstilo = finalDe
  }: {
    papelera?: (rutas: string[]) => Promise<string[]>
    ejecutarPortada?: (args: string[]) => Promise<void>
    /** El `final.py` del estilo de una card (`finalDe`); los tests ponen uno que anota lo que recibe. */
    finalDe?: (card: Card | undefined) => string | undefined
  } = {}
) {
  const unir = join(app, 'skills', 'video-base', 'scripts', 'unir.py')
  const vozTts = join(app, 'skills', 'video-base', 'scripts', 'voz_tts.py')

  const { repartirEdicion } = repartoDelEditor()
  const { cardDeProyecto, proyectoDePeticion } = proyectosDelEditor({ cards, sessions, repartirEdicion })
  const { planDelExport, portadaDelExport } = planDelEditor({ cards, cardDeProyecto })
  const { regenerando, regenerarLinea } = vozDelEditor({ vozTts, corriendo: exportando, trabajaEnPieza, avisar })
  const { lanzarRearme } = exportDelEditor({
    unir,
    planDelExport,
    regenerando,
    trabajaEnPieza,
    finalDelEstilo,
    avisar
  })
  const portada = portadaDelEditor({
    app,
    corriendo: exportando,
    leerDocumento,
    portadaDelExport,
    papelera,
    ejecutarPortada,
    avisar
  })
  const { portadaApi } = rutasDePortada({ proyectoDePeticion, portadaDelExport, portada })
  const { vozApi } = rutasDeVoz({ proyectoDePeticion, regenerando, regenerarLinea, avisar })
  const { darSonidos, darSonido, importar, copiarMedio } = rutasDeMedios({ cards, sessions, proyectoDePeticion })
  const { crearProyecto, abrirHilo } = rutasDeHilo({ cards, sessions, modeloDefecto })
  const { autoSubtitulos } = subtitulosDelEditor({ app, trabajaEnPieza })
  const { infoPortada, cambiarPortada } = portada
  const { abrirProyecto, leerTimeline } = lecturasDelEditor({ portadaDelExport, infoPortada })
  const { aplicarAcciones } = accionesDelEditor({ regenerarLinea, cambiarPortada, lanzarRearme, avisar })
  const { guardarProyecto } = guardadoDelEditor({ avisar })

  /** El orden en que se miran las rutas decide la respuesta: hay prefijos (`recortes-rutas.test.ts` lo comprueba). */
  async function atender(req: IncomingMessage, res: ServerResponse, url: URL, agente: boolean): Promise<boolean> {
    const dondeDe = dondeDeUrl(url)
    // Los proxies de la vista previa (`server/proxies.ts`): el proyecto se nombra igual que en las demás rutas.
    if (url.pathname.startsWith('/api/recortes/prox') && req.method === 'GET') {
      const p = await proyectoDePeticion(dondeDe())
      if (!p) return responderError(res, falla(404, 'exportar', 'sinClips'))
      return proxiesApi(req, res, url, p.proyecto, () => clipsDe(p.proyecto))
    }
    // El sonido de un clip al revés, por bloques, para la vista previa (`server/sonido-reves.ts`).
    if (url.pathname === '/api/recortes/reves' && req.method === 'GET') {
      const p = await proyectoDePeticion(dondeDe())
      if (!p) return responderError(res, falla(404, 'exportar', 'sinClips'))
      const src = await archivoPedido(p.proyecto, url)
      if (src instanceof ErrorHttp) return responderError(res, src)
      return servirReves(res, src.ruta, url.searchParams)
    }
    if (url.pathname === '/api/recortes/sonidos' && req.method === 'GET') return darSonidos(res)
    if (url.pathname === '/api/recortes/sonido' && req.method === 'GET') return darSonido(req, res, url)
    // «Usar en video»: las imágenes de la biblioteca que la persona manda a un video.
    if (url.pathname.startsWith('/api/recortes/enviadas'))
      return usarEnVideoApi(req, res, url, {
        app,
        cards: cards(),
        sessions,
        proyectoDe: proyectoDePeticion,
        seAbre: tieneFuentesProyecto,
        videosDe: videosSueltos,
        carpetaDelVideo,
        exportando: (proyecto) => exportando.has(proyecto),
        avisar: (proyecto) =>
          avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella: huellaGuardada(proyecto) })
      })
    if (url.pathname === '/api/recortes/importar' && req.method === 'POST') return importar(req, res, url)
    if (url.pathname.startsWith('/api/recortes/portada') && (req.method === 'GET' || req.method === 'POST'))
      return portadaApi(req, res, url)
    if (url.pathname.startsWith('/api/recortes/voz')) return vozApi(req, res, url)
    const esGet = url.pathname === '/api/recortes' && req.method === 'GET'
    const esTimelineGet =
      (url.pathname === '/timeline' || url.pathname === '/api/recortes/timeline') && req.method === 'GET'
    const esAudios = url.pathname === '/api/recortes/audios' && req.method === 'GET'
    const esEstado = (url.pathname === '/api/recortes/estado' || url.pathname === '/estado') && req.method === 'GET'
    const esTiras = url.pathname === '/api/recortes/tiras' && req.method === 'GET'
    const esHoja = url.pathname === '/api/recortes/tiras/hoja' && req.method === 'GET'
    const esOnda = url.pathname === '/api/recortes/onda' && req.method === 'GET'
    const esGuardar = url.pathname === '/api/recortes' && req.method === 'POST'
    const esAcciones =
      (url.pathname === '/timeline/acciones' || url.pathname === '/api/recortes/acciones') && req.method === 'POST'
    const esMedio = url.pathname === '/api/recortes/medio' && req.method === 'POST'
    const esAutoSubs = url.pathname === '/api/recortes/subtitulos' && req.method === 'POST'
    const esRearmar = url.pathname === '/api/recortes/rearmar' && req.method === 'POST'
    const esCancelar = url.pathname === '/api/recortes/cancelar' && req.method === 'POST'
    const esHilo = url.pathname === '/api/recortes/hilo' && req.method === 'POST'
    const esNuevo = url.pathname === '/api/recortes/nuevo' && req.method === 'POST'
    if (
      !esGet &&
      !esTimelineGet &&
      !esAudios &&
      !esEstado &&
      !esTiras &&
      !esHoja &&
      !esOnda &&
      !esGuardar &&
      !esAcciones &&
      !esMedio &&
      !esAutoSubs &&
      !esRearmar &&
      !esCancelar &&
      !esHilo &&
      !esNuevo
    )
      return false

    if (esNuevo) return crearProyecto(req, res)
    if (esHilo) return abrirHilo(req, res)

    let donde: Donde
    let recs: unknown
    let huellaPedida: string | undefined
    let cardIdPeticion: string | undefined
    let medio: { origen?: unknown; id?: unknown } = {}
    let formatoPeticion: unknown
    let exportarPeticion: unknown
    let audioPeticion: { soloAudio?: unknown; audioId?: unknown } = {}
    let accionesBody: { accion?: AccionTimeline; acciones?: AccionTimeline[] } | undefined
    if (esGet || esTimelineGet || esAudios || esEstado || esTiras || esHoja || esOnda) {
      donde = dondeDe()
    } else {
      const d: z.output<typeof PedidoEditor> & { huella?: string } = await cuerpo(
        req,
        esGuardar ? PedidoGuardar : PedidoEditor,
        { max: MAX_EDITOR }
      )
      donde = { sesion: d.sesion, ruta: d.ruta, proyecto: d.proyecto, video: d.video }
      recs = d.recortes
      huellaPedida = d.huella
      cardIdPeticion = d.cardId
      medio = { origen: d.origen, id: d.id }
      formatoPeticion = d.formato
      exportarPeticion = d.exportar
      audioPeticion = { soloAudio: d.soloAudio, audioId: d.audioId }
      // Cada acción la comprueba quien la aplica: aquí solo se sabe que es un objeto.
      if (esAcciones) accionesBody = { accion: d.accion, acciones: d.acciones } as typeof accionesBody
    }

    const p = await proyectoDePeticion(donde, esGet)
    if (!p) {
      const error = falla(
        esGet || esTimelineGet || esAudios || esEstado || esTiras || esHoja || esOnda ? 404 : 403,
        'exportar',
        donde.sesion ? 'hiloSinClips' : 'fueraDeTusPiezas'
      )
      return responderError(res, agente ? paraElAgente(error) : error)
    }
    const { proyecto } = p
    const cardId = p.cardId ?? cardIdPeticion
    await quitarExportPropio(proyecto)

    // Las tiras de fotogramas de la línea de tiempo (`server/tiras.ts`): el índice de cada fuente y sus hojas.
    if (esTiras) return (json(res, 200, { fuentes: await indicesDe(proyecto, await clipsDe(proyecto)) }), true)
    if (esHoja) {
      await servirHoja(res, proyecto, url.searchParams.get('v') ?? '', url.searchParams.get('hoja') ?? '')
      return true
    }

    if (esOnda) {
      const src = await archivoPedido(proyecto, url)
      if (src instanceof ErrorHttp) return responderError(res, src)
      return (servirOnda(res, src.ruta), true)
    }

    if (esAudios) {
      json(res, 200, { audios: conNombresDeCopias(proyecto, await audiosDe(proyecto)) })
      return true
    }

    if (esMedio) return copiarMedio(res, proyecto, medio)
    if (esAutoSubs) return autoSubtitulos(res, proyecto)
    if (esGet) return abrirProyecto(res, url, p, cardId, donde)
    if (esTimelineGet) return leerTimeline(res, proyecto)

    if (esEstado) {
      const { estado, log } = agente ? estadoParaElAgente(proyecto) : estadoConLog(proyecto)
      return (json(res, 200, { ...estado, proyecto, log }), true)
    }

    if (esAcciones) return aplicarAcciones(res, proyecto, cardId, accionesBody)
    // Al acabar, también si se niega a medias: pudo escribir algo. «Deshacer» un turno no se lleva lo de la persona.
    if (esGuardar) return guardarProyecto(res, p, recs, huellaPedida).finally(() => guardoPersona(proyecto))

    // Cancelar el export en curso: responde al momento; el estado pasa a «interrumpido» cuando ya no queda nada vivo.
    if (esCancelar) {
      if (cancelar(proyecto)) json(res, 200, { ok: true })
      else responderError(res, falla(409, 'exportar', 'noSeExporta'))
      return true
    }

    // Rearmar: el MP4 o, con `soloAudio`, solo su audio (Spec 15.L).
    const audio = normalizarSoloAudio(audioPeticion)
    if (!audio && (audioPeticion.soloAudio !== undefined || audioPeticion.audioId !== undefined))
      return responderError(res, falla(400, 'exportar', 'formatoDeSoloAudio'))
    const rr = await lanzarRearme(proyecto, cardId, { formato: formatoPeticion, exportar: exportarPeticion, audio })
    if (rr instanceof ErrorHttp) return responderError(res, rr)
    return (json(res, 200, { ok: true }), true)
  }

  /**
   * Lo que lee el agente va siempre en español: la línea de tiempo, sus acciones y, si no lo pide la ventana de Hermit
   * (el navegador manda `Sec-Fetch-Site`, y `curl` no: `server/origen.ts`), cómo va el export.
   */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const agente =
      /^(\/api\/recortes)?\/(timeline|acciones|timeline\/acciones)$/.test(url.pathname) ||
      (/^(\/api\/recortes)?\/estado$/.test(url.pathname) && !req.headers['sec-fetch-site'])
    try {
      return await atender(req, res, url, agente)
    } catch (e) {
      throw agente ? paraElAgente(e) : e
    }
  }
  return { api }
}
