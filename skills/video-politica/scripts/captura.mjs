// Una página a PNG con el Chrome de Hermit: el fondo de la portada. node captura.mjs <pagina.html> <salida.png> <ancho> <alto>
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { abrirChrome } from '../../video-base/scripts/chrome.mjs'

const [pagina, salida, ancho, alto] = process.argv.slice(2)
const chrome = await abrirChrome({ ancho: Number(ancho), alto: Number(alto) })
try {
  const cargada = new Promise((r) => chrome.alEvento('Page.loadEventFired', r))
  await chrome.enviar('Page.navigate', { url: pathToFileURL(resolve(pagina)).href })
  await cargada
  const { imagen } = await chrome.capturar('png')
  writeFileSync(salida, await imagen)
} finally {
  await chrome.cerrar()
}
