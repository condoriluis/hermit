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
 * se pinta (`toFixed`), para que dos cuadros que se pintan igual tengan el mismo estado.
 */
export function estadoDe({ subtitulos, textos, estilo }, frame, fps) {
  const pos = frame / fps
  const visibles = (textos ?? []).flatMap((ov, i) => {
    if (!(pos >= ov.desde && pos <= ov.hasta)) return []
    const localT = pos - ov.desde
    const remT = ov.hasta - pos
    let op = 1
    let extraT = ''
    if (ov.animacion === 'fade') op = Math.min(1, localT / 0.22, remT / 0.22)
    else if (ov.animacion === 'pop') {
      const sc = localT < 0.16 ? 0.75 + (localT / 0.16) * 0.25 : 1
      extraT = ` scale(${sc.toFixed(3)})`
      op = Math.min(1, localT / 0.12, remT / 0.12)
    } else if (ov.animacion === 'slide') {
      const dy = localT < 0.22 ? (1 - localT / 0.22) * MEDIDAS.subirSlide : 0
      extraT = ` translateY(${dy.toFixed(1)}px)`
      op = Math.min(1, localT / 0.12, remT / 0.12)
    }
    return [{ i, op, extraT }]
  })
  const si = (subtitulos ?? []).findIndex((s) => pos >= s.inicio && pos <= s.fin)
  const sub = si < 0 ? null : subtitulos[si]
  const activas = sub ? activasDe(sub, pos, estilo) : []
  return { sub: si < 0 ? null : { i: si, activas }, textos: visibles }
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
 * renglón, un espacio o nada) y si es la que suena. En `sola`, solo esa palabra.
 */
export function piezasSub(sub, activas, estilo) {
  const pal = sub.palabras ?? []
  if (estilo?.activa === 'sola') return [{ t: pal.length ? pal[activas[0] ?? 0].t : sub.texto, antes: '', activa: false }]
  if (sub.fichas) {
    // Dónde empieza cada renglón de la página (después de la primera ficha).
    const cortes = new Set((sub.lineas ?? []).slice(0, -1).map((_, j, ls) => ls.slice(0, j + 1).reduce((a, b) => a + b, 0)))
    return sub.fichas.map((f, idx) => ({
      t: f.t,
      antes: cortes.has(idx) ? '\n' : idx > 0 && !f.pegada ? ' ' : '',
      activa: f.p !== undefined && activas.includes(f.p),
    }))
  }
  if (pal.length) return pal.map((w, idx) => ({ t: w.t, antes: idx > 0 ? ' ' : '', activa: activas.includes(idx) }))
  return [{ t: sub.texto, antes: '', activa: false }]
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
 */
export function cssSub(e, letra, familia) {
  const trazo = anillo(e.trazo * letra, e.trazoColor)
  const d = e.sombraDist * letra
  // La sombra dura: una copia de la capa (letra y trazo, o fondo) desplazada, como la de libass.
  const sombra = e.sombra > 0 && d > 0 ? `drop-shadow(${px(d)} ${px(d)} 0 ${conAlfa('#000000', e.sombra)})` : ''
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
    capa: { textShadow: trazo.length ? trazo.join(', ') : 'none', ...(sombra ? { filter: sombra } : {}) },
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
  if (!f && !pildora) return { caja, capas: [texto] }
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
  return { caja, capas: [fondo, texto] }
}
