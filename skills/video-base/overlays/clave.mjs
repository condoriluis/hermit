// La clave de la caché de `overlays.mov`: un hash de todo lo que cambia sus píxeles. Las props (subtítulos, palabras,
// estilo, textos, tamaño, fps y duración), el código de este proyecto (src/, render.mjs, package.json y su lock), las
// fuentes que carga `estilos.css` y la versión de Remotion instalada. Misma clave, mismo video: `render.mjs` lo
// reutiliza sin abrir Remotion. La clave se guarda junto al video (`<salida>.clave`) solo cuando el render acaba bien.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))

/** El JSON con las claves de cada objeto en orden: el mismo contenido da el mismo texto. */
function ordenado(v) {
  if (Array.isArray(v)) return v.map(ordenado)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenado(v[k])]))
  return v
}

/** Los archivos de `dir`, en orden y con su ruta relativa a `raiz`. */
function archivos(dir, raiz) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => {
      const ruta = join(dir, e.name)
      return e.isDirectory() ? archivos(ruta, raiz) : [ruta]
    })
}

/** Las fuentes que pide `estilos.css` (`url(...)`), resueltas desde `src/`. */
function fuentes(raiz) {
  const css = join(raiz, 'src', 'estilos.css')
  if (!existsSync(css)) return []
  return [...readFileSync(css, 'utf8').matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map((m) => resolve(raiz, 'src', m[1]))
}

/** La versión de Remotion instalada en `raiz` (la del lock no basta: puede no ser la que hay). */
function versionRemotion(raiz) {
  try {
    return JSON.parse(readFileSync(join(raiz, 'node_modules', 'remotion', 'package.json'), 'utf8')).version
  } catch {
    return 'sin instalar'
  }
}

/** La clave de la capa para estas `props`, con el proyecto de overlays de `raiz` (por defecto, este). */
export function claveOverlays(props, raiz = AQUI) {
  const h = createHash('sha256')
  const parte = (nombre, datos) => {
    h.update(`${nombre}\0${datos.length}\0`)
    h.update(datos)
  }
  parte('props', JSON.stringify(ordenado(props)))
  parte('remotion', versionRemotion(raiz))
  const codigo = [
    ...archivos(join(raiz, 'src'), raiz),
    ...['render.mjs', 'clave.mjs', 'remotion.config.ts', 'package.json', 'package-lock.json'].map((n) => join(raiz, n))
  ]
  for (const f of [...codigo, ...fuentes(raiz)]) {
    parte(f.startsWith(raiz) ? f.slice(raiz.length) : f, existsSync(f) && statSync(f).isFile() ? readFileSync(f) : '')
  }
  return h.digest('hex')
}

/** Dónde se guarda la clave del video `salida`. */
export const rutaClave = (salida) => `${salida}.clave`

/** Si `salida` es el video de estas props: existe y su clave es la de ahora. */
export function vigente(props, salida, raiz = AQUI) {
  if (!existsSync(salida) || !existsSync(rutaClave(salida))) return false
  return readFileSync(rutaClave(salida), 'utf8').trim() === claveOverlays(props, raiz)
}
