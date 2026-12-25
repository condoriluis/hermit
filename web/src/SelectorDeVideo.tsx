import { useId, useRef, useState } from 'react'
import { urlPieza } from './archivos'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import type { VideoDelProyecto } from './recortes-datos'

/**
 * Qué video se edita, en una carpeta con varios MP4 terminados (los de «Clips», issue 351): un botón con su cuadro y su
 * nombre, que abre la lista de todos. Va en el transporte de la vista Editor. Con el teclado: las flechas, Inicio y Fin
 * recorren la lista, Intro o espacio elige y Esc la cierra; esas teclas no llegan a los atajos del Editor.
 */
export function SelectorDeVideo(props: {
  videos: VideoDelProyecto[]
  actual?: string
  /** Mientras algo de este video se prepara (un archivo que se importa, sus subtítulos) no se cambia a otro. */
  ocupado: boolean
  onElegir(nombre: string): Promise<void>
}) {
  const { videos, actual, ocupado } = props
  const t = useTextos('linea')
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const [abierta, setAbierta] = useState(false)
  const [abriendo, setAbriendo] = useState(false)
  const elegido = videos.find((v) => v.nombre === actual)

  /** La lista va encima del botón, con el alto que hay hasta arriba. */
  function alAbrir(e: React.ToggleEvent<HTMLDivElement>) {
    const si = e.newState === 'open'
    setAbierta(si)
    const [caja, b] = [lista.current, boton.current?.getBoundingClientRect()]
    if (!si || !caja || !b) return
    caja.style.left = `${Math.max(8, Math.min(b.left, innerWidth - caja.offsetWidth - 8))}px`
    caja.style.bottom = `${innerHeight - b.top + 6}px`
    caja.style.maxHeight = `${b.top - 14}px`
    caja.querySelector<HTMLElement>('[aria-selected=true]')?.focus()
  }

  function teclas(e: React.KeyboardEvent<HTMLDivElement>) {
    e.stopPropagation()
    const opciones = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=option]')]
    const i = opciones.indexOf(document.activeElement as HTMLElement)
    const a = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: opciones.length - 1 }[e.key]
    if (a === undefined) return
    e.preventDefault()
    opciones[Math.max(0, Math.min(a, opciones.length - 1))]?.focus()
  }

  async function elegir(nombre: string) {
    lista.current?.hidePopover()
    boton.current?.focus()
    setAbriendo(true)
    await props.onElegir(nombre)
    setAbriendo(false)
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        className="ghost small rec-videos"
        popoverTarget={id}
        aria-haspopup="listbox"
        aria-expanded={abierta}
        aria-label={t.queVideo(`${actual}`)}
        title={ocupado ? t.otroVideoEspera : t.otroVideo(`${actual}`)}
        disabled={ocupado || abriendo}
      >
        {elegido && <Miniatura video={elegido} />}
        <span className="rec-videos-nombre">{actual}</span>
        <span className="muted mono">
          {videos.findIndex((v) => v.nombre === actual) + 1}/{videos.length}
        </span>
        <Icono de="siguiente" />
      </button>
      <div
        ref={lista}
        id={id}
        popover="auto"
        className="menu rec-videos-lista"
        role="listbox"
        aria-label={t.videosDelProyecto}
        onToggle={alAbrir}
        onKeyDown={teclas}
      >
        {videos.map((v) => (
          <button
            key={v.nombre}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={v.nombre === actual}
            onClick={() => void elegir(v.nombre)}
          >
            {abierta && <Miniatura video={v} />}
            <span className="rec-videos-nombre">{v.nombre}</span>
            {v.nombre === actual && <Icono de="palomita" />}
          </button>
        ))}
      </div>
    </>
  )
}

/** El primer cuadro del MP4: su portada, si la lleva. */
const Miniatura = ({ video }: { video: VideoDelProyecto }) => (
  <img src={`${urlPieza(video.ruta, { t: Math.round(video.t) })}&cuadro`} alt="" />
)
