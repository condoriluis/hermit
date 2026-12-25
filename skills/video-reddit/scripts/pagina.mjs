// Una página HTML hecha imagen: con esto se dibuja la portada de la Historia narrada (components/portada.py).
//
//   node pagina.mjs <página.html> <salida.png> <ancho> <alto>
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { abrirChrome } from '../../video-base/scripts/chrome.mjs'

const [pagina, salida, ancho, alto] = process.argv.slice(2)
if (!alto) {
  console.error('Uso: node pagina.mjs <página.html> <salida.png> <ancho> <alto>')
  process.exit(2)
}
const chrome = await abrirChrome({ ancho: Number(ancho), alto: Number(alto) })
try {
  const cargada = new Promise((r) => chrome.alEvento('Page.loadEventFired', r))
  await chrome.enviar('Page.navigate', { url: pathToFileURL(resolve(pagina)).href })
  await cargada
  await chrome.evaluar('document.fonts.ready.then(() => true)')
  const { imagen } = await chrome.capturar('png')
  writeFileSync(resolve(salida), await imagen)
} finally {
  await chrome.cerrar()
}
