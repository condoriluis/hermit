import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { mmss } from '../../shared/formato'
import { CATEGORIA_GENERAL, pesoCategoria } from '../../shared/tipos-musica'
import { api } from './api'
import { sinTildes } from './AppBase'
import { Icono } from './Iconos'

/**
 * La biblioteca de música de `data/musica/` como lista: cargarla (`usePistasMusica`), buscar sin importar mayúsculas
 * ni tildes, y agruparla por categoría. La usan Opciones → Música (`Musica.tsx`), donde se maneja la biblioteca, y la
 * pestaña Música del panel Medios del Editor (`PanelMedios.tsx`), donde solo se elige: cada una pone su fila.
 */

export type Pista = { nombre: string; titulo: string; categoria?: string; segundos?: number }

/** La duración de una pista como se lee en la lista. */
export const duracionPista = (s?: number) => (s ? mmss(Math.round(s)) : '—')

/** Las pistas de la biblioteca y cómo volver a leerlas. */
export function usePistasMusica() {
  const [pistas, setPistas] = useState<Pista[] | null>(null)
  const [error, setError] = useState('')
  const cargar = useCallback(
    () =>
      api<{ pistas: Pista[] }>('/api/musica')
        .then((r) => {
          setPistas(r.pistas)
          setError('')
        })
        .catch((e) => setError(mensaje(e, 'No pude leer la biblioteca.'))),
    []
  )
  useEffect(() => {
    void cargar()
  }, [cargar])
  return { pistas, error, setError, cargar }
}

/** El orden de las categorías: las de siempre primero, luego por nombre. */
const ordenCategoria = (a: string, b: string) => pesoCategoria(a) - pesoCategoria(b) || a.localeCompare(b, 'es')

/** Las categorías que ya hay, para sugerirlas al escribir una. */
export const categoriasDe = (pistas: Pista[] | null): string[] =>
  [...new Set((pistas ?? []).map((p) => p.categoria?.trim() || CATEGORIA_GENERAL))].sort(ordenCategoria)

/** El campo de búsqueda: filtra por título, archivo y categoría. Escape lo limpia. */
export function BuscaMusica(props: {
  valor: string
  onCambio(v: string): void
  visibles: number
  total: number
  placeholder?: string
}) {
  const campo = useRef<HTMLInputElement>(null)
  return (
    <label className="musica-busca" title="Buscar por nombre, formato o categoría">
      <Icono de="buscar" />
      <input
        ref={campo}
        placeholder={props.placeholder ?? 'Buscar pista'}
        aria-label={props.placeholder ?? 'Buscar una pista'}
        value={props.valor}
        onChange={(e) => props.onCambio(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            props.onCambio('')
            e.currentTarget.blur()
          }
        }}
      />
      {props.valor ? (
        <button
          type="button"
          className="musica-busca-x"
          title="Limpiar la búsqueda"
          aria-label="Limpiar la búsqueda"
          onClick={() => {
            props.onCambio('')
            campo.current?.focus()
          }}
        >
          <Icono de="cerrar" />
        </button>
      ) : (
        <span className="musica-busca-n">
          {props.visibles === props.total ? '' : `${props.visibles} de ${props.total}`}
        </span>
      )}
    </label>
  )
}

/**
 * Las pistas que coinciden con `busca`, agrupadas por categoría, cada una con la fila que da `fila`. `vacia` es lo que
 * se ve con la biblioteca vacía.
 */
export function ListaMusica(props: {
  pistas: Pista[] | null
  busca: string
  fila(p: Pista): ReactNode
  vacia: ReactNode
}) {
  const visibles = useFiltradas(props.pistas, props.busca)
  const grupos = useMemo(() => {
    const por = new Map<string, Pista[]>()
    for (const p of visibles) {
      const c = p.categoria?.trim() || CATEGORIA_GENERAL
      por.set(c, [...(por.get(c) ?? []), p])
    }
    return [...por.entries()].sort(([a], [b]) => ordenCategoria(a, b))
  }, [visibles])
  if (!props.pistas) return <p className="muted small">Buscando la biblioteca…</p>
  if (!visibles.length)
    return props.busca.trim() ? (
      <p className="muted small">Ninguna pista coincide con «{props.busca.trim()}».</p>
    ) : (
      props.vacia
    )
  return (
    <>
      {grupos.map(([categoria, lista]) => (
        <div key={categoria} className="musica-seccion">
          <div className="musica-cat">{categoria}</div>
          {lista.map((p) => props.fila(p))}
        </div>
      ))}
    </>
  )
}

/** Las pistas que coinciden con `busca`, sin importar mayúsculas ni tildes. */
export function useFiltradas(pistas: Pista[] | null, busca: string): Pista[] {
  return useMemo(() => {
    const q = sinTildes(busca.trim())
    if (!q) return pistas ?? []
    return (pistas ?? []).filter((p) => sinTildes(`${p.titulo} ${p.nombre} ${p.categoria ?? ''}`).includes(q))
  }, [pistas, busca])
}
