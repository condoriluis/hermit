import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  type CuentaClaude as Cuenta,
  type EstadoAgente,
  type LimitesClaude,
  type Model,
  type VersionClaude
} from '../../shared/types'
import { type Proveedor, proveedorDe } from '../../shared/providers'
import { api } from './api'
import { leerCuenta, ponerCuenta } from './cuentas'
import { Arranque } from './Arranque'
import { Interruptor } from './OpcionesBase'
import { Picker } from './Composer'
import { Logo } from './Logos'
import { Segmento } from './Segmento'
import { emitir, escuchar } from './senales'
import { rico, useIdioma, useTextos } from './idioma'

/** El enlace de un texto (`<enlace>…</enlace>`), en otra pestaña. */
const enlaceA = (href?: string) => (x: ReactNode) => (
  <a href={href} target="_blank" rel="noreferrer">
    {x}
  </a>
)

/**
 * La cuenta de Claude con la que trabaja Hermit (la de Claude Code en esta computadora). «Conectar con Claude» abre el
 * navegador para autorizarla; si no se abrió, el enlace de respaldo da un código que se pega aquí. Sirve también para
 * cambiar de cuenta: vuelve a autorizar.
 */
function useCuenta(fresco = false, proveedor = 'claude') {
  const [cuenta, setCuenta] = useState<Cuenta | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const idioma = useIdioma()

  // La lectura se comparte entre componentes (`cuentas.ts`): `fresco` (Opciones) la fuerza, el resto vale la de hace
  // menos de un minuto — abrir la app ya no la pide una vez por cada quien. Si cambia el idioma y hay un error a la
  // vista, la guardada lo diría en el de antes.
  useEffect(
    () => void leerCuenta(proveedor, fresco || !!cuenta?.error).then(setCuenta, (e: Error) => setError(e.message)),
    [fresco, proveedor, idioma]
  )

  // Mientras autorizas en el navegador, se mira cada dos segundos si ya entraste.
  const conectando = !!cuenta?.conectando
  useEffect(() => {
    if (!conectando) return
    const id = setInterval(() => void leerCuenta(proveedor).then(setCuenta, (e: Error) => setError(e.message)), 2000)
    return () => clearInterval(id)
  }, [conectando, proveedor])
  // Al entrar, el inicio vuelve a mirar qué cuentas hay (`useSoloChatGPT`).
  const antes = useRef<boolean>(undefined)
  useEffect(() => {
    if (!cuenta) return
    if (antes.current === false && cuenta.conectada) emitir('cuenta-conectada')
    antes.current = cuenta.conectada
  }, [cuenta?.conectada])

  function pedir(ruta: string, datos: unknown) {
    setOcupado(true)
    setError('')
    return api<Cuenta>(ruta, datos)
      .then((cuenta) => {
        ponerCuenta(proveedor, cuenta)
        setCuenta(cuenta)
        return cuenta
      })
      .catch((e) => setError(e.message))
      .finally(() => setOcupado(false))
  }

  return {
    cuenta,
    ocupado,
    error: error || cuenta?.error,
    conectar: () => pedir(`/api/${proveedor}/conectar`, {}),
    pedir
  }
}

type UsoCuenta = ReturnType<typeof useCuenta>

/**
 * Mientras autorizas: qué hacer. El código de respaldo se pega en la ventana de Claude Code, no aquí: el inicio de sesión
 * es todo de Anthropic (ver `server/cuenta.ts`).
 */
function Autorizando({ c }: { c: UsoCuenta }) {
  const t = useTextos('agentes')
  if (!c.cuenta?.conectando) return null
  return (
    <div className="fila-extra">
      <p className="small">{t.claude.autoriza}</p>
      <p className="muted small">{t.claude.sinNavegador}</p>
    </div>
  )
}

/**
 * Dónde se sacan las llaves de API de cada agente y dónde se ve lo que gastan. Qué pasa con los hilos al cambiar lo dice
 * su texto (`llave.hilos`): los de Codex siguen con lo que empezaron (`SessionMeta.conLlave`).
 */
const API = {
  claude: {
    marca: 'Anthropic',
    llaves: 'https://console.anthropic.com/settings/keys',
    uso: 'https://console.anthropic.com/usage'
  },
  codex: {
    marca: 'OpenAI',
    llaves: 'https://platform.openai.com/api-keys',
    uso: 'https://platform.openai.com/usage'
  }
}

/**
 * Pagar con una llave de API en vez de con la suscripción (`server/acceso.ts`): en Opciones, `selector`, a la vista
 * bajo cada agente; en los avisos, `boton`; y el campo donde se pega la llave. La llave se queda guardada al volver a la
 * suscripción, para cambiar sin pegarla otra vez.
 */
function useLlave(c: UsoCuenta, proveedor: 'claude' | 'codex') {
  const [pegando, setPegando] = useState(false)
  const [llave, setLlave] = useState('')
  const t = useTextos('agentes').llave
  const base = useTextos('base')
  const l = c.cuenta?.llave
  const a = API[proveedor]
  const cambiar = (api: boolean, nueva?: string | null) =>
    c
      .pedir(`/api/${proveedor}/acceso`, { api, llave: nueva })
      .then((cuenta) => cuenta && (setPegando(false), setLlave('')))
  // Con la llave, el menú de la cuenta lleva a lo que se gasta; lo demás está en `selector`.
  const menu = l?.activa ? [{ label: t.llaveDeApi, options: [{ value: 'uso-api', label: t.verGasto }] }] : []
  /** Lo que toca hacer con lo elegido en el menú; `false` si no es de la llave. */
  const elegir = (que: string) => que === 'uso-api' && (window.open(a.uso, '_blank', 'noreferrer'), true)
  /** Elegir la llave sin ninguna guardada abre el campo; volver a la suscripción lo cierra. */
  const elegirPago = (pago: 'cuenta' | 'api') => {
    if (pago === 'cuenta') {
      setPegando(false)
      if (l?.activa) void cambiar(false)
    } else if (!l) setPegando(true)
    else if (!l.activa) void cambiar(true)
  }
  const selector = (
    <div className="fila-extra pago">
      <span className="muted small">{t.pagaCon}</span>
      <Segmento
        label={t.comoPaga}
        valor={pegando || l?.activa ? 'api' : 'cuenta'}
        opciones={[
          { id: 'cuenta', texto: t.suscripcion, disabled: c.ocupado },
          { id: 'api', texto: l ? t.llaveGuardada(l.final) : t.llaveDeApi, disabled: c.ocupado }
        ]}
        onCambio={elegirPago}
      />
      {l && !pegando && (
        <>
          <button className="ghost small" disabled={c.ocupado} onClick={() => setPegando(true)}>
            {t.cambiar}
          </button>
          <button className="ghost small" disabled={c.ocupado} onClick={() => void cambiar(false, null)}>
            {base.quitar}
          </button>
        </>
      )}
    </div>
  )
  const boton = !pegando && (
    <button className="ghost" disabled={c.ocupado} onClick={() => (l ? void cambiar(true) : setPegando(true))}>
      {t.usar}
    </button>
  )
  const formulario = pegando && (
    <form className="fila-extra" onSubmit={(e) => (e.preventDefault(), llave.trim() && void cambiar(true, llave))}>
      <div className="opcion-fila">
        <input
          type="password"
          autoFocus
          placeholder={t.pegaDe(a.marca)}
          value={llave}
          onChange={(e) => setLlave(e.target.value)}
          autoComplete="off"
        />
        <button className="primary" disabled={c.ocupado || !llave.trim()}>
          {c.ocupado ? t.probando : base.guardar}
        </button>
        <button type="button" className="ghost" onClick={() => (setPegando(false), setLlave(''))}>
          {base.cancelar}
        </button>
      </div>
      <p className="muted small">
        {rico(t.seCobra(a.marca), { enlace: enlaceA(a.llaves) })} {t.hilos[proveedor]}
      </p>
    </form>
  )
  return { activa: !!l?.activa, menu, elegir, selector, boton, formulario }
}

/**
 * Lo que ve quien abre la app sin cuenta de Claude: encima del compositor, y solo entonces. `onFalta` dice si falta
 * (`undefined` mientras no se sabe), para no dejar mandar un video que no va a poder empezar.
 */
export function CuentaClaude({ model, onFalta }: { model?: string; onFalta?(falta?: boolean): void }) {
  const p = proveedorDe(model ?? '')
  if ((OTROS_AGENTES as readonly string[]).includes(p))
    return <CuentaAgente key={p} p={p as OtroAgente} aviso onFalta={onFalta} />
  return p === 'codex' ? (
    <CuentaCodex aviso onFalta={onFalta} />
  ) : p === 'opencode' ? (
    <CuentaOpenCode aviso onFalta={onFalta} />
  ) : (
    <AvisoClaude onFalta={onFalta} />
  )
}

/**
 * Información sobre qué proveedores tienen cuenta conectada.
 */
export interface CuentasConectadas {
  conectados: Proveedor[]
  cargando: boolean
  activo: Proveedor | null
}

export function useCuentasConectadas(models: Model[] = []): CuentasConectadas {
  const [conectados, setConectados] = useState<Proveedor[]>([])
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let vivo = true
    const leer = async () => {
      try {
        const [claude, codex, opencode] = await Promise.all([
          leerCuenta('claude').catch(() => null),
          leerCuenta('codex').catch(() => null),
          leerCuenta('opencode').catch(() => null)
        ])
        if (!vivo) return
        const lista: Proveedor[] = []
        if (claude?.conectada) lista.push('claude')
        if (codex?.conectada) lista.push('codex')
        if (opencode?.conectada) lista.push('opencode')

        // Chequear otros agentes si tienen modelos disponibles
        for (const o of OTROS_AGENTES) {
          if (models.some((m) => proveedorDe(m.id) === o)) {
            lista.push(o)
          }
        }
        setConectados(lista)
      } finally {
        if (vivo) setCargando(false)
      }
    }
    void leer()
    const dejar = escuchar('cuenta-conectada', leer)
    return () => {
      vivo = false
      dejar()
    }
  }, [models])

  // Proveedor prioritario activo: claude si está, si no codex, si no opencode, si no el primero disponible
  const activo = conectados.includes('claude')
    ? 'claude'
    : conectados.includes('codex')
      ? 'codex'
      : conectados.includes('opencode')
        ? 'opencode'
        : (conectados[0] ?? null)

  return { conectados, cargando, activo }
}

/**
 * Con qué va un hilo nuevo si no está la cuenta de Claude (`undefined` mientras no se sabe; `false`, con Claude o sin
 * ninguno): con ChatGPT si está su cuenta, con OpenCode si está la suya y, si no, con el primero de los demás agentes que
 * tenga modelos (solo los tiene con su cuenta). «Optimizado» se midió con Claude y no podría empezar. Se vuelve a mirar
 * al conectar una cuenta.
 */
export function sinClaudeDe({ conectados, cargando, activo }: CuentasConectadas): Proveedor | false | undefined {
  if (cargando) return undefined
  if (conectados.includes('claude')) return false
  return activo ?? false
}

/**
 * Si el programa de cada agente ya se bajó (`server/agentes.ts`). Mientras se baja alguno, o con `vigilar` (se está
 * conectando una cuenta, que lo baja antes), se mira cada dos segundos. Al acabar, avisa como al conectar una cuenta.
 */
function useAgentes(vigilar = false) {
  const [agentes, setAgentes] = useState<Record<Proveedor, EstadoAgente>>()
  const [error, setError] = useState('')
  const leer = () => api<Record<Proveedor, EstadoAgente>>('/api/agentes').then(setAgentes, (e) => setError(e.message))
  const idioma = useIdioma()
  useEffect(() => void leer(), [idioma])
  const bajando = !!agentes && Object.values(agentes).some((a) => a.instalando)
  useEffect(() => {
    if (!bajando && !vigilar) return
    const id = setInterval(() => void leer(), 2000)
    return () => clearInterval(id)
  }, [bajando, vigilar])
  const antes = useRef(bajando)
  useEffect(() => {
    if (antes.current && !bajando) emitir('cuenta-conectada')
    antes.current = bajando
  }, [bajando])
  const bajar = (p: Proveedor) => {
    setError('')
    return api<Record<Proveedor, EstadoAgente>>(`/api/${p}/descargar`, {}).then(setAgentes, (e) => setError(e.message))
  }
  return { agentes, error, bajar }
}

/** «Descargando Claude Code (290 MB)…», mientras se baja el programa del agente; si no, nada. */
function Bajando({ a }: { a?: EstadoAgente }) {
  const t = useTextos('agentes')
  return a?.instalando ? <span className="estado moviendo">{t.descargando(a.nombre, a.pesa)}</span> : null
}

/**
 * OpenCode, la versión gratis: con la cuenta de OpenCode de cada quien, que se crea gratis (`server/cuenta-opencode.ts`).
 * Sus modelos gratis no cobran nada; los de pago, del saldo que se le ponga en opencode.ai. Como las de Claude y ChatGPT,
 * se conecta en el navegador, y su menú cambia de cuenta. Lo que hay que saber de los gratis va siempre a la vista, no en
 * letra chica: son gratis por un tiempo, y algunos usan lo que les mandas. `aviso`: encima del compositor y en la
 * bienvenida, solo mientras falte la cuenta.
 */
export function CuentaOpenCode({ aviso = false, onFalta }: { aviso?: boolean; onFalta?(falta?: boolean): void }) {
  const t = useTextos('agentes')
  const base = useTextos('base')
  const c = useCuenta(!aviso, 'opencode')
  const { agentes, error } = useAgentes(c.ocupado)
  const a = agentes?.opencode
  const version = useVersion('opencode', !aviso, a?.instalado)
  const cuenta = c.cuenta
  const falta = cuenta ? !cuenta.conectada : undefined
  useEffect(() => onFalta?.(falta), [falta])
  if (aviso && !falta) return null
  const espera = cuenta?.conectando
  const conectar = () => {
    // Como con ChatGPT, la pestaña se abre en el clic para que no la bloquee; si antes hay que bajar OpenCode, tarda
    // minutos, y la página se abre al llegar el código.
    const ventana = a?.instalado ? window.open('about:blank', '_blank') : null
    if (ventana) ventana.opener = null
    void c.conectar().then((cuenta) => {
      const url = cuenta?.conectando?.url
      if (ventana && url) ventana.location.href = url
      else if (url) window.open(url, '_blank', 'noreferrer')
      else ventana?.close()
    })
  }
  const elegir = (que: string) => {
    const [accion, id] = que.split(':')
    if (accion === 'saldo') window.open(cuenta?.uso ?? 'https://opencode.ai/auth', '_blank', 'noreferrer')
    else if (accion === 'otra') conectar()
    else void c.pedir(`/api/opencode/${accion}`, { id })
  }
  const activa = cuenta?.cuentas?.find((x) => x.activa)
  const otras = cuenta?.cuentas?.filter((x) => !x.activa) ?? []
  const contenido = (
    <div className="item">
      <div className="fila">
        <Logo de="opencode" />
        <div className="fila-nombre">
          <strong>
            OpenCode <span className="gratis">{t.opencode.gratis}</span>
          </strong>
          {cuenta?.conectada ? (
            <Picker
              className="sub"
              label={cuenta.quien || t.cuentaConectada}
              value=""
              disabled={c.ocupado}
              groups={[
                {
                  label: t.cuenta,
                  options: [
                    { value: 'saldo', label: t.opencode.verSaldo },
                    { value: 'otra', label: t.opencode.otra },
                    ...(activa ? [{ value: `quitar:${activa.id}`, label: t.opencode.quitar }] : [])
                  ]
                },
                ...(otras.length
                  ? [
                      {
                        label: t.opencode.cambiarA,
                        options: otras.map((x) => ({ value: `usar:${x.id}`, label: x.quien }))
                      }
                    ]
                  : [])
              ]}
              onChange={elegir}
            />
          ) : (
            <span>{t.opencode.texto}</span>
          )}
        </div>
        {a?.instalando ? <Bajando a={a} /> : a?.instalado && !aviso ? version.estado : null}
        {a?.instalando ? null : espera ? (
          <>
            <span className="estado moviendo">{t.esperandoNavegador}</span>
            <button
              className="ghost small"
              disabled={c.ocupado}
              onClick={() => void c.pedir('/api/opencode/cancelar', {})}
            >
              {base.cancelar}
            </button>
          </>
        ) : (
          cuenta &&
          !cuenta.conectada && (
            <button className="primary" disabled={c.ocupado} onClick={conectar}>
              {c.ocupado ? t.conectando : t.conectarCon('OpenCode')}
            </button>
          )
        )}
      </div>
      {espera?.url && (
        <p className="fila-extra small">
          <span>
            {rico(t.opencode.confirma, { codigo: () => <b>{espera.codigo}</b>, enlace: enlaceA(espera.url) })}
          </span>
        </p>
      )}
      {!aviso && cuenta?.conectada && <Limites proveedor="opencode" />}
      <div className="fila-extra small">
        <p>{rico(t.opencode.antes, { b: (x) => <b>{x}</b>, enlace: enlaceA('https://opencode.ai/docs/zen') })}</p>
      </div>
      {(c.error || error || a?.error) && <p className="bad small fila-extra">{c.error || error || a?.error}</p>}
      {version.aviso}
    </div>
  )
  return aviso ? <section className="panel cuenta-aviso">{contenido}</section> : contenido
}

/** Los agentes que llegaron después de Claude, Codex y OpenCode (`server/proveedores.ts`), en el orden de Opciones. */
export const OTROS_AGENTES = [
  'deepseek',
  'grok',
  'antigravity',
  'gemini',
  'cursor',
  'muse',
  'pi',
  'devin'
] as const satisfies readonly Proveedor[]
type OtroAgente = (typeof OTROS_AGENTES)[number]

/**
 * Cómo se conecta cada uno y qué hay que saber antes, a la vista. `ventana`: el agente abre su propia ventana para
 * iniciar sesión; `navegador`: da un enlace que se autoriza en el navegador; `llave`: se pega una llave de API.
 */
/** `salir`: el de ventana que sabe cerrar su sesión (los de navegador y llave siempre pueden). */
const OTROS: Record<
  OtroAgente,
  {
    logo: string
    como: 'ventana' | 'navegador' | 'llave'
    /** Adónde lleva el enlace de su `ayuda`. */
    enlace?: string
    uso?: string
    abreSolo?: true
    beta?: true
    salir?: true
  }
> = {
  deepseek: { logo: 'deepseek', como: 'llave', beta: true, enlace: 'https://platform.deepseek.com/api_keys' },
  grok: { logo: 'grok', como: 'ventana', beta: true, uso: 'https://grok.com', salir: true },
  antigravity: { logo: 'antigravity', como: 'navegador', beta: true, abreSolo: true },
  gemini: { logo: 'gemini', como: 'llave', beta: true, enlace: 'https://aistudio.google.com/apikey' },
  cursor: { logo: 'cursor', como: 'navegador' },
  muse: { logo: 'muse', como: 'ventana' },
  pi: { logo: 'pi', como: 'ventana', beta: true },
  devin: { logo: 'devin', como: 'navegador', beta: true, uso: 'https://app.devin.ai', salir: true }
}

/** Lo que se lee de cada uno (`otros` en `textos/agentes`). `abreSolo`: mientras arranca el que abre él mismo su página. */
type TextosAgente = { titulo: string; texto: string; gratis?: string; ayuda?: string; abreSolo?: string }

/**
 * Un agente de los demás: su cuenta, su versión y el botón para conectarla, según cómo se conecta. `aviso`: encima del
 * compositor y en la bienvenida, solo mientras falte la cuenta.
 */
export function CuentaAgente({
  p,
  aviso = false,
  onFalta
}: {
  p: OtroAgente
  aviso?: boolean
  onFalta?(falta?: boolean): void
}) {
  const t = useTextos('agentes')
  const base = useTextos('base')
  const o = OTROS[p]
  const suyo: TextosAgente = t.otros[p]
  const agente = suyo.titulo.split(' ·')[0]
  const ayuda = suyo.ayuda && rico(suyo.ayuda, { enlace: enlaceA(o.enlace) })
  const c = useCuenta(!aviso, p)
  const { agentes, error } = useAgentes(c.ocupado || !!c.cuenta?.conectando)
  const a = agentes?.[p]
  const version = useVersion(p, !aviso, a?.instalado)
  const [pegando, setPegando] = useState(false)
  const [llave, setLlave] = useState('')
  const cuenta = c.cuenta
  const falta = cuenta ? !cuenta.conectada : undefined
  useEffect(() => onFalta?.(falta), [falta])
  if (aviso && !falta) return null
  const espera = cuenta?.conectando
  const guardarLlave = (nueva: string | null) =>
    c.pedir(`/api/${p}/acceso`, { api: !!nueva, llave: nueva }).then((x) => x && (setPegando(false), setLlave('')))
  const conectar = () => {
    if (o.como === 'llave') return setPegando(true)
    if (o.como === 'ventana') return void c.conectar()
    if (o.abreSolo) return void c.conectar()
    // En el navegador: la pestaña se abre en el clic para que no la bloqueen, y va al enlace cuando llega.
    const ventana = window.open('about:blank', '_blank')
    if (ventana) ventana.opener = null
    void c.conectar().then((x) => {
      const url = x?.conectando?.url
      if (ventana && url) ventana.location.href = url
      else ventana?.close()
    })
  }
  const elegir = (que: string) => {
    if (que === 'uso') window.open(cuenta?.uso ?? o.uso, '_blank', 'noreferrer')
    else if (que === 'cambiar') o.como === 'llave' ? setPegando(true) : conectar()
    else if (que === 'quitar') void (o.como === 'llave' ? guardarLlave(null) : c.pedir(`/api/${p}/salir`, {}))
  }
  const contenido = (
    <div className="item">
      <div className="fila">
        <Logo de={o.logo} nombre={suyo.titulo} />
        <div className="fila-nombre">
          <strong>
            {suyo.titulo}
            {o.beta && <span className="beta">{t.beta}</span>}
            {suyo.gratis && <span className="gratis">{suyo.gratis}</span>}
          </strong>
          {cuenta?.conectada ? (
            <Picker
              className="sub"
              label={cuenta.quien || t.cuentaConectada}
              value=""
              disabled={c.ocupado}
              groups={[
                {
                  label: o.como === 'llave' ? t.llave.llave : t.cuenta,
                  options: [
                    ...(cuenta.uso || o.uso
                      ? [{ value: 'uso', label: o.como === 'llave' ? t.llave.verSaldo : t.verUso }]
                      : []),
                    { value: 'cambiar', label: o.como === 'llave' ? t.llave.cambiar : t.cambiarDeCuenta },
                    ...(o.como !== 'ventana' || o.salir
                      ? [{ value: 'quitar', label: o.como === 'llave' ? t.llave.quitar : t.cerrarSesion }]
                      : [])
                  ]
                }
              ]}
              onChange={elegir}
            />
          ) : (
            <span>{suyo.texto}</span>
          )}
        </div>
        {a?.instalando ? <Bajando a={a} /> : a?.instalado && !aviso ? version.estado : null}
        {a?.instalando ? null : espera ? (
          <>
            <span className="estado moviendo">{o.como === 'ventana' ? t.esperandoVentana : t.esperandoNavegador}</span>
            {o.como === 'navegador' && (
              <button
                className="ghost small"
                disabled={c.ocupado}
                onClick={() => void c.pedir(`/api/${p}/cancelar`, {})}
              >
                {base.cancelar}
              </button>
            )}
          </>
        ) : (
          cuenta &&
          !cuenta.conectada &&
          !pegando && (
            <button className="primary" disabled={c.ocupado} onClick={conectar}>
              {c.ocupado ? t.conectando : o.como === 'llave' ? t.llave.anadir : t.conectarCon(agente)}
            </button>
          )
        )}
      </div>
      {o.beta && <p className="fila-extra muted small">{t.betaAyuda}</p>}
      {pegando && (
        <form
          className="fila-extra"
          onSubmit={(e) => (e.preventDefault(), llave.trim() && void guardarLlave(llave.trim()))}
        >
          <div className="opcion-fila">
            <input
              type="password"
              autoFocus
              placeholder={t.llave.pega}
              value={llave}
              onChange={(e) => setLlave(e.target.value)}
              autoComplete="off"
            />
            <button className="primary" disabled={c.ocupado || !llave.trim()}>
              {c.ocupado ? t.llave.probando : base.guardar}
            </button>
            <button type="button" className="ghost" onClick={() => (setPegando(false), setLlave(''))}>
              {base.cancelar}
            </button>
          </div>
          {ayuda && <p className="muted small">{ayuda}</p>}
        </form>
      )}
      {espera && o.como === 'ventana' && (
        <p className="fila-extra small">
          <span>{ayuda ?? t.sigueLaVentana(agente)}</span>
        </p>
      )}
      {espera && !espera.url && suyo.abreSolo && (
        <div className="fila-extra small">
          {espera.arranque ? <Arranque texto={suyo.abreSolo} {...espera.arranque} /> : suyo.abreSolo}
        </div>
      )}
      {espera?.url && (
        <p className="fila-extra small">
          <span>{rico(t.autoriza, { b: (x) => <b>{x}</b>, enlace: enlaceA(espera.url) })}</span>
        </p>
      )}
      {!cuenta?.conectada && !espera && !pegando && o.como === 'ventana' && ayuda && !aviso && (
        <p className="fila-extra muted small">
          <span>{ayuda}</span>
        </p>
      )}
      {cuenta?.llavesHermit && !!cuenta.llavesHermit.de.length && !aviso && (
        <div className="fila-extra pago">
          <span className="muted small">
            {(cuenta.llavesHermit.usar ? t.usaTusLlaves : t.noVeTusLlaves)(cuenta.llavesHermit.de.join(', '), agente)}
          </span>
          <Interruptor
            on={cuenta.llavesHermit.usar}
            disabled={c.ocupado}
            onCambiar={(usar) => void c.pedir(`/api/${p}/llaves`, { usar })}
            etiqueta={t.usarEn(agente)}
          />
        </div>
      )}
      {(c.error || error || a?.error) && <p className="bad small fila-extra">{c.error || error || a?.error}</p>}
      {version.aviso}
    </div>
  )
  return aviso ? <section className="panel cuenta-aviso">{contenido}</section> : contenido
}

/** La cuenta de ChatGPT, solo si falta, como la de Claude: en la bienvenida. */
export const CuentaChatGPT = ({ onFalta }: { onFalta?(falta?: boolean): void }) => (
  <CuentaCodex aviso onFalta={onFalta} />
)

function AvisoClaude({ onFalta }: { onFalta?(falta?: boolean): void }) {
  const t = useTextos('agentes')
  const c = useCuenta()
  const { agentes } = useAgentes(!!c.cuenta?.conectando)
  const llave = useLlave(c, 'claude')
  const falta = c.cuenta ? !c.cuenta.conectada : undefined
  useEffect(() => onFalta?.(falta), [falta])
  if (!c.cuenta || !falta) return null
  return (
    <section className="panel cuenta-aviso">
      <div className="item">
        <div className="fila">
          <Logo de="claude" />
          <div className="fila-nombre">
            <strong>{t.claude.conecta}</strong>
            {!c.cuenta.conectando && <span>{t.claude.conectaAyuda}</span>}
          </div>
          {agentes?.claude.instalando ? (
            <Bajando a={agentes.claude} />
          ) : c.cuenta.conectando ? (
            <span className="estado moviendo">{t.esperandoNavegador}</span>
          ) : (
            <>
              {llave.boton}
              <button className="primary" disabled={c.ocupado} onClick={c.conectar}>
                {c.ocupado ? t.abriendoNavegador : t.conectarCon('Claude')}
              </button>
            </>
          )}
        </div>
        {llave.formulario}
        <Autorizando c={c} />
        {c.error && <p className="bad small fila-extra">{c.error}</p>}
      </div>
    </section>
  )
}

/**
 * La misma cuenta de ChatGPT que usa Codex en esta computadora. El navegador termina la autorización. En Opciones se ve
 * como Claude Code: la cuenta con su menú, la versión y los límites del plan.
 */
export function CuentaCodex({ aviso = false, onFalta }: { aviso?: boolean; onFalta?(falta?: boolean): void }) {
  const t = useTextos('agentes')
  const c = useCuenta(!aviso, 'codex')
  const { agentes } = useAgentes(c.ocupado)
  const llave = useLlave(c, 'codex')
  const version = useVersion('codex', !aviso, agentes?.codex.instalado)
  const falta = c.cuenta ? !c.cuenta.conectada : undefined
  useEffect(() => onFalta?.(falta), [falta])
  if (aviso && !falta) return null
  const cuenta = c.cuenta
  const url = cuenta?.conectando?.url
  const conectar = () => {
    // Se abre en el clic para que el navegador no bloquee la pestaña mientras llega la URL.
    const ventana = window.open('about:blank', '_blank')
    if (ventana) ventana.opener = null
    void c.conectar().then((cuenta) => {
      if (ventana && cuenta?.conectando?.url) ventana.location.href = cuenta.conectando.url
      else ventana?.close()
    })
  }
  const contenido = (
    <div className="item">
      <div className="fila">
        <Logo de="codex" />
        <div className="fila-nombre">
          <strong>
            Codex · ChatGPT
            {cuenta?.conectada && !llave.activa && cuenta.plan?.toLowerCase() === 'free' && (
              <span className="gratis">{t.codex.gratis}</span>
            )}
          </strong>
          {cuenta?.conectada ? (
            <Picker
              className="sub"
              label={[cuenta.quien, conMayuscula(cuenta.plan)].filter(Boolean).join(' · ') || t.cuentaConectada}
              value=""
              disabled={c.ocupado}
              groups={[
                ...(llave.activa
                  ? []
                  : [
                      {
                        label: t.cuenta,
                        options: [
                          { value: 'uso', label: t.verUso },
                          { value: 'cambiar', label: t.cambiarDeCuenta }
                        ]
                      }
                    ]),
                ...llave.menu
              ]}
              onChange={(que) =>
                llave.elegir(que) ||
                (que === 'uso'
                  ? window.open('https://chatgpt.com/codex/settings/usage', '_blank', 'noreferrer')
                  : conectar())
              }
            />
          ) : (
            <span>{t.codex.texto}</span>
          )}
        </div>
        {agentes?.codex.instalando ? <Bajando a={agentes.codex} /> : version.estado}
        {agentes?.codex.instalando ? null : cuenta?.conectando ? (
          <span className="estado moviendo">{t.esperandoNavegador}</span>
        ) : (
          cuenta &&
          !cuenta.conectada && (
            <>
              {aviso && llave.boton}
              <button className="primary" disabled={c.ocupado} onClick={conectar}>
                {c.ocupado ? t.conectando : t.conectarCon('ChatGPT')}
              </button>
            </>
          )
        )}
      </div>
      {!aviso && cuenta && llave.selector}
      {llave.formulario}
      {url && (
        <p className="fila-extra small">
          <span>{rico(t.codex.abrir, { enlace: enlaceA(url) })}</span>
        </p>
      )}
      {!aviso && cuenta?.conectada && <Limites proveedor="codex" />}
      {c.error && <p className="bad small fila-extra">{c.error}</p>}
      {version.aviso}
    </div>
  )
  return aviso ? <section className="panel cuenta-aviso">{contenido}</section> : contenido
}

/** `plus` → `Plus`: el plan como lo escribe su marca. */
const conMayuscula = (s?: string) => s && s[0].toUpperCase() + s.slice(1)

/**
 * La versión de un agente (`estado`, a la derecha de su fila), la que trae Hermit: llega al día con cada versión de Hermit.
 * `aviso`, debajo, si no se pudo leer.
 */
function useVersion(de: Proveedor, mirar = true, instalado?: boolean) {
  const t = useTextos('agentes')
  const idioma = useIdioma()
  const [p, setVersion] = useState<VersionClaude | null>(null)
  const [error, setError] = useState('')

  // Se vuelve a preguntar al terminar de bajarse el agente: si no, seguiría diciendo «No está instalado».
  useEffect(() => {
    if (mirar) void api<VersionClaude>(`/api/${de}/version`).then(setVersion, (e) => setError(e.message))
  }, [instalado, idioma])

  let estado: ReactNode
  if (!mirar) estado = null
  else if (!p) estado = <span className="muted small">{error ? '' : t.buscandoVersion}</span>
  else if (!p.instalada) estado = <span className="estado apagado">{t.sinInstalar}</span>
  else estado = <span className="estado">{p.instalada}</span>
  const aviso = error && <p className="bad small fila-extra">{error}</p>
  return { estado, aviso }
}

/** Claude Code: con qué cuenta trabaja y qué versión tiene. */
export function Agentes() {
  const t = useTextos('agentes')
  const c = useCuenta(true)
  const { agentes } = useAgentes(!!c.cuenta?.conectando)
  const llave = useLlave(c, 'claude')
  const version = useVersion('claude', true, agentes?.claude.instalado)
  const cuenta = c.cuenta
  return (
    <>
      <div className="item">
        <div className="fila">
          <Logo de="claude" />
          <div className="fila-nombre">
            <strong>Claude Code</strong>
            {!cuenta ? (
              <span>{c.error ? t.claude.sinVer : t.claude.mirando}</span>
            ) : cuenta.conectada ? (
              <Picker
                className="sub"
                label={[cuenta.quien, conMayuscula(cuenta.plan)].filter(Boolean).join(' · ')}
                value=""
                disabled={c.ocupado}
                groups={[
                  ...(llave.activa
                    ? []
                    : [
                        {
                          label: t.cuenta,
                          options: [
                            { value: 'uso', label: t.verUso },
                            { value: 'cambiar', label: t.cambiarDeCuenta }
                          ]
                        }
                      ]),
                  ...llave.menu
                ]}
                onChange={(que) =>
                  llave.elegir(que) ||
                  (que === 'uso'
                    ? window.open('https://claude.ai/settings/usage', '_blank', 'noreferrer')
                    : c.conectar())
                }
              />
            ) : cuenta.conectando ? (
              <span className="falta">{t.esperandoNavegador}</span>
            ) : (
              <span className="falta">{t.claude.sinCuenta}</span>
            )}
          </div>
          {agentes?.claude.instalando ? <Bajando a={agentes.claude} /> : version.estado}
          {cuenta && !cuenta.conectada && !cuenta.conectando && (
            <button className="primary" disabled={c.ocupado} onClick={c.conectar}>
              {c.ocupado ? t.abriendoNavegador : t.conectarCon('Claude')}
            </button>
          )}
        </div>
        {cuenta && llave.selector}
        {llave.formulario}
        <Autorizando c={c} />
        {/* Con una llave de API no hay plan ni límites: se paga por uso. */}
        {cuenta?.conectada && cuenta.plan && <Limites proveedor="claude" />}
        {c.error && <p className="bad small fila-extra">{c.error}</p>}
        {version.aviso}
      </div>
    </>
  )
}

/**
 * Cuánto va de los límites del plan de Claude o de ChatGPT, debajo de la cuenta: una barra por ventana, verde con holgura,
 * menta si se acerca y roja casi al tope, con cuándo vuelve a cero. Preguntarlo abre Claude Code (o Codex): solo aquí, y
 * el servidor lo guarda un minuto.
 */
function Limites({ proveedor }: { proveedor: Proveedor }) {
  const t = useTextos('agentes').limites
  const idioma = useIdioma()
  const [limites, setLimites] = useState<LimitesClaude | null>(null)
  const [fallo, setFallo] = useState(false)
  useEffect(() => void api<LimitesClaude>(`/api/${proveedor}/limites`).then(setLimites, () => setFallo(true)), [idioma])
  if (fallo) return <p className="muted small fila-extra">{t.sinVer}</p>
  if (!limites) return <p className="muted small fila-extra">{t.mirando}</p>
  if (!limites.ventanas.length) return null
  return (
    <div className="fila-extra limites">
      {limites.ventanas.map((v) => (
        <div key={v.nombre} className="limite">
          <div className="limite-nombre">
            <span>{v.nombre}</span>
            <span>{t.porcentaje(Math.round(v.uso))}</span>
          </div>
          <div
            className={`limite-barra${v.uso >= 90 ? ' lleno' : v.uso >= 70 ? ' alto' : ''}`}
            role="meter"
            aria-label={v.nombre}
            aria-valuenow={Math.round(v.uso)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${Math.min(v.uso, 100)}%` }} />
          </div>
          {v.reinicia && (
            <span
              className="muted"
              title={new Date(v.reinicia).toLocaleString(idioma, { dateStyle: 'full', timeStyle: 'short' })}
            >
              {cuandoReinicia(t, new Date(v.reinicia))}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

/** Cuándo vuelve a cero un límite, dicho en llano: «hoy a las 21:09», «mañana a la 1:30», «el miércoles 14», «el jueves 4 de diciembre». */
function cuandoReinicia(t: ReturnType<typeof useTextos<'agentes'>>['limites'], d: Date) {
  const ahora = new Date()
  const manana = new Date()
  manana.setDate(manana.getDate() + 1)
  if (d.toDateString() === ahora.toDateString()) return t.hoy(d)
  if (d.toDateString() === manana.toDateString()) return t.manana(d)
  return d.getMonth() === ahora.getMonth() && d.getFullYear() === ahora.getFullYear() ? t.dia(d) : t.diaYMes(d)
}
