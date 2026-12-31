export const es = {
  // EditorImagen.tsx
  editarImagen: 'Editar imagen',
  volver: 'Volver',
  volverEsc: 'Volver (Esc)',
  descargar: 'Descargar',
  masAcciones: 'Más acciones',
  vistaPrevia: 'Vista previa',
  herramientasDeEdicion: 'Herramientas de edición',
  herramientaActiva: (nombre: string) => `Herramienta activa: ${nombre}`,
  seleccionDeZonas: 'Selección de zonas',
  marcas: 'Marcas',
  limpiarMarcas: 'Limpiar todas las marcas',
  deshacerMarca: 'Deshacer última marca',
  retocarConIA: 'Retocar con IA',
  retocar: 'Retocar',
  composicionConIA: 'Composición con IA',
  composicion: 'Composición',
  aplicarAjuste: 'Aplicar ajuste a la edición',
  exportarTransparente: 'Exportar con transparencia',
  quitarFondoPng: 'Quitar fondo · PNG',
  vista: 'Vista',
  vistaAjustada: 'Vista: ajustar al lienzo',
  vistaAmpliada: (cuanto: number) => `Vista: ${cuanto}% del ajuste`,
  zoom: 'Zoom respecto al ajuste',
  ajustarAlLienzo: 'Ajustar al lienzo',
  navegacion: 'Navegación',
  desplazar: 'Desplazar con arrastre',
  dejarDeDesplazar: 'Salir del modo desplazar',
  compararOriginal: 'Comparar con el original',
  imagenOriginal: 'Imagen original',
  dibujaZona: 'Dibuja a mano alzada para rodear una zona',
  original: 'Original',
  edicion: 'Edición',
  division: 'División entre original y edición',
  divisionValor: (cuanto: number) => `${cuanto}% de imagen original`,
  arrastraLienzo: 'Arrastra la imagen para moverte por el lienzo.',
  ayudas: {
    editar: 'Dibuja alrededor de la zona que quieres cambiar.',
    quitar: 'Dibuja alrededor del objeto que quieres quitar.',
    conservar: 'Dibuja alrededor de lo que quieres conservar.'
  },
  zonasMarcadas: (cuantas: number, tope: number) => `${cuantas} de ${tope} zonas marcadas`,
  eliminarMarca: (numero: number, nombre: string) => `Eliminar marca ${numero} · ${nombre}`,
  chatDeEdicion: 'Chat de edición',
  imagenDePartida: 'Imagen de partida',
  abrirOriginal: 'Abrir original',
  verPrompt: 'Ver prompt mejorado',
  interrumpida: 'La edición se interrumpió',
  enCola: 'En cola',
  preparando: 'Preparando la edición…',
  fondoEliminado: 'Fondo eliminado',
  editadaCon: (modelo: string) => `Imagen editada con ${modelo}`,
  recorteLocal: 'Recorte local',
  verDetalles: 'Ver detalles',
  enElLienzo: 'En el lienzo',
  abrirVersion: 'Abrir versión',
  terminada: 'Edición terminada',
  enviando: 'Enviando edición…',
  ajustesDeEdicion: 'Ajustes de edición',
  quitarAjuste: (nombre: string) => `Quitar ajuste: ${nombre}`,
  describeElCambio: 'Describe el cambio',
  pideUnCambio: 'Pide un cambio en la imagen…',
  directo: 'Directo',
  miDescripcion: 'Mi descripción',
  promptCon: (modelo: string) => `Prompt: ${modelo}`,
  enviarEdicion: 'Enviar edición',
  activaReferencias: 'Activa las imágenes de referencia en Opciones',
  // MetadatosImagen.tsx
  creada: 'Creada <fecha/>',
  editada: 'Editada <fecha/>',
  creadaEl: (fecha: string) => `Creada el ${fecha}`,
  editadaEl: (fecha: string) => `Editada el ${fecha}`,
  // EjemploEdicionImagen.tsx
  ilustracion: 'Ilustración de antes y después',
  antes: 'Antes',
  despues: 'Después',
  ejemploDeUso: 'Ejemplo de uso',
  ejemplos: {
    ajustar: {
      descripcion: 'Encaja la imagen completa dentro del área visible.',
      ejemplo: 'Vuelve a la vista completa después de revisar un detalle.'
    },
    ampliar: {
      descripcion: 'Amplía la vista sin cambiar el archivo ni la posición de las marcas.',
      ejemplo: 'Acércate para revisar el contorno de la casa.'
    },
    editar: {
      descripcion: 'Rodea la parte que quieres editar y describe únicamente el cambio.',
      ejemplo: 'Vuelve azul la casa marcada.'
    },
    quitar: {
      descripcion: 'Rodea el objeto para que la IA lo retire y reconstruya el fondo.',
      ejemplo: 'Quita la casa del paisaje.'
    },
    conservar: {
      descripcion: 'Marca lo que debe mantenerse mientras editas el resto de la imagen.',
      ejemplo: 'Cambia el paisaje a un atardecer y conserva la casa.'
    },
    limpiar: {
      descripcion: 'Borra las selecciones del lienzo. La imagen y tu descripción se conservan.',
      ejemplo: 'Quita las marcas antes de seleccionar otra zona.'
    },
    luz: {
      descripcion: 'Recupera detalle en sombras y equilibra la exposición.',
      ejemplo: 'Aclara un paisaje que salió demasiado oscuro.'
    },
    color: {
      descripcion: 'Ajusta el balance de blancos para recuperar colores naturales.',
      ejemplo: 'Corrige un paisaje con dominante amarilla.'
    },
    detalle: {
      descripcion: 'Mejora la definición de bordes y texturas.',
      ejemplo: 'Haz más nítidas las siluetas de las montañas.'
    },
    restaurar: {
      descripcion: 'Reduce manchas y arañazos en una foto deteriorada.',
      ejemplo: 'Limpia una fotografía antigua del campo.'
    },
    colorizar: {
      descripcion: 'Añade color a una imagen en blanco y negro.',
      ejemplo: 'Devuelve el color al cielo y a las montañas.'
    },
    retrato: {
      descripcion: 'Suaviza brillos e imperfecciones temporales conservando los rasgos.',
      ejemplo: 'Reduce el brillo de la frente sin alterar la expresión.'
    },
    reflejos: {
      descripcion: 'Reduce el brillo superpuesto para recuperar lo que queda detrás.',
      ejemplo: 'Reduce el reflejo de una ventana en el paisaje.'
    },
    perspectiva: {
      descripcion: 'Endereza líneas inclinadas y corrige la caída de las verticales.',
      ejemplo: 'Endereza una foto tomada con la cámara inclinada.'
    },
    fondo: {
      descripcion: 'Cambia el entorno y conserva al sujeto o elemento principal.',
      ejemplo: 'Cambia las montañas por un cielo de atardecer.'
    },
    estilo: {
      descripcion: 'Da otra apariencia a la escena conservando su composición.',
      ejemplo: 'Convierte el paisaje en una ilustración de tonos pastel.'
    },
    objeto: {
      descripcion: 'Añade un elemento en la zona marcada o en el lugar que indiques.',
      ejemplo: 'Agrega rayos y truenos en el cielo.'
    },
    reemplazar: {
      descripcion: 'Cambia un objeto por otro respetando el entorno.',
      ejemplo: 'Sustituye la casa por un árbol.'
    },
    profundidad: {
      descripcion: 'Suaviza el fondo y conserva el motivo principal nítido.',
      ejemplo: 'Desenfoca las montañas y deja la casa enfocada.'
    },
    reencuadre: {
      descripcion: 'Acerca o desplaza el motivo dentro de la proporción actual.',
      ejemplo: 'Dale más protagonismo a la casa.'
    },
    producto: {
      descripcion: 'Presenta un producto con luz suave, fondo limpio y sombra de contacto.',
      ejemplo: 'Convierte la foto de un frasco en una imagen de catálogo.'
    },
    recorte: {
      descripcion: 'Separa el sujeto del fondo y crea una imagen con transparencia.',
      ejemplo: 'Recorta un frasco para usarlo en otra composición.'
    },
    mover: {
      descripcion: 'Mueve la vista ampliada arrastrando el lienzo. Los píxeles quedan intactos.',
      ejemplo: 'Desplázate hacia la derecha para revisar un borde.'
    }
  }
}
