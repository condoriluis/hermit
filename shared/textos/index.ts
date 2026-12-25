import { en as enChat } from './chat/en.ts'
import { es as esChat } from './chat/es.ts'
import { en as enEditor } from './editor/en.ts'
import { es as esEditor } from './editor/es.ts'
import { en as enEstudio } from './estudio/en.ts'
import { es as esEstudio } from './estudio/es.ts'
import { en as enFlow } from './flow/en.ts'
import { es as esFlow } from './flow/es.ts'
import { en as enGalerias } from './galerias/en.ts'
import { es as esGalerias } from './galerias/es.ts'
import { en as enImagenes } from './imagenes/en.ts'
import { es as esImagenes } from './imagenes/es.ts'
import { en as enLinea } from './linea/en.ts'
import { es as esLinea } from './linea/es.ts'
import { en as enRedes } from './redes/en.ts'
import { es as esRedes } from './redes/es.ts'
import { en as enVoz } from './voz/en.ts'
import { es as esVoz } from './voz/es.ts'
import { en as enYoutube } from './youtube/en.ts'
import { es as esYoutube } from './youtube/es.ts'
import { diccionarios } from './diccionarios.ts'

/**
 * Los textos de `shared/`, por área: los que usan el servidor y la web a la vez. Se leen con `textos`, al usarlos.
 * Todas las áreas ya están aquí: quien traduce la suya solo toca su carpeta. Guía: `docs/agents/idiomas.md`.
 */
const areas = {
  chat: { es: esChat, en: enChat },
  editor: { es: esEditor, en: enEditor },
  estudio: { es: esEstudio, en: enEstudio },
  flow: { es: esFlow, en: enFlow },
  galerias: { es: esGalerias, en: enGalerias },
  imagenes: { es: esImagenes, en: enImagenes },
  linea: { es: esLinea, en: enLinea },
  redes: { es: esRedes, en: enRedes },
  voz: { es: esVoz, en: enVoz },
  youtube: { es: esYoutube, en: enYoutube }
}

export const { textos } = diccionarios(areas)
