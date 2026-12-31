import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * El MP4 del Editor dice de qué colores es (BT.709) también con Media Foundation, el encoder de Windows, que no lo escribe
 * por su cuenta (#816). Donde no hay ese encoder se mira con un video de software sin colores, que es lo que él deja; en
 * un Windows que lo tenga, con él y con su portada. Sin FFmpeg ni Python, se salta.
 */

const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
const python = rutaPython()
const hay = [
  ['ffmpeg', '-version'],
  ['ffprobe', '-version'],
  [python, '--version']
].every(([programa, version]) => !spawnSync(programa, [version]).error)
const carpeta = mkdtempSync(join(tmpdir(), 'exportar-color-'))
after(() => rmSync(carpeta, { recursive: true, force: true }))

function correr(programa: string, args: string[]) {
  const r = spawnSync(programa, args, { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const ffmpeg = (...args: string[]) => correr('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args])
const BARRAS = ['-f', 'lavfi', '-i', 'smptebars=size=320x240:rate=30:duration=0.5']
const abre = (encoder: string) =>
  hay && !spawnSync('ffmpeg', ['-v', 'error', ...BARRAS, '-c:v', encoder, '-f', 'null', '-']).status

/** Con qué codifica el export cada tramo, para ese encoder. */
const reparto = (encoder: string): string[] =>
  JSON.parse(
    correr(python, [
      '-B',
      '-c',
      'import json, sys; sys.path.insert(0, sys.argv[1]); import unir; print(json.dumps(unir.reparto(["-c:v", sys.argv[2]], 30)[1]))',
      SCRIPTS,
      encoder
    ])
  )
const colores = (mp4: string) =>
  correr('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0', '-show_entries'],
    ...['stream=color_space,color_transfer,color_primaries', '-of', 'csv=p=0', mp4]
  ])
/** Los cuadros de un video, ya descodificados: si no cambian, la imagen es la misma. */
const imagen = (mp4: string) => correr('ffmpeg', ['-v', 'error', '-i', mp4, '-f', 'md5', '-'])

for (const [encoder, software] of [
  ['h264_mf', 'libx264'],
  ['hevc_mf', 'libx265']
])
  test(`${encoder}: al video que sale sin colores se los pone el export, sin tocar la imagen`, {
    skip: !abre(software)
  }, () => {
    const sin = join(carpeta, `${encoder}-sin.mp4`)
    const con = join(carpeta, `${encoder}-con.mp4`)
    ffmpeg(
      ...BARRAS,
      '-vf',
      'setparams=colorspace=unknown:color_primaries=unknown:color_trc=unknown',
      '-c:v',
      software,
      sin
    )
    assert.equal(colores(sin), 'unknown,unknown,unknown')
    const args = reparto(encoder)
    const filtro = args.indexOf('-bsf:v')
    assert.notEqual(filtro, -1, `sin quien ponga los colores: ${args.join(' ')}`)
    ffmpeg('-i', sin, '-c', 'copy', ...args.slice(filtro, filtro + 2), con)
    assert.equal(colores(con), 'bt709,bt709,bt709')
    assert.equal(imagen(con), imagen(sin))
  })

// Con libx264, además, para que esta prueba corra entera también donde no hay Media Foundation.
for (const encoder of ['libx264', 'h264_mf', 'hevc_mf'])
  test(`${encoder} de verdad: el MP4 con su portada sale en BT.709`, { skip: !abre(encoder) }, () => {
    const codificar = reparto(encoder)
    const [tramo, final] = ['tramo', 'final'].map((n) => join(carpeta, `${encoder}-${n}.mp4`))
    const audio = join(carpeta, `${encoder}.m4a`)
    const foto = join(carpeta, 'foto.png')
    ffmpeg(...BARRAS, '-frames:v', '1', foto)
    ffmpeg('-f', 'lavfi', '-i', 'sine=d=0.5', '-c:a', 'aac', audio)
    const etiquetas = 'format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv'
    ffmpeg(...BARRAS, '-vf', etiquetas, ...codificar, tramo)
    correr(python, [
      '-B',
      '-c',
      [
        'import json, sys',
        'from pathlib import Path',
        'sys.path.insert(0, sys.argv[1])',
        'import unir',
        'a = sys.argv',
        "p = unir.hacer_portada(Path(a[2]), json.loads(a[7]), 320, 240, 30, unir.Cache(Path(a[6]) / 'cache', True))",
        'unir.juntar([p, Path(a[3])], Path(a[4]), [], Path(a[5]), Path(a[6]), 30)'
      ].join('\n'),
      ...[SCRIPTS, foto, tramo, audio, final, carpeta, JSON.stringify(codificar)]
    ])
    assert.equal(colores(final), 'bt709,bt709,bt709')
  })

test('a los demás encoders el export les pide lo mismo de siempre', { skip: !hay }, () => {
  for (const encoder of ['h264_nvenc', 'h264_qsv', 'h264_videotoolbox', 'hevc_nvenc', 'libx265'])
    assert.deepEqual(reparto(encoder), [
      ...['-c:v', encoder, '-r', '30', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']
    ])
})
