// TEMPORAL (#736): repite ese export `min` minutos, solo o con algo al lado, y cruza cada cierre con cada FFmpeg.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const [fase, min] = [process.argv[2], Number(process.argv[3])]
const diario = resolve('tmp-736.jsonl')
writeFileSync(diario, '')
const aqui = import.meta.dirname
const env = {
  ...process.env,
  TMP736: diario,
  PYTHONPATH: join(aqui, 'py'),
  NODE_OPTIONS: `--import=${pathToFileURL(join(aqui, 'kills.mjs'))}`
}
const fin = Date.now() + min * 60_000
const corre = (args) =>
  new Promise((ok) => {
    let sale = ''
    const p = spawn(process.execPath, args, { env })
    p.stdout.on('data', (d) => (sale += d))
    p.stderr.on('data', (d) => (sale += d))
    p.on('close', (c) => ok([c, sale]))
  })
const T = ['--import', 'tsx', '--test']
const cuenta = {}
async function bucle(nombre, args, hasta) {
  cuenta[nombre] = [0, 0]
  while (hasta()) {
    const [c, sale] = await corre(args)
    cuenta[nombre][0]++
    if (c) {
      cuenta[nombre][1]++
      if (nombre.startsWith('export') || cuenta[nombre][1] === 1) console.log(`FALLA ${nombre} ${new Date().toISOString()}\n${sale.slice(0, 7000)}`)
    }
  }
}
const quedan = () => Date.now() < fin
const EXPORT = [...T, '--test-name-pattern', 'varios MP4 se edita', 'server/audio-del-maestro.test.ts']
if (fase === 'suite') {
  let acabo = false
  const { globSync } = await import('node:fs')
  const todo = ['server', 'shared', 'web/src', 'electron', 'licencias/src', 'scripts'].flatMap((d) => globSync(`${d}/*.test.ts`).sort())
  await Promise.all([
    corre([...T, ...todo]).then(([c, s]) => {
      acabo = true
      console.log('suite', c, s.slice(s.lastIndexOf('failing tests')).slice(0, 5000))
    }),
    bucle('export', EXPORT, () => !acabo && quedan())
  ])
} else
  await Promise.all([
    bucle('export', EXPORT, quedan),
    ...(fase === 'comando'
      ? [1, 2].map((i) => bucle(`comando${i}`, [...T, 'server/comando.test.ts'], quedan))
      : [])
  ])
console.log('corridas [total, fallan]', JSON.stringify(cuenta))
const d = readFileSync(diario, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
  try { return [JSON.parse(l)] } catch { return [] }
})
const ff = []
for (const e of d) {
  if (e.que === 'nace') ff.push({ ...e, a: e.t, z: Infinity })
  if (e.que === 'acaba') { const x = ff.findLast((f) => f.pid === e.pid && f.z === Infinity); if (x) { x.z = e.t; x.codigo = e.codigo } }
}
const cod = {}
for (const f of ff) cod[f.codigo] = (cod[f.codigo] ?? 0) + 1
console.log('FFmpeg de Python por código', JSON.stringify(cod))
const cierres = d.filter((e) => /kill/.test(e.que))
const por = {}
for (const e of cierres) { const k = `${e.que} ${e.quien?.split(/[\\/]/).pop() ?? ''}`; por[k] = (por[k] ?? 0) + 1 }
console.log('cierres', JSON.stringify(por, null, 1))
for (const e of cierres) for (const f of ff) if (e.pid === f.pid && e.t >= f.a - 0.05 && e.t <= f.z + 0.05)
  console.log('CIERRE DE UN FFMPEG VIVO', JSON.stringify(e), JSON.stringify(f))
for (const f of ff) if (f.codigo) console.log('FFMPEG CON CÓDIGO', JSON.stringify(f))
