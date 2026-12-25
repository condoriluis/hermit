import { useCallback, useEffect, useRef, useState } from 'react'
import { FASES, type AvanceCorto, type Fase, type SessionMeta } from '../../shared/types'
import { Icono } from './Iconos'
import { textos } from './textos/index.ts'
import { alElegir, ESTRECHA, estaPlegada, type Plegado } from './ventana'

/**
 * Lo de la barra lateral que no es la lista en sí (que vive en App): plegarla, y el avance de cada video bajo su título.
 * El avance lo calcula el servidor y lo manda cuando cambia (`server/avances.ts`); aquí solo se dibuja.
 */

/**
 * Si la barra lateral está plegada en una columna de iconos; plegarla o desplegarla, y asomarla. Ctrl+B la pliega y la
 * despliega desde cualquier sitio, también escribiendo (ningún campo de la app lo usa). En una ventana estrecha se pliega
 * sola y al ensancharla se abre, salvo que hayas elegido otra cosa en esa ventana (`ventana.ts`). Asomarla la abre un
 * momento, para ver lo que buscas o renombrar un hilo, y no cuenta como elegir.
 */
export function useBarraPlegada(elegido: Plegado, guardar: (p: Plegado) => void) {
  const [estrecha, setEstrecha] = useState(() => matchMedia(ESTRECHA).matches)
  const [asomada, asomar] = useState(false)
  useEffect(() => {
    const m = matchMedia(ESTRECHA)
    const cambio = () => setEstrecha(m.matches)
    m.addEventListener('change', cambio)
    return () => m.removeEventListener('change', cambio)
  }, [])
  const estado = { elegido, estrecha, asomada }
  const plegada = estaPlegada(estado)
  // `plegar` es siempre la misma función, y ve lo de ahora: la usa el atajo, que no se vuelve a montar.
  const ahora = useRef({ estado, plegada, guardar })
  ahora.current = { estado, plegada, guardar }
  const plegar = useCallback((si: boolean) => {
    const { estado, guardar } = ahora.current
    const nuevo = alElegir(estado, si)
    asomar(false)
    if (nuevo !== estado.elegido) guardar(nuevo)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'b') return
      e.preventDefault()
      if (!e.repeat) plegar(!ahora.current.plegada)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
  return [plegada, plegar, asomar] as const
}

/** Lo que se dibuja bajo el título de una fila, en el idioma de ahora (se arma al dibujar): el texto, lo que dice al pasar el ratón y cuánto va de la barra (0 a 1). */
export type Vista = { texto: string; title: string; parte: number; clase?: 'espera' | 'hecho' }

const nombreDe = (fase: Fase) => FASES.find((f) => f.id === fase)?.nombre ?? fase
/** Si el hilo espera al usuario: su etapa espera algo y el agente no trabaja. */
const teEspera = (s: SessionMeta, a: AvanceCorto) => !!a.espera && !s.running && !s.background?.length

/** Un video: en qué fase va (o que terminó) y cuántas etapas lleva. Los que esperan su turno en un lote, nada: ya lo dicen. */
export function vistaDeVideo(s: SessionMeta, a?: AvanceCorto): Vista | undefined {
  if (!a?.total || s.pendiente) return undefined
  const t = textos('marco').avance
  if (!a.fase) return { texto: t.terminado, title: t.terminadoAyuda(a.total), parte: 1, clase: 'hecho' }
  const fase = nombreDe(a.fase)
  const espera = teEspera(s, a)
  return {
    texto: espera ? t.teEspera(fase) : fase,
    title: (espera ? t.esperaDeTi : t.va)(fase, a.etapa ?? '', a.hechas, a.total),
    parte: a.hechas / a.total,
    clase: espera ? 'espera' : undefined
  }
}

/**
 * Un lote: la fase en la que van más videos («3/5 en Video»; a la par, la más atrasada) y la barra de todas sus etapas
 * juntas. Los que esperan su turno no cuentan en ninguna fase.
 */
export function vistaDeLote(videos: SessionMeta[], avances: Record<string, AvanceCorto>): Vista | undefined {
  const con = videos.flatMap((s) => (avances[s.id]?.total ? [{ s, a: avances[s.id] }] : []))
  const cuantos = new Map<Fase | 'fin', number>()
  for (const { s, a } of con) if (!s.pendiente) cuantos.set(a.fase ?? 'fin', (cuantos.get(a.fase ?? 'fin') ?? 0) + 1)
  if (!cuantos.size) return undefined
  const orden = [...FASES.map((f) => f.id), 'fin' as const].filter((k) => cuantos.has(k))
  const mas = orden.reduce((m, k) => (cuantos.get(k)! > cuantos.get(m)! ? k : m))
  const n = cuantos.get(mas)!
  const t = textos('marco').avance
  const nombre = (k: Fase | 'fin') => (k === 'fin' ? t.terminados : nombreDe(k))
  const todos = mas === 'fin' && n === videos.length
  const esperan = con.filter(({ s, a }) => teEspera(s, a)).length
  return {
    texto: todos
      ? t.terminados
      : mas === 'fin'
        ? t.terminadosDe(n, videos.length)
        : t.enFase(n, videos.length, nombre(mas)),
    title: [...orden.map((k) => t.porFase(nombre(k), cuantos.get(k)!)), esperan && t.teEsperan(esperan)]
      .filter(Boolean)
      .join(' · '),
    parte: con.reduce((t, { a }) => t + a.hechas, 0) / con.reduce((t, { a }) => t + a.total, 0),
    clase: esperan ? 'espera' : todos ? 'hecho' : undefined
  }
}

/** El título de una fila y, si es de un video, debajo su avance: el texto y una barra fina, que se va al terminar. */
export function TituloDeFila({ titulo, vista }: { titulo: string; vista?: Vista }) {
  if (!vista) return <span className="session-title">{titulo}</span>
  return (
    <span className="session-texto">
      <span className="session-title">{titulo}</span>
      <span className={`avance ${vista.clase ?? ''}`} title={vista.title}>
        {vista.clase === 'hecho' && <Icono de="palomita" className="avance-hecho" />}
        <span className="avance-texto">{vista.texto}</span>
        {vista.parte < 1 && (
          <span className="avance-barra">
            <span style={{ width: `${vista.parte * 100}%` }} />
          </span>
        )}
      </span>
    </span>
  )
}
