import { HERRAMIENTAS_IMAGEN } from '../../shared/estilos-imagen'
import { textos as textosCompartidos } from '../../shared/textos/index'
import { useTextos } from './idioma'
import { textos } from './textos/index'
import './EjemploEdicionImagen.css'

type Ejemplos = ReturnType<typeof textos<'retoque'>>['ejemplos']

/** Los niveles de zoom de «Vista» más allá de ajustar: se explican igual, una sola vez. */
const ampliados = ['1.25', '1.5', '2', '3']

/** Qué ejemplo explica cada opción de los menús. */
function claveDe(id: string): keyof Ejemplos | undefined {
  if (id === '1') return 'ajustar'
  if (ampliados.includes(id)) return 'ampliar'
  return Object.hasOwn(textos('retoque').ejemplos, id) ? (id as keyof Ejemplos) : undefined
}

export function nombreDeEjemplo(id: string): string | undefined {
  const t = textos('retoque')
  const clave = claveDe(id)
  switch (clave) {
    case undefined:
      return undefined
    case 'ajustar':
      return t.ajustarAlLienzo
    case 'ampliar':
      return `${Number(id) * 100}%`
    case 'limpiar':
      return t.limpiarMarcas
    case 'recorte':
      return t.quitarFondoPng
    case 'mover':
      return t.desplazar
    case 'editar':
    case 'quitar':
    case 'conservar':
      return HERRAMIENTAS_IMAGEN[clave].nombre
    default:
      return textosCompartidos('retoque').ajustes[clave]
  }
}

function EscenaEjemplo({ id, despues }: { id: string; despues: boolean }) {
  const retrato = id === 'retrato'
  const frasco = id === 'producto' || id === 'recorte'
  const zoom = Number(id)
  const escala = Number.isFinite(zoom) ? (despues ? zoom : zoom === 1 ? 2 : 1) : undefined
  return (
    <div className="ejemplo-edicion-escena" data-ejemplo={id} data-despues={despues || undefined} aria-hidden="true">
      <div className="ejemplo-edicion-encuadre" style={escala ? { transform: 'scale(' + escala + ')' } : undefined}>
        <div className="ejemplo-edicion-fondo">
          {!retrato && !frasco && (
            <>
              <i className="ejemplo-edicion-sol" />
              <i className="ejemplo-edicion-montanas" />
            </>
          )}
        </div>
        {!retrato && !frasco && <i className="ejemplo-edicion-casa" />}
        {retrato && <i className="ejemplo-edicion-retrato" />}
        {frasco && <i className="ejemplo-edicion-frasco" />}
        {id === 'reemplazar' && despues && <i className="ejemplo-edicion-arbol" />}
        <i className="ejemplo-edicion-efecto" />
        {['editar', 'quitar', 'conservar', 'limpiar', 'objeto'].includes(id) && !despues && (
          <i className="ejemplo-edicion-zona" />
        )}
      </div>
    </div>
  )
}

export function EjemploEdicionImagen({ id }: { id: string }) {
  const t = useTextos('retoque')
  const clave = claveDe(id)
  if (!clave) return null
  const { descripcion, ejemplo } = t.ejemplos[clave]

  return (
    <div className="ejemplo-edicion">
      <strong className="ejemplo-edicion-titulo">{nombreDeEjemplo(id)}</strong>
      <p>{descripcion}</p>
      <div className="ejemplo-edicion-doble" aria-label={t.ilustracion}>
        <figure>
          <EscenaEjemplo id={id} despues={false} />
          <figcaption>{t.antes}</figcaption>
        </figure>
        <figure>
          <EscenaEjemplo id={id} despues />
          <figcaption>{t.despues}</figcaption>
        </figure>
      </div>
      <p className="ejemplo-edicion-frase">
        <strong>{t.ejemploDeUso}</strong>
        <span>{ejemplo}</span>
      </p>
    </div>
  )
}
