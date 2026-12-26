import { type ReactNode, useEffect, useRef, useState } from 'react'
import { fechaCorta } from '../../shared/formato'
import { NICHOS, veces } from '../../shared/ideas'
import type {
  Canal,
  Card,
  EstadoNichos,
  MedidaNicho,
  NichoMedido,
  RespuestasNicho,
  SessionMeta
} from '../../shared/types'
import { api } from './api'
import type { Choice } from './Composer'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { enlace, mil, miniatura, Portada, REDES } from './IdeasBase'
import { CuentasInvestigacion, Trabajo } from './IdeasInvestigacion'
import { Logo } from './Logos'
import { deLaForma, olvidar, recordado, recordar } from './recordado'
import { escuchar, type Senales } from './senales'

/**
 * «Buscar un nicho» (`server/ideas/nichos.ts`), para quien no sabe de qué hacer videos: cinco preguntas, los nichos que
 * propone el agente, lo que Hermit midió de cada uno y el botón que vuelve uno un canal. Las cifras son todas de lo
 * leído, con su muestra y su fecha.
 */

const VACIAS: RespuestasNicho = { gusta: '', camara: '', idioma: '', formato: '', tiempo: '' }
/** Lo contestado sin mandar: salir de la página a medias no lo pierde. */
const BORRADOR = 'nichos-respuestas'
function borrador(): RespuestasNicho | null {
  try {
    const b: unknown = JSON.parse(recordado(BORRADOR) ?? 'null')
    return deLaForma(b, VACIAS) ? b : null
  } catch {
    return null
  }
}

const IGUAL = { id: '', texto: 'Me da igual' } as const

function Pregunta<T extends string>(props: {
  titulo: string
  pista?: string
  valor: T
  opciones: readonly { id: T; texto: string }[]
  onCambio(id: T): void
}) {
  return (
    <div className="campo" role="radiogroup" aria-label={props.titulo}>
      <span>{props.titulo}</span>
      {props.pista && <span className="muted small">{props.pista}</span>}
      <div className="nicho-opciones">
        {props.opciones.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={props.valor === o.id}
            className={`ideas-canal ${props.valor === o.id ? 'on' : ''}`}
            onClick={() => props.onCambio(o.id)}
          >
            {o.texto}
          </button>
        ))}
      </div>
    </div>
  )
}

function Preguntas(props: {
  antes: RespuestasNicho | null
  puede: boolean
  onEnviar(r: RespuestasNicho): void
  onCancelar?: () => void
}) {
  const [r, setR] = useState<RespuestasNicho>(() => borrador() ?? props.antes ?? VACIAS)
  const poner = (x: Partial<RespuestasNicho>) => {
    const nuevo = { ...r, ...x }
    setR(nuevo)
    recordar(BORRADOR, JSON.stringify(nuevo))
  }
  return (
    <form
      className="ideas-bloque nicho-preguntas"
      onSubmit={(e) => {
        e.preventDefault()
        props.onEnviar(r)
      }}
    >
      <div className="ideas-bloque-head">
        <h2>Cinco preguntas rápidas</h2>
        <span className="muted small">Todas se pueden dejar en «Me da igual».</span>
      </div>
      <label className="campo">
        <span>¿Qué te gusta, o de qué sabes?</span>
        <span className="muted small">
          Con tus palabras: un tema, tu trabajo, algo que ves mucho. Vacío también vale.
        </span>
        <textarea
          rows={2}
          maxLength={2000}
          value={r.gusta}
          placeholder="Historia, cocina rápida, reparar cosas, trabajo en una farmacia…"
          onChange={(e) => poner({ gusta: e.target.value })}
        />
      </label>
      <Pregunta
        titulo="¿Quieres salir en el video o poner tu voz?"
        valor={r.camara}
        opciones={[
          { id: 'cara', texto: 'Salgo en cámara' },
          { id: 'voz', texto: 'Solo mi voz' },
          { id: 'nada', texto: 'Ninguna de las dos' },
          IGUAL
        ]}
        onCambio={(camara) => poner({ camara })}
      />
      <Pregunta
        titulo="¿En qué idioma serán los videos?"
        pista="Si te da igual, se buscan en español."
        valor={r.idioma}
        opciones={[{ id: 'es', texto: 'Español' }, { id: 'en', texto: 'Inglés' }, IGUAL]}
        onCambio={(idioma) => poner({ idioma })}
      />
      <Pregunta
        titulo="¿Videos cortos o largos?"
        pista="Si te da igual, se buscan cortos."
        valor={r.formato}
        opciones={[
          { id: 'vertical', texto: 'Cortos: TikTok, Reels y Shorts' },
          { id: 'largo', texto: 'Largos: YouTube' },
          IGUAL
        ]}
        onCambio={(formato) => poner({ formato })}
      />
      <Pregunta
        titulo="¿Cuánto tiempo tienes a la semana?"
        valor={r.tiempo}
        opciones={[
          { id: 'poco', texto: 'Una o dos horas' },
          { id: 'medio', texto: 'Un rato casi cada día' },
          { id: 'mucho', texto: 'Varias horas al día' },
          IGUAL
        ]}
        onCambio={(tiempo) => poner({ tiempo })}
      />
      <div className="nicho-pie">
        <button className="primary" type="submit" disabled={!props.puede}>
          Proponer nichos
        </button>
        {props.onCancelar && (
          <button className="ghost" type="button" onClick={props.onCancelar}>
            Cancelar
          </button>
        )}
        <span className="muted small">
          El agente propone de 6 a 10. Luego Hermit mide cada uno en las redes, y tú eliges.
        </span>
      </div>
    </form>
  )
}

const plural = (n: number, uno: string, varios: string) => `${mil(n)} ${n === 1 ? uno : varios}`

/** Lo medido de un nicho en una red: siempre las mismas filas, para compararlas de una tarjeta a otra. */
function Medida({ m }: { m: MedidaNicho }) {
  const fila = (nombre: string, valor: ReactNode, muestra: string) => (
    <div>
      <dt>{nombre}</dt>
      <dd>{valor}</dd>
      <dd className="nicho-muestra">{muestra}</dd>
    </div>
  )
  return (
    <dl className="nicho-cifras">
      {fila(
        'Vistas del video de en medio',
        m.resultados ? mil(m.mediana) : '—',
        `De ${plural(m.resultados, 'resultado', 'resultados')} de sus búsquedas`
      )}
      {fila(
        'Videos que superan a su cuenta',
        m.medidos ? mil(m.superan) : '—',
        `De ${plural(m.medidos, 'video medido', 'videos medidos')}`
      )}
      {fila(
        'De esos, son del último año',
        m.conFecha ? mil(m.recientes) : '—',
        m.conFecha ? `De ${m.conFecha} con la fecha leída` : 'Sin fechas leídas'
      )}
      {fila(
        'Cuentas que lo lograron',
        m.medidos ? mil(m.cuentasQueSuperan) : '—',
        `De ${plural(m.cuentas, 'cuenta medida', 'cuentas medidas')}${m.cuentasQueSuperan ? ` · chicas: ${m.chicas}` : ''}`
      )}
      {fila(
        'Vistas de lo que hay en español',
        m.espanol ? mil(m.medianaEspanol) : '—',
        `${plural(m.espanol, 'resultado', 'resultados')} en español`
      )}
      {fila(
        'Vistas en otro idioma',
        m.otros ? mil(m.medianaOtros) : '—',
        `${plural(m.otros, 'resultado', 'resultados')}${m.sinIdioma ? ` · ${m.sinIdioma} sin saber el idioma` : ''}`
      )}
    </dl>
  )
}

function Ficha(props: {
  n: NichoMedido
  cards: Card[]
  midiendo: boolean
  ocupado: boolean
  onElegir(): void
  onAbrir(): void
  onQuitar(): void
}) {
  const { n } = props
  const [primera, ...demas] = n.medidas
  const estilos = n.estilos.flatMap((id) => props.cards.find((c) => c.id === id)?.title ?? [])
  const incompleto = props.midiendo && n.faltan > 0
  return (
    <article className={`idea nicho ${n.canalId ? 'elegida' : ''}`} aria-label={n.nombre}>
      <div className="nicho-parte">
        <div className="nicho-cabeza">
          <h3>{n.nombre}</h3>
          {!n.canalId && (
            <button
              className="nicho-quitar"
              aria-label={`Quitar ${n.nombre}`}
              title="Quitarlo de la comparación"
              onClick={props.onQuitar}
            >
              <Icono de="cerrar" />
            </button>
          )}
        </div>
        <p className="small">{n.porque}</p>
        <p className="muted small">Para: {n.publico}</p>
      </div>
      <div className="nicho-parte">
        {!primera ? (
          <p className="nicho-aviso muted small">{incompleto ? 'Esperando su turno…' : 'Sin medir todavía.'}</p>
        ) : (
          <>
            {n.pocaMuestra && (
              <p className="nicho-aviso warn small">
                {incompleto
                  ? 'Todavía se está midiendo.'
                  : 'Poca muestra: se encontró muy poco para compararlo con los demás. No dice que sea malo ni bueno.'}
              </p>
            )}
            {primera.red && n.medidas.length > 1 && <NombreRed red={primera.red} />}
            <Medida m={primera} />
            {demas.map((m) => (
              <details key={m.red}>
                <summary className="small">
                  <NombreRed red={m.red!} />
                </summary>
                <Medida m={m} />
              </details>
            ))}
          </>
        )}
      </div>
      <div className="nicho-parte">
        {(n.aFavor.length > 0 || n.enContra.length > 0) && (
          <ul className="nicho-dichos small">
            {n.aFavor.map((x) => (
              <li key={x}>
                <strong className="bien">A favor</strong> {x}
              </li>
            ))}
            {n.enContra.map((x) => (
              <li key={x}>
                <strong className="riesgo">En contra</strong> {x}
              </li>
            ))}
          </ul>
        )}
        {n.ejemplos.map((v) => (
          <a key={v.id} className="evidencia" href={enlace(v)} target="_blank" rel="noreferrer">
            {v.red ? <Portada canalId={NICHOS} v={v} /> : <img src={miniatura(v.id)} alt="" loading="lazy" />}
            <span>
              <span className="evidencia-t">{v.titulo || 'Sin título'}</span>
              <span className="muted small">
                {mil(v.vistas)} vistas · {veces(v.x ?? 0)} lo normal de {v.canal}
              </span>
            </span>
          </a>
        ))}
      </div>
      <div className="nicho-parte">
        <p className="small">
          {estilos.length
            ? `Hermit puede hacerlo con: ${estilos.join(', ')}.`
            : n.tuyo
              ? 'Con qué estilo de Hermit hacerlo se dice al proponer cada idea.'
              : 'Ningún estilo de Hermit lo hace solo: tendrías que grabarlo tú.'}
        </p>
        {primera && (
          <div className="idea-acciones">
            {n.canalId ? (
              <>
                <span className="idea-estado">
                  <Icono de="palomita" /> Ya es un canal
                </span>
                <button className="btn-card" onClick={props.onAbrir}>
                  Abrir el canal
                </button>
              </>
            ) : (
              <button
                className="btn-card sugerido"
                disabled={incompleto || props.ocupado}
                title="Crea su canal, con lo medido como primera investigación"
                onClick={props.onElegir}
              >
                Elegir este nicho
              </button>
            )}
            {n.hasta && <span className="muted small nicho-fecha">Medido el {fechaCorta(n.hasta)}</span>}
          </div>
        )}
      </div>
    </article>
  )
}

const NombreRed = ({ red }: { red: NonNullable<MedidaNicho['red']> }) => (
  <span className="nicho-red">
    <Logo de={red} chico /> {REDES[red]}
  </span>
)

/** El nicho que escribe la persona: se mide igual que los propuestos. */
function PonerElTuyo({ onSumar }: { onSumar(nombre: string, semillas: string[]): Promise<boolean> }) {
  const [nombre, setNombre] = useState('')
  const [frases, setFrases] = useState('')
  return (
    <form
      className="campo"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await onSumar(nombre, frases.split(/[,\n]/))) {
          setNombre('')
          setFrases('')
        }
      }}
    >
      <span>¿Tienes uno en mente? Se mide igual que los demás</span>
      <div className="proponer nicho-tuyo">
        <input
          value={nombre}
          maxLength={60}
          aria-label="De qué serían los videos"
          placeholder="De qué serían: relojes antiguos"
          onChange={(e) => setNombre(e.target.value)}
        />
        <input
          value={frases}
          aria-label="Cómo lo buscaría la gente, separado por comas"
          placeholder="Cómo se buscaría: reparar un reloj"
          onChange={(e) => setFrases(e.target.value)}
        />
        <button className="btn-card" type="submit" disabled={!nombre.trim()}>
          <Icono de="mas" /> Añadir
        </button>
      </div>
    </form>
  )
}

export function Nichos(props: {
  cards: Card[]
  sessions: SessionMeta[]
  elegir?: Choice
  onCanal(id: string): void
  onHilo(id: string): void
  onCambio(): void
}) {
  const [d, setD] = useState<EstadoNichos | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // Volver a las preguntas con una búsqueda ya hecha.
  const [otra, setOtra] = useState(false)
  // Lo que falta confirmar: cambiar la búsqueda por otra, o quitar un nicho que ya tiene cifras.
  const [reemplazar, setReemplazar] = useState<RespuestasNicho | null>(null)
  const [quitar, setQuitar] = useState<NichoMedido | null>(null)

  const leer = () => api<EstadoNichos>(`/api/ideas/${NICHOS}`).then(setD, (e) => setError(e.message))
  useEffect(() => void leer(), [])

  // En vivo, como un canal: cada paso llega solo, y las cifras se vuelven a leer cada pocos segundos.
  const ultima = useRef(0)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    const on = (p: Senales['ideas']) => {
      if (p.canalId !== NICHOS) return
      if (!p.trabajo) return void leer()
      setD((x) => x && { ...x, trabajo: p.trabajo! })
      const falta = p.trabajo.estado === 'trabajando' ? 3000 - (Date.now() - ultima.current) : 0
      clearTimeout(espera.current)
      espera.current = setTimeout(() => ((ultima.current = Date.now()), leer()), Math.max(0, falta))
    }
    const dejar = escuchar('ideas', on)
    return () => (dejar(), clearTimeout(espera.current))
  }, [])

  const vivo = props.sessions.find((s) => s.id === d?.hilo?.id)
  const pensando = vivo ? vivo.running || !!vivo.background?.length : !!d?.hilo?.running
  useEffect(() => {
    if (d?.hilo) leer()
  }, [pensando])

  /** Una petición, con su error a la vista. Devuelve si salió bien. */
  async function hacer(ruta: string, cuerpo: object = {}) {
    setError('')
    setOcupado(true)
    try {
      await api(`/api/ideas/${NICHOS}/${ruta}`, cuerpo)
      await leer()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setOcupado(false)
    }
  }
  async function proponer(respuestas: RespuestasNicho) {
    if (!props.elegir) return setError('No hay ningún modelo disponible: conecta un agente en Opciones.')
    if (!(await hacer('proponer', { respuestas, ...props.elegir }))) return
    olvidar(BORRADOR)
    setOtra(false)
  }
  async function elegir(nichoId: string) {
    setError('')
    setOcupado(true)
    try {
      const c = await api<Canal>(`/api/ideas/${NICHOS}/elegir`, { nichoId })
      props.onCambio()
      props.onCanal(c.id)
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

  if (!d) return error ? <p className="bad small">{error}</p> : <p className="muted">Cargando…</p>
  const { nichos, trabajo: t } = d
  const midiendo = t?.estado === 'trabajando'
  const conCifras = !!nichos?.some((n) => n.medidas.length)
  const listos = nichos?.filter((n) => !n.faltan).length ?? 0
  const largo = d.respuestas?.formato === 'largo'
  const [pocos, muchos] = d.minutos

  return (
    <>
      {!d.ytdlp && (
        <p className="bad small">
          Falta yt-dlp para leer YouTube: instala el Python de Hermit, o corre «python -m pip install yt-dlp». Sin él no
          se puede medir ningún nicho.
        </p>
      )}
      {error && (
        <p className="bad small" role="alert">
          {error}
        </p>
      )}
      {!d.respuestas || otra ? (
        <Preguntas
          antes={d.respuestas}
          puede={d.ytdlp && !ocupado}
          onEnviar={(r) => (conCifras ? setReemplazar(r) : void proponer(r))}
          onCancelar={otra ? () => setOtra(false) : undefined}
        />
      ) : (
        <section className="ideas-bloque">
          <div className="ideas-bloque-head">
            <h2>Nichos para ti</h2>
            {nichos && (
              <span className="muted small">
                {listos === nichos.length ? `${nichos.length} medidos` : `${listos} de ${nichos.length} medidos`}
              </span>
            )}
            <span className="spacer" />
            {!midiendo && !pensando && (
              <button className="ghost" onClick={() => setOtra(true)}>
                Buscar otros
              </button>
            )}
            {midiendo ? (
              <button className="btn-card" disabled={ocupado} onClick={() => hacer('detener')}>
                <Icono de="parar" /> Detener
              </button>
            ) : (
              d.lecturas > 0 && (
                <button className="primary" disabled={!d.ytdlp || ocupado} onClick={() => hacer('medir')}>
                  {conCifras ? 'Medir lo que falta' : 'Medir los nichos'}
                </button>
              )
            )}
          </div>
          {!nichos &&
            (pensando ? (
              <div className="entrevista-barra nicho-barra trabajando">
                <span className="spinner" />
                <span>El agente está pensando nichos para lo que contestaste. Suele tardar poco.</span>
                {d.hilo && (
                  <button className="ghost small" onClick={() => props.onHilo(d.hilo!.id)}>
                    Ver su hilo
                  </button>
                )}
              </div>
            ) : (
              <div className="entrevista-barra nicho-barra espera">
                <Icono de="hilo" />
                <span>
                  El agente terminó sin dejar nichos. Mira qué dijo, pídelos otra vez o escribe el tuyo abajo.
                </span>
                {d.hilo && (
                  <button className="ghost small" onClick={() => props.onHilo(d.hilo!.id)}>
                    Ver su hilo
                  </button>
                )}
                <button className="ghost small" disabled={ocupado} onClick={() => proponer(d.respuestas!)}>
                  Pedirlos otra vez
                </button>
              </div>
            ))}
          {nichos && !midiendo && d.lecturas > 0 && (
            <p className="small">
              {conCifras ? 'Falta leer' : 'Hermit va a leer'} hasta {d.lecturas} páginas de YouTube, una por una para no
              molestar: entre {pocos} y {muchos} minutos.{' '}
              {d.otrasRedes && !largo && 'Después busca en TikTok e Instagram, que tardan un poco más. '}
              Puedes detenerlo y seguir otro día: lo leído se queda.{' '}
              {!conCifras && 'Antes, quita los que no te gusten o añade el tuyo.'}
            </p>
          )}
          {t && (midiendo || t.estado === 'error' || d.lecturas > 0) && <Trabajo t={t} />}
          {!!nichos?.length && (
            <>
              {conCifras && !midiendo && (
                <p className="muted small">
                  Ordenados por cuántas cuentas distintas tienen videos que superan lo suyo; los de poca muestra, al
                  final. No es una nota: ninguna cifra dice cómo te irá a ti.
                </p>
              )}
              <div className="nichos">
                {nichos.map((n) => (
                  <Ficha
                    key={n.id}
                    n={n}
                    cards={props.cards}
                    midiendo={midiendo}
                    ocupado={ocupado}
                    onElegir={() => void elegir(n.id)}
                    onAbrir={() => props.onCanal(n.canalId!)}
                    onQuitar={() => (n.medidas.length ? setQuitar(n) : void hacer('quitar', { nichoId: n.id }))}
                  />
                ))}
              </div>
            </>
          )}
          {!pensando && <PonerElTuyo onSumar={(nombre, semillas) => hacer('sumar', { nombre, semillas })} />}
          {conCifras && (
            <details className="small nicho-leer">
              <summary>Cómo leer las cifras</summary>
              <ul className="muted">
                <li>
                  El video de en medio: de los primeros resultados de sus búsquedas, la mitad tiene más vistas y la
                  mitad menos. Dice más que el más visto.
                </li>
                <li>
                  Superar a su cuenta: tener al menos 3 veces las vistas del video de en medio de esa misma cuenta. Es
                  la señal de que gustó el tema, y no solo la cuenta.
                </li>
                <li>Cuenta chica: su video de en medio no llega a 5 mil vistas.</li>
                <li>
                  El idioma lo dice TikTok; en las demás redes se deduce de las palabras del título. Si el título no
                  alcanza, queda «sin saber» y no cuenta en ninguno de los dos.
                </li>
                <li>De cada nicho se buscan dos frases en el idioma de tus videos y una en el otro.</li>
              </ul>
            </details>
          )}
          {!largo && nichos && (
            <>
              {!d.otrasRedes && (
                <p className="muted small">
                  Se mide solo con los Shorts de YouTube, y con eso basta para comparar. Para sumar TikTok e Instagram,
                  pulsa «Abrirlo» e inicia sesión con una cuenta de investigación, nunca la tuya.
                </p>
              )}
              <CuentasInvestigacion canal={{ id: NICHOS }} trabajando={midiendo} />
            </>
          )}
          {nichos && !d.api && (
            <p className="muted small">
              Con la llave de la API de YouTube tarda menos y las vistas son exactas: Opciones, Llaves de API.
            </p>
          )}
        </section>
      )}
      {reemplazar && (
        <Confirm
          title="¿Buscar otros nichos?"
          action="Buscar otros"
          onClose={() => setReemplazar(null)}
          onConfirm={() => proponer(reemplazar)}
        >
          Se quitan los nichos de ahora, con sus cifras. Los canales que ya creaste se quedan como están.
        </Confirm>
      )}
      {quitar && (
        <Confirm
          title={`¿Quitar «${quitar.nombre}»?`}
          action="Quitar"
          onClose={() => setQuitar(null)}
          onConfirm={() => hacer('quitar', { nichoId: quitar.id })}
        >
          Sale de la comparación, con sus cifras.
        </Confirm>
      )}
    </>
  )
}
