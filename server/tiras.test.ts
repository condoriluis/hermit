import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { argsHoja, cadaDe, cuadrosDe, cuadrosDeHoja, indicesDe, medidaJpeg, POR_HOJA } from './tiras.ts'

test('cadaDe y cuadrosDe: medio segundo en clips cortos y no más de 300 cuadros en los largos', () => {
  assert.equal(cadaDe(7), 0.5)
  assert.equal(cuadrosDe(7, 0.5), 14)
  assert.equal(cuadrosDe(7.1, 0.5), 15)
  assert.equal(cuadrosDe(0.1, 0.5), 1)
  assert.equal(cadaDe(600), 2)
  assert.equal(cuadrosDe(600, 2), 300)
  assert.ok(cuadrosDe(3600, cadaDe(3600)) <= 300)
  assert.equal(cuadrosDeHoja(80, 0), POR_HOJA)
  assert.equal(cuadrosDeHoja(80, 1), 20)
})

test('argsHoja busca antes de abrir y, en fuentes largas, decodifica solo los cuadros clave', () => {
  const corta = argsHoja({ ruta: 'a.mp4', cada: 0.5, n: 80, soloClave: false }, 1, 'h.jpg')
  assert.ok(corta.indexOf('-ss') < corta.indexOf('-i'))
  assert.equal(corta[corta.indexOf('-ss') + 1], '30.000')
  assert.equal(corta[corta.indexOf('-t') + 1], '10.000')
  assert.match(corta[corta.indexOf('-vf') + 1], /^fps=2\/1,scale=-2:80,.*tile=20x1$/)
  assert.ok(!corta.includes('nokey'))
  const larga = argsHoja({ ruta: 'a.mp4', cada: 2, n: 300, soloClave: true }, 0, 'h.jpg')
  assert.ok(larga.indexOf('nokey') < larga.indexOf('-i'))
})

test('medidaJpeg lee el ancho y alto de la cabecera', () => {
  // SOI, un APP0 de 16 bytes y un SOF0 de 644×80 px.
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...Array(14).fill(0)]
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x50, 0x02, 0x84, 0x03, ...Array(9).fill(0)]
  assert.deepEqual(medidaJpeg(Buffer.from([0xff, 0xd8, ...app0, ...sof0])), { w: 644, h: 80 })
  assert.equal(medidaJpeg(Buffer.from([0xff, 0xd8, 0x00])), undefined)
})

test('indicesDe hace el índice en segundo plano, y lo viejo (otra versión, la caché de tiras de antes) se borra', {
  skip: !!spawnSync('ffmpeg', ['-version']).error
}, async () => {
  const proyecto = mkdtempSync(join(tmpdir(), 'hermit-tiras-'))
  try {
    const ruta = join(proyecto, 'clips', 'a.mp4')
    mkdirSync(join(proyecto, 'clips'))
    mkdirSync(join(proyecto, 'revision', 'filmstrip'), { recursive: true })
    writeFileSync(join(proyecto, 'revision', 'filmstrip', 'a.jpg'), '')
    spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=3', ruta])
    const fuentes = [{ nombre: 'a', ruta, duracion: 3 }]
    const listo = async () => {
      for (let i = 0; i < 200; i++) {
        const f = (await indicesDe(proyecto, fuentes)).a
        if (!f.pendientes) return f
        await new Promise((r) => setTimeout(r, 50))
      }
      throw new Error('El índice no terminó')
    }
    // La primera respuesta no espera a FFmpeg.
    const primera = (await indicesDe(proyecto, fuentes)).a
    assert.deepEqual([primera.listas, primera.pendientes, primera.ancho], [[], 1, 0])
    assert.ok(!existsSync(join(proyecto, 'revision', 'filmstrip')))
    const f = await listo()
    assert.deepEqual([f.listas, f.n, f.ancho], [[0], 6, 142])
    // El clip se rehace: otra versión, y la de antes ya no está.
    utimesSync(ruta, new Date(), new Date(Date.now() + 5000))
    const g = await listo()
    assert.notEqual(g.v, f.v)
    assert.deepEqual(readdirSync(join(proyecto, 'revision', 'tiras')), [g.v])
  } finally {
    rmSync(proyecto, { recursive: true, force: true })
  }
})
