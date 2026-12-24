// Lo que se ve en un cuadro de la capa de overlays: qué subtítulo y qué palabra activa, qué textos y en qué punto de su
// animación. `Video.tsx` dibuja solo desde esto, así que dos cuadros con el mismo estado dan los mismos píxeles:
// `render.mjs` dibuja cada estado distinto una vez y arma la capa entera con FFmpeg (la mayoría de los cuadros de una
// capa de subtítulos repiten el anterior o están vacíos).

/**
 * La tabla de medidas de los subtítulos y textos, en px de video y en `em`: copia de `MEDIDAS_SUB` de
 * `shared/subtitulos.ts` (este proyecto corre lejos de `shared/` en la Hermit instalada), la misma que lleva `unir.py`.
 * `server/subtitulos-renderers.test.ts` comprueba que las tres sigan iguales.
 */
export const MEDIDAS = {
  letraAncho: 0.075,
  letraAlto: 0.085,
  paso: 2.5,
  letraMinima: 10,
  textos: 0.9,
  textosMinima: 15,
  posicionY: 0.76,
  margenX: 0.06,
  interlineado: 1.2,
  interlineadoTextos: 1.15,
  subirSlide: 45,
  animacion: 'pop',
  textosAncho: 0.86,
  renglones: 2,
  holguraRenglon: 0.98,
  franjaBotones: 0.84,
  color: '#ffffff',
  trazoColor: '#000000',
  estilos: {
    nitido: {
      fuente: 'inter',
      peso: 800,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.08,
      sombra: 0.6,
      sombraDist: 0.04,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna',
    },
    placa: {
      fuente: 'inter',
      peso: 800,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0,
      sombra: 0,
      sombraDist: 0,
      fondo: 'renglon',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0.92,
      fondoRadio: 0.18,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna',
    },
    susurro: {
      fuente: 'inter',
      peso: 700,
      mayusculas: false,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0,
      sombra: 0.6,
      sombraDist: 0.03,
      fondo: 'banda',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0.35,
      fondoRadio: 0.3,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna',
    },
    marcador: {
      fuente: 'inter',
      peso: 900,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.08,
      sombra: 0.6,
      sombraDist: 0.04,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'pildora',
      escala: 1,
      animacion: 'ninguna',
    },
    halo: {
      fuente: 'inter',
      peso: 800,
      mayusculas: true,
      espaciado: 0,
      acento: '#2dd4bf',
      trazo: 0.04,
      sombra: 0,
      sombraDist: 0,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'halo',
      escala: 1,
      animacion: 'ninguna',
    },
    relieve: {
      fuente: 'lilita',
      peso: 400,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.1,
      sombra: 1,
      sombraDist: 0.06,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna',
    },
    bloque: {
      fuente: 'figtree',
      peso: 700,
      mayusculas: false,
      espaciado: 0,
      acento: '#2dd4bf',
      trazo: 0,
      sombra: 0,
      sombraDist: 0,
      fondo: 'bloque',
      fondoColor: '#12161b',
      fondoOpacidad: 0.9,
      fondoRadio: 0.3,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna',
    },
    'una-a-una': {
      fuente: 'anton',
      peso: 400,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.06,
      sombra: 0.6,
      sombraDist: 0.04,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'sola',
      escala: 1.6,
      animacion: 'fade',
    },
  },
  fondos: {
    renglon: { x: 0.35, y: 0.12 },
    banda: {
      x: 0.35,
      y: 0.12,
      difuso: 0.25,
    },
    bloque: { x: 0.4, y: 0.2 },
  },
  pildora: {
    x: 0.15,
    radio: 0.2,
    letra: '#0b0e11',
  },
  halo: { radio: 0.25, opacidad: 0.7 },
  plantillasTexto: {
    titulo: {
      peso: 800,
      espaciado: -0.01,
      sombraY: 5,
      sombraDifuso: 20,
      sombraOpacidad: 0.6,
      rellenoX: 0,
      rellenoY: 0,
      radio: 0,
      fondoColor: '#050910',
      fondoOpacidad: 0,
      borde: 0,
      bordeColor: '#323c49',
    },
    etiqueta: {
      peso: 800,
      espaciado: 0,
      sombraY: 5,
      sombraDifuso: 20,
      sombraOpacidad: 0.6,
      rellenoX: 22.5,
      rellenoY: 7.5,
      radio: 10,
      fondoColor: '#050910',
      fondoOpacidad: 0.78,
      borde: 0,
      bordeColor: '#323c49',
    },
    pill: {
      peso: 800,
      espaciado: 0,
      sombraY: 5,
      sombraDifuso: 20,
      sombraOpacidad: 0.6,
      rellenoX: 30,
      rellenoY: 12.5,
      radio: 999,
      fondoColor: '#050910',
      fondoOpacidad: 0,
      borde: 2.5,
      bordeColor: '#323c49',
    },
    minimal: {
      peso: 700,
      espaciado: 0,
      sombraY: 2.5,
      sombraDifuso: 10,
      sombraOpacidad: 0.5,
      rellenoX: 0,
      rellenoY: 0,
      radio: 0,
      fondoColor: '#050910',
      fondoOpacidad: 0,
      borde: 0,
      bordeColor: '#323c49',
    },
  },
  animaciones: {
    fade: { dur: 0.2, curva: 'suave' },
    pop: { dur: 0.18, curva: 'suave', rebote: 0.06, desde: 0.8, pico: 0.6 },
    slide: { dur: 0.22, curva: 'suave', direccion: 'arriba', recorrido: 0.5 },
    zoom: { dur: 0.25, curva: 'suave', escala: 1.15 },
    palabras: { dur: 0.2, curva: 'suave', porPalabra: 0.12, recorrido: 0.3 },
    maquina: { dur: 0.2, curva: 'lineal', letras: 25, cursor: false },
  },
  tramosAnim: 6,
  curvas: ['suave', 'lineal', 'pausada'],
  direcciones: ['arriba', 'abajo'],
  rangosAnim: {
    dur: [0.1, 0.6],
    rebote: [0, 0.15],
    recorrido: [0, 1.5],
    escala: [1.05, 1.3],
    porPalabra: [0.05, 0.5],
    letras: [15, 40],
  },
  rangos: {
    trazo: [0, 0.15],
    sombra: [0, 1],
    sombraDist: [0, 0.15],
    fondoOpacidad: [0, 1],
    fondoRadio: [0, 0.5],
    espaciado: [-0.02, 0.1],
  },
}

/**
 * El estado del cuadro `frame` (a `fps` cuadros por segundo). Los números de las animaciones van ya como el estilo que
 * se pinta (`toFixed`), para que dos cuadros que se pintan igual tengan el mismo estado. Un subtítulo o un texto sin
 * animación no lleva `an`: su estado es el de antes de 22.C2.
 */
export function estadoDe({ subtitulos, textos, estilo, subEstilo }, frame, fps) {
  const pos = frame / fps
  const visibles = (textos ?? []).flatMap((ov, i) => {
    const e = estadoTexto(ov, pos)
    return e ? [{ i, ...e }] : []
  })
  const si = (subtitulos ?? []).findIndex((s) => pos >= s.inicio && pos <= s.fin)
  const sub = si < 0 ? null : subtitulos[si]
  const activas = sub ? activasDe(sub, pos, estilo) : []
  const an = sub ? estadoSubAnim(sub, pos, estilo, animSubDe(subEstilo, estilo)) : null
  return { sub: si < 0 ? null : { i: si, activas, ...(an ? { an } : {}) }, textos: visibles }
}

/** La firma de un estado: igual firma, mismo cuadro. */
export const firmaDe = (estado) => JSON.stringify(estado)

// --- Cómo se dibuja un subtítulo (Spec 22.C1) ------------------------------------------------------------------
// Lo comparten la previa del Editor (`web/src/RecortesClip.tsx`, por `web/src/overlay-previa.ts`) y el overlay
// (`Video.tsx`): las mismas piezas con el mismo CSS en línea, sobre las reglas de `.monitor-sub` que las dos hojas
// repiten. `estilo` es el estilo resuelto (`estiloSub` de `shared/subtitulos.ts`, `estilo_sub` de `unir.py`), y el ASS
// de `unir.py` dibuja lo mismo con libass.

/**
 * Las palabras de `sub` que se marcan a `pos` s: las que suenan, o, en un estilo que muestra una sola palabra (`sola`),
 * la última que empezó (la primera mientras ninguna).
 */
export function activasDe(sub, pos, estilo) {
  const pal = sub.palabras ?? []
  if (!pal.length) return []
  if (estilo?.activa === 'sola') {
    let k = 0
    pal.forEach((w, i) => {
      if (pos >= w.s) k = i
    })
    return [k]
  }
  return pal.flatMap((w, k) => (pos >= w.s && pos <= w.e ? [k] : []))
}

/**
 * Las piezas que se dibujan de `sub`: cada palabra (o trozo de palabra, en una página) con lo que va antes (un salto de
 * renglón, un espacio o nada), si es la que suena, de qué palabra es (`w`) y cuántas letras de ella van antes (`o`, en
 * una palabra partida). En `sola`, solo esa palabra. Sin tiempos por palabra, cada palabra del texto es una pieza.
 */
export function piezasSub(sub, activas, estilo) {
  const pal = sub.palabras ?? []
  if (estilo?.activa === 'sola')
    return [{ t: pal.length ? pal[activas[0] ?? 0].t : sub.texto, antes: '', activa: false, w: 0, o: 0 }]
  if (sub.fichas) {
    // Dónde empieza cada renglón de la página (después de la primera ficha).
    const cortes = new Set((sub.lineas ?? []).slice(0, -1).map((_, j, ls) => ls.slice(0, j + 1).reduce((a, b) => a + b, 0)))
    let w = -1
    let o = 0
    return sub.fichas.map((f, idx) => {
      if (idx === 0 || !f.pegada) {
        w++
        o = 0
      }
      const pieza = {
        t: f.t,
        antes: cortes.has(idx) ? '\n' : idx > 0 && !f.pegada ? ' ' : '',
        activa: f.p !== undefined && activas.includes(f.p),
        w: f.p ?? w,
        o,
      }
      o += Array.from(f.t).length
      return pieza
    })
  }
  if (pal.length)
    return pal.map((x, idx) => ({ t: x.t, antes: idx > 0 ? ' ' : '', activa: activas.includes(idx), w: idx, o: 0 }))
  return (sub.texto ?? '')
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t, idx) => ({ t, antes: idx > 0 ? ' ' : '', activa: false, w: idx, o: 0 }))
}

const px = (v) => `${Number(v.toFixed(2))}px`

/** Un color #rrggbb con su opacidad, sin escribir el color en otro formato. */
export function conAlfa(hex, opacidad) {
  return opacidad >= 1 ? hex : `color-mix(in srgb, ${hex} ${Number((opacidad * 100).toFixed(2))}%, transparent)`
}

/**
 * El trazo de `r` px: copias de la letra alrededor, 16 a `r` y 8 a la mitad, detrás de ella. Es el contorno redondo que
 * dibuja libass con `\bord`, no el de `-webkit-text-stroke`, que se come la mitad de la letra y deja picos.
 */
export function anillo(r, color) {
  if (!(r > 0)) return []
  const copias = []
  for (const [n, d] of [[16, r], [8, r / 2]])
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n
      copias.push(`${px(d * Math.cos(a))} ${px(d * Math.sin(a))} 0 ${color}`)
    }
  return copias
}

/**
 * El CSS en línea de un subtítulo del estilo resuelto `e` a `letra` px de video, con la familia `familia`. Se dibuja en
 * capas, una encima de otra en la misma celda, con las mismas piezas: el fondo (la placa, la banda o la tarjeta, y la
 * píldora de la palabra que suena), si el estilo lo tiene, y el texto (con su trazo, su sombra y la palabra marcada).
 * Son las capas del ASS de `unir.py` (0 y 1): la sombra de cada una cae sobre lo de abajo, y la banda se difumina sola.
 * `caja` es el de `.monitor-sub`; cada capa trae el de su envoltorio (`capa`), el de su texto y el de cada palabra.
 *
 * Con animación (`animada`), la sombra del texto va en su propia capa, debajo, con su opacidad (`opacidad`): cada capa
 * se funde por su cuenta, y la sombra se ve a través de la letra que se funde, como en libass (que la dibuja entera
 * bajo la letra). Quieta, es la misma sombra.
 */
export function cssSub(e, letra, familia, animada = false) {
  const trazo = anillo(e.trazo * letra, e.trazoColor)
  const d = e.sombraDist * letra
  // La sombra dura: una copia de la capa (letra y trazo, o fondo) desplazada, como la de libass.
  const sombra = e.sombra > 0 && d > 0 ? `drop-shadow(${px(d)} ${px(d)} 0 ${conAlfa('#000000', e.sombra)})` : ''
  const sombraAparte = animada && !!sombra
  const caja = {
    fontFamily: familia,
    fontWeight: e.peso,
    fontSize: px(letra),
    letterSpacing: `${e.espaciado}em`,
    // libass no ajusta el par de letras (kerning) cuando hay espaciado: el navegador tampoco, para que midan igual.
    ...(e.espaciado ? { fontKerning: 'none' } : {}),
    textTransform: e.mayusculas ? 'uppercase' : 'none',
    color: e.color,
  }
  // El fondo ocupa su margen también en la capa del texto (sin pintarlo), para que las dos partan igual. La placa y
  // la banda no lo ponen de `padding` en el renglón (el navegador movía de lado los renglones partidos con él): lo
  // reserva la caja, y a los lados lo pintan dos sombras del fondo, que no caen bajo él.
  const f = e.fondo ? MEDIDAS.fondos[e.fondo] : null
  const bloque = e.fondo === 'bloque'
  if (f && !bloque) caja.padding = `0 ${f.x}em`
  const margen = bloque ? { padding: `${f.y}em ${f.x}em`, display: 'inline-block', verticalAlign: 'top' } : {}
  const p = MEDIDAS.pildora
  const h = MEDIDAS.halo
  const pildora = e.activa === 'pildora'
  const relleno = pildora ? { padding: `0 ${p.x}em` } : undefined
  const texto = {
    capa: {
      textShadow: trazo.length ? trazo.join(', ') : 'none',
      ...(sombra && !sombraAparte ? { filter: sombra } : {}),
      // Con animación, encima de su sombra y de su fondo: la capa que se funde (o se mueve) pinta aparte, en su orden.
      ...(animada ? { position: 'relative' } : {}),
    },
    texto: margen,
    palabra: (activa) => {
      if (pildora) return activa ? { ...relleno, color: p.letra, textShadow: 'none' } : relleno
      if (!activa || e.activa === 'sola') return undefined
      if (e.activa === 'halo')
        return {
          color: e.acento,
          textShadow: [...trazo, `0 0 ${px(h.radio * letra)} ${conAlfa(e.acento, h.opacidad)}`].join(', '),
        }
      return { color: e.acento }
    },
  }
  // La sombra aparte: la letra y su trazo en negro, desplazados, con la opacidad de la sombra.
  const negro = anillo(e.trazo * letra, '#000000')
  const capaSombra = {
    capa: { color: '#000000', textShadow: negro.length ? negro.join(', ') : 'none', transform: `translate(${px(d)}, ${px(d)})` },
    opacidad: e.sombra,
    texto: margen,
    palabra: (activa) => {
      if (pildora) return activa ? { ...relleno, color: '#000000', textShadow: 'none' } : relleno
      if (activa && e.activa === 'halo')
        return {
          color: '#000000',
          textShadow: [...negro, `0 0 ${px(h.radio * letra)} ${conAlfa('#000000', h.opacidad)}`].join(', '),
        }
      return undefined
    },
  }
  const textos = sombraAparte ? [capaSombra, texto] : [texto]
  if (!f && !pildora) return { caja, capas: textos }
  const filtros = [sombra, e.fondo === 'banda' ? `blur(${px(f.difuso * letra)})` : ''].filter(Boolean).join(' ')
  const fondo = {
    capa: { color: 'transparent', textShadow: 'none', ...(filtros ? { filter: filtros } : {}) },
    texto: f
      ? {
          ...(bloque
            ? margen
            : {
                padding: `${f.y}em 0`,
                boxShadow: `${f.x}em 0 0 ${conAlfa(e.fondoColor, e.fondoOpacidad)}, -${f.x}em 0 0 ${conAlfa(e.fondoColor, e.fondoOpacidad)}`,
              }),
          background: conAlfa(e.fondoColor, e.fondoOpacidad),
          borderRadius: `${e.fondoRadio}em`,
        }
      : {},
    palabra: (activa) =>
      pildora ? (activa ? { ...relleno, background: e.acento, borderRadius: `${p.radio}em` } : relleno) : undefined,
  }
  return { caja, capas: [fondo, ...textos] }
}

/** La plantilla de un texto encima del video (`MEDIDAS.plantillasTexto`; una desconocida, Título). */
const plantillaTexto = (ov) => MEDIDAS.plantillasTexto[ov.plantilla] ?? MEDIDAS.plantillasTexto.titulo

/**
 * La letra y la sombra de un texto encima del video con la opacidad `op` en cada color, no en el grupo: libass funde
 * cada capa por su cuenta (la sombra se ve a través de la letra que se funde), y así la previa y Remotion también.
 */
export function tintaTexto(ov, op = 1) {
  const t = plantillaTexto(ov)
  return {
    color: conAlfa(ov.color ?? MEDIDAS.color, op),
    textShadow: `0 ${px(t.sombraY)} ${px(t.sombraDifuso)} ${conAlfa('#000000', t.sombraOpacidad * op)}`,
  }
}

/**
 * El CSS en línea de un texto encima del video (#219) a `letra` px de video, con la familia `familia` y la opacidad
 * `op` de su animación: el de su plantilla (`MEDIDAS.plantillasTexto`), el mismo en la previa
 * (`web/src/RecortesClip.tsx`) y en Remotion, y el que dibuja el ASS de `unir.py`. Inter va en la cara estática del
 * peso de la plantilla (`Inter Sub`), y ninguna fuente se engruesa a mano (`font-synthesis: none`), como en libass. La
 * caja mide con su relleno y su borde (`border-box`), y su fondo es el del texto (opaco) o el de la plantilla. Con
 * espaciado, sin ajuste entre pares de letras, como libass. La opacidad va en cada color (`tintaTexto`).
 */
export function cssTexto(ov, letra, familia, op = 1) {
  const t = plantillaTexto(ov)
  const fondo = ov.fondo
    ? conAlfa(ov.fondo, op)
    : t.fondoOpacidad > 0
      ? conAlfa(t.fondoColor, t.fondoOpacidad * op)
      : 'none'
  return {
    fontFamily: familia,
    fontWeight: t.peso,
    fontSize: px(letra),
    fontSynthesis: 'none',
    letterSpacing: `${t.espaciado}em`,
    ...(t.espaciado ? { fontKerning: 'none' } : {}),
    lineHeight: MEDIDAS.interlineadoTextos,
    boxSizing: 'border-box',
    padding: `${t.rellenoY}px ${t.rellenoX}px`,
    border: t.borde ? `${t.borde}px solid ${conAlfa(t.bordeColor, op)}` : 'none',
    borderRadius: `${t.radio}px`,
    background: fondo,
    ...tintaTexto(ov, op),
  }
}

/**
 * El estilo de una pieza de un texto que anima por palabra (`partesPieza`): su opacidad, en sus colores
 * (`tintaTexto`), por la del texto `op`.
 */
export function estiloPiezaTexto(ov, estilo, op = 1) {
  if (estilo?.opacity === undefined) return estilo
  const { opacity, ...resto } = estilo
  return { ...resto, ...tintaTexto(ov, op * opacity) }
}

/** El estilo en línea de una capa de un subtítulo animado: la suya, con la opacidad de la animación (y la propia). */
export function capaAnimada(c, an) {
  const op = (an?.op ?? 1) * (c.opacidad ?? 1)
  return op === 1 ? c.capa : { ...c.capa, opacity: Number(op.toFixed(4)) }
}

// --- Las animaciones (Spec 22.C2) --------------------------------------------------------------------------------
// Las 6 de la auditoría 22.A, para subtítulos y textos, con su entrada y su salida. Cada curva se dibuja en
// `MEDIDAS.tramosAnim` tramos rectos, con los tiempos en centésimas: la previa y Remotion interpolan entre los mismos
// puntos que el ASS de `unir.py` anima con `\t`, `\move` y su opacidad, tramo a tramo (`estado_anim` y `cortes_anim`).
// Palabra a palabra y Máquina de escribir van por palabra (en los textos, Máquina de escribir recorre la frase entera),
// y Una a una anima cada palabra que entra.

/** Redondea a centésimas de segundo, la medida de los tiempos de un evento del ASS (`Math.round`, igual en Python). */
const r2 = (x) => Math.round(x * 100) / 100
const fijo = (x) => Number(x.toFixed(4))

/** El avance con curva (0-1) a un avance de tiempo `u`: `suave` frena al final, `pausada` arranca y frena. */
export function curvaAnim(curva, u) {
  const x = u <= 0 ? 0 : u >= 1 ? 1 : u
  if (curva === 'lineal') return x
  if (curva === 'pausada') {
    if (x < 0.5) return 4 * x * x * x
    const y = 2 - 2 * x
    return 1 - (y * y * y) / 2
  }
  const y = 1 - x
  return 1 - y * y * y
}

/**
 * La animación `id` con lo que el proyecto cambió (`anim`) dentro de sus rangos, o null si no anima. Un texto de antes
 * de 22.C2 (`texto`, con `fade`, `pop` o `slide` y sin `anim`) se anima como entonces (`legado`), para que salga igual.
 */
export function animResuelta(id, anim, texto = false) {
  if (typeof id !== 'string' || !Object.hasOwn(MEDIDAS.animaciones, id)) return null
  if (texto && anim == null && (id === 'fade' || id === 'pop' || id === 'slide')) return { id, legado: true }
  const pedido = anim && typeof anim === 'object' ? anim : {}
  const a = { id }
  for (const [k, v] of Object.entries(MEDIDAS.animaciones[id])) {
    const x = pedido[k]
    const rango = MEDIDAS.rangosAnim[k]
    if (rango) a[k] = typeof x === 'number' && Number.isFinite(x) ? Math.min(rango[1], Math.max(rango[0], x)) : v
    else if (k === 'curva') a[k] = MEDIDAS.curvas.includes(x) ? x : v
    else if (k === 'direccion') a[k] = MEDIDAS.direcciones.includes(x) ? x : v
    else if (k === 'cursor') a[k] = typeof x === 'boolean' ? x : v
    else a[k] = v
  }
  return a
}

/** La animación de los subtítulos: la que elige el proyecto, o la de su estilo (Una a una, Pop). */
export function animSubDe(subEstilo, estilo) {
  const id = subEstilo?.animacion ?? MEDIDAS.estilos[estilo?.id ?? 'nitido']?.animacion
  return animResuelta(id, subEstilo?.anim)
}

/**
 * La pose de la animación en bloque a un avance de tiempo `u` (0-1): [opacidad, escala, lo que baja en `em`]. Pop va en
 * dos tramos, cada uno con su curva: crece hasta 1 + `rebote` en `pico` de su tiempo y se asienta en 1; su opacidad
 * llega a 1 en el primer tercio.
 */
function poseBloque(a, u) {
  if (a.id === 'pop') {
    const s =
      u < a.pico
        ? a.desde + (1 + a.rebote - a.desde) * curvaAnim(a.curva, u / a.pico)
        : 1 + a.rebote - a.rebote * curvaAnim(a.curva, (u - a.pico) / (1 - a.pico))
    return [curvaAnim(a.curva, Math.min(1, 3 * u)), s, 0]
  }
  const p = curvaAnim(a.curva, u)
  if (a.id === 'slide') return [p, 1, (1 - p) * a.recorrido * (a.direccion === 'abajo' ? -1 : 1)]
  if (a.id === 'zoom') return [p, a.escala + (1 - a.escala) * p, 0]
  return [p, 1, 0]
}

/** Los tiempos (en centésimas) de los puntos de un tramo de `d` s: `tramosAnim` partes iguales, y el pico de Pop. */
export function puntosAnim(a, d) {
  const n = MEDIDAS.tramosAnim
  const ts = Array.from({ length: n + 1 }, (_, k) => r2((k * d) / n))
  if (a.id === 'pop') ts.push(r2(a.pico * d))
  return [...new Set(ts)].sort((x, y) => x - y)
}

/** Los puntos de un tramo de `d` s: cada tiempo con su pose (`pose` de su avance de tiempo). Entre dos, en línea
 *  recta. */
function muestras(a, d, pose) {
  return puntosAnim(a, d).map((t) => [t, pose(d > 0 ? t / d : 1)])
}

/** La pose a `t` s del comienzo de un tramo, en línea recta entre sus puntos. */
function enMuestras(ms, t) {
  if (t <= ms[0][0]) return ms[0][1]
  for (let k = 0; k + 1 < ms.length; k++) {
    const [t0, p0] = ms[k]
    const [t1, p1] = ms[k + 1]
    if (t <= t1) {
      const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1
      return p0.map((v, i) => v + (p1[i] - v) * f)
    }
  }
  return ms[ms.length - 1][1]
}

/** Lo que dura la entrada y la salida de una unidad: la de la animación, o la mitad de lo que se ve si es más corta. */
export function durAnim(a, u) {
  return r2(Math.min(a.dur, (u.fin - u.ini) / (u.entrada && u.salida ? 2 : 1)))
}

/** Lo que dura la aparición de cada palabra (Palabra a palabra) y la pose de una a su avance con curva `q`. */
const durPalabra = (a) => r2(a.porPalabra)
const posePalabra = (a) => (u) => {
  const q = curvaAnim(a.curva, u)
  return [q, 1, (1 - q) * a.recorrido]
}

/** Cuándo se ve la letra `j` de una tanda que empieza en `t0` (Máquina de escribir). */
export const letraEn = (a, t0, j) => r2(t0 + j / a.letras)

/**
 * El punto de la animación `a` a `t` s en la unidad `u` (`ini`, `fin`, si entra y si sale, y sus tandas: cada palabra,
 * o la frase entera de un texto en Máquina de escribir, con su comienzo `t0` y sus `n` letras). Devuelve la opacidad,
 * la escala y lo que baja (en `em`) del bloque; en Palabra a palabra, la opacidad y lo que baja cada palabra (`pal`); en
 * Máquina de escribir, las letras que se ven de cada tanda (`letras`) y dónde va el cursor (`cursor`: tanda y letra).
 * `unir.py` (`estado_anim`) hace la misma cuenta, y anima el ASS en línea recta entre los mismos puntos.
 */
export function estadoAnim(a, u, t) {
  const porPalabra = a.id === 'palabras' || a.id === 'maquina'
  const d = durAnim(a, u)
  const bloque = muestras(a, d, (u) => (porPalabra ? [curvaAnim(a.curva, u), 1, 0] : poseBloque(a, u)))
  let pose = [1, 1, 0]
  if (u.entrada && !porPalabra && t - u.ini < d) pose = enMuestras(bloque, t - u.ini)
  else if (u.salida && u.fin - t < d) pose = enMuestras(bloque, u.fin - t)
  const out = { op: fijo(pose[0]), s: fijo(pose[1]), dy: fijo(pose[2]) }
  if (a.id === 'palabras') {
    const dw = durPalabra(a)
    const ms = muestras(a, dw, posePalabra(a))
    out.pal = u.tandas.map(({ t0 }) => {
      const l = t - t0
      const p = l < 0 ? ms[0][1] : l < dw ? enMuestras(ms, l) : [1, 1, 0]
      return [fijo(p[0]), fijo(p[2])]
    })
  }
  if (a.id === 'maquina') {
    let cursor = null
    out.letras = u.tandas.map(({ t0, n }, k) => {
      const siguiente = u.tandas[k + 1]
      if (siguiente && t >= siguiente.t0) return n
      let vistas = 0
      while (vistas < n && t >= letraEn(a, t0, vistas)) vistas++
      if (t >= t0 && vistas < n) cursor = [k, vistas]
      return vistas
    })
    if (a.cursor && cursor) out.cursor = cursor
  }
  return out
}

/** Las letras de un texto (las que no son espacio). */
const letrasDe = (t) => Array.from(t).length

/**
 * La unidad que anima un subtítulo a `pos` s: el subtítulo entero, con una tanda por palabra (con su tiempo, o
 * repartido por sus letras si no lo tiene); en `sola`, la palabra que suena, que entra a su tiempo y sale solo si es
 * la última.
 */
export function unidadSub(sub, pos, estilo, piezas) {
  const pal = sub.palabras ?? []
  const ini = r2(sub.inicio)
  const fin = r2(sub.fin)
  if (estilo?.activa === 'sola') {
    const k = activasDe(sub, pos, estilo)[0] ?? 0
    const a = k === 0 || !pal.length ? ini : r2(Math.max(ini, pal[k].s))
    const ultima = k >= pal.length - 1
    const b = ultima ? fin : r2(Math.min(fin, pal[k + 1].s))
    return { ini: a, fin: b, entrada: true, salida: ultima, tandas: [{ t0: a, n: letrasDe(piezas[0]?.t ?? '') }] }
  }
  const n = []
  for (const p of piezas) n[p.w] = (n[p.w] ?? 0) + letrasDe(p.t)
  const total = n.reduce((x, y) => x + (y ?? 0), 0) || 1
  let antes = 0
  const tandas = n.map((letras, w) => {
    const t0 = pal.length ? r2(Math.min(fin, Math.max(ini, pal[w]?.s ?? ini))) : r2(ini + ((fin - ini) * antes) / total)
    antes += letras ?? 0
    return { t0, n: letras ?? 0 }
  })
  return { ini, fin, entrada: true, salida: true, tandas }
}

/**
 * Las piezas de un texto encima del video: cada palabra con lo que va antes (espacios y saltos, como se escribió), y
 * lo que queda al final (`fin`). En Máquina de escribir la frase entera es una tanda.
 */
export function piezasTexto(ov, a = animResuelta(ov.animacion, ov.anim, true)) {
  const out = []
  let antes = ''
  let o = 0
  for (const t of String(ov.texto ?? '').split(/(\s+)/)) {
    if (!t) continue
    if (/^\s+$/.test(t)) {
      antes += t
      continue
    }
    // En Máquina de escribir, cada palabra sabe cuántas letras de la frase van antes.
    out.push(a?.id === 'maquina' ? { t, antes, w: 0, o } : { t, antes, w: out.length, o: 0 })
    o += letrasDe(t)
    antes = ''
  }
  return { piezas: out, fin: antes }
}

/** La unidad de un texto: de `desde` a `hasta`, con una tanda por palabra (cada una `porPalabra` s después de la
 *  anterior) o, en Máquina de escribir, la frase entera. */
export function unidadTexto(ov, a, piezas) {
  const ini = r2(ov.desde)
  const fin = r2(ov.hasta)
  const tandas =
    a.id === 'maquina'
      ? [{ t0: ini, n: piezas.reduce((x, p) => x + letrasDe(p.t), 0) }]
      : piezas.map((p, k) => ({ t0: r2(ini + k * (a.id === 'palabras' ? durPalabra(a) : 0)), n: letrasDe(p.t) }))
  return { ini, fin, entrada: true, salida: true, tandas }
}

/** La transformación de más de una pose: lo que baja (en `em` de su letra) y su escala. */
const transformDe = (e) => `${e.dy ? ` translateY(${e.dy}em)` : ''}${e.s !== 1 ? ` scale(${e.s})` : ''}`

/** Lo que se guarda en el estado de lo que va por pieza (palabras, letras y cursor). */
const porPiezas = (e) => ({
  ...(e.pal ? { pal: e.pal } : {}),
  ...(e.letras ? { letras: e.letras } : {}),
  ...(e.cursor ? { cursor: e.cursor } : {}),
})

/**
 * Cómo va un texto a `pos` s, o null si no se ve: su opacidad, la transformación de más de su animación (`extraT`) y,
 * en Palabra a palabra y Máquina de escribir, lo de cada pieza (`an`). Los textos de antes se animan como entonces.
 */
export function estadoTexto(ov, pos) {
  if (!(pos >= ov.desde && pos <= ov.hasta)) return null
  const localT = pos - ov.desde
  const remT = ov.hasta - pos
  const a = animResuelta(ov.animacion, ov.anim, true)
  if (!a) return { op: 1, extraT: '' }
  if (a.legado) {
    if (a.id === 'fade') return { op: Math.min(1, localT / 0.22, remT / 0.22), extraT: '' }
    if (a.id === 'pop') {
      const sc = localT < 0.16 ? 0.75 + (localT / 0.16) * 0.25 : 1
      return { op: Math.min(1, localT / 0.12, remT / 0.12), extraT: ` scale(${sc.toFixed(3)})` }
    }
    const dy = localT < 0.22 ? (1 - localT / 0.22) * MEDIDAS.subirSlide : 0
    return { op: Math.min(1, localT / 0.12, remT / 0.12), extraT: ` translateY(${dy.toFixed(1)}px)` }
  }
  const { piezas } = piezasTexto(ov, a)
  const e = estadoAnim(a, unidadTexto(ov, a, piezas), pos)
  const an = porPiezas(e)
  return { op: e.op, extraT: transformDe(e), ...(Object.keys(an).length ? { an } : {}) }
}

/** Cómo va la animación `a` de un subtítulo a `pos` s, o null si no anima: la opacidad, la transformación de más (`t`)
 *  y lo de cada pieza. */
export function estadoSubAnim(sub, pos, estilo, a) {
  if (!a) return null
  const piezas = piezasSub(sub, activasDe(sub, pos, estilo), estilo)
  const e = estadoAnim(a, unidadSub(sub, pos, estilo, piezas), pos)
  return { op: e.op, t: transformDe(e), ...porPiezas(e) }
}

/** El estilo en línea de lo que aún no se escribió (ocupa su sitio, sin verse) y del cursor (no ocupa sitio). */
export const ESTILO_OCULTO = { color: 'transparent', textShadow: 'none' }
export const ESTILO_CURSOR = { display: 'inline-block', width: 0 }

/**
 * Lo que se dibuja de una pieza con el estado `an` de su animación: su estilo (Palabra a palabra: su opacidad y lo que
 * baja) y sus partes (lo que se ve, el cursor y lo que aún no se escribió).
 */
export function partesPieza(p, an) {
  let estilo
  const pal = an?.pal?.[p.w]
  if (pal && (pal[0] !== 1 || pal[1] !== 0))
    estilo = { opacity: pal[0], position: 'relative', top: `${pal[1]}em` }
  if (!an?.letras) return { estilo, partes: [{ t: p.t }] }
  const letras = Array.from(p.t)
  const vistas = Math.max(0, Math.min(letras.length, an.letras[p.w] - p.o))
  const partes = []
  if (vistas) partes.push({ t: letras.slice(0, vistas).join('') })
  const c = an.cursor && an.cursor[0] === p.w ? an.cursor[1] - p.o : -1
  if (c === vistas && (c > 0 || p.o === 0) && c < letras.length) partes.push({ t: '|', cursor: true })
  if (vistas < letras.length) partes.push({ t: letras.slice(vistas).join(''), oculta: true })
  return { estilo, partes }
}
