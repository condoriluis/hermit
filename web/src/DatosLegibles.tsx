import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { urlSesion } from './archivos'
import { useTextos } from './idioma'
import {
  DIBUJOS,
  type Ficha,
  type Fuente,
  leerJson,
  legible,
  type Linea,
  type Seccion,
  type Tabla,
  type Vecinos
} from './legible.ts'
import { markdown } from './markdown'
import { Recorte } from './Recorte'
import './DatosLegibles.css'

/**
 * Un archivo de datos de una etapa, contado como escenas, tablas y fichas (`legible.ts`). Nunca enseña el archivo: si no
 * hay nada que leer, dice que está guardado. `escribiendo`: el agente aún lo escribe, y `text` es lo que ya está entero.
 */
export function Datos({
  text,
  ruta,
  sessionId,
  vecinos,
  dibujados = SIN_DIBUJOS,
  escribiendo
}: {
  text: string
  ruta: string
  sessionId: string
  vecinos: Vecinos
  /** Los dibujos que se sabe que hay, por su ruta, con su hora: se ve el último. */
  dibujados?: Record<string, number>
  escribiendo?: boolean
}) {
  const t = useTextos('legible')
  const json = /\.json$/i.test(ruta)
  // Con `t`: al cambiar de idioma se vuelve a contar.
  const leido = useMemo(() => (json && text ? legible(leerJson(text), vecinos) : null), [json, text, vecinos, t])
  return (
    <div className="legible">
      {escribiendo && (
        <p className="legible-preparando" role="status">
          {t.preparando[loQuePrepara(ruta)]}
        </p>
      )}
      {leido ? (
        <>
          {(leido.titulo || leido.subtitulo || leido.datos.length > 0) && (
            <header className="legible-cabeza">
              {leido.titulo && <h3>{leido.titulo}</h3>}
              {leido.subtitulo && <p className="legible-subtitulo">{leido.subtitulo}</p>}
              {leido.datos.length > 0 && <p>{leido.datos.join(' · ')}</p>}
            </header>
          )}
          {leido.secciones.map((s, n) => (
            <Parte key={n} s={s} sessionId={sessionId} dibujados={dibujados} entra={escribiendo} />
          ))}
        </>
      ) : (
        !escribiendo && <p className="legible-vacio">{t.guardado}</p>
      )}
    </div>
  )
}

const loQuePrepara = (ruta: string) =>
  /(datos|citas|hechos|objeto)\.json$/i.test(ruta)
    ? 'datos'
    : /mapa\.json$/i.test(ruta)
      ? 'mapa'
      : /(articulo|publicacion|presentacion|post)\.json$/i.test(ruta)
        ? 'texto'
        : 'escenas'

const Parte = memo(function Parte({
  s,
  sessionId,
  dibujados,
  entra
}: {
  s: Seccion
  sessionId: string
  dibujados: Record<string, number>
  entra?: boolean
}) {
  const Lista = s.numeradas ? 'ol' : 'ul'
  const html = useMemo(() => (s.texto ? markdown(s.texto) : ''), [s.texto])
  return (
    <section className="legible-parte">
      {s.titulo && <h4>{s.titulo}</h4>}
      {s.fichas && (
        <Lista className={`legible-fichas ${s.numeradas ? 'numeradas' : ''}`}>
          {s.fichas.map((f, n) => (
            <li key={n} className={entra ? 'etapa-nuevo' : ''}>
              {s.numeradas && <span className="legible-numero">{n + 1}</span>}
              <UnaFicha f={f} sessionId={sessionId} dibujados={dibujados} />
            </li>
          ))}
        </Lista>
      )}
      {s.tablas?.map((x, n) => (
        <UnaTabla key={n} x={x} />
      ))}
      {html && <div className="md etapa-texto" dangerouslySetInnerHTML={{ __html: html }} />}
      {s.parrafos && <p className="legible-parrafos">{s.parrafos}</p>}
    </section>
  )
})

function UnaFicha({ f, sessionId, dibujados }: { f: Ficha; sessionId: string; dibujados: Record<string, number> }) {
  const t = useTextos('legible')
  return (
    <div className="legible-ficha">
      <div className="legible-cuerpo">
        {(f.tipo || f.entra) && (
          <p className="legible-tipo">
            {f.tipo && <b>{f.tipo}</b>}
            {f.entra && (
              <span>
                {t.alDecir} {t.cita(f.entra)}
              </span>
            )}
          </p>
        )}
        {f.titulo && <p className="legible-titulo">{f.titulo}</p>}
        {f.citas.map((c) => (
          <blockquote key={c}>{t.cita(c.replace(/^[«“"]|[»”"]$/g, ''))}</blockquote>
        ))}
        {f.lineas.map((l, n) => (
          <UnaLinea key={n} l={l} />
        ))}
        <Fuentes fuentes={f.fuentes} enlace={f.enlace} />
      </div>
      {f.fotos.length > 0 && (
        <div className="legible-fotos">
          {f.fotos.map((ruta) => (
            <Foto key={ruta} src={`${urlSesion(sessionId, ruta)}&mini`} alt={t.imagenDe(f.titulo ?? f.tipo ?? '')} />
          ))}
        </div>
      )}
      {!!f.dibujos?.length && (
        <LosDibujos nombres={f.dibujos} {...{ sessionId, dibujados }} alt={f.titulo ?? f.tipo ?? ''} />
      )}
    </div>
  )
}

function UnaLinea({ l }: { l: Linea }) {
  if (typeof l.valor === 'string')
    return (
      <p className="legible-linea">
        {l.etiqueta && <span>{l.etiqueta}: </span>}
        {l.valor}
      </p>
    )
  // Una lista de nombres cortos cabe en un renglón; la de frases, cada una en el suyo.
  if (l.valor.every((v) => v.length < 28))
    return (
      <p className="legible-linea">
        {l.etiqueta && <span>{l.etiqueta}: </span>}
        {l.valor.join(' · ')}
      </p>
    )
  return (
    <div className="legible-linea">
      {l.etiqueta && <span>{l.etiqueta}:</span>}
      <ul>
        {l.valor.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
    </div>
  )
}

/** Una imagen del proyecto, en pequeño. Si aún no está o no se puede leer, no deja hueco. */
function Foto({ src, alt }: { src: string; alt: string }) {
  const [falla, setFalla] = useState(false)
  return falla ? null : <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFalla(true)} />
}

const SIN_DIBUJOS: Record<string, number> = {}
/** Los ya recortados, sin su fondo magenta: los deja el estilo cuando arma el video. */
const RECORTADOS = 'public/dibujos/'
const EXTENSIONES = ['png', 'jpg', 'jpeg', 'webp']
/** Cuántos se ven de una escena: más no dicen más. */
const A_LA_MANO = 4

/**
 * Los dibujos de una escena, en pequeño: el recortado o, mientras no está, el original sin su magenta (`Recorte`). Del
 * original, si no se sabe su extensión (`dibujados`), se prueba cada una. Los que faltan se dicen juntos.
 */
function LosDibujos({
  nombres,
  sessionId,
  dibujados,
  alt
}: {
  nombres: string[]
  sessionId: string
  dibujados: Record<string, number>
  alt: string
}) {
  const t = useTextos('legible')
  const [fallos, setFallos] = useState<Record<string, number>>({})
  const hay = nombres.flatMap((nombre) => {
    const rutas = EXTENSIONES.map((ext) => `${DIBUJOS}${nombre}.${ext}`)
    const sabida = rutas.find((r) => Object.hasOwn(dibujados, r))
    const ruta = [`${RECORTADOS}${nombre}.png`, ...(sabida ? [sabida] : rutas)][fallos[nombre] ?? 0]
    return ruta ? [{ nombre, src: urlSesion(sessionId, ruta, { t: dibujados[ruta] }) }] : []
  })
  const faltan = nombres.length - hay.length
  return (
    <div className="legible-fotos dibujos">
      {hay.slice(0, A_LA_MANO).map(({ nombre, src }) => (
        <Recorte
          key={nombre}
          src={`${src}&mini=entera`}
          alt={t.imagenDe(alt)}
          loading="lazy"
          decoding="async"
          onError={() => setFallos((f) => ({ ...f, [nombre]: (f[nombre] ?? 0) + 1 }))}
        />
      ))}
      {faltan > 0 && <p className="legible-falta">{t.faltaDibujo(faltan)}</p>}
    </div>
  )
}

function Fuentes({ fuentes, enlace }: { fuentes: Fuente[]; enlace?: boolean }) {
  const t = useTextos('legible')
  if (!fuentes.length) return null
  const todas = fuentes.map((f, n) => (
    <span key={f.url ?? f.nombre}>
      {n > 0 && ' · '}
      {f.url ? (
        <a href={f.url} target="_blank" rel="noopener noreferrer" aria-label={t.abrirFuente(f.nombre)}>
          {f.nombre}
        </a>
      ) : (
        f.nombre
      )}
    </span>
  ))
  if (fuentes.length > 3)
    return (
      <details className="legible-fuentes">
        <summary>
          {t.fuentes} ({fuentes.length})
        </summary>
        {todas}
      </details>
    )
  return (
    <p className="legible-fuentes">
      {enlace ? t.enlace : fuentes.length > 1 ? t.fuentes : t.fuente}: {todas}
    </p>
  )
}

/** De muchas columnas, cuáles se ven al principio: el nombre, la primera, la última y unas pocas entre medias. */
const A_LA_VISTA = 5
const algunas = (n: number) =>
  n - 1 <= A_LA_VISTA + 2
    ? Array.from({ length: n }, (_, k) => k)
    : [0, ...Array.from({ length: A_LA_VISTA }, (_, k) => 1 + Math.round((k * (n - 2)) / (A_LA_VISTA - 1)))]

function UnaTabla({ x }: { x: Tabla }) {
  const t = useTextos('legible')
  const [entera, setEntera] = useState(false)
  const pocas = algunas(x.columnas.length)
  const caben = pocas.length === x.columnas.length
  const ve = caben || entera ? x.columnas.map((_, k) => k) : pocas
  // Un borde suave dice por qué lado sigue la tabla.
  const rueda = useRef<HTMLDivElement>(null)
  const [sigue, setSigue] = useState('')
  const mirar = () => {
    const el = rueda.current
    if (!el) return
    const falta = el.scrollWidth - el.clientWidth - el.scrollLeft
    setSigue(falta > 1 ? 'sigue' : '')
  }
  useEffect(() => {
    if (!rueda.current) return
    const ojo = new ResizeObserver(mirar)
    ojo.observe(rueda.current)
    if (rueda.current.firstElementChild) ojo.observe(rueda.current.firstElementChild)
    return () => ojo.disconnect()
  }, [])
  return (
    <div className="legible-tabla">
      <h4>{x.titulo}</h4>
      {x.detalle && <p className="legible-detalle">{x.detalle}</p>}
      <div className={`legible-marco ${sigue}`}>
        <div
          ref={rueda}
          className="legible-rueda"
          role="region"
          aria-label={t.tablaDesliza(x.titulo)}
          tabIndex={0}
          onScroll={mirar}
        >
          <table>
            <thead>
              <tr>
                {ve.map((k) => (
                  <th key={k} scope="col">
                    {x.columnas[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {x.filas.map((fila, n) => (
                <tr key={n}>
                  {ve.map((k) =>
                    k ? (
                      <td key={k}>{fila[k]}</td>
                    ) : (
                      <th key={k} scope="row">
                        {fila[k]}
                      </th>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {!caben && (
        <button className="link small legible-mas" aria-expanded={entera} onClick={() => setEntera(!entera)}>
          {entera
            ? t.verMenos
            : x.columnas.slice(1).every((c) => /^\d{4}$/.test(c))
              ? t.verTodosLosAnos
              : t.verTodasLasColumnas}
        </button>
      )}
      {(x.notas.length > 0 || x.huecos) && (
        <p className="legible-detalle">{[...x.notas, ...(x.huecos ? [t.faltan] : [])].join(' · ')}</p>
      )}
      <Fuentes fuentes={x.fuentes} />
    </div>
  )
}
