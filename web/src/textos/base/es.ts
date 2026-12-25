/** Lo que se repite en muchas pantallas, y lo de `api.ts`, `Opciones` y su idioma. Es de todas: ninguna área lo cambia. */
export const es = {
  borrar: 'Borrar',
  cancelar: 'Cancelar',
  cargando: 'Cargando…',
  cerrar: 'Cerrar',
  copiar: 'Copiar',
  deshacer: 'Deshacer',
  eliminar: 'Eliminar',
  guardando: 'Guardando…',
  guardar: 'Guardar',
  quitar: 'Quitar',
  reintentar: 'Reintentar',
  // api.ts
  sinHermit: 'No se pudo hablar con Hermit: puede que se esté reiniciando. Intenta otra vez en unos segundos.',
  rutaDesconocida: 'El servidor aún no conoce esta función: pulsa «Reiniciar backend».',
  respondio: (status: number) => `El servidor respondió ${status}`,
  // OpcionesIdioma.tsx
  idioma: 'Idioma',
  idiomaDeHermit: 'Idioma de Hermit',
  idiomaAyuda: 'El de los menús, los avisos y los errores. Tus videos y tus hilos no cambian.',
  alargado: 'Español alargado (prueba)'
}
