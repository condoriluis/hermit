// TEMPORAL (#736): apunta cada proceso que Node cierra y cada `taskkill`.
import cp from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const quien = process.argv[1] ?? ''
const apunta = (o) => {
  try {
    appendFileSync(process.env.TMP736, JSON.stringify({ t: Date.now() / 1000, de: process.pid, quien, ...o }) + '\n')
  } catch {}
}
const kill = process.kill
process.kill = function (pid, senal) {
  const r = kill.call(process, pid, senal)
  if (senal !== 0) apunta({ que: 'process.kill', pid })
  return r
}
const deHijo = cp.ChildProcess.prototype.kill
cp.ChildProcess.prototype.kill = function (s) {
  const r = deHijo.call(this, s)
  if (r) apunta({ que: 'hijo.kill', pid: this.pid })
  return r
}
for (const n of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
  const o = cp[n]
  cp[n] = function (p, a, ...m) {
    if (/taskkill|powershell/i.test(String(p))) apunta({ que: `${n} ${p}`, pid: Number(a?.[1]) || 0, args: String(a).slice(0, 300) })
    return o.call(this, p, a, ...m)
  }
}
syncBuiltinESMExports()
