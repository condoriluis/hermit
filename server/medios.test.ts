import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { promisify } from 'node:util'
import {
  duracion,
  duracionDelVideo,
  duracionEInicio,
  leerAudio,
  leerDuracion,
  leerDuracionDelVideo,
  leerDuracionEInicio,
  leerTamano,
  leerTamanoYDuracion,
  pythonDelSistema,
  rutaPython,
  tamanoDelVideo,
  tamanoYDuracion,
  tieneAudio,
  type Tamano
} from './medios.ts'
import { rutaPythonHermit } from './requisitos.ts'

const execFileP = promisify(execFile)

/*
 * Las copias que había antes de `medios.ts` (Spec 3), tal cual, para comprobar que lo nuevo contesta lo mismo. Las
 * funciones de lectura se comparan sobre muchas salidas posibles de ffprobe; las preguntas enteras, con archivos de
 * verdad que hace FFmpeg (si no está instalado, esos tests se saltan).
 */
const antes = {
  // server/recortes.ts (`duracionAudio`)
  duracionAudio: (ruta: string) => {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ruta], {
      encoding: 'utf8'
    })
    return Math.max(0, Number((r.stdout ?? '').trim()) || 0)
  },
  // server/recortes.ts (`probeDuracion`)
  probeDuracion: (ruta: string) => {
    const r = spawnSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=duration:format=duration',
        '-of',
        'default=nw=1:nk=1',
        ruta
      ],
      { encoding: 'utf8' }
    )
    const nums = (r.stdout ?? '')
      .split(/\s+/)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0)
    return nums[0] ?? 0
  },
  // server/recortes.ts (`formaDe`)
  formaDe: (video: string): 'vertical' | 'horizontal' => {
    const r = spawnSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', video],
      { encoding: 'utf8' }
    )
    const [w, h] = (r.stdout ?? '').trim().split(',').map(Number)
    return h > w ? 'vertical' : 'horizontal'
  },
  // server/previas.ts, server/video-de-imagen.ts (`duracionDe`), server/youtube-recomendar.ts
  duracion: async (ruta: string) => {
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      ruta
    ])
    return Number(stdout.trim())
  },
  // server/video-de-imagen.ts (`tamano`)
  tamano: async (ruta: string) => {
    try {
      const { stdout } = await execFileP('ffprobe', [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height',
        '-of',
        'csv=p=0',
        ruta
      ])
      const [w, h] = stdout.trim().split(',').map(Number)
      return w > 0 && h > 0 ? { w, h } : undefined
    } catch {
      return undefined
    }
  },
  // server/redes/index.ts (`forma`)
  forma: (salida: string) => {
    const [w, h] = salida.trim().split(',').map(Number)
    return !w || !h ? null : h > w ? 'vertical' : w / h <= 1.02 ? 'cuadrado' : 'horizontal'
  },
  // server/youtube-catalogo.ts (`formaYoutube`)
  formaYoutube: (stdout: string) => {
    const j = JSON.parse(stdout) as {
      streams?: { width: number; height: number }[]
      format?: { duration?: string }
    }
    const stream = j.streams?.[0]
    return {
      formato:
        !stream?.width || !stream.height ? 'desconocido' : stream.height >= stream.width ? 'vertical' : 'horizontal',
      duracion: Number(j.format?.duration) || 0
    }
  },
  // server/video-de-imagen.ts (la pista subida)
  esAudio: async (destino: string) => {
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'csv=p=0',
      destino
    ])
    return stdout.includes('audio')
  },
  // server/en-vivo.ts (`hayAudio`)
  hayAudio: (archivo: string) => {
    const r = spawnSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', archivo],
      { encoding: 'utf8' }
    )
    return (r.stdout ?? '').includes('audio')
  },
  // server/en-vivo.ts (`sonda`)
  sonda: (stdout: string | null) => {
    try {
      const f = JSON.parse(stdout as string).format ?? {}
      return { dur: Number(f.duration) || 0, inicio: Number(f.start_time) || 0 }
    } catch {
      return { dur: 0, inicio: 0 }
    }
  },
  // server/index.ts (2), server/etapas.ts, server/flow/recorte.ts
  python: () => rutaPythonHermit() ?? (process.platform === 'win32' ? 'python' : 'python3')
}

/**
 * Lo que hacen ahora los llamadores con lo que devuelve `medios.ts`, para compararlo con lo de antes. Los que antes
 * preguntaban de forma síncrona (`recortes.ts`, `en-vivo.ts`) esperan la promesa y, si ffprobe falla, siguen con lo
 * que daba entonces una salida vacía.
 */
const ahora = {
  duracionAudio: async (ruta: string) => Math.max(0, (await duracion(ruta).catch(() => 0)) || 0),
  probeDuracion: (ruta: string) => duracionDelVideo(ruta).catch(() => 0),
  formaDe: async (video: string) => {
    const { w, h } = await tamanoDelVideo(video).catch(() => ({ w: 0, h: 0 }))
    return h > w ? 'vertical' : 'horizontal'
  },
  hayAudio: (archivo: string) => tieneAudio(archivo).catch(() => false),
  sonda: (ruta: string) => duracionEInicio(ruta).catch(() => ({ dur: 0, inicio: 0 })),
  tamano: async (ruta: string) => {
    try {
      const { w, h } = await tamanoDelVideo(ruta)
      return w > 0 && h > 0 ? { w, h } : undefined
    } catch {
      return undefined
    }
  },
  forma: ({ w, h }: Tamano) => (!w || !h ? null : h > w ? 'vertical' : w / h <= 1.02 ? 'cuadrado' : 'horizontal'),
  formaYoutube: (stdout: string) => {
    const { w, h, duracion } = leerTamanoYDuracion(stdout)
    return { formato: !w || !h ? 'desconocido' : h >= w ? 'vertical' : 'horizontal', duracion }
  }
}

const CSV_DURACION = ['12.345000', '12.345000\n', '  7\r\n', '0', '0.000000', '', '\n', 'N/A', 'N/A\n', '-3.5', 'abc']
const CSV_TAMANO = [
  '1080,1920',
  '1080,1920\n',
  '1920,1080\r\n',
  '1080,1080',
  '1080,1060',
  '1080,1050',
  '0,0',
  '',
  '\n',
  '1080',
  '1080,',
  ',1920',
  'N/A,N/A',
  '1080,1920,\n',
  '1080,1920\n720,1280'
]
const LINEAS_DURACION = [
  '12.500000\n12.520000\n',
  'N/A\n12.520000\n',
  '0.000000\n9\n',
  '\n',
  '',
  'N/A\nN/A\n',
  '-1\n4.2',
  '  3.3  \r\n'
]
const JSON_TAMANO = [
  '{"programs":[],"streams":[{"width":1080,"height":1920}],"format":{"duration":"12.5"}}',
  '{"streams":[{"width":1920,"height":1080}],"format":{"duration":"60.000000"}}',
  '{"streams":[{"width":1080,"height":1080}],"format":{}}',
  '{"streams":[],"format":{"duration":"3"}}',
  '{"format":{"duration":"N/A"}}',
  '{"streams":[{"width":0,"height":1920}]}',
  '{}'
]
const JSON_SONDA = [
  '{"format":{"duration":"12.5","start_time":"1.400000"}}',
  '{"format":{"duration":"N/A","start_time":"N/A"}}',
  '{"format":{}}',
  '{}',
  'null',
  '',
  'no es json',
  '{"format":null}'
]

test('leerDuracion lee la duración igual que las cuatro copias de antes', () => {
  for (const s of CSV_DURACION) {
    assert.deepEqual(leerDuracion(s), Number(s.trim()), JSON.stringify(s))
    assert.equal(Math.max(0, leerDuracion(s) || 0), Math.max(0, Number(s.trim()) || 0), JSON.stringify(s))
  }
})

test('leerDuracionDelVideo toma la primera duración positiva, como `probeDuracion`', () => {
  const vieja = (salida: string) =>
    salida
      .split(/\s+/)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0)[0] ?? 0
  for (const s of [...LINEAS_DURACION, ...CSV_DURACION])
    assert.equal(leerDuracionDelVideo(s), vieja(s), JSON.stringify(s))
})

test('leerTamano da la misma forma en recortes, video-de-imagen y redes', () => {
  for (const s of CSV_TAMANO) {
    const [w, h] = s.trim().split(',').map(Number)
    assert.deepEqual(leerTamano(s), { w, h }, JSON.stringify(s))
    assert.equal(ahora.forma(leerTamano(s)), antes.forma(s), JSON.stringify(s))
    const { w: a, h: b } = leerTamano(s)
    assert.equal(b > a ? 'vertical' : 'horizontal', h > w ? 'vertical' : 'horizontal', JSON.stringify(s))
    assert.deepEqual(a > 0 && b > 0 ? { w: a, h: b } : undefined, w > 0 && h > 0 ? { w, h } : undefined)
  }
})

test('leerTamanoYDuracion da la misma forma que `formaYoutube` y lanza igual si no es JSON', () => {
  for (const s of JSON_TAMANO) assert.deepEqual(ahora.formaYoutube(s), antes.formaYoutube(s), s)
  for (const s of ['', 'no es json', '{"streams":']) {
    assert.throws(() => antes.formaYoutube(s))
    assert.throws(() => leerTamanoYDuracion(s))
  }
})

test('leerAudio ve una pista de audio donde la veían en-vivo y video-de-imagen', () => {
  for (const s of ['audio\n', 'audio\naudio\n', 'video\n', '', 'audio', 'data\naudio']) {
    assert.equal(leerAudio(s), s.includes('audio'), JSON.stringify(s))
  }
})

test('leerDuracionEInicio contesta lo mismo que `sonda`, también con JSON roto o vacío', () => {
  for (const s of JSON_SONDA) assert.deepEqual(leerDuracionEInicio(s), antes.sonda(s), JSON.stringify(s))
  // Sin ffprobe, `spawnSync` deja `stdout` en null: antes eso también daba ceros.
  assert.deepEqual(antes.sonda(null), { dur: 0, inicio: 0 })
})

test('el Python del sistema es `python` en Windows y `python3` en lo demás', () => {
  assert.equal(pythonDelSistema('win32'), 'python')
  for (const p of ['linux', 'darwin', 'freebsd'] as const) assert.equal(pythonDelSistema(p), 'python3')
  assert.equal(rutaPython(), antes.python())
})

/* ---------- Con FFmpeg de verdad ---------- */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const archivos: Record<string, string> = {}
let carpeta = ''

before(() => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-medios-'))
  const hacer = (nombre: string, args: string[]) => {
    archivos[nombre] = join(carpeta, nombre)
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args, archivos[nombre]])
    assert.equal(r.status, 0, String(r.stderr))
  }
  const video = (tam: string) => ['-f', 'lavfi', '-i', `testsrc=size=${tam}:rate=10:duration=1.5`]
  const sonido = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5']
  hacer('vertical-con-audio.mp4', [...video('108x192'), ...sonido, '-shortest', '-pix_fmt', 'yuv420p'])
  hacer('horizontal-mudo.mp4', [...video('192x108'), '-pix_fmt', 'yuv420p'])
  hacer('cuadrado.mp4', [...video('120x120'), '-pix_fmt', 'yuv420p'])
  hacer('pista.wav', sonido)
  hacer('corrido.ts', [...video('64x64'), ...sonido, '-output_ts_offset', '5', '-shortest'])
  // Lo que ffprobe no sabe leer: un MP4 a medio bajar y un archivo que no es video.
  archivos['cortado.mp4'] = join(carpeta, 'cortado.mp4')
  writeFileSync(archivos['cortado.mp4'], readFileSync(archivos['vertical-con-audio.mp4']).subarray(0, 600))
  archivos['roto.mp4'] = join(carpeta, 'roto.mp4')
  writeFileSync(archivos['roto.mp4'], Buffer.alloc(2000, 7))
  archivos['no-existe.mp4'] = join(carpeta, 'no-existe.mp4')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

test('con archivos de verdad, lo que antes se preguntaba sin soltar el servidor contesta lo mismo', {
  skip: !hayFfmpeg
}, async () => {
  for (const ruta of Object.values(archivos)) {
    assert.equal(await ahora.duracionAudio(ruta), antes.duracionAudio(ruta), ruta)
    assert.equal(await ahora.probeDuracion(ruta), antes.probeDuracion(ruta), ruta)
    assert.equal(await ahora.formaDe(ruta), antes.formaDe(ruta), ruta)
    assert.equal(await ahora.hayAudio(ruta), antes.hayAudio(ruta), ruta)
    const r = spawnSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration,start_time', '-of', 'json', ruta],
      { encoding: 'utf8' }
    )
    assert.deepEqual(await ahora.sonda(ruta), antes.sonda(r.stdout), ruta)
  }
  assert.equal(await ahora.formaDe(archivos['vertical-con-audio.mp4']), 'vertical')
  assert.equal(await ahora.hayAudio(archivos['horizontal-mudo.mp4']), false)
  assert.ok((await duracionEInicio(archivos['corrido.ts'])).inicio >= 5)
  await assert.rejects(duracionDelVideo(archivos['roto.mp4']))
})

test('lo que contesta ffprobe se guarda por ruta, tamaño y fecha del archivo', { skip: !hayFfmpeg }, async () => {
  // Dos videos de distinta duración y del mismo tamaño (el MP4 aguanta ceros al final).
  const corto = readFileSync(archivos['horizontal-mudo.mp4'])
  const largo = readFileSync(archivos['corrido.ts'])
  const n = Math.max(corto.length, largo.length)
  const relleno = (b: Buffer) => Buffer.concat([b, Buffer.alloc(n - b.length)])
  const uno = join(carpeta, 'uno.mp4')
  const otro = join(carpeta, 'otro.ts')
  writeFileSync(uno, relleno(corto))
  writeFileSync(otro, relleno(largo))
  const fecha = new Date('2026-01-02T03:04:05Z')
  utimesSync(uno, fecha, fecha)
  const antesDeCambiar = await duracion(uno)
  // Las que llegan juntas esperan la misma respuesta.
  assert.deepEqual(await Promise.all([duracion(uno), duracion(uno)]), [antesDeCambiar, antesDeCambiar])
  // Otro contenido con el mismo tamaño y la misma fecha: se contesta lo guardado, sin abrirlo.
  copyFileSync(otro, uno)
  utimesSync(uno, fecha, fecha)
  assert.equal(await duracion(uno), antesDeCambiar)
  // Con otra fecha, se vuelve a preguntar.
  const despues = new Date('2026-01-02T03:04:06Z')
  utimesSync(uno, despues, despues)
  assert.equal(await duracion(uno), await duracion(otro))
  assert.notEqual(await duracion(uno), antesDeCambiar)
})

test('con archivos de verdad, las preguntas asíncronas contestan o fallan igual que antes', {
  skip: !hayFfmpeg
}, async () => {
  const igual = async <T>(nuevo: () => Promise<T>, viejo: () => Promise<T>, ruta: string) => {
    const [a, b] = await Promise.allSettled([nuevo(), viejo()])
    assert.equal(a.status, b.status, ruta)
    if (a.status === 'fulfilled' && b.status === 'fulfilled') assert.deepEqual(a.value, b.value, ruta)
  }
  for (const ruta of Object.values(archivos)) {
    await igual(
      () => duracion(ruta),
      () => antes.duracion(ruta),
      ruta
    )
    await igual(
      () => duracion(ruta, { timeout: 15_000, windowsHide: true }),
      () => antes.duracion(ruta),
      ruta
    )
    await igual(
      () => ahora.tamano(ruta),
      () => antes.tamano(ruta),
      ruta
    )
    await igual(
      () => tieneAudio(ruta),
      () => antes.esAudio(ruta),
      ruta
    )
    await igual(
      async () => ahora.forma(await tamanoDelVideo(ruta)),
      async () => {
        const { stdout } = await execFileP('ffprobe', [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height',
          '-of',
          'csv=p=0',
          ruta
        ])
        return antes.forma(stdout)
      },
      ruta
    )
    await igual(
      async () => {
        const { w, h, duracion } = await tamanoYDuracion(ruta, { timeout: 15_000, windowsHide: true })
        return { formato: !w || !h ? 'desconocido' : h >= w ? 'vertical' : 'horizontal', duracion }
      },
      async () => {
        const { stdout } = await execFileP(
          'ffprobe',
          [
            '-v',
            'error',
            '-select_streams',
            'v:0',
            '-show_entries',
            'stream=width,height:format=duration',
            '-of',
            'json',
            ruta
          ],
          { timeout: 15_000, windowsHide: true }
        )
        return antes.formaYoutube(stdout)
      },
      ruta
    )
  }
  await assert.rejects(duracion(archivos['no-existe.mp4']))
  assert.equal(ahora.forma({ w: 1080, h: 1080 }), 'cuadrado')
})
