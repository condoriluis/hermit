// El render de Remotion como lo hace Hermit (skills/video-base/scripts/render.cjs): empaqueta en una carpeta que borra,
// abre un Chrome y dibuja con varias pestañas.
//   node remotion/render.mjs <A|B|C> <salida.mp4> <public> <concurrencia> [--perfecto]
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundle } from '@remotion/bundler'
import { openBrowser, renderMedia, selectComposition } from '@remotion/renderer'
import { video } from '../datos.mjs'

const [id, salida, publica, concurrencia, perfecto] = process.argv.slice(2)
const outDir = mkdtempSync(join(tmpdir(), 'motores-remotion-'))
const chromiumOptions = { gl: 'angle' }
const browserExecutable = process.env.MOTORES_CHROME || null
try {
  const serveUrl = await bundle({
    entryPoint: fileURLToPath(new URL('./index.jsx', import.meta.url)),
    publicDir: publica,
    outDir
  })
  const puppeteerInstance = await openBrowser('chrome', { chromiumOptions, browserExecutable, logLevel: 'error' })
  const base = {
    serveUrl,
    chromiumOptions,
    browserExecutable,
    puppeteerInstance,
    logLevel: 'error',
    inputProps: { video: video(id) }
  }
  await renderMedia({
    ...base,
    composition: await selectComposition({ ...base, id: 'Video' }),
    codec: 'h264',
    outputLocation: salida,
    concurrency: Number(concurrencia),
    colorSpace: 'bt709',
    // Lo mismo que la calidad «standard» de HyperFrames: CRF 18, x264 «faster» y captura en JPEG 80.
    ...(perfecto
      ? { imageFormat: 'png', pixelFormat: 'yuv444p', crf: 1, x264Preset: 'ultrafast' }
      : { imageFormat: 'jpeg', jpegQuality: 80, pixelFormat: 'yuv420p', crf: 18, x264Preset: 'faster' })
  })
  await puppeteerInstance.close({ silent: true })
} finally {
  rmSync(outDir, { recursive: true, force: true })
}
