import type { Card, Model, ServerPush } from '../../shared/types.ts'
import type { articulos } from '../articulos.ts'
import type { avances } from '../avances.ts'
import type { pendientes } from '../borrar-hilo.ts'
import type { comunidad } from '../comunidad.ts'
import type { CredencialDictado } from '../dictado.ts'
import type { enVivo } from '../en-vivo.ts'
import type { equipo } from '../equipo.ts'
import type { espacio } from '../espacio.ts'
import type { flow } from '../flow/index.ts'
import type { ideas } from '../ideas/index.ts'
import type { miniaturas } from '../miniaturas.ts'
import type { modelos3d } from '../modelos3d.ts'
import type { modelos3dAcciones } from '../modelos3d-acciones.ts'
import type { previas } from '../previas.ts'
import type { radar } from '../radar/index.ts'
import type { recortes } from '../recortes.ts'
import type { redes } from '../redes/index.ts'
import type { Sessions } from '../sessions.ts'
import type { subtitulos } from '../subtitulos.ts'
import type { voz } from '../voz/index.ts'
import type { youtube } from '../youtube.ts'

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
  /** Todo lo que trabaja ahora: lo que se cortaría al cerrar Hermit. */
  trabajos(): string[]
  /** Dónde escribe Hermit ahora mismo sin agente: de ahí no se borra nada (`seEscribe`, `server/carpetas.ts`). */
  escribiendo(): string[]
  reiniciar(): void
  /** Cierra los agentes, sus registros y los exports, en orden. */
  cerrar(): void
  /** Tras `cerrar`, se queda quieto hasta que la ventana lo corte. */
  esperarCorte(): void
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
