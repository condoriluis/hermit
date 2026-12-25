/**
 * La duración «Para monetizar» (`Duración: 65 a 90 s`): `video-base/scripts/monetizar.py` mide el video terminado, el top y
 * la política lo comprueban solos, y los números de cada guía son los de `DURACION.md`. Sin voz, sin red y sin render.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

const SKILLS = join(import.meta.dirname, '..', 'skills')
const MONETIZAR = join(SKILLS, 'video-base', 'scripts', 'monetizar.py')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-monetizar-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
const sinFfmpeg = ['ffmpeg', 'ffprobe'].some((p) => spawnSync(p, ['-version']).error)
const skip = sinFfmpeg ? 'sin ffmpeg' : false

/** Lo que dice, con `\n` en todos los sistemas: en Windows, Python escribe `\r\n`. */
function python(args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', ...args], { encoding: 'utf8' })
  return { codigo: r.status, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n').trim() }
}

function ffmpeg(args: string[]) {
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

/** Un video de verdad, diminuto, de esos cuadros a 30 por segundo y con su audio AAC. */
function video(cuadros: number) {
  const archivo = join(raiz, `v${cuadros}.mp4`)
  const s = (cuadros / 30).toFixed(6)
  ffmpeg([
    ...['-f', 'lavfi', '-i', 'color=c=gray:s=32x32:r=30', '-f', 'lavfi', '-i', `sine=r=48000:d=${s}`],
    ...[
      '-frames:v',
      String(cuadros),
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      archivo
    ]
  ])
  return archivo
}

test('el video terminado vale de 65 a 90 s, con las dos puntas, y fuera de ahí dice cuánto dura y qué cambiar', {
  skip
}, () => {
  const mide = (cuadros: number) => python([MONETIZAR, video(cuadros)])
  for (const [cuadros, dura] of [
    [1950, '65.00'],
    [2700, '90.00']
  ] as const)
    assert.deepEqual(mide(cuadros), {
      codigo: 0,
      dice: `✓ v${cuadros}.mp4 dura ${dura} s: dentro de los 65 a 90 s para monetizar`
    })
  const corto = mide(1947)
  assert.equal(corto.codigo, 1)
  assert.match(corto.dice, /^✗ v1947\.mp4 dura 64\.90 s y .* de 65 a 90 s: faltan 0\.10 s .*Añade historia/)
  const largo = mide(2703)
  assert.equal(largo.codigo, 1)
  assert.match(largo.dice, /^✗ v2703\.mp4 dura 90\.10 s y .* de 65 a 90 s: sobran 0\.10 s .*Quita del guion/)
})

test('con la portada puesta cuenta los cuadros que hay, no la duración que dice el archivo', { skip }, () => {
  const portada = join(raiz, 'portada.png')
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', portada])
  // Con los cuadros B de un render de verdad, el archivo dice dos cuadros menos de los que tiene.
  const conPortada = (cuadros: number) => {
    const archivo = join(raiz, `p${cuadros}.mp4`)
    ffmpeg([
      ...['-f', 'lavfi', '-i', 'testsrc2=s=64x64:r=30', '-frames:v', String(cuadros)],
      ...['-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', archivo]
    ])
    const r = spawnSync('node', [join(SKILLS, 'video-base', 'scripts', 'portada.mjs'), archivo, portada], {
      encoding: 'utf8'
    })
    assert.equal(r.status, 0, r.stderr)
    return python([MONETIZAR, archivo])
  }
  assert.match(conPortada(1949).dice, /^✓ p1949\.mp4 dura 65\.00 s/)
  const pasado = conPortada(2700)
  assert.equal(pasado.codigo, 1)
  assert.match(pasado.dice, /dura 90\.03 s .*sobran 0\.03 s/)
})

test('un archivo que no está o que no se puede medir también para', { skip }, () => {
  const roto = join(raiz, 'roto.mp4')
  writeFileSync(roto, 'esto no es un video')
  assert.match(python([MONETIZAR, join(raiz, 'nada.mp4')]).dice, /^✗ No está /)
  const r = python([MONETIZAR, roto])
  assert.equal(r.codigo, 1)
  assert.match(r.dice, /^✗ No pude medir /)
})

const ESTILOS = [
  { skill: 'video-top', datos: 'top.json', escena: { palabra: 'uno', numero: 1, titular: 'Uno' } },
  { skill: 'video-politica', datos: 'montaje.json', escena: { palabra: 'uno', imagen: 'nasa:abc' } }
]

for (const { skill, datos, escena } of ESTILOS) {
  /** `--revisa` de un proyecto cuyo guion narra esas palabras. */
  const revisa = (nombre: string, palabras: number, extra: object, voz?: number) => {
    const carpeta = join(raiz, `${skill}-${nombre}`)
    const poner = (ruta: string, texto: string) => {
      mkdirSync(dirname(join(carpeta, ruta)), { recursive: true })
      writeFileSync(join(carpeta, ruta), texto)
    }
    poner('guion.md', `# Título\n\n**En pantalla**\n\nuno${' dos'.repeat(palabras - 1)}\n`)
    poner('fuentes/caso.md', 'Los hechos.')
    poner(datos, JSON.stringify({ formato: 'vertical', escenas: [escena], ...extra }))
    if (voz) {
      mkdirSync(join(carpeta, 'fuentes', 'voz'), { recursive: true })
      ffmpeg(['-f', 'lavfi', '-i', `sine=r=8000:d=${voz}`, join(carpeta, 'fuentes', 'voz', 'narracion.wav')])
    }
    return python([join(SKILLS, skill, 'scripts', 'hacer.py'), '--en', carpeta, '--revisa'])
  }

  test(`${skill}: con \`monetizar\`, --revisa avisa por el guion sin parar; sin él, todo como siempre`, () => {
    const bien = { codigo: 0, dice: `✓ ${datos} bien: ya puedes lanzar hacer.py de fondo` }
    for (const n of [200, 230]) assert.deepEqual(revisa(`bien${n}`, n, { monetizar: true }), bien)
    for (const [n, dice] of [
      [199, /^· Aviso: el guion narra 199 palabras; .* de 200 a 230\. Añade historia/],
      [231, /^· Aviso: el guion narra 231 palabras; .* de 200 a 230\. Quita/]
    ] as const) {
      const r = revisa(`mal${n}`, n, { monetizar: true })
      assert.equal(r.codigo, 0)
      assert.match(r.dice, dice)
      assert.ok(r.dice.endsWith(bien.dice))
      assert.deepEqual(revisa(`sin${n}`, n, {}), bien)
    }
    assert.match(revisa('texto', 210, { monetizar: '65 a 90 s' }).dice, /`monetizar` es true/)
  })

  test(`${skill}: con la voz ya grabada manda lo que mide, con el cuadro de la portada`, { skip }, () => {
    assert.equal(revisa('voz70', 150, { monetizar: true }, 70).codigo, 0)
    const r = revisa('voz90', 210, { monetizar: true }, 90)
    assert.equal(r.codigo, 1)
    assert.match(r.dice, /^✗ Con esta voz, el video dura 90\.03 s .*sobran 0\.03 s/)
    assert.equal(revisa('voz90h', 210, { monetizar: true, formato: 'horizontal' }, 90).codigo, 0)
    assert.equal(revisa('voz40', 210, {}, 40).codigo, 0)
  })
}

test('la música de Stickman dura lo que una voz de 89 s y no se apaga antes', { skip }, () => {
  const carpeta = join(raiz, 'stickman')
  const tools = join(SKILLS, 'video-stickman', 'plantilla', 'tools')
  mkdirSync(join(carpeta, 'src', 'datos'), { recursive: true })
  writeFileSync(join(carpeta, 'src', 'datos', 'voz.json'), JSON.stringify({ duracion: 89, palabras: [] }))
  // El script mira la voz de la carpeta donde vive: se copia como en un proyecto, con su banco.
  const copia = python([
    '-c',
    'import shutil, sys; shutil.copytree(sys.argv[1], sys.argv[2])',
    tools,
    join(carpeta, 'tools')
  ])
  assert.equal(copia.codigo, 0, copia.dice)
  const r = python([join(carpeta, 'tools', 'sonidos.py'), join(carpeta, 'sonidos')])
  assert.equal(r.codigo, 0, r.dice)
  assert.match(r.dice, /· musica \(91 s\)/)
  const nivel = (desde: number) => {
    const wav = readFileSync(join(carpeta, 'sonidos', 'musica.wav')).subarray(44)
    let pico = 0
    for (let i = desde * 44100; i < (desde + 4) * 44100; i++) pico = Math.max(pico, Math.abs(wav.readInt16LE(i * 2)))
    return pico
  }
  assert.ok(nivel(85) > nivel(10) * 0.7, `al final ${nivel(85)}, al principio ${nivel(10)}`)
})

const leer = (...ruta: string[]) => readFileSync(join(SKILLS, ...ruta), 'utf8').replace(/\s+/g, ' ')

test('los números de cada guía son los de DURACION.md y los del script', () => {
  const codigo = readFileSync(MONETIZAR, 'utf8')
  const par = (nombre: string) => {
    const m = codigo.match(new RegExp(`^${nombre} = \\((\\d+), (\\d+)\\)`, 'm'))
    assert.ok(m, nombre)
    return [Number(m[1]), Number(m[2])] as const
  }
  const [menos, mas] = par('SEGUNDOS')
  const [pocas, muchas] = par('PALABRAS')
  // El guion cabe leído despacio o deprisa.
  assert.ok(pocas / 3 >= menos && muchas / 2.6 <= mas)
  // Los dos estilos con su propia cuenta, a su velocidad.
  const suyo = (re: RegExp) => Number(leer('video-base', 'DURACION.md').match(re)?.[1])
  const explicativo = leer('video-explicativo', 'scripts', 'hacer.py').match(/POR_SEGUNDO = ([\d.]+)/)?.[1]
  const dura = suyo(/--dura (\d+)`/)
  // hacer.py deja pasar un 8 % y largo.py un 10 %.
  assert.ok(dura * 0.92 >= menos && dura * 1.08 <= mas)
  assert.ok(Math.abs(suyo(/\(unas (\d+) palabras\); `video-el-diff`/) - dura * Number(explicativo)) <= 5)
  const minutos = suyo(/largo\.py ([\d.]+)`/)
  assert.ok(minutos * 60 * 0.9 >= menos && minutos * 60 * 1.1 <= mas)
  assert.equal(suyo(/largo\.py [\d.]+` \(unas (\d+)\)/), minutos * 180)
  const linea = `Duración: ${menos} a ${mas} s`
  const base = leer('video-base', 'DURACION.md')
  assert.ok(base.includes(linea) && base.includes(`de ${pocas} a ${muchas} palabras`))
  assert.ok(base.includes(`de ${Math.ceil(menos / 8)} a ${Math.ceil(mas / 8)} clips de 8 s`))

  for (const [skill, desde, hasta] of [
    ['video-stickman', `**Con \`${linea}\`**`, '**Un plano por frase'],
    ['video-politica', `**Estructura de ${menos} a ${mas} segundos**`, '**Subtítulos de impacto'],
    ['video-top', `**Con \`${linea}\`**`, '**Material visual']
  ]) {
    const guia = leer(skill, 'SKILL.md')
    const a = guia.indexOf(desde)
    const parte = guia.slice(a, guia.indexOf(hasta, a))
    assert.ok(a >= 0 && parte.includes(linea) && parte.includes('DURACION.md'), skill)
    assert.ok(parte.includes(`${pocas}–${muchas} palabras`), `${skill}: las palabras`)
    // Los bloques van seguidos desde 0 y acaban dentro del tramo.
    const bloques = [...parte.matchAll(/(\d+)–(\d+) s\b/g)].map((m) => [Number(m[1]), Number(m[2])])
    assert.ok(bloques.length >= 3, skill)
    for (const [i, [ini]] of bloques.entries())
      assert.equal(ini, i ? bloques[i - 1][1] : 0, `${skill}: bloque ${i + 1}`)
    const fin = bloques[bloques.length - 1][1]
    assert.ok(fin >= menos && fin <= mas, `${skill}: acaba en ${fin} s`)
  }
  assert.ok(leer('video-stickman', 'INGLES.md').includes(`\`${linea}\`, de ${pocas} a ${muchas} palabras`))
  // El top: los puestos de cada tamaño caben entre el gancho (4 s) y el remate (5 s).
  const top = leer('video-top', 'SKILL.md')
  const rango = (re: RegExp) => (top.match(re) ?? []).slice(1).map(Number)
  const [n5a, n5b, n1a, n1b] = rango(/\*\*Top 5\*\*[^:]*: de (\d+) a (\d+) s por puesto y (\d+) a (\d+) s el número 1/)
  const [n3a, n3b] = rango(/\*\*Top 3\*\*: de (\d+) a (\d+) s/)
  const [n10a, n10b] = rango(/\*\*Top 10\*\*: de (\d+) a (\d+) s/)
  for (const [a, b] of [
    [4 * n5a + n1a, 4 * n5b + n1b],
    [3 * n3a, 3 * n3b],
    [10 * n10a, 10 * n10b]
  ])
    assert.ok(a + 9 >= menos && b + 9 <= mas, `el top dura de ${a + 9} a ${b + 9} s`)
})

test('cada guía conserva la duración de siempre cuando no se pide otra', () => {
  assert.ok(leer('video-stickman', 'SKILL.md').includes('~90–115 palabras para 32–44 s'))
  assert.ok(leer('video-politica', 'SKILL.md').includes('**Estructura de 60 segundos (Retención máxima):**'))
  assert.ok(leer('video-politica', 'SKILL.md').includes('**55–60 s (Cierre crítico + Pregunta):**'))
  assert.ok(leer('video-top', 'SKILL.md').includes('entre 10 y 18 segundos en formato vertical (total ~60 s)'))
  assert.ok(existsSync(MONETIZAR))
})
