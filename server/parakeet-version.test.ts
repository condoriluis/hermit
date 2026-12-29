import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'

const PYTHON = process.platform === 'win32' ? 'python' : 'python3'
const skip = spawnSync(PYTHON, ['--version']).status !== 0 && 'sin Python'

test('Parakeet se pide por una versión que sigue en Hugging Face, sin que quien lo tiene lo baje otra vez', {
  skip
}, () => {
  const r = spawnSync(
    PYTHON,
    [
      '-B',
      '-c',
      `
import json, sys
from pathlib import Path
from unittest.mock import MagicMock
sys.path.insert(0, sys.argv[1])
hub = sys.modules["huggingface_hub"] = MagicMock()
import modelos_transcripcion as m
m.PARAKEET.download(Path("modelos"))
print(json.dumps({
    "carpeta": m.PARAKEET.folder(Path("modelos")).name,
    "versiones": sorted({c.kwargs["revision"] for c in hub.hf_hub_download.call_args_list}),
    "destinos": sorted({c.kwargs["local_dir"].name for c in hub.hf_hub_download.call_args_list}),
}))`,
      join(import.meta.dirname, '..', 'python', 'procesos')
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), {
    // La carpeta de siempre: con otro nombre, 670 MB de nuevo para quien ya lo tiene.
    carpeta: 'parakeet-tdt-0.6b-v3-8f23f0c0',
    // La de la etiqueta `onnx-asr-v0.13`. La que se pedía antes la borraron: contesta «Entry not found».
    versiones: ['a332dd0b85e0d8c8486ef1b833aea3e89213d725'],
    destinos: ['parakeet-tdt-0.6b-v3-8f23f0c0']
  })
})
