// Renderiza los overlays del editor (subtítulos y textos) a un ProRes 4444 con canal alpha (.mov),
// listos para superponer con ffmpeg. Lo llama unir.py:
//
//   node render.mjs <props.json> <salida.mov>
//
// props.json lo arma unir.py desde recortes.json: {ancho, alto, fps, duracion, formato, subtitulos,
// subEstilo, textos}. Si falta node_modules se instala una vez (npm install en esta carpeta).

import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(aqui, 'package.json'))

const [propsPath, salida] = process.argv.slice(2)
if (!propsPath || !salida) {
  console.error('Uso: node render.mjs <props.json> <salida.mov>')
  process.exit(2)
}

if (!existsSync(join(aqui, 'node_modules', 'remotion'))) {
  console.error('Instalando dependencias de overlays (solo la primera vez)…')
  const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: aqui, stdio: 'inherit', shell: true })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

const props = JSON.parse(readFileSync(propsPath, 'utf8'))
const { renderMedia, selectComposition } = require('@remotion/renderer')
const { empaquetar } = require(join(aqui, '..', 'scripts', 'remotion.cjs'))

const { serveUrl, soltar } = await empaquetar(aqui, { entryPoint: join(aqui, 'src', 'index.tsx') })
try {
  const composition = await selectComposition({ serveUrl, id: 'Overlays', inputProps: props })
  await renderMedia({
    serveUrl,
    composition,
    inputProps: props,
    codec: 'prores',
    proResProfile: '4444',
    pixelFormat: 'yuva444p10le',
    imageFormat: 'png',
    // La captura por memoria compartida baja los frames a JPEG (sin alpha): hay que apagarla para que el
    // video salga con transparencia real.
    disableSharedMemoryCapture: true,
    outputLocation: salida,
    concurrency: null,
    logLevel: 'info',
    // El avance real del render (0..1) lo lee unir.py por stdout y lo pone en la barra del export: antes esta
    // etapa no reportaba nada y la barra se quedaba clavada mientras Remotion dibujaba toda la capa.
    onProgress: ({ progress }) => {
      process.stdout.write(`HERMIT_OVERLAY: ${progress.toFixed(4)}\n`)
    },
  })
} finally {
  soltar()
}
console.log(`Overlays listos: ${salida}`)
