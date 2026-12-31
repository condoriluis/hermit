import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { hacerProyecto, servirEditor } from '../scripts/editor-de-prueba.ts'
import { DURACION_EFECTO, FILA_MAX_EFECTO, PARAMS_EFECTO, TIPOS_EFECTO } from '../shared/efectos.ts'
import {
  ANIMACIONES_CLIP,
  CURVAS_ANIM,
  keyframesDeAnimacion,
  PARAMS_TRANSICION,
  RANGOS_IMAGEN,
  RANGOS_KEYFRAME,
  TRANSICIONES_MENU
} from '../shared/recortes.ts'

/*
 * El MCP `editor` (`editor/mcp.mjs`) contra la API real del Editor (`server/recortes.ts`, la de `npm run medir-editor`), detrás
 * de un servidor que reparte como `server/index.ts`: lo que empieza por `/api/` va a las rutas y lo demás es la página
 * de la interfaz. Con las rutas de antes (`/timeline`, `/estado`, `/timeline/acciones`) cada herramienta recibía la
 * página y devolvía `{}`. Sin agente y sin FFmpeg se salta.
 */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

test('las herramientas del MCP editor llegan a la API del Editor', { skip: !hayFfmpeg && 'sin FFmpeg' }, async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-mcp-editor-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  const proyecto = await hacerProyecto(join(carpeta, 'trabajo'), 2)
  const editor = await servirEditor(join(carpeta, 'trabajo'))
  t.after(() => editor.cerrar())

  const pedidos: string[] = []
  const hermit = createServer(async (req, res) => {
    pedidos.push(`${req.method} ${req.url}`)
    if (!req.url?.startsWith('/api/')) {
      res.setHeader('content-type', 'text/html')
      return res.end('<!doctype html><div id="root"></div>')
    }
    let cuerpo = ''
    for await (const p of req) cuerpo += p
    const r = await fetch(`${editor.base}${req.url}`, {
      method: req.method,
      ...(req.method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: cuerpo } : {})
    })
    res.statusCode = r.status
    res.setHeader('content-type', 'application/json')
    res.end(await r.text())
  })
  await new Promise<void>((r) => hermit.listen(0, '127.0.0.1', r))
  t.after(() => hermit.close())

  const mcp = spawn(process.execPath, [join(import.meta.dirname, 'editor', 'mcp.mjs')], {
    env: { ...process.env, HERMIT_URL: `http://127.0.0.1:${(hermit.address() as AddressInfo).port}` }
  })
  t.after(() => mcp.kill())
  const respuestas = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]()
  let n = 0
  const texto = async (name: string, args: Record<string, unknown>): Promise<string> => {
    mcp.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: { proyecto, ...args } } })}\n`
    )
    const r = JSON.parse(String((await respuestas.next()).value))
    return r.result.content[0].text
  }
  const llamar = async (name: string, args: Record<string, unknown>) => JSON.parse(await texto(name, args))

  const linea = await llamar('timeline_leer', {})
  assert.ok(Array.isArray(linea.clips), `timeline_leer devolvió ${JSON.stringify(linea)}`)
  assert.deepEqual(
    linea.clips.map((c: { nombre: string }) => c.nombre),
    ['esc-01', 'esc-02']
  )
  assert.ok(linea.total > 0)

  const hecho = await llamar('timeline_acciones', { accion: { tipo: 'trim', clipId: 'esc-01', hasta: 3 } })
  assert.equal(hecho.ok, true)
  assert.equal(hecho.resultados[0].cambiado, true)
  assert.equal(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')).clips['esc-01'].hasta, 3)

  // Los ajustes de una transición llegan a `recortes.json`, y uno que no vale vuelve con lo que vale (22.D3).
  const poner = (transicionParams: unknown) => ({
    accion: { tipo: 'setTransition', clipId: 'esc-01', transicion: 'giro', transicionParams }
  })
  assert.equal((await llamar('timeline_acciones', poner({ dir: 'izquierda' }))).resultados[0].cambiado, true)
  const guardado = () => JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')).clips['esc-01']
  assert.deepEqual(guardado().transicionParams, { dir: 'izquierda' })
  assert.match(await texto('timeline_acciones', poner({ dir: 'arriba' })), /derecha, izquierda/)
  assert.deepEqual(guardado().transicionParams, { dir: 'izquierda' })

  // Una imagen encima del video (15.J1): entra, cambia, se lee y, sin su archivo, se avisa.
  writeFileSync(join(proyecto, 'logo.png'), 'la imagen la abre el export')
  const puesta = await llamar('timeline_acciones', {
    acciones: [
      { tipo: 'addMedia', medio: 'imagenSuperpuesta', ruta: 'logo.png', en: 1, duracion: 2 },
      { tipo: 'setImage', imagenId: 'img-1', x: 0.8, ancho: 0.2 }
    ]
  })
  assert.equal(puesta.resultados[0].id, 'img-1')
  const imagen = { id: 'img-1', src: 'logo.png', desde: 1, hasta: 3, x: 0.8, y: 0.5, ancho: 0.2, nombre: 'logo' }
  assert.deepEqual((await llamar('timeline_leer', {})).imagenes, [imagen])
  assert.match(
    await texto('timeline_acciones', { accion: { tipo: 'setImage', imagenId: 'img-1', opacidad: 3 } }),
    /`opacidad` no vale 3: va de 0 a 1/
  )
  rmSync(join(proyecto, 'logo.png'))
  assert.deepEqual((await llamar('timeline_leer', {})).imagenes, [{ ...imagen, falta: true }])

  // Un efecto encima (15.K1): entra, cambia y se lee, y lo que no vale vuelve con lo que vale.
  const conEfecto = await llamar('timeline_acciones', {
    acciones: [
      { tipo: 'addEffect', efecto: 'cine', desde: 1, hasta: 2 },
      { tipo: 'setEffect', efectoId: 'ef-1', params: { alto: 0.2 } }
    ]
  })
  assert.equal(conEfecto.resultados[0].id, 'ef-1')
  const efecto = { id: 'ef-1', tipo: 'cine', desde: 1, hasta: 2, params: { alto: 0.2 } }
  assert.deepEqual((await llamar('timeline_leer', {})).efectos, [efecto])
  assert.match(
    await texto('timeline_acciones', { accion: { tipo: 'setEffect', efectoId: 'ef-1', params: { alto: 3 } } }),
    /`alto` de «cine» no vale 3: va de 0\.01 a 0\.5/
  )

  // Una animación de clip llega igual, y una que no vale vuelve con las que hay (22.E2).
  const animar = (animacion: string) => ({ accion: { tipo: 'setAnimation', clipId: 'esc-01', animacion } })
  assert.equal((await llamar('timeline_acciones', animar('golpe'))).resultados[0].cambiado, true)
  assert.deepEqual(guardado().keyframes, keyframesDeAnimacion('golpe', 3))
  assert.match(await texto('timeline_acciones', animar('rebote')), /acercar, alejar, golpe/)

  assert.ok('estado' in (await llamar('timeline_estado', {})))

  // Una carpeta con varios MP4 terminados (#351): cada herramienta dice cuál con `video`; sin él, sabe cuáles hay.
  const clips = join(proyecto, '..', 'varios')
  mkdirSync(join(clips, 'out', 'redes'), { recursive: true })
  for (const n of ['uno', 'dos']) cpSync(join(proyecto, 'clips', 'esc-01.mp4'), join(clips, 'out', 'redes', `${n}.mp4`))
  const recortar = { accion: { tipo: 'trim', clipId: 'dos', desde: 0.5 } }
  for (const [nombre, args] of [
    ['timeline_leer', {}],
    ['timeline_estado', {}],
    ['timeline_acciones', recortar]
  ] as const)
    assert.match(await texto(nombre, { proyecto: clips, ...args }), /2 videos.*`video`.*«dos», «uno»/)
  const deUno = await llamar('timeline_acciones', { proyecto: clips, video: 'dos', ...recortar })
  assert.equal(deUno.resultados[0].cambiado, true)
  const suya = await llamar('timeline_leer', { proyecto: clips, video: 'dos' })
  assert.deepEqual([suya.orden, suya.bloques[0].segs[0][0]], [['dos'], 0.5])
  assert.equal((await llamar('timeline_leer', { proyecto: clips, video: 'uno' })).bloques[0].segs[0][0], 0)
  assert.equal(
    (await llamar('timeline_estado', { proyecto: clips, video: 'uno' })).proyecto,
    join(clips, 'editor', 'uno')
  )
  assert.ok(
    pedidos.every((p) => / \/api\/recortes\//.test(p)),
    pedidos.join('\n')
  )
})

test('`timeline_acciones` dice qué transiciones y animaciones hay y qué lleva cada una', () => {
  const pedido = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'editor', 'mcp.mjs')], {
    input: `${pedido}\n`,
    encoding: 'utf8'
  })
  const { tools } = JSON.parse(r.stdout.split('\n')[0]).result
  const dice: string = tools.find((h: { name: string }) => h.name === 'timeline_acciones').description
  for (const accion of ['split', 'setTransition'])
    assert.match(dice, new RegExp(`\`${accion}\` \\{[^}]*transicionParams\\?`), accion)
  for (const [id, nombre] of TRANSICIONES_MENU) assert.ok(dice.includes(`«${id}» (${nombre}`), id)
  assert.match(dice, /`setAnimation` \{clipId, animacion, dur\?, quitar\?\}/)
  for (const { id, nombre } of ANIMACIONES_CLIP) assert.ok(dice.includes(`«${id}» (${nombre}`), id)
  for (const { id } of CURVAS_ANIM) assert.ok(dice.includes(`«${id}»`), id)
  for (const dir of PARAMS_TRANSICION.empuje.dirs ?? []) assert.ok(dice.includes(`«${dir}»`), dir)
})

test('`timeline_acciones` dice qué efectos hay, sus ajustes con lo que vale cada uno y cómo se cambian', () => {
  const pedido = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'editor', 'mcp.mjs')], {
    input: `${pedido}\n`,
    encoding: 'utf8'
  })
  const { tools } = JSON.parse(r.stdout.split('\n')[0]).result
  const de = (nombre: string): string => tools.find((h: { name: string }) => h.name === nombre).description
  const dice = de('timeline_acciones')
  const efectos = dice.slice(dice.indexOf('`addEffect` {'), dice.indexOf('`setEffect` {'))
  const lugares = TIPOS_EFECTO.map((tipo) => efectos.indexOf(`«${tipo}» `))
  assert.ok(lugares.every((n) => n > 0) && lugares.join() === [...lugares].sort((a, b) => a - b).join())
  for (const [i, tipo] of TIPOS_EFECTO.entries()) {
    const suyo = efectos.slice(lugares[i], lugares[i + 1])
    for (const [campo, { rango }] of Object.entries(PARAMS_EFECTO[tipo])) {
      assert.ok(suyo.includes(`${campo}?`), `${tipo}: ${campo}`)
      if (rango) assert.ok(suyo.includes(`${campo}?: de ${rango[0]} a ${rango[1]}`), `${tipo}: el rango de ${campo}`)
    }
    assert.ok(suyo.includes(`${DURACION_EFECTO[tipo]} s`), `${tipo}: lo que dura`)
  }
  assert.match(
    dice,
    new RegExp(`\`setEffect\` \\{efectoId, params\\?, fila\\?\\}[^\`]*\`fila\`, de 0 a ${FILA_MAX_EFECTO}`)
  )
  for (const accion of ['trim', 'move', 'delete'])
    assert.match(dice, new RegExp(`\`${accion}\` (\\{[^}]*\\} [^\`]*(\`[^\`]*\` [^\`]*)*)?\\{[^}]*efectoId`), accion)
  assert.ok(de('timeline_leer').includes('`efectos`'))
})

test('`timeline_acciones` dice cómo se pone una imagen encima y entre qué valores va cada campo', () => {
  const pedido = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'editor', 'mcp.mjs')], {
    input: `${pedido}\n`,
    encoding: 'utf8'
  })
  const { tools } = JSON.parse(r.stdout.split('\n')[0]).result
  const de = (nombre: string): string => tools.find((h: { name: string }) => h.name === nombre).description
  const dice = de('timeline_acciones')
  assert.ok(dice.includes('«imagenSuperpuesta»'))
  for (const accion of ['trim', 'move', 'delete', 'setKeyframes', 'setImage'])
    assert.match(dice, new RegExp(`\`${accion}\` (\\{[^}]*\\} [^\`]*(\`[^\`]*\` [^\`]*)*)?\\{[^}]*imagenId`), accion)
  const setImage = dice.slice(dice.indexOf('`setImage` {'))
  for (const [campo, [min, max]] of Object.entries(RANGOS_IMAGEN)) {
    assert.ok(setImage.includes(`${campo}?`), campo)
    assert.ok(setImage.includes(`de ${min} a ${max}`), `el rango de ${campo}`)
  }
  const kfs = dice.slice(dice.indexOf('`setKeyframes` {'))
  for (const [campo, [min, max]] of Object.entries(RANGOS_KEYFRAME)) {
    assert.ok(kfs.includes(`\`${campo}\``), campo)
    assert.ok(kfs.includes(`de ${min} a ${max}`), `el rango de ${campo}`)
  }
  assert.ok(de('timeline_leer').includes('`imagenes`'))
})

test('lo que se niega dice al agente qué quedó pendiente y el aviso; sin nada de eso, solo el error', async (t) => {
  let contesta: { status: number; datos: object } = { status: 200, datos: {} }
  const hermit = createServer((req, res) => {
    req.resume()
    res.writeHead(contesta.status, { 'content-type': 'application/json' }).end(JSON.stringify(contesta.datos))
  })
  await new Promise<void>((r) => hermit.listen(0, '127.0.0.1', r))
  t.after(() => hermit.close())
  const mcp = spawn(process.execPath, [join(import.meta.dirname, 'editor', 'mcp.mjs')], {
    env: { ...process.env, HERMIT_URL: `http://127.0.0.1:${(hermit.address() as AddressInfo).port}` }
  })
  t.after(() => mcp.kill())
  const respuestas = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]()
  const pedir = async (status: number, datos: object): Promise<{ texto: string; isError?: boolean }> => {
    contesta = { status, datos }
    const params = { name: 'timeline_acciones', arguments: { proyecto: 'x', accion: { tipo: 'render' } } }
    mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params })}\n`)
    const { content, isError } = JSON.parse(String((await respuestas.next()).value)).result
    return { texto: content[0].text, isError }
  }
  const error = 'Un agente trabaja en su carpeta.'
  const hecha = { tipo: 'addText', idempotencyKey: 't1', cambiado: true, idempotente: false, detalle: '' }
  const portada = { ...hecha, tipo: 'setCover', idempotencyKey: undefined, pendiente: true }
  const render = { ...hecha, tipo: 'render', idempotencyKey: 'r1', pendiente: true }
  const aviso = 'Quedó hecho, pero no se pudo apuntar: no lo repitas.'

  // Sin nada pendiente ni aviso, como siempre.
  for (const datos of [{ error }, { error, resultados: [hecha] }])
    assert.deepEqual(await pedir(409, datos), { texto: error, isError: true })
  // Con llave, por ella (una vez, aunque se repita en el lote); sin llave, por su lugar.
  const falta = `${error} Lo demás ya está hecho. Pendiente: setCover (acción 2 del lote), render (llave «r1»).`
  const resultados = [hecha, portada, render, render]
  assert.deepEqual(await pedir(409, { error, resultados }), { texto: falta, isError: true })
  assert.deepEqual(await pedir(409, { error, resultados, aviso }), { texto: `${falta} ${aviso}`, isError: true })
  assert.deepEqual(await pedir(500, { error, aviso }), { texto: `${error} ${aviso}`, isError: true })
  // Un 200 con aviso llega entero.
  const bien = await pedir(200, { ok: true, resultados: [hecha], aviso })
  assert.equal(bien.isError, undefined)
  assert.equal(JSON.parse(bien.texto).aviso, aviso)
})
