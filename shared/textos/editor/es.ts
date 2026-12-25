/** Los nombres de lo que ofrece el Editor: estilos, animaciones, transiciones, filtros y efectos. Las tablas guardan el id. */
export const es = {
  // recortes.ts: el aviso de las escenas que no dicen lo de su guion
  escenasDistintas: (n: string[]) =>
    n.length === 1
      ? `La escena ${n[0]} no dice lo que pide su guion`
      : `Las escenas ${n.slice(0, -1).join(', ')} y ${n[n.length - 1]} no dicen lo que pide su guion`,
  // recortes.ts: los estilos de subtítulos, por su id
  estilos: {
    nitido: 'Nítido',
    placa: 'Placa',
    susurro: 'Susurro',
    marcador: 'Marcador',
    halo: 'Halo',
    relieve: 'Relieve',
    bloque: 'Bloque',
    'una-a-una': 'Una a una'
  },
  // recortes.ts: las animaciones de textos y subtítulos, y sus curvas
  animacionesTexto: {
    fade: 'Fundido',
    pop: 'Pop',
    slide: 'Subir',
    zoom: 'Zoom suave',
    palabras: 'Palabra a palabra',
    maquina: 'Máquina de escribir',
    ninguna: 'Ninguna'
  },
  curvas: { suave: 'Suave', lineal: 'Lineal', pausada: 'Pausada' },
  // recortes.ts: los filtros de color de un clip
  filtros: {
    ninguno: 'Natural',
    calido: 'Cálido',
    frio: 'Frío',
    vivido: 'Vívido',
    cinematografico: 'Cine',
    bn: 'B/N',
    sepia: 'Sepia',
    vigneta: 'Viñeta'
  },
  // recortes.ts: las transiciones, con el corte y las 9 que salieron del menú
  transiciones: {
    corte: 'Corte',
    fade: 'Fundido',
    fadeblack: 'Fundido a negro',
    fadewhite: 'Destello',
    empuje: 'Empuje',
    zoom: 'Zoom',
    desenfoque: 'Desenfoque',
    giro: 'Giro',
    latigazo: 'Latigazo',
    dissolve: 'Disolver',
    slideleft: 'Deslizar ←',
    slideright: 'Deslizar →',
    slideup: 'Deslizar ↑',
    slidedown: 'Deslizar ↓',
    circleopen: 'Círculo abre',
    circleclose: 'Círculo cierra',
    pixelize: 'Pixelar',
    radial: 'Radial'
  },
  // recortes.ts: las animaciones de clip
  animacionesClip: {
    acercar: 'Acercar',
    alejar: 'Alejar',
    golpe: 'Golpe',
    temblor: 'Temblor',
    aparecer: 'Aparecer',
    desvanecer: 'Desvanecer'
  },
  // recortes.ts: por qué no se pudo cambiar una línea de voz
  lineaVoz: {
    sinVoz: (clip: string) => `La escena «${clip}» no tiene voz generada.`,
    sinLinea: (clip: string, linea: number, hay: number) => `«${clip}» no tiene la línea ${linea} (tiene ${hay}).`,
    vacia: 'El texto de la línea no puede quedar vacío.',
    sinPersonaje: (quien: string, hay: string) => `«${quien}» no está en el elenco (hay: ${hay}).`,
    vozAjena: (voz: string) => `La voz «${voz}» no es de ningún personaje del elenco.`
  },
  // efectos.ts: los efectos encima del video
  efectos: { vineta: 'Viñeta', cine: 'Barras de cine', estelas: 'Estelas', barrido: 'Barrido de luz' },
  // imagen-video.ts: los movimientos del video de una imagen
  movimientos: {
    acercarSuave: 'Acercar suave',
    alejar: 'Alejar',
    derecha: 'Paneo a la derecha',
    izquierda: 'Paneo a la izquierda',
    abajo: 'Paneo hacia abajo',
    diagonal: 'Diagonal',
    respiro: 'Respiro',
    granAcercamiento: 'Gran acercamiento',
    quieto: 'Quieto',
    latido: 'Latido'
  },
  // subtitulos.ts: lo que se elige en la card «Subtítulos»
  subtitulos: {
    resaltada: 'Palabra resaltada',
    resaltadaDetalle: 'Pocas palabras grandes; la que se dice, en el color de Hermit',
    clasicos: 'Clásicos',
    clasicosDetalle: 'Una o dos líneas blancas, como en una película',
    mediano: 'Mediano',
    chico: 'Chico',
    grande: 'Grande',
    abajo: 'Abajo',
    centro: 'Al centro',
    arriba: 'Arriba'
  }
}
