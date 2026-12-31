import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * El export del Editor con cualquier FFmpeg de 6 a 9 (#675). FFmpeg 7.0 y 7.1 se colgaban o se caían con el grafo del
 * audio: por la imagen vacía que llevaba y por `acrossfade` cuando el segundo audio acaba antes que el primero (hasta 7.1
 * eso además pierde sonido). Aquí se mira que el grafo no lleve ninguna de las dos cosas y que suene entero con el
 * FFmpeg que haya. Y si un FFmpeg se queda parado igual, el export acaba, lo dice y no deja procesos. Sin FFmpeg ni
 * Python, se salta.
 */

const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''

/** Un clip de `d` segundos con un tono de `hz`. */
function clip(nombre: string, d: number, hz: number) {
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=90x160:rate=30:duration=${d}`],
      ...['-f', 'lavfi', '-i', `sine=f=${hz}:r=48000:d=${d}`, '-c:v', 'libx264', '-preset', 'ultrafast'],
      ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(carpeta, nombre)]
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
}

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-unir-ffmpeg7-'))
  clip('a.mp4', 3, 440)
  clip('b.mp4', 1, 880)
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** Corre un programa de Python con `unir` ya importado, con un tope: lo que se prueba es que nada se quede colgado. */
function conUnir(programa: string[], ...args: string[]) {
  return conUnirEn({}, programa, ...args)
}

/** `conUnir` con algo más en el entorno. */
function conUnirEn(entorno: NodeJS.ProcessEnv, programa: string[], ...args: string[]) {
  const antes = ['import json, os, signal, subprocess, sys, time', 'from pathlib import Path']
  const importa = ['sys.path.insert(0, sys.argv.pop(1))', 'import unir']
  const r = spawnSync(
    python,
    ['-B', '-X', 'utf8', '-c', [...antes, ...importa, ...programa].join('\n'), SCRIPTS, ...args],
    {
      encoding: 'utf8',
      cwd: carpeta,
      env: { ...process.env, ...entorno },
      timeout: 90_000,
      killSignal: 'SIGKILL'
    }
  )
  assert.equal(r.signal, null, `se quedó colgado:\n${r.stdout}\n${r.stderr}`)
  return r
}

type Pieza = { clip: string; de?: [number, number][]; velocidad?: number; reversa?: boolean; silencio?: boolean }
type Mezcla = { grafo: string; segundos: number; empieza: number | null }

/** El grafo del audio de esas piezas y lo que da: cuánto dura y en qué segundo empieza a oírse el tono de 880 Hz. */
function mezcla(piezas: Pieza[], bordes: number[] | null): Mezcla {
  const r = conUnir(
    [
      'import array, math',
      'piezas, bordes = json.loads(sys.argv[1])',
      'm = unir.unir([Path(p["clip"]).resolve() for p in piezas], [p["de"] for p in piezas],',
      '              None if bordes is None else [("fade", b, {}) for b in bordes], 90, 160, audios=piezas,',
      '              piezas_meta=piezas, limpiar_audio=False)',
      'entradas, grafo, salida = m.audio',
      'r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *entradas, "-filter_complex", grafo, "-map", salida,',
      '                    "-ac", "1", "-f", "s16le", "-"], capture_output=True, timeout=40)',
      'assert r.returncode == 0, (r.returncode, r.stderr[-800:])',
      'x = array.array("h", r.stdout)',
      '# La parte de 880 Hz de cada 5 ms, por Goertzel.',
      'def tono(k):',
      '    v = x[k:k + 240]',
      '    return math.hypot(*(sum(s * f(2 * math.pi * 880 * i / 48000) for i, s in enumerate(v)) for f in (math.cos, math.sin)))',
      'fuerza = [tono(k) for k in range(0, len(x) - 240, 240)]',
      'empieza = next((k / 200 for k, f in enumerate(fuerza) if f > max(fuerza) / 2), None)',
      'print(json.dumps({"grafo": grafo, "segundos": len(x) / 48000, "empieza": empieza}))'
    ],
    JSON.stringify([piezas.map((p) => ({ de: [[0, p.clip === 'a.mp4' ? 3 : 1]], ...p })), bordes])
  )
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

const A: Pieza = { clip: 'a.mp4' }
const B: Pieza = { clip: 'b.mp4' }
const cortado: Pieza = {
  ...A,
  de: [
    [0, 0.51],
    [1, 1.4],
    [2, 2.5]
  ]
}

const CASOS: [caso: string, piezas: Pieza[], bordes: number[] | null, segundos: number][] = [
  ['un clip solo de un segundo, entero', [B], null, 1],
  ['tres clips sin transiciones', [A, B, A], null, 7],
  ['tres clips de dos archivos con transiciones', [A, B, A], [0.02, 0.4], 6.58],
  ['el mismo clip dos veces, el segundo antes en el archivo', [A, { ...A, de: [[0, 1]] }], [0.2], 3.8],
  ['al revés y luego otro', [{ ...A, reversa: true }, B, { ...A, reversa: true }], [0.02, 0.4], 6.58],
  ['cortes por dentro', [cortado, B], [0.2], 2.2333],
  [
    'dos en silencio a otra velocidad',
    [
      { ...A, silencio: true, velocidad: 2 },
      { ...B, silencio: true }
    ],
    [0.2],
    2.3
  ]
]

for (const [caso, piezas, bordes, segundos] of CASOS)
  test(`el audio sale entero y con un grafo que FFmpeg 7 no cuelga: ${caso}`, { skip: !hay }, () => {
    const m = mezcla(piezas, bordes)
    assert.ok(Math.abs(m.segundos - segundos) < 0.005, `dura ${m.segundos} s, y no ${segundos}`)
    assert.doesNotMatch(m.grafo, /nullsink|color=/, 'el grafo del audio no lleva imagen ni tira nada')
    // El segundo de cada fundido no acaba nunca por su cuenta: es un `apad` sin fin.
    const sinFin = new Set([...m.grafo.matchAll(/\]apad\[(\w+)\]/g)].map((x) => x[1]))
    const segundosDe = [...m.grafo.matchAll(/\[\w+\]\[(\w+)\]acrossfade/g)].map((x) => x[1])
    assert.equal(segundosDe.length, bordes?.length ?? 0)
    for (const s of segundosDe) assert.ok(sinFin.has(s), `[${s}] puede acabar antes que el primero`)
  })

test('tras un clip a otra velocidad con transición, el siguiente suena en su sitio', { skip: !hay }, () => {
  for (const velocidad of [0.5, 1.5, 3]) {
    const m = mezcla([{ ...A, velocidad }, B], [0.02])
    // Entra 0,02 s antes de que acabe el primero, y a mitad del fundido ya se oye.
    const tarde = (m.empieza ?? 0) - (3 / velocidad - 0.01)
    assert.ok(Math.abs(tarde) <= 0.008, `a ${velocidad}×, el siguiente suena ${tarde.toFixed(3)} s fuera de su sitio`)
  }
})

// FFmpeg 7.0 y 7.1 pierden la tasa de cuadros tras `setpts`, y sin ella `tpad` no alarga lo que se le pide en segundos y
// `xfade` se niega; y un `anullsrc` que el grafo tira les hace perder cuadros. Las fotos, las transiciones nuevas y los
// clips mudos con cortes no se exportaban. Con cualquiera desde el 7, además, un clip con transición hacia otro con cortes
// se colgaba: la imagen del segundo llevaba su audio solo para que el `concat` lo midiera.
test('la imagen sale con todos sus cuadros y sin lo que FFmpeg 7 no aguanta', { skip: !hay }, () => {
  const r = conUnir([
    'a, b = Path("a.mp4").resolve(), Path("b.mp4").resolve()',
    'foto = Path("foto.png").resolve()',
    'subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-i", str(a), "-frames:v", "1", str(foto)], check=True)',
    'cortes = [(0.0, 0.51), (1.0, 1.4), (2.0, 2.9)]',
    'salen = []',
    'casos = []',
    'for tipo in ("zoom", "giro", "desenfoque", "latigazo"):',
    '    borde = (tipo, 0.2, unir.params_transicion(tipo, {}))',
    '    casos.append((tipo, [a, foto, a, b], [cortes, [(0.0, 1.0)], [(0.0, 2.0)], [(0.0, 1.0)]], [borde] * 3,',
    '                  [{"silencio": True}, {}, {}, {}], [{"reversa": True}, {"imagen": True}, {"congelarEn": 0.5}, {}]))',
    'casos.append(("hacia uno con cortes", [b, a], [[(0.0, 1.0)], cortes], [("wipeleft", 0.2, {})], [{}, {}], [{}, {}]))',
    'for tipo, clips, partes, bordes, audios, metas in casos:',
    '    m = unir.unir(clips, partes, bordes, 90, 160, audios=audios, piezas_meta=metas)',
    '    for t in unir.tramos(m):',
    '        entradas, grafo = unir.grafo_tramo(m, t)',
    '        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *[x for e in entradas for x in ("-i", str(e))],',
    '                            "-filter_complex", grafo, "-map", "[vt]", "-f", "framemd5", "-"],',
    '                           capture_output=True, text=True, timeout=15)',
    '        cuadros = sum(1 for x in r.stdout.splitlines() if x[:1] != "#")',
    '        salen.append([tipo, t.hasta - t.desde, cuadros, r.stderr[-300:], grafo])',
    'print(json.dumps(salen))'
  ])
  assert.equal(r.status, 0, r.stderr)
  const tramos: [tipo: string, debe: number, salen: number, error: string, grafo: string][] = JSON.parse(r.stdout)
  assert.ok(tramos.length >= 4)
  for (const [tipo, debe, salen, error, grafo] of tramos) {
    assert.equal(salen, debe, `${tipo}: ${error}`)
    assert.doesNotMatch(grafo, /anull/, `${tipo}: la imagen no lleva audio`)
    assert.doesNotMatch(grafo, /setpts=[^;]*tpad=[^;]*stop_duration/, `${tipo}: \`tpad\` va antes que \`setpts\``)
    // Lo que entra en la unión y vuelve a contar sus cuadros lleva su tasa.
    for (const [cadena] of grafo.matchAll(/\[x\d+[qt]\][^;]*setpts[^;]*/g)) assert.match(cadena, /fps=30\[/, tipo)
  }
})

/** Un proceso de Python que hace `cuerpo` y no se cierra con SIGTERM, como el FFmpeg colgado. */
const TERCO = [
  'PY = getattr(sys, "_base_executable", None) or sys.executable',
  'def terco(cuerpo):',
  '    nada = "import signal, time; signal.signal(signal.SIGTERM, signal.SIG_IGN); "',
  '    return [PY, "-c", nada + cuerpo]'
]

test('uno parado se cierra a la fuerza; uno lento que avanza, por procesador o por lo que escribe, no se corta', {
  skip: !hay
}, () => {
  const r = conUnir([
    ...TERCO,
    'unir.QUIETO = 3',
    'def corre(cuerpo, salida="no-existe"):',
    '    p = subprocess.Popen(terco(cuerpo))',
    '    motivo = None',
    '    try:',
    '        with unir.vigilar([p], Path(salida)):',
    '            p.wait()',
    '    except SystemExit as e:',
    '        motivo = str(e)',
    '    p.wait()',
    '    return [p.returncode, motivo]',
    '# Gasta un tercio de un procesador y no escribe nada: un filtro que lo lee todo antes de dar algo.',
    'gasta = "f = time.time() + 7\\nwhile time.time() < f:\\n    t = time.time() + .35\\n    while time.time() < t: pass\\n    time.sleep(.65)"',
    "escribe = \"f = open('crece', 'wb', 0)\\nfor _ in range(14): f.write(b'x'); time.sleep(.5)\"",
    'lentos = [corre("\\n" + gasta), corre("\\n" + escribe, "crece")]',
    'print(json.dumps([*lentos, corre("time.sleep(600)")]), file=sys.stderr)'
  ])
  assert.equal(r.status, 0, r.stderr)
  const [gasta, escribe, parado] = JSON.parse(r.stderr.trim())
  assert.deepEqual(gasta, [0, null])
  assert.deepEqual(escribe, [0, null])
  assert.notEqual(parado[0], 0)
  assert.match(parado[1], /^FFmpeg se quedó parado/)
})

/** `Arbol` con un proceso `p` que espera al que lanzó, y `ajeno`, uno que no es suyo. `p.stdout` acaba cuando no queda
 * vivo ninguno que pueda escribir ahí: ni él ni los que lanzó. */
const ARBOL = [
  ...TERCO,
  'import arbol_procesos',
  'from arbol_procesos import Arbol',
  'def tubos(orden): return subprocess.Popen(orden, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)',
  'def gastar(s): return f"while time.process_time() < {s}: pass\\n"',
  'ajeno = tubos([PY, "-c", "import sys, time\\n" + gastar(1) + "print(1, flush=True)\\nfor x in sys.stdin: print(x.strip(), flush=True)"])',
  'def vive_ajeno():',
  '    ajeno.stdin.write("sigue\\n"); ajeno.stdin.flush()',
  '    return ajeno.stdout.readline().strip() == "sigue"',
  '# Lanza a cada uno de sus argumentos y lo espera, como `masterizar.mjs` a sus FFmpeg.',
  'padre = "import subprocess, sys\\nfor x in sys.argv[1:]: subprocess.run([sys.executable, \'-c\', x])"',
  'def lanza(*cuerpos): return tubos([PY, "-c", padre, *[terco(x)[-1] for x in cuerpos]])'
]

test('el árbol de un proceso cuenta lo que gastan los que lanzó, también si acabaron, y cierra solo a los suyos', {
  skip: !hay
}, () => {
  const r = conUnir([
    ...ARBOL,
    'gasta = "\\n" + gastar(1) + "print(\'gasto\', flush=True); input()"',
    'p = lanza(gasta, "print(\'otro\', flush=True); time.sleep(100)")',
    'arbol = Arbol(p)',
    'assert p.stdout.readline().strip() == "gasto"',
    'corriendo = arbol.cpu()',
    'p.stdin.write("\\n"); p.stdin.flush()',
    'assert p.stdout.readline().strip() == "otro"',
    'acabado = arbol.cpu()',
    'assert ajeno.stdout.readline().strip() == "1"',
    'con_ajeno = arbol.cpu()',
    'arbol.cerrar()',
    'p.stdout.read()',
    'p.wait(); arbol.soltar()',
    'print(json.dumps([corriendo, acabado, con_ajeno, p.returncode, vive_ajeno()]))',
    'ajeno.stdin.close(); ajeno.wait()'
  ])
  assert.equal(r.status, 0, r.stderr)
  const [corriendo, acabado, conAjeno, codigo, ajeno] = JSON.parse(r.stdout)
  assert.ok(corriendo >= 0.9, `solo cuenta ${corriendo} s de 1`)
  assert.ok(acabado >= corriendo, `bajó de ${corriendo} a ${acabado}`)
  assert.ok(conAjeno < acabado + 0.9, `cuenta también al ajeno: de ${acabado} a ${conAjeno}`)
  assert.notEqual(codigo, 0)
  assert.equal(ajeno, true, 'cerró a uno que no es suyo')
})

test('si el número de uno del árbol se lo queda otro proceso, ni lo cuenta ni lo toca', {
  skip: !hay || (process.platform === 'win32' && 'en Windows el objeto de trabajo guarda procesos, no números')
}, () => {
  const r = conUnir([
    ...ARBOL,
    'assert ajeno.stdout.readline().strip() == "1"',
    'p = lanza("print(\'ya\', flush=True); time.sleep(100)")',
    'assert p.stdout.readline().strip() == "ya"',
    '# La primera vez, el número de `ajeno` es el de un hijo de `p` nacido antes; luego, el suyo.',
    'de_verdad = arbol_procesos._tabla',
    'def antes():',
    '    t = de_verdad()',
    '    t[ajeno.pid] = t[ajeno.pid]._replace(padre=p.pid, nacio="antes", cpu=0.0)',
    '    return t',
    'arbol_procesos._tabla = antes',
    'arbol = Arbol(p)',
    'era = ajeno.pid in arbol.suyos',
    'arbol_procesos._tabla = de_verdad',
    'cuenta = arbol.cpu()',
    'arbol.cerrar()',
    'p.stdout.read(); p.wait()',
    'print(json.dumps([era, cuenta, vive_ajeno()]))',
    'ajeno.stdin.close(); ajeno.wait()'
  ])
  assert.equal(r.status, 0, r.stderr)
  const [era, cuenta, ajeno] = JSON.parse(r.stdout)
  assert.equal(era, true)
  assert.ok(cuenta < 0.9, `cuenta ${cuenta} s: los del ajeno`)
  assert.equal(ajeno, true, 'tocó a uno que no es suyo')
})

// El `ps` de Mac, leído con el de Linux: las mismas columnas, y la hora con «:».
test('lo que dice `ps` se lee igual que /proc', { skip: !hay || process.platform === 'win32' }, () => {
  const r = conUnir([
    'import arbol_procesos as a',
    't = a._de_ps()[os.getpid()]',
    'gastado = time.process_time()',
    'print(json.dumps([t.padre == os.getppid(), len(t.nacio.split()), t.cpu <= gastado + 1, a._segundos("1:02.50"), a._segundos("1:00:01")]))'
  ])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), [true, 5, true, 62.5, 3601])
})

/** Si ese proceso sigue corriendo. En Linux, uno cerrado cuyo padre también murió espera a que el sistema lo recoja. */
function corre(pid: number) {
  try {
    process.kill(pid, 0)
    return process.platform !== 'linux' || !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8'))
  } catch {
    return false
  }
}

/** Espera un momento a que acabe: a uno que no es hijo de Python se le manda cerrar y no se le espera. */
function acabo(pid: number) {
  for (let i = 0; i < 100 && corre(pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
  return !corre(pid)
}

/** Un proyecto en Post con un clip, un efecto y su portada: pasa por todos los pasos del export. */
function proyecto(nombre: string) {
  const dir = join(carpeta, nombre)
  mkdirSync(join(dir, 'revision'), { recursive: true })
  writeFileSync(join(dir, 'fuentes.json'), JSON.stringify([{ id: 'esc-01', ruta: join(carpeta, 'b.mp4') }]))
  const efectos = [{ id: 'e1', tipo: 'estelas', desde: 0, hasta: 0.5 }]
  writeFileSync(join(dir, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, formato: 'vertical', efectos }))
  const portada = ['-f', 'lavfi', '-i', 'color=s=90x160', '-frames:v', '1', join(dir, 'portada.png')]
  assert.equal(spawnSync('ffmpeg', ['-nostdin', '-v', 'error', ...portada]).status, 0)
  const args = ['video', '--estilo', 'prueba', '--en', dir, '--formato', 'vertical', '--resolucion', '720p', '--post']
  const mp4 = join(dir, 'out', 'video.mp4')
  return { dir, mp4, args: [...args, '--fuentes', join(dir, 'fuentes.json'), '--salida', mp4] }
}

/** El tope de miradas baja a `n` solo mientras exista `archivo`, el que deja el proceso que se prueba: en una máquina
 * lenta, lo que tarde en arrancar lo demás no se toma por uno parado. */
const solo = (archivo: string, n: number) => [
  'import threading',
  'def ajusta():',
  '    while True:',
  `        unir.QUIETO = ${n} if os.path.exists(${JSON.stringify(archivo)}) else 600`,
  '        time.sleep(.05)',
  'threading.Thread(target=ajusta, daemon=True).start()'
]

function acabaParado(r: ReturnType<typeof conUnir>, mp4: string, pids: string) {
  assert.equal(r.status, 1, `${r.stdout}\n${r.stderr}`)
  const motivos = [...r.stdout.matchAll(/^HERMIT_MOTIVO: (.+)$/gm)].map((m) => JSON.parse(m[1]))
  assert.equal(motivos.length, 1, r.stdout)
  assert.match(motivos[0], /^FFmpeg se quedó parado/)
  assert.ok(!existsSync(mp4), 'no queda un MP4 a medias')
  assert.ok(acabo(Number(readFileSync(pids, 'utf8'))), 'el parado sigue vivo')
}

/** Cada paso del export que lanza un proceso que podría quedarse parado, y cómo se reconoce al que lo es. */
const PASOS: [paso: string, cual: string][] = [
  ['el FFmpeg del audio', 'args[0] == "ffmpeg" and str(args[-1]).endswith("_crudo.wav")'],
  ['el que mide el pico del AAC', 'args[0] == "ffmpeg" and "ebur128=peak=true" in args'],
  ['el que mide los efectos', '"efectos.mjs" in str(args[1]) and args[2] == "plan"'],
  ['el que los dibuja', '"efectos.mjs" in str(args[1]) and args[2] == "pintar"'],
  ['el FFmpeg que los guarda', 'args[0] == "ffmpeg" and "rawvideo" in args and str(args[-1]).endswith(".mkv")']
]

for (const [i, [paso, cual]] of PASOS.entries())
  test(`si se queda parado ${paso}, el export acaba con su motivo y sin dejar procesos`, { skip: !hay }, () => {
    const { dir, mp4, args } = proyecto(`proyecto-${i}`)
    const pids = join(dir, 'pids')
    const r = conUnir(
      [
        ...TERCO,
        ...solo(pids, 3),
        'pids = sys.argv.pop(1)',
        'class Popen(subprocess.Popen):',
        '    def __init__(self, args, *a, **k):',
        `        parado = ${cual}`,
        '        super().__init__(terco("time.sleep(600)") if parado else args, *a, **k)',
        '        if parado:',
        '            Path(pids).write_text(str(self.pid))',
        'subprocess.Popen = Popen',
        'unir.main()'
      ],
      ...[pids, ...args]
    )
    acabaParado(r, mp4, pids)
  })

/*
 * `masterizar.mjs` y `portada.mjs` lanzan su propio FFmpeg y lo esperan sin gastar nada (#760). Aquí corren los de
 * verdad, y su primer FFmpeg es un doble: parado para siempre, o lento (gasta 9 s sin escribir nada y luego hace lo que
 * se le pidió). El doble acaba solo a los 2 minutos, por si nadie lo cierra.
 */
const CAMBIA = `
const cp = require('node:child_process')
const { basename } = require('node:path')
const de = basename(process.argv[1] ?? '')
if (process.env.PRUEBA_DE.split(',').includes(de)) {
  const normal = cp.spawnSync
  let vez = 0
  cp.spawnSync = (programa, args, opciones) => {
    const primero = programa === 'ffmpeg' && vez++ === 0
    return primero ? normal(process.execPath, [process.env.PRUEBA_DOBLE, de, ...args], opciones) : normal(programa, args, opciones)
  }
  require('node:module').syncBuiltinESMExports()
}`
const DOBLE = `
const fs = require('node:fs')
const [de, ...args] = process.argv.slice(2)
const { PRUEBA_MODO, PRUEBA_SENAL } = process.env
process.on('SIGTERM', () => {})
if (PRUEBA_MODO === 'parado') {
  setTimeout(() => process.exit(1), 120_000)
  fs.writeFileSync(PRUEBA_SENAL, String(process.pid))
} else {
  // Ya gastó algo cuando el tope baja: las miradas de antes no cuentan.
  while (process.cpuUsage().user < 5e5);
  fs.writeFileSync(PRUEBA_SENAL, '')
  const fin = Date.now() + 9000
  while (Date.now() < fin);
  fs.rmSync(PRUEBA_SENAL)
  fs.appendFileSync(PRUEBA_SENAL + '.lentos', de + ' ')
  process.exit(require('node:child_process').spawnSync('ffmpeg', args, { stdio: 'inherit' }).status ?? 1)
}`

/** El export de `p` con el primer FFmpeg de esos scripts cambiado por el doble. */
function conDoble(p: ReturnType<typeof proyecto>, de: string, modo: 'parado' | 'lento', miradas: number) {
  const cambia = join(p.dir, 'cambia.cjs')
  const doble = join(p.dir, 'doble.cjs')
  writeFileSync(cambia, CAMBIA)
  writeFileSync(doble, DOBLE)
  const senal = join(p.dir, 'senal')
  const entorno = {
    // Sin un encoder de hardware medido: con él, la portada va como un tramo y no se llama a `portada.mjs`.
    APPDATA: p.dir,
    NODE_OPTIONS: `--require ${JSON.stringify(cambia.replaceAll('\\', '/'))}`,
    ...{ PRUEBA_DE: de, PRUEBA_DOBLE: doble, PRUEBA_MODO: modo, PRUEBA_SENAL: senal }
  }
  return { senal, r: conUnirEn(entorno, [...solo(senal, miradas), 'unir.main()'], ...p.args) }
}

for (const de of ['masterizar.mjs', 'portada.mjs'])
  test(`si se queda parado el FFmpeg que lanza ${de}, el export acaba con su motivo y sin dejarlo vivo`, {
    skip: !hay
  }, () => {
    const p = proyecto(`nieto-${de}`)
    const { r, senal } = conDoble(p, de, 'parado', 3)
    acabaParado(r, p.mp4, senal)
  })

test('si el FFmpeg de masterizar.mjs o de portada.mjs es lento pero trabaja, no se corta', { skip: !hay }, () => {
  const p = proyecto('nieto-lento')
  const { r, senal } = conDoble(p, 'masterizar.mjs,portada.mjs', 'lento', 6)
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  assert.equal(readFileSync(`${senal}.lentos`, 'utf8'), 'masterizar.mjs portada.mjs ')
  assert.match(r.stdout, /^HERMIT_ETAPA: Portada\|/m)
  assert.ok(existsSync(p.mp4))
})

// Un FFmpeg que cierran desde fuera no escribe nada y, en Windows, acaba con 1: el registro decía solo eso (#736).
test('si falla el FFmpeg de un tramo, el registro dice cuál, con qué código y lo último que escribió', {
  skip: !hay
}, () => {
  const r = conUnir([
    'PY = getattr(sys, "_base_executable", None) or sys.executable',
    'normal = subprocess.Popen',
    'm = unir.unir([Path("b.mp4").resolve()], [[(0.0, 1.0)]], None, 90, 160)',
    't = unir.tramos(m)[0]',
    'entradas, grafo = unir.grafo_tramo(m, t)',
    'def falla(caso, cuerpo, el_que_monta=False):',
    '    def lanza(args, *a, **k):',
    '        es = args[0] == "ffmpeg" and ("utvideo" in args) == el_que_monta',
    '        return normal([PY, "-c", cuerpo] if es else args, *a, **k)',
    '    subprocess.Popen = lanza',
    '    print("CASO", caso, flush=True)',
    '    try:',
    '        unir.hacer_tramo(m, t, entradas, grafo, None, [], ["-c:v", "libx264"], Path("t.mp4").resolve(), Path.cwd())',
    '    except subprocess.CalledProcessError:',
    '        pass',
    '    finally:',
    '        subprocess.Popen = normal',
    'lee = "import sys; sys.stdin.buffer.read(); "',
    'falla("callado", lee + "sys.exit(1)")',
    `falla("hablador", lee + "[print('renglón', i, file=sys.stderr) for i in range(20)]; sys.exit(3)")`,
    'falla("montaje", "import sys; sys.exit(4)", True)',
    'falla("negativo", lee + "import os; os._exit(-22 if os.name == \'nt\' else 5)")'
  ])
  assert.equal(r.status, 0, r.stderr)
  const [, callado, hablador, montaje, negativo] = r.stdout.replace(/\r/g, '').split(/^CASO /m)
  assert.match(callado, /^FFmpeg falló en el tramo de los cuadros 0-30:$/m)
  assert.match(callado, /^ {2}el que monta la imagen: acabó con 0 y no escribió nada$/m)
  assert.match(callado, /^ {2}el que la codifica: acabó con 1 y no escribió nada$/m)
  assert.match(hablador, /^ {2}el que la codifica: acabó con 3\n {4}rengl.+ 12\n(.*\n){6} {4}rengl.+ 19$/m)
  assert.doesNotMatch(hablador, / 11$/m, 'solo los últimos')
  assert.match(montaje, /^ {2}el que monta la imagen: acabó con 4 y no escribió nada$/m)
  assert.match(negativo, process.platform === 'win32' ? /codifica: acabó con -22 / : /codifica: acabó con 5 /)
})
