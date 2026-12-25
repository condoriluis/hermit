import { useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { EstadoRecomendacionYoutube, VideoParaYoutube } from '../../shared/youtube'
import { api } from './api'
import { idioma } from '../../shared/idioma'
import { rico, useTextos } from './idioma'
import type { es } from './textos/youtube/es'

/** Las sugerencias se guardan aparte: elegir un título exige volver a revisar la publicación. */
export function YoutubeRecomendaciones({
  video: v,
  cerrado,
  agente,
  tituloActual,
  descripcionActual,
  usarDescripcion,
  usarTitulo,
  verImagen
}: {
  video: VideoParaYoutube
  cerrado: boolean
  agente?: { model: string; effort?: string }
  tituloActual: string
  descripcionActual: string
  usarDescripcion(descripcion: string): void
  usarTitulo(titulo: string): void
  verImagen(src: string): void
}) {
  const t = useTextos('youtube')
  const [estado, setEstado] = useState(v.recomendacion)
  const [tema, setTema] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState<keyof (typeof es)['avisos'] | null>(null)
  const rellenar = useRef<{ titulo: string; descripcion: string } | null>(null)
  useEffect(() => {
    if (v.recomendacion) setEstado(v.recomendacion)
  }, [v.recomendacion])
  const trabajando = estado?.estado === 'trabajando' || estado?.estado === 'cola'
  useEffect(() => {
    if (!trabajando) return
    let vivo = true
    const t = setInterval(() => {
      api<EstadoRecomendacionYoutube | null>(
        `/api/youtube/recomendacion?${new URLSearchParams({ cardId: v.cardId, ruta: v.ruta })}`
      ).then(
        (r) => {
          if (vivo && r) {
            setEstado(r)
            setError('')
          }
        },
        (e) => {
          if (vivo) setError(e.message)
        }
      )
    }, 2000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [trabajando, v.cardId, v.ruta])
  useEffect(() => {
    if (enviando || !rellenar.current || !estado || trabajando) return
    const pedido = rellenar.current
    rellenar.current = null
    if (estado.estado === 'error' || !estado.descripcion) return
    if (cerrado || pedido.descripcion !== descripcionActual || pedido.titulo !== tituloActual) {
      setHecho('conservados')
      return
    }
    usarDescripcion(estado.descripcion.texto)
    setHecho('rellenada')
  }, [estado, trabajando, enviando, cerrado, descripcionActual, tituloActual, usarDescripcion])
  async function recomendar(tipo: 'titulo' | 'miniatura' | 'descripcion') {
    if (!agente?.model) return
    setEnviando(true)
    setError('')
    setHecho(null)
    if (tipo === 'descripcion') rellenar.current = { titulo: tituloActual, descripcion: descripcionActual }
    try {
      setEstado(
        await api<EstadoRecomendacionYoutube>('/api/youtube/recomendar', {
          cardId: v.cardId,
          ruta: v.ruta,
          tipo,
          ...agente,
          ...(tipo === 'descripcion' ? { titulo: tituloActual } : {}),
          ...(tema.trim() ? { tema: tema.trim() } : {})
        })
      )
    } catch (e) {
      rellenar.current = null
      setError(mensaje(e))
    } finally {
      setEnviando(false)
    }
  }
  const r = estado?.resultado
  return (
    <section className="youtube-recomendaciones" aria-label={t.recomendacionesPara(v.titulo)}>
      <div className="youtube-recomendar-acciones">
        <button
          className="boton"
          disabled={cerrado || enviando || trabajando || !agente?.model}
          onClick={() => void recomendar('titulo')}
        >
          {t.recomendarTitulo}
        </button>
        <button
          className="boton"
          disabled={cerrado || enviando || trabajando || !agente?.model}
          onClick={() => void recomendar('miniatura')}
        >
          {t.recomendarMiniatura}
        </button>
        <button
          className="boton"
          disabled={cerrado || enviando || trabajando || !agente?.model || !tituloActual.trim()}
          onClick={() => void recomendar('descripcion')}
        >
          {t.rellenarDescripcion}
        </button>
        <details>
          <summary>{t.ajustarTema}</summary>
          <label className="small">
            {t.tema}
            <input
              aria-label={t.temaPara(v.titulo)}
              maxLength={200}
              placeholder={t.temaEjemplo}
              value={tema}
              disabled={cerrado || enviando || trabajando}
              onChange={(e) => setTema(e.target.value)}
            />
          </label>
        </details>
      </div>
      <p className="muted small">{t.recomendarAyuda}</p>
      {!agente?.model && <p className="muted small">{t.faltaAgente}</p>}
      {trabajando && (
        <p className="youtube-estado" role="status">
          {estado.fase}
          {estado.modelo ? ` · ${estado.modelo.replace(/^codex:/, 'Codex · ')}` : ''}
        </p>
      )}
      {(error || estado?.error) && (
        <p className="bad small" role="alert">
          {error || estado?.error}
        </p>
      )}
      {hecho && (
        <p className="muted small" role="status">
          {t.avisos[hecho]}
        </p>
      )}
      {estado?.descripcion && (
        <details>
          <summary>{t.descripcionSugerida}</summary>
          <pre className="youtube-propuesta">{estado.descripcion.texto}</pre>
          <p className="muted small">{estado.descripcion.razon}</p>
          <button
            className="ghost"
            disabled={cerrado || trabajando || enviando}
            onClick={() => {
              usarDescripcion(estado.descripcion!.texto)
              setHecho('aplicada')
            }}
          >
            {t.usarDescripcion}
          </button>
        </details>
      )}
      {!r && (v.tituloPropuesto || v.miniaturaPropuesta) && (
        <div className="youtube-sugerencia-anterior">
          <strong>{t.recomendacionAnterior}</strong>
          <span className="muted small">{v.propuestaFuente}</span>
          {v.tituloPropuesto && (
            <div className="youtube-titulo-sugerido">
              <span>{v.tituloPropuesto}</span>
              <button className="ghost" disabled={cerrado} onClick={() => usarTitulo(v.tituloPropuesto!)}>
                {t.usarTitulo}
              </button>
            </div>
          )}
          {v.miniaturaPropuesta && (
            <div>
              <strong className="small">{t.miniaturaPropuesta}</strong>
              <p className="youtube-concepto">{v.miniaturaPropuesta}</p>
            </div>
          )}
        </div>
      )}
      {r && (
        <>
          <div className="youtube-sugerencias">
            <div>
              <strong>{t.tituloRecomendado}</strong>
              <div className="youtube-titulo-sugerido">
                <span>{r.titulo.principal}</span>
                <button className="ghost" disabled={cerrado} onClick={() => usarTitulo(r.titulo.principal)}>
                  {t.usarTitulo}
                </button>
              </div>
              <p className="muted small">{r.titulo.razon}</p>
              <details>
                <summary>{t.otrosTitulos(r.titulo.alternativas.length)}</summary>
                <div className="youtube-alternativas">
                  {r.titulo.alternativas.map((titulo) => (
                    <button key={titulo} disabled={cerrado} onClick={() => usarTitulo(titulo)}>
                      {titulo}
                    </button>
                  ))}
                </div>
              </details>
            </div>
            <div>
              <strong>{t.miniaturaRecomendada}</strong>
              <p className="youtube-concepto">{r.miniatura.concepto}</p>
              {r.miniatura.texto && (
                <p className="small">{rico(t.textoEnImagen, { texto: () => <strong>{r.miniatura.texto}</strong> })}</p>
              )}
              <p className="small youtube-concepto">{r.miniatura.composicion}</p>
              <p className="muted small">{r.miniatura.razon}</p>
              <details>
                <summary>{t.promptMiniatura}</summary>
                <pre className="youtube-propuesta">{r.miniatura.prompt}</pre>
              </details>
              <p className="muted small">{t.propuestaVisual}</p>
            </div>
          </div>
          <details className="youtube-evidencia" open>
            <summary>{t.analisisY(r.tema)}</summary>
            <p className="youtube-concepto">{r.analisis}</p>
            <div className="youtube-referencias">
              {r.referencias.map((ref) => (
                <article key={ref.id}>
                  {ref.miniatura && (
                    <button
                      className="youtube-portada-imagen"
                      onClick={() => verImagen(ref.miniatura!)}
                      title={t.ampliarMiniatura(ref.titulo)}
                    >
                      <img src={ref.miniatura} alt={t.referencia(ref.titulo)} loading="lazy" />
                    </button>
                  )}
                  <a href={ref.url} target="_blank" rel="noreferrer">
                    {ref.titulo}
                  </a>
                  <span className="muted small">
                    {ref.canal} · {t.vistas(ref.vistas)}
                    {ref.fecha ? ` · ${ref.fecha}` : ''}
                  </span>
                  <span className="muted small">
                    {ref.x !== undefined ? t.sobreMediana(ref.x.toFixed(1), ref.muestra) : t.sinComparacion} ·{' '}
                    {ref.origen}
                  </span>
                  <span className="muted small">
                    {ref.transcripcion ? t.conTranscripcion : t.sinTranscripcion} ·{' '}
                    {ref.miniatura ? t.miniaturaVista : t.sinVisual}
                  </span>
                  <span className="muted small">{t.consultados(new Date(ref.leido).toLocaleDateString(idioma()))}</span>
                  {ref.observacion && <p className="small youtube-concepto">{ref.observacion}</p>}
                </article>
              ))}
            </div>
            <details>
              <summary>{t.contenidoYLimites}</summary>
              <div className="youtube-fotogramas">
                {r.fotogramas.map((src, i) => (
                  <button className="youtube-portada-imagen" key={src} onClick={() => verImagen(src)}>
                    <img src={src} alt={t.fotograma(i + 1)} loading="lazy" />
                  </button>
                ))}
              </div>
              <ul>
                {r.limites.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
              <p className="muted small">{t.analisisDel(new Date(r.fecha).toLocaleString(idioma()))}</p>
            </details>
          </details>
        </>
      )}
    </section>
  )
}
