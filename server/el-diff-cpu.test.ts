/**
 * El Diff en una máquina sin tarjeta que codifique H.264 (un Linux, una máquina virtual): lo hace la CPU, cuyo H.264 sale
 * en rango completo, y el final sale con los mismos tonos que el de la tarjeta. Tramos sintéticos; sin Remotion ni red.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { pathToFileURL } from 'node:url'
import { pythonDelSistema } from './medios.ts'

const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-el-diff', 'scripts')
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const dir = mkdtempSync(join(tmpdir(), 'hermit-el-diff-cpu-'))
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

test('codifica la tarjeta donde puede y la CPU donde no; en Mac, siempre la CPU', async () => {
  const { codificador } = (await import(pathToFileURL(join(SCRIPTS, 'web.mjs')).href)) as {
    codificador: (plataforma: string, puede: (con: string) => Promise<boolean>) => Promise<string>
  }
  const pedidas: string[] = []
  const con = (puede: boolean) => async (h: string) => {
    pedidas.push(h)
    return puede
  }
  assert.equal(await codificador('win32', con(true)), 'prefer-hardware')
  assert.equal(await codificador('linux', con(true)), 'prefer-hardware')
  assert.equal(await codificador('linux', con(false)), 'prefer-software')
  assert.equal(await codificador('win32', con(false)), 'prefer-software')
  assert.deepEqual(new Set(pedidas), new Set(['prefer-hardware']))
  assert.equal(await codificador('darwin', con(true)), 'prefer-software')
  // Viaja a la página como texto: ahí no hay nada de este módulo.
  const suelta = new Function(`return (${codificador})`)() as typeof codificador
  assert.equal(await suelta('linux', con(false)), 'prefer-software')
})

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
/** Cuatro grises en columnas (de RGB 16, 24, 48 y 200), como los codifica la CPU (completo) o la tarjeta (limitado). */
const GRISES = [16, 24, 48, 200]
const tramo = (nombre: string, completo: boolean) => {
  const columnas = GRISES.map(
    (g, i) => `drawbox=x=${i * 80}:y=0:w=80:h=180:color=0x${g.toString(16).padStart(2, '0').repeat(3)}:t=fill`
  )
  const rango = completo ? 'pc' : 'tv'
  ffmpeg(
    ...['-f', 'lavfi', '-i', `color=black:s=320x180:r=30,format=rgb24,${columnas.join(',')}`],
    ...['-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000', '-frames:v', '15', '-t', '0.5'],
    ...['-vf', `scale=out_range=${rango}:out_color_matrix=bt709,format=yuv420p`, '-c:v', 'libx264', '-crf', '4'],
    ...(completo ? ['-color_range', 'pc'] : ['-bsf:v', 'h264_metadata=video_format=5']),
    ...['-c:a', 'pcm_s16le', nombre]
  )
}
/** Los grises que ve quien mira el final, según lo que dice su cabecera. */
const vistos = (video: string) => {
  const args = ['-v', 'error', '-i', video, '-frames:v', '1', '-vf', 'format=rgb24', '-f', 'rawvideo', '-']
  const r = spawnSync('ffmpeg', args, { cwd: dir })
  assert.equal(r.status, 0, String(r.stderr))
  return GRISES.map((_, i) => r.stdout[(90 * 320 + i * 80 + 40) * 3])
}
const audio = (video: string) =>
  spawnSync('ffmpeg', ['-v', 'error', '-i', video, '-map', '0:a', '-f', 's16le', '-'], { cwd: dir }).stdout

test('lo que codifica la CPU sale con sus tonos, y lo de la tarjeta no se toca', { skip: !hayFfmpeg }, () => {
  tramo('cpu-1.mov', true)
  tramo('cpu-2.mov', true)
  tramo('tarjeta.mov', false)
  ffmpeg('-f', 'lavfi', '-i', 'sine=duration=1', '-c:a', 'aac', 'master.m4a')
  writeFileSync(join(dir, 'cpu.txt'), "file 'cpu-1.mov'\nfile 'cpu-2.mov'\n")
  writeFileSync(join(dir, 'tarjeta.txt'), "file 'tarjeta.mov'\n")
  const huella = () =>
    createHash('sha1')
      .update(readFileSync(join(dir, 'tarjeta.mov')))
      .digest('hex')
  const antes = { huella: huella(), audio: audio('cpu-1.mov') }
  const codigo = `import sys, types
from pathlib import Path
try:
    import PIL
except ImportError:
    sys.modules["PIL"] = types.SimpleNamespace(Image=None)
sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import final
d = Path.cwd()
nombres = ["cpu-1.mov", "cpu-2.mov", "tarjeta.mov"]
print([final.a_limitado(d / n) for n in nombres], [final.a_limitado(d / n) for n in nombres])
final.unir_tramos(d / "cpu.txt", d / "master.m4a", d / "cpu.mp4", False)
final.unir_tramos(d / "tarjeta.txt", d / "master.m4a", d / "tarjeta.mp4", False)`
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', '-c', codigo], { cwd: dir, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), '[True, True, False] [False, False, False]')
  for (const video of ['cpu.mp4', 'tarjeta.mp4'])
    for (const [i, g] of vistos(video).entries())
      assert.ok(Math.abs(g - GRISES[i]) <= 3, `${video}: un gris ${GRISES[i]} se ve ${g}`)
  assert.equal(huella(), antes.huella)
  assert.deepEqual(audio('cpu-1.mov'), antes.audio)
})
