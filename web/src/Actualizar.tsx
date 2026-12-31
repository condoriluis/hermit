import { useEffect, useState } from 'react'
import type { ActualizacionHermit, AgentesAlDia } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { useIdioma, useTextos } from './idioma'

/**
 * Mientras baja, cada cuánto se pregunta cómo va; si no, cada cuánto se mira si la ventana ya sabe de una versión nueva
 * (pregunta solo a electron/main.ts, que la busca en el cobro: una liberada en un live se ve en minutos).
 */
const BAJANDO = 1000
const CADA = 60_000

const FLECHA = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
)

/**
 * En el header de la app que se vende: si hay una versión nueva de Hermit, el botón que la pone. Lo sabe la
 * ventana de Hermit (electron/main.ts): al confirmar baja solo lo que cambió, cierra Hermit y la vuelve a abrir actualizada.
 * Si algo trabaja cuando acaba de bajar, no lo corta: queda lista y se pone al acabar, o con «Poner ahora».
 */
export function ActualizarHermit() {
  const { actualizar: t } = useTextos('marco')
  const idioma = useIdioma()
  const hermit = window.hermit
  const [a, setA] = useState<ActualizacionHermit>()
  const [preguntar, setPreguntar] = useState(false)
  /** Lo que trabaja al preguntar: se dice antes de bajar nada. */
  const [trabajos, setTrabajos] = useState<string[]>([])
  const bajando = a?.avance !== undefined

  useEffect(() => {
    if (!hermit) return
    const mirar = () => void hermit.actualizacion().then(setA, () => {})
    mirar()
    const reloj = setInterval(mirar, bajando ? BAJANDO : CADA)
    return () => clearInterval(reloj)
  }, [hermit, bajando])
  // Lo que trabaja viene con sus palabras del servidor: en otro idioma se pide otra vez.
  const mirarTrabajos = preguntar && !a?.aMano
  useEffect(() => {
    if (!mirarTrabajos) return setTrabajos([])
    let vivo = true
    api<{ trabajos: string[] }>('/api/ocupado').then(
      (d) => vivo && setTrabajos(d.trabajos),
      () => {}
    )
    return () => {
      vivo = false
    }
  }, [mirarTrabajos, idioma])

  if (!hermit || !a?.nueva) return null
  if (a.espera)
    return (
      <>
        <span className="muted small pie-nota">{a.espera === 'acabar' ? t.listaAlAcabar : t.lista}</span>
        <button
          className="topbar-update"
          title={t.ponerVersion(a.nueva)}
          onClick={() => void hermit.actualizar().then(setA, () => {})}
        >
          {FLECHA}
          {t.ponerAhora}
        </button>
      </>
    )
  if (bajando)
    return (
      <span className="muted small pie-nota">
        {a.avance === 1
          ? t.poniendo
          : a.sinRed
            ? t.sinInternet(a.nueva)
            : t.bajando(a.nueva, Math.round(a.avance! * 100))}
      </span>
    )
  return (
    <>
      <button
        className="topbar-update"
        title={a.novedad ? `Hermit ${a.nueva}\n${a.novedad}` : t.aHermit(a.nueva)}
        onClick={() => setPreguntar(true)}
      >
        {FLECHA}
        {t.nuevaVersion(a.nueva)}
      </button>
      {a.error && <span className="bad small">{a.error}</span>}
      {preguntar && (
        <Confirm
          title={t.preguntaHermit(a.nueva)}
          action={a.aMano ? t.descargar : t.actualizar}
          onConfirm={() => hermit.actualizar().then(setA)}
          onClose={() => setPreguntar(false)}
        >
          {a.aMano ? (
            t.aMano
          ) : (
            <>
              <p>{t.comoVa}</p>
              {trabajos.length > 0 && (
                <>
                  <p>{t.espera}</p>
                  <ul>
                    {trabajos.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </Confirm>
      )}
    </>
  )
}

/**
 * En el header: si Claude Code, Codex u OpenCode sacaron una versión más nueva que la que tienes (`server/agentes.ts`),
 * el botón que la baja, con sus modelos nuevos — un icono con punto menta y las versiones en el tooltip. Los hilos
 * abiertos siguen con la de antes; los nuevos van con la nueva. Mientras baja, un punto que gira.
 */
export function AvisoAgentes() {
  const { actualizar: t } = useTextos('marco')
  const idioma = useIdioma()
  const [a, setA] = useState<AgentesAlDia>()
  const [preguntar, setPreguntar] = useState(false)
  const leer = () => api<AgentesAlDia>('/api/agentes/al-dia').then(setA, () => {})
  // Su error viene con las palabras del servidor: en otro idioma se pide otra vez.
  useEffect(() => void leer(), [idioma])
  const actualizando = !!a?.actualizando
  useEffect(() => {
    if (!actualizando) return
    const id = setInterval(leer, 2000)
    return () => clearInterval(id)
  }, [actualizando])

  if (a?.actualizando)
    return (
      <button className="topbar-btn" disabled title={a.actualizando} aria-label={a.actualizando}>
        <Icono de="descargar" />
      </button>
    )
  if (!a?.nuevos.length)
    return a?.error ? (
      <button className="topbar-btn mal" title={a.error} aria-label={a.error}>
        <Icono de="descargar" />
      </button>
    ) : null
  const nombres = a.nuevos.map((n) => n.nombre)
  const titulo = nombres.length === 1 ? t.unAgente(nombres[0]) : t.losAgentes
  const versiones = a.nuevos.map((n) => `${n.nombre}: ${n.de} → ${n.a}`).join('\n')
  return (
    <>
      <button
        className="topbar-btn aviso"
        title={`${titulo}\n${versiones}`}
        aria-label={titulo}
        onClick={() => setPreguntar(true)}
      >
        <Icono de="descargar" />
        <span className="punto-aviso" />
      </button>
      {preguntar && (
        <Confirm
          title={nombres.length === 1 ? t.preguntaUnAgente(nombres[0]) : t.preguntaLosAgentes}
          action={t.actualizar}
          onConfirm={() => api<AgentesAlDia>('/api/agentes/actualizar', {}).then(setA)}
          onClose={() => setPreguntar(false)}
        >
          {t.seBajan(a.nuevos.map((n) => t.agente(n.nombre, n.de, n.a, n.pesa)))}
          {a.error && <span className="bad small fila-extra">{t.fallo(a.error)}</span>}
        </Confirm>
      )}
    </>
  )
}
