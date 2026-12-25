import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { promisify } from 'node:util'
import { LIMITE_ESTUDIO, MODELO_RECORTE } from '../shared/estilos-imagen.ts'
import { flow } from './flow/index.ts'
import { registroDeImagen } from './flow/hilo-imagen.ts'
import { Sessions } from './sessions.ts'
import { piezasApi } from './piezas.ts'
import { miniaturas } from './miniaturas.ts'
import { apartadero, CARPETA_APARTADAS } from './papelera-imagenes.ts'
import { tamImagen } from './tamano-imagen.ts'
import type { Card } from '../shared/types.ts'

const execFileP = promisify(execFile)

const agenteFalso = () => ({
  send() {},
  steer() {},
  compact() {},
  async interrupt() {},
  close() {}
})

test('el estudio lista solo imágenes terminadas y conserva su tipo al descargarlas', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-imagenes-'))
  const sesiones = new Sessions(
    join(app, 'hilos'),
    () => {},
    () => {},
    () => {},
    () => {},
    () => agenteFalso()
  )
  try {
    const servicio = flow(app, {
      cuenta: () => null,
      enEdge: async () => {
        throw new Error('No debe abrir Google Flow')
      },
      abrirEnEdge: async () => {}
    })
    const base = '/api/flow/estudio'
    const pedir = async (ruta: string, cuerpo?: object, destino = servicio) => {
      const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), {
        method: cuerpo ? 'POST' : 'GET',
        url: ruta,
        headers: {}
      })
      const partes: Buffer[] = []
      let status = 0
      let headers: Record<string, string> = {}
      const res = Object.assign(
        new Writable({
          write(trozo: Buffer, _encoding, done) {
            partes.push(trozo)
            done()
          }
        }),
        {
          writeHead(codigo: number, cabeceras: Record<string, string>) {
            status = codigo
            headers = cabeceras
          }
        }
      )
      assert.equal(
        await destino.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta.split('?')[0]),
        true
      )
      return { status, headers, cuerpo: Buffer.concat(partes) }
    }
    const ruta = join(app, 'data', 'imagenes')
    await mkdir(ruta, { recursive: true })
    const id = '1795276800000-abc123abc123'
    const imagen = {
      id,
      prompt: 'Un árbol',
      estilo: 'anime',
      modelo: 'Nano Banana 2.1',
      formato: '1:1',
      creada: 1795276800000
    }
    await writeFile(join(ruta, `${id}.json`), JSON.stringify(imagen))
    assert.deepEqual(JSON.parse((await pedir(base)).cuerpo.toString()).imagenes, [])
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
      'base64'
    )
    await writeFile(join(ruta, `${id}.jpg`), png)
    await writeFile(join(ruta, `${id}.jpg.huella`), 'terminada')
    assert.deepEqual(JSON.parse((await pedir(base)).cuerpo.toString()).imagenes, [imagen])
    assert.deepEqual(JSON.parse((await pedir(`${base}?imagen=${id}`)).cuerpo.toString()).imagen, imagen)
    const salida = await pedir(`${base}/${id}`)
    assert.equal(salida.status, 200)
    assert.equal(salida.headers['Content-Type'], 'image/png')
    assert.deepEqual(salida.cuerpo, png)
    assert.equal((await pedir(`${base}/${id}/borrar`, {})).status, 200)
    assert.equal((await pedir(`${base}/${id}`)).status, 404)
    assert.equal(JSON.parse((await pedir(`${base}?imagen=${id}`)).cuerpo.toString()).imagen, null)
    assert.equal((await pedir(base, { ...imagen, estilo: '__proto__' })).status, 400)
    assert.equal((await pedir(base, imagen)).status, 409)

    let terminar!: () => void
    const fin = new Promise<void>((ok) => {
      terminar = ok
    })
    const prompts: string[] = []
    let referenciaRecibida: Buffer | undefined
    const preparado = 'Un árbol en una colina, ilustración anime al atardecer.'
    const zona = { x: 10, y: 10, ancho: 20, alto: 15 }
    const contorno = [
      { x: 10, y: 10 },
      { x: 30, y: 13 },
      { x: 16, y: 25 }
    ]
    const protegida = { ...zona, herramienta: 'conservar', contorno }
    const motor = flow(
      app,
      {
        cuenta: () => null,
        enEdge: async () => {
          throw new Error('ChatGPT no debe abrir Google Flow')
        },
        abrirEnEdge: async () => {}
      },
      {
        registrar: registroDeImagen(sesiones, ruta),
        async preparar(modelo, prompt) {
          assert.equal(modelo, 'claude-sonnet')
          assert.match(prompt, /Dirección visual: Ilustración anime/)
          await fin
          return { texto: preparado }
        },
        async chatgpt(prompt, _formato, _carpeta, referencia) {
          prompts.push(prompt)
          if (referencia) referenciaRecibida = await readFile(referencia)
          return png
        },
        async quitarFondo(referencia, marcas) {
          assert.deepEqual(await readFile(referencia), png)
          assert.deepEqual(marcas, [protegida])
          return png
        }
      },
      // Un pedido cancelado va a la papelera al momento: aquí, a una de mentira.
      apartadero({ papelera: async () => [] })
    )
    // La misma API y galería, con los motores sustituidos para no gastar cuota.
    const crear = await pedir(base, { ...imagen, modelo: 'chatgpt', orquestador: 'claude-sonnet' }, motor)
    assert.equal(crear.status, 200)
    const pedido = JSON.parse(crear.cuerpo.toString())
    assert.equal(pedido.estado, 'preparando')
    assert.equal((await pedir(`${base}/${pedido.id}/borrar`, {}, motor)).status, 409)
    const siguiente = await pedir(base, { ...imagen, prompt: 'Una montaña', formato: '9:16', modelo: 'chatgpt' }, motor)
    assert.equal(siguiente.status, 200)
    const enCola = JSON.parse(siguiente.cuerpo.toString())
    assert.equal(enCola.estado, 'en-fila')
    assert.equal(enCola.formato, '9:16')
    const cancelable = JSON.parse(
      (await pedir(base, { ...imagen, prompt: 'Cancelar esta imagen', modelo: 'chatgpt' }, motor)).cuerpo.toString()
    )
    assert.equal((await pedir(`${base}/${cancelable.id}/borrar`, {}, motor)).status, 200)
    assert.deepEqual(prompts, [])
    terminar()
    let guardada: { id: string; modelo: string; promptPreparado?: string } | undefined
    for (let i = 0; i < 20 && !guardada; i++) {
      const estado = JSON.parse((await pedir(base, undefined, motor)).cuerpo.toString())
      assert.equal(estado.pedidos.find((p: { error?: string }) => p.error)?.error, undefined)
      if (estado.imagenes.some((imagen: { id: string }) => imagen.id === enCola.id))
        guardada = estado.imagenes.find((imagen: { id: string }) => imagen.id === pedido.id)
      if (!guardada) await esperar(20)
    }
    assert.equal(guardada?.modelo, 'chatgpt')
    assert.equal(guardada?.promptPreparado, preparado)
    assert.match(prompts[0], /ilustración anime al atardecer/)
    assert.match(prompts[1], /Una montaña/)
    assert.equal(prompts.length, 2)
    assert.match(prompts[0], /Instrucción original del usuario: Un árbol/)

    const cambio = { ...imagen, modelo: 'chatgpt', origen: pedido.id, prompt: 'Cambia la zona 1 a naranja.' }
    assert.equal((await pedir(base, { ...cambio, marcas: [{ x: 99, y: 10, ancho: 20, alto: 10 }] }, motor)).status, 400)
    assert.equal((await pedir(base, { ...cambio, marcas: [{ ...zona, herramienta: '__proto__' }] }, motor)).status, 400)
    assert.equal(
      (await pedir(base, { ...cambio, marcas: [{ ...protegida, contorno: [{ x: 0, y: 0 }, ...contorno] }] }, motor))
        .status,
      400
    )
    const respuestaEdicion = await pedir(
      base,
      { ...cambio, marcas: [zona, protegida, { ...zona, herramienta: 'quitar' }] },
      motor
    )
    assert.equal(respuestaEdicion.status, 200)
    const idEdicion = JSON.parse(respuestaEdicion.cuerpo.toString()).id
    let version: { origen?: string } | undefined
    for (let i = 0; i < 20 && !version; i++) {
      const estado = JSON.parse((await pedir(base, undefined, motor)).cuerpo.toString())
      version = estado.imagenes.find((imagen: { id: string }) => imagen.id === idEdicion)
      if (!version) await esperar(20)
    }
    assert.equal(version?.origen, pedido.id)
    assert.match(prompts[2], /Zona 1:.*x=10%/)
    assert.match(prompts[2], /Zona 2: Contorno cerrado.*\(10,10\) \(30,13\) \(16,25\).*Mantén intacta/)
    assert.match(prompts[2], /Zona 3:.*Borra el objeto/)
    assert.deepEqual(referenciaRecibida, png)

    const recorte = { ...cambio, origen: idEdicion, modelo: MODELO_RECORTE }
    assert.equal((await pedir(base, { ...recorte, origen: undefined }, motor)).status, 400)
    assert.equal((await pedir(base, { ...recorte, marcas: [zona] }, motor)).status, 400)
    const respuestaRecorte = await pedir(base, { ...recorte, marcas: [protegida] }, motor)
    assert.equal(respuestaRecorte.status, 200)
    const recortada = JSON.parse(respuestaRecorte.cuerpo.toString())
    assert.equal(recortada.modelo, MODELO_RECORTE)
    let recortePng
    for (let i = 0; i < 20; i++) {
      recortePng = await pedir(`${base}/${recortada.id}`, undefined, motor)
      if (recortePng.status === 200) break
      await esperar(20)
    }
    assert.equal(recortePng?.headers['Content-Type'], 'image/png')
    assert.deepEqual(recortePng?.cuerpo, png)
    assert.equal(prompts.length, 3)
    const [hilo] = sesiones.list()
    assert.equal(sesiones.list().length, 1)
    assert.equal(hilo.imagenEstudio, pedido.id)
    assert.equal(hilo.title, 'Un árbol')
    const eventos = sesiones.get(hilo.id)?.events ?? []
    assert.deepEqual(
      eventos.filter((e) => e.t === 'user').map((e) => e.text),
      ['Un árbol', cambio.prompt, 'Quitar el fondo']
    )
    const respuestas = eventos.filter((e) => e.t === 'text').map((e) => e.delta)
    assert.match(respuestas[0], /El prompt/)
    assert.ok(respuestas[0].includes(preparado))
    assert.match(respuestas[1], /Imagen lista.*#\/imagenes\/editar\//)
    assert.ok(respuestas[2].includes(`#/imagenes/editar/${idEdicion}`))
    assert.ok(respuestas[3].includes(`#/imagenes/editar/${recortada.id}`))

    await mkdir(join(app, 'data', 'flow'), { recursive: true })
    await writeFile(join(app, 'data', 'flow', 'ajustes.json'), JSON.stringify({ calmaHasta: Date.now() + 60_000 }))
    const enPausa = flow(app, {
      cuenta: () => 'prueba@example.test',
      enEdge: async () => {
        throw new Error('No debe abrir Flow durante la pausa')
      },
      abrirEnEdge: async () => {}
    })
    assert.equal((await pedir(base, imagen, enPausa)).status, 429)
  } finally {
    sesiones.closeAll()
    await rm(app, { recursive: true, force: true })
  }
})

test('una imagen subida entra a la galería lista para editarla, con su formato y sin salir de data/attachments', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-subida-'))
  try {
    const servicio = flow(app, {
      cuenta: () => null,
      enEdge: async () => {
        throw new Error('No debe abrir Google Flow')
      },
      abrirEnEdge: async () => {}
    })
    const pedir = async (ruta: string, cuerpo?: object) => {
      const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), {
        method: cuerpo ? 'POST' : 'GET',
        url: ruta,
        headers: {}
      })
      const partes: Buffer[] = []
      let status = 0
      const res = Object.assign(
        new Writable({
          write(trozo: Buffer, _encoding, done) {
            partes.push(trozo)
            done()
          }
        }),
        {
          writeHead(codigo: number) {
            status = codigo
          }
        }
      )
      assert.equal(
        await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta.split('?')[0]),
        true
      )
      return { status, cuerpo: JSON.parse(Buffer.concat(partes).toString() || 'null') }
    }
    // Un PNG de 2×1: formato apaisado 2:1 no existe, así que se queda el más cercano (16:9).
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+7AAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC',
      'base64'
    )
    const carpeta = join(app, 'data', 'attachments')
    await mkdir(carpeta, { recursive: true })
    await writeFile(join(carpeta, '1795276800000-foto.png'), png)
    const subida = await pedir('/api/flow/estudio/subir', { ruta: join(carpeta, '1795276800000-foto.png') })
    assert.equal(subida.status, 200)
    assert.equal(subida.cuerpo.modelo, 'subida')
    assert.equal(subida.cuerpo.formato, '16:9')
    const galeria = await pedir('/api/flow/estudio')
    assert.deepEqual(
      galeria.cuerpo.imagenes.map((i: { id: string }) => i.id),
      [subida.cuerpo.id]
    )
    assert.deepEqual(await readFile(join(app, 'data', 'imagenes', `${subida.cuerpo.id}.jpg`)), png)
    assert.equal(subida.cuerpo.nombre, undefined)
    // Una imagen de un chat que se abre en el editor llega con su título: queda como su nombre, en su `.json`; los
    // archivos no cambian de nombre. Uno de más de 120 caracteres se corta; uno vacío no pone nombre.
    await writeFile(join(carpeta, '1795276800001-imagen-2.png'), png)
    const conTitulo = await pedir('/api/flow/estudio/subir', {
      ruta: join(carpeta, '1795276800001-imagen-2.png'),
      nombre: '  Portada   de enero  '
    })
    assert.equal(conTitulo.status, 200)
    assert.equal(conTitulo.cuerpo.nombre, 'Portada de enero')
    const guardada = JSON.parse(
      await readFile(join(app, 'data', 'imagenes', `${conTitulo.cuerpo.id}.json`), 'utf8')
    ) as { nombre?: string }
    assert.equal(guardada.nombre, 'Portada de enero')
    assert.deepEqual(await readFile(join(app, 'data', 'imagenes', `${conTitulo.cuerpo.id}.jpg`)), png)
    assert.deepEqual(await readFile(join(carpeta, '1795276800001-imagen-2.png')), png)
    const largo = await pedir('/api/flow/estudio/subir', {
      ruta: join(carpeta, '1795276800001-imagen-2.png'),
      nombre: 'x'.repeat(300)
    })
    assert.equal(largo.cuerpo.nombre, 'x'.repeat(120))
    const vacio = await pedir('/api/flow/estudio/subir', {
      ruta: join(carpeta, '1795276800001-imagen-2.png'),
      nombre: '  '
    })
    assert.equal(vacio.status, 200)
    assert.equal(vacio.cuerpo.nombre, undefined)
    const enGaleria = await pedir('/api/flow/estudio')
    assert.equal(
      enGaleria.cuerpo.imagenes.find((i: { id: string }) => i.id === conTitulo.cuerpo.id)?.nombre,
      'Portada de enero'
    )
    // Fuera de la carpeta de adjuntos no se sube nada.
    await writeFile(join(app, 'secreto.png'), png)
    assert.equal((await pedir('/api/flow/estudio/subir', { ruta: join(app, 'secreto.png') })).status, 400)
    assert.equal(
      (await pedir('/api/flow/estudio/subir', { ruta: join(carpeta, '..', '..', '..', 'secreto.png') })).status,
      400
    )
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})

test('la cola del estudio acepta hasta LIMITE_ESTUDIO (10) pedidos activos y rechaza el siguiente con 409', async () => {
  assert.equal(LIMITE_ESTUDIO, 10)
  const app = await mkdtemp(join(tmpdir(), 'hermit-limite-'))
  try {
    let soltar!: () => void
    const bloqueo = new Promise<void>((ok) => {
      soltar = ok
    })
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
      'base64'
    )
    const servicio = flow(
      app,
      {
        cuenta: () => null,
        enEdge: async () => {
          throw new Error('No debe abrir Google Flow')
        },
        abrirEnEdge: async () => {}
      },
      {
        async preparar() {
          return { texto: 'prompt' }
        },
        async chatgpt() {
          await bloqueo
          return png
        }
      }
    )
    const pedir = async (cuerpo: object) => {
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(cuerpo))]), {
        method: 'POST',
        url: '/api/flow/estudio',
        headers: {}
      })
      const partes: Buffer[] = []
      let status = 0
      const res = Object.assign(
        new Writable({
          write(trozo: Buffer, _encoding, done) {
            partes.push(trozo)
            done()
          }
        }),
        {
          writeHead(codigo: number) {
            status = codigo
          }
        }
      )
      assert.equal(
        await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, '/api/flow/estudio'),
        true
      )
      return status
    }
    for (let i = 0; i < LIMITE_ESTUDIO; i++) {
      const status = await pedir({ prompt: `Imagen ${i + 1}`, estilo: 'realista', modelo: 'chatgpt', formato: '9:16' })
      assert.equal(status, 200, `Pedido ${i + 1} debería aceptarse`)
    }
    assert.equal(await pedir({ prompt: 'Imagen 11', estilo: 'realista', modelo: 'chatgpt', formato: '9:16' }), 409)
    soltar()
    for (let i = 0; i < 40; i++) {
      const req = Object.assign(Readable.from([]), { method: 'GET', url: '/api/flow/estudio', headers: {} })
      const partes: Buffer[] = []
      const res = Object.assign(
        new Writable({
          write(trozo: Buffer, _encoding, done) {
            partes.push(trozo)
            done()
          }
        }),
        { writeHead() {} }
      )
      await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, '/api/flow/estudio')
      const estado = JSON.parse(Buffer.concat(partes).toString()) as { pedidos: unknown[] }
      if (!estado.pedidos.length) break
      await esperar(20)
    }
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})

// --- La galería rápida (issue 143): páginas estables con su total y miniaturas en WebP ---

const sinCuenta = () => ({
  cuenta: () => null,
  enEdge: async () => {
    throw new Error('No debe abrir el generador externo')
  },
  abrirEnEdge: async () => {}
})

/** Una petición a una API del servidor, esperando a que la respuesta termine de escribirse (los archivos van por stream). */
async function pedirA(
  atender: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean>,
  ruta: string,
  cuerpo?: object,
  cabeceras: Record<string, string> = {}
) {
  const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), {
    method: cuerpo ? 'POST' : 'GET',
    url: ruta,
    headers: cabeceras
  })
  const partes: Buffer[] = []
  let status = 0
  let headers: Record<string, string | number> = {}
  const res = Object.assign(
    new Writable({
      write(trozo: Buffer, _encoding, done) {
        partes.push(trozo)
        done()
      }
    }),
    {
      writeHead(codigo: number, h: Record<string, string | number> = {}) {
        status = codigo
        headers = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]))
      }
    }
  )
  const terminado = new Promise((ok) => res.on('finish', ok))
  assert.equal(
    await atender(req as unknown as IncomingMessage, res as unknown as ServerResponse, new URL(ruta, 'http://x')),
    true
  )
  await terminado
  return { status, headers, cuerpo: Buffer.concat(partes) }
}

/** Una imagen de color liso de `ancho`×`alto`, hecha con FFmpeg. */
async function imagenDe(ruta: string, ancho: number, alto: number, color = 'red') {
  await execFileP('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=${ancho}x${alto}`,
    '-frames:v',
    '1',
    ruta
  ])
}

const idDe = (i: number) => `${1795276800000 + i * 1000}-${i.toString(16).padStart(12, '0')}`

async function sembrar(carpeta: string, i: number, png: Buffer) {
  const id = idDe(i)
  const imagen = {
    id,
    prompt: `Imagen ${i}`,
    estilo: 'realista',
    modelo: MODELO_RECORTE,
    formato: '1:1',
    creada: 1795276800000 + i * 1000
  }
  await writeFile(join(carpeta, `${id}.json`), JSON.stringify(imagen))
  await writeFile(join(carpeta, `${id}.jpg`), png)
  await writeFile(join(carpeta, `${id}.jpg.huella`), 'terminada')
  return id
}

test('el estudio pagina por id con su total: 70 imágenes en 2 páginas, sin repetir ni saltar aunque llegue una nueva', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-paginas-'))
  try {
    const servicio = flow(app, sinCuenta())
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) => servicio.api(req, res, url.pathname)
    const leer = async (ruta: string) => JSON.parse((await pedirA(api, ruta)).cuerpo.toString())
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(carpeta, { recursive: true })
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
      'base64'
    )
    const ids: string[] = []
    for (let i = 0; i < 70; i++) ids.push(await sembrar(carpeta, i, png))
    const nuevasPrimero = [...ids].reverse()

    // Sin parámetros, la respuesta de siempre (las 60 más nuevas), ahora con el total y el cursor.
    const todo = await leer('/api/flow/estudio')
    assert.equal(todo.imagenes.length, 60)
    assert.equal(todo.total, 70)
    assert.equal(todo.siguiente, nuevasPrimero[59])

    const primera = await leer('/api/flow/estudio?n=40')
    assert.equal(primera.total, 70)
    assert.deepEqual(
      primera.imagenes.map((i: { id: string }) => i.id),
      nuevasPrimero.slice(0, 40)
    )
    assert.equal(primera.siguiente, nuevasPrimero[39])

    // Entre una página y la otra llega una imagen nueva: la segunda página sigue donde quedó la primera.
    const nueva = await sembrar(carpeta, 500, png)
    const segunda = await leer(`/api/flow/estudio?antes=${primera.siguiente}&n=40`)
    assert.equal(segunda.total, 71)
    assert.equal(segunda.siguiente, null)
    const vistas = [...primera.imagenes, ...segunda.imagenes].map((i: { id: string }) => i.id)
    assert.equal(new Set(vistas).size, 70, 'ninguna repetida')
    assert.deepEqual(vistas, nuevasPrimero, 'ninguna saltada, de la más nueva a la más vieja')
    assert.ok(!vistas.includes(nueva))

    // Si se borra la que sirve de cursor, la página siguiente no cambia.
    assert.equal((await pedirA(api, `/api/flow/estudio/${nuevasPrimero[39]}/borrar`, {})).status, 200)
    const trasBorrar = await leer(`/api/flow/estudio?antes=${nuevasPrimero[39]}&n=40`)
    assert.deepEqual(
      trasBorrar.imagenes.map((i: { id: string }) => i.id),
      nuevasPrimero.slice(40)
    )
    assert.equal(trasBorrar.total, 70)
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})

test('la miniatura del estudio: WebP de 480 px en el lado largo con su proporción, hecha una vez, rehecha si la imagen cambia y borrada con ella', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-mini-'))
  try {
    const servicio = flow(app, sinCuenta())
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) => servicio.api(req, res, url.pathname)
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(carpeta, { recursive: true })
    const id = await sembrar(carpeta, 1, Buffer.alloc(0))
    await imagenDe(join(carpeta, `${id}.png`), 1000, 500)
    await rename(join(carpeta, `${id}.png`), join(carpeta, `${id}.jpg`))
    const mini = join(carpeta, 'miniaturas', `${id}.webp`)

    const una = await pedirA(api, `/api/flow/estudio/${id}?mini`)
    assert.equal(una.status, 200)
    assert.equal(una.headers['content-type'], 'image/webp')
    assert.equal(una.cuerpo.subarray(8, 12).toString(), 'WEBP')
    await writeFile(join(app, 'vista.webp'), una.cuerpo)
    assert.deepEqual(tamImagen(join(app, 'vista.webp')), { ancho: 480, alto: 240 })
    assert.ok(una.cuerpo.length < (await stat(join(carpeta, `${id}.jpg`))).size)

    // La segunda vez se sirve la misma, sin volver a hacerla; con su huella, el navegador recibe un 304.
    const hecha = (await stat(mini)).mtimeMs
    const otra = await pedirA(api, `/api/flow/estudio/${id}?mini`)
    assert.deepEqual(otra.cuerpo, una.cuerpo)
    assert.equal((await stat(mini)).mtimeMs, hecha)
    const validada = await pedirA(api, `/api/flow/estudio/${id}?mini`, undefined, {
      'if-none-match': String(otra.headers.etag)
    })
    assert.equal(validada.status, 304)

    // La imagen cambia (ahora vertical): la miniatura se rehace con la proporción nueva, en el mismo sitio.
    await esperar(20)
    await imagenDe(join(carpeta, `${id}.png`), 400, 800, 'blue')
    await rename(join(carpeta, `${id}.png`), join(carpeta, `${id}.jpg`))
    const rehecha = await pedirA(api, `/api/flow/estudio/${id}?mini`)
    await writeFile(join(app, 'vista.webp'), rehecha.cuerpo)
    assert.deepEqual(tamImagen(join(app, 'vista.webp')), { ancho: 240, alto: 480 })
    assert.deepEqual(await readdir(join(carpeta, 'miniaturas')), [`${id}.webp`])

    // La imagen entera sigue igual para el visor, el editor y las descargas.
    const entera = await pedirA(api, `/api/flow/estudio/${id}`)
    assert.equal(entera.headers['content-type'], 'image/png')

    // Borrar la imagen borra su miniatura.
    assert.equal((await pedirA(api, `/api/flow/estudio/${id}/borrar`, {})).status, 200)
    assert.equal(existsSync(mini), false)
    assert.equal((await pedirA(api, `/api/flow/estudio/${id}?mini`)).status, 404)
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})

test('las imágenes de las skills se piden en pequeño por `&previa`: WebP con su proporción, no la foto entera', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'hermit-previa-'))
  try {
    const tanda = join(raiz, 'imagenes', 'tanda-01')
    await mkdir(tanda, { recursive: true })
    const foto = join(tanda, 'foto.png')
    await imagenDe(foto, 1080, 1920)
    const cards = [{ id: 'imagenes', cwd: join(raiz, 'imagenes'), produce: 'imagen' } as Card]
    const { previa, miniatura, cuadro } = miniaturas(join(raiz, 'miniaturas'))
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) =>
      piezasApi(req, res, url, {} as Sessions, cards, undefined, cuadro, miniatura, previa)
    const ruta = `/api/piezas/archivo?ruta=${encodeURIComponent(foto)}&previa&t=1`
    const chica = await pedirA(api, ruta)
    assert.equal(chica.status, 200)
    assert.equal(chica.headers['content-type'], 'image/webp')
    await writeFile(join(raiz, 'vista.webp'), chica.cuerpo)
    const tam = tamImagen(join(raiz, 'vista.webp'))
    assert.ok(tam && Math.abs(tam.ancho / tam.alto - 1080 / 1920) < 0.01, `proporción ${JSON.stringify(tam)}`)
    assert.ok(chica.cuerpo.length < (await stat(foto)).size)
    // Fuera de las carpetas de las piezas no se sirve nada.
    const fuera = `/api/piezas/archivo?ruta=${encodeURIComponent(join(raiz, 'otro.png'))}&previa`
    assert.equal((await pedirA(api, fuera)).status, 403)
  } finally {
    await rm(raiz, { recursive: true, force: true })
  }
})

// --- Borrar con deshacer y renombrar (issue 156) ---

/** Una papelera de mentira para el estudio: anota lo que le llega y lo quita, como la del sistema. */
function papeleraDePrueba() {
  const recibidas: string[] = []
  return {
    recibidas,
    async papelera(rutas: string[]) {
      recibidas.push(...rutas)
      for (const r of rutas) await rm(r, { force: true })
      return []
    }
  }
}

test('borrar una imagen del estudio la aparta con su miniatura y sus datos; «Deshacer» la devuelve idéntica', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-deshacer-'))
  try {
    const falsa = papeleraDePrueba()
    const servicio = flow(app, sinCuenta(), undefined, apartadero({ papelera: falsa.papelera, espera: 60_000 }))
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) => servicio.api(req, res, url.pathname)
    const leer = async (ruta: string) => JSON.parse((await pedirA(api, ruta)).cuerpo.toString())
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(join(carpeta, 'miniaturas'), { recursive: true })
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    const id = await sembrar(carpeta, 1, png)
    const otra = await sembrar(carpeta, 2, png)
    const mini = join(carpeta, 'miniaturas', `${id}.webp`)
    await writeFile(mini, 'miniatura')
    const archivos = [`${id}.jpg`, `${id}.jpg.huella`, `${id}.json`].map((n) => join(carpeta, n))
    const antes = await Promise.all([...archivos, mini].map((f) => readFile(f)))

    const borrada = await pedirA(api, `/api/flow/estudio/${id}/borrar`, {})
    assert.equal(borrada.status, 200)
    const { deshacer } = JSON.parse(borrada.cuerpo.toString())
    assert.equal(typeof deshacer, 'string')
    for (const f of [...archivos, mini]) assert.equal(existsSync(f), false, f)
    assert.deepEqual((await readdir(join(carpeta, CARPETA_APARTADAS, deshacer))).sort(), [
      `${id}.jpg`,
      `${id}.jpg.huella`,
      `${id}.json`,
      `${id}.webp`
    ])
    const sin = await leer('/api/flow/estudio')
    assert.deepEqual(
      sin.imagenes.map((i: { id: string }) => i.id),
      [otra]
    )
    assert.equal(sin.total, 1)
    assert.equal(falsa.recibidas.length, 0)

    const devuelta = await pedirA(api, '/api/flow/estudio/deshacer', { token: deshacer })
    assert.equal(devuelta.status, 200)
    assert.equal(JSON.parse(devuelta.cuerpo.toString()).imagen.id, id)
    assert.deepEqual(await Promise.all([...archivos, mini].map((f) => readFile(f))), antes)
    assert.equal((await leer('/api/flow/estudio')).total, 2)
    assert.equal((await pedirA(api, '/api/flow/estudio/deshacer', { token: deshacer })).status, 410)

    // Soltarla la manda a la papelera del sistema: los cuatro archivos, nada con rm.
    const otraVez = JSON.parse((await pedirA(api, `/api/flow/estudio/${id}/borrar`, {})).cuerpo.toString()).deshacer
    assert.equal((await pedirA(api, '/api/flow/estudio/soltar', { token: otraVez })).status, 200)
    assert.deepEqual(falsa.recibidas.map((r) => r.split(/[\\/]/).pop()).sort(), [
      `${id}.jpg`,
      `${id}.jpg.huella`,
      `${id}.json`,
      `${id}.webp`
    ])
    assert.equal((await pedirA(api, '/api/flow/estudio/deshacer', { token: otraVez })).status, 410)
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})

test('una imagen del estudio apartada va sola a la papelera al vencer su espera', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-vence-'))
  try {
    const falsa = papeleraDePrueba()
    const servicio = flow(app, sinCuenta(), undefined, apartadero({ papelera: falsa.papelera, espera: 30 }))
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) => servicio.api(req, res, url.pathname)
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(carpeta, { recursive: true })
    const id = await sembrar(carpeta, 1, Buffer.from('x'))
    const { deshacer } = JSON.parse((await pedirA(api, `/api/flow/estudio/${id}/borrar`, {})).cuerpo.toString())
    await esperar(150)
    assert.equal(falsa.recibidas.length, 3)
    assert.equal((await pedirA(api, '/api/flow/estudio/deshacer', { token: deshacer })).status, 410)
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})

test('una imagen del estudio que se está editando no se borra (409) y sigue en su sitio', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-409-'))
  let terminar!: () => void
  const fin = new Promise<void>((ok) => {
    terminar = ok
  })
  try {
    const falsa = papeleraDePrueba()
    const servicio = flow(
      app,
      sinCuenta(),
      {
        async preparar() {
          return { texto: '' }
        },
        async chatgpt() {
          await fin
          return Buffer.from('x')
        }
      },
      apartadero({ papelera: falsa.papelera, espera: 60_000 })
    )
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) => servicio.api(req, res, url.pathname)
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(carpeta, { recursive: true })
    const id = await sembrar(carpeta, 1, Buffer.from('x'))
    const edicion = await pedirA(api, '/api/flow/estudio', {
      prompt: 'Más luz',
      estilo: 'realista',
      modelo: 'chatgpt',
      formato: '1:1',
      origen: id
    })
    assert.equal(edicion.status, 200)
    const r = await pedirA(api, `/api/flow/estudio/${id}/borrar`, {})
    assert.equal(r.status, 409)
    assert.match(JSON.parse(r.cuerpo.toString()).error, /edición/)
    assert.ok(existsSync(join(carpeta, `${id}.jpg`)))
  } finally {
    terminar()
    await esperar(50)
    await rm(app, { recursive: true, force: true })
  }
})

test('renombrar una imagen del estudio guarda el nombre en su .json, sin tocar la imagen, y sigue tras reiniciar', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-nombre-'))
  try {
    const servicio = flow(app, sinCuenta())
    const api = (req: IncomingMessage, res: ServerResponse, url: URL) => servicio.api(req, res, url.pathname)
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(carpeta, { recursive: true })
    const id = await sembrar(carpeta, 1, Buffer.from('bytes de la imagen'))
    const jpg = join(carpeta, `${id}.jpg`)
    const antes = await stat(jpg)

    const r = await pedirA(api, `/api/flow/estudio/${id}/nombre`, { nombre: '  Portada   de enero ' })
    assert.equal(r.status, 200)
    assert.equal(JSON.parse(r.cuerpo.toString()).imagen.nombre, 'Portada de enero')
    assert.equal(JSON.parse(await readFile(join(carpeta, `${id}.json`), 'utf8')).nombre, 'Portada de enero')
    assert.equal(JSON.parse(await readFile(join(carpeta, `${id}.json`), 'utf8')).prompt, 'Imagen 1')
    assert.deepEqual(await readFile(jpg), Buffer.from('bytes de la imagen'))
    assert.equal((await stat(jpg)).mtimeMs, antes.mtimeMs)
    assert.equal(
      JSON.parse((await pedirA(api, '/api/flow/estudio')).cuerpo.toString()).imagenes[0].nombre,
      'Portada de enero'
    )

    // Otro servidor lee lo mismo.
    const otro = flow(app, sinCuenta())
    const api2 = (req: IncomingMessage, res: ServerResponse, url: URL) => otro.api(req, res, url.pathname)
    assert.equal(
      JSON.parse((await pedirA(api2, '/api/flow/estudio')).cuerpo.toString()).imagenes[0].nombre,
      'Portada de enero'
    )

    assert.equal((await pedirA(api, `/api/flow/estudio/${id}/nombre`, { nombre: '  ' })).status, 400)
    assert.equal((await pedirA(api, `/api/flow/estudio/${id}/nombre`, { nombre: 'x'.repeat(121) })).status, 400)
    assert.equal((await pedirA(api, `/api/flow/estudio/${idDe(9)}/nombre`, { nombre: 'Hola' })).status, 404)
    assert.equal(JSON.parse(await readFile(join(carpeta, `${id}.json`), 'utf8')).nombre, 'Portada de enero')
  } finally {
    await rm(app, { recursive: true, force: true })
  }
})
