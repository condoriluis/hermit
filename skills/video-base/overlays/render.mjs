// Renderiza los overlays del editor (subtítulos y textos) a un video con canal alpha (.mov), listo para superponer
// con ffmpeg. Lo llama unir.py:
//
//   node render.mjs <props.json> <salida.mov> [--sin-cache]
//
// props.json lo arma unir.py desde recortes.json: {ancho, alto, fps, duracion, formato, subtitulos,
// subEstilo, textos}. Si falta node_modules se instala una vez (npm install en esta carpeta).
//
// Rápido (Spec 21.B, medidas en docs/agents/rendimiento.md):
// - Caché: si `salida` ya es el video de estas props y de este código (`clave.mjs`), no se toca. `--sin-cache` la salta.
// - Cada estado distinto de la capa (`src/estado.mjs`: qué subtítulo, qué palabra activa, en qué punto va la animación
//   de cada texto) se dibuja una sola vez con Remotion, a PNG. FFmpeg arma la capa entera repitiendo cada PNG los
//   cuadros que dura: la mayoría de los cuadros de una capa de subtítulos repiten el anterior o están vacíos.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { claveOverlays, rutaClave, vigente } from './clave.mjs'
import { estadoDe, firmaDe } from './src/estado.mjs'

const aqui = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(aqui, 'package.json'))

const sinCache = process.argv.includes('--sin-cache')
const [propsPath, salida] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (!propsPath || !salida) {
  console.error('Uso: node render.mjs <props.json> <salida.mov> [--sin-cache]')
  process.exit(2)
}
const avance = (x) => process.stdout.write(`HERMIT_OVERLAY: ${x.toFixed(4)}\n`)

const props = JSON.parse(readFileSync(propsPath, 'utf8'))
if (!sinCache && vigente(props, salida)) {
  avance(1)
  console.log(`Overlays sin cambios, se reutilizan: ${salida}`)
  process.exit(0)
}
// Desde aquí `salida` deja de valer: sin su clave, un render cortado no se toma nunca por bueno.
rmSync(rutaClave(salida), { force: true })

if (!existsSync(join(aqui, 'node_modules', 'remotion'))) {
  console.error('Instalando dependencias de overlays (solo la primera vez)…')
  const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: aqui, stdio: 'inherit', shell: true })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
const clave = claveOverlays(props)

// Los cuadros de la capa, como los cuenta `src/index.tsx` (calculateMetadata), y el estado de cada uno.
const fps = props.fps === 24 || props.fps === 60 ? props.fps : 30
const total = Math.max(1, Math.round((props.duracion || 1) * fps))
const indice = new Map()
/** El primer cuadro de cada estado distinto: el que se dibuja. */
const dibujar = []
/** De cada cuadro, qué estado distinto muestra (su índice en `dibujar`). */
const estadoDeCuadro = new Array(total)
for (let f = 0; f < total; f++) {
  const firma = firmaDe(estadoDe(props, f, fps))
  if (!indice.has(firma)) {
    indice.set(firma, dibujar.length)
    dibujar.push(f)
  }
  estadoDeCuadro[f] = indice.get(firma)
}
console.log(`Overlays: ${dibujar.length} estados distintos en ${total} cuadros`)

const hilos = Math.max(1, Math.min(8, availableParallelism()))

/** La ruta como la lee una lista de FFmpeg (concat). */
const rutaConcat = (ruta) => ruta.replaceAll('\\', '/').replaceAll("'", "'\\''")

async function ffmpeg(args) {
  const r = await new Promise((listo) => {
    const ff = spawn('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { stdio: 'inherit', windowsHide: true })
    ff.on('close', listo)
    ff.on('error', () => listo(1))
  })
  if (r !== 0) throw new Error(`FFmpeg no pudo armar la capa (${r})`)
}

/**
 * Codifica `tramos` seguidos a `destino`: cada PNG los cuadros que dura. Cada PNG entra a `fps` cuadros por segundo y
 * los tiempos salen de los números de cuadro (no de sumar duraciones): ningún cambio cae un cuadro antes o después.
 * QuickTime Animation (qtrle): sin pérdida, con alpha, y solo guarda lo que cambia del cuadro anterior.
 */
async function armar(tramos, destino, lista) {
  const cero = tramos[0].desde
  const us = (f) => Math.round(((f - cero) * 1e6) / fps)
  const lineas = ['ffconcat version 1.0']
  for (const t of tramos)
    lineas.push(`file '${rutaConcat(t.png)}'`, `option framerate ${fps}`, `duration ${(us(t.hasta) - us(t.desde)) / 1e6}`)
  // El último archivo de un concat se repite para que cuente su duración.
  lineas.push(...lineas.slice(-3, -1))
  writeFileSync(lista, `${lineas.join('\n')}\n`)
  const cuadros = String(tramos.at(-1).hasta - cero)
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', lista, '-vf', `fps=${fps}`, '-frames:v', cuadros, '-c:v', 'qtrle', '-pix_fmt', 'argb', destino])
  return destino
}

const { renderFrames, selectComposition } = require('@remotion/renderer')
const { empaquetar } = require(join(aqui, '..', 'scripts', 'remotion.cjs'))
const t0 = performance.now()
const seg = (desde) => `${((performance.now() - desde) / 1000).toFixed(1)} s`
const pngs = mkdtempSync(join(tmpdir(), 'hermit-overlays-'))
const { serveUrl, soltar } = await empaquetar(aqui, { entryPoint: join(aqui, 'src', 'index.tsx') })
try {
  const composition = await selectComposition({ serveUrl, id: 'Overlays', inputProps: props })
  await renderFrames({
    serveUrl,
    composition,
    inputProps: props,
    frames: dibujar,
    // PNG: la captura guarda el alpha.
    imageFormat: 'png',
    imageSequencePattern: 'c-[frame].[ext]',
    outputDir: pngs,
    concurrency: hilos,
    logLevel: 'info',
    onStart: () => {},
    // El avance real lo lee unir.py por stdout y lo pone en la barra del export.
    onFrameUpdate: (hechos) => avance((0.9 * hechos) / dibujar.length),
  })
  console.log(`Overlays: ${dibujar.length} cuadros dibujados en ${seg(t0)}`)
  const t1 = performance.now()
  const archivo = new Map(readdirSync(pngs).map((n) => [Number(/^c-(\d+)\.png$/.exec(n)?.[1]), join(pngs, n)]))

  // Los tramos: cuadros seguidos con el mismo estado, con su PNG.
  const tramos = []
  for (let f = 0; f < total; f++) {
    if (f > 0 && estadoDeCuadro[f] === estadoDeCuadro[f - 1]) tramos.at(-1).hasta = f + 1
    else tramos.push({ png: archivo.get(dibujar[estadoDeCuadro[f]]), desde: f, hasta: f + 1 })
  }
  if (tramos.some((t) => !t.png)) throw new Error('Remotion no dejó todos los cuadros')
  // El codificador de la capa usa un núcleo: se parte en tantos pedazos como núcleos, de tramos enteros, que se codifican
  // a la vez y se juntan sin recodificar.
  const partes = Math.max(1, Math.min(hilos, Math.floor(total / (fps * 2))))
  const pedazos = Array.from({ length: partes }, () => [])
  for (const t of tramos) pedazos[Math.min(partes - 1, Math.floor((t.desde * partes) / total))].push(t)
  const hechos = (
    await Promise.all(
      pedazos
        .filter((p) => p.length)
        .map((p, i) => armar(p, partes === 1 ? salida : join(pngs, `parte-${i}.mov`), join(pngs, `lista-${i}.txt`)))
    )
  ).filter((h) => h !== salida)
  if (hechos.length) {
    const lista = join(pngs, 'partes.txt')
    writeFileSync(lista, hechos.map((h) => `file '${rutaConcat(h)}'`).join('\n'))
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', salida])
  }
  console.log(`Overlays: capa de ${total} cuadros armada en ${seg(t1)}`)
} finally {
  soltar()
  rmSync(pngs, { recursive: true, force: true })
}
writeFileSync(rutaClave(salida), clave)
avance(1)
console.log(`Overlays listos: ${salida}`)
