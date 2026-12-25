import { idioma } from '../../../shared/idioma.ts'
import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

const hora = (ms: number) => new Date(ms).toLocaleTimeString(idioma(), { hour: 'numeric', minute: '2-digit' })

export const en: Textos<typeof es> = {
  sinCuenta: 'No Google account is connected. Connect one in Settings → Voice or add one in Settings → Google Flow.',
  pausa: (hasta) =>
    `Google Flow has temporarily limited image generation. Try again after ${hora(hasta)} or choose ChatGPT.`,
  cancelada: 'You canceled this image.',
  chatOcupado:
    'Before deleting this chat, wait for its images to finish, or cancel the ones that are waiting in Images.',
  flowSinTerminar: 'Google Flow didn’t finish the image.',
  recorteInvalido: 'The local cutout didn’t return a valid PNG.',
  sinOriginal: 'The original image isn’t available.',
  chatgptInvalida: 'ChatGPT returned an invalid image file.',
  sinDerechos:
    'To send images to Flow (as references or frames), first confirm that you have the rights to them in Settings → Google Flow. Nothing was generated.',
  descripcion: 'Write a description of up to 4,000 characters.',
  opciones: 'Choose an available style, model, and aspect ratio.',
  orquestador: 'Choose a prompt model from the list.',
  sinAgentes: 'The studio’s agents aren’t available.',
  origen: 'Choose an image from the gallery to edit.',
  marcas: 'The marked areas aren’t valid.',
  ajustes: 'The edit options aren’t valid.',
  marcasDeRecorte: 'For the local cutout, choose an image and mark only areas to keep.',
  sinRecorte: 'The local cutout isn’t available.',
  colaLlena: 'The queue is full. Wait for an image to finish.',
  noExiste: 'That image doesn’t exist.',
  yaNoEsta: 'That image is no longer there.',
  sinMusica: 'Couldn’t generate the music.',
  duracion: (min, max) => `The length must be between ${min} and ${max} seconds.`,
  movimiento: 'That movement doesn’t exist.',
  volumen: 'The volume must be between 0 and 100.',
  sinVideo: (porQue) => `Couldn’t turn the image into a video: ${porQue}`,
  sinSubir: 'That image hasn’t been uploaded to Hermit.',
  subidaIlegible: 'The image couldn’t be read or is larger than 25 MB.',
  subidaTipo: 'Upload a PNG or JPG image.',
  enEdicion: 'This image is being used for an edit. Wait for it to finish before deleting it.',
  yaEmpezo: 'This request has already started. You can delete it when it finishes.',
  pedidoYaNoEsta: 'The request is no longer in the gallery.',
  abiertaEnOtro: 'Couldn’t move it: another program may have it open.',
  enLaPapelera: 'It’s already in your system’s trash.',
  noEncuentro: 'Couldn’t find this image.',
  noEsImagen: 'The file isn’t a valid image.',
  sinNombre: 'Enter a name.',
  nombreLargo: (maximo) => `The name can be up to ${maximo} characters long.`,
  sitioOcupado:
    'There’s already another file with its name in its folder, so it wasn’t restored, to avoid overwriting that file.',
  conectaChatGPT: 'Connect your ChatGPT account in Settings → Agents.',
  chatgptSinTerminar: 'ChatGPT didn’t finish the image. Check that your account has image quota left.',
  chatgptSinHilo: 'ChatGPT didn’t say which thread it left the image in.',
  chatgptSinImagen: 'ChatGPT didn’t deliver a single image for this request.',
  modeloYaNoEsta: 'That model is no longer available. Choose another one in “Prompt” or use your description as is.',
  sinPrompt: 'The agent didn’t return a prompt of up to 4,000 characters. Try again or use your description as is.'
}
