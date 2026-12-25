export const es = {
  // flow/recorte.ts
  faltaRembg: 'Para quitar el fondo hacen falta Python y rembg: bájalos en Opciones → Herramientas de video.',
  recorteTardo: 'Quitar el fondo tardó demasiado. Vuelve a intentarlo.',
  recorteFallo: 'No se pudo quitar el fondo.',
  recorteFalloPor: (detalle: string) => `No se pudo quitar el fondo: ${detalle}`,
  // flow/hilo-imagen.ts
  tituloImagen: 'Imagen',
  elPrompt: 'El prompt',
  imagenEditada: (enlace: string) => `Imagen editada. [Abrir esta versión en el editor](${enlace})`,
  imagenLista: (enlace: string) => `Imagen lista. [Abrirla en el editor](${enlace})`
}
