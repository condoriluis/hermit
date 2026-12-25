import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  detenido: 'you stopped it',
  sinCuentaOpenCode: 'Connect your OpenCode account in Settings: it’s free.',
  sinUsoGratis: 'You’ve used up your free OpenCode usage for now (OpenCode doesn’t say when it comes back).',
  modeloSaturado: 'The free model has reached its limit for now. Wait a few minutes or choose another free model.',
  sinCuota: (cuando) =>
    `You’ve used up your quota for this group of models.${cuando ? ` It renews in ${cuando}.` : ''} In the meantime, choose a model from the other group below (Gemini, or Claude and GPT) and click “Retry”.`
}
