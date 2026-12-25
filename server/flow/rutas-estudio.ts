import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import {
  AJUSTES_EDICION_IMAGEN,
  areaDeContorno,
  ESTILOS_IMAGEN,
  HERRAMIENTAS_IMAGEN,
  LIMITE_ESTUDIO,
  LIMITE_MARCAS,
  LIMITE_PUNTOS_MARCA,
  type MarcaImagen,
  MODELO_RECORTE,
  PEDIDO_RECORTE
} from '../../shared/estilos-imagen.ts'
import { FORMATOS_IMAGEN, MODELOS_IMAGEN } from '../../shared/flow.ts'
import { guardar } from '../disco.ts'
import { cuerpo, json } from '../http.ts'
import type { almacenFlow } from './almacen.ts'
import { SIN_CUENTA, SIN_DERECHOS } from './avisos.ts'
import { type EncargoImagen, type EstudioImagenes, ID_IMAGEN, type MotoresEstudio } from './estudio.ts'

/**
 * `/api/flow/estudio`, la ruta de la galería del estudio de Imágenes: con GET, una página de las terminadas y los pedidos
 * en curso; con POST, una imagen nueva o la edición de una, que entra en la cola de `estudio.ts`.
 */

/** Cuántas imágenes del estudio van por página si no se pide otro número: las 60 de siempre. */
const PAGINA_ESTUDIO = 60
/** Que la zona (ya con la forma de `Marca`) quepa en la imagen, con una herramienta que exista y su contorno dentro. */
function marcaValida(m: z.output<typeof Marca>): m is MarcaImagen {
  return (
    [m.x, m.y, m.ancho, m.alto].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) &&
    m.ancho > 0 &&
    m.alto > 0 &&
    m.x + m.ancho <= 100.001 &&
    m.y + m.alto <= 100.001 &&
    (m.herramienta === undefined || esClave(HERRAMIENTAS_IMAGEN, m.herramienta)) &&
    (m.contorno === undefined ||
      (m.contorno.length >= 3 &&
        m.contorno.length <= LIMITE_PUNTOS_MARCA &&
        m.contorno.every(
          (p) =>
            Number.isFinite(p.x) &&
            Number.isFinite(p.y) &&
            p.x >= m.x &&
            p.x <= Math.min(100, m.x + m.ancho + 0.001) &&
            p.y >= m.y &&
            p.y <= Math.min(100, m.y + m.alto + 0.001)
        ) &&
        areaDeContorno(m.contorno) >= 0.5))
  )
}

/** Si `v` es una de las claves de `objeto`. */
const esClave = <T extends object>(objeto: T, v: string): v is Extract<keyof T, string> => Object.hasOwn(objeto, v)

/** Una zona marcada en la imagen (`MarcaImagen`); `marcaValida` mira que quepa. */
const Marca = z.object({
  x: z.number(),
  y: z.number(),
  ancho: z.number(),
  alto: z.number(),
  herramienta: z.string().optional(),
  contorno: z.array(z.object({ x: z.number(), y: z.number() })).optional()
})

/** `POST /api/flow/estudio`: una imagen nueva, o la edición de una de la galería (`origen`). */
const PedidoEstudio = z.object({
  prompt: z.string().optional(),
  estilo: z.string(),
  modelo: z.string(),
  formato: z.string(),
  orquestador: z.string().optional(),
  origen: z.string().optional(),
  marcas: z.array(Marca).optional(),
  ajustesEdicion: z.array(z.string()).optional()
})

export function rutasEstudio({
  estudio,
  leerImagenEstudio,
  encargos,
  esperaEnFlow,
  procesarEstudio,
  pausaEstudio,
  motores,
  ajustes,
  cuentas
}: Pick<
  EstudioImagenes,
  'estudio' | 'leerImagenEstudio' | 'encargos' | 'esperaEnFlow' | 'procesarEstudio' | 'pausaEstudio'
> & {
  motores?: MotoresEstudio
  ajustes: ReturnType<typeof almacenFlow>['ajustes']
  cuentas(): unknown[]
}) {
  return async function estudioApi(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    const metodo = req.method ?? 'GET'
    if (path === '/api/flow/estudio' && metodo === 'GET') {
      // `cancelable`: empezó, pero solo espera en la fila de Google Flow. La galería deja cancelarla, como una en cola.
      const pedidos = [...encargos.values()].map((p) => ({ ...p, ...(esperaEnFlow(p.id) ? { cancelable: true } : {}) }))
      const nombres = await readdir(estudio).catch((e) => {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw e
      })
      const disponibles = new Set(nombres)
      const completa = (id: string) =>
        disponibles.has(`${id}.jpg.huella`) && disponibles.has(`${id}.jpg`) && disponibles.has(`${id}.json`)
      const parametros = new URL(req.url ?? path, 'http://localhost').searchParams
      const imagenId = parametros.get('imagen')
      const seleccionada =
        imagenId && ID_IMAGEN.test(imagenId) && completa(imagenId) ? leerImagenEstudio(`${imagenId}.json`) : null
      // Las terminadas, de la más nueva a la más vieja (el id empieza por la hora). La página empieza después de `antes`
      // aunque ya no exista: así una imagen nueva o una borrada no corre las demás.
      const ids = nombres
        .filter((n) => /^\d{13}-[a-f0-9]{12}\.json$/.test(n))
        .map((n) => n.slice(0, -5))
        .filter(completa)
        .sort()
        .reverse()
      const antes = parametros.get('antes')
      const desde = antes && ID_IMAGEN.test(antes) ? ids.findIndex((id) => id < antes) : 0
      const cuantas = Math.min(Math.max(Math.trunc(Number(parametros.get('n'))) || PAGINA_ESTUDIO, 1), 200)
      const pagina = desde < 0 ? [] : ids.slice(desde, desde + cuantas)
      const imagenes = await Promise.all(
        pagina.map((id) => (id === imagenId ? seleccionada : leerImagenEstudio(`${id}.json`)))
      )
      return json(res, 200, {
        imagenes: imagenes.filter(Boolean),
        total: ids.length,
        siguiente: desde >= 0 && desde + cuantas < ids.length ? pagina.at(-1) : null,
        pedidos: pedidos.filter((p) => !completa(p.id)),
        conectado: cuentas().length > 0,
        chatgpt: !!motores,
        recorte: !!motores?.quitarFondo,
        derechos: !!ajustes.derechos,
        ...(imagenId === null ? {} : { imagen: await seleccionada })
      })
    }
    if (path === '/api/flow/estudio' && metodo === 'POST') {
      const d = await cuerpo(req, PedidoEstudio)
      const { estilo, modelo, formato, orquestador, origen, marcas, ajustesEdicion } = d
      const chatgpt = modelo === 'chatgpt'
      const recorte = modelo === MODELO_RECORTE
      const prompt = recorte ? PEDIDO_RECORTE : (d.prompt?.trim() ?? '')
      if (!prompt || prompt.length > 4000)
        return json(res, 400, { error: 'Escribe una descripción de hasta 4000 caracteres.' })
      if (
        !esClave(ESTILOS_IMAGEN, estilo) ||
        !modelo ||
        (!chatgpt && !recorte && !MODELOS_IMAGEN.includes(modelo)) ||
        !Object.hasOwn(FORMATOS_IMAGEN, formato)
      )
        return json(res, 400, { error: 'Elige un estilo, modelo y formato disponibles.' })
      if (orquestador !== undefined && orquestador.length > 160)
        return json(res, 400, { error: 'Elige un orquestador de la lista.' })
      if ((chatgpt || orquestador) && !motores)
        return json(res, 409, { error: 'Los agentes del estudio no están disponibles.' })
      if (origen !== undefined && (!ID_IMAGEN.test(origen) || !existsSync(join(estudio, `${origen}.jpg.huella`))))
        return json(res, 400, { error: 'Elige una imagen de la galería para editar.' })
      if (marcas !== undefined && (!origen || marcas.length > LIMITE_MARCAS || !marcas.every(marcaValida)))
        return json(res, 400, { error: 'Las zonas marcadas no son válidas.' })
      if (
        ajustesEdicion !== undefined &&
        (!origen ||
          recorte ||
          ajustesEdicion.length > Object.keys(AJUSTES_EDICION_IMAGEN).length ||
          !ajustesEdicion.every((id) => esClave(AJUSTES_EDICION_IMAGEN, id)))
      )
        return json(res, 400, { error: 'Los ajustes de edición no son válidos.' })
      if (recorte && (!origen || orquestador || marcas?.some((m) => m.herramienta !== 'conservar')))
        return json(res, 400, { error: 'Elige una imagen y usa solo marcas de conservación para el recorte local.' })
      if (recorte && !motores?.quitarFondo) return json(res, 409, { error: 'El recorte local no está disponible.' })
      if (origen && !chatgpt && !recorte && !ajustes.derechos) return json(res, 409, { error: SIN_DERECHOS })
      if (!chatgpt && !recorte && !cuentas().length) return json(res, 409, { error: SIN_CUENTA })
      const pausa = !chatgpt && !recorte && pausaEstudio()
      if (pausa) return json(res, 429, { error: pausa })
      if ([...encargos.values()].filter((p) => p.estado !== 'error').length >= LIMITE_ESTUDIO)
        return json(res, 409, { error: 'La cola está llena. Espera a que termine alguna imagen.' })
      const creada = Date.now()
      const id = `${creada}-${randomBytes(6).toString('hex')}`
      const imagen = {
        id,
        prompt,
        estilo,
        modelo,
        formato,
        creada,
        ...(orquestador ? { orquestador } : {}),
        ...(origen ? { origen, marcas } : {}),
        ...(ajustesEdicion?.length ? { ajustesEdicion: [...new Set(ajustesEdicion)] } : {})
      }
      mkdirSync(estudio, { recursive: true })
      guardar(join(estudio, `${id}.json`), JSON.stringify(imagen))
      const actual: EncargoImagen = { ...imagen, estado: 'en-fila' }
      encargos.set(id, actual)
      void procesarEstudio()
      return json(res, 200, actual)
    }
    return false
  }
}
