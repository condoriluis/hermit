/**
 * El video del aspecto «truco» en Remotion. No se edita a mano: `scripts/truco.py` escribe `src/edicion.json` con los pasos ya
 * en su segundo, y `truco/plan.ts` dice cómo está todo en cada instante. Un lienzo en 3D de principio a fin y encima las capas de
 * texto: los subtítulos y los rótulos, cada uno atado con su hilo a lo que nombra (`data-ancla`), que se mueve.
 *
 * Todo es una función del cuadro. Antes de dibujar, a las capas se les funde lo que el usuario cambió en el Editor
 * (`public/edicion.json`). Lo que no es de este aspecto (`capas.tsx`, `edicion.ts`, `material.ts`) es común a los estilos.
 */
import { useLayoutEffect, useMemo, useRef, useState, type FC } from 'react'
import {
  AbsoluteFill,
  cancelRender,
  continueRender,
  delayRender,
  getRemotionEnvironment,
  staticFile,
  useCurrentFrame
} from 'remotion'
import {
  anunciaEscenas,
  Capas,
  desenfoque,
  Entrada,
  enVivo,
  Escenas,
  mueveCapa,
  Pistas,
  type Clip,
  type Sonido
} from './capas'
import json from './edicion.json'
import { conCapas, entradaEn, leerEdicion, type Edicion } from './edicion'
import { medidor } from './escenario/arma.ts'
import { Escena } from './escenario/escena.ts'
import { Plan, type Doc } from './escenario/plan.ts'
import { centro, sitios } from './escenario/rotula.ts'
import { brinca, lim, paso } from './escenario/util.ts'

type Letras = { tam: number; renglones: string[] }
type Datos = {
  titulo: string
  fps: number
  ancho: number
  alto: number
  duracion: number
  css: string
  clips: Clip[]
  escenas: { nombre: string; f0: number; f1: number }[]
  sonido?: Sonido
  truco: Doc
  portada?: { t: number; v: Letras; h: Letras }
}
export const datos = json as unknown as Datos
anunciaEscenas(datos.escenas, datos.fps)

export const css = datos.css.replace(
  /url\("fonts\/([^"]+)"\)/g,
  (_, f: string) => `url("${staticFile(`assets/truco/fonts/${f}`)}")`
)
export const cargarFuentes = () =>
  Promise.all([...document.fonts].filter((f) => f.family.includes('Truco')).map((f) => f.load())).catch(() => [])
/** Por software, el primer cuadro tarda: compila los sombreadores y hace las mallas. */
export const PACIENCIA = 180_000

/** El lienzo con la escena en el segundo `t`. `lista` avisa cuando ya se pintó, para poner encima lo que va atado a ella. */
export const Lienzo: FC<{ doc: Doc; t: number; letra?: number; lista?: (e: Escena) => void }> = ({
  doc,
  t,
  letra = 1,
  lista
}) => {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const escena = useRef<Escena | null>(null)
  // En el monitor en vivo, a media medida: se mueve sin esperar.
  const escala = getRemotionEnvironment().isRendering ? 1 : 0.5
  const plan = useMemo(() => new Plan(doc, medidor()), [doc])
  useLayoutEffect(() => {
    const c = lienzo.current
    if (!c) return
    const perdido = () => cancelRender(new Error('Se perdió el lienzo 3D'))
    c.addEventListener('webglcontextlost', perdido)
    escena.current = new Escena(c, plan, Math.round(doc.ancho * escala), Math.round(doc.alto * escala))
    return () => {
      c.removeEventListener('webglcontextlost', perdido)
      escena.current?.r.dispose()
      escena.current = null
    }
  }, [plan, doc, escala])
  useLayoutEffect(() => {
    if (!escena.current) return
    escena.current.pinta(t, letra)
    lista?.(escena.current)
  })
  return <canvas ref={lienzo} style={{ position: 'absolute', width: doc.ancho, height: doc.alto }} />
}

/** Un rótulo en su sitio, con el hilo que va de su nombre a lo que nombra y crece al llegar. */
function ata(el: HTMLElement, e: Escena, t: number, d: number, quedan: number) {
  const x = el.querySelector<HTMLElement>('[data-ancla]')
  const nombre = el.querySelector<HTMLElement>('.tr-nombre')
  const hilo = el.querySelector<SVGPathElement>('.tr-hilo path')
  const punta = el.querySelector<SVGCircleElement>('.tr-hilo circle')
  const r = e.plan.rotulos.find((q) => q.id === x?.dataset.ancla)
  if (!nombre || !hilo || !punta || !r) return
  const S = Math.min(datos.ancho, datos.alto) / 1080
  const s = sitios(e.plan).get(r.id)
  if (!s) return
  const [u, v] = e.enPantalla(r.punto(t))
  const [px, py] = [u * datos.ancho, v * datos.alto]
  const [X, Y] = centro(e.plan, s, px, py, nombre.offsetWidth)
  const g = r.a <= 0 ? 1 : brinca(0, 9, d + 1)
  nombre.style.transform = `translate(${X}px,${Y}px) translate(-50%,-50%) scale(${0.6 + 0.4 * g}) rotate(${r.paso % 2 ? 1.5 : -1.5}deg)`
  hilo.setAttribute('d', `M${px} ${py}Q${(px + X) / 2} ${s.dx ? Y : (py + Y) / 2} ${X} ${Y}`)
  hilo.style.strokeDashoffset = String(1 - lim(g))
  punta.setAttribute('cx', String(px))
  punta.setAttribute('cy', String(py))
  punta.setAttribute('r', String(10 * S * lim(g)))
  el.style.opacity = String(Math.min(1, g * 2, quedan / 5))
}
/** Los subtítulos: entran de un salto y la brocha pasa por la palabra clave cuando se dice. */
function dice(el: HTMLElement, d: number, quedan: number, primero: boolean) {
  const k = primero ? 1 : brinca(0, 8, d + 1)
  el.style.opacity = String(Math.min(1, k * 1.4, quedan / 4))
  el.style.transform = `translateY(${(1 - k) * 34}px)`
  for (const w of el.querySelectorAll<HTMLElement>('.w')) {
    const a = Number((w.dataset.t ?? '0').split(' ')[0])
    const ya = d >= a || primero
    w.classList.toggle('ya', ya)
    w.style.setProperty('--g', `${primero && d < a + 5 ? 100 : 100 * lim(brinca(0, 5, d - a + 1))}%`)
    w.style.scale = ya && d < a + 9 ? String(1 + 0.07 * Math.sin(lim((d - a) / 9) * Math.PI)) : '1'
  }
}

export const Truco: FC = () => {
  const frame = useCurrentFrame()
  const raiz = useRef<HTMLDivElement>(null)
  // La espera se pide ya montado: la de un intento que React descarta no la soltaría nadie y el render se pararía.
  const listo = useRef<number | null>(null)
  useLayoutEffect(() => {
    const h = delayRender('La escena en 3D, las letras y la edición a mano', { timeoutInMilliseconds: PACIENCIA })
    listo.current = h
    return () => continueRender(h)
  }, [])
  const [vista, setVista] = useState<{ edicion: Edicion; clips: Clip[] } | null>(null)
  useLayoutEffect(() => {
    void Promise.all([leerEdicion(staticFile('edicion.json')).then(enVivo), cargarFuentes()]).then(([ed]) =>
      setVista({ edicion: ed, clips: conCapas(datos.clips, ed, datos.duracion).clips })
    )
  }, [])
  const t = frame / datos.fps
  const doc = datos.truco
  // Lo de atrás de los subtítulos se aquieta mientras haya uno.
  const letra = useMemo(() => {
    let m = 0
    for (const c of vista?.clips ?? [])
      if (c.pieza === 'subtitulo') m = Math.max(m, paso(c.f0 - 7, c.f0, frame) * (1 - paso(c.f1, c.f1 + 7, frame)))
    return m
  }, [vista, frame])
  const pinta = (e: Escena) => {
    for (const el of raiz.current?.querySelectorAll<HTMLElement>(':scope > [data-f0]') ?? []) {
      const [f0, f1] = [Number(el.dataset.f0), Number(el.dataset.f1)]
      const dentro = frame >= f0 && frame < f1
      el.style.display = dentro ? '' : 'none'
      if (!dentro) continue
      const d = frame - f0
      mueveCapa(el, d, f1 - frame, f1 - f0)
      if (el.querySelector('[data-ancla]')) ata(el, e, t, d, f1 - frame)
      else dice(el, d, f1 - frame, f0 === 0)
    }
    if (listo.current !== null) continueRender(listo.current)
  }
  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null
  return (
    <AbsoluteFill
      className="tr-marco"
      data-formato={datos.alto > datos.ancho ? 'vertical' : 'horizontal'}
      style={{ filter: desenfoque(entrada) }}
    >
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: 'isolate' }}>
        <div ref={raiz} className="tr-cuadro" style={{ width: datos.ancho, height: datos.alto }}>
          {vista ? <Lienzo doc={doc} t={t} letra={letra} lista={pinta} /> : null}
          {vista ? <Capas clips={vista.clips} /> : null}
        </div>
      </AbsoluteFill>
      <Entrada entrada={entrada} />
      <Pistas sonido={datos.sonido} duracion={datos.duracion} fps={datos.fps} />
      <Escenas escenas={datos.escenas} />
    </AbsoluteFill>
  )
}
