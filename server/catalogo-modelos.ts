/**
 * Los modelos se preguntan a cada agente que ya se bajó (`server/agentes.ts`), y a DeepSeek con su llave. La
 * interfaz no los espera para enseñar cards y hilos: le llegan por el WebSocket. Se piden al arrancar, al bajar un agente
 * y, si fallaron, otra vez cuando alguien abre la app.
 *
 * Lanzar un programa suele detener el servidor unos 200 ms (docs/agents/rendimiento.md). Con todos los agentes de
 * golpe al abrir Hermit, la interfaz se quedaba sin sus datos: primero la interfaz (`TRAS_ABRIR`) y luego uno por uno.
 *
 * `server/index.ts` lo arma una vez (`catalogoModelos(broadcast)`) y las rutas lo leen por el `Contexto`, con getters.
 */
import { type Proveedor, proveedorDe } from '../shared/providers.ts'
import type { Model, ServerPush } from '../shared/types.ts'
import { alBajarAgente } from './agentes.ts'
import { claudeModels } from './claude.ts'
import { codexModels } from './codex.ts'
import { opencodeModels } from './opencode.ts'
import { OTROS } from './proveedores.ts'

export const TRAS_ABRIR = 1000
const ENTRE_AGENTES = 150

/** El catálogo de modelos de todos los agentes. Lo que cambia (la lista, si se está pidiendo) se lee con funciones. */
export function catalogoModelos(broadcast: (msg: ServerPush) => void) {
  let modelos: Model[] = []
  /** Empieza en `true`: hasta `TRAS_ABRIR` nadie los pide. */
  let cargandoModelos = true
  /** Se pidieron mientras llegaban: al cambiar la cuenta de OpenCode, lo que llegaba ya no vale. */
  let otraVez = false
  function pedirModelos() {
    if (cargandoModelos) return void (otraVez = true)
    cargandoModelos = true
    // Cada proveedor llega por separado: el que tarda no tapa los modelos que ya se pueden elegir.
    const pedidos: [Proveedor, () => Promise<Model[]>][] = [
      ['claude', claudeModels],
      ['codex', codexModels],
      ['opencode', opencodeModels],
      ...Object.entries(OTROS).map(([p, o]): [Proveedor, () => Promise<Model[]>] => [p as Proveedor, o!.modelos])
    ]
    void Promise.allSettled(
      pedidos.map(async ([p, pedir], i) => {
        await new Promise((listo) => setTimeout(listo, i * ENTRE_AGENTES))
        const lista = await pedir()
        // Sin cuenta de OpenCode (o de los demás que no son Claude ni Codex) no hay sus modelos: quitarla los quita.
        if (!lista.length && (p === 'claude' || p === 'codex' || !modelos.some((m) => proveedorDe(m.id) === p))) return
        modelos = [...modelos.filter((m) => proveedorDe(m.id) !== p), ...lista]
        broadcast({ type: 'models', models: modelos })
      })
    ).finally(() => {
      cargandoModelos = false
      if (otraVez) {
        otraVez = false
        pedirModelos()
      }
    })
  }
  // Al bajarse un agente, desde donde sea (Opciones, el primer mensaje de un hilo, conectar su cuenta), llegan sus modelos:
  // si no, quien actualizaba desde una versión que traía Claude Code veía el menú de modelos vacío hasta reabrir Hermit.
  alBajarAgente(pedirModelos)
  return {
    modelos: () => modelos,
    cargandoModelos: () => cargandoModelos,
    pedirModelos,
    /** `TRAS_ABRIR` después de escuchar: desde aquí se pueden pedir, y se piden. */
    empezar() {
      cargandoModelos = false
      pedirModelos()
    }
  }
}
