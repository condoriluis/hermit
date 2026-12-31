/**
 * El idioma del título de la portada con IA (`portada_ia.py` de video-base, y quienes la lanzan). Ningún proveedor es de
 * verdad: un `sitecustomize.py` en PYTHONPATH pone de mentira Codex, FFmpeg y la API de Flow, y apunta y corta cualquier
 * otro programa o conexión, también en los procesos que lanzan los estilos.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-portada-idioma-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

const VIGIA = `
import json, os, sys

def apunta(que, dato):
    with open(os.environ["PORTADA_APUNTES"], "a", encoding="utf-8") as f:
        f.write(json.dumps({"que": que, "dato": dato}) + "\\n")

def vigila(evento, args):
    # En Windows, la orden llega como un solo texto.
    if evento == "socket.connect" or (evento == "subprocess.Popen" and "portada_ia.py" not in str(args[1])):
        apunta("de verdad", str(args[1]))
        raise RuntimeError("nada de verdad en esta prueba")

sys.addaudithook(vigila)

if os.environ.get("PORTADA_DE_MENTIRA"):
    import io, shutil, subprocess, urllib.request
    from pathlib import Path

    def corre(cmd, **k):
        salida = ""
        if cmd[0] == "ffmpeg":
            Path(cmd[-1]).write_bytes(b"imagen")
        elif cmd[:2] == ["codex", "exec"]:
            apunta("chatgpt", k["input"])
            hecha = Path(os.environ["CODEX_HOME"], "generated_images", "h", "1.png")
            hecha.parent.mkdir(parents=True, exist_ok=True)
            hecha.write_bytes(b"imagen")
            salida = '{"type": "thread.started", "thread_id": "h"}'
        elif cmd != ["codex", "login", "status"]:
            raise RuntimeError(f"no se esperaba {cmd}")
        return subprocess.CompletedProcess(cmd, 0, salida, "")

    def pide(req, timeout=None):
        if req.full_url.endswith("/api/flow"):
            return io.BytesIO(b'{"cuentas": [1], "derechos": true}')
        d = json.loads(req.data)
        apunta("flow", d["prompt"])
        Path(d["salida"]).write_bytes(b"imagen")
        return io.BytesIO(b'{"estado": "lista"}')

    subprocess.run, urllib.request.urlopen, shutil.which = corre, pide, lambda n: n
`
const vigia = join(raiz, 'vigia')
mkdirSync(vigia)
writeFileSync(join(vigia, 'sitecustomize.py'), VIGIA)

let hechos = 0
/** Una carpeta de proyecto nueva, con estos archivos. */
function proyecto(archivos: Record<string, string> = {}) {
  const carpeta = join(raiz, `proyecto-${hechos++}`)
  mkdirSync(carpeta)
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true })
    writeFileSync(join(carpeta, ruta), texto)
  }
  return carpeta
}

// La ruta entera: con el PATH vacío no se encuentra por su nombre.
const PYTHON = spawnSync(pythonDelSistema(), ['-c', 'import sys; print(sys.executable)'], {
  encoding: 'utf8'
}).stdout.trim()
type Apunte = { que: string; dato: string }
/** Python en `carpeta`, con HOME y PATH vacíos: lo que dice y lo que se pidió. Sin `mentira`, no hay proveedores. */
function python(carpeta: string, args: string[], mentira = true) {
  const casa = join(raiz, `casa-${hechos++}`)
  mkdirSync(casa)
  const apuntes = join(casa, 'apuntes.jsonl')
  // En Windows, PATH se puede llamar Path.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|python.*|codex_home)$/i.test(k)))
  const r = spawnSync(PYTHON, ['-B', '-X', 'utf8', ...args], {
    cwd: carpeta,
    encoding: 'utf8',
    env: {
      ...env,
      PATH: casa,
      HOME: casa,
      USERPROFILE: casa,
      CODEX_HOME: join(casa, 'codex'),
      // El puerto 9 no lo escucha nadie; tampoco se llega a él.
      HERMIT_URL: 'http://127.0.0.1:9',
      PYTHONPATH: vigia,
      PORTADA_APUNTES: apuntes,
      PORTADA_DE_MENTIRA: mentira ? '1' : ''
    }
  })
  const pedidos: Apunte[] = existsSync(apuntes)
    ? readFileSync(apuntes, 'utf8')
        .trim()
        .split(/\r?\n/)
        .map((l) => JSON.parse(l))
    : []
  return { ok: r.status === 0, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n'), pedidos }
}

const FLOW = 'Nano Banana 2.1'
const TITULO = 'Tu café no despierta'
const DATOS = ['--titulo', TITULO, '--estilo', 'Style: clay.', '--que', 'A cup, sleeping.']
const portada = (carpeta: string, con: string, extra: string[] = [], mentira = true) =>
  python(carpeta, [join(BASE, 'portada_ia.py'), con, 'ia.png', ...DATOS, ...extra], mentira)
const estado = (carpeta: string, archivo = 'ia.png.json') => JSON.parse(readFileSync(join(carpeta, archivo), 'utf8'))

// ——— El pedido y la clave de antes de que hubiera idiomas, copiados tal cual: en español no cambian ———

const LETRA =
  'HUGE condensed bold uppercase letters in two or three lines, filled with a bright saturated color (yellow, orange or red) with a very thick black outline and a hard drop shadow, slight energetic tilt, readable at thumbnail size.'
const vertical = (tam: string, lengua: string, titulo = TITULO, estilo = 'Style: clay.', que = 'A cup, sleeping.') =>
  `a vertical ${tam} cover image for a short video on TikTok and Instagram Reels. ${estilo} ${que} Big bold title text in ${lengua}, exactly: "${titulo}" (keep every accent): ${LETRA} Keep the title and the main subject inside the central area: between 20% and 66% of the height and between 20% and 75% of the width. The title in two or three lines, no wider than 55% of the image. The main subject complete (never cut by a straight edge), not too big: its bottom ends above 66% of the height. The edges are background only, no text near them. No other text, no logos, no watermarks, no borders, no UI.`
const horizontal = (tam: string, lengua: string, titulo = TITULO, estilo = 'Style: clay.', que = 'A cup, sleeping.') =>
  `a horizontal ${tam} thumbnail for a YouTube video. ${estilo} ${que} Big bold title text in ${lengua}, exactly: "${titulo}" (keep every accent): ${LETRA} The title on one side, in two or three lines, no wider than 45% of the image; the main subject on the other side, complete (never cut by a straight edge). Keep the title and the main subject between 15% and 85% of the height (the top and bottom get cropped to 16:9) and away from the bottom-right corner (YouTube covers it with the video length). The edges are background only. No other text, no logos, no watermarks, no borders, no UI.`
const CODEX =
  'Use your built-in image_gen tool (do not draw with code). Generate exactly one image with image_gen. Do not run commands and do not save or copy files. Reply only: ok\n\n'

const CASOS = [
  {
    con: 'chatgpt',
    extra: [],
    pedido: (l: string) => CODEX + vertical('2:3 (1024x1536)', l),
    firma: 'dea0ca85ca293230e36931b7cee255ff01091366'
  },
  {
    con: 'chatgpt',
    extra: ['--horizontal'],
    pedido: (l: string) => CODEX + horizontal('3:2 (1536x1024)', l),
    firma: '8aeb1dfe1771f01e887e0e29f5618902c273b013'
  },
  {
    con: FLOW,
    extra: [],
    pedido: (l: string) => vertical('9:16', l),
    firma: '2f7711e7c9b9e1473846f43b1e6d8fc550f974c0'
  },
  {
    con: FLOW,
    extra: ['--horizontal'],
    pedido: (l: string) => horizontal('16:9', l),
    firma: '907cda66d486c0b5a78c70900b36e3e8286bff41'
  }
]
const que = (con: string) => (con === 'chatgpt' ? con : 'flow')

test('sin idioma, el pedido y la clave de la portada son los de siempre', () => {
  for (const { con, extra, pedido, firma } of CASOS) {
    const carpeta = proyecto()
    const r = portada(carpeta, con, extra)
    assert.ok(r.ok, r.dice)
    assert.deepEqual(r.pedidos, [{ que: que(con), dato: pedido('Spanish') }])
    assert.equal(estado(carpeta).firma, firma)
  }
})

// ——— Desde el estilo ———

const GUION = '# El café\nCorte de datos: hoy\n\nTu café no te despierta. Es otra cosa.\n'
/** Un explicativo con su elección en «Imágenes», sin referencias: la clave no lleva rutas. */
const explicativo = (con: string, idioma?: string) =>
  proyecto({
    'remotion.config.ts': '',
    '.listo': '',
    'guion.md': GUION,
    'momentos.json': JSON.stringify({ idioma, portada_titulo: TITULO, cosas: {}, momentos: [{ palabra: 'café' }] }),
    'src/idioma.ts': '',
    'src/datos/imagenes.json': JSON.stringify({ con }),
    'src/datos/personaje.json': '{"poses": {}}'
  })
const ESTILO =
  'Style: the same look as the video, a single playful 3D world like a toy diorama (soft plastic and clay materials, rounded shapes, soft studio light), with the background colors #1a1a1a and #f3ead8 and an accent light #ffb347. Title font: a heavy rounded geometric sans-serif (like Figtree ExtraBold), white, with the last word in #ffb347.'
const QUE =
  'The video (El café) opens with: "Tu café no te despierta.". Main subject: what that sentence is about, big and doing what surprises.'
const lanzar = (carpeta: string, tumbada: boolean) =>
  python(carpeta, [
    '-c',
    `import json, sys
sys.path.insert(0, sys.argv[1])
import hacer
m = json.load(open("momentos.json", encoding="utf-8"))
sys.exit(hacer.lanzar_portada(m, sys.argv[2] == "true").wait())`,
    join(SKILLS, 'video-explicativo', 'scripts'),
    String(tumbada)
  ])
/** `pedir_portada` de la base, como la llama un estilo. */
const pedir = (carpeta: string, tumbada: boolean, idioma?: string) =>
  python(carpeta, [
    '-c',
    `import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from momentos import pedir_portada
p = pedir_portada(Path.cwd(), "chatgpt", "${TITULO}", "Style: clay.", "A cup, sleeping.", horizontal=sys.argv[2] == "true"${idioma === undefined ? '' : ', idioma=sys.argv[3]'})
sys.exit(p.wait())`,
    BASE,
    String(tumbada),
    idioma ?? ''
  ])

test('sin idioma, tampoco cambia la portada que piden el explicativo y la base', () => {
  for (const [con, tumbada, texto, firma] of [
    [
      'chatgpt',
      false,
      CODEX + vertical('2:3 (1024x1536)', 'Spanish', TITULO, ESTILO, QUE),
      '15e20bb7dae476fc8cac46a0fc8c384c1840e5b3'
    ],
    [FLOW, true, horizontal('16:9', 'Spanish', TITULO, ESTILO, QUE), 'dc6e5a25360c5873ea9384c3321aed008796d56f']
  ] as const) {
    const carpeta = explicativo(con)
    const r = lanzar(carpeta, tumbada)
    assert.ok(r.ok, r.dice)
    assert.deepEqual(r.pedidos, [{ que: que(con), dato: texto }])
    assert.equal(estado(carpeta, 'portada/ia.png.json').firma, firma)
  }
  for (const [tumbada, caso] of [
    [false, CASOS[0]],
    [true, CASOS[1]]
  ] as const) {
    const carpeta = proyecto()
    const r = pedir(carpeta, tumbada)
    assert.deepEqual(r.pedidos, [{ que: 'chatgpt', dato: caso.pedido('Spanish') }], r.dice)
    assert.equal(estado(carpeta, 'portada/ia.png.json').firma, caso.firma)
  }
})

test('en inglés, el pedido lo dice, en vertical y en horizontal, del estilo al proveedor', () => {
  for (const { con, extra, pedido } of CASOS) {
    const r = portada(proyecto(), con, [...extra, '--idioma', 'en'])
    assert.deepEqual(r.pedidos, [{ que: que(con), dato: pedido('English') }], r.dice)
  }
  for (const tumbada of [false, true]) {
    const chatgpt = tumbada
      ? horizontal('3:2 (1536x1024)', 'English', TITULO, ESTILO, QUE)
      : vertical('2:3 (1024x1536)', 'English', TITULO, ESTILO, QUE)
    const flow = tumbada
      ? horizontal('16:9', 'English', TITULO, ESTILO, QUE)
      : vertical('9:16', 'English', TITULO, ESTILO, QUE)
    assert.deepEqual(lanzar(explicativo('chatgpt', 'en'), tumbada).pedidos, [{ que: 'chatgpt', dato: CODEX + chatgpt }])
    assert.deepEqual(lanzar(explicativo(FLOW, 'en'), tumbada).pedidos, [{ que: 'flow', dato: flow }])
    const base = pedir(proyecto(), tumbada, 'en')
    assert.deepEqual(base.pedidos, [{ que: 'chatgpt', dato: CASOS[tumbada ? 1 : 0].pedido('English') }], base.dice)
  }
})

test('una portada en español ya hecha no se pide otra vez; en otro idioma es otra', () => {
  const { firma } = CASOS[0]
  const hecha = JSON.stringify({ firma, estado: 'lista', gasto: 'nada' })
  for (const idioma of [[], ['--idioma', 'es-419']]) {
    const carpeta = proyecto({ 'ia.png': 'de antes', 'ia.png.json': hecha })
    const r = portada(carpeta, 'chatgpt', idioma)
    assert.ok(r.ok, r.dice)
    assert.match(r.dice, /ya estaba/)
    assert.deepEqual(r.pedidos, [])
    assert.equal(readFileSync(join(carpeta, 'ia.png'), 'utf8'), 'de antes')
  }
  const carpeta = proyecto({ 'ia.png': 'de antes', 'ia.png.json': hecha })
  assert.equal(portada(carpeta, 'chatgpt', ['--idioma', 'en']).pedidos.length, 1)
  assert.notEqual(estado(carpeta).firma, firma)
  // La misma en inglés, tampoco dos veces.
  assert.deepEqual(portada(carpeta, 'chatgpt', ['--idioma', 'en']).pedidos, [])
})

test('un idioma que no hay para antes de pedir nada, y dice qué escribir', () => {
  for (const idioma of ['ingles', 'EN', '']) {
    const sueltos: [string, (c: string) => ReturnType<typeof python>][] = [
      [proyecto(), (c) => portada(c, 'chatgpt', ['--idioma', idioma])],
      [proyecto(), (c) => pedir(c, false, idioma)],
      [explicativo('chatgpt', idioma), (c) => python(c, [join(SKILLS, 'video-explicativo', 'scripts', 'hacer.py')])]
    ]
    for (const [carpeta, corre] of sueltos) {
      const r = corre(carpeta)
      assert.ok(!r.ok)
      assert.match(r.dice, new RegExp(`"${idioma}": escribe "en" \\(inglés\\) o "es-419" \\(español\\)`))
      assert.deepEqual(r.pedidos, [])
      for (const nada of ['ia.png.json', 'portada']) assert.ok(!existsSync(join(carpeta, nada)))
    }
  }
})

test('sin nada de mentira y con HOME vacío, no arranca ningún programa: solo dice que no hay con qué', () => {
  for (const idioma of [[], ['--idioma', 'en']]) {
    const r = portada(proyecto(), 'chatgpt', idioma, false)
    assert.ok(!r.ok)
    assert.match(r.dice, /no está Codex/)
    assert.deepEqual(r.pedidos, [])
  }
})
