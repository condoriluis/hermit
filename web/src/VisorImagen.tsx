import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IDIOMA } from '../../shared/idioma'
import { NOMBRE_MAXIMO } from './biblioteca-imagenes'
import { textoImagenes } from './estudio-imagenes-cabecera'
import { NOMBRE_FORMA } from './estudio-imagenes-tamano'
import { Icono, type NombreIcono } from './Iconos'
import './VisorImagen.css'

/**
 * El visor de la biblioteca de Imágenes (`MisImagenes.tsx`): la imagen entera, ajustada a la ventana sobre el fondo
 * oscuro, y a su lado sus datos y sus acciones. ← y → pasan a la anterior y a la siguiente de la lista filtrada y
 * ordenada (la biblioteca pide otra página si hace falta), Esc lo cierra y Tab no sale de él. Lo de las del estudio y
 * lo de las de los chats se ve igual: quien lo abre le da los datos y la lista de acciones. «Renombrar» cambia el título
 * por un campo (`CampoNombre`, el mismo de la tarjeta): Intro guarda, Esc deja el de antes sin cerrar el visor.
 */

/** Una acción de una imagen: la misma lista sirve al menú de la tarjeta y al visor. */
export interface AccionImagen {
  clave: string
  texto: string
  icono: NombreIcono
  /** Con `href`, un enlace de descarga; si no, un botón. */
  href?: string
  descarga?: string
  peligro?: boolean
  desactivada?: boolean
  /** Solo en el menú de la tarjeta (en el visor ya se está viendo, o no hace falta). */
  soloMenu?: boolean
  hacer?(): void
}

export interface DatosVisor {
  clave: string
  /** Su nombre: el que le pusieron, o su prompt (estudio) o su título (chats). */
  titulo: string
  prompt?: string
  /** La imagen entera y su miniatura, que se ve mientras la entera llega. */
  src: string
  mini: string
  origen: 'estudio' | 'chat'
  fecha: number
  editada?: boolean
  modelo?: string
  estilo?: string
  forma?: keyof typeof NOMBRE_FORMA
  ancho?: number
  alto?: number
}

const fecha = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'long', timeStyle: 'short' })
const escribiendo = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && !!e.target.closest('input, textarea, select, [contenteditable="true"]')

/**
 * El campo para renombrar una imagen, en su tarjeta o en el visor: empieza con el nombre de ahora, seleccionado. Intro
 * o salir de él guardan (`onFin(texto)`); Esc deja el de antes (`onFin(null)`) y no cierra nada más. Salvo Tab, las
 * teclas no llegan a la rejilla ni al visor.
 */
export function CampoNombre({
  inicial,
  className,
  onFin
}: {
  inicial: string
  className: string
  onFin(texto: string | null): void
}) {
  const [texto, setTexto] = useState(inicial.slice(0, NOMBRE_MAXIMO))
  const campo = useRef<HTMLInputElement>(null)
  const hecho = useRef(false)
  const fin = (valor: string | null) => {
    if (hecho.current) return
    hecho.current = true
    onFin(valor)
  }
  useEffect(() => {
    campo.current?.focus({ preventScroll: true })
    campo.current?.select()
  }, [])
  return (
    <input
      ref={campo}
      className={className}
      type="text"
      value={texto}
      maxLength={NOMBRE_MAXIMO}
      aria-label="Nombre de la imagen"
      title="Intro guarda, Esc lo deja como estaba"
      onChange={(e) => setTexto(e.target.value)}
      onKeyDown={(e) => {
        // Tab sigue su camino (el visor no deja salir el foco); lo demás es del campo.
        if (e.key !== 'Tab') e.stopPropagation()
        if (e.key === 'Enter') {
          e.preventDefault()
          fin(texto)
        } else if (e.key === 'Escape') {
          e.preventDefault()
          fin(null)
        }
      }}
      onBlur={() => fin(texto)}
    />
  )
}

export function VisorImagen({
  imagen,
  posicion,
  total,
  anterior,
  siguiente,
  vecinas,
  acciones,
  foco,
  renombrando,
  onRenombrar,
  onPaso,
  onCerrar
}: {
  imagen: DatosVisor
  /** Su lugar en la lista (desde 0) y cuántas hay; -1 si no está en ella (un filtro la deja fuera). */
  posicion: number
  total?: number
  anterior: boolean
  siguiente: boolean
  /** Las enteras de la anterior y la siguiente (una por línea), para pedirlas antes de que hagan falta. */
  vecinas: string
  acciones: AccionImagen[]
  /** Cambia cuando el foco tiene que volver al visor (al cerrar un diálogo que se abrió encima). */
  foco?: number
  /** El título es un campo para renombrarla; al terminar, `onRenombrar` con el texto (`null`: se dejó como estaba). */
  renombrando?: boolean
  onRenombrar?(texto: string | null): void
  onPaso(paso: 1 | -1): void
  onCerrar(): void
}) {
  const dialogo = useRef<HTMLDivElement>(null)
  const idTitulo = useId()
  // El tamaño real, si la lista no lo trae: lo mide la imagen entera al llegar.
  const [medida, setMedida] = useState<{ clave: string; ancho: number; alto: number }>()
  const [lista, setLista] = useState<string>()
  const ancho = imagen.ancho ?? (medida?.clave === imagen.clave ? medida.ancho : undefined)
  const alto = imagen.alto ?? (medida?.clave === imagen.clave ? medida.alto : undefined)

  // Al abrir, al pasar de imagen y al volver de un diálogo, el foco va al visor: las flechas ya no van a la rejilla.
  // biome-ignore lint/correctness/useExhaustiveDependencies: se vuelve a enfocar a propósito al cambiar de imagen o de foco.
  useEffect(() => {
    const cuadro = requestAnimationFrame(() => {
      if (!dialogo.current?.contains(document.activeElement)) dialogo.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(cuadro)
  }, [imagen.clave, foco])

  // La anterior y la siguiente se piden ya: al pasar, se ven sin esperar.
  useEffect(() => {
    for (const src of vecinas.split('\n').filter(Boolean)) new Image().src = src
  }, [vecinas])

  /** Lo que toma el foco en el visor, en orden. */
  const enfocables = () =>
    [...(dialogo.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href]') ?? [])].filter(
      (x) => x.offsetParent
    )
  function tecla(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCerrar()
      return
    }
    if (e.key === 'Tab') {
      // Tab da la vuelta dentro del visor, sin salir a la página de atrás.
      const hay = enfocables()
      if (!hay.length) return
      const i = hay.indexOf(document.activeElement as HTMLElement)
      const j = e.shiftKey ? (i <= 0 ? hay.length - 1 : i - 1) : i < 0 || i === hay.length - 1 ? 0 : i + 1
      e.preventDefault()
      hay[j].focus()
      return
    }
    if (escribiendo(e) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'ArrowRight' && siguiente) {
      e.preventDefault()
      onPaso(1)
    } else if (e.key === 'ArrowLeft' && anterior) {
      e.preventDefault()
      onPaso(-1)
    }
  }

  const visibles = acciones.filter((a) => !a.soloMenu)
  // Con un nombre puesto, el prompt (o el de su skill) se sigue leyendo debajo.
  const sinNombre = imagen.origen === 'estudio' && imagen.titulo === imagen.prompt
  const prompt = imagen.prompt && imagen.prompt !== imagen.titulo ? imagen.prompt : undefined
  const nombre =
    posicion >= 0 && total ? `Imagen ${(posicion + 1).toLocaleString(IDIOMA)} de ${textoImagenes(total)}` : 'Imagen'
  const datos: [string, string][] = [
    ...(imagen.modelo ? [['Modelo', imagen.modelo] as [string, string]] : []),
    ...(imagen.estilo ? [['Estilo', imagen.estilo] as [string, string]] : []),
    [imagen.editada ? 'Editada' : 'Creada', fecha.format(new Date(imagen.fecha))],
    ['Tamaño', ancho && alto ? `${ancho} × ${alto} px` : '—'],
    ['Forma', imagen.forma ? NOMBRE_FORMA[imagen.forma] : '—'],
    ['Origen', imagen.origen === 'estudio' ? 'Estudio' : 'De un chat']
  ]

  return createPortal(
    <div
      ref={dialogo}
      className="visor-imagen"
      role="dialog"
      aria-modal="true"
      aria-label={nombre}
      aria-describedby={idTitulo}
      tabIndex={-1}
      onKeyDown={tecla}
    >
      <div className="visor-escena">
        <span className="visor-contador" aria-hidden="true">
          {posicion >= 0 && total ? `${(posicion + 1).toLocaleString(IDIOMA)} / ${total.toLocaleString(IDIOMA)}` : ''}
        </span>
        <img className="visor-mini" src={imagen.mini} alt="" aria-hidden="true" key={`m${imagen.clave}`} />
        <img
          key={imagen.clave}
          className="visor-entera"
          src={imagen.src}
          alt={imagen.titulo}
          data-lista={lista === imagen.clave || undefined}
          onLoad={(e) => {
            const i = e.currentTarget
            setLista(imagen.clave)
            if (i.naturalWidth && i.naturalHeight)
              setMedida({ clave: imagen.clave, ancho: i.naturalWidth, alto: i.naturalHeight })
          }}
        />
        <button
          type="button"
          className="visor-paso visor-anterior"
          disabled={!anterior}
          aria-label="Imagen anterior"
          title="Anterior (←)"
          onClick={() => onPaso(-1)}
        >
          <Icono de="anterior" />
        </button>
        <button
          type="button"
          className="visor-paso visor-siguiente"
          disabled={!siguiente}
          aria-label="Imagen siguiente"
          title="Siguiente (→)"
          onClick={() => onPaso(1)}
        >
          <Icono de="siguiente" />
        </button>
      </div>
      <aside className="visor-panel" aria-label="Detalles de la imagen">
        <div className="visor-panel-cabecera">
          <span className="visor-panel-rotulo">{sinNombre ? 'Prompt' : 'Nombre'}</span>
          <button type="button" className="visor-cerrar" aria-label="Cerrar" title="Cerrar (Esc)" onClick={onCerrar}>
            <Icono de="cerrar" />
          </button>
        </div>
        {renombrando ? (
          <CampoNombre
            key={imagen.clave}
            inicial={imagen.titulo}
            className="visor-nombre"
            onFin={(texto) => {
              onRenombrar?.(texto)
              requestAnimationFrame(() =>
                dialogo.current?.querySelector<HTMLElement>('[data-accion="renombrar"]')?.focus()
              )
            }}
          />
        ) : (
          <h2 id={idTitulo} className="visor-titulo">
            {imagen.titulo}
          </h2>
        )}
        {prompt && (
          <div className="visor-prompt">
            <span className="visor-panel-rotulo">Prompt</span>
            <p>{prompt}</p>
          </div>
        )}
        <dl className="visor-datos">
          {datos.map(([dt, dd]) => (
            <div key={dt}>
              <dt>{dt}</dt>
              <dd>{dd}</dd>
            </div>
          ))}
        </dl>
        <div className="visor-acciones">
          {visibles.map((a) =>
            a.href ? (
              <a key={a.clave} className="visor-accion" href={a.href} download={a.descarga ?? true}>
                <Icono de={a.icono} />
                {a.texto}
              </a>
            ) : (
              <button
                key={a.clave}
                type="button"
                className={`visor-accion${a.peligro ? ' peligro' : ''}`}
                data-accion={a.clave}
                disabled={a.desactivada}
                onClick={a.hacer}
              >
                <Icono de={a.icono} />
                {a.texto}
              </button>
            )
          )}
        </div>
      </aside>
    </div>,
    document.body
  )
}
