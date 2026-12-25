import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { FuenteProbada, FuenteRadar, FuentesRadar } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { useIdioma, useTextos } from './idioma'
import './RadarOpciones.css'
import { hace } from '../../shared/formato'

/**
 * El radar en Opciones (`server/radar/`): qué noticias sigue, si las está leyendo y un solo campo para darle más. Su fila
 * dice el tema y lo que trajo en 24 h; abierta, enseña las fuentes como fichas, con un punto verde si se leyeron bien,
 * menta si no respondieron y gris si aún no se leen, y su ✕ para quitarlas. En el campo, una web o una @cuenta se prueba
 * y se añade si responde; unas palabras son un tema, y Claude propone sus fuentes, ya probadas, para elegir.
 */

type Textos = ReturnType<typeof useTextos<'opciones'>>['radar']

/** Como las ve el usuario: que una web tenga feed o no es cosa del radar. */
const GRUPOS: Array<{ id: 'webs' | 'cuentasX' | 'tendencias'; tipos: Array<FuenteRadar['tipo']> }> = [
  { id: 'webs', tipos: ['rss', 'pagina'] },
  { id: 'cuentasX', tipos: ['x'] },
  { id: 'tendencias', tipos: ['hn', 'github'] }
]
const tipo = (t: Textos, f: FuenteRadar) =>
  f.tipo === 'x' ? t.cuentaX : f.tipo === 'rss' || f.tipo === 'pagina' ? t.web : ''
/** El de una web es el suyo, que se guarda con ella; solo unas pocas de las de siempre se dicen distinto en cada idioma. */
const nombre = (t: Textos, f: FuenteRadar) =>
  f.tipo === 'x'
    ? `@${f.cuenta}`
    : f.tipo === 'hn'
      ? 'Hacker News'
      : f.tipo === 'github'
        ? 'GitHub Trending'
        : Object.hasOwn(t.nombres, f.nombre)
          ? t.nombres[f.nombre as keyof Textos['nombres']]
          : f.nombre
/** Sin lo que cuenta el servidor de cada una: así se guarda. */
const sola = ({ id: _i, ultima: _u, error: _e, docs: _d, ...f }: FuentesRadar['fuentes'][number]): FuenteRadar => f
/** Lo que se pega como fuente (una dirección, una @cuenta, un subreddit); lo demás es un tema. Como `interpretar` de `probar.ts`. */
const esFuente = (t: string) =>
  /^(@\w{1,15}|r\/\w+|hn|hacker ?news|github( trending)?)$/i.test(t) || /^https?:\/\/|^[\w-]+(\.[\w-]+)+(\/|$)/i.test(t)

export function RadarOpciones() {
  const opciones = useTextos('opciones')
  const base = useTextos('base')
  const t = opciones.radar
  const idioma = useIdioma()
  const [datos, setDatos] = useState<FuentesRadar | null>(null)
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState(false)
  const [reiniciar, setReiniciar] = useState(false)

  // Por qué no respondió cada una viene del servidor: al cambiar de idioma se pide otra vez.
  useEffect(() => void api<FuentesRadar>('/api/radar/fuentes').then(setDatos, (e) => setError(e.message)), [idioma])

  /** Guarda la lista entera (`null`, las de siempre); dice si se pudo. */
  async function guardar(fuentes: FuenteRadar[] | null) {
    setError('')
    try {
      setDatos(await api<FuentesRadar>('/api/radar/fuentes', { fuentes }))
      return true
    } catch (e) {
      setError(mensaje(e))
      return false
    }
  }

  if (!datos) return <div className="item fila muted small">{error || opciones.mirando}</div>
  const lista = datos.fuentes.map(sola)
  const tiene = (id: string) => datos.fuentes.some((f) => f.id === id)
  const sin = (quitar: (f: FuentesRadar['fuentes'][number]) => boolean) =>
    guardar(lista.filter((_, i) => !quitar(datos.fuentes[i])))
  const fallan = datos.fuentes.filter((f) => f.error).length
  const leidas = Math.max(0, ...datos.fuentes.map((f) => f.ultima ?? 0))
  const cuantas = t.fuentes(datos.fuentes.length)
  return (
    <>
      <div className="item">
        <button className="fila fila-boton" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
          <span className="logo">
            <Icono de="radar" />
          </span>
          <span className="fila-nombre">
            <strong>{datos.deSiempre ? t.deSiempre : t.tusFuentes}</strong>
            <span className="una-linea">
              {!datos.fuentes.length
                ? t.ninguna
                : leidas
                  ? t.resumen(cuantas, datos.recientes, hace(leidas))
                  : t.porLeer(cuantas)}
            </span>
          </span>
          <span className={`resumen${abierta ? ' on' : ''}`}>{abierta ? t.plegar : t.ver}</span>
        </button>
        {abierta && (
          <div className="fila-extra radar-fuentes">
            {GRUPOS.map((g) => [g, datos.fuentes.filter((f) => g.tipos.includes(f.tipo))] as const)
              .filter(([, fs]) => fs.length)
              .map(([g, fs]) => (
                <div key={g.id}>
                  <p className="muted small">
                    {t[g.id]} · {fs.length}
                  </p>
                  <div className="radar-chips">
                    {fs.map((f) => (
                      <span
                        key={f.id}
                        className={`radar-chip${f.error ? ' falla' : f.ultima ? '' : ' nueva'}`}
                        title={
                          f.error ? t.noRespondio(f.error) : f.ultima ? t.leida(hace(f.ultima), f.docs) : t.seLeePronto
                        }
                      >
                        {nombre(t, f)}
                        <button
                          aria-label={t.quitar(nombre(t, f))}
                          title={base.quitar}
                          onClick={() => sin((x) => x.id === f.id)}
                        >
                          <Icono de="cerrar" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            {(fallan > 0 || !datos.deSiempre) && (
              <div className="radar-pie">
                {fallan > 0 && (
                  <>
                    <span className="estado falta">{t.fallan(fallan)}</span>
                    <button className="boton" onClick={() => sin((f) => !!f.error)}>
                      {t.quitarFallan(fallan)}
                    </button>
                  </>
                )}
                <span className="spacer" />
                {!datos.deSiempre && (
                  <button className="ghost small" onClick={() => setReiniciar(true)}>
                    {t.volver}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <Anadir tiene={tiene} onAnadir={(fs) => guardar([...lista, ...fs])} onCambiar={guardar} />
      {error && <p className="bad small fila-extra">{error}</p>}
      {reiniciar && (
        <Confirm
          title={t.preguntaVolver}
          action={t.volverAccion}
          onConfirm={() => guardar(null)}
          onClose={() => setReiniciar(false)}
        >
          {t.alVolver(datos.fuentes.length)}
        </Confirm>
      )}
    </>
  )
}

/**
 * El campo para darle más al radar. Una web o una @cuenta se prueba y, si responde, se añade. Unas palabras son un tema:
 * Claude propone sus fuentes, ya probadas, y se añaden las marcadas o se usan solo esas.
 */
function Anadir({
  tiene,
  onAnadir,
  onCambiar
}: {
  tiene(id: string): boolean
  onAnadir(fs: FuenteRadar[]): Promise<boolean>
  onCambiar(fs: FuenteRadar[]): Promise<boolean>
}) {
  const t = useTextos('opciones').radar
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState<'probando' | 'buscando' | null>(null)
  /** Su frase se arma al dibujarla: si cambia el idioma, cambia con él. */
  const [aviso, setAviso] = useState<{ bien: boolean; texto(t: Textos): string } | null>(null)
  const [tema, setTema] = useState('')
  const [propuestas, setPropuestas] = useState<FuenteProbada[] | null>(null)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [cambiar, setCambiar] = useState(false)
  const escrito = texto.trim()

  async function enviar() {
    const fuente = esFuente(escrito)
    setOcupado(fuente ? 'probando' : 'buscando')
    setAviso(null)
    setPropuestas(null)
    try {
      if (fuente) {
        const p = await api<FuenteProbada>('/api/radar/fuentes/probar', { texto: escrito })
        if (!p.ok) setAviso({ bien: false, texto: (t) => t.noSirve(nombre(t, p.fuente), p.detalle) })
        else if (tiene(p.id)) setAviso({ bien: true, texto: (t) => t.yaEsta(nombre(t, p.fuente)) })
        else if (await onAnadir([p.fuente])) {
          setAviso({
            bien: true,
            texto: (t) => t.anadida(nombre(t, p.fuente), p.detalle)
          })
          setTexto('')
        }
      } else {
        setTema(escrito)
        const r = await api<{ propuestas: FuenteProbada[]; error?: string }>('/api/radar/proponer', { tema: escrito })
        setPropuestas(r.propuestas)
        setMarcadas(new Set(r.propuestas.filter((p) => p.ok && !tiene(p.id)).map((p) => p.id)))
        const { error } = r
        if (error) setAviso({ bien: false, texto: () => error })
      }
    } catch (e) {
      setAviso({ bien: false, texto: () => mensaje(e) })
    } finally {
      setOcupado(null)
    }
  }

  const elegidas = propuestas?.filter((p) => marcadas.has(p.id)).map((p) => p.fuente) ?? []
  const listo = (bien = true) => bien && (setPropuestas(null), setTexto(''))
  return (
    <div className="item">
      <form
        className="fila opcion-fila radar-campo"
        onSubmit={(e) => (e.preventDefault(), escrito && !ocupado && enviar())}
      >
        <input placeholder={t.campo} value={texto} onChange={(e) => (setTexto(e.target.value), setAviso(null))} />
        <button className="boton" disabled={!!ocupado || !escrito}>
          {ocupado === 'probando'
            ? t.probando
            : ocupado === 'buscando'
              ? t.buscando
              : escrito && !esFuente(escrito)
                ? t.buscar
                : t.anadir}
        </button>
      </form>
      {(ocupado === 'buscando' || aviso || propuestas) && (
        <div className="fila-extra">
          {ocupado === 'buscando' && <p className="muted small">{t.claudeBusca(tema)}</p>}
          {aviso &&
            (aviso.bien ? (
              <p className="small radar-hecho">
                <Icono de="palomita" />
                {aviso.texto(t)}
              </p>
            ) : (
              <p className="bad small">{aviso.texto(t)}</p>
            ))}
          {propuestas && (
            <>
              <p className="muted small">{t.propuestas(propuestas.length, tema)}</p>
              <div className="radar-propuestas">
                {propuestas.map((p) => {
                  const ya = tiene(p.id)
                  return (
                    <label key={p.id} className={p.ok && !ya ? '' : 'apagada'}>
                      <input
                        type="checkbox"
                        disabled={!p.ok || ya}
                        checked={marcadas.has(p.id)}
                        onChange={(e) =>
                          setMarcadas((m) =>
                            e.target.checked ? new Set(m).add(p.id) : new Set([...m].filter((id) => id !== p.id))
                          )
                        }
                      />
                      <strong className="una-linea">{nombre(t, p.fuente)}</strong>
                      <span className={`una-linea ${p.ok ? 'muted' : 'bad'}`}>
                        {[tipo(t, p.fuente), ya ? t.yaEstaCorto : p.detalle].filter(Boolean).join(' · ')}
                      </span>
                    </label>
                  )
                })}
              </div>
              <div className="opcion-fila">
                <button
                  type="button"
                  className="primary"
                  disabled={!elegidas.length}
                  onClick={() => onAnadir(elegidas).then(listo)}
                >
                  {t.anadirMarcadas(elegidas.length)}
                </button>
                <button type="button" className="boton" disabled={!elegidas.length} onClick={() => setCambiar(true)}>
                  {t.soloEstas}
                </button>
                <button type="button" className="ghost" onClick={() => listo()}>
                  {t.descartar}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {cambiar && (
        <Confirm
          title={t.preguntaSolo}
          action={t.soloEstas}
          onConfirm={() => onCambiar(elegidas).then(listo)}
          onClose={() => setCambiar(false)}
        >
          {t.alUsarSolo(elegidas.length)}
        </Confirm>
      )}
    </div>
  )
}
