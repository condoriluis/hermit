import type { IdiomaPieza } from '../idioma.ts'
import { textos } from '../textos/index.ts'

/** Lo que produce una card. Sin `produce` no produce nada: es una herramienta («Nuevo estilo»). */
export type Produce = 'video' | 'articulo' | 'imagen' | 'presentacion' | 'publicacion'

/** Si esta card produce videos: su galería, sus redes y su formato son cosa de los videos, no de tener etapas. */
export const esDeVideo = (card?: Card) => card?.produce === 'video'

/** Una card de la pantalla de inicio. Si trae `skill`, el primer mensaje de cada sesión la invoca. */
export interface Card {
  id: string
  title: string
  description: string
  /**
   * Lo mismo en inglés, que solo lee el servidor: a la ventana la card ya le llega en el idioma de la app
   * (`cardEnPantalla`, `server/cards.ts`). Lo que falte sale en español, como en una card tuya.
   */
  en?: CardEnIngles
  /** Nombre de la carpeta de la skill en `SKILLS` (`server/skills.ts`). */
  skill?: string
  /** Carpeta donde trabaja el agente. `{app}` es la carpeta de Hermit. Si falta, es `<trabajo>/<id>` (`carpetaTrabajo`). */
  cwd: string
  /**
   * Otras carpetas donde esta card puede dejar videos terminados (`*-video.mp4`), además de las de `cwd`: la card
   * `imagenes` las usa para los videos de las imágenes del estudio de Imágenes (`data/imagenes/videos`). `{app}` se
   * resuelve como en `cwd`.
   */
  videosExtra?: string
  icon?: string
  /**
   * La imagen de muestra del estilo, `estilos/<nombre>.webp` de `web/public`: quieta, la card enseña siempre esta. Su
   * último video rueda encima al pasar el ratón o llegar con el teclado y, si no hay, sale qué hace el estilo. Una card
   * tuya puede usar una de las de Hermit; otra ruta no cuenta, y la card queda como sin ella (`web/src/AppEstante.tsx`).
   */
  muestra?: string
  /** Lo que produce esta card. Manda sobre sus `etapas`: la galería de videos, sus redes y su «Mis videos» miran esto. */
  produce?: Produce
  /** Con varios enlaces, un video por enlace, cada uno en su hilo. */
  lote?: LoteConf
  /** Los pasos de su trabajo. Si dicen su `fase`, el hilo se ve en el estudio de video (`Estudio.tsx`). */
  etapas?: Etapa[]
  /** Si arma el video por escenas: la fase Video del estudio es entonces un editor de escenas, y estos son sus archivos. */
  editor?: EditorConf
  /** Los modelos del modo «Optimizado»: lo que medimos como mejor en cada tarea. */
  modelos?: ModelosConf
  /** Un estilo que hiciste con «Nuevo estilo» (`data/tus-cards.json`): lo pone el servidor. Se borra también en la venta. */
  tuya?: boolean
  /**
   * La voz del video. Sin esto, un estilo (con `produce: 'video'`) deja elegir en el compositor entre mandarla tú o que el agente la
   * genere en AI Studio (`shared/voz.ts`). `false`: no hay qué elegir, la voz es tu grabación a cámara o la de cada clip
   * de Veo (la frutinovela). `propia`: cómo la
   * hace el estilo si no eliges AI Studio, cuando no es mandándola tú.
   */
  voz?: false | { propia: string }
  /**
   * Sabe ponerle música de fondo bajo la voz (`video-base/scripts/musica.py`): el compositor deja elegirla y manda la
   * línea `Música:` (`lineaMusica`). Apagada si no la eliges (salvo `musicaDeSerie`); la card recuerda la última elección.
   */
  musica?: true
  /**
   * Además de la música sintetizada, acepta una pista concreta de la biblioteca de Hermit (`data/musica/`): el
   * compositor ofrece «Automática» (la elige el agente según el tema), «Sin música» y cada pista por categoría, y la
   * línea `Música:` lleva su nombre o su ruta. Sin esto, la música es solo la sintetizada del estilo.
   */
  musicaPistas?: true
  /**
   * Su estilo lleva música de serie (Stickman): sin elegir, el selector empieza en «Automática», que es lo que hace, y
   * «Sin música» la quita.
   */
  musicaDeSerie?: true
  /**
   * Su video se arma con clips de Google Flow (`generar_video`, gastan créditos): el compositor deja elegir el modelo
   * en «Clips» y la línea `Duración:` habla de repartir clips de 8 s. Sin esto, la card arma su video con material de
   * archivo, un mundo 3D o imágenes fijas: no hay clips que elegir ni que repartir (`video-base/DURACION.md`).
   */
  clips?: boolean
  /**
   * Los formatos que hace su estilo, si no son todos los de su clase: Stickman solo se dibuja en vertical y las
   * presentaciones solo se exportan en horizontal. El compositor ofrece estos, y con uno solo no pregunta
   * (`formatosDe`, `shared/encargo.ts`). Sin esto, todos.
   */
  formatos?: ('vertical' | 'horizontal')[]
  /**
   * En qué idiomas hace sus piezas. Sin esto, solo en español. Con dos, el compositor deja elegir y el primer mensaje
   * lleva la línea `Idioma:`; su skill enlaza `video-base/IDIOMA.md` (lo mira `npm run comprobar-skills`).
   */
  idiomas?: IdiomaPieza[]
  /**
   * Una misma card con personajes de distinta clase: el compositor deja elegir el elenco y el primer mensaje lleva la línea
   * `Elenco:` con su archivo (`<skill>/elencos/<id>.md`). Un elenco con `card` trabaja con esa otra card, que entonces no
   * sale en el inicio (`shared/elencos.ts`); sin ella, con esta.
   */
  elencos?: Elenco[]
  /**
   * Lo que el agente de Claude de esta card no ve: herramientas (`NotebookEdit`, `mcp__21st__bookmark`) o servidores MCP
   * enteros (`mcp__openseo`), también los del usuario. Sale de lo que sus hilos nunca usaron: menos herramientas
   * ofrecidas, menos contexto en cada mensaje.
   */
  sinHerramientas?: string[]
  /**
   * Solo la ve y la usa el creador de Hermit (`server/permisos.ts`): en la app que se vende no le llega a nadie más,
   * ni puede abrir un hilo con ella. En desarrollo todo se ve, como siempre.
   */
  soloCreador?: boolean
}

/** Un elenco de una card (`elencos`). Su `id` nombra su archivo y no se traduce. */
export interface Elenco {
  id: string
  nombre: string
  card?: string
}

/** Los textos en inglés de una card. Las etapas y las tareas van por su `nombre`, que es su id y no se traduce. */
export interface CardEnIngles {
  title?: string
  description?: string
  voz?: { propia?: string }
  /** El nombre de cada elenco, por su id. */
  elencos?: Record<string, string>
  etapas?: Record<string, { nombre?: string; espera?: string }>
  modelos?: { principal?: string; tareas?: Record<string, { nombre?: string; para?: string; medido?: string }> }
}

/** Un modelo con su esfuerzo. `medido` dice dónde se midió; sin él, es el de por defecto. */
export interface ModeloTarea {
  model: string
  effort: string
  medido?: string
}

/**
 * `principal` es el del hilo (un id del catálogo, como `claude-opus-5-5`). `tareas` son sus subagentes, con el nombre
 * con que la skill los conoce y el modelo como lo pide la herramienta Agent (`opus`, `sonnet`, `haiku`): Hermit se los
 * pasa en la línea `Subagentes:` del primer mensaje.
 */
export interface ModelosConf {
  principal?: ModeloTarea
  /** `rotulo`: su nombre en el idioma de la app, que pone el servidor. */
  tareas?: (ModeloTarea & { nombre: string; rotulo?: string; para: string })[]
}

/**
 * Un lote: el compositor manda cada enlace a su propio hilo, con su carpeta ya nombrada. `prefijo` va delante del nombre
 * de la carpeta de cada video, de un lote o suelto (el reel la quiere `reel-…`).
 */
export interface LoteConf {
  prefijo?: string
}

/**
 * El editor de escenas: en la fase Video del estudio, el monitor y, en todas las fases, una línea de tiempo con los
 * párrafos, las escenas y la voz. Las rutas son relativas a la carpeta de la sesión; `cuadros` lleva `{id}` donde va el
 * id de cada escena.
 */
export interface EditorConf {
  /** Las escenas: `{ parrafos: [{ id, beats: [{ id, say, v }] }] }`. */
  guion: string
  /** Los tiempos: `{ duracion, parrafos: [{ inicio }], beats: [{ id, inicio, fin, palabras: [{ t, s, e }] }] }`. */
  linea?: string
  /** El video final, el render que se ve en el monitor. */
  video?: string
  /** El cuadro renderizado de cada escena: su miniatura en la línea de tiempo. */
  cuadros?: string
  /**
   * La vista en vivo: una página que reproduce el video sin renderizarlo, en el monitor. Habla con el estudio por
   * `postMessage`: recibe `{ vivo: 'ir', t }`, `{ vivo: 'play' }` y `{ vivo: 'pausa' }`; manda `{ vivo: 'listo',
   * duracion? }` al cargar y `{ vivo: 'tiempo', t, playing }` cuando cambia. Sin ella, el monitor enseña el render o nada.
   */
  vivo?: string
  /**
   * Lo que entra en el video final (`["guion.json", "src/**", "public/**"]`): si algo de aquí cambió después del render,
   * el final quedó viejo. Los que empiezan por `!` se quitan (lo que el propio final deja dentro de una entrada). Sin
   * `entradas`, solo cuenta el guion.
   */
  entradas?: string[]
}

/**
 * Una serie de video (`skills/video-base/series/<id>.md`, o de la skill): un formato fijo del canal, que elige solo su
 * tema. `GET /api/cards/<id>/series`; el nombre es el título del archivo.
 */
export interface Serie {
  id: string
  nombre: string
  /** Su archivo, desde la carpeta de las skills (`video-base/series/mitos.md`). */
  archivo: string
}

/**
 * Las marcas guardadas en la carpeta de trabajo de una card (una por canal): `marca.json`, la de siempre, y cada
 * `marcas/<nombre>.json`. `GET /api/cards/<id>/marcas`; el compositor deja elegir una si hay dos o más.
 */
export interface Marcas {
  /** Si existe `marca.json`: su nombre (el del noticiero o la cuenta del cierre), o '' si no trae. */
  base?: string
  /** Los nombres de `marcas/*.json`, que el compositor manda en la línea `Marca:`. */
  otras: string[]
}

/** Un archivo de una skill que ya no es como lo trae Hermit (`server/originales.ts`): cambiado o, con `borrado`, quitado. */
export interface CambioSkill {
  skill: string
  archivo: string
  borrado?: boolean
}

/**
 * `GET /api/cards/<id>/cambios`: lo que cambiaste en la skill de la card y en las bases que lee (video-base), y la copia
 * más nueva de lo que tenías antes de volver a la original o de actualizar, si hay. Sin la original a mano (en el repo),
 * `null`.
 */
export interface CambiosCard {
  cambios: CambioSkill[]
  copia?: string
}

/** Panel de etapas: un paso del trabajo de una card. Las rutas son globs relativos a la carpeta de la sesión. */
export interface Etapa {
  /** Su id: con él la conocen la skill, el agente y los videos guardados, así que no se traduce. */
  nombre: string
  /** El nombre que se enseña, en el idioma de la app: lo pone el servidor. Se lee con `rotuloDe` (`shared/etapas.ts`). */
  rotulo?: string
  /** La etapa está hecha cuando algo coincide con este glob. */
  listo: string
  /** Lo que el estudio enseña de ella: texto, imágenes, video o audio. Si cards.json no lo dice, lo de `listo`. */
  muestra?: string
  /** Si la etapa espera al usuario, lo que tiene que hacer. */
  espera?: string
  /** Su texto se lee en voz alta: el estudio le pone «Copiar», que lo copia sin el título ni los encabezados. */
  copiar?: boolean
  /**
   * En qué fase del estudio va: todos los estilos de video comparten las mismas cinco, en este orden, y cada uno reparte
   * en ellas sus etapas. Así cualquier video, de cualquier estilo (también los que vengan), se ve igual.
   */
  fase?: Fase
}

const IDS_FASES = ['idea', 'guion', 'sonido', 'video', 'entrega'] as const
export type Fase = (typeof IDS_FASES)[number]

/** Las fases del estudio de video, en su orden. El `nombre` es el del idioma de ahora: se lee al dibujar. */
export const FASES: readonly { readonly id: Fase; readonly nombre: string }[] = IDS_FASES.map((id) => ({
  id,
  get nombre() {
    return textos('estudio').fases[id]
  }
}))
