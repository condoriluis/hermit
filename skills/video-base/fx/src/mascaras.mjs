// Qué dibuja un efecto encima del video en un momento (Spec 15.K1): un color y, de cada píxel, cuánto tapa (0-255). Es la
// única definición: la usan las piezas del kit (`Viñeta`, `Letterbox`, `ZoomCorte`, `BarridoCorte`), el export de los
// proyectos del Editor (`scripts/efectos.mjs`, que llama `unir.py`) y la vista previa (`shared/efectos.ts`). JS sin
// dependencias: corre igual en el navegador, en Remotion y en Node.
//
// Todo va en segundos y en partes del cuadro: el mismo efecto se ve igual a 720p que a 1080p, y a 30 que a 60 cuadros.

const COLOR = /^#[0-9a-f]{6}$/i

/**
 * Los efectos y sus ajustes: el valor por defecto de cada uno y, si es un número, de cuánto a cuánto va. Un ajuste es un
 * número (`rango`), un color `#rrggbb` o sí o no, según su valor por defecto. Los leen el Editor y el agente.
 */
export const PARAMS_EFECTO = {
  vineta: { intensidad: { defecto: 0.42, rango: [0, 1] }, respira: { defecto: false } },
  cine: { alto: { defecto: 0.11, rango: [0.01, 0.5] }, color: { defecto: '#000000' } },
  estelas: { intensidad: { defecto: 1, rango: [0, 3] }, color: { defecto: '#ffffff' } },
  barrido: { color: { defecto: '#ffffff' } }
}

/** Si `valor` vale para un ajuste de `PARAMS_EFECTO`. */
export function valeParam({ defecto, rango }, valor) {
  if (rango) return typeof valor === 'number' && valor >= rango[0] && valor <= rango[1]
  return typeof defecto === 'boolean' ? typeof valor === 'boolean' : typeof valor === 'string' && COLOR.test(valor)
}

/** Los cuadros del kit, a 30 por segundo, en segundos. */
const cuadros = (n) => n / 30
/** Lo que tardan en entrar las barras de `cine`. */
export const ENTRADA_CINE = cuadros(15)
/** El latido de una viñeta que respira: su fuerza va de `base - amplitud` a `base + amplitud` cada `periodo` segundos. */
export const LATIDO = { base: 0.85, amplitud: 0.15, periodo: cuadros(90) }

const tope = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
/** De 0 a 1 entre `a` y `b`, suave al empezar y al acabar. */
function avance(t, a, b) {
  const u = tope((t - a) / (b - a))
  return u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2
}
/** Aparece en 2 cuadros y se va en los últimos `sale`. */
const asoma = (t, dur, sale) => Math.min(avance(t, 0, cuadros(2)), 1 - avance(t, dur - cuadros(sale), dur))

/** Lo último que da `f` para estos argumentos: lo que cuesta de un cuadro y no cambia con el tiempo se hace una vez. */
function recuerda(f) {
  let clave
  let valor
  return (...args) => {
    const k = args.join()
    if (k !== clave) [clave, valor] = [k, f(...args)]
    return valor
  }
}

/** Cuánto se oscurece cada píxel, de 0 a 1: nada hasta el 52 % de una elipse algo más ancha que el cuadro. */
const formaVineta = recuerda((ancho, alto) => {
  const forma = new Float32Array(ancho * alto)
  for (let y = 0, i = 0; y < alto; y++) {
    const v = ((y + 0.5) / alto - 0.45) ** 2
    for (let x = 0; x < ancho; x++, i++) {
      const u = ((x + 0.5) / ancho - 0.5) / 1.15
      forma[i] = tope((Math.sqrt(u * u + v) - 0.52) / 0.48)
    }
  }
  return forma
})

function vineta(m, ancho, alto, t, _dur, { intensidad, respira }) {
  const pulso = respira ? LATIDO.base + LATIDO.amplitud * Math.sin((t / LATIDO.periodo) * Math.PI * 2) : 1
  const forma = formaVineta(ancho, alto)
  const op = 255 * intensidad * pulso
  for (let i = 0; i < m.length; i++) m[i] = forma[i] * op + 0.5
}

function cine(m, ancho, alto, t, _dur, { alto: parte, entrada = ENTRADA_CINE }) {
  const p = entrada > 0 ? 1 - (1 - tope(t / entrada)) ** 3 : 1
  const barra = parte * p * alto
  m.fill(255, 0, Math.round(barra) * ancho)
  m.fill(255, Math.round(alto - barra) * ancho)
}

/** Las estelas: una de grado y medio cada 20, que nacen lejos del centro. De cada píxel, su ángulo dentro de esos 20
 *  grados (en 65536 partes) y cuánto tapa si le toca una. */
const PASO = 20
const formaEstelas = recuerda((ancho, alto) => {
  const mayor = Math.max(ancho, alto)
  const angulo = new Uint16Array(ancho * alto)
  const fuerza = new Float32Array(ancho * alto)
  // El radio donde acaba el degradado: la esquina de un cuadrado de 2,6 veces el lado mayor.
  const radio = 1.3 * Math.SQRT2 * mayor
  for (let y = 0, i = 0; y < alto; y++) {
    const dy = y + 0.5 - alto / 2
    for (let x = 0; x < ancho; x++, i++) {
      const dx = x + 0.5 - ancho / 2
      const f = (Math.sqrt(dx * dx + dy * dy) / radio - 0.22) / 0.38
      if (f <= 0) continue
      fuerza[i] = 255 * 0.2 * Math.min(1, f)
      angulo[i] = (((Math.atan2(dx, -dy) * 180) / Math.PI + 360) / PASO) * 65536
    }
  }
  return { angulo, fuerza }
})

function estelas(m, ancho, alto, t, dur, { intensidad }) {
  const op = asoma(t, dur, 4)
  const { angulo, fuerza } = formaEstelas(ancho, alto)
  // Giran 14 grados por cuadro del kit.
  const giro = Math.round(((((t * 30 * 14 * intensidad) % PASO) + PASO) / PASO) * 65536)
  const desde = (9 / PASO) * 65536
  const largo = (1.5 / PASO) * 65536
  for (let i = 0; i < m.length; i++) {
    if (((angulo[i] - giro - desde) & 65535) < largo) m[i] = fuerza[i] * op + 0.5
  }
  // El núcleo que late: crece al apagarse.
  const radio = 0.17 * Math.SQRT2 * 0.7 * Math.max(ancho, alto) * (0.6 + 0.5 * (1 - op))
  const [x0, x1] = [Math.max(0, Math.floor(ancho / 2 - radio)), Math.min(ancho, Math.ceil(ancho / 2 + radio))]
  const [y0, y1] = [Math.max(0, Math.floor(alto / 2 - radio)), Math.min(alto, Math.ceil(alto / 2 + radio))]
  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - alto / 2
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - ancho / 2
      const r = Math.sqrt(dx * dx + dy * dy) / radio
      if (r < 1) m[y * ancho + x] = 255 * 0.8 * (1 - r) * op + 0.5
    }
  }
}

/** El perfil de la banda de luz a lo ancho (`n` pasos por píxel, desde su centro): sus tramos rectos, desenfocados. */
const PUNTOS = [
  [-0.5, 0],
  [-0.2, 1 / 3],
  [0, 1]
]
const POR_PIXEL = 4
const perfilBarrido = recuerda((ancho, sigma) => {
  const recto = (d) => {
    const u = -Math.abs(d) / ancho
    if (u <= PUNTOS[0][0]) return 0
    const k = u <= PUNTOS[1][0] ? 0 : 1
    const [[a, va], [b, vb]] = [PUNTOS[k], PUNTOS[k + 1]]
    return va + ((vb - va) * (u - a)) / (b - a)
  }
  const pesos = Array.from({ length: 61 }, (_, i) => [(i - 30) / 10, Math.exp(-(((i - 30) / 10) ** 2) / 2)])
  const suma = pesos.reduce((s, [, p]) => s + p, 0)
  const n = Math.ceil((ancho / 2 + 3 * sigma) * POR_PIXEL) + 2
  return Float32Array.from({ length: n }, (_, i) =>
    pesos.reduce((s, [d, p]) => s + (p * recto(i / POR_PIXEL + d * sigma)) / suma, 0)
  )
})

function barrido(m, ancho, alto, t, dur) {
  const op = 255 * asoma(t, dur, 3)
  const banda = 0.22 * ancho
  const perfil = perfilBarrido(banda, (6 / 1080) * Math.min(ancho, alto))
  const cos = Math.cos(Math.PI / 10)
  const sen = Math.sin(Math.PI / 10)
  // El centro de la banda cruza de fuera a fuera; la banda va inclinada 18 grados.
  const centro = (-0.3 + 1.6 * avance(t, 0, dur)) * ancho + banda / 2
  const medio = (perfil.length - 2) / POR_PIXEL
  for (let y = 0; y < alto; y++) {
    const cruza = centro - ((y + 0.5 - alto / 2) * sen) / cos
    const x1 = Math.min(ancho, Math.ceil(cruza + medio / cos))
    for (let x = Math.max(0, Math.floor(cruza - medio / cos)); x < x1; x++) {
      const d = Math.abs((x + 0.5 - cruza) * cos) * POR_PIXEL
      const k = Math.floor(d)
      if (k + 1 < perfil.length) m[y * ancho + x] = (perfil[k] + (perfil[k + 1] - perfil[k]) * (d - k)) * op + 0.5
    }
  }
}

const DIBUJA = { vineta, cine, estelas, barrido }

/** De lo que trae `crudo`, los ajustes que son de ese efecto, valen y no son los de por defecto: lo que se guarda. */
export const paramsPropios = (tipo, crudo) =>
  Object.fromEntries(
    Object.entries(PARAMS_EFECTO[tipo])
      .map(([k, p]) => [k, typeof crudo?.[k] === 'string' ? crudo[k].toLowerCase() : crudo?.[k], p])
      .filter(([, v, p]) => valeParam(p, v) && v !== p.defecto)
  )

/** Los ajustes de un efecto con los de por defecto en lo que no trae. */
export const paramsDeEfecto = (tipo, params) => ({
  ...Object.fromEntries(Object.entries(PARAMS_EFECTO[tipo]).map(([k, p]) => [k, p.defecto])),
  ...params
})

/** El color con el que tapa un efecto; la viñeta siempre es negra. */
export const colorDeEfecto = (tipo, params) => paramsDeEfecto(tipo, params).color ?? '#000000'

/**
 * Hasta qué segundo cambia lo que dibuja un efecto (`cambia`): desde ahí sigue igual o, si `repite`, vuelve a empezar.
 * Así el export y la vista previa no dibujan dos veces el mismo cuadro. `Infinity`: cambia mientras dura.
 */
export function ritmoDeEfecto(tipo, params) {
  if (tipo === 'vineta') return paramsDeEfecto(tipo, params).respira ? { cambia: LATIDO.periodo, repite: true } : { cambia: 0, repite: false }
  return { cambia: tipo === 'cine' ? ENTRADA_CINE : Number.POSITIVE_INFINITY, repite: false }
}

/**
 * Cuánto tapa un efecto en cada píxel de un cuadro de `ancho` × `alto`, de 0 a 255, `t` segundos después de aparecer y si
 * dura `dur`. En `destino` si se da (del tamaño del cuadro), para no pedir memoria en cada cuadro.
 */
export function mascaraDeEfecto(tipo, params, t, dur, ancho, alto, destino = new Uint8Array(ancho * alto)) {
  destino.fill(0)
  DIBUJA[tipo](destino, ancho, alto, t, dur, paramsDeEfecto(tipo, params))
  return destino
}
