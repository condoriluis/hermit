/**
 * «Quitar fondo», en el editor de imágenes (`EditorImagen.tsx`): sin gastar nada, en esta computadora, con
 * `video-base/scripts/recorte.py` (rembg), con el Python de las skills (`rutaPython` de `medios.ts`, el que Hermit
 * instaló con sus paquetes). Devuelve un PNG del mismo tamaño con el fondo transparente; las zonas marcadas con
 * «Conservar» se quedan como estaban.
 */
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { MarcaImagen } from '../../shared/estilos-imagen.ts'
import { falla } from '../http.ts'
import { BANDERAS } from '../requisitos.ts'
import { SKILLS } from '../skills.ts'
import { rutaPython } from '../medios.ts'

const ejecutar = promisify(execFile)

export async function quitarFondo(app: string, referencia: string, marcas: MarcaImagen[]) {
  const script = join(SKILLS, 'video-base', 'scripts', 'recorte.py')
  const carpeta = await mkdtemp(join(tmpdir(), 'hermit-recorte-'))
  const salida = join(carpeta, 'sin-fondo.png')
  try {
    await ejecutar(
      rutaPython(),
      [...BANDERAS, script, referencia, salida, '--lienzo', `--conservar=${JSON.stringify(marcas)}`],
      {
        cwd: app,
        windowsHide: true,
        timeout: 300_000,
        env: { ...process.env, OMP_NUM_THREADS: '2' }
      }
    )
    return await readFile(salida)
  } catch (error) {
    const fallo = error as NodeJS.ErrnoException & { stderr?: string; killed?: boolean }
    if (fallo.code === 'ENOENT' || /No module named/i.test(fallo.stderr ?? ''))
      throw falla(503, 'retoque', 'faltaRembg')
    if (fallo.killed) throw falla(504, 'retoque', 'recorteTardo')
    const detalle = fallo.stderr?.trim().split(/\r?\n/).at(-1)?.slice(0, 240)
    throw detalle ? falla(500, 'retoque', 'recorteFalloPor', detalle) : falla(500, 'retoque', 'recorteFallo')
  } finally {
    await rm(carpeta, { recursive: true, force: true }).catch(() => {})
  }
}
