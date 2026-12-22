import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { mmss } from '../../shared/formato'
import type { PlantillaTexto } from '../../shared/recortes'
import { TRANSICIONES_UI } from '../../shared/recortes'
import { api } from './api'
import { sinTildes } from './AppBase'
import { urlPieza } from './archivos'
import { Icono, type NombreIcono } from './Iconos'
import { BuscaMusica, ListaMusica, useFiltradas, usePistasMusica } from './ListaMusica'
import './PanelMedios.css'

/**
 * El panel Medios del Editor, a la izquierda del monitor (`MonitorRecortes`): lo que se puede poner en la línea de
 * tiempo, por pestañas, como en un editor de video. Cada elemento tiene su nombre, su duración y su escucha (una a la
 * vez); «+» lo pone en el cabezal, y también se arrastra a la línea (`MIME_MEDIO`), que marca dónde caerá.
 *
 * - Proyecto: los audios de la carpeta del proyecto y «Importar» (de la computadora, cuerpo crudo).
 * - Música: la biblioteca de `data/musica` (`ListaMusica.tsx`, la misma de Opciones → Música).
 * - Sonidos: los de las skills, de solo lectura (`server/biblioteca-medios.ts`).
 * - Texto: las plantillas de texto y «Subtítulos automáticos».
 * - Transiciones: las de `unir.py`, a la unión elegida o a todas.
 *
 * La música y los sonidos se copian al proyecto al añadirlos (el Editor llama a `POST /api/recortes/medio`). Se pliega
 * con un clic y se ensancha arrastrando su borde; el ancho, si está abierto y la pestaña se recuerdan.
 */

/** El tipo de lo que se arrastra del panel a la línea de tiempo (`dataTransfer`). */
export const MIME_MEDIO = 'application/x-hermit-medio'

/** Un audio para la línea: del proyecto (ya tiene `src`) o de una biblioteca (se copia al añadirlo). */
export type MedioAudio =
  | { tipo: 'audio'; origen: 'proyecto'; nombre: string; src: string; duracion: number }
  | { tipo: 'audio'; origen: 'musica' | 'sonido'; id: string; nombre: string; duracion: number }

/** Lo que se suelta en la línea de tiempo. */
export type Medio = MedioAudio | { tipo: 'texto'; plantilla: PlantillaTexto } | { tipo: 'transicion'; valor: string }

/** Empieza a arrastrar `m`: sus datos, y su tipo aparte (`MIME_MEDIO-<tipo>`) para que la línea lo sepa antes de soltar. */
function arrastrar(e: React.DragEvent, m: Medio) {
  e.dataTransfer.setData(MIME_MEDIO, JSON.stringify(m))
  e.dataTransfer.setData(`${MIME_MEDIO}-${m.tipo}`, '1')
  e.dataTransfer.effectAllowed = 'copy'
}

/** Lee un `Medio` de un `dataTransfer` (lo que soltó el panel), o `undefined` si es otra cosa. */
export function medioDe(datos: string): Medio | undefined {
  try {
    const m = JSON.parse(datos) as Medio
    return m && (m.tipo === 'audio' || m.tipo === 'texto' || m.tipo === 'transicion') ? m : undefined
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

type Pestana = 'proyecto' | 'musica' | 'sonidos' | 'texto' | 'transiciones'
const PESTANAS: { id: Pestana; texto: string; icono: NombreIcono }[] = [
  { id: 'proyecto', texto: 'Proyecto', icono: 'carpeta' },
  { id: 'musica', texto: 'Música', icono: 'musica' },
  { id: 'sonidos', texto: 'Sonidos', icono: 'sonido' },
  { id: 'texto', texto: 'Texto', icono: 'texto' },
  { id: 'transiciones', texto: 'Transiciones', icono: 'transicion' }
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
type SonidoCatalogo = { id: string; nombre: string; grupo: string; segundos: number }

export function PanelMedios(props: {
  sesion: string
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
}) {
  const [rec, setRec] = useState(leerRecuerdo)
  useEffect(() => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(rec))
    } catch {}
  }, [rec])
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
          {rec.pestana === 'proyecto' && <Proyecto sesion={props.sesion} onAudio={props.onAudio} {...fila} />}
          {rec.pestana === 'musica' && <Musica onAudio={props.onAudio} {...fila} />}
          {rec.pestana === 'sonidos' && <Sonidos onAudio={props.onAudio} {...fila} />}
          {rec.pestana === 'texto' && (
            <Texto onTexto={props.onTexto} onSubtitulosAuto={props.onSubtitulosAuto} generando={props.generandoSubs} />
          )}
          {rec.pestana === 'transiciones' && (
            <Transiciones onTransicion={props.onTransicion} unionElegida={props.unionElegida} />
          )}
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

function Aviso({ children }: { children: ReactNode }) {
  return <p className="medios-aviso">{children}</p>
}

/** El tope de un audio importado: el mismo de la biblioteca de música (`subirPista`). */
const MAX_IMPORTAR = 100_000_000

function Proyecto(props: Escucha & { sesion: string; onAudio(m: MedioAudio): void }) {
  const [audios, setAudios] = useState<AudioDelProyecto[] | null>(null)
  const [error, setError] = useState('')
  const [importando, setImportando] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const cargar = useCallback(
    () =>
      api<{ audios: AudioDelProyecto[] }>(`/api/recortes/audios?sesion=${props.sesion}`)
        .then((r) => setAudios(r.audios ?? []))
        .catch((e) => {
          setAudios([])
          setError(mensaje(e))
        }),
    [props.sesion]
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  async function importar(archivo: File) {
    setError('')
    if (archivo.size > MAX_IMPORTAR) return setError(`«${archivo.name}» pesa más de 100 MB.`)
    setImportando(true)
    try {
      const q = new URLSearchParams({ sesion: props.sesion, nombre: archivo.name || 'audio.wav' })
      const res = await fetch(`/api/recortes/importar?${q}`, { method: 'POST', body: archivo })
      const r = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(r.error ?? `El servidor respondió ${res.status}`)
      await cargar()
    } catch (e) {
      setError(mensaje(e, 'No pude importar el audio.'))
    } finally {
      setImportando(false)
    }
  }

  return (
    <div className="medios-lista">
      <button type="button" className="medios-importar" disabled={importando} onClick={() => entrada.current?.click()}>
        <Icono de="importar" />
        {importando ? 'Importando…' : 'Importar audio'}
      </button>
      <input
        ref={entrada}
        type="file"
        accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
        hidden
        aria-label="Importar un audio de la computadora"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (f) void importar(f)
        }}
      />
      {error && <p className="bad small">{error}</p>}
      {!audios ? (
        <Aviso>Leyendo el proyecto…</Aviso>
      ) : audios.length ? (
        audios.map((a) => (
          <FilaAudio
            key={a.src}
            clave={`p:${a.src}`}
            url={urlPieza(a.src)}
            medio={{ tipo: 'audio', origen: 'proyecto', ...a }}
            onAudio={props.onAudio}
            sonando={props.sonando}
            escuchar={props.escuchar}
          />
        ))
      ) : (
        <Aviso>El proyecto aún no tiene audios. Importa uno o añádelo desde Música o Sonidos.</Aviso>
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
        {TRANSICIONES_UI.filter(([v]) => v).map(([v, nombre]) => (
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
        Aplicar «{TRANSICIONES_UI.find(([v]) => v === elegida)?.[1]}» a todas las uniones
      </button>
    </div>
  )
}
