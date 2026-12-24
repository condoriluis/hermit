import { programaDe, type Proveedor } from '../shared/providers.ts'
import type { VersionClaude } from '../shared/types.ts'
import { rutaAgente, versionFija, versionVisible } from './agentes.ts'

/**
 * La versión de cada agente, que Opciones enseña en su fila: la del programa que se usa (`server/agentes.ts`), que llega
 * con cada versión de Hermit o con «Actualizar los agentes». Sin él, no está instalado.
 */
export type Agente = Proveedor

export function version(agente: Agente): VersionClaude {
  if (!rutaAgente(agente)) return { instalada: null }
  // DeepSeek corre en Claude Code: su versión es la de Claude Code.
  return { instalada: versionVisible(programaDe(agente)) ?? versionFija(agente) ?? null }
}
