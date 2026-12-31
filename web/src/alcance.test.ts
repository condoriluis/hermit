import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'

/**
 * Lo que se pulsa y lo que se lee, por chico que sea (Spec 19, R7): un control se pulsa en 24×24 aunque su dibujo mida
 * menos, y los textos de ayuda de los campos y los contadores se leen a 4,5:1. Se mide en un Chromium de verdad con todas
 * las hojas de la app. No descarga nada: sin un Chromium en la computadora, se salta.
 */
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'

// Las comunes al final, como en main.tsx: las de cada componente entran antes.
const main = readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8')
const comunes = [...main.matchAll(/^import '\.\/([\w-]+\.css)'/gm)].map((m) => m[1])
const hojas = [
  ...readdirSync(import.meta.dirname).filter((f) => f.endsWith('.css') && !comunes.includes(f)),
  ...comunes
]
const RAIZ = join(import.meta.dirname, '..', '..')
const css = hojas.map((f) => readFileSync(join(import.meta.dirname, f), 'utf8')).join('\n')

let navegador: Browser | undefined
let pagina: Page
before(async () => {
  if (skip) return
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage({ viewport: { width: 900, height: 600 } })
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await pagina.addInitScript('globalThis.__name = (f) => f')
  // Con la letra de la app, no la de cada computadora: lo que cabe depende de ella.
  await pagina.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/web/src/')
      return r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><style>${css}</style>` })
    const archivo = join(RAIZ, pathname)
    return existsSync(archivo) ? r.fulfill({ path: archivo }) : r.abort()
  })
  await pagina.goto('http://hermit.test/web/src/')
  const letra = await pagina.evaluate(() => document.fonts.load('600 16px Inter', 'Añadir').then((f) => f.length))
  assert.ok(letra, 'la letra de la app no cargó')
})
after(() => navegador?.close())

/** Dibuja una pieza suelta en mitad de la página, con aire alrededor. */
const dibujar = (html: string) =>
  pagina.evaluate((html) => {
    document.body.innerHTML = `<div style="padding: 60px">${html}</div>`
  }, html)

/** Lo que solo se ve al pasar el ratón, a la vista. */
const VISTO = 'style="opacity: 1; pointer-events: auto"'

/** Los controles que se dibujan con menos de 24 px, con las clases que les pone la app. El que se mide lleva `data-c`. */
const CHICOS: Record<string, string> = {
  'el menú de un hilo': '<div class="session-row active"><button class="fila-menu" data-c>⋯</button></div>',
  'descartar un borrador': '<button class="draft-x" style="display: grid" data-c>✕</button>',
  'borrar la búsqueda': '<label class="topbar-buscar"><input><button class="buscar-x" data-c>✕</button></label>',
  'cerrar una pestaña': '<button class="navegador-pestana-cerrar" data-c>✕</button>',
  'borrar la búsqueda de música': '<button class="musica-busca-x" data-c>✕</button>',
  'cambiar la previa': '<div class="previa-modo"><button data-c>‹</button><span>Modo</span></div>',
  'quitar una referencia': '<span class="referencia-chip">Clip 1<button data-c>✕</button></span>',
  'quitar una fuente del radar': '<span class="radar-chip">Fuente<button data-c>✕</button></span>',
  'quitar una ficha': '<div class="fichas"><span class="tag">faros<button data-c>✕</button></span></div>',
  'quitar un hashtag': '<span class="tag">#faros<button data-c>✕</button></span>',
  'la acción de una insignia': '<span class="insignia mal">Falló <span role="button" data-c>Reintentar</span></span>',
  'un interruptor': '<button class="interruptor" data-c><span></span></button>',
  'una vista': '<div class="segmento"><button data-c>Editor</button><button>Exportado</button></div>',
  'la velocidad': '<div class="transporte-velocidad"><button data-c>1×</button><button>2×</button></div>',
  'la carpeta del hilo': '<span class="etapas-carpeta"><button class="picker-trigger" data-c>ep-1</button></span>',
  'el gasto del hilo':
    '<span class="gasto-junto" style="display: block"><button class="picker-trigger" data-c>$1</button></span>',
  'la acción de una publicación': '<button class="publicacion-accion" data-c>Ver</button>',
  'quitar una publicación': '<button class="publicacion-quitar" data-c>✕</button>',
  'pedir una mejora': '<div class="turn-end"><button class="pedir-mejora" data-c>Pedir mejora</button></div>',
  'una palabra del subtítulo': '<button class="rec-palabra-chip" data-c>y</button>',
  'conectar desde Imágenes': '<div class="imagen-estado"><a href="#/opciones" data-c>Conectar</a></div>',
  'quitar un adjunto':
    '<div style="position: relative; width: 60px; height: 60px"><button class="thumb-x" data-c>×</button></div>',
  'quitar una miniatura': '<div class="esc-miniatura"><button style="opacity: 1" data-c>×</button></div>',
  'la insignia de un artículo publicado': '<a class="insignia hecho" href="#/" data-c>Publicado</a>',
  'el tipo en la ficha de un modelo 3D':
    '<div class="m3d-ficha-texto"><button class="m3d-ficha-tipo" data-c>cosas</button><h2>Barco</h2></div>',
  'un enlace de la ficha de un modelo 3D': '<button class="m3d-enlace" data-c>Abrir</button>',
  'cerrar la guía de la línea':
    '<div class="linea-info-head"><button class="linea-info-cerrar" data-c>✕</button></div>',
  'la unión de dos clips':
    '<div class="pista" style="height: 80px"><button class="clip-union" style="left: 60px" data-c></button></div>',
  'la sección de una publicación':
    '<label class="com-elegir">En <select data-c><option>General</option></select></label>',
  'el orden de Modelos 3D': '<label class="m3d-orden"><select data-c><option>Nuevos</option></select></label>',
  'el post de un comentario': '<a class="comentario-post-texto" href="#" data-c>Un post</a>',
  'todo lo que se le pidió a una herramienta':
    '<div class="tool-body"><button class="link small tool-todo" data-c>Ver todo</button></div>',
  'una cosa que cambió en el turno':
    '<div class="fin-turno"><p class="fin-cosas"><span class="fin-cosa"><button data-c>1 clip</button></span></p></div>',
  'los archivos que cambiaron en el turno':
    '<div class="fin-turno"><div class="fin-pie"><button class="link fin-ver" data-c>Ver el archivo</button></div></div>',
  'deshacer el turno':
    '<div class="fin-turno"><div class="fin-pie"><span class="fin-avisos"></span><button class="link fin-ver">Ver el archivo</button><button class="link fin-ver" data-c>Deshacer</button><span class="fin-dice">Se deshizo</span></div></div>',
  'editar un mensaje': `<div class="user-msg"><div class="bubble">Hola</div><span class="msg-acciones" ${VISTO}><button></button><button data-c></button><button></button></span></div>`,
  'copiar una respuesta': `<div class="assistant"><div class="md"><p>Hola</p></div><span class="msg-copiar" ${VISTO}><button data-c></button></span></div>`,
  'ir al final': '<div class="ir-al-final" style="height: 40px"><button data-c>Ir al final</button></div>',
  'recuperar lo que se escribía':
    '<div class="composer-aparte"><span>Hola</span><button data-c>Recuperarlo</button></div>'
}

test('un control se pulsa en 24×24, por chico que sea su dibujo', { skip }, async () => {
  const mal: string[] = []
  for (const [nombre, html] of Object.entries(CHICOS)) {
    await dibujar(html)
    const [ancho, alto] = await pagina.evaluate(() => {
      const e = document.querySelector<HTMLElement>('[data-c]')!
      const b = e.getBoundingClientRect()
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
      const suyo = (dx: number, dy: number) => e.contains(document.elementFromPoint(x + dx, y + dy))
      // Desde el centro hasta donde deja de responder, de medio en medio píxel.
      const largo = (dx: number, dy: number) => {
        let n = 0
        while (n < 400 && suyo(dx * n, dy * n)) n += 0.5
        return n
      }
      return [largo(1, 0) + largo(-1, 0), largo(0, 1) + largo(0, -1)]
    })
    // El último medio píxel de cada lado puede caer del otro lado del redondeo.
    if (ancho < 23.5 || alto < 23.5) mal.push(`${nombre}: ${ancho}×${alto}`)
  }
  assert.deepEqual(mal, [])
})

/** Textos chicos o apagados que hay que poder leer. El que se mide lleva `data-c`; en un campo, su texto de ayuda. */
const TEXTOS: Record<string, string> = {
  'un campo cualquiera': '<input style="background: var(--panel-2)" placeholder="Buscar" data-c>',
  'el buscador de la cabecera': '<label class="topbar-buscar"><input placeholder="Buscar" data-c></label>',
  'el buscador de música': '<label class="musica-busca"><input placeholder="Buscar" data-c></label>',
  'el buscador de la biblioteca': '<label class="biblioteca-buscar"><input placeholder="Buscar" data-c></label>',
  'los extras de Clips': '<div class="envivo-extras-campos"><input type="text" placeholder="Título" data-c></div>',
  'el título de una publicación': '<input class="esc-titulo" placeholder="Título" data-c>',
  'el compositor':
    '<div class="composer"><div class="editor"><span class="placeholder" data-c>Pide un video</span></div></div>',
  'el aviso de parar con Escape':
    '<div class="composer"><div class="composer-bar"><span class="muted small" data-c>Esc otra vez para parar</span></div></div>',
  'cuándo leerá el agente un mensaje':
    '<div class="user-msg"><span class="user-marca" data-c>En cola: lo leerá al acabar el turno</span></div>',
  'el dibujo de un botón de un mensaje': `<div class="user-msg"><span class="msg-acciones" ${VISTO}><button data-c></button></span></div>`,
  'ir al final': '<div class="ir-al-final" style="height: 40px"><button data-c>Ir al final · 2 nuevos</button></div>',
  'lo que se escribía antes de editar':
    '<div class="composer"><div class="composer-aparte"><span data-c>Lo que escribías: hola</span></div></div>',
  'recuperar lo que se escribía':
    '<div class="composer"><div class="composer-aparte"><button data-c>Recuperarlo</button></div></div>',
  'el contador de un filtro':
    '<div class="mis-filtros"><button>Todos <span class="cuantos" data-c>7</span></button></div>',
  'el contador del filtro elegido':
    '<div class="mis-filtros"><button class="on">Todos <span class="cuantos" data-c>7</span></button></div>',
  'el contador del estante': '<button class="estante-filtro">Videos <span class="cuenta" data-c>15</span></button>',
  'el contador de una sección': '<div class="barra-seccion">Hoy <span class="cuantos" data-c>5</span></div>',
  'el contador de avisos': '<span class="topbar-cuenta" data-c>3</span>',
  'el contador de la comunidad': '<span class="com-campana-cuenta" data-c>12</span>',
  'quitar un hashtag': '<span class="tag">#faros<button data-c>✕</button></span>',
  'la acción de una insignia': '<span class="insignia mal">Falló <span role="button" data-c>Reintentar</span></span>',
  'lo que cambió en el turno':
    '<div class="fin-turno"><span class="fin-titulo" data-c>Cambió en la carpeta:</span></div>',
  'una cosa que cambió en el turno':
    '<div class="fin-turno"><span class="fin-cosa"><button data-c>1 clip</button></span></div>',
  'quién más pudo tocar la carpeta':
    '<div class="fin-turno"><div class="fin-pie"><span class="fin-avisos" data-c>Algo sigue en marcha</span></div></div>',
  'deshacer el turno, mientras espera':
    '<div class="fin-turno"><div class="fin-pie"><button class="link fin-ver" aria-disabled="true" data-c>Deshaciendo…</button></div></div>',
  'por qué no se deshace un turno':
    '<div class="fin-turno"><div class="fin-pie"><span class="fin-dice" data-c>El agente dejó algo</span></div></div>',
  'por qué el servidor no lo deshizo':
    '<div class="fin-turno"><div class="fin-pie"><span class="fin-dice bad" data-c>Espera a que termine</span></div></div>',
  'el fin de un turno con su tarjeta': '<div class="turn-end" data-c>Turno terminado</div><div class="fin-turno"></div>'
}

test('los textos de ayuda y los contadores se leen a 4,5:1', { skip }, async () => {
  const mal: string[] = []
  for (const [nombre, html] of Object.entries(TEXTOS)) {
    await dibujar(html)
    const contraste = await pagina.evaluate(() => {
      const e = document.querySelector<HTMLElement>('[data-c]')!
      const estilo = getComputedStyle(e, e.matches('input') ? '::placeholder' : undefined)
      const padres: Element[] = []
      for (let p: Element | null = e; p; p = p.parentElement) padres.unshift(p)
      // Se pinta en un lienzo lo que hay debajo, de fuera adentro, y encima el texto: así cuenta toda transparencia.
      const lienzo = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
      const pinta = (color: string, alfa: number) => {
        lienzo.globalAlpha = alfa
        lienzo.fillStyle = color
        lienzo.fillRect(0, 0, 1, 1)
      }
      const luz = () => {
        const [r, g, b] = [...lienzo.getImageData(0, 0, 1, 1).data].map((n) => {
          const c = n / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      let alfa = 1
      for (const p of padres) {
        const s = getComputedStyle(p)
        alfa *= Number(s.opacity)
        pinta(s.backgroundColor, alfa)
      }
      const fondo = luz()
      pinta(estilo.color, e.matches('input') ? alfa * Number(estilo.opacity) : alfa)
      const texto = luz()
      return (Math.max(fondo, texto) + 0.05) / (Math.min(fondo, texto) + 0.05)
    })
    if (contraste < 4.5) mal.push(`${nombre}: ${contraste.toFixed(2)}`)
  }
  assert.deepEqual(mal, [])
})

test('el nombre de una fila de audio cabe en una línea junto a sus botones, también el de dos cifras', {
  skip
}, async () => {
  const boton = '<button class="linea-pista-btn"><svg class="ico"></svg></button>'
  const fila = (nombre: string) =>
    `<div class="linea-nombre-pista"><span>${nombre}</span><div class="linea-pista-btns">${boton}${boton}</div></div>`
  await dibujar(
    `<div class="linea"><div class="linea-nombres">${fila('Voz')}${fila('Audio 3')}${fila('Audio 10')}</div></div>`
  )
  const filas = await pagina.evaluate(() =>
    [...document.querySelectorAll('.linea-nombre-pista')].map((f) => {
      const [nombre, botones] = [...f.children].map((c) => c.getBoundingClientRect())
      const dibujo = f.querySelector('svg')!.getBoundingClientRect()
      return {
        alto: nombre.height,
        tapa: nombre.right > dibujo.left,
        fuera: botones.right > f.getBoundingClientRect().right
      }
    })
  )
  for (const f of filas) assert.deepEqual(f, { alto: filas[0].alto, tapa: false, fuera: false })
})

test('«Añadir portada» y «Añadir miniatura» se leen enteros en su cuadro', { skip }, async () => {
  for (const [clase, texto] of [
    ['', 'Añadir portada'],
    [' horizontal', 'Añadir miniatura']
  ]) {
    await dibujar(
      `<div class="linea"><div class="linea-nombres"><div class="linea-nombre-pista fila-video con-portada" style="height: 88px"><span>Video</span>
        <button class="portada-clip${clase} vacia"><span class="portada-clip-vacia"><svg class="ico"></svg><span>${texto}</span></span></button>
      </div></div></div>`
    )
    const [ancho, cabe] = await pagina.evaluate(() => {
      const letra = document.createRange()
      letra.selectNodeContents(document.querySelector('.portada-clip-vacia > span')!)
      return [letra.getBoundingClientRect().width, document.querySelector('.portada-clip')!.clientWidth]
    })
    assert.ok(ancho <= cabe, `${texto}: ${ancho} px en ${cabe}`)
  }
})

test('una ruta larga sin espacios no se sale del chat más angosto, ni tuya ni del agente', { skip }, async () => {
  const ruta = `/Users/alguien/${'carpeta_muy_larga/'.repeat(6)}video.mp4`
  await pagina.evaluate((ruta) => {
    document.body.innerHTML = `<div class="estudio-chat" style="width: 320px; height: 500px"><div class="timeline"><div class="timeline-inner">
      <div class="user-msg"><div class="bubble">Carpeta: ${ruta}</div></div>
      <div class="assistant"><div class="md"><p>Está en ${ruta}</p><ul><li><code>${ruta}</code></li></ul>
        <table><tr><th>Palabra</th><th>Otra</th></tr></table><pre><code>${ruta}</code></pre></div></div>
    </div></div></div>`
  }, ruta)
  const m = await pagina.evaluate(() => {
    const sobra = (sel: string) => {
      const e = document.querySelector(sel)!
      return e.scrollWidth - e.clientWidth
    }
    return {
      chat: sobra('.timeline'),
      globo: sobra('.bubble'),
      parrafo: sobra('.md p'),
      lista: sobra('.md ul'),
      codigo: sobra('.md pre') > 0,
      // Las palabras de una tabla siguen enteras: la que no cabe se desplaza.
      tabla: document.querySelector('.md th')!.getBoundingClientRect().height < 40
    }
  })
  assert.deepEqual(m, { chat: 0, globo: 0, parrafo: 0, lista: 0, codigo: true, tabla: true })
})
