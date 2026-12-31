import { es as agentes } from '../agentes/es.ts'
import { type Dentro, decirDentro } from '../dentro.ts'

export const es = {
  // server/sessions.ts: avisos que se guardan en el hilo y por qué un lote se detuvo. Con su clave: no cambian de datos.
  /** `voz`: la etapa pide tu voz, y el agente también la puede generar. */
  faltaArchivo: (etapa: string, archivo: string, voz: boolean) =>
    `Falta «${etapa}» (${archivo}): entrégalo en su etapa${voz ? ' o pide que la genere' : ''}; el agente no sigue sin eso.`,
  relevoSigue: 'Hermit abrió una sesión nueva con un resumen de lo hablado, y sigue desde ahí.',
  relevoEspera: 'Tu próximo mensaje abre una sesión nueva con un resumen de lo hablado.',
  compactaraLuego: 'Se resumirá lo antiguo del chat cuando termine el trabajo en curso.',
  compactando: (agente: string) => `${agente} está resumiendo lo antiguo del chat…`,
  sinCompactar: (error: Dentro | string): string =>
    `No se pudo compactar: ${decirDentro({ composer: es, agentes }, error)}`,
  fondoSigue: 'Terminó lo que seguía en segundo plano: Hermit le pide al agente que siga.',
  fondoAcabo: 'Terminó lo que seguía en segundo plano: ya no queda nada trabajando en este hilo.',
  sinAcabarSigue: (falta: readonly string[]) =>
    `El agente cerró su turno con el video sin acabar (falta: ${falta.join(', ')}): Hermit le pide que siga.`,
  sinAcabarTope: (falta: readonly string[], veces: number) =>
    `El video sigue sin acabar (falta: ${falta.join(', ')}) y Hermit ya le pidió ${veces} veces seguidas que siguiera. Dile tú cómo seguir.`,
  pausaDisco: (gb: string) =>
    `Quedan ${gb} GB libres en el disco de los videos, y un render llena varios: libera espacio y dale «Seguir».`,
  pausaError: (titulo: string, error: string) => `«${titulo}»: ${error}`,
  pausaDetenido: (titulo: string) => `«${titulo}»: se detuvo`,
  // server/sessions.ts: errores
  esperaCompactacion: 'Espera a que termine la compactación.',
  sinSesion: 'No existe esa sesión',
  chatDeImagen: 'Este chat es de una imagen: pide el cambio desde su editor, en Imágenes.',
  historialDeImagen: 'Este chat guarda el historial de una imagen.',
  noCompacta: 'Este agente no admite compactación manual.',
  otroProveedor: (de: string, a: string) =>
    `Para cambiar de ${de} a ${a}, abre un hilo nuevo. Cada proveedor conserva su propia conversación.`,
  sigueTrabajando: 'El agente sigue trabajando en este hilo. Detenlo antes de eliminarlo.',
  // server/rutas/sesiones.ts
  sinCard: 'No existe esa card',
  soloCreador: 'Esa card es solo del creador de Hermit.',
  sinLotes: 'Esa card no hace lotes',
  pocosEnlaces: 'Un lote lleva al menos dos enlaces',
  noExiste: 'No existe',
  sinNombre: 'Escribe un nombre.',
  yaEliminado: 'Este chat ya se eliminó.',
  noSeBorro:
    'No se borró: se está renderizando, exportando o subtitulando un video de su carpeta. Espera a que termine.',
  enCola: 'Hay un video en cola de publicación. Retíralo de la cola antes de eliminar sus archivos.',
  quedanArchivos: 'El chat se eliminó. Algunos archivos estaban en uso: se borran solos en cuanto se suelten.',
  /** El título de un hilo que empezó solo con imágenes. */
  imagen: 'Imagen',
  // server/dictado-vivo.ts y server/dictado.ts
  dictadoApoyo: 'El dictado es para quien apoya a Hermit. Apóyalo en Opciones → Apoyo.',
  dictadoEnCurso: 'Ya hay un dictado en curso.',
  dictadoTiempo: 'Se agotó el tiempo del dictado.',
  dictadoNoAbre: (status: number) => `No se pudo abrir el dictado (${status}).`,
  dictadoSinProcesar: 'Deepgram no pudo procesar el dictado.',
  dictadoRaro: 'Deepgram contestó algo que no se entiende.',
  dictadoSinConexion: 'No se pudo conectar con el dictado de Hermit. Revisa tu internet.',
  dictadoLento: 'La conexión va muy lenta. Intenta un dictado más corto.',
  dictadoRuta: 'El dictado va por /api/dictado/vivo.'
}
