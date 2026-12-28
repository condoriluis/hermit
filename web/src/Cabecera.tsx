import { useEffect, useState, type RefObject } from 'react'
import { useFlow } from './Flow'
import { Icono } from './Iconos'
import { CampanaAvisos, type Terminado } from './BarraEstado'
import { ActualizarHermit, AvisoAgentes } from './Actualizar'
import { rico, useTextos } from './idioma'
import { navegacion, useNavegacion } from './navegacion'
import './Marco.css'

/** En Mac la barra de título nativa solo esconde el texto: quedan los semáforos, que tapan la esquina. */
const ES_MAC = /Mac/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent)

/**
 * La cabecera fija (34px): a la izquierda la marca, plegar la barra y atrás/adelante; en el centro, Buscar (Ctrl+K);
 * a la derecha, las actualizaciones (agentes y app), los créditos de Flow, la comunidad, la campana de avisos,
 * Opciones y —solo en Windows y Linux, donde la barra de título está oculta— los controles de ventana. En la app
 * también se puede arrastrar.
 */
export function Cabecera({
  plegada,
  plegar,
  onNuevo,
  enOpciones,
  onOpciones,
  avisosComunidad = 0,
  terminadas = [],
  alAbrirAviso,
  busca,
  setBusca,
  campoBusca
}: {
  plegada: boolean
  plegar(p: boolean): void
  onNuevo(): void
  enOpciones: boolean
  onOpciones(seccion?: string): void
  /** Los avisos de la comunidad sin leer: van de cuenta en el botón. */
  avisosComunidad?: number
  /** Los hilos que terminaron o esperan sin verse: alimentan la campana de avisos. */
  terminadas?: Terminado[]
  /** Abre el hilo de un aviso de la campana. */
  alAbrirAviso?(id: string): void
  busca: string
  setBusca(s: string): void
  campoBusca: RefObject<HTMLInputElement | null>
}) {
  const { cabecera: t, comunidad } = useTextos('marco')
  const nav = useNavegacion()
  return (
    <header className={`topbar${ES_MAC ? ' maca' : ''}`}>
      <div className="topbar-izq">
        <button className="topbar-brand" onClick={onNuevo} title={t.marca} aria-label={t.marcaNombre}>
          <img src="/icon.svg" alt="" />
          <span>Hermit</span>
        </button>
        <button
          className="topbar-btn"
          title={plegada ? t.desplegar : t.plegar}
          aria-label={plegada ? t.desplegarNombre : t.plegarNombre}
          aria-expanded={!plegada}
          onClick={() => plegar(!plegada)}
        >
          <Icono de="panel" />
        </button>
        <button
          className="topbar-btn"
          title={t.atras}
          aria-label={t.atras}
          disabled={!nav[0]}
          onClick={navegacion.atras}
        >
          <Icono de="navAtras" />
        </button>
        <button
          className="topbar-btn"
          title={t.adelante}
          aria-label={t.adelante}
          disabled={!nav[1]}
          onClick={navegacion.adelante}
        >
          <Icono de="navAdelante" />
        </button>
      </div>
      <label className="topbar-buscar" title={t.buscarAyuda}>
        <Icono de="buscar" />
        <input
          ref={campoBusca}
          placeholder={t.buscar}
          aria-label={t.buscarHilos}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (setBusca(''), e.currentTarget.blur())}
        />
        {busca ? (
          <button
            className="buscar-x"
            title={t.borrarBusqueda}
            aria-label={t.borrarBusqueda}
            onClick={() => setBusca('')}
          >
            ✕
          </button>
        ) : (
          <kbd>Ctrl K</kbd>
        )}
      </label>
      <div className="topbar-der">
        <AvisoAgentes />
        <ActualizarHermit />
        <CreditosFlow onOpciones={onOpciones} />
        <button
          className="topbar-btn"
          title={avisosComunidad ? t.comunidadSinLeer(avisosComunidad) : comunidad}
          aria-label={comunidad}
          onClick={() => (location.hash = '#/comunidad')}
        >
          <Icono de="personas" />
          {avisosComunidad > 0 && (
            <span className="topbar-cuenta">{avisosComunidad > 99 ? '99+' : avisosComunidad}</span>
          )}
        </button>
        <CampanaAvisos
          terminadas={terminadas}
          avisosComunidad={avisosComunidad}
          alAbrir={(id) => alAbrirAviso?.(id)}
          alComunidad={() => (location.hash = '#/comunidad')}
        />
        <button
          className={`topbar-btn${enOpciones ? ' on' : ''}`}
          title={t.opciones}
          aria-label={t.opciones}
          aria-current={enOpciones || undefined}
          onClick={() => onOpciones()}
        >
          <Icono de="ajustes" />
        </button>
        {!ES_MAC && <VentanaControles />}
      </div>
    </header>
  )
}

/**
 * Minimizar, maximizar/restaurar y cerrar: la ventana de Hermit (`window.hermit.ventana`). En un navegador no están. Se
 * llaman sin el evento del clic: el puente de Electron copia cada argumento, y un evento no se puede copiar.
 */
function VentanaControles() {
  const { cabecera: t } = useTextos('marco')
  const base = useTextos('base')
  const v = window.hermit?.ventana
  const [max, setMax] = useState(false)
  useEffect(() => {
    if (!v) return
    void v.estado().then(setMax, () => {})
    return v.oirEstado(setMax)
  }, [v])
  if (!v) return null
  return (
    <div className="ventana-ctrls">
      <button title={t.minimizar} aria-label={t.minimizar} onClick={() => v.minimizar()}>
        <Icono de="minimizar" />
      </button>
      <button
        title={max ? t.restaurar : t.maximizar}
        aria-label={max ? t.restaurar : t.maximizar}
        onClick={() => v.alternar()}
      >
        <Icono de={max ? 'restaurar' : 'maximizar'} />
      </button>
      <button className="ventana-cerrar" title={base.cerrar} aria-label={base.cerrar} onClick={() => v.cerrar()}>
        <Icono de="cerrar" />
      </button>
    </div>
  )
}

/** Los créditos de Google Flow y cuánto rinden en videos (10 por clip de 8 s en Veo Lite). */
function ayudaCreditos(t: ReturnType<typeof useTextos<'marco'>>['cabecera'], creditos: number, cuentas: number) {
  if (creditos <= 0) return t.sinCreditos(creditos, cuentas)
  const clips = Math.floor(creditos / 10)
  if (clips === 0) return t.pocosCreditos(creditos, cuentas)
  const seg = clips * 8
  const tiempo = seg >= 60 ? `~${Math.floor(seg / 60)} min${seg % 60 ? ` ${seg % 60} s` : ''}` : `~${seg} s`
  return t.creditosRinden(creditos, cuentas, tiempo, clips)
}

/** Los créditos de Google Flow que quedan, con su punto de color; al pulsarla abre Opciones en Google Flow. */
function CreditosFlow({ onOpciones }: { onOpciones(seccion?: string): void }) {
  const { cabecera: t } = useTextos('marco')
  const { estado: flow } = useFlow()
  const nCuentas = flow?.cuentas?.length ?? 0
  if (!nCuentas) return null
  const quedan = flow?.quedan ?? 0
  const punto = quedan > 20 ? 'ok' : quedan > 0 ? 'aviso' : 'vacio'
  return (
    <button
      type="button"
      className="creditos-pill"
      title={t.abrirFlow}
      aria-label={t.creditosNombre(quedan, nCuentas)}
      onClick={() => onOpciones('flow')}
      data-tooltip={ayudaCreditos(t, quedan, nCuentas)}
    >
      <span className={`flow-dot ${punto}`} />
      <span>{rico(t.creditos(quedan), { palabra: (x) => <span className="creditos-palabra">{x}</span> })}</span>
    </button>
  )
}
