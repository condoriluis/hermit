import { createHash, randomBytes } from 'node:crypto'
import { type Dicho, ErrorConClave, primeraLinea } from '../../shared/errores.ts'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { McpStdioServerConfig } from '@anthropic-ai/claude-agent-sdk'
import type { Browser } from 'playwright-core'
import {
  A_LA_VEZ,
  AVISO_FRENADA,
  CALMA,
  type Descanso,
  elegirCuenta,
  esFalloDeNavegador,
  esFalloTecnico,
  esOmni,
  esRechazoDeContenido,
  espacioEntrePedidos,
  esVids,
  FORMATOS_IMAGEN,
  FORMATOS_VIDEO,
  IMAGEN_CHATGPT,
  IMAGEN_GEMINI,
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
  RESOLUCIONES_OMNI,
  type Saldo,
  SEGUNDOS_VIDS,
  tipoDeArchivo,
  TOPE_CREDITOS,
  VIDEO_MAS_BARATO
} from '../../shared/flow.ts'
import type { Encargo, EstadoFlow, TrabajoFlow } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import { z } from 'zod'
import { guardar } from '../disco.ts'
import { type Apartadero, apartadero } from '../papelera-imagenes.ts'
import { cuerpo, ErrorHttp, falla, json, responderError } from '../http.ts'
import { es } from '../textos/flow/es.ts'
import { textos } from '../textos/index.ts'
import { SOLO_SI_LO_PIDIO } from '../voz/index.ts'
import { almacenFlow, dia, NADA, sumar } from './almacen.ts'
import { dentro, fallo, type Frase, frase, fraseDe, hora, paraLaPersona } from './avisos.ts'
import { type CuentaFlow, cuentasFlow, nombreNavegador } from './cuentas.ts'
import {
  FalloNavegador,
  generarEnFlow,
  leerSaldo,
  NoArranco,
  paginaFlow,
  PasaTope,
  ponerAportar,
  Rechazado,
  saldoEnFlow,
  SinEmpezar,
  URL_FLOW
} from './pagina.ts'
import { generarImagenGemini, LimiteGemini, paginaGemini } from './gemini.ts'
import { type EncargoImagen, estudioImagenes, type MotoresEstudio } from './estudio.ts'
import { rutasEstudio } from './rutas-estudio.ts'
import { rutasImagen } from './rutas-imagen.ts'
import { generarEnVids, paginaVids } from './vids.ts'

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
 * El estudio de Imágenes (`/api/flow/estudio…`) vive aparte: `estudio.ts` (sus archivos y su cola), `rutas-estudio.ts` (la
 * galería y los pedidos) y `rutas-imagen.ts` (lo de cada imagen). Aquí se arma, y una imagen suya con un modelo de Flow
 * entra en esta misma fila (`pedir`) y, si se cancela mientras espera, sale de ella (`retirar`).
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
  ultimo?: { correo: string; error: unknown }
  /** Cuándo se pidió: un permiso que nadie contesta vence. */
  creado: number
}
/** Lo que Flow toma de la voz (`voz()`): su cuenta de Google y su Edge. */
export interface Google {
  cuenta(): string | null
  enEdge<T>(fn: (b: Browser) => Promise<T>): Promise<T>
  abrirEnEdge(url: string): Promise<void>
}

const ESPERA_MAXIMA = 50_000
const VENCE_PERMISO = 15 * 60_000
const IMAGEN = /\.(png|jpe?g|webp)$/i
// texto-fijo: lo lee el agente (`porQueNinguna`)
const POR_QUE: Record<Motivo, string> = {
  creditos: 'sin créditos de video',
  frenada: 'Flow la frenó por pedir mucho',
  sesion: 'perdió la sesión',
  navegador: 'fallo del navegador (reintentando)',
  limite: 'límite de imágenes de Gemini'
}

// ── Los cuerpos de la API ──────────────────────────────────────────────────────────────────────────────────────────
// Con la forma que mandan sus clientes: `web/src/Flow.tsx`, `web/src/LimitesContexto.tsx`, el MCP `flow` (`mcp.mjs`) y
// `skills/video-base/scripts/portada_ia.py`. Lo que depende del estado (que la imagen exista, que el modelo esté en la
// lista) lo mira cada ruta, con su mensaje. Los del estudio de Imágenes están con sus rutas.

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

/**
 * `POST /api/flow/generar`: una imagen o un video, con la forma de las herramientas del MCP `flow`. `hilo` y `pedidoEnElChat`
 * solo los manda el MCP: con ellos manda lo que el usuario eligió para ese hilo (`segunElHilo`).
 */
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
  pedidoEnElChat: z.boolean().optional(),
  cuenta: z.string().optional(),
  escena: z.string().optional()
})
type ConQue = Pick<z.infer<typeof PedidoFlow>, 'modelo' | 'motor' | 'resolucion'>

/**
 * Con qué se genera un pedido del agente: lo que puso y, en lo que no puso, lo que el usuario eligió para el hilo. Si pide
 * otra cosa sin que el usuario la pidiera en el chat, `error`: así una elección que el agente olvidó no gasta nada. La
 * proporción no entra: una portada o una textura llevan la suya.
 */
function segunElHilo(d: z.infer<typeof PedidoFlow>, elegido: Encargo): ConQue & { error?: string } {
  const pide = { modelo: d.modelo?.trim() || undefined, motor: d.motor, resolucion: d.resolucion?.trim() || undefined }
  // texto-fijo: los avisos los lee el agente
  const no = (que: string) => ({ error: `El usuario eligió ${que}. ${SOLO_SI_LO_PIDIO}` })
  if (d.tipo === 'video') {
    const clips = elegido.clips ? OPCIONES_CLIPS[elegido.clips] : undefined
    if (!clips) return pide
    const modelo = pide.modelo ?? clips.modelo
    const mismo = modelo === clips.modelo
    const resolucion = pide.resolucion ?? (mismo ? clips.resolucion : undefined)
    // Solo Omni tiene resolución: en los demás no se usa y no cuenta.
    if (d.pedidoEnElChat || (mismo && (!esOmni(modelo) || resolucion === clips.resolucion)))
      return { ...pide, modelo, resolucion }
    return no(`${elegido.clips} para los clips de este hilo: repite sin \`modelo\` ni \`resolucion\` y sale así`)
  }
  const { imagenes } = elegido
  if (!imagenes) return pide
  if (imagenes === IMAGEN_CHATGPT)
    return d.pedidoEnElChat
      ? pide
      : no('ChatGPT para las imágenes de este hilo: hazla con Codex, como dice tu guía, no con generar_imagen')
  // Con `motor: "gemini"` el modelo no se usa; un modelo, o `motor: "flow"`, es Flow.
  const deFlow = pide.modelo ?? (pide.motor && imagenes === IMAGEN_GEMINI ? MODELOS_IMAGEN[0] : imagenes)
  const con = pide.motor === 'gemini' ? IMAGEN_GEMINI : deFlow
  if (con !== imagenes && !d.pedidoEnElChat)
    return no(
      `${imagenes === IMAGEN_GEMINI ? 'Gemini' : `${imagenes}, de Google Flow,`} para las imágenes de este hilo: repite sin \`modelo\` ni \`motor\` y sale así`
    )
  return con === IMAGEN_GEMINI ? { motor: 'gemini' } : { modelo: con }
}

/** `POST /api/flow/permisos/:id`: si el usuario deja gastar créditos en ese clip, o en todos los de su hilo. */
const Permiso = z.object({ permitir: z.boolean().optional(), todos: z.boolean().optional() })

/** `encargoDe`: lo que el usuario tiene elegido en un hilo (`Sessions.encargoDe`). */
export function flow(
  app: string,
  google: Google,
  motores?: MotoresEstudio,
  apartadas: Apartadero = apartadero(),
  encargoDe: (hilo: string) => Encargo | undefined = () => undefined
) {
  const carpeta = join(app, 'data', 'flow')
  const descargas = join(carpeta, 'descargas')
  const {
    ajustes,
    guardarAjustes,
    descansar,
    descansarVids,
    apuntarSaldo,
    apuntarUso,
    claveDe,
    rechazosDe,
    apuntarRechazo,
    saldoVigente,
    fallarLectura,
    olvidarFallo
  } = almacenFlow(carpeta)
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
  /** Cuándo puede empezar el siguiente pedido. */
  let siguiente = 0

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

  /** El pedido acaba sin salir: en español, y con su clave para que el estudio lo diga en el idioma de la app. */
  function noSalio(t: Trabajo, { texto, ...dicho }: Frase) {
    t.estado = 'error'
    t.error = texto
    t.clave = dicho.clave
    t.datos = dicho.datos
  }

  /** Un permiso que nadie contestó no deja el pedido colgado para siempre. */
  function vencerPendientes(ahora: number) {
    for (const t of trabajos.values()) {
      if (t.permiso !== 'pendiente' || ahora - t.creado <= VENCE_PERMISO) continue
      noSalio(t, frase('nadieAutorizo'))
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

  /** Por qué ninguna cuenta puede con `t` ahora, dicho para el agente: por eso va siempre en español. */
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
    const antes = t.ultimo ? `${t.ultimo.correo}: ${primeraLinea(t.ultimo.error)} ` : ''
    const nota = notaPagina(reposo.map((c) => c.descansa!))
    // El cupo de Vids vuelve el día 1: más allá de hoy, con su fecha.
    const vuelve = reposo.length ? Math.min(...reposo.map((c) => c.descansa!.hasta)) : null
    const cuando =
      vuelve === null
        ? ''
        : vuelve - ahora > 20 * 60 * 60_000
          ? ` Vuelven a probar desde el ${new Date(vuelve).toLocaleString('es-419', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
          : ` Vuelven a probar desde las ${hora(vuelve, 'es-419')}.`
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
            if ((t.referencias.length || t.cuadros.length) && !ajustes.derechos) throw fallo('sinDerechos')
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
            if (tipoDeArchivo(readFileSync(hecho.archivo)) !== 'video') throw fallo('noEsVideoDeVids')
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
            if (t.referencias.length && !ajustes.derechos) throw fallo('sinDerechos')
            const archivo = await generarImagenGemini(
              page,
              { prompt: t.prompt, formato: t.formato, referencias: t.referencias },
              bajada
            )
            if (tipoDeArchivo(readFileSync(archivo)) !== 'imagen') throw fallo('noEsImagenDeGemini')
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
          if ((t.referencias.length || t.cuadros.length) && !ajustes.derechos) throw fallo('sinDerechos')
          // Los videos gastan: con el saldo viejo o sin leer no se sabe si le alcanza, y se lee antes de gastar (leer no
          // gasta). Si no le queda ni para el video más barato, el pedido pasa a otra cuenta sin perder el intento.
          let saldoAntes: Saldo | null = null
          if (t.tipo === 'video') {
            const visto = saldoVigente(c.correo, Date.now())
            if (visto && !visto.piso && visto.creditos < VIDEO_MAS_BARATO) {
              descansar(c.correo, 'creditos')
              throw new SinEmpezar(frase('sinCreditos', c.correo, visto.creditos))
            }
            // Se lee en el inicio de Flow, antes de preparar: así su menú no queda abierto encima del compositor y el
            // saldo es fresco para medir lo que gaste un rechazo.
            saldoAntes = await saldoEnFlow(page)
            apuntarSaldo(c.correo, saldoAntes)
            if (!saldoAntes) throw new FalloNavegador(frase('saldoSinLeer', c.correo))
            if (saldoAntes.creditos < VIDEO_MAS_BARATO)
              throw new SinEmpezar(frase('sinCreditos', c.correo, saldoAntes.creditos))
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
          if (tipoDeArchivo(readFileSync(hecho.archivo)) !== t.tipo) throw fallo('noEsLoPedido')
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
      const pasaTope = e instanceof PasaTope
      let motivoFrenada = frenada
      if (e instanceof Rechazado) {
        if (e.saldo) apuntarSaldo(c.correo, e.saldo)
        if (e.gasto) apuntarUso(c.correo, { creditos: e.gasto, videos: 0 })
        if (frenada) descansar(c.correo, 'frenada', e.aviso || fraseDe(e))
      }
      // Un fallo de la página (Playwright: clic tapado, timeout, pestaña cerrada) sin créditos gastados no es una frenada
      // de Google: descansa solo esta cuenta unos minutos ('navegador'), sin calma global, y el pedido sigue con otra.
      const falloNavegador =
        !t.creditos &&
        !frenada &&
        (e instanceof FalloNavegador || (!(e instanceof Rechazado) && esFalloDeNavegador(primeraLinea(e))))
      if (falloNavegador) {
        descansar(c.correo, 'navegador', fraseDe(e))
      } else if (e instanceof SinEmpezar && !pasaTope) {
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
        descansar(c.correo, motivo, fraseDe(e))
        if (t.estudio && motivo === 'frenada') motivoFrenada = true
      }
      // Si no empezó, si falló el navegador antes de generar, o si fue frenada sin gasto confirmado de créditos: se
      // reencola limpiamente para que continúe con la siguiente cuenta. Si pasa de su tope de créditos es del pedido:
      // ninguna cuenta lo salvaría, así que no se reencola ni se descansa a nadie.
      const sinGastoConfirmado =
        !pasaTope &&
        (e instanceof SinEmpezar ||
          falloNavegador ||
          (frenada && e instanceof Rechazado && (e.gasto === 0 || e.gasto === null)))
      // Un fallo técnico de la generación (Flow no pudo hacer el audio o el vídeo) no es un rechazo por contenido ni
      // de la cuenta: no gasta créditos, la escena no pierde vidas y se reintenta con el mismo pedido.
      const falloTecnico = e instanceof Rechazado && e.gasto === 0 && !frenada && esFalloTecnico(primeraLinea(e))
      if (pasaTope) {
        noSalio(t, frase('pasaTope', dentro(e)))
      } else if (falloTecnico) {
        noSalio(t, frase('falloTecnico', dentro(e)))
      } else if (t.estudio && motivoFrenada) {
        // Una imagen del estudio frenada por Google no pasa a otra cuenta: se dice y se reintenta desde la galería.
        noSalio(t, frase('frenada', ajustes.descansos?.[c.correo]?.hasta ?? Date.now() + CALMA))
      } else if (sinGastoConfirmado) {
        t.probadas.push(c.correo)
        t.ultimo = { correo: c.correo, error: e }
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
        noSalio(t, e instanceof Rechazado ? rechazado(e, frenada) : fraseDe(e))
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
      t.ultimo = { correo: c.correo, error: e }
      t.estado = 'en-fila'
      t.cuenta = undefined
      fila.unshift(t)
      return
    }
    if (!(e instanceof Rechazado) && esFalloDeNavegador(primeraLinea(e))) {
      descansar(c.correo, 'navegador', fraseDe(e))
      t.probadas.push(c.correo)
      t.ultimo = { correo: c.correo, error: e }
      t.estado = 'en-fila'
      t.cuenta = undefined
      fila.unshift(t)
      return
    }
    noSalio(t, e instanceof Rechazado ? frase('rechazadoVids', dentro(e)) : fraseDe(e))
  }

  /** Un pedido que Flow rechazó: si gastó y si se puede pedir otra vez. */
  function rechazado(e: Rechazado, frenada: boolean): Frase {
    if (e.gasto === 0) return frase('rechazadoSinGasto', dentro(e), frenada)
    if (e.gasto) return frase('rechazadoConGasto', dentro(e), e.gasto, frenada)
    return frase('rechazadoSinSaber', dentro(e), frenada)
  }

  let leyendo = false
  /** Las cuentas cuyo saldo hay que leer: las que nunca se leyeron y las que ya se reiniciaron (ahí el número dejó de valer). */
  const porLeer = (ahora: number) =>
    cuentas().filter((c) => {
      const v = saldoVigente(c.correo, ahora)
      return !v || v.piso
    })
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
      const diag: { dicho?: Frase; archivo?: string; sinSesion?: boolean } = {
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
        const dicho = fraseDe(e)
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
    const calma = (ajustes.calmaHasta ?? 0) > ahora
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
          noSalio(t, frase('ningunaPuede', t.ultimo?.correo ?? '', t.ultimo ? dentro(t.ultimo.error) : []))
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
      if (opcion && opcion.creditos > d.tope) {
        const modelo = `${d.modelo}${d.resolucion ? ` ${d.resolucion}` : ''}`
        noSalio(t, frase('modeloPasaTope', modelo, opcion.creditos, d.tope))
        return t
      }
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

  /** Saca de la fila un trabajo que ninguna cuenta empezó: ya no se genera. */
  function retirar(trabajo: Pick<Trabajo, 'estado' | 'error'>) {
    const i = fila.indexOf(trabajo as Trabajo)
    if (i < 0) return
    fila.splice(i, 1)
    noSalio(trabajo as Trabajo, frase('cancelado'))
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
  /** Un descanso o un fallo de lectura, con lo que se dijo en el idioma de la app. */
  const enSuIdioma = <T extends { dicho?: string; dichoDicho?: Dicho }>({ dichoDicho, ...d }: T) =>
    d.dicho ? { ...d, dicho: paraLaPersona(d.dicho, dichoDicho).slice(0, 300) } : d
  const estado = (): EstadoFlow => {
    const ahora = Date.now()
    const suError = otras.error()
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
        const lectura = ajustes.erroresLeer?.[c.correo]
        return {
          correo: c.correo,
          deLaVoz: c.deLaVoz,
          generando: ocupadas.has(c.correo),
          ...(d && d.hasta > ahora ? { descansa: enSuIdioma(d) } : {}),
          ...(dv && dv.hasta > ahora
            ? { descansaVids: { hasta: dv.hasta, motivo: dv.motivo as 'creditos' | 'frenada' | 'sesion' } }
            : {}),
          ...(saldo ? { saldo } : {}),
          ...(queda ? { queda } : {}),
          ...(lectura ? { errorLeer: enSuIdioma(lectura) } : {}),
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
      ...(suError ? { error: paraLaPersona(suError.texto, suError), clave: suError.clave, datos: suError.datos } : {})
    }
  }

  /** Una imagen que manda el agente: ruta absoluta de un .png, .jpg o .webp que existe. */
  const imagenMala = (rutas: string[]) => rutas.find((r) => !isAbsolute(r) || !IMAGEN.test(r) || !existsSync(r))

  const taller = estudioImagenes({ app, motores, ajustes, cuentas, pedir, retirar })
  const estudioApi = rutasEstudio({ ...taller, motores, ajustes, cuentas })
  const imagenApi = rutasImagen({ ...taller, app, apartadas })

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (!path.startsWith('/api/flow')) return false
    const metodo = req.method ?? 'GET'
    if (path === '/api/flow/estudio') return estudioApi(req, res, path)
    if (path.startsWith('/api/flow/estudio/')) return imagenApi(req, res, path)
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
        } else {
          ajustes.descansos = {}
          ajustes.calmaHasta = undefined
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
      if (!c) return responderError(res, falla(409, 'flow', 'sinCuenta'))
      if (ocupadas.has(c.correo)) return responderError(res, falla(409, 'flow', 'generandoAbrir', c.correo))
      try {
        await c.abrir(URL_FLOW)
      } catch (e) {
        // El de `falla` ya viene en el idioma de la app, con su estado; el de `cuentas.ts`, en español.
        if (!(e instanceof ErrorConClave) || e instanceof ErrorHttp) throw e
        throw new ErrorConClave(paraLaPersona(e.message, e), e)
      }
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
      if (!correo) return responderError(res, falla(400, 'flow', 'faltaCorreo'))
      if (ocupadas.has(correo)) return responderError(res, falla(409, 'flow', 'generandoQuitar', correo))
      await otras.quitar(correo)
      olvidarFallo(correo)
      guardarAjustes()
      return json(res, 200, estado())
    }
    if (path === '/api/flow/generar' && metodo === 'POST') {
      const d = await cuerpo(req, PedidoFlow)
      // texto-fijo: lo que está mal en un pedido lo lee el agente (el MCP y `portada_ia.py`), siempre en español
      const no = (status: number, error: string) => json(res, status, { error })
      if (d.tipo !== 'imagen' && d.tipo !== 'video') return no(400, 'El tipo es imagen o video.')
      const video = d.tipo === 'video'
      // `motor: 'gemini'` solo existe para imágenes: los videos siguen siendo de Flow. `flow` es el de siempre (el valor
      // por omisión), así que se acepta y no cambia nada.
      if (d.motor && d.motor !== 'flow' && d.motor !== 'gemini') return no(400, 'El motor es `flow` o `gemini`.')
      if (d.motor === 'gemini' && video) return no(400, 'El motor `gemini` es solo para imágenes.')
      const hilo = d.hilo?.trim() || undefined
      const elegido = hilo && encargoDe(hilo)
      const conQue: ReturnType<typeof segunElHilo> = elegido ? segunElHilo(d, elegido) : d
      if (conQue.error) return no(409, conQue.error)
      const motor = conQue.motor === 'gemini' ? ('gemini' as const) : undefined
      const modelos = video ? MODELOS_VIDEO : MODELOS_IMAGEN
      const formatos = video ? FORMATOS_VIDEO : FORMATOS_IMAGEN
      // En Gemini no hay modelos que elegir: el que quede es «Gemini» para que la huella y el estado lo digan claro.
      const modelo = motor ? 'Gemini' : conQue.modelo?.trim() || modelos[0]
      const formato = d.formato?.trim() || '9:16'
      // Con `motor: 'gemini'` el modelo es «Gemini» (no está en la lista de Flow): no se valida contra ella.
      if (!motor && !modelos.includes(modelo)) return no(400, `Flow no tiene ese modelo. Hay: ${modelos.join(', ')}.`)
      const resolucion = esOmni(modelo) ? conQue.resolucion?.trim() || RESOLUCIONES_OMNI[0] : undefined
      if (resolucion && !RESOLUCIONES_OMNI.includes(resolucion))
        return no(400, `${modelo} solo va en ${RESOLUCIONES_OMNI.join(' o ')}.`)
      if (!formatos[formato]) return no(400, `Esa proporción no está. Hay: ${Object.keys(formatos).join(', ')}.`)
      if (!d.prompt?.trim() || !d.salida || !isAbsolute(d.salida) || !(video ? /\.mp4$/i : /\.jpe?g$/i).test(d.salida))
        return no(400, `Pide el prompt y la ruta absoluta del ${video ? '.mp4' : '.jpg'} donde va.`)
      if (!cuentas().length) return no(409, es.sinCuenta)
      const referencias = d.referencias ?? []
      const cuadros = video && d.primerCuadro ? [d.primerCuadro, ...(d.ultimoCuadro ? [d.ultimoCuadro] : [])] : []
      if (!video && (d.primerCuadro || d.ultimoCuadro)) return no(400, 'Los fotogramas son para generar_video.')
      if (d.ultimoCuadro && !d.primerCuadro) return no(400, 'Para acabar en una imagen, pasa también primerCuadro.')
      if (cuadros.length && referencias.length)
        return no(
          400,
          'Flow hace un video desde fotogramas o con referencias, no las dos: pon a los personajes en el primer cuadro (generar_imagen con sus referencias) y anímalo.'
        )
      const mala = imagenMala([...referencias, ...cuadros])
      if (mala) return no(400, `No encuentro la imagen ${mala}: pasa la ruta absoluta de un .png, .jpg o .webp.`)
      const vids = esVids(modelo)
      const { min, max, porDefecto } = SEGUNDOS_VIDS
      if (!vids && d.segundos !== undefined && d.segundos !== 8)
        return no(400, 'Los videos de Flow duran 8 s: elegir la duración es solo de Google Vids.')
      const segundos = vids ? (d.segundos ?? porDefecto) : undefined
      if (segundos !== undefined && (!Number.isInteger(segundos) || segundos < min || segundos > max))
        return no(400, `Un video de Google Vids dura de ${min} a ${max} s.`)
      if (vids && cuadros.length)
        return no(
          400,
          'Google Vids no parte de un primer cuadro: pasa la imagen en referencias y di en el prompt que el video empieza en «Imagen 1».'
        )
      if (vids && referencias.length > INGREDIENTES_VIDS)
        return no(400, `Google Vids toma hasta ${INGREDIENTES_VIDS} referencias.`)
      const webp = vids && referencias.find((r) => /\.webp$/i.test(r))
      if (webp) return no(400, `Google Vids solo toma PNG y JPEG: convierte ${webp}.`)
      if ((referencias.length || cuadros.length) && !ajustes.derechos) return no(409, es.sinDerechos)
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
        return responderError(res, falla(409, 'flow', 'yaNoEsperaPermiso'))
      if (permitir !== true) {
        noSalio(trabajo, frase('noAutorizado'))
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
          // texto-fijo: lo lee el agente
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
    archivosDelHilo: taller.archivosDelHilo,
    moverImagenesDelHilo: taller.moverImagenesDelHilo,
    /** Por qué no se puede reiniciar el servidor: cortaría un pedido ya pagado, el estudio o la ventana donde entras con Google. */
    ocupado: () =>
      taller.estudioOcupado()
        ? textos('flow').ocupadoImagenes
        : ocupadas.size || fila.some((t) => t.estado !== 'esperando')
          ? textos('flow').ocupadoGenerando
          : otras.agregando()
            ? textos('flow').ocupadoEntrando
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
