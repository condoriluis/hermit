import { spawn, type ChildProcess } from 'node:child_process'
import { type Dicho, errorDe, mensaje } from '../../shared/errores.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import type { FuentesRadar } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import { cuerpo } from '../http.ts'
import { enIdioma } from '../textos/index.ts'
import { error } from '../textos/opciones/error.ts'
import { abrirBase, buscarEn } from './base.ts'
import { aTexto, guardarFuentes, leerFuentes, nombreDe } from './fuentes.ts'
import { interpretar, probar } from './probar.ts'
import { proponerFuentes } from './proponer.ts'

/**
 * El radar: un buscador propio de noticias. Cada 5 minutos, en segundo plano, lee lo nuevo de las fuentes que eligió el
 * usuario en Opciones → Radar (`fuentes.ts`; sin elegir, unas 120 de IA y tecnología: las cuentas de X que importan, los
 * blogs de los laboratorios, los medios, Hacker News, GitHub Trending) y lo guarda entero en `data/radar/radar.db`.
 * Buscar ahí tarda milisegundos y no cuesta nada: la investigación de un video empieza con casi todo ya leído. Lo que el
 * radar no tiene (lo de hace meses, la biografía de alguien) se busca en la web como siempre.
 *
 * - `POST /api/radar/buscar` `{consultas: string[], n?, horas?, textos?}`: por consulta, lo más pertinente y reciente.
 * - `GET /api/radar`: cuántos documentos hay, de cuándo, y cada fuente leída alguna vez con su última lectura y su error.
 * - `GET /api/radar/fuentes`: las que lee ahora y lo que trajeron en 24 h. `POST` `{fuentes}` las cambia (`null`: las de
 *   siempre) y las lee ya.
 * - `POST /api/radar/fuentes/probar` `{texto}`: lo que pegó el usuario como fuente, probada. No la guarda.
 * - `POST /api/radar/proponer` `{tema}`: las fuentes que propone Claude para un tema, probadas. No las guarda.
 */
// ── Los cuerpos de la API ──────────────────────────────────────────────────────────────────────────────────────────
// Con la forma que mandan `web/src/RadarOpciones.tsx` y `skills/video-el-diff/scripts/buscar.mjs`.

/** Una fuente (`FuenteRadar`); `guardarFuentes` deja fuera la que no se pueda leer (sin nombre, sin dirección web…). */
const Fuente = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('x'), cuenta: z.string() }),
  z.object({ tipo: z.literal('rss'), nombre: z.string(), url: z.string() }),
  z.object({ tipo: z.literal('pagina'), nombre: z.string(), url: z.string(), enlaces: z.string() }),
  z.object({ tipo: z.literal('hn') }),
  z.object({ tipo: z.literal('github') })
])

/** `POST /api/radar/fuentes`: la lista entera, o `null` para volver a las de siempre. */
const Fuentes = z.object({ fuentes: z.array(Fuente).nullable() })

/** `POST /api/radar/fuentes/probar`: lo que pegó el usuario como fuente. */
const ProbarFuente = z.object({ texto: z.string().optional() })

/** `POST /api/radar/proponer`: el tema para el que Claude propone fuentes. */
const ProponerFuentes = z.object({ tema: z.string().optional() })

/** `POST /api/radar/buscar`: las consultas, cuántos resultados por cada una y de cuántas horas atrás. */
const Busqueda = z.object({
  consultas: z.array(z.string()).optional(),
  n: z.number().optional(),
  horas: z.number().optional(),
  textos: z.boolean().optional()
})

export function radar(app: string) {
  const carpeta = join(app, 'data', 'radar')
  let db: DatabaseSync | null = null
  const base = () => (db ??= abrirBase(join(carpeta, 'radar.db')))
  let hijo: ChildProcess | null = null

  /** El registro de la última pasada. Si no se puede escribir (disco lleno), el radar sigue sin él. */
  function anotar(texto: string) {
    try {
      mkdirSync(carpeta, { recursive: true })
      writeFileSync(join(carpeta, 'ultima-pasada.log'), texto)
    } catch (e) {
      console.error(`El registro del radar no se pudo escribir: ${mensaje(e)}`)
    }
  }

  function rastrear() {
    if (hijo) return
    // Compilada (`scripts/compilar.mjs`), el rastreo va armado aparte; aquí es el .ts, que corre con tsx (`execArgv`).
    const script = VENTA
      ? join(app, 'server', 'radar', 'rastrear.mjs')
      : join(dirname(fileURLToPath(import.meta.url)), 'rastrear.ts')
    // Sin memoria, o si un antivirus lo para, `spawn` avisa con `error` o falla ahí mismo: se intenta en la pasada siguiente.
    const noArranco = (e: unknown) => {
      hijo = null
      anotar(`(no arrancó: ${mensaje(e)})\n`)
    }
    try {
      hijo = spawn(process.execPath, [...process.execArgv, script], {
        cwd: app,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      })
    } catch (e) {
      return noArranco(e)
    }
    hijo.on('error', noArranco)
    let salida = ''
    hijo.stdout?.on('data', (d) => (salida += d))
    hijo.stderr?.on('data', (d) => (salida += d))
    hijo.on('exit', (codigo) => {
      hijo = null
      if (salida.trim()) anotar(`${salida.trim()}\n(salió con ${codigo})\n`)
    })
  }
  // El primero, un minuto después de arrancar: no compite con lo que hace Hermit al abrir.
  const primero = setTimeout(rastrear, 60_000).unref()
  const cada = setInterval(rastrear, 5 * 60_000).unref()

  /** Para el rastreo y cierra `radar.db`: Windows no deja borrar una carpeta con la base abierta. */
  function cerrar() {
    clearTimeout(primero)
    clearInterval(cada)
    hijo?.kill()
    db?.close()
    db = null
  }

  /** Las fuentes que se leen, con lo que se sabe de cada una. Lo leído de una que se quitó se queda en la base. */
  function fuentes(): FuentesRadar {
    const d = base()
    const leidas = new Map(
      (
        d.prepare('select nombre, ultima, error, dicho from fuentes').all() as Array<{
          nombre: string
          ultima: number
          error: string | null
          dicho: string | null
        }>
      ).map((f) => [f.nombre, f])
    )
    const docs = new Map(
      (
        d.prepare('select fuente, count(*) n from docs group by fuente').all() as Array<{ fuente: string; n: number }>
      ).map((f) => [f.fuente, f.n])
    )
    const hoy = new Map(
      (
        d
          .prepare('select fuente, count(*) n from docs where coalesce(fecha, visto) >= ? group by fuente')
          .all(Date.now() - 864e5) as Array<{ fuente: string; n: number }>
      ).map((f) => [f.fuente, f.n])
    )
    const { fuentes: lista, deSiempre } = leerFuentes(app)
    return {
      deSiempre,
      recientes: lista.reduce((n, f) => n + (hoy.get(nombreDe(f)) ?? 0), 0),
      fuentes: lista.map((f) => {
        const id = nombreDe(f)
        return {
          ...aTexto(f),
          id,
          ultima: leidas.get(id)?.ultima ?? null,
          error: errorDeLectura(leidas.get(id)),
          docs: docs.get(id) ?? 0
        }
      })
    }
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    if (!url.pathname.startsWith('/api/radar')) return false
    if (url.pathname === '/api/radar/fuentes' && req.method === 'GET') return (enviar(res, fuentes()), true)
    if (url.pathname === '/api/radar/fuentes' && req.method === 'POST') {
      const { fuentes: lista } = await cuerpo(req, Fuentes)
      guardarFuentes(app, lista)
      // Las nuevas se leen ya, no en la siguiente pasada.
      rastrear()
      return (enviar(res, fuentes()), true)
    }
    if (url.pathname === '/api/radar/fuentes/probar' && req.method === 'POST') {
      const { texto = '' } = await cuerpo(req, ProbarFuente)
      try {
        return (enviar(res, await probar(await interpretar(texto))), true)
      } catch (e) {
        return (enviar(res, errorDe(e), 400), true)
      }
    }
    if (url.pathname === '/api/radar/proponer' && req.method === 'POST') {
      const { tema = '' } = await cuerpo(req, ProponerFuentes)
      if (!tema.trim()) return (enviar(res, errorDe(error('escribeTema')), 400), true)
      return (enviar(res, await proponerFuentes(tema.trim())), true)
    }
    if (url.pathname === '/api/radar/buscar' && req.method === 'POST') {
      const { consultas = [], n = 5, horas, textos = false } = await cuerpo(req, Busqueda)
      const t0 = Date.now()
      const resultados = consultas.map((consulta) => ({
        consulta,
        docs: buscarEn(base(), consulta, { n, horas, textos })
      }))
      enviar(res, { resultados, ms: Date.now() - t0 })
      return true
    }
    if (url.pathname === '/api/radar' && req.method === 'GET') {
      const d = base()
      const total = d
        .prepare('select count(*) n, sum(completo) completos, min(coalesce(fecha, visto)) desde from docs')
        .get()
      const porFuente = d
        .prepare(`select f.nombre, f.ultima, f.error, f.nuevos, count(d.id) docs from fuentes f
        left join docs d on d.fuente = f.nombre group by f.nombre order by f.nombre`)
        .all()
      enviar(res, { total, rastreando: Boolean(hijo), fuentes: porFuente })
      return true
    }
    return false
  }

  return { api, cerrar }
}

/** Por qué no respondió una fuente, en el idioma de ahora. Lo de antes, sin `dicho`, sale como se guardó. */
function errorDeLectura(f: { error: string | null; dicho: string | null } | undefined): string | null {
  if (!f?.error) return null
  return enIdioma(f.error, f.dicho ? (JSON.parse(f.dicho) as Dicho) : {})
}

function enviar(res: ServerResponse, datos: unknown, estado = 200) {
  res.writeHead(estado, { 'content-type': 'application/json' })
  res.end(JSON.stringify(datos))
}
