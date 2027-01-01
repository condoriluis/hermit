import { markdown } from './markdown'
import { mensaje } from '../../shared/errores.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { enCurso, rotuloDe } from '../../shared/etapas'
import { textoParaVoz } from '../../shared/voz'
import type { AgentEvent, Avance, CarpetaDeVideo, FileDraft } from '../../shared/types'
import { api, bajarArchivo } from './api'
import { Picker } from './Composer'
import { Ampliada, imageUrl } from './Images'
import { useDeEventos, useEscritos } from './eventos'
import { useIdioma, useTextos } from './idioma'
import { buildTimeline } from './items'
import { DIBUJOS, enteros, leerJson, nombreDeTexto, VECINOS, type Vecinos } from './legible.ts'
import { Datos } from './DatosLegibles.tsx'
import { Recorte } from './Recorte'
import { textos } from './textos/index.ts'
import { mandar } from './mandar'
import { GenerarVoz } from './Voz' // voz de AI Studio
import './Etapas.css'
import { subirRuta, urlSesion } from './archivos'
import { escuchar } from './senales'

/** Cuánto tardó una etapa: «3 min», «1 h 20 min». */
const duracion = (s: number) =>
  s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`

/**
 * El avance de la sesión, leído de sus archivos al abrirla y cada vez que el servidor avisa de que cambió su carpeta
 * (el aviso `etapas`, que App reparte desde el WebSocket; sin hilo, al reconectar, es para todos). También al cambiar de
 * idioma: los nombres de las etapas llegan ya traducidos.
 */
export function useAvance(sessionId: string) {
  const [avance, setAvance] = useState<Avance | null>(null)
  const [error, setError] = useState('')
  const last = useRef('')
  const idioma = useIdioma()

  useEffect(() => {
    let alive = true
    // Solo cuenta la última lectura: dos avisos seguidos no pueden dejar la vieja encima de la nueva.
    let n = 0
    const read = () => {
      const esta = ++n
      api<Avance>(`/api/sessions/${sessionId}/etapas`)
        .then((a) => {
          if (!alive || esta !== n) return
          // Aunque llegue lo mismo de antes, el error se va: el servidor ya contesta.
          setError('')
          const text = JSON.stringify(a)
          if (text === last.current) return
          last.current = text
          setAvance(a)
        })
        .catch((e) => alive && esta === n && setError(e.message))
    }
    read()
    const dejar = escuchar('etapas', (id) => {
      if (!id || id === sessionId) read()
    })
    // Al volver a la app se relee: un archivo pudo cambiar mientras mirabas otra ventana y su aviso no llegó.
    const alVolver = () => !document.hidden && read()
    addEventListener('focus', alVolver)
    addEventListener('visibilitychange', alVolver)
    return () => {
      alive = false
      dejar()
      removeEventListener('focus', alVolver)
      removeEventListener('visibilitychange', alVolver)
    }
  }, [sessionId, idioma])

  useEffect(() => {
    last.current = ''
    setAvance(null)
  }, [sessionId])

  return { avance, error }
}

export type Pasos = ReturnType<typeof usePasos>

const SIN_ETAPAS: Avance['etapas'] = []

/**
 * Lo que se sabe de cada etapa: en cuál va y qué entregó ya el usuario. Es lo que enseña el estudio de video
 * (`Estudio.tsx`). Es el mismo objeto mientras nada de eso cambie: lo que el agente escribe en el chat no vuelve a dibujar
 * el estudio ni el Editor. Lo que escribe en un archivo va aparte (`useEscribiendo`).
 */
export function usePasos(sessionId: string, avance: Avance | null, working: boolean) {
  const etapas = avance?.etapas ?? SIN_ETAPAS
  // Una ruta por línea, y vacía la de quien no espera o no recibió nada: así solo cambia si cambia alguna.
  const entregado = useDeEventos(sessionId, (events) => etapas.map((_, i) => loEntregado(etapas, i, events)).join('\n'))
  return useMemo(() => {
    // En cuál va y cuáles se saltó: lo mismo que lee la barra lateral (`shared/etapas.ts`).
    const { current, saltada } = enCurso(etapas)
    const recibido = entregado.split('\n').map((ruta) => ruta || undefined)
    const espera = (i: number) => !!etapas[i].espera && !etapas[i].hecha && !recibido[i]
    const state = (i: number) =>
      etapas[i].hecha
        ? 'hecha'
        : saltada(i)
          ? 'saltada'
          : i === current
            ? espera(i)
              ? 'espera'
              : working
                ? 'en curso'
                : recibido[i]
                  ? 'recibido'
                  : 'en pausa'
            : 'pendiente'
    return { etapas, current, recibido, espera, state, saltada, working }
  }, [etapas, entregado, working])
}

/**
 * Lo que el usuario ya entregó a una etapa que lo esperaba: el último archivo con su extensión que mandó por el chat (o
 * por su zona) desde que acabó la etapa anterior. La etapa no está hecha hasta que el agente lo procesa, pero ya no espera
 * a nadie.
 */
function loEntregado(etapas: Avance['etapas'], i: number, events: AgentEvent[]): string {
  const e = etapas[i]
  if (!e.espera || e.hecha) return ''
  const ext = /\.\w+$/.exec(e.listo)?.[0]
  const since = etapas[i - 1]?.hechaEn ?? 0
  const file = new RegExp(
    `(?:[A-Za-z]:\\\\|(?<![\\w:/])/(?:Users|home|Volumes|media|mnt|tmp)/)[^"\\n]*?${ext ? ext.replace('.', '\\.') : '\\.\\w+'}(?=["\\s]|$)`,
    'i'
  )
  const sent = events.findLast(
    (ev): ev is Extract<AgentEvent, { t: 'user' }> => ev.t === 'user' && ev.at >= since && file.test(ev.text)
  )
  return sent?.text.match(file)?.[0] ?? ''
}

/** Un archivo que el agente aún escribe: lo que lleva y su ruta en la carpeta del video. */
type Borrador = { text: string; ruta: string }

/**
 * Lo que el agente está escribiendo (con `Write` o con un heredoc en la consola), por etapa: va a la que enseña ese
 * archivo, hasta que el archivo de verdad lo alcanza. Una ruta relativa es de la carpeta del video, o de la de su card si
 * empieza por el nombre de esa carpeta. Una herramienta que falló no deja nada.
 */
export function useEscribiendo(sessionId: string, etapas: Avance['etapas'], carpeta: string) {
  const escritos = useEscritos(sessionId)
  const herramienta = (d: FileDraft) => `tool:${d.id.split('#')[0]}`
  const fallidas = useDeEventos(sessionId, (events) =>
    escritos
      .map(herramienta)
      .filter((key) => buildTimeline(events).some((i) => i.kind === 'tool' && i.key === key && i.error))
      .join('\n')
  ).split('\n')
  const folder = carpeta.replaceAll('\\', '/').toLowerCase() + '/'
  const nombre = folder.split('/').at(-2) + '/'
  const writing = etapas.map(() => undefined as Borrador | undefined)
  for (const d of escritos) {
    const path = d.path.replaceAll('\\', '/')
    const relativa = !/^([a-z]:)?\/|^~/i.test(path)
    const ruta = relativa
      ? path.replace(/^\.\//, '').replace(new RegExp(`^${nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'), '')
      : path.toLowerCase().startsWith(folder) && path.slice(folder.length)
    if (!ruta || fallidas.includes(herramienta(d))) continue
    const i = etapas.findIndex((e) => e.muestra && globRegex(e.muestra).test(ruta))
    if (i < 0 || etapas[i].archivos.some((a) => a.ruta === ruta && a.t >= d.at)) continue
    writing[i] = { text: d.text, ruta }
  }
  return writing
}

/** Las carpetas de video como opciones de un `Picker`: el nombre y, si se sabe, el hilo que la tiene. */
function opcionesDeCarpetas(carpetas: CarpetaDeVideo[]) {
  const corto = (s: string) => (s.length > 40 ? `${s.slice(0, 39)}…` : s)
  return carpetas.map((c) => ({
    value: c.nombre,
    label: c.hilo && c.hilo !== c.nombre ? `${c.nombre} · ${corto(c.hilo)}` : c.nombre
  }))
}

/**
 * La carpeta de donde se lee el avance, y cambiarla por otra de la card: la de un video que este hilo siguió, o una que
 * se adivinó mal. Solo cambia lo que enseña el estudio; si el agente debe trabajar en otra, se le dice en el
 * chat. `carpeta` es la del avance: cuando cambia, se vuelve a pedir.
 */
export function CarpetaDelHilo({ sessionId, carpeta }: { sessionId: string; carpeta: string }) {
  const t = useTextos('estudio')
  const [datos, setDatos] = useState<{ actual: string; carpetas: CarpetaDeVideo[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let vivo = true
    api<{ actual: string; carpetas: CarpetaDeVideo[] }>(`/api/sessions/${sessionId}/carpeta`).then(
      (d) => vivo && setDatos(d),
      (e) => vivo && setError(e.message)
    )
    return () => {
      vivo = false
    }
  }, [sessionId, carpeta])
  // El avance se vuelve a leer solo: el servidor avisa cuando cambia la carpeta.
  const cambiar = (nueva: string) => {
    setError('')
    api(`/api/sessions/${sessionId}/carpeta`, { carpeta: nueva }).catch((e) => setError(e.message))
  }
  if (!datos) return null
  return (
    <div className="etapas-carpeta">
      <span className="muted small">{t.carpeta}</span>
      <Picker
        label={
          <span className="carpeta-nombre" title={datos.actual || t.carpetaDeLaCard}>
            {datos.actual || t.carpetaDeLaCard}
          </span>
        }
        value={datos.actual}
        groups={[{ label: t.otraCarpeta, options: opcionesDeCarpetas(datos.carpetas) }]}
        onChange={cambiar}
      />
      {error && <span className="bad small">{error}</span>}
    </div>
  )
}

/** Lo que se ve de una etapa: su estado, lo que espera o recibió del usuario y lo que dejó. */
export function EtapaCuerpo({
  sessionId,
  p,
  i,
  writing
}: {
  sessionId: string
  p: Pasos
  i: number
  /** Lo que el agente está escribiendo en ella (`useEscribiendo`). */
  writing?: Borrador
}) {
  const t = useTextos('estudio')
  const etapa = p.etapas[i]
  return (
    <>
      <div className="etapa-titulo">
        <span>{rotuloDe(etapa)}</span>
        <span className={`muted small ${p.state(i) === 'en curso' ? 'etapa-viva' : etapa.hecha ? 'etapa-hecha' : ''}`}>
          {t.deCuantas(i + 1, p.etapas.length)} · {t.estados[p.state(i)]}
          {etapa.hecha && etapa.dura !== undefined && ` · ${duracion(etapa.dura)}`}
        </span>
      </div>
      <EtapaEspera sessionId={sessionId} p={p} i={i} />
      <Muestra sessionId={sessionId} etapa={etapa} etapas={p.etapas} writing={writing} />
      {!etapa.archivos.length && !etapa.espera && writing === undefined && (
        <div className="muted small">{etapa.hecha ? t.hecha : t.nadaQueVer}</div>
      )}
    </>
  )
}

/** Lo que la etapa espera del usuario, con dónde dárselo, o lo que ya le dio. Nada si no espera nada. */
function EtapaEspera({ sessionId, p, i }: { sessionId: string; p: Pasos; i: number }) {
  if (p.recibido[i]) return <Recibido path={p.recibido[i]} working={p.working} />
  return p.espera(i) ? <Entrega key={`${sessionId}-${i}`} sessionId={sessionId} etapa={p.etapas[i]} /> : null
}

/** La confirmación de lo que el usuario ya entregó, con el archivo para oírlo o verlo, mientras el agente lo procesa. */
function Recibido({ path, working }: { path: string; working: boolean }) {
  const t = useTextos('estudio')
  const name = (path.split(/[\\/]/).pop() ?? path).replace(/^\d{10,}-/, '')
  const src = imageUrl(path)
  return (
    <div className="etapa-recibido etapa-nuevo">
      <div className="recibido-cabeza">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
        <span>{t.recibido}</span>
      </div>
      <span className="recibido-nombre">{name}</span>
      {kind(name) === 'audio' && <audio src={src} controls preload="metadata" />}
      {kind(name) === 'video' && <video src={src} controls preload="metadata" />}
      {kind(name) === 'imagen' && <img src={src} alt={name} />}
      <span className="muted small">{working ? t.yaTrabajaConEl : t.loUsara}</span>
    </div>
  )
}

/**
 * Lo que una etapa espera del usuario, con un sitio donde dárselo: soltar el archivo o elegirlo. Se ve antes de mandarse
 * y solo sale con «Confirmar», como un mensaje del chat con su ruta: el agente ya sabe qué hacer con él. Si espera tu
 * voz, también se puede pedir que el agente la genere en AI Studio (`GenerarVoz`).
 */
function Entrega({ sessionId, etapa }: { sessionId: string; etapa: Avance['etapas'][number] }) {
  const t = useTextos('estudio')
  const base = useTextos('base')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [generada, setGenerada] = useState(false)
  /** Lo que se eligió no es lo que pide la etapa. */
  const [noVale, setNoVale] = useState(false)
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  // La extensión que pide la etapa (`.wav`), si su glob la dice sin ambigüedad. Un WAV es la voz: vale cualquier audio,
  // como lo grabe el celular, y el servidor lo convierte.
  const ext = /\.\w+$/.exec(etapa.listo)?.[0].toLowerCase()
  const voz = ext === '.wav'

  useEffect(() => () => URL.revokeObjectURL(preview), [preview])

  function take(f?: File) {
    if (!f) return
    setError('')
    const mal = voz ? !AUDIO.test(f.name) : !!ext && !f.name.toLowerCase().endsWith(ext)
    setNoVale(mal)
    if (mal) return
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function confirm() {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      // Sin ruta no se manda nada: el agente recibiría "undefined" como archivo.
      const path = await subirRuta(file, file.name, { wav: voz })
      await mandar(sessionId, { text: `Aquí está lo de «${etapa.nombre}»: "${path}"`, steer: true }, 'fuera')
      setSent(true)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setBusy(false)
    }
  }

  if (sent) return <div className="etapa-espera">{t.enviado(file?.name ?? '')}</div>
  if (generada) return <div className="etapa-espera">{t.vozPedida}</div>
  return (
    <div className="etapa-espera">
      {etapa.espera}
      {file ? (
        <div className="entrega-lista">
          <span className="entrega-nombre">{file.name}</span>
          {kind(file.name) === 'audio' && <audio src={preview} controls preload="metadata" />}
          <div className="entrega-botones">
            <button className="ghost small" disabled={busy} onClick={() => (setFile(null), setPreview(''))}>
              {base.cancelar}
            </button>
            <button className="primary small" disabled={busy} onClick={confirm}>
              {busy ? t.subiendo : t.confirmar}
            </button>
          </div>
        </div>
      ) : (
        <button
          className={`entrega-zona ${over ? 'encima' : ''}`}
          onClick={() => picker.current?.click()}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            take(e.dataTransfer.files[0])
          }}
        >
          {t.suelta}
        </button>
      )}
      {voz && !file && (
        <GenerarVoz
          hilo={sessionId}
          onGenerar={async (text) => {
            try {
              await mandar(sessionId, { text, steer: true, permitirEspera: true }, 'fuera')
              setGenerada(true)
            } catch (e) {
              setError(mensaje(e))
            }
          }}
        />
      )}
      <input
        ref={picker}
        type="file"
        accept={voz ? 'audio/*,.m4a,.opus' : ext}
        hidden
        onChange={(e) => {
          take(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {(noVale || error) && (
        <div className="bad small">{!noVale ? error : voz ? t.haceFaltaAudio : t.haceFalta(ext ?? '')}</div>
      )}
    </div>
  )
}

/** Un glob de `cards.json` (`*`, `**`, `?`, `{a,b}`) como expresión regular, para saber qué etapa enseña un archivo. */
function globRegex(glob: string): RegExp {
  const map: Record<string, string> = { '*': '[^/]*', '?': '[^/]', '{': '(?:', '}': ')', ',': '|' }
  const body = glob
    .split(/(\*\*\/|\*\*|[*?{},])/)
    .map((part) =>
      part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : (map[part] ?? part.replace(/[.+^$()|[\]\\]/g, '\\$&'))
    )
    .join('')
  return new RegExp(`^${body}$`, 'i')
}

/** Lo que ya se escribió para leerse. Lo demás son datos (`legible.ts`) o código, que nunca se enseñan tal cual. */
const ES_PROSA = /\.(md|markdown|txt|srt|vtt)$/i
const ES_JSON = /\.json$/i

type Archivo = Avance['etapas'][number]['archivos'][number]

/**
 * Los textos de una etapa. El prompt de la imagen va bajo ella, y de un archivo de datos con su gemelo en `.md`
 * (`momentos.md`, que sus scripts sacan de `momentos.json` para el agente) basta uno.
 */
const GEMELOS = /(^|\/)(momentos|montaje|plan|citas)\.md$/i
const textosDe = (archivos: Archivo[]) =>
  archivos.filter(
    ({ ruta }) =>
      kind(ruta) === 'texto' &&
      !ruta.endsWith('imagen-prompt.md') &&
      !(GEMELOS.test(ruta) && archivos.some((a) => a.ruta === ruta.replace(/md$/i, 'json')))
  )

/** Cómo se llama cada texto en su pestaña, sin repetir nombre. */
function nombresDeTextos(archivos: Archivo[]): string[] {
  const t = textos('legible')
  const nombres = archivos.map((a, n) => nombreDeTexto(a.ruta) ?? t.texto(n + 1))
  return nombres.map((x, n) =>
    nombres.indexOf(x) === n ? x : `${x} ${nombres.slice(0, n + 1).filter((y) => y === x).length}`
  )
}

const SIN_VECINOS: Vecinos = {}

/**
 * Los archivos que dicen cómo se llama cada id y de dónde sale cada hecho (`VECINOS`), de esta etapa o de otra. `null`
 * mientras se leen por primera vez: así las escenas no salen primero sin sus nombres.
 */
function useVecinos(sessionId: string, etapas: Avance['etapas'], ruta: string): Vecinos | null {
  const rutas = new Map<string, string>()
  if (ES_JSON.test(ruta))
    for (const a of etapas.flatMap((e) => e.archivos)) {
      const base = a.ruta.split('/').pop() ?? ''
      if (a.ruta !== ruta && VECINOS.includes(base))
        rutas.set(base, urlSesion(sessionId, a.ruta, { t: Math.round(a.t) }))
    }
  const clave = JSON.stringify([...rutas])
  const [leidos, setLeidos] = useState<{ clave: string; datos: Vecinos } | null>(null)
  useEffect(() => {
    const pedidos = JSON.parse(clave) as [string, string][]
    if (!pedidos.length) return
    let vivo = true
    Promise.all(
      pedidos.map(([base, url]) =>
        leerTexto(url).then(
          (texto) => [base, ES_JSON.test(base) ? leerJson(texto) : texto] as const,
          // Sin él se lee igual, con menos nombres.
          () => [base, undefined] as const
        )
      )
    ).then((datos) => vivo && setLeidos({ clave, datos: Object.fromEntries(datos) }))
    return () => {
      vivo = false
    }
  }, [clave])
  return rutas.size ? (leidos?.datos ?? null) : SIN_VECINOS
}

/** Los dibujos que ya hay en el video, con su hora: los de sus escenas salen en cuanto están y cambian si se rehacen. */
function useDibujados(etapas: Avance['etapas']): Record<string, number> {
  const hay = etapas.flatMap((e) => e.archivos).filter((a) => a.ruta.startsWith(DIBUJOS))
  const clave = JSON.stringify(Object.fromEntries(hay.map((a) => [a.ruta, Math.round(a.t)])))
  return useMemo(() => JSON.parse(clave), [clave])
}

/** Los audios que se aceptan como voz: los de un celular o una grabadora. */
const AUDIO = /\.(wav|m4a|mp3|aac|ogg|oga|opus|flac|wma|amr|3gp)$/i

const kind = (ruta: string) => {
  const ext = ruta.slice(ruta.lastIndexOf('.')).toLowerCase()
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) return 'imagen'
  if (['.mp4', '.webm'].includes(ext)) return 'video'
  if (AUDIO.test(ext)) return 'audio'
  if (ext === '.html') return 'html'
  // Los binarios que no se leen (un `.pptx`, un `.pdf`): no son texto ni imagen; la etapa los enseña por su vista previa.
  if (['.pptx', '.pdf', '.docx', '.xlsx', '.zip'].includes(ext)) return 'otro'
  return 'texto'
}

/**
 * El texto de un archivo. Lanza si el servidor contesta un error o una página en HTML: para una ruta que no conoce, Vite
 * manda la de la app con 200, y ninguna de las dos es el archivo.
 */
async function leerTexto(url: string): Promise<string> {
  const archivo = await bajarArchivo(url, 'blob')
  // texto-fijo: no se enseña; quien lo lee solo sabe que falló
  if (archivo.type.startsWith('text/html')) throw new Error('El servidor contestó una página, no el archivo')
  return archivo.text()
}

/** Lo que dejó una etapa, según el tipo de archivo. Lo nuevo entra con un fundido. `writing` es el texto que se está escribiendo. */
function Muestra({
  sessionId,
  etapa,
  etapas,
  writing
}: {
  sessionId: string
  etapa: Avance['etapas'][number]
  etapas: Avance['etapas']
  writing?: Borrador
}) {
  const t = useTextos('estudio')
  const { archivos, copiar } = etapa
  const nombre = (n: number, de: number) => (de > 1 ? `${rotuloDe(etapa)} ${n + 1}` : rotuloDe(etapa))
  const src = (a: { ruta: string; t: number }) => urlSesion(sessionId, a.ruta, { t: Math.round(a.t) })
  const images = archivos.filter((a) => kind(a.ruta) === 'imagen')
  const videos = archivos.filter((a) => kind(a.ruta) === 'video')
  const audios = archivos.filter((a) => kind(a.ruta) === 'audio')
  const html = archivos.filter((a) => kind(a.ruta) === 'html').at(-1)
  // El prompt de la imagen (imagen-prompt.md) se muestra como badge debajo de la imagen, no como texto normal.
  const imagenPrompt = archivos.find((a) => a.ruta.endsWith('imagen-prompt.md'))
  const promptUrl = imagenPrompt && src(imagenPrompt)
  const [promptTexto, setPromptTexto] = useState('')
  // Se lee una vez por versión: la URL lleva la fecha del archivo, así que solo cambia si lo rehacen.
  useEffect(() => {
    if (!promptUrl) return void setPromptTexto('')
    let alive = true
    leerTexto(promptUrl).then(
      (prompt) => alive && setPromptTexto(prompt.trim()),
      () => alive && setPromptTexto('')
    )
    return () => {
      alive = false
    }
  }, [promptUrl])
  const [elegido, setElegido] = useState('')
  const [grande, setGrande] = useState('')
  // Por defecto, el que da la etapa por hecha; y antes el que ya es prosa (.md) que el de datos.
  const leibles = textosDe(archivos)
  const listos = etapa.listo ? leibles.filter((a) => globRegex(etapa.listo).test(a.ruta)) : []
  const deFabrica = listos.length ? listos : leibles
  const text =
    leibles.find((a) => a.ruta === elegido) ?? deFabrica.filter((a) => !ES_JSON.test(a.ruta)).at(-1) ?? deFabrica.at(-1)
  const dibujados = useDibujados(etapas)
  const vecinos = useVecinos(sessionId, etapas, writing?.ruta ?? text?.ruta ?? '')
  // Lo último que se vio escribir sigue en su sitio mientras se lee el archivo de verdad: la pantalla no parpadea.
  const escrito = useRef<Borrador | undefined>(undefined)
  if (writing) escrito.current = writing
  return (
    <>
      {writing !== undefined ? (
        <Escribiendo dibujados={dibujados} borrador={writing} sessionId={sessionId} vecinos={vecinos} />
      ) : (
        text && (
          <>
            {leibles.length > 1 && (
              <div className="etapa-textos" role="group" aria-label={t.queTexto}>
                {nombresDeTextos(leibles).map((nombre, n) => {
                  const { ruta } = leibles[n]
                  return (
                    <button
                      key={ruta}
                      className={text.ruta === ruta ? 'on' : ''}
                      aria-pressed={text.ruta === ruta}
                      onClick={() => setElegido(ruta)}
                    >
                      {nombre}
                    </button>
                  )
                })}
              </div>
            )}
            <Texto
              dibujados={dibujados}
              key={text.ruta}
              url={src(text)}
              ruta={text.ruta}
              sessionId={sessionId}
              vecinos={vecinos}
              inicial={escrito.current?.ruta === text.ruta ? escrito.current.text : ''}
              copiar={copiar}
            />
          </>
        )
      )}
      {html && (
        <div className="etapa-html">
          <div className="etapa-html-barra">
            <span className="etapa-html-titulo">{t.vistaPrevia}</span>
          </div>
          {/* Lo hizo un agente: sin scripts ni el origen de Hermit (como su CSP, `cspAjena`); sus enlaces abren otra pestaña. */}
          <iframe
            className="etapa-html-iframe"
            src={src(html)}
            title={t.vistaPrevia}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
          />
        </div>
      )}
      {videos.length > 0 && (
        <div className={`etapa-rejilla c${Math.min(videos.length, 3)}`}>
          {videos.map((v, n) => (
            <video
              key={v.ruta}
              className="etapa-nuevo"
              src={src(v)}
              controls
              preload="metadata"
              title={nombre(n, videos.length)}
            />
          ))}
        </div>
      )}
      {audios.map((a, n) => (
        <audio
          key={a.ruta}
          className="etapa-nuevo"
          src={src(a)}
          controls
          preload="metadata"
          title={nombre(n, audios.length)}
        />
      ))}
      {images.length > 0 && (
        <div className={`etapa-rejilla c${images.length <= 2 ? 1 : images.length <= 10 ? 2 : 3}`}>
          {images.map((i, n) => (
            // En rejilla va la miniatura: decenas de capturas enteras traban el estudio. El clic la abre en la app.
            <button
              key={i.ruta}
              className="etapa-img"
              onClick={() => setGrande(i.ruta)}
              title={nombre(n, images.length)}
            >
              <Recorte
                className="etapa-nuevo"
                src={images.length > 2 ? `${src(i)}&mini${i.ruta.startsWith(DIBUJOS) ? '=entera' : ''}` : src(i)}
                alt={nombre(n, images.length)}
                loading="lazy"
                decoding="async"
              />
            </button>
          ))}
        </div>
      )}
      {promptTexto && (
        <div className="etapa-prompt-imagen">
          <span className="etapa-prompt-rotulo">{t.promptDeImagen}</span>
          <span className="etapa-prompt-texto">{promptTexto}</span>
        </div>
      )}
      {grande && (
        <Ampliada onCerrar={() => setGrande('')}>
          <Recorte
            src={src({ ruta: grande, t: archivos.find((a) => a.ruta === grande)?.t ?? 0 })}
            alt={nombre(
              images.findIndex((i) => i.ruta === grande),
              images.length
            )}
            onClick={(e) => e.stopPropagation()}
          />
        </Ampliada>
      )}
    </>
  )
}

/**
 * Un texto de la etapa. Si se lee en voz alta (`copiar`), «Copiar» nace arriba a la derecha, acompaña la lectura
 * mientras bajas y copia el texto entero. No se parte en el primer `##`: en El Diff, antes va la intro, que también se lee.
 */
function Texto({
  url,
  ruta,
  sessionId,
  vecinos,
  dibujados,
  inicial,
  copiar
}: {
  url: string
  ruta: string
  sessionId: string
  vecinos: Vecinos | null
  dibujados: Record<string, number>
  /** Lo que se vio escribir, hasta que llega el archivo. */
  inicial: string
  copiar?: boolean
}) {
  const t = useTextos('estudio')
  const base = useTextos('base')
  const [text, setText] = useState(inicial)
  const [fallo, setFallo] = useState(false)
  const [copied, setCopied] = useState(false)
  const body = useMemo(() => (ES_PROSA.test(ruta) ? markdown(text) : ''), [text, ruta])
  useEffect(() => {
    let alive = true
    leerTexto(url).then(
      (text) => alive && (setText(text), setFallo(false)),
      () => alive && setFallo(true)
    )
    return () => {
      alive = false
    }
  }, [url])
  function copy() {
    navigator.clipboard.writeText(textoParaVoz(text)).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }
  if (fallo) return <div className="bad small">{t.textoIlegible}</div>
  // Los datos se cuentan (`legible.ts`) y el código no se enseña: quien lo mira no programa.
  if (!ES_PROSA.test(ruta)) return text && vecinos && <Datos {...{ text, ruta, sessionId, vecinos, dibujados }} />
  if (!copiar || !text) return <div className="md etapa-texto" dangerouslySetInnerHTML={{ __html: body }} />
  return (
    <div className="etapa-lectura">
      <button className={`etapa-copiar ${copied ? 'copiado' : ''}`} type="button" title={t.copiarGuion} onClick={copy}>
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {copied ? (
            <path d="M20 6 9 17l-5-5" />
          ) : (
            <>
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M5 15V5a2 2 0 0 1 2-2h10" />
            </>
          )}
        </svg>
        {copied ? t.copiado : base.copiar}
      </button>
      <div className="md etapa-texto" dangerouslySetInnerHTML={{ __html: body }} />
    </div>
  )
}

/** Un texto que crece mientras el agente lo escribe. Si lo estabas siguiendo, la fase del estudio baja con él. */
function Escribiendo({
  borrador: { text, ruta },
  sessionId,
  vecinos,
  dibujados
}: {
  borrador: Borrador
  sessionId: string
  vecinos: Vecinos | null
  dibujados: Record<string, number>
}) {
  const prosa = ES_PROSA.test(ruta)
  // De un archivo de datos solo cuenta lo que ya está entero: la pantalla cambia cuando se completa otra escena.
  const visto = useMemo(() => (prosa ? text : ES_JSON.test(ruta) ? enteros(text) : ''), [text, ruta, prosa])
  const html = useMemo(() => (prosa ? markdown(visto) : ''), [visto, prosa])
  const cursor = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = cursor.current
    const box = el?.closest('.estudio-fase')
    if (!el || !box) return
    const below = el.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
    if (below > 0 && below < 240) box.scrollTop += below + 24
  }, [visto])
  return (
    <div>
      {prosa ? (
        <div className="md etapa-texto" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <Datos
          text={visto}
          ruta={ruta}
          sessionId={sessionId}
          vecinos={vecinos ?? SIN_VECINOS}
          dibujados={dibujados}
          escribiendo
        />
      )}
      <span ref={cursor} className="etapa-cursor" />
    </div>
  )
}
