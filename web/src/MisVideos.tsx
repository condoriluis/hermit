import { type ReactNode, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { deTipo, type Card, NAVEGADOR_REDES, type SessionMeta, type VideoHecho } from '../../shared/types'
import { api } from './api'
import { Icon } from './Composer'
import { compartirVideo } from './Comunidad'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { Galeria, Rejilla, usePiezas } from './Piezas'
import { Ritmos } from './Ritmos'
import { abrirNavegador, BotonNavegador } from './Navegador'
import { YoutubeBoton } from './Youtube'
import { YoutubeLote } from './YoutubeProgramar'
import { CalendarioYoutube } from './YoutubeCalendario'
import { CalendarioRedes, type EstadoRedes, estadoEnRedes, Marcas, ResumenRedes } from './Redes' // redes
import { urlPieza } from './archivos'
import { emitir } from './senales'

/**
 * «Mis videos»: los videos terminados de todos los estilos, del más nuevo al más viejo, con un filtro por estilo (el
 * elegido va en el hash). Las piezas llegan con las marcas de redes (`usePiezas`), y las tarjetas son las de la galería
 * de cada estilo (`VideoDe`). Lo que es de los videos (el filtro por estilo, las redes, YouTube, el ritmo) vive aquí.
 */
export function MisVideos({
  cards,
  sessions,
  estilo,
  onEstilo
}: {
  cards: Card[]
  sessions: SessionMeta[]
  estilo?: string
  onEstilo(id?: string): void
}) {
  const { datos, error, otraVuelta } = usePiezas(cards, sessions)
  // Lo que falló al tocar una marca de redes (reintentar, descartar).
  const [fallo, setFallo] = useState('')
  // El video de una carpeta de fuera, sin hilo que abrir, se ve en grande.
  const [viendo, setViendo] = useState<string | null>(null)
  const [eliminar, setEliminar] = useState(false) // redes
  // El panel de «Ritmo de publicación», abierto o no.
  const [ritmo, setRitmo] = useState(false)
  // redes: con un estado elegido en el resumen (los que faltan, los que fallaron…), solo esos.
  const [porEstado, setPorEstado] = useState<EstadoRedes | null>(null)
  // La forma del video: vertical (TikTok, Reels, Shorts), horizontal (YouTube) o todas. Vertical es lo de todos los días.
  const [forma, setForma] = useState<'todas' | 'vertical' | 'horizontal'>('vertical')

  const videos = datos ? deTipo(datos.piezas, 'video') : []
  const cuantos = new Map<string, number>()
  for (const v of videos) cuantos.set(v.cardId, (cuantos.get(v.cardId) ?? 0) + 1)
  const conVideos = cards.filter((c) => cuantos.has(c.id))
  // Un estilo que ya no tiene videos es como «Todos».
  const filtro = estilo && cuantos.has(estilo) ? estilo : undefined
  const vistos = filtro ? videos.filter((v) => v.cardId === filtro) : videos
  // Sin forma leída (`vertical` undefined) se cuenta como vertical: es lo que sale en TikTok, Reels y Shorts.
  const enForma = vistos.filter((v) =>
    forma === 'todas' ? true : forma === 'horizontal' ? v.vertical === false : v.vertical !== false
  )
  // Las redes llevan verticales y, solo en Facebook, cuadrados: en «Horizontales» (donde caen los cuadrados) el resumen
  // y el calendario se muestran si hay alguno de esos entre los que se ven; los horizontales de verdad (YouTube) no
  // tienen marcas de redes.
  const redesAplican = forma !== 'horizontal' || !!enForma.some((v) => datos?.redes?.verticales.includes(v.ruta))
  // Un estado que ya no tiene videos (los arreglaste) es como ninguno. Sin redes aplicables, el estado elegido se ignora.
  const enEstado =
    redesAplican && porEstado && datos?.redes
      ? enForma.filter((v) => estadoEnRedes(datos.redes!, v.ruta) === porEstado)
      : []
  const enRejilla = enEstado.length ? enEstado : enForma
  // redes: los que se ven y ya están en todas las redes conectadas. Su archivo sobra en el disco.
  const programados = enForma.filter((v) => datos?.redes?.programados?.includes(v.ruta))
  // redes: mientras Hermit sube a TikTok, su navegador se ve a la derecha (`ConNavegadorRedes`); al acabar la cola, se
  // esconde. Entre un video y el siguiente no se cierra. Si lo escondes tú, sigue escondido.
  const enNavegador = !!datos?.redes?.enNavegador
  // La página de la cuenta que sube ahora (la principal es `redes`; otra cuenta de TikTok, `redes:<cuenta>`).
  const hiloRedes = datos?.redes?.hiloNavegador ?? NAVEGADOR_REDES
  const abrio = useRef(false)
  useEffect(() => {
    if (enNavegador) {
      abrio.current = true
      return void abrirNavegador(hiloRedes, true)
    }
    if (!abrio.current) return
    const t = setTimeout(() => ((abrio.current = false), abrirNavegador(hiloRedes, false)), 5000)
    return () => clearTimeout(t)
  }, [enNavegador, hiloRedes])

  return (
    <Galeria
      titulo="Mis videos"
      cuenta={
        datos
          ? `${videos.length === 1 ? '1 video terminado' : `${videos.length} videos terminados`} de todos tus estilos, del más nuevo al más viejo.`
          : !error && 'Buscando los videos terminados…'
      }
      acciones={
        <>
          {videos.length > 0 && (
            <div className="mis-formas" role="group" aria-label="Forma del video">
              <button
                className={`todas${forma === 'todas' ? ' on' : ''}`}
                aria-pressed={forma === 'todas'}
                title="Todos los videos"
                onClick={() => setForma('todas')}
              >
                Todas
              </button>
              {(
                [
                  ['vertical', 'Verticales', 'vertical', 'TikTok, Reels y Shorts'],
                  ['horizontal', 'Horizontales', 'horizontal', 'YouTube y videos no verticales']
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
          )}
          <button
            className={`mis-ritmo${ritmo ? ' on' : ''}`}
            aria-expanded={ritmo}
            title="Cuántos videos salen y cada cuántos días, en TikTok, Instagram y YouTube"
            onClick={() => setRitmo(!ritmo)}
          >
            <Icono de="calendario" /> Ritmo de publicación
          </button>
          {programados.length > 0 && (
            <button
              className="mis-eliminar"
              title="Los quita de tu disco, no de las redes"
              onClick={() => setEliminar(true)}
            >
              Eliminar los que ya se programaron ({programados.length})
            </button>
          )}
          <BotonNavegador hilo={hiloRedes} trabajando={enNavegador} /> {/* redes */}
        </>
      }
    >
      {conVideos.length > 1 && (
        <div className="mis-filtros">
          <button className={filtro ? '' : 'on'} onClick={() => onEstilo()}>
            Todos <span className="cuantos">{videos.length}</span>
          </button>
          {conVideos.map((c) => (
            <button key={c.id} className={filtro === c.id ? 'on' : ''} onClick={() => onEstilo(c.id)}>
              <Icon icon={c.icon ?? '✦'} /> {c.title} <span className="cuantos">{cuantos.get(c.id)}</span>
            </button>
          ))}
        </div>
      )}
      {/* Las redes (TikTok, Instagram, Facebook y los Shorts de YouTube) llevan verticales y, en Facebook, cuadrados:
          en «Horizontales» solo salen si hay alguno de esos entre los que se ven. */}
      {redesAplican && (
        <ResumenRedes
          marcas={datos?.redes}
          videos={enForma}
          estado={enEstado.length ? porEstado : null}
          onEstado={setPorEstado}
          onCambio={otraVuelta}
        />
      )}{' '}
      {/* redes */}
      {/* La app que se vende aún no publica: sin marcas de redes, lo de redes no se dibuja; lo de YouTube se quita aquí. */}
      {ritmo && <Ritmos />}
      {/* La revisión y el calendario de YouTube son de los horizontales (videos largos): en la vista vertical no salen. */}
      {forma !== 'vertical' && <YoutubeLote videos={vistos} cardId={filtro} />}
      {redesAplican && <CalendarioRedes marcas={datos?.redes} />} {/* redes */}
      {forma !== 'vertical' && <CalendarioYoutube />}
      {error && <p className="bad small">{error}</p>}
      {fallo && <p className="bad small">{fallo}</p>}
      {!datos ? null : enRejilla.length ? (
        // Por estilo, estado y forma, una rejilla nueva: empieza arriba y con la primera tanda.
        <Rejilla key={`${filtro ?? ''}|${enEstado.length ? porEstado : ''}|${forma}`} items={enRejilla}>
          {(v) => (
            <VideoDe
              key={v.src}
              video={v}
              // En «Todos», cada uno dice de qué estilo es.
              estilo={filtro ? undefined : conVideos.find((c) => c.id === v.cardId)}
              onVer={() => setViendo(v.src)}
              insignia={<Marcas marcas={datos.redes} ruta={v.ruta} onCambio={otraVuelta} onError={setFallo} />}
            />
          )}
        </Rejilla>
      ) : (
        <p className="estilo-vacio">
          {vistos.length
            ? `Aún no hay videos ${forma === 'horizontal' ? 'horizontales' : 'verticales'}.`
            : 'Aún no hay videos terminados. Cada uno sale aquí en cuanto su estilo lo termina.'}
        </p>
      )}
      {viendo && (
        <div className="lightbox" onClick={() => setViendo(null)}>
          <video src={viendo} controls autoPlay onClick={(e) => e.stopPropagation()} />
        </div>
      )}
      {eliminar && (
        <Confirm
          title={`¿Eliminar ${programados.length === 1 ? '1 video' : `${programados.length} videos`} de tu disco?`}
          action="Eliminar del disco"
          danger
          onClose={() => setEliminar(false)}
          onConfirm={async () => {
            setFallo('')
            const r = await api<{ borrados: number; quedan: number; motivo?: string }>('/api/redes/eliminar', {
              rutas: programados.map((v) => v.ruta)
            })
            if (r.quedan)
              setFallo(
                `${r.quedan === 1 ? 'Uno no se borró' : `${r.quedan} no se borraron`}: ${r.motivo ?? 'un agente trabaja en su carpeta, o Windows no lo dejó mover'}.`
              )
            otraVuelta()
          }}
        >
          Van a la Papelera de reciclaje{filtro ? ` los de ${cards.find((c) => c.id === filtro)?.title}` : ''} que ya
          están programados o publicados en todas tus redes. En las redes no cambia nada: siguen saliendo a su hora. Los
          que están en cola o fallaron se quedan.
        </Confirm>
      )}
    </Galeria>
  )
}

/**
 * Un video terminado, en la galería de su estilo y en «Mis videos», con su forma (vertical u horizontal) dibujada y
 * escrita encima: se reproduce al pasar por encima, y un clic abre su hilo con él en el monitor o lo enseña en grande
 * (`onVer`) si no tiene —es de una carpeta de fuera— o si es el video de una imagen (`preview`).
 * Con `estilo`, su nombre va en el renglón de abajo del título. `insignia`: sus marcas de redes. Su ✕, tras confirmar, lo manda a la
 * Papelera.
 */
export function VideoDe({
  video,
  onVer,
  insignia,
  estilo
}: {
  video: VideoHecho
  onVer(): void
  insignia?: ReactNode
  estilo?: Card
}) {
  const { sessionId } = video
  const [borrar, setBorrar] = useState(false)
  const [abriendo, setAbriendo] = useState(false)
  const [falloRecorte, setFalloRecorte] = useState('')

  /** «Recortar»: abre el hilo del video (lo crea si es de un chat que no era de su estilo) en su pestaña Video, donde
   *  la línea de tiempo deja quitar el ruido de cada clip y poner transiciones. */
  async function abrirRecortes() {
    setAbriendo(true)
    setFalloRecorte('')
    try {
      const r = await api<{ id: string }>('/api/recortes/hilo', { ruta: video.ruta, cardId: video.cardId })
      location.hash = `/s/${r.id}/${encodeURIComponent(video.archivo)}`
    } catch (e) {
      setFalloRecorte(mensaje(e))
      setAbriendo(false)
    }
  }
  return (
    <div className="pieza-card">
      <button className="pieza-borrar" title="Borrar este video" onClick={() => setBorrar(true)}>
        ✕
      </button>
      {/* comunidad: lo publica en «Lo que hice», con su portada. */}
      <button className="pieza-compartir" title="Compartir en la comunidad" onClick={() => compartirVideo(video)}>
        <Icono de="compartir" className="pieza-compartir-ico" />
      </button>
      {borrar && (
        <Confirm
          title={`¿Borrar «${video.titulo}»?`}
          action="Borrar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={async () => {
            await api('/api/piezas/borrar', { ruta: video.ruta })
            emitir('videos', { borrada: video.ruta })
          }}
        >
          El archivo del video va a la Papelera de reciclaje, de donde puedes recuperarlo. Lo demás de su carpeta se
          queda, y lo que ya está programado o subido en tus redes sigue igual.
        </Confirm>
      )}
      {/* El hilo se abre con este video en el monitor: un hilo puede tener varios (el episodio en las dos formas, los cortes).
          Los de una imagen (`preview`) no: su hilo es el de la imagen, así que un clic lo reproduce en grande. */}
      <button
        className={`video-tile${video.vertical === false ? ' ancha' : ''}`}
        title={sessionId && !video.preview ? 'Abrir su hilo' : 'Verlo'}
        onClick={() =>
          sessionId && !video.preview
            ? void (location.hash = `/s/${sessionId}/${encodeURIComponent(video.archivo)}`)
            : onVer()
        }
      >
        <span
          className={`video-marco${video.vertical === undefined ? '' : video.vertical ? ' vertical' : ' horizontal'}`}
        >
          {/* La portada del episodio (en horizontal, la miniatura de YouTube), en pequeño, tapa el video hasta que pasas
              el ratón; sin ella, su primer cuadro en pequeño (`&cuadro`). Solo entonces se baja el video. */}
          {video.portada && (
            <img
              className="video-portada"
              src={urlPieza(video.portada, { previa: true, t: Math.round(video.t) })}
              alt=""
              loading="lazy"
            />
          )}
          <video
            src={video.src}
            poster={video.portada ? undefined : `${video.src}&cuadro`}
            muted
            loop
            playsInline
            preload="none"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => {
              e.currentTarget.pause()
              // Vuelve a su portada: el primer fotograma del video (el `&cuadro` del poster es ese mismo).
              e.currentTarget.currentTime = 0
            }}
          />
          {video.vertical !== undefined && (
            <span className="video-forma">{video.vertical ? 'Vertical' : 'Horizontal'}</span>
          )}
        </span>
        <span className="pieza-titulo">{video.titulo}</span>
        {estilo && (
          <span className="pieza-titulo video-estilo" title={estilo.title}>
            <Icon icon={estilo.icon ?? '✦'} /> {estilo.title}
          </span>
        )}
        <span className="pieza-dato">{video.archivo.split('/').pop()}</span>
        {insignia}
      </button>
      {/* YouTube solo programa horizontales: un vertical no lleva el botón. */}
      {!video.vertical && (
        <YoutubeBoton video={{ cardId: video.cardId, ruta: video.ruta, titulo: video.titulo }} chico />
      )}
      {/* Los videos de clips (frutinovela y afines) se recortan en la línea de tiempo de su pestaña Video. */}
      {video.recortable && (
        <button
          className="ghost small recortar-btn"
          disabled={abriendo}
          title="Quitar el ruido de cada clip y elegir transiciones, en la línea de tiempo de su hilo"
          onClick={() => void abrirRecortes()}
        >
          {abriendo ? 'Abriendo…' : 'Recortar'}
        </button>
      )}
      {falloRecorte && <p className="bad small recortar-btn">{falloRecorte}</p>}
    </div>
  )
}
