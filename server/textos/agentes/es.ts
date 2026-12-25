export const es = {
  // Los adaptadores (`CLAVES_TURNO`)
  detenido: 'lo detuviste',
  sinCuentaOpenCode: 'Conecta tu cuenta de OpenCode en Opciones: es gratis.',
  sinUsoGratis: 'Se acabó tu uso gratis de OpenCode por ahora (OpenCode no dice cuándo vuelve).',
  modeloSaturado: 'El modelo gratis llegó a su límite por ahora. Espera unos minutos o elige otro modelo gratis.',
  /** `cuando`, como `3 días 2 horas`; vacío si no lo dice. */
  sinCuota: (cuando: string) =>
    `Se acabó tu cuota de este grupo de modelos.${cuando ? ` Se renueva en ${cuando}.` : ''} Mientras, elige abajo un modelo del otro grupo (Gemini, o Claude y GPT) y pulsa «Reintentar».`
}
