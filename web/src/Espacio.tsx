import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Espacio, EstadoTrabajo, GrupoEspacio, IdEspacio } from '../../shared/types'
import { api } from './api'
import { Icono } from './Iconos'
import { useIdioma, useTextos } from './idioma'

const gb = (b: number) =>
  b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : b > 0 ? '<1 MB' : '0 MB'
/** Lo que no vale un botón: menos de esto no se enseña. */
const MINIMO = 20e6
/** El ejemplo de ruta según el sistema: `D:\…` en Windows, `~/…` en Mac y Linux (el servidor expande `~`). */
const EJEMPLO_CARPETA = /Windows/.test(navigator.userAgent) ? 'D:\\HermitVideos' : '~/HermitVideos'

/**
 * Opciones → Espacio en disco (`server/espacio.ts`): cuánto queda libre y lo que Hermit y sus videos dejaron y ya no
 * hace falta. Lo seguro va junto en «Liberar» (y Hermit lo borra solo cada 6 horas); lo demás, cada uno con su botón.
 */
export function EspacioDisco() {
  const t = useTextos('espacio')
  const base = useTextos('base')
  const idioma = useIdioma()
  const [e, setE] = useState<Espacio>()
  const [error, setError] = useState('')
  const [liberando, setLiberando] = useState<IdEspacio[] | 'seguros' | null>(null)

  const leer = () => api<Espacio>('/api/espacio').then(setE, (x) => setError(x.message))
  // Los nombres de lo que se borra los escribe el servidor: con otro idioma se piden otra vez.
  useEffect(() => void leer(), [idioma])

  async function liberar(grupos?: IdEspacio[]) {
    setLiberando(grupos ?? 'seguros')
    setError('')
    try {
      setE(await api<Espacio>('/api/espacio', { grupos }))
    } catch (x) {
      setError(mensaje(x))
    } finally {
      setLiberando(null)
    }
  }

  // Los sueltos se enseñan siempre que haya: aunque pesen poco, cada archivo es una decisión del usuario.
  const visibles = e?.grupos.filter((g) => g.bytes >= MINIMO || (g.id === 'sueltos' && g.cuantos > 0)) ?? []
  const seguros = visibles.filter((g) => g.seguro)
  const totalSeguro = seguros.reduce((n, g) => n + g.bytes, 0)
  const ocupado = liberando !== null

  const [trabajo, setTrabajo] = useState<EstadoTrabajo>()
  const [rutaInput, setRutaInput] = useState('')
  const [editandoTrabajo, setEditandoTrabajo] = useState(false)
  const [guardandoTrabajo, setGuardandoTrabajo] = useState(false)
  const [errorTrabajo, setErrorTrabajo] = useState('')

  const leerTrabajo = () =>
    api<EstadoTrabajo>('/api/trabajo').then((t) => {
      setTrabajo(t)
      setRutaInput(t.porDefecto ? '' : t.ruta)
    })

  useEffect(() => {
    void leerTrabajo()
  }, [])

  async function guardarRutaTrabajo(nuevaRuta: string | null) {
    setGuardandoTrabajo(true)
    setErrorTrabajo('')
    try {
      const resp = await api<EstadoTrabajo>('/api/trabajo', { ruta: nuevaRuta })
      setTrabajo(resp)
      setRutaInput(resp.porDefecto ? '' : resp.ruta)
      setEditandoTrabajo(false)
    } catch (err) {
      setErrorTrabajo(mensaje(err))
    } finally {
      setGuardandoTrabajo(false)
    }
  }

  return (
    <section className="grupo">
      <div className="grupo-titulo">
        <h2>{t.titulo}</h2>
        {totalSeguro > 0 && (
          <button className="boton" disabled={ocupado} onClick={() => liberar()}>
            {liberando === 'seguros' ? t.liberando : t.liberar(gb(totalSeguro))}
          </button>
        )}
      </div>
      <div className="panel">
        <div className="item">
          <div className="fila">
            <span className="logo" aria-hidden>
              <Icono de="carpeta" />
            </span>
            <div className="fila-nombre">
              <strong>{t.carpeta}</strong>
              <span>
                {trabajo ? (trabajo.porDefecto ? t.porDefecto(trabajo.ruta) : trabajo.ruta) : t.cargandoCarpeta}
              </span>
            </div>
            {!editandoTrabajo ? (
              <button className="ghost small" onClick={() => setEditandoTrabajo(true)}>
                {t.cambiarCarpeta}
              </button>
            ) : null}
          </div>
          {editandoTrabajo && (
            <form
              className="fila-extra fila-campos"
              onSubmit={(ev) => {
                ev.preventDefault()
                void guardarRutaTrabajo(rutaInput.trim() || null)
              }}
            >
              <input
                type="text"
                className="input"
                placeholder={t.ejemplo(EJEMPLO_CARPETA)}
                value={rutaInput}
                onChange={(ev) => setRutaInput(ev.target.value)}
                disabled={guardandoTrabajo}
              />
              <button type="submit" className="primary small" disabled={guardandoTrabajo}>
                {guardandoTrabajo ? base.guardando : base.guardar}
              </button>
              <button
                type="button"
                className="ghost small"
                disabled={guardandoTrabajo}
                onClick={() => {
                  setEditandoTrabajo(false)
                  setRutaInput(trabajo?.porDefecto ? '' : (trabajo?.ruta ?? ''))
                  setErrorTrabajo('')
                }}
              >
                {base.cancelar}
              </button>
            </form>
          )}
          {errorTrabajo && <p className="bad small fila-extra">{errorTrabajo}</p>}
        </div>
        {!e ? (
          <div className="item fila muted small">{error || t.midiendo}</div>
        ) : (
          <>
            <div className="item">
              <div className="fila">
                <span className="logo" aria-hidden>
                  <Icono de="basura" />
                </span>
                <div className="fila-nombre">
                  <strong>{t.libres(gb(e.libre), gb(e.total), e.disco)}</strong>
                  <span>
                    {e.liberado ? `${t.seLiberaron(gb(e.liberado))} ` : ''}
                    {visibles.length ? t.nadaTuyo : t.nadaSobra}
                    {e.motivo ? ` ${e.motivo}` : ''}
                  </span>
                </div>
              </div>
            </div>
            {visibles.map((g) => (
              <Fila
                key={g.id}
                g={g}
                liberando={ocupado && (liberando === 'seguros' ? g.seguro : liberando.includes(g.id))}
                disabled={ocupado}
                onLiberar={() => liberar([g.id])}
              />
            ))}
          </>
        )}
      </div>
      {e && error && <p className="bad small fila-extra">{error}</p>}
      <p className="grupo-nota">{t.nota}</p>
    </section>
  )
}

function Fila({
  g,
  liberando,
  disabled,
  onLiberar
}: {
  g: GrupoEspacio
  liberando: boolean
  disabled: boolean
  onLiberar(): void
}) {
  const t = useTextos('espacio')
  const base = useTextos('base')
  return (
    <div className="item">
      <div className="fila">
        <div className="fila-nombre">
          <strong>{g.nombre}</strong>
          <span>{g.detalle}</span>
        </div>
        <span className="estado">{gb(g.bytes)}</span>
        <button className={g.seguro ? 'ghost small' : 'primary'} disabled={disabled} onClick={onLiberar}>
          {liberando ? t.borrando : base.borrar}
        </button>
      </div>
    </div>
  )
}
