import { en as enAgentes } from './agentes/en.ts'
import { es as esAgentes } from './agentes/es.ts'
import { en as enBase } from './base/en.ts'
import { es as esBase } from './base/es.ts'
import { en as enChat } from './chat/en.ts'
import { es as esChat } from './chat/es.ts'
import { en as enComposer } from './composer/en.ts'
import { es as esComposer } from './composer/es.ts'
import { en as enComunidad } from './comunidad/en.ts'
import { es as esComunidad } from './comunidad/es.ts'
import { en as enEditor } from './editor/en.ts'
import { es as esEditor } from './editor/es.ts'
import { en as enElectron } from './electron/en.ts'
import { es as esElectron } from './electron/es.ts'
import { en as enEspacio } from './espacio/en.ts'
import { es as esEspacio } from './espacio/es.ts'
import { en as enEstudio } from './estudio/en.ts'
import { es as esEstudio } from './estudio/es.ts'
import { en as enFlow } from './flow/en.ts'
import { es as esFlow } from './flow/es.ts'
import { en as enGalerias } from './galerias/en.ts'
import { es as esGalerias } from './galerias/es.ts'
import { en as enImagenes } from './imagenes/en.ts'
import { es as esImagenes } from './imagenes/es.ts'
import { en as enLegible } from './legible/en.ts'
import { es as esLegible } from './legible/es.ts'
import { en as enLinea } from './linea/en.ts'
import { es as esLinea } from './linea/es.ts'
import { en as enMarco } from './marco/en.ts'
import { es as esMarco } from './marco/es.ts'
import { en as enMedios } from './medios/en.ts'
import { es as esMedios } from './medios/es.ts'
import { en as enOpciones } from './opciones/en.ts'
import { es as esOpciones } from './opciones/es.ts'
import { en as enRedes } from './redes/en.ts'
import { es as esRedes } from './redes/es.ts'
import { en as enRetoque } from './retoque/en.ts'
import { es as esRetoque } from './retoque/es.ts'
import { en as enVoz } from './voz/en.ts'
import { es as esVoz } from './voz/es.ts'
import { en as enYoutube } from './youtube/en.ts'
import { es as esYoutube } from './youtube/es.ts'
import { diccionarios } from '../../../shared/textos/diccionarios.ts'

/**
 * Los textos de la interfaz, por área. En una pantalla se leen con `useTextos` (`web/src/idioma.tsx`); fuera de React,
 * con `textos`, al usarlos.
 * Todas las áreas ya están aquí: quien traduce la suya solo toca su carpeta. Guía: `docs/agents/idiomas.md`.
 */
const areas = {
  agentes: { es: esAgentes, en: enAgentes },
  base: { es: esBase, en: enBase },
  chat: { es: esChat, en: enChat },
  composer: { es: esComposer, en: enComposer },
  comunidad: { es: esComunidad, en: enComunidad },
  editor: { es: esEditor, en: enEditor },
  electron: { es: esElectron, en: enElectron },
  espacio: { es: esEspacio, en: enEspacio },
  estudio: { es: esEstudio, en: enEstudio },
  flow: { es: esFlow, en: enFlow },
  galerias: { es: esGalerias, en: enGalerias },
  imagenes: { es: esImagenes, en: enImagenes },
  legible: { es: esLegible, en: enLegible },
  linea: { es: esLinea, en: enLinea },
  marco: { es: esMarco, en: enMarco },
  medios: { es: esMedios, en: enMedios },
  opciones: { es: esOpciones, en: enOpciones },
  redes: { es: esRedes, en: enRedes },
  retoque: { es: esRetoque, en: enRetoque },
  voz: { es: esVoz, en: enVoz },
  youtube: { es: esYoutube, en: enYoutube }
}

export const { textos } = diccionarios(areas)
