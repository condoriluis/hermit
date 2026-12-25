import { plural } from '../diccionarios.ts'

const lento = (cuantos: string, tope: number) =>
  `${cuantos}. Con más de ${tope} a la vez, la computadora puede ir lenta y el audio puede tardar bastante más`

export const es = {
  // shared/limites.ts. `yaHay` o `son` es la primera frase de los demás.
  yaHay: (trabajando: number, nuevos: number, total: number) =>
    `Ya hay ${trabajando} ${plural(trabajando, 'video', 'videos')} trabajando y con ${plural(nuevos, 'este', 'estos')} serían ${total}`,
  son: (total: number) => `Son ${total} videos`,
  lento: (cuantos: string, tope: number) => `${lento(cuantos, tope)}.`,
  lentoSinDatos: (cuantos: string, tope: number) => `${lento(cuantos, tope)}, sobre todo con poca memoria.`,
  lentoPoca: (cuantos: string, tope: number, libre: number, porcentaje: number, total: number) =>
    `${lento(cuantos, tope)}: solo quedan ${libre} MB libres (${porcentaje} % de ${total} MB).`,
  lentoJusta: (cuantos: string, tope: number, libre: number, porcentaje: number) =>
    `${lento(cuantos, tope)}: quedan ${libre} MB libres (${porcentaje} %).`
}
