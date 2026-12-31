import { useEffect, useState } from 'react'
import { NOMBRE_AGENTE, proveedorDe } from '../../shared/providers'
import type { OrigenMejora, PublicacionComunidad, SessionMeta } from '../../shared/types'
import { api } from './api'
import { abrirPublicacion } from './Comunidad'
import { Escribir } from './Escribir'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { MarcaAgente } from './Logos'
import { escuchar, type Senales } from './senales'
import './PedirMejora.css'

/**
 * «Pedir una mejora», desde cualquier hilo: el símbolo de su agente en el encabezado, el que sale junto a «Citar» y el de
 * cada error lo abren (`pedirMejora` de etiquetas.ts) con el hilo y lo que pasó. Escribes lo que debería ser distinto, como
 * te salga, y «Ayúdame a decirlo» le pide al agente del hilo (Claude o ChatGPT) que lo entienda con lo que pasaba en él. Se publica en Mejoras de la
 * comunidad, donde todos la ven; el hilo de donde salió no se publica (se queda en esta computadora, `server/comunidad.ts`).
 * Un aviso lleva a ella.
 */
export function PedirMejora({ sessions }: { sessions: SessionMeta[] }) {
  const { mejora: t, cerrarEsc } = useTextos('marco')
  const [origen, setOrigen] = useState<OrigenMejora | null>(null)
  const [anotada, setAnotada] = useState<PublicacionComunidad | null>(null)

  useEffect(() => {
    const abrir = ({ hilo, cita }: Senales['pedir-mejora']) => {
      setOrigen({
        hilo,
        titulo: sessions.find((s) => s.id === hilo)?.title ?? '',
        ...(cita?.trim() ? { cita: cita.trim() } : {})
      })
    }
    return escuchar('pedir-mejora', abrir)
  }, [sessions])
  useEffect(() => {
    if (!origen) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setOrigen(null)
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [origen])
  useEffect(() => {
    if (!anotada) return
    const t = setTimeout(() => setAnotada(null), 6000)
    return () => clearTimeout(t)
  }, [anotada])

  const modelo = origen && sessions.find((s) => s.id === origen.hilo)?.model
  const agente = modelo ? proveedorDe(modelo) : 'claude'
  return (
    <>
      {origen && (
        <div className="pm-velo" onMouseDown={(e) => e.target === e.currentTarget && setOrigen(null)}>
          <div className="pm-caja" role="dialog" aria-modal="true" aria-labelledby="pm-titulo">
            <header className="pm-cabeza">
              <span className="pm-marca">
                <MarcaAgente de={agente} />
              </span>
              <div>
                <h2 id="pm-titulo">{t.pedir}</h2>
                <p>{t.ayuda(NOMBRE_AGENTE[agente])}</p>
              </div>
              <button className="pm-cerrar" title={cerrarEsc} onClick={() => setOrigen(null)}>
                <Icono de="cerrar" />
              </button>
            </header>
            <div className="pm-desde">
              <div className="pm-desde-titulo">
                <Icono de="hilo" /> {origen.titulo ? t.desde(origen.titulo) : t.desdeEste}
              </div>
              {origen.cita && <blockquote>{origen.cita}</blockquote>}
            </div>
            <Escribir
              key={`${origen.hilo}:${origen.cita ?? ''}`}
              compacto
              placeholder={t.ejemplo}
              accion={t.publicar}
              autoFocus
              ayuda
              agente={agente}
              origen={origen}
              onListo={async ({ texto, adjuntos }) => {
                const m = await api<PublicacionComunidad>('/api/mejoras', { texto, adjuntos, origen })
                setOrigen(null)
                setAnotada(m)
              }}
              onCancelar={() => setOrigen(null)}
            />
          </div>
        </div>
      )}
      {anotada && (
        <div className="pm-aviso" role="status">
          <Icono de="palomita" /> {t.publicada}
          <button onClick={() => (setAnotada(null), abrirPublicacion(anotada.id))}>{t.verla}</button>
        </div>
      )}
    </>
  )
}
