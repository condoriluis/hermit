import { useEffect, useMemo, useRef, useState } from 'react'
import { cardDelElenco, elencoEscrito, mismaFamilia } from '../../shared/elencos'
import { type Encargo, formatoEscrito as formatoDelMensaje, formatoHecho } from '../../shared/encargo'
import { mensaje } from '../../shared/errores.ts'
import { idiomaDePieza } from '../../shared/idioma.ts'
import type { Card, Marcas, Model, Previa, Serie, SessionMeta, VideoHecho } from '../../shared/types'
import { esDeVideo } from '../../shared/types'
import { borradores } from './borradores'
import { api } from './api'
import { escuchar } from './senales'
import { CuentaClaude, Requisitos, sinClaudeDe, useCuentasConectadas } from './Opciones'
import { AvisoEquipo } from './Equipo' // tu equipo
import { VideoDe } from './MisVideos'
import { Rejilla } from './Piezas'
import { YoutubeLote } from './YoutubeProgramar'
import { CalendarioYoutube } from './YoutubeCalendario'
import { TusCambios } from './TusCambios'
import { TarjetasEnlaces } from './Enlaces' // tarjeta de los enlaces
import { Confirm } from './Confirm'
import { Composer, Icon, Picker, type Draft } from './Composer'
import { Segmento } from './Segmento'
import {
  type Elegido,
  mirarElegido,
  musicaPedida,
  musicaSinElegir,
  Selectores,
  useServicios,
  vozPedida
} from './Encargo'
import { recordar, useRecordado } from './recordado' // lo último sabido mientras llega el servidor
import { imagenPosible } from '../../shared/flow'
import { useSoltar } from './Soltar'
import { usePublicar } from './Redes' // redes
import { CON_CHATGPT, conOpenCode, conPrimero, elegirModelos, Modelos, type Avanzado } from './Modelos'
import { elegidoAMano, enlacesDe, formatoReal, lastChoice, useStored } from './AppBase'
import { Carteles, type AccionesCartel } from './AppEstante'
import { Icono, type NombreIcono } from './Iconos'
import { rico, useIdioma, useTextos } from './idioma'
import type { FormatoVideo } from '../../shared/recortes'

/** La card que arma un video a mano (Spec 15.I): no tiene skill; abre un Editor vacío en vez del compositor. */
const VIDEO_MANUAL = 'video-manual'
/** Las formas de un video manual (`FormatoVideo`), con su icono; su nombre está en los textos (`formatos`). */
const FORMAS_MANUAL: { valor: FormatoVideo; detalle: string; icono: NombreIcono }[] = [
  { valor: 'vertical', detalle: '9:16', icono: 'vertical' },
  { valor: 'horizontal', detalle: '16:9', icono: 'horizontal' },
  { valor: 'cuadrado', detalle: '1:1', icono: 'cuadrada' }
]

/**
 * Empezar un video manual: solo su nombre y su forma (la última elegida, recordada). Crea el proyecto vacío
 * (`POST /api/recortes/nuevo`) y su hilo, que abre el Editor; ahí se sueltan los videos, las fotos y la música.
 */
function DialogoManual(props: {
  card: Card
  formato: FormatoVideo
  onFormato(f: FormatoVideo): void
  onCreated(id: string): void
  onClose(): void
}) {
  const { manual: t, formatos } = useTextos('marco')
  const [nombre, setNombre] = useState('')
  return (
    <Confirm
      title={t.nuevo}
      action={t.crear}
      onClose={props.onClose}
      onConfirm={async () => {
        const r = await api<{ id: string }>('/api/recortes/nuevo', {
          cardId: props.card.id,
          nombre: nombre.trim(),
          formato: props.formato
        })
        props.onCreated(r.id)
      }}
    >
      <div className="manual-dialogo">
        <label className="manual-campo">
          <span>{t.nombre}</span>
          <input
            value={nombre}
            maxLength={80}
            placeholder={t.ejemplo}
            onChange={(e) => setNombre(e.currentTarget.value)}
            aria-label={t.nombreVideo}
          />
        </label>
        <fieldset className="manual-campo">
          <legend>{t.formato}</legend>
          <div className="manual-formas">
            {FORMAS_MANUAL.map((f) => (
              <button
                key={f.valor}
                type="button"
                aria-pressed={props.formato === f.valor}
                className={props.formato === f.valor ? 'on' : ''}
                onClick={() => props.onFormato(f.valor)}
              >
                <Icono de={f.icono} />
                <b>{formatos[f.valor].nombre}</b>
                <small>{f.detalle}</small>
              </button>
            ))}
          </div>
        </fieldset>
        <p className="muted small">{t.ayuda}</p>
      </div>
    </Confirm>
  )
}

/**
 * Los videos terminados de un estilo, de sus hilos y de las carpetas de fuera que nombra la card. Se vuelven a pedir cuando
 * avanza uno de sus hilos. `null` mientras se mira.
 */
function useTerminados(card: Card | null, hilos: SessionMeta[]) {
  const [videos, setVideos] = useState<VideoHecho[] | null>(null)
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => escuchar('videos', () => setVuelta((n) => n + 1)), [])
  // Al cambiar de estilo se vacía; si solo avanzó un hilo, se ve lo de antes mientras se vuelve a mirar.
  useEffect(() => setVideos(null), [card?.id])
  const clave = hilos.map((s) => s.id + s.updatedAt).join()
  useEffect(() => {
    if (!card) return
    let vivo = true
    api<VideoHecho[]>(`/api/cards/${card.id}/videos`).then(
      (v) => vivo && setVideos(v),
      () => vivo && setVideos([])
    )
    return () => {
      vivo = false
    }
  }, [card?.id, clave, vuelta])
  return videos
}

/** Las series de la skill de una card (`GET /api/cards/<id>/series`). Si falla, no hay ninguna y no sale el selector. */
function useSeries(card: Card) {
  // Con lo último sabido mientras llega (`recordado.ts`): si no, el selector saltaba de fila al abrir el inicio.
  return useRecordado<Serie[]>(
    `series:${card.id}`,
    [],
    () => (card.skill ? api<Serie[]>(`/api/cards/${card.id}/series`) : Promise.resolve([])),
    [card.id]
  )
}

/** Las marcas de la carpeta de trabajo de una card (`GET /api/cards/<id>/marcas`). Si falla, ninguna. */
function useMarcas(card: Card) {
  return useRecordado<Marcas>(
    `marcas:${card.id}`,
    { otras: [] },
    () => (card.skill ? api<Marcas>(`/api/cards/${card.id}/marcas`) : Promise.resolve({ otras: [] })),
    [card.id]
  )
}

/**
 * La previa de cada card de estilo: su último video terminado o su última imagen (`server/previas.ts`). Se vuelve a pedir
 * cuando un hilo deja de trabajar, que es cuando puede haber un video nuevo. La primera vez tarda lo que FFmpeg en hacer
 * las de video.
 */
function usePrevias(cards: Card[], sessions: SessionMeta[]) {
  const [previas, setPrevias] = useState<Record<string, Previa>>({})
  const clave = cards.map((c) => c.id).join() + '|' + sessions.flatMap((s) => (s.running ? [] : [s.id])).join()
  useEffect(() => {
    let vivo = true
    api<Record<string, Previa>>('/api/previas').then(
      (p) => vivo && setPrevias(p),
      () => {}
    )
    return () => {
      vivo = false
    }
  }, [clave])
  return previas
}

/** Lo que dura el video de una idea (`Duración:` en el mensaje que deja «Hacer con…»), y de qué idea es. */
const DURACION_IDEA = /^Duración: (\d+(?: a \d+)? (?:s|min))$\n*/m
function duracionDeIdea(texto = '') {
  const idea = /^Idea: (\S+)$/m.exec(texto)?.[1]
  return { idea, escrita: idea && DURACION_IDEA.exec(texto)?.[1] }
}

/** Lo elegido a mano para cada idea (`<card> <idea>`), solo de las que siguen en algún borrador. */
function deBorradores(elegidas: Record<string, string>) {
  const vivas = new Set(borradores.orden().map((id) => duracionDeIdea(borradores.ver(id)?.text).idea))
  return Object.fromEntries(Object.entries(elegidas).filter(([k]) => vivas.has(k.split(' ')[1])))
}

/** El único inicio: la card elegida arriba, el compositor y debajo las cards para cambiar de skill. */
export function NewSession(props: {
  card: Card
  /** El elenco que pide lo que se abrió (el enlace o el borrador de una card de elenco): queda elegido. */
  elenco?: string
  cards: Card[]
  sessions: SessionMeta[]
  models: Model[]
  draft?: Draft
  onDraft(draft: Draft): void
  onPick(c: Card): void
  onCreated(id: string, todos?: string[]): void
}) {
  const { card, models } = props
  const t = useTextos('marco')
  const base = useTextos('base')
  // El modelo: «Optimizado» usa lo medido para esta card (el hilo y cada subagente) o, sin medir, lo último que elegiste
  // a mano; «Avanzado», lo que elegiste para ella.
  const [avanzados, setAvanzados] = useStored<Record<string, Avanzado>>('modelos', {})
  // Sin Claude, lo medido no podría empezar: sin elección tuya, la card va en «Avanzado» con ChatGPT, con OpenCode o con
  // el primer modelo del agente que tengas.
  const cuentas = useCuentasConectadas(models)
  const { conectados } = cuentas
  const sinClaude = sinClaudeDe(cuentas)
  const avanzado =
    avanzados[card.id] ??
    (sinClaude === 'codex'
      ? CON_CHATGPT
      : sinClaude === 'opencode'
        ? conOpenCode(models)
        : sinClaude
          ? conPrimero(models, sinClaude)
          : undefined)
  const { choice, tareas } = useMemo(
    () => elegirModelos(card.modelos, models, avanzado, lastChoice(models), conectados),
    [card.modelos, models, avanzado, conectados]
  )
  function cambiarModelos(a: Avanzado | undefined) {
    const { [card.id]: _, ...resto } = avanzados
    setAvanzados(a ? { ...resto, [card.id]: a } : resto)
    // Cambiar el modelo del hilo en «Avanzado» es elegirlo a mano; pasar a «Avanzado» o cambiar un subagente, no.
    if (a?.principal && avanzado && a.principal !== avanzado.principal) elegidoAMano(a.principal)
  }
  const [borrando, setBorrando] = useState<Card | null>(null)
  // Duplicar no pregunta: la copia no rompe nada y se quita con ✕. Si falla, se dice junto a las skills.
  const [fallo, setFallo] = useState<{ card: string; error: string }>()
  async function duplicar(c: Card) {
    setFallo(undefined)
    try {
      const { id } = await api<{ id: string }>(`/api/cards/${c.id}/duplicate`, {})
      props.onPick({ ...c, id })
    } catch (e) {
      setFallo({ card: c.title, error: mensaje(e) })
    }
  }
  // Al elegir un estilo de video, sus videos ocupan el sitio de las cards hasta volver a «Todos los estilos». El aviso de
  // redes de la barra lateral los abre con `#/new/<card>/videos`.
  const [enEstilo, setEnEstilo] = useState(() => location.hash.endsWith('/videos'))
  useEffect(() => {
    const ver = () => location.hash.endsWith('/videos') && setEnEstilo(true)
    addEventListener('hashchange', ver)
    return () => removeEventListener('hashchange', ver)
  }, []) // redes
  const hilos = props.sessions
    .filter((s) => mismaFamilia(props.cards, s.cardId, card.id))
    .sort((a, b) => b.createdAt - a.createdAt)
  const videos = useTerminados(enEstilo && esDeVideo(card) ? card : null, hilos)
  const previas = usePrevias(props.cards, props.sessions) // previas de las cards
  const publicar = usePublicar(enEstilo && esDeVideo(card) ? card : null, videos) // redes
  // El video de una carpeta de fuera, sin hilo que abrir, se ve en grande.
  const [viendo, setViendo] = useState<string | null>(null)
  // Con dos enlaces o más, la card que hace lotes ofrece un video por enlace. Hay que elegirlo: dos enlaces también pueden
  // ser las fuentes de un solo video. La card recuerda la última elección, para quien hace lotes siempre.
  const enlaces = enlacesDe(props.draft?.text ?? '')
  const [porEnlace, setPorEnlace] = useStored<Record<string, boolean>>('porEnlace', {})
  // Una serie (`skills/video-base/series/` o de la skill): sin escribir nada, el agente elige el tema y hace el video.
  const series = useSeries(card)
  const [serie, setSerie] = useState('')
  useEffect(() => setSerie(''), [card.id])
  const laSerie = series.find((s) => s.id === serie)
  // La marca (una por canal, en la carpeta de trabajo de la card): el selector sale con dos o más. Sin elegir, la de
  // siempre.
  const marcas = useMarcas(card)
  const [marca, setMarca] = useState('')
  useEffect(() => setMarca(''), [card.id])
  const conMarcas = (marcas.base !== undefined ? 1 : 0) + marcas.otras.length > 1
  const laMarca = conMarcas && marcas.otras.includes(marca) ? marca : ''
  const lote = !!card.lote && enlaces.length > 1 && !!porEnlace[card.id]
  // Los estilos de video hacen los dos formatos (skills/video-base/FORMATO.md) o los de `formatos` en su card. La card
  // recuerda el último; una idea de YouTube ya lo trae escrito en el mensaje (`Formato: horizontal`), y ese manda.
  // La card de imágenes ofrece además las otras proporciones que Nano Banana compone (`FORMATOS_IMAGEN`); el mensaje
  // lleva la proporción tal cual (`Formato: 1:1`).
  const esImagen = card.produce === 'imagen' || card.produce === 'publicacion'
  const [formatos, setFormatos] = useStored<Record<string, string>>('formato', {})
  const formatoEscrito = formatoDelMensaje(card, props.draft?.text)
  // Las presentaciones son 16:9 por defecto (skills/presentaciones); las imágenes, 9:16; el video, vertical.
  const formatoPorDefecto =
    card.produce === 'presentacion'
      ? 'horizontal'
      : esImagen
        ? card.produce === 'publicacion'
          ? '1:1'
          : '9:16'
        : 'vertical'
  // Uno que la card no hace (`formatos` en `cards.json`) se dice y no se manda hasta aceptar el suyo. El escrito se queda
  // en el mensaje, y aceptarlo vale para esa card y ese formato.
  const [aceptado, setAceptado] = useState('')
  const escritoAqui = formatoEscrito && `${card.id} ${formatoEscrito}`
  const pedidoFormato = formatoReal(
    formatoEscrito ?? formatos[card.id] ?? formatoHecho(card, formatoPorDefecto),
    esImagen
  )
  const formato = escritoAqui && aceptado === escritoAqui ? formatoHecho(card, pedidoFormato) : pedidoFormato
  // El idioma de lo que se crea (`video-base/IDIOMA.md`): sin elegir, el de la app. La card recuerda el último. Su línea
  // `Idioma:` la pone el servidor (`server/rutas/sesiones.ts`).
  const [idiomas, setIdiomas] = useStored<Record<string, string>>('idiomaPieza', {})
  const idiomaApp = useIdioma()
  const idioma = idiomaDePieza(card.idiomas, idiomas[card.id])
  const soloEspanol = idiomaApp === 'en' && !!card.skill && !!card.produce && !card.idiomas?.includes('en')
  // El elenco (`elencos` de la card, `shared/elencos.ts`): sin elegir, lo pregunta la skill. La card recuerda el último, y
  // el que ya diga el mensaje manda.
  const [elencos, setElencos] = useStored<Record<string, string>>('elenco', {})
  const pideElenco = props.elenco
  useEffect(() => {
    if (pideElenco) setElencos({ ...elencos, [card.id]: pideElenco })
  }, [pideElenco, card.id])
  const elencoDelMensaje = elencoEscrito(card, props.draft?.text)
  const elElenco = card.elencos?.find((e) => e.id === (elencoDelMensaje ?? elencos[card.id]))
  // Cuánto dura el video. Sin elegir, la que pida el mensaje; la skill reparte los clips de 8 s para llegar
  // (`skills/video-base/DURACION.md`), y el montaje recorta a lo exacto.
  const [duraciones, setDuraciones] = useStored<Record<string, string>>('duracion', {})
  // Una idea trae la suya: vale para su borrador, sin cambiar lo que recuerda la card. Si eliges otra ahí, manda esa.
  const [deIdeas, setDeIdeas] = useStored<Record<string, string>>('duracion-idea', {})
  const { idea, escrita: duracionIdea } = duracionDeIdea(props.draft?.text)
  const duracion = (duracionIdea && (deIdeas[`${card.id} ${idea}`] ?? duracionIdea)) ?? duraciones[card.id] ?? ''
  // La ficha del estilo (qué hace): se abre desde su nombre, en la barra, y se cierra sola al elegir otro, con Escape o al
  // tocar fuera.
  const [detalle, setDetalle] = useState(false)
  const ficha = useRef<HTMLDivElement>(null)
  const nombre = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!detalle) return
    const fuera = (e: PointerEvent) => {
      const en = e.target as Node
      if (!ficha.current?.contains(en) && !nombre.current?.contains(en)) setDetalle(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setDetalle(false)
      nombre.current?.focus()
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [detalle])
  // Lo que depende de un servicio (`Encargo.tsx`), como lo recuerda la card. No se cambia solo: si el servicio aún no
  // contesta, el mensaje lo espera, y si no se puede usar se dice a su lado y lo decide el usuario.
  const servicios = useServicios(card, idioma)
  const tEncargo = useTextos('composer').encargo
  // La voz: mandarla tú (vacía) o que el agente la genere en AI Studio, Fish Audio o ElevenLabs (`Voz.tsx`).
  // Las de un video en inglés son otras: se recuerda aparte.
  const [voces, setVoces] = useStored<Record<string, string>>('voz', {})
  const deVoz = idioma === 'en' ? `${card.id} en` : card.id
  // La música de fondo, en el compositor de los estilos que la saben poner (`card.musica`): '' es sin música, 'auto' la
  // elige el agente de la biblioteca y el nombre de una pista la fija (`card.musicaPistas`). Sin tocarla va sin música, o
  // con la del estilo si la card la lleva de serie (`musicaDeSerie`).
  const [musicas, setMusicas] = useStored<Record<string, string | boolean>>('musica', {})
  const guardada = musicas[card.id]
  // Las imágenes: con ChatGPT o con un modelo de Google Flow (`Flow.tsx`). Antes se recordaba una para todas las cards, y
  // la que no eligió la suya sigue con esa.
  const [imagenes, setImagenes] = useStored<Record<string, string>>('imagenes-card', {})
  const [imagenDeAntes] = useStored<string>('imagenes', '')
  // Los clips: con qué modelo de Flow se generan (`Flow.tsx`). Sin elegir, mandan los del estilo.
  const [clips, setClips] = useStored<Record<string, string>>('clips', {})
  const elegido: Elegido = {
    voz: voces[deVoz] ?? '',
    musica: guardada === true ? 'auto' : guardada === undefined ? musicaSinElegir(card) : guardada || '',
    imagenes: imagenes[card.id] ?? imagenDeAntes,
    clips: clips[card.id] ?? ''
  }
  const imagenElegida =
    elegido.imagenes ||
    imagenPosible('', {
      chatgpt: servicios.chatgpt.hay,
      google: !!servicios.voz.estado?.cuenta || !!servicios.flow.estado?.cuentas.length
    })
  const [esperando, setEsperando] = useState(false)
  // Un archivo o un enlace soltado en cualquier parte del inicio va al mensaje.
  const soltar = useSoltar()

  // Sin la cuenta del agente conectada, el video no podría empezar: el aviso de encima lo dice y no se manda.
  const [sinCuenta, setSinCuenta] = useState<boolean>()
  // El video manual: elegir su card abre el diálogo de nombre y forma (la forma se recuerda como la de las demás).
  const manual = card.id === VIDEO_MANUAL
  const [nuevoManual, setNuevoManual] = useState(false)
  const formaManual = FORMAS_MANUAL.find((f) => f.valor === formatos[VIDEO_MANUAL])?.valor ?? 'vertical'

  // Lo que hacen los carteles, siempre las mismas funciones (van memorizados) y con lo de ahora.
  const alCartel = useRef<AccionesCartel>(null as never)
  alCartel.current = {
    // Sin videos terminados (sin previa) solo se elige: su galería saldría vacía. El video manual pide nombre y forma.
    elegir: (c) => (
      props.onPick(c),
      setDetalle(false),
      setEnEstilo(esDeVideo(c) && (!!c.muestra || !!previas[c.id]) && c.id !== VIDEO_MANUAL),
      setNuevoManual(c.id === VIDEO_MANUAL)
    ),
    duplicar: (c) => void duplicar(c),
    borrar: setBorrando
  }
  const accionesCartel = useMemo<AccionesCartel>(
    () => ({
      elegir: (c) => alCartel.current.elegir(c),
      duplicar: (c) => alCartel.current.duplicar(c),
      borrar: (c) => alCartel.current.borrar(c)
    }),
    []
  )

  const alElegir = {
    formato: (n: Record<string, string>) =>
      escritoAqui ? setAceptado(escritoAqui) : setFormatos({ ...formatos, ...n }),
    duracion: (n: Record<string, string>) => {
      setDuraciones({ ...duraciones, ...n })
      if (duracionIdea) setDeIdeas({ ...deBorradores(deIdeas), [`${card.id} ${idea}`]: n[card.id] })
    },
    voz: (n: Record<string, string>) => setVoces({ ...voces, [deVoz]: n[card.id] }),
    musica: (n: Record<string, string>) => setMusicas({ ...musicas, ...n }),
    imagenes: (n: Record<string, string>) => setImagenes({ ...imagenes, ...n }),
    clips: (n: Record<string, string>) => setClips({ ...clips, ...n })
  }
  // Lo elegido ahora, que va como datos: el servidor lo guarda en el hilo y escribe sus líneas debajo del mensaje. Uno
  // que espera a un servicio sale con lo último, si se cambia mientras.
  const pedido = {
    card,
    elegido,
    formato,
    idioma,
    encargo: (r: typeof servicios.respuestas): Encargo => ({
      serie: laSerie && { nombre: laSerie.nombre, archivo: laSerie.archivo },
      marca: laMarca,
      elenco: elElenco?.id,
      formato,
      duracion,
      voz: vozPedida(r, elegido.voz),
      musica: musicaPedida(card, r, elegido.musica),
      imagenes: imagenElegida,
      clips: elegido.clips,
      // El modelo de cada subagente: lo medido, o lo que elegiste en «Avanzado».
      subagentes: tareas.map(({ nombre, model, effort }) => ({ nombre, model, effort }))
    })
  }
  const ultimo = useRef(pedido)
  ultimo.current = pedido
  /** Lo que sale con el mensaje, cuando han contestado los servicios que hacen falta. Falla si algo no se puede usar. */
  async function loPedido() {
    const ahora = () => (ultimo.current.card.id === card.id ? ultimo.current : pedido)
    const falta = (r: typeof servicios.respuestas) => mirarElegido(card, ahora().elegido, r).espera.length > 0
    let r = servicios.respuestas
    if (falta(r)) {
      setEsperando(true)
      r = await servicios.esperar(falta).finally(() => setEsperando(false))
    }
    const { elegido, formato, idioma, encargo } = ahora()
    if (Object.keys(mirarElegido(card, elegido, r).no).length || formatoHecho(card, formato) !== formato) {
      // En una ventana baja los selectores hacen scroll, y el porqué puede quedar fuera de la vista.
      document.querySelector('.composer-extra .encargo-aviso')?.scrollIntoView({ block: 'nearest' })
      throw new Error(tEncargo.noSeMando)
    }
    return { idioma, encargo: encargo(r) }
  }

  // El estilo elegido, al principio de la barra: su nombre abre la ficha. Su foco no cuenta como escribir: no la agranda.
  const elegida = (
    <button
      ref={nombre}
      type="button"
      className="estilo-elegido"
      onFocus={(e) => e.stopPropagation()}
      onClick={() => setDetalle(!detalle)}
      aria-expanded={detalle}
      title={detalle ? t.nuevo.ocultarFicha : t.nuevo.verFicha}
    >
      <span className="card-icon">
        <Icon icon={card.icon ?? '✦'} />
      </span>
      <span className="estilo-elegido-nombre">{card.title}</span>
      <Icono de="informacion" />
    </button>
  )

  const p = t.pedido
  const composer = (
    <Composer
      antes={elegida}
      models={models}
      choice={choice}
      draft={props.draft}
      onDraft={props.onDraft}
      bloqueo={sinCuenta ? t.nuevo.sinCuenta : undefined}
      esperando={esperando ? tEncargo.esperando : undefined}
      placeholder={card.skill ? t.nuevo.quePideSkill(card.skill) : t.nuevo.quePideHermit}
      modelos={
        <Modelos
          conf={card.modelos}
          models={models}
          avanzado={avanzado}
          choice={choice}
          tareas={tareas}
          sinClaude={sinClaude}
          conectados={conectados}
          onAvanzado={cambiarModelos}
        />
      }
      extra={
        <>
          {series.length > 0 && (
            <Picker
              flotante
              label={laSerie ? laSerie.nombre : p.sinSerie}
              value={serie}
              groups={[
                { label: p.temaLibre, options: [{ value: '', label: p.sinSerie }] },
                {
                  label: p.series,
                  options: series.map((s) => ({ value: s.id, label: s.nombre }))
                }
              ]}
              onChange={setSerie}
            />
          )}
          {conMarcas && (
            <Picker
              flotante
              label={laMarca ? p.marca(laMarca) : marcas.base !== undefined ? p.marcaDeSiempre : p.marcaSinElegir}
              value={laMarca}
              groups={[
                {
                  label: p.marcas,
                  options: [
                    {
                      value: '',
                      label:
                        marcas.base === undefined
                          ? p.sinElegir
                          : marcas.base
                            ? p.laDeSiempreEs(marcas.base)
                            : p.laDeSiempre
                    },
                    ...marcas.otras.map((m) => ({ value: m, label: m }))
                  ]
                }
              ]}
              onChange={setMarca}
            />
          )}
          {card.elencos && (
            <Picker
              flotante
              className="elenco-picker"
              label={elElenco ? p.elenco(elElenco.nombre) : p.elencoSinElegir}
              value={elElenco?.id ?? ''}
              disabled={!!elencoDelMensaje}
              groups={[
                {
                  label: p.elencos,
                  options: [
                    { value: '', label: p.preguntaElenco },
                    ...card.elencos.map((e) => ({ value: e.id, label: e.nombre }))
                  ]
                }
              ]}
              onChange={(e) => {
                setElencos({ ...elencos, [card.id]: e })
                // Lo elegido a mano manda sobre el enlace o el borrador que traía otro.
                if (pideElenco) props.onPick(card)
              }}
            />
          )}
          <Selectores
            card={card}
            servicios={servicios}
            valores={{ ...elegido, imagenes: imagenElegida, formato, duracion }}
            formatoEscrito={!!formatoEscrito}
            imagenesLibres
            idioma={
              idioma && (
                <Picker
                  flotante
                  className="idioma-picker"
                  label={p.idioma(p.idiomas[idioma])}
                  value={idioma}
                  groups={[
                    {
                      label: p.idiomaPieza,
                      options: (card.idiomas ?? []).map((i) => ({ value: i, label: p.idiomas[i] }))
                    }
                  ]}
                  onChange={(i) => setIdiomas({ ...idiomas, [card.id]: i })}
                />
              )
            }
            onCambio={(clave, valor) => alElegir[clave]({ [card.id]: valor })}
          />
          {card.lote && enlaces.length > 1 && (
            <Segmento
              label={p.lote}
              valor={lote ? 'varios' : 'uno'}
              opciones={[
                { id: 'uno', texto: p.unVideo, title: p.unVideoAyuda },
                {
                  id: 'varios',
                  texto: p.varios(enlaces.length),
                  title: p.variosAyuda(enlaces.length)
                }
              ]}
              onCambio={(n) => setPorEnlace({ ...porEnlace, [card.id]: n === 'varios' })}
            />
          )}
        </>
      }
      vacio={!!laSerie}
      onSend={async (text, choice, images) => {
        const { idioma, encargo } = await loPedido()
        // La línea de la elegida la escribe el servidor. La de la idea no va: podría decir otra, o una que quitaste.
        const deIdea = duracionDeIdea(text)
        if (deIdea.escrita) text = text.replace(DURACION_IDEA, '')
        const enlaces = enlacesDe(text)
        const porEnlace = lote && enlaces.length > 1
        // El hilo nace con la card de su elenco: sigue en su carpeta, con sus personajes de siempre.
        const cardId = cardDelElenco(props.cards, card, elencoEscrito(card, text) ?? encargo.elenco).id
        recordar('card', card.id)
        // Cada video lleva lo que escribiste sin los enlaces: el suyo se lo pone el servidor, con su carpeta.
        if (porEnlace)
          text = enlaces
            .reduce((t, e) => t.replaceAll(e, ''), text)
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
        if (porEnlace) {
          const metas = await api<SessionMeta[]>('/api/lotes', {
            cardId,
            text,
            enlaces,
            images,
            idioma,
            encargo,
            ...choice
          })
          return props.onCreated(
            metas[0].id,
            metas.map((m) => m.id)
          )
        }
        const meta = await api<SessionMeta>('/api/sessions', { cardId, text, images, idioma, encargo, ...choice })
        if (deIdea.escrita) {
          const { [`${card.id} ${deIdea.idea}`]: _, ...resto } = deIdeas
          setDeIdeas(resto)
        }
        props.onCreated(meta.id)
      }}
    />
  )

  return (
    <div className="new-session" {...soltar.props}>
      {soltar.aviso}
      {/* Las skills (o, con un estilo elegido, sus videos) usan toda la página y hacen scroll con la cabecera; encima, abajo,
          flota la barra para escribir, que siempre está (Nuevo.css). */}
      <div className="new-top">
        <header className="new-session-head">
          <div>
            <h1>{t.nuevoChat}</h1>
            <p className="muted">{t.nuevo.ayuda}</p>
          </div>
          <div className="new-session-acciones">
            <AvisoEquipo />
          </div>
        </header>
        {enEstilo && esDeVideo(card) ? (
          <div className="estilo">
            <button className="estilo-volver" onClick={() => setEnEstilo(false)}>
              {t.nuevo.todos}
            </button>
            {publicar.barra}
            {videos && <YoutubeLote videos={videos} cardId={card.id} />}
            <CalendarioYoutube />
            {!videos ? null : videos.length ? (
              <Rejilla items={videos}>
                {(v) => (
                  <VideoDe key={v.src} video={v} onVer={() => setViendo(v.src)} insignia={publicar.insignia(v.ruta)} />
                )}
              </Rejilla>
            ) : (
              <p className="estilo-vacio">{t.nuevo.sinVideos}</p>
            )}
            {viendo && (
              <div className="lightbox" onClick={() => setViendo(null)}>
                <video src={viendo} controls autoPlay onClick={(e) => e.stopPropagation()} />
              </div>
            )}
          </div>
        ) : (
          <section className="estante">
            {fallo && <p className="bad small">{t.nuevo.noDuplicada(fallo.card, fallo.error)}</p>}
            {/* Cada skill es un cartel, agrupado por lo que produce. */}
            <Carteles
              cards={props.cards}
              activa={card.id}
              previas={previas}
              sessions={props.sessions}
              acciones={accionesCartel}
            />
          </section>
        )}
        <div className="new-bottom">
          <div className={`new-ficha ${detalle ? 'abierta' : ''}`}>
            {detalle && (
              <div ref={ficha} className="estilo-ficha" role="region" aria-label={card.title}>
                <p>{card.description}</p>
                <TusCambios card={card} clave={hilos.map((s) => s.id + s.updatedAt).join()} />
              </div>
            )}
            {/* Lo que hay que saber antes de mandar se dice siempre, con la ficha abierta o no. */}
            {(card.clips || soloEspanol) && (
              <p className="new-nota">
                {[card.clips && t.nuevo.gastaCreditos, soloEspanol && t.nuevo.soloEspanol].filter(Boolean).join(' ')}
              </p>
            )}
            {/* Sin la cuenta no se puede mandar, y es este aviso quien lo sabe (`setSinCuenta`). Hasta saber qué cuentas hay
                no sale: el de Claude no se asoma a quien solo tiene ChatGPT u OpenCode. Un video manual se arma sin agente:
                ahí no hace falta ninguna. */}
            {!manual && sinClaude !== undefined && <CuentaClaude model={choice?.model} onFalta={setSinCuenta} />}
            {/* Las herramientas de video (FFmpeg, Python, yt-dlp) solo hacen falta en los estilos de video, y de los paquetes, los de su skill. */}
            {esDeVideo(card) && <Requisitos skill={card.skill} />}
            <TarjetasEnlaces enlaces={enlaces} />
          </div>
          {manual ? (
            <div className="manual-empezar">
              {elegida}
              <button type="button" className="primary" onClick={() => setNuevoManual(true)}>
                <Icono de="mas" />
                {t.manual.nuevo}
              </button>
            </div>
          ) : (
            composer
          )}
        </div>
      </div>
      {manual && nuevoManual && (
        <DialogoManual
          card={card}
          formato={formaManual}
          onFormato={(f) => setFormatos({ ...formatos, [VIDEO_MANUAL]: f })}
          onCreated={(id) => props.onCreated(id)}
          onClose={() => setNuevoManual(false)}
        />
      )}
      {borrando && (
        <Confirm
          title={t.borrarCard.pregunta(borrando.title)}
          action={base.eliminar}
          danger
          onClose={() => setBorrando(null)}
          onConfirm={() => api(`/api/cards/${borrando.id}/delete`, {})}
        >
          {borrando.skill
            ? rico(borrando.tuya ? t.borrarCard.tuyaConSkill : t.borrarCard.deHermitConSkill, {
                skill: () => <code>/{borrando.skill}</code>
              })
            : borrando.tuya
              ? t.borrarCard.tuya
              : t.borrarCard.deHermit}
        </Confirm>
      )}
    </div>
  )
}
