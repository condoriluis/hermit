import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import { createServer as servidorTcp } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { principalDe } from '../shared/elencos.ts'
import { esDeVideo } from '../shared/types.ts'
import { VENTA } from '../shared/venta.ts'
import { falla, responderError } from './http.ts'
import { arrancarIdioma, decididoPorLaVentana } from './idioma.ts'
import { textos } from './textos/index.ts'
import { ideas } from './ideas/index.ts' // ideas
import { avances } from './avances.ts'
import { catalogoModelos, TRAS_ABRIR } from './catalogo-modelos.ts' // el catálogo de modelos
import { bajandoAgente } from './agentes.ts'
import { conectandoOtro } from './proveedores.ts'
import { proveedorDe } from '../shared/providers.ts'
import { conectandoCodex } from './cuenta-codex.ts'
import { conectando } from './cuenta.ts'
import { conectandoOpenCode } from './cuenta-opencode.ts'
import { articulos } from './articulos.ts' // dónde publica la card de artículos
import { recortes } from './recortes.ts' // recortar los clips de un video y rearmarlo
import { cancelar, proyectosExportando } from './recortes/exportar.ts'
import { carpetasRenderizando, cerrarVigilantesOciosos, esperaDe, queFalta } from './etapas.ts' // panel de etapas
import { trabajaEnPieza, videosDe } from './piezas.ts' // de comunidad y recortes
import { folderOf } from './carpetas.ts'
import { CARPETA_MUSICA } from './video-de-imagen.ts'
import { cerrarMotoresOciosos } from './motor.ts'
import { modelos3d } from './modelos3d.ts' // modelos 3D
import { modelos3dAcciones } from './modelos3d-acciones.ts' // modelos 3D
import { miniaturas } from './miniaturas.ts' // panel de etapas
import { previas } from './previas.ts' // previas de las cards
import { radar } from './radar/index.ts' // radar
import { comunidad, llaveDelCreador } from './comunidad.ts' // comunidad
import { permite } from './permisos.ts' // permisos: lo del creador
import { enVivo } from './en-vivo.ts' // clips en vivo
import { subtitulos } from './subtitulos.ts' // subtítulos
import { websockets } from './ws.ts' // el WebSocket /ws y el dictado en vivo
import { redes } from './redes/index.ts' // redes
import { voz } from './voz/index.ts' // voz de AI Studio
import { flow } from './flow/index.ts' // Google Flow
import { registroDeImagen } from './flow/hilo-imagen.ts' // el chat de una imagen del estudio
import { imagenCodex } from './imagen-codex.ts' // imágenes con ChatGPT, para el estudio
import { quitarFondo } from './flow/recorte.ts' // «Quitar fondo» del editor de imágenes
import { prepararPrompt } from './prompt-imagen.ts' // el agente de «Prompt» del estudio de Imágenes
import { pendientes } from './borrar-hilo.ts'
import { iniciarImagenes } from './papelera-imagenes.ts' // borrar imágenes con deshacer, y sus nombres
import { youtube } from './youtube.ts'
import { direccionDe, peticionDeConfianza, puerta } from './origen.ts'
import { actualizarYtDlp, BANDERAS, instalandoAlgo, pythonHermitEntero, rutaPythonHermit } from './requisitos.ts'
import { espacio } from './espacio.ts' // espacio en disco
import { equipo } from './equipo.ts' // tu equipo
import { licencia } from './licencia.ts' // suscripción
import { Sessions } from './sessions.ts'
import { mantenerVoz } from './voz-viva.ts'
import { carpetaTrabajo } from './trabajo.ts'
import { eventosEnVivo } from './eventos-en-vivo.ts'
import { carpetaSkill, configClaudeDev, enlazarSkills, enlazarSkillsCodex, SKILLS, skillRef } from './skills.ts'
import { cardsDe } from './cards.ts'
import { interfaz } from './interfaz.ts'
import { cargarPreciosCodex } from './precios.ts'
import { rutaPython } from './medios.ts'
import { despachar } from './rutas.ts' // las rutas de /api, en orden
import type { Contexto } from './rutas/contexto.ts'
import { tabla } from './rutas/tabla.ts'

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// La versión de la app, para la barra de estado. Si el package.json no está (un empaquetado raro), no se muestra.
const VERSION = (() => {
  try {
    return (JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8')) as { version?: string }).version ?? ''
  } catch {
    return ''
  }
})()
// Lo primero, antes de crear nada en `data/`: por lo que hay en ella se sabe si ya se usaba, y entonces sigue en español.
arrancarIdioma(APP, { decidido: decididoPorLaVentana() })
const PORT = Number(process.env.PORT ?? 4848)
// Las cards de cards.json y las tuyas, leídas una vez y releídas si cambian (`server/cards.ts`).
const { CARDS, CARDS_TUYAS, cards, cardsVisibles, olvidarCards, vigilarCards } = cardsDe(APP)
const ATTACHMENTS = join(APP, 'data', 'attachments')
/** Código de salida que le pide a `scripts/start.mjs` que vuelva a levantar el servidor. */
const RESTART = 75
/** El puerto está tomado por otra aplicación: start.mjs no lo reintenta y Electron dice qué pasó. */
const PUERTO_OCUPADO = 76
// Los scripts de las skills buscan aquí los procesos del Python de Hermit (`hermit.py` de video-base, y `voz_viva.py` y
// `vectores_vivo.py`, que copian su búsqueda).
process.env.HERMIT_PROCESOS ??= join(APP, 'python', 'procesos')
// Y aquí las skills (`video-base`, la suya).
process.env.HERMIT_SKILLS ??= SKILLS
// Y la biblioteca de música (`data/musica/`): los agentes la ven si el usuario pide una pista en el chat.
process.env.HERMIT_MUSICA ??= CARPETA_MUSICA
// Y aquí, este servidor: el MCP de la voz (`server/voz/mcp.mjs`) y los scripts que piden algo a Hermit.
process.env.HERMIT_URL = `http://127.0.0.1:${PORT}`
if (VENTA) {
  // La app que se vende trae sus skills: las enlaza en ~/.claude/skills, donde las busca Claude, y Codex las lee de esas
  // mismas carpetas, no de copias suyas.
  enlazarSkills(APP)
  enlazarSkillsCodex(APP)
} else {
  // Desde el repo, Claude usa su propia configuración con las skills del repo (`SKILLS`), y ~/.claude queda para la
  // Hermit instalada en esta computadora. A Codex se le pasa siempre la ruta de la skill.
  process.env.CLAUDE_CONFIG_DIR ??= configClaudeDev(APP)
}
// Y su clave: la cuenta gratis de la comunidad o el apoyo, que quita el recordatorio. Hermit abre sin ella.
const suscripcion = VENTA ? licencia(APP) : undefined // suscripción

/** Barra lateral: el avance de cada video, que oye lo que se manda para saber cuándo mirarlo. Nace después que los hilos. */
let avance: ReturnType<typeof avances> | undefined
// El WebSocket `/ws` (`server/ws.ts`): lo que pasa en los hilos llega a cada ventana, y el avance lo oye.
const { broadcast, suscripciones, escuchar } = websockets((msg) => avance?.oir(msg))

const eventos = eventosEnVivo((sessionId, from, events) => broadcast({ type: 'events', sessionId, from, events }))
const sessions = new Sessions(
  join(APP, 'data', 'sessions'),
  eventos,
  (session) => broadcast({ type: 'session', session }),
  (sessionId) => broadcast({ type: 'removed', sessionId }),
  // Lo que va escribiendo un `Write` solo lo pintan el estudio y el panel de etapas: a los demás hilos no se les manda.
  (sessionId, draft) => conEtapas(sessionId) && broadcast({ type: 'draft', sessionId, draft }),
  undefined,
  // Si el agente cierra su turno con el video a medias, Hermit le pide que siga (`sinAcabar`).
  (meta) => {
    const card = cards().find((c) => c.id === meta.cardId)
    return card ? queFalta(meta, card) : undefined
  },
  // Lo que espera al usuario (su voz, su grabación): sin eso no se abre un turno nuevo.
  (meta) => {
    const card = cards().find((c) => c.id === meta.cardId)
    return card ? esperaDe(meta, card) : undefined
  }
)

/** Si el hilo tiene estudio (su card declara `etapas`): solo ahí se enseña lo que va escribiendo. */
const conEtapas = (id: string) => !!cards().find((c) => c.id === sessions.meta(id)?.cardId)?.etapas?.length
sessions.esVideo = (meta) => esDeVideo(cards().find((c) => c.id === meta.cardId))
sessions.cardDe = (meta) => principalDe(cards(), meta.cardId)
sessions.sinHerramientas = (meta) => cards().find((c) => c.id === meta.cardId)?.sinHerramientas
// Mientras un video trabaja, Whisper se queda cargado: el primero que empieza lo carga, antes de que sus agentes llenen la memoria.
setInterval(() => {
  if (sessions.videosTrabajando()) void mantenerVoz(SKILLS)
  const abiertas = [...suscripciones.values()].flatMap((id) => {
    const meta = id && sessions.meta(id)
    return meta ? [meta] : []
  })
  cerrarMotoresOciosos(abiertas.map(folderOf))
  cerrarVigilantesOciosos(
    [...abiertas, ...sessions.list().filter((s) => s.running || s.background?.length)].map((s) => s.cwd)
  )
}, 60_000).unref()

// Dónde escribe Hermit ahora mismo sin agente. Es la única lista: todo lo que borra archivos de los videos pregunta por
// ella con `seEscribe` (`server/carpetas.ts`), `ocupado` cuenta lo mismo, y la lista de lo que cambió en un turno dice
// con ella que Hermit escribía a la vez.
const escribiendo = () => [...carpetasRenderizando(), ...proyectosExportando(), ...subtitular.subtitulando()]
sessions.cambios.escribiendo = escribiendo

// Las imágenes que el panel de etapas enseña en rejilla, en pequeño. También las usan las galerías y las tarjetas de
// «Mis publicaciones», para no bajar una foto de varios MB a un cuadro de 300 px.
const { miniatura, cuadro, previa: fotoPrevia } = miniaturas(join(APP, 'data', 'miniaturas')) // panel de etapas
// Publicar los videos verticales terminados en TikTok, Instagram, Facebook y YouTube Shorts, y los largos en YouTube.
// La app que se vende aún no publica. El canal de YouTube se conecta una vez (aquí abajo) y las dos cosas lo comparten.
const subirLargos = youtube(
  APP,
  sessions,
  cards,
  `http://127.0.0.1:${PORT}/api/youtube/oauth`,
  undefined,
  () => catalogo.modelos(),
  undefined,
  escribiendo
)
const publicar = redes(APP, sessions, cards, broadcast, miniatura, fotoPrevia, subirLargos?.lectura, escribiendo) // redes

// Cada card de estilo enseña su último video terminado o su última imagen, en pequeño.
const previa = previas(join(APP, 'data', 'previas'), cards, sessions) // previas de las cards
// Ideas para YouTube: investigar el nicho de un canal y que Claude proponga videos con evidencia. Solo la copia
// del creador la tiene en la app que se vende (`server/permisos.ts`); en desarrollo, siempre.
const idear = permite('ideas') ? ideas(APP, sessions, broadcast, subirLargos?.lectura, cards) : undefined // ideas
// La biblioteca de modelos 3D que llenan los videos, para verla: la de la skill que usan los agentes, que es donde guardan.
const biblioteca3d = modelos3d(carpetaSkill('modelos-3d') ?? join(APP, 'skills', 'modelos-3d'), {
  python: rutaPython
}) // modelos 3D
// «Importar .glb» y «Nuevo modelo», en la misma biblioteca.
const acciones3d = modelos3dAcciones({
  sessions,
  skillRef,
  modelo: (p) => {
    const modelos = catalogo.modelos()
    const m = modelos.find((x) => x.id === p.model) ?? modelos.find((x) => proveedorDe(x.id) === 'claude') ?? modelos[0]
    return m && { model: m.id, effort: m.id === p.model && p.effort ? p.effort : m.defaultEffort }
  },
  adjuntos: ATTACHMENTS,
  biblioteca: carpetaSkill('modelos-3d') ?? join(APP, 'skills', 'modelos-3d'),
  trabajo: join(carpetaTrabajo(APP), 'modelos-3d'),
  python: rutaPython
}) // modelos 3D
// El buscador propio de noticias de tecnología: lee sus fuentes en segundo plano y las skills buscan ahí.
const noticias = radar(APP) // radar
// La comunidad: lo que la gente hace con Hermit y cómo. Entra cada cliente con su licencia, y el creador con su llave,
// también desde su copia instalada (publica en Anuncios); un cliente no la tiene.
const comunidadApi = comunidad(APP, {
  credencial: () => llaveDelCreador() ?? suscripcion?.credencial(),
  sessions,
  video: (ruta) =>
    cards()
      .flatMap((c) => (esDeVideo(c) ? videosDe(c, sessions) : []))
      .find((v) => v.ruta === ruta),
  cuadro,
  avisar: broadcast
}) // comunidad
// El live de la página Clips: buffer circular, transcripción rolling y clips con el hacer.py de la card.
const enVivoApi = enVivo(APP, broadcast) // clips en vivo
// Los subtítulos de un video terminado, desde su Entrega: con el transcriptor local y FFmpeg, sin agente.
const subtitular = subtitulos({
  carpeta: (id) => {
    const meta = sessions.meta(id)
    return meta && conEtapas(id) ? folderOf(meta) : undefined
  },
  idioma: (id) => sessions.meta(id)?.idioma,
  scripts: join(carpetaSkill('video-base') ?? join(APP, 'skills', 'video-base'), 'scripts'),
  python: rutaPythonHermit,
  banderas: BANDERAS
}) // subtítulos
// En qué fase va cada video y cuántas etapas lleva, para la barra lateral.
avance = avances(sessions, cards, broadcast)
// Opciones → Espacio en disco: lo que dejan los videos y ya no hace falta. Lo seguro lo borra solo, cada 6 horas.
const disco = espacio({
  app: APP,
  sessions,
  cards,
  ocupado,
  escribiendo,
  python: () => pythonHermitEntero(APP)
}) // espacio en disco
// Opciones → Tu equipo: con qué transcribe la voz y cuánto tarda cada cosa en esta computadora.
const maquina = equipo({ app: APP, ocupado }) // tu equipo
// La voz de los videos, que los agentes piden a Hermit y Hermit genera en AI Studio con la cuenta de Google del usuario.
const narrar = voz(
  APP,
  (hilo) => sessions.encargoDe(hilo),
  (hilo) => sessions.meta(hilo)?.idioma
) // voz de AI Studio
// La card «Artículos»: la API del blog de cada quien y su Cloudinary, en `data/articulos.json`.
const blog = articulos(APP)
// El editor de recortes de los videos de clips: quita ruidos del arranque/final de cada `esc-NN.mp4` y los une con
// transiciones; el rearme corre `unir.py` en segundo plano.
const recortesApi = recortes(
  APP,
  cards,
  sessions,
  (ruta) => trabajaEnPieza(cards(), sessions, ruta),
  () => {
    const modelos = catalogo.modelos()
    return modelos.find((m) => proveedorDe(m.id) === 'claude')?.id ?? modelos[0]?.id ?? ''
  },
  broadcast
)
// Las imágenes y videos de Google Flow, con esa misma cuenta y en ese mismo Edge.
const generarFlow = flow(
  APP,
  narrar.google,
  {
    // El estudio de Imágenes: ChatGPT, quitar el fondo aquí, su chat y el agente que escribe el pedido.
    chatgpt: imagenCodex,
    quitarFondo: (referencia, marcas) => quitarFondo(APP, referencia, marcas),
    registrar: registroDeImagen(sessions, join(APP, 'data', 'imagenes')),
    preparar: prepararPrompt(() => catalogo.modelos())
  },
  undefined,
  (hilo) => sessions.encargoDe(hilo)
) // Google Flow
// Lo que quedó apartado para borrar (`server/borrar-hilo.ts`) y no se pudo (un archivo en uso): se reintenta al arrancar.
const porBorrar = pendientes(join(APP, 'data', 'por-borrar.json'))
void porBorrar.reintentar()
// Las imágenes que quedaron apartadas para «Deshacer» (`server/papelera-imagenes.ts`) cuando Hermit se cerró o se cayó:
// a la papelera del sistema. Las del estudio y las de las cards que hacen imágenes.
void iniciarImagenes(APP, [
  join(APP, 'data', 'imagenes'),
  ...cards()
    .filter((c) => c.produce === 'imagen')
    .map((c) => c.cwd)
])

// Si el agente (o tú) edita cards.json o «Nuevo estilo» hizo uno, las cards se actualizan solas.
vigilarCards(broadcast)

/** Las cuentas que se están conectando: reiniciar lo cortaría, pero no es trabajo que se pierda al cerrar Hermit. */
function conectandoCuenta() {
  return conectando() ?? conectandoCodex() ?? conectandoOpenCode() ?? conectandoOtro()
}

/** Lo que trabaja ahora: lo que se dice antes de cerrar Hermit (`electron/cierre.ts`). */
function trabajos(): string[] {
  const t = textos('base')
  return [
    sessions.anyRunning() && t.agenteTrabajando,
    publicar?.ocupado(), // redes: una subida o un texto a medias
    subirLargos?.ocupado(),
    idear?.ocupado(), // ideas: una investigación en curso
    narrar.ocupado(), // voz de AI Studio: una a medias
    generarFlow.ocupado(), // Google Flow: un pedido a medias
    acciones3d.ocupado(), // modelos 3D: una importación a medias
    enVivoApi.ocupado(), // clips en vivo: el live grabando o un clip renderizando
    carpetasRenderizando().length > 0 && t.renderizando,
    proyectosExportando().length > 0 && t.exportando,
    subtitular.ocupado(), // subtítulos: uno a medias
    maquina.ocupado(),
    instalandoAlgo(),
    bajandoAgente()
  ].filter((x): x is string => !!x)
}

/** Por qué ahora no se puede reiniciar el servidor: lo cortaría a medias. `null` si nada trabaja. */
function ocupado(): string | null {
  return trabajos()[0] ?? conectandoCuenta()
}

/** Vuelve a levantar el servidor (lo hace scripts/start.mjs), con lo que haya cambiado. Los agentes se retoman al volver. */
function reiniciar() {
  sessions.closeAll()
  enVivoApi.cerrar() // el live de Clips: su ffmpeg y su transcriptor no quedan huérfanos
  process.exit(RESTART)
}

/** Hermit se cierra: lo mismo que al reiniciar, y los exports, que fuera de Windows corren en su propio grupo. */
function cerrar() {
  sessions.closeAll()
  enVivoApi.cerrar()
  for (const proyecto of proyectosExportando()) cancelar(proyecto)
  // Quien atienda la señal desde JavaScript (Vite lo hace) no podrá en `esperarCorte`, y la ventana corta en cuanto se le
  // contesta: sin él, la señal corta en el acto.
  for (const senal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.removeAllListeners(senal)
}

/**
 * Ya cerrado, no atiende nada más: la ventana corta el servidor con todo lo que lanzó (`detener` de `electron/main.ts`; en
 * Windows, solo se puede con el servidor aún vivo). Quieto, porque un agente que se apaga anotaría su turno como acabado
 * y su hilo no seguiría al volver a abrir. Si nadie lo corta, sale solo.
 */
function esperarCorte() {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000)
  process.exit(0)
}

// Los modelos de cada agente (`server/catalogo-modelos.ts`): se piden `TRAS_ABRIR` después de escuchar.
const catalogo = catalogoModelos(broadcast)
// Codex no da dólares: sus precios de la API se bajan con cada versión de Codex (server/precios.ts).
void cargarPreciosCodex(APP)

/**
 * Lo que las rutas de `/api` (`server/rutas/tabla.ts`) usan de aquí. Lo que cambia mientras el servidor corre (los
 * modelos, si se están pidiendo, el avance y las cards leídas) va por getters y funciones, nunca copiado.
 */
const contexto: Contexto = {
  APP,
  VERSION,
  CARDS,
  CARDS_TUYAS,
  ATTACHMENTS,
  sessions,
  cards,
  cardsVisibles,
  olvidarCards,
  get modelos() {
    return catalogo.modelos()
  },
  get cargandoModelos() {
    return catalogo.cargandoModelos()
  },
  pedirModelos: catalogo.pedirModelos,
  get avance() {
    return avance
  },
  broadcast,
  conEtapas,
  credencialDictado,
  ocupado,
  trabajos,
  escribiendo,
  reiniciar,
  cerrar,
  esperarCorte,
  miniatura,
  cuadro,
  fotoPrevia,
  porBorrar,
  disco,
  maquina,
  narrar,
  generarFlow,
  blog,
  enVivoApi,
  publicar,
  subirLargos,
  previa,
  idear,
  acciones3d,
  biblioteca3d,
  subtitular,
  noticias,
  comunidadApi,
  recortesApi
}
const rutas = tabla(contexto)

const server = createServer()
// La interfaz, con su CSP (`server/interfaz.ts`): Vite en el repo, la ya armada en la que se vende.
const servirInterfaz = await interfaz(APP, server)

/**
 * Solo atiende a la propia app y a lo que corre en esta computadora fuera del navegador (curl, los scripts de las skills).
 * Escuchar en 127.0.0.1 no basta: cualquier página abierta en el navegador puede mandar peticiones a localhost, y aquí
 * una petición lanza un agente con todos los permisos. `Host` corta el DNS rebinding; `Sec-Fetch-Site` y `Origin`, las
 * peticiones que vienen de otra página.
 */
function deConfianza(req: IncomingMessage): boolean {
  return peticionDeConfianza(req, PORT)
}

server.on('request', async (req, res) => {
  if (!puerta(req, res, PORT)) return responderError(res, falla(403, 'base', 'soloSuVentana'))
  const url = direccionDe(req, `http://${req.headers.host}`)
  if (!url) return responderError(res, falla(400, 'base', 'direccionIlegible'))
  try {
    if (url.pathname.startsWith('/api/')) {
      if (suscripcion && (await suscripcion.api(req, res, url))) return // suscripción
      if (await despachar(rutas, req, res, url)) return
    }
  } catch (error) {
    return responderError(res, error)
  }
  servirInterfaz(req, res)
})

/** Con qué se dicta: la cuenta de esta computadora, o la llave del creador en la suya. */
function credencialDictado() {
  return llaveDelCreador() ?? suscripcion?.credencial()
}
// Los upgrades de `/ws` y del dictado (`server/ws.ts`), después de las peticiones y del HMR de Vite, como antes.
escuchar(server, deConfianza, credencialDictado)

// `localhost` también por IPv6 (::1), que Windows prueba primero: sin nadie escuchando ahí, cada conexión de curl o de un
// agente esperaba unos 200 ms antes de probar 127.0.0.1. Las conexiones van al mismo servidor. Sin IPv6, queda 127.0.0.1.
const v6 = servidorTcp((socket) => server.emit('connection', socket))
v6.on('error', () => {})
v6.listen(PORT, '::1')
// Sin manejador, un EADDRINUSE saldría como excepción suelta y start.mjs lo reintentaría tres veces antes de rendirse.
server.on('error', (e) => {
  if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error(`El puerto ${PORT} está ocupado por otra aplicación. Ciérrala y vuelve a abrir Hermit.`)
    process.exit(PUERTO_OCUPADO)
  }
  throw e
})
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Hermit en http://localhost:${PORT}`)
  setTimeout(catalogo.empezar, TRAS_ABRIR)
  // yt-dlp al día, una vez al día: se mira cada hora por si a esa hora trabajaba algo.
  const ytDlp = () => void actualizarYtDlp(APP, () => !ocupado())
  setTimeout(ytDlp, 30_000)
  setInterval(ytDlp, 3_600_000).unref()
})
