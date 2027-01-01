import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ContextoEstudio } from '../../shared/contexto-estudio'
import { type Dicho, mensaje } from '../../shared/errores.ts'
import { enIdioma } from '../../server/textos/index.ts'
import { NOMBRE_AGENTE, proveedorDe } from '../../shared/providers'
import type { AgentEvent, Entrega } from '../../shared/types'
import { createPortal } from 'react-dom'
import { api } from './api'
import { Arranque } from './Arranque'
import { toast } from './Toast'
import { useDeEventos, useEventos } from './eventos'
import { Icon, useFocoSeguro } from './Composer'
import { marcas } from './composer-teclas'
import { etiquetaDe } from './contexto-estudio'
import { Icono } from './Iconos'
import { rico, useIdioma, useTextos } from './idioma'
import {
  LINK,
  LINK_ICON,
  linkParts,
  pedirMejora,
  QUOTE,
  QUOTE_ICON,
  quoteText,
  THREAD,
  THREAD_ICON,
  threadIconOf
} from './etiquetas'
import { MarcaAgente } from './Logos'
import { Ampliada, imageUrl, Thumbs } from './Images'
import { buildTimeline, delHilo, duration, errorLlano, type Item, type Subagente } from './items'
import { Tool } from './FilaHerramienta'
import { FinDeTurno, type IrAlEstudio } from './FinDeTurno'
import { type Arriba, alFinal, cuantosNuevos, textoIrAlFinal, ultimoVisto } from './ir-al-final'
import { oirEnvios } from './mandar'
import { bloquesDeMarkdown } from './markdown'
import { type AccionesHilo, AccionesMensaje, CopiarRespuesta, MarcaMensaje } from './MensajeUsuario'
import { PasoActual } from './PasoActual'
import { pasoActual } from './paso-actual'
import { BarraSubagente, FilaSubagente, GrupoSubagentes } from './Subagentes'
import { emitir } from './senales'
import { textos } from './textos/index'

/** Una ruta del disco: `C:\…` en Windows; en Mac y Linux, de las carpetas de la gente (no `/api/…` y parecidas). */
const RUTA = /^([A-Za-z]:[\\/]|\/(Users|home|Volumes|media|mnt|tmp)\/)/

/** Clic en «Copiar» copia su bloque; clic en una ruta del disco (en `código`) la abre en el Explorador o el Finder. */
function pulsar(el: HTMLElement) {
  if (el.classList.contains('copy')) {
    const code = el.parentElement?.querySelector('code')?.textContent ?? ''
    navigator.clipboard.writeText(code.replace(/\n$/, '')).then(() => {
      el.textContent = textos('chat').copiado
      setTimeout(() => (el.textContent = textos('base').copiar), 1500)
    })
    return
  }
  if (el.tagName !== 'CODE') return
  const text = el.textContent?.trim() ?? ''
  if (!RUTA.test(text) || text.includes('\n')) return
  api('/api/open', { path: text }).catch((e) => toast.error(textos('chat').sinAbrir, { descripcion: mensaje(e) }))
}

/**
 * Lo que en el texto se pulsa: cada «Copiar» con su texto y, también con el teclado y con su nombre, lo que no es un botón,
 * una imagen o una ruta. Al cambiar de idioma se vuelven a nombrar sin tocar el texto.
 */
function nombrar(bloque: ParentNode) {
  const t = textos('chat')
  for (const el of bloque.querySelectorAll('button.copy')) el.textContent = textos('base').copiar
  for (const el of bloque.querySelectorAll<HTMLElement>('img, code')) {
    const texto = (el instanceof HTMLImageElement ? el.alt : el.textContent)?.trim() ?? ''
    if (el.closest('a') || (el.tagName === 'CODE' && (el.closest('pre') || !RUTA.test(texto)))) continue
    el.tabIndex = 0
    el.role = 'button'
    el.ariaLabel = el.tagName === 'CODE' ? t.abrirRuta(texto) : t.ampliarA(texto || t.laImagen)
  }
}

/**
 * El texto del agente, bloque a bloque (`bloquesDeMarkdown`). Mientras escribe solo cambia el último: los demás se quedan
 * en la página tal cual, sin volver a armarlos ni a medirlos, y lo que tengas seleccionado en ellos sigue seleccionado.
 * Van sin envoltorio, como si fueran un solo HTML (el CSS mira a los hijos de `.md`).
 */
const Markdown = memo(function Markdown({ text, sessionId }: { text: string; sessionId?: string }) {
  const idioma = useIdioma()
  const caja = useRef<HTMLDivElement>(null)
  const [grande, setGrande] = useState<string>()
  const pintados = useRef<{ html: string; nodos: ChildNode[] }[]>([])
  // Cada bloque de código lleva su botón «Copiar», fuera del <pre> para que no se desplace con él.
  const bloques = useMemo(
    () =>
      // Una imagen del disco (`![](C:\…\perro.jpg)`) se pide al servidor, como las que lee el agente.
      bloquesDeMarkdown(
        text,
        sessionId ? (ruta) => `/api/sessions/${sessionId}/imagen?ruta=${encodeURIComponent(ruta)}` : undefined
      ).map((html) =>
        html
          .replaceAll('<pre>', '<div class="code-block"><button class="copy" type="button"></button><pre>')
          .replaceAll('</pre>', '</pre></div>')
      ),
    [text, sessionId]
  )
  useLayoutEffect(() => {
    const el = caja.current!
    const antes = pintados.current
    let k = 0
    while (k < antes.length && k < bloques.length && antes[k].html === bloques[k]) k++
    for (const b of antes.slice(k)) for (const n of b.nodos) n.remove()
    const nuevos = bloques.slice(k).map((html) => {
      // Como `innerHTML`: lo de un <template> no se ejecuta al ponerlo (y markdown.ts ya no deja pasar HTML crudo).
      const t = document.createElement('template')
      t.innerHTML = html
      nombrar(t.content)
      const nodos = [...t.content.childNodes]
      el.append(t.content)
      return { html, nodos }
    })
    pintados.current = [...antes.slice(0, k), ...nuevos]
  }, [bloques])
  const nombrado = useRef(idioma)
  useLayoutEffect(() => {
    if (nombrado.current !== idioma && caja.current) nombrar(caja.current)
    nombrado.current = idioma
  }, [idioma])
  return (
    <>
      <div
        className="md"
        ref={caja}
        onClick={(e) =>
          e.target instanceof HTMLImageElement ? setGrande(e.target.src) : pulsar(e.target as HTMLElement)
        }
        onKeyDown={(e) => {
          const el = e.target as HTMLElement
          if (el.role !== 'button' || (e.key !== 'Enter' && e.key !== ' ')) return
          // La tecla es suya: ni baja el chat ni reproduce el video.
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) el.click()
        }}
      />
      {grande && (
        <Ampliada onCerrar={() => setGrande(undefined)}>
          <img src={grande} alt="" />
        </Ampliada>
      )}
    </>
  )
})

/** Lo que el agente hizo para llegar a su respuesta (pensar, herramientas…), plegado en una fila, como en T3 Code. */
type Trabajo = { kind: 'trabajo'; key: string; items: Item[]; vivo: boolean }

/** Una fila del chat: un bloque, los subagentes que el agente lanzó juntos, o su trabajo plegado. */
type Fila = { key: string; item: Item } | { key: string; grupo: Subagente[] } | { key: string; trabajo: Trabajo }

/** Los subagentes seguidos (los que el agente lanzó a la vez) van en un grupo, como en T3 Code. */
function enFilas(lista: (Item | Trabajo)[]): Fila[] {
  const filas: Fila[] = []
  for (const item of lista) {
    if (item.kind === 'trabajo') {
      filas.push({ key: item.key, trabajo: item })
      continue
    }
    const s = item.kind === 'tool' ? item.subagente : undefined
    const previa = filas.at(-1)
    const otro = previa && 'item' in previa && previa.item.kind === 'tool' ? previa.item.subagente : undefined
    if (s && previa && 'grupo' in previa) previa.grupo.push(s)
    else if (s && otro) filas[filas.length - 1] = { key: previa!.key, grupo: [otro, s] }
    else filas.push({ key: item.key, item })
  }
  return filas
}

/** Lo que es trabajo y no conversación. Un subagente que sigue trabajando se ve aunque el turno haya acabado. */
const esTrabajo = (i: Item, acabado: boolean) =>
  i.kind === 'thinking' ||
  (i.kind === 'text' && !!i.parent) ||
  (i.kind === 'tool' && (!i.subagente || (acabado && i.subagente.estado !== 'running')))

/**
 * Cada turno, plegado: si acabó, todo su trabajo va en una fila y solo se ve la respuesta (el último texto). Mientras
 * trabaja, lo que dice entre medias se ve, y el trabajo de entre medias va plegado.
 * `acabado`: el último turno ya no trabaja aunque no haya llegado su fin (un hilo cortado, un subagente que acabó).
 */
function plegarTrabajo(lista: Item[], acabado: boolean): (Item | Trabajo)[] {
  const fuera: (Item | Trabajo)[] = []
  let turno: Item[] = []
  const trabajo = (items: Item[], vivo = false): Trabajo[] =>
    items.length ? [{ kind: 'trabajo', key: `trabajo:${items[0].key}`, items, vivo }] : []
  const cerrar = (fin: boolean) => {
    if (fin) {
      const respuesta = turno.findLast((i) => i.kind === 'text' && !i.parent && i.text.trim())
      const suyo = turno.filter((i) => i !== respuesta && esTrabajo(i, true))
      fuera.push(...trabajo(suyo), ...turno.filter((i) => !suyo.includes(i)))
    } else {
      let seguidos: Item[] = []
      for (const i of turno) {
        if (esTrabajo(i, false)) seguidos.push(i)
        else {
          fuera.push(...trabajo(seguidos), i)
          seguidos = []
        }
      }
      fuera.push(...trabajo(seguidos, true))
    }
    turno = []
  }
  for (const item of lista) {
    if (item.kind === 'user') {
      cerrar(true)
      fuera.push(item)
    } else {
      turno.push(item)
      if (item.kind === 'turn_end') cerrar(true)
    }
  }
  cerrar(acabado)
  return fuera
}

/**
 * `onResponder` le escribe al agente, como el compositor. Sin él (un video del lote que espera su turno), nada de la
 * conversación se contesta con un clic. `subagente` es el que está abierto: el chat enseña solo lo suyo y su barra. Los
 * eventos los lee él mismo (`eventos.ts`): con cada trozo del agente se vuelve a dibujar el chat y nada más, y de él solo
 * la fila que cambió (`Row` va memorizada y `buildTimeline` deja igual lo que no cambió). `etapa`: en cuál va el video,
 * para la línea del paso actual; memorizado, no se dibuja cuando el estudio lo hace por otra cosa. `carpeta`: donde deja
 * sus archivos el hilo, los únicos que se enseñan. `estudio`: a dónde llevan las cosas que cambiaron en un turno.
 * `acciones`: editar un mensaje, mandarlo otra vez y deshacer el último turno; sin ellas, solo se copia. `limpiar` deja el
 * primer mensaje como se escribió, sin lo que Hermit le puso detrás.
 */
export const Timeline = memo(function Timeline({
  running,
  background,
  sessionId,
  proveedor = 'claude',
  etapa,
  carpeta,
  estudio,
  subagente,
  onSubagente,
  onResponder,
  acciones,
  limpiar
}: {
  running: boolean
  background: string[]
  sessionId: string
  proveedor?: string
  etapa?: string
  carpeta?: string
  estudio?: IrAlEstudio
  subagente?: string
  onSubagente?(id: string | null): void
  onResponder?(text: string): Promise<unknown>
  acciones?: AccionesHilo
  limpiar?(primero: string): string
}) {
  const t = useTextos('chat')
  const idioma = useIdioma()
  const events = useEventos(sessionId) ?? SIN_EVENTOS
  const items = buildTimeline(events)
  const sinLeer = useMemo(() => (running ? marcas(events) : undefined), [events, running])
  const lanzador = subagente
    ? items.find((i): i is Extract<Item, { kind: 'tool' }> => i.kind === 'tool' && i.id === subagente && !!i.subagente)
    : undefined
  const sub = lanzador?.subagente
  // Al volver de un subagente lanzado por otro, se vuelve a ese.
  const padre =
    lanzador?.parent && items.some((i) => i.kind === 'tool' && i.id === lanzador.parent && i.subagente)
      ? lanzador.parent
      : null
  const lista = useMemo(() => (sub ? sub.items : delHilo(items)), [items, sub])
  const filas = useMemo(
    () => enFilas(plegarTrabajo(lista, sub ? sub.estado !== 'running' : !running)),
    [lista, sub, running]
  )
  // Solo se contesta con un clic lo último del agente, con el hilo quieto y sin nada tuyo después.
  const responder = running || sub ? undefined : onResponder
  const tuyo = lista.findLastIndex((i) => i.kind === 'user')
  const contestables = new Set(
    [lista.findLastIndex((i) => i.kind === 'text' && !i.parent), lista.findLastIndex((i) => i.kind === 'turn_end')]
      .filter((n) => n > tuyo)
      .map((n) => lista[n].key)
  )
  // Solo se deshace el último turno, y ninguno en cuanto empieza otro.
  const finDelUltimo = running || sub ? -1 : lista.findLastIndex((i) => i.kind === 'turn_end')
  const deshacible = finDelUltimo > tuyo ? lista[finDelUltimo].key : undefined
  // Los que siguen en segundo plano se abren desde su nombre.
  const porTarea = useMemo(
    () => new Map(items.flatMap((i) => (i.kind === 'tool' && i.subagente ? [[i.subagente.tarea, i.subagente]] : []))),
    [items]
  )
  const scroller = useRef<HTMLDivElement>(null)
  useFocoSeguro(scroller, scroller)
  /** El subagente del que se vuelve con el teclado: el foco va a su fila. */
  const volverA = useRef<string>(undefined)
  const stick = useRef(true)
  const [cita, setCita] = useState<{ text: string; x: number; y: number } | null>(null)
  const [visibles, setVisibles] = useState(60)
  const ancla = useRef<{ alto: number; top: number } | null>(null)
  // Dónde estabas en el hilo al abrir un subagente, para volver ahí.
  const vuelta = useRef<{ top: number; visibles: number; arriba: Arriba | null } | null>(null)
  // Los grupos de subagentes que abriste: siguen abiertos al volver de uno.
  const [desplegados, setDesplegados] = useState<ReadonlySet<string>>(new Set())
  /** Se subió a leer: `null`, el chat está al final. Mientras, las primeras filas no se quitan aunque lleguen más. */
  const [arriba, setArriba] = useState<Arriba | null>(null)
  const desde = Math.max(0, Math.min(filas.length - visibles, arriba?.desde ?? Infinity))
  const vista = { lista, enSub: !!sub, desde, filas: filas.length }
  const ahora = useRef(vista)
  ahora.current = vista
  const primero = items.find((i) => i.kind === 'user')?.key

  /** Dónde está el chat, tras moverse. Al volver al final, las filas que se veían siguen puestas. */
  function medir() {
    const el = scroller.current
    if (!el) return
    const { lista, enSub, desde, filas } = ahora.current
    stick.current = alFinal(el)
    if (stick.current && arriba) setVisibles((n) => Math.max(n, filas - desde))
    setArriba(stick.current ? null : (antes) => antes ?? { visto: ultimoVisto(lista, enSub), desde })
  }

  function bajar() {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
    medir()
  }
  // Lo que se manda desde aquí se ve: el chat baja, aunque se estuviera leyendo arriba. Con un subagente abierto, el que
  // baja es el hilo, al volver a él.
  const alMandar = useRef(bajar)
  alMandar.current = () => (sub ? void (vuelta.current = null) : bajar())
  useEffect(() => oirEnvios(sessionId, () => alMandar.current()), [sessionId])

  useEffect(() => {
    setVisibles(60)
    stick.current = true
    setArriba(null)
    setCita(null)
  }, [sessionId])
  // Si el subagente abierto ya no está en el hilo, vuelve el hilo (y con él, el compositor).
  useEffect(() => {
    if (subagente && !sub) onSubagente?.(null)
  }, [subagente, sub, onSubagente])

  function abrir(id: string | null) {
    const el = scroller.current
    if (id && !sub && el) vuelta.current = { top: el.scrollTop, visibles, arriba }
    // Un subagente se abre por el final, donde va; el hilo vuelve a donde estabas.
    stick.current = !!id || !vuelta.current
    setVisibles(id ? 60 : (vuelta.current?.visibles ?? 60))
    setArriba(id ? null : (vuelta.current?.arriba ?? null))
    setCita(null)
    onSubagente?.(id)
  }
  // Siempre la misma función para las filas memorizadas, y con lo de ahora.
  const alAbrir = useRef(abrir)
  alAbrir.current = abrir
  const onAbrir = useCallback((id: string | null) => alAbrir.current(id), [])

  // Como en T3 Code: al soltar el ratón sobre texto elegido de la conversación, sale «Citar» junto al final, y a su lado el
  // símbolo de su agente, que pide una mejora sobre lo elegido.
  function elegir() {
    const sel = getSelection()
    const text = sel?.toString().trim()
    const range = sel?.rangeCount ? sel.getRangeAt(0) : null
    if (!text || !range || sel!.isCollapsed || !scroller.current?.contains(range.commonAncestorContainer))
      return setCita(null)
    const rects = range.getClientRects()
    const end = rects[rects.length - 1] ?? range.getBoundingClientRect()
    setCita({
      text,
      x: Math.min(end.right, innerWidth - (sessionId ? 230 : 90)),
      y: Math.min(end.bottom + 6, innerHeight - 40)
    })
  }

  // Si la selección desaparece (clic en otro sitio, Escape), el botón también.
  useEffect(() => {
    if (!cita) return
    const gone = () => getSelection()?.isCollapsed && setCita(null)
    document.addEventListener('selectionchange', gone)
    return () => document.removeEventListener('selectionchange', gone)
  }, [cita])

  // Se queda pegada abajo mientras el agente escribe, salvo que subas a leer. Al volver de un subagente, donde estabas.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (!sub && vuelta.current) {
      el.scrollTop = vuelta.current.top
      vuelta.current = null
      medir()
    } else if (ancla.current) {
      el.scrollTop = ancla.current.top + el.scrollHeight - ancla.current.alto
      ancla.current = null
    } else if (stick.current) el.scrollTop = el.scrollHeight
    // Con otro idioma cambian los altos: si estaba al final, sigue ahí; si no, donde estabas.
  }, [lista, visibles, idioma])

  useLayoutEffect(() => {
    if (!volverA.current) return
    const fila = scroller.current?.querySelector<HTMLElement>(`[data-sub="${CSS.escape(volverA.current)}"]`)
    volverA.current = undefined
    ;(fila ?? scroller.current)?.focus({ preventScroll: true })
  }, [subagente])

  const plegar = (key: string) => (abierto: boolean) =>
    setDesplegados((antes) => {
      const ahora = new Set(antes)
      if (abierto) ahora.add(key)
      else ahora.delete(key)
      return ahora
    })

  function pintar(fila: Fila): React.ReactNode {
    if ('trabajo' in fila)
      return (
        <PlegadoTrabajo
          key={fila.key}
          t={fila.trabajo}
          abierto={desplegados.has(fila.key)}
          onPlegar={plegar(fila.key)}
          pintar={pintar}
        />
      )
    if ('grupo' in fila)
      return (
        <GrupoSubagentes
          key={fila.key}
          subs={fila.grupo}
          proveedor={proveedor}
          enVideo={!!estudio}
          abierto={desplegados.has(fila.key)}
          onPlegar={plegar(fila.key)}
          onAbrir={onAbrir}
        />
      )
    return (
      <Row
        key={fila.key}
        item={fila.item}
        marca={sinLeer?.get(fila.key)}
        escrito={fila.key === primero && fila.item.kind === 'user' ? limpiar?.(fila.item.text) : undefined}
        acciones={fila.item.kind === 'user' || fila.key === deshacible ? acciones : undefined}
        sessionId={sessionId}
        carpeta={carpeta}
        enVideo={!!estudio}
        estudio={fila.item.kind === 'turn_end' && fila.item.cambios ? estudio : undefined}
        anidado={!sub && 'parent' in fila.item && !!fila.item.parent}
        proveedor={proveedor}
        onAbrir={onAbrir}
        onResponder={contestables.has(fila.key) ? responder : undefined}
      />
    )
  }

  return (
    <>
      <div
        className="timeline"
        ref={scroller}
        // Una conversación, pero callada: leerla a trozos mientras crece no se entiende. Lo que pasa lo dice `AvisoDelAgente`.
        role="log"
        aria-live="off"
        aria-label={t.conversacion}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: se desplaza, y sin ratón hace falta llegar a ella
        tabIndex={0}
        onScroll={() => {
          medir()
          setCita(null)
        }}
        // Tras un doble o triple clic la selección se asienta un instante después de soltar.
        onPointerUp={() => setTimeout(elegir)}
        onKeyUp={(e) => e.shiftKey && elegir()}
      >
        <div className="timeline-inner">
          {sub && <Encargo s={sub} />}
          {desde > 0 && (
            <button
              className="link small"
              onClick={() => {
                const el = scroller.current
                if (el) ancla.current = { alto: el.scrollHeight, top: el.scrollTop }
                stick.current = false
                setVisibles(filas.length - desde + 60)
              }}
            >
              {t.verAnteriores}
            </button>
          )}
          {filas.slice(desde).map(pintar)}
          {sub?.estado === 'running' && !lista.length && (
            <div className="working">
              <span className="spinner" /> {t.empezando}
            </div>
          )}
          {!sub && running && (
            <PasoActual {...pasoActual(items, !!estudio)} turno={lastTurnStart(events)} etapa={etapa} />
          )}
          {!sub && !running && background.length > 0 && (
            <div className="working">
              <span className="spinner" />
              <span>
                {rico(t.enSegundoPlano, {
                  tareas: () =>
                    background.map((tarea, i) => {
                      const suyo = porTarea.get(tarea)
                      return (
                        <Fragment key={i}>
                          {i > 0 && ' · '}
                          {suyo ? (
                            <button className="link" onClick={() => abrir(suyo.id)}>
                              {suyo.titulo}
                            </button>
                          ) : (
                            tarea
                          )}
                        </Fragment>
                      )
                    })
                })}
              </span>
            </div>
          )}
        </div>
        {arriba && (
          <div className="ir-al-final">
            <button type="button" onClick={bajar}>
              <Icono de="flechaAbajo" />
              {textoIrAlFinal(cuantosNuevos(lista, arriba.visto, !!sub))}
            </button>
          </div>
        )}
        {cita && (
          // Que el clic no se lleve la selección antes de leerla.
          <div className="cite-bar" style={{ left: cita.x, top: cita.y }} onPointerDown={(e) => e.preventDefault()}>
            <button
              className="cite-btn"
              onClick={() => {
                getSelection()?.removeAllRanges()
                setCita(null)
                emitir('cita', cita.text)
                // La cita va al compositor, que es del hilo.
                if (sub) abrir(null)
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={QUOTE_ICON} />
              </svg>
              {t.citar}
            </button>
            {sessionId && (
              <button
                className="cite-btn"
                title={t.mejoraDeCita(NOMBRE_AGENTE[proveedorDe(proveedor === 'claude' ? '' : `${proveedor}:`)])}
                onClick={() => {
                  getSelection()?.removeAllRanges()
                  setCita(null)
                  pedirMejora({ hilo: sessionId, cita: cita.text })
                }}
              >
                <MarcaAgente de={proveedor} />
                {t.pedirMejora}
              </button>
            )}
          </div>
        )}
      </div>
      {sub && (
        <BarraSubagente
          s={sub}
          proveedor={proveedor}
          onVolver={() => {
            if (document.activeElement?.matches('.sub-volver:focus-visible')) volverA.current = sub.id
            abrir(padre)
          }}
        />
      )}
      <AvisoDelAgente sessionId={sessionId} proveedor={proveedor} />
    </>
  )
})

/** Cómo va el último turno. `at`, su hora: una distinta es otro aviso. */
type Aviso = Dicho & {
  at: number
  que: 'empezo' | 'termino' | 'pregunta' | 'fallo'
  /** Los de un turno que falló. */
  error?: string
  caida?: boolean
}

/**
 * El último aviso, en JSON y sin decirlo aún: así no es otro aviso si solo cambia el idioma. Vacío si aún no hubo ningún
 * turno.
 */
function delTurno(events: AgentEvent[]): string | undefined {
  const decir = (a: Aviso) => JSON.stringify(a)
  if (!events.length) return undefined
  const e = events.findLast((e) => e.t === 'turn_start' || e.t === 'turn_end')
  if (e?.t === 'turn_start') return decir({ at: e.at, que: 'empezo' })
  if (e?.t !== 'turn_end') return ''
  if (!e.ok) return decir({ at: e.at, que: 'fallo', error: e.error, caida: e.caida, clave: e.clave, datos: e.datos })
  // Lo último que dijo antes de acabar: lo que venga detrás (tu respuesta) no cambia el aviso.
  const items = buildTimeline(events)
  const ultimo = items
    .slice(
      0,
      items.findLastIndex((i) => i.kind === 'turn_end')
    )
    .findLast((i) => i.kind === 'user' || (i.kind === 'text' && !i.parent))
  return decir({ at: e.at, que: ultimo?.kind === 'text' && ultimo.opciones?.length ? 'pregunta' : 'termino' })
}

/** Un aviso, en una frase. */
function fraseDe(aviso: string, agente: ReturnType<typeof proveedorDe>): string {
  const t = textos('chat')
  const a = JSON.parse(aviso) as Aviso
  if (a.que === 'empezo') return t.avisoEmpezo
  if (a.que === 'termino') return t.avisoTermino
  if (a.que === 'pregunta') return t.avisoPregunta
  const { titulo, tuyo } = errorLlano(a.error, a.caida, agente, a)
  return tuyo ? t.avisoDetenido : t.avisoFallo(titulo)
}

/**
 * Lo que oye quien no ve el chat: cuándo empieza el agente, y cuándo acaba, falla o pregunta. Dos avisos por turno, no uno
 * por trozo. Va en `body` para que se oiga también con el chat cerrado, como pasa al entrar al Editor. Lo que ya había al
 * abrir el hilo no se dice.
 */
function AvisoDelAgente({ sessionId, proveedor }: { sessionId: string; proveedor: string }) {
  useIdioma()
  const agente = proveedorDe(proveedor === 'claude' ? '' : `${proveedor}:`)
  const ahora = useDeEventos(sessionId, delTurno)
  const inicial = useRef(ahora)
  inicial.current ??= ahora
  // Mientras el historial se vuelve a pedir no se sabe: se queda el de antes, para no repetirlo.
  const ultimo = useRef(ahora)
  ultimo.current = ahora ?? ultimo.current
  const aviso = ultimo.current
  return createPortal(
    <div className="solo-lector" role="status">
      {aviso && aviso !== inicial.current && <span key={aviso}>{fraseDe(aviso, agente)}</span>}
    </div>,
    document.body
  )
}

/** El trabajo de un turno en una fila, siempre plegada: cuántos pasos dio, y abierta, cada uno. */
function PlegadoTrabajo({
  t,
  abierto,
  onPlegar,
  pintar
}: {
  t: Trabajo
  abierto: boolean
  onPlegar(abierto: boolean): void
  pintar(fila: Fila): React.ReactNode
}) {
  const { pasos: cuantos, trabajoPasos } = useTextos('chat')
  const pasos = t.items.filter((i) => i.kind !== 'thinking' || i.text.trim())
  if (!pasos.length) return null
  const filas = enFilas(pasos)
  return (
    <div className="pasos">
      <button className="link pasos-cabeza" aria-expanded={abierto} onClick={() => onPlegar(!abierto)}>
        <Icono de="siguiente" className="pasos-flecha" />
        {(t.vivo ? cuantos : trabajoPasos)(pasos.length)}
      </button>
      {abierto && <div className="pasos-lista">{filas.map(pintar)}</div>}
    </div>
  )
}

/**
 * Arriba de un subagente abierto: cuál es y lo que le encargó el agente, como el primer mensaje de su conversación. Un
 * encargo largo se ve plegado.
 */
function Encargo({ s }: { s: Subagente }) {
  const t = useTextos('chat')
  const [todo, setTodo] = useState(false)
  const largo = s.encargo.length > 600
  return (
    <>
      <div className="sub-cabeza">
        <b>{s.titulo}</b>
        <span className="muted small">{t.subagente}</span>
      </div>
      {s.encargo && (
        <div className="user-msg">
          <span className="muted small">{t.suEncargo}</span>
          <div className={`bubble sub-encargo ${largo && !todo ? 'plegado' : ''}`}>
            <Markdown text={s.encargo} />
          </div>
          {largo && (
            <button className="link small" onClick={() => setTodo(!todo)}>
              {todo ? t.verMenos : t.verEncargo}
            </button>
          )}
        </div>
      )}
    </>
  )
}

const SIN_EVENTOS: AgentEvent[] = []

function lastTurnStart(events: AgentEvent[]): number {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.t === 'turn_start') return e.at
  }
  return Date.now()
}

/** Un archivo adjunto viaja como su ruta entre comillas; en la burbuja se ve otra vez como etiqueta. */
const FILE = /"([^"]*[\\/]data[\\/]attachments[\\/](?:\d+-)?([^"\\/]+))"/

/** Cada cita del chat: en la burbuja se ve otra vez como la etiqueta del compositor, con el texto entero al pasar el ratón. */
function WithQuotes({ text }: { text: string }) {
  // `split` con un grupo deja: texto, cita, texto, cita…
  return text.split(new RegExp(QUOTE, 'g')).map((part, i) => {
    if (i % 2 === 0) return <WithThreads key={i} text={part} />
    const quote = quoteText(part)
    return (
      <span key={i} className="chip quote-chip" title={quote}>
        <svg className="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={QUOTE_ICON} />
        </svg>
        <span className="chip-name">{quote.replace(/\s+/g, ' ')}</span>
      </span>
    )
  })
}

/** Lo mismo con la referencia a otro hilo: en la burbuja se ve como la etiqueta que se pegó. */
function WithThreads({ text }: { text: string }) {
  // `split` con un grupo deja: texto, título, texto, título…
  const refs = text.match(new RegExp(THREAD, 'g')) ?? []
  return text.split(new RegExp(THREAD, 'g')).map((part, i) => {
    if (i % 2 === 0) return <WithFiles key={i} text={part} />
    const ref = refs[(i - 1) / 2]
    const icon = threadIconOf(ref)
    return (
      <span key={i} className="chip" title={ref}>
        {icon ? (
          <span className="chip-emoji">
            <Icon icon={icon} />
          </span>
        ) : (
          <svg className="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d={THREAD_ICON} />
          </svg>
        )}
        <span className="chip-name">{part}</span>
      </span>
    )
  })
}

function WithFiles({ text }: { text: string }) {
  // `split` con dos grupos deja: texto, ruta, nombre, texto, ruta, nombre…
  const t = useTextos('chat')
  const parts = text.split(new RegExp(FILE, 'g'))
  return parts.map((part, i) =>
    i % 3 === 0 ? (
      <WithLinks key={i} text={part} />
    ) : i % 3 === 2 ? (
      <span key={i} className="chip" title={parts[i - 1]}>
        <b className="ext">{/\.(\w{1,5})$/.exec(part)?.[1]?.toUpperCase() ?? t.archivo}</b>
        <span className="chip-name">{part}</span>
      </span>
    ) : null
  )
}

/** Y cada enlace: la misma etiqueta que en el compositor, y se abre en otra pestaña. */
function WithLinks({ text }: { text: string }) {
  const links = text.match(new RegExp(LINK, 'g')) ?? []
  return text.split(new RegExp(LINK, 'g')).flatMap((part, i) => {
    if (i >= links.length) return [part]
    const [host, rest] = linkParts(links[i])
    return [
      part,
      <a key={i} className="chip link-chip" href={links[i]} target="_blank" rel="noreferrer" title={links[i]}>
        <svg className="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={LINK_ICON} />
        </svg>
        <span className="chip-name">
          {host}
          <small>{rest}</small>
        </span>
      </a>
    ]
  })
}

/**
 * `anidado`: lo de un subagente que no se sabe cuál es, suelto en el hilo, va sangrado. Memorizada: mientras el agente
 * escribe, solo se vuelve a dibujar la fila que crece.
 */
const Row = memo(function Row({
  item,
  marca,
  escrito,
  acciones,
  sessionId,
  carpeta,
  enVideo,
  estudio,
  anidado,
  proveedor,
  onAbrir,
  onResponder
}: {
  item: Item
  marca?: Entrega
  /** El primer mensaje, como se escribió (`limpiar`). */
  escrito?: string
  acciones?: AccionesHilo
  sessionId?: string
  carpeta?: string
  enVideo?: boolean
  estudio?: IrAlEstudio
  anidado: boolean
  proveedor: string
  onAbrir(id: string): void
  onResponder?(text: string): Promise<unknown>
}) {
  const t = useTextos('chat')
  const nested = anidado ? 'nested' : ''
  switch (item.kind) {
    case 'user':
      return (
        <div className="user-msg" role="article" aria-label={t.tuMensaje}>
          <div className="bubble">
            {item.estudio && <DeQue estudio={item.estudio} />}
            <Thumbs images={item.images.map((path) => ({ path, src: imageUrl(path) }))} />
            <WithQuotes text={item.text} />
          </div>
          <AccionesMensaje mensaje={{ text: escrito ?? item.text, images: item.images }} acciones={acciones} />
          {marca && <MarcaMensaje entrega={marca} />}
        </div>
      )
    case 'text':
      return (
        <div className={`assistant ${nested}`} role="article" aria-label={anidado ? t.deSubagente : t.elAgente}>
          <Markdown text={item.text} sessionId={sessionId} />
          {item.opciones && <Respuestas opciones={item.opciones} onElegir={onResponder} />}
          {!anidado && !!item.text.trim() && <CopiarRespuesta texto={item.text} opciones={item.opciones} />}
        </div>
      )
    case 'thinking':
      return <Thinking text={item.text} nested={nested} />
    case 'tool':
      if (item.subagente)
        return <FilaSubagente s={item.subagente} proveedor={proveedor} enVideo={enVideo} onAbrir={onAbrir} />
      return <Tool item={item} nested={nested} sessionId={sessionId} carpeta={carpeta} enVideo={enVideo} />
    case 'turn_end': {
      const datos = `${item.ms > 0 ? ` · ${duration(item.ms)}` : ''}${item.costUsd ? ` · $${item.costUsd.toFixed(2)}` : ''}`
      // Es lo que se sabe: el agente acabó su turno. El trabajo puede seguir esperando tu voz, una revisión o la exportación.
      const fin = item.ok ? (
        <div className="turn-end">
          {t.turnoTerminado}
          {datos}
        </div>
      ) : (
        <Fallo item={item} datos={datos} proveedor={proveedor} sessionId={sessionId} onResponder={onResponder} />
      )
      if (!item.cambios) return fin
      return (
        <>
          {fin}
          <FinDeTurno
            cambios={item.cambios}
            escenas={item.escenas}
            sessionId={sessionId}
            estudio={estudio}
            acciones={acciones}
          />
        </>
      )
    }
    case 'info':
      return <div className="info">{enIdioma(item.text, item)}</div>
    case 'arranque':
      return <Arranque texto={t.arrancandoAgente(item.nombre)} desde={item.desde} dura={item.dura} />
  }
})

/** De qué parte del video hablaba el mensaje: lo que el agente recibió con él, sin que el usuario lo escribiera. */
function DeQue({ estudio }: { estudio: ContextoEstudio }) {
  const t = useTextos('chat')
  const de = etiquetaDe(estudio)
  if (!de) return null
  return (
    <span className="user-de-que" title={t.supoDeQue(de.texto)}>
      <Icono de={de.icono} />
      <span>{de.texto}</span>
    </span>
  )
}

/**
 * Las respuestas que el agente propuso a su pregunta, un botón por cada una. Pulsar una le manda su texto, como si lo
 * escribieras. Sin `onElegir` (una pregunta que ya pasó, o el agente trabaja) se ven, pero no se pulsan.
 */
function Respuestas({ opciones, onElegir }: { opciones: string[]; onElegir?(text: string): Promise<unknown> }) {
  const t = useTextos('chat')
  const [elegida, setElegida] = useState<string>()
  const [fallo, setFallo] = useState('')
  return (
    <div className="respuestas" role="group" aria-label={t.respuestas}>
      {opciones.map((o, i) => (
        <button
          key={i}
          className={o === elegida ? 'on' : ''}
          disabled={!onElegir || elegida !== undefined}
          onClick={() => {
            setElegida(o)
            setFallo('')
            onElegir?.(o).catch((e) => (setElegida(undefined), setFallo(mensaje(e))))
          }}
        >
          {o}
        </button>
      ))}
      {fallo && (
        <span className="bad small" role="alert">
          {fallo}
        </span>
      )}
    </div>
  )
}

/**
 * Un turno que acabó mal, dicho en llano; el error tal cual, al pasar el ratón. El último, con el hilo quieto
 * (`onResponder`), dice además qué hacer y deja «Reintentar», que le pide que siga donde se quedó. Todos llevan el símbolo
 * del agente del hilo, que pide una mejora con el error para que no vuelva a pasar. El error habla de ese agente: con
 * Codex, el plan y la cuenta son los de ChatGPT.
 */
function Fallo({
  item,
  datos,
  proveedor,
  sessionId,
  onResponder
}: {
  item: Extract<Item, { kind: 'turn_end' }>
  datos: string
  proveedor: string
  sessionId?: string
  onResponder?(text: string): Promise<unknown>
}) {
  const agente = proveedorDe(proveedor === 'claude' ? '' : `${proveedor}:`)
  const t = useTextos('chat')
  const { reintentar } = useTextos('base')
  const e = errorLlano(item.error, item.caida, agente, item)
  const error = item.error && enIdioma(item.error, item)
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState('')
  return (
    <>
      <div className={`turn-end ${e.tuyo ? '' : 'bad'}`} title={error}>
        {e.titulo}
        {datos}
        {sessionId && (
          <button
            className="pedir-mejora"
            title={t.mejoraDeFallo(NOMBRE_AGENTE[agente])}
            onClick={() =>
              pedirMejora({
                hilo: sessionId,
                cita: [e.titulo, error]
                  .filter((t, i): t is string => !!t && (i === 0 || !e.titulo.toLowerCase().includes(t.toLowerCase())))
                  .join('\n')
              })
            }
          >
            <MarcaAgente de={agente} />
            {t.pedirMejora}
          </button>
        )}
      </div>
      {onResponder && (
        <div className="turn-ayuda">
          <span className={fallo ? 'bad' : ''} role={fallo ? 'alert' : undefined}>
            {fallo || e.ayuda}
          </span>
          {e.reintentar && (
            <button
              className="primary"
              disabled={enviando}
              onClick={() => {
                setEnviando(true)
                setFallo('')
                onResponder(textos('chat').sigue).catch((err) => (setEnviando(false), setFallo(mensaje(err))))
              }}
            >
              {reintentar}
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Thinking({ text, nested = '' }: { text: string; nested?: string }) {
  const { pensando } = useTextos('chat')
  const [open, setOpen] = useState(false)
  if (!text.trim()) return null
  return (
    <div className={`thinking ${nested}`}>
      <button className="link thinking-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <Icono de="siguiente" className="pasos-flecha" /> {pensando}
        </span>
        {!open && <span className="thinking-peek">{text.trim().split('\n').at(-1)}</span>}
      </button>
      {open && <Markdown text={text} />}
    </div>
  )
}
