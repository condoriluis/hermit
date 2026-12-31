import { useEffect, useRef, useState } from 'react'
import type { Card, EstadoVoz, ProveedorVoz, VozApi } from '../../shared/types'
import { lineaVoz, MOTORES, motorDe } from '../../shared/voz'
import { idioma, type IdiomaPieza } from '../../shared/idioma'
import { api, subirArchivo } from './api'
import { Picker } from './Composer'
import { ElegirVoz, itemsDeVoz } from './ElegirVoz'
import { rico, useIdioma, useTextos } from './idioma'
import { Logo } from './Logos'
import { recordado, recordar } from './recordado'
import { textos } from './textos'

/**
 * La voz en la interfaz (`server/voz/`): conectar la cuenta de Google para AI Studio y poner las llaves de Fish Audio y
 * ElevenLabs (Opciones → Voz) y, en el compositor de un video, elegir entre mandar tu voz o que el agente la genere con
 * una de ellas. Lo elegido va en la línea `Voz:` del primer mensaje (`lineaVoz`, `shared/voz.ts`).
 */

/** El estado para la app: sus errores, en el idioma de ahora. Sin `para`, el servidor los dice como al agente. */
const ESTADO = '/api/voz?para=persona'

/**
 * El estado de la voz. Mientras esperas en Edge (o Chrome), se vuelve a preguntar cada 2 s. `pieza`: para qué son las
 * voces, por su idioma o por su hilo; en inglés se ofrecen las que hablan inglés.
 */
export function useVoz(pieza: { idioma?: IdiomaPieza; hilo?: string } = {}) {
  const suya = pieza.idioma === 'en' ? 'idioma=en' : pieza.hilo ? `hilo=${encodeURIComponent(pieza.hilo)}` : ''
  const ruta = (r: string) => (suya ? `${r}${r.includes('?') ? '&' : '?'}${suya}` : r)
  const [guardado, setEstado] = useState<EstadoVoz>()
  // Recién cambiado el idioma de la pieza, el de antes no vale: tiene otras voces.
  const estado = pieza.hilo || (guardado?.idioma === 'en') === (pieza.idioma === 'en') ? guardado : undefined
  const [error, setError] = useState<string>()
  const enIdioma = useIdioma()
  const recibir = (p: Promise<EstadoVoz>) =>
    p.then(
      (e) => (setEstado(e), setError(undefined)),
      (e: Error) => setError(e.message)
    )
  // También al cambiar de idioma: el estado trae errores escritos. Y al cambiar el de la pieza: otras voces, y lo que
  // llegue tarde de las de antes no cuenta.
  useEffect(() => {
    let vivo = true
    api<EstadoVoz>(ruta(ESTADO)).then(
      (e) => vivo && (setEstado(e), setError(undefined)),
      (e: Error) => vivo && setError(e.message)
    )
    return () => {
      vivo = false
    }
  }, [enIdioma, suya])
  useEffect(() => {
    if (!estado?.conectando) return
    const t = setInterval(() => void recibir(api(ruta(ESTADO))), 2000)
    return () => clearInterval(t)
  }, [estado?.conectando, suya])
  /** Lo de Fish Audio y ElevenLabs: devuelve la promesa y falla si falla, para que su fila diga por qué. */
  const aProveedor = (p: Promise<EstadoVoz>) => p.then((e) => void setEstado(e))
  return {
    estado,
    error: error ?? estado?.error,
    conectar: () => void recibir(api(ruta('/api/voz/conectar'), {})),
    // Devuelve la promesa, y falla si falla, para el aviso de Google Flow; el error queda también aquí.
    desconectar: () =>
      api<EstadoVoz>(ruta('/api/voz/desconectar'), {}).then(
        (e) => void (setEstado(e), setError(undefined)),
        (x: Error) => {
          setError(x.message)
          throw x
        }
      ),
    llave: (p: ProveedorVoz, llave: string | null) => aProveedor(api(ruta(`/api/voz/${p}/llave`), { llave })),
    releer: (p: ProveedorVoz) => aProveedor(api(ruta(`/api/voz/${p}/voces`), {})),
    /** Clona tu voz y devuelve el estado nuevo, con ella entre las tuyas. */
    clonar: async (p: ProveedorVoz, nombre: string, audio: File): Promise<EstadoVoz> => {
      const q = new URLSearchParams({ nombre, archivo: audio.name })
      const r = await subirArchivo<EstadoVoz>(ruta(`/api/voz/${p}/clonar?${q}`), audio, audio.type || 'audio/wav')
      const error = textos('base').respondio(r.status)
      if (!r.ok) throw new Error(r.datos?.error ?? error)
      // Lo que no es JSON se enseña como el error de la voz, aunque el estado sea bueno.
      const datos = (r.datos ?? { error }) as EstadoVoz
      setEstado(datos)
      return datos
    },
    /** Una voz hallada buscando en la biblioteca de Fish Audio: queda en el menú con su nombre. */
    elegirDeBiblioteca: (p: ProveedorVoz, v: VozApi) => aProveedor(api(ruta(`/api/voz/${p}/elegir`), { voz: v })),
    /** Quita una voz tuya guardada en esta computadora (`tuya-…`), con su grabación. */
    quitarTuya: (p: ProveedorVoz, id: string) => aProveedor(api(ruta(`/api/voz/${p}/quitar`), { id }))
  }
}

export type UsoVoz = ReturnType<typeof useVoz>

const PROVEEDORES: ProveedorVoz[] = ['fish', 'elevenlabs']

/**
 * ¿Se puede generar con esta voz? La de AI Studio, con la cuenta de Google; la de Fish Audio o ElevenLabs, con su llave.
 */
export function vozPosible(e: EstadoVoz | undefined, voz: string): boolean {
  if (!voz || !e) return false
  const { motor } = motorDe(voz)
  return motor === 'ai-studio' ? !!e.cuenta : !!e.motores?.[motor]?.llave
}

/** El nombre con que se ve una voz: el de AI Studio tal cual; el de los demás, el de su biblioteca (o el que elegiste). */
export function nombreDeVoz(e: EstadoVoz | undefined, voz: string): string {
  const { motor, id } = motorDe(voz)
  if (motor === 'ai-studio') return voz
  return e?.motores?.[motor]?.voces.find((v) => v.id === id)?.nombre ?? id
}

/** «Fola · AI Studio», «Mi voz · Fish Audio». */
const etiqueta = (e: EstadoVoz | undefined, voz: string, nombre?: string) => {
  const { motor, id } = motorDe(voz)
  if (motor === 'ai-studio') return `${voz} · AI Studio`
  const suyo = nombreDeVoz(e, voz)
  // Mientras no se sepa su nombre, solo el motor: su clave no dice nada.
  const visto = suyo !== id ? suyo : (nombre ?? (e && id))
  return visto ? `${visto} · ${MOTORES[motor]}` : MOTORES[motor]
}

/**
 * El menú «Voz» del compositor de un video: mandarla tú (o la que hace el estilo, `propia`) o una voz de AI Studio,
 * Fish Audio o ElevenLabs. Sin cuenta de Google, ofrece conectarla. `valor`: la voz elegida, vacía si la mandas tú; se ve
 * la misma aunque su servicio no haya contestado o no se pueda usar (eso lo dice `Encargo.tsx`). `nombre`: el que tenía al
 * elegirla.
 * La música de fondo va aparte, en el compositor (`SelectorMusica`, `AppNuevo.tsx`).
 */
export function SelectorVoz({
  card,
  voz,
  valor,
  nombre,
  onCambio
}: {
  card: Card
  voz: UsoVoz
  valor: string
  nombre?: string
  onCambio(voz: string): void
}) {
  const t = useTextos('voz')
  if (card.voz === false) return null
  const e = voz.estado
  const propia = card.voz?.propia ?? t.laMandoYo
  const label = e?.conectando
    ? t.vozEntrando(e.navegador)
    : valor
      ? t.vozElegida(etiqueta(e, valor, nombre))
      : voz.error
        ? t.vozElegida(voz.error)
        : t.vozPropia(propia)
  return (
    <ElegirVoz
      voz={voz}
      etiqueta={label}
      valor={valor}
      propia={propia}
      deshabilitado={!e || e.conectando}
      onCambio={onCambio}
    />
  )
}

/** La última voz que se eligió para generar desde un hilo ya empezado. */
const ULTIMA = 'voz-hilo'

/**
 * En la etapa que espera tu voz (`Etapas.tsx`): en vez de grabarla, que el agente la genere con una voz de AI Studio,
 * Fish Audio o ElevenLabs. Sin ninguna conectada, ofrece conectar Google ahí mismo. `onGenerar` recibe el mensaje para
 * el agente, con la línea `Voz:`.
 */
export function GenerarVoz({ hilo, onGenerar }: { hilo: string; onGenerar(texto: string): Promise<void> }) {
  const t = useTextos('voz')
  const voz = useVoz({ hilo })
  const e = voz.estado
  // La de los videos en inglés se recuerda aparte.
  const ultima = e?.idioma === 'en' ? `${ULTIMA}-en` : ULTIMA
  const [cambiada, setElegida] = useState<string>()
  const elegida = cambiada ?? recordado(ultima) ?? ''
  const [mandando, setMandando] = useState(false)
  if (!e) return null
  const conApi = PROVEEDORES.some((p) => e.motores?.[p]?.llave && e.motores[p].voces.length)
  // La guardada solo vale si se puede usar; si no, la primera que haya.
  const primera = itemsDeVoz(e)[0]?.valor ?? ''
  const valor = vozPosible(e, elegida) ? elegida : primera
  if (!e.cuenta && !conApi)
    return (
      <div className="generar-voz">
        <span>{t.queLaGenere}</span>
        <button className="ghost small" disabled={e.conectando} onClick={voz.conectar}>
          {e.conectando ? t.entraEnVentana(e.navegador) : t.conectarGoogle}
        </button>
        {voz.error && !e.conectando && <span className="bad small">{voz.error}</span>}
      </div>
    )
  return (
    <div className="generar-voz">
      <span>{t.queLaGenereCon}</span>
      <ElegirVoz
        voz={voz}
        etiqueta={valor ? t.vozElegida(etiqueta(e, valor)) : t.voz}
        valor={valor}
        onCambio={(x) => (recordar(ultima, x), setElegida(x))}
      />
      <button
        className="primary small"
        disabled={!valor || mandando}
        onClick={() => {
          setMandando(true)
          // Lo lee el agente: siempre en español.
          void onGenerar(`No la voy a grabar: genérala tú.\n\n${lineaVoz({}, valor, nombreDeVoz(e, valor))}`).finally(
            () => setMandando(false)
          )
        }}
      >
        {mandando ? t.pidiendola : t.generarLaVoz}
      </button>
    </div>
  )
}

/**
 * Opciones → Voz: la cuenta de Google con que Hermit genera las voces en AI Studio y las llaves de Fish Audio y
 * ElevenLabs. `voz` es el de Opciones, que comparte con Google Flow.
 */
export function VozOpciones({ voz }: { voz: UsoVoz }) {
  const t = useTextos('voz')
  const e = voz.estado
  return (
    <>
      <div className="item">
        <div className="fila">
          <Logo de="gemini" />
          <div className="fila-nombre">
            <strong>Google AI Studio</strong>
            <span>{e?.cuenta ? t.studioListo(e.voces.length, e.enFila) : t.studioPara(e?.navegador ?? 'Edge')}</span>
          </div>
          {e?.conectando ? (
            <span className="estado moviendo">{t.entraEnVentana(e.navegador)}</span>
          ) : e?.cuenta ? (
            <Picker
              className="acciones"
              label={<span className="estado">{e.cuenta}</span>}
              value=""
              groups={[
                {
                  label: t.cuenta,
                  options: [
                    { value: 'conectar', label: t.volverAConectar },
                    { value: 'desconectar', label: t.desconectar }
                  ]
                }
              ]}
              onChange={(q) => (q === 'desconectar' ? void voz.desconectar().catch(() => {}) : voz.conectar())}
            />
          ) : (
            e && (
              <button className="primary" onClick={voz.conectar}>
                {t.conectarGoogle}
              </button>
            )
          )}
        </div>
        {e?.conectando && <p className="muted small fila-extra">{t.entrandoAyuda(e.navegador)}</p>}
        {voz.error && !e?.conectando && <p className="bad small fila-extra">{voz.error}</p>}
      </div>
      {PROVEEDORES.map((p) => (
        <ProveedorOpciones key={p} p={p} voz={voz} />
      ))}
    </>
  )
}

/** Dónde se saca la llave de cada proveedor. Para qué es y qué cuesta lo dice `proveedores`, en los textos. */
const LLAVES: Record<ProveedorVoz, string> = {
  fish: 'https://fish.audio/app/api-keys/',
  elevenlabs: 'https://elevenlabs.io/app/settings/api-keys'
}

/** Fish Audio o ElevenLabs en Opciones → Voz: poner la llave (se prueba antes de guardarla), clonar tu voz y releer sus voces. */
function ProveedorOpciones({ p, voz }: { p: ProveedorVoz; voz: UsoVoz }) {
  const t = useTextos('voz')
  const base = useTextos('base')
  const m = voz.estado?.motores?.[p]
  const de = t.proveedores[p]
  const [pegando, setPegando] = useState(false)
  const [llave, setLlave] = useState('')
  const [clonando, setClonando] = useState(false)
  // Sin tocarlo, el nombre de siempre en el idioma de ahora.
  const [escrito, setNombre] = useState<string>()
  const nombre = escrito ?? t.miVoz
  const [haciendo, setOcupado] = useState<'leyendo' | 'quitando' | 'probando' | 'clonando'>()
  const ocupado = haciendo && t[haciendo]
  const [error, setError] = useState('')
  const archivo = useRef<HTMLInputElement>(null)

  const hacer = (que: typeof haciendo, promesa: Promise<unknown>) => {
    setOcupado(que)
    setError('')
    return promesa
      .then(
        () => true,
        (x: Error) => (setError(x.message), false)
      )
      .finally(() => setOcupado(undefined))
  }
  const tuyas = m?.voces.filter((v) => v.propia).length ?? 0
  // Con el plan gratis (ElevenLabs), qué no deja: las de su biblioteca y clonar; y cuántas letras del mes quedan.
  const dePago = m?.voces.filter((v) => v.bloqueo).length ?? 0
  const plan = m?.plan?.gratis
    ? [
        t.planGratis,
        m.plan.letras &&
          t.letrasDelMes(
            Math.max(0, m.plan.letras.limite - m.plan.letras.usadas).toLocaleString(idioma()),
            m.plan.letras.limite.toLocaleString(idioma())
          ),
        dePago && t.cuantasDePago(dePago),
        !m.plan.clonar && t.clonarEsDePago
      ].filter(Boolean)
    : []

  return (
    <div className="item">
      <div className="fila">
        <Logo de={p} nombre={MOTORES[p]} />
        <div className="fila-nombre">
          <strong>{MOTORES[p]}</strong>
          <span>{m?.llave ? t.enElMenu(m.voces.length, tuyas) : de.para}</span>
          {plan.length > 0 && <span className="falta">{plan.join(' · ')}</span>}
        </div>
        {!voz.estado ? null : m?.llave ? (
          <Picker
            className="acciones"
            label={<span className="estado mono">{ocupado || `…${m.llave}`}</span>}
            value=""
            disabled={!!ocupado}
            groups={[
              {
                label: MOTORES[p],
                options: [
                  { value: 'clonar', label: t.clonarOpcion },
                  { value: 'releer', label: t.releer },
                  { value: 'cambiar', label: t.cambiarLlave },
                  { value: 'ver', label: t.verLlaves },
                  { value: 'quitar', label: base.quitar }
                ]
              }
            ]}
            onChange={(q) => {
              if (q === 'clonar') setClonando(true)
              if (q === 'releer') void hacer('leyendo', voz.releer(p))
              if (q === 'cambiar') setPegando(true)
              if (q === 'ver') window.open(LLAVES[p], '_blank', 'noreferrer')
              if (q === 'quitar') void hacer('quitando', voz.llave(p, null))
            }}
          />
        ) : (
          !pegando && (
            <button className="primary" onClick={() => setPegando(true)}>
              {t.anadirLlave}
            </button>
          )
        )}
      </div>
      {pegando && (
        <form
          className="fila-extra"
          onSubmit={(ev) => {
            ev.preventDefault()
            if (llave.trim())
              void hacer('probando', voz.llave(p, llave)).then((ok) => ok && (setPegando(false), setLlave('')))
          }}
        >
          <div className="opcion-fila">
            <input
              type="password"
              autoFocus
              placeholder={t.pegaLlave}
              value={llave}
              onChange={(ev) => setLlave(ev.target.value)}
              autoComplete="off"
            />
            <button className="primary" disabled={!!ocupado || !llave.trim()}>
              {ocupado || base.guardar}
            </button>
            <button type="button" className="ghost" onClick={() => (setPegando(false), setLlave(''))}>
              {base.cancelar}
            </button>
          </div>
          <p className="muted small">
            {rico(de.ayuda, {
              llaves: (x) => (
                <a href={LLAVES[p]} target="_blank" rel="noreferrer">
                  {x}
                </a>
              )
            })}
          </p>
        </form>
      )}
      {clonando && (
        <form
          className="fila-extra"
          onSubmit={(ev) => {
            ev.preventDefault()
            const f = archivo.current?.files?.[0]
            if (f && nombre.trim())
              void hacer('clonando', voz.clonar(p, nombre.trim(), f)).then((ok) => ok && setClonando(false))
          }}
        >
          <div className="opcion-fila">
            <input placeholder={t.comoSeLlama} value={nombre} onChange={(ev) => setNombre(ev.target.value)} />
            <input ref={archivo} type="file" accept="audio/*,.m4a,.opus" />
            <button className="primary" disabled={!!ocupado || !nombre.trim()}>
              {ocupado || t.clonar}
            </button>
            <button type="button" className="ghost" onClick={() => setClonando(false)}>
              {base.cancelar}
            </button>
          </div>
          <p className="muted small">{t.clonarAyuda(MOTORES[p])}</p>
        </form>
      )}
      {(error || (m?.error && !ocupado)) && <p className="bad small fila-extra">{error || m?.error}</p>}
    </div>
  )
}
