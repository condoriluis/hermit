import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { McpStdioServerConfig } from '@anthropic-ai/claude-agent-sdk'
import { VENTA } from '../../shared/venta.ts'

/** El MCP `editor` por stdio para que el agente controle la línea de tiempo mediante acciones auditadas (F6). */
export function mcpEditor(hilo?: string): Record<string, McpStdioServerConfig> {
  const aqui = dirname(fileURLToPath(import.meta.url))
  const script = VENTA ? join(aqui, 'editor', 'mcp.mjs') : join(aqui, 'mcp.mjs')
  if (!existsSync(script) || !process.env.HERMIT_URL) return {}
  return {
    editor: {
      type: 'stdio',
      command: process.execPath,
      args: [script],
      env: { HERMIT_URL: process.env.HERMIT_URL, ...(hilo ? { HERMIT_HILO: hilo } : {}) }
    }
  }
}
