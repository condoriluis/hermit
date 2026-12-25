// Los tres videos de prueba (A, B y C) como datos: los dos motores dibujan de aquí, y ninguno añade nada suyo.
//
// Una capa es un <div> con su `css`, visible de `desde` a `hasta` (segundos, múltiplos de 0,1 para caer en un cuadro
// exacto a 30 fps). `anim` mueve una propiedad de `de` a `a`; las propiedades son las sueltas de CSS (`opacity`,
// `translate`, `scale`, `rotate`, `filter`), que los dos motores ponen igual. Nada es al azar: `ruido` da siempre lo mismo.
const FONDO = '#0b0e11'
const TEXTO = '#e8edf2'
const SUAVE = '#8b97a5'
const ACENTO = '#2dd4bf'
const AVISO = '#fbbf24'
const COLORES = [ACENTO, AVISO, '#4ade80', '#f87171', '#5eead4']

/** Las curvas, en cubic-bezier: es lo que hablan los dos (Easing.bezier y `easing` de Web Animations). */
export const CURVAS = {
  recta: [0, 0, 1, 1],
  sale: [0.16, 1, 0.3, 1],
  entra: [0.7, 0, 0.84, 0],
  vaiven: [0.65, 0, 0.35, 1]
}

const r1 = (n) => Math.round(n * 10) / 10
const ruido = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
const mueve = (prop, de, a, desde, dura, curva = 'sale') => ({ prop, de, a, desde: r1(desde), dura: r1(dura), curva })
const linea = (arriba, css) => ({ left: '80px', right: '80px', top: `${arriba}px`, textAlign: 'center', ...css })

/** Entra desde abajo y sale por arriba, en una sola pista por propiedad. */
const entraYsale = (desde, hasta, mas = 0) => [
  mueve('opacity', 0, 1, desde + mas, 0.5),
  mueve('opacity', 1, 0, hasta - 0.4, 0.4, 'entra'),
  mueve('translate', [0, 80], [0, 0], desde + mas, 0.7),
  mueve('translate', [0, 0], [0, -60], hasta - 0.4, 0.4, 'entra')
]

function videoA() {
  const capas = []
  const frases = [
    ['Una idea', 'Se escribe en una frase'],
    ['Un guion', 'Cada escena dice una cosa'],
    ['Una voz', 'Clara y sin prisa'],
    ['Un video', 'Vertical, de treinta segundos'],
    ['Un canal', 'Que publica solo']
  ]
  frases.forEach(([titulo, pie], i) => {
    const desde = i * 6
    const hasta = desde + 6
    capas.push(
      {
        id: `a-fondo-${i}`,
        tipo: 'caja',
        desde,
        hasta,
        css: {
          inset: '0',
          background: `linear-gradient(160deg, ${FONDO} 0%, #181d24 55%, ${COLORES[i]} 220%)`
        },
        anim: [mueve('opacity', i ? 0 : 1, 1, desde, 0.5, 'vaiven')]
      },
      {
        id: `a-imagen-${i}`,
        tipo: 'imagen',
        src: 'icono.png',
        desde,
        hasta,
        css: { left: '290px', top: '420px', width: '500px', height: '500px' },
        anim: [
          mueve('opacity', 0, 1, desde, 0.4),
          mueve('opacity', 1, 0, hasta - 0.4, 0.4, 'entra'),
          mueve('scale', 0.7, 1, desde, 0.8),
          mueve('scale', 1, 1.12, desde + 0.8, 5.2, 'recta')
        ]
      },
      {
        id: `a-titulo-${i}`,
        tipo: 'texto',
        texto: titulo,
        desde,
        hasta,
        css: linea(1040, { fontFamily: 'Archivo Black', fontSize: '132px', lineHeight: '150px', color: TEXTO }),
        anim: entraYsale(desde, hasta, 0.2)
      },
      {
        id: `a-pie-${i}`,
        tipo: 'texto',
        texto: pie,
        desde,
        hasta,
        css: linea(1230, { fontFamily: 'Inter', fontSize: '56px', lineHeight: '70px', color: SUAVE }),
        anim: entraYsale(desde, hasta, 0.4)
      }
    )
  })
  return { id: 'A', nombre: 'Simple', segundos: 30, capas }
}

function videoB() {
  const capas = [
    {
      id: 'b-fondo',
      tipo: 'caja',
      desde: 0,
      hasta: 30,
      css: { inset: '-200px', background: `radial-gradient(circle at 50% 40%, #181d24 0%, ${FONDO} 60%)` },
      anim: [mueve('scale', 1, 1.3, 0, 30, 'recta')]
    }
  ]
  // Manchas grandes con desenfoque, moviéndose siempre.
  for (let i = 0; i < 6; i++) {
    const lado = 420 + Math.round(ruido(i) * 260)
    const paso = (n) => [Math.round((ruido(i * 7 + n) - 0.5) * 700), Math.round((ruido(i * 11 + n) - 0.5) * 900)]
    capas.push({
      id: `b-mancha-${i}`,
      tipo: 'caja',
      desde: 0,
      hasta: 30,
      css: {
        left: `${Math.round(ruido(i + 20) * 700)}px`,
        top: `${Math.round(ruido(i + 40) * 1500)}px`,
        width: `${lado}px`,
        height: `${lado}px`,
        borderRadius: '50%',
        background: COLORES[i % 5],
        filter: 'blur(90px)',
        opacity: '0.35'
      },
      anim: [0, 1, 2, 3, 4].map((n) => mueve('translate', paso(n), paso(n + 1), n * 6, 6, 'vaiven'))
    })
  }
  // Sesenta fichas con sombra que giran y cruzan la pantalla.
  for (let i = 0; i < 60; i++) {
    const x = Math.round((ruido(i + 100) - 0.5) * 500)
    const nace = r1(ruido(i + 300) * 4)
    const giro = Math.round((ruido(i + 200) - 0.5) * 720)
    const anim = []
    for (let n = 0; n < 4; n++)
      anim.push(
        mueve('translate', [0, 0], [x, -2300], nace + n * 6.4, 6.4, 'recta'),
        mueve('rotate', 0, giro, nace + n * 6.4, 6.4, 'recta')
      )
    capas.push({
      id: `b-ficha-${i}`,
      tipo: 'caja',
      desde: 0,
      hasta: 30,
      css: {
        left: `${Math.round(ruido(i + 400) * 1000)}px`,
        top: '2000px',
        width: `${40 + Math.round(ruido(i + 500) * 80)}px`,
        height: `${40 + Math.round(ruido(i + 600) * 80)}px`,
        borderRadius: '18px',
        background: `linear-gradient(135deg, ${COLORES[i % 5]}, #12161b)`,
        boxShadow: '0 24px 48px rgba(0, 0, 0, 0.6)'
      },
      anim
    })
  }
  // Tarjetas que entran enfocándose, y un contador encima.
  for (let i = 0; i < 6; i++) {
    const desde = i * 5
    capas.push({
      id: `b-tarjeta-${i}`,
      tipo: 'texto',
      texto: ['Capas', 'Sombras', 'Curvas', 'Desenfoque', 'Giros', 'Final'][i],
      desde,
      hasta: desde + 5,
      css: linea(1180, {
        fontFamily: 'Archivo Black',
        fontSize: '110px',
        lineHeight: '260px',
        color: TEXTO,
        background: 'rgba(18, 22, 27, 0.86)',
        border: `3px solid ${COLORES[i % 5]}`,
        borderRadius: '48px',
        boxShadow: '0 40px 90px rgba(0, 0, 0, 0.6)'
      }),
      anim: [
        mueve('filter', 24, 0, desde, 0.7),
        mueve('filter', 0, 24, desde + 4.5, 0.5, 'entra'),
        mueve('opacity', 0, 1, desde, 0.5),
        mueve('opacity', 1, 0, desde + 4.5, 0.5, 'entra'),
        mueve('scale', 1.4, 1, desde, 0.9),
        mueve('rotate', -8, 0, desde, 0.9)
      ]
    })
  }
  capas.push({
    id: 'b-contador',
    tipo: 'contador',
    cuenta: { de: 0, a: 1000000, desde: 1, dura: 27, curva: 'vaiven' },
    desde: 0,
    hasta: 30,
    css: linea(700, {
      fontFamily: 'JetBrains Mono',
      fontSize: '150px',
      lineHeight: '180px',
      color: ACENTO,
      textShadow: '0 0 40px rgba(45, 212, 191, 0.6)'
    }),
    anim: [mueve('scale', 0.6, 1, 0, 0.8)]
  })
  return { id: 'B', nombre: 'Mucho movimiento', segundos: 30, capas }
}

const GUION =
  'Hermit convierte una idea en un video corto. Primero escribe el guion y lo parte en momentos. Después graba la voz y ' +
  'mide cuándo suena cada palabra. Con esos tiempos arma las escenas. Cada dato entra justo cuando se dice. La música ' +
  'baja mientras alguien habla. Los subtítulos siguen la voz palabra por palabra. Al final revisa el resultado cuadro ' +
  'por cuadro. Si algo no se lee lo cambia y vuelve a dibujar. Tú solo eliges el tema y apruebas. El resto pasa en tu ' +
  'computadora sin subir nada. Así sale un video cada día sin perder la tarde. Prueba con una idea pequeña y mira cómo ' +
  'queda antes de hacer la siguiente.'

/** Las palabras de C con su segundo, como las daría la transcripción: reparte la voz en 58 s según su largo. */
function palabrasDeC() {
  const textos = GUION.split(' ')
  const peso = (p) => p.length + 2.5 + (p.endsWith('.') ? 4 : 0)
  const total = textos.reduce((s, p) => s + peso(p), 0)
  let en = 0
  return textos.map((p) => {
    const desde = r1(1 + (en / total) * 57)
    en += peso(p)
    return { texto: p, desde, hasta: r1(1 + (en / total) * 57) }
  })
}

function videoC() {
  const palabras = palabrasDeC()
  // Hasta cuatro palabras por subtítulo, y un punto siempre lo cierra.
  const grupos = []
  let grupo = []
  for (const p of palabras) {
    grupo.push(p)
    if (grupo.length === 4 || p.texto.endsWith('.')) {
      grupos.push(grupo)
      grupo = []
    }
  }
  if (grupo.length) grupos.push(grupo)
  const capas = []
  const escenas = ['Idea', 'Guion', 'Voz', 'Escenas', 'Música', 'Subtítulos', 'Revisión', 'Listo', 'En casa', 'Prueba']
  escenas.forEach((titulo, i) => {
    const desde = i * 6
    const hasta = desde + 6
    capas.push(
      {
        id: `c-fondo-${i}`,
        tipo: 'caja',
        desde,
        hasta,
        css: { inset: '0', background: `linear-gradient(200deg, #181d24 0%, ${FONDO} 60%, ${COLORES[i % 5]} 260%)` },
        anim: [mueve('opacity', i ? 0 : 1, 1, desde, 0.4, 'vaiven')]
      },
      {
        id: `c-panel-${i}`,
        tipo: 'caja',
        desde,
        hasta,
        css: {
          left: '140px',
          top: '360px',
          width: '800px',
          height: '700px',
          borderRadius: '56px',
          background: '#12161b',
          border: '3px solid #323c49',
          boxShadow: '0 40px 80px rgba(0, 0, 0, 0.5)'
        },
        anim: [
          mueve('translate', [i % 2 ? 1000 : -1000, 0], [0, 0], desde, 0.7),
          mueve('rotate', i % 2 ? 6 : -6, 0, desde, 0.9)
        ]
      },
      {
        id: `c-imagen-${i}`,
        tipo: 'imagen',
        src: 'icono.png',
        desde,
        hasta,
        css: { left: '380px', top: '440px', width: '320px', height: '320px' },
        anim: [mueve('scale', 0, 1, desde + 0.4, 0.6), mueve('rotate', 0, i % 2 ? 8 : -8, desde + 1, 5, 'vaiven')]
      },
      {
        id: `c-titulo-${i}`,
        tipo: 'texto',
        texto: titulo,
        desde,
        hasta,
        css: linea(830, { fontFamily: 'Archivo Black', fontSize: '104px', lineHeight: '130px', color: TEXTO }),
        anim: entraYsale(desde, hasta, 0.5)
      }
    )
  })
  grupos.forEach((g, i) => {
    capas.push({
      id: `c-sub-${i}`,
      tipo: 'subtitulo',
      palabras: g,
      color: ACENTO,
      desde: g[0].desde,
      // Hasta que empiece el siguiente: así no parpadea entre uno y otro.
      hasta: grupos[i + 1]?.[0].desde ?? 60,
      css: linea(1330, {
        fontFamily: 'Archivo Black',
        fontSize: '78px',
        lineHeight: '104px',
        color: TEXTO,
        textShadow: '0 6px 18px rgba(0, 0, 0, 0.8)'
      }),
      anim: [mueve('scale', 0.9, 1, g[0].desde, 0.2)]
    })
  })
  return {
    id: 'C',
    nombre: 'Corto con voz, música y subtítulos',
    segundos: 60,
    capas,
    palabras,
    audios: [
      { id: 'voz', src: 'voz.wav', volumen: 1 },
      { id: 'musica', src: 'musica.wav', volumen: 0.25 }
    ]
  }
}

export const MEDIDAS = { ancho: 1080, alto: 1920, fps: 30, fondo: FONDO }
export const FUENTES = {
  Inter: 'Inter-SemiBold.ttf',
  'Archivo Black': 'ArchivoBlack-Regular.ttf',
  'JetBrains Mono': 'JetBrainsMono-Bold.ttf'
}
export const videos = () => [videoA(), videoB(), videoC()].map((v) => ({ ...MEDIDAS, audios: [], ...v }))
export const video = (id) => {
  const v = videos().find((x) => x.id === id)
  if (!v) throw new Error(`No hay un video «${id}»: son A, B y C.`)
  return v
}

/** El valor de una propiedad animada como lo escribe CSS. Los dos motores pasan por aquí. */
export function valorCss(prop, v) {
  if (prop === 'translate') return `${v[0]}px ${v[1]}px`
  if (prop === 'rotate') return `${v}deg`
  if (prop === 'filter') return `blur(${v}px)`
  return String(v)
}
/** El contador, con sus puntos de millar y siempre del mismo largo de cifra. */
export const cifra = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
