// Comprueba las skills, que `npm run typecheck` y `npm test` no miran: la sintaxis de cada .mjs (`node --check`) y de
// cada .py (`ast.parse`, sin dejar __pycache__), que la hoja de cada kit (KIT.md) sea la de su código, que cada estilo
// de video diga qué hace con los formatos de su card, que enlace video-base/CONVERSAR.md, que lo que no es video siga su guía (skills/guias), que
// toda guía nombrada exista, que cada línea del mensaje esté dicha y los tipos de cada plantilla de Remotion. La
// plantilla se copia a una carpeta temporal con un enlace a los node_modules de un video de ese estilo; el enlace se
// quita con `rmdirSync`, que en un enlace solo quita el enlace y en una carpeta llena falla: nunca borra los
// node_modules de nadie. Sin video de ese estilo no hay node_modules y la plantilla se salta (lo dice). Sale con 1 si
// algo falla.
//   npm run comprobar-skills [-- <skill>...]
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const SKILLS = join(REPO, 'skills')
const FUERA = ['**/node_modules/**', '**/__pycache__/**', '**/.cache/**']
const pedidas = process.argv.slice(2)
const skills = readdirSync(SKILLS).filter(
  (s) => statSync(join(SKILLS, s)).isDirectory() && (!pedidas.length || pedidas.includes(s))
)
const fallos = []
const fallo = (que, salida) =>
  fallos.push(
    `${que}\n${salida
      .trim()
      .split('\n')
      .slice(0, 8)
      .map((l) => `    ${l}`)
      .join('\n')}`
  )
const de = (patron) =>
  skills.flatMap((s) => globSync(patron, { cwd: join(SKILLS, s), exclude: FUERA }).map((r) => join(SKILLS, s, r)))

// Los .mjs y .cjs.
const scripts = de('**/*.{mjs,cjs}')
for (const f of scripts) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' })
  if (r.status) fallo(relative(REPO, f), r.stderr)
}
console.log(`· ${scripts.length} scripts de Node`)

// Los .py, todos en un solo Python.
const pys = de('**/*.py')
const python = ['python', 'python3'].find((p) => spawnSync(p, ['--version']).status === 0)
if (!python) console.log('· Sin Python en el PATH: no se miran los .py')
else if (pys.length) {
  const codigo =
    'import ast,sys\nfor f in sys.argv[1:]:\n  try: ast.parse(open(f,encoding="utf-8").read(),f)\n  except SyntaxError as e: print(f"{f}:{e.lineno}: {e.msg}")'
  const salida = execFileSync(python, ['-I', '-c', codigo, ...pys], { encoding: 'utf8' })
  for (const l of salida.split('\n').filter(Boolean)) fallo(relative(REPO, l.split(':').slice(0, -2).join(':')), l)
  console.log(`· ${pys.length} scripts de Python`)
}

// La hoja del kit (KIT.md) es la de su código: cada pieza exportada, con su comentario y sus props (kit.py comprobar).
for (const kit of de('scripts/kit.py')) {
  if (!python) break
  const r = spawnSync(python, ['-B', '-X', 'utf8', kit, 'comprobar'], { encoding: 'utf8' })
  if (r.status) fallo(relative(REPO, kit), r.stdout + r.stderr)
  else console.log(`· ${relative(SKILLS, dirname(dirname(kit)))}: KIT.md al día`)
}

// Un estilo de video hace vertical y horizontal, salvo que su card diga menos (`formatos`, skills/video-base/FORMATO.md): la
// skill de cada card con etapas que lo hace dice qué hace con `Formato: horizontal`.
const todas = JSON.parse(readFileSync(join(REPO, 'cards.json'), 'utf8'))
const cards = todas.filter(
  (c) =>
    c.etapas &&
    c.produce === 'video' &&
    c.skill &&
    skills.includes(c.skill) &&
    (c.formatos ?? ['horizontal']).includes('horizontal')
)
for (const c of cards) {
  if (!readFileSync(join(SKILLS, c.skill, 'SKILL.md'), 'utf8').includes('Formato: horizontal'))
    fallo(
      `skills/${c.skill}/SKILL.md`,
      'No dice qué hace con «Formato: horizontal», y su card lo ofrece (video-base/FORMATO.md).'
    )
}
console.log(`· ${cards.length} estilos de video en horizontal, y su skill lo dice`)

/** La guía de lo que no es video, por lo que produce su card (`produce`). La de los videos es `video-base`. */
const GUIAS = {
  imagen: 'imagen.md',
  publicacion: 'publicacion.md',
  articulo: 'articulo.md',
  presentacion: 'presentacion.md'
}
const leerMd = (ruta) => readFileSync(join(SKILLS, ruta), 'utf8')
/** Los .md que enlaza ese, desde `skills/`: `[…](../video-base/VOZ.md)`. */
const enlacesDe = (ruta) =>
  [...leerMd(ruta).matchAll(/\]\((?!\w+:)([^)#\s]+\.md)(?:#[^)]*)?\)/g)].map((m) =>
    posix.join(posix.dirname(ruta), m[1])
  )

// En qué idiomas hace sus piezas cada card (`idiomas`; sin él, solo en español): los que Hermit conoce (`IDIOMAS_PIEZA`,
// shared/idioma.ts), y con otro además del español, su skill enlaza la guía que dice qué cambia: video-base/IDIOMA.md o,
// si no es de video, la de su tipo.
const conIdiomas = todas.filter((c) => c.idiomas && (!pedidas.length || pedidas.includes(c.skill)))
for (const c of conIdiomas) {
  const raros = c.idiomas.filter((i) => !['es-419', 'en'].includes(i))
  if (raros.length) fallo(`cards.json: ${c.id}`, `Sus idiomas nombran uno que Hermit no conoce: ${raros.join(', ')}`)
  if (c.idiomas.every((i) => i === 'es-419')) continue
  const guia = GUIAS[c.produce] ? `guias/${GUIAS[c.produce]}` : 'video-base/IDIOMA.md'
  const skill = `${c.skill}/SKILL.md`
  if (!existsSync(join(SKILLS, skill)) || !enlacesDe(skill).includes(guia))
    fallo(`skills/${skill}`, `Su card ofrece otro idioma y no enlaza ${guia}: qué lo sigue.`)
}
console.log(`· ${conIdiomas.length} cards con más de un idioma`)

// Toda card que ve la gente está también en inglés (`en`, docs/agents/idiomas.md): su título, su descripción y lo demás que
// se lee, con cada etapa por su `nombre`. Las `soloCreador` se quedan en español.
const publicas = todas.filter((c) => !c.soloCreador)
for (const c of publicas) {
  const en = c.en ?? {}
  const pares = [
    ['title', c.title, en.title],
    ['description', c.description, en.description],
    ['voz.propia', c.voz && c.voz.propia, en.voz?.propia],
    ['modelos.principal', c.modelos?.principal?.medido, en.modelos?.principal]
  ]
  for (const e of c.etapas ?? []) {
    const suya = en.etapas?.[e.nombre]
    pares.push([`etapas.${e.nombre}.nombre`, e.nombre, suya?.nombre])
    pares.push([`etapas.${e.nombre}.espera`, e.espera, suya?.espera])
  }
  for (const t of c.modelos?.tareas ?? []) {
    const suya = en.modelos?.tareas?.[t.nombre]
    for (const k of ['nombre', 'para', 'medido']) pares.push([`modelos.tareas.${t.nombre}.${k}`, t[k], suya?.[k]])
  }
  const faltan = pares.filter(([, es, ingles]) => es && !ingles?.trim()).map(([que]) => que)
  if (faltan.length) fallo(`cards.json: ${c.id}`, `Le falta el inglés (en): ${faltan.join(', ')}`)
  // Una etapa o una tarea que cambió de nombre deja su inglés sin dueño.
  const conocidas = new Set([...(c.etapas ?? []), ...(c.modelos?.tareas ?? [])].map((x) => x.nombre))
  const sobran = [...Object.keys(en.etapas ?? {}), ...Object.keys(en.modelos?.tareas ?? {})].filter(
    (n) => !conocidas.has(n)
  )
  if (sobran.length) fallo(`cards.json: ${c.id}`, `Su inglés (en) nombra lo que no tiene: ${sobran.join(', ')}`)
}
console.log(`· ${publicas.length} cards, con su inglés`)

// Todo estilo de video dice cómo atender un cambio que piden desde el estudio (skills/video-base/CONVERSAR.md). La base
// no es una skill: no tiene SKILL.md.
const deVideo = skills.filter((s) => s.startsWith('video-') && existsSync(join(SKILLS, s, 'SKILL.md')))
const conversar = existsSync(join(SKILLS, 'video-base', 'CONVERSAR.md'))
for (const s of deVideo) {
  if (!conversar || !readFileSync(join(SKILLS, s, 'SKILL.md'), 'utf8').includes('](../video-base/CONVERSAR.md)'))
    fallo(`skills/${s}/SKILL.md`, 'No enlaza video-base/CONVERSAR.md: cómo atender un cambio desde el estudio.')
}
console.log(`· ${deVideo.length} estilos de video, con su enlace a CONVERSAR.md`)

// Lo que no es video (una imagen, una publicación, un artículo, una presentación) sigue la guía de su tipo, en `guias`, y
// ninguna de las de `video-base`, que hablan de clips, voz y cuadros. Sus scripts sí pueden usar los de la base.
const DE_VIDEO = /video-base\/[\w-]+\.md/g
const sinVideo = todas.filter((c) => GUIAS[c.produce] && skills.includes(c.skill))
for (const c of sinVideo) {
  const guia = `guias/${GUIAS[c.produce]}`
  if (!enlacesDe(`${c.skill}/SKILL.md`).includes(guia))
    fallo(`skills/${c.skill}/SKILL.md`, `No enlaza ${guia}: la guía de lo que hace su card (produce: ${c.produce}).`)
}
for (const s of new Set(['guias', ...sinVideo.map((c) => c.skill)]))
  for (const f of globSync('**/*.md', { cwd: join(SKILLS, s), exclude: FUERA })) {
    const suyas = [...new Set(leerMd(`${s}/${f.replaceAll('\\', '/')}`).match(DE_VIDEO))]
    if (suyas.length) fallo(`skills/${s}/${f}`, `No es de video y manda a una guía de los videos: ${suyas.join(', ')}`)
  }
console.log(`· ${sinVideo.length} cards que no son de video, con su guía`)

// Toda guía que nombra una skill (con enlace o solo por su ruta) existe.
const textos = de('**/*.md').map((f) => relative(SKILLS, f).replaceAll('\\', '/'))
for (const f of textos) {
  const nombradas = [...leerMd(f).matchAll(/(?<![\w-])(?:video-base|guias)\/[\w-]+\.md/g)].map((m) => m[0])
  const enlazadas = f.endsWith('/SKILL.md') ? enlacesDe(f) : []
  const faltan = [...new Set([...nombradas, ...enlazadas])].filter((g) => !existsSync(join(SKILLS, g)))
  if (faltan.length) fallo(`skills/${f}`, `Nombra una guía que no existe: ${faltan.join(', ')}`)
}
console.log(`· ${textos.length} .md, con las guías que nombran`)

// Cada línea que el compositor pone en el primer mensaje de una card (`web/src/AppNuevo.tsx`, con las de `shared/voz.ts`,
// `shared/flow.ts` y `shared/elencos.ts`) está dicha en su SKILL.md o en una guía que enlaza, con todos sus valores: si no,
// lo que eligió el usuario se pierde. No cuenta LEEME.md, que es el índice de la base. Si una card manda otra línea, va aquí.
const guardaMarcas = (skill) =>
  de('scripts/*.py').some(
    (f) => f.startsWith(join(SKILLS, skill) + sep) && readFileSync(f, 'utf8').includes('/ "marcas"')
  )
const lineasDe = (c) => {
  const video = c.produce === 'video'
  return [
    ...(video || ['imagen', 'publicacion', 'presentacion'].includes(c.produce) ? ['Formato:'] : []),
    ...(video ? ['Duración:', 'Serie:'] : []),
    ...(video && c.voz !== false
      ? [
          'Voz: genérala tú en AI Studio',
          'Voz: genérala tú con Fish Audio',
          ...(c.voz?.propia ? [] : ['Voz: la manda el usuario'])
        ]
      : []),
    ...(video && c.musica ? ['Música: de fondo', 'Música: ninguna'] : []),
    'Imágenes: genéralas en Google Flow',
    'Imágenes: con ChatGPT',
    'Imágenes: genéralas con Gemini',
    ...(c.clips ? ['Clips:'] : []),
    ...(c.idiomas?.length > 1 ? ['Idioma:'] : []),
    ...(c.elencos ? ['Elenco:'] : []),
    ...(video && guardaMarcas(c.skill) ? ['Marca:'] : [])
  ]
}
// La de un elenco la responde la skill de su principal (`skillDe`, server/rutas/sesiones.ts).
const responde = (c) => todas.find((p) => p.elencos?.some((e) => e.card === c.id))?.skill ?? c.skill
const conLineas = todas.filter((c) => c.produce && c.skill && skills.includes(responde(c)))
for (const c of conLineas) {
  const skill = `${responde(c)}/SKILL.md`
  const guias = enlacesDe(skill).filter((g) => !g.endsWith('/LEEME.md') && existsSync(join(SKILLS, g)))
  const dicho = [skill, ...guias].map(leerMd).join('\n').replace(/\s+/g, ' ')
  const faltan = lineasDe(c).filter((l) => !dicho.includes(`\`${l}`))
  if (faltan.length)
    fallo(
      `cards.json: ${c.id}`,
      `Ni skills/${skill} ni una guía que enlaza dicen qué hacer con ${faltan.map((l) => `«${l}»`).join(', ')}`
    )
}
console.log(`· ${conLineas.length} cards, con las líneas que manda el compositor`)

/**
 * Los node_modules con Remotion de un video de ese estilo: primero los de un video de verdad (de la Hermit instalada o de
 * la del repo), de donde se toma lo que el script de crear un video le pone a la plantilla; si no hay, los compartidos
 * (`<estilo>/modulos/*` de El Diff y `hermit-modulos/<estilo>-*` de los demás, ver espacio.py de video-base). De cada
 * grupo, el más nuevo.
 */
function modulosDe(skill) {
  const casa = process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.cache')
  const buscar = (...globs) =>
    globs
      .flatMap((g) => globSync(g, { cwd: casa }).map((r) => join(casa, r)))
      .filter((nm) => existsSync(join(nm, 'remotion', 'package.json')))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
  return (
    buscar(`Programs/hermit/app/trabajo/${skill}/*/node_modules`, `hermit-dev/trabajo/${skill}/*/node_modules`) ??
    buscar(`${skill}/modulos/*/node_modules`, `hermit-modulos/${skill}-*/node_modules`)
  )
}

// Las plantillas.
const tsc = join(REPO, 'node_modules', 'typescript', 'bin', 'tsc')
for (const s of skills) {
  const plantilla = join(SKILLS, s, 'plantilla')
  if (!existsSync(join(plantilla, 'tsconfig.json'))) continue
  const nm = modulosDe(s)
  if (!nm) {
    console.log(`· ${s}/plantilla: sin un video de este estilo con node_modules, no se miran sus tipos`)
    continue
  }
  const tmp = mkdtempSync(join(tmpdir(), `comprobar-${s}-`))
  const enlace = join(tmp, 'node_modules')
  try {
    cpSync(plantilla, tmp, { recursive: true, filter: (r) => !/[\\/](node_modules|out|\.cache)$/.test(r) })
    symlinkSync(nm, enlace, 'junction')
    // Un estilo sin su copia de lo común de las capas lo recibe al crear el video (`comunes` de plantilla.py).
    const nuevo = join(SKILLS, s, 'scripts', 'nuevo.py')
    if (existsSync(nuevo) && /\bcomunes\(/.test(readFileSync(nuevo, 'utf8')))
      cpSync(join(SKILLS, 'video-base', 'capas'), join(tmp, 'src'), { recursive: true, force: false })
    // Y el motor de los mundos en 3D, que solo está en datos-animados (`mundo` de plantilla.py).
    if (existsSync(nuevo) && /\bmundo\(/.test(readFileSync(nuevo, 'utf8')))
      cpSync(join(SKILLS, 'datos-animados', 'plantilla', 'src', 'mundo'), join(tmp, 'src', 'mundo'), {
        recursive: true
      })
    // Lo que el video trae de la plantilla de modelos-3d (el ícono 3D, la moneda y su `comun`), de la skill y no del
    // proyecto: con la copia vieja de un proyecto, un cambio de los dos lados (el `apaga` del ícono) no pasaba.
    if (existsSync(join(tmp, 'src', 'director'))) {
      const m3d = join(SKILLS, 'modelos-3d')
      mkdirSync(join(tmp, 'src', 'modelos'), { recursive: true })
      cpSync(join(m3d, 'comun.tsx'), join(tmp, 'src', 'modelos', 'comun.tsx'))
      for (const id of readdirSync(join(m3d, 'plantilla'))) {
        const archivo = join(m3d, 'plantilla', id, `${id}.tsx`)
        if (existsSync(archivo)) cpSync(archivo, join(tmp, 'src', 'modelos', `${id}.tsx`))
      }
    }
    let r
    // Lo que el script de crear un video le pone después (la moneda, personaje.json…) se toma del proyecto de esos
    // node_modules: solo lo que falta, y hasta que no falte nada que ese proyecto tenga.
    for (let vuelta = 0; vuelta < 6; vuelta++) {
      r = spawnSync(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', 'tsconfig.json'], {
        cwd: tmp,
        encoding: 'utf8'
      })
      const proyecto = dirname(nm)
      const faltan = [...r.stdout.matchAll(/^(.+?)\(\d+,\d+\): error TS2307: Cannot find module '(\.[^']+)'/gm)].map(
        ([, f, m]) => relative(tmp, join(tmp, dirname(f), m))
      )
      const traidos = faltan.flatMap((m) => {
        const archivo = ['', '.ts', '.tsx', '.json', '/index.ts', '/index.tsx']
          .map((e) => m + e)
          .find((x) => existsSync(join(proyecto, x)) && statSync(join(proyecto, x)).isFile())
        return archivo && !existsSync(join(tmp, archivo)) ? [cpSync(join(proyecto, archivo), join(tmp, archivo))] : []
      })
      if (!r.status || !traidos.length) break
    }
    if (r.status) fallo(`skills/${s}/plantilla (tipos, con ${nm})`, r.stdout + r.stderr)
    console.log(`· ${s}/plantilla: tipos`)
  } finally {
    if (existsSync(enlace) || lstatSync(enlace, { throwIfNoEntry: false }))
      process.platform === 'win32' ? rmdirSync(enlace) : unlinkSync(enlace)
    rmSync(tmp, { recursive: true, force: true })
  }
}

if (fallos.length) {
  console.error(`\n${fallos.length} con errores:\n\n${fallos.join('\n\n')}`)
  process.exit(1)
}
console.log('\nTodo bien.')
