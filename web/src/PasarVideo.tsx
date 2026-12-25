import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { movimientoDeImagenON, NOMBRES_MOVIMIENTO, SEGUNDOS_VIDEO } from '../../shared/imagen-video'
import { api } from './api'
import { Confirm } from './Confirm'
import { Picker } from './Composer'
import { Icono } from './Iconos'
import { Reproductor } from './Reproductor'

/**
 * Antes de «Pasar a video»: cuánto dura (de 5 a 20 s, 6 por defecto), su música y cómo se mueve la imagen. Con
 * `muestra` (la imagen y el nombre con el que el servidor elige su movimiento) se ve la animación real —la misma
 * fórmula de zoom y paneo del mp4— en vivo; con la biblioteca de `data/musica/` se elige la pista y se escucha el
 * tramo exacto que sonaría. En un lote, cada imagen sortea una pista distinta al azar.
 */
/** La opción de música «al azar»: el servidor sortea una pista distinta para cada imagen (sin repetir la anterior). */
const AZAR = '__al_azar__'

export function PasarVideo(props: {
  titulo: string
  /** La imagen para ver el movimiento y su nombre de archivo (basename). */
  muestra?: { src: string; nombre: string }
  /** En un lote: las imágenes que se pasan, cada una con su mini-animación real (cada una elige su movimiento por su nombre). */
  muestras?: { src: string; nombre: string }[]
  /** La URL del audio sintetizado de muestra para una duración (solo si `data/musica/` está vacía); sin ella no hay «Escuchar». */
  audio?(segundos: number): string
  /** `conMusica`, `segundos`, la `pista`/`pistas` por imagen (`undefined` = al azar) y el `modo`/`modos` de movimiento. Lanza si falla: el modal se queda abierto. */
  onConfirm(opcion: {
    conMusica: boolean
    segundos: number
    volumen?: number
    pista?: string
    pistas?: (string | undefined)[]
    modo?: number
    modos?: (number | undefined)[]
  }): Promise<unknown>
  onClose(): void
}) {
  const [segundos, setSegundos] = useState<number>(SEGUNDOS_VIDEO.porDefecto)
  const [volumen, setVolumen] = useState(100)
  const [pistas, setPistas] = useState<{ nombre: string; titulo: string; categoria?: string }[] | null>(null)
  // La pista elegida: `undefined` = la primera (o «al azar» en lote), un nombre = esa, `null` = sin música, AZAR = sorteo.
  const [pista, setPista] = useState<string | null | undefined>(undefined)
  // Sin biblioteca, en un lote esto solo decide si llevan música (la sintetizada ya varía por imagen).
  const [loteConMusica, setLoteConMusica] = useState(true)
  const [oida, setOida] = useState(false)
  const [sonando, setSonando] = useState('')
  // El movimiento: `undefined` = el que elige el nombre de cada imagen. En lote, `modos` va alineado con `muestras`.
  const [modo, setModo] = useState<number | undefined>(undefined)
  const [modos, setModos] = useState<(number | undefined)[]>([])
  // En lote con biblioteca: la pista de cada imagen, a la vista y cambiable — «Repartir» las sortea sin repetir.
  const [musicas, setMusicas] = useState<(string | undefined)[]>([])
  const [oyendo, setOyendo] = useState(-1)
  const ponerMusica = (i: number, pista: string) =>
    setMusicas(Array.from({ length: props.muestras?.length ?? 0 }, (_, k) => (k === i ? pista : musicas[k])))
  const barajar = <T,>(lista: T[]): T[] => {
    const b = [...lista]
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[b[i], b[j]] = [b[j], b[i]]
    }
    return b
  }
  const repartir = () => {
    const pool = barajar((pistas ?? []).map((p) => p.nombre))
    if (!pool.length) return
    setMusicas(Array.from({ length: props.muestras?.length ?? 0 }, (_, i) => pool[i % pool.length]))
    setOyendo(-1)
  }
  const modoDe = (i: number) => (i < modos.length ? modos[i] : undefined)
  const ponerModo = (i: number, m: number | undefined) =>
    setModos(Array.from({ length: props.muestras?.length ?? 0 }, (_, k) => (k === i ? m : modos[k])))
  const ponerTodos = (m: number | undefined) => setModos(Array.from({ length: props.muestras?.length ?? 0 }, () => m))
  // En lote, un chip solo se marca si todas las imágenes llevan ese movimiento.
  const total = props.muestras?.length ?? 0
  const iguales = total > 0 && modos.slice(0, total).every((m) => m === modos[0])
  const activo = (m: number | undefined) => (esLote ? iguales && modos[0] === m : modo === m)
  const elegirMovimiento = (m: number | undefined) => (esLote ? ponerTodos(m) : setModo(m))
  // Cicla el movimiento de una imagen del lote: Automático → los 10 → Automático, en ambos sentidos.
  const TOTAL_MOVIMIENTOS = NOMBRES_MOVIMIENTO.length + 1
  const ciclar = (i: number, paso: number) => {
    const pos = ((((modoDe(i) ?? -1) + 1 + paso) % TOTAL_MOVIMIENTOS) + TOTAL_MOVIMIENTOS) % TOTAL_MOVIMIENTOS
    ponerModo(i, pos === 0 ? undefined : pos - 1)
  }
  useEffect(() => {
    api<{ pistas: { nombre: string; titulo: string; categoria?: string }[] }>('/api/musica')
      .then((r) => setPistas(r.pistas))
      .catch(() => setPistas([]))
  }, [])
  const conBiblioteca = !!pistas?.length
  // Las pistas por categoría para el Picker de cada ficha del lote.
  const gruposPistas = (() => {
    const g = new Map<string, { value: string; label: string }[]>()
    for (const p of pistas ?? []) {
      const cat = p.categoria?.trim() || 'General'
      const l = g.get(cat) ?? []
      if (!l.length) g.set(cat, l)
      l.push({ value: p.nombre, label: p.titulo })
    }
    return [...g].map(([label, options]) => ({ label, options }))
  })()
  const tituloPista = (nombre: string | undefined) => pistas?.find((p) => p.nombre === nombre)?.titulo ?? ''
  const esLote = !props.muestra && !!props.muestras?.length
  const elegida = pista === undefined ? (esLote ? AZAR : (pistas?.[0]?.nombre ?? null)) : pista
  // Al abrir un lote con música, se reparten las pistas al azar: cada una queda visible en su ficha.
  useEffect(() => {
    if (!esLote || !conBiblioteca || !loteConMusica || musicas.length) return
    repartir()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esLote, conBiblioteca, loteConMusica, pistas])
  // Si el video llevará sonido: con biblioteca es la pista elegida (o «Con música» en lote); sin ella, el conmutador.
  const musicaOn = conBiblioteca ? (esLote ? loteConMusica : elegida !== null) : loteConMusica
  const volumenFrac = volumen / 100
  const confirmar = () => {
    if (props.muestra) {
      const comun = conBiblioteca
        ? {
            conMusica: elegida !== null,
            segundos,
            volumen,
            pista: elegida === AZAR ? undefined : (elegida ?? undefined)
          }
        : { conMusica: loteConMusica, segundos, volumen }
      return props.onConfirm({ ...comun, modo })
    }
    const comun = conBiblioteca
      ? {
          conMusica: loteConMusica,
          segundos,
          volumen,
          pistas: loteConMusica ? Array.from({ length: total }, (_, i) => musicas[i]) : undefined
        }
      : { conMusica: loteConMusica, segundos, volumen }
    return props.onConfirm({ ...comun, modos: Array.from({ length: total }, (_, i) => modoDe(i)) })
  }
  return (
    <Confirm
      grande={!!props.muestra || !!props.muestras?.length}
      title={props.titulo}
      action="Pasar a video"
      ocupado="Renderizando…"
      onConfirm={confirmar}
      onClose={props.onClose}
    >
      {props.muestra && (
        <Movimiento src={props.muestra.src} nombre={props.muestra.nombre} segundos={segundos} modoIdx={modo} />
      )}
      {props.muestras && props.muestras.length > 0 && (
        <>
          <div className="video-previa-lote">
            {props.muestras.slice(0, 6).map((m, i) => (
              <div key={m.nombre} className="previa-pieza">
                <Movimiento src={m.src} nombre={m.nombre} segundos={segundos} modoIdx={modoDe(i)} pieza />
                <div className="previa-modo">
                  <button
                    type="button"
                    title="Movimiento anterior"
                    aria-label={`Movimiento anterior de ${m.nombre}`}
                    onClick={() => ciclar(i, -1)}
                  >
                    ‹
                  </button>
                  <span
                    title={
                      modoDe(i) === undefined ? 'Automático: el que elige su nombre' : NOMBRES_MOVIMIENTO[modoDe(i)!]
                    }
                  >
                    {modoDe(i) === undefined ? 'Auto' : NOMBRES_MOVIMIENTO[modoDe(i)!]}
                  </span>
                  <button
                    type="button"
                    title="Movimiento siguiente"
                    aria-label={`Movimiento siguiente de ${m.nombre}`}
                    onClick={() => ciclar(i, 1)}
                  >
                    ›
                  </button>
                </div>
                {esLote && conBiblioteca && loteConMusica && (
                  <div className="previa-pista">
                    <button
                      type="button"
                      className="previa-oido"
                      title={
                        oyendo === i
                          ? 'Detener la previa'
                          : `Escuchar «${pistas?.find((p) => p.nombre === musicas[i])?.titulo ?? ''}» (${segundos} s)`
                      }
                      onClick={() => setOyendo(oyendo === i ? -1 : i)}
                    >
                      <Icono de={oyendo === i ? 'pausa' : 'play'} />
                    </button>
                    <Picker
                      flotante
                      abajo
                      buscar={pistas!.length > 20}
                      className="previa-pista-pick"
                      menuWidth={230}
                      etiqueta={`Música de ${m.nombre}`}
                      nombre="Pista de música"
                      titulo="La pista de música de este video"
                      value={musicas[i] ?? pistas?.[0]?.nombre ?? ''}
                      groups={gruposPistas}
                      label={
                        <span className="previa-pista-nombre">{tituloPista(musicas[i] ?? pistas?.[0]?.nombre)}</span>
                      }
                      onChange={(v) => ponerMusica(i, v)}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          {props.muestras.length > 6 && <p className="muted small">y {props.muestras.length - 6} más…</p>}
          <p className="muted small">
            Cada imagen se mueve a su manera: es su propio video. Con ‹ › le cambias el movimiento a una sola.
          </p>
        </>
      )}
      {(props.muestra || props.muestras?.length) && (
        <div className="mov-pick">
          <span className="mov-pick-t">{esLote ? 'Movimiento para todas' : 'Movimiento'}</span>
          <div className="mov-opciones" role="radiogroup" aria-label="Movimiento">
            <button
              type="button"
              role="radio"
              aria-checked={activo(undefined)}
              className={activo(undefined) ? 'on' : ''}
              title="Cada imagen elige el suyo por su nombre"
              onClick={() => elegirMovimiento(undefined)}
            >
              Automático
            </button>
            {NOMBRES_MOVIMIENTO.map((n, i) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={activo(i)}
                className={activo(i) ? 'on' : ''}
                title={`Todos con «${n}»`}
                onClick={() => elegirMovimiento(i)}
              >
                {n}
              </button>
            ))}
          </div>
          {esLote && (
            <p className="muted small">
              «Automático» deja que cada una elija el suyo; con ‹ › de cada mini-video le pones uno distinto a esa
              imagen.
            </p>
          )}
        </div>
      )}
      <div className="video-seg">
        <span>Duración</span>
        <input
          type="range"
          min={SEGUNDOS_VIDEO.min}
          max={SEGUNDOS_VIDEO.max}
          step={1}
          value={segundos}
          style={
            {
              '--relleno': `${((segundos - SEGUNDOS_VIDEO.min) / (SEGUNDOS_VIDEO.max - SEGUNDOS_VIDEO.min)) * 100}%`
            } as CSSProperties
          }
          aria-label="Duración del video en segundos"
          onChange={(e) => {
            setSegundos(Number(e.target.value))
            setOida(false)
          }}
        />
        <output>{segundos} s</output>
      </div>
      <p className="small">El video dura lo que elijas; la música, si la lleva, dura lo mismo.</p>
      {musicaOn && (
        <div className="video-seg">
          <span>Volumen</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumen}
            style={{ '--relleno': `${volumen}%` } as CSSProperties}
            aria-label="Volumen de la música"
            onChange={(e) => setVolumen(Number(e.target.value))}
          />
          <output>{volumen}%</output>
        </div>
      )}
      {conBiblioteca ? (
        esLote ? (
          <>
            <div className="musica-video-opciones" role="radiogroup" aria-label="Música de fondo">
              <button
                type="button"
                role="radio"
                aria-checked={loteConMusica}
                className={loteConMusica ? 'on' : ''}
                onClick={() => setLoteConMusica(true)}
              >
                Con música
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!loteConMusica}
                className={!loteConMusica ? 'on' : ''}
                onClick={() => {
                  setLoteConMusica(false)
                  setOyendo(-1)
                }}
              >
                Sin música
              </button>
            </div>
            {loteConMusica && (
              <>
                <button type="button" className="ghost musica-repartir" onClick={repartir}>
                  <Icono de="dado" /> Repartir al azar
                </button>
                {oyendo >= 0 && musicas[oyendo] && (
                  <Reproductor
                    key={`${oyendo}-${musicas[oyendo]}-${segundos}`}
                    className="pista-sonando"
                    src={`/api/musica/previa?pista=${encodeURIComponent(musicas[oyendo]!)}&seg=${segundos}`}
                    titulo={pistas?.find((p) => p.nombre === musicas[oyendo])?.titulo}
                    volumen={volumenFrac}
                    autoPlay
                  />
                )}
              </>
            )}
          </>
        ) : (
          <Pistas
            pistas={pistas!}
            elegida={elegida}
            segundos={segundos}
            volumen={volumenFrac}
            sonando={sonando}
            onElegir={setPista}
            onOir={setSonando}
            azar="Al azar"
          />
        )
      ) : esLote ? (
        <div className="musica-video-opciones" role="radiogroup" aria-label="Música de fondo">
          <button
            type="button"
            role="radio"
            aria-checked={loteConMusica}
            className={loteConMusica ? 'on' : ''}
            onClick={() => setLoteConMusica(true)}
          >
            Con música
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!loteConMusica}
            className={!loteConMusica ? 'on' : ''}
            onClick={() => setLoteConMusica(false)}
          >
            Sin música
          </button>
        </div>
      ) : (
        <>
          <div className="musica-video-opciones" role="radiogroup" aria-label="Música de fondo">
            <button
              type="button"
              role="radio"
              aria-checked={loteConMusica}
              className={loteConMusica ? 'on' : ''}
              onClick={() => setLoteConMusica(true)}
            >
              Con música
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!loteConMusica}
              className={!loteConMusica ? 'on' : ''}
              onClick={() => setLoteConMusica(false)}
            >
              Sin música
            </button>
          </div>
          {props.audio &&
            (oida ? (
              <Reproductor key={segundos} src={props.audio(segundos)} />
            ) : (
              <button type="button" className="ghost" onClick={() => setOida(true)}>
                Escuchar la música
              </button>
            ))}
          {props.audio && !oida && (
            <p className="muted small">
              La música se genera para esa imagen y esa duración; la primera vez puede tardar unos segundos.
            </p>
          )}
        </>
      )}
      {conBiblioteca && props.muestra && (
        <p className="muted small">
          Las pistas son de `data/musica/`, sin copyright; puedes añadir o quitar archivos ahí. Cada una suena el tramo
          exacto del video.
        </p>
      )}
    </Confirm>
  )
}

/** La biblioteca: «Sin música», el sorteo del lote y cada pista con su botón de escuchar (el tramo exacto de la duración elegida). Agrupadas por su categoría; el reproductor queda fijo abajo mientras se recorre la lista. */
function Pistas(props: {
  pistas: { nombre: string; titulo: string; categoria?: string }[]
  elegida: string | null
  segundos: number
  volumen: number
  sonando: string
  onElegir(pista: string | null): void
  onOir(nombre: string): void
  /** La fila «al azar» (en lote: una pista distinta por imagen); sin ella no aparece. */
  azar?: string
}) {
  // Las pistas por categoría, en el orden en que llegan (la primera vez que aparece cada una).
  const grupos = new Map<string, { nombre: string; titulo: string }[]>()
  for (const p of props.pistas) {
    const cat = p.categoria?.trim() || 'General'
    const lista = grupos.get(cat) ?? []
    if (!lista.length) grupos.set(cat, lista)
    lista.push(p)
  }
  const fila = (nombre: string | null, titulo: string, azar = false) => {
    const sonando = !!nombre && props.sonando === nombre
    return (
      <div
        key={nombre ?? 'sin'}
        className={`pista-fila${props.elegida === nombre ? ' on' : ''}${sonando ? ' sonando' : ''}`}
      >
        <button
          type="button"
          className="pista-oido"
          title={
            azar
              ? undefined
              : sonando
                ? 'Detener la previa'
                : nombre
                  ? `Escuchar «${titulo}» (${props.segundos} s)`
                  : undefined
          }
          disabled={!nombre || azar}
          onClick={() => nombre && !azar && props.onOir(sonando ? '' : nombre)}
        >
          {azar ? <Icono de="dado" /> : sonando ? <Icono de="pausa" /> : <Icono de="play" />}
        </button>
        <button
          type="button"
          className="pista-elegir"
          role="radio"
          aria-checked={props.elegida === nombre}
          onClick={() => props.onElegir(nombre)}
        >
          {titulo}
        </button>
      </div>
    )
  }
  return (
    <div className="pista-lista" role="radiogroup" aria-label="Pista de música">
      <div className="pista-scroll">
        {fila(null, 'Sin música')}
        {props.azar && fila(AZAR, props.azar, true)}
        {[...grupos].map(([cat, lista]) => (
          <div key={cat} className="pista-grupo">
            {grupos.size > 1 && <p className="pista-cat">{cat}</p>}
            {lista.map((p) => fila(p.nombre, p.titulo))}
          </div>
        ))}
        {props.sonando && (
          <Reproductor
            key={`${props.sonando}-${props.segundos}`}
            className="pista-sonando"
            src={`/api/musica/previa?pista=${encodeURIComponent(props.sonando)}&seg=${props.segundos}`}
            titulo={props.pistas.find((p) => p.nombre === props.sonando)?.titulo}
            volumen={props.volumen}
            autoPlay
          />
        )}
      </div>
    </div>
  )
}

/**
 * La imagen animada como quedará en el video: el mismo acercamiento o paneo en diagonal que elige el servidor por el
 * nombre del archivo (`movimientoDeImagen`), con el mismo easing (smoothstep) y el mismo paneo sobre el espacio libre.
 * No es una aproximación: es la fórmula del filtro zoompan, cuadro a cuadro.
 */
function Movimiento({
  src,
  nombre,
  segundos,
  modoIdx,
  pieza
}: {
  src: string
  nombre: string
  segundos: number
  modoIdx?: number
  pieza?: boolean
}) {
  const caja = useRef<HTMLDivElement>(null)
  const foto = useRef<HTMLImageElement>(null)
  const [tam, setTam] = useState<{ w: number; h: number }>()
  const modo = movimientoDeImagenON(nombre, modoIdx)
  useEffect(() => {
    let cuadro = 0
    const paso = (ahora: number) => {
      const el = caja.current
      const img = foto.current
      if (el && img) {
        const transcurrido = (ahora / 1000) % segundos
        const t = transcurrido / segundos
        const suave = t * t * (3 - 2 * t)
        const golpe = Math.sin(2 * Math.PI * t * (modo.latido ?? 0))
        const z = modo.latido
          ? 1.09 + 0.06 * golpe * golpe * golpe
          : modo.onda
            ? 1.1 + 0.035 * Math.sin(2 * Math.PI * t * modo.onda)
            : modo.z0 + (modo.z1 - modo.z0) * suave
        const r = el.getBoundingClientRect()
        // El paneo del zoompan: la ventana se corre sobre la imagen; aquí la imagen se corre al revés, en píxeles.
        const dx = -r.width * (z - 1) * modo.px * (suave - 0.5)
        const dy = -r.height * (z - 1) * modo.py * (suave - 0.5)
        img.style.transform = `translate(${dx}px, ${dy}px) scale(${z})`
        // Los mismos fundidos del mp4: entrada de 0.4 s y salida en el último medio segundo.
        img.style.opacity = String(Math.max(0, Math.min(transcurrido / 0.4, (segundos - transcurrido) / 0.5, 1)))
      }
      cuadro = requestAnimationFrame(paso)
    }
    cuadro = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(cuadro)
  }, [modo, segundos])
  // La grande llena el ancho del modal con su proporción; la pieza llena su celda del lote, igual de alta que la grande.
  return (
    <div
      ref={caja}
      className="video-previa-caja"
      style={
        pieza
          ? tam
            ? { aspectRatio: `${tam.w} / ${tam.h}`, width: '100%' }
            : { aspectRatio: '9 / 16', width: '100%' }
          : tam
            ? { aspectRatio: `${tam.w} / ${tam.h}`, width: `min(100%, ${(340 * tam.w) / tam.h}px)`, maxHeight: '52vh' }
            : { aspectRatio: '9 / 16' }
      }
    >
      <img
        ref={foto}
        src={src}
        alt=""
        style={{ opacity: 0 }}
        onLoad={(e) => {
          const i = e.currentTarget
          if (i.naturalWidth && i.naturalHeight) setTam({ w: i.naturalWidth, h: i.naturalHeight })
        }}
      />
      <div className="video-previa-acabado" aria-hidden="true" />
    </div>
  )
}
