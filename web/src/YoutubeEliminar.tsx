import { useState } from 'react'
import type { VideoParaYoutube } from '../../shared/youtube'
import { api } from './api'
import { Confirm } from './Confirm'
import { useTextos } from './idioma'
import { emitir } from './senales'

/** Limpieza local de MP4 terminados en YouTube: confirmación, Papelera y actualización de las galerías. */
export function YoutubeEliminar({
  videos,
  individual,
  disabled,
  onEliminar
}: {
  videos: VideoParaYoutube[]
  individual?: boolean
  disabled?: boolean
  onEliminar(r: { borrados: number; quedan: number; motivo?: string }): void | Promise<void>
}) {
  const t = useTextos('youtube')
  const [confirmar, setConfirmar] = useState(false)
  const candidatos = videos.filter((v) => v.eliminable)
  if (!candidatos.length) return null
  return (
    <>
      <button
        className={individual ? 'ghost small' : 'boton'}
        disabled={disabled}
        title={t.eliminarAyuda}
        onClick={() => setConfirmar(true)}
      >
        {individual ? t.eliminarUno : t.eliminarVarios(candidatos.length)}
      </button>
      {confirmar && (
        <Confirm
          title={t.eliminarPregunta(candidatos.length)}
          action={t.eliminarAccion}
          danger
          onClose={() => setConfirmar(false)}
          onConfirm={async () => {
            const r = await api<{ borrados: number; quedan: number; motivo?: string }>('/api/youtube/eliminar', {
              videos: candidatos.map((v) => ({ cardId: v.cardId, ruta: v.ruta, huella: v.huella }))
            })
            if (r.borrados) emitir('videos')
            await onEliminar(r)
          }}
        >
          <p>{t.eliminarQue}</p>
          <p>{t.eliminarQueda}</p>
        </Confirm>
      )}
    </>
  )
}
