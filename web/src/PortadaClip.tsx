import { Icono } from './Iconos'

/** Lo que el GET del Editor dice de la portada (`server/recortes.ts`): si hay, su dirección con versión y si es vertical. */
export type InfoPortada = { existe: boolean; url?: string; vertical: boolean }

/**
 * La portada al principio de la pista de video, en la cabecera de la fila (Spec 15.B.1): su miniatura con «Portada»
 * (o «Miniatura» en un video horizontal, donde es la de YouTube y no entra al video). Va fuera del eje del tiempo, así
 * que la regla, los imanes, los recortes y el cabezal no cambian. Un clic o Enter abre su diálogo (`EditorPortada.tsx`).
 */
export function PortadaClip({ portada, onAbrir }: { portada: InfoPortada; onAbrir(): void }) {
  const nombre = portada.vertical ? 'Portada' : 'Miniatura'
  return (
    <button
      type="button"
      className={`portada-clip${portada.vertical ? '' : ' horizontal'}${portada.existe ? '' : ' vacia'}`}
      aria-label={portada.existe ? `${nombre}: cambiarla` : `Añadir ${nombre.toLowerCase()}`}
      title={
        portada.vertical
          ? 'La portada: el primer cuadro del video y lo que se ve en el perfil'
          : 'La miniatura de YouTube: no entra en el video'
      }
      onClick={onAbrir}
    >
      {portada.existe && portada.url ? (
        <img src={portada.url} alt="" draggable={false} />
      ) : (
        <span className="portada-clip-vacia">
          <Icono de="imagen" />
          <span>Añadir {nombre.toLowerCase()}</span>
        </span>
      )}
      {portada.existe && <span className="portada-clip-nombre">{nombre}</span>}
    </button>
  )
}
