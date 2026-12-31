import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { type Encargo, encargoDeTexto, formatoHecho, formatosDe, MONETIZAR } from '../../shared/encargo'
import { mensaje } from '../../shared/errores.ts'
import type { IdiomaPieza } from '../../shared/idioma'
import { IMAGEN_CHATGPT, IMAGEN_GEMINI, MODELOS_IMAGEN, OPCIONES_CLIPS } from '../../shared/flow'
import type { AgentEvent, Card, EstadoFlow, EstadoVoz, PistaMusica, SessionMeta } from '../../shared/types'
import { MOTORES, motorDe } from '../../shared/voz'
import { api } from './api'
import { formatoReal, FORMATOS_ENCUEADRE, FORMATOS_IMAGEN } from './AppBase'
import { Picker } from './Composer'
import { useAvance } from './Etapas'
import { useDeEventos } from './eventos'
import { SelectorClips, SelectorImagenes, useChatGPT, useFlow } from './Flow' // Google Flow
import { useTextos } from './idioma'
import { SelectorMusica } from './MusicaSelector'
import { textos } from './textos'
import { nombreDeVoz, SelectorVoz, useVoz, vozPosible } from './Voz' // voz de AI Studio, Fish Audio o ElevenLabs
import './Encargo.css'

/**
 * Lo elegido para una pieza (`shared/encargo.ts`) en la interfaz: los selectores que comparten «Nuevo chat» y el hilo, qué
 * hace falta para usar cada elección y la fila del hilo, donde se ve lo elegido y se cambia. Una elección no se cambia
 * sola: mientras su servicio no contesta se queda como está, y si no se puede usar se dice a su lado.
 */

/** Lo que se elige con un servicio detrás, con el valor de su menú. Vacío: no se eligió. */
export interface Elegido {
  voz: string
  musica: string
  imagenes: string
  clips: string
}

/** La música de una card en la que aún no se eligió: la de su estilo, si la lleva de serie. */
export const musicaSinElegir = (card: Card) => (card.musicaDeSerie ? 'auto' : '')

type Biblioteca = { pistas: PistaMusica[]; carpeta: string }

/** Lo que contestó cada servicio. `undefined`: aún nada; `null`: falló, y no se sabe. */
interface Respuestas {
  voz?: EstadoVoz | null
  flow?: EstadoFlow | null
  chatgpt?: boolean | null
  biblioteca?: Biblioteca | null
}

/** Cuánto espera un mensaje a los servicios que necesita. Después sale con lo elegido, tal cual. */
const ESPERA_SERVICIOS = 4000

const deFlow = (imagen: string) => imagen === IMAGEN_GEMINI || MODELOS_IMAGEN.includes(imagen)

/** Qué elecciones esperan a que conteste su servicio y cuáles no se pueden usar, con su porqué. */
export function mirarElegido(card: Card, e: Elegido, r: Respuestas) {
  const t = textos('composer').encargo
  const espera: (keyof Elegido)[] = []
  const no: Partial<Elegido> = {}
  const video = card.produce === 'video'
  if (video && card.voz !== false && e.voz) {
    if (r.voz === undefined) espera.push('voz')
    else if (r.voz && !vozPosible(r.voz, e.voz)) {
      const { motor } = motorDe(e.voz)
      no.voz = motor === 'ai-studio' ? t.sinGoogle : t.sinLlave(MOTORES[motor])
    }
  }
  if (video && card.musica && card.musicaPistas && e.musica) {
    if (r.biblioteca === undefined) espera.push('musica')
    else if (r.biblioteca && e.musica !== 'auto' && !r.biblioteca.pistas.some((p) => p.nombre === e.musica))
      no.musica = t.sinPista
  }
  if (card.produce && e.imagenes) {
    if (e.imagenes === IMAGEN_CHATGPT) {
      if (r.chatgpt === undefined) espera.push('imagenes')
      else if (r.chatgpt === false) no.imagenes = t.sinChatGPT
    } else if (!deFlow(e.imagenes)) no.imagenes = t.sinModelo
    // Basta una cuenta de Google: la de la voz o una de Flow. Para decir que no hay, tienen que contestar los dos.
    else if (!r.voz?.cuenta && !r.flow?.cuentas.length) {
      if (r.voz === undefined || r.flow === undefined) espera.push('imagenes')
      else if (r.voz && r.flow) no.imagenes = t.sinGoogle
    }
  }
  if (card.clips && e.clips && !OPCIONES_CLIPS[e.clips]) no.clips = t.sinModelo
  return { espera, no }
}

/** Los servicios de los selectores de esa card, y cómo esperar a que contesten. `idioma`, el de la pieza. */
export function useServicios(card: Card, idioma?: IdiomaPieza) {
  const voz = useVoz({ idioma })
  const flow = useFlow()
  const chatgpt = useChatGPT()
  // La biblioteca para el selector y para el encargo (la carpeta y la ruta de cada pista van en su línea `Música:`).
  const [biblioteca, setBiblioteca] = useState<Biblioteca | null>()
  const conBiblioteca = card.produce === 'video' && !!card.musica && !!card.musicaPistas
  useEffect(() => {
    if (!conBiblioteca) return
    let vivo = true
    api<Biblioteca>('/api/musica').then(
      (r) => vivo && setBiblioteca(r),
      () => vivo && setBiblioteca((antes) => antes ?? null)
    )
    return () => {
      vivo = false
    }
  }, [conBiblioteca])

  const respuestas: Respuestas = {
    voz: voz.estado ?? (voz.error ? null : undefined),
    flow: flow.estado ?? (flow.error ? null : undefined),
    chatgpt: chatgpt.sabido,
    biblioteca
  }
  const ahora = useRef(respuestas)
  ahora.current = respuestas
  const oyentes = useRef(new Set<() => void>())
  useEffect(() => {
    for (const f of [...oyentes.current]) f()
  })
  /** Las respuestas en cuanto `falta` diga que están las que hacen falta, o las que haya a los `ESPERA_SERVICIOS`. */
  const esperar = useCallback(
    (falta: (r: Respuestas) => boolean) =>
      new Promise<Respuestas>((listo) => {
        const acabar = () => {
          clearTimeout(reloj)
          oyentes.current.delete(mirar)
          listo(ahora.current)
        }
        const mirar = () => void (falta(ahora.current) || acabar())
        const reloj = setTimeout(acabar, ESPERA_SERVICIOS)
        oyentes.current.add(mirar)
        mirar()
      }),
    []
  )
  return { voz, flow, chatgpt, biblioteca, respuestas, esperar }
}

type Servicios = ReturnType<typeof useServicios>

/** La voz y la música elegidas, como viajan. Sin la biblioteca, una pista va con su nombre, que es el de su archivo. */
export const vozPedida = (r: Respuestas, voz: string): Encargo['voz'] => ({
  id: voz,
  nombre: voz && nombreDeVoz(r.voz ?? undefined, voz)
})
export function musicaPedida(card: Card, r: Respuestas, musica: string): Encargo['musica'] {
  if (!card.musica) return undefined
  if (!musica) return { tipo: 'ninguna' }
  if (musica === 'auto' || !card.musicaPistas) return { tipo: 'auto', carpeta: r.biblioteca?.carpeta }
  return {
    tipo: 'pista',
    pista: r.biblioteca?.pistas.find((p) => p.nombre === musica) ?? { nombre: musica, titulo: musica }
  }
}

/** Por qué una elección no se puede usar, junto a su menú. */
const Aviso = ({ texto }: { texto?: string }) =>
  texto ? (
    <span className="encargo-aviso" role="status">
      {texto}
    </span>
  ) : null

/**
 * Los selectores de lo que ofrece la card, según lo que produce (`produce`) y no por sus etapas: el video lleva formato,
 * duración, voz, música e imágenes; las imágenes y las presentaciones, formato e imágenes (la proporción de las
 * diapositivas o de cada imagen); el artículo, solo el motor de su portada. `valores.voz` y los demás van tal como se
 * eligieron, se puedan usar o no. El formato, solo entre los que hace la card (`formatosDe`): con uno no se pregunta, y si
 * el pedido es otro, se dice y se acepta el suyo con un clic. `idioma`: el menú de «Nuevo chat», que va en medio.
 */
export function Selectores(props: {
  card: Card
  servicios: Servicios
  valores: Elegido & { formato: string; duracion: string }
  /** El nombre de la voz guardado con el hilo, mientras su servicio no dice otro. */
  nombreVoz?: string
  /** El título de la pista guardado con el hilo, igual. */
  tituloPista?: string
  /** El formato ya viene escrito en el mensaje: se ve y no se cambia. */
  formatoEscrito?: boolean
  /** En «Imágenes» se puede volver a lo que haya conectado. */
  imagenesLibres?: boolean
  idioma?: ReactNode
  onCambio(clave: keyof Elegido | 'formato' | 'duracion', valor: string): void
}) {
  const { card, servicios, valores, onCambio } = props
  const t = useTextos('marco')
  const p = t.pedido
  const { no } = mirarElegido(card, valores, servicios.respuestas)
  const conVideo = card.produce === 'video'
  const esImagen = card.produce === 'imagen' || card.produce === 'publicacion'
  const opciones = esImagen ? FORMATOS_IMAGEN : FORMATOS_ENCUEADRE
  const formato = formatoReal(valores.formato, esImagen)
  const actual = opciones.find((o) => o.valor === formato) ?? opciones[0]
  const hace = formatosDe(card)
  const hecho = formato && formatoHecho(card, formato)
  const nombre = (f: string) => t.formatos[f as keyof typeof t.formatos].nombre.toLowerCase()
  return (
    <>
      {hace.length > 1 && (
        <Picker
          flotante
          className="formato-picker"
          label={
            <span className="formato-trigger">
              <span className={`formato-ico ${actual.ico}`} />
              {t.formatos[actual.valor].nombre}
            </span>
          }
          value={formato}
          disabled={props.formatoEscrito}
          groups={[
            {
              label: props.formatoEscrito ? p.formatoDeLaIdea : esImagen ? p.formatoImagenes : p.formatoVideo,
              options: opciones
                .filter((o) => hace.includes(o.valor))
                .map((o) => ({
                  value: o.valor,
                  label: (
                    <span className="formato-op">
                      <span className={`formato-ico ${o.ico}`} />
                      <span className="formato-txt">
                        <b>{t.formatos[o.valor].nombre}</b>
                        <small>{t.formatos[o.valor].detalle}</small>
                      </span>
                    </span>
                  )
                }))
            }
          ]}
          onChange={(f) => onCambio('formato', f)}
        />
      )}
      {hecho !== formato && (
        <span className="encargo-aviso" role="status">
          {textos('composer').encargo.sinFormato(nombre(formato), nombre(hecho))}{' '}
          <button type="button" className="link" onClick={() => onCambio('formato', hecho)}>
            {textos('composer').encargo.usarFormato(nombre(hecho))}
          </button>
        </span>
      )}
      {props.idioma}
      {conVideo && (
        <Picker
          flotante
          label={
            valores.duracion
              ? p.duracion(valores.duracion === MONETIZAR ? p.de65a90 : valores.duracion)
              : p.duracionDelMensaje
          }
          value={valores.duracion}
          groups={[
            { label: p.laDelMensaje, options: [{ value: '', label: p.laDelMensaje }] },
            {
              label: p.video,
              options: [
                { value: '10 s', label: p.segundos(10) },
                { value: '15 s', label: p.segundos(15) },
                { value: '30 s', label: p.segundos(30) },
                { value: '45 s', label: p.segundos(45) },
                { value: '1 min', label: p.minutos(1) },
                // Solo las cards con `clips` (las que se arman con clips de Flow) reparten la duración en clips de 8 s.
                { value: MONETIZAR, label: p.paraMonetizar, detalle: card.clips ? p.clipsPara65a90 : undefined },
                { value: '2 min', label: p.minutos(2) },
                { value: '3 min', label: p.minutos(3) }
              ]
            }
          ]}
          onChange={(d) => onCambio('duracion', d)}
        />
      )}
      {conVideo && (
        <SelectorVoz
          card={card}
          voz={servicios.voz}
          valor={valores.voz}
          nombre={props.nombreVoz}
          onCambio={(v) => onCambio('voz', v)}
        />
      )}
      <Aviso texto={no.voz} />
      {conVideo && card.musica && (
        <SelectorMusica
          card={card}
          pistas={servicios.biblioteca?.pistas}
          valor={valores.musica}
          titulo={props.tituloPista}
          onCambio={(m) => onCambio('musica', m)}
        />
      )}
      <Aviso texto={no.musica} />
      {!!card.produce && (
        <SelectorImagenes
          valor={valores.imagenes}
          hayChatGPT={servicios.chatgpt.hay}
          voz={servicios.voz}
          flow={servicios.flow}
          sinElegir={no.imagenes && props.imagenesLibres ? textos('composer').encargo.loQueHaya : undefined}
          onCambio={(i) => onCambio('imagenes', i)}
        />
      )}
      <Aviso texto={no.imagenes} />
      {card.clips && <SelectorClips valor={valores.clips} onCambio={(c) => onCambio('clips', c)} />}
      <Aviso texto={no.clips} />
    </>
  )
}

/** El primer mensaje del hilo, de donde sale lo elegido en uno de antes. */
const primerMensaje = (events: AgentEvent[]) => {
  const e = events.find((e) => e.t === 'user')
  return e?.t === 'user' ? e.text : ''
}

/** El valor de cada menú con lo que guarda el hilo. */
const valorMusica = (m: Encargo['musica']) => (m?.tipo === 'pista' ? m.pista.nombre : m?.tipo === 'auto' ? 'auto' : '')

/**
 * Lo elegido en un hilo, en una línea del compositor. Al abrirla salen los mismos selectores que al empezar; la serie, la
 * marca, el elenco y el idioma son los del principio y solo se ven. Cambiar algo no manda nada: el agente lo sabe con el
 * siguiente mensaje. Un hilo sin nada elegido no la tiene.
 */
export function EncargoDelHilo({ session, card }: { session: SessionMeta; card?: Card }) {
  const primero = useDeEventos(session.id, primerMensaje)
  const encargo = session.encargo ?? encargoDeTexto(primero)
  if (!card?.produce || !encargo) return null
  return <Fila session={session} card={card} encargo={encargo} />
}

function Fila({ session, card, encargo: e }: { session: SessionMeta; card: Card; encargo: Encargo }) {
  const { encargo: t } = useTextos('composer')
  const { pedido: p, formatos } = useTextos('marco')
  const { selector: m } = useTextos('medios')
  const v = useTextos('voz')
  const f = useTextos('flow')
  const [abierto, setAbierto] = useState(false)
  const esImagen = card.produce === 'imagen' || card.produce === 'publicacion'
  const formato = e.formato && formatoReal(e.formato, esImagen)
  const motor = e.voz?.id ? motorDe(e.voz.id).motor : undefined
  const clips = e.clips && (OPCIONES_CLIPS[e.clips]?.modelo ?? e.clips)
  // Lo que ya no se cambia, y detrás lo demás, con las palabras de sus menús.
  const fijo = [
    e.serie?.nombre,
    e.marca && p.marca(e.marca),
    e.elenco && p.elenco(card.elencos?.find((x) => x.id === e.elenco)?.nombre ?? e.elenco),
    session.idioma && card.idiomas && p.idioma(p.idiomas[session.idioma])
  ].filter((x): x is string => !!x)
  const resumen = [
    ...fijo,
    formato && (formatos[formato as keyof typeof formatos]?.nombre ?? formato),
    e.duracion && (e.duracion === MONETIZAR ? p.de65a90 : e.duracion),
    e.voz &&
      (motor
        ? v.vozElegida(motor === 'ai-studio' ? e.voz.id : e.voz.nombre || MOTORES[motor])
        : v.vozPropia(card.voz ? (card.voz.propia ?? v.laMandoYo) : v.laMandoYo)),
    e.musica &&
      (e.musica.tipo === 'ninguna'
        ? m.sinMusica
        : m.elegida(e.musica.tipo === 'auto' ? m.automatica : e.musica.pista.titulo)),
    e.imagenes &&
      f.imagenesCon(e.imagenes === IMAGEN_CHATGPT ? 'ChatGPT' : e.imagenes === IMAGEN_GEMINI ? 'Gemini' : e.imagenes),
    clips && f.clipsCon(clips)
  ].filter((x) => !!x)
  const porDecir = !!session.encargoDicho && session.repetirEncargo !== 'mandado'
  return (
    <div className="encargo">
      <button
        type="button"
        className={`encargo-linea${abierto ? ' abierta' : ''}`}
        aria-expanded={abierto}
        aria-label={t.elegido(resumen.join(', '))}
        title={abierto ? t.cerrar : t.cambiar}
        onClick={() => setAbierto(!abierto)}
      >
        <span>{resumen.join(' · ')}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {abierto && <Cambiar session={session} card={card} encargo={e} fijo={fijo} />}
      {porDecir && <PorDecir session={session} card={card} encargo={e} />}
    </div>
  )
}

/** Los selectores del hilo abiertos. Solo entonces se pregunta a los servicios. */
function Cambiar({
  session,
  card,
  encargo: e,
  fijo
}: {
  session: SessionMeta
  card: Card
  encargo: Encargo
  fijo: string[]
}) {
  const servicios = useServicios(card, session.idioma)
  const [error, setError] = useState('')
  const cambiar = (clave: keyof Elegido | 'formato' | 'duracion', valor: string) => {
    const dato =
      clave === 'voz'
        ? vozPedida(servicios.respuestas, valor)
        : clave === 'musica'
          ? musicaPedida(card, servicios.respuestas, valor)
          : valor
    setError('')
    api(`/api/sessions/${session.id}/encargo`, { encargo: { [clave]: dato } }).catch((x) => setError(mensaje(x)))
  }
  return (
    <div className="encargo-opciones">
      {fijo.map((x) => (
        <span className="encargo-fijo" key={x} title={textos('composer').encargo.delPrincipio}>
          {x}
        </span>
      ))}
      <Selectores
        card={card}
        servicios={servicios}
        valores={{
          formato: e.formato ?? '',
          duracion: e.duracion ?? '',
          voz: e.voz?.id ?? '',
          musica: e.musica ? valorMusica(e.musica) : musicaSinElegir(card),
          imagenes: e.imagenes ?? '',
          clips: e.clips ?? ''
        }}
        nombreVoz={e.voz?.nombre}
        tituloPista={e.musica?.tipo === 'pista' ? e.musica.pista.titulo : undefined}
        onCambio={cambiar}
      />
      {error && (
        <span className="bad small" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

/** Hay un cambio que el agente aún no sabe y, si toca un video ya terminado, lo que cuesta. */
function PorDecir({ session, card, encargo: e }: { session: SessionMeta; card: Card; encargo: Encargo }) {
  const { encargo: t } = useTextos('composer')
  const { avance } = useAvance(session.id)
  const antes = session.encargoDicho
  // Aceptar el formato que hace la card no cambia el video: ya salió en ese.
  const sale = (x?: Encargo) => x?.formato && formatoHecho(card, x.formato)
  const rehace =
    card.produce === 'video' &&
    !!avance?.finales?.length &&
    (sale(antes) !== sale(e) || antes?.duracion !== e.duracion || antes?.voz?.id !== e.voz?.id)
  return (
    <p className="encargo-nota" role="status">
      {t.porDecir}
      {rehace && <span className="warn"> {t.rehace}</span>}
    </p>
  )
}
