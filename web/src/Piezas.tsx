import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Card, PiezasDeTodos, SessionMeta } from '../../shared/types'
import { useDesplazando } from './desplazando'
import { useIdioma, useTextos } from './idioma'
import { cambioPropio, estadoLista, oirLista, pedirLista, pedirListaLuego } from './piezas-lista'
import { escuchar } from './senales'
import './Piezas.css'

/**
 * Lo que comparten las tres galerías («Mis videos», «Mis imágenes», «Mis artículos»): piden todas las piezas terminadas
 * en una sola petición (`GET /api/piezas`) y cada una enseña las de su tipo con `deTipo`. La rejilla y la página se
 * dibujan igual; lo de dentro de cada galería es lo suyo.
 */

/** Cuántas tarjetas se dibujan de una vez. Al acercarse al final, otras tantas. */
const TANDA = 30

/** Los avisos con los que se vuelve a pedir la lista. El de `videos` lo atiende la propia lista (`piezas-lista.ts`). */
const AVISOS = ['redes', 'redes-releer', 'etapas'] as const

/**
 * Las piezas terminadas de todas las cards, del más nuevo al más viejo, con las marcas de redes de los videos. Al abrir se
 * ve la última lista (`piezas-lista.ts`) mientras llega la nueva. Se vuelve a pedir cuando un hilo empieza o acaba un
 * turno, cuando cambia un archivo de su carpeta (el servidor lo avisa con `etapas`, el mismo aviso del panel de etapas) y
 * cuando cambia algo en redes, o el idioma: las marcas de las redes traen texto. `datos` es `null` mientras no hay ninguna; con un `error` se queda la última.
 */
export function usePiezas(cards: Card[], sessions: SessionMeta[]) {
  const ahora = useSyncExternalStore(oirLista, estadoLista)
  // Cómo estaba la lista al abrir: si le falta saber algo que se cambió desde aquí, no se enseña hasta que llegue otra.
  const [alAbrir] = useState(estadoLista)
  const seVe = ahora.n >= alAbrir.minima || !!ahora.error
  const recordada = ahora.n === alAbrir.n
  const { lista } = ahora
  const datos = useMemo<PiezasDeTodos | null>(() => {
    if (!seVe || !lista) return null
    // Que una red esté subiendo solo lo dice una lista nueva: la recordada abriría el navegador de una subida que acabó.
    return recordada && lista.redes?.enNavegador ? { ...lista, redes: { ...lista.redes, enNavegador: false } } : lista
  }, [lista, seVe, recordada])
  useEffect(() => {
    const dejar = AVISOS.map((s) => escuchar(s, pedirListaLuego))
    return () => {
      for (const d of dejar) d()
    }
  }, [])
  // Lo que cambia lo que hay que mirar: qué cards producen, y cuándo se movió cada hilo de una de ellas.
  const productoras = cards.filter((c) => c.produce).map((c) => c.id)
  const clave =
    productoras.join() +
    '|' +
    sessions.flatMap((s) => (productoras.includes(s.cardId) ? [s.id + s.updatedAt] : [])).join()
  const idioma = useIdioma()
  const t = useTextos('galerias')
  const abierta = useRef(false)
  useEffect(() => {
    if (abierta.current) pedirListaLuego()
    else pedirLista()
    abierta.current = true
  }, [clave, idioma])
  const error = ahora.error && datos ? t.sinActualizar(ahora.error) : ahora.error
  return { datos, error, otraVuelta }
}
/** La página cambió algo (sus redes, lo que hay en disco): se vuelve a pedir la lista. */
const otraVuelta = () => cambioPropio()

/**
 * La página de una galería: su título, su cuenta y sus acciones, sobre la rejilla. `cuenta` es el resumen («12 videos
 * terminados…») y `acciones` van a la derecha del título.
 */
export function Galeria({
  titulo,
  cuenta,
  acciones,
  children
}: {
  titulo: string
  cuenta: ReactNode
  acciones?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="galeria">
      {/* La página scrollea a todo lo ancho (la barra en el borde); el contenido va centrado con tope. */}
      <div className="galeria-dentro">
        <header className="galeria-head">
          <div>
            <h1>{titulo}</h1>
            <p className="muted">{cuenta}</p>
          </div>
          {acciones && <div className="galeria-acciones">{acciones}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}

/**
 * Las tarjetas, por tandas: la primera al abrir y otra cada vez que el final se acerca a la vista. Cada pieza que se
 * dibuja pide su primer cuadro en pequeño; las de más abajo no piden nada hasta que bajas. Mientras se desplaza, no
 * responden al ratón (`useDesplazando`): las que pasan bajo el cursor no empiezan a bajarse.
 */
export function Rejilla<T>({ items, children, clase }: { items: T[]; children(item: T): ReactNode; clase?: string }) {
  const [hasta, setHasta] = useState(TANDA)
  const rejilla = useRef<HTMLDivElement>(null)
  const fin = useRef<HTMLDivElement>(null)
  const quedan = items.length > hasta
  useDesplazando(rejilla)
  // Se vuelve a mirar tras cada tanda: si el final sigue cerca (una pantalla alta), entra otra.
  useEffect(() => {
    if (!quedan || !fin.current) return
    // root null = el viewport: la tanda entra aunque quien scrollea sea la página (el estilo en «Nuevo chat»)
    // y no la propia rejilla (las galerías).
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setHasta((n) => n + TANDA), {
      root: null,
      rootMargin: '0px 0px 600px'
    })
    io.observe(fin.current)
    return () => io.disconnect()
  }, [quedan, hasta])
  return (
    <div className={clase ?? 'videos'} ref={rejilla}>
      {items.slice(0, hasta).map((item) => children(item))}
      {quedan && <div className="galeria-fin" ref={fin} />}
    </div>
  )
}
