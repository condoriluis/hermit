import { type ReactNode, useEffect, useRef, useState } from 'react'
import { clamp } from '../../shared/formato'

/** Los campos que comparten los paneles del Inspector del Editor. */

/** El gesto de siempre del Editor (`useRecortes`): lo que cambia entre agarrar y soltar es un paso de deshacer. */
export function useAgarre(alAgarrar: () => void, alSoltar: () => void) {
  const arrastrando = useRef(false)
  const soltar = useRef(() => {})
  const agarrar = () => {
    if (arrastrando.current) return
    arrastrando.current = true
    alAgarrar()
    // En la ventana: el puntero se suelta también fuera del deslizador, o cuando ya se eligió otra cosa. Mientras sigue
    // agarrado no se guarda, así que se suelta pase lo que pase: también si la ventana pierde el foco, o si el puntero
    // vuelve sin el botón (se soltó donde no se oye).
    const fin = () => {
      for (const evento of FIN_DEL_AGARRE) removeEventListener(evento, fin)
      removeEventListener('pointermove', sinBoton)
      soltar.current = () => {}
      arrastrando.current = false
      alSoltar()
    }
    const sinBoton = (e: PointerEvent) => e.buttons === 0 && fin()
    for (const evento of FIN_DEL_AGARRE) addEventListener(evento, fin)
    addEventListener('pointermove', sinBoton)
    soltar.current = fin
  }
  useEffect(() => () => soltar.current(), [])
  return { arrastrando, agarrar }
}
const FIN_DEL_AGARRE = ['pointerup', 'pointercancel', 'blur'] as const

/** Lo que se tarda en seguir escribiendo antes de que lo siguiente sea otro paso de deshacer. */
const PAUSA = 1000
let rachas = 0

/**
 * Un gesto, un paso de deshacer, para todos los campos del Inspector (issue 458): va una vez, alrededor de ellos, y un
 * campo nuevo no tiene que hacer nada. Los campos cambian la edición como siempre, con `rec.mutar`; aquí se dice qué
 * cambios van juntos:
 * - Un deslizador, mientras no se suelte: el gesto de los demás arrastres (`arrastreInicio` y `arrastreFin`).
 * - Lo que se escribe seguido en un campo, una racha: la cierran una pausa, salir de él o cambiar otra cosa.
 * - Una tecla que se deja apretada, en un deslizador o un número, otra racha. Apretada otra vez, otro paso.
 * - Pasear por el selector de color, otra, hasta cerrarlo.
 * Una racha no deja nada abierto, así que el guardado automático no la espera.
 */
function GestosInspector({
  rec: { arrastreInicio, arrastreFin, seguirRacha },
  children
}: {
  rec: { arrastreInicio(): void; arrastreFin(): void; seguirRacha(racha?: string): void }
  children: ReactNode
}) {
  const { agarrar } = useAgarre(arrastreInicio, arrastreFin)
  const racha = useRef<{ campo?: EventTarget; id: string; t: number }>({ id: '', t: 0 })
  const cerrar = () => {
    racha.current.campo = undefined
  }
  /** Lo que cambie ahora es de la racha de este campo, o de una nueva. */
  const seguir = (campo: HTMLInputElement | HTMLTextAreaElement) => {
    const r = racha.current
    const ahora = Date.now()
    if (r.campo !== campo || (campo.type !== 'color' && ahora - r.t > PAUSA)) {
      r.campo = campo
      r.id = `racha-${++rachas}`
      // El `change` del navegador llega al cerrar el selector; el `onChange` de React es su `input`, con cada color.
      if (campo.type === 'color') campo.addEventListener('change', cerrar, { once: true })
    }
    r.t = ahora
    seguirRacha(r.id)
  }
  const dejar = () => seguirRacha()
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: no se toca, solo oye lo que pasa en sus campos
    <div
      style={{ display: 'contents' }}
      onPointerDownCapture={(e) => {
        const campo = campoDe(e.target)
        if (e.button === 0 && campo?.type === 'range' && !campo.disabled) agarrar()
      }}
      onKeyDownCapture={(e) => {
        const campo = campoDe(e.target)
        if (!campo || campo.type === 'textarea') return
        if (campo.type !== 'range' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        if (!e.repeat) cerrar()
        // Un número puede cambiar con la tecla misma (`CampoNumero`), sin `change`.
        seguir(campo)
      }}
      onKeyDown={dejar}
      onChangeCapture={(e) => {
        const campo = campoDe(e.target)
        if (campo) seguir(campo)
      }}
      onChange={dejar}
      onBlurCapture={(e) => campoDe(e.target)?.type !== 'color' && cerrar()}
    >
      {children}
    </div>
  )
}
const campoDe = (e: EventTarget) => {
  const { tagName } = e as HTMLElement
  return tagName === 'INPUT' || tagName === 'TEXTAREA' ? (e as HTMLInputElement | HTMLTextAreaElement) : undefined
}

/** Lo que da `dibujar`, con sus gestos. */
export const conGestos = (rec: Parameters<typeof GestosInspector>[0]['rec'], dibujar: () => ReactNode) => (
  <GestosInspector rec={rec}>{dibujar()}</GestosInspector>
)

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
