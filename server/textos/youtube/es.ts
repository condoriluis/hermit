/** Lo que dice el servidor de YouTube. Lo que se guarda (subidas y recomendaciones) lleva su clave: no se cambia. */
export const es = {
  // server/youtube.ts: la conexión con Google
  conexionVencida: 'La conexión con Google venció. Pulsa «Conectar canal» para intentarlo otra vez.',
  permisoRetirado: 'Google retiró el permiso o caducó. Vuelve a conectar el canal.',
  sinAutorizar: 'Google no pudo autorizar el canal. Revisa las credenciales OAuth de escritorio y vuelve a conectarlo.',
  sinCanalConectado: 'Conecta tu canal de YouTube en Opciones antes de subir un video.',
  cuentaSinCanal: 'La cuenta elegida no tiene un canal de YouTube. Conecta la cuenta que lo administra.',
  sinConsultar: (recurso: string, status: number) =>
    `YouTube no permitió consultar ${recurso} (${status}). Revisa la llave de Ideas o la conexión del canal.`,
  esperaConexion: 'Espera a que termine la subida, el análisis o la conexión.',
  faltaCliente: 'Importa primero el JSON de las credenciales OAuth de escritorio de Google Cloud.',
  clienteInvalido:
    'Elige el JSON de un cliente OAuth de tipo «Aplicación de escritorio» en Google Cloud. La llave de API de Ideas no sirve para subir videos.',
  retornoInvalido: 'La conexión no es válida o venció. Vuelve a iniciarla desde Hermit.',
  permisoNegado: 'No se concedió el permiso a Hermit. Puedes conectar el canal de nuevo.',
  sinCodigo: 'Google no devolvió la autorización del canal.',
  sinPermisoFuturo: 'Google no devolvió el permiso para futuras subidas. Vuelve a conectar el canal.',
  canalConectado: 'Canal de YouTube conectado. Puedes cerrar esta pestaña y volver a Hermit.',
  sinConectar: 'No se pudo conectar YouTube.',
  faltaPermisoProgramar: 'Vuelve a conectar YouTube en Opciones para conceder el permiso de programar publicaciones.',
  // server/youtube.ts: la cola y las subidas
  cerradoSubiendo: 'Hermit se cerró durante la subida. Pulsa «Reintentar» para retomarla.',
  sinCompletar: 'No se pudo completar la publicación.',
  conexionCortada: 'Se cortó la conexión con YouTube. Pulsa «Reintentar» para comprobar y retomar la publicación.',
  videoCambioRevisado:
    'El video cambió después de revisarlo. Esta versión no se subió: revisa la nueva antes de programar.',
  agenteEnCarpeta: 'El agente todavía trabaja en la carpeta de este video. Reintenta cuando termine.',
  colaSinGuardar: 'No se pudo guardar la cola de YouTube. Revisa el espacio libre en disco.',
  subidaSinGuardar: 'No se pudo guardar la subida. Revisa el espacio libre en disco.',
  avanceSinGuardar: 'No se pudo guardar el avance de la subida. Revisa el espacio libre en disco.',
  conectaParaSubir: 'Conecta tu canal de YouTube en Opciones antes de subir.',
  esperaOtraSubida: 'Espera a que termine la otra subida o la conexión del canal.',
  agenteEnEstilo: 'Espera a que el agente termine de trabajar en este estilo antes de subir el video.',
  soloQuitarEnCola: 'Solo se pueden quitar los videos que esperan y todavía no llegaron a YouTube.',
  sinCanalParaCola: 'Conecta el canal para ver su cola.',
  // server/youtube.ts: la revisión
  noEsVideo: 'Este archivo no es un video terminado de Hermit.',
  videoCambioAbierto: 'El video cambió desde que abriste la revisión. Vuelve a abrirla para revisar la nueva versión.',
  datosInvalidos: 'Revisa los datos de la publicación.',
  textoLargo: 'El título o la descripción son demasiado largos.',
  miniaturaSinRevisar: 'Elige y revisa la miniatura actual antes de marcar esta publicación como revisada.',
  pesoInvalido: 'El video está vacío o supera los 256 GB que acepta YouTube.',
  faltaRevisado: 'Marca «Título y miniatura revisados» en cada video seleccionado.',
  noHorizontal: 'Este video no se pudo identificar como horizontal. Revisa su archivo antes de programar.',
  faltaFecha: 'Elige una fecha futura, al menos dos minutos después de ahora, para cada video seleccionado.',
  agenteEnSeleccion: 'Un agente todavía trabaja en uno de los videos seleccionados. Reintenta cuando termine.',
  entrePublicaciones: 'Selecciona entre 1 y 200 publicaciones.',
  repetidoEnLote: 'Un video aparece dos veces en la selección. Revisa el lote antes de programar.',
  yaEnCola: 'Uno de estos videos ya está en cola o programado. Actualiza la revisión antes de confirmar.',
  yaPublico: 'Uno de estos videos ya se subió como público o no listado. Revisa su fecha en YouTube Studio.',
  mismaFecha: 'Dos publicaciones tienen la misma fecha y hora. Ajusta sus fechas antes de programarlas.',
  tituloInvalido: 'El título debe tener entre 1 y 100 caracteres, sin < ni >.',
  descripcionInvalida: 'La descripción debe ocupar como máximo 5000 bytes, sin < ni >.',
  faltaPrivacidad: 'Elige la privacidad del video.',
  faltaAudiencia: 'Indica si el video es infantil y si contiene material sintético realista.',
  // server/youtube.ts: las recomendaciones
  faltaTipo: 'Elige título, miniatura o descripción.',
  temaLargo: 'El tema debe ser un texto de hasta 200 caracteres.',
  esperaAgente: 'Espera a que el agente termine de trabajar en este video antes de analizarlo.',
  yaProgramado: 'Este video ya está en cola o programado. Revisa sus datos en YouTube Studio.',
  // server/youtube.ts: eliminar del disco
  faltaVersion: 'Falta la versión del archivo que quieres eliminar. Vuelve a abrir la galería.',
  entreSubidos: 'Selecciona entre 1 y 200 videos subidos.',
  repetido: 'Un video aparece dos veces en la selección.',
  trabajaAgente: 'un agente trabaja en su carpeta',
  esperaPapelera: 'Espera a que termine de enviar los videos a la Papelera.',
  // server/youtube.ts: la ruta, y por qué no se puede reiniciar
  archivoRoto:
    'Tu lista de subidas a YouTube no se pudo leer. Pídele a Hermit en un chat que la recupere antes de subir, para no repetir videos.',
  soloHermit: 'La petición tiene que venir de Hermit.',
  noExiste: 'No existe esta función de YouTube.',
  peticionFallida: 'No se pudo completar la petición de YouTube.',
  enviandoPapelera: 'Se están enviando videos de YouTube a la Papelera.',
  preparandoPublicacion: 'Se está preparando una publicación de YouTube. Espera a que termine.',
  conectandoCanal: 'Se está conectando el canal de YouTube.',
  // server/youtube-catalogo.ts
  miniaturaAjena: 'Elige una miniatura de este video o importa una imagen desde la revisión.',
  miniaturaPesada: 'La miniatura debe ser una imagen PNG o JPEG de hasta 50 MB.',
  miniaturaInvalida: 'YouTube necesita una miniatura PNG o JPEG válida.',
  fuenteHilo: 'Recomendación del hilo del video',
  fuente: (nombre: string) => `Fuente: ${nombre}`,
  // server/youtube-modelo.ts
  faltaModelo: 'Elige el agente y modelo para las recomendaciones de YouTube.',
  modeloDesconocido: 'Ese modelo no está en el catálogo de Hermit. Actualiza la revisión y elige otro.',
  esfuerzoInvalido: 'Elige un esfuerzo que admita ese modelo.',
  // server/youtube-publicacion.ts
  faltaPublicacion: 'Faltan el video, la fecha o la miniatura de la publicación.',
  faltaShort: 'Faltan el video o la fecha de la publicación.',
  yaNoEsta: 'El video subido ya no aparece en YouTube. Revísalo en Studio antes de reintentar.',
  yaEsPublico:
    'El video ya es público o no listado. Revisa su publicación en YouTube Studio; Hermit no cambió su privacidad.',
  fechaPasada:
    'La fecha de publicación ya pasó o está demasiado cerca. El video sigue privado: elige otra fecha y reintenta.',
  fechaCerca: 'La fecha quedó demasiado cerca durante la preparación. El video sigue privado: elige otra fecha.',
  miniaturaCambio: 'La miniatura cambió desde la revisión. Revísala otra vez antes de programar.',
  fechaSinConfirmar: 'YouTube no confirmó la fecha de publicación. Reintenta para comprobar el resultado.',
  // server/youtube-subida.ts
  tamanoCambio: 'El tamaño del video cambió. Termina el render antes de subirlo.',
  sesionInvalida: 'La sesión de subida guardada no es válida.',
  sinEnlace: 'YouTube no devolvió el enlace del video. Reintenta para comprobar la subida.',
  avanceIlegible: 'YouTube devolvió un avance que no se pudo leer.',
  tamanoDistinto: 'YouTube devolvió un tamaño distinto al del archivo.',
  sesionVencida: 'La sesión de subida venció. Pulsa «Reintentar» para iniciar otra.',
  sinSesion: 'YouTube no devolvió una sesión de subida válida.',
  cambioSubiendo: 'El video cambió mientras se subía. Termina el render antes de subirlo.',
  corteAlSubir: 'Se cortó la conexión con YouTube. Puedes reintentar la subida desde donde quedó.',
  bloqueSinConfirmar: 'YouTube no confirmó el último bloque. Reintenta la subida.',
  videoSinConfirmar: 'YouTube todavía no confirmó el video. Reintenta para comprobarlo.',
  autorizacionCaducada: 'La autorización de YouTube caducó. Vuelve a conectar el canal en Opciones.',
  limiteSubidas: 'YouTube alcanzó su límite de subidas. Reintenta más tarde.',
  googleSinCanal: 'Esta cuenta de Google todavía no tiene un canal de YouTube.',
  subidaNegada:
    'YouTube no permitió la subida. Revisa los permisos del canal y que YouTube Data API v3 esté activada en Google Cloud.',
  respondio: (status: number, motivo: string) => `YouTube respondió ${status}${motivo && ` (${motivo})`}.`,
  // server/youtube-redactor.ts
  usoHerramienta:
    'La recomendación intentó usar una herramienta fuera del análisis. Reintenta con las imágenes y datos preparados.',
  agenteCerrado: 'Se cerró el agente de recomendaciones.',
  tardoDemasiado: 'La recomendación tardó demasiado. Puedes reintentar.',
  conectaCodex: 'Conecta Codex en Opciones → Agentes para generar recomendaciones.',
  respuestaInvalida: 'El agente no devolvió una recomendación válida. Reintenta.',
  limiteSemanal: (proveedor: string) =>
    `${proveedor} alcanzó el límite semanal de tu plan. Elige otro agente arriba o espera a que se renueve el límite.`,
  limiteUso: (proveedor: string) =>
    `${proveedor} alcanzó el límite de uso de tu plan. Elige otro agente arriba o espera a que se renueve el límite.`,
  conectaAgente: (proveedor: string) => `Conecta ${proveedor} en Opciones → Agentes y vuelve a intentarlo.`,
  modeloNoDisponible: (proveedor: string) => `El modelo de ${proveedor} no está disponible. Elige otro modelo arriba.`,
  sinFormato: (proveedor: string) =>
    `${proveedor} no terminó de dar formato a la recomendación. Reintenta o elige otro modelo arriba.`,
  agenteFallo: (proveedor: string) => `${proveedor} no pudo completar la recomendación. Reintenta.`,
  // server/youtube-referencias.ts
  limiteComparacion:
    'Se comparan títulos, miniaturas, fechas y vistas. Las vistas no permiten atribuir el resultado al título o miniatura ni conocer su CTR.',
  limiteBusqueda: (consulta: string) =>
    `No se pudo actualizar la búsqueda «${consulta}». Se conserva la investigación disponible.`,
  limiteVistas: 'No se pudieron actualizar las vistas de los resultados de búsqueda.',
  limiteCanal: (canal: string) =>
    `No se pudo medir una muestra del canal ${canal}; no se presenta como outlier medido.`,
  limiteCanales: 'No se pudo obtener una muestra actual de los canales comparables.',
  sinComparables:
    'No se encontraron videos comparables con datos verificables. Investiga el tema en Ideas o ajusta el tema y reintenta.',
  // server/youtube-recomendar.ts: por dónde va
  faseContinuar: 'En cola para continuar',
  faseInterrumpida: 'Interrumpido',
  faseCola: 'En cola',
  enColaPosicion: (posicion: number) => `En cola · posición ${posicion}`,
  faseDescripcion: 'Redactando la descripción con el guion y las fuentes…',
  faseGuion: 'Leyendo el guion y preparando fotogramas…',
  faseComparables: 'Buscando comparables y midiendo sus canales…',
  faseSubtitulos: 'Leyendo el contenido de las referencias por sus subtítulos…',
  faseMiniaturas: 'Analizando miniaturas reales de los videos comparables…',
  faseTitulos: 'Preparando títulos y concepto de miniatura con su evidencia…',
  faseDescripcionLista: 'Descripción lista',
  faseListo: 'Análisis listo',
  faseFallo: 'No se pudo completar el análisis',
  // server/youtube-recomendar.ts
  cerradoAnalizando: 'Hermit se cerró durante el análisis. Puedes reintentar.',
  recomendacionesRotas: 'No se pudo leer el archivo de recomendaciones. Recupéralo antes de generar otras.',
  esperaRecomendacion: 'Espera a que termine la recomendación de este video antes de rellenar otra descripción.',
  faltaGuion:
    'Falta el guion o una descripción suficiente del contenido. Continúa el hilo del video y pide guardar su guion antes de recomendar títulos.',
  faltaSolicitud: 'Faltan los datos de la solicitud. Vuelve a recomendar este video.',
  cambioEnCola: 'El video cambió mientras esperaba en cola. Revisa la nueva versión antes de recomendar.',
  cambioAnalizando: 'El video cambió durante el análisis. Vuelve a recomendar sobre la nueva versión.',
  analisisFallido: 'No se pudo completar el análisis. Revisa las conexiones y reintenta.',
  sinFotogramas: 'No se pudo leer el video para analizar sus fotogramas.',
  sinConsultas: 'El agente no pudo identificar consultas útiles para este video. Ajusta el tema y reintenta.',
  limiteTranscripcion: (id: string) =>
    `El video ${id} no tiene una transcripción disponible; su contenido no se verificó por voz.`,
  limiteSubtitulos: (id: string) =>
    `No se pudieron leer los subtítulos del video ${id}; su contenido no se verificó por voz.`,
  limiteMiniatura: (id: string) =>
    `La miniatura del video ${id} no se pudo inspeccionar; solo se usaron sus metadatos.`,
  sinMiniaturas: 'No se pudo descargar ninguna miniatura comparable. Reintenta para obtener un análisis visual real.',
  descripcionDelAgente: 'La descripción debe ser un texto de hasta 5000 bytes, sin HTML. Reintenta.',
  enlaceAjeno: 'La descripción incluye un enlace que no está en las fuentes del video. Reintenta.',
  recomendacionIncompleta: 'El agente no devolvió un título y una miniatura completos. Reintenta.',
  recomendacionInvalida: 'La recomendación no tiene un formato válido. Reintenta.',
  referenciasInventadas:
    'El agente citó referencias que no están en la investigación. Reintenta para obtener una propuesta verificable.',
  recomendando: 'Hay recomendaciones de YouTube en curso o en cola.'
}
