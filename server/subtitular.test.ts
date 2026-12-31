import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// subtitular.py (skills/video-base/scripts) es el Auto-subtítulos del Editor de clips: su resultado va a stdout.
// `revision/transcripcion.json` es la caché de otros estilos (video-top, video-crimen, publicidad...), así que no la toca.
// Aquí sin FFmpeg ni Whisper: `subprocess.run` y `transcribir` son de mentira y se corre su `main()` de verdad.
const script = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts', 'subtitular.py')

test('Auto-subtítulos no pisa la transcripción que otro estilo dejó en revision/', () => {
  const proyecto = mkdtempSync(join(tmpdir(), 'hermit-subtitular-'))
  try {
    mkdirSync(join(proyecto, 'revision'))
    mkdirSync(join(proyecto, 'clips'))
    writeFileSync(join(proyecto, 'clips', 'esc-01.mp4'), '')
    const cache = join(proyecto, 'revision', 'transcripcion.json')
    const antes = '[{"start": 0.0, "end": 1.5, "text": "la voz del estilo"}]\n'
    writeFileSync(cache, antes)
    const programa = [
      'import importlib.util, subprocess, sys, types',
      'falso = types.ModuleType("hermit")',
      'falso.transcribir = lambda wav: {"idioma": "es", "segmentos": [{"start": 0, "end": 2, "text": " hola "}]}',
      'falso.ffmpeg = None',
      'sys.modules["hermit"] = falso',
      'subprocess.run = lambda *a, **k: types.SimpleNamespace(stdout="1.0", returncode=0)',
      `spec = importlib.util.spec_from_file_location("subtitular", ${JSON.stringify(script)})`,
      'mod = importlib.util.module_from_spec(spec)',
      'spec.loader.exec_module(mod)',
      `sys.argv = ["subtitular.py", "--en", ${JSON.stringify(proyecto)}]`,
      'mod.main()'
    ].join('\n')
    const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const salida = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
    assert.deepEqual(salida, { ok: true, idioma: 'es', segmentos: [{ start: 0, end: 2, text: 'hola' }] })
    assert.equal(readFileSync(cache, 'utf8'), antes)
  } finally {
    rmSync(proyecto, { recursive: true, force: true })
  }
})
