import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { SessionMeta } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { useTextos } from './idioma'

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
  const { borrarHilos: t } = useTextos('marco')
  const base = useTextos('base')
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
  const archivos = videos && imagenes ? 'todo' : videos ? 'videos' : imagenes ? 'imagenes' : undefined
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
      title={varios ? t.varios(hilos.length) : t.uno(hilos[0]?.title ?? '')}
      action={archivos ? (varios ? t.soloLosHilos : t.soloElHilo) : base.eliminar}
      danger
      onClose={onClose}
      onConfirm={() => borrar(false)}
      otraAccion={archivos && { etiqueta: t.tambien[archivos], ejecutar: () => borrar(true) }}
    >
      {t.seBorra}
      {ocupados > 0 && ` ${t.ocupados(ocupados)}`}
      {actual?.error && <p className="bad">{actual.error}</p>}
      {archivos && <p>{t.queSeBorra[archivos]}</p>}
    </Confirm>
  )
}
