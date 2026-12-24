import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { mmss } from '../../shared/formato'
import { NOMBRES_EFECTO, TIPOS_EFECTO, type TipoEfecto } from '../../shared/efectos'
import type { ImagenEnviada, MedioImportado, PlantillaTexto } from '../../shared/recortes'
import { TRANSICIONES_MENU } from '../../shared/recortes'
import { deTipo, type ImagenHecha, type PiezasDeTodos } from '../../shared/types'
import { api } from './api'
import { sinTildes } from './AppBase'
import { type Donde, params, urlPieza } from './archivos'
import { pideImagenes } from './biblioteca-imagenes'
import { Confirm } from './Confirm'
import { MuestraEfecto } from './EfectosEncima'
import { Icono, type NombreIcono } from './Iconos'
import { BuscaMusica, ListaMusica, useFiltradas, usePistasMusica } from './ListaMusica'
import './PanelMedios.css'

/**
 * El panel Medios del Editor, a la izquierda del monitor (`MonitorRecortes`): lo que se puede poner en la línea de
 * tiempo, por pestañas, como en un editor de video. Cada elemento tiene su nombre, su duración y su escucha (una a la
 * vez); «+» lo pone en el cabezal, y también se arrastra a la línea (`MIME_MEDIO`), que marca dónde caerá.
 *
 * - Proyecto: los audios de la carpeta del proyecto e «Importar» (de la computadora, cuerpo crudo): un audio queda en la
 *   lista; un video o una foto entra en la pista principal, en el cabezal (Spec 15.I).
 * - Imágenes: las de «Mis imágenes» (`GET /api/piezas`, como `ElegirImagen.tsx`); se copian al proyecto al añadirlas.
 *   Una imagen, de aquí o de Proyecto, también va encima del video con «Poner encima» o soltándola en su fila (15.J2).
 * - Música: la biblioteca de `data/musica` (`ListaMusica.tsx`, la misma de Opciones → Música).
 * - Sonidos: los de las skills, de solo lectura (`server/biblioteca-medios.ts`).
 * - Texto: las plantillas de texto y «Subtítulos automáticos».
 * - Transiciones: las de `unir.py`, a la unión elegida o a todas.
 * - Efectos: los que van encima de todo el video (15.K2).
 *
 * La música y los sonidos se copian al proyecto al añadirlos (el Editor llama a `POST /api/recortes/medio`). Se pliega
 * con un clic y se ensancha arrastrando su borde; el ancho, si está abierto y la pestaña se recuerdan.
 */

/** El tipo de lo que se arrastra del panel a la línea de tiempo (`dataTransfer`). */
export const MIME_MEDIO = 'application/x-hermit-medio'
/** La marca de lo que también puede ir encima del video: una imagen. */
export const MIME_ENCIMA = `${MIME_MEDIO}-encima`

/** Un audio para la línea: del proyecto (ya tiene `src`) o de una biblioteca (se copia al añadirlo). */
export type MedioAudio =
  | { tipo: 'audio'; origen: 'proyecto'; nombre: string; src: string; duracion: number }
  | { tipo: 'audio'; origen: 'musica' | 'sonido'; id: string; nombre: string; duracion: number }

/** Una imagen de «Mis imágenes»: `ruta` es la de la galería (el servidor la copia al proyecto al añadirla). */
export type MedioImagen = { tipo: 'imagen'; ruta: string; nombre: string }
/** Un video o una foto que el proyecto ya tiene (`fuentes`): `src` es relativo al proyecto. */
export type MedioFuente = { tipo: 'fuente'; medio: 'video' | 'imagen'; src: string; nombre: string; duracion: number }
/** Lo que la pestaña Proyecto lista de la pista principal, con la URL de su miniatura. */
export type FuenteListada = Omit<MedioFuente, 'tipo'> & { url: string }

/** Lo que se suelta en la línea de tiempo. */
export type Medio =
  | MedioAudio
  | MedioImagen
  | MedioFuente
  | { tipo: 'texto'; plantilla: PlantillaTexto }
  | { tipo: 'transicion'; valor: string }
  | { tipo: 'efecto'; efecto: TipoEfecto }

/** Una imagen: lo que puede ir encima del video. */
export type MedioEncima = MedioImagen | (MedioFuente & { medio: 'imagen' })
export const vaEncima = (m: Medio): m is MedioEncima =>
  m.tipo === 'imagen' || (m.tipo === 'fuente' && m.medio === 'imagen')

/** Empieza a arrastrar `m`: sus datos, y su tipo aparte (`MIME_MEDIO-<tipo>`) para que la línea lo sepa antes de soltar. */
function arrastrar(e: React.DragEvent, m: Medio) {
  e.dataTransfer.setData(MIME_MEDIO, JSON.stringify(m))
  e.dataTransfer.setData(`${MIME_MEDIO}-${m.tipo}`, '1')
  if (vaEncima(m)) e.dataTransfer.setData(MIME_ENCIMA, '1')
  e.dataTransfer.effectAllowed = 'copy'
}

/** Lee un `Medio` de un `dataTransfer` (lo que soltó el panel), o `undefined` si es otra cosa. */
export function medioDe(datos: string): Medio | undefined {
  try {
    const m = JSON.parse(datos) as Medio
    return m && ['audio', 'imagen', 'fuente', 'texto', 'transicion', 'efecto'].includes(m.tipo) ? m : undefined
  } catch {
    return undefined
  }
}

export const PLANTILLAS_TEXTO: [PlantillaTexto, string][] = [
  ['titulo', 'Título'],
  ['etiqueta', 'Etiqueta'],
  ['pill', 'Píldora'],
  ['minimal', 'Mínimo']
]

type Pestana = 'proyecto' | 'imagenes' | 'musica' | 'sonidos' | 'texto' | 'transiciones' | 'efectos'
const PESTANAS: { id: Pestana; texto: string; icono: NombreIcono }[] = [
  { id: 'proyecto', texto: 'Proyecto', icono: 'carpeta' },
  { id: 'imagenes', texto: 'Imágenes', icono: 'imagen' },
  { id: 'musica', texto: 'Música', icono: 'musica' },
  { id: 'sonidos', texto: 'Sonidos', icono: 'sonido' },
  { id: 'texto', texto: 'Texto', icono: 'texto' },
  { id: 'transiciones', texto: 'Transiciones', icono: 'transicion' },
  { id: 'efectos', texto: 'Efectos', icono: 'destello' }
]

/** Lo que el panel recuerda en esta computadora. */
type Recuerdo = { abierto: boolean; ancho: number; pestana: Pestana }
const CLAVE = 'hermit-panel-medios'
const ANCHO = { min: 220, defecto: 260, max: 460 }
/** Por debajo de este ancho de ventana el panel empieza plegado: el monitor y la línea de tiempo mandan. */
const VENTANA_ESTRECHA = 1180

function leerRecuerdo(): Recuerdo {
  const base: Recuerdo = {
    abierto: typeof window === 'undefined' || window.innerWidth >= VENTANA_ESTRECHA,
    ancho: ANCHO.defecto,
    pestana: 'musica'
  }
  try {
    const r = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Partial<Recuerdo> | null
    if (!r || typeof r !== 'object') return base
    return {
      // En una ventana estrecha empieza plegado aunque la última vez quedara abierto.
      abierto: typeof r.abierto === 'boolean' ? r.abierto && base.abierto : base.abierto,
      ancho: typeof r.ancho === 'number' ? Math.min(ANCHO.max, Math.max(ANCHO.min, r.ancho)) : base.ancho,
      pestana: PESTANAS.some((p) => p.id === r.pestana) ? (r.pestana as Pestana) : base.pestana
    }
  } catch {
    return base
  }
}

type AudioDelProyecto = { nombre: string; src: string; duracion: number }

/** El tope de lo importado: el mismo de la biblioteca de música (`subirPista`). */
const MAX_IMPORTAR = 100_000_000
/** Lo que se importa de la computadora: videos y fotos para la pista principal, audios para las pistas de audio. */
export const ACEPTA_IMPORTAR =
  '.mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.aac,.ogg,.flac,video/*,image/*,audio/*'

/** Sube un archivo de la computadora al proyecto (`POST /api/recortes/importar`, cuerpo crudo) y dice qué quedó. */
export async function importarArchivo(donde: Donde, archivo: File): Promise<MedioImportado> {
  if (archivo.size > MAX_IMPORTAR) throw new Error(`«${archivo.name}» pesa más de 100 MB.`)
  const q = params({ ...donde, nombre: archivo.name || 'archivo' })
  const res = await fetch(`/api/recortes/importar?${q}`, { method: 'POST', body: archivo })
  const r = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(r.error ?? `El servidor respondió ${res.status}`)
  return r as MedioImportado
}
type SonidoCatalogo = { id: string; nombre: string; grupo: string; segundos: number }

export function PanelMedios(props: {
  donde: Donde
  /** La dirección de un archivo del proyecto, por su ruta dentro de él. */
  urlDe(src: string): string
  /** Añade un audio en el cabezal. */
  onAudio(m: MedioAudio): void
  /** Añade un texto con esa plantilla en el cabezal. */
  onTexto(p: PlantillaTexto): void
  onSubtitulosAuto(): void
  generandoSubs: boolean
  /** Pone la transición en la unión elegida, o en todas. */
  onTransicion(valor: string, todas: boolean): void
  /** Hay una unión elegida en la línea (`⋮`). */
  unionElegida: boolean
  /** Pone un efecto encima del video, en el cabezal. */
  onEfecto(tipo: TipoEfecto): void
  /** Añade una imagen de «Mis imágenes» en el cabezal. */
  onImagen(m: MedioImagen): void
  /** Pone una imagen encima del video, en el cabezal. */
  onEncima(m: MedioEncima): void
  /** Elige una imagen de la computadora y la pone encima del video. */
  onImportarEncima(): void
  importando: boolean
  /** Un video o una foto que se importó de la computadora: va a la pista principal, en el cabezal. */
  onImportado(m: MedioImportado): void
  /** Abre el panel en Proyecto (el proyecto vacío: de ahí se importa). */
  abrirProyecto?: boolean
  /** Los videos y fotos del proyecto (`fuentes`), para volver a ponerlos: aunque se borre su clip, siguen aquí. */
  fuentes?: FuenteListada[]
  /** Pone otra vez uno de esos en el cabezal. */
  onFuente?(m: MedioFuente): void
}) {
  // «Abrir en el Editor» de «Usar en video»: el panel se abre en Imágenes, donde quedó la imagen.
  const [enImagenes] = useState(() => pideImagenes())
  const [rec, setRec] = useState<Recuerdo>(() => ({
    ...leerRecuerdo(),
    ...(enImagenes ? { abierto: true, pestana: 'imagenes' } : {})
  }))
  // La dirección lo pide una vez: al volver a esta vista, el panel sigue como se dejó.
  useEffect(() => {
    if (enImagenes) history.replaceState(history.state, '', location.hash.replace(/\/+imagenes$/, ''))
  }, [enImagenes])
  useEffect(() => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(rec))
    } catch {}
  }, [rec])
  useEffect(() => {
    if (props.abrirProyecto && !enImagenes) setRec((r) => ({ ...r, pestana: 'proyecto', abierto: true }))
  }, [props.abrirProyecto, enImagenes])
  const elegir = (pestana: Pestana) => setRec((r) => ({ ...r, pestana, abierto: true }))

  // La escucha: una sola a la vez; parar al cambiar de pestaña o al plegar.
  const oido = useRef<HTMLAudioElement | null>(null)
  const [sonando, setSonando] = useState<string | null>(null)
  const parar = useCallback(() => {
    oido.current?.pause()
    setSonando(null)
  }, [])
  const escuchar = useCallback(
    (clave: string, url: string) => {
      if (sonando === clave) return parar()
      if (!oido.current) oido.current = new Audio()
      const a = oido.current
      a.onended = () => setSonando(null)
      a.src = url
      void a.play().catch(() => setSonando(null))
      setSonando(clave)
    },
    [sonando, parar]
  )
  useEffect(() => parar, [parar])
  useEffect(() => {
    if (!rec.abierto) parar()
  }, [rec.abierto, parar])

  // El borde que se arrastra para ensanchar.
  function redimensionar(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX
    const a0 = rec.ancho
    const mover = (ev: PointerEvent) =>
      setRec((r) => ({ ...r, ancho: Math.round(Math.min(ANCHO.max, Math.max(ANCHO.min, a0 + ev.clientX - x0))) }))
    const fin = () => {
      el.removeEventListener('pointermove', mover)
      el.removeEventListener('pointerup', fin)
      el.removeEventListener('pointercancel', fin)
    }
    el.addEventListener('pointermove', mover)
    el.addEventListener('pointerup', fin)
    el.addEventListener('pointercancel', fin)
  }

  const fila = { sonando, escuchar }
  return (
    <aside
      className={`medios${rec.abierto ? '' : ' plegado'}`}
      style={{ '--medios-ancho': `${rec.ancho}px` } as React.CSSProperties}
      aria-label="Medios"
    >
      <nav className="medios-pestanas" aria-label="Pestañas de medios">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={rec.pestana === p.id && rec.abierto ? 'activa' : ''}
            aria-pressed={rec.pestana === p.id && rec.abierto}
            onClick={() => {
              parar()
              if (rec.abierto && rec.pestana === p.id) setRec((r) => ({ ...r, abierto: false }))
              else elegir(p.id)
            }}
          >
            <Icono de={p.icono} />
            <span>{p.texto}</span>
          </button>
        ))}
        <span className="spacer" />
        <button
          type="button"
          className="medios-plegar"
          title={rec.abierto ? 'Plegar el panel' : 'Abrir el panel'}
          aria-label={rec.abierto ? 'Plegar el panel de medios' : 'Abrir el panel de medios'}
          aria-expanded={rec.abierto}
          onClick={() => setRec((r) => ({ ...r, abierto: !r.abierto }))}
        >
          <Icono de={rec.abierto ? 'izquierda' : 'panel'} />
        </button>
      </nav>
      {rec.abierto && (
        <div className="medios-cuerpo">
          <div className="medios-titulo">{PESTANAS.find((p) => p.id === rec.pestana)?.texto}</div>
          {rec.pestana === 'proyecto' && (
            <Proyecto
              donde={props.donde}
              urlDe={props.urlDe}
              onAudio={props.onAudio}
              onImportado={props.onImportado}
              fuentes={props.fuentes ?? []}
              onFuente={props.onFuente}
              onEncima={props.onEncima}
              {...fila}
            />
          )}
          {rec.pestana === 'imagenes' && (
            <Imagenes
              donde={props.donde}
              urlDe={props.urlDe}
              onFuente={props.onFuente}
              onImagen={props.onImagen}
              onEncima={props.onEncima}
              onImportarEncima={props.onImportarEncima}
              importando={props.importando}
            />
          )}
          {rec.pestana === 'musica' && <Musica onAudio={props.onAudio} {...fila} />}
          {rec.pestana === 'sonidos' && <Sonidos onAudio={props.onAudio} {...fila} />}
          {rec.pestana === 'texto' && (
            <Texto onTexto={props.onTexto} onSubtitulosAuto={props.onSubtitulosAuto} generando={props.generandoSubs} />
          )}
          {rec.pestana === 'transiciones' && (
            <Transiciones onTransicion={props.onTransicion} unionElegida={props.unionElegida} />
          )}
          {rec.pestana === 'efectos' && <Efectos onEfecto={props.onEfecto} />}
          {/* biome-ignore lint/a11y/useSemanticElements: un borde que se arrastra, no una línea de separación */}
          <div
            className="medios-borde"
            role="separator"
            aria-orientation="vertical"
            aria-label="Ancho del panel"
            title="Arrastra para cambiar el ancho"
            onPointerDown={redimensionar}
            onDoubleClick={() => setRec((r) => ({ ...r, ancho: ANCHO.defecto }))}
          />
        </div>
      )}
    </aside>
  )
}

type Escucha = { sonando: string | null; escuchar(clave: string, url: string): void }

/** Una fila de audio: escuchar, nombre y duración, y «+». Se arrastra a la línea. */
function FilaAudio(
  props: Escucha & { clave: string; url: string; medio: MedioAudio; detalle?: string; onAudio(m: MedioAudio): void }
) {
  const suena = props.sonando === props.clave
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: se arrastra a la línea; con el teclado, «+» hace lo mismo
    <div
      className={`medios-item${suena ? ' sonando' : ''}`}
      draggable
      onDragStart={(e) => arrastrar(e, props.medio)}
      title={`${props.medio.nombre}\nArrastra a la línea de tiempo o usa + para ponerlo en el cabezal`}
    >
      <button
        type="button"
        className="medios-oir"
        aria-label={suena ? `Parar «${props.medio.nombre}»` : `Escuchar «${props.medio.nombre}»`}
        onClick={() => props.escuchar(props.clave, props.url)}
      >
        <Icono de={suena ? 'pausa' : 'play'} />
      </button>
      <span className="medios-nombre">
        <b>{props.medio.nombre}</b>
        <span className="mono">
          {props.medio.duracion > 0 ? mmss(props.medio.duracion, props.medio.duracion < 10) : '—'}
          {props.detalle ? ` · ${props.detalle}` : ''}
        </span>
      </span>
      <button
        type="button"
        className="medios-mas"
        aria-label={`Añadir «${props.medio.nombre}» en el cabezal`}
        title="Añadir en el cabezal"
        onClick={() => props.onAudio(props.medio)}
      >
        <Icono de="mas" />
      </button>
    </div>
  )
}

/** «Poner encima» en la tarjeta de una imagen. */
function BotonEncima({ medio, onEncima }: { medio: MedioEncima; onEncima(m: MedioEncima): void }) {
  return (
    <button
      type="button"
      className="medios-mas"
      aria-label={`Poner «${medio.nombre}» encima del video`}
      title="Poner encima del video, en el cabezal"
      onClick={() => onEncima(medio)}
    >
      <Icono de="flotante" />
    </button>
  )
}

function Aviso({ children }: { children: ReactNode }) {
  return <p className="medios-aviso">{children}</p>
}

function Proyecto(
  props: Escucha & {
    donde: Donde
    urlDe(src: string): string
    onAudio(m: MedioAudio): void
    onImportado(m: MedioImportado): void
    fuentes: FuenteListada[]
    onFuente?(m: MedioFuente): void
    onEncima(m: MedioEncima): void
  }
) {
  const [audios, setAudios] = useState<AudioDelProyecto[] | null>(null)
  const [error, setError] = useState('')
  const [importando, setImportando] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const cargar = useCallback(
    () =>
      api<{ audios: AudioDelProyecto[] }>(`/api/recortes/audios?${params(props.donde)}`)
        .then((r) => setAudios(r.audios ?? []))
        .catch((e) => {
          setAudios([])
          setError(mensaje(e))
        }),
    [props.donde]
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  /** Uno tras otro, en el orden elegido: un audio queda en la lista; un video o una foto entra en el cabezal. */
  async function importar(archivos: File[]) {
    setError('')
    setImportando(true)
    let audios = false
    for (const archivo of archivos) {
      try {
        const m = await importarArchivo(props.donde, archivo)
        if (m.medio === 'audio') audios = true
        else props.onImportado(m)
      } catch (e) {
        setError(mensaje(e, `No pude importar «${archivo.name}».`))
      }
    }
    if (audios) await cargar()
    setImportando(false)
  }

  return (
    <div className="medios-lista">
      <button type="button" className="medios-importar" disabled={importando} onClick={() => entrada.current?.click()}>
        <Icono de="importar" />
        {importando ? 'Importando…' : 'Importar'}
      </button>
      <input
        ref={entrada}
        type="file"
        multiple
        accept={ACEPTA_IMPORTAR}
        hidden
        aria-label="Importar videos, fotos o audios de la computadora"
        onChange={(e) => {
          const f = [...(e.currentTarget.files ?? [])]
          e.currentTarget.value = ''
          if (f.length) void importar(f)
        }}
      />
      {error && <p className="bad small">{error}</p>}
      {props.fuentes.length > 0 && (
        <>
          <div className="musica-cat">Videos y fotos</div>
          <div className="medios-rejilla medios-fotos">
            {props.fuentes.map(({ url, ...f }) => {
              const m: MedioFuente = { tipo: 'fuente', ...f }
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: se arrastra a la línea; con el teclado, «+» hace lo mismo
                <div
                  key={f.src}
                  className="medios-tarjeta"
                  draggable
                  onDragStart={(e) => arrastrar(e, m)}
                  title={`${f.nombre}\nArrastra a la pista principal o usa + para ponerlo en el cabezal`}
                >
                  <span className="medios-miniatura">
                    {f.medio === 'imagen' ? (
                      <img className="medios-foto" src={url} alt="" loading="lazy" />
                    ) : (
                      <video className="medios-foto" src={`${url}#t=0.5`} preload="metadata" muted />
                    )}
                    {f.medio === 'video' && f.duracion > 0 && (
                      <span className="medios-largo mono">{mmss(f.duracion, f.duracion < 10)}</span>
                    )}
                  </span>
                  <span className="medios-tarjeta-pie">
                    <span>{f.nombre}</span>
                    {vaEncima(m) && <BotonEncima medio={m} onEncima={props.onEncima} />}
                    <button
                      type="button"
                      className="medios-mas"
                      aria-label={`Añadir «${f.nombre}» en el cabezal`}
                      title="Añadir en el cabezal"
                      onClick={() => props.onFuente?.(m)}
                    >
                      <Icono de="mas" />
                    </button>
                  </span>
                </div>
              )
            })}
          </div>
        </>
      )}
      {!audios ? (
        <Aviso>Leyendo el proyecto…</Aviso>
      ) : audios.length ? (
        <>
          {props.fuentes.length > 0 && <div className="musica-cat">Audios</div>}
          {audios.map((a) => (
            <FilaAudio
              key={a.src}
              clave={`p:${a.src}`}
              url={props.urlDe(a.src)}
              medio={{ tipo: 'audio', origen: 'proyecto', ...a }}
              onAudio={props.onAudio}
              sonando={props.sonando}
              escuchar={props.escuchar}
            />
          ))}
        </>
      ) : props.fuentes.length ? null : (
        <Aviso>
          Importa videos y fotos: entran en el cabezal. Los audios quedan aquí; también los hay en Música y Sonidos.
        </Aviso>
      )}
    </div>
  )
}

/**
 * «De este video»: las que mandó «Usar en video» (`GET /api/recortes/enviadas`), ya copiadas al proyecto. Se releen al
 * cambiar el proyecto, también desde otra ventana. Quitar una la saca de aquí; su copia se queda mientras se use.
 */
function Enviadas(props: {
  donde: Donde
  urlDe(src: string): string
  onFuente?(m: MedioFuente): void
  onEncima(m: MedioEncima): void
}) {
  const [lista, setLista] = useState<ImagenEnviada[]>([])
  const [quitando, setQuitando] = useState<ImagenEnviada>()
  const consulta = params(props.donde)
  useEffect(() => {
    let vivo = true
    let proyecto = ''
    const leer = () =>
      api<{ proyecto: string; imagenes: ImagenEnviada[] }>(`/api/recortes/enviadas?${consulta}`).then(
        (r) => {
          if (!vivo) return
          proyecto = r.proyecto
          setLista(r.imagenes)
        },
        () => {}
      )
    const alCambiar = (e: Event) =>
      (e as CustomEvent<{ proyecto?: string }>).detail?.proyecto === proyecto && void leer()
    setLista([])
    void leer()
    addEventListener('hermit-recortes', alCambiar)
    return () => {
      vivo = false
      removeEventListener('hermit-recortes', alCambiar)
    }
  }, [consulta])
  if (!lista.length) return null
  return (
    <>
      <div className="musica-cat">De este video</div>
      <div className="medios-rejilla medios-fotos">
        {lista.map((i) => {
          const m = { tipo: 'fuente', medio: 'imagen', src: i.src, nombre: i.nombre, duracion: 0 } as const
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: se arrastra a la línea; con el teclado, «+» hace lo mismo
            <div
              key={i.src}
              className="medios-tarjeta"
              draggable
              onDragStart={(e) => arrastrar(e, m)}
              title={`${i.nombre}\nArrastra a la pista principal o a la fila Imágenes, o usa los botones para ponerla en el cabezal`}
            >
              <span className="medios-miniatura">
                <img className="medios-foto" src={props.urlDe(i.src)} alt="" loading="lazy" />
                <button
                  type="button"
                  className="medios-mas medios-quitar"
                  aria-label={`Quitar «${i.nombre}» de este video`}
                  title="Quitar de este video"
                  onClick={() => setQuitando(i)}
                >
                  <Icono de="cerrar" />
                </button>
              </span>
              <span className="medios-tarjeta-pie">
                <span>{i.nombre}</span>
                <BotonEncima medio={m} onEncima={props.onEncima} />
                <button
                  type="button"
                  className="medios-mas"
                  aria-label={`Añadir «${i.nombre}» en el cabezal`}
                  title="Añadir en el cabezal"
                  onClick={() => props.onFuente?.(m)}
                >
                  <Icono de="mas" />
                </button>
              </span>
            </div>
          )
        })}
      </div>
      <div className="musica-cat">Mis imágenes</div>
      {quitando && (
        <Confirm
          title="Quitar de este video"
          action="Quitar"
          onConfirm={async () => {
            await api('/api/recortes/enviadas/quitar', { ...props.donde, src: quitando.src })
            setLista((l) => l.filter((i) => i.src !== quitando.src))
          }}
          onClose={() => setQuitando(undefined)}
        >
          «{quitando.nombre}» deja de salir en este panel. Si está en la línea de tiempo, ahí sigue. La de tu biblioteca
          de Imágenes no cambia.
        </Confirm>
      )}
    </>
  )
}

/** «Mis imágenes»: las fotos terminadas de la galería. «+» o arrastrarla la pone en la pista principal; «Poner encima» o
 *  soltarla en la fila Imágenes, encima del video. */
function Imagenes(props: {
  donde: Donde
  urlDe(src: string): string
  onFuente?(m: MedioFuente): void
  onImagen(m: MedioImagen): void
  onEncima(m: MedioEncima): void
  onImportarEncima(): void
  importando: boolean
}) {
  const [imagenes, setImagenes] = useState<ImagenHecha[] | null>(null)
  const [error, setError] = useState('')
  const [busca, setBusca] = useState('')
  useEffect(() => {
    api<PiezasDeTodos>('/api/piezas')
      .then((d) => setImagenes(deTipo(d.piezas, 'imagen')))
      .catch((e) => {
        setImagenes([])
        setError(mensaje(e))
      })
  }, [])
  const q = sinTildes(busca.trim())
  const visibles = (imagenes ?? []).filter((i) => !q || sinTildes(i.titulo).includes(q))
  return (
    <div className="medios-lista">
      <button type="button" className="medios-importar" disabled={props.importando} onClick={props.onImportarEncima}>
        <Icono de="importar" />
        {props.importando ? 'Importando…' : 'Importar y poner encima'}
      </button>
      <Enviadas donde={props.donde} urlDe={props.urlDe} onFuente={props.onFuente} onEncima={props.onEncima} />
      {(imagenes?.length ?? 0) > 6 && (
        <BuscaMusica
          valor={busca}
          onCambio={setBusca}
          visibles={visibles.length}
          total={imagenes?.length ?? 0}
          placeholder="Buscar imagen"
        />
      )}
      {error && <p className="bad small">{error}</p>}
      {!imagenes ? (
        <Aviso>Buscando tus imágenes…</Aviso>
      ) : !imagenes.length ? (
        <Aviso>Aún no hay imágenes en «Mis imágenes»: las llena la card «Imágenes con IA».</Aviso>
      ) : !visibles.length ? (
        <Aviso>Ninguna imagen coincide con «{busca.trim()}».</Aviso>
      ) : (
        <div className="medios-rejilla medios-fotos">
          {visibles.map((i) => {
            const m: MedioImagen = { tipo: 'imagen', ruta: i.ruta, nombre: i.titulo }
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: se arrastra a la línea; con el teclado, «+» hace lo mismo
              <div
                key={i.ruta}
                className="medios-tarjeta"
                draggable
                onDragStart={(e) => arrastrar(e, m)}
                title={`${i.titulo}\nArrastra a la pista principal o a la fila Imágenes, o usa los botones para ponerla en el cabezal`}
              >
                <img className="medios-foto" src={urlPieza(i.ruta, { t: Math.round(i.t) })} alt="" loading="lazy" />
                <span className="medios-tarjeta-pie">
                  <span>{i.titulo}</span>
                  <BotonEncima medio={m} onEncima={props.onEncima} />
                  <button
                    type="button"
                    className="medios-mas"
                    aria-label={`Añadir «${i.titulo}» en el cabezal`}
                    title="Añadir en el cabezal"
                    onClick={() => props.onImagen(m)}
                  >
                    <Icono de="mas" />
                  </button>
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Musica(props: Escucha & { onAudio(m: MedioAudio): void }) {
  const { pistas, error } = usePistasMusica()
  const [busca, setBusca] = useState('')
  const total = pistas?.length ?? 0
  const visibles = useFiltradas(pistas, busca).length
  return (
    <div className="medios-lista">
      {total > 0 && <BuscaMusica valor={busca} onCambio={setBusca} visibles={visibles} total={total} />}
      {error && <p className="bad small">{error}</p>}
      <ListaMusica
        pistas={pistas}
        busca={busca}
        vacia={<Aviso>La biblioteca está vacía: añade pistas en Opciones → Música.</Aviso>}
        fila={(p) => (
          <FilaAudio
            key={p.nombre}
            clave={`m:${p.nombre}`}
            url={`/api/musica/sonido?pista=${encodeURIComponent(p.nombre)}`}
            medio={{ tipo: 'audio', origen: 'musica', id: p.nombre, nombre: p.titulo, duracion: p.segundos ?? 0 }}
            onAudio={props.onAudio}
            sonando={props.sonando}
            escuchar={props.escuchar}
          />
        )}
      />
    </div>
  )
}

function Sonidos(props: Escucha & { onAudio(m: MedioAudio): void }) {
  const [sonidos, setSonidos] = useState<SonidoCatalogo[] | null>(null)
  const [error, setError] = useState('')
  const [busca, setBusca] = useState('')
  useEffect(() => {
    api<{ sonidos: SonidoCatalogo[] }>('/api/recortes/sonidos')
      .then((r) => setSonidos(r.sonidos))
      .catch((e) => {
        setSonidos([])
        setError(mensaje(e))
      })
  }, [])
  const grupos = useMemo(() => {
    const q = sinTildes(busca.trim())
    const por = new Map<string, SonidoCatalogo[]>()
    for (const s of sonidos ?? []) {
      if (q && !sinTildes(`${s.nombre} ${s.grupo}`).includes(q)) continue
      por.set(s.grupo, [...(por.get(s.grupo) ?? []), s])
    }
    return [...por.entries()]
  }, [sonidos, busca])
  const visibles = grupos.reduce((n, [, l]) => n + l.length, 0)
  return (
    <div className="medios-lista">
      {!!sonidos?.length && (
        <BuscaMusica
          valor={busca}
          onCambio={setBusca}
          visibles={visibles}
          total={sonidos.length}
          placeholder="Buscar sonido"
        />
      )}
      {error && <p className="bad small">{error}</p>}
      {!sonidos ? (
        <Aviso>Buscando los sonidos…</Aviso>
      ) : !visibles ? (
        <Aviso>{busca.trim() ? `Ningún sonido coincide con «${busca.trim()}».` : 'No hay sonidos.'}</Aviso>
      ) : (
        grupos.map(([grupo, lista]) => (
          <div key={grupo} className="musica-seccion">
            <div className="musica-cat">{grupo}</div>
            {lista.map((s) => (
              <FilaAudio
                key={s.id}
                clave={`s:${s.id}`}
                url={`/api/recortes/sonido?id=${s.id}`}
                medio={{ tipo: 'audio', origen: 'sonido', id: s.id, nombre: s.nombre, duracion: s.segundos }}
                onAudio={props.onAudio}
                sonando={props.sonando}
                escuchar={props.escuchar}
              />
            ))}
          </div>
        ))
      )}
    </div>
  )
}

function Texto(props: { onTexto(p: PlantillaTexto): void; onSubtitulosAuto(): void; generando: boolean }) {
  return (
    <div className="medios-lista">
      <div className="medios-rejilla">
        {PLANTILLAS_TEXTO.map(([p, nombre]) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: se arrastra a la línea; con el teclado, «+» hace lo mismo
          <div
            key={p}
            className="medios-tarjeta"
            draggable
            onDragStart={(e) => arrastrar(e, { tipo: 'texto', plantilla: p })}
            title={`${nombre}\nArrastra a la fila Texto o usa + para ponerlo en el cabezal`}
          >
            <span className="medios-texto-muestra" aria-hidden="true">
              <i className={`plantilla-${p}`}>Aa</i>
            </span>
            <span className="medios-tarjeta-pie">
              <span>{nombre}</span>
              <button
                type="button"
                className="medios-mas"
                aria-label={`Añadir un texto «${nombre}» en el cabezal`}
                title="Añadir en el cabezal"
                onClick={() => props.onTexto(p)}
              >
                <Icono de="mas" />
              </button>
            </span>
          </div>
        ))}
      </div>
      <button type="button" className="medios-importar" disabled={props.generando} onClick={props.onSubtitulosAuto}>
        <Icono de="subtitulos" />
        {props.generando ? 'Generando subtítulos…' : 'Subtítulos automáticos'}
      </button>
    </div>
  )
}

function Transiciones(props: { onTransicion(valor: string, todas: boolean): void; unionElegida: boolean }) {
  const [elegida, setElegida] = useState('fade')
  return (
    <div className="medios-lista">
      <div className="medios-rejilla">
        {TRANSICIONES_MENU.map(([v, nombre]) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: se arrastra a una unión; con el teclado, «+» hace lo mismo
          <div
            key={v}
            className={`medios-tarjeta medios-trans${elegida === v ? ' activa' : ''}`}
            draggable
            onDragStart={(e) => arrastrar(e, { tipo: 'transicion', valor: v })}
            title={`${nombre}\nArrastra a una unión de la línea, o elígela y aplícala abajo`}
          >
            <button
              type="button"
              className="medios-elegir"
              aria-pressed={elegida === v}
              aria-label={`Elegir «${nombre}»`}
              onClick={() => setElegida(v)}
            >
              <span className={`entrada-previa trans-previa previa-trans-${v}`} aria-hidden="true" />
            </button>
            <span className="medios-tarjeta-pie">
              <span>{nombre}</span>
              <button
                type="button"
                className="medios-mas"
                disabled={!props.unionElegida}
                aria-label={`Poner «${nombre}» en la unión elegida`}
                title={props.unionElegida ? 'Poner en la unión elegida' : 'Elige una unión ⋮ en la línea de tiempo'}
                onClick={() => {
                  setElegida(v)
                  props.onTransicion(v, false)
                }}
              >
                <Icono de="mas" />
              </button>
            </span>
          </div>
        ))}
      </div>
      <button type="button" className="medios-importar" onClick={() => props.onTransicion(elegida, true)}>
        Aplicar «{TRANSICIONES_MENU.find(([v]) => v === elegida)?.[1]}» a todas las uniones
      </button>
    </div>
  )
}

/** Los efectos encima del video: un clic en su muestra lo pone en el cabezal, y arrastrado, donde se suelte. */
function Efectos({ onEfecto }: { onEfecto(tipo: TipoEfecto): void }) {
  return (
    <div className="medios-lista">
      <div className="medios-rejilla">
        {TIPOS_EFECTO.map((tipo) => (
          <button
            key={tipo}
            type="button"
            className="medios-tarjeta medios-efecto"
            draggable
            onDragStart={(e) => arrastrar(e, { tipo: 'efecto', efecto: tipo })}
            onClick={() => onEfecto(tipo)}
            aria-label={`Poner «${NOMBRES_EFECTO[tipo]}» en el cabezal`}
            title={`${NOMBRES_EFECTO[tipo]}\nUn clic lo pone en el cabezal, o arrástralo a la línea de tiempo`}
          >
            <MuestraEfecto tipo={tipo} />
            <span className="medios-tarjeta-pie">
              <span>{NOMBRES_EFECTO[tipo]}</span>
            </span>
          </button>
        ))}
      </div>
      <Aviso>Van encima de todo el cuadro, con sus imágenes, y detrás de los textos.</Aviso>
    </div>
  )
}
