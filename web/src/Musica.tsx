import { useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { Grupo } from './OpcionesBase'
import { Icono } from './Iconos'
import {
  BuscaMusica,
  categoriasDe,
  duracionPista,
  ListaMusica,
  type Pista,
  useFiltradas,
  usePistasMusica
} from './ListaMusica'
import { Reproductor } from './Reproductor'
import { CATEGORIA_GENERAL } from '../../shared/tipos-musica'

/**
 * «Biblioteca de música» (Opciones → Música): las pistas de `data/musica/`, sin copyright, agrupadas por categoría,
 * que usa «Pasar a video». «Añadir música» copia el archivo a esa carpeta — también vale arrastrarlo ahí a mano— y la
 * categoría de cada una se cambia escribiendo en su etiqueta (Enter o al salir). La lista, la búsqueda y los grupos son
 * los de `ListaMusica.tsx`, los mismos del panel Medios del Editor.
 */
export function Musica() {
  const { pistas, error, setError, cargar } = usePistasMusica()
  const [actual, setActual] = useState<Pista | null>(null)
  // Cada clic vuelve a empezar la pista: el reproductor se remonta con una clave nueva.
  const [vez, setVez] = useState(0)
  const [subiendo, setSubiendo] = useState(false)
  const [busca, setBusca] = useState('')
  const entrada = useRef<HTMLInputElement>(null)
  const visibles = useFiltradas(pistas, busca)
  const sugerencias = categoriasDe(pistas)

  const añadir = async (archivo: File) => {
    setError('')
    if (archivo.size > 100_000_000) {
      setError('«' + (archivo.name || 'La pista') + '» pesa más de 100 MB.')
      return
    }
    setSubiendo(true)
    try {
      const res = await fetch(`/api/musica/subir?name=${encodeURIComponent(archivo.name || 'pista.mp3')}`, {
        method: 'POST',
        body: archivo
      })
      const r = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(r.error ?? `El servidor respondió ${res.status}`)
      await cargar()
    } catch (e) {
      setError(mensaje(e, 'No pude subir la pista.'))
    } finally {
      setSubiendo(false)
    }
  }

  const categorizar = async (pista: Pista, categoria: string) => {
    const limpia = categoria.trim()
    if (limpia === (pista.categoria?.trim() || CATEGORIA_GENERAL)) return
    setError('')
    try {
      const res = await fetch('/api/musica/categoria', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pista: pista.nombre, categoria: limpia })
      })
      const r = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(r.error ?? `El servidor respondió ${res.status}`)
      await cargar()
    } catch (e) {
      setError(mensaje(e, 'No pude cambiar la categoría.'))
    }
  }

  return (
    <Grupo
      titulo="Biblioteca de música"
      extra={
        <>
          {pistas && (
            <span className="musica-conteo">{pistas.length === 1 ? '1 pista' : `${pistas.length} pistas`}</span>
          )}
          <button type="button" className="boton" disabled={subiendo} onClick={() => entrada.current?.click()}>
            {subiendo ? 'Añadiendo…' : 'Añadir música'}
          </button>
        </>
      }
      nota="Las pistas de data/musica/, sin copyright: las usa «Pasar a video» y puedes escucharlas aquí. También vale copiar archivos de audio a esa carpeta a mano. La categoría se cambia escribiendo en su etiqueta."
    >
      <input
        ref={entrada}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
        hidden
        aria-label="Añadir una pista de música"
        onChange={(e) => {
          const archivo = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (archivo) void añadir(archivo)
        }}
      />
      <datalist id="musica-categorias">
        {sugerencias.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {pistas && pistas.length > 0 && (
        <BuscaMusica valor={busca} onCambio={setBusca} visibles={visibles.length} total={pistas.length} />
      )}
      {error && <p className="bad small">{error}</p>}
      <ListaMusica
        pistas={pistas}
        busca={busca}
        vacia={
          <p className="muted small">
            La biblioteca está vacía: añade tus pistas con «Añadir música» o copiándolas a data/musica/.
          </p>
        }
        fila={(p) => {
          const sonando = actual?.nombre === p.nombre
          return (
            <div key={p.nombre} className={`item musica-item${sonando ? ' on' : ''}`}>
              <div className="fila">
                <span className="logo" aria-hidden="true">
                  <Icono de="musica" />
                </span>
                <div className="fila-nombre">
                  <strong>{p.titulo}</strong>
                  <span className="una-linea">
                    {(p.nombre.split('.').pop() ?? '').toUpperCase()} · {duracionPista(p.segundos)}
                  </span>
                </div>
                <input
                  className="musica-categoria"
                  list="musica-categorias"
                  defaultValue={p.categoria?.trim() || CATEGORIA_GENERAL}
                  key={`${p.nombre}-${p.categoria ?? ''}`}
                  aria-label={`Categoría de «${p.titulo}»`}
                  title="Categoría: escribe una de la lista o una nueva"
                  onBlur={(e) => void categorizar(p, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
                <button
                  type="button"
                  className="boton musica-oido"
                  title={sonando ? 'Detener — el reproductor de abajo pausa y busca' : `Escuchar «${p.titulo}»`}
                  onClick={() => {
                    if (sonando) setActual(null)
                    else {
                      setActual(p)
                      setVez((v) => v + 1)
                    }
                  }}
                >
                  <Icono de={sonando ? 'pausa' : 'play'} />
                </button>
              </div>
              {sonando && (
                <Reproductor
                  key={`${p.nombre}-${vez}`}
                  className="musica-fila-sonando"
                  src={`/api/musica/sonido?pista=${encodeURIComponent(p.nombre)}`}
                  autoPlay
                />
              )}
            </div>
          )
        }}
      />
    </Grupo>
  )
}
