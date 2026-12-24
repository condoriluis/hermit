/**
 * Todas las rutas de `/api` que contesta `server/index.ts`, en el orden en que se prueban (`server/rutas.ts`): las suyas y,
 * entre ellas, los enrutadores de los módulos (`delega`). Gana la primera que coincide, así que el orden importa: las de
 * `/api/codex` y `/api/opencode` van antes que la genérica `/api/:otro/…`, y etapas y subtítulos antes que las acciones
 * de un hilo. `server/rutas.test.ts` fija la lista y el orden.
 *
 * Lo de `index.ts` llega por el `Contexto`: funciones y getters, nunca una copia. `modelos`, `cargandoModelos` y `avance`
 * cambian mientras el servidor corre, y las cards se vuelven a leer con `olvidarCards()`.
 */
import { enlacesApi } from '../enlaces.ts'
import { etapasApi } from '../etapas.ts'
import { piezasApi } from '../piezas.ts'
import { permite } from '../permisos.ts'
import type { Ruta } from '../rutas.ts'
import { rutasAgentesAcceso, rutasAgentesCuentas, rutasAgentesProgramas } from './agentes.ts'
import { rutasArchivos } from './archivos.ts'
import { rutasCards } from './cards.ts'
import type { Contexto } from './contexto.ts'
import { rutasSesionesAcciones, rutasSesionesCrear } from './sesiones.ts'
import {
  rutasSistemaAbrirReiniciar,
  rutasSistemaEstado,
  rutasSistemaLlaves,
  rutasSistemaOpciones,
  rutasSistemaRequisitos,
  rutasSistemaTrabajo
} from './sistema.ts'

/** La tabla, en orden. Solo arma cierres: no toca el contexto hasta que llega una petición. */
export function tabla(c: Contexto): Ruta[] {
  return [
    ...rutasSistemaEstado(c),
    { nombre: 'espacio', delega: (req, res, url) => c.disco.api(req, res, url.pathname) }, // espacio en disco
    ...rutasSistemaTrabajo(c),
    { nombre: 'equipo', delega: (req, res, url) => c.maquina.api(req, res, url.pathname) }, // tu equipo
    { nombre: 'voz', delega: (req, res, url) => c.narrar.api(req, res, url.pathname) }, // voz de AI Studio
    { nombre: 'flow', delega: (req, res, url) => c.generarFlow.api(req, res, url.pathname) }, // Google Flow
    // artículos: la config del blog, solo el creador
    {
      nombre: 'articulos',
      activa: () => permite('articulos'),
      delega: (req, res, url) => c.blog.api(req, res, url.pathname)
    },
    // clips en vivo: solo el creador
    {
      nombre: 'en-vivo',
      activa: () => permite('clips'),
      delega: (req, res, url) => c.enVivoApi.api(req, res, url.pathname)
    },
    ...rutasSistemaOpciones(c),

    ...rutasAgentesCuentas(c),

    ...rutasSistemaLlaves(),

    ...rutasAgentesAcceso(c),

    ...rutasSistemaRequisitos(c),

    ...rutasAgentesProgramas(),

    ...rutasCards(c),

    ...rutasSesionesCrear(c),

    {
      nombre: 'etapas',
      delega: (req, res, url) => etapasApi(req, res, url, c.sessions, c.cards(), c.broadcast, c.miniatura)
    }, // panel de etapas
    {
      nombre: 'piezas',
      delega: (req, res, url) =>
        piezasApi(
          req,
          res,
          url,
          c.sessions,
          c.cards(),
          c.publicar?.marcas,
          c.cuadro,
          c.miniatura,
          c.fotoPrevia,
          undefined,
          c.escribiendo
        )
    }, // galerías; `publicar.marcas`, de redes
    { nombre: 'redes', activa: () => !!c.publicar, delega: (req, res, url) => c.publicar.api(req, res, url) }, // redes
    // videos largos de YouTube
    { nombre: 'youtube', activa: () => !!c.subirLargos, delega: (req, res, url) => c.subirLargos.api(req, res, url) },
    { nombre: 'previas', delega: (req, res, url) => c.previa.api(req, res, url) }, // previas de las cards
    { nombre: 'ideas', activa: () => !!c.idear, delega: (req, res, url) => c.idear!.api(req, res, url) }, // ideas
    { nombre: 'modelos3d-acciones', delega: (req, res, url) => c.acciones3d.api(req, res, url) }, // modelos 3D
    { nombre: 'modelos3d', delega: (req, res, url) => c.biblioteca3d.api(req, res, url) }, // modelos 3D
    { nombre: 'subtitulos', delega: (req, res, url) => c.subtitular.api(req, res, url) }, // subtítulos
    { nombre: 'radar', delega: (req, res, url) => c.noticias.api(req, res, url) }, // radar
    { nombre: 'comunidad', delega: (req, res, url) => c.comunidadApi.api(req, res, url) }, // comunidad
    { nombre: 'enlaces', delega: (req, res, url) => enlacesApi(req, res, url) }, // tarjeta de los enlaces
    { nombre: 'recortes', delega: (req, res, url) => c.recortesApi.api(req, res, url) }, // recortes de los videos de clips

    // Las acciones de un hilo. Una acción que no está aquí no es de nadie: ninguna ruta de abajo empieza por
    // `/api/sessions/`, y sigue la interfaz. Las que no miran el método contestan a cualquiera (Spec 6 las cierra).
    ...rutasSesionesAcciones(c),

    ...rutasArchivos(c),

    ...rutasSistemaAbrirReiniciar(c)
  ]
}
