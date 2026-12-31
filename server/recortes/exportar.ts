import { type ChildProcess, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { copyFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { finished } from 'node:stream/promises'
import { type Dicho, mensaje } from '../../shared/errores.ts'
import { dos } from '../../shared/formato.ts'
import {
  argsSoloAudio,
  type EscenaDistinta,
  type EstadoRearme,
  type EtapaRearme,
  leerEscenaDistinta,
  leerLineaUnir,
  leerMotivo,
  normalizarAudios,
  normalizarExport,
  type PedidoAudio,
  salidaDeAudio
} from '../../shared/recortes.ts'
import type { Card, ServerPush } from '../../shared/types.ts'
import { guardar } from '../disco.ts'
import { type ErrorHttp, falla } from '../http.ts'
import { rutaPython } from '../medios.ts'
import { BANDERAS } from '../requisitos.ts'
import { SKILLS } from '../skills.ts'
import { dePython, enEspanol } from '../textos/exportar/de-python.ts'
import { dicho, enIdioma } from '../textos/index.ts'
import {
  archivosDelVideo,
  esElExportado,
  fuentesDeProyecto,
  leerMaestro,
  type MaestroDoc,
  recortesCrudos,
  sha256De,
  traerAudios,
  videoDeCarpeta
} from './fuentes.ts'
import { materialQueFalta } from './declaracion.ts'
import { limpiarRestosPost, type planDelEditor, renderViejo, traerPortada } from './plan.ts'
import { olvidarMedidas } from './proyecto.ts'

/**
 * El export del Editor: lanza `final.py` y `unir.py`, lee su avance, guarda cómo va (`revision/rearmar.json` y su
 * registro, `rearmar.log`), lo cancela y anota el MP4 que deja. Qué se le pide a `unir.py` sale de `plan.ts`. Los exports
 * en curso son de todo el proceso, no de cada `recortes()`. Este archivo nunca importa `server/recortes.ts`.
 */

/**
 * Lo guardado: `clave` y `datos` dicen la etapa en otro idioma (como en `ServerPush`), y `motivoDicho`, el motivo. Lo de
 * antes no los trae.
 */
type Estado = EstadoRearme & Dicho & { motivoDicho?: Dicho }
type Etapa = Pick<Estado, 'etapa' | 'clave' | 'datos'>

/** Una etapa para guardarla. Siempre trae `clave` y `datos`, aunque vacíos: así no se queda con los de la de antes. */
const etapaDe = ({ texto, clave, datos }: Dicho & { texto: string }): Etapa => ({ etapa: texto, clave, datos })

/**
 * Un export en curso: el programa que corre ahora (`final.py` o `unir.py`; ninguno entre uno y otro, ni al acabar), si se
 * pidió cancelarlo, si `unir.py` ya acabó bien (`hecho`: su MP4 ya está en su lugar) y si ya acabó todo (`cerrado`: solo
 * falta cerrar su registro y guardar su estado final). Hecho o cerrado, ya no se puede cancelar.
 */
type Exportacion = { proc?: ChildProcess; cancelado: boolean; hecho: boolean; cerrado: boolean }

/** El export en curso por proyecto: si el servidor se reinicia, el estado guardado queda «interrumpido». */
const corriendo = new Map<string, Exportacion>()

/**
 * Lo del último export de cada proyecto que el disco no dejó escribir (lleno, sin permiso): su `estado`, o el final de su
 * `registro` con el motivo. Así el Editor sabe cómo acabó aunque no esté en `revision/`.
 */
const sinEscribir = new Map<string, { estado?: Estado; registro?: string }>()

/**
 * Los programas del export corren en su propio grupo (`detached` fuera de Windows): `final.py` o `unir.py` y todo lo que
 * lanzan (FFmpeg, Node). Así «Cancelar» los para todos a la vez, como `matarArbol` de `rpc-lineas.ts`, que en Mac y
 * Linux solo para al primero. Sin esperar nada en el hilo del servidor.
 */
const APARTE = process.platform !== 'win32'

/** Lo que se espera (ms) a que los programas de un export cancelado acaben limpios antes de cortarlos. */
const ESPERA_PARADA = 3000

/** Los proyectos que se están exportando, para lo que no puede ir a la vez: la portada, la voz y borrar copias. */
export const exportando = { has: (proyecto: string) => corriendo.has(proyecto) }

/**
 * Las carpetas de los que se exportan ahora, para lo que borra archivos de los videos. La de uno de varios videos es
 * `editor/<nombre>/`, dentro de la suya: quien pregunta por una carpeta mira también lo de dentro.
 */
export const proyectosExportando = (): string[] => [...corriendo.keys()]

/**
 * Apunta el programa que corre ahora y lo olvida cuando su número deja de ser suyo: el sistema puede dárselo a otro, y
 * «Cancelar» cerraría un programa ajeno. En Windows, en cuanto acaba (`exit`). En Mac y Linux, cuando además suelta su
 * salida todo lo que la usa (`close`): mientras quede un hijo suyo con ella, su grupo existe y el número sigue siendo suyo.
 */
function seguir(e: Exportacion, proc: ChildProcess) {
  e.proc = proc
  proc.on(APARTE ? 'close' : 'exit', () => {
    if (e.proc === proc) e.proc = undefined
  })
}

/**
 * Para el árbol entero de lo que corre ahora, si corre algo. En Windows, `taskkill /T /F`. En Mac y Linux,
 * SIGTERM al grupo (FFmpeg y Node acaban limpios, y Remotion cierra su Chrome) y, si a los 3 s algo sigue, SIGKILL.
 */
function pararExport(e: Exportacion) {
  const { proc } = e
  if (!proc?.pid) return
  const { pid } = proc
  if (!APARTE) {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () =>
      proc.kill()
    )
    return
  }
  /** Manda una señal al grupo; con la 0 solo pregunta si existe. `false` si ya no queda nadie. */
  const grupo = (senal: NodeJS.Signals | 0) => {
    try {
      return process.kill(-pid, senal)
    } catch {
      return false
    }
  }
  if (!grupo('SIGTERM')) return
  // `unir.py` puede acabar antes que sus FFmpeg, y ahí el export ya se cierra: al grupo se le sigue la pista aparte (#822).
  // Mientras quede alguien en él, el sistema no da su número a otro programa; en cuanto se vacía, se deja de mirar.
  const tope = Date.now() + ESPERA_PARADA
  const mirar = () => {
    if (!grupo(0)) return
    if (Date.now() >= tope) grupo('SIGKILL')
    else setTimeout(mirar, 100).unref()
  }
  setTimeout(mirar, 100).unref()
}

/** Cancela el export en curso de un proyecto. `false` si no hay ninguno, o si su archivo ya está hecho o ya acabó. */
export function cancelar(proyecto: string): boolean {
  const e = corriendo.get(proyecto)
  if (!e || e.hecho || e.cerrado) return false
  if (!e.cancelado) {
    e.cancelado = true
    pararExport(e)
  }
  return true
}

/** Lo que falta del export, de una línea de `unir.py`: `HERMIT_RESTA: <s>`, o `-` (null) cuando ya no lo puede medir. */
function leerResta(linea: string): number | null | undefined {
  const m = /^HERMIT_RESTA:\s*(\d+|-)\s*$/.exec(linea.trim())
  if (!m) return undefined
  return m[1] === '-' ? null : Number(m[1])
}

/** El avance de `final.py`, de una línea como «30 % (faltan 1 min)» (la de `render.cjs`). */
function leerAvance(linea: string): number | undefined {
  const m = /^(\d{1,3}) %/.exec(linea.trim())
  return m ? Number(m[1]) : undefined
}

/**
 * El registro como lo ve el Editor: sus 40 últimas líneas y, delante, los avisos (`Aviso:`) de antes. Las que solo mueven
 * la barra no salen ni cuentan: en una computadora lenta son cientos y tapaban lo demás. La barra no las lee de aquí,
 * sino del estado, y el archivo del disco sigue entero. En Windows, Python acaba sus líneas en `\r\n`: salen sin el `\r`.
 */
function registroAVer(log: string): string {
  const mueveLaBarra = (l: string) =>
    /^HERMIT_PROGRESO:/.test(l) || leerResta(l) !== undefined || leerAvance(l) !== undefined
  const lineas = log.split(/\r?\n/).filter((l) => !mueveLaBarra(l))
  return lineas.filter((l, i) => i >= lineas.length - 40 || /^\s*aviso:/i.test(l)).join('\n')
}

function estadoGuardado(proyecto: string): Estado {
  const enMemoria = sinEscribir.get(proyecto)?.estado
  if (enMemoria) return enMemoria
  try {
    return JSON.parse(readFileSync(join(proyecto, 'revision', 'rearmar.json'), 'utf8')) as Estado
  } catch {
    return { estado: 'listo' }
  }
}

/** Un estado con su etapa y su motivo dichos por `decir`. */
const decirEstado = (e: Estado, decir: (texto: string, dicho?: Dicho) => string): Estado => ({
  ...e,
  ...(e.etapa === undefined ? {} : { etapa: decir(e.etapa, { clave: e.clave, datos: e.datos }) }),
  ...(e.motivo === undefined ? {} : { motivo: decir(e.motivo, e.motivoDicho) })
})

/** Cómo va el export de un proyecto, en el idioma de la app: lo que lee la ventana de Hermit. */
export const estadoDe = (proyecto: string): Estado => decirEstado(estadoGuardado(proyecto), enIdioma)

/** El estado guardado, «interrumpido» si nadie lo sigue ya, y lo que se ve de su registro. */
function estadoYLog(proyecto: string) {
  const e = estadoGuardado(proyecto)
  const estado = e.estado === 'corriendo' && !corriendo.get(proyecto) ? { ...e, estado: 'interrumpido' as const } : e
  let log = sinEscribir.get(proyecto)?.registro ?? ''
  try {
    log ||= readFileSync(join(proyecto, 'revision', 'rearmar.log'), 'utf8')
  } catch {}
  return { estado, log: registroAVer(log) }
}

export function estadoConLog(proyecto: string) {
  const { estado, log } = estadoYLog(proyecto)
  return { estado: decirEstado(estado, enIdioma), log }
}

/** Lo mismo para el agente: en español, y sin lo que solo le sirve a la ventana. */
export function estadoParaElAgente(proyecto: string): { estado: EstadoRearme; log: string } {
  const { estado, log } = estadoYLog(proyecto)
  const { clave: _c, datos: _d, motivoDicho: _m, ...suyo } = decirEstado(estado, enEspanol)
  return { estado: suyo, log }
}

/** Lanza el export de un proyecto, con lo que le da `recortes()`. */
export function exportDelEditor({
  unir,
  planDelExport,
  regenerando,
  trabajaEnPieza,
  finalDelEstilo,
  avisar
}: {
  /** El `unir.py` de las skills. */
  unir: string
  planDelExport: ReturnType<typeof planDelEditor>['planDelExport']
  /** Los proyectos con una línea de voz regenerándose: mientras, no se exportan. */
  regenerando: { has(proyecto: string): boolean }
  /** Si un agente trabaja en la carpeta de un archivo. */
  trabajaEnPieza: (ruta: string) => boolean
  /** El `final.py` del estilo de una card. */
  finalDelEstilo: (card: Card | undefined) => string | undefined
  avisar?: (msg: ServerPush) => void
}) {
  async function lanzarRearme(
    proyecto: string,
    cardId: string | undefined,
    opts?: { formato?: unknown; exportar?: unknown; audio?: PedidoAudio }
  ): Promise<{ ok: true } | ErrorHttp> {
    const info = await fuentesDeProyecto(proyecto)
    // Las fuentes declaradas las lee `unir.py` de `recortes.json`: aquí solo las descubiertas (las copias `maestro-*`).
    const clips = info.fuentes.filter((f) => !f.tipo)
    if (!clips.length && !info.declara) return falla(404, 'exportar', 'nadaQueExportar')
    if (trabajaEnPieza(join(proyecto, 'clips', 'x.mp4'))) return falla(409, 'exportar', 'agenteEnSuCarpeta')
    if (!existsSync(unir)) return falla(500, 'exportar', 'sinUnir')

    const plan = await planDelExport(proyecto, cardId, info, opts?.formato)
    if (!plan.estilo) return falla(400, 'exportar', 'estiloDesconocido')
    const { card, estilo, nombre, formato } = plan
    const exportPreset = normalizarExport(opts?.exportar) ?? plan.exportar
    // Solo el audio (Spec 15.L): el archivo que deja, junto al MP4, y el audio pedido tiene que estar en la línea.
    const audio = opts?.audio
    if (audio?.audioId && !normalizarAudios(recortesCrudos(proyecto)).some((a) => a.id === audio.audioId))
      return falla(400, 'exportar', 'sinEseAudio', audio.audioId)
    const salidaAudio = audio ? salidaDeAudio(plan.salida, audio) : undefined
    // Aquí, tras lo último que espera (`formaDe`) y antes de marcarlo: dos «Exportar» seguidos no lanzan dos rearmes.
    if (corriendo.has(proyecto)) return falla(409, 'exportar', 'yaSeExporta')
    if (regenerando.has(proyecto)) return falla(409, 'exportar', 'regenerandoVoz')
    // Una foto o un clip de la persona que ya no está: se dice cuál, y no sale el video con el del estilo en su lugar.
    const falta = materialQueFalta(proyecto)
    if (falta.length) return falla(409, 'exportar', 'faltaMaterial', falta.join(', '))
    const python = rutaPython()
    const revision = join(proyecto, 'revision')
    mkdirSync(revision, { recursive: true })
    const audiosTraidos = traerAudios(proyecto)
    // Las escenas que no dicen su guion (Spec 15.F): las del MP4 que hay, hasta que este export acabe bien con las suyas.
    let escenas = estadoGuardado(proyecto).escenas
    const distintas: EscenaDistinta[] = []
    sinEscribir.delete(proyecto)
    const log = createWriteStream(join(revision, 'rearmar.log'))
    // Sin quien lo escuche, un error del stream (un disco lleno) tumbaría el servidor.
    let falloLog: unknown
    log.on('error', (e) => {
      falloLog ??= e
    })
    // Lo que se vería del registro, por si el archivo no se puede escribir. La última línea puede estar a medias.
    let cola = ''
    const anotar = (t: string | Buffer) => {
      log.write(t)
      const todo = cola + String(t)
      const aMedias = todo.lastIndexOf('\n') + 1
      cola = registroAVer(todo.slice(0, aMedias)) + todo.slice(aMedias).slice(-4000)
    }
    const extraArgs = [
      ...(exportPreset?.resolucion ? ['--resolucion', exportPreset.resolucion] : []),
      ...(exportPreset?.fps ? ['--fps', String(exportPreset.fps)] : []),
      ...(exportPreset?.bitrate ? ['--bitrate', exportPreset.bitrate] : []),
      ...(exportPreset?.codec ? ['--codec', exportPreset.codec] : []),
      ...(exportPreset?.audioBitrate ? ['--audiobitrate', exportPreset.audioBitrate] : []),
      ...argsSoloAudio(audio),
      ...(audiosTraidos ? ['--audios', audiosTraidos] : [])
    ]

    const exportacion: Exportacion = { cancelado: false, hecho: false, cerrado: false }
    corriendo.set(proyecto, exportacion)
    // Dónde dibuja `unir.py` las máscaras de los efectos. La borra él al acabar, y aquí `acabar`: a uno cancelado se le
    // mata y no llega a borrarla.
    const mascaras = join(tmpdir(), `hermit-efectos-${randomUUID()}`)
    const inicio = Date.now()
    let ultimaEtapa = etapaDe(dicho('exportar', 'iniciando'))
    // El avance solo sube: el de `final.py` y el de `unir.py` van en tramos distintos de la barra, y nada vuelve atrás.
    let ultimoPct = 0
    let restan: number | undefined
    const etapas: EtapaRearme[] = []
    const guardarEstado = (patch: Partial<Estado>) => {
      // Un avance que llega cuando ya acabó no vuelve a dejarlo «corriendo».
      if (exportacion.cerrado && !patch.estado) return
      const est: Estado = {
        estado: 'corriendo',
        inicio,
        progreso: ultimoPct,
        ...ultimaEtapa,
        etapas,
        ...(restan === undefined ? {} : { restan }),
        ...(salidaAudio ? { salidaAudio } : {}),
        ...(escenas?.length ? { escenas } : {}),
        ...patch
      }
      try {
        guardar(join(revision, 'rearmar.json'), JSON.stringify(est))
        const falta = sinEscribir.get(proyecto)
        if (falta) falta.estado = undefined
      } catch {
        sinEscribir.set(proyecto, { ...sinEscribir.get(proyecto), estado: est })
      }
      avisar?.({ type: 'recortes', proyecto, evento: 'render', estado: decirEstado(est, enIdioma) })
    }

    // En los estilos del motor (post con `final.py`) la composición lee `public/edicion.json`: si `src/` o `public/`
    // quedaron más nuevos que el MP4 hay que re-dibujarla primero —las copias `maestro-*` y el `--fuentes` se arman
    // después, ya sobre el video nuevo— y luego `unir.py` aplica audio, textos y el preset. Un solo «Exportar MP4».
    // Un video suelto no: el `final.py` rehace la carpeta entera, con los demás.
    const final = info.modo === 'post' && !videoDeCarpeta(proyecto) ? finalDelEstilo(card) : undefined
    const necesitaRender = !!final && renderViejo(proyecto)
    const pctUnir = (p: number) =>
      necesitaRender ? Math.min(99, 65 + Math.round((p / 100) * 35)) : Math.min(99, Math.max(0, p))

    /**
     * Cómo acaba un export, siempre: cierra el registro, espera a que esté entero en el disco (o a que no se pueda
     * escribir) y solo entonces guarda el estado final. Sin `final`, acabó con error. Uno cancelado queda
     * «interrumpido», con el MP4 de antes igual (`unir.py` solo lo reemplaza al acabar); si `unir.py` llegó a acabar
     * bien, el MP4 ya es el nuevo y el export acabó. Un programa que no arranca avisa dos veces (`error` y `close`):
     * cuenta la primera.
     */
    const acabar = async (final: Partial<Estado> = {}) => {
      if (exportacion.cerrado) return
      exportacion.cerrado = true
      const como: Partial<Estado> =
        exportacion.cancelado && !exportacion.hecho
          ? { estado: 'interrumpido', cancelado: true, ...etapaDe(dicho('exportar', 'cancelado')) }
          : { estado: 'error', codigo: -1, ...final }
      log.end()
      await finished(log).catch((e) => {
        falloLog ??= e
      })
      if (falloLog)
        sinEscribir.set(proyecto, {
          ...sinEscribir.get(proyecto),
          registro: `${cola.trimEnd()}\nNo se pudo escribir el registro del export: ${mensaje(falloLog)}`
        })
      await rm(mascaras, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
      corriendo.delete(proyecto)
      restan = undefined
      guardarEstado({ ...como, fin: Date.now() })
    }
    /** Un export que no pudo arrancar un programa o preparar lo suyo: el motivo va al registro. */
    const fallar = (err: unknown) => {
      if (!exportacion.cerrado) anotar(String(err))
      return acabar()
    }

    const continuar = async () => {
      let maestroDoc: MaestroDoc | null = null
      let salidaPost = ''
      if (info.salidaPost) {
        const previo = leerMaestro(proyecto)
        salidaPost = plan.salida
        await traerPortada(proyecto)
        // Cuando las fuentes son las copias `maestro-*` de la vez anterior, el origen real está en `previo.fuentes`:
        // tras un `final.py` hay que recopiar desde ahí —la copia quedó con los píxeles del video viejo—.
        const origenDe = new Map((previo?.fuentes ?? []).map((f) => [resolve(join(proyecto, f.maestro)), f.origen]))
        // Copiar un MP4 entero lleva su rato: se copia sin detener el servidor, de uno en uno como antes.
        const fuentesMaestro: MaestroDoc['fuentes'] = []
        for (const [idx, c] of clips.entries()) {
          const nomRel = join('revision', `maestro-${dos(idx + 1)}.mp4`)
          const destAbs = join(proyecto, nomRel)
          const ya = previo?.fuentes.find((f) => f.nombre === c.nombre)
          const origen = origenDe.get(resolve(c.ruta)) ?? c.ruta
          // `c.t` es de cuando llegó la petición: si antes corrió `final.py`, el MP4 ya es otro — se vuelve a mirar.
          const tAhora = statSync(origen, { throwIfNoEntry: false })?.mtimeMs ?? c.t
          // Se copia el video nuevo, nunca el que dejó el export de antes: pisaría el original con lo ya editado.
          // La copia limpia no se toca: el MP4 lleva los textos.
          const conocido =
            previo?.limpia ||
            (ya?.origenMtime && Math.abs(tAhora - ya.origenMtime) <= 25) ||
            (await esElExportado(previo, origen))
          if (resolve(origen) !== resolve(destAbs) && !(ya && conocido && existsSync(destAbs)))
            await copyFile(origen, destAbs)
          fuentesMaestro.push({ nombre: c.nombre, origen, maestro: nomRel, origenMtime: tAhora })
        }
        maestroDoc = {
          modo: 'post',
          salida: salidaPost,
          exportadoMtime: previo?.exportadoMtime,
          exportado: previo?.exportado,
          ...(previo?.limpia ? { limpia: true } : {}),
          fuentes: fuentesMaestro
        }
        guardar(join(revision, 'maestro.json'), JSON.stringify(maestroDoc, null, 2))
        const fuentesJson = join(revision, 'post-fuentes.json')
        guardar(
          fuentesJson,
          JSON.stringify(
            fuentesMaestro.map((f) => {
              const ruta = join(proyecto, f.maestro)
              return { id: f.nombre, ruta, archivos: archivosDelVideo(proyecto, ruta) }
            })
          )
        )
        extraArgs.push('--post', '--fuentes', fuentesJson, '--salida', salidaPost)
        if (previo?.limpia) extraArgs.push('--con-subtitulos')
      }

      // Si se canceló mientras se copiaban las fuentes, no se lanza.
      if (exportacion.cancelado) return acabar()
      anotar(
        `unir.py ${nombre} --estilo ${estilo} --formato ${formato}${extraArgs.length ? ' ' + extraArgs.join(' ') : ''}\n`
      )
      const proc = spawn(
        python,
        [...BANDERAS, unir, nombre, '--estilo', estilo, '--en', proyecto, '--formato', formato, ...extraArgs],
        // `HERMIT_RENDER=editor`: la puerta del guion no para el export, dice qué escenas no coinciden.
        {
          windowsHide: true,
          detached: APARTE,
          env: { ...process.env, HERMIT_RENDER: 'editor', HERMIT_EFECTOS: mascaras }
        }
      )
      seguir(exportacion, proc)
      if (necesitaRender) guardarEstado({ progreso: 66, ...etapaDe(dicho('exportar', 'rearmandoVideo')) })
      let bufOut = ''
      let motivo = ''
      proc.stdout?.on('data', (t) => {
        const s = String(t)
        anotar(s)
        bufOut += s
        const lines = bufOut.split(/\r?\n/)
        bufOut = lines.pop() ?? ''
        for (const ln of lines) {
          const falta = leerResta(ln)
          if (falta !== undefined) {
            restan = falta ?? undefined
            guardarEstado({})
            continue
          }
          const porque = leerMotivo(ln)
          if (porque) {
            motivo = porque
            continue
          }
          const distinta = leerEscenaDistinta(ln)
          if (distinta) {
            distintas.push(distinta)
            continue
          }
          const l = leerLineaUnir(ln)
          if (!l) continue
          if ('terminada' in l) etapas.push(l.terminada)
          else {
            ultimoPct = Math.max(ultimoPct, pctUnir(l.progreso))
            ultimaEtapa = etapaDe({ texto: l.etapa, ...dePython(l.etapa) })
          }
          guardarEstado({})
        }
      })
      proc.stderr?.on('data', anotar)
      proc.on('exit', (codigo) => {
        exportacion.hecho = codigo === 0
      })
      proc.on('close', async (codigo) => {
        if (exportacion.cerrado || (exportacion.cancelado && !exportacion.hecho)) return acabar()
        if (codigo === 0 && maestroDoc && salidaPost) {
          try {
            const { mtimeMs, size } = statSync(salidaPost)
            const anotado = (exportado?: MaestroDoc['exportado']) =>
              guardar(
                join(revision, 'maestro.json'),
                JSON.stringify({ ...maestroDoc, exportadoMtime: mtimeMs, exportado }, null, 2)
              )
            // La fecha, al momento: si Hermit se cierra mientras se lee el MP4, no pasa por uno nuevo.
            anotado()
            olvidarMedidas(proyecto)
            limpiarRestosPost(proyecto, maestroDoc)
            anotado({ bytes: size, sha256: await sha256De(salidaPost) })
          } catch {}
        }
        if (codigo === 0) escenas = distintas
        await acabar({
          estado: codigo === 0 ? 'listo' : 'error',
          codigo: codigo ?? -1,
          ...(codigo !== 0 && motivo ? { motivo, motivoDicho: dePython(motivo) } : {}),
          progreso: codigo === 0 ? 100 : ultimoPct,
          ...(codigo === 0 ? etapaDe(dicho('exportar', 'completado')) : ultimaEtapa)
        })
        if (codigo === 0) avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
      })
      proc.on('error', fallar)
    }

    const dibujar = (final: string) => {
      guardarEstado({ progreso: 1, ...etapaDe(dicho('exportar', 'renderizandoVideo')) })
      // `HERMIT_RENDER=editor`: el render lo pidió la persona desde el Editor, con sus cambios. Un `final.py` que solo
      // rehace un final ya hecho si se lo piden («El Diff», `--otra-vez`) lo toma como ese pedido
      // (`docs/agents/editor-clips.md`, «Exportar en modo post»).
      const p1 = spawn(python, ['-B', '-X', 'utf8', final], {
        cwd: proyecto,
        env: { ...process.env, HERMIT_SKILLS: SKILLS, HERMIT_RENDER: 'editor' },
        windowsHide: true,
        detached: APARTE
      })
      seguir(exportacion, p1)
      let buf1 = ''
      p1.stdout?.on('data', (t) => {
        const s = String(t)
        anotar(s)
        buf1 += s
        const lines = buf1.split(/\r?\n/)
        buf1 = lines.pop() ?? ''
        for (const ln of lines) {
          const pct = leerAvance(ln)
          if (pct !== undefined) {
            ultimoPct = Math.max(ultimoPct, Math.round((pct / 100) * 65))
            guardarEstado({})
          }
        }
      })
      p1.stderr?.on('data', anotar)
      p1.on('close', (codigo) => {
        if (exportacion.cerrado || exportacion.cancelado || codigo !== 0) return acabar({ codigo: codigo ?? -1 })
        ultimaEtapa = etapaDe(dicho('exportar', 'rearmandoVideo'))
        continuar().catch(fallar)
      })
      p1.on('error', fallar)
    }

    try {
      if (necesitaRender && final) dibujar(final)
      else {
        const primera = dicho('exportar', info.salidaPost ? 'preparandoExport' : 'analizandoClips')
        guardarEstado({ progreso: 2, ...etapaDe(primera) })
        await continuar()
      }
    } catch (err) {
      await fallar(err)
      throw err
    }
    return { ok: true }
  }

  return { lanzarRearme }
}
