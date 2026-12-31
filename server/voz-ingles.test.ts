import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test, { type TestContext } from 'node:test'
import type { Card, EstadoVoz } from '../shared/types.ts'
import { inglesQueSeVe } from './equipo.ts'
import { pythonDelSistema } from './medios.ts'
import { pedirPalabras } from './subtitulos.ts'
import { voz } from './voz/index.ts'

/**
 * La voz de una pieza en inglés: qué idioma y qué alineador se piden, que el alineador encuentre las letras y que las voces
 * sean de quien habla inglés. Y que en español todo siga igual. Nada baja, ni transcribe, ni sale de esta computadora: los
 * modelos, torch y numpy van de mentira.
 */

const REPO = join(import.meta.dirname, '..')
const SKILLS = join(REPO, 'skills')
const PROCESOS = join(REPO, 'python', 'procesos')
const python = pythonDelSistema()
const skip = spawnSync(python, ['--version']).error ? 'sin Python' : false

/** Lo que no hace falta instalar: un módulo que tiene cualquier cosa que se le pida. */
const DE_MENTIRA = `
import json, sys, types
from unittest.mock import MagicMock
for nombre in ("numpy", "torch", "torchaudio", "torchaudio.functional", "torchaudio.models", "safetensors", "safetensors.torch", "whisperx"):
    sys.modules[nombre] = MagicMock()
`

function correr(programa: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) {
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', DE_MENTIRA + programa, ...args], {
    encoding: 'utf8',
    env: { ...process.env, HERMIT_SKILLS: SKILLS, ...env }
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)!)
}

function carpeta(t: TestContext) {
  const c = mkdtempSync(join(tmpdir(), 'hermit-voz-ingles-'))
  t.after(() => rmSync(c, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
  return c
}

const ESPANOL = { alineador: 'voxpopuli-es' }
const INGLES = { idioma: 'en', alineador: 'base-960h-en' }

/** Lo que un script le pide a `transcribir.py`, sin la carpeta de los modelos, que es de cada computadora. */
const PEDIDO = `
import runpy
sys.path.insert(0, sys.argv[1])
import hermit
pedidos = []
def proceso(nombre, archivos, opciones):
    pedidos.append({k: v for k, v in opciones.items() if k != "modelos"})
    return {"words": [], "trozos": [[]]}
hermit.proceso, hermit.wav16k = proceso, lambda *a: None
`

test('los subtítulos piden el inglés para un video en inglés, y para uno en español, lo de siempre', { skip }, (t) => {
  const c = carpeta(t)
  const pedir = (...idioma: string[]) =>
    correr(
      `${PEDIDO}
sys.argv = [sys.argv[2], *sys.argv[3:]]
runpy.run_path(sys.argv[0], run_name="__main__")
print(json.dumps(pedidos))`,
      [
        join(SKILLS, 'video-base', 'scripts'),
        join(SKILLS, 'video-base', 'scripts', 'palabras.py'),
        join(c, 'a.mp4'),
        join(c, 'palabras.json'),
        ...idioma
      ]
    )
  assert.deepEqual(pedir(), [ESPANOL])
  assert.deepEqual(pedir('--idioma', 'en'), [INGLES])
})

for (const [estilo, enIngles, enEspanol] of [
  ['video-explicativo', ['momentos.json', '{"idioma": "en"}'], ['momentos.json', '{"momentos": []}']],
  [
    'video-stickman',
    ['src/ficha.ts', 'export const FICHA = { idioma: "en" }'],
    ['src/ficha.ts', 'export const FICHA = {}']
  ]
] as const)
  test(`${estilo}: la voz se mide en el idioma del proyecto`, { skip }, (t) => {
    const pedir = (archivo?: readonly [string, string]) => {
      const c = carpeta(t)
      cpSync(join(SKILLS, estilo, 'plantilla', 'scripts'), join(c, 'scripts'), { recursive: true })
      mkdirSync(join(c, 'src'))
      if (archivo) writeFileSync(join(c, archivo[0]), archivo[1])
      return correr(
        `${PEDIDO}
import importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location("alinear", sys.argv[2])
alinear = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alinear)
alinear.transcribir(Path("voz.wav"))
print(json.dumps(pedidos))`,
        [join(SKILLS, 'video-base', 'scripts'), join(c, 'scripts', 'alinear.py')]
      )
    }
    const resto = { terminos: [], cifras_en_letra: true }
    assert.deepEqual(pedir(enIngles), [{ ...INGLES, ...resto }])
    assert.deepEqual(pedir(enEspanol), [{ ...ESPANOL, ...resto }])
    assert.deepEqual(pedir(), [{ ...ESPANOL, ...resto }])
  })

test('el alineador encuentra las letras del inglés, que en su alfabeto van en mayúsculas', { skip }, () => {
  const letras = correr(
    `
sys.path.insert(0, sys.argv[1])
import modelos_transcripcion as m
from pathlib import Path
m.ALIGNERS["prueba"] = m.TorchaudioModel("prueba", "PRUEBA", "https://ejemplo.invalid/x.pth", 0, "")
sys.modules["torchaudio"].pipelines.PRUEBA.get_labels.return_value = ("-", "|", "E", "T", "'")
from alineador import Aligner
print(json.dumps(Aligner(Path("x"), "prueba").labels))`,
    [PROCESOS]
  )
  assert.deepEqual(letras, { '-': 0, '|': 1, e: 2, t: 3, "'": 4 })
})

test('el alineador del inglés sale de los archivos de Hugging Face, con los nombres de capa de torchaudio', {
  skip
}, (t) => {
  const c = carpeta(t)
  const r = correr(
    `
sys.path.insert(0, sys.argv[1])
import modelos_transcripcion as m
from pathlib import Path
import alineador
modelo = m.aligner("base-960h-en")
carpeta = modelo.folder(Path(sys.argv[2]))
carpeta.mkdir(parents=True)
(carpeta / "vocab.json").write_text('{"<pad>": 0, "|": 4, "E": 5}', encoding="utf8")
sys.modules["safetensors.torch"].load_file.return_value = {k: 1 for k in (
    "lm_head.weight", "wav2vec2.masked_spec_embed", "wav2vec2.feature_projection.projection.bias",
    "wav2vec2.feature_extractor.conv_layers.0.conv.weight", "wav2vec2.encoder.layers.3.attention.k_proj.bias",
    "wav2vec2.encoder.pos_conv_embed.conv.weight_g")}
letras = alineador.Aligner(Path(sys.argv[2]), "base-960h-en").labels
red = sys.modules["torchaudio.models"].wav2vec2_base
print(json.dumps({"letras": letras, "salidas": red.call_args.kwargs["aux_num_out"], "capas": sorted(red.return_value.load_state_dict.call_args.args[0])}))`,
    [PROCESOS, c]
  )
  assert.deepEqual(r, {
    letras: { '<pad>': 0, '|': 4, e: 5 },
    salidas: 3,
    capas: [
      'aux.weight',
      'encoder.feature_projection.projection.bias',
      'encoder.transformer.layers.3.attention.k_proj.bias',
      'encoder.transformer.pos_conv_embed.conv.parametrizations.weight.original0',
      'feature_extractor.conv_layers.0.conv.weight'
    ]
  })
})

test('el alineador del inglés se baja con la primera voz en inglés, y nunca con una en español', { skip }, (t) => {
  const c = carpeta(t)
  /** Las opciones con que se sigue, lo que se bajó y lo que se le dijo a la persona. */
  const con = (opciones: object, motor: string, baja: 'baja' | 'ya está' | 'sin internet' = 'baja') =>
    correr(
      `
sys.path.insert(0, sys.argv[1])
import interfaz, modelos_transcripcion as m, transcribir
bajados, dicho, puesto = [], [], [sys.argv[5] == "ya está"]
def bajar(self, carpeta):
    if sys.argv[5] == "sin internet": raise OSError("sin internet")
    bajados.append(self.name); puesto[0] = True
for clase in (m.HuggingFaceModel, m.TorchaudioModel):
    clase.installed, clase.download = lambda self, carpeta: puesto[0], bajar
interfaz.sink = dicho.append
try:
    sigue = transcribir.with_aligner({"modelos": sys.argv[2], **json.loads(sys.argv[3])}, sys.argv[4])["alineador"]
except ValueError as e:
    sigue = str(e)
print(json.dumps([sigue, bajados, [d.split()[0:3] for d in dicho]]))`,
      [PROCESOS, c, JSON.stringify(opciones), motor, baja]
    )
  const BAJO = ['@aviso', 'Bajo', 'una']
  for (const motor of ['whisper', 'parakeet']) {
    assert.deepEqual(con(INGLES, motor), ['base-960h-en', ['base-960h-en'], [BAJO]])
    assert.deepEqual(con(INGLES, motor, 'ya está'), ['base-960h-en', [], []])
    assert.deepEqual(con(ESPANOL, motor), ['voxpopuli-es', [], []])
  }
  // Sin torch no hay con qué alinear: no se baja nada.
  assert.deepEqual(con(INGLES, 'parakeet-solo'), ['base-960h-en', [], []])
  // Sin internet, Parakeet sigue con sus propios tiempos y lo dice; Whisper no los da.
  assert.deepEqual(con(INGLES, 'parakeet', 'sin internet'), [null, [], [BAJO, ['@aviso', 'No', 'se']]])
  assert.match(con(INGLES, 'whisper', 'sin internet')[0], /palabras en inglés: sin internet/)
})

test('Whisper recibe el idioma de la voz, y en español, lo mismo de siempre', { skip }, () => {
  const con = (idioma: string[]) =>
    correr(
      `
sys.path.insert(0, sys.argv[1])
import transcribir
from pathlib import Path
transcribir.load_whisper(Path("m"), "cuda", ["Hermit"], True, *sys.argv[2:])
k = sys.modules["whisperx"].load_model.call_args.kwargs
print(json.dumps({"language": k["language"], "asr_options": k["asr_options"]}))`,
      [PROCESOS, ...idioma]
    )
  assert.deepEqual(con([]), {
    language: 'es',
    asr_options: {
      hotwords: 'Hermit',
      initial_prompt: 'Eh, bueno, este... o sea, mmm, pues eso, eh.',
      suppress_numerals: true
    }
  })
  const en = con(['en'])
  assert.equal(en.language, 'en')
  assert.match(en.asr_options.initial_prompt, /^Uh, well/)
})

test('al Python de Hermit no le falta nada por no tener el alineador del inglés', { skip }, (t) => {
  const r = correr(
    `
sys.path.insert(0, sys.argv[1])
import modelos_transcripcion as m
from pathlib import Path
import importlib.util
importlib.util.find_spec = lambda nombre: True
print(json.dumps({motor: m.check(Path(sys.argv[2]), motor) for motor in ("whisper", "parakeet", "parakeet-solo")}))`,
    [PROCESOS, carpeta(t)]
  )
  for (const motor of ['whisper', 'parakeet', 'parakeet-solo'])
    assert.doesNotMatch(JSON.stringify([r[motor].falta, r[motor].mejora]), /960h/)
  assert.equal(r.parakeet.ingles.listo, false)
  assert.equal(Math.round(r.whisper.ingles.bytes / 1e6), 378)
  assert.equal(r['parakeet-solo'].ingles, undefined)
})

test('las cifras de una voz en inglés se dicen en inglés, y las de una en español, igual que antes', { skip }, () => {
  const r = correr(
    `
sys.path.insert(0, sys.argv[1])
import parakeet
def dicho(textos, *idioma):
    return " ".join(w["text"] for w in parakeet.spoken([{"text": t, "start": float(i), "end": i + 0.5} for i, t in enumerate(textos.split())], *idioma))
print(json.dumps([dicho("It cost $99 in 1995, 25% more.", "en"), dicho("Costó $99 y subió 25 %."), dicho("Costó $99 y subió 25 %.", "es")]))`,
    [PROCESOS]
  )
  assert.match(r[0], /ninety-nine dollars in nineteen ninety-five, twenty-five percent more\.$/)
  assert.equal(r[1], r[2])
  assert.match(r[1], /noventa y nueve/)
})

test('la Entrega pide las palabras en el idioma del hilo', () => {
  const orden = pedirPalabras('s', 'v.mp4', 'p.json')
  assert.deepEqual(orden, [join('s', 'palabras.py'), 'v.mp4', 'p.json'])
  assert.deepEqual(pedirPalabras('s', 'v.mp4', 'p.json', 'es-419'), orden)
  assert.deepEqual(pedirPalabras('s', 'v.mp4', 'p.json', 'en'), [...orden, '--idioma', 'en'])
})

test('«Tu equipo» habla de la voz en inglés solo si ya está o si algún video se hace en inglés', () => {
  const card = (produce: string, ...idiomas: string[]) => ({ id: 'x', produce, idiomas }) as unknown as Card
  const falta = { listo: false, bytes: 1 }
  const ya = { listo: true, bytes: 1 }
  const enEspanol = [card('video'), card('imagen', 'es-419', 'en')]
  assert.equal(inglesQueSeVe(falta, enEspanol), undefined)
  assert.equal(inglesQueSeVe(falta, [...enEspanol, card('video', 'es-419', 'en')]), falta)
  assert.equal(inglesQueSeVe(ya, enEspanol), ya)
  assert.equal(inglesQueSeVe(undefined, [card('video', 'en')]), undefined)
})

/** Las rutas de la voz con un Fish Audio de mentira. `pedidas`: lo que se le pidió. */
function conFish(t: TestContext) {
  const app = carpeta(t)
  const antes = { fetch: globalThis.fetch, fish: process.env.FISH_API_KEY, eleven: process.env.ELEVENLABS_API_KEY }
  process.env.FISH_API_KEY = 'de-mentira'
  delete process.env.ELEVENLABS_API_KEY
  t.after(() => {
    globalThis.fetch = antes.fetch
    for (const [k, v] of [
      ['FISH_API_KEY', antes.fish],
      ['ELEVENLABS_API_KEY', antes.eleven]
    ] as const)
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  })
  const pedidas: string[] = []
  globalThis.fetch = async (a) => {
    const url = new URL(String(a))
    pedidas.push(url.pathname + url.search)
    const q = url.searchParams
    const id = q.get('self') ? 'mia' : `${q.get('title') ?? 'todos'}-${q.get('language')}`
    return Response.json({ items: [{ _id: id, title: id, tags: ['english', 'spanish', 'calm'] }] })
  }
  const v = voz(
    app,
    () => undefined,
    (hilo) => (hilo === 'gringo' ? 'en' : undefined)
  )
  const pedir = async (url: string) => {
    const req = Object.assign(Readable.from([]), { url, method: 'GET', headers: {} })
    let texto = ''
    const res = { req, writeHead: () => {}, end: (x: string) => void (texto = x) }
    await v.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, url.split('?')[0])
    return JSON.parse(texto)
  }
  const ids = async (url: string) => ((await pedir(url)) as EstadoVoz).motores.fish.voces.map((x) => x.id)
  return { pedir, ids, pedidas }
}

test('las voces de una pieza en inglés hablan inglés; las tuyas siguen, y en español se piden las de siempre', async (t) => {
  const { pedir, ids, pedidas } = conFish(t)
  await new Promise((r) => setTimeout(r, 50))
  assert.deepEqual(await ids('/api/voz'), ['mia', 'todos-es'])
  assert.deepEqual(await ids('/api/voz?hilo=otro'), ['mia', 'todos-es'])
  await pedir('/api/voz/buscar?q=ana')
  assert.deepEqual(pedidas, [
    '/model?self=true&page_size=50',
    '/model?language=es&page_size=40&sort_by=task_count',
    '/model?title=ana&language=es&page_size=20&sort_by=task_count'
  ])
  pedidas.length = 0
  const en = (await pedir('/api/voz?para=persona&idioma=en')) as EstadoVoz
  assert.equal(en.idioma, 'en')
  assert.deepEqual(
    en.motores.fish.voces.map((x) => [x.id, x.descripcion]),
    [
      ['mia', 'english, calm'],
      ['todos-en', 'spanish, calm']
    ]
  )
  // El agente dice su hilo, y ya no se vuelven a pedir.
  assert.deepEqual(await ids('/api/voz?hilo=gringo'), ['mia', 'todos-en'])
  assert.equal((await pedir('/api/voz/buscar?q=ana&idioma=en'))[0].voces[0].id, 'ana-en')
  assert.deepEqual(pedidas, [
    '/model?language=en&page_size=40&sort_by=task_count',
    '/model?title=ana&language=en&page_size=20&sort_by=task_count'
  ])
  assert.deepEqual(await ids('/api/voz'), ['mia', 'todos-es'])
})
