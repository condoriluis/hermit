/**
 * El idioma de la app, guardado en `data/idioma.json`. Se lee al arrancar (`server/index.ts`), se cambia con
 * `POST /api/idioma` (`server/rutas/sistema.ts`) y va en el `lang` de la página, para que el primer dibujo ya salga bien.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mensaje } from '../shared/errores.ts'
import { type Idioma, idioma, idiomaInicial, langDe, ponerIdioma } from '../shared/idioma.ts'
import { SE_ELIGE } from '../shared/venta.ts'
import { guardar } from './disco.ts'

const archivo = (app: string) => join(app, 'data', 'idioma.json')

function leer(app: string): unknown {
  try {
    return (JSON.parse(readFileSync(archivo(app), 'utf8')) as { idioma?: unknown } | null)?.idioma
  } catch {
    return undefined
  }
}

/**
 * El de la computadora, como `es-MX`. El que diga la ventana (`HERMIT_IDIOMA_SISTEMA`), si lo dice: un programa abierto
 * desde el Finder no lo hereda, y Node siempre vería inglés.
 */
const delSistema = () => process.env.HERMIT_IDIOMA_SISTEMA || Intl.DateTimeFormat().resolvedOptions().locale

/** Al arrancar: el guardado, o el que toca la primera vez (`idiomaInicial`), que se guarda para que no cambie solo. */
export function arrancarIdioma(app: string, hayHilos: boolean, sistema = delSistema()) {
  if (!SE_ELIGE) return
  const guardado = leer(app)
  const i = idiomaInicial({ guardado, hayHilos, sistema })
  ponerIdioma(i)
  if (i === guardado) return
  try {
    cambiarIdioma(app, i)
  } catch (e) {
    // Sin poder escribir, Hermit abre igual: la próxima vez lo vuelve a intentar.
    console.error(`idioma: no se pudo guardar. ${mensaje(e)}`)
  }
}

/** Lo guarda y lo pone. Si no se puede guardar, falla sin cambiarlo. */
export function cambiarIdioma(app: string, nuevo: Idioma) {
  mkdirSync(join(app, 'data'), { recursive: true })
  guardar(archivo(app), JSON.stringify({ idioma: nuevo }))
  ponerIdioma(nuevo)
}

/** La página con el idioma de ahora. `web/index.html` está en español. */
export const conIdioma = (html: string) => html.replace('<html lang="es">', `<html lang="${langDe(idioma())}">`)
