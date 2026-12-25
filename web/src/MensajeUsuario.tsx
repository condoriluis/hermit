import { type ReactNode, useEffect, useState } from 'react'
import { mensaje as porQue } from '../../shared/errores.ts'
import type { Entrega } from '../../shared/types'
import { type Escrito, TEXTO_MARCA } from './composer-teclas'
import { Icono, type NombreIcono } from './Iconos'
import { useIdioma, useTextos } from './idioma'
import { textos } from './textos/index'
import { toast } from './Toast'

/** Debajo de un mensaje mandado a mitad del turno: cuándo lo leerá el agente, mientras no lo haya leído (`marcas`). */
export function MarcaMensaje({ entrega }: { entrega: Entrega }) {
  useIdioma()
  return (
    <span className="user-marca">
      <Icono de={entrega === 'enviado' ? 'palomita' : 'hilo'} />
      {TEXTO_MARCA[entrega]}
    </span>
  )
}

/**
 * Lo que se puede hacer con un mensaje tuyo, además de copiarlo. `editar` lo vuelve a poner en el campo (`Composer.tsx`) y
 * `reenviar` lo manda como uno nuevo (`mandar.ts`). Un hilo que no se puede contestar no las tiene.
 */
export interface AccionesHilo {
  editar(m: Escrito): void
  reenviar(m: Escrito): Promise<unknown>
}

/** Un botón de los que salen al pasar el ratón o con el teclado, sobre el hueco del mensaje: no mueven el texto. */
function Boton(props: { icono: NombreIcono; nombre: string; titulo?: string; onClick(): void; children?: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.nombre}
      title={props.titulo ?? props.nombre}
      // Un doble clic, o Enter apretado, es una sola vez: reenviar no manda dos.
      onKeyDown={(e) => e.repeat && e.preventDefault()}
      onClick={(e) => e.detail < 2 && props.onClick()}
    >
      <Icono de={props.icono} />
      {props.children}
    </button>
  )
}

function Copiar({ texto }: { texto: string }) {
  const t = useTextos('chat')
  const { copiar: nombre } = useTextos('base')
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (!copiado) return
    const reloj = setTimeout(() => setCopiado(false), 1500)
    return () => clearTimeout(reloj)
  }, [copiado])
  async function copiar() {
    try {
      // Sin permiso, o fuera de una página segura, no hay portapapeles.
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
    } catch {
      toast.error(textos('chat').sinCopiar, { descripcion: textos('chat').sinCopiarAyuda })
    }
  }
  return (
    <Boton
      icono={copiado ? 'palomita' : 'copiar'}
      nombre={nombre}
      titulo={copiado ? t.copiado : nombre}
      onClick={copiar}
    >
      <span className="solo-lector" role="status">
        {copiado && t.copiado}
      </span>
    </Boton>
  )
}

/** Copiar, editar y mandar otra vez un mensaje tuyo. Sin `acciones`, solo copiar. */
export function AccionesMensaje({ mensaje, acciones }: { mensaje: Escrito; acciones?: AccionesHilo }) {
  const t = useTextos('chat')
  const [fallo, setFallo] = useState('')
  const hayTexto = !!mensaje.text.trim()
  if (!hayTexto && !(acciones && mensaje.images.length)) return null
  return (
    <>
      <span className="msg-acciones">
        {hayTexto && <Copiar texto={mensaje.text} />}
        {acciones && (
          <>
            <Boton icono="lapiz" nombre={t.editar} titulo={t.editarAyuda} onClick={() => acciones.editar(mensaje)} />
            <Boton
              icono="recargar"
              nombre={t.mandarOtraVez}
              onClick={() => {
                setFallo('')
                acciones.reenviar(mensaje).catch((e) => setFallo(porQue(e)))
              }}
            />
          </>
        )}
      </span>
      {fallo && (
        <span className="bad small" role="alert">
          {fallo}
        </span>
      )}
    </>
  )
}

/** Copiar una respuesta del agente, en su Markdown, con las opciones que propuso como lista. */
export function CopiarRespuesta({ texto, opciones }: { texto: string; opciones?: string[] }) {
  const lista = opciones?.map((o) => `- ${o}`).join('\n')
  return (
    <span className="msg-copiar">
      <Copiar texto={[texto, lista].filter(Boolean).join('\n\n')} />
    </span>
  )
}
