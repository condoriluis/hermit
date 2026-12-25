import { diccionarios, type Textos } from '../shared/textos/diccionarios.ts'

/** Los textos de Electron (menús, diálogos, clic derecho), en los dos idiomas. Se leen con `textos('electron')`, al usarlos. */
const es = {}

const en: Textos<typeof es> = {}

export const { textos } = diccionarios({ electron: { es, en } })
