// La portada sin Codex: un cuadro del propio vídeo de fondo y el título encima, grande y con contorno, dentro de la zona
// que se ve en la cuadrícula del perfil (o, en horizontal, en la miniatura de YouTube). Es la de respaldo cuando no hay
// cuenta de ChatGPT (PORTADA.md de video-base). La página sale de `portada_html.mjs`, la misma que dibuja la vista
// previa del Editor; junto a la portada deja `portada.json` (`portada.png` → `portada.json`) con cómo se hizo.
const USO = `
Uso:
  node portada_sin_ia.mjs <video.mp4> <portada.png> --titulo "De dos a cinco palabras" [--t 12.5] [--fuente letra.ttf] [--color "#ffd84a"] [--horizontal]

--t           el segundo del cuadro de fondo (por defecto, el 40 % del vídeo): el de su mejor momento. En vez del
              vídeo puede ir una imagen (.png, .jpg): un cuadro de la revisión, para tener la portada antes del render.
--fuente      la letra del estilo (.ttf, .otf, .woff o .woff2); sin ella, Arial Black.
--color       el color del título (por defecto, blanco); el contorno es negro.
--resaltar    una palabra o frase del título que va en --color mientras el resto queda blanco
              (el recurso viral: un solo golpe de color). Sin --color, el golpe es #ffe600.
--horizontal  la miniatura de YouTube de un vídeo horizontal: 1280x720, el título en la mitad izquierda. Va al final.

Lo que el usuario cambia en el Editor (sin ellas, como siempre):
--tamano      el tamaño del título en px (de 40 a 280); sin él, el más grande que cabe.
--posicion    dónde va el título dentro de la zona: de 0 (arriba) a 1 (abajo); 0.5, centrado.
--contorno    el grosor del contorno negro en em (de 0 a 0.2; por defecto 0.09).
--sombra      la opacidad de la sombra del título (de 0 a 1; por defecto 0.6).

Deja un PNG de 1080x1920 y, a su lado, su portada.json. Después, como siempre: node portada.mjs <video.mp4> <portada.png>.
Con --horizontal, uno de 1280x720 que no entra en el vídeo: no se corre portada.mjs.
`
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { abrirChrome } from './chrome.mjs'
import { guardar } from './disco.mjs'
import { ffmpeg, opciones, probar, uso } from './ffmpeg.mjs'
import { ajustarTitulo, ajustesDeBanderas, htmlPortada, opcionesDeBanderas, tamanoDe } from './portada_html.mjs'

const o = opciones()
uso(o, 2, USO)
if (typeof o.titulo !== 'string' || !o.titulo.trim()) {
  console.error(USO.trim())
  process.exit(2)
}
const video = resolve(o._[0])
const salida = resolve(o._[1])
const horizontal = !!o.horizontal
const { w: W, h: H } = tamanoDe(horizontal)

const duracion = Number(probar(video).format.duration) || 0
const t = o.t !== undefined ? Number(o.t) : duracion * 0.4
const temporal = mkdtempSync(join(tmpdir(), 'portada-sin-ia-'))
try {
  const cuadro = join(temporal, 'cuadro.jpg')
  // De una imagen (un cuadro de la revisión, antes del render) no se busca el segundo: con -ss FFmpeg no saca nada.
  const imagen = /\.(png|jpe?g|webp)$/i.test(video)
  ffmpeg([...(imagen ? [] : ['-ss', String(t)]), '-i', video,'-frames:v', '1', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', cuadro])
  const fuente = o.fuente && existsSync(resolve(o.fuente)) ? pathToFileURL(resolve(o.fuente)).href : null
  const opcionesHtml = opcionesDeBanderas(o)
  const html = htmlPortada({ ...opcionesHtml, fondo: `data:image/jpeg;base64,${readFileSync(cuadro).toString('base64')}`, fuente })
  writeFileSync(join(temporal, 'portada.html'), html)

  const chrome = await abrirChrome({ ancho: W, alto: H })
  try {
    const cargada = new Promise((r) => chrome.alEvento('Page.loadEventFired', r))
    await chrome.enviar('Page.navigate', { url: pathToFileURL(join(temporal, 'portada.html')).href })
    await cargada
    // La letra más grande que cabe, si no se pidió un tamaño, y el aire de las tildes (la misma cuenta que la vista previa del Editor).
    await chrome.evaluar(`(${ajustarTitulo})(document, ${opcionesHtml.tamano !== undefined})`)
    const { imagen } = await chrome.capturar('png')
    writeFileSync(salida, await imagen)
  } finally {
    await chrome.cerrar()
  }
  // Cómo se hizo, para que el Editor la abra con este título como propuesta. La letra, relativa si está al lado.
  const json = salida.replace(/\.[^./\\]+$/, '') + '.json'
  const letra = o.fuente && existsSync(resolve(o.fuente)) ? resolve(o.fuente) : null
  const cerca = letra && relative(dirname(json), letra)
  const ajustes = ajustesDeBanderas(o, {
    t: imagen ? (o.t !== undefined ? Number(o.t) : null) : t,
    fuente: letra && (cerca.startsWith('..') || isAbsolute(cerca) ? letra : cerca.replaceAll('\\', '/'))
  })
  guardar(json, JSON.stringify(ajustes, null, 2) + '\n')
  console.log(salida)
} finally {
  rmSync(temporal, { recursive: true, force: true })
}
