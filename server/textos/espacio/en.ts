import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  grupos: {
    temporales: {
      nombre: 'Temporary render files',
      detalle: 'What Remotion leaves in the temporary folder when it bundles and renders. Nothing uses it again.'
    },
    renders: {
      nombre: 'Render chunks',
      detalle:
        'The pieces kept so a render doesn’t have to start over, from videos that are finished or that you haven’t touched in days. Your final videos stay; if you change one, its next render takes longer.'
    },
    modulos: {
      nombre: 'Duplicate dependencies',
      detalle:
        'Each video came with its own copy of the same thing (about 1 GB). Only one stays, shared by all of them.'
    },
    caches: {
      nombre: 'Old bundler caches',
      detalle:
        'Remotion saves a new one every time something changes and never deletes the old ones. The two newest stay.'
    },
    perfiles: {
      nombre: 'Old browser profiles',
      detalle: 'Backup copies of browser profiles that have already been replaced.'
    },
    fuentes: {
      nombre: 'Videos downloaded from the internet',
      detalle:
        'The originals of videos you finished more than a week ago. The final video doesn’t use them; if you redo it, they’re downloaded again.'
    },
    python: {
      nombre: 'Another copy of Hermit’s Python',
      detalle: 'An old installation of the local AI (torch, Whisper) that Hermit no longer uses.'
    },
    adjuntos: {
      nombre: 'Attachments from deleted threads',
      detalle: 'Images and audio you pasted into threads that no longer exist, from more than a week ago.'
    },
    agentes: {
      nombre: 'Leftovers from agents and Python',
      detalle:
        'Empty settings folders that agents create in the style’s folder, and the episodes’ `__pycache__` folders. They’re all recreated automatically.'
    },
    sueltos: {
      nombre: 'Loose files in the style’s folder',
      detalle:
        'What ended up at the top of the style’s folder instead of inside its episode: one-off scripts, screenshots, agent leftovers. Your style’s branding isn’t touched; look through them before deleting.'
    }
  },
  ocupado: 'Space is already being freed up. Wait for it to finish.',
  seQueda: 'One folder is left alone: a video in it is being rendered, exported, or subtitled.',
  grupoDesconocido: 'I don’t know that group.',
  raizDelDisco: 'Choose a folder, not the root of the disk.',
  elRepo: 'That folder is Hermit’s own repo. Choose another one.',
  noEsCarpeta: (ruta) => `${ruta} isn’t a folder.`
}
