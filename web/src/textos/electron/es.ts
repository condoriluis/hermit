export const es = {
  // Navegador.tsx: el botón del encabezado
  navegador: 'Navegador del hilo',
  esconder: 'Esconder el navegador',
  agenteLoUsa: 'El agente está usando el navegador: míralo',
  ver: 'Ver el navegador del hilo',
  // Navegador.tsx: la barra
  arrastraAncho: 'Arrastra para cambiar el ancho',
  atras: 'Atrás',
  adelante: 'Adelante',
  detener: 'Detener',
  recargar: 'Recargar (Mayús+clic: sin caché)',
  escribeDireccion: 'Escribe una dirección o busca en Google',
  direccion: 'Dirección',
  agente: 'Agente',
  agenteAyuda: 'El agente está usando esta página. Puedes mirarla y usarla a la vez.',
  nuevaPestana: 'Nueva pestaña',
  cerrarPestana: 'Cerrar pestaña',
  tamanoDelPanel: 'Volver al tamaño del panel',
  tamanoYZoom: 'Tamaño de la página y zoom',
  abrirFuera: 'Abrir en tu navegador',
  salirDeCompleta: 'Salir de pantalla completa (Esc)',
  pantallaCompleta: 'Pantalla completa',
  // Navegador.tsx: la fila del tamaño y el zoom
  ancho: 'Ancho',
  alto: 'Alto',
  girar: 'Girar',
  alejar: 'Alejar',
  acercar: 'Acercar',
  zoomNormal: 'Volver al 100 %',
  porcentaje: (n: number) => `${n} %`,
  // Navegador.tsx: lo que se ve sin página
  entraConGoogle: (navegador: string) => `Entra con Google en ${navegador}`,
  entraConGoogleAyuda: (navegador: string) =>
    `Google no deja iniciar sesión dentro de una app. Se abrió una ventana de ${navegador}: entra ahí con tu cuenta y esta página sigue sola, ya con la sesión.`,
  noSeAbrio: 'No se pudo abrir la página',
  vacio: 'El navegador del hilo',
  vacioAyuda:
    'Aquí se ve lo que abre el agente, mientras lo hace. También puedes escribir una dirección arriba: lo que inicies aquí, el agente lo tiene en todos los hilos.',
  pestanaVacia: 'Pestaña nueva',
  pestanaVaciaAyuda: 'Escribe una dirección arriba. El agente trabaja en la primera pestaña; esta es tuya.',
  // navegador-medidas.ts
  pantallas: {
    ajustar: 'Ajustar',
    escritorio: 'Escritorio',
    tablet: 'Tablet',
    movil: 'Móvil'
  }
}
