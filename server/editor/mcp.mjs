/**
 * MCP `editor` (F6): permite a cualquier agente inspeccionar la línea de tiempo (`GET /api/recortes/timeline`,
 * `GET /api/recortes/estado`) y aplicar acciones idempotentes y auditadas (`POST /api/recortes/acciones`) sin editar
 * `recortes.json` a ciegas. Van por `/api/`: el servidor solo despacha a sus rutas lo que empieza así, y lo demás es la
 * interfaz (`server/index.ts`); con `/timeline` a secas cada herramienta recibía la página y devolvía `{}`.
 * Las descripciones de abajo son lo que el agente lee para saber qué hace cada herramienta y cuándo usarla; las
 * acciones y sus campos son los de `AccionTimeline` (`shared/recortes-acciones.ts`).
 */
import { pedir, servirMcp } from '../mcp.mjs'

const HILO = process.env.HERMIT_HILO ?? ''

function queryDe(args) {
  const p = new URLSearchParams()
  const sesion = args?.sesion || (!args?.proyecto && !args?.ruta ? HILO : '')
  if (sesion) p.set('sesion', sesion)
  if (args?.ruta) p.set('ruta', args.ruta)
  if (args?.proyecto) p.set('proyecto', args.proyecto)
  if (args?.video) p.set('video', args.video)
  const q = p.toString()
  if (!q) throw new Error('Indica `proyecto`, `sesion` o `ruta` del video.')
  return q
}

/** Cuál de los videos de una carpeta con varios MP4 terminados. */
const VIDEO = {
  type: 'string',
  description:
    'Solo en una carpeta con varios MP4 terminados (los de «Clips»): el nombre de uno, sin `.mp4`. Cada uno tiene su línea de tiempo y su export. Sin él, el error dice cuáles hay.'
}

const HERRAMIENTAS = [
  {
    name: 'timeline_leer',
    description:
      'Lee la línea de tiempo de un video de clips tal como la ve el Editor (`GET /api/recortes/timeline`). Úsala antes de editar, para saber ids y tiempos. Devuelve `total` (segundos del video), `orden`, `clips` (cada `esc-NN` con su `duracion` y `finAuto`, el corte automático de `unir.py`; una fuente declarada lleva su `tipo`), `fuentes` (si el proyecto las declara: los videos e imágenes que añadió `addMedia`, con su `id`, `ruta` y `tipo`), `bloques` (lo que suena, en segundos de salida: `inicio`, `fin`, y `segs` en segundos de la fuente), `audios`, `textos`, `imagenes` (las que van encima del video, si hay: `id`, `src`, `desde` y `hasta` en segundos de salida, `x` e `y` del centro en partes del cuadro, `ancho` en partes de su ancho, `alto` en partes de su alto solo si se estiró, `rotacion`, `opacidad`, `fadeIn`, `fadeOut`, `keyframes`, `fila` y `falta: true` si su archivo ya no está: el export no sale hasta que se cambie o se quite), `efectos` (los que van encima del video, si hay: `id`, `tipo`, `desde` y `hasta` en segundos de salida, `params` solo con lo que no es lo de por defecto, y `fila`), `subtitulos` (los que quema el export, en segundos de salida: sin guardar, los automáticos, con `subtitulosAuto`; cada línea con `ancla` va con su clip al recortarlo o moverlo), `lineasVoz` (las líneas de la voz generada de cada escena con `voces/esc-NN.json`: `clip`, `indice`, `quien`, `texto`, `voz`, `sinRegenerar` si se cambió y su MP4 de voz aún no la lleva, y `tramos` en segundos de salida), `formato`, `exportar` y el `estado` del último rearme.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: {
          type: 'string',
          description: 'Carpeta del proyecto de video (con `clips/`). Opcional si se usa el hilo actual.'
        },
        sesion: { type: 'string', description: 'ID del hilo (por defecto el hilo actual si existe).' },
        ruta: { type: 'string', description: 'O ruta del MP4 generado.' },
        video: VIDEO
      }
    }
  },
  {
    name: 'timeline_estado',
    description:
      'Dice cómo va el rearme del video (`GET /api/recortes/estado`: corriendo, listo, error o interrumpido, con progreso y etapa) y las últimas 40 líneas del registro de `unir.py`. Úsala después de la acción `render` o cuando el usuario pregunte por una exportación.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: { type: 'string' },
        sesion: { type: 'string' },
        ruta: { type: 'string' },
        video: VIDEO
      }
    }
  },
  {
    name: 'timeline_acciones',
    description:
      'Edita el video como el Editor (`POST /api/recortes/acciones`): cada acción se guarda en `recortes.json`, queda en `revision/acciones.jsonl` y se ve al momento en el Editor abierto; «Rearmar» y `unir.py` la repiten. Úsala para toda decisión de montaje, en vez de banderas de `unir.py` o de escribir `recortes.json` a mano. Los tiempos de `trim` y `split` son segundos de la fuente del clip. Con `idempotencyKey`, una acción que ya se hizo con esa llave se salta; una que falló no, y se puede repetir. Tipos: `trim` {clipId, desde?, hasta?, quitar?: [a, b]} (dónde empieza y acaba el clip, o un pedazo que se quita; `hasta` manda sobre el corte automático) o {imagenId, desde?, hasta?} (entre qué segundos de salida se ve una imagen encima del video) o, igual, {efectoId, desde?, hasta?} (un efecto); `split` {clipId, t, enSalida?, transicion?, transicionDur?, transicionParams?}; `delete` {clipId | audioId | textoId | imagenId | efectoId, corteEn?}; `reorder` {orden}; `move` {clipId + indice | audioOffset, audioId + en | inicio | fin (`en`, dónde entra, en segundos de salida; `inicio` y `fin`, su tramo, en segundos de su fuente: una pista con `reversa` suena de `fin` a `inicio`, así que lo primero que se oye es su `fin`), textoId + desde | hasta, imagenId | efectoId + desde (con lo que dura)}; `duplicate` {clipId, nuevoId?, congelarEn?}; `detachAudio` {clipId, separar?, audioId?} (separa el audio como el Editor: una pista por tramo que suena, en su segundo de salida y con `reversa` si el clip va al revés, y el clip mudo; `separar: false` lo vuelve a enlazar); `setVolume` {clipId | audioId, volumen?, silencio?, ducking?}; `setFade` {clipId | audioId, fadeIn?, fadeOut?}; `setTransition` {clipId, transicion, transicionDur?, transicionParams?, corteEn?} (la unión con el clip que sigue o, con `corteEn`, la de ese corte de dentro. `transicion`: «fade» (Fundido), «fadeblack» (Fundido a negro), «fadewhite» (Destello), «empuje» (Empuje), «zoom» (Zoom), «desenfoque» (Desenfoque), «giro» (Giro), «latigazo» (Latigazo) o «» (corte, sin transición). Sin `transicionDur`, un tipo nuevo toma la duración suya y el que ya estaba conserva la que tenía; va de 0.15 a 2 s. `transicionParams` cambia solo los ajustes que trae: `curva` («suave», «lineal» o «pausada») en las cinco últimas; `dir` («izquierda», «derecha», «arriba» o «abajo», hacia dónde se va lo que sale) en Empuje y Latigazo, y solo «derecha» o «izquierda» en Giro; y `fuerza`, de 0 a 1, en Zoom, Desenfoque, Giro y Latigazo. Cambiar de tipo suelta los ajustes del de antes. En `split` valen igual); `setSpeed` {clipId, velocidad?, reversa?}; `addText` {texto, desde, hasta, id?, plantilla?, animacion?, x?, y?, escala?, color?, fondo?}; `setKeyframes` {clipId | imagenId, keyframes} (la lista entera, también los de las animaciones de un clip, que llevan `grupo`; los de una imagen encima: `t` en segundos desde que aparece, y `x`, `y` de -1 a 1, que se suman a su sitio, `escala` de 0.2 a 3, `rotacion` de -180 a 180, `opacidad` de 0 a 1 y `curva` «suave», «lineal» o «pausada»; `[]` los quita); `setAnimation` {clipId, animacion, dur?, quitar?} (una animación del clip, como «Animación» en el Editor. `animacion`: «acercar» (Acercar), «alejar» (Alejar), «golpe» (Golpe), «temblor» (Temblor) o «aparecer» (Aparecer), al empezar el clip, o «desvanecer» (Desvanecer), al acabar. `dur` va de 0.1 s a lo que dura el clip en la línea (si está partido, su primer bloque, o el último en Desvanecer); sin ella, una nueva toma la suya y la que ya estaba conserva la que tenía. Se suman varias, salvo Alejar con Acercar, Golpe o Aparecer: poner una quita la otra. `quitar: true` la quita); `render` {formato?, exportar?, soloAudio?, audioId?} (lanza el rearme; no corre mientras un agente trabaja en la carpeta del proyecto. Con `soloAudio` «wav» o «m4a» exporta solo el audio, sin video: la mezcla entera, con el master del MP4, en `out/<estilo>-<nombre>.<ext>`, o con `audioId` ese audio de la línea solo, con su recorte, volumen y fundidos y sin master, en `out/<estilo>-<nombre>-<audioId>.<ext>`; `timeline_estado` trae el archivo en `salidaAudio`); `setCover` {archivo} (una imagen .png, .jpg o .webp dentro de la carpeta del proyecto pasa a ser la portada: se escala y recorta a 1080×1920, o a 1280×720 en horizontal, en el archivo que `unir.py` pega como primer cuadro; la de antes va a la Papelera y el usuario puede deshacerlo en el Editor); `setVoiceLine` {clip, indice, texto?, quien?} (cambia una línea de `voces/<clip>.json`, desde 0: su texto o quién la dice, un personaje que ya esté en `voces/personajes.json`; no añade líneas ni personajes, y la línea queda sin regenerar); `regenVoiceLine` {clip, indice} (regenera solo el WAV de esa línea por la API de voz y vuelve a armar `revision/<clip>-voz.mp4`; espera a que termine y se niega mientras se exporta el video). Usa estas dos para corregir una línea de voz, no escribas `voces/*.json` a mano. `addMedia` {medio, ruta, indice?, en?, duracion?} añade un archivo que ya está dentro de la carpeta del proyecto (el `proyecto` que devuelve `timeline_leer`): `medio` «video» o «imagen» lo pone en la pista principal (en `indice`, en la unión que empieza en el segundo `en` o al final; un video entra entero o con `duracion`; una imagen, con `duracion` o lo que dura por defecto un video de «Pasar a video», y la respuesta dice cuánto), y «audio» lo pone en su fila desde el segundo `en` (0 sin él), con el volumen, el ducking y los fundidos cortos que la música lleva en el Editor. Devuelve el `id` nuevo, que sirve para `trim`, `move`, `delete` y `duplicate`; una imagen se alarga o acorta con `trim` {hasta}. Con `medio` «imagenSuperpuesta» la imagen (.png, .jpg, .jpeg o .webp, con su transparencia) va encima del video, desde el segundo `en` (0 sin él) y con `duracion` o lo que dura por defecto: en el centro, a medio cuadro de ancho, delante del video y de sus transiciones y detrás de los textos y los subtítulos; no parte ni alarga la pista principal. Su `id` (`img-1`…) sirve, como `imagenId`, para `move`, `trim`, `delete`, `setKeyframes` y `setImage`. `setImage` {imagenId, x?, y?, ancho?, alto?, rotacion?, opacidad?, fadeIn?, fadeOut?, fila?} cambia solo lo que trae: `x` e `y`, el centro, de -1 a 2 en partes del cuadro (0.5 es la mitad); `ancho`, de 0.01 a 4 en partes de su ancho; `alto`, de 0.01 a 4 en partes de su alto, solo para estirarla (`null` le devuelve la proporción del archivo); `rotacion`, de -180 a 180 grados, a la derecha; `opacidad`, de 0 a 1; `fadeIn` y `fadeOut`, de 0 a 10 s; y `fila`, de 0 a 23: la de más abajo (el número mayor) va delante. Un valor que no vale se niega. `addEffect` {efecto, desde?, hasta?, params?, fila?} pone un efecto encima del video entero, delante de las imágenes encima y detrás de los textos y los subtítulos, entre esos segundos de salida (desde 0 si no se dice); se queda en su segundo aunque se muevan los clips, y no alarga el video. `efecto`: «vineta» oscurece los bordes, 5 s si no se dice `hasta`, con `params` {intensidad?: de 0 a 1 (0.42), respira?: true para que lata despacio}; «cine» son las barras de cine, que entran en medio segundo y se quedan, 5 s, con {alto?: de 0.01 a 0.5, lo que tapa cada barra en partes del alto (0.11), color?: «#rrggbb» (negro)}; «estelas» son rayos que salen del centro y giran, para un corte o un golpe, 0.3 s, con {intensidad?: de 0 a 3, lo rápido que giran (1), color? (blanco)}; y «barrido» es una banda de luz inclinada que cruza el cuadro, para un corte, 0.33 s, con {color? (blanco)}. Estelas y barrido van sobre el corte: empiézalos unos 0.13 s antes. Para todo el video, `desde` 0 y `hasta` el `total` de `timeline_leer`. Devuelve su `id` (`ef-1`…), que sirve, como `efectoId`, para `move`, `trim`, `delete` y `setEffect`. `setEffect` {efectoId, params?, fila?} cambia solo los ajustes que trae; `fila`, de 0 a 23, como en una imagen. No es la «Viñeta» de los filtros de color de un clip. Un ajuste que no es de ese efecto o un valor que no vale se niega. `setSubtitles` {subtitulos: [{texto, inicio, fin}]} pone la pista de subtítulos entera, en segundos de salida: cada línea se ancla al clip que tiene debajo y se mueve con él; `[]` deja el video sin subtítulos. Úsala para corregir o rehacer subtítulos (parte de los de `timeline_leer`). `setSubtitleStyle` {estilo: {plantilla?, tamano?, color?, …}} cambia solo lo que pidas del estilo de los subtítulos; un valor que no vale se niega.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: { type: 'string' },
        sesion: { type: 'string' },
        ruta: { type: 'string' },
        video: VIDEO,
        accion: {
          type: 'object',
          description:
            'Una acción (si no se envía `acciones`): `tipo`, sus campos y una `idempotencyKey` opcional. Ejemplo: `{ "tipo": "trim", "clipId": "esc-03", "hasta": 7.6 }`.'
        },
        acciones: {
          type: 'array',
          items: { type: 'object' },
          description:
            'Varias acciones en orden, aplicadas en lote. Si una no vale, no se guarda ninguna y la respuesta trae el error. La voz (`regenVoiceLine`), la portada y el render van después de guardar: si uno falla, lo demás ya está hecho. Repite entonces el mismo lote con las mismas `idempotencyKey` y solo se hace lo que faltaba; una acción sin llave se haría otra vez.'
        }
      }
    }
  }
]

const LLAMADAS = {
  async timeline_leer(args = {}) {
    const data = await pedir(`/api/recortes/timeline?${queryDe(args)}`)
    return JSON.stringify(data, null, 2)
  },
  async timeline_estado(args = {}) {
    const data = await pedir(`/api/recortes/estado?${queryDe(args)}`)
    return JSON.stringify(data, null, 2)
  },
  async timeline_acciones(args = {}) {
    const destino = {
      ...(args.sesion || (!args.proyecto && !args.ruta && HILO) ? { sesion: args.sesion || HILO } : {}),
      ...(args.ruta ? { ruta: args.ruta } : {}),
      ...(args.proyecto ? { proyecto: args.proyecto } : {}),
      ...(args.video ? { video: args.video } : {})
    }
    if (!destino.sesion && !destino.ruta && !destino.proyecto) {
      throw new Error('Indica `proyecto`, `sesion` o `ruta` del video.')
    }
    const r = await pedir('/api/recortes/acciones', {
      ...destino,
      ...(args.accion ? { accion: args.accion } : {}),
      ...(Array.isArray(args.acciones) ? { acciones: args.acciones } : {})
    })
    return JSON.stringify(r, null, 2)
  }
}

servirMcp('editor', HERRAMIENTAS, LLAMADAS)
