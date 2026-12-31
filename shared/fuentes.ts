// Las fuentes de todos los estilos de video, en un solo registro: el Editor las ofrece en los selectores de
// subtítulos y textos, y cada render aplica las que su motor sabe dibujar. `familia` es el nombre CSS que usa una
// plantilla Remotion (todas salen de @remotion/google-fonts); `ass` marca las que `unir.py` puede quemar con
// libass, que exige el .ttf en `video-base/assets/fonts`.
export type Fuente = {
  id: string
  nombre: string
  /** Familia CSS para plantillas Remotion; sin ella la fuente solo existe para el quemado ASS. */
  familia?: string
  /** Archivo .ttf dentro de `video-base/assets/fonts` (solo las que `unir.py` sabe quemar). */
  ass?: string
}

// texto-fijo: nombres propios
export const FUENTES: Fuente[] = [
  { id: 'inter', nombre: 'Inter', familia: 'Inter', ass: 'Inter-ExtraBold.ttf' },
  { id: 'anton', nombre: 'Anton', familia: 'Anton', ass: 'Anton-Regular.ttf' },
  { id: 'archivo', nombre: 'Archivo Black', familia: 'Archivo Black', ass: 'ArchivoBlack-Regular.ttf' },
  { id: 'bebas', nombre: 'Bebas Neue', familia: 'Bebas Neue', ass: 'BebasNeue-Regular.ttf' },
  { id: 'varela', nombre: 'Varela Round', familia: 'Varela Round', ass: 'VarelaRound-Regular.ttf' },
  { id: 'courier', nombre: 'Courier Prime', familia: 'Courier Prime', ass: 'CourierPrime-Bold.ttf' },
  { id: 'figtree', nombre: 'Figtree', familia: 'Figtree', ass: 'Figtree-Bold.ttf' },
  { id: 'jbmono', nombre: 'JetBrains Mono', familia: 'JetBrains Mono', ass: 'JetBrainsMono-Bold.ttf' },
  { id: 'marcador', nombre: 'Permanent Marker', familia: 'Permanent Marker', ass: 'PermanentMarker-Regular.ttf' },
  { id: 'lilita', nombre: 'Lilita One', familia: 'Lilita One', ass: 'LilitaOne-Regular.ttf' },
  { id: 'silkscreen', nombre: 'Silkscreen', familia: 'Silkscreen', ass: 'Silkscreen-Regular.ttf' },
  { id: 'newsreader', nombre: 'Newsreader', familia: 'Newsreader', ass: 'Newsreader-Bold.ttf' },
  { id: 'playfair', nombre: 'Playfair Display', familia: 'Playfair Display', ass: 'PlayfairDisplay-Bold.ttf' },
  { id: 'arimo', nombre: 'Arimo', familia: 'Arimo', ass: 'Arimo-Bold.ttf' },
  { id: 'bodoni', nombre: 'Bodoni Moda', familia: 'Bodoni Moda', ass: 'BodoniModa-Bold.ttf' },
  { id: 'caveat', nombre: 'Caveat', familia: 'Caveat', ass: 'Caveat-Bold.ttf' },
  { id: 'archivo-var', nombre: 'Archivo', familia: 'Archivo', ass: 'Archivo-Bold.ttf' }
]

const POR_ID = new Map(FUENTES.map((f) => [f.id, f]))

export function fuentePorId(id: string | undefined): Fuente | undefined {
  return id ? POR_ID.get(id) : undefined
}

/** Las que una plantilla Remotion puede cargar con @remotion/google-fonts (todas las del registro). */
export const FUENTES_REMOTION = FUENTES.filter((f) => f.familia)
/** Las que `unir.py` quema con libass (las que tienen su .ttf en assets/fonts). */
export const FUENTES_ASS = FUENTES.filter((f) => f.ass)
