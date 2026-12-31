import { textos } from './textos/index.ts'

/**
 * Instrucciones visuales reutilizables del estudio. El modelo se elige por separado. `nombre` se enseña, en el idioma de
 * ahora; `guia` la lee el modelo y `guardado` es la palabra que va al disco: esas dos no cambian de idioma.
 */
export const ESTILOS_IMAGEN = {
  libre: {
    get nombre() {
      return textos('retoque').estilos.libre
    },
    guardado: 'Libre',
    guia: ''
  },
  realista: {
    get nombre() {
      return textos('retoque').estilos.realista
    },
    guardado: 'Realista',
    guia: 'Fotografía realista. Luz natural, proporciones creíbles y texturas detalladas.'
  },
  anime: {
    get nombre() {
      return textos('retoque').estilos.anime
    },
    guardado: 'Anime',
    guia: 'Ilustración anime original. Contornos definidos, color expresivo y sombras dibujadas.'
  },
  futurista: {
    get nombre() {
      return textos('retoque').estilos.futurista
    },
    guardado: 'Futurista',
    guia: 'Concepto de ciencia ficción. Tecnología verosímil, profundidad e iluminación ambiental.'
  },
  editorial: {
    get nombre() {
      return textos('retoque').estilos.editorial
    },
    guardado: 'Editorial',
    guia: 'Fotografía editorial. Encuadre deliberado, iluminación de estudio y dirección de arte coherente.'
  },
  acuarela: {
    get nombre() {
      return textos('retoque').estilos.acuarela
    },
    guardado: 'Acuarela',
    guia: 'Ilustración en acuarela sobre papel, con transparencias, bordes orgánicos y grano visible.'
  }
} as const

export type EstiloImagen = keyof typeof ESTILOS_IMAGEN
export const CARD_HISTORIAL_IMAGEN = 'estudio-imagenes'
export const rutaEditorImagen = (id: string) => `#/imagenes/editar/${id}`
export const LIMITE_MARCAS = 8
export const LIMITE_PUNTOS_MARCA = 64
export const LIMITE_ESTUDIO = 10
export const MODELO_RECORTE = 'recorte-local'
/** Una imagen que el usuario subió para editarla (no la generó ningún modelo). */
export const MODELO_SUBIDA = 'subida'
/** El pedido de «Quitar fondo»: se manda y se guarda así en cualquier idioma. Para enseñarlo, `pedidoEnIdioma`. */
export const PEDIDO_RECORTE = 'Quitar el fondo'
/** `nombre` se enseña; `instruccion` la lee el modelo, siempre igual. */
export const HERRAMIENTAS_IMAGEN = {
  editar: {
    get nombre() {
      return textos('retoque').herramientas.editar
    },
    instruccion: 'Aplica los cambios solicitados en esta zona.'
  },
  quitar: {
    get nombre() {
      return textos('retoque').herramientas.quitar
    },
    instruccion: 'Borra el objeto de esta zona y rellena el hueco de forma coherente.'
  },
  conservar: {
    get nombre() {
      return textos('retoque').herramientas.conservar
    },
    instruccion: 'Mantén intacta esta zona, incluso donde se cruce con otra marca.'
  }
} as const
export type HerramientaImagen = keyof typeof HERRAMIENTAS_IMAGEN
// texto-fijo: lo lee el modelo de imagen
export const AJUSTES_EDICION_IMAGEN = {
  luz: 'Equilibra la exposición, recupera detalle en las sombras y suaviza las altas luces. Conserva la dirección de la luz y la composición.',
  color:
    'Corrige el balance de blancos y los dominantes de color. Ajusta el contraste y la saturación con un acabado natural.',
  detalle:
    'Reduce el ruido y mejora la definición de las texturas y los bordes sin inventar rasgos ni cambiar la composición.',
  restaurar: 'Elimina arañazos, manchas y señales de deterioro. Conserva los rostros y el carácter de la fotografía.',
  colorizar:
    'Aplica colores naturales y coherentes con la época. Conserva la textura, los rasgos y la iluminación de la fotografía original.',
  retrato:
    'Suaviza brillos y corrige imperfecciones temporales. Conserva la textura de la piel, la expresión, la edad aparente y la identidad.',
  reflejos:
    'Reduce los reflejos molestos y recupera la visibilidad del contenido detrás de ellos. Conserva la textura y los brillos naturales del material.',
  perspectiva:
    'Endereza el horizonte y corrige la perspectiva de las líneas verticales. Respeta el encuadre y la proporción de la imagen.',
  fondo:
    'Cambia el fondo y mantén intactos el sujeto principal y sus bordes. Integra el nuevo entorno con la perspectiva y la iluminación del sujeto.',
  estilo:
    'Reinterpreta la imagen en un nuevo estilo visual. Conserva el encuadre, la identidad de los sujetos y sus poses.',
  objeto:
    'Añade el elemento que indique en la zona marcada o en la ubicación descrita. Respeta la escala, la perspectiva y las sombras de la escena.',
  reemplazar:
    'Sustituye el elemento marcado o descrito por el que indique. Mantén intactos los elementos de alrededor e integra la luz y las sombras del reemplazo.',
  profundidad:
    'Mantén el sujeto principal nítido y aplica al fondo un desenfoque gradual según la distancia. Conserva los bordes finos y el encuadre.',
  reencuadre:
    'Reencuadra la escena dentro de su proporción actual. Da espacio al sujeto principal y evita cortar partes importantes.',
  producto:
    'Prepara una foto de catálogo con fondo limpio, luz suave y sombra de contacto. Conserva exactamente la forma, el color, las etiquetas y los detalles del producto.'
} as const
export type AjusteEdicionImagen = keyof typeof AJUSTES_EDICION_IMAGEN
/**
 * Cómo se dicen en el pedido que arma el editor cuando no se escribe nada. Lo lee el modelo y se guarda con la imagen: no
 * cambia de idioma ni con lo que diga el menú, que es `textos('retoque').ajustes`.
 * texto-fijo: lo lee el modelo de imagen
 */
const AJUSTES_EN_EL_PEDIDO: Record<AjusteEdicionImagen, string> = {
  luz: 'Mejorar iluminación',
  color: 'Corregir color',
  detalle: 'Recuperar detalle',
  restaurar: 'Restaurar fotografía',
  colorizar: 'Colorizar foto antigua',
  retrato: 'Retocar retrato',
  reflejos: 'Reducir reflejos',
  perspectiva: 'Corregir perspectiva',
  fondo: 'Reemplazar fondo',
  estilo: 'Cambiar estilo visual',
  objeto: 'Añadir un elemento',
  reemplazar: 'Reemplazar un elemento',
  profundidad: 'Desenfocar fondo',
  reencuadre: 'Reencuadrar imagen',
  producto: 'Foto de producto'
}
export const PASOS_IMAGEN = {
  get referencia() {
    return textos('retoque').pasos.referencia
  },
  get prompt() {
    return textos('retoque').pasos.prompt
  },
  get turno() {
    return textos('retoque').pasos.turno
  },
  get configurar() {
    return textos('retoque').pasos.configurar
  },
  get generar() {
    return textos('retoque').pasos.generar
  },
  get recortar() {
    return textos('retoque').pasos.recortar
  },
  get descargar() {
    return textos('retoque').pasos.descargar
  },
  get guardar() {
    return textos('retoque').pasos.guardar
  }
} as const

export type PasoImagen = keyof typeof PASOS_IMAGEN

export interface PuntoImagen {
  x: number
  y: number
}

/** Contorno cerrado en porcentajes. Las marcas antiguas solo guardaban el rectángulo. */
export interface MarcaImagen {
  x: number
  y: number
  ancho: number
  alto: number
  herramienta?: HerramientaImagen
  contorno?: PuntoImagen[]
}

export function areaDeContorno(puntos: PuntoImagen[]): number {
  return (
    Math.abs(
      puntos.reduce((suma, p, i) => {
        const siguiente = puntos[(i + 1) % puntos.length]
        return suma + p.x * siguiente.y - siguiente.x * p.y
      }, 0)
    ) / 2
  )
}

export interface ImagenEstudio {
  id: string
  prompt: string
  estilo: EstiloImagen
  modelo: string
  formato: string
  creada: number
  orquestador?: string
  promptPreparado?: string
  origen?: string
  raiz?: string
  marcas?: MarcaImagen[]
  ajustesEdicion?: AjusteEdicionImagen[]
  /** El nombre que le puso quien la renombró en la biblioteca; sin él, se enseña su prompt. */
  nombre?: string
}

type Edicion = Pick<ImagenEstudio, 'marcas' | 'ajustesEdicion'>

/** Los ajustes van en el orden de sus menús, no en el que se eligieron. */
function pedidoDe({ marcas, ajustesEdicion }: Edicion, quitar: string, nombres: Record<AjusteEdicionImagen, string>) {
  const elegidos = (Object.keys(AJUSTES_EN_EL_PEDIDO) as AjusteEdicionImagen[]).filter((a) =>
    ajustesEdicion?.includes(a)
  )
  return [marcas?.some((m) => m.herramienta === 'quitar') ? quitar : '', ...elegidos.map((a) => nombres[a])]
    .filter(Boolean)
    .join(' · ')
}

/** El pedido de una edición sin nada escrito, solo con zonas y ajustes; '' si no los hay. Es el que se manda y se guarda. */
export const pedidoAutomatico = (edicion: Edicion) =>
  pedidoDe(edicion, 'Quitar los objetos marcados', AJUSTES_EN_EL_PEDIDO)

/** El pedido de una imagen, para enseñarlo: en el idioma de ahora si lo puso Hermit; lo que escribió la persona, igual. */
export function pedidoEnIdioma(imagen: Edicion & Pick<ImagenEstudio, 'prompt' | 'modelo'>): string {
  const { prompt, modelo } = imagen
  const t = textos('retoque')
  if (modelo === MODELO_RECORTE && prompt === PEDIDO_RECORTE) return t.quitarElFondo
  if (modelo === MODELO_SUBIDA && prompt === 'Imagen subida') return t.imagenSubida
  return prompt && prompt === pedidoAutomatico(imagen) ? pedidoDe(imagen, t.quitarMarcados, t.ajustes) : prompt
}
