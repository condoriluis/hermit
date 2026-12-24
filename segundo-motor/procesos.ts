/** La memoria y la CPU de un programa y de todo lo que lanza (Node, Chrome, FFmpeg), en Windows, Mac y Linux. */
import { type ChildProcess, spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

type Proceso = { pid: number; padre: number; rss: number }
const CADA_MS = 500

/** Los procesos de `raiz` hacia abajo. */
export function arbol(todos: Proceso[], raiz: number): Proceso[] {
  const hijos = Map.groupBy(todos, (p) => p.padre)
  const vistos = new Set<number>()
  const cola = todos.filter((p) => p.pid === raiz)
  for (const p of cola) {
    if (vistos.has(p.pid)) continue
    vistos.add(p.pid)
    cola.push(...(hijos.get(p.pid) ?? []))
  }
  return cola.filter((p, i) => cola.indexOf(p) === i)
}

function deLinux(): Proceso[] {
  const lista: Proceso[] = []
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue
    try {
      const s = readFileSync(`/proc/${d}/stat`, 'utf8')
      const campos = s.slice(s.lastIndexOf(')') + 2).split(' ')
      lista.push({ pid: Number(d), padre: Number(campos[1]), rss: Number(campos[21]) * 4096 })
    } catch {}
  }
  return lista
}

/** Solo Linux: la memoria sin contar dos veces lo que comparten los procesos de Chrome (PSS). */
function pss(pids: number[]): number {
  let total = 0
  for (const pid of pids) {
    try {
      total += Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))?.[1] ?? 0) * 1024
    } catch {}
  }
  return total
}

// Un solo programa que va diciendo la lista: abrir uno por lectura en Windows cuesta más que lo que se mide.
const VIGIA: Partial<Record<NodeJS.Platform, [string, string[]]>> = {
  win32: [
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `while($true){Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,WorkingSetSize|%{"$($_.ProcessId) $($_.ParentProcessId) $($_.WorkingSetSize)"};"fin";Start-Sleep -Milliseconds ${CADA_MS}}`
    ]
  ],
  darwin: [
    '/bin/sh',
    [
      '-c',
      `while :; do ps -axo pid=,ppid=,rss= | awk '{print $1, $2, $3*1024}'; echo fin; sleep ${CADA_MS / 1000}; done`
    ]
  ]
}

export type Memoria = { rss: number; pss?: number; lecturas: number }

/** Mira el árbol de `raiz` hasta que se llame a lo que devuelve, que da los picos. */
export function vigilar(raiz: number): () => Memoria {
  const pico: Memoria = { rss: 0, lecturas: 0 }
  const apuntar = (todos: Proceso[]) => {
    const suyos = arbol(todos, raiz)
    if (!suyos.length) return
    pico.lecturas++
    pico.rss = Math.max(
      pico.rss,
      suyos.reduce((s, p) => s + p.rss, 0)
    )
    if (process.platform === 'linux') pico.pss = Math.max(pico.pss ?? 0, pss(suyos.map((p) => p.pid)))
  }
  if (process.platform === 'linux') {
    const reloj = setInterval(() => apuntar(deLinux()), CADA_MS)
    return () => {
      clearInterval(reloj)
      return pico
    }
  }
  const orden = VIGIA[process.platform]
  if (!orden) throw new Error(`No sé medir la memoria en ${process.platform}.`)
  const vigia: ChildProcess = spawn(orden[0], orden[1], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
  let tanda: Proceso[] = []
  if (vigia.stdout)
    createInterface({ input: vigia.stdout }).on('line', (l) => {
      if (l.trim() === 'fin') {
        apuntar(tanda)
        tanda = []
        return
      }
      const [pid, padre, rss] = l.trim().split(/\s+/).map(Number)
      if (pid) tanda.push({ pid, padre, rss })
    })
  return () => {
    vigia.kill()
    return pico
  }
}
