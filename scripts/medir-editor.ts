// Mide el Editor (Spec 14) con un proyecto fijo de 20 clips que se hace al momento con FFmpeg, y saca una tabla para
// pegar en el PR: cuánto tarda cada petición del Editor y cuánto se detiene el servidor mientras. Ver
// docs/agents/rendimiento.md y `scripts/editor-de-prueba.ts`.
//
//   npm run medir-editor                 hace el proyecto en una carpeta temporal, mide y la borra
//   npm run medir-editor -- --conservar  deja la carpeta (dice dónde)
//
// La API corre en otro proceso: así el hilo que se mide es solo el del servidor, sin el trabajo de quien pide.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type Bloqueo,
  CLIPS,
  crearLazo,
  hacerProyecto,
  type Lazo,
  recorrer,
  servirEditor,
  tabla
} from './editor-de-prueba.ts'
import { medirProxies } from './proxies-de-prueba.ts'

type Mensaje = { base?: string; id?: number; bloqueo?: Bloqueo }

if (process.argv[2] === '--servir') {
  // El proceso que atiende: contesta cuánto se detuvo su hilo cuando se lo piden.
  const lazo = crearLazo()
  const { base } = await servirEditor(process.argv[3])
  process.on('message', (m: { id: number; lazo: 'paso' | 'total' }) => {
    process.send?.({ id: m.id, bloqueo: lazo[m.lazo]() })
  })
  process.send?.({ base })
} else {
  if (spawnSync('ffmpeg', ['-version']).error || spawnSync('ffprobe', ['-version']).error) {
    console.error('Hace falta FFmpeg (ffmpeg y ffprobe en el PATH) para hacer los clips de prueba.')
    process.exit(1)
  }
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-medir-editor-'))
  let hijo: ChildProcess | undefined
  try {
    const t0 = performance.now()
    const proyecto = await hacerProyecto(join(carpeta, 'trabajo'))
    console.log(`${CLIPS} clips hechos en ${((performance.now() - t0) / 1000).toFixed(1)} s`)

    const api = spawn(
      process.execPath,
      ['--import', 'tsx', fileURLToPath(import.meta.url), '--servir', join(carpeta, 'trabajo')],
      { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }
    )
    hijo = api
    const espera = new Map<number, (b: Bloqueo) => void>()
    let n = 0
    const base = await new Promise<string>((listo, fallo) => {
      api.on('message', (m: Mensaje) => {
        if (m.base) listo(m.base)
        else if (m.id !== undefined && m.bloqueo) espera.get(m.id)?.(m.bloqueo)
      })
      api.once('exit', (codigo) => fallo(new Error(`La API de medida salió con ${codigo}`)))
    })
    const preguntar = (lazo: 'paso' | 'total') =>
      new Promise<Bloqueo>((listo) => {
        const id = n++
        espera.set(id, (b) => {
          espera.delete(id)
          listo(b)
        })
        api.send({ id, lazo })
      })
    const lazo: Lazo = { paso: () => preguntar('paso'), total: () => preguntar('total') }

    console.log(`\n${process.platform}, Node ${process.version}\n`)
    const { pasos } = await recorrer(base, proyecto, lazo)
    // Después, ya sin otras peticiones: los proxies de la vista previa (`scripts/proxies-de-prueba.ts`).
    pasos.push(...(await medirProxies(base, proyecto, lazo)).pasos)
    console.log(tabla({ pasos, total: await lazo.total() }))
  } finally {
    hijo?.kill()
    if (process.argv.includes('--conservar')) console.log(`\nEl proyecto sigue en ${carpeta}`)
    else rmSync(carpeta, { recursive: true, force: true })
  }
}
