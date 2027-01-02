import { useEffect, useRef, useState } from 'react'
import { bienvenidaPendiente } from './Bienvenida'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'
import { rico, useIdioma, useTextos } from './idioma'
import { emitir, escuchar } from './senales'
import { recordar } from './recordado'
import './Novedades.css'

/**
 * La guía de lo nuevo de una versión (`web/public/novedades/<VERSION>.html`, una página animada con «Siguiente»): sale
 * una sola vez, a toda la pantalla, al abrir la app instalada (`window.hermit`) después de actualizar. Quien instala de
 * cero tiene la bienvenida y no la ve. La guía avisa que terminó con `postMessage`; también se cierra con la X, Escape o
 * un clic fuera.
 * «Ver novedades» en Opciones la abre de nuevo, también en el navegador de desarrollo.
 * Para la guía de otra versión: su página en `web/public/novedades/`, su número aquí y si tiene la inglesa
 * (`<VERSION>.en.html`); sin ella, en inglés sale la española.
 */
const VERSION = '0.9.0'
/** Las versiones que ya enseñaron esta misma guía: a quien la vio en ellas no le vuelve a salir. */
const YA_LA_TRAIAN: string[] = []
const EN_INGLES: boolean = true
const VISTA = 'hermit-novedades-vistas'
export const abrirNovedades = () => emitir('novedades-abrir')

const vista = () => {
  try {
    return [VERSION, ...YA_LA_TRAIAN].includes(localStorage.getItem(VISTA) ?? '')
  } catch {
    return true
  }
}
const marcar = () => recordar(VISTA, VERSION)

/** Si la guía va a salir al abrir Hermit. */
export const novedadesPendiente = () => !!window.hermit && !vista() && !bienvenidaPendiente()

export function Novedades() {
  const t = useTextos('marco')
  const base = useTextos('base')
  const idioma = useIdioma()
  const pagina = EN_INGLES && idioma === 'en' ? `${VERSION}.en` : VERSION
  const [abierta, setAbierta] = useState(() => {
    if (!window.hermit || vista()) return false
    // Instaló de cero: lo nuevo para ella es todo, y eso lo cuenta la bienvenida.
    if (bienvenidaPendiente()) return (marcar(), false)
    return true
  })
  const marco = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    return escuchar('novedades-abrir', () => setAbierta(true))
  }, [])

  useEffect(() => {
    if (!abierta) return
    const alMensaje = (e: MessageEvent) => {
      if (e.source === marco.current?.contentWindow && e.data === 'hermit-novedades-cerrar') cerrar()
    }
    addEventListener('message', alMensaje)
    return () => removeEventListener('message', alMensaje)
  }, [abierta])

  function cerrar() {
    marcar()
    setAbierta(false)
  }

  if (!abierta) return null
  return (
    <Dialogo titulo={t.novedades(VERSION)} clase="novedades" onCerrar={cerrar}>
      <span className="nov-sello">
        <img src="/icon.svg" alt="" />
        {rico(t.novedadesSello(VERSION), { b: (x) => <b>{x}</b> })}
      </span>
      <iframe
        ref={marco}
        className="nov-marco"
        src={`/novedades/${pagina}.html`}
        title={t.novedadesGuia(VERSION)}
        allow="autoplay"
        onLoad={() => marco.current?.focus()}
      />
      <button className="nov-cerrar" onClick={cerrar} aria-label={base.cerrar} title={t.cerrarEsc}>
        <Icono de="cerrar" />
      </button>
    </Dialogo>
  )
}
