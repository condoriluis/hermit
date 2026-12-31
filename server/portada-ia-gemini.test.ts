/**
 * La portada con IA con Gemini (`portada_ia.py` de video-base): pide lo mismo que `generar_imagen` con
 * `motor: "gemini"`, a la misma ruta de Hermit. El servicio es de mentira (un servidor de esta prueba) y FFmpeg y Codex
 * no están en el PATH del script: un FFmpeg falso deja el archivo, y nada sale a la red.
 */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

const SKILLS = join(import.meta.dirname, '..', 'skills')
const SCRIPT = join(SKILLS, 'video-base', 'scripts', 'portada_ia.py')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-portada-gemini-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

// FFmpeg de mentira (deja el archivo) y ningún otro programa.
const FALSOS = `
import subprocess
from pathlib import Path

def corre(cmd, **k):
    if cmd[0] != "ffmpeg":
        raise RuntimeError(f"no se esperaba {cmd}")
    Path(cmd[-1]).write_bytes(b"imagen")
    return subprocess.CompletedProcess(cmd, 0, "", "")

subprocess.run = corre
`
const falsos = join(raiz, 'falsos')
mkdirSync(falsos)
writeFileSync(join(falsos, 'sitecustomize.py'), FALSOS)
const PYTHON = spawnSync(pythonDelSistema(), ['-c', 'import sys; print(sys.executable)'], {
  encoding: 'utf8'
}).stdout.trim()

type Pedido = { ruta: string; cuerpo?: Record<string, unknown> }
type Contesta = (p: Pedido) => [number, object]
let hechos = 0

/** Corre `portada_ia.py <con>` contra un Hermit que contesta eso: lo que dice, su estado y lo que pidió. */
async function portada(contesta: Contesta, { con = 'gemini', args = [] as string[], carpeta = '' } = {}) {
  carpeta ||= join(raiz, `proyecto-${hechos++}`)
  const r = await corre(contesta, carpeta, [SCRIPT, con, 'ia.png', '--titulo', 'Tu café', '--que', 'Una taza', ...args])
  return { ...r, estado: JSON.parse(readFileSync(join(carpeta, 'ia.png.json'), 'utf8')) }
}

/** Python con esos argumentos en `carpeta`, y Hermit de mentira. */
async function corre(contesta: Contesta, carpeta: string, args: string[]) {
  mkdirSync(carpeta, { recursive: true })
  const pedidos: Pedido[] = []
  const servidor = createServer((req, res) => {
    let texto = ''
    req.on('data', (t) => (texto += t))
    req.on('end', () => {
      const p: Pedido = { ruta: req.url!, ...(texto && { cuerpo: JSON.parse(texto) }) }
      pedidos.push(p)
      const [estado, dato] = contesta(p)
      if (estado === 200 && (dato as { estado?: string }).estado === 'lista')
        writeFileSync(String(pedidos.findLast((x) => x.cuerpo)!.cuerpo!.salida), 'imagen')
      res.writeHead(estado, { 'content-type': 'application/json' }).end(JSON.stringify(dato))
    })
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(python.*|.*_proxy)$/i.test(k)))
  const p = spawn(PYTHON, ['-B', '-X', 'utf8', ...args], {
    cwd: carpeta,
    env: { ...env, HERMIT_URL: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`, PYTHONPATH: falsos }
  })
  let dice = ''
  for (const s of [p.stdout, p.stderr]) s.on('data', (t) => (dice += t))
  const codigo = await new Promise((ok) => p.on('close', ok))
  await new Promise((ok) => servidor.close(ok))
  return { codigo, dice: dice.replaceAll('\r\n', '\n').trim(), pedidos, carpeta }
}

const CUENTA = { cuentas: [{ correo: 'a@b.c' }], derechos: true }
/** Contesta que hay cuenta y, al pedirla, esto. */
const conCuenta =
  (...pasos: [number, object][]): Contesta =>
  ({ ruta }) =>
    ruta === '/api/flow' ? [200, CUENTA] : pasos.shift()!

test('con Gemini se pide por la misma ruta que generar_imagen, con su motor y sin modelo', async () => {
  for (const [args, formato, medida] of [
    [[], '9:16', 'a vertical 9:16 cover'],
    [['--horizontal'], '16:9', 'a horizontal 16:9 thumbnail']
  ] as const) {
    const r = await portada(
      conCuenta([200, { id: 'x1', estado: 'en-fila' }], [200, { estado: 'lista', modelo: 'Gemini', cuenta: 'a@b.c' }]),
      { args: [...args] }
    )
    assert.equal(r.codigo, 0, r.dice)
    assert.deepEqual(
      r.pedidos.map((p) => p.ruta),
      ['/api/flow', '/api/flow/generar', '/api/flow/trabajos/x1?esperar=45']
    )
    const { prompt, salida, ...cuerpo } = r.pedidos[1].cuerpo!
    assert.deepEqual(cuerpo, { tipo: 'imagen', motor: 'gemini', formato, referencias: [] })
    assert.match(String(prompt), new RegExp(`^${medida}[^]*"Tu café"`))
    assert.match(String(salida), /ia[\\/]generada\.jpg$/)
    assert.equal(r.estado.estado, 'lista')
    assert.equal(r.estado.gasto, 'Gemini (con a@b.c): 0 créditos')
    assert.ok(existsSync(join(r.carpeta, 'ia.png')))
    // Lanzarla otra vez con lo mismo no pide nada, se escriba como se escriba.
    const otra = await portada(() => [500, {}], { con: 'Gemini', args: [...args], carpeta: r.carpeta })
    assert.equal(otra.codigo, 0, otra.dice)
    assert.deepEqual(otra.pedidos, [])
  }
})

test('las referencias van con Gemini igual que con Flow', async () => {
  const foto = join(raiz, 'foto.png')
  writeFileSync(foto, 'foto')
  const r = await portada(conCuenta([200, { estado: 'lista' }]), { args: ['--ref', foto] })
  assert.equal(r.codigo, 0, r.dice)
  const refs = r.pedidos[1].cuerpo!.referencias as string[]
  assert.equal(refs.length, 1)
  assert.match(refs[0], /ref-1\.png$/)
  const sin = await portada(() => [200, { ...CUENTA, derechos: false }], { args: ['--ref', foto] })
  assert.match(sin.dice, /confirmar los derechos de las imágenes de referencia/)
  assert.equal(sin.pedidos.length, 1)
})

test('si Gemini no puede, dice por qué en una línea y sale con 1, sin dejar portada', async () => {
  for (const [contesta, porque] of [
    [() => [200, { cuentas: [] }], 'no hay cuenta de Google en Hermit (Opciones → Google Flow)'],
    [conCuenta([409, { error: 'Sin cuenta conectada.' }]), 'Sin cuenta conectada.'],
    [conCuenta([200, { estado: 'error', error: 'Gemini no quiso hacerla.' }]), 'Gemini: Gemini no quiso hacerla.'],
    [conCuenta([200, { estado: 'esperando' }]), 'Gemini no la terminó a tiempo']
  ] as [Contesta, string][]) {
    const r = await portada(contesta)
    assert.equal(r.codigo, 1)
    assert.equal(r.dice, `✗ portada con IA: ${porque}`)
    assert.equal(r.estado.estado, 'fallo')
    assert.equal(r.estado.por, porque)
    assert.ok(!existsSync(join(r.carpeta, 'ia.png')))
  }
})

test('un modelo de Flow se pide como siempre, sin motor', async () => {
  const r = await portada(conCuenta([200, { estado: 'lista', creditos: 0 }]), { con: 'Nano Banana 2.1' })
  assert.equal(r.codigo, 0, r.dice)
  assert.equal(r.pedidos[1].cuerpo!.modelo, 'Nano Banana 2.1')
  assert.ok(!('motor' in r.pedidos[1].cuerpo!))
  assert.equal(r.estado.gasto, 'Flow (Nano Banana 2.1): 0 créditos')
})

// ——— Desde cada estilo: `--imagenes gemini`, leído por el suyo, llega a la portada ———

/** Lo que hace cada estilo con `--imagenes gemini`, con sus funciones de verdad y sin lo que tarda (voz, render). */
const ESTILOS: Record<string, string> = {
  'video-explicativo': `
import hermit, marca
hermit.calentar_vectores = lambda: None
marca.aplicar = basta
corre("nuevo.py", "video", "--imagenes", "gemini")
os.chdir("video")
Path("guion.md").write_text(GUION, encoding="utf-8")
import hacer
p = hacer.lanzar_portada({"portada_titulo": TITULO, "cosas": {}, "momentos": [{"palabra": "café"}]}, False)`,
  'video-el-diff': `
Path("src").mkdir()
Path("src/Video.tsx").touch()
hacer, con = lee("--imagenes", "gemini")
p = hacer["pedir_la_portada"]({"gancho": TITULO}, {}, con)`,
  'video-documental': `
Path("remotion.config.ts").touch()
hacer, con = lee("--imagenes", "gemini")
p = hacer["pedir_la_portada"]({"titulo": TITULO}, {"momentos": [], "fin": 9}, [{"w": "Tu"}], con, True)`,
  'historia-real': `
import hacer
con = hacer.con_imagenes(Path.cwd(), hacer.opciones(["--en", ".", "--imagenes", "gemini"])["imagenes"])
a = {"color": next(iter(hacer.aspecto.COLORES)), "letra": next(iter(hacer.aspecto.LETRAS))}
p = hacer.pedir_la_portada(Path.cwd(), {"aspecto": a, "titulo": "El café", "portada_titulo": TITULO}, [], con, False)`,
  'datos-animados': `
import hacer
pedir = hacer.pedir_portada
hacer.pedir_portada = lambda *a, **k: sys.exit(pedir(*a, **k).wait())
hacer.buscar_voz = lambda raiz: Path("voz.wav")
con = hacer.con_imagenes(Path.cwd(), hacer.opcion(["--imagenes", "gemini"], "--imagenes"))
hacer.hacer(Path.cwd(), {"portada_titulo": TITULO}, [[{"titulo": "El café"}]], {}, 1080, 1920, con)`,
  'mapas-animados': `
import hacer
pedir = hacer.pedir_portada
hacer.pedir_portada = lambda *a, **k: sys.exit(pedir(*a, **k).wait())
hacer.la_voz = lambda raiz: Path("voz.wav")
hacer.piezas = hacer.enlazar_modulos = lambda *a, **k: None
con = hacer.con_imagenes(Path.cwd(), hacer.opcion(["--imagenes", "gemini"], "--imagenes"))
leido = {"doc": {"portada_titulo": TITULO}, "momentos": [{"titulo": "El café"}], "version": "corta", "formato": "vertical",
         "aspecto": "atlas", "idioma": "es-419"}
hacer.hacer(Path.cwd(), leido, "x", con)`,
  'por-dentro': `
import hacer
pedir = hacer.pedir_portada
hacer.pedir_portada = lambda *a, **k: sys.exit(pedir(*a, **k).wait())
hacer.la_voz = lambda raiz: Path("voz.wav")
con = hacer.con_imagenes(Path.cwd(), hacer.opcion(["--imagenes", "gemini"], "--imagenes"))
leido = {"doc": {"portada_titulo": TITULO}, "objeto": {"nombre": "Candado"}, "version": "corta", "formato": "vertical", "aspecto": "estudio",
         "idioma": "es-419"}
hacer.hacer(Path.cwd(), leido, "x", con)`
}
const ANTES = `
import os, sys
from pathlib import Path
SCRIPTS = Path(sys.argv.pop(1))
sys.path[:0] = [str(SCRIPTS), str(SCRIPTS.parents[1] / "video-base" / "scripts")]
TITULO = "Tu café no despierta"
GUION = "# El café\\n\\nTu café no te despierta.\\n"
Path("guion.md").write_text(GUION, encoding="utf-8")

class Basta(Exception): pass
def basta(*a): raise Basta

def corre(script, *args):
    "El script del estilo con esa línea de comandos, hasta donde se le corta."
    sys.argv = [script, *args]
    ruta = SCRIPTS / script
    fuera = {"__name__": "__main__", "__file__": str(ruta)}
    try: exec(compile(ruta.read_text(encoding="utf-8"), str(ruta), "exec"), fuera)
    except Basta: return fuera
    sys.exit("no llegó hasta la portada")

def lee(*args):
    "hacer.py cortado en cuanto sabe con qué va la portada: sus funciones y lo que entendió."
    import momentos
    suya, visto = momentos.con_imagenes, []
    def mira(*a):
        visto.append(suya(*a))
        raise Basta
    momentos.con_imagenes = mira
    return corre("hacer.py", *args), visto[0]
`

for (const [estilo, codigo] of Object.entries(ESTILOS))
  test(`${estilo} con \`--imagenes gemini\` pide su portada a Gemini, y lo dice`, async () => {
    const r = await corre(conCuenta([200, { estado: 'lista', modelo: 'Gemini' }]), join(raiz, `proyecto-${hechos++}`), [
      '-c',
      `${ANTES}${codigo}\nsys.exit(p.wait())`,
      join(SKILLS, estilo, 'scripts')
    ])
    assert.equal(r.codigo, 0, r.dice)
    assert.deepEqual(
      r.pedidos.map((p) => p.ruta),
      ['/api/flow', '/api/flow/generar']
    )
    const { motor, modelo, prompt, formato } = r.pedidos[1].cuerpo!
    assert.deepEqual([motor, modelo, formato], ['gemini', undefined, '9:16'])
    assert.match(String(prompt), /exactly: "Tu café no despierta"/i)
    const proyecto = estilo === 'video-explicativo' ? join(r.carpeta, 'video') : r.carpeta
    assert.ok(existsSync(join(proyecto, 'portada', 'ia.png')))
    assert.match(r.dice, /portada con IA \(Gemini\)/)
  })
