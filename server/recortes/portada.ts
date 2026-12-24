import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { mensaje } from '../../shared/errores.ts'
import {
  calcularPosiciones,
  type ClipRecorte,
  type CropClip,
  fuenteEn,
  type RecortesDoc,
  type ResultadoPosiciones
} from '../../shared/recortes.ts'
import type { ServerPush } from '../../shared/types.ts'
// @ts-expect-error: un script de la skill, sin tipos (los de abajo, `ModuloPortada`)
import * as moduloPortada from '../../skills/video-base/scripts/portada_html.mjs'
import { guardar } from '../disco.ts'
import { fila } from '../medios.ts'

/**
 * La portada de un proyecto del Editor: dónde está y cuánto mide, su `portada.json`, el cuadro del video del que sale, y
 * cambiarla y deshacer el cambio. Qué archivo le toca a cada proyecto sale del plan del export (`portadaDelExport`, en
 * `plan.ts`); las rutas (`/api/recortes/portada…`) están en `server/recortes.ts`. Este archivo nunca importa a ninguno de
 * los dos.
 */

/**
 * Dónde busca `unir.py` la portada del video `stem` (el nombre de su MP4) al exportar, en su orden: pega la primera que
 * exista. Es su misma lista (`recortes-portada.test.ts` lo comprueba), y el Editor escribe en ese mismo archivo.
 */
export const RUTAS_PORTADA = (stem: string) => [
  `portada/${stem}.png`,
  `portada/${stem}.jpg`,
  'portada.png',
  'public/portada.png',
  'portada/portada.png',
  'portada/portada.jpg'
]

/** La portada que `unir.py` pegaría al video `stem`, o `null` si el proyecto no tiene. */
export function portadaDe(proyecto: string, stem: string): string | null {
  for (const rel of RUTAS_PORTADA(stem)) {
    const abs = join(proyecto, rel)
    if (statSync(abs, { throwIfNoEntry: false })?.isFile()) return abs
  }
  return null
}

/** El tamaño de la portada: 1080×1920 la vertical, que es el primer cuadro del video, y 1280×720 la de YouTube. */
export const tamanoPortada = (vertical: boolean) => (vertical ? { w: 1080, h: 1920 } : { w: 1280, h: 720 })

/** Una imagen importada no pasa de esto: una foto grande de cámara mide unos 20 MB. */
export const MAX_IMAGEN = 40 * 1024 * 1024

/** De una en una en todo el servidor: cambiar una portada lanza FFmpeg, y cambiarla y deshacer no se cruzan. */
const colaPortada = fila(1)

/** `portada.json` limpio (`portada_html.mjs`, que también lo escribe el script): cómo se hizo la portada. */
export type AjustesPortada = {
  version: 1
  propuesto: string
  titulo: string
  t: number | null
  fuente: string | null
  color: string | null
  tamano: number | null
  posicion: number
  contorno: number
  sombra: number
  resaltar: string
}

/** Dónde guarda una portada cómo se hizo: a su lado, con su nombre (`portada.png` → `portada.json`). */
export const jsonDePortada = (portada: string) => `${portada.slice(0, portada.length - extname(portada).length)}.json`

/** El `portada.json` de esa ruta, limpio, o `null` si no hay o no se lee. */
export function leerAjustes(ruta: string): AjustesPortada | null {
  try {
    return moduloPortada.normalizarAjustes(JSON.parse(readFileSync(ruta, 'utf8')))
  } catch {
    return null
  }
}

const EXT_LETRA = new Set(['.ttf', '.otf', '.woff', '.woff2'])

/** La letra del estilo que guardó `portada.json` (relativa a su carpeta, o absoluta), si existe y es una letra. */
export function letraDe(json: string, fuente: string | null): string | null {
  if (!fuente) return null
  const abs = resolve(dirname(json), fuente)
  return EXT_LETRA.has(extname(abs).toLowerCase()) && statSync(abs, { throwIfNoEntry: false })?.isFile() ? abs : null
}

/**
 * El cuadro que se ve en el segundo `t` de la línea de tiempo: el archivo del clip bajo el cabezal, su segundo y su
 * recorte, como lo arma `unir.py` (`calcularPosiciones`). En una transición, el que entra. `null` sin clips.
 */
export function cuadroEn(pos: ResultadoPosiciones, t: number): { ruta: string; t: number; crop?: CropClip } | null {
  const { eff, S, total } = pos
  if (!eff.length) return null
  const en = Math.min(Math.max(0, t), Math.max(0, total - 1e-3))
  let i = 0
  for (let k = 0; k < eff.length; k++) if (S[k] <= en) i = k
  const b = eff[i]
  const crop = b.c.crop
  if (b.congelarEn !== undefined) return { ruta: b.c.ruta, t: b.congelarEn, crop }
  const dentro = Math.min(Math.max(0, en - S[i]), b.d) * b.vel
  const largo = b.segs.reduce((s, [a, e]) => s + e - a, 0)
  return { ruta: b.c.ruta, t: fuenteEn(b.segs, b.reversa ? Math.max(0, largo - dentro) : dentro), crop }
}

/** De dos en dos: al recorrer la línea en el diálogo se piden varios cuadros seguidos. */
const colaCuadros = fila(2)

/**
 * El cuadro, escalado y recortado al tamaño de la portada con los filtros de `portada_sin_ia.mjs`, en JPG (el mismo que
 * él guarda). Con el recorte del clip, como en `unir.py`. FFmpeg de fondo; `null` si no sale.
 */
export function sacarCuadro(
  c: { ruta: string; t: number; crop?: CropClip },
  vertical: boolean
): Promise<Buffer | null> {
  const { w, h } = tamanoPortada(vertical)
  let recorte = ''
  if (c.crop) {
    const x = Math.max(0, Math.min(0.9, c.crop.x || 0))
    const y = Math.max(0, Math.min(0.9, c.crop.y || 0))
    const cw = Math.max(0.1, Math.min(1 - x, c.crop.w || 1))
    const ch = Math.max(0.1, Math.min(1 - y, c.crop.h || 1))
    if (cw < 0.999 || ch < 0.999)
      recorte = `crop=iw*${cw.toFixed(4)}:ih*${ch.toFixed(4)}:iw*${x.toFixed(4)}:ih*${y.toFixed(4)},`
  }
  return colaCuadros(
    () =>
      new Promise<Buffer | null>((listo) => {
        const proc = spawn(
          'ffmpeg',
          [
            ...['-v', 'error', '-nostdin', '-ss', String(Math.max(0, c.t)), '-i', c.ruta, '-frames:v', '1'],
            ...['-vf', `${recorte}scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`],
            ...['-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', 'pipe:1']
          ],
          { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
        )
        const trozos: Buffer[] = []
        proc.stdout.on('data', (t: Buffer) => trozos.push(t))
        proc.on('error', () => listo(null))
        proc.on('close', (codigo) => listo(codigo === 0 && trozos.length ? Buffer.concat(trozos) : null))
      })
  )
}

/** Hasta aquí espera una portada: Chrome abre en segundos, o espera su turno si otros hilos tienen el suyo abierto. */
const TOPE_PORTADA = 3 * 60 * 1000

/** Corre Node (el de la app: Electron como Node) con `args`, de fondo. Falla con lo último que dijo. */
export function ejecutarNode(args: string[]): Promise<void> {
  return new Promise((listo, mal) => {
    const proc = spawn(process.execPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    })
    let errores = ''
    proc.stderr.on('data', (d: Buffer) => (errores = (errores + d).slice(-2000)))
    const tope = setTimeout(() => proc.kill(), TOPE_PORTADA)
    proc.on('error', (e) => {
      clearTimeout(tope)
      mal(e)
    })
    proc.on('close', (codigo) => {
      clearTimeout(tope)
      if (codigo === 0) listo()
      else mal(new Error(errores.trim().split('\n').slice(-3).join(' ') || `Node salió con ${codigo}`))
    })
  })
}

/**
 * La imagen escalada y recortada al tamaño de la portada con los filtros de `PORTADA.md`, en PNG (en JPG si el archivo
 * que lee `unir.py` es un `.jpg`). FFmpeg la lee de su entrada y la deja en su salida: nada pasa por el disco. `null` si
 * no es una imagen.
 */
function escalarPortada(imagen: Buffer, vertical: boolean, jpg: boolean): Promise<Buffer | null> {
  const { w, h } = tamanoPortada(vertical)
  return new Promise((listo) => {
    const proc = spawn(
      'ffmpeg',
      [
        ...['-v', 'error', '-nostdin', '-i', 'pipe:0', '-frames:v', '1'],
        ...['-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}`],
        ...['-f', 'image2pipe', ...(jpg ? ['-c:v', 'mjpeg', '-q:v', '2'] : ['-c:v', 'png']), 'pipe:1']
      ],
      { windowsHide: true }
    )
    const trozos: Buffer[] = []
    proc.stdout.on('data', (t: Buffer) => trozos.push(t))
    proc.stderr.resume()
    // Si no la reconoce, FFmpeg cierra su entrada sin leerla entera: no es un error aparte.
    proc.stdin.on('error', () => {})
    proc.on('error', () => listo(null))
    proc.on('close', (codigo) => listo(codigo === 0 && trozos.length ? Buffer.concat(trozos) : null))
    proc.stdin.end(imagen)
  })
}

/** Lo de la portada que necesita saber del proyecto, con lo que `server/recortes.ts` le pasa. */
export function portadaDelEditor({
  app,
  corriendo,
  leerDocumento,
  portadaDelExport,
  papelera,
  ejecutarPortada,
  avisar
}: {
  app: string
  /** Los proyectos que se están exportando: mientras, su portada no se cambia. */
  corriendo: { has(proyecto: string): boolean }
  leerDocumento: (proyecto: string) => Promise<{ clipsBase: ClipRecorte[]; doc: RecortesDoc }>
  portadaDelExport: (
    proyecto: string,
    cardId: string | undefined
  ) => Promise<{ actual: string | null; destino: string; vertical: boolean }>
  papelera: (rutas: string[]) => Promise<string[]>
  ejecutarPortada: (args: string[]) => Promise<void>
  avisar?: (msg: ServerPush) => void
}) {
  const portadaSinIa = join(app, 'skills', 'video-base', 'scripts', 'portada_sin_ia.mjs')

  /** Lo que el Editor sabe de la portada: si hay, su dirección (con su fecha, para que el navegador no la guarde vieja) y
   *  si es vertical. `consulta` nombra el proyecto como lo nombró la petición. */
  function infoPortada(p: { actual: string | null; vertical: boolean }, consulta: string) {
    const t = p.actual ? statSync(p.actual, { throwIfNoEntry: false })?.mtimeMs : undefined
    return t
      ? { existe: true, url: `/api/recortes/portada?${consulta}&v=${Math.round(t)}`, vertical: p.vertical }
      : { existe: false, vertical: p.vertical }
  }

  /** El tamaño y la fecha de un archivo: si cambian, alguien lo reescribió. */
  const firma = (ruta: string) => {
    const st = statSync(ruta, { throwIfNoEntry: false })
    return st ? `${st.size}:${st.mtimeMs}` : ''
  }

  /**
   * Lo que «Deshacer» devuelve, por proyecto: el archivo que se escribió, su firma al escribirlo y la portada de antes
   * (sus bytes; `null` si no había). Vive en memoria: en el disco no queda ninguna copia, y la de antes también está en
   * la Papelera. Solo el último cambio de cada proyecto.
   */
  const portadasPrevias = new Map<
    string,
    { ruta: string; escrita: string; previa: Buffer | null; ajustes?: { ruta: string; previa: Buffer | null } }
  >()

  type Fallo = { error: string; status: number }

  /**
   * Cambia la portada por `imagen`, escalada y recortada a su tamaño; la de antes va a la Papelera. Con `ajustes` (una
   * hecha desde un cuadro), escribe también su `portada.json`, y «Deshacer» devuelve el de antes.
   */
  function cambiarPortada(
    proyecto: string,
    cardId: string | undefined,
    imagen: Buffer,
    ajustes?: (destino: string) => AjustesPortada
  ) {
    return colaPortada(async (): Promise<Fallo | { actual: string; vertical: boolean }> => {
      if (corriendo.has(proyecto))
        return { error: 'Se está exportando el video: cambia la portada cuando termine.', status: 409 }
      const p = await portadaDelExport(proyecto, cardId)
      const nueva = await escalarPortada(imagen, p.vertical, extname(p.destino).toLowerCase() === '.jpg')
      if (!nueva) return { error: 'No pude abrir esa imagen: usa un PNG, un JPG o un WebP.', status: 400 }
      // La que se reemplaza, si la hay: la de todos los videos de la carpeta no es la de este.
      const anterior = p.actual === p.destino ? p.actual : null
      const previa = anterior ? await readFile(anterior) : null
      if (anterior && (await papelera([anterior])).length)
        return {
          error: 'No pude mandar la portada de antes a la Papelera: puede que otro programa la tenga abierta.',
          status: 409
        }
      mkdirSync(dirname(p.destino), { recursive: true })
      guardar(p.destino, nueva)
      let deAjustes: { ruta: string; previa: Buffer | null } | undefined
      if (ajustes) {
        const ruta = jsonDePortada(p.destino)
        deAjustes = { ruta, previa: existsSync(ruta) ? await readFile(ruta) : null }
        guardar(ruta, `${JSON.stringify(ajustes(p.destino), null, 2)}\n`)
      }
      portadasPrevias.set(proyecto, { ruta: p.destino, escrita: firma(p.destino), previa, ajustes: deAjustes })
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
      return { actual: p.destino, vertical: p.vertical }
    })
  }

  /** «Deshacer»: la portada nueva va a la Papelera y vuelve la de antes (o ninguna, si no había). */
  function deshacerPortada(proyecto: string) {
    return colaPortada(async (): Promise<Fallo | { ok: true }> => {
      const u = portadasPrevias.get(proyecto)
      if (!u) return { error: 'No hay un cambio de portada que deshacer.', status: 409 }
      if (firma(u.ruta) !== u.escrita) {
        portadasPrevias.delete(proyecto)
        return { error: 'La portada cambió después: ese cambio ya no se puede deshacer.', status: 409 }
      }
      if ((await papelera([u.ruta])).length)
        return {
          error: 'No pude mandar la portada a la Papelera: puede que otro programa la tenga abierta.',
          status: 409
        }
      if (u.previa) guardar(u.ruta, u.previa)
      // Su `portada.json` vuelve con ella; si no había, el que escribió el Editor se quita (es suyo, sin copia que guardar).
      if (u.ajustes?.previa) guardar(u.ajustes.ruta, u.ajustes.previa)
      else if (u.ajustes) rmSync(u.ajustes.ruta, { force: true })
      portadasPrevias.delete(proyecto)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
      return { ok: true }
    })
  }

  /** La línea de tiempo del Editor, para sacar de ella un cuadro: los bloques, su largo y sus cuadros por segundo. */
  async function lineaDelProyecto(proyecto: string) {
    const { clipsBase, doc } = await leerDocumento(proyecto)
    const pos = calcularPosiciones(clipsBase, doc.clips, doc.orden)
    // Cambia si cambian los clips o la edición: la dirección del cuadro la lleva, y el navegador no guarda uno viejo.
    const version = createHash('sha1')
      .update(`${firma(join(proyecto, 'recortes.json'))}|${clipsBase.map((c) => `${c.ruta}:${c.mtime}`).join(',')}`)
      .digest('hex')
      .slice(0, 12)
    return { pos, fps: doc.exportar?.fps ?? 30, version }
  }

  /** Lo que el diálogo necesita para hacer la portada desde un cuadro. `consulta` nombra el proyecto como la petición. */
  async function ajustesDelDialogo(proyecto: string, cardId: string | undefined, consulta: string) {
    const p = await portadaDelExport(proyecto, cardId)
    const ruta = jsonDePortada(p.destino)
    const guardados = leerAjustes(ruta)
    const { pos, fps, version } = await lineaDelProyecto(proyecto)
    const letra = guardados && letraDe(ruta, guardados.fuente)
    const t = letra ? statSync(letra).mtimeMs : 0
    return {
      ajustes: guardados ?? moduloPortada.normalizarAjustes({}),
      guardados: !!guardados,
      duracion: pos.total,
      fps,
      vertical: p.vertical,
      fuente: letra ? `/api/recortes/portada/fuente?${consulta}&v=${Math.round(t)}` : null,
      version
    }
  }

  /**
   * «Aplicar» la portada desde un cuadro: saca el cuadro de la línea de tiempo, la dibuja con `portada_sin_ia.mjs` fuera
   * del proyecto y la cambia como una importada (`cambiarPortada`). El propuesto, la letra y el color no los cambia el
   * Editor: son del agente y del estilo, y siguen los de `portada.json`.
   */
  async function aplicarPortada(
    proyecto: string,
    cardId: string | undefined,
    crudo: unknown
  ): Promise<Fallo | { actual: string; vertical: boolean }> {
    const pedidos: AjustesPortada | null = moduloPortada.normalizarAjustes(crudo)
    if (!pedidos?.titulo.trim()) return { error: 'Escribe el título de la portada.', status: 400 }
    if (corriendo.has(proyecto))
      return { error: 'Se está exportando el video: cambia la portada cuando termine.', status: 409 }
    const p = await portadaDelExport(proyecto, cardId)
    const ruta = jsonDePortada(p.destino)
    const guardados = leerAjustes(ruta)
    const { pos } = await lineaDelProyecto(proyecto)
    const ajustes: AjustesPortada = {
      ...pedidos,
      t: pedidos.t ?? Math.round(pos.total * 0.4 * 1000) / 1000,
      propuesto: guardados?.propuesto ?? '',
      fuente: guardados?.fuente ?? null,
      color: guardados?.color ?? null
    }
    const cuadro = cuadroEn(pos, ajustes.t as number)
    if (!cuadro) return { error: 'Este video no tiene clips de donde sacar un cuadro.', status: 404 }
    const temporal = mkdtempSync(join(tmpdir(), 'hermit-portada-'))
    try {
      const jpg = await sacarCuadro(cuadro, p.vertical)
      if (!jpg) return { error: 'No pude sacar ese cuadro del video.', status: 500 }
      const fondo = join(temporal, 'cuadro.jpg')
      const salida = join(temporal, 'portada.png')
      writeFileSync(fondo, jpg)
      const letra = letraDe(ruta, ajustes.fuente)
      try {
        await ejecutarPortada([
          portadaSinIa,
          fondo,
          salida,
          ...moduloPortada.banderasDe(ajustes),
          ...(letra ? [`--fuente=${letra}`] : []),
          ...(p.vertical ? [] : ['--horizontal'])
        ])
      } catch (e) {
        return { error: `No pude dibujar la portada: ${mensaje(e)}`, status: 500 }
      }
      const png = existsSync(salida) ? readFileSync(salida) : null
      if (!png?.length) return { error: 'No pude dibujar la portada: el navegador no dejó la imagen.', status: 500 }
      return await cambiarPortada(proyecto, cardId, png, () => ajustes)
    } finally {
      rmSync(temporal, { recursive: true, force: true })
    }
  }

  return { infoPortada, cambiarPortada, deshacerPortada, lineaDelProyecto, ajustesDelDialogo, aplicarPortada }
}
