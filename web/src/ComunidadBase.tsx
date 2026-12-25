import { fechaCorta, hace as haceDesde } from '../../shared/formato'
import { idioma } from '../../shared/idioma'
import type { Autor, CategoriaComunidad, FeedComunidad } from '../../shared/types'
import { LINK } from './etiquetas'
import { Icono as IconoBase, type NombreIcono } from './Iconos'
import { useTextos } from './idioma'
import { textos } from './textos/index.ts'
import './Comunidad.css'

interface Seccion {
  id: CategoriaComunidad
  nombre: string
  icono: NombreIcono
  escribe: string
}
const seccion = (id: Exclude<CategoriaComunidad, 'anuncios'>, icono: NombreIcono): Seccion => ({
  id,
  icono,
  get nombre() {
    return textos('comunidad')[id].nombre
  },
  get escribe() {
    return textos('comunidad')[id].escribe
  }
})
/** Las secciones de la comunidad y lo que se invita a escribir en cada una, en el idioma de ahora. */
export const SECCIONES: Seccion[] = [
  seccion('general', 'hilo'),
  seccion('hice', 'video'),
  seccion('ayuda', 'pregunta'),
  seccion('mejoras', 'flechaArriba'),
  {
    id: 'anuncios',
    icono: 'megafono',
    get nombre() {
      return textos('comunidad').anuncios
    },
    // texto-fijo: solo el creador publica anuncios
    escribe: '¿Qué hay de nuevo en Hermit?'
  }
]
export const seccionDe = (id: CategoriaComunidad) => SECCIONES.find((s) => s.id === id) ?? SECCIONES[0]

export type Yo = FeedComunidad['yo']

export const VISTAS = 'comunidad:vistas'

export function leerVistas(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(VISTAS) ?? '{}')
  } catch {
    return {}
  }
}

export const Icono = ({ de }: { de: NombreIcono }) => <IconoBase de={de} className="com-ico" />

/** «hace 5 min», «hace 3 h», «hace 2 días» y, pasada una semana, la fecha. */
export function hace(iso: string) {
  const ms = Date.parse(iso)
  return Date.now() - ms < 7 * 864e5 ? haceDesde(ms) : fechaCorta(ms)
}
export const fechaLarga = (iso: string) =>
  new Date(iso).toLocaleString(idioma(), { dateStyle: 'full', timeStyle: 'short' })

/** La cara de alguien: su foto, el logo de Hermit si es el creador sin foto, o su inicial. */
export function Cara({ autor, tam = '' }: { autor?: Autor; tam?: '' | 'chica' | 'grande' }) {
  if (autor?.foto) return <img className={`com-cara ${tam}`} src={autor.foto} alt="" />
  if (autor?.creador)
    return (
      <span className={`com-cara hermit ${tam}`}>
        <img src="/icon.svg" alt="" />
      </span>
    )
  return <span className={`com-cara ${tam}`}>{(autor?.nombre.trim() || '·').charAt(0).toUpperCase()}</span>
}

export function Nombre({ autor }: { autor: Autor }) {
  const t = useTextos('comunidad')
  return (
    <span className="com-nombre">
      {autor.nombre || t.sinNombre}
      {autor.creador && <span className="com-creador">{t.creador}</span>}
      {autor.insignia && <span className="com-creador">{autor.insignia === 'fundador' ? t.fundador : t.apoya}</span>}
    </span>
  )
}

/** El texto de una publicación o un comentario, con sus enlaces. */
export function Texto({ texto, className }: { texto: string; className: string }) {
  const partes = texto.split(new RegExp(`(${LINK.source})`, 'g'))
  return (
    <p className={className}>
      {partes.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer">
            {p}
          </a>
        ) : (
          p
        )
      )}
    </p>
  )
}
