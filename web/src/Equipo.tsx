import { type ReactNode, useEffect, useState } from 'react'
import type { Equipo } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Icono, type NombreIcono } from './Iconos'
import { useIdioma, useTextos } from './idioma'

type Textos = ReturnType<typeof useTextos<'opciones'>>['equipo']

/** «unos 40 s», «unos 3 min», «unas 2 h 10 min». */
export function tiempo(t: Textos, s: number) {
  if (s < 90) return t.segundos(Math.max(5, Math.round(s / 5) * 5))
  const total = Math.round(s / 60)
  if (total < 60) return t.minutos(total)
  const h = Math.floor(total / 60)
  const min = total % 60
  return min ? t.horasYMinutos(h, min) : t.horas(h)
}

/** «40 s», «3 min», «2 h 10 min»: el tiempo a secas, para una lista de varios. */
export function tiempoCorto(s: number) {
  if (s < 90) return `${Math.max(5, Math.round(s / 5) * 5)} s`
  const total = Math.round(s / 60)
  const [h, min] = [Math.floor(total / 60), total % 60]
  return [h && `${h} h`, min && `${min} min`].filter(Boolean).join(' ')
}

/** Quién pasa la voz a texto: Whisper en la NVIDIA, Parakeet en el procesador, o Whisper en el procesador, el lento. */
const quienTranscribe = (t: Textos, e: Equipo) =>
  e.motor !== 'whisper' ? t.conProcesador : e.nvidia ? t.conTarjeta : t.conProcesadorLento

/** Quién exporta el video: el encoder de hardware que midió `equipo.cjs`, o el procesador. */
function exporta(t: Textos, { nombre, ms, x264 }: NonNullable<Equipo['encode']>) {
  if (nombre === 'libx264') return t.exportaProcesador
  const quien = (t.codificadores as Record<string, string>)[nombre] ?? nombre
  return x264 && ms ? t.exportaMasRapido(quien, Math.round(x264 / ms)) : t.exportaPor(quien)
}

function memoria(t: Textos, { nivel, libreMb, agentesMb }: NonNullable<Equipo['recursos']>) {
  if (nivel !== 'critico') return t.justa(libreMb)
  return agentesMb ? t.limiteConAgentes(libreMb, Math.round(agentesMb / 1024)) : t.limite(libreMb)
}

/** Lo que lee el aviso y la tarjeta, con la mejora en curso mirada cada tres segundos. */
function useEquipo() {
  const idioma = useIdioma()
  const [e, setE] = useState<Equipo>()
  const [error, setError] = useState('')
  const leer = () => api<Equipo>('/api/equipo').then(setE, (x) => setError(x.message))
  // En qué va y sus errores vienen del servidor: al cambiar de idioma se piden otra vez.
  useEffect(() => void leer(), [idioma])
  // Mientras mide (unos 30 s) o baja la mejora.
  const trabajando = !!e?.midiendo || !!e?.mejora?.estado
  useEffect(() => {
    if (!trabajando) return
    const id = setInterval(leer, 3000)
    return () => clearInterval(id)
  }, [trabajando])
  const mejorar = () => api<Equipo>('/api/equipo/mejorar', {}).then(setE)
  return { e, setE, error, setError, mejorar }
}

/**
 * Arriba del hilo nuevo: si esta computadora puede ir más rápido (Parakeet, en una sin
 * NVIDIA que aún transcribe con Whisper), lo dice y lo baja con un clic. Mientras baja, en qué va.
 */
export function AvisoEquipo() {
  const t = useTextos('opciones').equipo
  const { e, mejorar } = useEquipo()
  const [preguntar, setPreguntar] = useState(false)
  if (!e?.mejora) return null
  if (e.mejora.estado) return <span className="aviso-version quieto">{e.mejora.paso ?? t.acelerandoEquipo}</span>
  return (
    <>
      <button
        className="aviso-version"
        title={e.mejora.error ? t.ultimaFallo(e.mejora.error) : t.masRapido}
        onClick={() => setPreguntar(true)}
      >
        {t.acelerarHermit}
      </button>
      {preguntar && (
        <Confirm title={t.preguntaAcelerar} action={t.acelerar} onConfirm={mejorar} onClose={() => setPreguntar(false)}>
          {t.porQue}
          {e.mejora.error && <span className="bad small fila-extra">{t.ultimaFallo(e.mejora.error)}</span>}
        </Confirm>
      )}
    </>
  )
}

/**
 * Opciones → Tu equipo (`server/equipo.ts`): qué tiene esta computadora y cuánto tarda en lo que hace todo video. Debajo,
 * lo que tarda cada estilo, de los videos ya terminados aquí.
 */
export function TuEquipo() {
  const t = useTextos('opciones').equipo
  const { e, setE, error, setError, mejorar } = useEquipo()

  function medir() {
    setError('')
    api<Equipo>('/api/equipo/medir', {}).then(setE, (x) => setError(x.message))
  }

  const voz = !e?.motor
    ? t.faltaPython
    : e.midiendo
      ? t.midiendo
      : e.voz
        ? `${t.vozTarda(tiempo(t, e.voz.carga + e.voz.veces * 600))} ${quienTranscribe(t, e)}`
        : e.error
          ? t.sinMedir(e.error)
          : t.vozSinMedir
  const estilos = Object.values(e?.etapas ?? {})

  return (
    <>
      <section className="grupo">
        <div className="grupo-titulo">
          <h2>{t.titulo}</h2>
        </div>
        <div className="panel">
          {!e ? (
            <div className="item fila muted small">{error || t.mirando}</div>
          ) : (
            <>
              <Fila
                icono="monitor"
                nombre={t.computadora}
                detalle={[e.procesador, t.memoria(Math.round(e.memoria / 2 ** 30)), e.tarjeta]
                  .filter(Boolean)
                  .join(' · ')}
              />
              <Fila icono="sonido" nombre={t.vozATexto} detalle={voz}>
                {e.mejora &&
                  (e.mejora.estado ? (
                    <span className="estado">{e.mejora.paso ?? t.acelerando}</span>
                  ) : (
                    <button
                      className="primary"
                      title={t.porQue}
                      onClick={() => mejorar().catch((x) => setError(x.message))}
                    >
                      {t.acelerar}
                    </button>
                  ))}
                {!e.mejora && e.motor?.startsWith('parakeet') && !e.midiendo && (
                  <button className="ghost small" onClick={medir}>
                    {t.medirOtraVez}
                  </button>
                )}
              </Fila>
              {e.ingles && (
                <Fila
                  icono="microfono"
                  nombre={t.vozIngles}
                  detalle={(e.ingles.listo ? t.vozInglesLista : t.vozInglesSeBaja)(Math.round(e.ingles.bytes / 1e6))}
                />
              )}
              <Fila
                icono="video"
                nombre={t.render}
                detalle={[
                  e.tresD?.software && t.sinTarjeta,
                  e.render ? t.renderTarda(tiempo(t, 1800 / e.render.cuadros)) : t.renderSinMedir,
                  e.encode && exporta(t, e.encode)
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
              <Fila icono="claqueta" nombre={t.aLaVez(e.aLaVez)} detalle={t.aLaVezDetalle} />
              {e.recursos && e.recursos.nivel !== 'ok' && (
                <Fila
                  icono="fuego"
                  nombre={e.recursos.nivel === 'critico' ? t.memoriaLimite : t.memoriaJusta}
                  detalle={memoria(t, e.recursos)}
                />
              )}
            </>
          )}
        </div>
        {e && error && <p className="bad small fila-extra">{error}</p>}
        <p className="grupo-nota">{t.nota}</p>
      </section>
      {estilos.length > 0 && (
        <section className="grupo">
          <div className="grupo-titulo">
            <h2>{t.porEstilo}</h2>
          </div>
          <div className="panel">
            {estilos.map((est) => (
              <div className="item estilo-tiempos" key={est.nombre}>
                <strong>{est.nombre}</strong>
                <dl>
                  {Object.entries(est.etapas).map(([etapa, m]) => (
                    <div key={etapa}>
                      <dt>{etapa}</dt>
                      <dd>{tiempoCorto(m.seg)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="grupo-nota">{t.porEstiloNota}</p>
        </section>
      )}
    </>
  )
}

function Fila({
  icono,
  nombre,
  detalle,
  children
}: {
  icono: NombreIcono
  nombre: string
  detalle: string
  children?: ReactNode
}) {
  return (
    <div className="item">
      <div className="fila">
        <span className="logo" aria-hidden>
          <Icono de={icono} />
        </span>
        <div className="fila-nombre">
          <strong>{nombre}</strong>
          <span>{detalle}</span>
        </div>
        {children}
      </div>
    </div>
  )
}
