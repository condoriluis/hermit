export const es = {
  // server/piezas.ts
  fueraDePiezas: 'Fuera de las carpetas de tus piezas',
  piezaNoEsta: 'Esa pieza ya no está.',
  agenteTrabaja: 'Un agente trabaja en su carpeta. Espera a que termine.',
  imagenEnUso: 'No pude moverla: puede que otro programa la tenga abierta.',
  enCola: 'Está en la cola de una red: descártalo ahí (✕ en su insignia) antes de borrarlo.',
  enUso: 'Tu sistema no lo dejó mover a la Papelera: puede que otro programa lo tenga abierto.',
  yaEnPapelera: 'Ya está en la papelera de tu sistema.',
  imagenNoEsta: 'Esa imagen ya no está.',
  pistaNoEsta: 'Esa pista no está.',
  sinMusica: 'No pude generar la música.',
  duracion: (min: number, max: number) => `La duración va de ${min} a ${max} segundos.`,
  movimientoNoExiste: 'Ese movimiento no existe.',
  volumen: 'El volumen va de 0 a 100.',
  noPasoAVideo: (motivo: string) => `No pude pasar la imagen a video: ${motivo}`,
  // server/piezas.ts y server/servir.ts
  noExiste: 'No existe',
  // server/carpetas.ts: el motivo va dentro de otra frase; la otra es la misma, entera.
  seEscribe: 'se está renderizando, exportando o subtitulando un video de su carpeta',
  noSeBorro:
    'No se borró: se está renderizando, exportando o subtitulando un video de su carpeta. Espera a que termine.',
  // server/modelos3d-acciones.ts
  modeloSinNombre: 'Ponle nombre al modelo.',
  importandoOtro: 'Ya se está importando un modelo. Espera a que termine.',
  modeloRepetido: (id: string) => `Ya hay un modelo «${id}» en la biblioteca: ponle otro nombre.`,
  modeloPesado: 'El archivo pasa de 300 MB.',
  noImportado: 'No se pudo importar el modelo.',
  sinDescripcion: 'Describe el objeto que quieres.',
  referenciaNoVale: 'La imagen de referencia tiene que ser una PNG, JPG, WebP o GIF subida desde Hermit.',
  sinAgente: 'Todavía no hay ningún agente con que hacerlo.',
  tituloHilo: (objeto: string) => `Modelo 3D: ${objeto}`,
  importando: 'Se está importando un modelo 3D. Espera a que termine.'
}
