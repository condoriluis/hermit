/**
 * La parte de `npm run medir-editor` de los proxies (Spec 14, fase C): cuánto tardan en hacerse los del proyecto de
 * medida y cuánto se detiene el servidor mientras, y cuánto tarda buscar un cuadro en la fuente y en su proxy, que es
 * lo que espera la vista previa al recorrer la línea de tiempo.
 *
 * Buscar un cuadro se mide con FFmpeg (`-ss` antes de `-i`, como busca el navegador: desde el cuadro clave anterior
 * hasta el pedido) y su `-benchmark`, que no cuenta lo que tarda en arrancar el programa. Es la decodificación que hace
 * Chromium, sin la de la página; en la app se suma lo que tarde en pintarlo.
 */
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { carpetaProxies } from '../server/proxies.ts'
import type { Lazo, Paso } from './editor-de-prueba.ts'

const execFileP = promisify(execFile)

/** Lo que tarda FFmpeg en tener el cuadro del segundo `t` de `video`, en ms. */
async function buscar(video: string, t: number): Promise<number> {
  const args = ['-nostdin', '-hide_banner', '-nostats', '-benchmark', '-ss', t.toFixed(3), '-i', video]
  const { stderr } = await execFileP('ffmpeg', [...args, '-an', '-frames:v', '1', '-f', 'null', '-'])
  const rtime = /rtime=([\d.]+)s/.exec(String(stderr))
  if (!rtime) throw new Error(`FFmpeg no dijo cuánto tardó en ${video}`)
  return Number(rtime[1]) * 1000
}

/** Los proxies del proyecto y la búsqueda de cuadros, como pasos de la tabla de `medir-editor`. */
export async function medirProxies(base: string, proyecto: string, lazo: Lazo): Promise<{ pasos: Paso[] }> {
  const q = `proyecto=${encodeURIComponent(proyecto)}`
  const pasos: Paso[] = []
  await lazo.paso()
  const t0 = performance.now()
  let lista: { proxies: Record<string, string>; faltan: number }
  for (;;) {
    const r = await fetch(`${base}/api/recortes/proxies?${q}`)
    if (!r.ok) throw new Error(`/api/recortes/proxies: ${r.status}`)
    lista = await r.json()
    if (!lista.faltan) break
    await new Promise((listo) => setTimeout(listo, 100))
  }
  pasos.push({
    nombre: `Los ${Object.keys(lista.proxies).length} proxies, en segundo plano`,
    ms: performance.now() - t0,
    bloqueo: (await lazo.paso()).max
  })

  // Uno de cada cuatro clips, en cuatro puntos: los del final son los que más lejos quedan de un cuadro clave.
  const fuentes = Object.keys(lista.proxies)
    .sort()
    .filter((_, i) => i % 4 === 0)
  const fuente: number[] = []
  const proxy: number[] = []
  for (const f of fuentes) {
    const v = new URL(lista.proxies[f], base).searchParams.get('v')
    const archivo = join(carpetaProxies(proyecto), `${v}.mp4`)
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      f
    ])
    const dur = Number(String(stdout).trim())
    for (const k of [0.3, 0.55, 0.8, 0.97]) {
      fuente.push(await buscar(f, dur * k))
      proxy.push(await buscar(archivo, dur * k))
    }
  }
  const orden = (a: number[]) => [...a].sort((x, y) => x - y)
  const mediana = (a: number[]) => orden(a)[Math.floor(a.length / 2)]
  const peor = (a: number[]) => orden(a).at(-1) ?? Number.NaN
  const n = fuente.length
  pasos.push(
    { nombre: `Buscar un cuadro en la fuente (mediana de ${n})`, ms: mediana(fuente), bloqueo: Number.NaN },
    { nombre: 'Buscar un cuadro en la fuente (el peor)', ms: peor(fuente), bloqueo: Number.NaN },
    { nombre: `Buscar un cuadro en el proxy (mediana de ${n})`, ms: mediana(proxy), bloqueo: Number.NaN },
    { nombre: 'Buscar un cuadro en el proxy (el peor)', ms: peor(proxy), bloqueo: Number.NaN }
  )
  return { pasos }
}
