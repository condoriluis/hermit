export const es = {
  // ritmo.ts: lo que se revisa al guardar un ritmo
  porDiaMal: (min: number, max: number) => `Videos por día: un número de ${min} a ${max}.`,
  cadaDiasMal: (min: number, max: number) => `Cada cuántos días: un número de ${min} a ${max}.`,
  cadaMinMal: (min: number, max: number) => `Minutos entre uno y otro: un número de ${min} a ${max}.`,
  horaPrimero: 'Elige la hora del primero.',
  medianoche: 'El último saldría después de medianoche: empieza antes, o deja menos minutos entre uno y otro.',
  // ritmo.ts: el ritmo en una línea
  resumen: (porDia: number, cadaDias: number, primera: string, ultima: string) => {
    const cuando = cadaDias === 1 ? 'al día' : `cada ${cadaDias} días`
    return porDia === 1 ? `1 ${cuando}, a las ${primera}` : `${porDia} ${cuando}, de ${primera} a ${ultima}`
  }
}
