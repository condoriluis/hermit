import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs, {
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
import { createServer } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import type { EstadoRearme } from '../shared/recortes.ts'
import type { Card, ServerPush } from '../shared/types.ts'
import { responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * El export del Editor (issue 453), en lo que no cubrían los demás tests. Los programas (`unir.py`, `final.py` y
 * `voz_tts.py`) son uno solo de mentira, que hace lo que diga `guion.json` del proyecto: qué dice, si se queda esperando,
 * con qué código acaba. Los MP4 también son de mentira: ahí solo cuentan su nombre, su fecha y sus bytes. Sin Python se
 * salta.
 */

const hay = !spawnSync(rutaPython(), ['--version']).error

/**
 * `guion.json`: por programa, `dice` (sus líneas), `error` (lo que va por stderr), `espera` (se queda hasta que se borra
 * el archivo `espera` del proyecto), `terco` (no hace caso al pedirle que pare, ni un hijo suyo, que mientras vive agranda
 * `latido`), `crlf` (sus líneas acaban como en Windows, y llegan cortadas entre `\r` y `\n`) y `codigo`. Cada uno apunta
 * en `llamadas.jsonl` lo que recibió. Al editar un MP4 terminado, `unir.py` deja en `--salida` su fuente con un byte de
 * más, si acaba bien.
 */
const PROGRAMA = `import json, os, signal, subprocess, sys, time
from pathlib import Path
quien = Path(sys.argv[0]).stem
args = sys.argv[1:]
en = Path(args[args.index("--en") + 1]) if quien == "unir" else Path(args[1]) if quien == "voz_tts" else Path.cwd()
guion = json.loads((en / "guion.json").read_text(encoding="utf-8")).get(quien, {})
with open(en / "llamadas.jsonl", "a", encoding="utf-8") as f:
    f.write(json.dumps({"quien": quien, "args": args}) + "\\n")
if guion.get("terco"):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    hijo = "import time\\nfor _ in range(3000):\\n    open('latido', 'a').write('.')\\n    time.sleep(0.02)"
    subprocess.Popen([sys.executable, "-c", hijo], cwd=en)
    while not (en / "latido").exists():
        time.sleep(0.02)
for linea in guion.get("dice", []):
    if not guion.get("crlf"):
        print(linea, flush=True)
        continue
    for trozo in (linea + "\\r", "\\n"):
        sys.stdout.buffer.write(trozo.encode())
        sys.stdout.buffer.flush()
        time.sleep(0.03)
print(guion.get("error", ""), end="", file=sys.stderr, flush=True)
while guion.get("espera") and (en / "espera").exists():
    time.sleep(0.02)
codigo = guion.get("codigo", 0)
if codigo == 0 and "--salida" in args:
    fuentes = json.loads(Path(args[args.index("--fuentes") + 1]).read_text(encoding="utf-8"))
    Path(args[args.index("--salida") + 1]).write_bytes(Path(fuentes[0]["ruta"]).read_bytes() + b"x")
sys.exit(codigo)
`

type Paso = { dice?: string[]; crlf?: boolean; error?: string; espera?: boolean; terco?: boolean; codigo?: number }
type Guion = { unir?: Paso; final?: Paso; voz_tts?: Paso }
type Estado = EstadoRearme & { log: string; proyecto: string }

let raiz = ''
let app = ''
let trabajo = ''

/** Escribe un archivo con su carpeta; lo que no es texto, como JSON. */
function escribir(dir: string, rel: string, contenido: unknown): string {
  const ruta = join(dir, rel)
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, typeof contenido === 'string' ? contenido : JSON.stringify(contenido))
  return ruta
}

/** Un proyecto nuevo de la card, con estos archivos de mentira y lo que harán los programas. */
function nuevo(nombre: string, archivos: string[], guion: Guion = {}): string {
  const dir = join(trabajo, nombre)
  for (const f of archivos) {
    escribir(dir, f, f)
    // Los MP4, de hace mucho: lo demás es más nuevo, y su export también.
    if (f.endsWith('.mp4')) utimesSync(join(dir, f), 1000, 1000)
  }
  escribir(dir, 'guion.json', guion)
  if (Object.values(guion).some((p) => p.espera)) escribir(dir, 'espera', '')
  return dir
}

before(() => {
  raiz = mkdtempSync(join(tmpdir(), 'hermit-export-'))
  app = join(raiz, 'app')
  trabajo = join(raiz, 'trabajo')
  mkdirSync(trabajo)
  for (const p of ['unir', 'final', 'voz_tts']) escribir(app, `skills/video-base/scripts/${p}.py`, PROGRAMA)
})
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

/** La API del Editor, con sus avisos. Cada llamada es otra `recortes()`, como otra copia del servidor en este proceso. */
async function abrir({ laApp = app, trabaja = false } = {}) {
  const avisos: ServerPush[] = []
  const { api } = recortes(
    laApp,
    () => [{ id: 'estilo', title: 'Estilo', produce: 'video', cwd: trabajo }] as Card[],
    {} as Sessions,
    () => trabaja,
    () => '',
    (m) => avisos.push(structuredClone(m)),
    { finalDe: () => join(app, 'skills', 'video-base', 'scripts', 'final.py') }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) res.writeHead(404).end('{}')
    } catch (e) {
      if (!res.headersSent) responderError(res, e)
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/recortes`
  const mandar = async (ruta: string, proyecto: string, mas: object = {}) => {
    const r = await fetch(`${base}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto, ...mas }) })
    return { status: r.status, data: await r.json() }
  }
  const leer = async (ruta: string, proyecto: string, mas = '') =>
    (await fetch(`${base}${ruta}?proyecto=${encodeURIComponent(proyecto)}${mas}`)).json()
  /** El estado cuando cumple `hasta`; sin decirlo, cuando acaba. */
  const estado = async (proyecto: string, hasta = (e: Estado) => e.estado !== 'corriendo'): Promise<Estado> => {
    for (let i = 0; i < 1200; i++) {
      const e = (await leer('/estado', proyecto)) as Estado
      if (hasta(e)) return e
      await new Promise((listo) => setTimeout(listo, 25))
    }
    throw new Error('No llegó a ese estado en 30 s')
  }
  const exportar = async (proyecto: string, mas: object = {}) => {
    const r = await mandar('/rearmar', proyecto, mas)
    assert.equal(r.status, 200, JSON.stringify(r.data))
    return estado(proyecto)
  }
  const cerrar = () =>
    new Promise<void>((listo) => {
      servidor.close(() => listo())
      servidor.closeAllConnections()
    })
  return { avisos, mandar, leer, estado, exportar, cerrar }
}

/* ---------- El registro que ve el Editor ---------- */

const AVISO = 'Aviso: audio no encontrado, se omite: /Users/ana/fondo.wav'
/** Lo que dice un export en una computadora lenta: cientos de líneas que solo mueven la barra. */
const AVANCE = Array.from({ length: 300 }, (_, i) => [
  `HERMIT_PROGRESO: ${Math.floor(i / 3)}|Componiendo y codificando video`,
  `HERMIT_RESTA: ${i % 50 ? 300 - i : '-'}`
]).flat()

test('un aviso del export no se pierde entre las líneas que solo mueven la barra', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const dice = ['Uniendo 1 clip', AVISO, ...AVANCE, 'HERMIT_ETAPA: Montaje|2.500', 'Listo.']
    const dir = nuevo('aviso', ['clips/esc-01.mp4'], { unir: { dice } })
    const fin = await e.exportar(dir)
    const lineas = fin.log.trimEnd().split('\n')
    assert.deepEqual(lineas.slice(1), ['Uniendo 1 clip', AVISO, 'HERMIT_ETAPA: Montaje|2.500', 'Listo.'])
    assert.match(lineas[0], /^unir\.py aviso --estilo estilo /)
    // El archivo sigue entero, y la barra se movió con esas líneas.
    const enDisco = readFileSync(join(dir, 'revision', 'rearmar.log'), 'utf8').split(/\r?\n/)
    assert.deepEqual(enDisco.slice(1, -1), dice)
    const vistos = e.avisos.flatMap((a) => (a.type === 'recortes' && a.estado ? [a.estado as EstadoRearme] : []))
    assert.ok(vistos.some((v) => v.progreso === 99 && v.etapa === 'Componiendo y codificando video'))
    assert.ok(vistos.some((v) => v.restan === 299))
  } finally {
    await e.cerrar()
  }
})

test('tampoco lo tapan otras líneas: salen las 40 últimas y, delante, los avisos de antes', {
  skip: !hay
}, async () => {
  const e = await abrir()
  try {
    const otras = Array.from({ length: 60 }, (_, i) => `Tramo ${i + 1} de 60: se hace`)
    const dir = nuevo('avisos', ['out/estilo-final.mp4', 'src/a.json'], {
      // `final.py` dice su avance con otra forma, la de `render.cjs`.
      final: { dice: ['  aviso: no salió el logo', ...AVANCE.map((_, i) => `${i % 101} % (faltan 1 min)`)] },
      unir: { dice: [AVISO, ...otras] }
    })
    // La última de las 40 es la vacía de después del último salto.
    assert.deepEqual((await e.exportar(dir)).log.split('\n'), [
      '  aviso: no salió el logo',
      AVISO,
      ...otras.slice(-39),
      ''
    ])
    // El avance de `final.py` tampoco sale cuando cabría en esas 40.
    const corto = nuevo('avance-final', ['out/estilo-final.mp4', 'src/a.json'], {
      final: { dice: ['50 % (faltan 1 min)', 'Ya casi: 90 %', '100 %'] }
    })
    assert.match((await e.exportar(corto)).log, /^Ya casi: 90 %\nunir\.py .*\n$/)
  } finally {
    await e.cerrar()
  }
})

test('si el registro no se puede escribir, el aviso tampoco se pierde', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const dir = nuevo('sin-registro', ['clips/esc-01.mp4'], { unir: { dice: [AVISO, ...AVANCE, 'Listo.'] } })
    // En su lugar hay una carpeta.
    mkdirSync(join(dir, 'revision', 'rearmar.log'), { recursive: true })
    const { log } = await e.exportar(dir)
    assert.match(log, /^Aviso: audio no encontrado.*\nListo\.\nNo se pudo escribir el registro del export: /m)
    assert.doesNotMatch(log, /HERMIT_(PROGRESO|RESTA)/)
  } finally {
    await e.cerrar()
  }
})

test('las líneas de Windows (`\\r\\n`) salen sin su `\\r`, aunque lleguen cortadas ahí; el archivo no cambia', {
  skip: !hay
}, async () => {
  const e = await abrir()
  try {
    const dice = ['Uniendo 1 clip', AVISO, 'HERMIT_PROGRESO: 40|Uniendo', 'HERMIT_RESTA: 9', 'Listo.']
    const unir = { dice, crlf: true }
    const dir = nuevo('windows', ['clips/esc-01.mp4'], { unir })
    const visto = `Uniendo 1 clip\n${AVISO}\nListo.\n`
    assert.equal((await e.exportar(dir)).log.replace(/^unir\.py .*\n/, ''), visto)
    const enDisco = readFileSync(join(dir, 'revision', 'rearmar.log'), 'utf8')
    assert.ok(enDisco.endsWith(dice.map((l) => `${l}\r\n`).join('')))
    // Lo mismo con la copia en memoria, cuando el archivo no se puede escribir.
    const sin = nuevo('windows-sin-registro', ['clips/esc-01.mp4'], { unir })
    mkdirSync(join(sin, 'revision', 'rearmar.log'), { recursive: true })
    const { log } = await e.exportar(sin)
    assert.ok(log.includes(`\n${visto}No se pudo escribir el registro`), JSON.stringify(log))
  } finally {
    await e.cerrar()
  }
})

/* ---------- Uno a la vez ---------- */

const leerJson = (dir: string, rel: string) => JSON.parse(readFileSync(join(dir, rel), 'utf8'))
/** Lo que recibió cada programa, en orden. */
const llamadas = (dir: string): { quien: string; args: string[] }[] =>
  existsSync(join(dir, 'llamadas.jsonl'))
    ? readFileSync(join(dir, 'llamadas.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
    : []
const quienes = (dir: string) => llamadas(dir).map((l) => l.quien)
/** Deja seguir a los programas que esperan. */
const seguir = (dir: string) => rmSync(join(dir, 'espera'), { force: true })
const espera = (ms: number) => new Promise((listo) => setTimeout(listo, ms))
async function hasta(cumple: () => boolean) {
  for (let i = 0; i < 1200 && !cumple(); i++) await espera(25)
  assert.ok(cumple(), 'no llegó en 30 s')
}
const con = (codigo: number, error: string, clave?: string, ...datos: unknown[]) => ({
  status: codigo,
  data: { error, ...(clave ? { clave: `exportar.${clave}` } : {}), ...(datos.length ? { datos } : {}) }
})
const YA = con(409, 'Ya se está exportando este video.', 'yaSeExporta')
const NADA = con(409, 'No se está exportando este video.', 'noSeExporta')

test('dos «Exportar» a la vez lanzan uno solo, también desde otra `recortes()` del mismo proceso', {
  skip: !hay
}, async () => {
  const [e, otra] = [await abrir(), await abrir()]
  try {
    const dir = nuevo('dos', ['clips/esc-01.mp4'], { unir: { espera: true } })
    const juntos = await Promise.all([1, 2, 3].map(() => e.mandar('/rearmar', dir)))
    assert.deepEqual(juntos.map((r) => r.status).sort(), [200, 409, 409])
    assert.deepEqual(
      juntos.find((r) => r.status === 409),
      YA
    )
    assert.deepEqual(await e.mandar('/rearmar', dir), YA)
    assert.deepEqual(await otra.mandar('/rearmar', dir), YA)
    assert.equal((await e.mandar('/acciones', dir, { accion: { tipo: 'render' } })).status, 409)
    // El de otro proyecto no espera a este.
    const aparte = nuevo('aparte', ['clips/esc-01.mp4'])
    assert.equal((await e.exportar(aparte)).estado, 'listo')
    // Desde la otra se ve en curso, no a medias.
    assert.equal((await otra.leer('/estado', dir)).estado, 'corriendo')
    seguir(dir)
    assert.equal((await e.estado(dir)).estado, 'listo')
    assert.deepEqual(quienes(dir), ['unir'])
    assert.equal((await e.exportar(dir)).estado, 'listo', 'al acabar, otro sí')
  } finally {
    await e.cerrar()
    await otra.cerrar()
  }
})

/** Lo que necesita una línea de voz: el elenco y las de su escena. */
function conVoz(nombre: string, guion: Guion): string {
  const dir = nuevo(nombre, ['clips/esc-01.mp4'], guion)
  escribir(dir, 'voces/personajes.json', { Ana: 'voz-a' })
  escribir(dir, 'voces/esc-01.json', [{ quien: 'Ana', texto: 'Hola.' }])
  return dir
}
const LINEA = { clip: 'esc-01', indice: 0 }

test('mientras se regenera una línea de voz no se exporta, y al revés tampoco', { skip: !hay }, async () => {
  const [e, otra] = [await abrir(), await abrir()]
  try {
    const dir = conVoz('voz', { voz_tts: { espera: true, dice: ['HERMIT_PROGRESO: 70|Armando la voz'] } })
    const enCurso = e.mandar('/voz/regenerar', dir, LINEA)
    let va: unknown
    for (let i = 0; i < 1200 && (va as { progreso?: number } | null)?.progreso !== 70; i++) {
      await espera(25)
      va = (await e.leer('/voz/estado', dir)).regenerando
    }
    assert.deepEqual(va, { ...LINEA, progreso: 70, etapa: 'Armando la voz' })
    const ocupado = con(409, 'Se está regenerando una línea de voz: exporta cuando termine.', 'regenerandoVoz')
    assert.deepEqual(await e.mandar('/rearmar', dir), ocupado)
    const accion = await e.mandar('/acciones', dir, { accion: { tipo: 'render' } })
    assert.deepEqual([accion.status, accion.data.error], [409, ocupado.data.error])
    assert.deepEqual(
      await e.mandar('/voz/regenerar', dir, LINEA),
      con(409, 'Ya se está regenerando una línea de este video.', 'yaSeRegenera')
    )
    // La línea en curso es de cada `recortes()`; el export, de todo el proceso.
    assert.equal((await otra.leer('/voz/estado', dir)).regenerando, null)
    assert.ok(!existsSync(join(dir, 'revision', 'rearmar.json')), 'lo que se niega no deja nada')
    seguir(dir)
    assert.deepEqual(await enCurso, { status: 200, data: { ok: true } })
    assert.equal((await e.leer('/voz/estado', dir)).regenerando, null)
    assert.deepEqual(e.avisos.at(-1), { type: 'recortes', proyecto: dir, evento: 'timeline' })
    assert.deepEqual(llamadas(dir), [{ quien: 'voz_tts', args: ['linea', dir, 'esc-01', '0'] }])

    escribir(dir, 'guion.json', { unir: { espera: true } })
    escribir(dir, 'espera', '')
    assert.equal((await e.mandar('/rearmar', dir)).status, 200)
    const exportando = con(409, 'Se está exportando el video: regenera la línea cuando termine.', 'vozMientrasExporta')
    for (const x of [e, otra]) assert.deepEqual(await x.mandar('/voz/regenerar', dir, LINEA), exportando)
    seguir(dir)
    assert.equal((await e.estado(dir)).estado, 'listo')
    assert.equal((await e.mandar('/voz/regenerar', dir, LINEA)).status, 200)
    assert.deepEqual(quienes(dir), ['voz_tts', 'unir', 'voz_tts'])
  } finally {
    await e.cerrar()
    await otra.cerrar()
  }
})

test('abrir el proyecto mientras se exporta no borra las copias de audio que ya nadie usa; después, sí', {
  skip: !hay
}, async () => {
  const [e, otra] = [await abrir(), await abrir()]
  try {
    const copia = `audio/medio-${'a'.repeat(16)}.wav`
    const dir = nuevo('abrir', ['clips/esc-01.mp4', copia], { unir: { espera: true } })
    assert.equal((await e.mandar('/rearmar', dir)).status, 200)
    const abre = async (x: typeof e) => {
      await x.leer('', dir, '&abrir=1')
      return existsSync(join(dir, copia))
    }
    assert.deepEqual([await abre(e), await abre(otra)], [true, true])
    seguir(dir)
    await e.estado(dir)
    assert.equal(await abre(e), false)
  } finally {
    await e.cerrar()
    await otra.cerrar()
  }
})

test('una línea que no sale dice por qué y deja exportar', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const dir = conVoz('voz-mal', {
      voz_tts: { dice: ['HERMIT_PROGRESO: 10|Generando la línea'], error: 'Sin cuota de voz.', codigo: 2 }
    })
    assert.deepEqual(await e.mandar('/voz/regenerar', dir, LINEA), con(500, 'Sin cuota de voz.'))
    escribir(dir, 'guion.json', { voz_tts: { dice: ['HERMIT_PROGRESO: 10|Generando la línea'], codigo: 2 } })
    assert.deepEqual(
      await e.mandar('/voz/regenerar', dir, LINEA),
      con(500, 'No pude regenerar la línea (código 2).', 'lineaNoSale', 2)
    )
    assert.equal((await e.leer('/voz/estado', dir)).regenerando, null)
    assert.equal((await e.exportar(dir)).estado, 'listo')
    // Lo que se pide mal no lanza nada.
    const hechas = llamadas(dir).length
    for (const [pedido, no] of [
      [{ clip: 'esc-02', indice: 0 }, con(404, 'La escena «esc-02» no tiene voz generada.', 'escenaSinVoz', 'esc-02')],
      [{ clip: 7, indice: 0 }, con(404, 'La escena «» no tiene voz generada.', 'escenaSinVoz', '')],
      [{ clip: 'esc-01', indice: 1 }, con(400, '«esc-01» no tiene la línea 1.', 'sinEsaLinea', 'esc-01', '1')],
      [{ clip: 'esc-01', indice: '0' }, con(400, '«esc-01» no tiene la línea 0.', 'sinEsaLinea', 'esc-01', '0')]
    ] as const)
      assert.deepEqual(await e.mandar('/voz/regenerar', dir, pedido), no)
    assert.equal(llamadas(dir).length, hechas)
  } finally {
    await e.cerrar()
  }
})

test('con un agente en la carpeta, o sin sus programas, no se exporta ni se regenera', { skip: !hay }, async () => {
  const sinSkills = join(raiz, 'app-vacia')
  mkdirSync(sinSkills)
  const [ocupado, vacia] = [await abrir({ trabaja: true }), await abrir({ laApp: sinSkills })]
  try {
    const dir = conVoz('nadie', {})
    const agente = con(409, 'Un agente trabaja en su carpeta. Espera a que termine.', 'agenteEnSuCarpeta')
    assert.deepEqual(await ocupado.mandar('/rearmar', dir), agente)
    assert.deepEqual(await ocupado.mandar('/voz/regenerar', dir, LINEA), agente)
    assert.deepEqual(await vacia.mandar('/rearmar', dir), con(500, 'No encuentro unir.py en las skills.', 'sinUnir'))
    const sinVoz = con(500, 'No encuentro voz_tts.py en las skills.', 'sinVozTts')
    assert.deepEqual(await vacia.mandar('/voz/regenerar', dir, LINEA), sinVoz)
    // Queda la copia, pero ya no el MP4 que sale de ella.
    const sinVideo = nuevo('sin-video', ['revision/maestro-01.mp4'])
    const fuentes = [{ nombre: 'video-01', origen: 'out/a.mp4', maestro: 'revision/maestro-01.mp4' }]
    escribir(sinVideo, 'revision/maestro.json', { modo: 'post', salida: 'out/a.mp4', fuentes })
    const sinClips = con(404, 'Ese proyecto no tiene clips o video para exportar.', 'nadaQueExportar')
    assert.deepEqual(await vacia.mandar('/rearmar', sinVideo), sinClips)
    assert.ok(!existsSync(join(dir, 'revision')))
    assert.deepEqual(llamadas(dir), [])
  } finally {
    await ocupado.cerrar()
    await vacia.cerrar()
  }
})

/* ---------- Cancelar, fallar y quedarse a medias ---------- */

const TERMINADO = 'out/estilo-final.mp4'
/** Lo de `revision/` que queda de un export de antes. */
const RESTOS = ['revision/crudo.mkv', 'revision/maestro-02.mp4']
const deRevision = (dir: string) => readdirSync(join(dir, 'revision')).filter((f) => /^(crudo|maestro)/.test(f))

test('cancelar para también lo que no hace caso, una sola vez, y deja todo como estaba', { skip: !hay }, async () => {
  const [e, otra] = [await abrir(), await abrir()]
  try {
    const dir = nuevo('cancelar', [TERMINADO, ...RESTOS], { unir: { terco: true, espera: true, dice: ['En ello.'] } })
    assert.deepEqual(await e.mandar('/cancelar', dir), NADA)
    assert.equal((await e.mandar('/rearmar', dir)).status, 200)
    await hasta(() => existsSync(join(dir, 'latido')))
    // Desde otra `recortes()` también, y repetirlo no es un error.
    for (const x of [otra, e]) assert.deepEqual(await x.mandar('/cancelar', dir), { status: 200, data: { ok: true } })
    assert.equal((await e.leer('/estado', dir)).estado, 'corriendo', 'hasta que no queda nada vivo')
    const fin = await e.estado(dir)
    assert.deepEqual([fin.estado, fin.cancelado, fin.etapa], ['interrumpido', true, 'Cancelado'])
    const latidos = statSync(join(dir, 'latido')).size
    await espera(300)
    assert.equal(statSync(join(dir, 'latido')).size, latidos, 'su hijo también paró')
    assert.equal(readFileSync(join(dir, TERMINADO), 'utf8'), TERMINADO)
    assert.deepEqual(deRevision(dir), ['crudo.mkv', 'maestro-01.mp4', 'maestro-02.mp4', 'maestro.json'])
    assert.equal(leerJson(dir, 'revision/maestro.json').exportadoMtime, undefined)
    assert.ok(!e.avisos.some((a) => a.type === 'recortes' && a.evento === 'timeline'))
    assert.deepEqual(await e.mandar('/cancelar', dir), NADA)
    escribir(dir, 'guion.json', {})
    const otro = await e.exportar(dir)
    assert.deepEqual([otro.estado, otro.cancelado], ['listo', undefined])
  } finally {
    await e.cerrar()
    await otra.cerrar()
  }
})

test('cancelar mientras el estilo rehace su video no llega a `unir.py`', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const dir = nuevo('cancelar-final', [TERMINADO, 'src/a.json'], { final: { dice: ['50 %'], espera: true } })
    assert.equal((await e.mandar('/rearmar', dir)).status, 200)
    await e.estado(dir, (x) => x.progreso === 33)
    assert.equal((await e.mandar('/cancelar', dir)).status, 200)
    assert.equal((await e.estado(dir)).estado, 'interrumpido')
    assert.deepEqual(quienes(dir), ['final'])
    assert.ok(!existsSync(join(dir, 'revision', 'maestro.json')))
  } finally {
    await e.cerrar()
  }
})

test('cancelar mientras se copia el video no lanza nada', { skip: !hay }, async () => {
  const e = await abrir()
  const { copyFile } = fs.promises
  let copiando = false
  let soltar = () => {}
  const suelto = new Promise<void>((listo) => {
    soltar = listo
  })
  fs.promises.copyFile = async (...a) => {
    copiando = true
    await suelto
    return copyFile(...a)
  }
  syncBuiltinESMExports()
  try {
    const dir = nuevo('cancelar-copia', [TERMINADO])
    const pedido = e.mandar('/rearmar', dir)
    await hasta(() => copiando)
    // Ya está marcado, aunque no haya contestado: ni otro export ni la voz entran.
    assert.deepEqual(await e.mandar('/rearmar', dir), YA)
    assert.equal((await e.leer('/estado', dir)).etapa, 'Preparando exportación')
    assert.equal((await e.mandar('/cancelar', dir)).status, 200)
    soltar()
    assert.equal((await pedido).status, 200)
    assert.equal((await e.estado(dir)).estado, 'interrumpido')
    assert.deepEqual(llamadas(dir), [])
  } finally {
    soltar()
    fs.promises.copyFile = copyFile
    syncBuiltinESMExports()
    await e.cerrar()
  }
})

test('un export que falla dice su código y su motivo, no toca nada y deja hacer otro', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const dice = ['HERMIT_PROGRESO: 40|Uniendo clips', 'HERMIT_MOTIVO: "No suena nada."']
    const dir = nuevo('falla', [TERMINADO, ...RESTOS], { unir: { dice, error: 'Traceback: …', codigo: 3 } })
    const fin = await e.exportar(dir)
    const { inicio, fin: acabo, log, proyecto, ...como } = fin
    assert.ok(Number(acabo) >= Number(inicio))
    assert.equal(proyecto, dir)
    // En cualquier sitio: stdout y stderr son dos tubos, y a veces este llega antes que el motivo.
    assert.match(log, /Traceback: …/)
    const esperado = {
      estado: 'error',
      progreso: 40,
      etapa: 'Uniendo clips',
      etapas: [],
      codigo: 3,
      motivo: 'No suena nada.'
    }
    assert.deepEqual(como, esperado)
    assert.deepEqual(leerJson(dir, 'revision/rearmar.json'), { inicio, fin: acabo, ...esperado })
    assert.equal(readFileSync(join(dir, TERMINADO), 'utf8'), TERMINADO)
    assert.deepEqual(deRevision(dir), ['crudo.mkv', 'maestro-01.mp4', 'maestro-02.mp4', 'maestro.json'])
    assert.equal(leerJson(dir, 'revision/maestro.json').exportadoMtime, undefined)
    assert.ok(!e.avisos.some((a) => a.type === 'recortes' && a.evento === 'timeline'))
    // Si el que falla es el del estilo, `unir.py` no corre.
    escribir(dir, 'src/a.json', '{}')
    escribir(dir, 'guion.json', { final: { codigo: 4 } })
    assert.equal((await e.exportar(dir)).codigo, 4)
    assert.deepEqual(quienes(dir), ['unir', 'final'])
    escribir(dir, 'guion.json', {})
    const bien = await e.exportar(dir)
    assert.deepEqual([bien.estado, bien.motivo, bien.codigo], ['listo', undefined, 0])
    assert.deepEqual(e.avisos.at(-1), { type: 'recortes', proyecto: dir, evento: 'timeline' })
  } finally {
    await e.cerrar()
  }
})

test('un export que Hermit dejó a medias al cerrarse sale «interrumpido», y se puede hacer otro', {
  skip: !hay
}, async () => {
  const e = await abrir()
  try {
    const dir = nuevo('a-medias', ['clips/esc-01.mp4'])
    assert.equal((await e.leer('/estado', dir)).estado, 'listo', 'sin ninguno todavía')
    const guardado = { estado: 'corriendo', inicio: 1, progreso: 40, etapa: 'Uniendo clips' }
    escribir(dir, 'revision/rearmar.json', guardado)
    escribir(dir, 'revision/rearmar.log', `${AVISO}\nHERMIT_PROGRESO: 40|Uniendo clips\nSe quedó aquí`)
    assert.deepEqual(await e.leer('/estado', dir), {
      ...guardado,
      estado: 'interrumpido',
      proyecto: dir,
      log: `${AVISO}\nSe quedó aquí`
    })
    assert.equal((await e.leer('/timeline', dir)).estado.estado, 'interrumpido')
    // Al abrir va como está guardado: el Editor pregunta después cómo va.
    assert.deepEqual((await e.leer('', dir)).estado, guardado)
    assert.deepEqual(leerJson(dir, 'revision/rearmar.json'), guardado, 'mirarlo no lo cambia')
    assert.deepEqual(await e.mandar('/cancelar', dir), NADA)
    assert.equal((await e.exportar(dir)).estado, 'listo')
  } finally {
    await e.cerrar()
  }
})

/* ---------- Al salir bien ---------- */

test('la fecha del MP4 se anota antes de quitar los restos, y su contenido después', { skip: !hay }, async () => {
  const e = await abrir()
  const pasos: string[] = []
  const { renameSync, rmSync: quitar } = fs
  fs.renameSync = (de, a) => {
    if (String(a).endsWith('maestro.json')) {
      const m = JSON.parse(readFileSync(de, 'utf8'))
      pasos.push(`maestro ${m.exportadoMtime ? 'con fecha' : 'sin fecha'} ${m.exportado ? 'y contenido' : ''}`.trim())
    }
    renameSync(de, a)
  }
  fs.rmSync = (ruta, op) => {
    if (String(ruta).startsWith(raiz) && !String(ruta).endsWith('.tmp')) pasos.push(`quita ${basename(String(ruta))}`)
    quitar(ruta, op)
  }
  syncBuiltinESMExports()
  try {
    const dir = nuevo('orden', [TERMINADO, 'revision/crudo.mkv'])
    assert.equal((await e.exportar(dir)).estado, 'listo')
    assert.deepEqual(pasos, [
      'maestro sin fecha',
      'maestro con fecha',
      'quita crudo.mkv',
      'maestro con fecha y contenido'
    ])
    const { mtimeMs, size } = statSync(join(dir, TERMINADO))
    const m = leerJson(dir, 'revision/maestro.json')
    assert.deepEqual([m.exportadoMtime, m.exportado.bytes], [mtimeMs, size])
  } finally {
    Object.assign(fs, { renameSync, rmSync: quitar })
    syncBuiltinESMExports()
    await e.cerrar()
  }
})

test('la barra solo sube: hasta 65 con el video del estilo, y de ahí a 99 con `unir.py`', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const dir = nuevo('barra', [TERMINADO, 'public/a.json'], {
      final: { dice: ['50 % (faltan 1 min)', '20 %', 'Ya casi: 90 %', '100 %'] },
      unir: {
        dice: ['0|Leyendo', '50|Uniendo', '30|Uniendo', '100|Guardando']
          .map((x) => `HERMIT_PROGRESO: ${x}`)
          .toSpliced(2, 0, 'HERMIT_RESTA: 12', 'HERMIT_ETAPA: Montaje|2.5')
          .concat('HERMIT_RESTA: -')
      }
    })
    await e.exportar(dir)
    const vistos = e.avisos.flatMap((a) => (a.type === 'recortes' && a.estado ? [a.estado as EstadoRearme] : []))
    assert.deepEqual(
      vistos.map((v) => [v.estado, v.progreso, v.etapa, v.restan ?? null, v.etapas?.length]),
      [
        ['corriendo', 1, 'Renderizando video', null, 0],
        ['corriendo', 33, 'Iniciando', null, 0],
        ['corriendo', 33, 'Iniciando', null, 0],
        ['corriendo', 65, 'Iniciando', null, 0],
        ['corriendo', 66, 'Armando el video', null, 0],
        ['corriendo', 65, 'Leyendo', null, 0],
        ['corriendo', 83, 'Uniendo', null, 0],
        ['corriendo', 83, 'Uniendo', 12, 0],
        ['corriendo', 83, 'Uniendo', 12, 1],
        ['corriendo', 83, 'Uniendo', 12, 1],
        ['corriendo', 99, 'Guardando', 12, 1],
        ['corriendo', 99, 'Guardando', null, 1],
        ['listo', 100, 'Completado', null, 1]
      ]
    )
  } finally {
    await e.cerrar()
  }
})

test('las escenas distintas del guion se dicen solo si sale bien', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const distinta = { clip: 'esc-01', guion: 'Hola.', oido: 'Ola.' }
    const dice = [`HERMIT_GUION: ${JSON.stringify(distinta)}`]
    const dir = nuevo('distintas', ['clips/esc-01.mp4'], { unir: { dice, codigo: 1 } })
    assert.equal((await e.exportar(dir)).escenas, undefined)
    escribir(dir, 'guion.json', { unir: { dice } })
    assert.deepEqual((await e.exportar(dir)).escenas, [distinta])
    escribir(dir, 'guion.json', {})
    assert.equal((await e.exportar(dir)).escenas, undefined, 'no son las del export de antes')
  } finally {
    await e.cerrar()
  }
})

/* ---------- Lo que se le pide a `unir.py` ---------- */

test('el nombre, el formato y la calidad: lo pedido, lo guardado o lo del video', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const args = async (dir: string, mas: object = {}) => {
      assert.equal((await e.exportar(dir, mas)).estado, 'listo')
      return llamadas(dir).at(-1)?.args ?? []
    }
    // Sin MP4 en `out/`, el nombre es el de la carpeta y sale vertical.
    const dir = nuevo('mi-novela', ['clips/esc-01.mp4'])
    const en = ['--en', dir, '--formato']
    assert.deepEqual(await args(dir), ['mi-novela', '--estilo', 'estilo', ...en, 'vertical'])
    // Lo guardado, y por encima lo que se pide al exportar, que va entero.
    const exportar = { resolucion: '720p', fps: 24, bitrate: 'alta', codec: 'hevc', audioBitrate: '320k' }
    escribir(dir, 'recortes.json', { version: 2, clips: {}, formato: 'cuadrado', exportar })
    const calidad = ['--resolucion', '720p', '--fps', '24', '--bitrate', 'alta', '--codec', 'hevc']
    assert.deepEqual((await args(dir)).slice(6), ['cuadrado', ...calidad, '--audiobitrate', '320k'])
    const pedido = { formato: 'horizontal', exportar: { fps: 60 } }
    assert.deepEqual((await args(dir, pedido)).slice(6), ['horizontal', '--fps', '60'])
    // El MP4 más nuevo de `out/` que lleva el nombre del estilo; los de otro nombre no cuentan.
    for (const [f, t] of [
      ['estilo-viejo', 1000],
      ['estilo-bueno', 2000],
      ['otro', 3000]
    ] as const)
      utimesSync(escribir(dir, `out/${f}.mp4`, f), t, t)
    assert.equal((await args(dir))[0], 'bueno')

    // Un MP4 terminado: de `--post`, con su fuente y su salida, que es él.
    const post = nuevo('terminado', [TERMINADO])
    const fuentes = join(post, 'revision', 'post-fuentes.json')
    assert.deepEqual(await args(post, { soloAudio: 'wav' }), [
      ...['final', '--estilo', 'estilo', '--en', post, '--formato', 'horizontal', '--solo-audio', 'wav'],
      ...['--post', '--fuentes', fuentes, '--salida', join(post, TERMINADO)]
    ])
    const [suya, ...mas] = JSON.parse(readFileSync(fuentes, 'utf8'))
    assert.deepEqual([suya.id, suya.ruta, mas], ['video-01', join(post, 'revision', 'maestro-01.mp4'), []])
    // Con una copia limpia, sin los textos, `unir.py` los pone.
    const maestro = leerJson(post, 'revision/maestro.json')
    escribir(post, 'revision/maestro.json', { ...maestro, limpia: true })
    assert.equal((await args(post)).at(-1), '--con-subtitulos')
    assert.equal(leerJson(post, 'revision/maestro.json').limpia, true)
  } finally {
    await e.cerrar()
  }
})

test('el video del estilo se rehace solo si `src/` o `public/` son más nuevos que su MP4', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const corren = async (dir: string) => {
      const antes = llamadas(dir).length
      await e.exportar(dir)
      return quienes(dir).slice(antes)
    }
    const dir = nuevo('viejo', [TERMINADO, 'src/hondo/a.json', 'public/node_modules/x.js', 'otra/b.json'])
    // Una dependencia o algo de otra carpeta no cuentan, y un archivo de antes tampoco.
    utimesSync(join(dir, 'src/hondo/a.json'), 500, 500)
    assert.deepEqual(await corren(dir), ['unir'])
    // Un borrador más nuevo no es el video: no dice que esté al día.
    const enSuFecha = (rel: string, t: number) => utimesSync(join(dir, rel), t, t)
    const mio = statSync(join(dir, TERMINADO)).mtimeMs / 1000
    for (const f of ['_a', 'borrador-a', 'render-a']) {
      escribir(dir, `out/${f}.mp4`, f)
      enSuFecha(`out/${f}.mp4`, mio + 500)
    }
    enSuFecha('src/hondo/a.json', mio + 100)
    assert.deepEqual(await corren(dir), ['final', 'unir'])
    // Con escenas en `clips/`, el video no sale del estilo.
    assert.deepEqual(await corren(nuevo('escenas', ['clips/esc-01.mp4', 'src/a.json'])), ['unir'])
  } finally {
    await e.cerrar()
  }
})

test('un video de varios sale solo, con su portada y su fecha; si ya no hay portada, sin ella', {
  skip: !hay
}, async () => {
  const e = await abrir()
  try {
    const dir = nuevo('varios', ['out/uno.mp4', 'out/dos.mp4', 'src/a.json', 'portada/uno.png'])
    utimesSync(join(dir, 'portada', 'uno.png'), 5000, 5000)
    const suya = join(dir, 'editor', 'uno')
    escribir(suya, 'guion.json', {})
    const uno = async () => {
      assert.equal((await e.mandar('/rearmar', dir, { video: 'uno' })).status, 200)
      await hasta(() => existsSync(join(suya, 'revision', 'rearmar.json')))
      assert.equal((await e.estado(suya)).estado, 'listo')
    }
    await uno()
    // El `final.py` del estilo haría los dos: no corre, aunque `src/` sea más nuevo.
    assert.deepEqual(quienes(suya), ['unir'])
    assert.deepEqual(llamadas(suya)[0].args.slice(-1), [join(dir, 'out', 'uno.mp4')])
    const copia = join(suya, 'portada', 'uno.png')
    assert.equal(readFileSync(copia, 'utf8'), 'portada/uno.png')
    assert.equal(statSync(copia).mtimeMs, 5_000_000)
    assert.equal(readFileSync(join(dir, 'out', 'dos.mp4'), 'utf8'), 'out/dos.mp4')
    rmSync(join(dir, 'portada'), { recursive: true })
    await uno()
    assert.ok(!existsSync(join(suya, 'portada')))
  } finally {
    await e.cerrar()
  }
})
