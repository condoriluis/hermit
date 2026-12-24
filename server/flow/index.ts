import { createHash, randomBytes } from 'node:crypto'
import { mensaje, primeraLinea } from '../../shared/errores.ts'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { open, readFile, readdir, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { moverProyectos } from '../borrar-hilo.ts'
import { servir } from '../etapas.ts'
import { miniaturas } from '../miniaturas.ts'
import type { McpStdioServerConfig } from '@anthropic-ai/claude-agent-sdk'
import type { Browser } from 'playwright-core'
import {
  A_LA_VEZ,
  AVISO_FRENADA,
  CALMA,
  type Descanso,
  descansoNuevo,
  descansoVids,
  elegirCuenta,
  esFalloDeNavegador,
  esFalloTecnico,
  esOmni,
  esPasaTope,
  esRechazoDeContenido,
  espacioEntrePedidos,
  esVids,
  esperaDeLectura,
  type FalloLectura,
  FORMATOS_IMAGEN,
  FORMATOS_VIDEO,
  INGREDIENTES_VIDS,
  type Motivo,
  MODELOS_IMAGEN,
  MODELOS_VIDEO,
  motivoDeDescanso,
  motivoDeVids,
  notaPagina,
  OPCIONES_CLIPS,
  PAUSA_CUENTA,
  PERMISO_CREDITOS,
  PERMISO_MS,
  puede,
  RECHAZOS_PARA_BLOQUEAR,
  RECUERDA_RECHAZO,
  RESOLUCIONES_OMNI,
  type Saldo,
  saldoVigente as vigente,
  SEGUNDOS_VIDS,
  tipoDeArchivo,
  TOPE_CREDITOS,
  VIDEO_MAS_BARATO
} from '../../shared/flow.ts'
import type { EstadoFlow, GastoFlow, SaldoFlow, TrabajoFlow } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import {
  AJUSTES_EDICION_IMAGEN,
  areaDeContorno,
  ESTILOS_IMAGEN,
  HERRAMIENTAS_IMAGEN,
  LIMITE_ESTUDIO,
  LIMITE_MARCAS,
  LIMITE_PUNTOS_MARCA,
  MODELO_RECORTE,
  MODELO_SUBIDA,
  PEDIDO_RECORTE,
  type EstiloImagen,
  type ImagenEstudio,
  type MarcaImagen,
  type PasoImagen
} from '../../shared/estilos-imagen.ts'
import { z } from 'zod'
import { guardar } from '../disco.ts'
import {
  type Apartadero,
  apartadero,
  limpiarNombre,
  NOMBRE_MAXIMO,
  PedidoNombre,
  PedidoToken
} from '../papelera-imagenes.ts'
import { cuerpo, json } from '../http.ts'
import { type CuentaFlow, cuentasFlow, nombreNavegador } from './cuentas.ts'
import {
  FalloNavegador,
  generarEnFlow,
  leerSaldo,
  NoArranco,
  paginaFlow,
  ponerAportar,
  Rechazado,
  saldoEnFlow,
  SinEmpezar,
  URL_FLOW
} from './pagina.ts'
import type { PromptPreparado, registroDeImagen } from './hilo-imagen.ts'
import { generarImagenGemini, LimiteGemini, paginaGemini } from './gemini.ts'
import { generarEnVids, paginaVids } from './vids.ts'
import { imagenAVideo, MODOS_IMAGEN_VIDEO, previaMusica, SEGUNDOS_VIDEO, segundosVideo } from '../video-de-imagen.ts'
import { IDIOMA } from '../../shared/idioma.ts'

/**
 * Las imágenes (Nano Banana) y los videos (Veo) de Google Flow, en las cuentas de Google del usuario, como los generaría
 * él a mano: Flow no tiene API. Los agentes los piden con el MCP `flow` (`mcp.mjs`), que habla con la API de aquí.
 *
 * Genera con la cuenta de la voz (`server/voz/`, en su Edge y en su turno) y con las que se agreguen en Opciones
 * (`cuentas.ts`, cada una en su Edge), hasta `A_LA_VEZ` a la vez. Cada pedido va a la cuenta libre que lleva más sin
 * generar (`elegirCuenta`), para gastar parejo. Si Flow no lo empieza (sin créditos, frenada, sin sesión) no gastó: la
 * cuenta descansa (`descansos`) y el pedido pasa a otra que no lo haya probado. Si ninguna puede, el pedido no falla:
 * queda esperando (`esperando`) y Hermit lo reintenta solo (`despertar`) cuando la primera se libere, porque un agente no
 * tiene con qué esperar tres horas y reintentarlo a cada rato solo lo deja dando vueltas. La sesión de Google no la tiene
 * ningún agente. Lo generado queda en un proyecto de Flow para Hermit
 * (`proyectos`, uno por cuenta), y lo que dura cada pedido está en `pagina.ts`.
 *
 * Si Flow rechaza el pedido por su contenido (derechos, política de Google) no gasta y no es cosa de la cuenta: se apunta
 * por escena (su `escena`, o su `salida` si no la mandan) y, a las `RECHAZOS_PARA_BLOQUEAR` veces, la escena queda
 * bloqueada (`bloqueado`) y no se vuelve a pedir ni con otro prompt ni con otro nombre de archivo. Son tres vidas:
 * el pedido original, el cambio de verdad y la versión libre de derechos. Eso es lo que corta el bucle: un agente puede
 * reformular un prompt de derechos cien veces y ninguna va a funcionar, así que quién para lo decide Hermit, no el
 * modelo — y por escena, no por ruta, porque la ruta la elige el agente.
 *
 * Gasta los créditos del usuario, y por eso: cada pedido lee el costo antes de generar y no pasa de `tope`; si no cambió
 * nada desde el último archivo de esa ruta (`.huella`), no pide nada, y uno igual que ya está en fila no se repite.
 *
 * Lo que le queda a cada cuenta (`saldos`) se lee del menú de su cuenta en Flow tras cada video, antes de gastar en ella
 * cuando el número ya se reinició o no se conoce, y de todas al pedirlo (`/api/flow/saldos`, desde Opciones). Pasada la
 * hora de renovación el número guardado deja de valer: la cuenta cuenta su piso (`maximo`, lo más que se le vio) hasta que
 * llegue su relectura, que es cuando entra sola. Con menos de lo que cuesta el video más barato, la cuenta descansa hasta
 * que se renueve. Lo gastado en videos se apunta por día y por cuenta (`uso`), para verlo en Opciones.
 *
 * `aportar` es «Ayudar a mejorar Flow»: que Google use lo generado para sus productos. Sale apagado aunque en Flow venga
 * encendido, y cada quien lo cambia en Opciones. Se pone en cada cuenta antes de su primer pedido; si no se puede, no se
 * genera.
 *
 * `derechos` es la fecha en que el usuario confirmó que tiene los derechos de las imágenes que manda (referencias y
 * fotogramas) y que cumple la política de Google. Al subir una imagen, Flow pide aceptar eso mismo, y solo con esta
 * confirmación Hermit acepta por él (`subir` en `pagina.ts`): sin ella, un pedido con imágenes no se hace.
 *
 * El estudio de Imágenes (`/api/flow/estudio`, `web/src/EstudioImagenes.tsx`): cada quien pide una imagen sin agente, con un
 * estilo (`shared/estilos-imagen.ts`), un modelo de Flow (por la misma fila y las mismas cuentas de aquí), ChatGPT
 * (`imagen-codex.ts`) o el recorte local que quita el fondo (`recorte.ts`). Editar una de la galería la manda como
 * referencia, con las zonas que marcaste (cambiar, quitar, conservar) y los ajustes de un clic (`AJUSTES_EDICION_IMAGEN`)
 * dichos en el pedido; también una imagen tuya, subida con `/api/flow/estudio/subir`. Con un modelo de «Prompt», un
 * agente escribe antes el pedido (`preparar`) y el estudio lo guarda como un chat de la imagen (`hilo-imagen.ts`). Todo
 * queda en `data/imagenes`: la imagen, su `.huella` y sus datos en un `.json`. Hasta `LIMITE_ESTUDIO` pedidos a la vez.
 * La galería pide páginas (`?antes=<id>&n=<cuántas>`, por id: una imagen nueva o una borrada no hace saltar ni repetir
 * ninguna) con el total, y cada imagen en pequeño (`/api/flow/estudio/<id>?mini`, un WebP hecho una vez y guardado en
 * `data/imagenes/miniaturas`, que se aparta con ella al borrarla). La imagen entera queda para el editor y las
 * descargas. Borrar aparta, con «Deshacer», y renombrar guarda `nombre` en su `.json` (`server/papelera-imagenes.ts`).
 */

type Trabajo = TrabajoFlow & {
  estudio?: EncargoImagen
  prompt: string
  salida: string
  /** La escena que esto representa (p. ej. `esc-03`), si el agente la manda: los rechazos por contenido se cuentan por ella. */
  escena?: string
  huella: string
  tope: number
  formato: string
  resolucion?: string
  /** Solo en Google Vids: lo que dura el clip, de 3 a 15 s. Los de Flow duran 8. */
  segundos?: number
  /** Solo en imágenes: `gemini` la hace en gemini.google.com (`gemini.ts`); sin él, en Flow como siempre. */
  motor?: 'gemini'
  referencias: string[]
  cuadros: string[]
  /** Las cuentas donde Flow no lo empezó, y lo último que dijo. */
  probadas: string[]
  cuentaPreferida?: string
  ultimo?: string
  /** Cuándo se pidió: un permiso que nadie contesta vence. */
  creado: number
}
interface Ajustes {
  calmaHasta?: number
  aportar?: boolean
  derechos?: string
  proyectos?: Record<string, string>
  descansos?: Record<string, Descanso>
  /** El descanso de Google Vids, aparte del de Flow: gasta su propio cupo de video (`vids.ts`), no créditos. */
  descansosVids?: Record<string, Descanso>
  /** El archivo de Vids de cada cuenta (el que solo abre el panel «Vídeo de IA»). */
  proyectosVids?: Record<string, string>
  saldos?: Record<string, SaldoFlow>
  /** Por día (AAAA-MM-DD, del equipo) y por cuenta, los videos hechos y sus créditos. */
  uso?: Record<string, Record<string, GastoFlow>>
  /** Por escena (su `escena`, o su `salida` si no la mandan), los rechazos de Flow por su contenido: cuándo y cuántos. */
  rechazos?: Record<string, { veces: number; ultimo: number }>
  prioritaria?: string
  /** Por cuenta, por qué falló la última lectura de su saldo y cuándo se reintenta (`leerSaldos`). */
  erroresLeer?: Record<string, { motivo: FalloLectura; veces: number; ultimo: number; proximo: number; dicho?: string }>
}
/** Lo que Flow toma de la voz (`voz()`): su cuenta de Google y su Edge. */
export interface Google {
  cuenta(): string | null
  enEdge<T>(fn: (b: Browser) => Promise<T>): Promise<T>
  abrirEnEdge(url: string): Promise<void>
}

const ESPERA_MAXIMA = 50_000
const VENCE_PERMISO = 15 * 60_000
const SIN_CUENTA =
  'No hay cuenta de Google conectada: que el usuario conecte una en Opciones → Voz o agregue una en Opciones → Google Flow.'
const SIN_DERECHOS =
  'Para mandar imágenes a Flow (referencias o fotogramas), el usuario debe confirmar que tiene sus derechos, en Opciones → Google Flow. No se generó nada.'
const IMAGEN = /\.(png|jpe?g|webp)$/i
const POR_QUE: Record<Motivo, string> = {
  creditos: 'sin créditos de video',
  frenada: 'Flow la frenó por pedir mucho',
  sesion: 'perdió la sesión',
  navegador: 'fallo del navegador (reintentando)',
  limite: 'límite de imágenes de Gemini'
}
const dia = (ms: number) => new Date(ms).toLocaleDateString('sv')
const hora = (ms: number) => new Date(ms).toLocaleTimeString(IDIOMA, { hour: '2-digit', minute: '2-digit' })
/** El nombre de carpeta de un video del estudio, de su prompt: minúsculas, sin acentos ni signos, corto. */
const slugDeImagen = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
/** Los días de `uso` que se guardan. */
const DIAS_DE_USO = 62
const sumar = (a: GastoFlow, b: GastoFlow): GastoFlow => ({
  videos: a.videos + b.videos,
  creditos: a.creditos + b.creditos,
  imagenes: (a.imagenes ?? 0) + (b.imagenes ?? 0),
  gemini: (a.gemini ?? 0) + (b.gemini ?? 0)
})
const NADA: GastoFlow = { videos: 0, creditos: 0, imagenes: 0, gemini: 0 }

interface MotoresEstudio {
  preparar(modelo: string, prompt: string, formato: string, carpeta: string): Promise<PromptPreparado>
  chatgpt(prompt: string, formato: string, carpeta: string, referencia?: string): Promise<Uint8Array>
  quitarFondo?(referencia: string, marcas: MarcaImagen[]): Promise<Uint8Array>
  registrar?: ReturnType<typeof registroDeImagen>
}
type EncargoImagen = ImagenEstudio & {
  estado: 'en-fila' | 'preparando' | 'generando' | 'error'
  error?: string
  paso?: PasoImagen
}
const ID_IMAGEN = /^\d{13}-[a-f0-9]{12}$/
/** Cuántas imágenes del estudio van por página si no se pide otro número: las 60 de siempre. */
const PAGINA_ESTUDIO = 60
const MAX_SUBIDA = 25 * 1024 * 1024

/** El ancho y el alto de un PNG o de un JPEG, leídos de sus cabeceras (sin decodificarlo). */
function tamanoDeImagen(b: Uint8Array): { ancho: number; alto: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b[0] === 0x89) return b.length >= 24 ? { ancho: v.getUint32(16), alto: v.getUint32(20) } : null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marca = b[i + 1]!
    if (marca === 0xff) {
      i++
      continue
    }
    // Marcas sin longitud: SOI, EOI, RSTn y TEM.
    if (marca === 0x01 || marca === 0xd8 || marca === 0xd9 || (marca >= 0xd0 && marca <= 0xd7)) {
      i += 2
      continue
    }
    // SOF0 a SOF15, sin DHT (c4), JPG (c8) ni DAC (cc): ahí van el alto y el ancho.
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc)
      return { alto: v.getUint16(i + 5), ancho: v.getUint16(i + 7) }
    i += 2 + v.getUint16(i + 2)
  }
  return null
}

/** El formato de la galería (`FORMATOS_IMAGEN`) cuya proporción se parece más a la de la imagen subida. */
function formatoMasCercano({ ancho, alto }: { ancho: number; alto: number }): string {
  const proporcion = Math.log(ancho / alto)
  return Object.keys(FORMATOS_IMAGEN).reduce(
    (mejor, f) => {
      const [w, h] = f.split(':').map(Number) as [number, number]
      const distancia = Math.abs(proporcion - Math.log(w / h))
      return distancia < mejor.distancia ? { f, distancia } : mejor
    },
    { f: '1:1', distancia: Infinity }
  ).f
}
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

// ── Los cuerpos de la API ──────────────────────────────────────────────────────────────────────────────────────────
// Con la forma que mandan sus clientes: `web/src/EstudioImagenes.tsx`, `web/src/Flow.tsx`, `web/src/LimitesContexto.tsx`,
// el MCP `flow` (`mcp.mjs`) y `skills/video-base/scripts/portada_ia.py`. Lo que depende del estado (que la imagen exista,
// que el modelo esté en la lista) lo mira cada ruta, con su mensaje.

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

/** `POST /api/flow/estudio/video`: «Pasar a video», con su música, su duración y su movimiento. */
const ImagenAVideo = z.object({
  id: z.string(),
  musica: z.boolean().optional(),
  pista: z.string().optional(),
  segundos: z.number().optional(),
  modo: z.number().optional(),
  volumen: z.number().optional()
})

/** `POST /api/flow/estudio/subir`: la ruta de la imagen ya subida a `data/attachments` y, si lo trae, su nombre. */
const ImagenSubida = z.object({ ruta: z.string(), nombre: z.string().optional() })

/** `POST /api/flow/ajustes`: lo que cambia; lo que no viene se queda como estaba. */
const AjustesFlow = z.object({
  aportar: z.boolean().optional(),
  derechos: z.boolean().optional(),
  prioritaria: z.string().optional(),
  despertar: z.union([z.string(), z.boolean()]).optional()
})

/** `POST /api/flow/abrir` y `POST /api/flow/cuentas/quitar`: el correo de una cuenta. */
const DeCuenta = z.object({ correo: z.string().optional() })

/** `POST /api/flow/saldos`: solo las que aún no se leyeron, o todas. */
const LeerSaldos = z.object({ faltan: z.boolean().optional() })

/** `POST /api/flow/generar`: una imagen o un video, con la forma de las herramientas del MCP `flow`. */
const PedidoFlow = z.object({
  tipo: z.string().optional(),
  prompt: z.string().optional(),
  formato: z.string().optional(),
  modelo: z.string().optional(),
  resolucion: z.string().optional(),
  segundos: z.number().optional(),
  motor: z.string().optional(),
  salida: z.string().optional(),
  tope: z.number().optional(),
  referencias: z.array(z.string()).optional(),
  primerCuadro: z.string().optional(),
  ultimoCuadro: z.string().optional(),
  hilo: z.string().optional(),
  cuenta: z.string().optional(),
  escena: z.string().optional()
})

/** `POST /api/flow/permisos/:id`: si el usuario deja gastar créditos en ese clip, o en todos los de su hilo. */
const Permiso = z.object({ permitir: z.boolean().optional(), todos: z.boolean().optional() })

function describirMarca(m: MarcaImagen, i: number): string {
  const instruccion = m.herramienta ? HERRAMIENTAS_IMAGEN[m.herramienta].instruccion : ''
  const zona = m.contorno
    ? `Contorno cerrado, pares (x,y) en % desde la esquina superior izquierda: ${m.contorno.map(({ x, y }) => `(${x},${y})`).join(' ')}. Solo el interior delimitado por este contorno pertenece a la zona.`
    : `x=${m.x}%, y=${m.y}%, ancho=${m.ancho}%, alto=${m.alto}% desde la esquina superior izquierda.`
  return `Zona ${i + 1}: ${zona} ${instruccion}`.trimEnd()
}

export function flow(app: string, google: Google, motores?: MotoresEstudio, apartadas: Apartadero = apartadero()) {
  const carpeta = join(app, 'data', 'flow')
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
  function guardarMetadatos({ estado, error, paso, ...imagen }: EncargoImagen) {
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
  /** El id de cada imagen apartada por su token, para devolverla entera a la galería al deshacer. */
  const apartadasPorToken = new Map<string, string>()
  let procesandoEstudio = false
  const estudioOcupado = () => procesandoEstudio || [...encargos.values()].some((p) => p.estado === 'en-fila')
  const descargas = join(carpeta, 'descargas')
  const archivoAjustes = join(carpeta, 'ajustes.json')
  let ajustes: Ajustes = {}
  try {
    ajustes = JSON.parse(readFileSync(archivoAjustes, 'utf8'))
  } catch {
    // Aún no se usó.
  }
  const guardarAjustes = () => (
    mkdirSync(carpeta, { recursive: true }), guardar(archivoAjustes, JSON.stringify(ajustes, null, 1))
  )
  const otras = cuentasFlow(carpeta)

  /** Todas las cuentas con que genera: primero la de la voz. */
  function cuentas(): CuentaFlow[] {
    const voz = google.cuenta()
    const suya: CuentaFlow[] = voz
      ? [{ correo: voz, deLaVoz: true, enEdge: google.enEdge, abrir: google.abrirEnEdge }]
      : []
    return [...suya, ...otras.lista().filter((c) => c.correo !== voz)]
  }

  const trabajos = new Map<string, Trabajo>()
  const fila: Trabajo[] = []
  /** Los permisos para gastar sin preguntar otra vez, por hilo: hasta cuándo, cuánto puede gastar y lo gastado. */
  const permisos = new Map<string, { hasta: number; creditos: number; gastado: number }>()
  /** Las cuentas que están generando, y cuándo empezó cada una su último pedido. */
  const ocupadas = new Set<string>()
  const usada = new Map<string, number>()
  /** Cuándo acabó cada cuenta su último pedido: durante su pausa cuenta como ocupada. */
  const acabo = new Map<string, number>()
  /** Las cuentas donde ya se puso `aportar` desde que arrancó el servidor, con su valor. */
  const aplicado = new Map<string, boolean>()
  /** Cuándo puede empezar el siguiente pedido, y hasta cuándo se va con calma tras una frenada. */
  let siguiente = 0
  let calmaHasta = ajustes.calmaHasta ?? 0

  // Una cuenta que acaba de generar cuenta como ocupada durante su pausa. Para Vids cuenta su propio descanso, y de los
  // de Flow, el de la sesión y el de una frenada (Google ve las dos páginas juntas), no el de sus créditos ni el del saldo:
  // un clip de Vids no gasta créditos de Flow.
  const usos = (ahora: number, vids = false) =>
    cuentas().map((c) => {
      const flow = ajustes.descansos?.[c.correo]
      const deFlow = vids && flow?.motivo === 'creditos' ? undefined : flow
      const saldo = saldoVigente(c.correo, ahora)
      const sinCreditosVideo = !vids && saldo && !saldo.piso && saldo.creditos < VIDEO_MAS_BARATO
      const d = [deFlow, vids ? ajustes.descansosVids?.[c.correo] : undefined]
        .filter((x): x is Descanso => !!x && x.hasta > ahora)
        .sort((a, b) => b.hasta - a.hasta)[0]
      const ocupada = ocupadas.has(c.correo) || (acabo.get(c.correo) ?? 0) + PAUSA_CUENTA > ahora
      const descansaEfectivo =
        d ??
        (sinCreditosVideo
          ? { hasta: ajustes.saldos?.[c.correo]?.renueva ?? ahora + 3600_000, motivo: 'creditos' as Motivo }
          : undefined)
      return { correo: c.correo, ocupada, usada: usada.get(c.correo) ?? 0, descansa: descansaEfectivo }
    })

  /** Sin créditos, descansa hasta que se renueven, si se sabe cuándo. Una frenada (de Google) calma a todas: Google las ve juntas. */
  function descansar(correo: string, motivo: Motivo, dicho?: string) {
    const ahora = Date.now()
    ajustes.descansos = {
      ...ajustes.descansos,
      [correo]: descansoNuevo(motivo, ahora, ajustes.descansos?.[correo], ajustes.saldos?.[correo]?.renueva, dicho)
    }
    // Solo las frenadas reales de Google activan la calma global (frenar todas 60 min).
    // Los fallos de navegador ('navegador') son internos de Playwright: no es que Google esté viendo "actividad inusual".
    if (motivo === 'frenada') ajustes.calmaHasta = calmaHasta = ahora + CALMA
    guardarAjustes()
  }

  /** Descansa solo de Vids. Su frenada no calma a Flow: es un límite de un minuto, no «actividad inusual». */
  function descansarVids(correo: string, motivo: Motivo) {
    if (motivo === 'sesion') return descansar(correo, motivo)
    ajustes.descansosVids = { ...ajustes.descansosVids, [correo]: descansoVids(motivo, Date.now()) }
    guardarAjustes()
  }

  /** Lo que se leyó que le queda: sin para un video, descansa; con, deja de descansar por créditos. */
  function apuntarSaldo(correo: string, s: Saldo | null) {
    if (!s) return
    const maximo = Math.max(ajustes.saldos?.[correo]?.maximo ?? 0, s.creditos)
    ajustes.saldos = { ...ajustes.saldos, [correo]: { ...s, leido: Date.now(), maximo } }
    if (s.creditos < VIDEO_MAS_BARATO) return descansar(correo, 'creditos')
    if (ajustes.descansos?.[correo]?.motivo === 'creditos') {
      const { [correo]: _, ...resto } = ajustes.descansos
      ajustes.descansos = resto
    }
    guardarAjustes()
  }

  /** Lo que la cuenta produjo: videos con sus créditos, e imágenes por motor (`imagenes` de Flow, `gemini` de Gemini). */
  function apuntarUso(
    correo: string,
    gasto: { creditos: number; videos?: number; imagenes?: number; gemini?: number }
  ) {
    const hoy = dia(Date.now())
    const desde = dia(Date.now() - DIAS_DE_USO * 86_400_000)
    const uso = Object.fromEntries(Object.entries(ajustes.uso ?? {}).filter(([d]) => d >= desde))
    uso[hoy] = {
      ...uso[hoy],
      [correo]: sumar(uso[hoy]?.[correo] ?? NADA, {
        videos: gasto.videos ?? 1,
        creditos: gasto.creditos,
        imagenes: gasto.imagenes ?? 0,
        gemini: gasto.gemini ?? 0
      })
    }
    ajustes.uso = uso
    guardarAjustes()
  }

  /** La clave de la escena para contar sus rechazos: la `escena` que mandó el agente, o su `salida` si no la mandó. */
  const claveDe = (t: { escena?: string; salida: string }) => t.escena?.trim() || t.salida

  /** Las veces que Flow rechazó por contenido esta escena, de los rechazos que aún se recuerdan. */
  const rechazosDe = (clave: string, ahora: number) => {
    const r = ajustes.rechazos?.[clave]
    return r && ahora - r.ultimo < RECUERDA_RECHAZO ? r.veces : 0
  }

  /** Apunta un rechazo por contenido de esa escena y dice cuántos van. Los viejos se olvidan: esto no crece sin fin. */
  function apuntarRechazo(clave: string, ahora: number): number {
    const deAntes = Object.fromEntries(
      Object.entries(ajustes.rechazos ?? {}).filter(([, r]) => ahora - r.ultimo < RECUERDA_RECHAZO)
    )
    const veces = (deAntes[clave]?.veces ?? 0) + 1
    ajustes.rechazos = { ...deAntes, [clave]: { veces, ultimo: ahora } }
    guardarAjustes()
    return veces
  }

  /** Lo que la cuenta tiene ahora, de lo último que se leyó (`saldoVigente`, en `shared/flow.ts`). */
  const saldoVigente = (correo: string, ahora: number) => vigente(ajustes.saldos?.[correo], ahora)
  /** Lo que queda entre las cuentas, con lo que se sabe de cada una: las reiniciadas cuentan su piso. */
  const quedan = (ahora: number) => cuentas().reduce((n, c) => n + (saldoVigente(c.correo, ahora)?.creditos ?? 0), 0)

  /** Si el hilo ya autorizó gastar: el permiso vence por tiempo o por créditos. */
  function permisoDe(hilo?: string): boolean {
    if (!hilo) return false
    const p = permisos.get(hilo)
    if (!p) return false
    if (p.hasta <= Date.now() || p.gastado >= p.creditos) {
      permisos.delete(hilo)
      return false
    }
    return true
  }

  /** Un permiso que nadie contestó no deja el pedido colgado para siempre. */
  function vencerPendientes(ahora: number) {
    for (const t of trabajos.values()) {
      if (t.permiso !== 'pendiente' || ahora - t.creado <= VENCE_PERMISO) continue
      t.estado = 'error'
      t.error = 'Nadie autorizó el gasto: no se generó nada.'
      delete t.permiso
    }
  }

  /** Lo que gastó un video con permiso del hilo; al llegar al tope, la próxima vez se vuelve a preguntar. */
  function gastarPermiso(t: Trabajo, creditos: number) {
    if (t.tipo !== 'video' || !t.hilo) return
    const p = permisos.get(t.hilo)
    if (!p) return
    p.gastado += creditos
    if (p.gastado >= p.creditos) permisos.delete(t.hilo)
  }

  /** Las cuentas que no pueden con `t` ahora por estar descansando (de Flow, o de Vids si el pedido es de Vids). */
  const descansando = (t: Trabajo, ahora: number) =>
    usos(ahora, esVids(t.modelo)).filter((c) => !puede(c, t.tipo, ahora) && c.descansa)

  /** Cuándo vuelve a poder alguna de las que descansan, o `null` si no hay ninguna descansando. */
  function cuandoVuelven(t: Trabajo, ahora: number): number | null {
    const d = descansando(t, ahora)
    return d.length ? Math.min(...d.map((c) => c.descansa!.hasta)) : null
  }

  /** Por qué ninguna cuenta puede con `t` ahora, dicho para el agente. */
  function porQueNinguna(t: Trabajo): string {
    const ahora = Date.now()
    const vids = esVids(t.modelo)
    const reposo = descansando(t, ahora)
    const motivo = (m: Motivo) =>
      vids && m === 'creditos'
        ? 'sin cupo de Google Vids este mes'
        : vids && m === 'frenada'
          ? 'Google Vids pidió esperar'
          : POR_QUE[m]
    const cuales = reposo.map((c) => `${c.correo} (${motivo(c.descansa!.motivo)})`).join(', ')
    const antes = t.ultimo ? `${t.ultimo} ` : ''
    const nota = notaPagina(reposo.map((c) => c.descansa!))
    // El cupo de Vids vuelve el día 1: más allá de hoy, con su fecha.
    const vuelve = reposo.length ? Math.min(...reposo.map((c) => c.descansa!.hasta)) : null
    const cuando =
      vuelve === null
        ? ''
        : vuelve - ahora > 20 * 60 * 60_000
          ? ` Vuelven a probar desde el ${new Date(vuelve).toLocaleString(IDIOMA, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
          : ` Vuelven a probar desde las ${hora(vuelve)}.`
    return `${antes}Ninguna cuenta de Google puede generarlo ahora${cuales ? `: ${cuales}` : ''}.${nota}${cuando} No se gastó nada.`
  }

  async function generar(t: Trabajo, c: CuentaFlow) {
    t.estado = 'generando'
    t.cuenta = c.correo
    delete t.espera
    delete t.aviso
    const bajada = join(descargas, t.id)
    const vids = esVids(t.modelo)
    try {
      await c.enEdge(async (b) => {
        // Los videos de Google Vids van a docs.google.com/videos con la misma sesión de Google: no gastan créditos de
        // Flow sino el cupo de video de Vids de cada cuenta, que es aparte y no se puede leer (`vids.ts`).
        if (t.tipo === 'video' && vids) {
          const page = await paginaVids(b)
          try {
            if ((t.referencias.length || t.cuadros.length) && !ajustes.derechos) throw new Error(SIN_DERECHOS)
            const pedido = {
              prompt: t.prompt,
              formato: t.formato,
              segundos: t.segundos ?? SEGUNDOS_VIDS.porDefecto,
              referencias: t.referencias
            }
            const hecho = await generarEnVids(page, ajustes.proyectosVids?.[c.correo], pedido, bajada, (archivo) => {
              if (ajustes.proyectosVids?.[c.correo] === archivo) return
              ajustes.proyectosVids = { ...ajustes.proyectosVids, [c.correo]: archivo }
              guardarAjustes()
            })
            if (tipoDeArchivo(readFileSync(hecho.archivo)) !== 'video')
              throw new Error('Lo que bajó de Google Vids no es un video (¿se fue la sesión?).')
            mkdirSync(dirname(t.salida), { recursive: true })
            copyFileSync(hecho.archivo, t.salida)
            guardar(`${t.salida}.huella`, t.huella)
            apuntarUso(c.correo, { creditos: 0 })
            t.creditos = 0
            t.archivo = t.salida
            t.estado = 'lista'
          } catch (e) {
            await page.screenshot({ path: join(carpeta, 'error-vids.png') }).catch(() => {})
            throw e
          } finally {
            await page.close().catch(() => {})
          }
          return
        }
        // Las imágenes con `motor: 'gemini'` van a gemini.google.com con la misma sesión de Google: gratis y sin
        // créditos, así que no hay saldo que leer ni `aportar` que poner (eso es de Flow).
        if (t.tipo === 'imagen' && t.motor === 'gemini') {
          const page = await paginaGemini(b)
          try {
            if (t.referencias.length && !ajustes.derechos) throw new Error(SIN_DERECHOS)
            const archivo = await generarImagenGemini(
              page,
              { prompt: t.prompt, formato: t.formato, referencias: t.referencias },
              bajada
            )
            if (tipoDeArchivo(readFileSync(archivo)) !== 'imagen')
              throw new Error('Lo que bajó de Gemini no es una imagen (¿se fue la sesión?).')
            mkdirSync(dirname(t.salida), { recursive: true })
            copyFileSync(archivo, t.salida)
            guardar(`${t.salida}.huella`, t.huella)
            apuntarUso(c.correo, { creditos: 0, videos: 0, imagenes: 0, gemini: 1 })
            t.archivo = t.salida
            t.estado = 'lista'
          } catch (e) {
            await page.screenshot({ path: join(carpeta, 'error-gemini.png') }).catch(() => {})
            throw e
          } finally {
            await page.close().catch(() => {})
          }
          return
        }
        const page = await paginaFlow(b)
        try {
          if ((t.referencias.length || t.cuadros.length) && !ajustes.derechos) throw new Error(SIN_DERECHOS)
          // Los videos gastan: con el saldo viejo o sin leer no se sabe si le alcanza, y se lee antes de gastar (leer no
          // gasta). Si no le queda ni para el video más barato, el pedido pasa a otra cuenta sin perder el intento.
          let saldoAntes: Saldo | null = null
          if (t.tipo === 'video') {
            const visto = saldoVigente(c.correo, Date.now())
            if (visto && !visto.piso && visto.creditos < VIDEO_MAS_BARATO) {
              descansar(c.correo, 'creditos')
              throw new SinEmpezar(`${c.correo} ya no tiene créditos para video (le quedan ${visto.creditos}).`)
            }
            // Se lee en el inicio de Flow, antes de preparar: así su menú no queda abierto encima del compositor y el
            // saldo es fresco para medir lo que gaste un rechazo.
            saldoAntes = await saldoEnFlow(page)
            apuntarSaldo(c.correo, saldoAntes)
            if (!saldoAntes) throw new FalloNavegador(`${c.correo}: no se pudo leer su saldo y no se gasta a ciegas.`)
            if (saldoAntes.creditos < VIDEO_MAS_BARATO)
              throw new SinEmpezar(`${c.correo} ya no tiene créditos para video (le quedan ${saldoAntes.creditos}).`)
          }
          const aportar = ajustes.aportar === true
          if (aplicado.get(c.correo) !== aportar) {
            await ponerAportar(page, aportar)
            aplicado.set(c.correo, aportar)
          }
          const pedido = {
            tipo: t.tipo,
            prompt: t.prompt,
            formato: t.formato,
            modelo: t.modelo,
            resolucion: t.resolucion,
            tope: t.tope,
            referencias: t.referencias,
            cuadros: t.cuadros
          }
          const hecho = await generarEnFlow(
            b,
            page,
            ajustes.proyectos?.[c.correo],
            pedido,
            bajada,
            (proyecto) => {
              if (ajustes.proyectos?.[c.correo] === proyecto) return
              ajustes.proyectos = { ...ajustes.proyectos, [c.correo]: proyecto }
              guardarAjustes()
            },
            saldoAntes,
            (paso) => {
              if (t.estudio) t.estudio.paso = paso
            },
            join(carpeta, 'fallos')
          )
          if (t.estudio) t.estudio.paso = 'guardar'
          if (tipoDeArchivo(readFileSync(hecho.archivo)) !== t.tipo)
            throw new Error('Lo que bajó de Flow no es lo pedido (¿se fue la sesión?).')
          mkdirSync(dirname(t.salida), { recursive: true })
          copyFileSync(hecho.archivo, t.salida)
          guardar(`${t.salida}.huella`, t.huella)
          t.creditos = hecho.creditos
          if (t.tipo === 'video') {
            apuntarUso(c.correo, { creditos: hecho.creditos })
            gastarPermiso(t, hecho.creditos)
            // En la misma página y antes de darlo por hecho: así el agente sabe cuánto queda.
            apuntarSaldo(c.correo, await leerSaldo(page).catch(() => null))
            t.quedan = quedan(Date.now())
          } else {
            // La imagen no gasta créditos, pero cuenta para el ritmo de Flow: así se ve cuántas hace cada cuenta.
            apuntarUso(c.correo, { creditos: 0, videos: 0, imagenes: 1 })
          }
          t.archivo = t.salida
          t.estado = 'lista'
        } catch (e) {
          await page.screenshot({ path: join(carpeta, 'error.png') }).catch(() => {})
          throw e
        } finally {
          await page.close().catch(() => {})
        }
      })
    } catch (e) {
      if (vids) return fallaVids(t, c, e)
      const frenada =
        (e instanceof Rechazado && AVISO_FRENADA.test(e.aviso)) ||
        (e instanceof SinEmpezar && AVISO_FRENADA.test(e.message))
      let motivoFrenada = frenada
      if (e instanceof Rechazado) {
        if (e.saldo) apuntarSaldo(c.correo, e.saldo)
        if (e.gasto) apuntarUso(c.correo, { creditos: e.gasto, videos: 0 })
        if (frenada) descansar(c.correo, 'frenada', e.aviso || primeraLinea(e))
      }
      // Un fallo de la página (Playwright: clic tapado, timeout, pestaña cerrada) sin créditos gastados no es una frenada
      // de Google: descansa solo esta cuenta unos minutos ('navegador'), sin calma global, y el pedido sigue con otra.
      const falloNavegador =
        !t.creditos &&
        !frenada &&
        (e instanceof FalloNavegador || (!(e instanceof Rechazado) && esFalloDeNavegador(primeraLinea(e))))
      if (falloNavegador) {
        descansar(c.correo, 'navegador', primeraLinea(e))
      } else if (e instanceof SinEmpezar && !esPasaTope(primeraLinea(e))) {
        // No gastó: la cuenta descansa y el pedido vuelve al frente de la fila, para otra. Si el pedido pasa de su
        // tope de créditos no es de la cuenta: todas fallarían igual, así que no se descansa ninguna.
        // `frenada` solo con evidencia: el aviso de Flow o el pedido que llegó y no arrancó (`NoArranco`). Lo demás que
        // no empezó (la página, la subida de una referencia, el proyecto) es un fallo del navegador, no de la cuenta.
        const motivo =
          e instanceof LimiteGemini
            ? 'limite'
            : frenada || e instanceof NoArranco
              ? 'frenada'
              : motivoDeDescanso(t.tipo, !!e.sesion, saldoVigente(c.correo, Date.now()))
        descansar(c.correo, motivo, primeraLinea(e))
        if (t.estudio && motivo === 'frenada') motivoFrenada = true
      }
      // Si no empezó, si falló el navegador antes de generar, o si fue frenada sin gasto confirmado de créditos: se
      // reencola limpiamente para que continúe con la siguiente cuenta. Si pasa de su tope de créditos es del pedido:
      // ninguna cuenta lo salvaría, así que no se reencola ni se descansa a nadie.
      const pasaTope = esPasaTope(primeraLinea(e))
      const sinGastoConfirmado =
        !pasaTope &&
        (e instanceof SinEmpezar ||
          falloNavegador ||
          (frenada && e instanceof Rechazado && (e.gasto === 0 || e.gasto === null)))
      // Un fallo técnico de la generación (Flow no pudo hacer el audio o el vídeo) no es un rechazo por contenido ni
      // de la cuenta: no gasta créditos, la escena no pierde vidas y se reintenta con el mismo pedido.
      const falloTecnico = e instanceof Rechazado && e.gasto === 0 && !frenada && esFalloTecnico(primeraLinea(e))
      if (pasaTope) {
        t.estado = 'error'
        t.error = `${primeraLinea(e)} El pedido no cabe en su tope de créditos: no es cosa de la cuenta ni se reintenta en otra. Súbelo con \`tope\` si el usuario lo permite, o pide un modelo más barato.`
      } else if (falloTecnico) {
        t.estado = 'error'
        t.error = `${primeraLinea(e)} Flow no pudo generarlo (falla técnica, no de contenido) y no cobró: reinténtalo; si vuelve a caer, pide el clip más corto o con menos diálogo.`
      } else if (t.estudio && motivoFrenada) {
        // Una imagen del estudio frenada por Google no pasa a otra cuenta: se dice y se reintenta desde la galería.
        t.estado = 'error'
        t.error = `Google Flow limitó temporalmente la generación. Vuelve a probar después de las ${hora(ajustes.descansos?.[c.correo]?.hasta ?? Date.now() + CALMA)} o elige ChatGPT.`
      } else if (sinGastoConfirmado) {
        t.probadas.push(c.correo)
        t.ultimo = `${c.correo}: ${primeraLinea(e)}`
        t.estado = 'en-fila'
        if (t.estudio) t.estudio.paso = 'turno'
        t.cuenta = undefined
        fila.unshift(t)
      } else if (
        e instanceof Rechazado &&
        esRechazoDeContenido(frenada, e.gasto) &&
        apuntarRechazo(claveDe(t), Date.now()) >= RECHAZOS_PARA_BLOQUEAR
      ) {
        // Flow le dijo que no a esta escena por su contenido: es cosa de lo que se le pide, no de la cuenta.
        // Hermit la deja, y el agente sigue con las demás: reintentarla solo daría vueltas (es lo que pasaba con una
        // premisa con derechos de autor, que se reformulaba sin fin).
        t.estado = 'bloqueado'
        t.aviso = `Flow rechazó esta escena ${RECHAZOS_PARA_BLOQUEAR} veces por su contenido (derechos o política de Google): ${primeraLinea(e)} Hermit no la vuelve a pedir, ni con otro prompt ni con otro archivo; déjala fuera, sigue con las demás y avisa al final cuál faltó.`
      } else {
        t.estado = 'error'
        t.error = e instanceof Rechazado ? `${primeraLinea(e)} ${cuantoGasto(e, frenada)}` : primeraLinea(e)
      }
    } finally {
      acabo.set(c.correo, Date.now())
      rmSync(bajada, { recursive: true, force: true })
    }
  }

  /**
   * Un pedido de Vids que no salió. Sin empezar (sin cupo, un límite corto o sin sesión) no gastó: la cuenta descansa
   * de Vids y el pedido pasa a otra. Un fallo de la página (Playwright) tampoco gastó: descansa como en Flow. Lo demás
   * falla diciéndolo: Vids no dice si lo cobró.
   */
  function fallaVids(t: Trabajo, c: CuentaFlow, e: unknown) {
    if (e instanceof SinEmpezar) {
      // Sin sesión es de la cuenta en las dos páginas; con aviso, el cupo o la frenada de Vids (`descansosVids`).
      // Sin aviso (un fallo antes de mandar el pedido) no es de Vids ni de Flow: solo se reintenta en otra cuenta.
      if (e.sesion) descansarVids(c.correo, 'sesion')
      else if (e.aviso) descansarVids(c.correo, motivoDeVids(e.aviso) ?? 'creditos')
      t.probadas.push(c.correo)
      t.ultimo = `${c.correo}: ${primeraLinea(e)}`
      t.estado = 'en-fila'
      t.cuenta = undefined
      fila.unshift(t)
      return
    }
    if (!(e instanceof Rechazado) && esFalloDeNavegador(primeraLinea(e))) {
      descansar(c.correo, 'navegador', primeraLinea(e))
      t.probadas.push(c.correo)
      t.ultimo = `${c.correo}: ${primeraLinea(e)}`
      t.estado = 'en-fila'
      t.cuenta = undefined
      fila.unshift(t)
      return
    }
    t.estado = 'error'
    t.error =
      e instanceof Rechazado
        ? `${primeraLinea(e)} No se sabe si gastó el cupo de Vids de la cuenta: no lo pidas otra vez sin decírselo al usuario.`
        : primeraLinea(e)
  }

  /** Lo que se le dice al agente de un pedido rechazado: si gastó y si puede pedirlo otra vez. */
  function cuantoGasto(e: Rechazado, frenada: boolean): string {
    const descanso = frenada
      ? ' Flow frenó esa cuenta: descansa un rato y los pedidos siguientes van más despacio.'
      : ''
    if (e.gasto === 0)
      return `Flow no aceptó lo que se le pidió (derechos, política de contenido) y no gastó créditos: cámbialo de verdad y pídelo otra vez —si vuelve a caer, una versión 100 % original (sin personajes, marcas ni personas con derechos) es su último intento—; si cae la tercera, Hermit deja esa escena y sigue con las demás.${descanso}`
    if (e.gasto)
      return `Flow cobró ${e.gasto} créditos aunque no lo hizo. No lo pidas otra vez sin decírselo al usuario.${descanso}`
    return `No se pudo comprobar si gastó créditos. No lo pidas otra vez sin decírselo al usuario.${descanso}`
  }

  let leyendo = false
  /** Las cuentas cuyo saldo hay que leer: las que nunca se leyeron y las que ya se reiniciaron (ahí el número dejó de valer). */
  const porLeer = (ahora: number) =>
    cuentas().filter((c) => {
      const v = saldoVigente(c.correo, ahora)
      return !v || v.piso
    })
  /**
   * Apunta por qué falló la lectura del saldo de una cuenta y hasta cuándo no reintentarlo (`esperaDeLectura`):
   * reintentarla en cada apertura de Opciones solo martilla Flow sin arreglar nada. Lo que leyó bien la olvida.
   */
  function fallarLectura(correo: string, motivo: FalloLectura, dicho?: string) {
    const antes = ajustes.erroresLeer?.[correo]
    const veces = (antes?.veces ?? 0) + 1
    const ahora = Date.now()
    ajustes.erroresLeer = {
      ...ajustes.erroresLeer,
      [correo]: {
        motivo,
        veces,
        ultimo: ahora,
        proximo: ahora + esperaDeLectura(veces),
        ...(dicho ? { dicho: dicho.slice(0, 300) } : {})
      }
    }
    guardarAjustes()
  }

  const olvidarFallo = (correo: string) => {
    if (!ajustes.erroresLeer?.[correo]) return
    const { [correo]: _, ...resto } = ajustes.erroresLeer
    ajustes.erroresLeer = resto
  }

  /** Las cuentas que toca leer ahora (`faltan`: solo las que hay que leer): sin las que esperan su reintento. */
  const porLeerAhora = (faltan: boolean, ahora: number) =>
    // La espera de reintento (`proximo`) solo frena la lectura automática: «Actualizar créditos» es una orden del
    // usuario y relee todas ahora, también las que estaban castigadas por fallos seguidos.
    (faltan ? porLeer(ahora) : cuentas()).filter(
      (c) => !faltan || (ajustes.erroresLeer?.[c.correo]?.proximo ?? 0) <= ahora
    )

  /** Lee lo que le queda a cada cuenta (`faltan`: solo a las que hay que leer, `porLeer`), de una en una. No gasta. */
  async function leerSaldos(faltan: boolean) {
    // La que falló espera su turno (`proximo`): abrir Opciones mil veces no la vuelve a intentar antes de tiempo.
    const pendientes = porLeerAhora(faltan, Date.now())
    if (leyendo || !pendientes.length) return
    leyendo = true
    const una = async (c: CuentaFlow) => {
      // `diag` recoge en qué paso falló la lectura y deja una captura de la página: sin eso, «Flow no mostró los
      // créditos» no dice si fue el menú, el texto o una bienvenida, y en un equipo lento no hay forma de saberlo.
      const diag: { dicho?: string; archivo?: string; sinSesion?: boolean } = {
        archivo: join(carpeta, `saldo-${c.correo.replace(/[^a-z0-9]+/gi, '_')}.png`)
      }
      try {
        const s = await c.enEdge(async (b) => {
          const page = await paginaFlow(b)
          try {
            return await saldoEnFlow(page, diag)
          } finally {
            await page.close().catch(() => {})
          }
        })
        if (s) {
          olvidarFallo(c.correo)
          apuntarSaldo(c.correo, s)
        } else if (diag.sinSesion) {
          // Flow abrió sin sesión (su página pública): la cuenta hay que reconectarla, no reintentar la lectura.
          descansar(c.correo, 'sesion', diag.dicho)
          fallarLectura(c.correo, 'sesion', diag.dicho)
        } else {
          // La página cargó pero no enseñó el saldo: Flow cambió su interfaz, el menú no llegó o la cuenta no entró.
          fallarLectura(c.correo, 'flow', diag.dicho)
        }
      } catch (e) {
        const dicho = primeraLinea(e)
        if (e instanceof SinEmpezar && e.sesion) {
          descansar(c.correo, 'sesion', dicho)
          fallarLectura(c.correo, 'sesion', dicho)
        } else {
          // Toda excepción es de la página o del navegador antes de leer el saldo: no de la cuenta.
          fallarLectura(c.correo, 'navegador', dicho)
        }
      }
    }
    try {
      // De una en una, no `A_LA_VEZ`: cada lectura abre un Edge sin ventana y en equipos justos (8 GB) dos a la vez
      // ahogan al navegador y la página no llega a pintar el menú — la lectura falla por la espera, no por la cuenta.
      for (const c of pendientes) await una(c)
    } finally {
      leyendo = false
    }
  }

  /** El momento en que Hermit vuelve a repartir por su cuenta, para no armar más de un reloj a la vez. */
  let despiertaEn: number | null = null
  let reloj: ReturnType<typeof setTimeout> | null = null

  /**
   * Que Hermit vuelva a repartir cuando la primera cuenta que descansa se libere. Los pedidos que esperan por eso no
   * fallan: un agente no tiene con qué esperar tres horas, así que esperar es cosa de aquí. Se arma un solo reloj, el más
   * próximo, y no sostiene el proceso (`unref`).
   */
  function despertar(hasta: number) {
    if (despiertaEn !== null && despiertaEn <= hasta) return
    if (reloj) clearTimeout(reloj)
    despiertaEn = hasta
    reloj = setTimeout(
      () => {
        reloj = null
        despiertaEn = null
        for (const t of fila) {
          if (t.estado !== 'esperando') continue
          // Se olvida que ya se les probó: vuelven a contar todas, y se reparte de nuevo.
          t.estado = 'en-fila'
          t.probadas = []
          delete t.espera
          delete t.aviso
        }
        repartir()
      },
      Math.max(0, hasta - Date.now())
    )
    reloj.unref()
  }

  /** Vuelve a repartir en `ms`, si hay algo en fila (una pausa o el espacio entre pedidos lo detuvo). */
  let relojPaso: ReturnType<typeof setTimeout> | null = null
  function repartirEn(ms: number) {
    if (relojPaso) clearTimeout(relojPaso)
    relojPaso = fila.some((t) => t.estado !== 'esperando')
      ? setTimeout(() => ((relojPaso = null), repartir()), Math.max(1000, ms))
      : null
    relojPaso?.unref()
  }

  /**
   * Reparte lo que hay en fila entre las cuentas libres, en orden y de uno en uno, con su espacio entre pedidos. Lo que
   * ninguna puede, espera: lo reintenta `despertar`.
   */
  function repartir() {
    const ahora = Date.now()
    const calma = calmaHasta > ahora
    for (const t of [...fila]) {
      if (ocupadas.size >= (calma ? 1 : A_LA_VEZ)) return
      const preferida = t.cuentaPreferida ?? ajustes.prioritaria
      const elegida = elegirCuenta(usos(ahora, esVids(t.modelo)), t.tipo, ahora, t.probadas, preferida)
      if (elegida === 'esperar') continue
      if (elegida === 'ninguna') {
        const vuelven = cuandoVuelven(t, ahora)
        // Sin cuentas descansando no hay a quién esperar: eso sí es un fallo (p. ej. ninguna agregada).
        if (vuelven === null) {
          fila.splice(fila.indexOf(t), 1)
          t.estado = 'error'
          t.error = `${porQueNinguna(t)} Para tener más, el usuario puede agregar cuentas en Opciones → Google Flow.`
          continue
        }
        // Ninguna puede ahora: el pedido se queda en fila esperando y Hermit lo reintenta solo cuando vuelvan.
        t.estado = 'esperando'
        t.espera = vuelven
        t.aviso = porQueNinguna(t)
        despertar(vuelven)
        continue
      }
      // Hay cuenta, pero toca esperar el espacio entre pedidos: no se empieza todavía.
      if (ahora < siguiente) return repartirEn(siguiente - ahora)
      fila.splice(fila.indexOf(t), 1)
      const c = cuentas().find((x) => x.correo === elegida)!
      ocupadas.add(c.correo)
      usada.set(c.correo, ahora)
      siguiente = ahora + espacioEntrePedidos(calma, Math.random())
      void generar(t, c).finally(() => {
        ocupadas.delete(c.correo)
        repartir()
      })
      return repartirEn(siguiente - ahora)
    }
    // Lo que queda espera a que acabe la pausa de alguna cuenta.
    repartirEn(5000)
  }

  function pedir(
    d: Pick<
      Trabajo,
      | 'tipo'
      | 'prompt'
      | 'formato'
      | 'modelo'
      | 'resolucion'
      | 'segundos'
      | 'motor'
      | 'salida'
      | 'tope'
      | 'referencias'
      | 'cuadros'
      | 'hilo'
      | 'cuentaPreferida'
      | 'escena'
      | 'estudio'
    >,
    esperaPermiso = false
  ): Trabajo {
    // Sin resolución (Veo) ni segundos (Flow), la huella de siempre: lo ya hecho no se repite. El motor sí distingue:
    // la misma imagen pedida a Flow y a Gemini son dos trabajos distintos.
    const suma = createHash('sha1').update(
      `${d.tipo}\n${d.modelo}${d.resolucion ? ` ${d.resolucion}` : ''}${d.segundos ? ` ${d.segundos} s` : ''}\n${d.motor ?? 'flow'}\n${d.formato}\n${d.prompt}`
    )
    // Lo que importa de una imagen es lo que tiene, no dónde está. Los fotogramas, aparte: no son referencias.
    for (const r of d.referencias) suma.update(readFileSync(r))
    if (d.cuadros.length) suma.update('\nfotogramas\n')
    for (const r of d.cuadros) suma.update(readFileSync(r))
    const huella = suma.digest('hex')
    const igual = [...trabajos.values()].find(
      (o) =>
        o.salida === d.salida &&
        o.huella === huella &&
        (o.estado === 'en-fila' || o.estado === 'generando' || o.estado === 'esperando')
    )
    if (igual) return igual
    const t: Trabajo = {
      ...d,
      id: randomBytes(6).toString('hex'),
      estado: 'en-fila',
      huella,
      probadas: [],
      cuentaPreferida: d.cuentaPreferida,
      creado: Date.now()
    }
    trabajos.set(t.id, t)
    // Los de hace rato ya los recogió su agente.
    for (const id of [...trabajos.keys()].slice(0, -100)) trabajos.delete(id)
    if (
      existsSync(d.salida) &&
      existsSync(`${d.salida}.huella`) &&
      readFileSync(`${d.salida}.huella`, 'utf8') === huella
    )
      return Object.assign(t, { estado: 'lista', archivo: d.salida, creditos: 0 })
    // Lo que cuesta el modelo se sabe antes de gastar un intento: si pasa del tope del pedido, ninguna cuenta lo
    // salvaría —se rechaza aquí, sin tocar Flow ni descansar a nadie—.
    if (d.tipo === 'video') {
      const opcion = Object.values(OPCIONES_CLIPS).find(
        (o) => o.modelo === d.modelo && (o.resolucion ?? '') === (d.resolucion ?? '')
      )
      if (opcion && opcion.creditos > d.tope)
        return Object.assign(t, {
          estado: 'error' as const,
          error: `${d.modelo}${d.resolucion ? ` ${d.resolucion}` : ''} cuesta ${opcion.creditos} créditos y el tope es ${d.tope}: no se pidió nada. Sube \`tope\` si el usuario lo permite, o usa un modelo más barato.`
        })
    }
    // Una escena que Flow ya rechazó por su contenido las veces que toca no se vuelve a pedir, aunque el agente mande
    // otro prompt ni otro nombre de archivo: así un rechazo de derechos no se convierte en horas de reintentos.
    // Se contesta al momento y sin tocar Flow.
    const clave = d.escena?.trim() || d.salida
    if (rechazosDe(clave, Date.now()) >= RECHAZOS_PARA_BLOQUEAR)
      return Object.assign(t, {
        estado: 'bloqueado' as const,
        aviso: `Flow ya rechazó esta escena ${RECHAZOS_PARA_BLOQUEAR} veces por su contenido (derechos o política de Google): no la pidas otra vez, ni con otro prompt ni con otro archivo. Déjala fuera, sigue con las demás y avisa al final cuál faltó.`
      })
    if (esperaPermiso) {
      t.permiso = 'pendiente'
      return t
    }
    fila.push(t)
    repartir()
    return t
  }

  const publico = ({
    prompt: _p,
    salida: _s,
    huella: _h,
    tope: _t,
    formato: _f,
    referencias: _r,
    cuadros: _c,
    probadas: _pr,
    ultimo: _u,
    creado: _cr,
    cuentaPreferida: _cp,
    estudio: _e,
    ...t
  }: Trabajo): TrabajoFlow => t
  const estado = (): EstadoFlow => {
    const ahora = Date.now()
    vencerPendientes(ahora)
    const hoy = dia(ahora)
    const deHoy = ajustes.uso?.[hoy] ?? {}
    const delMes = Object.entries(ajustes.uso ?? {}).filter(([d]) => d.startsWith(hoy.slice(0, 7)))
    return {
      cuentas: cuentas().map((c) => {
        const d = ajustes.descansos?.[c.correo]
        const dv = ajustes.descansosVids?.[c.correo]
        const saldo = ajustes.saldos?.[c.correo]
        const queda = saldoVigente(c.correo, ahora)
        const fallo = ajustes.erroresLeer?.[c.correo]
        return {
          correo: c.correo,
          deLaVoz: c.deLaVoz,
          generando: ocupadas.has(c.correo),
          ...(d && d.hasta > ahora ? { descansa: d } : {}),
          ...(dv && dv.hasta > ahora
            ? { descansaVids: { hasta: dv.hasta, motivo: dv.motivo as 'creditos' | 'frenada' | 'sesion' } }
            : {}),
          ...(saldo ? { saldo } : {}),
          ...(queda ? { queda } : {}),
          ...(fallo ? { errorLeer: fallo } : {}),
          hoy: deHoy[c.correo] ?? NADA
        }
      }),
      uso: {
        hoy: Object.values(deHoy).reduce(sumar, NADA),
        mes: delMes.flatMap(([, d]) => Object.values(d)).reduce(sumar, NADA)
      },
      quedan: quedan(ahora),
      porLeer: porLeer(ahora).length,
      leyendo,
      agregando: otras.agregando(),
      navegador: nombreNavegador(),
      enFila: fila.filter((t) => t.estado !== 'esperando').length + ocupadas.size,
      pendientes: [...trabajos.values()].filter((t) => t.permiso === 'pendiente').map(publico),
      aportar: ajustes.aportar === true,
      derechos: !!ajustes.derechos,
      prioritaria: ajustes.prioritaria,
      error: otras.error()
    }
  }

  /** Una imagen que manda el agente: ruta absoluta de un .png, .jpg o .webp que existe. */
  const imagenMala = (rutas: string[]) => rutas.find((r) => !isAbsolute(r) || !IMAGEN.test(r) || !existsSync(r))

  function pausaEstudio() {
    if (!calmaHasta || calmaHasta <= Date.now()) return undefined
    return `Google Flow limitó temporalmente la generación. Prueba después de las ${hora(calmaHasta)} o elige ChatGPT.`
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
    const pedidos = join(estudio, 'pedidos')
    const directorioPedidos = lstatSync(pedidos, { throwIfNoEntry: false })?.isDirectory()
    const archivos = [...ids]
      .flatMap((id) => [
        ...['.jpg', '.jpg.huella', '.json'].map((ext) => join(estudio, id + ext)),
        ...(directorioPedidos ? [join(pedidos, id)] : [])
      ])
      .filter((ruta) => lstatSync(ruta, { throwIfNoEntry: false }))
    const ocupado = [...encargos.values()].some(
      (p) => p.estado !== 'error' && (ids.has(p.id) || (p.origen && ids.has(p.origen)) || p.raiz === raiz)
    )
    return { ids, archivos, ocupado }
  }

  function moverImagenesDelHilo(plan: ReturnType<typeof archivosDelHilo>) {
    if (plan.ocupado) throw new Error('Espera a que terminen las imágenes de este chat antes de eliminarlas.')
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

  async function procesarEstudio() {
    if (procesandoEstudio) return
    procesandoEstudio = true
    try {
      for (const actual of encargos.values()) {
        if (actual.estado !== 'en-fila') continue
        const { id, prompt, estilo, modelo, formato, orquestador, origen, marcas, ajustesEdicion } = actual
        const chatgpt = modelo === 'chatgpt'
        const recorte = modelo === MODELO_RECORTE
        let registro: ReturnType<NonNullable<MotoresEstudio['registrar']>>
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
          if (pausa) throw new Error(pausa)
          if (!chatgpt && !recorte && !cuentas().length) throw new Error(SIN_CUENTA)
          const salida = join(estudio, `${id}.jpg`)
          if (recorte) {
            actual.estado = 'generando'
            actual.paso = 'recortar'
            const bytes = await motores!.quitarFondo!(join(estudio, `${origen}.jpg`), marcas ?? [])
            if (bytes[0] !== 0x89 || tipoDeArchivo(bytes) !== 'imagen')
              throw new Error('El recorte no devolvió un PNG válido.')
            actual.paso = 'guardar'
            guardar(salida, bytes)
            guardar(`${salida}.huella`, MODELO_RECORTE)
            registro?.terminar()
            encargos.delete(id)
            continue
          }
          const carpetaPedido = join(estudio, 'pedidos', id)
          if (chatgpt || orquestador || origen) mkdirSync(carpetaPedido, { recursive: true })
          if (origen) {
            actual.estado = 'preparando'
            actual.paso = 'referencia'
            const bytes = await readFile(join(estudio, `${origen}.jpg`))
            if (tipoDeArchivo(bytes) !== 'imagen') throw new Error('La imagen original no está disponible.')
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
            if (tipoDeArchivo(bytes) !== 'imagen') throw new Error('ChatGPT devolvió un archivo de imagen inválido.')
            actual.paso = 'guardar'
            guardar(salida, bytes)
            guardar(`${salida}.huella`, 'chatgpt')
          } else {
            const pausa = pausaEstudio()
            if (pausa) throw new Error(pausa)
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
            while (trabajo.estado === 'en-fila' || trabajo.estado === 'generando' || trabajo.estado === 'esperando') {
              await new Promise((r) => setTimeout(r, 600))
            }
            if (trabajo.estado !== 'lista') throw new Error(trabajo.error || 'Google Flow no terminó la imagen.')
          }
          registro?.terminar()
          encargos.delete(id)
        } catch (e) {
          actual.estado = 'error'
          actual.error = primeraLinea(e)
          registro?.terminar(actual.error)
          const errores = [...encargos.values()].filter((p) => p.estado === 'error')
          for (const anterior of errores.slice(0, -12)) encargos.delete(anterior.id)
        } finally {
          if (referencia) await rm(referencia, { force: true }).catch(() => {})
        }
      }
    } finally {
      procesandoEstudio = false
    }
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/flow')) return false
    const metodo = req.method ?? 'GET'
    if (path === '/api/flow/estudio' && metodo === 'GET') {
      const pedidos = [...encargos.values()].map((p) => ({ ...p }))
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
    // La música que sonaría en su video, para escucharla antes de «Pasar a video».
    if (path === '/api/flow/estudio/musica' && metodo === 'GET') {
      const id = new URL(req.url ?? path, 'http://localhost').searchParams.get('id') ?? ''
      if (!ID_IMAGEN.test(id)) return json(res, 400, { error: 'Esa imagen no existe.' })
      const fuente = join(estudio, `${id}.jpg`)
      if (!existsSync(fuente)) return json(res, 404, { error: 'Esa imagen ya no está.' })
      const seg = new URL(req.url ?? path, 'http://localhost').searchParams.get('seg')
      const wav = await previaMusica(fuente, seg === null ? undefined : Number(seg)).catch(() => undefined)
      if (!wav) return json(res, 404, { error: 'No pude generar la música.' })
      const bytes = await readFile(wav)
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length, 'Cache-Control': 'no-cache' })
      res.end(bytes)
      return true
    }
    // «Pasar a video» en la galería del estudio: la imagen se vuelve un video de 6 s con acercamiento suave
    // (`imagenAVideo`) en `data/imagenes/videos/<slug>/` —su mp4, su copia y el `.txt` que el agente lee para escribirle
    // el texto de las redes— y entra en «Mis videos» como pieza de la card `imagenes` (su `videosExtra`). Si ya se pasó,
    // se rehace en su misma carpeta. `musica: false` lo saca sin sonido.
    if (path === '/api/flow/estudio/video' && metodo === 'POST') {
      const { id, musica, pista, segundos, modo, volumen } = await cuerpo(req, ImagenAVideo)
      if (!ID_IMAGEN.test(id)) return json(res, 400, { error: 'Esa imagen no existe.' })
      if (segundos !== undefined && (segundos < SEGUNDOS_VIDEO.min || segundos > SEGUNDOS_VIDEO.max)) {
        return json(res, 400, { error: `La duración va de ${SEGUNDOS_VIDEO.min} a ${SEGUNDOS_VIDEO.max} segundos.` })
      }
      if (modo !== undefined && (!Number.isInteger(modo) || modo < 0 || modo >= MODOS_IMAGEN_VIDEO.length)) {
        return json(res, 400, { error: 'Ese movimiento no existe.' })
      }
      if (volumen !== undefined && (volumen < 0 || volumen > 100)) {
        return json(res, 400, { error: 'El volumen va de 0 a 100.' })
      }
      const fuente = join(estudio, `${id}.jpg`)
      if (!existsSync(fuente)) return json(res, 404, { error: 'Esa imagen ya no está.' })
      const meta = (await leerImagenEstudio(`${id}.json`)) ?? ({} as Partial<ImagenEstudio>)
      const raiz = join(estudio, 'videos')
      mkdirSync(raiz, { recursive: true })
      // La carpeta de su video se reconoce por el id en la primera línea de su `.txt`.
      const dirs = readdirSync(raiz, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
      let slug = dirs.find((d) => {
        try {
          return readFileSync(join(raiz, d, `${d}.txt`), 'utf8').split('\n', 1)[0] === `Imagen: ${id}`
        } catch {
          return false
        }
      })
      if (!slug) {
        const base = slugDeImagen(typeof meta.prompt === 'string' ? meta.prompt : '') || 'imagen'
        slug = base
        for (let n = 2; dirs.includes(slug); n++) slug = `${base}-${n}`
      }
      const carpeta = join(raiz, slug)
      mkdirSync(carpeta, { recursive: true })
      copyFileSync(fuente, join(carpeta, `${slug}.jpg`))
      const estilo =
        typeof meta.estilo === 'string' && Object.hasOwn(ESTILOS_IMAGEN, meta.estilo)
          ? ESTILOS_IMAGEN[meta.estilo as EstiloImagen].nombre
          : ''
      guardar(
        join(carpeta, `${slug}.txt`),
        `Imagen: ${id}\nPrompt: ${meta.prompt ?? ''}\nEstilo: ${estilo}\nModelo: ${meta.modelo ?? ''}\nFormato: ${meta.formato ?? ''}\n`
      )
      try {
        return json(res, 200, {
          ok: true,
          video: await imagenAVideo(fuente, join(carpeta, `${slug}-video.mp4`), {
            conMusica: musica !== false,
            pista,
            segundos: segundosVideo(segundos),
            modo,
            volumen
          })
        })
      } catch (err) {
        return json(res, 500, {
          error: `No pude pasar la imagen a video: ${mensaje(err)}`
        })
      }
    }
    // Una imagen que el usuario sube (ya en `data/attachments` por `/api/upload`): entra a la galería como una más, lista
    // para editarla. Los archivos son los mismos que los de un pedido (`.jpg`, su `.huella` y su `.json`). La de un chat
    // que se abre en el editor trae su título (`nombre`): queda como su nombre, como si la hubieran renombrado, cortado a
    // `NOMBRE_MAXIMO`; ningún archivo cambia de nombre.
    if (path === '/api/flow/estudio/subir' && metodo === 'POST') {
      const { ruta, nombre: titulo } = await cuerpo(req, ImagenSubida)
      const archivo = resolve(ruta)
      const relativo = relative(join(app, 'data', 'attachments'), archivo)
      if (!ruta || relativo.startsWith('..') || isAbsolute(relativo))
        return json(res, 400, { error: 'Esa imagen no está subida a Hermit.' })
      const bytes = await readFile(archivo).catch(() => null)
      if (!bytes || bytes.length > MAX_SUBIDA)
        return json(res, 400, { error: 'La imagen no se pudo leer o pesa más de 25 MB.' })
      const tamano = tamanoDeImagen(bytes)
      if (tipoDeArchivo(bytes) !== 'imagen' || !tamano) return json(res, 400, { error: 'Sube una imagen PNG o JPG.' })
      const creada = Date.now()
      const id = `${creada}-${randomBytes(6).toString('hex')}`
      const imagen: ImagenEstudio = {
        id,
        prompt: 'Imagen subida',
        estilo: 'libre',
        modelo: MODELO_SUBIDA,
        formato: formatoMasCercano(tamano),
        creada
      }
      const nombre = (titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, NOMBRE_MAXIMO).trim()
      if (nombre) imagen.nombre = nombre
      mkdirSync(estudio, { recursive: true })
      guardar(join(estudio, `${id}.jpg`), bytes)
      guardar(join(estudio, `${id}.jpg.huella`), MODELO_SUBIDA)
      guardar(join(estudio, `${id}.json`), JSON.stringify(imagen))
      return json(res, 200, imagen)
    }
    // Borrar una del estudio aparta sus archivos (la imagen, su `.huella`, su `.json` y su miniatura) para «Deshacer»
    // (`server/papelera-imagenes.ts`); su video, si se pasó a video, se queda en «Mis videos». Un pedido sin terminar no
    // tiene nada que deshacer: lo suyo va a la papelera al momento.
    const borrarImagen = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})\/borrar$/.exec(path)
    if (borrarImagen && metodo === 'POST') {
      const id = borrarImagen[1]
      const encargo = encargos.get(id)
      if ([...encargos.values()].some((p) => p.origen === id && p.estado !== 'error'))
        return json(res, 409, {
          error: 'Esta imagen se está usando para una edición. Espera a que termine para borrarla.'
        })
      if (encargo && encargo.estado !== 'en-fila' && encargo.estado !== 'error')
        return json(res, 409, { error: 'Este pedido ya empezó. Podrás borrarlo cuando termine.' })
      const imagen = join(estudio, `${id}.jpg`)
      const terminada = existsSync(`${imagen}.huella`)
      if (!encargo && !terminada) return json(res, 404, { error: 'El pedido ya no está en la galería.' })
      let token: string
      try {
        token = apartadas.apartar(
          estudio,
          [imagen, `${imagen}.huella`, join(estudio, `${id}.json`), join(estudio, 'miniaturas', `${id}.webp`)],
          () => apartadasPorToken.delete(token)
        )
      } catch {
        return json(res, 409, { error: 'No pude moverla: puede que otro programa la tenga abierta.' })
      }
      apartadasPorToken.set(token, id)
      metadatosEstudio.delete(`${id}.json`)
      encargos.delete(id)
      if (!terminada) {
        await apartadas.soltar(token)
        return json(res, 200, { ok: true })
      }
      return json(res, 200, { ok: true, deshacer: token })
    }
    // «Deshacer»: la apartada vuelve a su sitio, igual que estaba. 410 si ya se fue a la papelera.
    if (path === '/api/flow/estudio/deshacer' && metodo === 'POST') {
      const { token } = await cuerpo(req, PedidoToken)
      try {
        if (!apartadas.devolver(token)) return json(res, 410, { error: 'Ya está en la papelera de tu sistema.' })
      } catch (err) {
        return json(res, 409, { error: mensaje(err) })
      }
      const id = apartadasPorToken.get(token)
      apartadasPorToken.delete(token)
      return json(res, 200, { ok: true, imagen: id ? await leerImagenEstudio(`${id}.json`) : null })
    }
    // El aviso venció o la página se fue: lo apartado va ya a la papelera del sistema.
    if (path === '/api/flow/estudio/soltar' && metodo === 'POST') {
      const { token } = await cuerpo(req, PedidoToken)
      await apartadas.soltar(token)
      return json(res, 200, { ok: true })
    }
    // Renombrar: solo el nombre que se enseña, en su `.json`. La imagen no cambia ni de nombre ni de bytes.
    const renombrar = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})\/nombre$/.exec(path)
    if (renombrar && metodo === 'POST') {
      const nombre = limpiarNombre((await cuerpo(req, PedidoNombre)).nombre)
      if (typeof nombre !== 'string') return json(res, 400, nombre)
      const datos = `${renombrar[1]}.json`
      const actual = existsSync(join(estudio, `${renombrar[1]}.jpg.huella`)) ? await leerImagenEstudio(datos) : null
      if (!actual) return json(res, 404, { error: 'Esa imagen ya no está.' })
      const imagen: ImagenEstudio = { ...actual, nombre }
      guardar(join(estudio, datos), JSON.stringify(imagen))
      metadatosEstudio.delete(datos)
      return json(res, 200, { ok: true, imagen })
    }
    const foto = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})$/.exec(path)
    if (foto && metodo === 'GET') {
      const ruta = join(estudio, `${foto[1]}.jpg`)
      if (!existsSync(`${ruta}.huella`)) return json(res, 404, { error: 'No encuentro esta imagen.' })
      // `?mini`: la de la galería. Se revalida por su huella (`no-cache`), así que una imagen rehecha no se queda vieja.
      // Si FFmpeg falla, va la imagen entera.
      if (new URL(req.url ?? path, 'http://localhost').searchParams.has('mini')) {
        const mini = await minis.reducida(ruta, foto[1]).catch(() => null)
        if (mini) return servir(req, res, mini, 'private, no-cache')
      }
      const archivo = await open(ruta, 'r').catch(() => null)
      if (!archivo) return json(res, 404, { error: 'No encuentro esta imagen.' })
      try {
        const { size } = await archivo.stat()
        const firma = Buffer.alloc(8)
        await archivo.read(firma, 0, firma.length, 0)
        if (tipoDeArchivo(firma) !== 'imagen') return json(res, 404, { error: 'El archivo no es una imagen válida.' })
        const png = firma[0] === 0x89
        res.writeHead(200, {
          'Content-Type': png ? 'image/png' : 'image/jpeg',
          'Content-Length': size,
          'Content-Disposition': `inline; filename="hermit-${foto[1]}.${png ? 'png' : 'jpg'}"`,
          'Cache-Control': 'private, max-age=86400'
        })
        await pipeline(archivo.createReadStream({ start: 0, autoClose: false }), res).catch(() => {})
      } finally {
        await archivo.close()
      }
      return true
    }
    if (path === '/api/flow' && metodo === 'GET') return json(res, 200, estado())
    if (path === '/api/flow/ajustes' && metodo === 'POST') {
      const d = await cuerpo(req, AjustesFlow)
      if (d.aportar !== undefined) ajustes.aportar = d.aportar
      if (d.derechos !== undefined) ajustes.derechos = d.derechos ? new Date().toISOString() : undefined
      if (d.prioritaria !== undefined) ajustes.prioritaria = d.prioritaria?.trim() || undefined
      if (d.despertar) {
        if (typeof d.despertar === 'string') {
          const { [d.despertar]: _, ...resto } = ajustes.descansos ?? {}
          ajustes.descansos = resto
          // Limpiar también la calma global: si esa cuenta fue la que la activó,
          // quitar su pausa implica que el usuario quiere reanudar ya.
          ajustes.calmaHasta = undefined
          calmaHasta = 0
        } else {
          ajustes.descansos = {}
          ajustes.calmaHasta = undefined
          calmaHasta = 0
        }
        // Reactivar los pedidos que estaban esperando
        for (const t of fila) {
          if (t.estado !== 'esperando') continue
          t.estado = 'en-fila'
          t.probadas = []
          delete t.espera
          delete t.aviso
        }
        repartir()
      }
      guardarAjustes()
      return json(res, 200, estado())
    }
    if (path === '/api/flow/abrir' && metodo === 'POST') {
      const { correo } = await cuerpo(req, DeCuenta)
      const c = cuentas().find((x) => x.correo === correo) ?? cuentas()[0]
      if (!c) return json(res, 409, { error: SIN_CUENTA })
      if (ocupadas.has(c.correo)) return json(res, 409, { error: `${c.correo} está generando: ábrela cuando acabe.` })
      await c.abrir(URL_FLOW)
      return json(res, 200, estado())
    }
    if (path === '/api/flow/saldos' && metodo === 'POST') {
      const { faltan } = await cuerpo(req, LeerSaldos)
      const habia = porLeerAhora(faltan === true, Date.now()).length
      void leerSaldos(faltan === true)
      return json(res, 200, { ...estado(), leyendo: leyendo || habia > 0 })
    }
    if (path === '/api/flow/cuentas/agregar' && metodo === 'POST') {
      otras.agregar(google.cuenta(), (correo) => {
        // Volver a conectarla la deja lista aunque descansara, y se vuelve a leer lo que le queda.
        const { [correo]: _d, ...descansos } = ajustes.descansos ?? {}
        const { [correo]: _s, ...saldos } = ajustes.saldos ?? {}
        const { [correo]: _f, ...errores } = ajustes.erroresLeer ?? {}
        ajustes.descansos = descansos
        ajustes.saldos = saldos
        ajustes.erroresLeer = errores
        guardarAjustes()
        void leerSaldos(true)
      })
      return json(res, 200, estado())
    }
    if (path === '/api/flow/cuentas/quitar' && metodo === 'POST') {
      const { correo } = await cuerpo(req, DeCuenta)
      if (!correo) return json(res, 400, { error: 'Falta el correo.' })
      if (ocupadas.has(correo)) return json(res, 409, { error: `${correo} está generando: quítala cuando acabe.` })
      await otras.quitar(correo)
      olvidarFallo(correo)
      guardarAjustes()
      return json(res, 200, estado())
    }
    if (path === '/api/flow/generar' && metodo === 'POST') {
      const d = await cuerpo(req, PedidoFlow)
      if (d.tipo !== 'imagen' && d.tipo !== 'video') return json(res, 400, { error: 'El tipo es imagen o video.' })
      const video = d.tipo === 'video'
      // `motor: 'gemini'` solo existe para imágenes: los videos siguen siendo de Flow. `flow` es el de siempre (el valor
      // por omisión), así que se acepta y no cambia nada.
      if (d.motor && d.motor !== 'flow' && d.motor !== 'gemini')
        return json(res, 400, { error: 'El motor es `flow` o `gemini`.' })
      if (d.motor === 'gemini' && video) return json(res, 400, { error: 'El motor `gemini` es solo para imágenes.' })
      const motor = d.motor === 'gemini' ? ('gemini' as const) : undefined
      const modelos = video ? MODELOS_VIDEO : MODELOS_IMAGEN
      const formatos = video ? FORMATOS_VIDEO : FORMATOS_IMAGEN
      // En Gemini no hay modelos que elegir: el que quede es «Gemini» para que la huella y el estado lo digan claro.
      const modelo = motor ? 'Gemini' : d.modelo?.trim() || modelos[0]
      const formato = d.formato?.trim() || '9:16'
      // Con `motor: 'gemini'` el modelo es «Gemini» (no está en la lista de Flow): no se valida contra ella.
      if (!motor && !modelos.includes(modelo))
        return json(res, 400, { error: `Flow no tiene ese modelo. Hay: ${modelos.join(', ')}.` })
      const resolucion = esOmni(modelo) ? d.resolucion?.trim() || RESOLUCIONES_OMNI[0] : undefined
      if (resolucion && !RESOLUCIONES_OMNI.includes(resolucion))
        return json(res, 400, { error: `${modelo} solo va en ${RESOLUCIONES_OMNI.join(' o ')}.` })
      if (!formatos[formato])
        return json(res, 400, { error: `Esa proporción no está. Hay: ${Object.keys(formatos).join(', ')}.` })
      if (!d.prompt?.trim() || !d.salida || !isAbsolute(d.salida) || !(video ? /\.mp4$/i : /\.jpe?g$/i).test(d.salida))
        return json(res, 400, { error: `Pide el prompt y la ruta absoluta del ${video ? '.mp4' : '.jpg'} donde va.` })
      if (!cuentas().length) return json(res, 409, { error: SIN_CUENTA })
      const referencias = d.referencias ?? []
      const cuadros = video && d.primerCuadro ? [d.primerCuadro, ...(d.ultimoCuadro ? [d.ultimoCuadro] : [])] : []
      if (!video && (d.primerCuadro || d.ultimoCuadro))
        return json(res, 400, { error: 'Los fotogramas son para generar_video.' })
      if (d.ultimoCuadro && !d.primerCuadro)
        return json(res, 400, { error: 'Para acabar en una imagen, pasa también primerCuadro.' })
      if (cuadros.length && referencias.length)
        return json(res, 400, {
          error:
            'Flow hace un video desde fotogramas o con referencias, no las dos: pon a los personajes en el primer cuadro (generar_imagen con sus referencias) y anímalo.'
        })
      const mala = imagenMala([...referencias, ...cuadros])
      if (mala)
        return json(res, 400, {
          error: `No encuentro la imagen ${mala}: pasa la ruta absoluta de un .png, .jpg o .webp.`
        })
      const vids = esVids(modelo)
      const { min, max, porDefecto } = SEGUNDOS_VIDS
      if (!vids && d.segundos !== undefined && d.segundos !== 8)
        return json(res, 400, { error: 'Los videos de Flow duran 8 s: elegir la duración es solo de Google Vids.' })
      const segundos = vids ? (d.segundos ?? porDefecto) : undefined
      if (segundos !== undefined && (!Number.isInteger(segundos) || segundos < min || segundos > max))
        return json(res, 400, { error: `Un video de Google Vids dura de ${min} a ${max} s.` })
      if (vids && cuadros.length)
        return json(res, 400, {
          error:
            'Google Vids no parte de un primer cuadro: pasa la imagen en referencias y di en el prompt que el video empieza en «Imagen 1».'
        })
      if (vids && referencias.length > INGREDIENTES_VIDS)
        return json(res, 400, { error: `Google Vids toma hasta ${INGREDIENTES_VIDS} referencias.` })
      const webp = vids && referencias.find((r) => /\.webp$/i.test(r))
      if (webp) return json(res, 400, { error: `Google Vids solo toma PNG y JPEG: convierte ${webp}.` })
      if ((referencias.length || cuadros.length) && !ajustes.derechos) return json(res, 409, { error: SIN_DERECHOS })
      const hilo = d.hilo?.trim() || undefined
      const cuentaPreferida = d.cuenta?.trim() || undefined
      // La escena que esto representa: los rechazos por contenido se cuentan por ella, no por la ruta del archivo.
      const escena = d.escena?.trim().slice(0, 120) || undefined
      // Los videos gastan: sin un permiso vigente del hilo, el pedido se queda esperando al usuario.
      return json(
        res,
        200,
        publico(
          pedir(
            {
              tipo: d.tipo,
              prompt: d.prompt.trim(),
              formato,
              modelo,
              resolucion,
              segundos,
              motor,
              salida: resolve(d.salida),
              tope: d.tope ?? TOPE_CREDITOS,
              referencias,
              cuadros,
              hilo,
              cuentaPreferida,
              escena
            },
            video && !permisoDe(hilo)
          )
        )
      )
    }
    const p = /^\/api\/flow\/permisos\/(\w+)$/.exec(path)
    if (p && metodo === 'POST') {
      const { permitir, todos } = await cuerpo(req, Permiso)
      const trabajo = trabajos.get(p[1])
      if (!trabajo || trabajo.permiso !== 'pendiente')
        return json(res, 409, { error: 'Ese pedido ya no espera permiso.' })
      if (permitir !== true) {
        trabajo.estado = 'error'
        trabajo.error = 'El usuario no autorizó gastar créditos en este clip.'
        delete trabajo.permiso
        return json(res, 200, estado())
      }
      if (todos && trabajo.hilo) {
        permisos.set(trabajo.hilo, { hasta: Date.now() + PERMISO_MS, creditos: PERMISO_CREDITOS, gastado: 0 })
        for (const otro of trabajos.values()) {
          if (otro.permiso !== 'pendiente' || otro.hilo !== trabajo.hilo) continue
          delete otro.permiso
          fila.push(otro)
        }
      } else {
        delete trabajo.permiso
        fila.push(trabajo)
      }
      repartir()
      return json(res, 200, estado())
    }
    const t = /^\/api\/flow\/trabajos\/(\w+)$/.exec(path)
    if (t && metodo === 'GET') {
      vencerPendientes(Date.now())
      const trabajo = trabajos.get(t[1])
      if (!trabajo)
        return json(res, 404, {
          error:
            'No conozco ese pedido: Hermit se reinició. Vuelve a pedirlo (si ya estaba hecho, sale al momento y sin gastar).'
        })
      const hasta =
        Date.now() +
        Math.min(ESPERA_MAXIMA, Number(new URL(req.url ?? '', 'http://x').searchParams.get('esperar') ?? 0) * 1000)
      while ((trabajo.estado === 'en-fila' || trabajo.estado === 'generando') && Date.now() < hasta)
        await new Promise((r) => setTimeout(r, 500))
      return json(res, 200, publico(trabajo))
    }
    return false
  }

  return {
    api,
    archivosDelHilo,
    moverImagenesDelHilo,
    /** Por qué no se puede reiniciar el servidor: cortaría un pedido ya pagado, el estudio o la ventana donde entras con Google. */
    ocupado: () =>
      estudioOcupado()
        ? 'Hay un pedido en curso en Imágenes.'
        : ocupadas.size || fila.some((t) => t.estado !== 'esperando')
          ? 'Hermit está generando en Google Flow. Espera a que termine.'
          : otras.agregando()
            ? 'Hay una ventana abierta para entrar con Google en Flow: termina o ciérrala.'
            : null
  }
}

/** El MCP `flow` para los agentes (`mcp.mjs`): lo corre el Node de Hermit y habla con la API de este servidor. */
export function mcpFlow(hilo?: string): Record<string, McpStdioServerConfig> {
  const aqui = dirname(fileURLToPath(import.meta.url))
  // Compilada (`scripts/compilar.mjs`), el servidor va en un solo archivo, server/index.mjs, y el MCP a su lado.
  const script = VENTA ? join(aqui, 'flow', 'mcp.mjs') : join(aqui, 'mcp.mjs')
  if (!existsSync(script) || !process.env.HERMIT_URL) return {}
  return {
    flow: {
      type: 'stdio',
      command: process.execPath,
      args: [script],
      env: { HERMIT_URL: process.env.HERMIT_URL, ...(hilo ? { HERMIT_HILO: hilo } : {}) }
    }
  }
}
