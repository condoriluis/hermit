/**
 * Los WebSockets del servidor: `/ws`, que lleva a cada ventana lo que pasa en los hilos (`broadcast`), y el dictado en
 * vivo (`/api/dictado/vivo`). `server/index.ts` arma `websockets()` antes que los hilos, que mandan por `broadcast`
 * desde que nacen, y registra los upgrades (`escuchar`) después del manejador de peticiones, con su `deConfianza`.
 */
import type { IncomingMessage, Server } from 'node:http'
import { type WebSocket, WebSocketServer } from 'ws'
import type { ServerPush } from '../shared/types.ts'
import type { CredencialDictado } from './dictado.ts'
import { dictadoVivo } from './dictado-vivo.ts'
import { enviarCliente } from './enviar-cliente.ts'

/** `oir`: lo que también oye cada mensaje después de mandarlo (el avance de la barra lateral, que nace más tarde). */
export function websockets(oir: (msg: ServerPush) => void) {
  const clients = new Set<WebSocket>()
  const suscripciones = new Map<WebSocket, string | null>()
  function broadcast(msg: ServerPush) {
    let text: string | undefined
    for (const ws of clients) {
      if (
        (msg.type === 'events' || msg.type === 'draft') &&
        suscripciones.has(ws) &&
        suscripciones.get(ws) !== msg.sessionId
      )
        continue
      text ??= JSON.stringify(msg)
      enviarCliente(ws, text)
    }
    oir(msg)
  }

  /** Los upgrades de `server`: el dictado y `/ws`. Lo demás (el HMR de Vite) lo atiende quien lo registró. */
  function escuchar(
    server: Server,
    deConfianza: (req: IncomingMessage) => boolean,
    credencialDictado: CredencialDictado
  ) {
    const wss = new WebSocketServer({ noServer: true })
    // El dictado: trozos de audio de 250 ms, que Deepgram pasa a texto por el cobro (`server/dictado-vivo.ts`).
    const dictados = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })
    server.on('upgrade', (req, socket, head) => {
      if (req.url === '/api/dictado/vivo') {
        if (!deConfianza(req)) return void socket.destroy()
        return void dictados.handleUpgrade(req, socket, head, (cliente) => void dictadoVivo(cliente, credencialDictado))
      }
      if (req.url !== '/ws') return
      // El WebSocket lleva todo lo que pasa en los hilos: ninguna otra página lo puede abrir.
      if (!deConfianza(req)) return void socket.destroy()
      wss.handleUpgrade(req, socket, head, (ws) => {
        clients.add(ws)
        ws.on('message', (data) => {
          try {
            const msg = JSON.parse(data.toString())
            if (
              msg.type === 'subscribe' &&
              (msg.sessionId === null || (typeof msg.sessionId === 'string' && /^[\w-]+$/.test(msg.sessionId)))
            )
              suscripciones.set(ws, msg.sessionId)
          } catch {
            /* Un mensaje inválido no cambia la suscripción. */
          }
        })
        ws.on('close', () => {
          clients.delete(ws)
          suscripciones.delete(ws)
        })
      })
    })
  }

  return { broadcast, suscripciones, escuchar }
}
