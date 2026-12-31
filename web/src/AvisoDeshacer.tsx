import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dejarVivo, devolverFoco } from './capas'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import './AvisoDeshacer.css'

/**
 * El aviso de «Deshacer» de la biblioteca de Imágenes (`MisImagenes.tsx`): abajo al centro, dice qué se borró y ofrece
 * devolverlo. Dura `segundos`, pero se detiene mientras el ratón o el foco están en él, para que nadie lo pierda a mitad
 * de leerlo. Al vencer o al cerrarlo, `onVencer`: lo borrado va a la papelera del sistema.
 *
 * Va siempre en la página (sin `aviso`, vacío): su región `role=status` ya existe cuando llega el texto, y así los
 * lectores de pantalla lo anuncian. Se dibuja donde quien lo usa lo pone, para que «Deshacer» sea lo siguiente con Tab
 * (en la biblioteca, justo después de la rejilla). Con el visor o un diálogo abierto sigue a mano (`dejarVivo` de
 * `capas.ts`): se ve encima y Tab pasa por él. Ctrl+Z en la página lo atiende quien lo usa. Un `aviso.id` nuevo empieza
 * la cuenta de nuevo. Si se va con el foco dentro, el foco vuelve a donde estaba antes.
 */
export function AvisoDeshacer({
  aviso,
  segundos,
  onDeshacer,
  onVencer
}: {
  aviso: { id: number; texto: string } | null
  segundos: number
  onDeshacer(): void
  onVencer(): void
}) {
  const t = useTextos('imagenes')
  const comunes = useTextos('base')
  const [quieto, setQuieto] = useState(false)
  const conFoco = useRef(false)
  const vencer = useRef(onVencer)
  vencer.current = onVencer
  const id = aviso?.id
  const hay = !!aviso
  const caja = useRef<HTMLFieldSetElement>(null)
  const anuncio = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = caja.current
    if (!hay || !el) return
    const olvidar = dejarVivo(el)
    return () => {
      olvidar()
      if (conFoco.current) devolverFoco(el)
      conFoco.current = false
    }
  }, [hay])
  // Lo que se anuncia, también: borrar desde el visor lo dice con el visor abierto.
  useLayoutEffect(() => (anuncio.current ? dejarVivo(anuncio.current) : undefined), [])
  // Lo que queda de la cuenta, que sigue donde quedó tras una pausa.
  const queda = useRef(segundos * 1000)
  // biome-ignore lint/correctness/useExhaustiveDependencies: un aviso nuevo empieza su cuenta entera.
  useEffect(() => {
    queda.current = segundos * 1000
    setQuieto(false)
  }, [id])
  useEffect(() => {
    if (id === undefined || quieto) return
    const desde = Date.now()
    const reloj = setTimeout(() => vencer.current(), queda.current)
    return () => {
      clearTimeout(reloj)
      queda.current = Math.max(0, queda.current - (Date.now() - desde))
    }
  }, [quieto, id])

  return (
    <>
      <span ref={anuncio} className="aviso-deshacer-oculto" role="status">
        {aviso ? t.anuncioDeshacer(aviso.texto) : ''}
      </span>
      {aviso && (
        <fieldset
          ref={caja}
          className="aviso-deshacer"
          data-quieto={quieto || undefined}
          onPointerEnter={() => setQuieto(true)}
          onPointerLeave={() => setQuieto(false)}
          onFocus={() => {
            conFoco.current = true
            setQuieto(true)
          }}
          onBlur={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
            conFoco.current = false
            setQuieto(false)
          }}
        >
          <legend className="aviso-deshacer-oculto">{t.deshacerBorrado}</legend>
          <Icono de="basura" className="ico aviso-deshacer-icono" />
          <span className="aviso-deshacer-texto" aria-hidden="true">
            {aviso.texto}
          </span>
          <button
            type="button"
            className="aviso-deshacer-boton"
            aria-label={comunes.deshacer}
            aria-keyshortcuts="Control+Z"
            onClick={onDeshacer}
          >
            <Icono de="deshacer" />
            {comunes.deshacer}
            {/* texto-fijo: teclas */}
            <kbd>Ctrl+Z</kbd>
          </button>
          <button
            type="button"
            className="aviso-deshacer-cerrar"
            aria-label={t.cerrarAviso}
            title={comunes.cerrar}
            onClick={onVencer}
          >
            <Icono de="cerrar" />
          </button>
          <span
            key={aviso.id}
            className="aviso-deshacer-cuenta"
            style={{ animationDuration: `${segundos}s` }}
            aria-hidden="true"
          />
        </fieldset>
      )}
    </>
  )
}
