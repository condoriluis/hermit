import { type ReactNode, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { createPortal } from 'react-dom'
import { api, subirArchivo } from './api'
import { nombreDeTipo } from './buscar3d'
import { ElegirImagen } from './ElegirImagen'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import './Modelos3DAcciones.css'
import { subir } from './archivos'

/**
 * Los botones de «Modelos 3D» además de mirar: «Importar .glb» (un modelo hecho fuera, sin agente) y «Nuevo modelo» (un
 * hilo que lo modela a partir de lo que describes y, si quieres, una imagen). Las rutas están en
 * `server/modelos3d-acciones.ts`.
 */

const TOPE_MB = 300

/** Lo último que elegiste a mano (modelo y esfuerzo); si ya no está, el servidor usa el primero de Claude. */
function eleccion(): { model?: string; effort?: string } {
  try {
    const c = JSON.parse(localStorage.getItem('choice') ?? 'null') as { model?: string; effort?: string } | null
    return c?.model ? { model: c.model.replace('[1m]', ''), effort: c.effort } : {}
  } catch {
    return {}
  }
}

export function Acciones3D({ tipos, onImportado }: { tipos: string[]; onImportado(id: string): void }) {
  const t = useTextos('galerias').acciones3d
  const [abierta, setAbierta] = useState<'importar' | 'nuevo' | null>(null)
  const cerrar = () => setAbierta(null)
  return (
    <div className="m3d-acciones">
      <button className="m3d-accion" onClick={() => setAbierta('nuevo')}>
        <Icono de="mas" />
        {t.nuevo}
      </button>
      <button className="m3d-accion principal" onClick={() => setAbierta('importar')}>
        <Icono de="importar" />
        {t.importarGlb}
      </button>
      {abierta === 'nuevo' && <Nuevo onCerrar={cerrar} />}
      {abierta === 'importar' && (
        <Importar tipos={tipos} onCerrar={cerrar} onHecho={(id) => (cerrar(), onImportado(id))} />
      )}
    </div>
  )
}

/** Una ventana sobre la biblioteca: Esc o un clic fuera la cierran, salvo mientras trabaja. */
function Ventana({
  titulo,
  texto,
  onCerrar,
  children
}: {
  titulo: string
  texto: string
  onCerrar?: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!onCerrar) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [onCerrar])
  return createPortal(
    <div className="m3d-velo" onClick={onCerrar}>
      <div className="m3d-modal" role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <h2>{titulo}</h2>
        <p className="m3d-modal-texto">{texto}</p>
        {children}
      </div>
    </div>,
    document.body
  )
}

function Importar({ tipos, onCerrar, onHecho }: { tipos: string[]; onCerrar(): void; onHecho(id: string): void }) {
  const t = useTextos('galerias').acciones3d
  const base = useTextos('base')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState(tipos.includes('Objetos') ? 'Objetos' : (tipos[0] ?? 'Objetos'))
  const [licencia, setLicencia] = useState('')
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const pesado = !!archivo && archivo.size > TOPE_MB * 1024 * 1024
  async function importar() {
    if (!archivo) return
    setTrabajando(true)
    setError('')
    try {
      const q = new URLSearchParams({ nombre: nombre.trim(), categoria: tipo })
      if (licencia.trim()) q.set('licencia', licencia.trim())
      const { ok, status, datos } = await subirArchivo<{ id: string }>(`/api/modelos3d/importar?${q}`, archivo)
      if (!ok || !datos?.id) throw new Error(datos?.error ?? t.respondio(status))
      onHecho(datos.id)
    } catch (e) {
      setError(mensaje(e))
      setTrabajando(false)
    }
  }
  return (
    <Ventana titulo={t.importarTitulo} texto={t.importarTexto} onCerrar={trabajando ? undefined : onCerrar}>
      <label className="m3d-campo">
        <span>{t.archivo}</span>
        <input
          type="file"
          accept=".glb,model/gltf-binary"
          disabled={trabajando}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null
            setArchivo(f)
            setError('')
            if (f && !nombre.trim()) setNombre(f.name.replace(/\.glb$/i, '').replace(/[-_]+/g, ' '))
          }}
        />
      </label>
      <label className="m3d-campo">
        <span>{t.nombre}</span>
        <input
          value={nombre}
          maxLength={60}
          disabled={trabajando}
          placeholder={t.nombreEjemplo}
          onChange={(e) => setNombre(e.target.value)}
        />
      </label>
      <label className="m3d-campo">
        <span>{t.tipo}</span>
        <select value={tipo} disabled={trabajando} onChange={(e) => setTipo(e.target.value)}>
          {(tipos.length ? tipos : ['Objetos']).map((x) => (
            <option key={x} value={x}>
              {nombreDeTipo(x)}
            </option>
          ))}
        </select>
      </label>
      <label className="m3d-campo">
        <span>{t.licencia}</span>
        <input
          value={licencia}
          disabled={trabajando}
          placeholder={t.licenciaEjemplo}
          onChange={(e) => setLicencia(e.target.value)}
        />
      </label>
      {(pesado || error) && <p className="bad small">{pesado ? t.pasaDe(TOPE_MB) : error}</p>}
      <div className="m3d-modal-pie">
        <button className="m3d-accion" disabled={trabajando} onClick={onCerrar}>
          {base.cancelar}
        </button>
        <button
          className="m3d-accion principal"
          disabled={trabajando || !archivo || !nombre.trim() || pesado}
          onClick={importar}
        >
          <Icono de="importar" />
          {trabajando ? t.importando : t.importar}
        </button>
      </div>
    </Ventana>
  )
}

function Nuevo({ onCerrar }: { onCerrar(): void }) {
  const textos = useTextos('galerias')
  const t = textos.acciones3d
  const base = useTextos('base')
  const [descripcion, setDescripcion] = useState('')
  // La referencia: un archivo del disco (se sube al crear) o una de «Mis imágenes» (ya quedó en attachments).
  const [referencia, setReferencia] = useState<{ archivo?: File; path?: string; nombre: string } | null>(null)
  const [elegir, setElegir] = useState(false)
  const archivoRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const quitar = () => {
    setReferencia(null)
    if (archivoRef.current) archivoRef.current.value = ''
  }
  async function crear() {
    setEnviando(true)
    setError('')
    try {
      let ruta: string | undefined = referencia?.path
      if (referencia?.archivo) {
        const subida = await subir(referencia.archivo, referencia.nombre || 'referencia.png')
        if (!subida.ok || subida.path === undefined) throw new Error(t.noSubio)
        ruta = subida.path
      }
      const meta = await api<{ id: string }>('/api/modelos3d/nuevo', { descripcion, referencia: ruta, ...eleccion() })
      location.hash = `/s/${meta.id}`
    } catch (e) {
      setError(mensaje(e))
      setEnviando(false)
    }
  }
  return (
    <Ventana titulo={t.nuevoTitulo} texto={t.nuevoTexto} onCerrar={enviando ? undefined : onCerrar}>
      <label className="m3d-campo">
        <span>{t.objeto}</span>
        <textarea
          autoFocus
          value={descripcion}
          rows={5}
          placeholder={t.objetoEjemplo}
          onChange={(e) => setDescripcion(e.target.value)}
        />
      </label>
      <div className="m3d-campo">
        <span>{t.referencia}</span>
        {referencia ? (
          <p className="muted small m3d-ref-elegida">
            {referencia.nombre}
            <button type="button" className="m3d-accion" disabled={enviando} onClick={quitar}>
              {base.quitar}
            </button>
          </p>
        ) : (
          <div className="m3d-ref">
            <input
              ref={archivoRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                setReferencia(f ? { archivo: f, nombre: f.name } : null)
              }}
            />
            <button type="button" className="m3d-accion" onClick={() => setElegir(true)}>
              <Icono de="imagen" />
              {t.deMisImagenes}
            </button>
          </div>
        )}
      </div>
      {elegir && (
        <ElegirImagen
          onCerrar={() => setElegir(false)}
          onAdjuntar={(p) => (setElegir(false), setReferencia({ path: p.path, nombre: p.nombre }))}
        />
      )}
      {error && <p className="bad small">{error}</p>}
      <div className="m3d-modal-pie">
        <button className="m3d-accion" disabled={enviando} onClick={onCerrar}>
          {base.cancelar}
        </button>
        <button className="m3d-accion principal" disabled={enviando || !descripcion.trim()} onClick={crear}>
          <Icono de="hilo" />
          {enviando ? textos.abriendo : t.abrirHilo}
        </button>
      </div>
    </Ventana>
  )
}
