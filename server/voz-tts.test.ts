import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// voz_tts.py (skills/video-base/scripts) guarda el WAV de cada línea TTS en `revision/voz/` y no lo vuelve a pedir.
// Aquí sin red, FFmpeg ni ffprobe: `_pedir` (la API de voz de Hermit) escribe en el WAV la voz y el texto que le
// pidieron, `_duracion` y `subprocess.run` son de mentira, y se corre su `preparar()` de verdad.
const script = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts', 'voz_tts.py')

type Linea = { quien: string; texto: string }
/** Lo que pasó en un montaje: cada pedido a la API y lo que suena en cada WAV que entró a la mezcla. */
type Montaje = { pedidos: { voz: string; texto: string }[]; mezcla: string[] }

/** Escribe el elenco y las líneas de `esc-01` en `proyecto` y corre `preparar()` sobre él. */
function montar(proyecto: string, personajes: Record<string, string>, lineas: Linea[]): Montaje {
  writeFileSync(join(proyecto, 'voces', 'personajes.json'), JSON.stringify(personajes))
  writeFileSync(join(proyecto, 'voces', 'esc-01.json'), JSON.stringify(lineas))
  const programa = [
    'import importlib.util, json, subprocess, sys',
    'from pathlib import Path',
    `spec = importlib.util.spec_from_file_location("voz_tts", ${JSON.stringify(script)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'pedidos, mezcla = [], []',
    'def pedir(ruta, datos=None):',
    '    assert ruta == "/api/voz/generar", ruta',
    '    pedidos.append({"voz": datos["voz"], "texto": datos["texto"]})',
    '    Path(datos["salida"]).write_text(f\'{datos["voz"]}|{datos["texto"]}\', encoding="utf-8")',
    '    return {"estado": "lista"}',
    'def correr(args, **k):',
    '    if "-filter_complex" in args:',
    '        mezcla.extend(Path(args[i + 1]).read_text(encoding="utf-8") for i, a in enumerate(args) if a == "-i")',
    'mod._pedir = pedir',
    'mod._duracion = lambda wav: 1.0',
    'subprocess.run = correr',
    `p = Path(${JSON.stringify(proyecto)})`,
    'mod.preparar(p, [p / "clips" / "esc-01.mp4"], p / "revision")',
    'print(json.dumps({"pedidos": pedidos, "mezcla": mezcla}))'
  ].join('\n')
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
}

/** Un proyecto vacío con su clip, para `fn`; se borra al terminar. */
function conProyecto(fn: (proyecto: string) => void) {
  const proyecto = mkdtempSync(join(tmpdir(), 'hermit-voz-tts-'))
  try {
    for (const c of ['voces', 'clips', 'revision']) mkdirSync(join(proyecto, c))
    writeFileSync(join(proyecto, 'clips', 'esc-01.mp4'), '')
    fn(proyecto)
  } finally {
    rmSync(proyecto, { recursive: true, force: true })
  }
}

const elenco = { Rosaura: 'Kore', Julián: 'fish:abc123' }
const guion: Linea[] = [
  { quien: 'Rosaura', texto: '¿Dónde estabas?' },
  { quien: 'Julián', texto: 'En el mercado.' }
]

test('voz_tts no vuelve a pedir una línea que no cambió', () =>
  conProyecto((proyecto) => {
    assert.equal(montar(proyecto, elenco, guion).pedidos.length, 2)
    const otraVez = montar(proyecto, elenco, guion)
    assert.deepEqual(otraVez.pedidos, [])
    assert.deepEqual(otraVez.mezcla, ['Kore|¿Dónde estabas?', 'fish:abc123|En el mercado.'])
  }))

test('voz_tts vuelve a pedir la línea cuyo texto cambió, y solo esa', () =>
  conProyecto((proyecto) => {
    montar(proyecto, elenco, guion)
    const editado = montar(proyecto, elenco, [guion[0], { quien: 'Julián', texto: 'En la feria.' }])
    assert.deepEqual(editado.pedidos, [{ voz: 'fish:abc123', texto: 'En la feria.' }])
    assert.deepEqual(editado.mezcla, ['Kore|¿Dónde estabas?', 'fish:abc123|En la feria.'])
  }))

test('voz_tts vuelve a pedir las líneas de un personaje al que le cambiaron la voz', () =>
  conProyecto((proyecto) => {
    montar(proyecto, elenco, guion)
    const otraVoz = montar(proyecto, { ...elenco, Rosaura: 'Puck' }, guion)
    assert.deepEqual(otraVoz.pedidos, [{ voz: 'Puck', texto: '¿Dónde estabas?' }])
    assert.deepEqual(otraVoz.mezcla, ['Puck|¿Dónde estabas?', 'fish:abc123|En el mercado.'])
  }))

test('voz_tts reusa las líneas que solo cambiaron de lugar', () =>
  conProyecto((proyecto) => {
    montar(proyecto, elenco, guion)
    const nueva = { quien: 'Rosaura', texto: 'Ah, ¿sí?' }
    const movido = montar(proyecto, elenco, [guion[1], nueva, guion[0]])
    assert.deepEqual(movido.pedidos, [{ voz: 'Kore', texto: 'Ah, ¿sí?' }])
    assert.deepEqual(movido.mezcla, ['fish:abc123|En el mercado.', 'Kore|Ah, ¿sí?', 'Kore|¿Dónde estabas?'])
  }))

test('voz_tts no reusa los WAV de antes, nombrados por su posición', () =>
  conProyecto((proyecto) => {
    mkdirSync(join(proyecto, 'revision', 'voz'))
    for (const i of [0, 1]) writeFileSync(join(proyecto, 'revision', 'voz', `esc-01-${i}.wav`), 'Kore|una línea vieja')
    const montaje = montar(proyecto, elenco, guion)
    assert.equal(montaje.pedidos.length, 2)
    assert.deepEqual(montaje.mezcla, ['Kore|¿Dónde estabas?', 'fish:abc123|En el mercado.'])
  }))
