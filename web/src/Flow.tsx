import { useEffect, useRef, useState } from 'react'
import {
  COSTO_VIDEO,
  esVids,
  FALLO_LECTURA,
  IMAGEN_CHATGPT,
  IMAGEN_GEMINI,
  MODELOS_IMAGEN,
  OPCIONES_CLIPS,
  PERMISO_CREDITOS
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
import { IDIOMA } from '../../shared/idioma'

/**
 * Google Flow en la interfaz (`server/flow/`). En Opciones: usa la cuenta de la voz y las que agregues, y la primera vez
 * con cada una hay que abrir Flow y aceptar su aviso, que es de cada quien. «Ayudar a mejorar Flow» sale apagado: cada quien decide si Google usa lo que
 * genera. Quien manda referencias confirma que tiene sus derechos (`AvisoDerechos`). En el compositor de un video, el menú
 * «Imágenes»: con ChatGPT o con un modelo de Flow (`lineaImagenes`, `shared/flow.ts`).
 */

const POLITICA = 'https://policies.google.com/terms/generative-ai/use-policy'

/** Lo que el usuario confirma, en sus palabras: es lo mismo que Flow pide aceptar al subir una imagen. */
function AvisoDerechos({ onHecho, onCerrar }: { onHecho(e: EstadoFlow): void; onCerrar(): void }) {
  return (
    <Confirm
      title="Derechos de tus imágenes"
      action="Confirmo"
      onConfirm={() => api<EstadoFlow>('/api/flow/ajustes', { derechos: true }).then(onHecho)}
      onClose={onCerrar}
    >
      Para que el personaje y el estilo salgan iguales, Hermit sube a Google Flow tus imágenes de referencia, y al
      subirlas acepta en tu nombre lo que Flow pide. Confirma que:
      <ul>
        <li>Tienes los derechos necesarios de las imágenes que mandas, incluido el contenido de menores.</li>
        <li>No generas contenido que infrinja los derechos de otras personas, ni que engañe, hostigue o dañe.</li>
        <li>
          Cumples la{' '}
          <a href={POLITICA} target="_blank" rel="noreferrer">
            Política de Uso Prohibido de Google
          </a>
          .
        </li>
      </ul>
    </Confirm>
  )
}

/** Un video que gasta créditos espera aquí a que el usuario lo autorice; sin eso, no se genera nada. */
export function AvisoFlow() {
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
      titulo: 'Google Flow pide permiso',
      cuerpo: `Un video quiere generar un clip de 8 s con ${p.modelo}. Espera tu autorización.`,
      ids: []
    })
  }, [p?.id])
  if (!p) return null
  const costo = COSTO_VIDEO[p.modelo]
  return (
    <Confirm
      title="Google Flow pide permiso"
      action={todos && p.hilo ? 'Permitir los clips' : 'Generar el clip'}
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
      Un video quiere generar un clip de 8 s con <b>{p.modelo}</b>. Cuesta {costo ? `${costo} créditos` : 'créditos'} y
      se descuentan de tus cuentas de Google Flow. No se genera nada hasta que lo autorices.
      {p.hilo && (
        <label className="con-interruptor">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          Permitir los clips de este video por 30 min (hasta {PERMISO_CREDITOS} créditos)
        </label>
      )}
    </Confirm>
  )
}

/** El estado de Flow que comparten el compositor y Opciones. Mientras entras con otra cuenta o genera, se va leyendo. */
export function useFlow() {
  const [estado, setEstado] = useState<EstadoFlow>()
  const [error, setError] = useState<string>()
  const recibir = (p: Promise<EstadoFlow>) =>
    p.then(
      (n) => (setEstado(n), setError(undefined)),
      (x: Error) => setError(x.message)
    )
  useEffect(() => void recibir(api('/api/flow')), [])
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
    window.addEventListener('hermit-etapas', onFocus)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('hermit-etapas', onFocus)
    }
  }, [cada])
  return { estado, error, recibir, poner: setEstado }
}

export type UsoFlow = ReturnType<typeof useFlow>

const POR_QUE: Record<NonNullable<CuentaEnFlow['descansa']>['motivo'], string> = {
  creditos: 'Sin créditos de video',
  frenada: 'Flow la frenó',
  sesion: 'Sin sesión',
  navegador: 'Fallo del navegador',
  limite: 'Límite de imágenes'
}
const hora = (ms: number) => new Date(ms).toLocaleTimeString(IDIOMA, { hour: '2-digit', minute: '2-digit' })
const dia = (ms: number) => new Date(ms).toLocaleDateString(IDIOMA, { day: 'numeric', month: 'short' })

/** Las imágenes de un gasto, con su motor: «5 imágenes (2 Gemini)»; vacío si no hubo. */
const imagenes = (g: GastoFlow) => {
  const n = (g.imagenes ?? 0) + (g.gemini ?? 0)
  return n ? `${n} ${n === 1 ? 'imagen' : 'imágenes'}${g.gemini ? ` (${g.gemini} Gemini)` : ''}` : ''
}

const videos = (g: GastoFlow) =>
  `${g.videos} ${g.videos === 1 ? 'video' : 'videos'} (${g.creditos} créditos)${imagenes(g) ? ` · ${imagenes(g)}` : ''}`

/**
 * Lo que le queda a una cuenta ahora (`queda`, lo vigente del servidor). Si su número ya venció (`piso`), Flow ya la
 * repuso y, como no acumula, no puede quedar por debajo de lo más que se le vio: se dice ese mínimo, sin inventar,
 * hasta que llegue su relectura y pase a ser el número exacto.
 */
function cuantoLeQueda(c: CuentaEnFlow): string {
  const q = c.queda
  if (!q) {
    const f = c.errorLeer
    return f
      ? `sin leer · ${FALLO_LECTURA[f.motivo]}${f.proximo > Date.now() ? ` · reintenta ${hora(f.proximo)}` : ''}`
      : 'créditos sin leer'
  }
  if (q.piso) return `mínimo ${q.creditos} créditos`
  const renueva = c.saldo?.renueva
  // Una cuenta de pago: los 50 de cada día y los de su plan van en un solo número, y Flow solo dice cuándo vuelven los del plan.
  const delMes =
    c.saldo?.delMes && c.saldo.delMes > Date.now() ? ` · los del mes se renuevan el ${dia(c.saldo.delMes)}` : ''
  return `${q.creditos} créditos${renueva && renueva > Date.now() ? ` · se renuevan a las ${hora(renueva)}` : delMes}`
}

/** Cómo está una cuenta, y la clase de su punto (`.estado`). */
function comoEsta(c: CuentaEnFlow): [string, string] {
  const hoy =
    c.hoy.videos || c.hoy.imagenes || c.hoy.gemini
      ? ` · hoy ${[c.hoy.videos ? `${c.hoy.videos} ${c.hoy.videos === 1 ? 'video' : 'videos'}` : '', imagenes(c.hoy)].filter(Boolean).join(' y ')}`
      : ''
  // Su cupo de Google Vids va aparte: sin él, la cuenta sigue en Flow.
  const vids = c.descansaVids
    ? ` · Google Vids ${c.descansaVids.motivo === 'creditos' ? `sin cupo hasta el ${dia(c.descansaVids.hasta)}` : `la frenó hasta las ${hora(c.descansaVids.hasta)}`}`
    : ''
  const extra = ` · ${cuantoLeQueda(c)}${hoy}${vids}`
  if (c.generando) return [`Generando${extra}`, 'moviendo']
  if (c.descansa)
    return [`${POR_QUE[c.descansa.motivo]} · vuelve a probar a las ${hora(c.descansa.hasta)}${hoy}`, 'falta']
  return [`${c.deLaVoz ? 'Lista · la de la voz' : 'Lista'}${extra}`, '']
}

/** Si hay una cuenta de ChatGPT conectada, de donde sale `codex exec`. La lectura es la compartida de `cuentas.ts`. */
export function useChatGPT(): boolean {
  // Con lo último sabido mientras llega (`recordado.ts`): si no, «Imágenes» cambiaba de texto al abrir el inicio.
  return useRecordado(
    'chatgpt',
    false,
    () =>
      leerCuenta('codex').then(
        (c) => !!c?.conectada,
        () => false
      ),
    []
  )
}

/** La opción del menú que conecta la cuenta de Google, que no es ningún modelo. */
const CONECTAR = ' conectar'

/** El menú «Imágenes» del compositor de un video. `valor`: lo que se usará (`imagenPosible`); vacío, no hay con qué. */
export function SelectorImagenes({
  valor,
  hayChatGPT,
  voz,
  flow,
  onCambio
}: {
  valor: string
  hayChatGPT: boolean
  voz: UsoVoz
  flow: UsoFlow
  onCambio(imagen: string): void
}) {
  // Con un modelo de Flow elegido o puesto solo, sin confirmar los derechos, las referencias no se pueden mandar.
  const [pidiendo, setPidiendo] = useState<string | null>(null)
  const cuenta = voz.estado?.cuenta || flow.estado?.cuentas.length
  const falta = !!valor && valor !== IMAGEN_CHATGPT && flow.estado?.derechos === false
  const nombre = valor === IMAGEN_GEMINI ? 'Gemini' : valor
  const label = voz.estado?.conectando
    ? `Imágenes: entra con Google en ${voz.estado.navegador}…`
    : valor === IMAGEN_CHATGPT
      ? 'Imágenes: ChatGPT'
      : valor
        ? `Imágenes: ${nombre}`
        : 'Imágenes: sin generar'
  return (
    <>
      <Picker
        flotante
        label={label}
        value={valor}
        menuWidth={300}
        disabled={!voz.estado || voz.estado.conectando}
        groups={[
          ...(hayChatGPT ? [{ label: 'ChatGPT', options: [{ value: IMAGEN_CHATGPT, label: 'ChatGPT' }] }] : []),
          ...(cuenta
            ? [{ label: 'Google Gemini · gratis', options: [{ value: IMAGEN_GEMINI, label: 'Gemini' }] }]
            : []),
          {
            label: 'Google Flow · gratis',
            options: cuenta
              ? MODELOS_IMAGEN.map((m) => ({ value: m, label: m }))
              : [{ value: CONECTAR, label: 'Conectar tu cuenta de Google (Flow y Gemini)…' }]
          }
        ]}
        onChange={(v) => {
          if (v === CONECTAR) voz.conectar()
          else if (v !== IMAGEN_CHATGPT && flow.estado?.derechos === false) setPidiendo(v)
          else onCambio(v)
        }}
      />
      {falta && (
        <button
          className="picker-trigger"
          title="Para mandar referencias a Google Flow"
          onClick={() => setPidiendo(valor)}
        >
          Confirmar derechos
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
  const opcion = OPCIONES_CLIPS[valor]
  return (
    <Picker
      flotante
      label={
        opcion
          ? `Clips: ${opcion.modelo}${opcion.resolucion ? ` · ${opcion.resolucion}` : ''}`
          : 'Clips: los del estilo'
      }
      value={opcion ? valor : ''}
      menuWidth={320}
      groups={[
        { label: 'Lo que diga el estilo', options: [{ value: '', label: 'Los del estilo' }] },
        {
          label: 'Google Flow · por clip de 8 s',
          options: Object.entries(OPCIONES_CLIPS)
            .filter(([, o]) => !esVids(o.modelo))
            .map(([clave, o]) => ({
              value: clave,
              label: `${o.modelo}${o.resolucion ? ` · ${o.resolucion}` : ''} · ${o.creditos} créditos`
            }))
        },
        {
          label: 'Google Vids · su propio cupo, sin créditos',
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
          toast.success(`Cuenta ${nueva.correo} conectada con éxito a Google Flow`)
        } else if (e.cuentas.length > viejos.length) {
          toast.success('Cuenta de Google conectada con éxito a Google Flow')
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
          <span>
            {n
              ? `Veo y Nano Banana con ${n === 1 ? 'una cuenta' : `${n} cuentas`} · ${e?.porLeer ? (e?.quedan ? `al menos ${e.quedan}` : 'créditos por leer') : `quedan ${e?.quedan ?? 0}`} créditos${e?.enFila ? ` · generando ${e.enFila}` : ''}`
              : 'Conecta arriba la cuenta de la voz o agrega aquí una cuenta de Google.'}
          </span>
        </div>
        {e?.agregando ? (
          <span className="estado moviendo">Entra con Google en la ventana de {e.navegador}…</span>
        ) : (
          e && (
            <button className={n ? 'boton' : 'primary'} onClick={agregar}>
              Agregar cuenta
            </button>
          )
        )}
      </div>
      {e?.agregando && (
        <p className="muted small fila-extra">
          Al llegar a Flow, acepta su aviso si te lo enseña y cierra la ventana: la cuenta queda en Hermit. Cada cuenta
          gratis da 50 créditos al día; cuando una se queda sin ellos, Hermit sigue con otra.
        </p>
      )}
      {n > 0 && e && (
        <div className="fila-extra">
          <div className="opcion-fila">
            <span className="muted small una-linea">
              Hoy: {videos(e.uso.hoy)} · este mes: {videos(e.uso.mes)}
            </span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {e.cuentas.some((c) => c.descansa) && (
                <button
                  className="link small"
                  title="Quita la pausa a todas las cuentas para que puedan generar de inmediato si tienen créditos."
                  onClick={() => void recibir(api('/api/flow/ajustes', { despertar: true }))}
                >
                  Quitar pausas
                </button>
              )}
              {e.leyendo ? (
                <span className="estado moviendo small">Leyendo créditos…</span>
              ) : (
                <button
                  className="link small"
                  title="Abre el Flow de cada cuenta, sin ventana, y lee cuánto le queda. No gasta."
                  onClick={() => leer(false)}
                >
                  Actualizar créditos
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
                      {esPrioritaria ? ' ★ Prioritaria' : ''}
                    </span>
                  }
                  value=""
                  groups={[
                    {
                      label: 'Cuenta',
                      options: [
                        { value: 'abrir', label: 'Abrir Flow' },
                        ...(c.descansa ? [{ value: 'despertar', label: 'Quitar pausa (Reanudar)' }] : []),
                        {
                          value: esPrioritaria ? 'quitarPrioridad' : 'prioritaria',
                          label: esPrioritaria ? 'Quitar prioridad' : 'Usar primero (Prioritaria)'
                        },
                        ...(c.deLaVoz
                          ? []
                          : [
                              { value: 'conectar', label: 'Volver a conectar' },
                              { value: 'quitar', label: 'Quitar de Hermit' }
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
                  title={[
                    texto,
                    c.descansa?.dicho,
                    c.errorLeer?.dicho,
                    c.saldo && `Leído a las ${hora(c.saldo.leido)}.`
                  ]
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
              {expandido ? `Plegar a los primeros ${TOPE_INICIAL}` : `Ver las otras ${n - TOPE_INICIAL} cuentas`}
            </button>
          )}
        </div>
      )}
      {e && (
        <div className="fila-extra">
          <label className="con-interruptor">
            Ayudar a mejorar Flow
            <button
              role="switch"
              aria-checked={e.aportar}
              className={`interruptor${e.aportar ? ' on' : ''}`}
              onClick={() => void recibir(api('/api/flow/ajustes', { aportar: !e.aportar }))}
            >
              <span />
            </button>
          </label>
          <p className="muted small">
            Encendido, Google usa lo que generes para mejorar sus productos y su IA, y sus revisores pueden verlo. Se
            aplica en tu siguiente pedido. La primera vez, abre Flow y acepta su aviso.
          </p>
          <label className="con-interruptor">
            Tengo los derechos de las imágenes que mando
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
          <p className="muted small">
            Sin esto, Flow solo recibe texto: no puede repetir tu personaje ni seguir el estilo de tu video.
          </p>
        </div>
      )}
      {pidiendo && <AvisoDerechos onHecho={poner} onCerrar={() => setPidiendo(false)} />}
      {quitando && (
        <Confirm
          title="Quitar la cuenta"
          action="Quitar"
          danger
          onConfirm={() =>
            api<EstadoFlow>('/api/flow/cuentas/quitar', { correo: quitando })
              .then((res) => {
                poner(res)
                toast.info(`Cuenta ${quitando} desconectada de Google Flow`)
              })
              .catch((err: Error) => toast.error(err.message))
          }
          onClose={() => setQuitando(undefined)}
        >
          Hermit deja de generar con {quitando} y borra su sesión. Lo que ya generó sigue en su Flow. Para volver a
          usarla, agrégala otra vez.
        </Confirm>
      )}
      {(error ?? e?.error) && !e?.agregando && <p className="bad small fila-extra">{error ?? e?.error}</p>}
    </div>
  )
}
