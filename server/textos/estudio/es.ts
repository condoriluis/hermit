export const es = {
  // server/etapas.ts
  sinHilo: 'No existe',
  imagenAjena: 'No es una imagen de donde trabaja este hilo',
  sinCarpetaDeVideo: 'Este hilo no tiene carpeta de video',
  sinEsaCarpeta: (carpeta: string, donde: string) => `No hay una carpeta «${carpeta}» en ${donde}`,
  sinCarpetaPropia: 'Este hilo no tiene una carpeta de video propia',
  agenteSigue: 'El agente sigue con este video: espera a que termine.',
  edicionMala: 'Ese cambio del video no se puede guardar: le falta algo o tiene un valor que no vale.',
  sinRenderizar: 'Este video no se puede renderizar desde aquí',
  yaRenderiza: 'Ya hay un render en curso.',
  renderAlDia: 'El video ya está renderizado con lo último: edita algo para que cambie.',
  renderNoArranco: (porQue: string) => `No se pudo lanzar el render: ${porQue}`,
  renderFallo: (codigo: number) => `El render salió con código ${codigo}`,
  fueraDeLaCarpeta: 'Fuera de la carpeta',
  // server/rutas/archivos.ts
  sinImagen: 'Esa imagen ya no está.',
  sinAdjunto: 'No existe',
  // server/rutas/cards.ts y server/skills.ts
  sinCard: 'No existe esa card',
  cardDeHermit: 'Las cards de Hermit no se duplican ni se borran.',
  estiloTrabajando: 'Un hilo de este estilo está trabajando. Espera a que termine.',
  skillAbierta: (carpeta: string, porQue: string) =>
    `No se pudo quitar su skill: algo tiene abierto un archivo de ${carpeta}. Ciérralo y vuelve a intentarlo. (${porQue})`,
  copia: (titulo: string) => `${titulo} (copia)`
}
