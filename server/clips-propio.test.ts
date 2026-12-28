import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { normalizarFuentes, normalizarImagenes } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'

/*
 * De quién es el video y lo propio de cada clip (issue 723). Corre de verdad `hacer.py` y `unir.py` sobre un video
 * sintético. Lo dado es lo que oiría el Whisper, y que la capa de textos sale con el ASS de respaldo y no con Remotion.
 */

const APP = join(import.meta.dirname, '..')
const SCRIPTS = join(APP, 'skills', 'video-base', 'scripts')
const HACER = join(APP, 'skills', 'video-clips', 'scripts', 'hacer.py')
const python = rutaPython()
const hay = !['ffmpeg', 'ffprobe'].some((p) => spawnSync(p, ['-version']).error) && !spawnSync(python, ['-V']).error
const skip = !hay
const leer = (ruta: string) => JSON.parse(readFileSync(ruta, 'utf8'))
const huella = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex')

type Salida = { codigo: number; dicho: string }
const correr = (prog: string, args: string[]) =>
  new Promise<Salida>((listo) =>
    execFile(prog, args, { maxBuffer: 1 << 26 }, (e, stdout, stderr) =>
      listo({ codigo: e ? Number(e.code) || 1 : 0, dicho: `${stdout}\n${stderr}` })
    )
  )

let base = ''
const hacer = (dir: string, ...args: string[]) =>
  correr(python, [
    ...['-I', '-B', '-X', 'utf8', '-c'],
    [
      'import runpy, subprocess, sys',
      'programa, scripts, sin_capa = sys.argv[1:4]',
      'sys.path.insert(0, scripts)',
      'import hermit',
      'hermit.transcribir = lambda v: {"segmentos": [{"start": 0.3, "end": 1.8, "text": "Nadie esperaba esto, amigos"}]}',
      'de_verdad = subprocess.run',
      'def run(cmd, *a, **k):',
      '    return de_verdad([sin_capa if str(x).endswith("unir.py") else x for x in cmd] if isinstance(cmd, list) else cmd, *a, **k)',
      'subprocess.run = run',
      'sys.argv = [programa, *sys.argv[4:]]',
      'runpy.run_path(programa, run_name="__main__")'
    ].join('\n'),
    ...[HACER, SCRIPTS, join(base, 'unir_sin_capa.py'), '--en', dir, ...args]
  ])

/** Un proyecto del agente (con su `guion.md`) y sus `cortes.json`. */
function proyecto(nombre: string, datos: object, guion = true) {
  const dir = join(base, nombre)
  mkdirSync(dir, { recursive: true })
  if (!existsSync(join(dir, 'video.mp4'))) writeFileSync(join(dir, 'video.mp4'), readFileSync(join(base, 'video.mp4')))
  if (guion) writeFileSync(join(dir, 'guion.md'), 'El plan de los clips.\n')
  writeFileSync(join(dir, 'cortes.json'), JSON.stringify({ fuente: 'video.mp4', ...datos }))
  return dir
}
const CORTE = { desde: 0, hasta: 2, nombre: 'uno', subtitulos: 'minimal' }

before(async () => {
  if (!hay) return
  base = mkdtempSync(join(tmpdir(), 'hermit-propio-'))
  const r = await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x5f7080:s=320x180:r=30:d=14'],
    ...['-f', 'lavfi', '-i', 'aevalsrc=0.3*sin(2*PI*300*t):s=48000:d=14', '-pix_fmt', 'yuv420p', '-shortest'],
    join(base, 'video.mp4')
  ])
  assert.equal(r.codigo, 0, r.dicho)
  writeFileSync(
    join(base, 'unir_sin_capa.py'),
    `import sys\nsys.path.insert(0, ${JSON.stringify(SCRIPTS)})\nimport unir\nunir._render_overlay = lambda *_: False\nunir.main()\n`
  )
})
after(() => {
  if (base) rmSync(base, { recursive: true, force: true })
})

test('antes de cortar se pregunta de quién es el video; un proyecto de antes no', { skip }, async () => {
  const nuevo = proyecto('sin-decir', { cortes: [CORTE] })
  for (const args of [[], ['--revisa']]) {
    const r = await hacer(nuevo, ...args)
    assert.notEqual(r.codigo, 0)
    assert.match(r.dicho, /de_quien/)
    assert.ok(!existsSync(join(nuevo, 'out', 'redes', '1-uno.mp4')))
  }
  // Uno con sus clips ya hechos, o el que arma «En vivo» (sin guion ni fuentes/), sigue como siempre.
  mkdirSync(join(nuevo, 'out', 'redes'), { recursive: true })
  writeFileSync(join(nuevo, 'out', 'redes', '1-uno.mp4'), '')
  assert.equal((await hacer(nuevo, '--revisa')).codigo, 0)
  assert.equal((await hacer(proyecto('en-vivo', { cortes: [CORTE] }, false), '--revisa')).codigo, 0)
})

test('lo de otra persona se avisa, sin prometer nada ni negarse, y se propone algo propio', { skip }, async () => {
  const ajeno = { es: 'ajeno', quien: 'Canal inventado' }
  const r = await hacer(proyecto('ajeno', { de_quien: ajeno, cortes: [CORTE] }), '--revisa')
  assert.equal(r.codigo, 0, r.dicho)
  assert.match(r.dicho, /puede\s+reclamarlo/)
  assert.match(r.dicho, /sin nada propio: clip 1/)
  assert.doesNotMatch(r.dicho, /es seguro|está permitido|uso legítimo|sin riesgo/i)
  const con = { ...CORTE, contexto: { titulo: 'El dato', lineas: ['Uno'] } }
  const r2 = await hacer(proyecto('ajeno-con', { de_quien: ajeno, cortes: [con] }), '--revisa')
  assert.doesNotMatch(r2.dicho, /sin nada propio/)
  // Con permiso, hay que decir de quién y cómo lo dio.
  const r3 = await hacer(
    proyecto('permiso', { de_quien: { es: 'permiso', quien: 'Ana' }, cortes: [CORTE] }),
    '--revisa'
  )
  assert.notEqual(r3.codigo, 0)
  assert.match(r3.dicho, /`como`/)
})

test('monetizar dice qué clips llegan a 65 s y no alarga ninguno', { skip }, async () => {
  const cortes = [CORTE, { ...CORTE, nombre: 'dos', desde: 4, hasta: 7 }]
  const r = await hacer(proyecto('monetizar', { de_quien: { es: 'propio' }, monetizar: true, cortes }), '--revisa')
  assert.match(r.dicho, /65 s: ninguno\. No: 1 \(2 s\), 2 \(3 s\)/)
})

test('hay cuatro ganchos o más, y cada sello usa dos letras y su sitio', { skip }, async () => {
  const r = await correr(python, [
    ...['-I', '-B', '-X', 'utf8', '-c'],
    'import json, sys; sys.path[:0] = sys.argv[1:]; import sellos; print(json.dumps(sellos.SELLOS))',
    ...[join(APP, 'skills', 'video-clips', 'scripts'), SCRIPTS]
  ])
  const s = Object.values(JSON.parse(r.dicho) as Record<string, { titulo: string; texto: string }>)
  assert.ok(s.length >= 4)
  assert.equal(new Set(s.map((x) => x.titulo)).size, s.length)
  // El de siempre va en un renglón: uno que no cabe se avisa antes de cortar.
  const cortes = [
    { ...CORTE, gancho: 'Cuatro niños el lunes' },
    { ...CORTE, nombre: 'dos', gancho: 'Cuatro niños el lunes. Cuarenta el martes' }
  ]
  const dice = await hacer(proyecto('largo', { de_quien: { es: 'propio' }, cortes }), '--revisa')
  assert.match(dice.dicho, /corte 2: el gancho no cabe/)
  assert.doesNotMatch(dice.dicho, /corte 1: el gancho no cabe/)
})

test('nadie queda partido por el borde, ninguna palabra sola y el gancho se parte por sus frases', {
  skip
}, async () => {
  const r = await correr(python, [
    ...['-I', '-B', '-X', 'utf8', '-c'],
    `import json, sys
sys.path[:0] = sys.argv[1:]
import montaje, piezas, sellos
w = lambda t, s: {"t": t, "s": s, "e": s + 0.3}
fila = lambda *ws: {"id": "x", "inicio": ws[0]["s"], "fin": ws[-1]["e"], "texto": " ".join(x["t"] for x in ws), "palabras": list(ws)}
tomas = [{"desde": 0, "x": 0.292, "y": 0.37}, {"desde": 1, "x": 0.714, "y": 0.36}]
suyas = montaje.encuadrado({"tomas": tomas}, (1920, 1080), 1920, 1080)["tomas"]
from pathlib import Path
import tempfile
with tempfile.TemporaryDirectory() as aqui:
    mesa = piezas.Mesa(Path(aqui), Path(aqui), 1920, 1080, "titular", "#ffe600", "es-419", "")
    mesa.apretado = 1
    mesa.tarjeta("Contexto", "Puerto Lirio", ["Pueblo inventado de novecientos vecinos y un faro"], 0, 4, [])
print(json.dumps({
    "tarjeta": [t["texto"] for t in mesa.textos],
    "ventanas": [montaje.ventana_toma(t, 1920, 1080, 1920, 1080) for t in suyas],
    "sueltas": [f["texto"] for f in piezas.sin_sueltas([fila(w("SUBIERON", 0), w("CUATRO", 0.3)), fila(w("NIÑOS.", 0.6)), fila(w("CUARENTA.", 2))])],
    "gancho": sellos.renglones("Cuatro niños el lunes. Cuarenta el martes", "newsreader", 116, 929, 3, "titulo", "Cuarenta", 2)[0],
    "deriva": montaje.deriva(tomas, 0, 3, True)[-1]}))`,
    ...[join(APP, 'skills', 'video-clips', 'scripts'), SCRIPTS]
  ])
  const d = JSON.parse(r.dicho)
  // La primera toma enseña a los dos; en la segunda, la otra cara (centro en 561 px, media cara de 144) no sale.
  assert.equal(d.ventanas[0][2], 1920)
  assert.ok(d.ventanas[1][0] >= 561 + 144, `empieza en ${d.ventanas[1][0]}`)
  // Una palabra que es su propia frase se queda sola: no se junta con lo que acabó antes.
  assert.deepEqual(d.sueltas, ['SUBIERON CUATRO NIÑOS.', 'CUARENTA.'])
  assert.deepEqual(d.gancho, ['Cuatro niños', 'el lunes.', 'Cuarenta el martes'])
  // Dos renglones en un texto los centra el Editor, y dejan de alinear con el título.
  assert.ok(d.tarjeta.length > 2 && !d.tarjeta.some((t: string) => t.includes('\n')), d.tarjeta.join('|'))
  assert.equal(d.deriva.escala, 1, 'el comentario sigue sin salto')
})

test('un clip con introducción, contexto y comentario es un proyecto del Editor entero', { skip }, async () => {
  const corte = {
    ...{ ...CORTE, gancho: 'El gancho de uno', acento: 'verde' },
    intro: { texto: 'Esto pasó una sola vez. Y casi nadie lo vio venir.' },
    contexto: { titulo: 'El dato', lineas: ['Es inventado'] },
    cierre: { frase: 'Yo lo haría distinto', pregunta: '¿Y tú?' }
  }
  const de_quien = { es: 'permiso', quien: 'Ana Inventada', como: 'por mensaje, el lunes' }
  const datos = { de_quien, gancho_forma: 'placa', formato: 'vertical', cortes: [corte] }
  const dir = proyecto('entero', datos)
  const r = await hacer(dir)
  assert.equal(r.codigo, 0, r.dicho)
  const final = join(dir, 'out', 'redes', '1-uno.mp4')
  const editor = join(dir, 'editor', '1-uno')
  const doc = leer(join(editor, 'recortes.json'))

  // Lo que el Editor guardaría es lo mismo que hay: ninguna fila se pierde al abrirlo.
  assert.deepEqual(normalizarFuentes(doc)?.length, doc.fuentes.length)
  assert.equal(normalizarImagenes(doc).length, doc.imagenes.length)
  assert.ok(doc.textos.length <= 40 && doc.imagenes.length > 0)
  for (const f of [
    ...doc.fuentes.map((x: { ruta: string }) => x.ruta),
    ...doc.imagenes.map((x: { src: string }) => x.src)
  ])
    assert.ok(existsSync(join(editor, f)), f)
  const dice = doc.textos.map((t: { texto: string }) => t.texto).join(' ')
  for (const x of ['El gancho', 'El dato', 'Yo lo', '¿Y tú?', 'Video: Ana Inventada'])
    assert.ok(dice.includes(x), `${x}: ${dice}`)
  // El clip va entre su introducción y su comentario.
  const sitio = doc.orden.indexOf('1-uno')
  assert.ok(sitio > 0 && sitio < doc.orden.length - 1)

  // El permiso se apunta como lo contó, y no sale de la carpeta del proyecto.
  assert.match(readFileSync(join(dir, 'permiso.txt'), 'utf8'), /Ana Inventada[\s\S]*por mensaje, el lunes/)
  assert.deepEqual(readdirSync(join(dir, 'out', 'redes')), ['1-uno.mp4'])
  assert.doesNotMatch(JSON.stringify(doc), /por mensaje/)

  // Sin cambios no se rehace; con otra pregunta, sí.
  const antes = huella(final)
  await hacer(dir)
  assert.equal(huella(final), antes)
  proyecto('entero', { ...datos, cortes: [{ ...corte, cierre: { frase: 'Yo lo haría igual' } }] })
  await hacer(dir)
  assert.notEqual(huella(final), antes)
})

test('la compilación va en horizontal, en su orden y con capítulos', { skip }, async () => {
  const cortes = [
    { desde: 0, hasta: 2, nombre: 'uno', titulo: 'Primero', subtitulos: 'ninguno' },
    { desde: 4, hasta: 6, nombre: 'dos', titulo: 'Segundo', subtitulos: 'ninguno' }
  ]
  const compilacion = {
    titulo: 'Los dos juntos',
    orden: [2, 1],
    razon: 'El segundo es más fuerte',
    cierre: { frase: 'Eso fue todo' }
  }
  const datos = { de_quien: { es: 'propio' }, formato: 'vertical', cortes }
  const sin = await hacer(proyecto('junta', datos), '--compilacion')
  assert.notEqual(sin.codigo, 0)
  const dir = proyecto('junta', { ...datos, compilacion })
  const r = await hacer(dir, '--compilacion')
  assert.equal(r.codigo, 0, r.dicho)
  const video = await correr('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0'],
    join(dir, 'out', 'redes', 'compilacion.mp4')
  ])
  assert.match(video.dicho, /1920,1080/)
  const caps = readFileSync(join(dir, 'capitulos.txt'), 'utf8').trim().split('\n')
  assert.match(caps[0], /^0:00 Segundo$/)
  assert.match(caps[1], /Primero$/)
})
