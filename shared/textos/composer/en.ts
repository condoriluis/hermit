import { plural, type Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

const lento = (cuantos: string, tope: number) =>
  `${cuantos}. With more than ${tope} at a time, your computer may slow down and audio may take much longer`

export const en: Textos<typeof es> = {
  yaHay: (trabajando, nuevos, total) =>
    `${trabajando} ${plural(trabajando, 'video is', 'videos are')} already in progress, and ${plural(nuevos, 'this one', 'these')} would make ${total}`,
  son: (total) => `That’s ${total} videos`,
  lento: (cuantos, tope) => `${lento(cuantos, tope)}.`,
  lentoSinDatos: (cuantos, tope) => `${lento(cuantos, tope)}, especially if it’s low on memory.`,
  lentoPoca: (cuantos, tope, libre, porcentaje, total) =>
    `${lento(cuantos, tope)}: only ${libre} MB free (${porcentaje}% of ${total} MB).`,
  lentoJusta: (cuantos, tope, libre, porcentaje) => `${lento(cuantos, tope)}: ${libre} MB free (${porcentaje}%).`
}
