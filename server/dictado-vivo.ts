/**
 * El dictado en vivo (`/api/dictado/vivo`): el navegador manda trozos de audio de 250 ms y este servidor los pasa por
 * WebSocket al cobro de Hermit (`licencias/src/dictado.ts`), que los pasa a Deepgram con sus llaves. Vuelven los
 * resultados provisionales y finales de Deepgram, y al navegador solo le llega el texto (`{tipo:'texto', final}`).
 * Uno a la vez, 12 MB y 80 s como mucho.
 */
import { WebSocket } from 'ws'
import type { Dicho } from '../shared/errores.ts'
import { idioma } from '../shared/idioma.ts'
import type { Credencial } from './comunidad.ts'
import { cabecerasDe, NUBE, type CredencialDictado } from './dictado.ts'
import { enIdioma, textos } from './textos/index.ts'

let activo = false

/** Con el idioma de la app: en él se espera que hables (`vivo`, `licencias/src/dictado.ts`) y van los errores. */
export const cabecerasVivo = (c: Credencial) => ({
  ...cabecerasDe(c),
  'x-hermit-idioma': idioma() === 'en' ? 'en' : 'es-419'
})

const conectarA = (c: Credencial) =>
  new WebSocket(`${NUBE.replace(/^http/, 'ws')}/dictado/vivo`, { headers: cabecerasVivo(c), handshakeTimeout: 10_000 })

/** Lo que dice el cobro, en el idioma de la app si trae una `clave` que conocemos; si no, tal cual. */
const delCobro = (d: { error?: unknown } & Dicho) => (typeof d.error === 'string' ? enIdioma(d.error, d) : '')

export async function dictadoVivo(
  cliente: WebSocket,
  credencial: CredencialDictado,
  conectar: (c: Credencial) => WebSocket = conectarA
) {
  const enviar = (dato: unknown) => {
    if (cliente.readyState === WebSocket.OPEN) cliente.send(JSON.stringify(dato))
  }
  if (activo) {
    enviar({ error: textos('composer').dictadoEnCurso })
    cliente.close()
    return
  }
  activo = true
  const c = await Promise.resolve(credencial()).catch(() => undefined)
  if (!c || cliente.readyState !== WebSocket.OPEN) {
    activo = false
    if (!c) enviar({ error: textos('composer').dictadoApoyo })
    cliente.close()
    return
  }
  const remoto = conectar(c)
  let bytes = 0
  let terminado = false
  const reloj = setTimeout(() => fallar(textos('composer').dictadoTiempo), 80_000)
  function limpiar() {
    if (terminado) return
    terminado = true
    activo = false
    clearTimeout(reloj)
    remoto.terminate()
    cliente.close()
  }
  function fallar(error: string) {
    if (!terminado) enviar({ error })
    limpiar()
  }
  remoto.on('open', () => enviar({ tipo: 'listo' }))
  // El cobro dice antes de abrir por qué no deja dictar (sin apoyo, el tope del día…).
  remoto.on('unexpected-response', (_req, res) => {
    let cuerpo = ''
    res.on('data', (d: Buffer) => {
      cuerpo += d
    })
    res.on('end', () => {
      let dice = ''
      try {
        dice = delCobro(JSON.parse(cuerpo))
      } catch {
        /* No era JSON. */
      }
      fallar(dice || textos('composer').dictadoNoAbre(res.statusCode ?? 0))
    })
  })
  remoto.on('message', (dato) => {
    try {
      const mensaje = JSON.parse(dato.toString())
      if (typeof mensaje.error === 'string') return fallar(delCobro(mensaje))
      if (mensaje.type === 'Results') {
        const texto = mensaje.channel?.alternatives?.[0]?.transcript
        if (typeof texto === 'string') enviar({ tipo: 'texto', texto, final: !!mensaje.is_final })
      }
      if (mensaje.type === 'Error') fallar(textos('composer').dictadoSinProcesar)
    } catch {
      fallar(textos('composer').dictadoRaro)
    }
  })
  remoto.on('close', () => {
    if (!terminado) enviar({ tipo: 'fin' })
    limpiar()
  })
  remoto.on('error', () => fallar(textos('composer').dictadoSinConexion))
  cliente.on('message', (dato, binario) => {
    if (remoto.readyState !== WebSocket.OPEN) return
    if (binario) {
      bytes += Array.isArray(dato) ? dato.reduce((n, parte) => n + parte.byteLength, 0) : dato.byteLength
      if (bytes > 12 * 1024 * 1024 || remoto.bufferedAmount > 2 * 1024 * 1024)
        return fallar(textos('composer').dictadoLento)
      remoto.send(dato)
    } else if (dato.toString() === 'fin') remoto.send('fin')
  })
  cliente.on('close', limpiar)
  cliente.on('error', limpiar)
}
