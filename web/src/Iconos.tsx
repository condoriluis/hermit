/**
 * Los iconos de trazo de Hermit (los de Lucide, lucide.dev): un nombre y sus trazos, del color del texto que los rodea y
 * del tamaño que les dé el CSS. Para la barra lateral y las secciones; los logos de otras marcas van en `Logos.tsx`.
 */
const TRAZOS = {
  mas: ['M12 5v14', 'M5 12h14'],
  foco: [
    'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5',
    'M9 18h6',
    'M10 22h4'
  ],
  video: [
    'M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
    'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5'
  ],
  play: ['M6 3.8a1 1 0 0 1 1.5-.86l11.5 7.2a1 1 0 0 1 0 1.72l-11.5 7.2A1 1 0 0 1 6 18.2z'],
  flechaArriba: ['m5 12 7-7 7 7', 'M12 19V5'],
  descargar: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'],
  subtitulos: [
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
    'M7 15h4',
    'M15 15h2',
    'M7 11h2',
    'M13 11h4'
  ],
  flecha: ['M5 12h14', 'm12 5 7 7-7 7'],
  flechaAbajo: ['M12 5v14', 'm19 12-7 7-7-7'],
  // Las herramientas del agente en el chat: la consola, lo que para algo y lo que espera su hora.
  consola: ['m4 17 6-6-6-6', 'M12 19h8'],
  parar: ['M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'],
  reloj: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 6v6l4 2'],
  pin: [
    'M12 17v5',
    'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z'
  ],
  lapiz: [
    'M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z',
    'm15 5 4 4'
  ],
  basura: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'],
  palomita: ['M20 6 9 17l-5-5'],
  imagen: [
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    'M9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    'm21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21'
  ],
  vertical: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z'],
  horizontal: ['M3 8v8a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z'],
  cuadrada: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z'],
  reabrir: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  hilo: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  tijera: [
    'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    'M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    'M20 4 8.12 15.88',
    'M14.47 14.48 20 20',
    'M8.12 8.12 12 12'
  ],
  // El audio de un clip: la cadena entera si va enlazado a su imagen, partida si ya se separó.
  enlazado: [
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'
  ],
  desenlazado: [
    'm18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'm5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71',
    'M8 2v3',
    'M2 8h3',
    'M16 19v3',
    'M19 16h3'
  ],
  // Las tijeras de la línea de tiempo: el clip partido por la marca — C de esquinas cuadradas.
  corte: ['M5 4h6v16H5', 'M19 4H13v16h6'],
  corteIzq: ['M10 4h6v16h-6'],
  corteDer: ['M15 4H9v16h6'],
  cerrar: ['M18 6 6 18', 'm6 6 12 12'],
  // Comunidad
  pulgar: [
    'M7 10v12',
    'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z'
  ],
  personas: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M22 21v-2a4 4 0 0 0-3-3.87',
    'M16 3.13a4 4 0 0 1 0 7.75'
  ],
  pregunta: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
  megafono: ['m3 11 18-5v12L3 14v-3z', 'M11.6 16.8a3 3 0 1 1-5.8-1.6'],
  compartir: ['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8', 'm16 6-4-4-4 4', 'M12 2v13'],
  campana: [
    'M10.268 21a2 2 0 0 0 3.464 0',
    'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'
  ],
  bandera: [
    'M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528'
  ],
  responder: ['m9 17-5-5 5-5', 'M20 18v-2a4 4 0 0 0-4-4H4'],
  // Los del reproductor del estudio y su línea de tiempo.
  pausa: [
    'M7 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
    'M15 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z'
  ],
  atras: ['M19 20 9 12l10-8z', 'M5 19V5'],
  adelante: ['M5 4l10 8-10 8z', 'M19 5v14'],
  musica: ['M9 18V5l12-2v13', 'M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M18 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  dado: [
    'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
    'M8.5 8.5h.01',
    'M15.5 8.5h.01',
    'M12 12h.01',
    'M8.5 15.5h.01',
    'M15.5 15.5h.01'
  ],
  sonido: [
    'M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z',
    'M16 9a5 5 0 0 1 0 6',
    'M19.4 18.4a9 9 0 0 0 0-12.8'
  ],
  silencio: [
    'M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z',
    'm22 9-6 6',
    'm16 9 6 6'
  ],
  bucle: ['m17 2 4 4-4 4', 'M3 11v-1a4 4 0 0 1 4-4h14', 'm7 22-4-4 4-4', 'M21 13v1a4 4 0 0 1-4 4H3'],
  acercar: ['M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'm21 21-4.3-4.3', 'M11 8v6', 'M8 11h6'],
  alejar: ['M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'm21 21-4.3-4.3', 'M8 11h6'],
  ajustar: ['m18 8 4 4-4 4', 'M2 12h20', 'm6 8-4 4 4 4'],
  flotante: [
    'M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    'M13 12h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z'
  ],
  // Lo elegido en el video para pedir un cambio: un elemento del cuadro, una escena o un tramo.
  mira: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M22 12h-4', 'M6 12H2', 'M12 6V2', 'M12 22v-4'],
  // El radar de noticias, en Opciones.
  radar: [
    'M19.07 4.93A10 10 0 0 0 6.99 3.34',
    'M4 6h.01',
    'M2.29 9.62A10 10 0 1 0 21.31 8.35',
    'M16.24 7.76A6 6 0 1 0 8.23 16.67',
    'M12 18h.01',
    'M17.99 11.66A6 6 0 0 1 15.77 16.67',
    'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    'm13.41 10.59 5.66-5.66'
  ],
  escena: [
    'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
    'M7 3v18',
    'M17 3v18',
    'M3 12h18',
    'M3 7.5h4',
    'M3 16.5h4',
    'M17 7.5h4',
    'M17 16.5h4'
  ],
  tramo: ['M6 7v10', 'M18 7v10', 'M6 12h12'],
  // Los de las cards de estilo (`icon` en cards.json): un televisor con antena, una pizarra, una claqueta, un código y una cara que ríe.
  risa: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M18 13a6 6 0 0 1-6 5 6 6 0 0 1-6-5h12Z', 'M9 9h.01', 'M15 9h.01'],
  noticiero: ['M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'm17 2-5 5-5-5'],
  pizarra: ['M2 3h20', 'M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3', 'm7 21 5-5 5 5'],
  claqueta: [
    'M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z',
    'm6.2 5.3 3.1 3.9',
    'm12.4 3.4 3.1 4',
    'M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z'
  ],
  codigo: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'],
  monigote: [
    'M12 3a3.2 3.2 0 1 0 0 6.4A3.2 3.2 0 0 0 12 3z',
    'M12 9.4v5.6',
    'M12 12l-4.5 3',
    'M12 12l4.5 3',
    'M12 15l-3.5 5.5',
    'M12 15l3.5 5.5'
  ],
  tablero: [
    'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
    'M8 14.5 15.5 7',
    'M8 14.5v.01',
    'M15.5 7v.01',
    'M9.5 11h3.5v3H9.5z'
  ],
  // El pixel art del estilo «máquina en píxeles»: cuadraditos de una retícula.
  pixel: ['M4 4h16v16H4z', 'M8 8h4v4H8z', 'M16 8h4v4h-4z', 'M8 16h4v4H8z', 'M16 16h4v4h-4z', 'M12 12h4v4h-4z'],
  reddit: [
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
    'M8 11.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z',
    'M13 11.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z',
    'M8.5 15.5c1 .8 2.2 1 3.5 1s2.5-.2 3.5-1'
  ],
  barras: ['M3 3v18h18', 'M8 17V9', 'M13 17V5', 'M18 17v-4'],
  // Una bola con un gajo fuera: se ve lo que guarda.
  dentro: ['M11 4a9 9 0 1 0 9 9', 'M11 4v5a4 4 0 1 0 4 4h5', 'M14.5 2.5a7 7 0 0 1 7 7h-7z', 'M11 13v.01'],
  // Un mapa doblado, con su ruta.
  mapa: ['M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z', 'M6.5 14c1.5-3.5 3.5.8 5.5-1.5s2.5-3 4.5-3.5', 'M17 9v.01'],
  trofeo: [
    'M6 9H4.5a2.5 2.5 0 0 1 0-5H6',
    'M18 9h1.5a2.5 2.5 0 0 0 0-5H18',
    'M4 22h16',
    'M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34',
    'M18 2H6v7a6 6 0 0 0 12 0V2z'
  ],
  fuego: [
    'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z'
  ],
  misterio: ['M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'm21 21-4.3-4.3', 'M11 8v.01', 'M11 11v3'],
  huella: [
    'M9 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'M15 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'M5 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'M19 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'M12 21a5 4 0 0 0 5-4c0-2-2-4-5-4s-5 2-5 4a5 4 0 0 0 5 4z'
  ],
  fruta: [
    'M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z',
    'M10 2c1 .5 2 2 2 5'
  ],
  teatro: [
    'M3 8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8z',
    'M9 10h.01',
    'M15 10h.01',
    'M9.5 15.5a3.5 3.5 0 0 0 5 0'
  ],
  // El navegador de cada hilo.
  globo: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 'M2 12h20'],
  izquierda: ['m12 19-7-7 7-7', 'M19 12H5'],
  recargar: ['M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8', 'M21 3v5h-5'],
  fuera: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
  monitor: ['M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 21h8', 'M12 17v4'],
  movil: ['M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M12 18h.01'],
  calendario: [
    'M8 2v4',
    'M16 2v4',
    'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    'M3 10h18'
  ],
  carpeta: [
    'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
  ],
  documento: [
    'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z',
    'M14 2v4a2 2 0 0 0 2 2h4',
    'M10 9H8',
    'M16 13H8',
    'M16 17H8'
  ],
  ojo: [
    'M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0',
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'
  ],
  diapositivas: [
    'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
    'M8.5 17.5v-4',
    'M12.5 17.5V9.5',
    'M16.5 17.5v-6'
  ],
  panelDerecho: ['M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z', 'M15 4v16'],
  // El menú «Voz»: buscar, grabar tu voz y guardar una en favoritas.
  buscar: ['M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'm21 21-4.3-4.3'],
  microfono: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'],
  estrella: [
    'M11.53 2.3a.53.53 0 0 1 .95 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .29-.9l5.17-.76a2.12 2.12 0 0 0 1.6-1.16z'
  ],
  // El marco de la app: la cabecera y la barra de estado (como los de un IDE).
  panel: ['M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M9.5 4v16'],
  navAtras: ['m15 18-6-6 6-6'],
  navAdelante: ['m9 18 6-6-6-6'],
  ajustes: [
    'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'
  ],
  usuario: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
  minimizar: ['M5 12h14'],
  maximizar: ['M5 5h14v14H5z'],
  restaurar: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
  tres: [
    'M4 6h.01',
    'M12 6h.01',
    'M20 6h.01',
    'M4 12h.01',
    'M12 12h.01',
    'M20 12h.01',
    'M4 18h.01',
    'M12 18h.01',
    'M20 18h.01'
  ],
  // «Más acciones» de una tarjeta: tres puntos en fila (`tres` es la rejilla de 3 × 3).
  puntos: [
    'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
    'M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
    'M19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z'
  ],
  // Modelos 3D: un hilo de «Nuevo modelo» e «Importar .glb», y la biblioteca.
  cubo: [
    'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z',
    'm3.3 7 8.7 5 8.7-5',
    'M12 22V12'
  ],
  importar: ['M12 3v12', 'm8 11 4 4 4-4', 'M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4'],
  copiar: [
    'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z',
    'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2'
  ],
  ordenar: ['m21 16-4 4-4-4', 'M17 20V4', 'm3 8 4-4 4 4', 'M7 4v16'],
  anterior: ['m15 18-6-6 6-6'],
  siguiente: ['m9 18 6-6-6-6'],
  girar: ['M3 12a9 3 0 0 0 18 0', 'M3 12a9 3 0 0 1 15.5-2.1', 'm16 7 2.5 2.9-3.3 1.6'],
  // El asa para arrastrar la ventana flotante del video (las flechas de «mover» de Lucide).
  mover: ['M5 9l-3 3 3 3', 'M9 5l3-3 3 3', 'M15 19l-3 3-3-3', 'M19 9l3 3-3 3', 'M2 12h20', 'M12 2v20'],
  // El estudio de Imágenes y su editor: avisos, zonas que conservar y las ayudas de los selectores.
  alerta: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4', 'M12 17h.01'],
  escudo: [
    'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
    'm9 12 2 2 4-4'
  ],
  informacion: ['M12 11v5', 'M12 8h.01', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z'],
  // Controles de la línea de tiempo (F1): deshacer/rehacer, imán de snap y atajos de teclado.
  deshacer: ['M3 7v6h6', 'M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13'],
  rehacer: ['M21 7v6h-6', 'M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7'],
  iman: ['M6 4v7a6 6 0 0 0 12 0V4', 'M6 4h3v7a3 3 0 0 0 6 0V4h3', 'M6 8h3', 'M15 8h3'],
  teclado: [
    'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
    'M6 10h.01',
    'M10 10h.01',
    'M14 10h.01',
    'M18 10h.01',
    'M8 14h8'
  ],
  // F3: bloqueo/ocultar pista, duplicar, congelar fotograma, reversa, velocidad y keyframe.
  candado: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z'],
  candadoAbierto: ['M7 11V7a5 5 0 0 1 9.9-1', 'M5 11h14v10H5z'],
  ojoOff: [
    'm2 2 20 20',
    'M6.71 6.71C4.42 8.26 2.78 10.22 2.06 12c1.27 2.9 4.83 6 9.94 6 1.78 0 3.4-.38 4.82-1.01',
    'M10.73 5.08A10.4 10.4 0 0 1 12 5c5.11 0 8.67 3.1 9.94 6a10.7 10.7 0 0 1-2.29 3.29'
  ],
  duplicar: ['M8 8h12v12H8z', 'M16 8V4H4v12h4'],
  congelar: ['M12 2v20', 'M2 12h20', 'm4.93 4.93 14.14 14.14', 'm19.07 4.93-14.14 14.14'],
  reversa: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'],
  // Dos tomas que se cruzan: la pestaña Transiciones del panel Medios.
  transicion: ['M4 5l8 7-8 7z', 'M20 5l-8 7 8 7z'],
  // Un destello: los efectos encima del video.
  destello: ['M10 4l1.8 5.2L17 11l-5.2 1.8L10 18l-1.8-5.2L3 11l5.2-1.8z', 'M19 3v4', 'M17 5h4', 'M19 17v4', 'M17 19h4'],
  rombo: ['M12 3 21 12 12 21 3 12Z'],
  texto: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'],
  // Los retoques del editor de imágenes: cada uno con el suyo.
  paleta: [
    'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4.5 4H15a2 2 0 0 0-1.5 3.3c.6.7.2 2.7-1.5 2.7z',
    'M7.5 11.5h.01',
    'M10 7h.01',
    'M15 7.5h.01',
    'M17.5 11.5h.01'
  ],
  pincel: [
    'M18.4 2.6a2.1 2.1 0 0 1 3 3L13 14l-3-3z',
    'M10 11c-3 0-4.5 1.5-5 4-.4 2-1 3.5-3 4.5 3.5 1.5 9 1 10.5-2.5.6-1.5.5-2.9-.5-3.5'
  ],
  perspectiva: ['M7 4h10l4 16H3z', 'M12 4v16', 'M5 12h14'],
  atenuar: [
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M12 3h.01',
    'M12 21h.01',
    'M3 12h.01',
    'M21 12h.01',
    'M5.6 5.6h.01',
    'M18.4 5.6h.01',
    'M5.6 18.4h.01',
    'M18.4 18.4h.01'
  ]
}

export type NombreIcono = keyof typeof TRAZOS
export const esIcono = (nombre: string): nombre is NombreIcono => Object.hasOwn(TRAZOS, nombre)

export function Icono({ de, className = 'ico' }: { de: NombreIcono; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TRAZOS[de].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
