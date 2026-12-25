/**
 * Lo que comparten el servidor de Flow (`server/flow/`), el compositor y sus pruebas: los modelos que ofrece, lo más que
 * gasta un pedido sin permiso, cómo se leen el costo y lo que baja, las líneas `Imágenes:` y `Clips:` del primer mensaje
 * y el reparto de los pedidos entre las cuentas de Google.
 */

export const MODELOS_IMAGEN = ['Nano Banana 2.1', 'Nano Banana 3', 'Nano Banana Pro', 'Nano Banana 2 Lite']
/**
 * Google Vids: Omni en el editor de Vids (`server/flow/vids.ts`), con las mismas cuentas y la misma fila que Flow. No
 * gasta créditos de Flow sino el cupo de video de Vids de cada cuenta, que es aparte (una cuenta gratis también tiene, y
 * Google no dice cuánto). Sale en 720p (1080p pide un plan de pago) y dura de 3 a 15 s.
 */
export const MODELO_VIDS = 'Google Vids · Omni'
export const esVids = (modelo: string) => modelo === MODELO_VIDS
export const SEGUNDOS_VIDS = { min: 3, max: 15, porDefecto: 8 }
/** Las imágenes que Vids toma como ingredientes («Imagen 1» a «Imagen 3» en el prompt): solo PNG y JPEG. */
export const INGREDIENTES_VIDS = 3

/** Flow retiró Veo 3.1 Fast, Veo 3.1 Quality y Omni 1.1 Flash el 5 de diciembre de 2026 (comprobado en su página el 3): ya no se ofrecen. */
export const MODELOS_VIDEO = ['Veo 3.1 - Lite', 'Omni 1.2 Flash', MODELO_VIDS]

/** Las proporciones de cada tipo, con el icono de su botón en Flow (el texto cambia con el idioma; el icono, no). */
export const FORMATOS_VIDEO: Record<string, string> = { '9:16': 'crop_9_16', '16:9': 'crop_16_9' }
export const FORMATOS_IMAGEN: Record<string, string> = {
  ...FORMATOS_VIDEO,
  '1:1': 'crop_square',
  '4:3': 'crop_landscape',
  '3:4': 'crop_portrait'
}

/** En el menú «Imágenes», ChatGPT (el `image_gen` de Codex). Lo demás que se elige ahí es un modelo de Flow. */
export const IMAGEN_CHATGPT = 'chatgpt'
/** En el menú «Imágenes», Gemini web (`gemini.google.com`): las imágenes con las mismas cuentas de Google, más rápido. */
export const IMAGEN_GEMINI = 'gemini'

/**
 * Con qué se generan las imágenes: lo elegido si se puede usar y, si no, ChatGPT o Flow, lo que esté conectado. Vacío si
 * no hay ninguno.
 */
export function imagenPosible(elegida: string, hay: { chatgpt: boolean; google: boolean }): string {
  if (
    elegida === IMAGEN_CHATGPT
      ? hay.chatgpt
      : elegida === IMAGEN_GEMINI
        ? hay.google
        : MODELOS_IMAGEN.includes(elegida) && hay.google
  )
    return elegida
  return hay.chatgpt ? IMAGEN_CHATGPT : hay.google ? MODELOS_IMAGEN[0] : ''
}

/** La línea del primer mensaje con lo elegido en el menú «Imágenes», que siguen las skills (`video-base/FLOW.md`). */
export function lineaImagenes(imagen: string): string {
  if (!imagen) return ''
  if (imagen === IMAGEN_CHATGPT) return 'Imágenes: con ChatGPT (Codex), no con Google Flow (video-base/FLOW.md).'
  if (imagen === IMAGEN_GEMINI)
    return 'Imágenes: genéralas con Gemini (`motor: "gemini"` en generar_imagen), no con Google Flow ni con ChatGPT (cómo, en video-base/FLOW.md).'
  return `Imágenes: genéralas en Google Flow con ${imagen}, no con ChatGPT (cómo, en video-base/FLOW.md).`
}

/** Los modelos de video en que Flow deja elegir la resolución (y la duración): Veo sale siempre en 720p y 8 s. */
export const MODELOS_OMNI = ['Omni 1.2 Flash']
export const esOmni = (modelo: string) => MODELOS_OMNI.includes(modelo)
/** Las de Omni, la primera por defecto. Flow pone 360p si no se elige, y se ve borroso al lado de Veo. */
export const RESOLUCIONES_OMNI = ['720p', '360p']

/**
 * Lo que se elige en el menú «Clips» (los estilos con clips) y lo que cuesta un clip de 8 s, del panel de Flow
 * (comprobado el 6 de noviembre de 2026, en una cuenta gratis).
 */
export const OPCIONES_CLIPS: Record<string, { modelo: string; resolucion?: string; creditos: number }> = {
  'Veo 3.1 - Lite': { modelo: 'Veo 3.1 - Lite', creditos: 10 },
  'Omni 1.2 Flash · 720p': { modelo: 'Omni 1.2 Flash', resolucion: '720p', creditos: 24 },
  'Omni 1.2 Flash · 360p': { modelo: 'Omni 1.2 Flash', resolucion: '360p', creditos: 8 },
  [MODELO_VIDS]: { modelo: MODELO_VIDS, creditos: 0 }
}

/** Lo que cuesta un clip de esa opción, para los menús: créditos de Flow, o el cupo de Vids. */
export const precioClip = (o: { modelo: string; creditos: number }) =>
  esVids(o.modelo) ? 'cupo de Vids, sin créditos' : `${o.creditos} créditos`

/**
 * La línea del primer mensaje con lo elegido en el menú «Clips». Lo eligió el usuario, así que el tope es lo que cuesta.
 * Sin elección, la skill usa el suyo.
 */
export function lineaClips(opcion: string): string {
  const o = OPCIONES_CLIPS[opcion]
  if (!o) return ''
  if (esVids(o.modelo))
    return `Clips: genéralos en Google Vids (Omni, 720p), que no gasta créditos de Flow (en generar_video, modelo "${MODELO_VIDS}"; video-base/FLOW.md).`
  const res = o.resolucion ? ` en ${o.resolucion}` : ''
  const params = `modelo "${o.modelo}"${o.resolucion ? `, resolucion "${o.resolucion}"` : ''} y tope ${o.creditos}`
  return `Clips: genéralos en Google Flow con ${o.modelo}${res}, ${o.creditos} créditos cada uno (en generar_video, ${params}; video-base/FLOW.md).`
}

/** Lo más que gasta un pedido si no se dice otro tope: alcanza para un clip de Lite (10) y de Omni 1.2 en 720p (24). */
export const TOPE_CREDITOS = 24

/** Lo que cuesta un video de cada modelo, para avisarlo antes de que el usuario autorice el gasto (Omni, en 720p). */
export const COSTO_VIDEO: Record<string, number> = { 'Omni 1.2 Flash': 24, 'Veo 3.1 - Lite': 10 }

/** Lo que dura el permiso para todos los clips de un hilo, y lo que puede gastar en total. */
export const PERMISO_CREDITOS = 200
export const PERMISO_MS = 30 * 60_000

/**
 * Cómo llama Flow a sus créditos en el panel, según el idioma de la cuenta: «créditos», o «puntos» en el español de
 * España («La generación consumirá 10 puntos», visto el 3 de noviembre de 2026).
 */
export const PALABRA_CREDITOS = /cr[eé]dit|puntos?\b|points?\b/i

/**
 * Los créditos que costará lo elegido, del panel de Flow («La generación usará 10 créditos», en el idioma de la cuenta).
 * `null` si no lo dice: sin saber el costo no se genera.
 */
export function creditosDe(texto: string): number | null {
  const renglon = texto
    .split('\n')
    .filter((r) => /\d/.test(r) && PALABRA_CREDITOS.test(r))
    .at(-1)
  const n = renglon?.match(/\d+/)?.[0]
  return n === undefined ? null : Number(n)
}

/**
 * Lo que le queda a una cuenta, del menú de su cuenta en Flow: sus créditos (los de Google Flow más los de IA) y cuándo
 * vuelven (ms). `renueva`: los 50 de cada día, en una cuenta gratis. `delMes`: los de su plan, en una de pago (200 al
 * mes en Plus, 1.000 en Pro); a esa también le llegan los 50 de cada día, pero Flow no le dice a qué hora.
 */
export interface Saldo {
  creditos: number
  renueva?: number
  delMes?: number
}

/** Lo que puede separar la hora que dice Flow de la de ahora en una cuenta sin gastar (redondeo de minutos). */
const HOLGURA = 5 * 60_000

/** Los idiomas en que se busca la fecha de «Se restablece el 24 dic a las 15:55»: Flow la escribe con `Intl`, día y mes corto. */
const FECHAS = ['es', 'en', 'pt-BR', 'pt-PT', 'fr'].map(
  (l) => new Intl.DateTimeFormat(l, { month: 'short', day: 'numeric' })
)

/** El día que dice el renglón, de hoy a un año: el primero que, escrito como lo escribe Flow, está en él. */
function diaDe(renglon: string, ahora: number): Date | null {
  for (let i = 0; i <= 366; i++) {
    const d = new Date(ahora)
    d.setDate(d.getDate() + i)
    // Entero: «4 dic» no es el «24 dic».
    const esta = (f: Intl.DateTimeFormat) =>
      new RegExp(
        `(?<!\\d)${f
          .format(d)
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\s+/g, '\\s+')}(?!\\d)`,
        'i'
      ).test(renglon)
    if (FECHAS.some(esta)) return d
  }
  return null
}

const HORA = /(\d{1,2})\s*[:h]\s*(\d{2})\s*(?:([ap])\.?\s*m\.?)?/i

/**
 * El saldo, del texto de los renglones de créditos del menú de la cuenta. Son hasta dos, y se suman, porque Flow gasta
 * de los dos (leído el 26 de noviembre de 2026):
 * - Los de Google Flow: «20 créditos de Google Flow» y cuándo se renuevan. En una cuenta gratis, «Los créditos se
 *   actualizan todos los días a la(s) 12:02 p.m.» (los 50 de cada día): eso es `renueva`. Una de pago tiene esos 50 y
 *   los de su plan en un solo número, y debajo solo la fecha de los del plan: «238 puntos de Google Flow» y «Se
 *   restablece el 24 dic a las 15:55» (leído el 27 de noviembre de 2026 en una Plus, 50 al día más 200 al mes). Eso es
 *   `delMes`, y no dice cuándo vuelve a tener créditos: los de cada día le llegan antes.
 * - Los de IA, comprados: «120 créditos de IA» y «Se usan cuando te quedas sin créditos de Google Flow». Una cuenta de
 *   pago sin créditos de Flow solo tiene este renglón, con todo lo suyo.
 *
 * Va en el idioma de la cuenta: «50 puntos de Google Flow» y «…a diario a las 17:11» en el español de España, «50 Google
 * Flow credits» y «1,000 AI credits» en inglés (la palabra no va pegada al número), y los miles como los escribe cada
 * uno («1,000», «1.000», «1 000»). La hora es la del equipo, como la de Edge: `renueva` es la próxima vez que llega. Una
 * cuenta gratis que aún no gastó dice la hora de ahora (se leyó dos veces, y la hora cambió con el reloj): entonces no
 * hay `renueva`. `null` si no dice cuántos quedan.
 */
export function saldoDe(texto: string, ahora: number): Saldo | null {
  const renglones = texto.split('\n')
  // Un renglón que dice cuántos empieza con el número; los demás («Los créditos se actualizan…»), con una palabra.
  const cuantos = renglones.map((r) => {
    if (!PALABRA_CREDITOS.test(r)) return undefined
    // «12 videos · 50 credits» no empieza por sus créditos: el número de ellos es el que va pegado a la palabra.
    if (/^\s*\d[\d.,\s]*(v[ií]deo|video|generaci)/i.test(r)) {
      return r.match(/(\d[\d.,\s]*?)\s+(?:[^\d\s]\S*\s+){0,4}?(?:cr[eé]dit|puntos?\b|points?\b)/i)?.[1]
    }
    return r.match(/^\s*(\d[\d.,\s]*)/)?.[1]
  })
  const i = cuantos.findIndex((c) => c !== undefined)
  if (i < 0) return null
  const creditos = cuantos.reduce((n, c) => n + (c ? Number(c.replace(/\D/g, '')) : 0), 0)
  // Cuándo se renuevan va bajo el primer renglón, el de los de Flow: los de IA no se renuevan.
  const bajo = renglones.slice(i + 1, i + 4)
  const diario = bajo.find((r) => /d[ií]a|diari|daily|day|quotidien/i.test(r))
  const conFecha = diario ? undefined : bajo.map((r) => ({ r, dia: diaDe(r, ahora) })).find((x) => x.dia)
  // Ni «diario» ni fecha (el francés «renouvelés à 20 h 15» no dice «quotidien»): la primera hora que haya abajo es la
  // de la renovación de cada día, como antes.
  const conHora = diario ?? conFecha?.r ?? bajo.find((r) => HORA.test(r))
  const h = conHora?.match(HORA)
  if (!h) return { creditos }
  const hora = h[3] ? (Number(h[1]) % 12) + (h[3].toLowerCase() === 'p' ? 12 : 0) : Number(h[1])
  const d = new Date(conFecha?.dia ?? ahora)
  d.setHours(hora, Number(h[2]), 0, 0)
  if (conFecha) return d.getTime() > ahora ? { creditos, delMes: d.getTime() } : { creditos }
  if (d.getTime() <= ahora) d.setDate(d.getDate() + 1)
  const falta = d.getTime() - ahora
  return falta < HOLGURA || falta > 24 * 60 * 60_000 - HOLGURA ? { creditos } : { creditos, renueva: d.getTime() }
}

/**
 * El saldo que Flow pide al cargar la página (`batchexecute`, rpcid `nzlxg`), visto el 28 de noviembre de 2026. La
 * respuesta empieza con `)]}'` y trae el sobre `[["wrb.fr","nzlxg","<json>",...]]`, donde `<json>` es un array como
 * `[50,3,8,1,null,50,[1795909022,824772000]]`: el número antes del último par son los créditos que quedan y el par
 * `[segundos, nanosegundos]` es cuándo se renuevan. Leerla no depende del menú, del idioma ni de que la página haya
 * terminado de pintar: es la misma fuente que usa el propio Flow. `null` si la respuesta no se entiende.
 */
export function saldoDeRpc(cuerpo: string, ahora: number): Saldo | null {
  const m = /"nzlxg","((?:[^"\\]|\\.)*)"/.exec(cuerpo)
  if (!m) return null
  let datos: unknown
  try {
    datos = JSON.parse(JSON.parse(`"${m[1]}"`))
  } catch {
    return null
  }
  if (!Array.isArray(datos)) return null
  const creditos = datos.at(-2)
  if (typeof creditos !== 'number' || !Number.isFinite(creditos) || creditos < 0) return null
  const saldo: Saldo = { creditos }
  const par = datos.at(-1)
  if (Array.isArray(par) && typeof par[0] === 'number') {
    const ms = par[0] * 1000 + Math.floor((typeof par[1] === 'number' ? par[1] : 0) / 1e6)
    if (ms > ahora) saldo.renueva = ms
  }
  return saldo
}

/** Lo menos que cuesta un video (Omni 1.2 Flash en 360p): con menos, la cuenta no hace ninguno hasta que se renueve. */
export const VIDEO_MAS_BARATO = 8

/**
 * Lo que le queda a una cuenta ahora, de su último saldo leído. El número vale hasta su renovación (`renueva`): pasada
 * esa hora Flow ya la repuso y, como repone y no acumula, no puede quedar por debajo de lo más que se le vio (`maximo`).
 * Ese es `piso`, el mínimo probado, mientras llega su relectura; nunca es una suposición. Sin saldo, `null`.
 */
export function saldoVigente(
  s: { creditos: number; renueva?: number; maximo?: number } | undefined,
  ahora: number
): { creditos: number; piso: boolean } | null {
  if (!s) return null
  if (!s.renueva || s.renueva > ahora) return { creditos: s.creditos, piso: false }
  return { creditos: Math.max(s.maximo ?? 0, s.creditos), piso: true }
}

/**
 * Lo que gastó un video que Flow rechazó, comparando el saldo de antes de pedirlo con el de después. `null` si no se pudo
 * leer alguno o si subió (se renovó en medio): entonces no se sabe.
 */
export function gastoDeRechazo(antes: Saldo | null, despues: Saldo | null): number | null {
  if (!antes || !despues || despues.creditos > antes.creditos) return null
  return antes.creditos - despues.creditos
}

/**
 * Por qué no se pudo leer el saldo de una cuenta (`CuentaEnFlow.errorLeer`). No es un `Motivo` de descanso: la cuenta
 * puede estar bien y Flow no haber enseñado sus créditos, así que `flow` cubre página cambiada, menú que no cargó
 * o respuesta vacía; `navegador`, un fallo de Playwright antes de llegar a la página; `sesion`, la página de entrar
 * con Google.
 */
export type FalloLectura = 'sesion' | 'navegador' | 'flow'

/** Lo que se le dice al usuario de cada fallo de lectura. */
export const FALLO_LECTURA: Record<FalloLectura, string> = {
  sesion: 'sin sesión de Google',
  navegador: 'falló el navegador',
  flow: 'Flow no mostró los créditos'
}

/** Lo que se espera tras cada lectura fallida: el doble cada vez seguida, hasta `LECTURA_ESPERA_MAX`. */
export const LECTURA_ESPERA = 2 * 60_000
export const LECTURA_ESPERA_MAX = 30 * 60_000
export const esperaDeLectura = (veces: number) =>
  Math.min(LECTURA_ESPERA_MAX, LECTURA_ESPERA * 2 ** Math.max(0, veces - 1))

/**
 * Cuántas cuentas de Google puede tener Flow en Hermit, y cuántas generan a la vez (cada una abre su Edge). Eran tres, y el
 * 4 de noviembre de 2026 Flow rechazó tres clips de un lote por «actividad inusual»: todas salen de la misma conexión.
 */
export const MAX_CUENTAS = 50
export const A_LA_VEZ = 2

/**
 * El ritmo, para no pedir como una máquina: entre dos pedidos que empiezan, de `ENTRE_PEDIDOS` a su doble (al azar), y una
 * cuenta que acaba descansa `PAUSA_CUENTA` antes del siguiente. Tras una frenada, durante `CALMA` va uno a la vez y con
 * cuatro veces más espacio entre pedidos.
 */
export const ENTRE_PEDIDOS = 15_000
export const PAUSA_CUENTA = 30_000
export const CALMA = 60 * 60_000

/** Lo que espera el siguiente pedido para empezar, en ms. `azar` va de 0 a 1. */
export const espacioEntrePedidos = (calma: boolean, azar: number) => (calma ? 4 : 1) * ENTRE_PEDIDOS * (1 + azar)

/**
 * Por qué descansa una cuenta:
 * - `creditos`: sin créditos para el tipo pedido.
 * - `frenada`: Flow no empezó el pedido (lo bloqueó por actividad inusual, etc.).
 * - `sesion`: Flow ya no tiene la sesión de Google.
 * - `navegador`: fallo de Playwright (timeout, Protocol error) **antes** de que Flow gastara créditos.
 *   Descansa solo la cuenta afectada unos minutos, sin afectar al resto ni activar la calma global.
 */
export type Motivo = 'creditos' | 'frenada' | 'sesion' | 'navegador' | 'limite'

/** Lo que descansa cada motivo. Volver a probar no gasta (Flow no empezó), solo tarda: por eso no se espera más. */
export const DESCANSO: Record<Motivo, number> = {
  creditos: 3 * 60 * 60_000,
  frenada: 30 * 60_000,
  sesion: 10 * 60_000,
  navegador: 5 * 60_000,
  limite: 60 * 60_000
}

/** Lo más que descansa una cuenta frenada otra vez, y cuánto después de su descanso cuenta como «otra vez». */
const FRENADA_MAXIMA = 8 * 60 * 60_000
const RECUERDA_FRENADA = 6 * 60 * 60_000

/**
 * Un descanso: hasta cuándo (ms), por qué y, si la frenaron, cuántas veces seguidas. `dicho` es lo que dijo Flow en ese
 * intento (o el error medido): no decide el motivo —eso sale de lo medido, no de sus palabras— pero se guarda para que la
 * interfaz pueda enseñarlo en vez de afirmar «Flow la frenó» sin nada detrás.
 */
export interface Descanso {
  hasta: number
  motivo: Motivo
  veces?: number
  dicho?: string
}

/**
 * El descanso que toca. Sin créditos, hasta que se renueven si se sabe cuándo. Frenada otra vez al poco de su descanso,
 * descansa el doble cada vez, hasta 8 h: si Google la sigue viendo rara, probar seguido lo empeora.
 * Fallos de navegador (`'navegador'`) siempre descansan el tiempo fijo sin escalado: son internos de Playwright.
 */
export function descansoNuevo(
  motivo: Motivo,
  ahora: number,
  previo?: Descanso,
  renueva?: number,
  dicho?: string
): Descanso {
  const otraVez = motivo === 'frenada' && previo?.motivo === 'frenada' && ahora - previo.hasta < RECUERDA_FRENADA
  const veces = motivo === 'frenada' ? (otraVez ? (previo.veces ?? 1) + 1 : 1) : undefined
  const largo = motivo === 'frenada' ? Math.min(FRENADA_MAXIMA, DESCANSO.frenada * 2 ** (veces! - 1)) : DESCANSO[motivo]
  const hasta = motivo === 'creditos' && renueva && renueva > ahora ? renueva : ahora + largo
  return { hasta, motivo, ...(veces ? { veces } : {}), ...(dicho ? { dicho: dicho.slice(0, 300) } : {}) }
}

/**
 * El motivo, de un aviso de Vids al pedir (en el idioma de la cuenta), o `null` si no es de cupo. Se vio en su página
 * (23 de noviembre de 2026): «Has alcanzado el límite de vídeos que puedes generar en Vids.» es el cupo, que se renueva
 * cada mes, y «Has alcanzado un límite provisional de generación de vídeos. Espera un minuto…», una frenada corta.
 */
export function motivoDeVids(aviso: string): Motivo | null {
  if (/provisional|temporar|un minuto|a minute/i.test(aviso)) return 'frenada'
  if (/l[ií]mite|limit|cuota|quota/i.test(aviso)) return 'creditos'
  return null
}

/**
 * El descanso de Vids, aparte del de Flow: sin cupo, hasta que se renueve (el día 1 a las 00:00 de California, unas 8:00
 * UTC; en verano es una hora antes, y probar de más solo tarda); frenada, 2 min, que es lo que pide su aviso.
 */
export function descansoVids(motivo: Motivo, ahora: number): Descanso {
  if (motivo === 'creditos') {
    const d = new Date(ahora)
    return { hasta: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 8), motivo }
  }
  return { hasta: ahora + (motivo === 'frenada' ? 2 * 60_000 : DESCANSO.sesion), motivo }
}

/** Lo que dice Flow cuando frena una cuenta: que pide mucho o que vio «actividad inusual» / «uso inusual» (en el idioma de la cuenta). */
export const AVISO_FRENADA =
  /demasiad|too many|m[aá]s tarde|try again later|inusual|unusual|throttl|quickly|rate\s*limit|frecuencia/i

/**
 * Lo que dice Playwright cuando la página de Flow no respondió: un clic que otro panel tapa, un timeout, una pestaña que se
 * cerró o una navegación que falló. Eso no es una frenada de Google: se descansa solo esa cuenta unos minutos
 * (`navegador`) y el pedido pasa a otra, sin activar la calma global.
 */
export const FALLO_NAVEGADOR =
  /locator[.(]|Timeout\b|TimeoutError|Timed out|Target page|Protocol error|net::ERR_|has been closed|Navigation failed|Execution context was destroyed|waiting for locator/i

/** Si el error es de la página (Playwright), no una respuesta de Flow. */
export const esFalloDeNavegador = (mensaje: string) => FALLO_NAVEGADOR.test(mensaje)

/**
 * Por qué descansa una cuenta a la que Flow no le empezó el pedido, de lo que Hermit ya midió y nunca de las palabras del
 * aviso (cambian con el idioma y con cada prueba de Google; adivinar por ellas mandó cuentas con créditos a esperar su
 * recarga del día):
 * - `sesion` si la página acabó en la de entrar con Google, que se ve en su dirección;
 * - `creditos` si su saldo ya se leyó y no le llega para el video más barato;
 * - y `navegador` en todo lo demás: un fallo antes de enviar el pedido (la página no cargó, una referencia no se subió,
 *   el proyecto no abrió) no es evidencia de que Google frene la cuenta —eso solo lo ponen el aviso de Flow o el pedido
 *   que llegó y no arrancó, `NoArranco`, y lo decide quien llama—, así que se reintenta en unos minutos sin calma global.
 * Un `piso` es una estimación («al menos esto»), no una lectura: no alcanza para decir que no le quedan.
 */
export function motivoDeDescanso(
  tipo: 'imagen' | 'video',
  sesion: boolean,
  saldo: { creditos: number; piso: boolean } | null
): Motivo {
  if (sesion) return 'sesion'
  if (tipo === 'video' && saldo && !saldo.piso && saldo.creditos < VIDEO_MAS_BARATO) return 'creditos'
  return 'navegador'
}

/**
 * Lo que se le añade al «ninguna cuenta puede» cuando todas las que descansan lo hacen por la página (`navegador`): el
 * problema no son las cuentas ni sus créditos, sino que Flow cambió su interfaz o está fallando — así se lee como un
 * arreglo de Hermit pendiente y no como un castigo de Google. Con una sola cuenta en descanso no se afirma: puede ser
 * su navegador.
 */
export function notaPagina(descansos: Pick<Descanso, 'motivo'>[]): string {
  return descansos.length > 1 && descansos.every((d) => d.motivo === 'navegador')
    ? ' Todas fallaron en la página de Flow, no en sus cuentas: lo más probable es que Flow haya cambiado su interfaz o esté fallando. No gastó nada y se reintenta solo; si sigue así, hay que ajustar Hermit a la página nueva.'
    : ''
}

/**
 * Si Flow rechazó un pedido por lo que se le pidió (derechos, política de contenido) y no por una frenada de Google: no
 * gastó créditos. Eso no es cosa de la cuenta —cae igual en todas— así que no se pasa a otra: se cambia el pedido y, si
 * vuelve a caer, se intenta una versión libre de derechos, y solo a la tercera la escena queda fuera (ver
 * `RECHAZOS_PARA_BLOQUEAR`). Es lo que evita el bucle de reintentos con lo que Flow no va a aceptar nunca, como los
 * personajes de una película, sin dejar un hueco por un prompt mal escrito.
 */
export const esRechazoDeContenido = (frenada: boolean, gasto: number | null) => !frenada && gasto === 0

/**
 * Fallos técnicos de la generación en Flow —no pudo producir el audio o el vídeo—, que no son ni un rechazo por
 * contenido ni una frenada de la cuenta: no gastan créditos y la escena no pierde vidas; se reintenta con el mismo
 * pedido o más corto. Los de la política de Google hablan de políticas o contenido, no de «no se pudo generar».
 */
export const FALLO_TECNICO =
  /no se pudo generar|couldn'?t generate|failed to generate|something went wrong|error (al|durante) gener/i
export const PALABRAS_POLITICA = /pol[ií]tica|policy|contenido|derechos|inapropiad|prohibid|violat|guideline/i
export const esFalloTecnico = (mensaje: string) => FALLO_TECNICO.test(mensaje) && !PALABRAS_POLITICA.test(mensaje)

/**
 * El pedido cuesta más que su `tope` de créditos («Cuesta 100 créditos y el tope es 20»): es cosa del pedido, no de la
 * cuenta — todas fallarían igual—, así que no se marca ninguna como frenada ni se pasa a otra: se devuelve el error.
 */
export const PASA_TOPE = /cuesta\s+\d[\d.,]*\s*cr[eé]ditos?\s+y\s+el\s+tope\s+es/i
export const esPasaTope = (mensaje: string) => PASA_TOPE.test(mensaje)

/**
 * Cuántas veces Flow puede rechazar por contenido la misma escena antes de que Hermit la deje por perdida. Son tres
 * vidas: el pedido original, el cambio de verdad y la versión 100 % original (sin personajes, marcas ni personas con
 * derechos). Los rechazos no gastan créditos: solo cuestan el minuto de cada intento.
 */
export const RECHAZOS_PARA_BLOQUEAR = 3

/** Lo que se recuerda un rechazo por contenido: pasado eso, la escena se puede volver a pedir (quizá ya cambió el pedido). */
export const RECUERDA_RECHAZO = 6 * 60 * 60_000

/** Una cuenta para el reparto: si está generando, cuándo generó por última vez y si descansa (hasta cuándo, en ms). */
export interface UsoCuenta {
  correo: string
  ocupada: boolean
  usada: number
  descansa?: Descanso
}

/** Si la cuenta puede hacer ese tipo ahora: sin créditos, las imágenes sí, que no gastan. */
export const puede = (c: UsoCuenta, tipo: 'imagen' | 'video', ahora: number) =>
  !c.descansa || c.descansa.hasta <= ahora || (c.descansa.motivo === 'creditos' && tipo === 'imagen')

/**
 * A qué cuenta va un pedido: si hay una preferida (o prioritaria) disponible y libre que no haya fallado, va a ella.
 * Si no, entre las libres que pueden y que aún no lo probaron, la que lleva más sin generar, para que
 * los créditos se gasten parejo. `esperar` si solo están ocupadas las que podrían; `ninguna` si ninguna puede.
 */
export function elegirCuenta(
  cuentas: UsoCuenta[],
  tipo: 'imagen' | 'video',
  ahora: number,
  probadas: string[] = [],
  preferida?: string
): string | 'esperar' | 'ninguna' {
  const sirven = cuentas.filter((c) => puede(c, tipo, ahora) && !probadas.includes(c.correo))
  if (preferida && !probadas.includes(preferida)) {
    const pref = cuentas.find((c) => c.correo === preferida)
    if (pref && puede(pref, tipo, ahora)) {
      return pref.ocupada ? 'esperar' : pref.correo
    }
  }
  const libre = sirven.filter((c) => !c.ocupada).sort((a, b) => a.usada - b.usada)[0]
  return libre ? libre.correo : sirven.length ? 'esperar' : 'ninguna'
}

/** Lo que es un archivo bajado de Flow, por sus primeros bytes: una sesión vencida baja una página, no el medio. */
export function tipoDeArchivo(b: Uint8Array): 'imagen' | 'video' | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'imagen'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'imagen'
  if (String.fromCharCode(...b.subarray(4, 8)) === 'ftyp') return 'video'
  return null
}

/** Las herramientas del MCP `flow` (`server/flow/mcp.mjs`), como salen en los hilos de cualquier agente. */
export const HERRAMIENTA_FLOW = /^mcp__flow__(generar_video|generar_imagen|estado_flow)$/

/** Un pedido ya hecho, leído de lo que respondió el MCP (`contar`): para el chat, que no pregunta al servidor. */
export interface HechoFlow {
  archivo: string
  modelo: string
  creditos: number
  cuenta?: string
  /** El id del pedido: el mismo pedido puede salir dos veces (un `estado_flow` de más), y se cuenta una. */
  pedido?: string
  quedan?: number
}

/**
 * Lo hecho, de la salida de una herramienta de Flow: «Lista: <archivo> (<modelo>, 10 créditos gastados, con <cuenta>,
 * pedido <id>). Les quedan 60 créditos a las cuentas.». Codex la da como el JSON del MCP (`{"content":[…]}`), y Claude
 * como su texto. `null` si no es un pedido hecho.
 */
export function hechoDeFlow(salida: string): HechoFlow | null {
  let texto = salida.trim()
  if (texto.startsWith('{')) {
    try {
      texto =
        (JSON.parse(texto) as { content?: { text?: string }[] }).content?.map((c) => c.text ?? '').join('\n') ?? ''
    } catch {
      return null
    }
  }
  const m =
    /^Lista: (.+?) \(([^,()]+), (\d+) créditos gastados(?:, con ([^,()]+?))?(?:, pedido (\w+))?\)\.(?: Les quedan (\d+) créditos)?/.exec(
      texto
    )
  if (!m) return null
  return {
    archivo: m[1],
    modelo: m[2],
    creditos: Number(m[3]),
    ...(m[4] ? { cuenta: m[4] } : {}),
    ...(m[5] ? { pedido: m[5] } : {}),
    ...(m[6] ? { quedan: Number(m[6]) } : {})
  }
}
