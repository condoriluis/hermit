import { useEffect, useRef, useState } from 'react'
import { clamp } from '../../shared/formato'

/** Los campos que comparten los paneles del Inspector del Editor. */

/** Agarrar un deslizador: `arrastrando` mientras el puntero no se suelta, para que todo el arrastre sea un solo paso de
 *  deshacer. Con el teclado no se agarra: cada tecla es un paso. */
export function useAgarre(alAgarrar: () => void, alSoltar: () => void) {
  const arrastrando = useRef(false)
  const agarrar = () => {
    if (arrastrando.current) return
    arrastrando.current = true
    alAgarrar()
    // En la ventana: el puntero se suelta también fuera del deslizador, o cuando ya se eligió otra cosa.
    const soltar = () => {
      removeEventListener('pointerup', soltar)
      removeEventListener('pointercancel', soltar)
      arrastrando.current = false
      alSoltar()
    }
    addEventListener('pointerup', soltar)
    addEventListener('pointercancel', soltar)
  }
  return { arrastrando, agarrar }
}

/** Un número que se escribe: se aplica con Enter o al salir, las flechas lo suben y lo bajan `paso`, y Escape lo deja. */
export function CampoNumero({
  nombre,
  valor,
  rango: [min, max],
  paso,
  onCambio
}: {
  nombre: string
  valor: number
  rango: readonly [number, number]
  paso: number
  onCambio(n: number): void
}) {
  const [texto, setTexto] = useState<string | null>(null)
  const redondo = (n: number) => Math.round(n * 100) / 100
  const actual = String(redondo(valor)).replace('.', ',')
  const poner = (n: number) => {
    setTexto(null)
    if (Number.isFinite(n) && redondo(n) !== redondo(valor)) onCambio(redondo(clamp(n, min, max)))
  }
  const escrito = () => (texto?.trim() ? Number(texto.trim().replace(',', '.')) : valor)
  return (
    <label className="rec-campo">
      <span className="muted">{nombre}</span>
      <input
        type="text"
        inputMode="decimal"
        className="rec-input-txt mono"
        value={texto ?? actual}
        onChange={(e) => setTexto(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => poner(escrito())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') poner(escrito())
          else if (e.key === 'Escape') setTexto(null)
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            poner(escrito() + (e.key === 'ArrowUp' ? paso : -paso))
          }
        }}
      />
    </label>
  )
}

/** Un color. Pasear por el selector es un solo paso de deshacer: empieza con el primer cambio y acaba al cerrarlo. */
export function CampoColor({
  nombre,
  valor,
  onCambio,
  alAgarrar,
  alSoltar
}: {
  nombre: string
  valor: string
  onCambio(color: string): void
  alAgarrar(): void
  alSoltar(): void
}) {
  const campo = useRef<HTMLInputElement>(null)
  const eligiendo = useRef(false)
  const soltar = useRef(() => {})
  soltar.current = () => {
    if (!eligiendo.current) return
    eligiendo.current = false
    alSoltar()
  }
  // El `change` del navegador llega al cerrar el selector; el `onChange` de React es su `input`, con cada color.
  useEffect(() => {
    const el = campo.current
    const cerrar = () => soltar.current()
    el?.addEventListener('change', cerrar)
    return () => {
      el?.removeEventListener('change', cerrar)
      cerrar()
    }
  }, [])
  return (
    <label className="rec-campo">
      <span className="muted">{nombre}</span>
      <input
        ref={campo}
        type="color"
        value={valor}
        onChange={(e) => {
          if (!eligiendo.current) {
            eligiendo.current = true
            alAgarrar()
          }
          onCambio(e.target.value)
        }}
      />
    </label>
  )
}
