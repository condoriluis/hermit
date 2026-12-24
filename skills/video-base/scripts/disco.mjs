// Escribir en disco sin dejar nada a medias, para los scripts de Node de cualquier estilo. El par de `server/disco.ts` y
// de `disco.py`.
//
//   import { guardar } from '../../video-base/scripts/disco.mjs'
//   guardar(archivo, JSON.stringify(datos, null, 1))
//
// Lo que se copia a un proyecto no tiene video-base al lado: lleva estas mismas líneas dentro (`revisar.mjs` de Stickman).
import { renameSync, rmSync, writeFileSync } from 'node:fs'

/**
 * El texto entero o nada: primero en un temporal y después lo cambia por el bueno. Si falla o se corta a la mitad, queda
 * el archivo de antes. La carpeta tiene que existir: la crea quien llama si puede faltar.
 */
export function guardar(archivo, texto) {
  const tmp = `${archivo}.tmp`
  try {
    writeFileSync(tmp, texto)
    try {
      renameSync(tmp, archivo)
    } catch {
      // Windows no deja reemplazar un archivo que otro programa tiene abierto (el antivirus, el estudio): va directo.
      // El temporal se quita después: si el corte llega justo ahí, queda él con todo.
      writeFileSync(archivo, texto)
    }
  } finally {
    try {
      rmSync(tmp, { force: true })
    } catch {
      // Lo tiene abierto otro programa: lo pisa el próximo guardado.
    }
  }
}
