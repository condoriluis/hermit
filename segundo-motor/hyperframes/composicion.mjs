// Un video de datos.mjs como composición de HyperFrames: un HTML con cada capa ya escrita (así las ve su editor) y sus
// movimientos en Web Animations, que el motor busca cuadro a cuadro. Sin GSAP ni nada de una CDN.
import { CURVAS, cifra, FUENTES, valorCss } from '../datos.mjs'

const guiones = (s) => s.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)
const estilo = (css) =>
  Object.entries(css)
    .map(([k, v]) => `${guiones(k)}:${v}`)
    .join(';')
const limpio = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const bezier = (c) => `cubic-bezier(${CURVAS[c].join(',')})`

/** Los tramos de una propiedad en una sola animación tan larga como el video: antes, el primer valor; después, el último. */
export function fotogramas(tramos, segundos) {
  const orden = [...tramos].sort((a, b) => a.desde - b.desde)
  const kf = [{ t: 0, v: orden[0].de }]
  for (const x of orden) {
    // Lo que valía se queda quieto hasta que empieza el tramo; si el tramo parte de otro valor, salta ahí.
    kf.push({ t: x.desde, v: kf.at(-1).v }, { t: x.desde, v: x.de, curva: x.curva }, { t: x.desde + x.dura, v: x.a })
  }
  kf.push({ t: segundos, v: kf.at(-1).v })
  return kf
    .filter((k) => k.t <= segundos)
    .map((k) => ({
      // Un decimal: 4,1 + 6,4 pasa de 10,5 por un pelo, y Web Animations no admite tiempos que retroceden.
      offset: Math.round(k.t * 10) / 10 / segundos,
      easing: k.curva ? bezier(k.curva) : 'linear',
      [orden[0].prop]: valorCss(orden[0].prop, k.v)
    }))
}

function capaHtml(c) {
  const dentro =
    c.tipo === 'imagen'
      ? `<img src="assets/${c.src}" alt="" style="width:100%;height:100%;display:block">`
      : c.tipo === 'contador'
        ? cifra(c.cuenta.de)
        : c.tipo === 'subtitulo'
          ? c.palabras.map((p, i) => `<span id="${c.id}-p${i}">${limpio(p.texto)}</span>`).join(' ')
          : limpio(c.texto ?? '')
  // La capa que el motor enseña y esconde va por fuera; lo que se mueve, por dentro.
  return `<div id="${c.id}" class="clip" data-start="${c.desde}" data-duration="${Math.round((c.hasta - c.desde) * 10) / 10}"><div id="${c.id}-m" class="m" style="${limpio(estilo(c.css))}">${dentro}</div></div>`
}

export function composicion(v) {
  const movimientos = []
  for (const c of v.capas) {
    const porProp = Map.groupBy(c.anim, (a) => a.prop)
    for (const tramos of porProp.values()) movimientos.push([`${c.id}-m`, fotogramas(tramos, v.segundos)])
    for (const [i, p] of (c.palabras ?? []).entries()) {
      const k = (t, color) => ({ offset: t / v.segundos, color, easing: 'step-end' })
      movimientos.push([
        `${c.id}-p${i}`,
        [k(0, c.css.color), k(p.desde, c.color), k(p.hasta, c.css.color), k(v.segundos, c.css.color)]
      ])
    }
  }
  const contadores = v.capas
    .filter((c) => c.cuenta)
    .map((c) => ({ id: `${c.id}-m`, ...c.cuenta, curva: CURVAS[c.cuenta.curva] }))
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${v.ancho}, height=${v.alto}">
<title>${limpio(v.nombre)}</title>
<style>
${Object.entries(FUENTES)
  .map(([f, a]) => `@font-face{font-family:"${f}";src:url("assets/${a}")}`)
  .join('\n')}
html,body{margin:0;background:${v.fondo}}
#raiz{position:relative;width:${v.ancho}px;height:${v.alto}px;overflow:hidden;background:${v.fondo}}
.clip{position:absolute;inset:0}
.m{position:absolute;box-sizing:border-box}
</style>
</head>
<body>
<div id="raiz" data-composition-id="${v.id}" data-no-timeline data-start="0" data-duration="${v.segundos}" data-width="${v.ancho}" data-height="${v.alto}" data-fps="${v.fps}">
${v.capas.map(capaHtml).join('\n')}
${v.audios.map((a) => `<audio id="${a.id}" src="assets/${a.src}" data-start="0" data-duration="${v.segundos}" data-volume="${a.volumen}"></audio>`).join('\n')}
</div>
<script>
for (const [id, cuadros] of ${JSON.stringify(movimientos)})
  document.getElementById(id).animate(cuadros, { duration: ${v.segundos * 1000}, fill: 'both' }).pause()
</script>${
    contadores.length
      ? `
<script>
// El contador escribe texto: no es una animación de CSS, así que se dibuja en cada búsqueda del motor.
const cifra = ${cifra.toString()}
const curva = ([x1, y1, x2, y2], x) => {
  const eje = (a, b, t) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t * t + t ** 3
  let bajo = 0, alto = 1
  for (let i = 0; i < 40; i++) { const m = (bajo + alto) / 2; if (eje(x1, x2, m) < x) bajo = m; else alto = m }
  return eje(y1, y2, (bajo + alto) / 2)
}
const contar = (t) => {
  for (const c of ${JSON.stringify(contadores)}) {
    const p = Math.min(1, Math.max(0, (t - c.desde) / c.dura))
    document.getElementById(c.id).textContent = cifra(c.de + (c.a - c.de) * curva(c.curva, p))
  }
}
window.addEventListener('hf-seek', (e) => contar(Number(e.detail?.time) || 0))
contar(0)
</script>`
      : ''
  }
</body>
</html>
`
}
