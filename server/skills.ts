import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync
} from 'node:fs'
import { mensaje } from '../shared/errores.ts'
import { familiaDe } from '../shared/elencos.ts'
import { idioma } from '../shared/idioma.ts'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Card, CambiosCard, Marcas, Serie } from '../shared/types.ts'
import { VENTA } from '../shared/venta.ts'
import type { SkillRef } from './agent.ts'
import { guardar } from './disco.ts'
import { falla } from './http.ts'
import { carpetaTrabajo } from './trabajo.ts'
import { cambiosDe, nombreCopia, respaldar, restaurar } from './originales.ts'
import { en } from './textos/estudio/en.ts'
import { es } from './textos/estudio/es.ts'

/**
 * Donde los agentes buscan las skills. En la app que se vende, ~/.claude/skills, donde las enlaza `enlazarSkills`. Desde
 * el repo, las del repo: su Claude tiene su propia configuración (`configClaudeDev`) y no toca ~/.claude, que es de la
 * Hermit instalada en esta computadora; así esa funciona igual que en la de cualquier cliente. `HERMIT_SKILLS`, si ya viene
 * puesta, manda (las pruebas imitan así la app que se vende).
 */
/** Donde la app que se vende enlaza sus skills (`enlazarSkills`, `enlazarSkillsCodex`): la carpeta de Claude del usuario. */
const CASA = join(homedir(), '.claude', 'skills')
export const SKILLS =
  process.env.HERMIT_SKILLS || (VENTA ? CASA : resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills'))

/**
 * La configuración de Claude de la copia del repo, en su `data/claude` (`CLAUDE_CONFIG_DIR`), con sus `skills` enlazadas
 * a las del repo. Su cuenta se conecta aparte, una vez, desde Hermit.
 */
export function configClaudeDev(app: string): string {
  const dir = join(app, 'data', 'claude')
  mkdirSync(dir, { recursive: true })
  const enlace = join(dir, 'skills')
  try {
    // `existsSync` no ve un enlace roto (el repo se movió, o la copia vino de otra carpeta), pero ocupa su sitio: se
    // quita para rehacerlo apuntando a las skills de este repo, que si no Claude se queda sin ninguna.
    if (!existsSync(enlace) && lstatSync(enlace, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(enlace)
    if (!existsSync(enlace)) symlinkSync(join(app, 'skills'), enlace, 'junction')
  } catch (error) {
    console.error(`No se pudieron enlazar las skills del repo en ${enlace}: ${mensaje(error)}`)
  }
  return dir
}

/**
 * La app que se vende trae sus skills en `<app>/skills`, y Claude las busca en ~/.claude/skills: enlaza ahí, con una
 * unión, cada una que falte. Las que ya están no se tocan, que pueden ser del usuario; solo se rehace la unión que apunta
 * a una carpeta que ya no existe (Hermit se movió de sitio).
 */
export function enlazarSkills(app: string) {
  mkdirSync(CASA, { recursive: true })
  for (const nombre of readdirSync(join(app, 'skills'))) {
    const destino = join(CASA, nombre)
    if (existsSync(destino)) continue
    try {
      try {
        if (lstatSync(destino).isSymbolicLink()) unlinkSync(destino)
      } catch {
        /* No había nada. */
      }
      symlinkSync(join(app, 'skills', nombre), destino, 'junction')
    } catch (error) {
      console.error(`No se pudo enlazar la skill ${nombre} en ${CASA}: ${mensaje(error)}`)
    }
  }
}

/**
 * Codex no mira ~/.claude/skills: busca en las suyas (`$CODEX_HOME/skills` y `~/.agents/skills`), y si dos skills se
 * llaman igual no gana ninguna. Cada skill de Hermit se enlaza en las dos a la misma de Claude, para que los dos agentes
 * lean los mismos archivos y un cambio valga para ambos; Codex cuenta una sola vez lo que lleva al mismo sitio. Una copia
 * suelta con el nombre de una skill de Hermit (la de una versión de antes) sale a `skills-viejas`, donde Codex ya no la ve.
 */
export function enlazarSkillsCodex(app: string, bases = basesCodex()) {
  for (const base of bases) {
    const carpeta = join(base, 'skills')
    mkdirSync(carpeta, { recursive: true })
    for (const nombre of readdirSync(join(app, 'skills'))) {
      // También las que no son una skill sino lo que comparten (`video-base`, `guias`), que las demás leen a su lado.
      const de = join(CASA, nombre)
      if (!existsSync(de) || !statSync(de).isDirectory()) continue
      const destino = join(carpeta, nombre)
      try {
        const origen = realpathSync(de)
        let enlace = false
        try {
          enlace = lstatSync(destino).isSymbolicLink()
        } catch {
          /* No había nada. */
        }
        if (enlace && existsSync(destino) && realpathSync(destino) === origen) continue
        if (enlace) unlinkSync(destino)
        else if (existsSync(destino)) {
          mkdirSync(join(base, 'skills-viejas'), { recursive: true })
          renameSync(destino, join(base, 'skills-viejas', `${nombre}-${Date.now()}`))
        }
        symlinkSync(origen, destino, 'junction')
      } catch (error) {
        console.error(`No se pudo enlazar la skill ${nombre} en ${carpeta}: ${mensaje(error)}`)
      }
    }
  }
}

/** Donde busca Codex sus skills. */
const basesCodex = () => [process.env.CODEX_HOME || join(homedir(), '.codex'), join(homedir(), '.agents')]

/**
 * Al borrar un estilo tuyo, su skill sale de `<app>/skills` a una copia en `data/skills-tuyas`, por si te arrepientes, y
 * se quitan los enlaces de Claude y Codex que se quedaron sin ella. Una que trae Hermit no se toca. Devuelve la copia.
 */
export function guardarSkillTuya(
  app: string,
  skill: string,
  datos: string,
  enlaces = VENTA ? [CASA, ...basesCodex().map((b) => join(b, 'skills'))] : []
) {
  const dir = join(app, 'skills', skill)
  if (!existsSync(dir) || (ORIGINALES && existsSync(join(ORIGINALES, skill)))) return undefined
  const copia = join(datos, 'skills-tuyas', nombreCopia(`estilo borrado ${skill}`))
  mkdirSync(copia, { recursive: true })
  try {
    renameSync(dir, join(copia, skill))
  } catch (error) {
    rmdirSync(copia)
    throw falla(500, 'estudio', 'skillAbierta', dir, mensaje(error))
  }
  for (const carpeta of enlaces) {
    const enlace = join(carpeta, skill)
    try {
      if (lstatSync(enlace).isSymbolicLink() && !existsSync(enlace)) unlinkSync(enlace)
    } catch {
      /* No había enlace. */
    }
  }
  return copia
}

/**
 * La carpeta de la skill que usan los agentes (la de `SKILLS`), si está. Lo que una skill guarda al trabajar va ahí, que
 * en la app que se vende puede no ser `<app>/skills`: la de una instalación de antes, o una del usuario con ese nombre.
 */
export function carpetaSkill(name: string): string | undefined {
  const dir = join(SKILLS, name)
  return existsSync(dir) ? dir : undefined
}

/** La skill, si está instalada. `undefined` si no. */
export function skillRef(name: string): SkillRef | undefined {
  const path = join(SKILLS, name, 'SKILL.md')
  return existsSync(path) ? { name, path } : undefined
}

/** En la app que se vende, las skills como las trae esta versión (`server/originales.ts`). En el repo no hay. */
const ORIGINALES = process.env.HERMIT_SKILLS_ORIGINALES

/**
 * Las skills de una card que tienen original: la suya y las bases que nombra su SKILL.md (video-base, guias,
 * modelos-3d), que no son de ninguna card. Un cambio en video-base también cambia sus videos.
 * Con elencos, también las de sus cards: lo que cambiaste en una de antes se copió al actualizar, y la copia se enseña.
 */
function skillsDeCard(card: Card, todas: Card[]): string[] {
  if (!ORIGINALES || !card.skill || !existsSync(join(ORIGINALES, card.skill))) return []
  const deCards = new Set(todas.flatMap((c) => (c.skill ? [c.skill] : [])))
  let texto = ''
  try {
    texto = readFileSync(join(ORIGINALES, card.skill, 'SKILL.md'), 'utf8')
  } catch {
    /* Sin SKILL.md no nombra ninguna. */
  }
  const bases = readdirSync(ORIGINALES, { withFileTypes: true }).filter(
    (d) => d.isDirectory() && !deCards.has(d.name) && texto.includes(d.name)
  )
  const elencos = familiaDe(todas, card).flatMap((c) => (c.id !== card.id && c.skill ? [c.skill] : []))
  return [card.skill, ...elencos, ...bases.map((d) => d.name)]
}

/** Lo que cambiaste en las skills de una card y tu copia más nueva de ellas. `null` sin original con qué comparar. */
export async function cambiosDeCard(card: Card, todas: Card[], datos: string): Promise<CambiosCard | null> {
  if (!ORIGINALES) return null
  const skills = skillsDeCard(card, todas)
  const cambios = (
    await Promise.all(
      skills.map((s) => {
        const dir = carpetaSkill(s)
        return dir ? cambiosDe(join(ORIGINALES, s), dir, s) : []
      })
    )
  ).flat()
  const tuyas = join(datos, 'skills-tuyas')
  const copia = existsSync(tuyas)
    ? readdirSync(tuyas)
        .sort()
        .reverse()
        .find((c) => skills.some((s) => existsSync(join(tuyas, c, s))))
    : undefined
  return { cambios, ...(copia ? { copia: join(tuyas, copia) } : {}) }
}

/**
 * Vuelve a la original las skills de una card, o solo `uno` de sus archivos. Lo que se pisa se copia antes a
 * `data/skills-tuyas`, por si te arrepientes.
 */
export async function volverAOriginal(
  card: Card,
  todas: Card[],
  datos: string,
  uno?: { skill: string; archivo: string }
) {
  const cambios = ((await cambiosDeCard(card, todas, datos))?.cambios ?? []).filter(
    (c) => !uno || (c.skill === uno.skill && c.archivo === uno.archivo)
  )
  if (!ORIGINALES || !cambios.length) return
  respaldar(cambios, (s) => carpetaSkill(s)!, join(datos, 'skills-tuyas', nombreCopia('antes de volver a la original')))
  for (const s of new Set(cambios.map((c) => c.skill))) {
    restaurar(
      join(ORIGINALES, s),
      carpetaSkill(s)!,
      cambios.filter((c) => c.skill === s).map((c) => c.archivo)
    )
  }
}

/**
 * Las series de una skill: cada `series/<id>.md` de su carpeta, con el título de su primera línea `# `. Un estilo de
 * video tiene además las de `video-base/series` (`video-base/SERIES.md`); con el mismo id, la suya manda.
 */
export function seriesDe(skill: string, estilo: boolean): Serie[] {
  const series = new Map<string, Serie>()
  for (const carpeta of [...(estilo ? ['video-base'] : []), skill]) {
    const dir = join(SKILLS, carpeta, 'series')
    if (!existsSync(dir)) continue
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
      const id = f.slice(0, -3)
      const nombre = /^# (.+)$/m.exec(readFileSync(join(dir, f), 'utf8'))?.[1].trim() ?? id
      series.set(id, { id, nombre, archivo: `${carpeta}/series/${f}` })
    }
  }
  return [...series.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

/**
 * Las marcas guardadas en la carpeta de trabajo de una card (una por canal): `marca.json`, la de siempre, y cada
 * `marcas/<nombre>.json`.
 */
export function marcasDe(cwd: string): Marcas {
  const dir = join(cwd, 'marcas')
  const otras = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5))
    : []
  let base: string | undefined
  try {
    const m = JSON.parse(readFileSync(join(cwd, 'marca.json'), 'utf8'))
    base = (typeof m.nombre === 'string' && m.nombre) || (typeof m.cierre?.nombre === 'string' && m.cierre.nombre) || ''
  } catch {}
  return { base, otras: otras.sort((a, b) => a.localeCompare(b, 'es')) }
}

export function readCards(file: string, appDir: string): Card[] {
  const cards = JSON.parse(readFileSync(file, 'utf8')) as Partial<Card>[]
  // texto-fijo: solo va a la consola (`cardsDe`)
  if (!Array.isArray(cards)) throw new Error(`${file} no es una lista de cards`)
  // Sin `cwd`, la card trabaja en su propia carpeta de `carpetaTrabajo`. Una etapa sin `muestra` enseña lo de `listo`.
  // Una sin `id` (a medio escribir por un agente) no cuenta.
  return cards
    .filter((c) => typeof c?.id === 'string' && c.id)
    .map(
      (c) =>
        ({
          ...c,
          cwd: c.cwd ? c.cwd.replace('{app}', appDir) : join(carpetaTrabajo(appDir), c.id!),
          ...(c.videosExtra ? { videosExtra: c.videosExtra.replace('{app}', appDir) } : {}),
          ...(c.etapas ? { etapas: c.etapas.map((e) => ({ ...e, muestra: e.muestra ?? e.listo })) } : {})
        }) as Card
    )
}

/** Copia la card justo después de la original, con un id libre (`<id>-2`, `<id>-3`…). La skill es la misma. */
export function duplicateCard(file: string, id: string): string {
  const cards = JSON.parse(readFileSync(file, 'utf8')) as Partial<Card>[]
  const i = cards.findIndex((c) => c.id === id)
  if (i < 0) throw falla(500, 'estudio', 'sinCard')
  let n = 2
  while (cards.some((c) => c.id === `${id}-${n}`)) n++
  const { title = '', en: ingles } = cards[i]
  // Con los dos idiomas, cada título dice «copia» en el suyo; con uno (una card tuya), en el de la app.
  const copy = {
    ...cards[i],
    id: `${id}-${n}`,
    title: (ingles || idioma() !== 'en' ? es : en).copia(title),
    ...(ingles?.title ? { en: { ...ingles, title: en.copia(ingles.title) } } : {})
  }
  cards.splice(i + 1, 0, copy)
  guardar(file, JSON.stringify(cards, null, 2) + '\n')
  return copy.id
}

/** Quita la card de su archivo (cards.json o tus-cards.json). La skill y los hilos que se hicieron con ella se quedan. */
export function removeCard(file: string, id: string) {
  const cards = JSON.parse(readFileSync(file, 'utf8')) as Partial<Card>[]
  if (!cards.some((c) => c.id === id)) throw falla(500, 'estudio', 'sinCard')
  guardar(
    file,
    JSON.stringify(
      cards.filter((c) => c.id !== id),
      null,
      2
    ) + '\n'
  )
}
