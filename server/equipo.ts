import { type ChildProcessByStdio, execFile, spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { type Dicho, errorDe } from '../shared/errores.ts'
import type { Card, Equipo } from '../shared/types.ts'
import {
  BANDERAS,
  instalacionDe,
  instalarMejora,
  rutaEquipoJson,
  rutaModelos,
  motorHermit,
  revisarPythonHermit,
  rutaPythonHermit
} from './requisitos.ts'
import { cardEnPantalla, cardsDe } from './cards.ts'
import { CABEN } from './sessions.ts'
import { estadoVigilante } from './recursos.ts'
import { enIdioma, textos } from './textos/index.ts'
import { error } from './textos/opciones/error.ts'

/**
 * Opciones → Tu equipo: qué tiene esta computadora y cómo trabaja Hermit en ella. Nadie tiene que elegir nada para que
 * funcione igual de bien en una vieja que en una con NVIDIA; Hermit lo elige solo y aquí lo dice:
 * - la voz, con Whisper en la NVIDIA o con Parakeet en el procesador (`MotorVoz`, al instalar el Python de Hermit);
 * - cuántos videos de un lote van a la vez (`CABEN` de sessions.ts);
 * - y cuánto tarda cada cosa, de `equipo.json` (junto a los modelos), que escriben cada transcripción
 *   (`python/procesos/medidas.py`) y el render de cada estilo (`video-base/scripts/equipo.cjs`).
 *
 * Sin nada medido, la voz se mide sola la primera vez que se abre, si nada trabaja (`medir.py`, unos 30 s con 30 s de
 * ruido); «Medir otra vez» la repite.
 *
 * Si hay una mejora (Parakeet en una sin NVIDIA que se instaló antes de que existiera), el hilo nuevo la ofrece arriba
 * y se baja con un clic (`instalarMejora`).
 */

const rutaEquipo = rutaEquipoJson

/** El nombre del procesador, sin las marcas registradas ni la frecuencia: «Intel Core i5-4590». */
export function nombreProcesador(modelo: string): string {
  return modelo
    .replace(/\((R|TM|tm|r)\)/g, '')
    .replace(/\s+(CPU\s*)?@.*$/, '')
    .replace(/\s+\d+-Core Processor\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const correr = (exe: string, args: string[]) =>
  new Promise<string>((ok) =>
    execFile(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 15_000 }, (e, s) => ok(e ? '' : s))
  )

/** La tarjeta de video: la NVIDIA con su memoria, o la que diga el sistema. Una sola vez por arranque: no cambia. */
let tarjeta: Promise<string | undefined> | undefined
function tarjetaDeVideo(): Promise<string | undefined> {
  tarjeta ??= (async () => {
    const nvidia = (
      await correr('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'])
    ).split(/\r?\n/)[0]
    if (nvidia?.includes(',')) {
      const [nombre, mib] = nvidia.split(',').map((x) => x.trim())
      return /\dGB/i.test(nombre) ? nombre : `${nombre} (${Math.round(Number(mib) / 1024)} GB)`
    }
    if (process.platform === 'win32') {
      const nombres = await correr('powershell.exe', [
        '-NoProfile',
        '-Command',
        '(Get-CimInstance Win32_VideoController).Name'
      ])
      return nombres
        .split(/\r?\n/)
        .map((x) => x.trim())
        .find((x) => x && !/Basic|Remote|Virtual/i.test(x))
    }
    if (process.platform === 'darwin')
      return /Chipset Model:\s*(.+)/.exec(await correr('system_profiler', ['SPDisplaysDataType']))?.[1].trim()
    return /(?:VGA|3D)[^:]*:\s*(.+)/.exec(await correr('lspci', []))?.[1].trim()
  })()
  return tarjeta
}

function medido(): Pick<Equipo, 'voz' | 'render' | 'tresD' | 'encode' | 'etapas'> {
  try {
    const d = JSON.parse(readFileSync(rutaEquipo(), 'utf8'))
    return { voz: d.voz, render: d.render?.final, tresD: d.render?.tarjeta, encode: d.encode, etapas: d.etapas }
  } catch {
    return {}
  }
}

/**
 * Lo que tarda cada etapa de los estilos de ahora, en su orden y con los nombres de su card en el idioma de ahora.
 * `equipo.json` guarda los de siempre, en español (`telemetria.ts` promedia por ellos), y también lo medido de estilos y
 * etapas que ya no existen: eso no se enseña.
 */
export function etapasEnIdioma(etapas: Equipo['etapas'], cards: Card[]): Equipo['etapas'] {
  if (!etapas) return etapas
  const deAhora: NonNullable<Equipo['etapas']> = {}
  for (const [id, estilo] of Object.entries(etapas)) {
    const card = cards.find((c) => c.id === id)
    if (!card) continue
    const vista = cardEnPantalla(card)
    const suyas: typeof estilo.etapas = {}
    for (const { nombre, rotulo = nombre } of vista.etapas ?? []) {
      if (!Object.hasOwn(estilo.etapas, nombre)) continue
      suyas[Object.hasOwn(suyas, rotulo) ? nombre : rotulo] = estilo.etapas[nombre]
    }
    if (Object.keys(suyas).length) deAhora[id] = { nombre: vista.title, etapas: suyas }
  }
  return deAhora
}

/**
 * El alineador del inglés, solo si ya está o si alguna card hace videos en inglés: a quien solo los hace en español no se
 * le enseña que le falte nada.
 */
export const inglesQueSeVe = (ingles: Equipo['ingles'], cards: Card[]): Equipo['ingles'] =>
  ingles?.listo || cards.some((c) => c.produce === 'video' && c.idiomas?.includes('en')) ? ingles : undefined

export function equipo(o: { app: string; ocupado: () => string | null }) {
  const { cards } = cardsDe(o.app)
  let midiendo = false
  let midiendoEncoder = false
  // La última vez que se intentó medir el encoder: sin FFmpeg no hay medida y no se reintenta cada consulta.
  let encodeIntentado = 0
  /** Por qué no se pudo medir la última vez. */
  let fallo: (Dicho & { error: string }) | undefined
  let probado = false
  // Mirar la mejora es lanzar el Python de Hermit (~1 s) y el hilo nuevo la pide cada vez: se recuerda un minuto, y se
  // vuelve a mirar en cuanto termina de instalarse.
  let mejora: { hay: boolean; ingles: Equipo['ingles']; cuando: number; instalaba: boolean } | undefined

  async function hayMejora(): Promise<Equipo['mejora']> {
    const estado = instalacionDe('mejora')
    const instala = !!estado.estado
    if (!mejora || (mejora.instalaba && !instala) || Date.now() - mejora.cuando > 60_000) {
      const r = await revisarPythonHermit(o.app)
      mejora = { hay: !!r?.mejora.length, ingles: r?.ingles, cuando: Date.now(), instalaba: instala }
    }
    mejora.instalaba = instala
    return mejora.hay || instala ? { ...estado } : undefined
  }

  /** Mide la voz con `medir.py`. Sin Python de Hermit o con algo trabajando, no, y dice por qué. */
  function medir(): (Dicho & { error: string }) | null {
    const python = rutaPythonHermit()
    if (!python) return errorDe(error('faltaPythonHermit'))
    const ocupado = o.ocupado()
    if (ocupado) return { error: ocupado }
    if (midiendo) return null
    midiendo = true
    fallo = undefined
    const noArranco = (e: unknown) => ((fallo = errorDe(e)), (midiendo = false))
    let p: ChildProcessByStdio<Writable, null, Readable>
    try {
      p = spawn(python, [...BANDERAS, 'medir.py'], {
        cwd: join(o.app, 'python', 'procesos'),
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'pipe']
      })
    } catch (e) {
      noArranco(e)
      return null
    }
    let errores = ''
    p.stderr.on('data', (d) => (errores += d))
    p.on('error', noArranco)
    p.on('exit', (codigo) => {
      midiendo = false
      const ultima = errores.trim().split(/\r?\n/).pop()
      if (codigo) fallo = ultima ? { error: ultima } : errorDe(error('medirSalio', codigo))
    })
    p.stdin.end(JSON.stringify({ files: [], options: { modelos: rutaModelos() } }))
    return null
  }

  async function leer(): Promise<Equipo> {
    const instalado = motorHermit()
    const falta = await hayMejora()
    // Sin Parakeet todavía, uno sin NVIDIA transcribe con Whisper en el procesador.
    const motor = instalado === 'parakeet' && falta && !falta.estado ? 'whisper' : instalado
    const lo = medido()
    // Lo medido con otro motor (antes de cambiar de tarjeta) ya no dice nada de este.
    if (lo.voz?.motor !== motor) delete lo.voz
    // La primera vez que se mira sin nada medido, se mide sola (con Whisper no mide: ver medir.py).
    if (!probado && !lo.voz && motor?.startsWith('parakeet') && !o.ocupado()) {
      probado = true
      medir()
    }
    // El encoder del video (el de hardware si esta computadora lo tiene y gana) se mide una vez con
    // `medirEncoder()` de equipo.cjs y queda en `equipo.json`; los scripts de las skills lo leen al exportar.
    if (!lo.encode && !midiendoEncoder && !o.ocupado() && Date.now() - encodeIntentado > 60_000) {
      encodeIntentado = Date.now()
      midiendoEncoder = true
      const equipoCjs = join(o.app, 'skills', 'video-base', 'scripts', 'equipo.cjs')
      const fin = () => (midiendoEncoder = false)
      try {
        spawn(process.execPath, ['-e', `require(${JSON.stringify(equipoCjs)}).medirEncoder()`], {
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
          windowsHide: true,
          stdio: 'ignore'
        })
          .on('exit', fin)
          .on('error', fin)
      } catch {
        fin()
      }
    }
    return {
      procesador: nombreProcesador(cpus()[0]?.model ?? ''),
      hilos: cpus().length,
      memoria: totalmem(),
      tarjeta: await tarjetaDeVideo(),
      motor,
      nvidia: instalado === 'whisper',
      ...lo,
      etapas: etapasEnIdioma(lo.etapas, cards()),
      aLaVez: CABEN,
      recursos: (() => {
        const v = estadoVigilante()
        return v ? { nivel: v.nivel, libreMb: v.libreMb, agentesMb: v.agentesMb, fecha: v.fecha } : undefined
      })(),
      mejora: falta,
      ingles: inglesQueSeVe(mejora?.ingles, cards()),
      midiendo,
      ...(fallo && { ...fallo, error: enIdioma(fallo.error, fallo) })
    }
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    const enviar = (codigo: number, cuerpo: unknown) => {
      res.writeHead(codigo, { 'content-type': 'application/json' })
      res.end(JSON.stringify(cuerpo))
    }
    if (path === '/api/equipo' && req.method === 'GET') return (enviar(200, await leer()), true)
    if (path === '/api/equipo/medir' && req.method === 'POST') {
      const no = medir()
      return (no ? enviar(409, no) : enviar(200, await leer()), true)
    }
    if (path === '/api/equipo/mejorar' && req.method === 'POST') {
      instalarMejora(o.app)
      // Con Parakeet puesto, lo medido con Whisper ya no vale: se vuelve a medir sola.
      probado = false
      return (enviar(200, await leer()), true)
    }
    return false
  }

  return { api, ocupado: () => (midiendo ? textos('opciones').midiendo : null) }
}
