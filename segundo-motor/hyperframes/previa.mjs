// La vista previa de una composición de HyperFrames con los mensajes de siempre (`server/motor-pagina.jsx`): el Monitor
// de Hermit no sabría con qué motor está hecha. Solo lo que hay que demostrar: listo, ir, play, pausa, tiempo, elegido y
// la edición a mano sin recargar. `node segundo-motor/hyperframes/previa.mjs` la prueba en un Chrome y mide la edición.
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const MOTOR = join(AQUI, '..', 'node_modules', 'hyperframes', 'dist', 'hyperframe.runtime.iife.js')

/** Corre dentro de la página. */
function puente() {
  const avisar = (m) => parent.postMessage(m, '*')
  const raiz = document.querySelector('[data-composition-id]')
  const espera = setInterval(() => {
    const p = window.__player
    if (!p?.getDuration?.()) return
    clearInterval(espera)
    const { width, height, fps } = raiz.dataset
    avisar({ vivo: 'listo', duracion: p.getDuration(), fps: Number(fps), ancho: Number(width), alto: Number(height) })
    const decir = () => avisar({ vivo: 'tiempo', t: p.getTime(), playing: p.isPlaying() })
    setInterval(() => p.isPlaying() && decir(), 100)
    const ordenes = {
      ir: (m) => p.seek(m.t),
      play: () => p.play(),
      pausa: () => p.pause(),
      velocidad: (m) => p.setPlaybackRate(m.x),
      // `edicion.capas[id]`: el texto y el CSS que el Inspector cambió, sobre la capa que ya está dibujada.
      edicion: (m) => {
        for (const [id, c] of Object.entries(m.edicion?.capas ?? {})) {
          const el = document.getElementById(`${id}-m`)
          if (!el) continue
          if (c.texto !== undefined) el.textContent = c.texto
          Object.assign(el.style, c.css)
        }
      }
    }
    addEventListener('message', (e) => {
      if (e.source !== parent || !ordenes[e.data?.vivo]) return
      ordenes[e.data.vivo](e.data)
      decir()
    })
    addEventListener('click', (e) => {
      const capa = document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((x) => x.closest('.m')?.parentElement)
        .find(Boolean)
      if (capa) avisar({ vivo: 'elegido', elemento: { id: capa.id, texto: capa.textContent.trim() } })
    })
  }, 20)
}

const TIPOS = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav'
}
/** Sirve la composición de `carpeta` con el motor del paquete (no el de su CDN) y el puente. Solo en esta máquina. */
export function servir(carpeta) {
  const s = createServer((pedido, res) => {
    const ruta = normalize(decodeURIComponent(new URL(pedido.url, 'http://x').pathname)).replace(/^[\\/]+/, '')
    if (ruta.startsWith('..')) return res.writeHead(403).end()
    if (ruta === 'motor.js') return res.writeHead(200, { 'content-type': TIPOS['.js'] }).end(readFileSync(MOTOR))
    // La de fuera: un marco, como el del Monitor.
    if (ruta === 'monitor')
      return res
        .writeHead(200, { 'content-type': TIPOS['.html'] })
        .end('<iframe src="/" width="1080" height="1920"></iframe>')
    const archivo = join(carpeta, ruta || 'index.html')
    if (!existsSync(archivo)) return res.writeHead(404).end()
    let datos = readFileSync(archivo)
    if (!ruta)
      datos = String(datos).replace(
        '</body>',
        () => `<script src="motor.js"></script><script>(${puente})()</script></body>`
      )
    res.writeHead(200, { 'content-type': TIPOS[extname(archivo)] ?? TIPOS['.html'] }).end(datos)
  })
  return new Promise((listo) =>
    s.listen(0, '127.0.0.1', () => listo({ url: `http://127.0.0.1:${s.address().port}`, cerrar: () => s.close() }))
  )
}

async function probar() {
  const { armar, proyecto } = await import('../armar.mjs')
  const { chromium } = await import('playwright-core')
  armar()
  const { url, cerrar } = await servir(proyecto('A'))
  const navegador = await chromium.launch({ executablePath: process.env.CHROME })
  try {
    const pagina = await navegador.newPage({ viewport: { width: 1100, height: 1960 } })
    const fuera = []
    pagina.on('request', (r) => r.url().startsWith(url) || r.url().startsWith('data:') || fuera.push(r.url()))
    await pagina.addInitScript(() => {
      window.oidos = []
      addEventListener('message', (e) => e.data?.vivo && window.oidos.push(e.data))
    })
    const abierta = performance.now()
    await pagina.goto(`${url}/monitor`)
    const oido = (vivo) =>
      pagina.waitForFunction((v) => window.oidos.findLast((m) => m.vivo === v), vivo).then((h) => h.jsonValue())
    const mandar = (m) => pagina.evaluate((x) => document.querySelector('iframe').contentWindow.postMessage(x, '*'), m)
    const listo = await oido('listo')
    console.log(`listo en ${Math.round(performance.now() - abierta)} ms:`, JSON.stringify(listo))
    await mandar({ vivo: 'ir', t: 14 })
    console.log('ir a 14:', JSON.stringify(await oido('tiempo')))
    const marco = pagina.frames()[1]
    const visible = () =>
      marco.evaluate(() =>
        [...document.querySelectorAll('.clip')]
          .filter((c) => c.checkVisibility({ visibilityProperty: true }))
          .map((c) => c.id)
      )
    console.log('se ve:', (await visible()).join(', '))
    // La edición: desde que se manda hasta el cuadro siguiente al que ya la tiene.
    const tardo = []
    for (let i = 0; i < 10; i++)
      tardo.push(
        await marco.evaluate(
          (n) =>
            new Promise((listo) => {
              const el = document.getElementById('a-titulo-2-m')
              const desde = performance.now()
              const mirar = () =>
                el.textContent === `Editado ${n}`
                  ? requestAnimationFrame(() => listo(performance.now() - desde))
                  : requestAnimationFrame(mirar)
              parent.eval(
                `document.querySelector('iframe').contentWindow.postMessage({vivo:'edicion',edicion:{capas:{'a-titulo-2':{texto:'Editado ${n}',css:{color:'#fbbf24'}}}}},'*')`
              )
              requestAnimationFrame(mirar)
            }),
          i
        )
      )
    tardo.sort((a, b) => a - b)
    console.log(
      `edición a la vista: mediana ${Math.round(tardo[5])} ms (${Math.round(tardo[0])}–${Math.round(tardo[9])})`
    )
    await marco.click('#a-titulo-2-m', { force: true })
    console.log('elegido:', JSON.stringify(await oido('elegido')))
    await mandar({ vivo: 'play' })
    await pagina.waitForTimeout(1000)
    console.log('tras 1 s de play:', JSON.stringify(await oido('tiempo')))
    await mandar({ vivo: 'pausa' })
    console.log('peticiones fuera de la máquina:', fuera.length ? fuera : 'ninguna')
  } finally {
    await navegador.close()
    cerrar()
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await probar()
