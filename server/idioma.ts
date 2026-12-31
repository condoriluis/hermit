/**
 * El idioma de la app, guardado en `data/idioma.json`. Lo decide la primera vez quien abre antes, la ventana
 * (`electron/textos.ts`) o el servidor (`server/index.ts`), con la misma función; se cambia con `POST /api/idioma`
 * (`server/rutas/sistema.ts`) y va en el `lang` de la página, para que el primer dibujo ya salga bien.
 */
import { lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mensaje } from '../shared/errores.ts'
import { esIdioma, type Idioma, idioma, idiomaInicial, langDe, ponerIdioma } from '../shared/idioma.ts'
import { IDIOMAS_A_ELEGIR } from '../shared/idiomas-a-elegir.ts'
import { guardar } from './disco.ts'

const archivo = (app: string) => join(app, 'data', 'idioma.json')
const seElige = (x: unknown) => IDIOMAS_A_ELEGIR.find((i) => i === x)
const codigo = (e: unknown) => (e as NodeJS.ErrnoException).code

/**
 * El guardado. `undefined` si no hay ninguno; `roto` si dice algo que no se entiende o no se puede elegir; `ilegible` si
 * está y no se deja leer (otro programa lo tiene abierto): puede decir uno bueno.
 */
export function idiomaGuardado(app: string): Idioma | 'roto' | 'ilegible' | undefined {
  try {
    return seElige(JSON.parse(readFileSync(archivo(app), 'utf8'))?.idioma) ?? 'roto'
  } catch (e) {
    if (e instanceof SyntaxError) return 'roto'
    return codigo(e) === 'ENOENT' ? undefined : 'ilegible'
  }
}

/**
 * Si en esta carpeta ya se usó Hermit: si hay cualquier cosa en `data/` o en `trabajo/`, o no se pueden leer. Se mira
 * ANTES de crear nada en ellas: abrirla una vez deja lo mismo que crea un primer arranque (el perfil de la ventana,
 * `sessions/`…), y una lista de nombres no los distingue.
 */
export function yaSeUsaba(app: string): boolean {
  return ['data', 'trabajo'].some((nombre) => {
    const carpeta = join(app, nombre)
    try {
      return readdirSync(carpeta).length > 0
    } catch (e) {
      // Un enlace a un disco que no está tampoco se puede leer: la carpeta existe.
      return codigo(e) !== 'ENOENT' || !!lstatSync(carpeta, { throwIfNoEntry: false })
    }
  })
}

/** El de la computadora, como `es-MX`. Un test que arranca el servidor entero lo fija en `HERMIT_IDIOMA_SISTEMA`. */
const delSistema = () => process.env.HERMIT_IDIOMA_SISTEMA || Intl.DateTimeFormat().resolvedOptions().locale

/**
 * El que decidió la ventana, que se lo pasa al servidor en `HERMIT_IDIOMA` por si no lo pudo guardar. Se quita del entorno:
 * no es para los agentes ni para lo que ellos lancen (otra Hermit, por ejemplo).
 */
export function decididoPorLaVentana(): Idioma | undefined {
  const decidido = seElige(process.env.HERMIT_IDIOMA)
  delete process.env.HERMIT_IDIOMA
  return decidido
}

/**
 * Al arrancar, antes de crear nada: el guardado o, si no hay, el que decidió la ventana o el que toca la primera vez
 * (`idiomaInicial`), que se guarda para que no cambie solo. En duda (uno roto, una carpeta que no se lee), español.
 */
export function arrancarIdioma(app: string, o: { usada?: boolean; sistema?: string; decidido?: Idioma } = {}): void {
  const guardado = idiomaGuardado(app)
  if (esIdioma(guardado)) return ponerIdioma(guardado)
  const usada = !!guardado || (o.usada ?? yaSeUsaba(app))
  const i = (!guardado && o.decidido) || idiomaInicial({ usada, sistema: o.sistema ?? delSistema() })
  ponerIdioma(i)
  // El que no se dejó leer no se pisa: la próxima vez puede leerse.
  if (guardado === 'ilegible') return
  try {
    cambiarIdioma(app, i)
  } catch (e) {
    // Sin poder escribir, Hermit abre igual.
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
