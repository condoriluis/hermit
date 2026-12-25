import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { type Dicho, ErrorConClave, errorDe, primeraLinea } from '../../shared/errores.ts'
import {
  AJUSTES_EDICION_IMAGEN,
  ESTILOS_IMAGEN,
  HERRAMIENTAS_IMAGEN,
  type ImagenEstudio,
  type MarcaImagen,
  MODELO_RECORTE,
  type PasoImagen
} from '../../shared/estilos-imagen.ts'
import { tipoDeArchivo } from '../../shared/flow.ts'
import type { TrabajoFlow } from '../../shared/types.ts'
import { moverProyectos } from '../borrar-hilo.ts'
import { guardar } from '../disco.ts'
import { falla } from '../http.ts'
import { miniaturas } from '../miniaturas.ts'
import type { almacenFlow } from './almacen.ts'
import type { PromptPreparado, registroDeImagen } from './hilo-imagen.ts'

/**
 * El estudio de Imágenes (`/api/flow/estudio`, `web/src/EstudioImagenes.tsx`): cada quien pide una imagen sin agente, con un
 * estilo (`shared/estilos-imagen.ts`), un modelo de Flow (por la misma fila y las mismas cuentas de `index.ts`), ChatGPT
 * (`imagen-codex.ts`) o el recorte local que quita el fondo (`recorte.ts`). Editar una de la galería la manda como
 * referencia, con las zonas que marcaste (cambiar, quitar, conservar) y los ajustes de un clic (`AJUSTES_EDICION_IMAGEN`)
 * dichos en el pedido; también una imagen tuya, subida con `/api/flow/estudio/subir`. Con un modelo de «Prompt», un
 * agente escribe antes el pedido (`preparar`) y el estudio lo guarda como un chat de la imagen (`hilo-imagen.ts`). Todo
 * queda en `data/imagenes`: la imagen, su `.huella` y sus datos en un `.json`. Hasta `LIMITE_ESTUDIO` pedidos a la vez.
 * La galería pide páginas (`?antes=<id>&n=<cuántas>`, por id: una imagen nueva o una borrada no hace saltar ni repetir
 * ninguna) con el total, y cada imagen en pequeño (`/api/flow/estudio/<id>?mini`, un WebP hecho una vez y guardado en
 * `data/imagenes/miniaturas`, que se aparta con ella al borrarla). La imagen entera queda para el editor y las
 * descargas. Borrar aparta, con «Deshacer», y renombrar guarda `nombre` en su `.json` (`server/papelera-imagenes.ts`).
 *
 * Su cola (`encargos`) hace de una en una y en orden lo de ChatGPT, el recorte y lo que lleva una imagen hasta la fila de
 * Google Flow. Ya en esa fila (`enFlow`), que puede esperar horas a sus cuentas, no retiene a las demás: solo la siguiente
 * de Flow aguarda a que acabe, para ir en su orden y ver la pausa que deje. Mientras espera se puede cancelar
 * (`esperaEnFlow`, `quitarEncargo`) y no cuenta como trabajo (`estudioOcupado`): si Hermit se cierra, ese pedido se pierde
 * sin gastar, y sus datos los recoge `apartarHuerfanas` (`server/papelera-imagenes.ts`).
 *
 * Aquí está lo que comparten sus rutas: los datos de cada imagen, que se recuerdan; su cola y las imágenes de un chat que
 * se borra con ellas. Las rutas, en `rutas-estudio.ts` (la galería y los pedidos) y
 * `rutas-imagen.ts` (lo de cada imagen). De la fila de Google Flow (`index.ts`) recibe sus cuentas, sus ajustes (la pausa)
 * y `pedir`. Todo su estado es de cada llamada a `flow()`: nada de aquí es global.
 */

export interface MotoresEstudio {
  preparar(modelo: string, prompt: string, formato: string, carpeta: string): Promise<PromptPreparado>
  chatgpt(prompt: string, formato: string, carpeta: string, referencia?: string): Promise<Uint8Array>
  quitarFondo?(referencia: string, marcas: MarcaImagen[]): Promise<Uint8Array>
  registrar?: ReturnType<typeof registroDeImagen>
}
export type EncargoImagen = ImagenEstudio &
  Dicho & {
    estado: 'en-fila' | 'preparando' | 'generando' | 'error'
    error?: string
    paso?: PasoImagen
  }
/** Una imagen que se pide a la fila de Google Flow (`pedir`, en `index.ts`). */
export type PedidoDeImagen = {
  tipo: 'imagen'
  prompt: string
  modelo: string
  formato: string
  salida: string
  tope: number
  referencias: string[]
  cuadros: string[]
  estudio: EncargoImagen
}
type EnFila = Pick<TrabajoFlow, 'estado' | 'error' | 'clave' | 'datos'>
type Registro = ReturnType<NonNullable<MotoresEstudio['registrar']>>
/** Si la imagen la hace Google Flow, y no ChatGPT ni el recorte local. */
const esDeFlow = ({ modelo }: ImagenEstudio) => modelo !== 'chatgpt' && modelo !== MODELO_RECORTE
export const ID_IMAGEN = /^\d{13}-[a-f0-9]{12}$/

function describirMarca(m: MarcaImagen, i: number): string {
  const instruccion = m.herramienta ? HERRAMIENTAS_IMAGEN[m.herramienta].instruccion : ''
  const zona = m.contorno
    ? `Contorno cerrado, pares (x,y) en % desde la esquina superior izquierda: ${m.contorno.map(({ x, y }) => `(${x},${y})`).join(' ')}. Solo el interior delimitado por este contorno pertenece a la zona.`
    : `x=${m.x}%, y=${m.y}%, ancho=${m.ancho}%, alto=${m.alto}% desde la esquina superior izquierda.`
  return `Zona ${i + 1}: ${zona} ${instruccion}`.trimEnd()
}

export function estudioImagenes({
  app,
  motores,
  ajustes,
  cuentas,
  pedir,
  retirar
}: {
  app: string
  motores?: MotoresEstudio
  ajustes: ReturnType<typeof almacenFlow>['ajustes']
  /** Las cuentas de Google con que se genera. */
  cuentas(): unknown[]
  /** Pone la imagen en la fila de Google Flow y devuelve su trabajo, que la fila va cambiando. */
  pedir(d: PedidoDeImagen): EnFila
  /** Saca de esa fila un trabajo que aún no empieza: ya no se genera. */
  retirar(trabajo: EnFila): void
}) {
  const estudio = join(app, 'data', 'imagenes')
  // Las miniaturas de la galería: no caducan, se borran con su imagen.
  const minis = miniaturas(join(estudio, 'miniaturas'), Number.POSITIVE_INFINITY)
  const metadatosEstudio = new Map<string, ImagenEstudio>()
  async function leerImagenEstudio(nombre: string) {
    const cache = metadatosEstudio.get(nombre)
    if (cache) return cache
    try {
      const datos = JSON.parse(await readFile(join(estudio, nombre), 'utf8')) as ImagenEstudio
      metadatosEstudio.set(nombre, datos)
      if (metadatosEstudio.size > 120) metadatosEstudio.delete(metadatosEstudio.keys().next().value!)
      return datos
    } catch {
      return null
    }
  }
  function guardarMetadatos({ estado, error, clave, datos, paso, ...imagen }: EncargoImagen) {
    const nombre = `${imagen.id}.json`
    guardar(join(estudio, nombre), JSON.stringify(imagen))
    metadatosEstudio.delete(nombre)
  }

  async function imagenDePartida(actual: ImagenEstudio): Promise<ImagenEstudio> {
    let base = actual
    const visitadas = new Set<string>()
    while (base.origen) {
      visitadas.add(base.id)
      const id = base.raiz ?? base.origen
      if (!ID_IMAGEN.test(id) || visitadas.has(id)) break
      const anterior = await leerImagenEstudio(`${id}.json`)
      if (!anterior) return base.raiz ? { ...base, id } : base
      base = anterior
    }
    return base
  }
  const encargos = new Map<string, EncargoImagen>()
  let procesandoEstudio = false
  /** La que está en la fila de Google Flow. Mientras la hay, la siguiente de Flow no se le entrega. */
  let enFlow: { id: string; trabajo: EnFila; registro: Registro } | undefined
  /** Si algo trabaja. La que solo espera a sus cuentas no cuenta, como un pedido de un agente en la fila de Flow. */
  const estudioOcupado = () => procesandoEstudio || (!!enFlow && enFlow.trabajo.estado !== 'esperando')
  /** Si la imagen está en la fila de Flow sin que ninguna cuenta la haya empezado: se puede cancelar sin gastar. */
  const esperaEnFlow = (id: string) =>
    enFlow?.id === id && (enFlow.trabajo.estado === 'en-fila' || enFlow.trabajo.estado === 'esperando')

  /**
   * Cierra el turno de la imagen en su chat. Si no se puede escribir (el disco lleno, el chat ya no está), se anota y nada
   * más: ni la imagen ni la cola dependen de eso, y suelto tumbaría el servidor.
   */
  function cerrarTurno(registro: Registro, error?: Dicho & { error: string }) {
    try {
      registro?.terminar(error)
    } catch (e) {
      console.error('imágenes: no se pudo cerrar el turno en su chat', e)
    }
  }

  /** Olvida un pedido que no empezó o que falló. Si esperaba en la fila de Flow, sale también de ella y sigue el siguiente. */
  function quitarEncargo(id: string) {
    encargos.delete(id)
    if (!enFlow || !esperaEnFlow(id)) return
    const { trabajo, registro } = enFlow
    enFlow = undefined
    retirar(trabajo)
    cerrarTurno(registro, errorDe(falla(409, 'imagenes', 'cancelada')))
    void procesarEstudio()
  }

  function pausaEstudio() {
    const calmaHasta = ajustes.calmaHasta ?? 0
    if (!calmaHasta || calmaHasta <= Date.now()) return undefined
    return falla(429, 'imagenes', 'pausa', calmaHasta)
  }

  /** La carpeta de trabajo de un pedido (`pedidos/<id>`), si `pedidos` es de verdad una carpeta y no un enlace a otra. */
  function carpetaDePedido(id: string): string[] {
    const pedidos = join(estudio, 'pedidos')
    return lstatSync(pedidos, { throwIfNoEntry: false })?.isDirectory() ? [join(pedidos, id)] : []
  }

  function archivosDelHilo(raiz: string) {
    const ids = new Set([raiz])
    if (!ID_IMAGEN.test(raiz) || !existsSync(estudio)) return { ids, archivos: [], ocupado: false }
    const imagenes = readdirSync(estudio).flatMap((nombre) => {
      if (!nombre.endsWith('.json') || !ID_IMAGEN.test(nombre.slice(0, -5))) return []
      const archivo = join(estudio, nombre)
      if (!lstatSync(archivo, { throwIfNoEntry: false })?.isFile()) return []
      try {
        const imagen = JSON.parse(readFileSync(archivo, 'utf8')) as ImagenEstudio
        return imagen.id === nombre.slice(0, -5) ? [imagen] : []
      } catch {
        return []
      }
    })
    for (const imagen of imagenes.sort((a, b) => a.creada - b.creada)) {
      if (imagen.raiz === raiz || (imagen.origen && ids.has(imagen.origen))) ids.add(imagen.id)
    }
    const archivos = [...ids]
      .flatMap((id) => [
        ...['.jpg', '.jpg.huella', '.json'].map((ext) => join(estudio, id + ext)),
        ...carpetaDePedido(id)
      ])
      .filter((ruta) => lstatSync(ruta, { throwIfNoEntry: false }))
    const ocupado = [...encargos.values()].some(
      (p) => p.estado !== 'error' && (ids.has(p.id) || (p.origen && ids.has(p.origen)) || p.raiz === raiz)
    )
    return { ids, archivos, ocupado }
  }

  function moverImagenesDelHilo(plan: ReturnType<typeof archivosDelHilo>) {
    if (plan.ocupado) throw falla(409, 'imagenes', 'chatOcupado')
    const movidas = moverProyectos(plan.archivos)
    return {
      restaurar: movidas.restaurar,
      limpiar() {
        for (const id of plan.ids) {
          metadatosEstudio.delete(id + '.json')
          encargos.delete(id)
          void minis.quitar(id)
        }
        return movidas.limpiar()
      }
    }
  }

  /** Cierra un pedido: hecho, ya es una imagen; con `error`, se queda en la galería diciéndolo. Su referencia se quita. */
  async function acabar(actual: EncargoImagen, registro: Registro, referencia?: string, error?: unknown) {
    if (error === undefined) {
      cerrarTurno(registro)
      encargos.delete(actual.id)
    } else {
      actual.estado = 'error'
      const dicho = { ...errorDe(error), error: primeraLinea(error) }
      Object.assign(actual, dicho)
      cerrarTurno(registro, dicho)
      const errores = [...encargos.values()].filter((p) => p.estado === 'error')
      for (const anterior of errores.slice(0, -12)) encargos.delete(anterior.id)
    }
    if (referencia) await rm(referencia, { force: true }).catch(() => {})
  }

  /** Sigue la imagen que está en la fila de Flow hasta que acaba, sin retener la cola; luego pasa la siguiente de Flow. */
  async function seguirEnFlow(actual: EncargoImagen, trabajo: EnFila, registro: Registro, referencia?: string) {
    enFlow = { id: actual.id, trabajo, registro }
    while (trabajo.estado === 'en-fila' || trabajo.estado === 'generando' || trabajo.estado === 'esperando')
      await new Promise((r) => setTimeout(r, 600))
    // Cancelada: `quitarEncargo` ya cerró lo suyo.
    if (enFlow?.trabajo !== trabajo) return
    try {
      const hecha = trabajo.estado === 'lista'
      await acabar(
        actual,
        registro,
        referencia,
        hecha
          ? undefined
          : trabajo.error
            ? new ErrorConClave(trabajo.error, trabajo)
            : falla(502, 'imagenes', 'flowSinTerminar')
      )
    } finally {
      enFlow = undefined
      void procesarEstudio()
    }
  }

  const siguiente = () => [...encargos.values()].find((p) => p.estado === 'en-fila' && !(enFlow && esDeFlow(p)))

  async function procesarEstudio() {
    if (procesandoEstudio) return
    procesandoEstudio = true
    try {
      for (let actual = siguiente(); actual; actual = siguiente()) {
        const { id, prompt, estilo, modelo, formato, orquestador, origen, marcas, ajustesEdicion } = actual
        const chatgpt = modelo === 'chatgpt'
        const recorte = modelo === MODELO_RECORTE
        let registro: Registro
        let referencia: string | undefined
        try {
          if (origen) {
            actual.estado = 'preparando'
            actual.paso = 'referencia'
          }
          const base = origen ? await imagenDePartida(actual) : actual
          if (origen) {
            actual.raiz = base.id
            guardarMetadatos(actual)
          }
          registro = motores?.registrar?.(base, actual)
          const pausa = !chatgpt && !recorte && pausaEstudio()
          if (pausa) throw pausa
          if (!chatgpt && !recorte && !cuentas().length) throw falla(409, 'imagenes', 'sinCuenta')
          const salida = join(estudio, `${id}.jpg`)
          if (recorte) {
            actual.estado = 'generando'
            actual.paso = 'recortar'
            const bytes = await motores!.quitarFondo!(join(estudio, `${origen}.jpg`), marcas ?? [])
            if (bytes[0] !== 0x89 || tipoDeArchivo(bytes) !== 'imagen') throw falla(502, 'imagenes', 'recorteInvalido')
            actual.paso = 'guardar'
            guardar(salida, bytes)
            guardar(`${salida}.huella`, MODELO_RECORTE)
            await acabar(actual, registro)
            continue
          }
          const carpetaPedido = join(estudio, 'pedidos', id)
          if (chatgpt || orquestador || origen) mkdirSync(carpetaPedido, { recursive: true })
          if (origen) {
            actual.estado = 'preparando'
            actual.paso = 'referencia'
            const bytes = await readFile(join(estudio, `${origen}.jpg`))
            if (tipoDeArchivo(bytes) !== 'imagen') throw falla(409, 'imagenes', 'sinOriginal')
            referencia = join(carpetaPedido, bytes[0] === 0x89 ? 'original.png' : 'original.jpg')
            guardar(referencia, bytes)
          }
          const guia = ESTILOS_IMAGEN[estilo].guia
          const descripcion = [
            origen
              ? 'Edita la imagen original adjunta. Conserva el contenido, la identidad y el encuadre fuera de los cambios pedidos. No dibujes marcas ni números en el resultado.'
              : '',
            `Instrucción original del usuario: ${prompt}`,
            ...(ajustesEdicion ?? []).map((id) => AJUSTES_EDICION_IMAGEN[id]),
            guia && !origen ? `Dirección visual: ${guia}` : '',
            ...(marcas ?? []).map(describirMarca)
          ]
            .filter(Boolean)
            .join('\n\n')
          actual.estado = orquestador ? 'preparando' : 'generando'
          if (orquestador) actual.paso = 'prompt'
          const preparado = orquestador
            ? await motores!.preparar(orquestador, descripcion, formato, carpetaPedido)
            : undefined
          if (preparado) {
            actual.promptPreparado = preparado.texto
            guardarMetadatos(actual)
            registro?.promptListo(preparado)
          }
          const texto = preparado
            ? `${descripcion}\n\nSugerencias de composición (solo si respetan la instrucción original): ${preparado.texto}`
            : descripcion
          actual.estado = 'generando'
          if (chatgpt) {
            actual.paso = 'generar'
            const bytes = await motores!.chatgpt(texto, formato, carpetaPedido, referencia)
            if (tipoDeArchivo(bytes) !== 'imagen') throw falla(502, 'imagenes', 'chatgptInvalida')
            actual.paso = 'guardar'
            guardar(salida, bytes)
            guardar(`${salida}.huella`, 'chatgpt')
          } else {
            const pausa = pausaEstudio()
            if (pausa) throw pausa
            actual.paso = 'turno'
            const trabajo = pedir({
              tipo: 'imagen',
              prompt: texto,
              modelo,
              formato,
              salida,
              tope: 0,
              referencias: referencia ? [referencia] : [],
              cuadros: [],
              estudio: actual
            })
            void seguirEnFlow(actual, trabajo, registro, referencia)
            continue
          }
          await acabar(actual, registro, referencia)
        } catch (e) {
          await acabar(actual, registro, referencia, e)
        }
      }
    } finally {
      procesandoEstudio = false
    }
  }

  return {
    estudio,
    minis,
    metadatosEstudio,
    leerImagenEstudio,
    encargos,
    estudioOcupado,
    esperaEnFlow,
    quitarEncargo,
    carpetaDePedido,
    pausaEstudio,
    archivosDelHilo,
    moverImagenesDelHilo,
    procesarEstudio
  }
}
export type EstudioImagenes = ReturnType<typeof estudioImagenes>
