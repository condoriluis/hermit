import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { afterEach, test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { registroDeImagen } from '../server/flow/hilo-imagen.ts'
import { flow } from '../server/flow/index.ts'
import { falla } from '../server/http.ts'
import { errorDe } from './errores.ts'
import {
  AJUSTES_EDICION_IMAGEN,
  type AjusteEdicionImagen,
  ESTILOS_IMAGEN,
  type EstiloImagen,
  HERRAMIENTAS_IMAGEN,
  type ImagenEstudio,
  type MarcaImagen,
  MODELO_RECORTE,
  MODELO_SUBIDA,
  PASOS_IMAGEN,
  PEDIDO_RECORTE,
  pedidoAutomatico,
  pedidoEnIdioma
} from './estilos-imagen.ts'
import { type Idioma, ponerIdioma } from './idioma.ts'
import type { AgentEvent, SessionMeta } from './types.ts'

/** El retoque en dos idiomas (Spec 13): cambia lo que se ve, nunca lo que lee el modelo ni lo que se guarda. */

afterEach(() => ponerIdioma('es-419'))

const en = <T>(idioma: Idioma, leer: () => T): T => {
  ponerIdioma(idioma)
  return leer()
}
const nombres = (tabla: Record<string, { nombre: string }>) => Object.values(tabla).map((x) => x.nombre)
const TODOS = Object.keys(AJUSTES_EDICION_IMAGEN) as AjusteEdicionImagen[]
const zona = (herramienta: MarcaImagen['herramienta']): MarcaImagen => ({
  x: 10,
  y: 10,
  ancho: 20,
  alto: 15,
  herramienta,
  contorno: [
    { x: 10, y: 10 },
    { x: 30, y: 13 },
    { x: 16, y: 25 }
  ]
})
const ZONAS = [zona('editar'), zona('quitar'), zona('conservar')]
const PEDIDO_COMPLETO =
  'Quitar los objetos marcados · Mejorar iluminación · Corregir color · Recuperar detalle · Restaurar fotografía · ' +
  'Colorizar foto antigua · Retocar retrato · Reducir reflejos · Corregir perspectiva · Reemplazar fondo · ' +
  'Cambiar estilo visual · Añadir un elemento · Reemplazar un elemento · Desenfocar fondo · Reencuadrar imagen · ' +
  'Foto de producto'

test('los nombres de estilos, herramientas y pasos se leen en el idioma de ahora', () => {
  assert.deepEqual(nombres(ESTILOS_IMAGEN), ['Libre', 'Realista', 'Anime', 'Futurista', 'Editorial', 'Acuarela'])
  assert.deepEqual(nombres(HERRAMIENTAS_IMAGEN), ['Cambiar zona', 'Quitar objeto', 'Conservar zona'])
  assert.equal(PASOS_IMAGEN.turno, 'Esperando turno en Google Flow…')
  ponerIdioma('en')
  assert.deepEqual(nombres(ESTILOS_IMAGEN), ['Freeform', 'Realistic', 'Anime', 'Futuristic', 'Editorial', 'Watercolor'])
  assert.deepEqual(nombres(HERRAMIENTAS_IMAGEN), ['Change area', 'Remove object', 'Keep area'])
  assert.equal(PASOS_IMAGEN.turno, 'Waiting for its turn in Google Flow…')
  // La palabra que va al disco es siempre la misma.
  assert.deepEqual(
    Object.values(ESTILOS_IMAGEN).map((e) => e.guardado),
    en('es-419', () => nombres(ESTILOS_IMAGEN))
  )
})

test('el pedido que arma el editor es el mismo en los dos idiomas, y solo cambia cómo se enseña', () => {
  // Al revés de como se eligieron: van en el orden de los menús.
  const edicion = { marcas: ZONAS, ajustesEdicion: [...TODOS].reverse() }
  for (const idioma of ['es-419', 'en', 'es-419-x-largo'] as const)
    assert.equal(
      en(idioma, () => pedidoAutomatico(edicion)),
      PEDIDO_COMPLETO,
      idioma
    )
  assert.equal(pedidoAutomatico({ marcas: [zona('conservar')] }), '', 'conservar solo no pide nada')

  const visto = (prompt: string, modelo = 'chatgpt', ajustesEdicion?: AjusteEdicionImagen[], marcas = ZONAS) => [
    en('es-419', () => pedidoEnIdioma({ prompt, modelo, marcas, ajustesEdicion })),
    en('en', () => pedidoEnIdioma({ prompt, modelo, marcas, ajustesEdicion }))
  ]
  const automatico = 'Quitar los objetos marcados · Corregir color · Reemplazar fondo'
  assert.deepEqual(visto(automatico, 'chatgpt', ['fondo', 'color']), [
    automatico,
    'Remove the marked objects · Correct color · Replace background'
  ])
  assert.deepEqual(visto(PEDIDO_RECORTE, MODELO_RECORTE), ['Quitar el fondo', 'Remove the background'])
  assert.deepEqual(visto('Imagen subida', MODELO_SUBIDA), ['Imagen subida', 'Uploaded image'])
  // Lo que escribió la persona no se toca, aunque diga lo mismo que un botón.
  for (const suyo of ['Un árbol', 'Corregir color', PEDIDO_RECORTE, 'Imagen subida', ''])
    assert.deepEqual(visto(suyo), [suyo, suyo])
})

test('el mismo estilo y las mismas zonas mandan al modelo la misma instrucción en los dos idiomas', async () => {
  const app = await mkdtemp(join(tmpdir(), 'hermit-retoque-'))
  try {
    const recibidos: string[] = []
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
      'base64'
    )
    const nunca = async () => {
      throw new Error('No debe abrir Google Flow')
    }
    const servicio = flow(
      app,
      { cuenta: () => null, enEdge: nunca, abrirEnEdge: nunca },
      {
        preparar: nunca,
        async chatgpt(prompt) {
          recibidos.push(prompt)
          return png
        }
      }
    )
    const carpeta = join(app, 'data', 'imagenes')
    await mkdir(carpeta, { recursive: true })
    const origen = '1795276800000-abc123abc123'
    const base = { id: origen, prompt: 'Un árbol', estilo: 'anime', modelo: 'chatgpt', formato: '1:1', creada: 1 }
    await writeFile(join(carpeta, `${origen}.json`), JSON.stringify(base))
    await writeFile(join(carpeta, `${origen}.jpg`), png)
    await writeFile(join(carpeta, `${origen}.jpg.huella`), 'chatgpt')

    /** Pide una imagen, espera a que llegue y devuelve lo que leyó el modelo y lo que quedó guardado de ella. */
    const pedir = async (pedido: object) => {
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(pedido))]), {
        method: 'POST',
        url: '/api/flow/estudio',
        headers: {}
      })
      const partes: Buffer[] = []
      let status = 0
      const res = Object.assign(
        new Writable({
          write(trozo: Buffer, _codificacion, listo) {
            partes.push(trozo)
            listo()
          }
        }),
        {
          writeHead(codigo: number) {
            status = codigo
          }
        }
      )
      const antes = recibidos.length
      await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, '/api/flow/estudio')
      const contestado = Buffer.concat(partes).toString()
      assert.equal(status, 200, contestado)
      for (let i = 0; i < 200 && recibidos.length === antes; i++) await esperar(20)
      assert.equal(recibidos.length, antes + 1, 'el modelo recibió el pedido')
      const { id } = JSON.parse(contestado) as ImagenEstudio
      const { id: _id, creada: _creada, ...guardado } = JSON.parse(await readFile(join(carpeta, `${id}.json`), 'utf8'))
      return { instruccion: recibidos.at(-1), guardado }
    }
    const pedirTodo = async (idioma: Idioma) => {
      ponerIdioma(idioma)
      const comun = { modelo: 'chatgpt', formato: '1:1' }
      const salidas = []
      for (const estilo of Object.keys(ESTILOS_IMAGEN) as EstiloImagen[])
        salidas.push(await pedir({ ...comun, estilo, prompt: 'Un árbol' }))
      const edicion = { marcas: ZONAS, ajustesEdicion: TODOS }
      salidas.push(await pedir({ ...comun, ...edicion, estilo: 'anime', origen, prompt: pedidoAutomatico(edicion) }))
      return salidas
    }
    const español = await pedirTodo('es-419')
    assert.deepEqual(await pedirTodo('en'), español)
    assert.match(español[1].instruccion ?? '', /Dirección visual: Fotografía realista\./)
    const editada = español.at(-1)
    assert.ok(editada?.instruccion?.includes(`Instrucción original del usuario: ${PEDIDO_COMPLETO}\n`))
    assert.match(editada?.instruccion ?? '', /Borra el objeto de esta zona/)
    assert.equal(editada?.guardado.prompt, PEDIDO_COMPLETO)
  } finally {
    await rm(app, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

test('el chat de una imagen se escribe en el idioma de ahora, y su error guarda la clave', () => {
  const eventos: AgentEvent[] = []
  const titulos: string[] = []
  const registrar = registroDeImagen(
    {
      list: () => [],
      create({ title }) {
        titulos.push(title)
        return { id: 'hilo' } as SessionMeta
      },
      registrarImagen: (_id, ...nuevos) => void eventos.push(...nuevos)
    },
    'carpeta'
  )
  const base: ImagenEstudio = {
    id: 'a',
    prompt: '',
    estilo: 'libre',
    modelo: 'chatgpt',
    formato: '1:1',
    creada: 1,
    orquestador: 'un-modelo'
  }
  const escrito = (idioma: Idioma) => {
    eventos.length = 0
    ponerIdioma(idioma)
    const nueva = registrar(base, base)
    nueva?.promptListo({ texto: 'Un árbol' })
    nueva?.terminar()
    registrar(base, { ...base, id: 'b', origen: 'a' })?.terminar()
    return eventos.flatMap((e) => (e.t === 'text' ? [e.delta] : []))
  }
  assert.deepEqual(escrito('es-419'), [
    '**El prompt**\n\n    Un árbol',
    'Imagen lista. [Abrirla en el editor](#/imagenes/editar/a)',
    'Imagen editada. [Abrir esta versión en el editor](#/imagenes/editar/b)'
  ])
  assert.deepEqual(escrito('en'), [
    '**The prompt**\n\n    Un árbol',
    'Image ready. [Open it in the editor](#/imagenes/editar/a)',
    'Image edited. [Open this version in the editor](#/imagenes/editar/b)'
  ])
  assert.deepEqual([titulos[0], titulos.at(-1)], ['Imagen', 'Image'])

  ponerIdioma('es-419')
  registrar(base, base)?.terminar(errorDe(falla(500, 'retoque', 'recorteFalloPor', 'sin memoria')), 5)
  assert.deepEqual(eventos.at(-1), {
    t: 'turn_end',
    at: 5,
    ok: false,
    error: 'No se pudo quitar el fondo: sin memoria',
    clave: 'retoque.recorteFalloPor',
    datos: ['sin memoria']
  })
  registrar(base, base)?.terminar('Se cortó', 6)
  assert.deepEqual(eventos.at(-1), { t: 'turn_end', at: 6, ok: false, error: 'Se cortó' })
})
