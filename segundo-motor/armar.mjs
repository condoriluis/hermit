// Deja en `salida/` lo que cada motor necesita: `public/` para Remotion y una carpeta por video para HyperFrames. El
// material sale del repo (el icono y las fuentes de video-base); la voz y la música son tonos que hace FFmpeg.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FUENTES, videos } from './datos.mjs'
import { composicion } from './hyperframes/composicion.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const REPO = join(AQUI, '..')
export const SALIDA = join(AQUI, 'salida')
export const PUBLICA = join(SALIDA, 'public')
export const proyecto = (id) => join(SALIDA, 'hyperframes', id)

const tono = (expresion, filtro, archivo) =>
  execFileSync('ffmpeg', [
    ...['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc=exprs='${expresion}':s=48000:d=60`],
    ...['-af', filtro, '-ac', '2', '-fflags', '+bitexact', '-flags:a', '+bitexact', archivo]
  ])

export function armar() {
  mkdirSync(PUBLICA, { recursive: true })
  copyFileSync(join(REPO, 'assets', 'icon.png'), join(PUBLICA, 'icono.png'))
  for (const f of Object.values(FUENTES))
    copyFileSync(join(REPO, 'skills', 'video-base', 'assets', 'fonts', f), join(PUBLICA, f))
  // «Voz»: un tono grave con sílabas (4 por segundo) y pausas. «Música»: un acorde que respira.
  if (!existsSync(join(PUBLICA, 'voz.wav')))
    tono(
      '0.5*sin(2*PI*(150+20*sin(2*PI*0.7*t))*t)*abs(sin(2*PI*2*t))*gt(mod(t,5),0.6)',
      'lowpass=2000',
      join(PUBLICA, 'voz.wav')
    )
  if (!existsSync(join(PUBLICA, 'musica.wav')))
    tono(
      '0.2*(sin(2*PI*220*t)+sin(2*PI*277.2*t)+sin(2*PI*329.6*t))*(0.7+0.3*sin(2*PI*0.5*t))',
      'afade=t=out:st=57:d=3',
      join(PUBLICA, 'musica.wav')
    )
  for (const v of videos()) {
    const carpeta = proyecto(v.id)
    mkdirSync(join(carpeta, 'assets'), { recursive: true })
    for (const f of ['icono.png', ...Object.values(FUENTES), ...v.audios.map((a) => a.src)])
      copyFileSync(join(PUBLICA, f), join(carpeta, 'assets', f))
    writeFileSync(join(carpeta, 'index.html'), composicion(v))
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) armar()
