import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { tipoDePieza, type TipoCapa } from '../shared/recortes.ts'

/*
 * Lo que «Video explicativo» y «Stickman dibujado» le dicen al agente del Editor (S-EXP-2 y S-STI-2, issue 200): su
 * `SKILL.md` tiene la sección «En el Editor», nombra el MCP `editor` y no dice editable nada que el estilo no deje
 * editar. Cada cosa que dice que se cambia la respalda el código del estilo: la declaración (`src/edicion.json`), la
 * plantilla (`plantilla/src/edicion.ts`, la edición a mano V8) y las acciones del MCP.
 */

const RAIZ = join(import.meta.dirname, '..')
const leer = (...p: string[]) => readFileSync(join(RAIZ, ...p), 'utf8')

/** Cada estilo y los archivos que escriben su declaración. */
const ESTILOS = [
  {
    skill: 'video-explicativo',
    declaran: ['scripts/escribir.mjs', 'scripts/hacer.py', 'plantilla/src/director/capas.ts']
  },
  { skill: 'video-stickman', declaran: ['scripts/escribir.mjs', 'scripts/declarar.py'] }
]

/** Cómo se llama en el texto cada tipo de capa que una declaración puede traer (sin los subtítulos: van por V8). */
const NOMBRES: Partial<Record<TipoCapa, RegExp>> = {
  texto: /\btarjetas?\b|\bletreros?\b|\brótulos?\b/i,
  tarjeta: /\btarjetas?\b/i,
  material: /\bmaterial\b|\bimágenes\b/i
}

/** La sección «## En el Editor» y sus dos partes: lo que se cambia y lo que es de solo lectura. */
function seccion(skill: string) {
  const md = leer('skills', skill, 'SKILL.md')
  const i = md.indexOf('\n## En el Editor\n')
  assert.ok(i >= 0, `${skill}: falta la sección «## En el Editor» en SKILL.md`)
  const resto = md.slice(i + 1)
  const fin = resto.indexOf('\n## ', 3)
  const texto = fin < 0 ? resto : resto.slice(0, fin)
  const a = texto.indexOf('**Se cambia en el Editor')
  const b = texto.indexOf('**De solo lectura')
  assert.ok(a >= 0 && b > a, `${skill}: la sección dice primero «Se cambia en el Editor» y luego «De solo lectura»`)
  return { texto, cambia: texto.slice(a, b), soloLectura: texto.slice(b) }
}

/** Las capas que declara el estilo (sus `pieza`), con su tipo, y si alguna puede salir editable. */
function declaracion(skill: string, archivos: string[]) {
  const codigo = archivos.map((a) => leer('skills', skill, a)).join('\n')
  const tipos = new Set<TipoCapa>()
  for (const m of codigo.matchAll(/\bpieza\s*[:=]\s*["']([\w-]+)["']/g)) {
    const t = tipoDePieza(m[1])
    if (t) tipos.add(t)
  }
  // Una capa editable la marca la declaración (`editable: true`) y la lee la plantilla (`capas`): hacen falta las dos.
  const marca = /\beditable["']?\s*[:=]\s*(true|True)\b|\beditables\s*=\s*True\b/.test(codigo)
  const leeCapas = /\bcapas\b/.test(leer('skills', skill, 'plantilla', 'src', 'edicion.ts'))
  return { tipos, capasEditables: marca && leeCapas, codigo }
}

for (const { skill, declaran } of ESTILOS) {
  test(`${skill}: SKILL.md dice qué se cambia en el Editor y que el agente lo hace con el MCP \`editor\``, () => {
    const { texto } = seccion(skill)
    assert.match(texto, /MCP `editor`/, 'nombra el MCP `editor`')
    assert.match(texto, /`timeline_acciones`/, 'dice con qué herramienta del MCP se edita')
  })

  test(`${skill}: lo que SKILL.md llama editable en el Editor lo respalda el código`, () => {
    const { cambia, soloLectura, texto } = seccion(skill)
    const { tipos, capasEditables, codigo } = declaracion(skill, declaran)
    const plantilla = leer('skills', skill, 'plantilla', 'src', 'edicion.ts')
    const video = leer('skills', skill, 'plantilla', 'src', 'Video.tsx')

    // Las capas declaradas: si el estilo no las deja editar, ninguna sale como editable y cada una se nombra de solo
    // lectura.
    if (!capasEditables) {
      assert.doesNotMatch(cambia, /`capas`/, 'no hay capas editables: la parte editable no habla de `capas`')
      for (const t of tipos) {
        const nombre = NOMBRES[t]
        if (!nombre) continue
        assert.doesNotMatch(cambia, nombre, `la capa «${t}» es de solo lectura y no sale entre lo que se cambia`)
        assert.match(soloLectura, nombre, `la capa «${t}» se nombra de solo lectura`)
      }
    }

    // La entrada de escena: la lee la plantilla (V8) y la dibuja la composición.
    if (/\bentrada\b/i.test(cambia)) {
      assert.match(plantilla, /\bentrada\?\s*:\s*Entrada\b/, 'la plantilla lee la entrada de cada escena')
      assert.match(video, /\bentradaEn\(/, 'la composición dibuja la entrada')
    }

    // Los subtítulos (palabras y estilo): la declaración trae su estilo propio, que abre su editor (V8), y la
    // plantilla lee las frases editadas.
    if (/\bsubtítulos\b/i.test(cambia)) {
      assert.match(codigo, /estiloSubtitulos/, 'la declaración escribe `estiloSubtitulos`')
      assert.match(plantilla, /\bfrases\?\s*:/, 'la plantilla lee las frases editadas')
    }

    // Las acciones y herramientas que nombra existen en el MCP.
    const acciones = new Set(
      [...leer('shared', 'recortes-acciones.ts').matchAll(/\btipo:\s*'(\w+)'/g)].map((m) => m[1])
    )
    for (const m of texto.matchAll(/`((?:set|add|regen)[A-Z]\w*)`/g))
      assert.ok(acciones.has(m[1]), `la acción \`${m[1]}\` existe en el MCP`)
    const herramientas = new Set(
      [...leer('server', 'editor', 'mcp.mjs').matchAll(/\bname:\s*'(\w+)'/g)].map((m) => m[1])
    )
    for (const m of texto.matchAll(/`(timeline_\w+)`/g))
      assert.ok(herramientas.has(m[1]), `la herramienta \`${m[1]}\` existe en el MCP`)
  })
}
