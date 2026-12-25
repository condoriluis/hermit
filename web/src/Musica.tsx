import { useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { api, subirArchivo } from './api'
import { Grupo } from './OpcionesBase'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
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
import { textos } from './textos'
import { CATEGORIA_GENERAL, categoriaPorNombre, nombreCategoria } from '../../shared/tipos-musica'

/**
 * «Biblioteca de música» (Opciones → Música): las pistas de `data/musica/`, sin copyright, agrupadas por categoría,
 * que usa «Pasar a video». «Añadir música» copia el archivo a esa carpeta — también vale arrastrarlo ahí a mano— y la
 * categoría de cada una se cambia escribiendo en su etiqueta (Enter o al salir): se ve en el idioma de la app y se
 * guarda siempre con su misma palabra (`categoriaPorNombre`). La lista, la búsqueda y los grupos son
 * los de `ListaMusica.tsx`, los mismos del panel Medios del Editor.
 */
export function Musica() {
  const t = useTextos('medios').biblioteca
  const { pistas, error, setError, cargar } = usePistasMusica()
  const [actual, setActual] = useState<Pista | null>(null)
  // Cada clic vuelve a empezar la pista: el reproductor se remonta con una clave nueva.
  const [vez, setVez] = useState(0)
  const [subiendo, setSubiendo] = useState(false)
  const [busca, setBusca] = useState('')
  // Lo que se está escribiendo en la etiqueta de cada pista, por su archivo; sin nada, se ve su categoría.
  const [escritas, setEscritas] = useState<Record<string, string>>({})
  const escribir = (pista: string, texto?: string) =>
    setEscritas(({ [pista]: _, ...demas }) => (texto === undefined ? demas : { ...demas, [pista]: texto }))
  const entrada = useRef<HTMLInputElement>(null)
  const visibles = useFiltradas(pistas, busca)
  const sugerencias = categoriasDe(pistas)

  const añadir = async (archivo: File) => {
    setError('')
    if (archivo.size > 100_000_000) {
      setError(textos('medios').pesaMucho(archivo.name || textos('medios').biblioteca.laPista))
      return
    }
    setSubiendo(true)
    try {
      const r = await subirArchivo<{ pista: string }>(
        `/api/musica/subir?name=${encodeURIComponent(archivo.name || 'pista.mp3')}`,
        archivo
      )
      if (!r.ok || !r.datos?.pista) throw new Error(r.datos?.error ?? textos('base').respondio(r.status))
      await cargar()
    } catch (e) {
      setError(mensaje(e, textos('medios').biblioteca.noSeSubio))
    } finally {
      setSubiendo(false)
    }
  }

  const categorizar = async (pista: Pista, escrita: string) => {
    const limpia = escrita.trim()
    const suya = pista.categoria?.trim() || CATEGORIA_GENERAL
    // Lo que se ve es la suya: así una propia que se llame como el nombre traducido de otra no cambia sola.
    if (limpia === nombreCategoria(suya) || categoriaPorNombre(limpia) === suya) return escribir(pista.nombre)
    setError('')
    try {
      await api('/api/musica/categoria', { pista: pista.nombre, categoria: categoriaPorNombre(limpia) })
      await cargar()
      escribir(pista.nombre)
    } catch (e) {
      setError(mensaje(e, textos('medios').biblioteca.noSeCambio))
    }
  }

  return (
    <Grupo
      titulo={t.titulo}
      extra={
        <>
          {pistas && <span className="musica-conteo">{t.pistas(pistas.length)}</span>}
          <button type="button" className="boton" disabled={subiendo} onClick={() => entrada.current?.click()}>
            {subiendo ? t.añadiendo : t.añadir}
          </button>
        </>
      }
      nota={t.nota}
    >
      <input
        ref={entrada}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
        hidden
        aria-label={t.añadirPista}
        onChange={(e) => {
          const archivo = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (archivo) void añadir(archivo)
        }}
      />
      <datalist id="musica-categorias">
        {sugerencias.map((c) => (
          <option key={c} value={nombreCategoria(c)} />
        ))}
      </datalist>
      {pistas && pistas.length > 0 && (
        <BuscaMusica valor={busca} onCambio={setBusca} visibles={visibles.length} total={pistas.length} />
      )}
      {error && <p className="bad small">{error}</p>}
      <ListaMusica
        pistas={pistas}
        busca={busca}
        vacia={<p className="muted small">{t.vacia}</p>}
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
                  value={escritas[p.nombre] ?? nombreCategoria(p.categoria?.trim() || CATEGORIA_GENERAL)}
                  aria-label={t.categoriaDe(p.titulo)}
                  title={t.categoriaAyuda}
                  onChange={(e) => escribir(p.nombre, e.currentTarget.value)}
                  onBlur={(e) => void categorizar(p, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
                <button
                  type="button"
                  className="boton musica-oido"
                  title={sonando ? t.detener : t.escuchar(p.titulo)}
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
