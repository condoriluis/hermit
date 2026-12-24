import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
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
 * el archivo `espera` del proyecto) y `codigo`. Cada uno apunta en `llamadas.jsonl` lo que recibió. Al editar un MP4
 * terminado, `unir.py` deja en `--salida` su fuente con un byte de más, si acaba bien.
 */
const PROGRAMA = `import json, os, sys, time
from pathlib import Path
quien = Path(sys.argv[0]).stem
args = sys.argv[1:]
en = Path(args[args.index("--en") + 1]) if quien == "unir" else Path(args[1]) if quien == "voz_tts" else Path.cwd()
guion = json.loads((en / "guion.json").read_text(encoding="utf-8")).get(quien, {})
with open(en / "llamadas.jsonl", "a", encoding="utf-8") as f:
    f.write(json.dumps({"quien": quien, "args": args}) + "\\n")
for linea in guion.get("dice", []):
    print(linea, flush=True)
print(guion.get("error", ""), end="", file=sys.stderr, flush=True)
while guion.get("espera") and (en / "espera").exists():
    time.sleep(0.02)
codigo = guion.get("codigo", 0)
if codigo == 0 and "--salida" in args:
    fuentes = json.loads(Path(args[args.index("--fuentes") + 1]).read_text(encoding="utf-8"))
    Path(args[args.index("--salida") + 1]).write_bytes(Path(fuentes[0]["ruta"]).read_bytes() + b"x")
sys.exit(codigo)
`

type Paso = { dice?: string[]; error?: string; espera?: boolean; codigo?: number }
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
async function abrir() {
  const avisos: ServerPush[] = []
  const { api } = recortes(
    app,
    () => [{ id: 'estilo', title: 'Estilo', produce: 'video', cwd: trabajo }] as Card[],
    {} as Sessions,
    () => false,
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
  const leer = async (ruta: string, proyecto: string) =>
    (await fetch(`${base}${ruta}?proyecto=${encodeURIComponent(proyecto)}`)).json()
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
