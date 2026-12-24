// Masteriza el audio para redes: −14 LUFS integrados y true peak ≤ −1 dBTP, en WAV de 48 kHz, 24 bits y estéreo.
const USO = `
Uso:
  node masterizar.mjs <entrada> <salida.wav> [--lufs -14] [--pico -1]

La entrada puede ser cualquier archivo con audio (WAV crudo, MP3, un MP4). Ajusta la ganancia y limita el pico con
sobremuestreo (el true peak es entre muestras), mide y repite hasta clavar las dos cifras.
Quita lo de debajo de 30 Hz: retumbe que el móvil no reproduce y que se come el margen.
Lo que no se puede medir (el silencio, o un golpe de menos de 0,4 s) no se masteriza: deja la salida con el volumen
de la entrada y sale con el código 3.
Lo muy dinámico (golpes cortos y fuertes) puede no llegar al volumen sin pasar del pico: deja lo más cercano que
lo respeta y sale con el código 4. Con cualquier otro fallo, el 1.
`
import { copyFileSync, renameSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ffmpeg, opciones, sonoridad, uso } from './ffmpeg.mjs'

// Algunas compilaciones de FFmpeg (como las de Homebrew en macOS) no traen soxr. Se prueba antes de usarlo;
// si no está disponible, la vuelta a 48 kHz usa el remuestreador de serie y se comprueban las mismas medidas.
const conSoxr = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '0.05',
  '-af', 'aresample=48000:resampler=soxr', '-f', 'null', '-']).status === 0

/**
 * Pone el temporal en su sitio. Si el estudio de Hermit está reproduciendo la salida, Windows no deja renombrar encima
 * (EPERM o EBUSY): se reintenta un momento y, si sigue abierta, se copia encima, que sí se puede, y se borra el temporal.
 */
function reemplazar(tmp, salida) {
  for (let i = 0; ; i++) {
    try {
      return renameSync(tmp, salida)
    } catch (e) {
      if (e.code !== 'EPERM' && e.code !== 'EBUSY') throw e
      if (i === 4) break
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
    }
  }
  copyFileSync(tmp, salida)
  rmSync(tmp, { force: true })
}

const o = opciones()
uso(o, 2, USO)
const entrada = resolve(o._[0])
const salida = resolve(o._[1])
const objetivo = Number(o.lufs ?? -14)
const techo = Number(o.pico ?? -1)

const antes = sonoridad(entrada)
// El medidor (ebur128) no baja de −70 LUFS: es lo que da el silencio digital, y también lo que no llega a su puerta o
// dura menos que su ventana de 0,4 s. Con esa cifra no hay ganancia que calcular. La salida se deja igual, en el formato
// del master, para quien siga con ella (`unir.py`, `video-clips`).
const PISO = -70
if (!(antes.lufs > PISO)) {
  const tal = salida + '.tmp.wav'
  ffmpeg(['-v', 'error', '-i', entrada, '-vn', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s24le', tal])
  reemplazar(tal, salida)
  console.error(antes.pico > PISO
    ? 'Lo que suena no se puede medir: dura menos de 0,4 s o es demasiado bajo. Queda sin masterizar.'
    : 'La entrada está en silencio: no hay nada que masterizar.')
  process.exit(3)
}

// El limitador va a 192 kHz para ver los picos entre muestras; deja 0,3 dB de margen a la vuelta a 48 kHz.
let ganancia = objetivo - antes.lufs
let limite = techo - 0.3
let medida
const tmp = salida + '.tmp.wav'
// La vuelta más cercana al objetivo que respeta el pico: subir más puede alejarla, al meter el fondo en la cuenta.
const cercana = salida + '.cercana.wav'
let mejor
for (let i = 0; i < 6; i++) {
  const lin = Math.min(1, Math.max(0.0625, 10 ** (limite / 20)))
  ffmpeg(['-v', 'error', '-i', entrada, '-vn', '-af',
    `highpass=f=30,volume=${ganancia.toFixed(2)}dB,aresample=192000,alimiter=limit=${lin.toFixed(4)}:attack=1:release=60:level=false,aresample=48000${conSoxr ? ':resampler=soxr' : ''}`,
    '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s24le', tmp])
  medida = sonoridad(tmp)
  const faltan = objetivo - medida.lufs
  const sobra = medida.pico - techo
  if (Math.abs(faltan) <= 0.3 && sobra <= 0) break
  if (sobra <= 0 && (!mejor || Math.abs(faltan) < Math.abs(objetivo - mejor.lufs))) {
    copyFileSync(tmp, cercana)
    mejor = medida
  }
  // El limitador se come volumen: se sube la ganancia lo que falte; si el pico se pasa, se baja el techo.
  ganancia += faltan
  if (sobra > 0) limite -= sobra + 0.1
}
const cumple = (m) => Math.abs(objetivo - m.lufs) <= 0.5 && m.pico <= techo + 0.05
if (!cumple(medida) && mejor) {
  medida = mejor
  copyFileSync(cercana, tmp)
}
rmSync(cercana, { force: true })
reemplazar(tmp, salida)
console.log(`${salida}`)
console.log(`antes ${antes.lufs.toFixed(1)} LUFS, pico ${antes.pico.toFixed(1)} dBTP → ahora ${medida.lufs.toFixed(1)} LUFS, pico ${medida.pico.toFixed(1)} dBTP`)
if (!cumple(medida)) {
  console.error(`No llegó a ${objetivo} LUFS con el pico ≤ ${techo} dBTP: queda en ${medida.lufs.toFixed(1)}. Si la mezcla es muy dinámica, comprímela antes.`)
  process.exit(mejor ? 4 : 1)
}
