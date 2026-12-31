import { plural, sinPunto } from '../../../../shared/textos/diccionarios.ts'

export const es = {
  // MisVideos.tsx
  videos: {
    titulo: 'Mis videos',
    cuenta: (n: number) =>
      `${plural(n, '1 video terminado', `${n} videos terminados`)} de todos tus estilos, del más nuevo al más viejo.`,
    buscando: 'Buscando los videos terminados…',
    forma: 'Forma del video',
    formas: {
      todas: 'Todas',
      todasAyuda: 'Todos los videos',
      vertical: 'Verticales · TikTok, Reels y Shorts',
      horizontal: 'Horizontales · YouTube y videos no verticales'
    },
    ritmo: 'Ritmo de publicación',
    ritmoAyuda: 'Cuántos videos salen y cada cuántos días, en TikTok, Instagram y YouTube',
    eliminarProgramados: (n: number) => `Eliminar los que ya se programaron (${n})`,
    eliminarAyuda: 'Los quita de tu disco, no de las redes',
    todos: 'Todos',
    sinVerticales: 'Aún no hay videos verticales.',
    sinHorizontales: 'Aún no hay videos horizontales.',
    vacio: 'Aún no hay videos terminados. Cada uno sale aquí en cuanto su estilo lo termina.',
    eliminarTitulo: (n: number) => `¿Eliminar ${plural(n, '1 video', `${n} videos`)} de tu disco?`,
    eliminarDelDisco: 'Eliminar del disco',
    eliminarAviso: (estilo: string) =>
      `Van a la Papelera de reciclaje los${estilo ? ` de ${estilo}` : ''} que ya están programados o publicados en todas tus redes. En las redes no cambia nada: siguen saliendo a su hora. Los que están en cola o fallaron se quedan.`,
    quedan: (n: number, motivo: string) =>
      `${plural(n, 'Uno no se borró', `${n} no se borraron`)}: ${sinPunto(motivo)}.`,
    quedanSinMotivo: 'un agente trabaja en su carpeta, o tu sistema no lo dejó mover',
    borrarAyuda: 'Borrar este video',
    compartir: 'Compartir en la comunidad',
    borrarAviso:
      'El archivo del video va a la Papelera de reciclaje, de donde puedes recuperarlo. Lo demás de su carpeta se queda, y lo que ya está programado o subido en tus redes sigue igual.',
    ver: 'Verlo',
    vertical: 'Vertical',
    horizontal: 'Horizontal',
    recortar: 'Recortar',
    recortarAyuda: 'Quitar el ruido de cada clip y elegir transiciones, en la línea de tiempo de su hilo'
  },
  // MisPresentaciones.tsx
  presentaciones: {
    titulo: 'Mis presentaciones',
    cuenta: (n: number) => `${plural(n, '1 presentación', `${n} presentaciones`)}, de la más nueva a la más vieja.`,
    buscando: 'Buscando las presentaciones terminadas…',
    vacio: 'Aún no hay presentaciones. Cada una sale aquí en cuanto su skill la termina.',
    borrarAyuda: 'Borrar esta presentación',
    borrarAviso:
      'Su carpeta entera (el guion, las imágenes y los archivos exportados) va a la Papelera de reciclaje, de donde puedes recuperarla.',
    ver: 'Verla'
  },
  // MisVideos.tsx y MisPresentaciones.tsx
  borrarTitulo: (titulo: string) => `¿Borrar «${titulo}»?`,
  abrirHilo: 'Abrir su hilo',
  // MisVideos.tsx y Modelos3DAcciones.tsx
  abriendo: 'Abriendo…',
  // Piezas.tsx
  sinActualizar: (error: string) => `No se pudo actualizar; ves la última lista. ${error}`,
  // Modelos3D.tsx
  modelos: {
    titulo: 'Modelos 3D',
    intro:
      'Lo que ya está hecho para tus videos. Antes de modelar algo, el agente busca aquí; lo nuevo que hace, lo guarda aquí.',
    teclas: (ultima: number) => `Con el teclado, / busca y del 1 al ${ultima} se elige el tipo.`,
    teclaBuscar: 'Tecla /',
    buscar: 'Buscar: caja, dinero, se abre…',
    borrarBusqueda: 'Borrar la búsqueda',
    tipos: 'Tipos',
    todos: 'Todos',
    tipoAyuda: (para: string, tecla: number) => `${para ? `${para} ` : ''}(tecla ${tecla})`,
    ordenar: 'Ordenar',
    orden: { tipo: 'Por tipo', recientes: 'Recientes', nombre: 'A–Z' },
    cuenta: (n: number, conTipo: boolean, conBusca: boolean) =>
      `<b>${plural(n, '1 modelo', `${n} modelos`)}</b>${conTipo ? ' de <tipo/>' : ''}${conBusca ? ' con «<busca/>»' : ''}`,
    enter: 'Enter abre el primero',
    vacia: 'La biblioteca está vacía',
    vaciaTexto: 'Cada video que haga un modelo 3D lo deja aquí, con su foto y para qué sirve.',
    ninguno: (tipo: string, busca: string) =>
      `Ningún modelo${tipo ? ` de ${tipo}` : ''}${busca ? ` con «${busca}»` : ''}`,
    ningunoTexto: 'El siguiente video que lo necesite lo hará y lo guardará aquí.',
    verTodos: 'Ver todos',
    sinFoto: 'Sin foto',
    copiarAyuda: (id: string) => `Copiar su nombre («${id}») para pedírselo al agente (tecla C)`,
    copiado: 'Copiado',
    arrastra: 'Arrastra para verlo por todos lados',
    arrastraYRueda: 'Arrastra para verlo por todos lados; la rueda lo acerca',
    arrastraGirar: 'Arrastra para girarlo',
    anterior: 'El anterior',
    anteriorTecla: 'El anterior (←)',
    siguiente: 'El siguiente',
    siguienteTecla: 'El siguiente (→)',
    cerrarTecla: 'Cerrar (Esc)',
    verTipo: (tipo: string) => `Ver los de ${tipo}`,
    puede: 'Qué puede hacer',
    seEncuentra: 'Se encuentra por',
    buscarEtiqueta: (etiqueta: string) => `Buscar «${etiqueta}»`,
    codigo: 'En el código',
    necesita: 'Necesita',
    deLaPlantilla: 'Viene con la plantilla de los videos',
    salio: 'Salió de',
    mejorado: 'Mejorado',
    usar: 'Para usarlo, pídeselo al agente por su nombre: <id/>',
    // Visor3D.tsx
    visor: 'Modelo en 3D'
  },
  // Modelos3DAcciones.tsx
  acciones3d: {
    nuevo: 'Nuevo modelo',
    importarGlb: 'Importar .glb',
    respondio: (status: number) => `Hermit respondió ${status}.`,
    importarTitulo: 'Importar un modelo .glb',
    importarTexto:
      'Un modelo hecho fuera de Hermit (Sketchfab, Blender…). Se guarda en la biblioteca con su vista; tarda un minuto.',
    archivo: 'Archivo .glb',
    pasaDe: (mb: number) => `Pasa de ${mb} MB.`,
    nombre: 'Nombre',
    nombreEjemplo: 'Caja fuerte',
    tipo: 'Tipo',
    licencia: 'Licencia (opcional)',
    licenciaEjemplo: 'CC0, CC BY 4.0, propio…',
    importar: 'Importar',
    importando: 'Importando…',
    noSubio: 'No se pudo subir la imagen.',
    nuevoTitulo: 'Nuevo modelo 3D',
    nuevoTexto: 'Describe el objeto. Se abre un hilo donde el agente lo modela, le saca su vista y lo guarda aquí.',
    objeto: 'Qué objeto',
    objetoEjemplo: 'Una caja fuerte de acero con rueda de combinación, que se pueda abrir',
    referencia: 'Imagen de referencia (opcional)',
    deMisImagenes: 'De Mis imágenes',
    abrirHilo: 'Abrir hilo'
  },
  // buscar3d.ts: los tipos de `skills/modelos-3d/categorias.json`, escritos igual que ahí, y el de lo que no dice el suyo.
  tipos: {
    protagonistas: { nombre: 'Protagonistas', para: 'Lo que el video sigue de principio a fin.' },
    objetos: { nombre: 'Objetos', para: 'Cosas que aparecen cuando se nombran.' },
    logos: { nombre: 'Logos e íconos', para: 'Quién es quién, sin escribir su nombre.' },
    medidores: { nombre: 'Medidores', para: 'Una cantidad que sube y baja.' },
    flujos: { nombre: 'Flujos', para: 'Algo que pasa de un lado a otro.' },
    escenarios: { nombre: 'Escenarios', para: 'Dónde pasa la historia; se queda de fondo.' },
    senales: { nombre: 'Señales', para: 'Para agrupar, marcar o señalar.' },
    naturaleza: {
      nombre: 'Naturaleza',
      para: 'Seres y cosas vivas de la naturaleza: plantas, animales, el clima.'
    },
    otros: { nombre: 'Otros', para: '' }
  }
}
