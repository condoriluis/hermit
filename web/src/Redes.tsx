import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { VENTA } from '../../shared/venta'
import {
  type AvisoRedes as Aviso,
  type Borrador,
  type CalendarioRed as CalendarioRedTipo,
  type Card,
  type CuentaRed,
  type DestinoRed,
  type MarcasDeRedes,
  NAVEGADOR_REDES,
  type Publicacion,
  type Red,
  type RedesDelEstilo,
  type RedesEstilo,
  type RedId,
  type TandaRedes,
  type VideoHecho
} from '../../shared/types'
import { MESES_CORTOS } from '../../shared/formato'
import { horasDelRitmo, resumenRitmo } from '../../shared/ritmo'
import { api } from './api'
import { encendido, notificar, sonar } from './avisos'
import { Confirm } from './Confirm'
import { GuiaFacebook } from './GuiaFacebook'
import { Picker } from './Composer'
import { Logo } from './Logos'
import { abrirNavegador, PanelNavegador, useHiloRedes, useNavegadorAbierto } from './Navegador'
import './Redes.css'
import { IDIOMA } from '../../shared/idioma'

/**
 * Publicar en redes (`server/redes/`): la cuenta y el ritmo de cada red en Opciones, en los videos de cada estilo una
 * barra con los hashtags fijos y «Programar los que faltan», y el estado de cada video en cada red (también en «Mis
 * videos», con su resumen); en la barra lateral, lo que falló; y una notificación cuando acaba lo que mandaste a programar.
 */

const NOMBRE: Record<RedId, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube'
}
const DIA = 86400000
const enFecha = (s: string) => new Date(s.replace(' ', 'T')).getTime()
/** La llave de un destino (`'instagram'`, `'tiktok:c2'`): la que viaja en `borrador.destinos` y en `?d=` del ritmo. */
export const claveDestino = (d: { red: RedId; cuenta?: string }) => (d.cuenta ? `${d.red}:${d.cuenta}` : d.red)
/** `['tiktok', 'instagram']` → `TikTok e Instagram`. */
const nombres = (redes: RedId[]) =>
  redes
    .map((r) => NOMBRE[r])
    .join(', ')
    .replace(/, ([^,]+)$/, (_, u: string) => (/^[iI]/.test(u) ? ` e ${u}` : ` y ${u}`))
/** Los destinos con nombre: `TikTok @cuenta`, `Instagram @cuenta`. */
const nombresDestino = (ds: DestinoRed[]) =>
  ds
    .map((d) => (d.nombre ? `${NOMBRE[d.red]} ${d.nombre}` : NOMBRE[d.red]))
    .join(', ')
    .replace(/, ([^,]+)$/, (_, u: string) => (/^[iI@]/.test(u) ? ` e ${u}` : ` y ${u}`))
/**
 * Los destinos a los que puede ir un video según su forma: el vertical a todos; el cuadrado solo a Facebook (las demás
 * redes lo verían con bandas o recortado). Sin marcas todavía, todos: es lo que había antes de saber la forma.
 */
export const elegiblesDe = (marcas: MarcasDeRedes | null | undefined, ruta: string) =>
  marcas?.cuadradas?.includes(ruta)
    ? (marcas.destinos ?? []).filter((d) => d.red === 'facebook')
    : (marcas?.destinos ?? [])
/** `'2026-10-12 16:00'` → `12 oct, 16:00`. */
const corta = (cuando: string) =>
  `${Number(cuando.slice(8, 10))} ${MESES_CORTOS[Number(cuando.slice(5, 7)) - 1]}, ${cuando.slice(11)}`
const limpiarTag = (t: string) => t.replace(/[^\p{L}\p{N}_]/gu, '')
/** Si ya salió: de Instagram lo dice la nube (`publicado`); TikTok no avisa, y pasada su hora se da por publicado. */
const salio = (red: RedId, p: Pick<Publicacion, 'estado' | 'cuando'>, ahora = Date.now()) =>
  p.estado === 'publicado' || (red === 'tiktok' && p.estado === 'programado' && !!p.cuando && enFecha(p.cuando) < ahora)

/**
 * Una sección con el navegador de las redes a la derecha, como el de los hilos, mientras está abierto y `puede`: en Mis
 * videos, lo que sube Hermit; en Opciones, donde inicias sesión.
 */
export function ConNavegadorRedes({ puede = true, children }: { puede?: boolean; children: ReactNode }) {
  // La página de la cuenta que toca: la principal o la de la cuenta que sube o conectas (`redes:<cuenta>`).
  const hilo = useHiloRedes() ?? NAVEGADOR_REDES
  const abierto = useNavegadorAbierto(hilo)
  return (
    <div className="session-cuerpo">
      {children}
      {puede && abierto && <PanelNavegador hilo={hilo} trabajando={false} />}
    </div>
  )
}

/**
 * Opciones → Redes: con qué cuenta publica cada red, a qué ritmo, y lo que tiene programado. `onIniciando`: si inicias
 * sesión en el navegador de la app, que Opciones lo enseña.
 */
export function RedesOpciones({
  onIniciando,
  creador
}: {
  onIniciando?(si: boolean, hilo?: string): void
  creador?: boolean
}) {
  const [redes, setRedes] = useState<Red[] | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [calendario, setCalendario] = useState<CalendarioRedTipo[]>([])
  // La red y la cuenta que se está conectando (`cuenta` solo en las que admiten varias).
  const [conectando, setConectando] = useState<{ red: RedId; cuenta?: string } | null>(null)
  // Dónde se inicia sesión: en el navegador de la app (se abre a la derecha, y el globo de arriba lo esconde) o en una
  // ventana de Edge.
  const [donde, setDonde] = useState<'app' | 'edge' | null>(null)
  /** La cuenta que tenía al empezar a conectar: al cambiar de cuenta en la app, el panel sigue hasta que sea otra. */
  const antes = useRef<string | null>(null)
  const [error, setError] = useState('')
  const ahora = useAhora()

  // Lo programado va después de las redes, que dicen cuáles están conectadas; luego, cada minuto (con la hora): lo que
  // sale o se programa en otro sitio se ve aquí.
  const leerCalendario = () => api<CalendarioRedTipo[]>('/api/redes/calendario').then(setCalendario, () => {})
  useEffect(() => {
    api<Red[]>('/api/redes').then(
      (r) => (setRedes(r), leerCalendario()),
      (e) => setError(e.message)
    )
  }, [])
  useEffect(() => {
    if (redes) leerCalendario()
  }, [ahora])
  // Lo que falló y ya no está en el disco llega con el aviso de la barra lateral, también por el WebSocket.
  const leerAviso = () => api<Aviso>('/api/redes/aviso').then(setAviso, () => {})
  useEffect(() => {
    leerAviso()
    const oir = (e: Event) => setAviso((e as CustomEvent<Aviso>).detail)
    // La foto de una cuenta llega en segundo plano: se pone en su fila sin esperar otra consulta.
    const foto = (e: Event) => {
      const f = (e as CustomEvent<{ red: RedId; cuenta: string; url: string }>).detail
      setRedes(
        (rs) =>
          rs?.map((x) =>
            x.id === f.red && x.cuentas
              ? { ...x, cuentas: x.cuentas.map((c) => (c.id === f.cuenta ? { ...c, foto: f.url } : c)) }
              : x
          ) ?? null
      )
    }
    addEventListener('hermit-redes', oir)
    addEventListener('hermit-red-foto', foto)
    return () => {
      removeEventListener('hermit-redes', oir)
      removeEventListener('hermit-red-foto', foto)
    }
  }, [])

  // Mientras inicias sesión (en el navegador de la app, o en la ventana de Edge), se mira cada pocos segundos si ya entraste.
  useEffect(() => {
    if (!conectando) return
    const id = setInterval(
      () =>
        api<Red[]>('/api/redes').then(
          (r) => {
            setRedes(r)
            const cuenta = cuentaDe(r, conectando)
            // En Facebook el ingreso tarda lo que tarde la persona en Facebook: no se da por terminado antes de tiempo.
            if (
              conectando.red !== 'facebook' &&
              cuenta?.nombre &&
              !cuenta.sinSesion &&
              (donde !== 'app' || cuenta.nombre !== antes.current)
            )
              terminar()
          },
          () => {}
        ),
      3000
    )
    return () => clearInterval(id)
  }, [conectando, donde])

  const enLaApp = !!conectando && donde === 'app'
  // El hilo de la página que se conecta: la principal o la de su cuenta (`redes:<cuenta>`), para el panel y el globo.
  const hiloDe = (cuenta?: string) =>
    cuenta && cuenta !== 'principal' ? `${NAVEGADOR_REDES}:${cuenta}` : NAVEGADOR_REDES
  useEffect(
    () => onIniciando?.(enLaApp, enLaApp ? hiloDe(conectando?.cuenta) : undefined),
    [enLaApp, conectando?.cuenta]
  )
  // La página de gestión (TikTok Studio) también se muestra en el panel: es lo mismo que iniciar sesión, un rato en el
  // navegador de la red.
  const verPanel = (hilo: string) => onIniciando?.(true, hilo)

  /** La cuenta (o la red de una sola) de la que se está hablando, en la lista recién leída. */
  function cuentaDe(rs: Red[], c: { red: RedId; cuenta?: string }) {
    const red = rs.find((x) => x.id === c.red)
    if (!red) return null
    if (!c.cuenta) return { nombre: red.cuenta, sinSesion: red.sinSesion }
    return red.cuentas?.find((x) => x.id === c.cuenta) ?? null
  }

  function conectar(red: Red, cuenta?: string) {
    const actual = cuenta ? red.cuentas?.find((x) => x.id === cuenta) : null
    antes.current = (cuenta ? actual?.nombre : red.cuenta && !red.sinSesion ? red.cuenta : null) || null
    setError('')
    setConectando({ red: red.id, cuenta })
    setDonde(null)
    api<{ enLaApp: boolean; externo?: boolean; cuenta?: string }>(
      `/api/redes/${red.id}/conectar`,
      cuenta ? { cuenta } : {}
    )
      .then((r) => {
        // La cuenta que quedó conectada (la «principal» si no había ninguna).
        const cid = r.cuenta ?? cuenta
        setConectando({ red: red.id, cuenta: cid })
        // `externo` (Facebook): el ingreso es en el navegador del sistema y la respuesta llega al terminar.
        setDonde(r.enLaApp ? 'app' : r.externo ? null : 'edge')
        if (r.enLaApp) abrirNavegador(hiloDe(cid), true)
        if (r.externo) {
          api<Red[]>('/api/redes').then(
            (rs) => (setRedes(rs), leerCalendario()),
            () => {}
          )
          setConectando(null)
        }
      })
      .catch((e) => (setError(e.message), setConectando(null)))
  }

  /** Ya entraste: el panel se cierra y la página de la red queda en blanco, sin gastar nada mientras no publica. */
  function terminar() {
    if (conectando && donde === 'app')
      api(`/api/redes/${conectando.red}/soltar`, { cuenta: conectando.cuenta }).catch(() => {})
    setConectando(null)
    abrirNavegador(hiloDe(conectando?.cuenta), false)
  }

  if (!redes) return <div className="item fila muted small">{error || 'Mirando…'}</div>
  return (
    <>
      {redes.map((r) =>
        r.cuentas ? (
          <CuentasRed
            key={r.id}
            red={r}
            conectando={conectando?.red === r.id ? (conectando.cuenta ?? null) : null}
            donde={conectando?.red === r.id ? (donde ?? 'abriendo') : null}
            onConectar={(cuenta) => conectar(r, cuenta)}
            onPanel={verPanel}
            onAgregar={() =>
              // En Facebook no se «añade» una cuenta: se entra con Facebook y la nube trae las páginas.
              r.id === 'facebook'
                ? conectar(r)
                : api<{ cuenta: { id: string; nombre: string | null } }>('/api/redes/cuentas', { red: r.id }).then(
                    (c) => {
                      setRedes(
                        (rs) =>
                          rs?.map((x) =>
                            x.id === r.id && x.cuentas
                              ? { ...x, cuentas: [...x.cuentas, { ...c.cuenta, ritmo: undefined }] }
                              : x
                          ) ?? null
                      )
                      conectar({ ...r, cuentas: [...(r.cuentas ?? []), { ...c.cuenta }] }, c.cuenta.id)
                    },
                    (e) => setError(e.message)
                  )
            }
            conectandoRed={conectando?.red === r.id && !conectando.cuenta}
            onActualizar={() =>
              api<Red[]>('/api/redes').then(
                (rs) => (setRedes(rs), leerCalendario()),
                () => {}
              )
            }
            onQuitar={(cuenta) =>
              api(`/api/redes/cuentas/${r.id}/${cuenta}`, {}).then(
                () =>
                  api<Red[]>('/api/redes').then(
                    (rs) => (setRedes(rs), leerCalendario()),
                    () => {}
                  ),
                (e) => setError(e.message)
              )
            }
            sinVideo={(aviso?.sinVideo ?? []).filter((p) => p.red === r.id)}
            onCambio={leerAviso}
            calendario={calendario}
            ahora={ahora}
          />
        ) : (
          <RedFila
            key={r.id}
            red={r}
            cuenta={undefined}
            conectando={conectando?.red === r.id && !conectando.cuenta ? (donde ?? 'abriendo') : null}
            onConectar={() => conectar(r)}
            onCuenta={(cuenta) => setRedes((rs) => rs?.map((x) => (x.id === r.id ? { ...x, cuenta } : x)) ?? null)}
            onNube={() => setRedes((rs) => rs?.map((x) => (x.id === r.id ? { ...x, sinNube: undefined } : x)) ?? null)}
            sinVideo={(aviso?.sinVideo ?? []).filter((p) => p.red === r.id)}
            onCambio={leerAviso}
            calendario={calendario.filter((c) => c.red === r.id && !c.cuenta)}
            ahora={ahora}
          />
        )
      )}
      {/* Facebook para «Clips en vivo» es del creador, como la página Clips entera. */}
      {(!VENTA || creador) && <FacebookVivo onIniciando={onIniciando} />}
      {error && <p className="bad small fila-extra">{error}</p>}
    </>
  )
}

/**
 * Una red que admite varias cuentas (TikTok): una fila por cuenta, cada una con su sesión, su cola y su ritmo, y el
 * botón para añadir otra. La cuenta nueva se conecta igual que la primera.
 */
function CuentasRed(props: {
  red: Red
  /** La cuenta que se está conectando ahora (su `id`), si hay una. */
  conectando: string | null
  /** Se está entrando con la cuenta de la red (sin cuenta concreta): el ingreso de Facebook. */
  conectandoRed?: boolean
  donde: 'abriendo' | 'app' | 'edge' | null
  onConectar(cuenta: string): void
  /** La página de la cuenta se abrió en el navegador de la app: que Opciones enseñe su panel. */
  onPanel(hilo: string): void
  onAgregar(): void
  /** Vuelve a leer las redes (tras montar la nube o guardar la app de Meta). */
  onActualizar(): void
  onQuitar(cuenta: string): void
  sinVideo: Publicacion[]
  onCambio(): void
  calendario: CalendarioRedTipo[]
  ahora: number
}) {
  const { red } = props
  const fb = red.id === 'facebook'
  const [verNube, setVerNube] = useState(fb && !!red.sinNube)
  const [abiertas, setAbiertas] = useState(true)
  const [guiaFb, setGuiaFb] = useState(false)
  const [descFb, setDescFb] = useState(false)
  const [errorFb, setErrorFb] = useState('')
  // La fila de la red va primero y sus cuentas (o las páginas de Facebook) cuelgan de ella, plegadas con un toque.
  const principal = (
    <div className="item red">
      <div className="fila">
        {red.foto ? <FotoCuenta src={red.foto} de={red.id} /> : <Logo de={red.id} />}
        <div className="fila-nombre">
          <strong>{fb ? 'Facebook' : red.nombre}</strong>
          <span>
            {fb
              ? red.cuenta
                ? `Conectada como ${red.cuenta}: cada página tiene su cola y su ritmo. «Reconectar» renueva el acceso y trae páginas nuevas.`
                : 'Entra con tu Facebook: Hermit trae las páginas que administras para publicar en ellas.'
              : (red.cuentas ?? []).length
                ? `${(red.cuentas ?? []).length} ${(red.cuentas ?? []).length === 1 ? 'cuenta' : 'cuentas'} · cada una con su sesión, su cola y su ritmo.`
                : 'Conecta tu primera cuenta.'}
          </span>
        </div>
        {props.conectandoRed ? (
          <span className="estado moviendo">Abriendo Facebook…</span>
        ) : (
          <>
            {fb && (
              <>
                <button className="ghost small" onClick={() => setGuiaFb(true)}>
                  Guía
                </button>
                {red.cuenta && (
                  <button className="ghost small" onClick={() => setDescFb(true)}>
                    Desconectar
                  </button>
                )}
              </>
            )}
            <button className="primary" disabled={fb && (!!red.sinApp || !!red.sinNube)} onClick={props.onAgregar}>
              {fb ? (red.cuenta ? 'Reconectar' : 'Conectar') : 'Añadir cuenta'}
            </button>
          </>
        )}
      </div>
    </div>
  )
  const paginas = (red.cuentas ?? []).map((c) => (
    <RedFila
      key={c.id}
      red={red}
      cuenta={c}
      conectando={props.conectando === c.id ? (props.donde ?? 'abriendo') : null}
      onConectar={() => props.onConectar(c.id)}
      onPanel={props.onPanel}
      onQuitar={() => props.onQuitar(c.id)}
      sinVideo={props.sinVideo.filter((p) => (p.cuenta ?? null) === c.id)}
      onCambio={props.onCambio}
      calendario={props.calendario.filter((x) => x.red === red.id && x.cuenta === c.id)}
      ahora={props.ahora}
    />
  ))
  const n = (red.cuentas ?? []).length
  const unidad = fb ? 'página' : 'cuenta'
  return (
    <div className="cuentas-red">
      {principal}
      {fb && red.sinApp && <AppMeta onLista={props.onActualizar} />}
      {fb &&
        !red.sinApp &&
        red.sinNube &&
        (verNube ? (
          <MontarNube onLista={() => (setVerNube(false), props.onActualizar())} onCancelar={() => setVerNube(false)} />
        ) : (
          <div className="item fila">
            <button className="ghost small" onClick={() => setVerNube(true)}>
              Mostrar cómo montar la nube
            </button>
          </div>
        ))}
      {n > 0 && (
        <div className="item">
          <button
            type="button"
            className="fila fila-boton"
            aria-expanded={abiertas}
            onClick={() => setAbiertas(!abiertas)}
          >
            <span className="fila-nombre">
              <span className="muted small">
                {n} {unidad}
                {n === 1 ? '' : 's'}
              </span>
            </span>
            <span className={`resumen${abiertas ? ' on' : ''}`}>{abiertas ? 'Plegar' : `Ver ${unidad}s`}</span>
          </button>
        </div>
      )}
      {abiertas && n > 0 && <div className="red-hijas">{paginas}</div>}
      {fb && <GuiaFacebook open={guiaFb} onClose={() => setGuiaFb(false)} />}
      {descFb && (
        <Confirm
          title="¿Desconectar Facebook?"
          action="Desconectar"
          danger
          onClose={() => setDescFb(false)}
          onConfirm={async () => {
            setDescFb(false)
            try {
              await api('/api/redes/facebook/desconectar', {})
              setErrorFb('')
              props.onActualizar()
            } catch (e) {
              setErrorFb(mensaje(e))
            }
          }}
        >
          <p>
            Se olvida la cuenta y todas sus páginas en la nube: los tokens se borran y lo que aún no salió se descarta.
            Para volver, hay que conectar de nuevo. La app de Meta (App ID y Secret) se queda guardada.
          </p>
        </Confirm>
      )}
      {errorFb && <p className="bad small">{errorFb}</p>}
    </div>
  )
}

/**
 * Paso de Facebook: la app de Meta propia (developers.facebook.com), con su App ID y App Secret. La app necesita el
 * producto «Facebook Login» y la dirección de retorno de la nube del usuario (`<nube>/fb/oauth`) en «Configuración →
 * URI de redireccionamiento de OAuth válidos» — Meta no acepta `localhost` con la app publicada. Los datos se guardan
 * en las variables del usuario, como las demás llaves.
 */
function AppMeta(props: { onLista(): void }) {
  const [id, setId] = useState('')
  const [secreto, setSecreto] = useState('')
  const [redirect, setRedirect] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    api<{ redirect?: string | null }>('/api/redes/facebook/app')
      .then((r) => setRedirect(r.redirect ?? ''))
      .catch(() => {})
  }, [])
  function guardar() {
    setOcupado(true)
    setError('')
    api('/api/redes/facebook/app', { id, secreto })
      .then(props.onLista)
      .catch((e) => setError(e.message))
      .finally(() => setOcupado(false))
  }
  return (
    <form className="item fila-extra" onSubmit={(e) => (e.preventDefault(), id.trim() && secreto.trim() && guardar())}>
      <p className="small">
        <strong>Tu app de Meta.</strong> Publicas con tu propia app de Facebook: sin revisión de Meta. Se crea una vez
        en{' '}
        <a href="https://developers.facebook.com/apps/creation/" target="_blank" rel="noreferrer">
          developers.facebook.com
        </a>
        .
      </p>
      <ol className="guia small">
        <li>Crea la app (tipo «Otro» → «Empresa») y añádele el producto «Facebook Login» → «Configuración».</li>
        <li>
          En «Configuración», en «URI de redireccionamiento de OAuth válidos» pega{' '}
          {redirect ? <code>{redirect}</code> : <code>la dirección de tu nube + /fb/oauth</code>} y guarda.
        </li>
        <li>Copia el «App ID» y el «App Secret» (este último con «Mostrar») y pégalos aquí.</li>
      </ol>
      <div className="opcion-fila">
        <input
          type="text"
          autoFocus
          placeholder="App ID"
          value={id}
          onChange={(e) => setId(e.target.value)}
          autoComplete="off"
        />
        <input
          type="password"
          placeholder="App Secret"
          value={secreto}
          onChange={(e) => setSecreto(e.target.value)}
          autoComplete="off"
        />
        <button className="primary" disabled={ocupado || !id.trim() || !secreto.trim()}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {error && <p className="bad small">{error}</p>}
    </form>
  )
}

/**
 * Facebook para «Clips en vivo»: no publica nada, solo guarda la sesión con la que yt-dlp lee los
 * directos de Meta (pide entrar siempre). Vive en el mismo navegador y perfil que las redes, así que
 * se conecta igual: en el navegador de la app, o en la ventana de Edge fuera de ella.
 */
function FacebookVivo({ onIniciando }: { onIniciando?(si: boolean, hilo?: string): void }) {
  const [sesion, setSesion] = useState<boolean | null>(null)
  // Dónde se inicia sesión: en el navegador de la app (se abre a la derecha) o en una ventana de Edge.
  const [donde, setDonde] = useState<'app' | 'edge' | null>(null)
  const [aviso, setAviso] = useState('')
  const iniciando = !!donde

  const leer = () =>
    api<{ sesion: boolean }>('/api/en-vivo/facebook').then(
      (r) => setSesion(r.sesion),
      () => {}
    )
  useEffect(() => {
    void leer()
    // La sesión puede llegar por fuera (el live la pidió, o entraste en otra ventana): se mira seguido
    // mientras conectas y despacio siempre, también si la primera lectura falló.
    const id = setInterval(() => void leer(), iniciando ? 3000 : 15000)
    return () => clearInterval(id)
  }, [iniciando])

  // Entró: el panel se cierra y la página queda en blanco, como al conectar una red.
  useEffect(() => {
    if (iniciando && sesion) {
      abrirNavegador(NAVEGADOR_REDES, false)
      setDonde(null)
      onIniciando?.(false)
    }
  }, [sesion, iniciando])

  useEffect(
    () => onIniciando?.(iniciando && donde === 'app', iniciando && donde === 'app' ? NAVEGADOR_REDES : undefined),
    [iniciando, donde]
  )

  function conectar() {
    setAviso('')
    api<{ enLaApp: boolean }>('/api/en-vivo/facebook', {}).then(
      (r) => {
        setDonde(r.enLaApp ? 'app' : 'edge')
        if (r.enLaApp) abrirNavegador(NAVEGADOR_REDES, true)
      },
      (e) => setAviso(mensaje(e))
    )
  }

  // «Clips en vivo» falló pidiendo sesión: llega aquí con la señal y el login se abre solo.
  useEffect(() => {
    if (!sessionStorage.getItem('hermit-fb-login')) return
    sessionStorage.removeItem('hermit-fb-login')
    setAviso(
      'Para leer lives de Facebook, entra una vez con tu cuenta: se queda guardada y los siguientes entran solos.'
    )
    conectar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="item red">
      <div className="fila">
        <Logo de="facebook" />
        <div className="fila-nombre">
          <strong>Facebook · Lives</strong>
          <span>Para leer directos de Meta en «Clips en vivo»: pide sesión para verlos. No publica nada.</span>
        </div>
        {iniciando ? (
          <span className="estado moviendo">
            {donde === 'app' ? 'Inicia sesión en el navegador…' : 'Inicia sesión en la ventana de Edge…'}
          </span>
        ) : sesion === null ? (
          <span className="muted small">Mirando…</span>
        ) : sesion ? (
          <span className="estado">Conectada</span>
        ) : (
          <button className="primary" onClick={conectar}>
            Conectar
          </button>
        )}
      </div>
      {aviso && <p className="muted small fila-extra">{aviso}</p>}
    </div>
  )
}

/** El perfil público de cada red, para «Ver perfil». YouTube no entra: su canal se administra en Studio (ver `abrir`). */
const PERFIL: Partial<Record<RedId, (usuario: string) => string>> = {
  tiktok: (u) => `https://www.tiktok.com/@${u}`,
  instagram: (u) => `https://www.instagram.com/${u}/`,
  // En Facebook el «usuario» de una página es su id numérico.
  facebook: (u) => `https://www.facebook.com/profile.php?id=${u}`
}

/**
 * Una red: su logo, el ritmo (se elige en «Mis videos») en una línea, la cuenta en un desplegable y, debajo, lo que
 * tiene programado. TikTok se conecta iniciando sesión en el navegador de la app, que se abre a la derecha (fuera de la ventana de Hermit, en Edge); una red con `token` (Instagram), pegando un token de su API, que
 * Hermit prueba antes de guardarlo y renueva solo. Como las llaves, vive en las variables de tu usuario de Windows. Debajo,
 * lo que falló en ella y ya no está en el disco (`sinVideo`): sigue en la nube, y se reintenta o se quita desde aquí.
 */
/** La foto de perfil de una cuenta (TikTok la guarda en su sesión; la de Facebook la resuelve la nube al momento): si falla, el logo de la red. Las cuentas son circulares, como en TikTok, Instagram y YouTube; las páginas de Facebook, de esquinas suaves. */
export function FotoCuenta({ src, de }: { src: string; de: string }) {
  const [falla, setFalla] = useState(false)
  const [lista, setLista] = useState(false)
  const ref = useRef<HTMLImageElement>(null)
  // Si el navegador ya la tenía en caché, `onLoad` no vuelve a disparar: se revisa al montar.
  useEffect(() => {
    const i = ref.current
    if (i?.complete && i.naturalWidth > 0) setLista(true)
  }, [src])
  if (falla) return <Logo de={de} />
  return (
    <span className={`logo-foto-caja${de === 'facebook' ? '' : ' circulo'}`}>
      <Logo de={de} />
      <img
        ref={ref}
        className={`logo-foto${lista ? ' lista' : ''}`}
        src={src}
        alt=""
        onLoad={() => setLista(true)}
        onError={() => setFalla(true)}
      />
    </span>
  )
}
function FotoDePagina({ id }: { id: string }) {
  return <FotoCuenta src={`/api/redes/facebook/foto/${id}`} de="facebook" />
}

function RedFila(props: {
  red: Red
  /** La cuenta de una red que admite varias; sin ella, la de una sola (`red.cuenta`). */
  cuenta?: CuentaRed
  conectando: 'abriendo' | 'app' | 'edge' | null
  onConectar(): void
  /** La página de gestión se abrió en el navegador de la app: que Opciones enseñe su panel. */
  onPanel?(hilo: string): void
  onCuenta?(cuenta: string | null): void
  onNube?(): void
  onQuitar?(): void
  sinVideo: Publicacion[]
  onCambio(): void
  calendario?: CalendarioRedTipo[]
  ahora: number
}) {
  const { red } = props
  // Con quién está: la cuenta de una red con varias, o la de una sola.
  const sesion = props.cuenta ? props.cuenta.nombre : red.cuenta
  const sinSesion = props.cuenta ? props.cuenta.sinSesion : red.sinSesion
  const enEdge = props.cuenta ? props.cuenta.enEdge : red.enEdge
  const ritmo = props.cuenta?.ritmo ?? red.ritmo
  const [pegando, setPegando] = useState(false)
  const [token, setToken] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [quitar, setQuitar] = useState(false)

  function guardar(valor: string | null) {
    setOcupado(true)
    setError('')
    api<{ cuenta: string | null }>(`/api/redes/${red.id}/token`, { token: valor })
      .then((r) => (props.onCuenta?.(r.cuenta), setToken(''), setPegando(false)))
      .catch((e) => setError(e.message))
      .finally(() => setOcupado(false))
  }

  // YouTube no se conecta desde aquí: el canal es el mismo de los videos largos, y se conecta en la sección «YouTube»,
  // debajo de esta misma pantalla. «Conectar» y «Cambiar de cuenta» llevan hasta ahí.
  const irAlCanal = () =>
    document.getElementById('youtube-canal')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const conectar = () => {
    if (red.id === 'youtube') return irAlCanal()
    return red.token ? setPegando(true) : props.onConectar()
  }
  // Un token que caduca: se avisa una semana antes, o si no se sabe cuándo y la renovación está fallando.
  const caduca = red.caduca && new Date(red.caduca).toLocaleDateString(IDIOMA, { day: 'numeric', month: 'long' })
  const vence =
    red.caduca && red.caduca - Date.now() < 7 * DIA
      ? `El token caduca el ${caduca}${red.renovacion ? ` (${red.renovacion})` : ''}. Genera otro y pégalo con «Cambiar de cuenta».`
      : !red.caduca && red.renovacion
        ? `${red.renovacion}. Se vuelve a intentar sola; si sigue fallando, genera otro token y pégalo con «Cambiar de cuenta».`
        : ''
  const opciones =
    red.id === 'youtube'
      ? [
          ...(red.pagina ? [{ value: 'abrir', label: `Abrir ${red.pagina}` }] : []),
          { value: 'canal', label: sesion ? 'Cambiar de canal' : 'Conectar canal' }
        ]
      : [
          ...(sesion && PERFIL[red.id] ? [{ value: 'perfil', label: 'Ver perfil ↗' }] : []),
          ...(red.pagina ? [{ value: 'abrir', label: `Abrir ${red.pagina}` }] : []),
          // En Facebook se reconecta la cuenta entera (desde la fila de abajo), no cada página.
          ...(red.id === 'facebook' ? [] : [{ value: 'cambiar', label: sesion ? 'Cambiar de cuenta' : 'Conectar' }]),
          ...(props.onQuitar
            ? [{ value: 'quitarCuenta', label: 'Quitar cuenta' }]
            : red.token
              ? [{ value: 'quitar', label: 'Quitar' }]
              : [])
        ]
  function elegir(que: string) {
    // En Facebook el perfil de una página va por su id, no por su nombre.
    if (que === 'perfil' && sesion) {
      const perfil = PERFIL[red.id]
      if (perfil)
        window.open(
          perfil(red.id === 'facebook' && props.cuenta ? props.cuenta.id : sesion.replace(/^@/, '')),
          '_blank',
          'noreferrer'
        )
    }
    if (que === 'canal') irAlCanal()
    // La página de gestión (TikTok Studio) abre en el navegador de ESA cuenta: en la app, su panel a la derecha; en
    // Edge, su ventana. Así se corrige a mano lo programado sin cambiar de sesión. `externo` (Facebook) va al navegador
    // del sistema, que es donde está la sesión.
    if (que === 'abrir')
      api<{ enLaApp: boolean; externo?: boolean; url?: string; cuenta?: string }>(
        `/api/redes/${red.id}/abrir`,
        props.cuenta ? { cuenta: props.cuenta.id } : {}
      ).then(
        (r) => {
          if (r.externo && r.url) window.open(r.url, '_blank', 'noreferrer')
          if (r.enLaApp) {
            const cid = r.cuenta ?? props.cuenta?.id
            const hilo = cid && cid !== 'principal' ? `redes:${cid}` : NAVEGADOR_REDES
            abrirNavegador(hilo, true)
            props.onPanel?.(hilo)
          }
        },
        (e) => setError(e.message)
      )
    if (que === 'cambiar') conectar()
    if (que === 'quitar') guardar(null)
    if (que === 'quitarCuenta') setQuitar(true)
  }

  return (
    <div className="item red">
      <div className="fila">
        {props.cuenta?.foto ? (
          <FotoCuenta src={props.cuenta.foto} de={red.id} />
        ) : red.id === 'facebook' && props.cuenta ? (
          <FotoDePagina id={props.cuenta.id} />
        ) : (
          <Logo de={red.id} />
        )}
        <div className="fila-nombre">
          <strong>{props.cuenta ? (sesion ?? `${red.nombre} (sin entrar)`) : red.nombre}</strong>
          <span
            title={`Salen a las ${horasDelRitmo(ritmo).join(', ')}. Se cambia en «Mis videos» → Ritmo de publicación.`}
          >
            {resumenRitmo(ritmo)}
          </span>
        </div>
        {props.conectando ? (
          <span className="estado moviendo">
            {enEdge
              ? 'Entra con Google en la ventana de Edge…'
              : props.conectando === 'app'
                ? 'Inicia sesión en el navegador…'
                : props.conectando === 'edge'
                  ? 'Inicia sesión en la ventana de Edge…'
                  : 'Abriendo…'}
          </span>
        ) : sesion && !sinSesion ? (
          <Picker
            className="acciones"
            label={<span className="estado">{sesion}</span>}
            value=""
            disabled={ocupado}
            groups={[{ label: 'Cuenta', options: opciones }]}
            onChange={elegir}
          />
        ) : (
          !pegando && (
            <>
              <button className="primary" onClick={conectar}>
                {sesion ? 'Conectar otra vez' : red.id === 'youtube' ? 'Conectar canal' : 'Conectar'}
              </button>
              {/* Una cuenta sin sesión no tiene menú donde quitarla: el botón va al lado de «Conectar». */}
              {props.onQuitar && (
                <button className="ghost" onClick={() => setQuitar(true)}>
                  Quitar
                </button>
              )}
            </>
          )
        )}
      </div>
      {/* Google no deja entrar dentro de la app: si vas a Google, Hermit abre Edge para ese paso (`server/redes/navegador.ts`). */}
      {props.conectando === 'app' && (
        <p className="muted small fila-extra">
          {enEdge
            ? 'Google no deja entrar desde una app. Al terminar en Edge, la ventana se cierra y la sesión pasa sola a Hermit.'
            : `Lo más rápido: «Usar código QR» con la app de ${red.nombre} en tu teléfono. Si entras con Google, se abre Edge para ese paso.`}
        </p>
      )}
      {!!props.calendario?.length && sesion && !sinSesion && (
        <div className="fila-extra">
          {props.calendario.map((c) => (
            <CalendarioRed key={c.posts ? 'posts' : 'videos'} c={c} ahora={props.ahora} />
          ))}
        </div>
      )}
      {sinSesion && !props.conectando && (
        <p className="bad small fila-extra">
          Se cerró la sesión{sesion ? ` de ${sesion}` : ''}: conéctala otra vez. Lo que espera en su cola sigue solo.
        </p>
      )}
      {vence && <p className="bad small fila-extra">{vence}</p>}
      {props.sinVideo.length > 0 && (
        <div className="fila-extra">
          <p className="muted small">
            Su archivo ya no está en el disco, pero el video ya está en la red: se reintenta o se quita desde aquí.
          </p>
          {props.sinVideo.map((p) => (
            <div className="sin-video" key={p.ref} title={`${p.ruta}\n${p.texto}`}>
              <span>{p.ruta.split(/[\\/]/).pop()}</span>
              <Insignia p={p} nombre={props.cuenta?.nombre ?? undefined} onCambio={props.onCambio} onError={setError} />
            </div>
          ))}
        </div>
      )}
      {pegando && red.sinNube && props.onNube && (
        <MontarNube onLista={props.onNube} onCancelar={() => setPegando(false)} />
      )}
      {pegando && !red.sinNube && !props.cuenta && (
        <form className="fila-extra" onSubmit={(e) => (e.preventDefault(), token.trim() && guardar(token))}>
          <p className="small">
            <strong>{red.cuenta ? 'Otra cuenta' : 'Paso 2 de 2'} · Tu app de Instagram.</strong> Publicas con tu propia
            app de Meta: sin revisión de Meta y en público, porque es tuya.
          </p>
          <ol className="guia small">
            <li>
              Tu cuenta de Instagram tiene que ser profesional: en Instagram, Configuración → Tipo de cuenta y
              herramientas → Cambiar a cuenta profesional (de creador o de empresa). Es gratis.
            </li>
            <li>
              Entra a{' '}
              <a href="https://developers.facebook.com/apps/creation/" target="_blank" rel="noreferrer">
                developers.facebook.com
              </a>{' '}
              con tu Facebook y crea una app (por ejemplo, «Hermit») con el caso de uso «Administrar mensajes y
              contenido en Instagram», sin portafolio comercial.
            </li>
            <li>
              En ese caso de uso, abre «Configuración de la API con el inicio de sesión de Instagram» → «Generar tokens
              de acceso» → «Agregar cuenta», y entra con tu Instagram. Si te pide un rol: en Roles de la app, añade tu
              cuenta como evaluador de Instagram y acepta la invitación en Instagram (Configuración → Apps y sitios
              web).
            </li>
            <li>
              Pulsa «Generar token», cópialo y pégalo aquí. Hermit lo prueba al momento y lo renueva solo cada día: no
              caduca.
            </li>
          </ol>
          <div className="opcion-fila">
            <input
              type="password"
              autoFocus
              placeholder="Pega el token de Instagram"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
            />
            <button className="primary" disabled={ocupado || !token.trim()}>
              {ocupado ? 'Probando…' : 'Guardar'}
            </button>
            <button type="button" className="ghost" onClick={() => (setPegando(false), setToken(''))}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {quitar && props.onQuitar && (
        <Confirm
          title={`¿Quitar la cuenta ${sesion ?? ''} de ${red.nombre}?`}
          action="Quitar cuenta"
          danger
          onClose={() => setQuitar(false)}
          onConfirm={async () => (setQuitar(false), props.onQuitar!())}
        >
          <p>
            Su sesión se borra y lo que espera en su cola se olvida; lo que ya salió se queda en el historial. Para
            volver a usarla, añádela otra vez y entra con ella.
          </p>
        </Confirm>
      )}
      {error && <p className="bad small fila-extra">{error}</p>}
    </div>
  )
}

/**
 * El token de Cloudflare con los dos permisos que pide la nube (Workers y R2) ya marcados: solo queda «Continuar» y
 * «Crear token». Ver https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/
 */
const TOKEN_CLOUDFLARE = `https://dash.cloudflare.com/profile/api-tokens?${new URLSearchParams({
  permissionGroupKeys: JSON.stringify([
    { key: 'workers_scripts', type: 'edit' },
    { key: 'workers_r2', type: 'edit' }
  ]),
  accountId: '*',
  zoneId: 'all',
  name: 'Hermit'
})}`

/**
 * Paso 1 de Instagram: la nube donde esperan los videos hasta su hora, en tu cuenta de Cloudflare. Pegas un token y Hermit
 * la monta (`server/redes/cloudflare.ts`).
 */
function MontarNube(props: { onLista(): void; onCancelar(): void }) {
  const [token, setToken] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  function montar() {
    setOcupado(true)
    setError('')
    api('/api/redes/nube', { token })
      .then(props.onLista)
      .catch((e) => setError(e.message))
      .finally(() => setOcupado(false))
  }
  return (
    <form className="fila-extra" onSubmit={(e) => (e.preventDefault(), token.trim() && montar())}>
      <p className="small">
        <strong>Paso 1 de 2 · Tu nube.</strong> Instagram no programa ni recibe el archivo: baja el video de una
        dirección pública a su hora. Esa dirección es tu nube, en tu cuenta de Cloudflare: publica aunque tu computadora
        esté apagada, y cada video se borra al salir.
      </p>
      <ol className="guia small">
        <li>
          Crea tu cuenta gratis en{' '}
          <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noreferrer">
            Cloudflare
          </a>{' '}
          y confirma tu correo.
        </li>
        <li>
          Activa{' '}
          <a href="https://dash.cloudflare.com/?to=/:account/r2/overview" target="_blank" rel="noreferrer">
            R2
          </a>
          , donde esperan los videos. Pide una tarjeta, pero no cobra hasta pasar de 10 GB, y Hermit borra cada video al
          publicarlo.
        </li>
        <li>
          Abre{' '}
          <a href={TOKEN_CLOUDFLARE} target="_blank" rel="noreferrer">
            este enlace
          </a>
          , que ya trae los permisos. Baja hasta «Continuar», pulsa «Crear token» y cópialo.
        </li>
        <li>Pégalo aquí. Hermit monta tu nube en menos de un minuto y la pone al día con cada versión.</li>
      </ol>
      <div className="opcion-fila">
        <input
          type="password"
          autoFocus
          placeholder="Pega el token de Cloudflare"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
        />
        <button className="primary" disabled={ocupado || !token.trim()}>
          {ocupado ? 'Montando…' : 'Montar mi nube'}
        </button>
        <button type="button" className="ghost" onClick={props.onCancelar}>
          Cancelar
        </button>
      </div>
      {error && <p className="bad small">{error}</p>}
    </form>
  )
}

/**
 * Lo de redes en los videos de un estilo: la barra que va encima y el estado de cada video. Con `card` en `null` no hace
 * nada (no se está viendo un estilo).
 */
export function usePublicar(
  card: Card | null,
  videos: VideoHecho[] | null
): { barra: ReactNode; insignia(ruta: string): ReactNode } {
  const [estado, setEstado] = useState<RedesEstilo | null>(null)
  const [revisar, setRevisar] = useState<VideoHecho[] | null>(null)
  const [error, setError] = useState('')

  const leer = () =>
    card && api<RedesEstilo>(`/api/redes/estilos/${card.id}`).then(setEstado, (e) => setError(e.message))
  useEffect(() => {
    setEstado(null)
    setError('')
    leer()
  }, [card?.id, videos?.length])
  // Cada cambio en lo programado (subir, programar, fallar) llega por el WebSocket: entonces se vuelve a mirar.
  useEffect(() => {
    if (!card) return
    addEventListener('hermit-redes', leer)
    return () => removeEventListener('hermit-redes', leer)
  }, [card?.id])

  if (!card || !videos) return { barra: null, insignia: () => null }
  const verticales = new Set(estado?.verticales)
  const destinos = estado?.destinos ?? []
  // Falta el que no está en alguno de los destinos a los que puede ir (el cuadrado, solo Facebook).
  const enDestino = (v: VideoHecho, d: DestinoRed) =>
    estado?.publicaciones[v.ruta]?.some((p) => p.red === d.red && (p.cuenta ?? null) === (d.cuenta ?? null))
  const faltan = videos.filter(
    (v) => verticales.has(v.ruta) && elegiblesDe(estado, v.ruta).some((d) => !enDestino(v, d))
  )
  const a = estado?.ajustes

  function cambiar(c: Partial<RedesDelEstilo>) {
    api<RedesDelEstilo>(`/api/redes/estilos/${card!.id}`, c).then(
      (ajustes) => setEstado((e) => e && { ...e, ajustes }),
      (e) => setError(e.message)
    )
  }

  const barra = (
    <div className="publicar">
      {!estado || !a ? (
        <span className="muted small">{error || 'Mirando qué hay en redes…'}</span>
      ) : !destinos.length ? (
        <span className="muted small">
          Para programar estos videos en TikTok o Instagram, conecta tu cuenta en ⚙ Opciones → Redes.
        </span>
      ) : (
        <>
          <div className="publicar-fila">
            <strong>{nombresDestino(destinos)}</strong>
            <span className="spacer" />
            <button className="primary" disabled={!faltan.length} onClick={() => setRevisar(faltan)}>
              {faltan.length ? `Programar los que faltan (${faltan.length})` : 'No falta ninguno'}
            </button>
          </div>
          <div className="publicar-fila">
            <span className="muted small">Hashtags fijos</span>
            <Tags tags={a.tags} onCambio={(tags) => cambiar({ tags })} placeholder="Añadir…" />
          </div>
          {error && <p className="bad small">{error}</p>}
        </>
      )}
      {revisar && (
        <Programar
          videos={revisar}
          destinos={destinos}
          cuadradas={estado?.cuadradas}
          pubs={estado?.publicaciones}
          fijos={a?.tags ?? []}
          onClose={() => setRevisar(null)}
          onHecho={() => (setRevisar(null), leer())}
        />
      )}
    </div>
  )

  const insignia = (ruta: string) => <Marcas marcas={estado} ruta={ruta} onCambio={leer} onError={setError} />
  return { barra, insignia }
}

/**
 * Las marcas de redes de un video vertical, en su tarjeta: una insignia por red con lo que se hizo en ella, y las conectadas
 * donde aún no está. Las usan los videos de cada estilo y «Mis videos».
 */
export function Marcas({
  marcas,
  ruta,
  onCambio,
  onError
}: {
  marcas?: MarcasDeRedes | null
  ruta: string
  onCambio(): void
  onError(error: string): void
}) {
  if (!marcas?.verticales.includes(ruta)) return null
  const ps = marcas.publicaciones[ruta] ?? []
  if (!ps.length) {
    if (marcas.otraVersion?.includes(ruta))
      return (
        <span
          className="insignia falta"
          title="Este archivo cambió después de programarlo, y la versión de antes sigue en la red. Si quieres esta también, va con «Programar los que faltan»."
        >
          Versión nueva, sin programar
        </span>
      )
    return <span className="insignia falta">Sin programar</span>
  }
  return (
    <>
      {estadoEnRedes(marcas, ruta) === 'listos' && (
        <span className="video-listo" title="Listo: no le falta nada en tus redes">
          ✓
        </span>
      )}
      {ps.map((p) => (
        <Insignia
          key={claveDestino(p)}
          p={p}
          nombre={marcas.destinos.find((d) => d.red === p.red && (d.cuenta ?? null) === (p.cuenta ?? null))?.nombre}
          onCambio={onCambio}
          onError={onError}
        />
      ))}
      {elegiblesDe(marcas, ruta)
        .filter((d) => !ps.some((p) => p.red === d.red && (p.cuenta ?? null) === (d.cuenta ?? null)))
        .map((d) => (
          <span className="insignia falta" key={claveDestino(d)}>
            Falta en {d.nombre ? `${NOMBRE[d.red]} ${d.nombre}` : NOMBRE[d.red]}
          </span>
        ))}
    </>
  )
}

/**
 * Cómo va un video vertical en las redes conectadas, en una palabra: `listos` (en todas, o descartado donde no), `faltan`
 * (en alguna aún no está), `enCola` (espera o se sube) o `fallaron`. `null` si no es vertical o no hay redes.
 */
export type EstadoRedes = 'listos' | 'faltan' | 'enCola' | 'fallaron'
export function estadoEnRedes(marcas: MarcasDeRedes, ruta: string): EstadoRedes | null {
  if (!marcas.destinos.length || !marcas.verticales.includes(ruta)) return null
  const ps = marcas.publicaciones[ruta] ?? []
  if (ps.some((p) => p.estado === 'error')) return 'fallaron'
  if (ps.some((p) => p.estado === 'cola' || p.estado === 'subiendo')) return 'enCola'
  return elegiblesDe(marcas, ruta).every((d) =>
    ps.some((p) => p.red === d.red && (p.cuenta ?? null) === (d.cuenta ?? null))
  )
    ? 'listos'
    : 'faltan'
}

const ESTADOS: { id: EstadoRedes; uno: string; varios: string }[] = [
  { id: 'fallaron', uno: 'falló', varios: 'fallaron' },
  { id: 'faltan', uno: 'falta', varios: 'faltan' },
  { id: 'enCola', uno: 'en cola', varios: 'en cola' },
  { id: 'listos', uno: 'listo', varios: 'listos' }
]

/**
 * En «Mis videos», arriba de la rejilla: cómo van en redes los verticales que se ven. Si no falta nada, lo dice en verde;
 * si no, cuántos hay en cada estado, y cada uno filtra la rejilla (`estado`). Lo que falta se programa desde aquí, de
 * todos los estilos que se ven o de uno (el filtro de arriba), y en la revisión se eligen cuáles van ahora.
 */
export function ResumenRedes(props: {
  marcas?: MarcasDeRedes
  videos: VideoHecho[]
  estado: EstadoRedes | null
  onEstado(e: EstadoRedes | null): void
  onCambio(): void
}) {
  const { marcas, videos } = props
  const [revisar, setRevisar] = useState<VideoHecho[] | null>(null)
  if (!marcas) return null
  const de = new Map(videos.map((v) => [v.ruta, estadoEnRedes(marcas, v.ruta)]))
  const cuenta = (e: EstadoRedes) => [...de.values()].filter((x) => x === e).length
  const total = [...de.values()].filter(Boolean).length
  if (!total) return null

  if (cuenta('listos') === total) {
    // La hora del último que aún no sale.
    const cuandos = videos.flatMap((v) =>
      (marcas.publicaciones[v.ruta] ?? []).filter((p) => p.estado === 'programado' && p.cuando).map((p) => p.cuando!)
    )
    const ultimo = cuandos.sort().pop()
    return (
      <div className="resumen-redes todo-bien">
        <span className="resumen-check">✓</span>
        <span>
          <strong>Todo programado.</strong> {total === 1 ? 'El video ya está' : `Los ${total} videos ya están`} en{' '}
          {nombresDestino(marcas.destinos)}
          {ultimo ? `; el último sale el ${corta(ultimo)}.` : ', y ya salieron.'}
        </span>
      </div>
    )
  }

  const faltan = videos.filter((v) => de.get(v.ruta) === 'faltan')
  return (
    <section className="resumen-redes lote">
      <strong>{nombresDestino(marcas.destinos)}</strong>
      <span className="muted small">Videos ·</span>
      {ESTADOS.map(({ id, uno, varios }) => {
        const n = cuenta(id)
        if (!n) return null
        const on = props.estado === id
        return (
          <button
            key={id}
            className={`resumen-estado ${id}${on ? ' on' : ''}`}
            title={on ? 'Ver todos' : 'Ver solo estos'}
            onClick={() => props.onEstado(on ? null : id)}
          >
            {n} {n === 1 ? uno : varios}
          </button>
        )
      })}
      {cuenta('enCola') > 0 && <span className="muted small">Los de la cola los sube Hermit solo.</span>}
      {faltan.length > 0 && (
        <button
          className="primary"
          title="Eliges cuáles van ahora; cada uno, al siguiente hueco libre"
          onClick={() => setRevisar(faltan)}
        >
          Revisar y programar ({faltan.length})
        </button>
      )}
      {revisar && (
        <Programar
          videos={revisar}
          destinos={marcas.destinos}
          cuadradas={marcas.cuadradas}
          pubs={marcas.publicaciones}
          onClose={() => setRevisar(null)}
          onHecho={() => (setRevisar(null), props.onCambio())}
        />
      )}
    </section>
  )
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
/** `'2026-10-16'` → `16 oct`. */
const diaCorto = (dia: string) => `${Number(dia.slice(8, 10))} ${MESES_CORTOS[Number(dia.slice(5, 7)) - 1]}`

/** La hora, cada minuto: lo que ya salió se mira otra vez. */
function useAhora() {
  const [ahora, setAhora] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 60000)
    return () => clearInterval(t)
  }, [])
  return ahora
}

/**
 * En «Mis videos»: el calendario de cada red, de hoy al último día con algo. Cada día lleva un punto por hueco del ritmo:
 * relleno si ya salió, con borde verde si espera su hora y menta si está libre. Dice cuántos salieron hoy, hasta cuándo
 * hay videos y dónde cae el siguiente que programes (el primer hueco libre). Cada minuto mira otra vez qué salió.
 */
export function CalendarioRedes({ marcas, posts = false }: { marcas?: MarcasDeRedes; posts?: boolean }) {
  const ahora = useAhora()
  // Los videos en «Mis videos»; los posts de Facebook en «Mis publicaciones». Cada calendario dice su ritmo.
  const calendarios = marcas?.calendario?.filter((c) => !!c.posts === posts)
  if (!calendarios?.length) return null
  return (
    <div className="calendario-redes">
      {calendarios.map((c) => (
        <CalendarioRed key={claveDestino(c)} c={c} ahora={ahora} logo />
      ))}
    </div>
  )
}

/** El calendario de una red: con `logo`, el de la red delante (en Opciones ya va en su fila). */
function CalendarioRed({ c, ahora, logo }: { c: CalendarioRedTipo; ahora: number; logo?: boolean }) {
  const hoy = new Date(ahora).toLocaleDateString('sv')
  const ultimo = c.dias.at(-1)?.dia
  const sinHuecos = !ultimo || c.siguiente.slice(0, 10) > ultimo
  const deHoy = c.dias.find((d) => d.dia === hoy)?.videos ?? []
  const salieron = deHoy.filter((v) => salio(c.red, v, ahora)).length
  return (
    <div className="calendario-red">
      {logo && <Logo de={c.red} chico />}
      {c.dias.length > 0 && (
        <div className="calendario-dias">
          {c.dias.map(({ dia, videos = [] }) => {
            const ya = videos.map((v) => salio(c.red, v, ahora))
            const horas = videos
              .map(
                (v, i) => `
${v.cuando.slice(11)} · ${ya[i] ? 'salió' : 'programado'}`
              )
              .join('')
            return (
              <span
                key={dia}
                className={`calendario-dia${videos.length >= c.porDia ? ' lleno' : ''}`}
                title={`${diaCorto(dia)}: ${videos.length} de ${c.porDia} ${c.posts ? 'posts' : 'videos'}${horas}`}
              >
                <span>
                  {dia === hoy ? 'hoy' : `${DIAS[new Date(`${dia}T12:00`).getDay()]} ${Number(dia.slice(8))}`}
                </span>
                <span className="puntos">
                  {Array.from({ length: Math.max(c.porDia, videos.length) }, (_, i) => (
                    <i key={i} className={ya[i] ? 'salio' : i < videos.length ? 'si' : ''} />
                  ))}
                </span>
              </span>
            )
          })}
        </div>
      )}
      <span className="calendario-texto">
        {logo && (
          <>
            <strong>
              {c.red === 'youtube' ? 'YouTube Shorts' : NOMBRE[c.red]}
              {c.nombre ? ` ${c.nombre}` : ''}
              {c.posts ? ' · posts' : ''}
            </strong>
            :{' '}
          </>
        )}
        {deHoy.length > 0 && (
          <span className="calendario-hoy">
            hoy{' '}
            {salieron === deHoy.length
              ? deHoy.length === 1
                ? 'ya salió'
                : `ya salieron los ${deHoy.length}`
              : `salieron ${salieron} de ${deHoy.length}`}
            .
          </span>
        )}{' '}
        {!ultimo ? (
          <>
            nada programado. El siguiente {c.posts ? 'post' : 'video'} sale el {corta(c.siguiente)}.
          </>
        ) : sinHuecos ? (
          <>
            {c.porDia} {c.posts ? 'posts' : 'videos'} al día hasta el <strong>{diaCorto(ultimo)}</strong>. El siguiente
            sale el {corta(c.siguiente)}.
          </>
        ) : (
          <>
            primer hueco el <strong className="hueco">{corta(c.siguiente)}</strong>, ahí va el siguiente. Hay{' '}
            {c.posts ? 'posts' : 'videos'} hasta el {diaCorto(ultimo)}.
          </>
        )}
      </span>
    </div>
  )
}

/** Los videos de un estilo, con su barra de redes. Si ya estaba ahí (y volviste a «Todos los estilos»), el hash no cambia: se avisa igual. */
function irAVideos(cardId: string) {
  const hash = `#/new/${cardId}/videos`
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'))
  else location.hash = hash
}

/**
 * Acabó lo que mandaste a programar: una notificación de Windows y el tono, con cómo quedó. Al pulsarla abre «Mis
 * videos», donde se ve cada uno.
 */
export function avisarTanda({ bien, fallaron, esperan, redes }: TandaRedes) {
  const videos = (n: number) => (n === 1 ? '1 video' : `${n} videos`)
  const todoBien = !fallaron && !esperan
  const partes = [
    bien &&
      (todoBien
        ? `${bien === 1 ? 'El video quedó programado' : `Los ${bien} videos quedaron programados`} en ${nombres(redes)}. Todo bien.`
        : `${videos(bien)} ya en ${nombres(redes)}.`),
    fallaron && `${fallaron === 1 ? '1 falló' : `${fallaron} fallaron`}: en «Mis videos» está «Reintentar».`,
    esperan &&
      (esperan === 1
        ? '1 sigue en la cola: sale solo cuando entre en el calendario de su red, o al volver a conectarla.'
        : `${esperan} siguen en la cola: salen solos cuando entren en el calendario de su red, o al volver a conectarla.`)
  ].filter(Boolean)
  if (encendido('sonido')) sonar()
  void notificar(
    {
      titulo: todoBien ? 'Redes: todo programado ✓' : 'Redes: terminó de programar',
      cuerpo: partes.join(' '),
      abre: 'mis-videos',
      ids: []
    },
    () => (location.hash = '/mis-videos')
  )
}

/**
 * El estado de un video vertical en una red. Va dentro del botón del video: sus acciones no lo abren. Si una falla (quitar
 * de la nube, por ejemplo), el error sale en la barra de arriba (en Opciones, bajo su red).
 */
function Insignia({
  p,
  nombre,
  onCambio,
  onError
}: {
  p: Publicacion
  nombre?: string
  onCambio(): void
  onError(error: string): void
}) {
  const accion = (que: 'reintentar' | 'quitar' | 'deshacer') => (e: MouseEvent) => {
    e.stopPropagation()
    onError('')
    api(`/api/redes/${que}`, { ruta: p.ruta, red: p.red, cuenta: p.cuenta, ref: p.ref }).then(onCambio, (err) =>
      onError(err.message)
    )
  }
  // Lo que se veía en la página de la red cuando falló.
  const captura = (e: MouseEvent) => (e.stopPropagation(), window.open(`/api/redes/fallos/${p.captura}`, '_blank'))
  const red = nombre ? `${NOMBRE[p.red]} ${nombre}` : NOMBRE[p.red]
  // Lo que espera o falló se puede descartar: queda «Descartado», y «Programar los que faltan» no lo vuelve a proponer.
  const descartar = (
    <span
      role="button"
      title={`Descartar: no se sube a ${red}, y «Programar los que faltan» no lo vuelve a proponer`}
      onClick={accion('quitar')}
    >
      ✕
    </span>
  )
  if (p.estado === 'subiendo') return <span className="insignia moviendo">Subiendo a {red}…</span>
  if (p.estado === 'cola')
    return (
      <span className="insignia moviendo" title={p.texto}>
        {red}, en cola{p.cuando && ` · ${corta(p.cuando)}`}
        {descartar}
      </span>
    )
  if (p.estado === 'error')
    return (
      <span className="insignia mal" title={p.error}>
        Falló en {red}
        {p.captura && (
          <span role="button" title="Lo que se veía en la página al fallar" onClick={captura}>
            Ver
          </span>
        )}
        <span role="button" title={`${p.error}\nVolver a intentarlo`} onClick={accion('reintentar')}>
          Reintentar
        </span>
        {descartar}
      </span>
    )
  if (p.estado === 'descartado')
    return (
      <span className="insignia" title={`Lo descartaste: no se sube a ${red}.`}>
        Descartado en {red}
        <span
          role="button"
          title={`Vuelve a faltar en ${red}: va con «Programar los que faltan»`}
          onClick={accion('deshacer')}
        >
          Deshacer
        </span>
      </span>
    )
  const ya = salio(p.red, p)
  return (
    <span
      className="insignia hecho"
      title={`${p.cuando ? `${ya ? 'Salió' : 'Sale'} el ${corta(p.cuando)}\n` : ''}${p.texto} ${p.tags.map((t) => '#' + t).join(' ')}`}
    >
      {red} · {ya || !p.cuando ? 'publicado' : corta(p.cuando)}
    </span>
  )
}

/**
 * En la barra lateral, junto a Opciones: lo que falló en redes y las redes que cerraron la sesión, cada cosa con un enlace
 * a donde se arregla. Se entera por el WebSocket (`hermit-redes`), y lo vuelve a pedir al reconectar.
 */
export function AvisoRedes({ connected }: { connected: boolean }) {
  const [aviso, setAviso] = useState<Aviso | null>(null)
  useEffect(() => {
    if (connected) api<Aviso>('/api/redes/aviso').then(setAviso, () => {})
  }, [connected])
  useEffect(() => {
    const oir = (e: Event) => setAviso((e as CustomEvent<Aviso>).detail)
    addEventListener('hermit-redes', oir)
    return () => {
      removeEventListener('hermit-redes', oir)
    }
  }, [])
  if (!aviso) return null
  const opciones = () => (location.hash = '/opciones')
  // Lo que falló y ya no está en el disco no sale en la galería: se arregla en Opciones → Redes.
  const sinVideo = (aviso.sinVideo ?? []).filter((p) => p.estado === 'error').length
  return (
    <>
      {aviso.roto && (
        <div className="aviso-redes" title={aviso.roto}>
          <span>Redes en pausa: redes.json dañado</span>
        </div>
      )}
      {aviso.sinSesion.map((d) => (
        <button
          key={claveDestino(d)}
          className="aviso-redes"
          title="Conéctala otra vez en Opciones → Redes. Lo que espera en su cola sigue solo."
          onClick={opciones}
        >
          <span>{d.nombre ? `${NOMBRE[d.red]} ${d.nombre}` : NOMBRE[d.red]}: se cerró la sesión</span>
        </button>
      ))}
      {aviso.fallos.map((f) => (
        <button
          key={f.cardId}
          className="aviso-redes"
          title={`En los videos de ${f.titulo} está qué falló y «Reintentar»`}
          onClick={() => irAVideos(f.cardId)}
        >
          <span>
            {f.n} {f.n === 1 ? 'falló' : 'fallaron'} en redes · {f.titulo}
          </span>
        </button>
      ))}
      {sinVideo > 0 && (
        <button
          className="aviso-redes"
          title="Su archivo ya no está en el disco, pero el video ya está en la red: en Opciones → Redes está qué falló, «Reintentar» y la ✕"
          onClick={opciones}
        >
          <span>
            {sinVideo} {sinVideo === 1 ? 'falló' : 'fallaron'} en redes · sin archivo
          </span>
        </button>
      )}
    </>
  )
}

/** Hashtags como fichas: se quitan con ✕ y se añaden escribiendo (Enter, coma o espacio). */
function Tags({ tags, onCambio, placeholder }: { tags: string[]; onCambio(t: string[]): void; placeholder: string }) {
  const [nuevo, setNuevo] = useState('')
  function agregar() {
    const t = limpiarTag(nuevo)
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) onCambio([...tags, t])
    setNuevo('')
  }
  return (
    <span className="tags">
      {tags.map((t) => (
        <span className="tag" key={t}>
          #{t}
          <button title="Quitar" onClick={() => onCambio(tags.filter((x) => x !== t))}>
            ✕
          </button>
        </span>
      ))}
      <input
        value={nuevo}
        placeholder={placeholder}
        onChange={(e) => setNuevo(e.target.value)}
        onBlur={agregar}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',' || e.key === ' ') e.preventDefault(), agregar()
          else if (e.key === 'Backspace' && !nuevo && tags.length) onCambio(tags.slice(0, -1))
        }}
      />
    </span>
  )
}

type Fila = { video: VideoHecho; incluir: boolean; borrador?: Borrador; error?: string; destinos: string[] }

/**
 * Los que faltan, con el texto que propone el agente para cada uno (o el que ya lleva en otra red): se eligen los que van
 * ahora (los demás siguen faltando, para otra vez), se cambia el texto, se quitan o añaden hashtags, y se programa en
 * cada destino conectado donde aún no está — en las redes de varias cuentas, se elige a cuál va cada video. Pueden ser
 * de varios estilos («Mis videos»). Solo escribe los marcados.
 */
function Programar({
  videos,
  destinos,
  pubs,
  fijos = [],
  cuadradas,
  onClose,
  onHecho
}: {
  videos: VideoHecho[]
  destinos: DestinoRed[]
  pubs?: Record<string, Publicacion[]>
  fijos?: string[]
  cuadradas?: string[]
  onClose(): void
  onHecho(): void
}) {
  // A qué destinos puede ir cada video: los conectados que su forma admite (el cuadrado, solo Facebook) y donde aún no
  // está (o donde falló). Lo demás no se ofrece.
  const destinosDe = (v: VideoHecho) =>
    destinos.filter((d) => {
      if (cuadradas?.includes(v.ruta) && d.red !== 'facebook') return false
      const p = pubs?.[v.ruta]?.find((x) => x.red === d.red && (x.cuenta ?? null) === (d.cuenta ?? null))
      return !p || p.estado === 'error'
    })
  // Nada marcado por defecto: la IA solo escribe los textos de los videos que elijas.
  const [filas, setFilas] = useState<Fila[]>(
    videos.map((video) => ({ video, incluir: false, destinos: destinosDe(video).map(claveDestino) }))
  )
  const [escribiendo, setEscribiendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const marcados = filas.filter((f) => f.incluir)
  const listos = marcados.filter((f) => f.borrador).length
  // Los que el agente no pudo escribir van vacíos: hay que escribirlos a mano antes de programar.
  const sinTexto = marcados.filter((f) => f.borrador && !f.borrador.texto.trim()).length
  // Sin destino marcado no va a ninguna parte: no entra en el envío.
  const elegidos = marcados.filter((f) => f.borrador?.texto.trim() && f.destinos.length)
  const todos = marcados.length === filas.filter((f) => !f.error).length

  // El agente escribe de tres en tres, del mismo estilo, solo los marcados; cada texto aparece en cuanto llega.
  const vivo = useRef(true)
  useEffect(() => () => void (vivo.current = false), [])
  useEffect(() => {
    const pendientes = filas.filter((f) => f.incluir && !f.borrador && !f.error)
    if (escribiendo || !pendientes.length) return
    const cardId = pendientes[0].video.cardId
    const rutas = pendientes
      .filter((f) => f.video.cardId === cardId)
      .slice(0, 3)
      .map((f) => f.video.ruta)
    setEscribiendo(true)
    api<(Borrador | { ruta: string; error: string })[]>('/api/redes/borradores', { cardId, rutas })
      .catch((e) => rutas.map((ruta) => ({ ruta, error: e.message as string })))
      .then((salida) => {
        if (!vivo.current) return
        setFilas((fs) =>
          fs.map((f) => {
            const b = salida.find((x) => x.ruta === f.video.ruta)
            return !b ? f : 'error' in b ? { ...f, error: b.error, incluir: false } : { ...f, borrador: b }
          })
        )
        setEscribiendo(false)
      })
  }, [filas, escribiendo])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  const cambiar = (ruta: string, c: Partial<Fila> | Partial<Borrador>) =>
    setFilas((fs) =>
      fs.map((f) =>
        f.video.ruta !== ruta
          ? f
          : 'incluir' in c
            ? { ...f, ...c }
            : { ...f, borrador: { ...f.borrador!, ...(c as Partial<Borrador>) } }
      )
    )

  // Uno por estilo: el servidor comprueba que cada video sea del suyo.
  function programar() {
    setEnviando(true)
    setError('')
    const porEstilo = new Map<string, Borrador[]>()
    for (const f of elegidos)
      porEstilo.set(f.video.cardId, [
        ...(porEstilo.get(f.video.cardId) ?? []),
        { ...f.borrador!, destinos: f.destinos }
      ])
    Promise.all([...porEstilo].map(([cardId, borradores]) => api('/api/redes/programar', { cardId, borradores }))).then(
      onHecho,
      (e) => (setError(e.message), setEnviando(false))
    )
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal programar" onClick={(e) => e.stopPropagation()}>
        <h2>Programar en {nombresDestino(destinos)}</h2>
        <p className="modal-body">
          {marcados.length > 0 && listos < marcados.length
            ? `El agente escribe los textos… ${listos} de ${marcados.length}. `
            : ''}
          {sinTexto ? `${sinTexto} quedaron sin texto: escríbelos a mano. ` : ''}
          Elige qué videos subir ahora: los que no marques siguen esperando. En cada uno eliges a qué cuentas va y cae
          en el siguiente hueco libre de su calendario; si ya va a otro destino, lleva su mismo texto.
          {fijos.length > 0 && ` Los hashtags fijos del estilo ya van puestos.`}
        </p>
        <label className="programar-todos">
          <input
            type="checkbox"
            checked={todos}
            onChange={(e) => setFilas((fs) => fs.map((f) => (f.error ? f : { ...f, incluir: e.target.checked })))}
          />
          <span>
            {marcados.length} de {filas.length} marcados
          </span>
        </label>
        <div className="programar-lista">
          {filas.map((f) => (
            <div className={`programar-fila ${f.incluir ? '' : 'fuera'}`} key={f.video.ruta}>
              <video
                src={f.video.src}
                poster={`${f.video.src}&cuadro`}
                muted
                preload="none"
                onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                onMouseLeave={(e) => {
                  e.currentTarget.pause()
                  // Vuelve a su portada: el primer fotograma del video (el `&cuadro` del poster es ese mismo).
                  e.currentTarget.currentTime = 0
                }}
              />
              <div className="programar-texto">
                <label className="programar-nombre">
                  <input
                    type="checkbox"
                    checked={f.incluir}
                    disabled={!!f.error}
                    onChange={(e) => cambiar(f.video.ruta, { incluir: e.target.checked })}
                  />
                  <span>{f.video.titulo}</span>
                  <span className="muted">{f.video.archivo.split('/').pop()}</span>
                </label>
                {f.error ? (
                  <p className="bad small">{f.error}</p>
                ) : !f.borrador ? (
                  <p className="muted small">{f.incluir ? 'Escribiendo…' : 'Márcalo y el agente escribe su texto.'}</p>
                ) : (
                  <>
                    {f.borrador.aviso && (
                      <p className="bad small">No se pudo escribir solo ({f.borrador.aviso}). Escríbelo tú:</p>
                    )}
                    {!f.borrador.aviso && !f.borrador.texto.trim() && (
                      <p className="bad small">Este video quedó sin texto: escríbelo tú.</p>
                    )}
                    <textarea
                      rows={6}
                      value={f.borrador.texto}
                      placeholder="El texto del video"
                      onChange={(e) => cambiar(f.video.ruta, { texto: e.target.value })}
                    />
                    <Tags
                      tags={f.borrador.tags}
                      onCambio={(tags) => cambiar(f.video.ruta, { tags })}
                      placeholder="Añadir hashtag…"
                    />
                  </>
                )}
                {destinosDe(f.video).length > 1 && (
                  <div className="programar-destinos">
                    <span className="muted small">Va a:</span>
                    {destinosDe(f.video).map((d) => {
                      const k = claveDestino(d)
                      const on = f.destinos.includes(k)
                      return (
                        <button
                          key={k}
                          className={`chip destino${on ? ' on' : ''}`}
                          title={on ? 'Quitar este destino' : 'Añadir este destino'}
                          onClick={() =>
                            setFilas((fs) =>
                              fs.map((x) =>
                                x.video.ruta !== f.video.ruta
                                  ? x
                                  : { ...x, destinos: on ? x.destinos.filter((y) => y !== k) : [...x.destinos, k] }
                              )
                            )
                          }
                        >
                          {d.nombre ? `${NOMBRE[d.red]} ${d.nombre}` : NOMBRE[d.red]}
                        </button>
                      )
                    })}
                    {!f.destinos.length && <span className="muted small">Sin destino: este no se programa.</span>}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        {error && <p className="bad small">{error}</p>}
        <div className="modal-actions">
          <button className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={enviando || !elegidos.length} onClick={programar}>
            {enviando ? 'Programando…' : `Programar ${elegidos.length}`}
          </button>
        </div>
      </div>
    </div>
  )
}
