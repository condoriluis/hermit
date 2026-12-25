import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { CambiosTurno } from '../../shared/types'
import { ErrorApi } from './api'
import { useEscenasDelEditor } from './contexto-estudio'
import { type AccionTurno, mensajeParaDeshacer, pedirAlServidor } from './deshacer-turno'
import { aDonde, type Cosa, type Lugar, QUE_CAMBIO, type Resumen, resumirCambios, type Sitios } from './fin-de-turno'
import type { AccionesHilo } from './MensajeUsuario'
import { emitir } from './senales'
import { toast } from './Toast'

/** Lo que el estudio enseña y cómo ir. Las escenas las dice el Editor (`contexto-estudio.ts`). */
export interface IrAlEstudio extends Omit<Sitios, 'escenas'> {
  ir(l: Lugar): void
}

/**
 * Lo que cambió en la carpeta durante un turno, debajo de su fin: en una frase (`fin-de-turno.ts`), con un botón en lo que
 * tiene sitio en el estudio, y la lista de archivos al pedirla. Solo se dibuja si llegó la lista: sin ella no cambió nada o
 * no se sabe. Fuera del estudio, sus cosas van sin botones. Con `acciones` (las lleva solo la del último turno de un hilo
 * que se puede contestar), deja deshacerlo.
 */
export const FinDeTurno = memo(function FinDeTurno({
  cambios,
  escenas,
  sessionId = '',
  estudio,
  acciones
}: {
  cambios: CambiosTurno
  escenas?: string[]
  sessionId?: string
  estudio?: IrAlEstudio
  acciones?: AccionesHilo
}) {
  const [abierta, setAbierta] = useState(false)
  const delEditor = useEscenasDelEditor(sessionId)
  const r = useMemo(
    () => resumirCambios(cambios, escenas, estudio && { ...estudio, escenas: delEditor }),
    [cambios, escenas, estudio, delEditor]
  )
  const n = cambios.lista.length + r.mas
  if (!cambios.lista.length) return null
  const mas = r.mas > 0 && `y ${r.mas} más`
  return (
    <section className="fin-turno" aria-label="Lo que cambió en la carpeta">
      {r.cambio.length > 0 && <Cosas titulo="Cambió en la carpeta" cosas={r.cambio} mas={mas} ir={estudio?.ir} />}
      {r.borrado.length > 0 && (
        <Cosas titulo="Se borró de la carpeta" cosas={r.borrado} mas={!r.cambio.length && mas} ir={estudio?.ir} />
      )}
      <div className="fin-pie">
        <span className="fin-avisos">{r.avisos}</span>
        <button className="link fin-ver" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
          {abierta ? 'Ocultar la lista' : n === 1 ? 'Ver el archivo' : `Ver los ${n} archivos`}
        </button>
        {acciones && cambios.deshacer && (
          <Deshacer cambios={cambios} resumen={r} sessionId={sessionId} acciones={acciones} />
        )}
      </div>
      {abierta && (
        <ul className="fin-lista">
          {cambios.lista.map((c) => (
            <li key={c.ruta}>
              <span>{QUE_CAMBIO[c.que]}</span>
              <span>{c.ruta}</span>
            </li>
          ))}
          {mas && <li>{mas}</li>}
        </ul>
      )}
    </section>
  )
})

/** Cuánto no se atiende el botón tras cambiar de nombre: el segundo de dos clics caería en «Rehacer» sin quererlo. */
const RESPIRO = 600

/** Lo que contestó el servidor a la última vez que se pulsó. */
type Dicho = {
  /** La lista que se veía al pulsar: si ya llegó otra, dice ella cómo quedó. */
  de: CambiosTurno
  /** Lo que se puede hacer ahora. */
  accion: AccionTurno
  hecho?: boolean
  aviso?: string
  fallo?: string
  /** Contestó que no se puede: queda pedírselo al agente. */
  negado?: boolean
}

/**
 * «Deshacer» el turno, «Rehacer» o, si no se puede, «Pedir que lo deshaga», con el motivo que da el servidor. Es siempre el
 * mismo botón, y no se apaga mientras espera: así no pierde el foco del teclado al cambiar de nombre.
 */
function Deshacer({
  cambios,
  resumen,
  sessionId,
  acciones
}: {
  cambios: CambiosTurno
  resumen: Resumen
  sessionId: string
  acciones: AccionesHilo
}) {
  const [espera, setEspera] = useState<AccionTurno>()
  const [dicho, setDicho] = useState<Dicho>()
  const idTexto = useId()
  const puesta = useRef(false)
  useEffect(() => {
    puesta.current = true
    return () => void (puesta.current = false)
  }, [])

  const { deshacer } = cambios
  const delServidor = deshacer && 'accion' in deshacer ? deshacer.accion : undefined
  const motivo = deshacer && 'motivo' in deshacer ? deshacer.motivo : undefined
  // Lo que contestó vale hasta que llega la lista nueva, que viene por otro camino y puede tardar más.
  const suyo = dicho?.de === cambios ? dicho : undefined
  const accion = motivo ? undefined : (suyo?.accion ?? delServidor)
  const hecho = dicho?.hecho && dicho.accion === accion ? dicho : undefined

  // Se deshizo sin que llegara la respuesta, o desde otra ventana: la copia del Inspector tampoco vale.
  const antes = useRef(delServidor)
  useEffect(() => {
    if (antes.current !== delServidor) emitir('edicion', sessionId)
    antes.current = delServidor
  }, [delServidor, sessionId])

  const nombre = espera
    ? espera === 'deshacer'
      ? 'Deshaciendo…'
      : 'Rehaciendo…'
    : accion === 'deshacer'
      ? 'Deshacer'
      : accion
        ? 'Rehacer'
        : 'Pedir que lo deshaga'
  const cambioDeNombre = useRef({ nombre, cuando: -RESPIRO })
  useLayoutEffect(() => {
    if (cambioDeNombre.current.nombre !== nombre) cambioDeNombre.current = { nombre, cuando: performance.now() }
  }, [nombre])

  const pedirAlAgente = () => acciones.editar({ text: mensajeParaDeshacer(resumen), images: [] })

  async function pulsar() {
    if (espera || performance.now() - cambioDeNombre.current.cuando < RESPIRO) return
    if (!accion) return pedirAlAgente()
    setEspera(accion)
    setDicho(suyo && { de: suyo.de, accion: suyo.accion })
    try {
      const r = await pedirAlServidor(sessionId, cambios.turno, accion)
      if (puesta.current) setDicho({ de: cambios, accion: r.accion, hecho: true, aviso: r.aviso })
      else if (r.aviso)
        toast.info(accion === 'deshacer' ? 'Se deshizo el turno' : 'Se rehízo el turno', { descripcion: r.aviso })
    } catch (e) {
      const fallo = mensaje(e)
      if (!puesta.current)
        toast.error(accion === 'deshacer' ? 'No se pudo deshacer el turno' : 'No se pudo rehacer el turno', {
          descripcion: fallo
        })
      else setDicho({ ...hecho, de: cambios, accion, fallo, negado: e instanceof ErrorApi && e.status === 409 })
    } finally {
      setEspera(undefined)
    }
  }

  const texto =
    motivo ??
    (accion === 'rehacer'
      ? 'Se deshizo: la edición del video está como antes de este turno.'
      : hecho
        ? 'Se rehízo: la edición del video está como la dejó este turno.'
        : '')
  // Mientras espera se queda lo de antes: si se vaciara, al fallar se oiría otra vez lo que ya se dijo.
  const visible = useRef('')
  if (!espera) visible.current = [texto, hecho?.aviso].filter(Boolean).join(' ')
  return (
    <>
      <button
        type="button"
        className="link fin-ver"
        aria-disabled={!!espera}
        aria-describedby={idTexto}
        // Enter apretado es una sola vez.
        onKeyDown={(e) => e.repeat && e.preventDefault()}
        onClick={pulsar}
      >
        {nombre}
      </button>
      {suyo?.negado && accion === 'deshacer' && (
        <button type="button" className="link fin-ver" onClick={pedirAlAgente}>
          Pedir que lo deshaga
        </button>
      )}
      <span id={idTexto} className="fin-dice" role="status">
        {visible.current}
      </span>
      {suyo?.fallo && (
        <span className="fin-dice bad" role="alert">
          {suyo.fallo}
        </span>
      )}
    </>
  )
}

function Cosas({
  titulo,
  cosas,
  mas,
  ir
}: {
  titulo: string
  cosas: Cosa[]
  mas: string | false
  ir?(l: Lugar): void
}) {
  return (
    <p className="fin-cosas">
      <span className="fin-titulo">{titulo}:</span>
      {cosas.map(({ texto, lugar }, i) => (
        <span key={i} className="fin-cosa">
          {lugar && ir ? (
            <button title={aDonde(lugar)} onClick={() => ir(lugar)}>
              {texto}
            </button>
          ) : (
            <span title={texto}>{texto}</span>
          )}
        </span>
      ))}
      {mas && <span className="fin-cosa">{mas}</span>}
    </p>
  )
}
