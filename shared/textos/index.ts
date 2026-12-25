import { en as enComposer } from './composer/en.ts'
import { es as esComposer } from './composer/es.ts'
import { en as enEditor } from './editor/en.ts'
import { es as esEditor } from './editor/es.ts'
import { en as enEstudio } from './estudio/en.ts'
import { es as esEstudio } from './estudio/es.ts'
import { en as enFlow } from './flow/en.ts'
import { es as esFlow } from './flow/es.ts'
import { en as enGalerias } from './galerias/en.ts'
import { es as esGalerias } from './galerias/es.ts'
import { en as enLinea } from './linea/en.ts'
import { es as esLinea } from './linea/es.ts'
import { en as enMedios } from './medios/en.ts'
import { es as esMedios } from './medios/es.ts'
import { en as enRedes } from './redes/en.ts'
import { es as esRedes } from './redes/es.ts'
import { en as enRetoque } from './retoque/en.ts'
import { es as esRetoque } from './retoque/es.ts'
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
  composer: { es: esComposer, en: enComposer },
  editor: { es: esEditor, en: enEditor },
  estudio: { es: esEstudio, en: enEstudio },
  flow: { es: esFlow, en: enFlow },
  galerias: { es: esGalerias, en: enGalerias },
  linea: { es: esLinea, en: enLinea },
  medios: { es: esMedios, en: enMedios },
  redes: { es: esRedes, en: enRedes },
  retoque: { es: esRetoque, en: enRetoque },
  voz: { es: esVoz, en: enVoz },
  youtube: { es: esYoutube, en: enYoutube }
}

export const { textos } = diccionarios(areas)
