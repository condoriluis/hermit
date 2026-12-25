import { useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Autor } from '../../shared/types'
import { api, subirArchivo } from './api'
import { Cara, Icono, type Yo } from './ComunidadBase'
import { useTextos } from './idioma'
import './Comunidad.css'

export function Perfil({ yo, onListo, onCerrar }: { yo: Yo; onListo(a: Autor): void; onCerrar(): void }) {
  const t = useTextos('comunidad')
  const base = useTextos('base')
  const [nombre, setNombre] = useState(yo.nombre)
  const [creditos, setCreditos] = useState(!!yo.creditos)
  // `undefined`: la foto que ya tenías; `null`: sin foto; o la nueva.
  const [foto, setFoto] = useState<{ llave: string; url: string } | null | undefined>(undefined)
  const [subiendo, setSubiendo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const elegir = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })

  async function subir(f?: File) {
    if (!f) return
    if (!f.type.startsWith('image/')) return setError(t.fotoNoEsImagen)
    setSubiendo(true)
    setError('')
    try {
      const { ok, datos } = await subirArchivo<{ llave: string; url: string }>(
        `/api/comunidad/archivo?tipo=${encodeURIComponent(f.type)}`,
        f
      )
      if (!ok || !datos?.llave || !datos.url) throw new Error(datos?.error ?? t.fotoNoSubio)
      setFoto({ llave: datos.llave, url: datos.url })
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setSubiendo(false)
    }
  }

  async function guardar() {
    if (!nombre.trim() || subiendo || ocupado) return
    setOcupado(true)
    setError('')
    try {
      onListo(
        await api<Autor>('/api/comunidad/perfil', {
          nombre: nombre.trim(),
          ...(foto !== undefined ? { foto: foto?.llave ?? null } : {}),
          ...(yo.insignia === 'fundador' ? { creditos } : {})
        })
      )
    } catch (e) {
      setError(mensaje(e))
      setOcupado(false)
    }
  }

  const vista: Autor = { ...yo, nombre: nombre || yo.nombre, foto: foto === undefined ? yo.foto : foto?.url }
  return (
    <div className="com-velo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="com-caja" role="dialog" aria-modal="true" aria-labelledby="com-perfil-titulo">
        <h2 id="com-perfil-titulo">{yo.nombre ? t.tuPerfil : t.comoTeLlamas}</h2>
        <p>{t.asiTeVen}</p>
        <div className="com-perfil-foto">
          <button className={subiendo ? 'subiendo' : ''} title={t.elegirFoto} onClick={() => elegir.current?.click()}>
            <Cara autor={vista} tam="grande" />
          </button>
          <div>
            <button className="com-boton" disabled={subiendo} onClick={() => elegir.current?.click()}>
              <Icono de="imagen" /> {subiendo ? t.subiendo : vista.foto ? t.cambiarFoto : t.ponerFoto}
            </button>
            {vista.foto && (
              <button className="com-boton" onClick={() => setFoto(null)}>
                {t.quitarFoto}
              </button>
            )}
          </div>
          <input
            ref={elegir}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => (void subir(e.target.files?.[0]), (e.target.value = ''))}
          />
        </div>
        <input
          className="com-perfil-nombre"
          value={nombre}
          maxLength={40}
          placeholder={t.tuNombre}
          autoFocus
          onChange={(e) => setNombre(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void guardar()}
        />
        {yo.insignia === 'fundador' && (
          <label className="com-creditos">
            <input type="checkbox" checked={creditos} onChange={(e) => setCreditos(e.target.checked)} />
            <span>{t.creditos}</span>
          </label>
        )}
        {error && <p className="bad small">{error}</p>}
        <div className="com-caja-pie">
          <button className="esc-cancelar" onClick={onCerrar}>
            {base.cancelar}
          </button>
          <button className="esc-listo" disabled={!nombre.trim() || subiendo || ocupado} onClick={() => void guardar()}>
            {base.guardar}
          </button>
        </div>
      </div>
    </div>
  )
}
