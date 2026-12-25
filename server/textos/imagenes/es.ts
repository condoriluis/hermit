import { idioma } from '../../../shared/idioma.ts'

/** Una hora, como la lee la persona: «14:05». */
const hora = (ms: number) => new Date(ms).toLocaleTimeString(idioma(), { hour: '2-digit', minute: '2-digit' })

/** `pausa` recibe el instante en milisegundos: la hora se dice al leerla. La web también la saca de ahí. */
export const es = {
  // server/flow/estudio.ts
  sinCuenta:
    'No hay cuenta de Google conectada: que el usuario conecte una en Opciones → Voz o agregue una en Opciones → Google Flow.',
  pausa: (hasta: number) =>
    `Google Flow limitó temporalmente la generación. Prueba después de las ${hora(hasta)} o elige ChatGPT.`,
  cancelada: 'Cancelaste esta imagen.',
  chatOcupado:
    'Espera a que terminen las imágenes de este chat, o cancela en Imágenes las que esperan, antes de eliminarlas.',
  flowSinTerminar: 'Google Flow no terminó la imagen.',
  recorteInvalido: 'El recorte no devolvió un PNG válido.',
  sinOriginal: 'La imagen original no está disponible.',
  chatgptInvalida: 'ChatGPT devolvió un archivo de imagen inválido.',
  // server/flow/rutas-estudio.ts
  sinDerechos:
    'Para mandar imágenes a Flow (referencias o fotogramas), el usuario debe confirmar que tiene sus derechos, en Opciones → Google Flow. No se generó nada.',
  descripcion: 'Escribe una descripción de hasta 4000 caracteres.',
  opciones: 'Elige un estilo, modelo y formato disponibles.',
  orquestador: 'Elige un orquestador de la lista.',
  sinAgentes: 'Los agentes del estudio no están disponibles.',
  origen: 'Elige una imagen de la galería para editar.',
  marcas: 'Las zonas marcadas no son válidas.',
  ajustes: 'Los ajustes de edición no son válidos.',
  marcasDeRecorte: 'Elige una imagen y usa solo marcas de conservación para el recorte local.',
  sinRecorte: 'El recorte local no está disponible.',
  colaLlena: 'La cola está llena. Espera a que termine alguna imagen.',
  // server/flow/rutas-imagen.ts
  noExiste: 'Esa imagen no existe.',
  yaNoEsta: 'Esa imagen ya no está.',
  sinMusica: 'No pude generar la música.',
  duracion: (min: number, max: number) => `La duración va de ${min} a ${max} segundos.`,
  movimiento: 'Ese movimiento no existe.',
  volumen: 'El volumen va de 0 a 100.',
  sinVideo: (porQue: string) => `No pude pasar la imagen a video: ${porQue}`,
  sinSubir: 'Esa imagen no está subida a Hermit.',
  subidaIlegible: 'La imagen no se pudo leer o pesa más de 25 MB.',
  subidaTipo: 'Sube una imagen PNG o JPG.',
  enEdicion: 'Esta imagen se está usando para una edición. Espera a que termine para borrarla.',
  yaEmpezo: 'Este pedido ya empezó. Podrás borrarlo cuando termine.',
  pedidoYaNoEsta: 'El pedido ya no está en la galería.',
  abiertaEnOtro: 'No pude moverla: puede que otro programa la tenga abierta.',
  enLaPapelera: 'Ya está en la papelera de tu sistema.',
  noEncuentro: 'No encuentro esta imagen.',
  noEsImagen: 'El archivo no es una imagen válida.',
  // server/papelera-imagenes.ts
  sinNombre: 'Escribe un nombre.',
  nombreLargo: (maximo: number) => `El nombre puede tener hasta ${maximo} caracteres.`,
  sitioOcupado: 'Ya hay otro archivo con su nombre en su carpeta: no la devolví para no pisarlo.',
  // server/imagen-codex.ts
  conectaChatGPT: 'Conecta tu cuenta de ChatGPT en Opciones → Agentes.',
  chatgptSinTerminar: 'ChatGPT no terminó la imagen. Mira que a tu cuenta le quede cuota de imágenes.',
  chatgptSinHilo: 'ChatGPT no dijo en qué hilo dejó la imagen.',
  chatgptSinImagen: 'ChatGPT no entregó una sola imagen para este pedido.',
  // server/prompt-imagen.ts
  modeloYaNoEsta: 'Ese modelo ya no está. Elige otro en «Prompt» o usa tu descripción tal cual.',
  sinPrompt: 'El agente no devolvió un prompt de hasta 4000 letras. Vuelve a intentarlo o usa tu descripción tal cual.'
}
