import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { json } from './http.ts'
import { pythonDelSistema } from './medios.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Tres arreglos de estilo de la auditoría de Spec 15 (#164), sobre proyectos sintéticos: sin agente, sin voz ni
 * imágenes generadas.
 *  - «Video explicativo» declara el estilo propio de sus subtítulos, así el Editor los muestra como capa V8 editable.
 *  - «Stickman dibujado» sale a −14 LUFS, como la base y los demás estilos.
 */

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const SKILLS = join(APP, 'skills')
const python = pythonDelSistema()
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const hayPython = !spawnSync(python, ['--version']).error
const sinHerramientas = (!hayFfmpeg && 'sin FFmpeg') || (!hayPython && 'sin Python') || false

const ffmpeg = (args: string[]) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

/** Sonoridad integrada (LUFS) y pico real (dBTP) del audio, con `ebur128` de FFmpeg. */
function sonoridad(archivo: string): { lufs: number; pico: number } {
  const r = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostdin', '-i', archivo, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8' }
  )
  const resumen = r.stderr.slice(r.stderr.lastIndexOf('Summary:'))
  return {
    lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(resumen)?.[1]),
    pico: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(resumen)?.[1])
  }
}

/** El director mínimo que `escribir.mjs` compila: dos escenas, una tarjeta y una frase de tres palabras. */
const DIRECTOR: Record<string, string> = {
  'src/tema.ts': `export const FPS = 30;
export const ANCHO = 1080;
export const ALTO = 1920;
export const SUBTAM = 74;
export const ZONA = { texto: { centro: 1500 } };
export const AZUL = "#2f80ed";
`,
  'src/tiempo.ts': `export const DURACION = 60;
export const PALABRAS = [{ s: 0.2, e: 0.5 }, { s: 0.5, e: 0.9 }, { s: 0.9, e: 1.4 }];
export const FRASES = [{ palabras: [{ i: 0, t: "Esto" }, { i: 1, t: "se", clave: true }, { i: 2, t: "explica" }] }];
export const cuadro = (s: number) => Math.round(s * 30);
`,
  'src/capitulos.ts': `export const temaEn = (_f: number) => ({ color: (_k: string) => "#f9f9f9" });
`,
  'src/director/guion.ts': `export const TRAMOS_ESCENA = [{ escena: "b01", desde: 0, hasta: 30 }, { escena: "b02", desde: 30, hasta: 60 }];
export const SONIDOS = [];
export const PASOS = [{ i: 0, desde: 6, tarjeta: "Paso 1" }];
export const conTarjeta = (_p: unknown) => true;
export const saleTarjeta = (_p: unknown) => 24;
export const etiqueta = (t: string) => t;
`
}

test('«Video explicativo»: declara estiloSubtitulos y el Editor lo marca con subtitulosPropios', {
  skip: sinHerramientas
}, async () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-explicativo-'))
  try {
    const trabajo = join(carpeta, 'trabajo')
    const proyecto = join(trabajo, 'video-explicativo', 'sintetico')
    for (const [ruta, texto] of Object.entries(DIRECTOR)) {
      mkdirSync(dirname(join(proyecto, ruta)), { recursive: true })
      writeFileSync(join(proyecto, ruta), texto)
    }
    writeFileSync(join(proyecto, 'package.json'), '{}\n')
    // El esbuild del proyecto: el de la app, como el node_modules compartido de los proyectos de verdad.
    symlinkSync(join(APP, 'node_modules'), join(proyecto, 'node_modules'), 'junction')
    mkdirSync(join(proyecto, 'out'))
    ffmpeg([
      ...['-f', 'lavfi', '-i', 'testsrc2=size=108x192:rate=30:duration=2'],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
      join(proyecto, 'out', 'sintetico.mp4')
    ])

    // `declarar` de hacer.py, tal cual lo corre el video entero (sin voz, sin render).
    const programa = [
      'import sys',
      `sys.path.insert(0, ${JSON.stringify(join(SKILLS, 'video-explicativo', 'scripts'))})`,
      'import hacer',
      'hacer.declarar({})'
    ].join('\n')
    const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', programa], { cwd: proyecto, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const edicion = JSON.parse(readFileSync(join(proyecto, 'src', 'edicion.json'), 'utf8'))
    assert.deepEqual(edicion.estiloSubtitulos, { posicionY: 0.781, tamano: 74, cajaColor: '#2f80ed' })
    assert.equal(edicion.subtitulos.length, 1)

    // El GET del Editor sobre ese proyecto: los subtítulos son los del estilo, editables por V8.
    const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-explicativo')
    assert.ok(card, 'cards.json no tiene la card video-explicativo')
    const cards = [{ ...card, cwd: join(trabajo, 'video-explicativo') }]
    const { api } = recortes(
      APP,
      () => cards,
      {} as Sessions,
      () => false,
      () => ''
    )
    const servidor = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!(await api(req, res, url))) json(res, 404, { error: 'No existe' })
    })
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
    try {
      const { port } = servidor.address() as AddressInfo
      const respuesta = await fetch(`http://127.0.0.1:${port}/api/recortes?proyecto=${encodeURIComponent(proyecto)}`)
      assert.equal(respuesta.status, 200)
      const doc = await respuesta.json()
      assert.equal(doc.modo, 'post')
      assert.equal(doc.subtitulosPropios, true)
      assert.equal(doc.subtitulos?.[0]?.texto, 'Esto se explica')
    } finally {
      await new Promise<void>((listo) => {
        servidor.close(() => listo())
        servidor.closeAllConnections()
      })
    }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})

for (const copia of ['plantilla', 'ejemplo']) {
  test(`«Stickman dibujado» (${copia}): volumen.mjs deja el short a −14 LUFS con el pico ≤ −1 dBTP`, {
    skip: !hayFfmpeg && 'sin FFmpeg'
  }, () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'hermit-stickman-'))
    try {
      const entrada = join(carpeta, '_sin_volumen.mp4')
      const salida = join(carpeta, 'video.mp4')
      // Un tono bajo (−30 dB) de 6 s con su imagen: lo que sale del render antes del volumen.
      ffmpeg([
        ...['-f', 'lavfi', '-i', 'testsrc2=size=108x192:rate=30:duration=6'],
        ...['-f', 'lavfi', '-i', 'sine=frequency=440:duration=6,volume=-30dB'],
        ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
        entrada
      ])
      const r = spawnSync(
        process.execPath,
        [join(SKILLS, 'video-stickman', copia, 'tools', 'volumen.mjs'), entrada, salida],
        { cwd: carpeta, encoding: 'utf8', env: { ...process.env, HERMIT_SKILLS: SKILLS }, timeout: 120_000 }
      )
      assert.equal(r.status, 0, r.stdout + r.stderr)
      const { lufs, pico } = sonoridad(salida)
      assert.ok(Math.abs(lufs + 14) <= 0.5, `salió a ${lufs} LUFS`)
      assert.ok(pico <= -0.5, `el pico real es ${pico} dBTP`)
      // La entrada se borra, como antes.
      assert.equal(existsSync(entrada), false)
    } finally {
      rmSync(carpeta, { recursive: true, force: true })
    }
  })
}

test('«Stickman dibujado»: el SKILL.md dice −14 LUFS', () => {
  const skill = readFileSync(join(SKILLS, 'video-stickman', 'SKILL.md'), 'utf8')
  assert.doesNotMatch(skill, /−16 LUFS|-16 LUFS/)
  assert.match(skill, /−14 LUFS/)
})
