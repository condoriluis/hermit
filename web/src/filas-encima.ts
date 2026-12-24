/**
 * Lo que comparten en la línea de tiempo las piezas que van encima del video, las imágenes (Spec 15.J2) y los efectos
 * (15.K2), sin React: sus filas, y cómo una se mueve, entra o se duplica. En las dos, la fila de más abajo va delante.
 */
export type PiezaEncima = { id: string; desde: number; hasta: number; fila?: number }

const seSolapan = (a: PiezaEncima, b: PiezaEncima) => a.desde < b.hasta - 1e-6 && b.desde < a.hasta - 1e-6

/**
 * La fila de cada pieza en la línea de tiempo, sin huecos: la suya o, si a esa hora hay otra detrás (`enOrdenDeDibujo`),
 * una más abajo que ella. Así dos que se ven a la vez nunca comparten fila, y la de más abajo es la que va delante.
 */
export function filasEncima(piezas: PiezaEncima[]): number[] {
  const filas: number[] = []
  const puestas: number[] = []
  const orden = piezas.map((_, i) => i).sort((a, b) => (piezas[a].fila ?? 0) - (piezas[b].fila ?? 0))
  for (const i of orden) {
    const debajo = puestas.filter((j) => seSolapan(piezas[i], piezas[j])).map((j) => filas[j] + 1)
    filas[i] = Math.max(piezas[i].fila ?? 0, ...debajo)
    puestas.push(i)
  }
  const usadas = [...new Set(filas)].sort((a, b) => a - b)
  return filas.map((f) => usadas.indexOf(f))
}

/** Los cambios de una lista de piezas. `normalizar` deja lo que se guarda, y sus ids son `<prefijo>-1`, `<prefijo>-2`… */
export function listaEncima<T extends PiezaEncima>({
  prefijo,
  tope,
  normalizar
}: {
  prefijo: string
  tope: number
  normalizar(crudo: unknown[]): T[]
}) {
  /** La pieza cambiada, con lo que se guarda: cada campo en su rango y redondeado, sin lo de por defecto. */
  const conCambio = (pieza: T, cambio: Partial<T>): T => normalizar([{ ...pieza, ...cambio }])[0] ?? pieza

  /** El primer id libre, como el que pone el agente. */
  function idNuevo(lista: T[]): string {
    let n = 1
    while (lista.some((x) => x.id === `${prefijo}-${n}`)) n++
    return `${prefijo}-${n}`
  }

  /** Añade una pieza delante de las que se ven a su hora. `undefined` si ya no caben más. */
  function anadir(lista: T[], nueva: Omit<Partial<T>, 'id'>): { lista: T[]; pieza: T } | undefined {
    const [p] = normalizar([{ ...nueva, id: idNuevo(lista) }])
    if (!p || lista.length >= tope) return undefined
    const fila = Math.max(p.fila ?? 0, ...lista.filter((x) => seSolapan(x, p)).map((x) => x.fila ?? 0))
    const pieza = conCambio(p, { fila } as Partial<T>)
    return { lista: [...lista, pieza], pieza }
  }

  return {
    conCambio,
    anadir,

    /** La lista con la pieza `id` cambiada. */
    cambiar: (lista: T[], id: string, cambio: (pieza: T) => T) => lista.map((x) => (x.id === id ? cambio(x) : x)),

    /**
     * La lista con la pieza `id` movida a `desde` y a la fila `fila` de las que se ven. En una fila ocupada a esa hora,
     * subir la pone detrás de la que estaba, y bajar, delante. `lista` es la de antes de empezar a arrastrar: pasar por
     * encima de otra no la cambia.
     */
    mover(lista: T[], id: string, desde: number, fila: number): T[] {
      const i = lista.findIndex((x) => x.id === id)
      if (i < 0) return lista
      const filas = filasEncima(lista)
      const p = lista[i]
      const movida = conCambio(p, { desde, hasta: Math.max(0, desde) + p.hasta - p.desde, fila } as Partial<T>)
      const conFilas = lista.map((x, j) => (j === i ? movida : conCambio(x, { fila: filas[j] } as Partial<T>)))
      if (fila === filas[i]) return conFilas
      const otras = conFilas.filter((x) => x !== movida)
      return fila < filas[i] ? [movida, ...otras] : [...otras, movida]
    },

    /** Duplica la pieza `id`: la copia entra justo después, con todo lo suyo. */
    duplicar(lista: T[], id: string) {
      const p = lista.find((x) => x.id === id)
      return p && anadir(lista, { ...p, desde: p.hasta, hasta: p.hasta + p.hasta - p.desde })
    }
  }
}
