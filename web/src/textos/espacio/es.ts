export const es = {
  titulo: 'Espacio en disco',
  liberando: 'Liberando…',
  liberar: (cuanto: string) => `Liberar ${cuanto}`,
  carpeta: 'Carpeta de videos y trabajo',
  porDefecto: (ruta: string) => `Por defecto: ${ruta}`,
  cargandoCarpeta: 'Cargando carpeta…',
  cambiarCarpeta: 'Cambiar carpeta',
  ejemplo: (ruta: string) => `Ej. ${ruta} (deja vacío para la carpeta por defecto)`,
  midiendo: 'Midiendo lo que se puede borrar…',
  libres: (libre: string, total: string, disco?: string) => `${libre} libres de ${total}${disco ? ` en ${disco}` : ''}`,
  seLiberaron: (cuanto: string) => `Se liberaron ${cuanto}.`,
  nadaTuyo: 'Nada de esto es tuyo: tus videos terminados, tus grabaciones y tus guiones no se tocan.',
  nadaSobra: 'No hay nada que sobre.',
  nota: 'Lo de «Liberar» Hermit también lo borra solo cada 6 horas, cuando nada trabaja. Lo que usa un hilo que está trabajando se queda para la próxima.',
  borrando: 'Borrando…'
}
