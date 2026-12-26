// TEMPORAL (#736): cuánto espera cada forma de borrar una carpeta con un programa dentro que sale a los 600 ms.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const op = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }
for (const [n, f] of [['rmSync', (d) => rmSync(d, op)], ['await rm', (d) => rm(d, op)]]) {
  const d = mkdtempSync(join(tmpdir(), 'tmp736-'))
  const p = spawn(process.execPath, ['-e', 'setTimeout(()=>{},600)'], { cwd: d })
  await new Promise((r) => p.once('spawn', r))
  const t = Date.now()
  try { await f(d); console.log(n, 'borra', Date.now() - t, 'ms') } catch (e) { console.log(n, 'FALLA', e.code, Date.now() - t, 'ms') }
}
