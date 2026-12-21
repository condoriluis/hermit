import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { SessionMeta } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'

/**
 * Eliminar uno o varios hilos, desde su menú o desde la selección de la barra lateral. Si alguno tiene archivos propios (la
 * carpeta de su video, sus imágenes), un segundo botón los borra también (`server/borrar-hilo.ts`); las carpetas que
 * comparte con otro hilo se quedan.
 */
export function BorrarChats({
  hilos,
  ocupados,
  onClose,
  onDeleted
}: {
  hilos: SessionMeta[]
  ocupados: number
  onClose(): void
  onDeleted(ids: string[]): void
}) {
  // Solo se pregunta por los que pueden tener archivos: los de un video o de Imágenes.
  const clave = hilos
    .map((h) => (h.imagenEstudio || h.carpeta || h.lote || h.carpetasGeneradas?.length ? h.id : ''))
    .join(',')
  const [plan, setPlan] = useState<{ clave: string; tipos: ('video' | 'imagen' | null)[]; error?: string }>()
  useEffect(() => {
    let vigente = true
    if (clave)
      Promise.all(
        clave
          .split(',')
          .map((id) => (id ? api<{ tipo: 'video' | 'imagen' | null }>(`/api/sessions/${id}/borrado`) : { tipo: null }))
      ).then(
        (r) => vigente && setPlan({ clave, tipos: r.map((x) => x.tipo) }),
        (e: Error) => vigente && setPlan({ clave, tipos: [], error: e.message })
      )
    return () => {
      vigente = false
    }
  }, [clave])
  const actual = plan?.clave === clave ? plan : undefined
  const videos = !!actual?.tipos.includes('video')
  const imagenes = !!actual?.tipos.includes('imagen')
  const archivos = videos && imagenes ? 'sus videos e imágenes' : videos ? 'sus videos' : 'sus imágenes'
  const varios = hilos.length > 1

  async function borrar(conArchivos: boolean) {
    const ids: string[] = []
    const errores: string[] = []
    for (const [i, h] of hilos.entries()) {
      try {
        const { aviso } = await api<{ aviso?: string }>(
          `/api/sessions/${h.id}/${conArchivos && actual?.tipos[i] ? 'borrado' : 'delete'}`,
          {}
        )
        ids.push(h.id)
        if (aviso) errores.push(aviso)
      } catch (e) {
        errores.push(mensaje(e))
      }
    }
    if (ids.length) onDeleted(ids)
    if (errores.length) throw new Error([...new Set(errores)].join(' '))
  }

  return (
    <Confirm
      title={varios ? `¿Eliminar ${hilos.length} hilos?` : `¿Eliminar «${hilos[0]?.title}»?`}
      action={videos || imagenes ? (varios ? 'Eliminar solo los hilos' : 'Eliminar solo el hilo') : 'Eliminar'}
      danger
      onClose={onClose}
      onConfirm={() => borrar(false)}
      otraAccion={
        videos || imagenes ? { etiqueta: `Eliminar también ${archivos}`, ejecutar: () => borrar(true) } : undefined
      }
    >
      Se borra su historial y no se puede deshacer.
      {ocupados > 0 &&
        ` ${ocupados === 1 ? 'Uno sigue trabajando y se queda' : `${ocupados} siguen trabajando y se quedan`}.`}
      {actual?.error && <p className="bad">{actual.error}</p>}
      {(videos || imagenes) && (
        <p>
          Con «Eliminar también», se borran {archivos} y sus archivos de trabajo. Lo que comparte con otro hilo se
          queda.
        </p>
      )}
    </Confirm>
  )
}
