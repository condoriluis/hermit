import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import type { Card } from '../shared/types.ts'

// skills.ts fija ~/.claude/skills y la original al cargarse: van a una carpeta de prueba antes de importarlo. Como en la
// app que se vende, los agentes leen las skills de ~/.claude/skills (`HERMIT_SKILLS`).
const casa = mkdtempSync(join(tmpdir(), 'hermit-originales-'))
process.env.HOME = casa
process.env.USERPROFILE = casa
process.env.HERMIT_SKILLS = join(casa, '.claude', 'skills')
const originales = join(casa, 'resources', 'skills')
process.env.HERMIT_SKILLS_ORIGINALES = originales
const { cambiosDeCard, volverAOriginal } = await import('./skills.ts')
const { cambiosDe, huellas, ponerNuevas, quitarViejos, respaldarPisados } = await import('./originales.ts')

const escribir = (f: string, texto: string) => (mkdirSync(dirname(f), { recursive: true }), writeFileSync(f, texto))

test('la card dice qué cambiaste en su skill y en video-base, y vuelve a la original sin perder lo tuyo', async (t) => {
  t.after(() => rmSync(casa, { recursive: true, force: true }))
  for (const raiz of [originales, join(casa, '.claude', 'skills')]) {
    escribir(join(raiz, 'video-el-diff', 'SKILL.md'), '# El Diff\nLee video-base.\n')
    escribir(join(raiz, 'video-el-diff', 'guion', 'tono.md'), 'seco\n')
    escribir(join(raiz, 'video-el-diff', 'logo.png'), 'png')
    escribir(join(raiz, 'video-base', 'PORTADA.md'), 'portada\n')
    escribir(join(raiz, 'otra', 'SKILL.md'), '# otra\n')
  }
  const skills = join(casa, '.claude', 'skills')
  // Lo que le pidió el usuario a su agente, un CRLF que no cambia nada, lo que guarda la skill y una skill que no es suya.
  writeFileSync(join(skills, 'video-el-diff', 'guion', 'tono.md'), 'alegre\n')
  writeFileSync(join(skills, 'video-el-diff', 'SKILL.md'), '# El Diff\r\nLee video-base.\r\n')
  rmSync(join(skills, 'video-el-diff', 'logo.png'))
  writeFileSync(join(skills, 'video-base', 'PORTADA.md'), 'portada roja\n')
  escribir(join(skills, 'video-el-diff', 'huellas', 'registro.jsonl'), '{}\n')
  escribir(join(skills, 'video-el-diff', 'node_modules', 'x.js'), '')
  writeFileSync(join(skills, 'otra', 'SKILL.md'), '# cambiada\n')

  const cards = [
    { id: 'el-diff', skill: 'video-el-diff' },
    { id: 'otra', skill: 'otra' }
  ] as Card[]
  const datos = join(casa, 'data')
  const cambios = async () => (await cambiosDeCard(cards[0], cards, datos))!.cambios
  assert.deepEqual(
    new Set(await cambios()),
    new Set([
      { skill: 'video-el-diff', archivo: 'guion/tono.md' },
      { skill: 'video-el-diff', archivo: 'logo.png', borrado: true },
      { skill: 'video-base', archivo: 'PORTADA.md' }
    ])
  )

  // Un archivo solo: los demás siguen cambiados, y lo que tenías queda en la copia.
  await volverAOriginal(cards[0], cards, datos, { skill: 'video-base', archivo: 'PORTADA.md' })
  assert.equal(readFileSync(join(skills, 'video-base', 'PORTADA.md'), 'utf8'), 'portada\n')
  assert.equal((await cambios()).length, 2)
  const { copia } = (await cambiosDeCard(cards[0], cards, datos))!
  assert.match(copia!, /antes de volver a la original$/)
  assert.equal(readFileSync(join(copia!, 'video-base', 'PORTADA.md'), 'utf8'), 'portada roja\n')

  // Entera: vuelve lo borrado, lo de tus videos se queda y la otra skill no se toca.
  await volverAOriginal(cards[0], cards, datos)
  assert.deepEqual(await cambios(), [])
  assert.equal(readFileSync(join(skills, 'video-el-diff', 'guion', 'tono.md'), 'utf8'), 'seco\n')
  assert.ok(existsSync(join(skills, 'video-el-diff', 'logo.png')))
  assert.ok(existsSync(join(skills, 'video-el-diff', 'huellas', 'registro.jsonl')))
  assert.equal(readFileSync(join(skills, 'otra', 'SKILL.md'), 'utf8'), '# cambiada\n')
  const copias = readdirSync(join(datos, 'skills-tuyas'))
  assert.ok(copias.some((c) => existsSync(join(datos, 'skills-tuyas', c, 'video-el-diff', 'guion', 'tono.md'))))
})

test('ver qué cambió no detiene el servidor, y ve lo que cambia después aunque mida lo mismo', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-huellas-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  for (const base of ['original', 'actual'])
    for (let i = 0; i < 200; i++) escribir(join(raiz, base, `${i}.md`), `texto ${i}\n`)
  const ver = async () => {
    let vueltas = 0
    let acabo = false
    const girar = () => {
      vueltas++
      if (!acabo) setImmediate(girar)
    }
    girar()
    const cambios = await cambiosDe(join(raiz, 'original'), join(raiz, 'actual'), 'skill').finally(() => (acabo = true))
    return { cambios, vueltas }
  }
  const primera = await ver()
  assert.deepEqual(primera.cambios, [])
  // Cuántas depende de la máquina, de 3 a miles; de golpe serían 1 o 2.
  assert.ok(primera.vueltas > 2, 'el servidor sigue atendiendo mientras tanto')

  const f = join(raiz, 'actual', '7.md')
  writeFileSync(f, 'cambiado\n'.padEnd(statSync(f).size))
  utimesSync(f, new Date(), new Date(Date.now() + 5000))
  assert.deepEqual((await ver()).cambios, [{ skill: 'skill', archivo: '7.md' }])
  rmSync(f)
  assert.deepEqual((await ver()).cambios, [{ skill: 'skill', archivo: '7.md', borrado: true }])
})

test('lo que la skill regenera sola no cuenta como cambio: el visor de modelos-3d', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-regen-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  for (const base of ['original', 'actual']) {
    escribir(join(raiz, base, 'visor', 'js', 'visor.js'), 'visor\n')
    escribir(join(raiz, base, 'visor', 'js', 'chunk-A.js'), 'a\n')
    escribir(join(raiz, base, 'visor', 'lista.json'), '[]\n')
    escribir(join(raiz, base, 'visor.tsx'), 'visor\n')
  }
  // El visor se reconstruyó con otros modelos: chunks con otro hash, lista nueva. La fuente, no.
  rmSync(join(raiz, 'actual', 'visor', 'js', 'chunk-A.js'))
  escribir(join(raiz, 'actual', 'visor', 'js', 'chunk-B.js'), 'b\n')
  writeFileSync(join(raiz, 'actual', 'visor', 'lista.json'), '["mío"]\n')
  writeFileSync(join(raiz, 'actual', 'visor', 'js', 'visor.js'), 'visor nuevo\n')
  writeFileSync(join(raiz, 'actual', 'visor.tsx'), 'visor cambiado\n')

  assert.deepEqual(await cambiosDe(join(raiz, 'original'), join(raiz, 'actual'), 'modelos-3d'), [
    { skill: 'modelos-3d', archivo: 'visor.tsx' }
  ])
})

test('al estrenar una versión se va lo que ya no trae, pero no lo que cambiaste ni lo tuyo', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-viejos-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const vieja = join(raiz, 'vieja')
  const nueva = join(raiz, 'nueva')
  const actual = join(raiz, 'actual')
  for (const base of [vieja, actual]) {
    escribir(join(base, 'video-el-diff', 'SKILL.md'), '# el diff\n')
    escribir(join(base, 'video-el-diff', 'scripts', 'costo.py'), 'print(1)\n')
    escribir(join(base, 'video-el-diff', 'scripts', 'voz.py'), 'print(2)\n')
    escribir(join(base, 'video-el-diff', 'viejo', 'solo.md'), 'nada\n')
  }
  escribir(join(nueva, 'video-el-diff', 'SKILL.md'), '# el diff nuevo\n')
  // El usuario cambió uno de los que se van, y tiene lo suyo (sus huellas), que ninguna versión trajo.
  escribir(join(actual, 'video-el-diff', 'scripts', 'voz.py'), 'print(3)\n')
  escribir(join(actual, 'video-el-diff', 'huellas', 'registro.jsonl'), '{}\n')

  const quitados = await quitarViejos(await huellas(vieja), nueva, actual)
  assert.deepEqual(new Set(quitados), new Set(['video-el-diff/scripts/costo.py', 'video-el-diff/viejo/solo.md']))
  assert.ok(!existsSync(join(actual, 'video-el-diff', 'scripts', 'costo.py')))
  // La carpeta que quedó vacía se va; la de la skill, no.
  assert.ok(!existsSync(join(actual, 'video-el-diff', 'viejo')))
  assert.ok(existsSync(join(actual, 'video-el-diff', 'scripts')))
  assert.equal(readFileSync(join(actual, 'video-el-diff', 'scripts', 'voz.py'), 'utf8'), 'print(3)\n')
  assert.ok(existsSync(join(actual, 'video-el-diff', 'huellas', 'registro.jsonl')))
  assert.ok(existsSync(join(actual, 'video-el-diff', 'SKILL.md')))
  // Sin la lista de la versión de antes, no se sabe qué era de Hermit: no se quita nada.
  assert.deepEqual(await quitarViejos({}, nueva, actual), [])
})

test('al estrenar una versión se copia lo que cambiaste y se va a pisar, y nada más', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-pisados-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const [vieja, nueva, actual] = ['vieja', 'nueva', 'actual'].map((c) => join(raiz, c))
  for (const base of [vieja, actual])
    for (const f of ['a.md', 'b.md', 'c.md']) escribir(join(base, 'skill', f), `${f} de antes\n`)
  for (const f of ['a.md', 'b.md', 'c.md', 'nuevo.md']) escribir(join(nueva, 'skill', f), `${f} de ahora\n`)
  // Uno cambiado por el usuario, y otro que ya está como lo trae la nueva.
  writeFileSync(join(actual, 'skill', 'b.md'), 'lo mío\n')
  writeFileSync(join(actual, 'skill', 'c.md'), 'c.md de ahora\n')

  const faltan = await respaldarPisados(await huellas(vieja), nueva, actual, join(raiz, 'copia'))
  assert.deepEqual(faltan.sort(), ['skill/a.md', 'skill/b.md', 'skill/nuevo.md'])
  assert.deepEqual(readdirSync(join(raiz, 'copia'), { recursive: true }).sort(), ['skill', join('skill', 'b.md')])
  assert.equal(readFileSync(join(raiz, 'copia', 'skill', 'b.md'), 'utf8'), 'lo mío\n')

  // Sin la lista de la versión de antes, todo lo que se pisaría con otra cosa puede ser suyo.
  await respaldarPisados({}, nueva, actual, join(raiz, 'sin-lista'))
  assert.deepEqual(readdirSync(join(raiz, 'sin-lista', 'skill')).sort(), ['a.md', 'b.md'])
})

test('estrenar una versión no detiene la ventana: mientras mira los archivos, lo demás sigue', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-estreno-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  for (let i = 0; i < 200; i++) escribir(join(raiz, 'nueva', 'skill', `${i}.md`), `${i}\n`)
  let vueltas = 0
  let sigue = true
  const contar = () => {
    vueltas++
    if (sigue) setImmediate(contar)
  }
  setImmediate(contar)
  const antes = await huellas(join(raiz, 'nueva'))
  await respaldarPisados(antes, join(raiz, 'nueva'), join(raiz, 'actual'), join(raiz, 'copia'))
  await quitarViejos(antes, join(raiz, 'vacia'), join(raiz, 'nueva'))
  sigue = false
  assert.equal(Object.keys(antes).length, 200)
  assert.ok(vueltas > 20, `el hilo solo se soltó ${vueltas} veces`)
})

test('estrenar dos veces la misma versión no copia ni cambia nada', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-otra-vez-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const [nueva, actual] = ['nueva', 'actual'].map((c) => join(raiz, c))
  escribir(join(nueva, 'skill', 'scripts', 'a.py'), 'print(1)\n')
  await ponerNuevas(await respaldarPisados({}, nueva, actual, join(raiz, 'copia')), nueva, actual)
  assert.equal(readFileSync(join(actual, 'skill', 'scripts', 'a.py'), 'utf8'), 'print(1)\n')
  // Se cerró antes de anotar el estreno: se repite sin la lista de antes.
  assert.deepEqual(await respaldarPisados({}, nueva, actual, join(raiz, 'copia')), [])
  assert.ok(!existsSync(join(raiz, 'copia')))
})
