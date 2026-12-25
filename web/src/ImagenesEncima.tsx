import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import { type CajaDeImagen, cajaDeImagen, enOrdenDeDibujo, type ImagenEncima } from '../../shared/recortes'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import {
  conCaja,
  empujar,
  enMarco,
  enPorcentajes,
  escalar,
  type Esquina,
  type Gesto,
  girar,
  type Guias,
  limitesDe,
  lugarDeGirar,
  type Medida,
  mover,
  nombreDeImagen,
  type Punto
} from './imagenes-encima'
import { iniciarArrastrePuntero } from './LineaDeTiempo'

/**
 * Las imágenes encima del video en el monitor (Spec 15.J2): la capa que las dibuja, entre el video y los textos, y los
 * mandos de la elegida. Las dos ponen cada imagen donde dice `cajaDeImagen`, con el cuadro del tamaño del monitor. Las
 * cuentas de cada gesto están en `imagenes-encima.ts`.
 */

/** Lo que mide el archivo de una imagen como se ve, o `falta` si no está o no se abre. */
export type ArchivoEncima = Medida | 'falta'

/** Lo que el Editor le da al monitor para verlas y cambiarlas. */
export type PropsEncima = {
  imagenes: ImagenEncima[]
  /** Sin datos todavía, `undefined`: la imagen aún no se dibuja. */
  archivoDe(src: string): ArchivoEncima | undefined
  url(src: string): string
  elegida?: string
  /** El imán del Editor está puesto. */
  iman: boolean
  onElegir(id: string | null): void
  /** Un gesto (un arrastre, una flecha apretada) empieza, cambia la imagen y acaba: es un paso de deshacer. */
  onAgarrar(): void
  onCambiar(im: ImagenEncima): void
  onSoltar(): void
}

/** Lo que mide cada archivo, cargándolo una vez. `faltan`: los que el servidor ya no encontró. */
export function useArchivosEncima(imagenes: ImagenEncima[], faltan: ReadonlySet<string>, url: (src: string) => string) {
  const [medidas, setMedidas] = useState<Record<string, ArchivoEncima>>({})
  const pedidas = useRef(new Set<string>())
  useEffect(() => {
    for (const { src } of imagenes) {
      const u = url(src)
      if (faltan.has(src) || pedidas.current.has(u)) continue
      pedidas.current.add(u)
      const img = new Image()
      img.onload = () => setMedidas((m) => ({ ...m, [u]: { ancho: img.naturalWidth, alto: img.naturalHeight } }))
      img.onerror = () => setMedidas((m) => ({ ...m, [u]: 'falta' }))
      img.src = u
    }
  }, [imagenes, faltan, url])
  return useCallback(
    (src: string): ArchivoEncima | undefined => (faltan.has(src) ? 'falta' : medidas[url(src)]),
    [faltan, medidas, url]
  )
}

/** Un archivo que falta ocupa un cuadrado: su proporción ya no se sabe. */
const CUADRADO: Medida = { ancho: 1, alto: 1 }
const medidaDe = (a: ArchivoEncima) => (a === 'falta' ? CUADRADO : a)

const estiloDe = (c: CajaDeImagen): CSSProperties => ({
  width: c.ancho,
  height: c.alto,
  transform: `translate(${c.x - c.ancho / 2}px, ${c.y - c.alto / 2}px) rotate(${c.rotacion}deg)`
})

/** Las imágenes en el segundo `t`, en un cuadro de `marco` píxeles. */
export function CapaImagenes({
  imagenes,
  archivoDe,
  url,
  marco,
  t
}: Pick<PropsEncima, 'imagenes' | 'archivoDe' | 'url'> & { marco: Medida; t: number }) {
  const tx = useTextos('editor')
  return enOrdenDeDibujo(imagenes).map((im) => {
    const archivo = archivoDe(im.src)
    if (!archivo) return null
    const caja = cajaDeImagen(im, t, marco, medidaDe(archivo))
    if (archivo === 'falta')
      return (
        caja && (
          <div key={im.id} className="monitor-imagen falta" style={estiloDe(caja)}>
            <Icono de="alerta" />
            <span>{tx.falta(nombreDeImagen(im))}</span>
          </div>
        )
      )
    // Fuera de su tramo sigue montada, sin verse: al llegar su hora ya está cargada.
    return (
      <img
        key={im.id}
        className="monitor-imagen"
        src={url(im.src)}
        alt=""
        decoding="sync"
        style={caja ? { ...estiloDe(caja), opacity: caja.opacidad } : { visibility: 'hidden' }}
      />
    )
  })
}

const ESQUINAS: Esquina[] = [
  { sx: -1, sy: -1 },
  { sx: 1, sy: -1 },
  { sx: 1, sy: 1 },
  { sx: -1, sy: 1 }
]
/** El cursor de una esquina, según hacia dónde queda con la caja girada. */
const CURSORES = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize']
const cursorDe = ({ sx, sy }: Esquina, rotacion: number) =>
  CURSORES[(((Math.round((rotacion + sx * sy * 45) / 45) % 4) + 4) % 4) as 0 | 1 | 2 | 3]

/** Lo que se mueve el puntero (px) antes de que un clic pase a ser un arrastre. */
const UMBRAL_ARRASTRE = 3
const LEJOS_DE_GIRAR = 22
const FLECHAS: Record<string, Punto> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }
}

/**
 * Las cajas de las imágenes que se ven en pausa. Un clic o Enter elige una; la elegida se mueve arrastrándola, cambia de
 * tamaño por las esquinas (con Shift, sin guardar la proporción) y gira por su mando (con Shift, de 15° en 15°). El imán
 * va a los bordes y al centro del cuadro, y Ctrl (o Cmd) lo apaga. Con el foco en ella, las flechas la mueven un píxel
 * del video, y con Shift, diez. Va fuera del recorte del monitor: los mandos se alcanzan aunque la imagen lo llene.
 */
export function MandosImagen({
  imagenes,
  archivoDe,
  elegida,
  iman,
  onElegir,
  onAgarrar,
  onCambiar,
  onSoltar,
  marco,
  video,
  t
}: PropsEncima & { marco: Medida; video: Medida; t: number }) {
  const tx = useTextos('editor')
  const capa = useRef<HTMLDivElement>(null)
  const [guias, setGuias] = useState<Guias | null>(null)
  const conFlechas = useRef(false)

  const cajas = enOrdenDeDibujo(imagenes).flatMap((im) => {
    const archivo = archivoDe(im.src)
    const medida = archivo && medidaDe(archivo)
    const caja = medida && cajaDeImagen(im, t, marco, medida)
    return medida && caja ? [{ im, medida, caja }] : []
  })
  type Vista = (typeof cajas)[number]
  const suya = cajas.find((v) => v.im.id === elegida)

  /**
   * Un arrastre desde `e`: `gesto` da la caja nueva con lo que se movió el puntero (`d`) desde donde se apretó (`p`), en
   * píxeles del marco con el que empezó.
   */
  function arrastrar(
    e: React.PointerEvent<HTMLElement>,
    { im, medida, caja }: Vista,
    gesto: (d: Punto, o: { mayus: boolean; iman: boolean; p: Punto }) => Gesto
  ) {
    const cuadro = capa.current
    if (e.button !== 0 || !cuadro) return
    e.preventDefault()
    e.stopPropagation()
    cuadro.querySelector<HTMLElement>(`[data-id="${im.id}"]`)?.focus({ preventScroll: true })
    onElegir(im.id)
    const aqui = (ev: { clientX: number; clientY: number }) =>
      enMarco({ x: ev.clientX, y: ev.clientY }, cuadro.getBoundingClientRect(), marco)
    const p = aqui(e)
    let movido = false
    iniciarArrastrePuntero(e.currentTarget, e.pointerId, {
      onMover: (ev) => {
        const q = aqui(ev)
        const d = { x: q.x - p.x, y: q.y - p.y }
        if (!movido) {
          if (Math.hypot(d.x, d.y) <= UMBRAL_ARRASTRE) return
          movido = true
          onAgarrar()
        }
        const g = gesto(d, { mayus: ev.shiftKey, iman: iman && !ev.ctrlKey && !ev.metaKey, p })
        setGuias(enPorcentajes(g.guias, marco))
        onCambiar(conCaja(im, caja, g.caja, marco, medida))
      },
      onFin: () => {
        setGuias(null)
        if (movido) onSoltar()
      }
    })
  }

  /** Mantener una flecha apretada es un solo paso de deshacer: acaba al soltarla, aunque el foco ya esté en otra parte. */
  function agarrarConFlechas() {
    if (conFlechas.current) return
    conFlechas.current = true
    onAgarrar()
    const soltar = (ev: Event) => {
      if (ev instanceof KeyboardEvent && !(ev.key in FLECHAS)) return
      removeEventListener('keyup', soltar)
      removeEventListener('blur', soltar)
      conFlechas.current = false
      onSoltar()
    }
    addEventListener('keyup', soltar)
    addEventListener('blur', soltar)
  }

  function tecla(e: React.KeyboardEvent, im: ImagenEncima) {
    const flecha = e.ctrlKey || e.metaKey || e.altKey ? undefined : FLECHAS[e.key]
    if (flecha) {
      const n = e.shiftKey ? 10 : 1
      onElegir(im.id)
      agarrarConFlechas()
      onCambiar(empujar(im, { x: flecha.x * n, y: flecha.y * n }, video))
    } else if (e.key === 'Escape') onElegir(null)
    else return
    // Aquí las flechas son de la imagen, no del cabezal.
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <div ref={capa} className="mandos-imagenes" style={{ width: marco.ancho, height: marco.alto }}>
      {cajas.map((v) => (
        <button
          key={v.im.id}
          type="button"
          data-id={v.im.id}
          className="caja-imagen"
          aria-pressed={v === suya}
          aria-label={tx.imagenEnMonitor(nombreDeImagen(v.im))}
          style={estiloDe(v.caja)}
          onPointerDown={(e) => arrastrar(e, v, (d, o) => mover(v.caja, d, marco, o.iman))}
          onClick={() => onElegir(v.im.id)}
          onKeyDown={(e) => tecla(e, v.im)}
        />
      ))}
      {/* Los mandos de la elegida, por encima de las demás: su caja sigue en su sitio, y se elige la de delante. */}
      {suya && (
        <div className="mandos-imagen" style={estiloDe(suya.caja)}>
          {ESQUINAS.map((q) => (
            <i
              key={`${q.sx},${q.sy}`}
              className="mando-esquina"
              style={{
                left: q.sx < 0 ? 0 : '100%',
                top: q.sy < 0 ? 0 : '100%',
                cursor: cursorDe(q, suya.caja.rotacion)
              }}
              onPointerDown={(e) =>
                arrastrar(e, suya, (d, o) =>
                  escalar(suya.caja, q, d, {
                    marco,
                    iman: o.iman,
                    libre: o.mayus,
                    limites: limitesDe(suya.im, suya.caja, marco, suya.medida, o.mayus)
                  })
                )
              }
            />
          ))}
          <MandoGirar
            lugar={lugarDeGirar(suya.caja, marco, LEJOS_DE_GIRAR)}
            onPointerDown={(e) =>
              arrastrar(e, suya, (d, { p, mayus }) => girar(suya.caja, p, { x: p.x + d.x, y: p.y + d.y }, mayus))
            }
          />
        </div>
      )}
      {guias?.x.map((x) => (
        <span key={`x${x}`} className="guia-imagen vertical" style={{ left: `${x}%` }} />
      ))}
      {guias?.y.map((y) => (
        <span key={`y${y}`} className="guia-imagen horizontal" style={{ top: `${y}%` }} />
      ))}
    </div>
  )
}

function MandoGirar({
  lugar,
  onPointerDown
}: {
  lugar: Punto
  onPointerDown(e: React.PointerEvent<HTMLElement>): void
}) {
  const tx = useTextos('editor')
  return (
    <i
      className="mando-girar"
      style={{ left: `calc(50% + ${lugar.x}px)`, top: `calc(50% + ${lugar.y}px)` }}
      title={tx.girar}
      onPointerDown={onPointerDown}
    >
      <Icono de="recargar" />
    </i>
  )
}
