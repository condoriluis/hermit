import { memo, type ReactNode, useCallback, useMemo, useRef, useState } from 'react'
import { CANAL_CARD, IDEAS_CARD } from '../../shared/ideas' // ideas
import type { Card, Model, SessionMeta } from '../../shared/types'
import { NOMBRE_AGENTE, proveedorDe } from '../../shared/providers'
import { api } from './api'
import { mandar } from './mandar'
import { eventos, useFallo, useResumen } from './eventos'
import { esDeEstudio, Estudio } from './Estudio' // panel de etapas
import { BotonNavegador, PanelNavegador, useNavegadorAbierto } from './Navegador' // navegador de cada hilo
import { ReferenciaVideo } from './Referencia'
import { Composer, Icon } from './Composer'
import { type Escrito, sinCarpeta, ultimoMensaje } from './composer-teclas'
import { pedirMejora } from './etiquetas'
import { GastoDelHilo } from './GastoDelHilo'
import { NombreDelHilo } from './Renombrar'
import { MarcaAgente } from './Logos'
import type { IrAlEstudio } from './FinDeTurno'
import type { AccionesHilo } from './MensajeUsuario'
import { Timeline } from './Timeline'
import { Pedir } from './AppBarra'
import { elegidoAMano, go, guardarRespuesta, leerRespuesta } from './AppBase'
import { rutaEditorImagen } from '../../shared/estilos-imagen'

const SIN_TAREAS: string[] = []

/**
 * El borrador de un mensaje que ya salió. El campo lo vacía él mismo, salvo si cambiaste de hilo mientras se mandaba: sin
 * esto, al volver estaría ahí como si no hubiera salido. Si ya dice otra cosa, se queda; y si había algo aparte, vuelve.
 */
function olvidarEnviado(id: string, text: string, images: string[]) {
  const d = leerRespuesta(id)
  if (d?.text.trim() === text && d.images.map((i) => i.path).join('\n') === images.join('\n'))
    guardarRespuesta(id, d.aparte ?? { html: '', text: '', images: [] })
}

/**
 * Un hilo abierto. No lee sus eventos: los lee el chat (y el estudio), que es lo único que cambia con cada trozo del
 * agente. Aquí solo llega su resumen (`useResumen`), que cambia al acabar un turno o al medir el contexto.
 */
export const SessionView = memo(function SessionView({
  id,
  session,
  card,
  models
}: {
  id: string
  session?: SessionMeta
  card?: Card
  models: Model[]
}) {
  // El subagente abierto en el chat, del hilo donde lo abriste. Mientras se ve, su barra va en el sitio del compositor.
  const [abierto, setAbierto] = useState<{ sesion: string; id: string } | null>(null)
  const onSubagente = useCallback((sub: string | null) => setAbierto(sub ? { sesion: id, id: sub } : null), [id])
  const fallo = useFallo(id)
  // El tiempo es lo que el agente pasó trabajando: la suma de cada turno, no lo que lleva abierta la sesión. Un turno sin
  // costo (se cortó antes de saberlo, o fue el primero tras retomar el hilo) no suma: el total es entonces lo
  // menos que costó.
  const totals = useResumen(id)
  // Un video del lote que espera su turno arranca con su propio mensaje: un clic no le manda otro.
  const pendiente = !!session?.pendiente
  // El chat de una imagen del estudio no se escribe: se ve y se abre en el editor.
  const deImagen = !!session?.imagenEstudio
  const onResponder = useMemo(
    () => (pendiente || deImagen ? undefined : (text: string) => mandar(id, { text }, 'queda')),
    [id, pendiente, deImagen]
  )
  // Lo que se hace con un mensaje del chat: vuelve al campo del compositor, o sale otra vez con lo que hay delante ahora.
  const alCampo = useRef<((m: Escrito) => void) | undefined>(undefined)
  const acciones = useMemo<AccionesHilo | undefined>(
    () =>
      pendiente || deImagen
        ? undefined
        : { editar: (m) => alCampo.current?.(m), reenviar: (m) => mandar(id, m, 'queda') },
    [id, pendiente, deImagen]
  )
  const { cwd = '', carpeta: laSuya, lote } = session ?? {}
  const delLote = lote?.carpeta
  const limpiar = useCallback(
    (primero: string) =>
      sinCarpeta(primero, { cwd, carpeta: laSuya, lote: delLote ? ({ carpeta: delLote } as typeof lote) : undefined }),
    [cwd, laSuya, delLote]
  )
  const navegador = useNavegadorAbierto(id)
  if (!session) return <div className="empty">{fallo ? `No se pudo abrir este hilo: ${fallo}` : 'Cargando…'}</div>
  const subagente = abierto?.sesion === session.id ? abierto.id : undefined
  const trabaja = session.running || !!session.background?.length
  // Donde deja sus archivos, como `folderOf` en el servidor: la carpeta de su video o, sin etapas, donde trabaja su card.
  const suya = card?.etapas?.length ? (session.carpeta ?? session.lote?.carpeta) : undefined
  const carpeta = suya ? `${session.cwd}/${suya}` : session.cwd
  const head = (extra?: ReactNode) => (
    <header className="session-head">
      <span className="session-icon">
        <Icon icon={deImagen ? 'imagen' : (card?.icon ?? '•')} />
      </span>
      <NombreDelHilo key={session.id} session={session} />
      <span className="spacer" />
      <GastoDelHilo totals={totals} />
      {/* El símbolo del agente del hilo: pide una mejora sobre él. Solo el símbolo: el encabezado de un video va justo. */}
      <button
        className="pedir-mejora solo"
        title={`Pedir una mejora: ¿algo no salió como esperabas? ${NOMBRE_AGENTE[proveedorDe(session.model)]} te ayuda a decirlo`}
        aria-label="Pedir una mejora"
        onClick={() => pedirMejora({ hilo: session.id })}
      >
        <MarcaAgente de={proveedorDe(session.model)} />
      </button>
      {extra}
      {!deImagen && <BotonNavegador hilo={session.id} trabajando={trabaja} />}
    </header>
  )
  const chat = (bloqueo?: string, etapa?: string, estudio?: IrAlEstudio) => (
    <>
      <Timeline
        key={`timeline:${session.id}`}
        running={session.running}
        background={session.background ?? SIN_TAREAS}
        sessionId={session.id}
        proveedor={proveedorDe(session.model)}
        etapa={etapa}
        carpeta={carpeta}
        estudio={estudio}
        subagente={subagente}
        onSubagente={onSubagente}
        onResponder={onResponder}
        acciones={bloqueo ? undefined : acciones}
        limpiar={limpiar}
      />
      {/* Oculto y no quitado: guarda lo que escribías, y una cita del subagente le llega. */}
      <div className="session-composer" hidden={!!subagente}>
        {deImagen && session.imagenEstudio && (
          <p className="muted small historial-imagen-aviso">
            Este chat es de una imagen: <a href={rutaEditorImagen(session.imagenEstudio)}>ábrela en el editor</a> para
            pedirle otro cambio.
          </p>
        )}
        {session.pendiente && (
          <div className="queue">
            <div className="queued">
              <span className="muted small">{session.lote?.pausa ? 'Lote en pausa' : 'En espera'}</span>
              <span className="queued-text" title={session.lote?.pausa}>
                {session.lote?.pausa ??
                  `Video ${session.lote?.n} de ${session.lote?.de}: empieza solo cuando haya sitio en la máquina.`}
              </span>
              {session.lote?.pausa && (
                <Pedir
                  ruta={`/api/lotes/${session.lote.id}/seguir`}
                  title="Los que esperan vuelven a arrancar cuando haya sitio"
                >
                  Seguir con el lote
                </Pedir>
              )}
              <Pedir ruta={`/api/sessions/${session.id}/empezar`} title="Que este empiece ya, sin esperar su turno">
                Empezar ya
              </Pedir>
            </div>
          </div>
        )}
        {bloqueo && (
          <div className="queue">
            <div className="queued">
              <span className="muted small">Falta un archivo</span>
              <span className="queued-text" title={bloqueo}>
                {bloqueo}
              </span>
            </div>
          </div>
        )}
        {/* Lo elegido en el video: el mensaje lo lleva como datos. */}
        {esDeEstudio(card) && <ReferenciaVideo sessionId={session.id} bloqueo={bloqueo} />}
        {deImagen ? null : (
          <Composer
            key={`composer:${session.id}`}
            bloqueo={bloqueo}
            models={models.filter((m) => proveedorDe(m.id) === proveedorDe(session.model))}
            initial={{ model: session.model, effort: session.effort }}
            running={session.running}
            background={!!session.background?.length}
            lockModel={!!session.background?.length}
            context={totals.context}
            flow={{ videos: totals.flowVideos, creditos: totals.flowCreditos }}
            onCompactar={() => api(`/api/sessions/${session.id}/compactar`, {})}
            placeholder="Responde, pide un cambio, pega una imagen o suelta un archivo…"
            draft={leerRespuesta(session.id)}
            onDraft={(d) => guardarRespuesta(session.id, d)}
            onChoice={(c) => api(`/api/sessions/${session.id}/model`, c).then(() => elegidoAMano(c))}
            onUltimo={() => ultimoMensaje(eventos.lista(session.id), limpiar)}
            alCampo={alCampo}
            onStop={() => api(`/api/sessions/${session.id}/stop`, {})}
            onSend={(text, _choice, images) =>
              mandar(session.id, { text, images }).then(() => olvidarEnviado(session.id, text, images))
            }
          />
        )}
      </div>
    </>
  )
  // Un estilo de video se ve en el estudio, siempre con el mismo marco.
  if (esDeEstudio(card)) return <Estudio key={session.id} session={session} card={card!} head={head} chat={chat} /> // panel de etapas
  // Lo que deja un hilo de Ideas se ve en la sección, en la carpeta de su canal (su `cwd`).
  const canal =
    card?.id === IDEAS_CARD.id || card?.id === CANAL_CARD.id
      ? session.cwd.split(/[\\/]/).filter(Boolean).pop()
      : undefined // ideas
  return (
    <div className={deImagen ? 'session historial-imagen' : 'session'}>
      {head(
        canal && (
          <button className="ghost small" onClick={() => go({ kind: 'ideas', canalId: canal })}>
            Ver en Ideas
          </button>
        )
      )}
      {/* El chat no cambia de sitio al abrir el navegador: no se vuelve a montar. */}
      <div className="session-cuerpo">
        <div className="session-chat">{chat()}</div>
        {navegador && !deImagen && <PanelNavegador hilo={session.id} trabajando={trabaja} />}
      </div>
    </div>
  )
})
