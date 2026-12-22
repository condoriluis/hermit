import { type CSSProperties, useEffect, useRef, useState, type KeyboardEvent as TeclaReact } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { deTipo, type Card, type ImagenHecha, type SessionMeta } from '../../shared/types'
import { IDIOMA } from '../../shared/idioma'
import { api } from './api'
import { Confirm } from './Confirm'
import {
  CELDA_PX,
  formaDe as orientacion,
  leerTamano,
  guardarTamano,
  NOMBRE_FORMA,
  NOMBRE_TAMANO,
  TAMANOS_CELDA,
  type Forma as Orientacion,
  type TamanoCelda
} from './estudio-imagenes-tamano'
import { cuentaDeForma, FORMA_INICIAL, type FiltroForma } from './estudio-imagenes-cabecera'
import { Icono } from './Iconos'
import { MetadatosImagen } from './MetadatosImagen'
import { PasarVideo } from './PasarVideo'
import { Galeria, Rejilla, usePiezas } from './Piezas'
import { toast } from './Toast'
import { urlPieza } from './archivos'

/**
 * «Mis imágenes»: las imágenes terminadas de las skills que generan imágenes, del más nuevo al más viejo. Cada tarjeta es
 * su imagen; un clic abre su ficha: la imagen en grande con sus datos y su ruta para copiarla (lo que se le pide al
 * agente). Su ✕ la manda a la Papelera. Se filtran por forma (vertical, horizontal o cuadrada), como en «Mis videos».
 * Las llena la card «Imágenes con IA» (skill `imagenes`); sin ninguna hecha todavía, la galería se ve vacía. Las celdas
 * son las del estudio (`.imagen-galeria` en `Piezas.css`): iguales y cuadradas, del tamaño elegido (`--celda`).
 */
type Forma = FiltroForma
const escribiendo = (e: Event) =>
  e.target instanceof HTMLElement && !!e.target.closest('input, textarea, select, [contenteditable="true"]')
/** El nombre del archivo de una ruta (con \ o con /): el mismo con el que el servidor elige el movimiento del video. */
const base = (ruta: string) => ruta.split(/[\\/]/).pop() ?? ruta

export function MisImagenes({
  cards,
  sessions,
  ocultarVacia = false,
  titulo = 'Mis imágenes',
  onCuenta
}: {
  cards: Card[]
  sessions: SessionMeta[]
  ocultarVacia?: boolean
  titulo?: string
  /** Cuántas hay, para el total de la página que la incrusta; `undefined` mientras se buscan. */
  onCuenta?(n: number | undefined): void
}) {
  const { datos, error } = usePiezas(cards, sessions)
  // La ruta de la que está en la ficha: si la galería se recarga y ya no está, la ficha se cierra sola.
  const [viendo, setViendo] = useState<string | null>(null)
  // Empieza con todas las formas; los botones de forma dejan ver solo las verticales, las horizontales o las cuadradas.
  const [forma, setForma] = useState<Forma>(FORMA_INICIAL)
  // La orientación de cada imagen, cuando su tarjeta la midió al cargarla.
  const [orientadas, setOrientadas] = useState<Record<string, Orientacion>>({})
  // Sola en su página, con su propio control de tamaño; dentro del estudio, el tamaño es el de la página.
  const [tamano, setTamano] = useState(leerTamano)
  const imagenes = datos ? deTipo(datos.piezas, 'imagen') : []
  // La orientación: la que midió la tarjeta al cargar, o la del tamaño que ya mandó el servidor — así el filtro y la
  // clase «ancha» son correctos desde el primer cuadro, sin esperar a que cargue la imagen.
  const orientadaDe = (i: ImagenHecha) =>
    orientadas[i.ruta] ?? (i.ancho && i.alto ? orientacion(i.ancho, i.alto) : undefined)
  // Sin medida (ni del servidor ni de la tarjeta) se enseña en cualquier filtro: al medirla, se coloca sola.
  const enForma = imagenes.filter((i) => {
    const o = orientadaDe(i)
    if (!o || forma === 'todas') return true
    return o === forma
  })
  const indice = viendo ? enForma.findIndex((i) => i.ruta === viendo) : -1
  const actual = indice >= 0 ? enForma[indice] : null
  const pasar = (paso: number) => {
    const j = (indice + paso + enForma.length) % enForma.length
    if (enForma[j]) setViendo(enForma[j].ruta)
  }
  // Las que se pueden pasar a video para las redes (todavía no tienen su `<nombre>-video.mp4`): se marcan con su
  // casilla y «Pasar a video» las convierte una detrás de otra; cada una aparece en «Mis videos».
  const sinVideo = new Set(imagenes.filter((i) => !i.video).map((i) => i.ruta))
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [pasando, setPasando] = useState(false)
  const [fallo, setFallo] = useState('')
  // Antes de pasar a video se pregunta duración y música; con una sola imagen se ve su movimiento y se escucha.
  const [videoDe, setVideoDe] = useState<{ rutas: string[] } | null>(null)
  // La selección es de lo que se ve: con un filtro puesto, el lote y el contador solo cuentan las de esa forma
  // (las marcadas de otra forma siguen marcadas, pero no entran hasta que se vean).
  const seleccion = enForma.filter((i) => marcadas.has(i.ruta) && sinVideo.has(i.ruta))
  // Las que se ven y aún no tienen video: si no hay ninguna, ni el check ni el botón tienen sentido.
  const candidatos = enForma.filter((i) => sinVideo.has(i.ruta))
  const marcar = (ruta: string, on: boolean) =>
    setMarcadas((s) => {
      const n = new Set(s)
      if (on) n.add(ruta)
      else n.delete(ruta)
      return n
    })
  const marcarTodas = (on: boolean) => setMarcadas(on ? new Set(candidatos.map((i) => i.ruta)) : new Set())
  const todas = candidatos.length > 0 && candidatos.every((i) => marcadas.has(i.ruta))
  const pasarMarcadas = async (opcion: {
    conMusica: boolean
    segundos: number
    volumen?: number
    pista?: string
    pistas?: (string | undefined)[]
    modo?: number
    modos?: (number | undefined)[]
  }) => {
    const rutas = videoDe?.rutas ?? seleccion.map((i) => i.ruta)
    const porRuta = new Map(imagenes.map((i) => [i.ruta, i]))
    // `modos` va alineado con las `muestras` del diálogo: las rutas que tienen imagen, en su mismo orden.
    const pares: { ruta: string; i: (typeof imagenes)[number] }[] = []
    for (const ruta of rutas) {
      const i = porRuta.get(ruta)
      if (i) pares.push({ ruta, i })
    }
    setPasando(true)
    setFallo('')
    let hechas = 0
    for (const [k, { ruta, i }] of pares.entries()) {
      try {
        await api('/api/piezas/video', {
          ruta,
          musica: opcion.conMusica,
          pista: opcion.pistas?.[k] ?? opcion.pista,
          segundos: opcion.segundos,
          volumen: opcion.volumen,
          modo: opcion.modos?.[k] ?? opcion.modo
        })
        marcar(i.ruta, false)
        hechas++
      } catch (e) {
        const texto = mensaje(e, 'No pude pasar una imagen a video.')
        setFallo(texto)
        if (hechas)
          toast.error(`Se pasaron ${hechas === 1 ? '1 imagen' : `${hechas} imágenes`} y falló una`, {
            descripcion: texto
          })
        else toast.error(texto)
        break
      }
    }
    setPasando(false)
    if (hechas === pares.length && hechas)
      toast.success(hechas === 1 ? '1 imagen pasada a video' : `${hechas} imágenes pasadas a video`, {
        descripcion: 'Ya están en «Mis videos» para programarlas en tus redes.'
      })
    dispatchEvent(new Event('hermit-videos'))
  }
  // Con error y sin datos se cuentan como ninguna: la página no se queda esperando una respuesta que no llegará.
  const cuantas = datos ? imagenes.length : error ? 0 : undefined
  useEffect(() => onCuenta?.(cuantas), [cuantas, onCuenta])
  // Incrustada en el estudio (`ocultarVacia`): sin imágenes ni error, no ocupa sitio; con error sí se ve.
  if (ocultarVacia && !error && (!datos || imagenes.length === 0)) return null

  // Con un filtro puesto, el conteo habla solo de las que se ven («1 imagen vertical», «4 imágenes cuadradas»).
  const cuenta = datos
    ? forma === 'todas'
      ? `${cuentaDeForma(imagenes.length, forma)}, de la más nueva a la más vieja.`
      : `${cuentaDeForma(enForma.length, forma)}.`
    : !error && 'Buscando las imágenes terminadas…'
  const acciones = imagenes.length > 0 && (
    <>
      <div className="mis-formas" role="group" aria-label="Forma de la imagen">
        <button
          className={`todas${forma === 'todas' ? ' on' : ''}`}
          aria-pressed={forma === 'todas'}
          title="Todas las formas"
          onClick={() => setForma('todas')}
        >
          Todas
        </button>
        {(
          [
            ['vertical', 'Verticales', 'vertical', 'De pie, como un TikTok'],
            ['horizontal', 'Horizontales', 'horizontal', 'Apaisadas, como YouTube'],
            ['cuadrada', 'Cuadradas', 'cuadrada', '1:1, como un post de Facebook']
          ] as const
        ).map(([f, nombre, icono, donde]) => (
          <button
            key={f}
            className={forma === f ? 'on' : ''}
            aria-pressed={forma === f}
            title={`${nombre} · ${donde}`}
            onClick={() => setForma(f)}
          >
            <Icono de={icono} />
          </button>
        ))}
      </div>
      {candidatos.length > 0 && (
        <div className="mis-pasar">
          <label className="mis-todas" title="Marcar todas las que se ven para pasarlas a video">
            <input type="checkbox" checked={todas} onChange={(e) => marcarTodas(e.target.checked)} />
            Marcar todas
          </label>
          <button
            className={`mis-ritmo${seleccion.length ? ' on' : ''}`}
            disabled={pasando || !seleccion.length}
            title="Cada una se vuelve un video con acercamiento suave —de 5 a 20 s, con o sin música— y aparece en «Mis videos» para programarla en tus redes"
            onClick={() => setVideoDe({ rutas: seleccion.map((i) => i.ruta) })}
          >
            <Icono de="video" /> {pasando ? 'Pasando a video…' : `Pasar a video (${seleccion.length})`}
          </button>
        </div>
      )}
    </>
  )
  const contenido = (
    <>
      {error && <p className="bad small">{error}</p>}
      {fallo && <p className="bad small">{fallo}</p>}
      {!datos ? null : enForma.length ? (
        <Rejilla key={forma} items={enForma} clase="imagen-galeria">
          {(i) => (
            <ImagenDe
              key={i.ruta}
              imagen={i}
              estilo={cards.find((c) => c.id === i.cardId)?.title}
              orientacion={orientadaDe(i)}
              onMedir={(o) => setOrientadas((t) => (t[i.ruta] === o ? t : { ...t, [i.ruta]: o }))}
              onVer={() => setViendo(i.ruta)}
              marcada={marcadas.has(i.ruta)}
              onMarcar={(on) => marcar(i.ruta, on)}
            />
          )}
        </Rejilla>
      ) : (
        <p className="estilo-vacio">
          {imagenes.length
            ? 'Aún no hay imágenes de esa forma.'
            : 'Aún no hay imágenes. Cada una sale aquí en cuanto su skill la genera.'}
        </p>
      )}
      {/* Sin `key`: la ficha no se desmonta al pasar de una imagen a otra (como la de un modelo 3D); solo cambia la foto y los datos. */}
      {actual && (
        <FotoDialogo
          imagen={actual}
          total={enForma.length}
          cards={cards}
          onCerrar={() => setViendo(null)}
          onPaso={pasar}
        />
      )}
      {videoDe &&
        (() => {
          const una = videoDe.rutas.length === 1 ? imagenes.find((i) => i.ruta === videoDe.rutas[0]) : undefined
          // En lote, cada imagen con su mini-animación (cada una elige su movimiento por su nombre, como en el mp4).
          const muestras =
            videoDe.rutas.length > 1
              ? videoDe.rutas
                  .map((ruta) => {
                    const i = imagenes.find((x) => x.ruta === ruta)
                    return i
                      ? {
                          src: urlPieza(ruta, { t: Math.round(i.t) }),
                          nombre: base(ruta)
                        }
                      : undefined
                  })
                  .filter((m): m is { src: string; nombre: string } => !!m)
              : undefined
          return (
            <PasarVideo
              key={videoDe.rutas.join('|')}
              titulo={
                videoDe.rutas.length === 1
                  ? 'Pasar a video'
                  : `Pasar ${videoDe.rutas.length === 1 ? '1 imagen' : `${videoDe.rutas.length} imágenes`} a video`
              }
              muestra={
                una
                  ? {
                      src: urlPieza(una.ruta, { t: Math.round(una.t) }),
                      nombre: base(una.ruta)
                    }
                  : undefined
              }
              muestras={muestras}
              audio={una ? (seg) => `/api/piezas/musica?ruta=${encodeURIComponent(una.ruta)}&seg=${seg}` : undefined}
              onConfirm={pasarMarcadas}
              onClose={() => setVideoDe(null)}
            />
          )
        })()}
    </>
  )
  // Incrustada en el estudio (`ocultarVacia`): es una sección más de la página, sin su propia página `.galeria` —
  // el encabezado baja a h2 y la retícula usa el mismo aire que las tarjetas del estudio.
  if (ocultarVacia)
    return (
      <section className="galeria-seccion">
        <header className="galeria-head">
          <div>
            <h2>{titulo}</h2>
            <p className="muted">{cuenta}</p>
          </div>
          {acciones && <div className="galeria-acciones">{acciones}</div>}
        </header>
        {contenido}
      </section>
    )
  return (
    <Galeria
      titulo={titulo}
      cuenta={cuenta}
      acciones={
        imagenes.length > 0 && (
          <>
            {acciones}
            <TamanoCeldas
              tamano={tamano}
              onCambio={(t) => {
                setTamano(t)
                guardarTamano(t)
              }}
            />
          </>
        )
      }
    >
      <div className="imagen-tamano" style={{ '--celda': `${CELDA_PX[tamano]}px` } as CSSProperties}>
        {contenido}
      </div>
    </Galeria>
  )
}

/**
 * El tamaño de las celdas: pequeñas, medianas o grandes. Cada botón dibuja un cuadrado de su tamaño; el elegido queda
 * marcado (`aria-pressed`) y se recuerda en esta computadora (`estudio-imagenes-tamano.ts`).
 */
export function TamanoCeldas({ tamano, onCambio }: { tamano: TamanoCelda; onCambio(t: TamanoCelda): void }) {
  return (
    <div className="mis-formas imagen-tamanos" role="group" aria-label="Tamaño de las miniaturas">
      {TAMANOS_CELDA.map((t) => (
        <button
          key={t}
          type="button"
          className={tamano === t ? 'on' : ''}
          aria-pressed={tamano === t}
          aria-label={NOMBRE_TAMANO[t]}
          title={NOMBRE_TAMANO[t]}
          onClick={() => onCambio(t)}
        >
          <Icono de="cuadrada" className={`ico imagen-tamano-${t}`} />
        </button>
      ))}
    </div>
  )
}

/**
 * Una imagen terminada, en su celda: la imagen entera, su forma en el sello y, encima, la casilla para pasarla a video
 * (arriba a la izquierda) y sus acciones (arriba a la derecha, al pasar el ratón o con el foco). Debajo, su título y
 * «Estilo · fecha». Un clic abre su ficha (`onVer`); la papelera la manda a la Papelera. `onMedir` le dice a la galería
 * su orientación.
 */
function ImagenDe({
  imagen,
  estilo,
  orientacion: orientada,
  onMedir,
  onVer,
  marcada,
  onMarcar
}: {
  imagen: ImagenHecha
  estilo?: string
  orientacion?: Orientacion
  onMedir(o: Orientacion): void
  onVer(): void
  marcada: boolean
  onMarcar(on: boolean): void
}) {
  const [borrar, setBorrar] = useState(false)
  // La celda pide la imagen en pequeño (`&previa`, un WebP de 400 px de alto); la entera queda para la ficha y las
  // descargas. Si la pequeña falla, va la entera.
  const [entera, setEntera] = useState(false)
  const src = urlPieza(imagen.ruta, { t: Math.round(imagen.t), previa: !entera })
  return (
    <article className="imagen-celda">
      <div className="imagen-celda-marco">
        <button type="button" className="imagen-celda-ver" aria-label={`Ver imagen: ${imagen.titulo}`} onClick={onVer}>
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setEntera(true)}
            onLoad={(e) => {
              const i = e.currentTarget
              if (i.naturalWidth && i.naturalHeight) onMedir(orientacion(i.naturalWidth, i.naturalHeight))
            }}
          />
        </button>
        {orientada && <span className="video-forma">{NOMBRE_FORMA[orientada]}</span>}
        {!imagen.video && (
          <input
            type="checkbox"
            className="imagen-check"
            checked={marcada}
            title="Pasarla a video para las redes"
            aria-label={`Pasar «${imagen.titulo}» a video`}
            onChange={(e) => onMarcar(e.target.checked)}
          />
        )}
        <div className="imagen-herramientas" role="toolbar" aria-label="Acciones de la imagen">
          <a
            href={urlPieza(imagen.ruta, { t: Math.round(imagen.t) })}
            download={base(imagen.ruta)}
            aria-label="Descargar imagen"
            title="Descargar imagen"
          >
            <Icono de="descargar" />
          </a>
          <button
            type="button"
            className="peligro"
            aria-label="Borrar imagen"
            title="Borrar imagen (va a la Papelera)"
            onClick={() => setBorrar(true)}
          >
            <Icono de="basura" />
          </button>
        </div>
      </div>
      <div className="imagen-celda-pie">
        <span className="imagen-celda-titulo" title={imagen.titulo}>
          {imagen.titulo}
        </span>
        <MetadatosImagen imagen={{ creada: imagen.t }} quien={estilo} corta />
      </div>
      {borrar && (
        <Confirm
          title={`¿Borrar «${imagen.titulo}»?`}
          action="Borrar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={async () => {
            await api('/api/piezas/borrar', { ruta: imagen.ruta })
            dispatchEvent(new Event('hermit-videos'))
          }}
        >
          La imagen va a la Papelera de reciclaje, de donde puedes recuperarla. Lo demás de su carpeta se queda.
        </Confirm>
      )}
    </article>
  )
}

/**
 * La ficha de una imagen, como la de un modelo 3D: la imagen en grande a la izquierda y sus datos a la derecha — el
 * estilo que la hizo, su archivo, su tamaño, su fecha y su ruta completa, que es lo que se copia para pedírsela al
 * agente. Esc y el fondo la cierran, ← y → pasan a la de al lado y Tab no sale de ella. «Abrir su hilo» lleva a su
 * sesión cuando la tiene.
 */
function FotoDialogo({
  imagen,
  total,
  cards,
  onCerrar,
  onPaso
}: {
  imagen: ImagenHecha
  total: number
  cards: Card[]
  onCerrar(): void
  onPaso(paso: number): void
}) {
  const [copiado, setCopiado] = useState(false)
  const [copiadoPrompt, setCopiadoPrompt] = useState(false)
  // Su video para las redes: el que ya tenía al abrir la ficha, o el que acaba de salir al pasarlo.
  const [hecho, setHecho] = useState<string>()
  const [pasando, setPasando] = useState(false)
  const [fallo, setFallo] = useState('')
  const [opcionesVideo, setOpcionesVideo] = useState(false)
  const video = imagen.video ?? hecho
  const dialogo = useRef<HTMLDivElement>(null)
  const estilo = cards.find((c) => c.id === imagen.cardId)?.title
  const tamano = imagen.ancho && imagen.alto ? `${imagen.ancho} × ${imagen.alto} px` : '—'
  const fecha = new Date(imagen.t).toLocaleString(IDIOMA, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
  const src = urlPieza(imagen.ruta, { t: Math.round(imagen.t) })

  useEffect(() => {
    if (!copiado) return
    const t = setTimeout(() => setCopiado(false), 1600)
    return () => clearTimeout(t)
  }, [copiado])
  useEffect(() => {
    if (!copiadoPrompt) return
    const t = setTimeout(() => setCopiadoPrompt(false), 1600)
    return () => clearTimeout(t)
  }, [copiadoPrompt])
  // Al abrir, el foco entra a la ficha: lo que se teclea ya no va a la rejilla de atrás.
  useEffect(() => {
    const cuadro = requestAnimationFrame(() => dialogo.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(cuadro)
  }, [])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
      else if (!escribiendo(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'ArrowRight') onPaso(1)
        else if (e.key === 'ArrowLeft') onPaso(-1)
      }
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [onPaso])
  /** Lo que toma el foco en la ficha, en orden. */
  const enfocables = () =>
    [...(dialogo.current?.querySelectorAll<HTMLElement>('button, [href], select, input, [tabindex="0"]') ?? [])].filter(
      (x) => x.offsetParent
    )
  /** Tab da la vuelta dentro de la ficha, sin salir a la rejilla de atrás. */
  function sinSalir(e: TeclaReact<HTMLDivElement>) {
    if (e.key !== 'Tab' || !dialogo.current) return
    const hay = enfocables()
    if (!hay.length) return
    const i = hay.indexOf(document.activeElement as HTMLElement)
    const j = e.shiftKey ? (i <= 0 ? hay.length - 1 : i - 1) : i < 0 || i === hay.length - 1 ? 0 : i + 1
    e.preventDefault()
    hay[j].focus()
  }
  const copiar = () =>
    navigator.clipboard.writeText(imagen.ruta).then(
      () => setCopiado(true),
      () => {}
    )
  const copiarPrompt = () =>
    imagen.prompt
      ? navigator.clipboard.writeText(imagen.prompt).then(
          () => setCopiadoPrompt(true),
          () => {}
        )
      : undefined
  // La imagen se vuelve un video con acercamiento suave (`<nombre>-video.mp4`, de 5 a 20 s): entra en «Mis videos»
  // y se programa en las redes como cualquier video, con su texto y hashtags. Antes se elige duración y música.
  const pasarAVideo = async (opcion: {
    conMusica: boolean
    segundos: number
    volumen?: number
    pista?: string
    modo?: number
  }) => {
    setPasando(true)
    setFallo('')
    try {
      const r = await api<{ video: string }>('/api/piezas/video', {
        ruta: imagen.ruta,
        musica: opcion.conMusica,
        pista: opcion.pista,
        segundos: opcion.segundos,
        volumen: opcion.volumen,
        modo: opcion.modo
      })
      setHecho(r.video)
      toast.success('Imagen pasada a video', { descripcion: 'Ya está en «Mis videos» para programarla en tus redes.' })
      dispatchEvent(new Event('hermit-videos'))
    } catch (e) {
      const texto = mensaje(e, 'No pude pasar la imagen a video.')
      setFallo(texto)
      toast.error(texto)
    } finally {
      setPasando(false)
    }
  }
  // Solo cierra un clic que empezó y acabó en el velo: soltar fuera una selección de texto no la cierra.
  const desdeElVelo = useRef(false)

  return (
    <div
      className="pieza-velo"
      onPointerDown={(e) => (desdeElVelo.current = e.target === e.currentTarget)}
      onClick={(e) => desdeElVelo.current && e.target === e.currentTarget && onCerrar()}
    >
      <div
        ref={dialogo}
        className="pieza-dialogo"
        role="dialog"
        aria-modal="true"
        aria-label={imagen.titulo}
        tabIndex={-1}
        onKeyDown={sinSalir}
      >
        <div className="pieza-dialogo-img">
          <img src={src} alt={imagen.titulo} />
          {total > 1 && (
            <>
              <button
                className="pieza-paso izq"
                title="La anterior (←)"
                aria-label="La anterior"
                onClick={() => onPaso(-1)}
              >
                <Icono de="anterior" />
              </button>
              <button
                className="pieza-paso der"
                title="La siguiente (→)"
                aria-label="La siguiente"
                onClick={() => onPaso(1)}
              >
                <Icono de="siguiente" />
              </button>
            </>
          )}
          <button className="pieza-cerrar" title="Cerrar (Esc)" aria-label="Cerrar" onClick={onCerrar}>
            <Icono de="cerrar" />
          </button>
        </div>
        <div className="pieza-dialogo-texto">
          <h2>{imagen.titulo}</h2>
          <dl className="pieza-datos">
            <dt>Estilo</dt>
            <dd>{estilo ?? '—'}</dd>
            <dt>Archivo</dt>
            <dd>
              <code>{imagen.archivo}</code>
            </dd>
            <dt>Tamaño</dt>
            <dd>{tamano}</dd>
            <dt>Fecha</dt>
            <dd>{fecha}</dd>
            <dt>Ruta</dt>
            <dd>
              <code>{imagen.ruta}</code>
            </dd>
            {imagen.prompt && (
              <>
                <dt>Prompt</dt>
                <dd>
                  <div className="pieza-prompt-caixa">
                    <pre className="pieza-prompt">{imagen.prompt}</pre>
                    <button className={`pieza-prompt-copiar${copiadoPrompt ? ' copiado' : ''}`} onClick={copiarPrompt}>
                      <Icono de={copiadoPrompt ? 'palomita' : 'copiar'} />
                      {copiadoPrompt ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </dd>
              </>
            )}
          </dl>
          <div className="pieza-dialogo-acciones">
            {video ? (
              <button
                className="pieza-accion principal"
                title="Se programa en TikTok e Instagram desde «Mis videos», con su texto y hashtags"
                onClick={() => {
                  location.hash = '/mis-videos/imagenes'
                  onCerrar()
                }}
              >
                <Icono de="video" />
                Ver su video en Mis videos
              </button>
            ) : (
              <button
                className="pieza-accion"
                disabled={pasando}
                title="Un video con acercamiento suave, de 5 a 20 s y con o sin música: aparece en «Mis videos» para programarlo en tus redes"
                onClick={() => setOpcionesVideo(true)}
              >
                <Icono de="video" />
                {pasando ? 'Pasando a video…' : 'Pasar a video para redes'}
              </button>
            )}
            {fallo && <p className="bad small">{fallo}</p>}
            {opcionesVideo && (
              <PasarVideo
                key={imagen.ruta}
                titulo="Pasar a video"
                muestra={{ src, nombre: base(imagen.ruta) }}
                audio={(seg) => `/api/piezas/musica?ruta=${encodeURIComponent(imagen.ruta)}&seg=${seg}`}
                onConfirm={pasarAVideo}
                onClose={() => setOpcionesVideo(false)}
              />
            )}
            <button className="pieza-accion" onClick={copiar}>
              <Icono de={copiado ? 'palomita' : 'copiar'} />
              {copiado ? 'Copiada' : 'Copiar ruta'}
            </button>
            {imagen.sessionId && (
              <button
                className="pieza-accion principal"
                onClick={() => {
                  location.hash = `/s/${imagen.sessionId}/${encodeURIComponent(imagen.archivo)}`
                  onCerrar()
                }}
              >
                <Icono de="hilo" />
                Abrir su hilo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
