import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Licencia } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Dialogo } from './Dialogo'
import { recordado, recordar } from './recordado'
import { rico, useIdioma, useTextos } from './idioma'
import './Licencia.css'
import { idioma } from '../../shared/idioma'

const dinero = (n: number) => `$${n.toLocaleString(idioma())}`
const fecha = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(idioma(), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
/** La página de Hermit: ahí se apoya, y tiene los términos y el aviso de privacidad. */
const PAGINA = 'https://myhermit.vercel.app'
/** Cada cuántos inicios sale el recordatorio a quien no apoya. */
const CADA = 10
const INICIOS = 'hermit:inicios'

/** Si la clave quita el recordatorio: un apoyo vigente o un lugar gratis de por vida (de cuando Hermit se vendía). */
const apoya = (l?: Licencia) => !!l?.activa && l.plan !== 'cuenta'
/** «**Te llegó a tu correo**…»: las negritas de los textos. */
const negrita = { b: (x: ReactNode) => <b>{x}</b> }
/** Un enlace a la página de Hermit dentro de un texto. */
const enlace = (ruta: string) => (x: ReactNode) => (
  <a href={`${PAGINA}/${ruta}`} target="_blank" rel="noreferrer">
    {x}
  </a>
)
/** Pone el cursor en el campo sin mover la página: `autoFocus` la bajaba en una ventana pequeña y tapaba el título. */
const enfocar = (campo: HTMLInputElement | null) => campo?.focus({ preventScroll: true })
const apoyar = () => window.open(`${PAGINA}/#apoyo`, '_blank')

/**
 * Hermit es gratis (`server/licencia.ts`). Cada `CADA` inicios, a quien no apoya le recuerda que puede hacerlo, sin
 * bloquear nada: «Recordarme más tarde» vuelve a contar desde cero. Un inicio es una ventana nueva (`sessionStorage`).
 */
export function Recordatorio() {
  const t = useTextos('opciones').apoyo
  const [licencia, setLicencia] = useState<Licencia>()
  const [abierto, setAbierto] = useState(false)
  const [clave, setClave] = useState(false)

  useEffect(() => {
    if (recordado(INICIOS, 'sessionStorage')) return
    recordar(INICIOS, '1', 'sessionStorage')
    const inicios = Number(recordado(INICIOS) ?? 0) + 1
    recordar(INICIOS, String(inicios))
    if (inicios < CADA) return
    // Sin conexión con el cobro, no se sabe si apoya: no se le molesta.
    api<Licencia>('/api/licencia').then(
      (l) => (setLicencia(l), setAbierto(!apoya(l) && !l.error)),
      () => {}
    )
  }, [])

  function luego() {
    recordar(INICIOS, '0')
    setAbierto(false)
  }

  if (!abierto || !licencia) return null
  return (
    <Dialogo titulo={t.recordatorio} clase="licencia-caja" onCerrar={luego}>
      {clave ? (
        <Clave
          licencia={licencia}
          onCambio={(l) => (setLicencia(l), apoya(l) && setAbierto(false))}
          onVolver={() => setClave(false)}
        />
      ) : (
        <>
          <Cabeza titulo={t.esGratis}>{rico(t.porQue, negrita)}</Cabeza>
          <div className="licencia-pie">
            <button className="primary" autoFocus onClick={() => (apoyar(), luego())}>
              {t.apoyar}
            </button>
            <button className="ghost" onClick={() => setClave(true)}>
              {t.yaApoyo}
            </button>
            <button className="ghost" onClick={luego}>
              {t.luego}
            </button>
          </div>
        </>
      )}
    </Dialogo>
  )
}

/** Pegar la clave del apoyo, la de otra computadora, la de antes de reinstalar o la de la cuenta gratis recién creada (`aviso`). */
function Clave({
  licencia,
  aviso,
  onCambio,
  onVolver
}: {
  licencia: Licencia
  aviso?: ReactNode
  onCambio(l: Licencia): void
  onVolver(): void
}) {
  const t = useTextos('opciones').clave
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  /** La clave es buena pero no vale ahora: se dice en el idioma de cada momento. */
  const [noVale, setNoVale] = useState<'sinConfirmar' | 'yaTermino' | null>(null)

  async function usarClave(e: FormEvent) {
    e.preventDefault()
    if (ocupado) return
    setOcupado(true)
    setError('')
    setNoVale(null)
    try {
      const l = await api<Licencia>('/api/licencia/clave', { clave })
      if (!l.activa) setNoVale(l.estado === 'pending' ? 'sinConfirmar' : 'yaTermino')
      onCambio(l)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Cabeza titulo={t.titulo}>
        {aviso ?? (
          <>
            {rico(t.llego, negrita)}
            {licencia.plan === 'cuenta' && ` ${t.seQuedaTuCuenta}`}
          </>
        )}
      </Cabeza>
      <form onSubmit={usarClave}>
        <div className="licencia-campos">
          <label>
            {t.tuClave}
            <input
              className="mono"
              autoFocus
              // texto-fijo: la forma de una clave, igual en todos los idiomas
              placeholder="HERMIT-XXXX-XXXX-XXXX-XXXX"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <span className="muted small">{t.sirveEnDos}</span>
          {(error || noVale) && <p className="bad small">{error || (noVale && t[noVale])}</p>}
        </div>
        <div className="licencia-pie">
          <button className="primary" disabled={ocupado || !clave.trim()}>
            {ocupado ? t.revisando : t.usar}
          </button>
          <button type="button" className="ghost" onClick={onVolver}>
            {t.volver}
          </button>
        </div>
        <Privacidad />
      </form>
    </>
  )
}

/** La cuenta gratis, para entrar a la comunidad (`Comunidad.tsx`). */
export function Unirse({ onListo }: { onListo(): void }) {
  const t = useTextos('opciones').unirse
  const [email, setEmail] = useState('')
  const [acepto, setAcepto] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  // La clave va al correo: se escribe aquí para entrar.
  const [enviada, setEnviada] = useState<Licencia>()

  async function unirse(e: FormEvent) {
    e.preventDefault()
    if (ocupado) return
    setOcupado(true)
    setError('')
    try {
      // La versión de los términos la guarda el cobro; la app no fija ninguna.
      const l = await api<Licencia & { enviada?: boolean }>('/api/licencia/unirse', { email })
      if (!l.enviada) return onListo()
      setEnviada(l)
    } catch (e) {
      setError(mensaje(e))
    }
    setOcupado(false)
  }

  if (enviada)
    return (
      <div className="licencia-caja licencia-unirse">
        <Clave
          licencia={enviada}
          aviso={rico(t.enviada, { ...negrita, correo: () => email.trim() })}
          onCambio={(l) => l.activa && onListo()}
          onVolver={() => setEnviada(undefined)}
        />
      </div>
    )

  return (
    <div className="licencia-caja licencia-unirse">
      <Cabeza titulo={t.titulo}>{t.intro}</Cabeza>
      <form onSubmit={unirse}>
        <label>
          {t.correo}
          <input
            type="email"
            ref={enfocar}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </label>
        <label className="licencia-acepto">
          <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
          <span>{rico(t.acepto, { terminos: enlace('terminos') })}</span>
        </label>
        {error && <p className="bad small">{error}</p>}
        <div className="licencia-pie">
          <button className="primary" disabled={ocupado || !email.trim() || !acepto}>
            {ocupado ? t.creando : t.crear}
          </button>
        </div>
        <Privacidad />
      </form>
    </div>
  )
}

function Privacidad() {
  const t = useTextos('opciones').unirse
  // Quién es el responsable, su domicilio y su correo están en el aviso completo: aquí no se enseñan.
  return <span className="muted small licencia-privacidad">{rico(t.privacidad, { aviso: enlace('privacidad') })}</span>
}

function Cabeza({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <header>
      <img src="/icon.svg" alt="" />
      <div>
        <h1>{titulo}</h1>
        <p>{children}</p>
      </div>
    </header>
  )
}

/** En Opciones: el apoyo (o la cuenta gratis, o el lugar gratis), el próximo cobro, la clave, renovar (un año pagado de una vez) y cancelar. */
export function SuscripcionOpciones() {
  const opciones = useTextos('opciones')
  const base = useTextos('base')
  const t = opciones.apoyo
  const ahora = useIdioma()
  const [l, setL] = useState<Licencia>()
  const [error, setError] = useState('')
  const [cancelando, setCancelando] = useState(false)
  const [copiada, setCopiada] = useState(false)
  const [clave, setClave] = useState(false)

  useEffect(() => {
    // Su error viene del servidor: al cambiar de idioma se pide otra vez.
    api<Licencia>('/api/licencia?fresco').then(setL, (e) => setError(e.message))
  }, [ahora])

  if (!l)
    return (
      <div className="fila">
        <span className="muted small">{error || opciones.mirando}</span>
      </div>
    )
  // Un año pagado de una vez: el pago del siguiente.
  const renovar = () =>
    api<{ enlace: string }>('/api/licencia/pago', {}).then(
      (r) => window.open(r.enlace, '_blank'),
      (e) => setError(e.message)
    )
  const pagado = l.plan === 'mensual' || l.plan === 'anual'
  const plan = l.plan === 'gratis' || l.plan === 'mensual' || l.plan === 'anual' ? t.planes[l.plan] : t.planes.ninguno
  const titulo = l.fundador ? t.fundador(plan) : plan
  const hasta = fecha(l.pagadaHasta)
  const pago = l.monto ? (l.plan === 'anual' ? t.alAnio : t.alMes)(dinero(l.monto)) : t.activo
  const resumen =
    l.plan === 'gratis'
      ? l.activa
        ? t.deLasPrimeras
        : t.sinAcceso
      : !pagado
        ? l.plan === 'cuenta'
          ? t.conCuenta
          : t.siTeSirve
        : l.estado === 'authorized'
          ? l.pagadaHasta
            ? t.proximoCobro(pago, hasta)
            : pago
          : l.estado === 'pagado' && l.activa
            ? t.pagadoHasta(hasta)
            : l.activa
              ? l.folio
                ? t.canceladoConFolio(hasta, l.folio)
                : t.cancelado(hasta)
              : t.termino
  return (
    <div className="item">
      <div className="fila">
        <div className="fila-nombre">
          <strong>{titulo}</strong>
          <span>{resumen}</span>
        </div>
        {/* Pagado de una vez: se renueva con la misma clave, también cuando ya se acabó. */}
        {l.estado === 'pagado' && (
          <button className={apoya(l) ? 'ghost small' : 'primary small'} onClick={renovar}>
            {t.renovar}
          </button>
        )}
        {!apoya(l) && (
          <>
            {l.estado !== 'pagado' && (
              <button className="primary small" onClick={apoyar}>
                {t.apoyar}
              </button>
            )}
            <button className="ghost small" onClick={() => setClave(true)}>
              {t.yaApoyo}
            </button>
          </>
        )}
        {l.estado === 'authorized' && (
          <button className="ghost small" onClick={() => setCancelando(true)}>
            {t.cancelar}
          </button>
        )}
      </div>
      {l.clave && (
        <div className="fila-extra">
          <div className="opcion-fila">
            <span className="mono">{l.clave}</span>
            <button
              className="ghost small"
              onClick={() =>
                navigator.clipboard
                  .writeText(l.clave!)
                  .then(() => (setCopiada(true), setTimeout(() => setCopiada(false), 1500)))
              }
            >
              {copiada ? t.copiada : base.copiar}
            </button>
          </div>
          <p className="muted small">{t.tuClaveSirve}</p>
          <p className="muted small">
            {enlace('terminos')(t.terminos)} · {enlace('privacidad')(t.privacidad)}
          </p>
          {(error || l.error) && <p className="bad small">{error || l.error}</p>}
        </div>
      )}
      {clave && (
        <Dialogo titulo={opciones.clave.tuClave} clase="licencia-caja" onCerrar={() => setClave(false)}>
          <Clave
            licencia={l}
            onCambio={(n) => (setL(n), apoya(n) && setClave(false))}
            onVolver={() => setClave(false)}
          />
        </Dialogo>
      )}
      {cancelando && (
        <Confirm
          title={t.preguntaCancelar}
          action={t.cancelar}
          danger
          onConfirm={() => api<Licencia>('/api/licencia/cancelar', {}).then(setL)}
          onClose={() => setCancelando(false)}
        >
          {t.alCancelar(hasta)}
        </Confirm>
      )}
    </div>
  )
}
