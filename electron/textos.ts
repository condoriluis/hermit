import { arrancarIdioma, idiomaGuardado } from '../server/idioma.ts'
import { esIdioma, ponerIdioma } from '../shared/idioma.ts'
import { diccionarios, type Textos } from '../shared/textos/diccionarios.ts'

/** Los textos de Electron (menús, diálogos, clic derecho), en los dos idiomas. Se leen con `textos('electron')`, al usarlos. */
const es = {
  // clic-derecho.ts: el clic derecho y el menú de la app (en Windows y Linux no se ve; en Mac es la barra de arriba)
  menu: {
    cortar: 'Cortar',
    copiar: 'Copiar',
    pegar: 'Pegar',
    seleccionarTodo: 'Seleccionar todo',
    acercaDe: 'Acerca de Hermit',
    servicios: 'Servicios',
    ocultar: 'Ocultar Hermit',
    ocultarOtros: 'Ocultar otros',
    mostrarTodo: 'Mostrar todo',
    salir: 'Salir de Hermit',
    editar: 'Editar',
    deshacer: 'Deshacer',
    rehacer: 'Rehacer',
    pegarConEstilo: 'Pegar con el mismo estilo',
    eliminar: 'Eliminar',
    sustituciones: 'Sustituciones',
    verSustituciones: 'Mostrar sustituciones',
    comillas: 'Comillas inteligentes',
    guiones: 'Guiones inteligentes',
    reemplazo: 'Reemplazo de texto',
    voz: 'Voz',
    empezarAHablar: 'Empezar a hablar',
    dejarDeHablar: 'Dejar de hablar',
    ver: 'Ver',
    recargar: 'Recargar',
    recargarSinCache: 'Recargar sin caché',
    herramientas: 'Herramientas de desarrollo',
    tamanoReal: 'Tamaño real',
    acercar: 'Acercar',
    alejar: 'Alejar',
    pantallaCompleta: 'Pantalla completa',
    ventana: 'Ventana',
    minimizar: 'Minimizar',
    zoom: 'Zoom',
    alFrente: 'Traer todo al frente'
  },
  // cierre.ts
  paginaMuda: 'La ventana no contesta: puede perderse lo último que cambiaste.',
  cerrarTitulo: '¿Cerrar Hermit?',
  cerrarTexto: 'Se cierra por completo, sin quedarse de fondo. Ahora no hay nada trabajando.',
  cerrarSi: 'Cerrar Hermit',
  cancelar: 'Cancelar',
  trabajando: 'Hermit está trabajando',
  cortaAlPoner: 'Si pones ahora la versión nueva, se corta esto:',
  cortaAlCerrar: 'Si cierras ahora, se corta esto:',
  ponerDeTodosModos: 'Ponerla de todos modos',
  cerrarDeTodosModos: 'Cerrar de todos modos',
  esperar: 'Esperar',
  noContesta: 'Hermit no contesta',
  noSeSabe: 'No se puede saber si hay algo a medias. Si lo hay, se corta.',
  faltaGuardar: 'Falta guardar un cambio',
  ventanaNoContesta: 'La ventana no contesta',
  noSeGuardo: 'No se pudo guardar. Si sigues, se pierde esto:',
  puedePerderse: 'Si sigues, puede perderse lo último que cambiaste.',
  // espera.ts
  abriendo: 'Preparando Hermit…',
  abriendoEstreno: 'Esto solo pasa la primera vez que abres cada versión.',
  // main.ts
  noVolverAMostrar: 'No volver a mostrar',
  ventanaCaida:
    'La ventana se cerró varias veces seguidas. Recárgala con Ctrl+R: los agentes y tus archivos siguen trabajando.',
  noAbrio: (porque: string) => `No se pudo abrir Hermit: ${porque}`,
  puertoOcupado: (puerto: string) => `El puerto ${puerto} está ocupado por otra aplicación.`,
  puertoOcupadoAyuda: 'Ciérrala y vuelve a abrir Hermit.',
  seCerro: 'Hermit se cerró.',
  seCerroAyuda: (registro: string) => `Lo que pasó está en el registro:\n${registro}`,
  noSeBajo: (porque: string) => `No se pudo bajar la versión nueva: ${porque}. Intenta otra vez.`,
  // google.ts
  googleNoDejo: 'Google no dejó seguir con tu sesión dentro de la app.',
  navegadorNoAbrio: (navegador: string, porque: string) => `No se pudo abrir ${navegador}: ${porque}`,
  noEntraste: 'No entraste con Google en la ventana que se abrió.',
  // navegador.ts
  errorDeCarga: (codigo: number) => `Error ${codigo}`,
  paginaCaida: 'La página se cerró varias veces seguidas'
}

const en: Textos<typeof es> = {
  menu: {
    cortar: 'Cut',
    copiar: 'Copy',
    pegar: 'Paste',
    seleccionarTodo: 'Select all',
    acercaDe: 'About Hermit',
    servicios: 'Services',
    ocultar: 'Hide Hermit',
    ocultarOtros: 'Hide others',
    mostrarTodo: 'Show all',
    salir: 'Quit Hermit',
    editar: 'Edit',
    deshacer: 'Undo',
    rehacer: 'Redo',
    pegarConEstilo: 'Paste and match style',
    eliminar: 'Delete',
    sustituciones: 'Substitutions',
    verSustituciones: 'Show substitutions',
    comillas: 'Smart quotes',
    guiones: 'Smart dashes',
    reemplazo: 'Text replacement',
    voz: 'Speech',
    empezarAHablar: 'Start speaking',
    dejarDeHablar: 'Stop speaking',
    ver: 'View',
    recargar: 'Reload',
    recargarSinCache: 'Reload without cache',
    herramientas: 'Developer tools',
    tamanoReal: 'Actual size',
    acercar: 'Zoom in',
    alejar: 'Zoom out',
    pantallaCompleta: 'Full screen',
    ventana: 'Window',
    minimizar: 'Minimize',
    zoom: 'Zoom',
    alFrente: 'Bring all to front'
  },
  paginaMuda: 'The window isn’t responding: your latest changes may be lost.',
  cerrarTitulo: 'Close Hermit?',
  cerrarTexto: 'It closes completely and doesn’t keep running in the background. Nothing is in progress right now.',
  cerrarSi: 'Close Hermit',
  cancelar: 'Cancel',
  trabajando: 'Hermit is working',
  cortaAlPoner: 'If you install the new version now, this will be interrupted:',
  cortaAlCerrar: 'If you close now, this will be interrupted:',
  ponerDeTodosModos: 'Install anyway',
  cerrarDeTodosModos: 'Close anyway',
  esperar: 'Wait',
  noContesta: 'Hermit isn’t responding',
  noSeSabe: 'There’s no way to tell if something is in progress. If so, it will be interrupted.',
  faltaGuardar: 'A change isn’t saved',
  ventanaNoContesta: 'The window isn’t responding',
  noSeGuardo: 'It couldn’t be saved. If you continue, you’ll lose this:',
  puedePerderse: 'If you continue, your latest changes may be lost.',
  abriendo: 'Getting Hermit ready…',
  abriendoEstreno: 'This only happens the first time you open each version.',
  noVolverAMostrar: 'Don’t show again',
  ventanaCaida:
    'The window crashed several times in a row. Reload it with Ctrl+R: the agents and your files are still working.',
  noAbrio: (porque) => `Couldn’t open Hermit: ${porque}`,
  puertoOcupado: (puerto) => `Port ${puerto} is being used by another app.`,
  puertoOcupadoAyuda: 'Close it and open Hermit again.',
  seCerro: 'Hermit closed.',
  seCerroAyuda: (registro) => `What happened is in the log:\n${registro}`,
  noSeBajo: (porque) => `Couldn’t download the new version: ${porque}. Try again.`,
  googleNoDejo: 'Google didn’t let your session continue inside the app.',
  navegadorNoAbrio: (navegador, porque) => `Couldn’t open ${navegador}: ${porque}`,
  noEntraste: 'You didn’t sign in with Google in the window that opened.',
  errorDeCarga: (codigo) => `Error ${codigo}`,
  paginaCaida: 'The page crashed several times in a row'
}

export const { textos, dicho, enIdioma } = diccionarios({ electron: { es, en } })

/** Cada cuánto se mira si cambió el idioma. Es leer un archivo de unas letras. */
const VUELTA = 1000

/**
 * Pone este proceso en el idioma de la app y lo sigue. Al abrir lo decide con la función del servidor (`arrancarIdioma`,
 * `server/idioma.ts`), y lo guarda antes de levantarlo; después lee el que guarda él. `usada`, si ya se usaba Hermit, se
 * mira antes de que la ventana cree su perfil; `sistema` es el de la computadora. Al cambiar avisa `alCambiarIdioma`. Se
 * lee cada `vuelta` ms: a `fs.watch` lo despertaría todo lo que se escribe en `data/`, y `watchFile` se pierde un cambio
 * recién empezado. Devuelve cómo dejar de mirar.
 */
export function seguirIdioma(app: string, o: { usada: boolean; sistema: string }, vuelta = VUELTA): () => void {
  arrancarIdioma(app, o)
  const reloj = setInterval(() => {
    const i = idiomaGuardado(app)
    if (esIdioma(i)) ponerIdioma(i)
  }, vuelta).unref()
  return () => clearInterval(reloj)
}
