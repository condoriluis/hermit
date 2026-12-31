import { useEffect, useRef, useState } from 'react'
import {
  COSTO_VIDEO,
  esVids,
  FALLO_LECTURA,
  IMAGEN_CHATGPT,
  IMAGEN_GEMINI,
  MODELOS_IMAGEN,
  OPCIONES_CLIPS,
  PERMISO_CREDITOS,
  precioClip
} from '../../shared/flow'
import type { CuentaEnFlow, EstadoFlow, GastoFlow } from '../../shared/types'
import { api } from './api'
import { leerCuenta } from './cuentas'
import { encendido, notificar, sonar } from './avisos'
import { Picker } from './Composer'
import { useRecordado } from './recordado'
import { Confirm } from './Confirm'
import { Logo } from './Logos'
import { toast } from './Toast'
import type { UsoVoz } from './Voz'
import { escuchar } from './senales'
import { idioma } from '../../shared/idioma'
import { rico, useIdioma, useTextos } from './idioma'
import { textos } from './textos'

/**
 * Google Flow en la interfaz (`server/flow/`). En Opciones: usa la cuenta de la voz y las que agregues, y la primera vez
 * con cada una hay que abrir Flow y aceptar su aviso, que es de cada quien. «Ayudar a mejorar Flow» sale apagado: cada quien decide si Google usa lo que
 * genera. Quien manda referencias confirma que tiene sus derechos (`AvisoDerechos`). En el compositor de un video, el menú
 * «Imágenes»: con ChatGPT o con un modelo de Flow (`lineaImagenes`, `shared/flow.ts`).
 */

const POLITICA = 'https://policies.google.com/terms/generative-ai/use-policy'

/** Lo que el usuario confirma, en sus palabras: es lo mismo que Flow pide aceptar al subir una imagen. */
function AvisoDerechos({ onHecho, onCerrar }: { onHecho(e: EstadoFlow): void; onCerrar(): void }) {
  const t = useTextos('flow')
  return (
    <Confirm
      title={t.derechosTitulo}
      action={t.derechosConfirmo}
      onConfirm={() => api<EstadoFlow>('/api/flow/ajustes', { derechos: true }).then(onHecho)}
      onClose={onCerrar}
    >
      {t.derechosAyuda}
      <ul>
        <li>{t.derechosTienes}</li>
        <li>{t.derechosNoDanas}</li>
        <li>
          {rico(t.derechosPolitica, {
            enlace: (x) => (
              <a href={POLITICA} target="_blank" rel="noreferrer">
                {x}
              </a>
            )
          })}
        </li>
      </ul>
    </Confirm>
  )
}

/** Un video que gasta créditos espera aquí a que el usuario lo autorice; sin eso, no se genera nada. */
export function AvisoFlow() {
  const t = useTextos('flow')
  const { estado, recibir } = useFlow()
  const [todos, setTodos] = useState(false)
  const aprobado = useRef(false)
  const p = estado?.pendientes?.[0]
  useEffect(() => {
    setTodos(false)
    // Con la ventana al frente ya ves el diálogo; mirando otra cosa, avisa como un hilo que te espera (avisos.ts).
    if (!p || document.hasFocus()) return
    if (encendido('sonido')) sonar()
    void notificar({
      titulo: t.permisoTitulo,
      cuerpo: t.permisoAviso(p.modelo),
      ids: []
    })
  }, [p?.id])
  if (!p) return null
  return (
    <Confirm
      title={t.permisoTitulo}
      action={todos && p.hilo ? t.permitirClips : t.generarClip}
      onConfirm={async () => {
        aprobado.current = true
        try {
          const e = await api<EstadoFlow>(`/api/flow/permisos/${p.id}`, { permitir: true, todos: todos && !!p.hilo })
          recibir(Promise.resolve(e))
        } catch (e) {
          aprobado.current = false
          throw e
        }
      }}
      onClose={() => {
        if (!aprobado.current)
          void api<EstadoFlow>(`/api/flow/permisos/${p.id}`, { permitir: false }).then(
            (e) => recibir(Promise.resolve(e)),
            () => {}
          )
        aprobado.current = false
      }}
    >
      {rico(t.permisoTexto(COSTO_VIDEO[p.modelo] ?? 0), { modelo: () => <b>{p.modelo}</b> })}
      {p.hilo && (
        <label className="con-interruptor">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          {t.permisoTodos(PERMISO_CREDITOS)}
        </label>
      )}
    </Confirm>
  )
}

/** El estado de Flow que comparten el compositor y Opciones. Mientras entras con otra cuenta o genera, se va leyendo. */
export function useFlow() {
  const [estado, setEstado] = useState<EstadoFlow>()
  const [error, setError] = useState<string>()
  // Lo que dijo Flow de cada cuenta lo escribe el servidor: con otro idioma se pide otra vez.
  const idiomaAhora = useIdioma()
  const recibir = (p: Promise<EstadoFlow>) =>
    p.then(
      (n) => (setEstado(n), setError(undefined)),
      (x: Error) => setError(x.message)
    )
  useEffect(() => void recibir(api('/api/flow')), [idiomaAhora])
  // Ocupado (algo genera o espera) se mira seguido; en vacío, cada medio minuto — y nada con la ventana escondida.
  const cada = estado?.pendientes?.length
    ? 2000
    : estado?.agregando
      ? 2000
      : estado?.leyendo
        ? 3000
        : estado?.enFila
          ? 5000
          : 30_000
  useEffect(() => {
    const leer = () => {
      if (!document.hidden) void recibir(api('/api/flow'))
    }
    const t = setInterval(leer, cada)
    const onFocus = () => void recibir(api('/api/flow'))
    window.addEventListener('focus', onFocus)
    const dejar = escuchar('etapas', onFocus)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', onFocus)
      dejar()
    }
  }, [cada])
  return { estado, error, recibir, poner: setEstado }
}

export type UsoFlow = ReturnType<typeof useFlow>

const hora = (ms: number) => {
  const i = idioma()
  return new Date(ms).toLocaleTimeString(i, { hour: i === 'en' ? 'numeric' : '2-digit', minute: '2-digit' })
}
const dia = (ms: number) => new Date(ms).toLocaleDateString(idioma(), { day: 'numeric', month: 'short' })

/** Las imágenes de un gasto, con su motor: «5 imágenes (2 Gemini)»; vacío si no hubo. */
const imagenes = (g: GastoFlow) => {
  const n = (g.imagenes ?? 0) + (g.gemini ?? 0)
  return n ? textos('flow').imagenes(n, g.gemini ?? 0) : ''
}

const videos = (g: GastoFlow) => {
  const t = textos('flow')
  return t.gasto(t.videos(g.videos), g.creditos, imagenes(g))
}

/**
 * Lo que le queda a una cuenta ahora (`queda`, lo vigente del servidor). Si su número ya venció (`piso`), Flow ya la
 * repuso y, como no acumula, no puede quedar por debajo de lo más que se le vio: se dice ese mínimo, sin inventar,
 * hasta que llegue su relectura y pase a ser el número exacto.
 */
function cuantoLeQueda(c: CuentaEnFlow): string[] {
  const t = textos('flow')
  const q = c.queda
  if (!q) {
    const f = c.errorLeer
    if (!f) return [t.sinLeer]
    return [t.noSeLeyo(FALLO_LECTURA[f.motivo]), ...(f.proximo > Date.now() ? [t.reintenta(hora(f.proximo))] : [])]
  }
  if (q.piso) return [t.minimo(q.creditos)]
  const { renueva = 0, delMes = 0 } = c.saldo ?? {}
  // Una cuenta de pago: los 50 de cada día y los de su plan van en un solo número, y Flow solo dice cuándo vuelven los del plan.
  const vuelven =
    renueva > Date.now() ? [t.seRenuevan(hora(renueva))] : delMes > Date.now() ? [t.losDelMes(dia(delMes))] : []
  return [t.creditos(q.creditos), ...vuelven]
}

/** Cómo está una cuenta, y la clase de su punto (`.estado`). */
function comoEsta(c: CuentaEnFlow): [string, string] {
  const t = textos('flow')
  const hechos = [c.hoy.videos ? t.videos(c.hoy.videos) : '', imagenes(c.hoy)].filter(Boolean)
  const hoy = hechos.length ? [t.hoyDeCuenta(hechos)] : []
  if (c.descansa && !c.generando)
    return [[t.porQue[c.descansa.motivo], t.vuelveAProbar(hora(c.descansa.hasta)), ...hoy].join(' · '), 'falta']
  // Su cupo de Google Vids va aparte: sin él, la cuenta sigue en Flow.
  const v = c.descansaVids
  const vids = v ? [v.motivo === 'creditos' ? t.vidsSinCupo(dia(v.hasta)) : t.vidsFrenada(hora(v.hasta))] : []
  const como = c.generando ? t.generando : c.deLaVoz ? t.listaDeLaVoz : t.lista
  return [[como, ...cuantoLeQueda(c), ...hoy, ...vids].join(' · '), c.generando ? 'moviendo' : '']
}

/**
 * Si hay una cuenta de ChatGPT conectada, de donde sale `codex exec`. La lectura es la compartida de `cuentas.ts`. `hay`:
 * con lo último sabido mientras llega (`recordado.ts`); si no, «Imágenes» cambiaba de texto al abrir el inicio. `sabido`:
 * lo que contestó, sin nada mientras no conteste y `null` si falló.
 */
export function useChatGPT(): { hay: boolean; sabido?: boolean | null } {
  const [sabido, setSabido] = useState<boolean | null>()
  const hay = useRecordado(
    'chatgpt',
    false,
    () =>
      leerCuenta('codex').then(
        (c) => {
          setSabido(!!c?.conectada)
          return !!c?.conectada
        },
        () => {
          setSabido(null)
          return false
        }
      ),
    []
  )
  return { hay, sabido }
}

/** La opción del menú que conecta la cuenta de Google, que no es ningún modelo. */
const CONECTAR = ' conectar'

/**
 * El menú «Imágenes» del compositor de un video. `valor`: lo elegido o, sin elegir, lo que se usará (`imagenPosible`); vacío,
 * no hay con qué. `sinElegir`: el nombre de la opción de no elegir ninguno, si se ofrece.
 */
export function SelectorImagenes({
  valor,
  hayChatGPT,
  voz,
  flow,
  sinElegir,
  onCambio
}: {
  valor: string
  hayChatGPT: boolean
  voz: UsoVoz
  flow: UsoFlow
  sinElegir?: string
  onCambio(imagen: string): void
}) {
  const t = useTextos('flow')
  // Con un modelo de Flow elegido o puesto solo, sin confirmar los derechos, las referencias no se pueden mandar.
  const [pidiendo, setPidiendo] = useState<string | null>(null)
  const cuenta = voz.estado?.cuenta || flow.estado?.cuentas.length
  const falta = !!cuenta && !!valor && valor !== IMAGEN_CHATGPT && flow.estado?.derechos === false
  const nombre = valor === IMAGEN_GEMINI ? 'Gemini' : valor
  const label = voz.estado?.conectando
    ? t.imagenesEntrando(voz.estado.navegador)
    : valor === IMAGEN_CHATGPT
      ? t.imagenesCon('ChatGPT')
      : valor
        ? t.imagenesCon(nombre)
        : t.imagenesSin
  return (
    <>
      <Picker
        flotante
        label={label}
        value={valor}
        menuWidth={300}
        disabled={(!voz.estado && !voz.error) || voz.estado?.conectando}
        groups={[
          ...(sinElegir ? [{ label: sinElegir, options: [{ value: '', label: sinElegir }] }] : []),
          ...(hayChatGPT ? [{ label: 'ChatGPT', options: [{ value: IMAGEN_CHATGPT, label: 'ChatGPT' }] }] : []),
          ...(cuenta ? [{ label: t.geminiGratis, options: [{ value: IMAGEN_GEMINI, label: 'Gemini' }] }] : []),
          {
            label: t.flowGratis,
            options: cuenta
              ? MODELOS_IMAGEN.map((m) => ({ value: m, label: m }))
              : [{ value: CONECTAR, label: t.conectarGoogle }]
          }
        ]}
        onChange={(v) => {
          if (v === CONECTAR) voz.conectar()
          else if (v && v !== IMAGEN_CHATGPT && flow.estado?.derechos === false) setPidiendo(v)
          else onCambio(v)
        }}
      />
      {falta && (
        <button className="picker-trigger" title={t.confirmarDerechosAyuda} onClick={() => setPidiendo(valor)}>
          {t.confirmarDerechos}
        </button>
      )}
      {pidiendo !== null && (
        <AvisoDerechos
          onHecho={(e) => {
            flow.poner(e)
            onCambio(pidiendo)
          }}
          onCerrar={() => setPidiendo(null)}
        />
      )}
    </>
  )
}

/**
 * El menú «Clips» del compositor de un video: con qué modelo de Flow se generan sus clips, y en qué resolución si es Omni.
 * Sin elegir, manda el estilo (`skills/video-base/FLOW.md`). El costo es el de un clip de 8 s.
 */
export function SelectorClips({ valor, onCambio }: { valor: string; onCambio(clips: string): void }) {
  const t = useTextos('flow')
  const opcion = OPCIONES_CLIPS[valor]
  return (
    <Picker
      flotante
      label={
        opcion
          ? t.clipsCon(`${opcion.modelo}${opcion.resolucion ? ` · ${opcion.resolucion}` : ''}`)
          : valor
            ? t.clipsCon(valor)
            : t.clipsDelEstilo
      }
      value={valor}
      menuWidth={320}
      groups={[
        { label: t.loDelEstilo, options: [{ value: '', label: t.losDelEstilo }] },
        {
          label: t.porClip,
          options: Object.entries(OPCIONES_CLIPS)
            .filter(([, o]) => !esVids(o.modelo))
            .map(([clave, o]) => ({
              value: clave,
              label: `${o.modelo}${o.resolucion ? ` · ${o.resolucion}` : ''} · ${precioClip(o)}`
            }))
        },
        {
          label: t.cupoPropio,
          options: Object.entries(OPCIONES_CLIPS)
            .filter(([, o]) => esVids(o.modelo))
            .map(([clave]) => ({ value: clave, label: clave }))
        }
      ]}
      onChange={(v) => onCambio(v)}
    />
  )
}

/**
 * Opciones → Google Flow: las cuentas de Google con que genera (la de la voz y las que agregues, para tener más créditos),
 * cada una con cómo está, lo que le queda y su menú; lo gastado en videos hoy y este mes, y los dos ajustes. Al abrirse
 * lee lo que les queda a las que nunca se leyeron; a todas, con «Actualizar créditos» (abre su Flow sin ventana).
 */
const TOPE_INICIAL = 10

export function FlowOpciones({ voz }: { voz: UsoVoz }) {
  const t = useTextos('flow')
  const { estado: e, error, recibir, poner } = useFlow()
  const [pidiendo, setPidiendo] = useState(false)
  const [quitando, setQuitando] = useState<string>()
  const [expandido, setExpandido] = useState(false)
  const n = e?.cuentas.length ?? 0
  // La de la voz se conecta y se quita en Voz: al cambiar, la lista de Flow se vuelve a leer.
  const deLaVoz = voz.estado?.cuenta
  useEffect(() => {
    if (e) void recibir(api('/api/flow'))
  }, [deLaVoz]) // eslint-disable-line react-hooks/exhaustive-deps
  const agregar = () => void recibir(api('/api/flow/cuentas/agregar', {}))
  const leer = (faltan: boolean) => void recibir(api('/api/flow/saldos', { faltan }))

  const prevAgregando = useRef(false)
  const prevCuentas = useRef<string[]>([])

  useEffect(() => {
    if (!e) return
    const estabaAgregando = prevAgregando.current
    const agregandoAhora = !!e.agregando

    if (estabaAgregando && !agregandoAhora) {
      if (e.error) {
        toast.error(e.error)
      } else {
        const viejos = prevCuentas.current
        const nueva = e.cuentas.find((c) => !viejos.includes(c.correo))
        if (nueva) {
          toast.success(textos('flow').conectada(nueva.correo))
        } else if (e.cuentas.length > viejos.length) {
          toast.success(textos('flow').conectadaSinCorreo)
        }
      }
    }

    prevAgregando.current = agregandoAhora
    prevCuentas.current = e.cuentas.map((c) => c.correo)
  }, [e])

  // Al abrirse se leen las que nunca se leyeron y las que ya se reiniciaron (su número venció): las que se agreguen
  // después se leen solas en el servidor.
  const cargado = !!e
  useEffect(() => {
    if (e?.cuentas.some((c) => !c.queda || c.queda.piso)) leer(true)
  }, [cargado])
  return (
    <div className="item">
      <div className="fila">
        <Logo de="gemini" />
        <div className="fila-nombre">
          <strong>Google Flow</strong>
          <span>{n ? t.resumen(n, e?.quedan ?? 0, !!e?.porLeer, e?.enFila ?? 0) : t.sinCuentas}</span>
        </div>
        {e?.agregando ? (
          <span className="estado moviendo">{t.entrando(e.navegador)}</span>
        ) : (
          e && (
            <button className={n ? 'boton' : 'primary'} onClick={agregar}>
              {t.agregarCuenta}
            </button>
          )
        )}
      </div>
      {e?.agregando && <p className="muted small fila-extra">{t.agregandoAyuda}</p>}
      {n > 0 && e && (
        <div className="fila-extra">
          <div className="opcion-fila">
            <span className="muted small una-linea">{t.uso(videos(e.uso.hoy), videos(e.uso.mes))}</span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {e.cuentas.some((c) => c.descansa) && (
                <button
                  className="link small"
                  title={t.quitarPausasAyuda}
                  onClick={() => void recibir(api('/api/flow/ajustes', { despertar: true }))}
                >
                  {t.quitarPausas}
                </button>
              )}
              {e.leyendo ? (
                <span className="estado moviendo small">{t.leyendoCreditos}</span>
              ) : (
                <button className="link small" title={t.actualizarCreditosAyuda} onClick={() => leer(false)}>
                  {t.actualizarCreditos}
                </button>
              )}
            </div>
          </div>
          {(expandido || n <= TOPE_INICIAL ? e.cuentas : e.cuentas.slice(0, TOPE_INICIAL)).map((c) => {
            const [texto, clase] = comoEsta(c)
            const esPrioritaria = e.prioritaria === c.correo
            return (
              <div className="opcion-fila" key={c.correo}>
                <Picker
                  className="acciones"
                  label={
                    <span className={`estado ${clase}`}>
                      {c.correo}
                      {esPrioritaria ? ` ${t.prioritaria}` : ''}
                    </span>
                  }
                  value=""
                  groups={[
                    {
                      label: t.cuenta,
                      options: [
                        { value: 'abrir', label: t.abrirFlow },
                        ...(c.descansa ? [{ value: 'despertar', label: t.quitarPausa }] : []),
                        {
                          value: esPrioritaria ? 'quitarPrioridad' : 'prioritaria',
                          label: esPrioritaria ? t.quitarPrioridad : t.usarPrimero
                        },
                        ...(c.deLaVoz
                          ? []
                          : [
                              { value: 'conectar', label: t.volverAConectar },
                              { value: 'quitar', label: t.quitarDeHermit }
                            ])
                      ]
                    }
                  ]}
                  onChange={(q) =>
                    q === 'quitar'
                      ? setQuitando(c.correo)
                      : q === 'conectar'
                        ? agregar()
                        : q === 'despertar'
                          ? void recibir(api('/api/flow/ajustes', { despertar: c.correo }))
                          : q === 'prioritaria'
                            ? void recibir(api('/api/flow/ajustes', { prioritaria: c.correo }))
                            : q === 'quitarPrioridad'
                              ? void recibir(api('/api/flow/ajustes', { prioritaria: '' }))
                              : void recibir(api('/api/flow/abrir', { correo: c.correo }))
                  }
                />
                <span
                  className="muted small una-linea"
                  title={[texto, c.descansa?.dicho, c.errorLeer?.dicho, c.saldo && t.leido(hora(c.saldo.leido))]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {texto}
                </span>
              </div>
            )
          })}
          {n > TOPE_INICIAL && (
            <button
              type="button"
              className={`resumen${expandido ? ' on' : ''}`}
              onClick={() => setExpandido(!expandido)}
            >
              {expandido ? t.plegar(TOPE_INICIAL) : t.verOtras(n - TOPE_INICIAL)}
            </button>
          )}
        </div>
      )}
      {e && (
        <div className="fila-extra">
          <label className="con-interruptor">
            {t.aportar}
            <button
              role="switch"
              aria-checked={e.aportar}
              className={`interruptor${e.aportar ? ' on' : ''}`}
              onClick={() => void recibir(api('/api/flow/ajustes', { aportar: !e.aportar }))}
            >
              <span />
            </button>
          </label>
          <p className="muted small">{t.aportarAyuda}</p>
          <label className="con-interruptor">
            {t.tengoDerechos}
            <button
              role="switch"
              aria-checked={e.derechos}
              className={`interruptor${e.derechos ? ' on' : ''}`}
              onClick={() =>
                e.derechos ? void recibir(api('/api/flow/ajustes', { derechos: false })) : setPidiendo(true)
              }
            >
              <span />
            </button>
          </label>
          <p className="muted small">{t.tengoDerechosAyuda}</p>
        </div>
      )}
      {pidiendo && <AvisoDerechos onHecho={poner} onCerrar={() => setPidiendo(false)} />}
      {quitando && (
        <Confirm
          title={t.quitarTitulo}
          action={textos('base').quitar}
          danger
          onConfirm={() =>
            api<EstadoFlow>('/api/flow/cuentas/quitar', { correo: quitando })
              .then((res) => {
                poner(res)
                toast.info(textos('flow').desconectada(quitando))
              })
              .catch((err: Error) => toast.error(err.message))
          }
          onClose={() => setQuitando(undefined)}
        >
          {t.quitarTexto(quitando)}
        </Confirm>
      )}
      {(error ?? e?.error) && !e?.agregando && <p className="bad small fila-extra">{error ?? e?.error}</p>}
    </div>
  )
}
