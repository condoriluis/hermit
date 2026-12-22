/**
 * Todas las rutas de `/api` que contesta `server/index.ts`, en el orden en que se prueban (`server/rutas.ts`): las suyas y,
 * entre ellas, los enrutadores de los módulos (`delega`). Gana la primera que coincide, así que el orden importa: las de
 * `/api/codex` y `/api/opencode` van antes que la genérica `/api/:otro/…`, y etapas y subtítulos antes que las acciones
 * de un hilo. `server/rutas.test.ts` fija la lista y el orden.
 *
 * Lo de `index.ts` llega por el `Contexto`: funciones y getters, nunca una copia. `modelos`, `cargandoModelos` y `avance`
 * cambian mientras el servidor corre, y las cards se vuelven a leer con `olvidarCards()`.
 */
import type { Card, Model, ServerPush } from '../../shared/types.ts'
import type { articulos } from '../articulos.ts'
import type { avances } from '../avances.ts'
import type { pendientes } from '../borrar-hilo.ts'
import type { comunidad } from '../comunidad.ts'
import type { CredencialDictado } from '../dictado.ts'
import type { enVivo } from '../en-vivo.ts'
import { enlacesApi } from '../enlaces.ts'
import type { equipo } from '../equipo.ts'
import type { espacio } from '../espacio.ts'
import { etapasApi, piezasApi } from '../etapas.ts'
import type { flow } from '../flow/index.ts'
import type { ideas } from '../ideas/index.ts'
import type { miniaturas } from '../miniaturas.ts'
import type { modelos3d } from '../modelos3d.ts'
import type { modelos3dAcciones } from '../modelos3d-acciones.ts'
import { permite } from '../permisos.ts'
import type { previas } from '../previas.ts'
import type { radar } from '../radar/index.ts'
import type { recortes } from '../recortes.ts'
import type { redes } from '../redes/index.ts'
import type { Ruta } from '../rutas.ts'
import type { Sessions } from '../sessions.ts'
import type { subtitulos } from '../subtitulos.ts'
import type { voz } from '../voz/index.ts'
import type { youtube } from '../youtube.ts'
import { rutasAgentesAcceso, rutasAgentesCuentas, rutasAgentesProgramas } from './agentes.ts'
import { rutasArchivos } from './archivos.ts'
import { rutasCards } from './cards.ts'
import { rutasSesionesAcciones, rutasSesionesCrear } from './sesiones.ts'
import {
  rutasSistemaAbrirReiniciar,
  rutasSistemaEstado,
  rutasSistemaLlaves,
  rutasSistemaOpciones,
  rutasSistemaRequisitos,
  rutasSistemaTrabajo
} from './sistema.ts'

/** Lo de `server/index.ts` que usan las rutas. Lo que cambia va como getter o función, para leerlo en cada petición. */
export type Contexto = {
  APP: string
  VERSION: string
  CARDS: string
  CARDS_TUYAS: string
  ATTACHMENTS: string
  sessions: Sessions
  cards(): Card[]
  cardsVisibles(): Card[]
  /** Que la próxima `cards()` las vuelva a leer: el `cwd` de cada card cambia con la carpeta de trabajo. */
  olvidarCards(): void
  readonly modelos: Model[]
  readonly cargandoModelos: boolean
  pedirModelos(): void
  readonly avance: ReturnType<typeof avances> | undefined
  broadcast(msg: ServerPush): void
  conEtapas(id: string): boolean
  credencialDictado: CredencialDictado
  ocupado(): string | null
  reiniciar(): void
  miniatura: ReturnType<typeof miniaturas>['miniatura']
  cuadro: ReturnType<typeof miniaturas>['cuadro']
  fotoPrevia: ReturnType<typeof miniaturas>['previa']
  porBorrar: ReturnType<typeof pendientes>
  disco: ReturnType<typeof espacio>
  maquina: ReturnType<typeof equipo>
  narrar: ReturnType<typeof voz>
  generarFlow: ReturnType<typeof flow>
  blog: ReturnType<typeof articulos>
  enVivoApi: ReturnType<typeof enVivo>
  publicar: ReturnType<typeof redes>
  subirLargos: ReturnType<typeof youtube>
  previa: ReturnType<typeof previas>
  idear: ReturnType<typeof ideas> | undefined
  acciones3d: ReturnType<typeof modelos3dAcciones>
  biblioteca3d: ReturnType<typeof modelos3d>
  subtitular: ReturnType<typeof subtitulos>
  noticias: ReturnType<typeof radar>
  comunidadApi: ReturnType<typeof comunidad>
  recortesApi: ReturnType<typeof recortes>
}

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
        piezasApi(req, res, url, c.sessions, c.cards(), c.publicar?.marcas, c.cuadro, c.miniatura, c.fotoPrevia)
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
