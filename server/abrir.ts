/**
 * «Ver en la carpeta» (`POST /api/open`): señala un archivo o una carpeta en el Explorador, el Finder o el gestor de
 * archivos de Linux. Nunca lo abre ni lo ejecuta, y solo dentro de las carpetas de Hermit (`raicesAbrir`): lo de fuera,
 * o lo que sale por `..` o por un enlace, se rechaza con 403 sin lanzar nada. El programa se lanza sin shell
 * (`execFile`), igual en los tres sistemas (ADR 0006).
 */
import { execFile } from 'node:child_process'
import { realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, posix, resolve, win32 } from 'node:path'
import { type Dicho, errorDe } from '../shared/errores.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { folderOf } from './carpetas.ts'
import { SKILLS } from './skills.ts'
import { error } from './textos/opciones/error.ts'
import { carpetaTrabajo } from './trabajo.ts'

/** Lanza un programa sin shell. `literal`: en Windows, los argumentos van tal cual, sin que Node los vuelva a entrecomillar. */
export type Lanzar = (programa: string, args: string[], literal: boolean) => void

/** Lo que se lanza de verdad: sin shell, sin esperar y sin que un error tumbe el servidor. */
const lanzarSinShell: Lanzar = (programa, args, literal) =>
  void execFile(programa, args, { windowsVerbatimArguments: literal }, () => {}).unref()

/**
 * Las carpetas de Hermit, las únicas donde se puede señalar algo: la de trabajo de hoy, `<app>/data`, la de cada hilo
 * (los viejos siguen en la carpeta de trabajo de antes), la `cwd` y la `videosExtra` de cada card, y las de las skills
 * (`<app>/skills`, que desde el repo son las del repo, `HERMIT_SKILLS` y `~/.claude/skills`).
 */
export function raicesAbrir(c: { APP: string; sessions: { list(): SessionMeta[] }; cards(): Card[] }): string[] {
  return [
    carpetaTrabajo(c.APP),
    join(c.APP, 'data'),
    ...c.sessions.list().flatMap((s) => [s.cwd, folderOf(s)]),
    ...c.cards().flatMap((card) => [card.cwd, card.videosExtra ?? '']),
    join(c.APP, 'skills'),
    SKILLS,
    process.env.HERMIT_SKILLS ?? '',
    join(homedir(), '.claude', 'skills')
  ].filter(Boolean)
}

/** La ruta real, sin enlaces ni `..`; `undefined` si no existe. */
function real(ruta: string): string | undefined {
  try {
    return realpathSync.native(resolve(ruta))
  } catch {
    return undefined
  }
}

/**
 * Si `ruta` es `raiz` o está dentro de ella, con las rutas de `plataforma` (las de Windows en `win32`), corra donde corra.
 * En Windows y en Mac las mayúsculas no cuentan, como en su disco.
 */
export function dentro(raiz: string, ruta: string, plataforma: NodeJS.Platform = process.platform): boolean {
  const igual = plataforma === 'win32' || plataforma === 'darwin'
  const rutas = plataforma === 'win32' ? win32 : posix
  const rel = igual ? rutas.relative(raiz.toLowerCase(), ruta.toLowerCase()) : rutas.relative(raiz, ruta)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${rutas.sep}`) && !rutas.isAbsolute(rel))
}

type Respuesta = { status: number; body: { ok: true } | (Dicho & { error: string }) }

/**
 * Señala `ruta` en su carpeta si está dentro de alguna de `raices`. Se comparan las rutas reales, así que un enlace que
 * apunta fuera no pasa. Windows: `explorer.exe /select,"<ruta>"` (el Explorador pide las comillas tras la coma); Mac:
 * `open -R`; Linux: `xdg-open` con la carpeta, o la que tiene el archivo.
 */
export function revelar(
  ruta: unknown,
  raices: string[],
  plataforma: NodeJS.Platform = process.platform,
  lanzar: Lanzar = lanzarSinShell
): Respuesta {
  if (typeof ruta !== 'string' || !ruta) return { status: 400, body: errorDe(error('faltaRuta')) }
  const p = real(ruta)
  if (!p) return { status: 404, body: errorDe(error('noExiste', ruta)) }
  const reales = raices.map(real).filter((r): r is string => !!r)
  // Las rutas reales son las de este disco: se comparan con sus reglas. `plataforma` solo elige el programa que la señala.
  if (!reales.some((r) => dentro(r, p))) return { status: 403, body: errorDe(error('fueraDeHermit')) }
  if (plataforma === 'win32') lanzar('explorer.exe', [`/select,"${p}"`], true)
  else if (plataforma === 'darwin') lanzar('open', ['-R', p], false)
  else lanzar('xdg-open', [statSync(p).isDirectory() ? p : dirname(p)], false)
  return { status: 200, body: { ok: true } }
}
