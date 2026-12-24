import type { Entrega } from '../../shared/types'
import { TEXTO_MARCA } from './composer-teclas'
import { Icono } from './Iconos'

/** Debajo de un mensaje mandado a mitad del turno: cuándo lo leerá el agente, mientras no lo haya leído (`marcas`). */
export function MarcaMensaje({ entrega }: { entrega: Entrega }) {
  return (
    <span className="user-marca">
      <Icono de={entrega === 'enviado' ? 'palomita' : 'hilo'} />
      {TEXTO_MARCA[entrega]}
    </span>
  )
}
