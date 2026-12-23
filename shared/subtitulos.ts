/** Lo que comparten el servidor (`server/subtitulos.ts`) y la card «Subtítulos» (`web/src/Subtitulos.tsx`). */

export type EstiloSubtitulos = 'resaltada' | 'clasicos'

export interface OpcionesSubtitulos {
  estilo: EstiloSubtitulos
  tamano: 'chico' | 'mediano' | 'grande'
  posicion: 'arriba' | 'centro' | 'abajo'
}

/** Lo que se puede elegir, con su nombre en la interfaz. El primero de cada uno es el de por omisión. */
export const OPCIONES_SUBTITULOS = {
  estilo: [
    {
      value: 'resaltada',
      label: 'Palabra resaltada',
      detalle: 'Pocas palabras grandes; la que se dice, en el color de Hermit'
    },
    { value: 'clasicos', label: 'Clásicos', detalle: 'Una o dos líneas blancas, como en una película' }
  ],
  tamano: [
    { value: 'mediano', label: 'Mediano' },
    { value: 'chico', label: 'Chico' },
    { value: 'grande', label: 'Grande' }
  ],
  posicion: [
    { value: 'abajo', label: 'Abajo' },
    { value: 'centro', label: 'Al centro' },
    { value: 'arriba', label: 'Arriba' }
  ]
} as const satisfies {
  [K in keyof OpcionesSubtitulos]: readonly { value: OpcionesSubtitulos[K]; label: string; detalle?: string }[]
}

/** Un renglón de subtítulos: las palabras que se ven juntas, cada una con su tiempo en segundos. */
export interface Renglon {
  palabras: { text: string; start: number; end: number }[]
}

/** Cómo van los subtítulos de un video terminado (`GET /api/sessions/<id>/subtitulos?ruta=…`). */
export interface TrabajoSubtitulos {
  /** `nada`: aún no tiene. */
  estado: 'nada' | 'transcribiendo' | 'grabando' | 'listo' | 'error'
  /** Lo que está haciendo, o por qué falló. */
  aviso: string
  /** De 0 a 1, al grabar. */
  avance?: number
  opciones: OpcionesSubtitulos
  /** El video se rehízo después de ponerle subtítulos: los de ahora son del de antes. */
  desactualizado: boolean
  /** El video con subtítulos y el .srt, relativos a la carpeta del video, cuando están. */
  video?: string
  srt?: string
  /** La fecha del video con subtítulos: cambia con cada grabación, y con ella su dirección. */
  t: number
  renglones?: Renglon[]
}

/**
 * La tabla de medidas de los subtítulos y textos del Editor de clips (Spec 22.B1), en px de video y en `em`: la misma
 * en los tres sitios que los dibujan. La previa (`web/src/overlay-previa.ts`) la lee de aquí; el overlay de Remotion
 * (`skills/video-base/overlays/src/estado.mjs`) y el ASS de `unir.py` corren lejos de `shared/` y llevan su copia,
 * que `server/subtitulos-renderers.test.ts` compara con esta. Lo que pinta cada plantilla (trazo, sombra, caja) va en
 * px de video en `Recortes.css` y en `overlays/src/estilos.css`, con las mismas reglas.
 */
export const MEDIDAS_SUB = {
  /** La letra por omisión: el 7,5 % del ancho en vertical, el 8,5 % del alto en horizontal y cuadrado. */
  letraAncho: 0.075,
  letraAlto: 0.085,
  /**
   * La letra se redondea a pasos de 2,5 px de video, con 10 px como mínimo: así se exportó siempre (el lienzo de
   * Remotion medía 0,4 del video), y un proyecto guardado sale del mismo tamaño.
   */
  paso: 2.5,
  letraMinima: 10,
  /** Los textos encima del video: el 90 % de la letra de los subtítulos, con 15 px como mínimo. */
  textos: 0.9,
  textosMinima: 15,
  /** El centro del subtítulo, en fracción del alto, y el margen de cada lado, en fracción del ancho. */
  posicionY: 0.76,
  margenX: 0.06,
  /** El alto de cada renglón, en `em`. */
  interlineado: 1.2,
  /** Lo que sube un texto con la animación `slide`, en px de video. */
  subirSlide: 45,
  /** La animación de un texto que no dice la suya: la misma en la previa, en Remotion y en el ASS. */
  animacion: 'pop',
  /** El ancho máximo de un texto con tamaño propio, en fracción del ancho (los viejos quedan como estaban). */
  textosAncho: 0.86,
  /** El máximo de renglones de los subtítulos nuevos (1-3); los proyectos sin `renglones` no tienen límite. */
  renglones: 2,
  /**
   * El ancho de cada letra con que se parten las páginas y los renglones, en `em`: mayúscula, minúscula (o signo) y
   * espacio. Es una estimación holgada (Inter ExtraBold mide 0,68 / 0,56 / 0,22): los tres renderers parten con
   * ella, así que salen las mismas páginas y los mismos renglones aunque cada uno mida la letra a su manera.
   */
  anchoMayus: 0.74,
  anchoMinus: 0.6,
  anchoEspacio: 0.3,
  /** Desde dónde, en fracción del alto, las apps verticales ponen sus botones y su texto: el Editor avisa. */
  franjaBotones: 0.84,
  /** El espaciado de letras de cada plantilla, en `em` (`letter-spacing`). */
  espaciado: {
    clasico: 0.01,
    impacto: 0.01,
    caja: 0.01,
    minimal: 0.01,
    karaoke: 0.02,
    neon: 0.01,
    tiktok: 0.005,
    contorno: 0.015
  }
} as const

/** La letra de video de `tamano` px (o la de omisión del cuadro), redondeada como la dibujan los tres. */
function aPaso(px: number, minima: number): number {
  return Math.max(minima / MEDIDAS_SUB.paso, Math.round(px / MEDIDAS_SUB.paso)) * MEDIDAS_SUB.paso
}

/** La letra pedida antes de redondear: `tamano`, o la de omisión del cuadro. */
export function letraPedida(video: { ancho: number; alto: number }, tamano?: number): number {
  if (tamano) return tamano
  return video.alto > video.ancho
    ? Math.round(video.ancho * MEDIDAS_SUB.letraAncho)
    : Math.round(video.alto * MEDIDAS_SUB.letraAlto)
}

/** La letra de los subtítulos en px de video. */
export function letraSubtitulos(video: { ancho: number; alto: number }, tamano?: number): number {
  return aPaso(letraPedida(video, tamano), MEDIDAS_SUB.letraMinima)
}

/** La letra de los textos encima del video en px de video. */
export function letraTextos(video: { ancho: number; alto: number }, tamano?: number): number {
  return aPaso(letraPedida(video, tamano) * MEDIDAS_SUB.textos, MEDIDAS_SUB.textosMinima)
}

/**
 * La letra de un texto encima del video en px de video. Con `tamano` propio (los textos nuevos) no depende de los
 * subtítulos; sin él (los de antes) sigue al 90 % de la letra de los subtítulos, como se exportó siempre.
 */
export function letraTexto(
  video: { ancho: number; alto: number },
  texto: { tamano?: number },
  tamanoSub?: number
): number {
  return texto.tamano ? aPaso(texto.tamano, MEDIDAS_SUB.textosMinima) : letraTextos(video, tamanoSub)
}

/** El tamaño propio de un texto nuevo: el mismo que tenía un texto con la letra de omisión. */
export function tamanoTextoNuevo(video: { ancho: number; alto: number }): number {
  return letraTextos(video)
}

/** El cuadro del video que exporta `unir.py` para un formato y una resolución (lo que mide la capa de overlays). */
export function cuadroVideo(formato?: string, resolucion?: string): { ancho: number; alto: number } {
  const lado = resolucion === '720p' ? 720 : resolucion === '1440p' ? 1440 : 1080
  const largo = Math.round((lado * 16) / 9 / 2) * 2
  if (formato === 'horizontal') return { ancho: largo, alto: lado }
  if (formato === 'cuadrado') return { ancho: lado, alto: lado }
  return { ancho: lado, alto: largo }
}

// --- Páginas y renglones (Spec 22.B2, T7) ------------------------------------------------------------------------
// Con un máximo de renglones, un subtítulo largo se parte en páginas que se suceden en el tiempo, y cada página en
// renglones parejos. Todo se mide con los anchos de letra de la tabla, no con la fuente: la previa, Remotion y el ASS
// dibujan las mismas páginas con los mismos saltos de línea. `unir.py` lleva la misma cuenta (`paginar_subtitulos`),
// y `server/subtitulos.test.ts` compara las dos.

/** Las plantillas que dejan el texto como está; las demás lo dibujan en mayúsculas. */
const SIN_MAYUSCULAS = new Set(['minimal', 'tiktok'])

/** El texto como lo dibuja la plantilla. */
export function enCaja(texto: string, plantilla?: string): string {
  return SIN_MAYUSCULAS.has(plantilla ?? 'clasico') ? texto : texto.toUpperCase()
}

/** El ancho estimado de una palabra, en `em`, con el espaciado de letras de la plantilla. */
export function anchoEm(palabra: string, espaciado: number): number {
  let mayus = 0
  let otras = 0
  for (const c of Array.from(palabra)) {
    if (c.toLowerCase() !== c) mayus++
    else otras++
  }
  return mayus * MEDIDAS_SUB.anchoMayus + otras * MEDIDAS_SUB.anchoMinus + (mayus + otras) * espaciado
}

/** El ancho de las palabras `[desde, hasta)` en un renglón. */
function anchoRenglon(anchos: number[], espacio: number, desde: number, hasta: number): number {
  let w = 0
  for (let i = desde; i < hasta; i++) w = i > desde ? w + espacio + anchos[i] : anchos[i]
  return w
}

/** Los renglones que hace el navegador (corte voraz): cuántas palabras lleva cada uno. */
export function renglonesVoraces(anchos: number[], espacio: number, util: number): number[] {
  const out: number[] = []
  let n = 0
  let w = 0
  for (const a of anchos) {
    if (n > 0 && w + espacio + a > util) {
      out.push(n)
      n = 1
      w = a
    } else {
      w = n > 0 ? w + espacio + a : a
      n++
    }
  }
  if (n > 0) out.push(n)
  return out
}

/** `k` renglones parejos: el corte que deja el renglón más largo lo más corto posible (el primero que lo logra). */
export function renglonesParejos(anchos: number[], espacio: number, k: number): number[] {
  const n = anchos.length
  if (k <= 1 || n <= 1) return n ? [n] : []
  let mejor: number[] = [n]
  let mejorW = Number.POSITIVE_INFINITY
  const probar = (desde: number, quedan: number, cortes: number[], maxW: number): void => {
    if (maxW >= mejorW) return
    if (quedan === 1) {
      const w = Math.max(maxW, anchoRenglon(anchos, espacio, desde, n))
      if (w < mejorW) {
        mejorW = w
        mejor = [...cortes, n - desde]
      }
      return
    }
    for (let hasta = desde + 1; hasta <= n - (quedan - 1); hasta++) {
      probar(hasta, quedan - 1, [...cortes, hasta - desde], Math.max(maxW, anchoRenglon(anchos, espacio, desde, hasta)))
    }
  }
  probar(0, Math.min(k, n), [], 0)
  return mejor
}

/** Las páginas `[desde, hasta)` de un subtítulo con `max` renglones como mucho, de largo parejo. */
export function paginas(anchos: number[], espacio: number, util: number, max: number): [number, number][] {
  const n = anchos.length
  if (!n) return []
  const total = renglonesVoraces(anchos, espacio, util).length
  if (total <= max) return [[0, n]]
  const objetivo = Math.ceil(total / max)
  const out: [number, number][] = []
  let desde = 0
  while (desde < n) {
    const quedan = Math.max(1, objetivo - out.length)
    const resto = anchos.slice(desde)
    if (quedan === 1 && renglonesVoraces(resto, espacio, util).length <= max) {
      out.push([desde, n])
      break
    }
    const meta = anchoRenglon(anchos, espacio, desde, n) / quedan
    let hasta = desde + 1
    let w = anchos[desde]
    while (hasta < n) {
      const mas = espacio + anchos[hasta]
      if (w + mas / 2 > meta) break
      if (renglonesVoraces(anchos.slice(desde, hasta + 1), espacio, util).length > max) break
      w += mas
      hasta++
    }
    out.push([desde, hasta])
    desde = hasta
  }
  return out
}

/** Un subtítulo como lo guarda el Editor (lo que importa para partirlo). */
export interface SubParaPaginar {
  id: string
  inicio: number
  fin: number
  texto: string
  palabras?: { t: string; s: number; e: number }[]
}

/** Una página: un subtítulo más, con cuántas palabras lleva cada renglón. */
export type Pagina<S extends SubParaPaginar> = S & { lineas: number[] }

/**
 * Los subtítulos partidos en páginas de `estilo.renglones` renglones como mucho, cada una con sus renglones parejos.
 * Sin `renglones` (los proyectos de antes) vuelven tal cual, sin límite y con el corte del navegador.
 */
export function paginarSubtitulos<S extends SubParaPaginar>(
  subs: S[],
  video: { ancho: number; alto: number },
  estilo: { renglones?: number; tamano?: number; plantilla?: string }
): (S | Pagina<S>)[] {
  const max = estilo.renglones
  if (!max) return subs
  const letra = letraSubtitulos(video, estilo.tamano)
  const plantilla = estilo.plantilla ?? 'clasico'
  const espaciado =
    MEDIDAS_SUB.espaciado[plantilla as keyof typeof MEDIDAS_SUB.espaciado] ?? MEDIDAS_SUB.espaciado.clasico
  const util = (video.ancho * (1 - 2 * MEDIDAS_SUB.margenX)) / letra
  const espacio = MEDIDAS_SUB.anchoEspacio + espaciado
  return subs.flatMap((sub) => {
    const conPalabras = !!sub.palabras?.length
    const palabras = conPalabras
      ? (sub.palabras ?? []).map((p) => p.t)
      : sub.texto.split(/\s+/).filter((p) => p.length > 0)
    if (!palabras.length) return [sub]
    const anchos = palabras.map((p) => anchoEm(enCaja(p, plantilla), espaciado))
    const pags = paginas(anchos, espacio, util, max)
    // Sin tiempos por palabra, cada página dura lo que sus letras.
    const letras = palabras.map((p) => Array.from(p).length)
    const totalLetras = letras.reduce((a, b) => a + b, 0) || 1
    const inicioDe = (i: number): number => {
      if (conPalabras) return (sub.palabras ?? [])[i].s
      let antes = 0
      for (let j = 0; j < i; j++) antes += letras[j]
      return sub.inicio + ((sub.fin - sub.inicio) * antes) / totalLetras
    }
    return pags.map(([desde, hasta], k): Pagina<S> => {
      const inicio = k === 0 ? sub.inicio : Math.min(sub.fin, Math.max(sub.inicio, inicioDe(desde)))
      const fin = k === pags.length - 1 ? sub.fin : Math.min(sub.fin, Math.max(sub.inicio, inicioDe(hasta)))
      const lineas = renglonesParejos(
        anchos.slice(desde, hasta),
        espacio,
        renglonesVoraces(anchos.slice(desde, hasta), espacio, util).length
      )
      return {
        ...sub,
        id: k === 0 ? sub.id : `${sub.id}-${k + 1}`,
        inicio,
        fin,
        texto: palabras.slice(desde, hasta).join(' '),
        ...(conPalabras ? { palabras: (sub.palabras ?? []).slice(desde, hasta) } : {}),
        lineas
      }
    })
  })
}

/** Cuántos renglones ocupa un subtítulo con la cuenta de la tabla (con límite, los de su página más larga). */
export function renglonesDe(
  sub: SubParaPaginar,
  video: { ancho: number; alto: number },
  estilo: { renglones?: number; tamano?: number; plantilla?: string }
): number {
  const conLimite = paginarSubtitulos([sub], video, { ...estilo, renglones: estilo.renglones ?? 99 })
  return Math.max(1, ...conLimite.map((p) => ('lineas' in p ? p.lineas.length : 1)))
}

/**
 * Si la caja de los subtítulos baja hasta la franja de botones de las apps verticales (`franjaBotones`): el borde de
 * abajo del subtítulo más alto, centrado en `posicionY`. Solo en vertical.
 */
export function entraEnFranjaBotones(
  subs: SubParaPaginar[],
  video: { ancho: number; alto: number },
  estilo: { renglones?: number; tamano?: number; plantilla?: string; posicionY?: number }
): boolean {
  if (video.alto <= video.ancho || !subs.length) return false
  const n = Math.max(...subs.map((s) => renglonesDe(s, video, estilo)))
  const letra = letraSubtitulos(video, estilo.tamano)
  const abajo = (estilo.posicionY ?? MEDIDAS_SUB.posicionY) * video.alto + (n * letra * MEDIDAS_SUB.interlineado) / 2
  return abajo > MEDIDAS_SUB.franjaBotones * video.alto
}
