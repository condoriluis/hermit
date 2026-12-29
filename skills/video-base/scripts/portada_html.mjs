// La portada de un cuadro del vídeo con su título encima, en HTML (PORTADA.md). Una sola página para los dos que la
// dibujan: `portada_sin_ia.mjs`, que la captura con Chrome, y la vista previa del Editor de Hermit, que la pone en un
// iframe a escala. Así lo que se ve al editar el título es lo que se exporta. Puro: sin disco, sin procesos, sin red.
//
// `portada.json`, junto a la portada (`portada.png` → `portada.json`), guarda cómo se hizo: el título que propuso el
// agente, el editado, el segundo del cuadro, la letra, el color y el aspecto del título. Lo escribe
// `portada_sin_ia.mjs` al hacerla y el Editor al aplicarla.

/** El tamaño de la portada: 1080×1920 la vertical (el primer cuadro del vídeo) y 1280×720 la miniatura de YouTube. */
export const tamanoDe = (horizontal) => (horizontal ? { w: 1280, h: 720 } : { w: 1080, h: 1920 })

/**
 * Dónde va el título, en píxeles de la portada. Vertical: la zona que se ve en la cuadrícula del perfil y no tapan el
 * texto ni los botones, de 300 a 1350 de alto y de 120 a 860 de ancho. Horizontal: la mitad izquierda sin el 5 % de
 * los bordes, porque abajo a la derecha YouTube pone la duración.
 */
export const zonaDe = (horizontal) =>
  horizontal ? { arriba: 64, abajo: 656, izquierda: 64, derecha: 640 } : { arriba: 300, abajo: 1350, izquierda: 120, derecha: 860 }

/**
 * Lo que se puede cambiar del título y entre qué valores. `tamano` en px (`null`: el más grande que cabe, como siempre);
 * `posicion` de 0 (arriba de la zona) a 1 (abajo), 0,5 centrado; `contorno` en em (0: sin él); `sombra`, su opacidad.
 */
export const DEFECTO = { tamano: null, posicion: 0.5, contorno: 0.09, sombra: 0.6, resaltar: '' }
export const LIMITES = { tamano: [40, 280], posicion: [0, 1], contorno: [0, 0.2], sombra: [0, 1] }

const limitar = (v, [a, b]) => Math.min(b, Math.max(a, v))
const redondo = (v, decimales) => Math.round(v * 10 ** decimales) / 10 ** decimales
/** Un número de verdad, o `undefined` (lo que no vino, o vino sin valor). */
const numero = (v) => (v === undefined || v === null || v === true || v === '' ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined)

export const escapar = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/**
 * La página. `fondo`: la dirección del cuadro (en el script, el JPG en base64; en la vista previa, la del servidor).
 * `fuente`: la de la letra del estilo, o `null` (Arial Black). `color`: el del título (blanco si no viene) o, con
 * `resaltar`, el de esas palabras (#ffe600 si no viene). `tamano`, `posicion`, `contorno` y `sombra` solo cambian algo si
 * vienen: sin ellos la página es, letra por letra, la de siempre.
 */
export function htmlPortada({ horizontal = false, fondo, fuente = null, titulo, color, resaltar: pedido, tamano, posicion, contorno, sombra }) {
  const { w: W, h: H } = tamanoDe(horizontal)
  const ZONA = zonaDe(horizontal)
  // `resaltar`: solo esas palabras van en el color; el resto del título queda blanco.
  const resaltar = typeof pedido === 'string' ? pedido.trim() : ''
  const blanco = typeof color === 'string' ? color : '#fff'
  const golpe = resaltar ? (typeof color === 'string' ? color : '#ffe600') : blanco
  let tituloHtml = escapar(titulo.trim())
  const i = resaltar ? titulo.toLowerCase().indexOf(resaltar.toLowerCase()) : -1
  if (i >= 0) {
    tituloHtml = `${escapar(titulo.slice(0, i))}<span class="acento">${escapar(titulo.slice(i, i + resaltar.length))}</span>${escapar(titulo.slice(i + resaltar.length))}`
  }
  // Lo que el usuario cambió en el Editor, después de lo de siempre: a igual selector, gana lo último.
  const extra = []
  if (tamano !== undefined && tamano !== null) extra.push(`.titulo { font-size: ${Math.round(tamano)}px; }`)
  if (posicion !== undefined) {
    // Dos rellenos se reparten el alto que sobra: arriba `posicion` y abajo el resto. El título nunca sale de la zona.
    const p = redondo(limitar(posicion, LIMITES.posicion), 3)
    extra.push(`.titulo { flex-direction: column; } .titulo::before { content: ''; flex: ${p} 1 0; } .titulo::after { content: ''; flex: ${redondo(1 - p, 3)} 1 0; }`)
  }
  if (contorno !== undefined) extra.push(`.titulo { -webkit-text-stroke: ${redondo(contorno, 3)}em #000; }`)
  if (sombra !== undefined) extra.push(`.titulo { text-shadow: ${sombra > 0 ? `0 0.06em 0.12em rgba(0,0,0,${redondo(sombra, 2)})` : 'none'}; }`)
  return `<!doctype html><meta charset="utf-8"><style>
${fuente ? `@font-face { font-family: Estilo; src: url("${fuente}"); }` : ''}
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
body { background: url("${fondo}") center / cover; }
.sombra { position: absolute; inset: 0; background: ${horizontal ? 'linear-gradient(90deg, rgba(0,0,0,.6), rgba(0,0,0,.1) 65%)' : 'radial-gradient(ellipse at 45% 42%, rgba(0,0,0,.15), rgba(0,0,0,.55))'}; }
.titulo {
  position: absolute; left: ${ZONA.izquierda}px; width: ${ZONA.derecha - ZONA.izquierda}px; top: ${ZONA.arriba}px;
  height: ${ZONA.abajo - ZONA.arriba}px; display: flex; align-items: center; justify-content: center; text-align: center;
  font-family: ${fuente ? 'Estilo, ' : ''}'Arial Black', Impact, sans-serif; font-weight: 900; line-height: 1.02;
  color: ${resaltar ? '#fff' : blanco}; -webkit-text-stroke: 0.09em #000; paint-order: stroke fill;
  text-shadow: 0 0.06em 0.12em rgba(0,0,0,.6); overflow-wrap: break-word;
}
.acento { color: ${golpe}; }
${extra.map((r) => `${r}\n`).join('')}</style><div class="sombra"></div><div class="titulo"><span id="t">${tituloHtml}</span></div>`
}

/**
 * Lo que falta para dibujar el título, con su letra ya cargada: el tamaño (la más grande que cabe, de dos a cuatro
 * renglones que no pasen de la mitad de la zona de alto; con `fijo`, el que ya trae la página) y el aire entre
 * renglones. De siempre van juntos (1.02), y ahí la tilde de una mayúscula se mete en el renglón de arriba: «SE» bajo
 * una tilde se leía «SF». Cuánto hace falta depende de la letra (en Anton una «Ó» sube 1,10 em; en Courier Prime, 0,84),
 * así que se mide; sin una mayúscula con tilde debajo de otro renglón, nada cambia.
 *
 * Corre dentro de la página (el script la pasa a Chrome como texto; el Editor la llama sobre el documento del iframe),
 * así que no usa nada de fuera. Devuelve el tamaño, en px.
 */
export async function ajustarTitulo(document, fijo = false) {
  await document.fonts.ready
  const t = document.getElementById('t'), caja = t.parentElement
  const estilo = document.defaultView.getComputedStyle(caja)
  const lapiz = document.createElement('canvas').getContext('2d')
  lapiz.font = `${estilo.fontWeight} 200px ${estilo.fontFamily}`
  const CON_TILDE = /\p{Lu}\p{M}/u
  const mide = (texto) => lapiz.measureText(texto)

  /** El texto de cada renglón, como quedó partido. */
  const renglones = () => {
    const fuera = []
    const nodos = document.createTreeWalker(t, 4)
    while (nodos.nextNode()) {
      const n = nodos.currentNode
      for (let i = 0; i < n.length; i++) {
        const r = document.createRange()
        r.setStart(n, i)
        r.setEnd(n, i + 1)
        const [b] = r.getClientRects()
        if (!b || !n.nodeValue[i].trim()) continue
        const ultimo = fuera.at(-1)
        if (ultimo && Math.abs(ultimo.y - b.top) < 4) ultimo.texto += n.nodeValue[i]
        else fuera.push({ y: b.top, texto: n.nodeValue[i] })
      }
    }
    return fuera.map((r) => r.texto)
  }
  const separar = () => {
    caja.style.lineHeight = ''
    if (!CON_TILDE.test(t.textContent.normalize('NFD'))) return
    const px = parseFloat(estilo.fontSize)
    // El contorno sale la mitad de su grosor por cada lado, y entre los dos renglones queda un poco de aire.
    const contorno = (parseFloat(estilo.webkitTextStrokeWidth) || 0) / px
    const lineas = renglones()
    let alto = parseFloat(estilo.lineHeight) / px
    for (let i = 1; i < lineas.length; i++) {
      if (!CON_TILDE.test(lineas[i].normalize('NFD'))) continue
      const hace = (mide(lineas[i - 1]).actualBoundingBoxDescent + mide(lineas[i]).actualBoundingBoxAscent) / 200
      alto = Math.max(alto, hace + contorno + 0.03)
    }
    caja.style.lineHeight = alto.toFixed(3)
  }

  if (fijo) {
    separar()
    return parseFloat(estilo.fontSize)
  }
  for (let px = 210; px >= 60; px -= 4) {
    caja.style.fontSize = px + 'px'
    separar()
    if (t.offsetWidth <= caja.clientWidth && t.offsetHeight <= caja.clientHeight * 0.55) break
  }
  return parseFloat(caja.style.fontSize)
}

/** Un color de CSS sencillo (#rgb… o un nombre), o `null`: lo que viene de `portada.json` no mete otra regla. */
const colorValido = (v) => (typeof v === 'string' && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v.trim()) ? v.trim() : null)

/** Lo que la página necesita de las banderas de `portada_sin_ia.mjs` (ya leídas con `opciones()`). */
export function opcionesDeBanderas(o) {
  const tamano = numero(o.tamano)
  const posicion = numero(o.posicion)
  const contorno = numero(o.contorno)
  const sombra = numero(o.sombra)
  return {
    horizontal: !!o.horizontal,
    titulo: o.titulo,
    color: typeof o.color === 'string' ? o.color : undefined,
    resaltar: typeof o.resaltar === 'string' ? o.resaltar : undefined,
    ...(tamano !== undefined ? { tamano: Math.round(limitar(tamano, LIMITES.tamano)) } : {}),
    ...(posicion !== undefined ? { posicion: limitar(posicion, LIMITES.posicion) } : {}),
    ...(contorno !== undefined ? { contorno: limitar(contorno, LIMITES.contorno) } : {}),
    ...(sombra !== undefined ? { sombra: limitar(sombra, LIMITES.sombra) } : {})
  }
}

/**
 * Las banderas de `portada_sin_ia.mjs` para unos ajustes de `portada.json` (sin la letra ni `--horizontal`, que pone
 * quien la llama). Cada una con `=`: así un título que empieza por `--` no se lee como otra bandera.
 */
export function banderasDe(a) {
  return [
    `--titulo=${a.titulo}`,
    ...(a.color ? [`--color=${a.color}`] : []),
    ...(a.resaltar ? [`--resaltar=${a.resaltar}`] : []),
    ...(a.tamano !== null && a.tamano !== undefined ? [`--tamano=${a.tamano}`] : []),
    `--posicion=${a.posicion}`,
    `--contorno=${a.contorno}`,
    `--sombra=${a.sombra}`
  ]
}

/** Las opciones de la página para unos ajustes de `portada.json`: las mismas que dan sus banderas al script. */
export const opcionesDeAjustes = (a, horizontal) => opcionesDeBanderas({ ...Object.fromEntries(banderasDe(a).map((b) => b.slice(2).split(/=(.*)/s))), horizontal })

/**
 * `portada.json` limpio, o `null` si no es un objeto. Lo que falta o no vale toma su valor de siempre; el título
 * editado, si no viene, es el propuesto. `fuente` es la ruta de la letra tal como se guardó (relativa a la carpeta del
 * JSON, o absoluta).
 */
export function normalizarAjustes(crudo) {
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return null
  const texto = (v) => (typeof v === 'string' ? v.slice(0, 160) : '')
  const t = numero(crudo.t)
  const tamano = numero(crudo.tamano)
  const posicion = numero(crudo.posicion)
  const contorno = numero(crudo.contorno)
  const sombra = numero(crudo.sombra)
  return {
    version: 1,
    propuesto: texto(crudo.propuesto),
    titulo: typeof crudo.titulo === 'string' ? texto(crudo.titulo) : texto(crudo.propuesto),
    t: t !== undefined && t >= 0 ? redondo(t, 3) : null,
    fuente: typeof crudo.fuente === 'string' && crudo.fuente.trim() ? crudo.fuente.trim() : null,
    color: colorValido(crudo.color),
    tamano: tamano !== undefined ? Math.round(limitar(tamano, LIMITES.tamano)) : null,
    posicion: posicion !== undefined ? redondo(limitar(posicion, LIMITES.posicion), 3) : DEFECTO.posicion,
    contorno: contorno !== undefined ? redondo(limitar(contorno, LIMITES.contorno), 3) : DEFECTO.contorno,
    sombra: sombra !== undefined ? redondo(limitar(sombra, LIMITES.sombra), 2) : DEFECTO.sombra,
    resaltar: texto(crudo.resaltar).trim()
  }
}

/**
 * Lo que `portada_sin_ia.mjs` deja en `portada.json` al hacer una portada: su título es el propuesto y el editado.
 * `t`: el segundo del cuadro (`null` si el fondo fue una imagen sin `--t`); `fuente`, la ruta ya relativa o absoluta.
 */
export function ajustesDeBanderas(o, { t = null, fuente = null } = {}) {
  const p = opcionesDeBanderas(o)
  return normalizarAjustes({
    propuesto: p.titulo.trim(),
    titulo: p.titulo.trim(),
    t,
    fuente,
    color: p.color,
    resaltar: p.resaltar,
    tamano: p.tamano,
    posicion: p.posicion,
    contorno: p.contorno,
    sombra: p.sombra
  })
}
