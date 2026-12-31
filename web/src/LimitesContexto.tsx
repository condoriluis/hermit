import { useEffect, useState } from 'react'
import { NOMBRE_AGENTE, type Proveedor } from '../../shared/providers'
import { FALLO_LECTURA } from '../../shared/flow'
import type { CuentaEnFlow, EstadoFlow, GastoFlow, LimitesClaude } from '../../shared/types'
import { api } from './api'
import { idioma } from '../../shared/idioma'
import { useIdioma, useTextos } from './idioma'
import { textos } from './textos/index.ts'

/** Cuánto falta para el reinicio, en su frase. No supone que una ventana vencida tenga ya el 100% disponible. */
function reinicio(fecha: string, ahora: number): string {
  const minutos = Math.ceil((Date.parse(fecha) - ahora) / 60_000)
  const t = textos('composer').plan
  if (!Number.isFinite(minutos)) return t.sinFecha
  if (minutos <= 0) return t.porActualizar
  const dias = Math.floor(minutos / 1440)
  const horas = Math.floor((minutos % 1440) / 60)
  if (dias) return t.seRestablece(`${dias} d${horas ? ` ${horas} h` : ''}`)
  if (horas) return t.seRestablece(`${horas} h${minutos % 60 ? ` ${minutos % 60} min` : ''}`)
  return t.seRestablece(`${minutos} min`)
}

/** `sinPlan`: lo que se dice si no da límites. */
function Cuenta({ id, nombre, ahora, sinPlan }: { id: string; nombre: string; ahora: number; sinPlan?: string }) {
  const t = useTextos('composer').plan
  const suIdioma = useIdioma()
  const [limites, setLimites] = useState<LimitesClaude>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let vigente = true
    const leer = () =>
      api<LimitesClaude>(`/api/${id}/limites`).then(
        (datos) => {
          if (vigente) {
            setLimites(datos)
            setError(false)
          }
        },
        () => {
          if (vigente) setError(true)
        }
      )
    void leer()
    const reloj = setInterval(leer, 60_000)
    return () => {
      vigente = false
      clearInterval(reloj)
    }
    // El servidor manda el nombre de cada ventana en el idioma de la app.
  }, [id, suIdioma])
  return (
    <span className="context-provider">
      {error ? (
        <span className="context-limit-note">{t.fallo}</span>
      ) : !limites ? (
        <span className="context-limit-note">{t.consultando}</span>
      ) : limites.llave ? (
        <span className="context-limit-note">{t.conLlave}</span>
      ) : !limites.ventanas.length ? (
        <span className="context-limit-note">{sinPlan ?? t.sinLimites}</span>
      ) : (
        limites.ventanas.map((v) => {
          const queda = Math.max(0, Math.min(100, 100 - v.uso))
          return (
            <span className={`context-limit ${queda <= 10 ? 'agotandose' : ''}`} key={v.nombre}>
              <span className="context-limit-heading">
                <span>{v.nombre.replace(t.sesionLarga, t.sesion)}</span>
                <b>{t.disponible(Math.round(queda))}</b>
              </span>
              <span
                className="context-limit-bar"
                role="meter"
                aria-label={t.barra(nombre, v.nombre)}
                aria-valuenow={queda}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${queda}%` }} />
              </span>
              {v.reinicia && (
                <span className="context-limit-reset" title={new Date(v.reinicia).toLocaleString(idioma())}>
                  {reinicio(v.reinicia, ahora)}
                </span>
              )}
            </span>
          )
        })
      )}
    </span>
  )
}

/** Los que dicen cuánto queda del plan; los demás no tienen qué enseñar. */
const CON_PLAN: Proveedor[] = ['claude', 'codex', 'opencode']

/**
 * Se monta solo al abrir «Uso»: consulta el plan del agente del hilo, el único que importa ahí. En OpenCode, los límites
 * de Go si la cuenta lo tiene; si no, que su uso gratis tiene un tope que OpenCode no enseña.
 */
export function LimitesContexto({ proveedor }: { proveedor: Proveedor }) {
  const t = useTextos('composer').plan
  const [ahora, setAhora] = useState(Date.now)
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 60_000)
    return () => clearInterval(reloj)
  }, [])
  if (!CON_PLAN.includes(proveedor)) return null
  return (
    <span className="context-limits">
      <span className="picker-label">{t.tuPlan(NOMBRE_AGENTE[proveedor])}</span>
      <Cuenta
        id={proveedor}
        nombre={NOMBRE_AGENTE[proveedor]}
        ahora={ahora}
        sinPlan={proveedor === 'opencode' ? t.sinPlanOpenCode : undefined}
      />
    </span>
  )
}

/** Las cuentas que se ven en «Uso»; las demás, en Opciones. Con 50, la tarjeta sería una lista. */
const CUENTAS_A_LA_VISTA = 5
/** Lo que da al día una cuenta gratis: la barra se mide contra esto, o contra lo más que se le haya leído. */
const DIARIO_GRATIS = 50
const LITE = 10
const horaFlow = (ms: number) => new Date(ms).toLocaleTimeString(idioma(), { hour: '2-digit', minute: '2-digit' })

function CuentaFlow({ c }: { c: CuentaEnFlow }) {
  const t = useTextos('composer').flow
  const s = c.saldo
  const q = c.queda
  const queda = q ? Math.min(100, (q.creditos / Math.max(DIARIO_GRATIS, s?.maximo ?? 0)) * 100) : 0
  const nota = c.generando
    ? t.generando
    : c.descansa
      ? t.descansa(t.motivos[c.descansa.motivo], horaFlow(c.descansa.hasta))
      : !q && c.errorLeer
        ? [
            t.sinLeerPor(FALLO_LECTURA[c.errorLeer.motivo]),
            ...(c.errorLeer.proximo > Date.now() ? [t.reintenta(horaFlow(c.errorLeer.proximo))] : [])
          ].join(' · ')
        : q?.piso
          ? t.porLeerDesde(horaFlow(s!.renueva!))
          : s?.renueva
            ? t.seRenuevan(horaFlow(s.renueva))
            : ''
  return (
    <span className={`context-limit ${c.descansa || (q && !q.piso && q.creditos < LITE) ? 'agotandose' : ''}`}>
      <span className="context-limit-heading" title={c.correo}>
        <span className="una-linea">{c.correo.replace(/@gmail\.com$/, '')}</span>
        <b>{!q ? t.sinLeer : q.piso ? t.minimo(q.creditos) : t.creditos(q.creditos)}</b>
      </span>
      <span
        className="context-limit-bar"
        role="meter"
        aria-label={t.barra(c.correo)}
        aria-valuenow={Math.round(queda)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${queda}%` }} />
      </span>
      {nota && <span className="context-limit-reset">{nota}</span>}
    </span>
  )
}

/**
 * Google Flow en «Uso», si hay cuentas: lo que les queda entre todas y a cada una (las que más tienen), y lo que gastó
 * este chat (`delChat`, de sus herramientas: `resumenDe`). Se monta al abrir la tarjeta, y mientras lee los saldos
 * (`/api/flow/saldos`, abre el Flow de cada cuenta sin ventana) vuelve a preguntar.
 */
export function FlowEnUso({ delChat }: { delChat?: GastoFlow }) {
  const t = useTextos('composer').flow
  const [e, setE] = useState<EstadoFlow>()
  const cargado = !!e
  useEffect(() => void api<EstadoFlow>('/api/flow').then(setE, () => {}), [])
  // Al abrirse se leen las que nunca se leyeron y las que ya se reiniciaron (su número venció), igual que en Opciones.
  useEffect(() => {
    if (e?.cuentas.some((c) => !c.queda || c.queda.piso))
      void api<EstadoFlow>('/api/flow/saldos', { faltan: true }).then(setE, () => {})
  }, [cargado])
  useEffect(() => {
    if (!e?.leyendo) return
    const reloj = setTimeout(() => void api<EstadoFlow>('/api/flow').then(setE, () => {}), 3000)
    return () => clearTimeout(reloj)
  }, [e])
  if (!e?.cuentas.length) return null
  const orden = [...e.cuentas].sort((a, b) => (b.queda?.creditos ?? -1) - (a.queda?.creditos ?? -1))
  const sinLeer = e.cuentas.filter((c) => !c.saldo).length
  const clips = Math.floor(e.quedan / LITE)
  return (
    <span className="context-limits">
      <span className="context-flow-cabeza">
        <span className="picker-label">Google Flow</span>
        {e.leyendo ? (
          <span className="context-limit-note">{t.leyendo}</span>
        ) : (
          <button
            className="link small"
            title={t.actualizarAyuda}
            onClick={() => void api<EstadoFlow>('/api/flow/saldos', { faltan: false }).then(setE, () => {})}
          >
            {t.actualizar}
          </button>
        )}
      </span>
      <span className="context-figure">
        {e.porLeer && !e.quedan ? t.porLeer : e.porLeer ? t.alMenos(e.quedan) : t.quedan(e.quedan)}
      </span>
      <span className="context-limit-note">
        {[
          clips ? (e.porLeer ? t.alMenosClips : t.alcanzanClips)(clips) : e.porLeer ? t.porLeer : t.noAlcanzan,
          t.cuentas(e.cuentas.length),
          ...(sinLeer ? [t.cuentasSinLeer(sinLeer)] : [])
        ].join(' · ')}
        {delChat?.videos ? (
          <>
            <br />
            {t.gastoDelChat(delChat.creditos, delChat.videos)}
          </>
        ) : null}
      </span>
      {orden.slice(0, CUENTAS_A_LA_VISTA).map((c) => (
        <CuentaFlow key={c.correo} c={c} />
      ))}
      {orden.length > CUENTAS_A_LA_VISTA && (
        <span className="context-limit-note">{t.masCuentas(orden.length - CUENTAS_A_LA_VISTA)}</span>
      )}
    </span>
  )
}
