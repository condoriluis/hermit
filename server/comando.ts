import { spawn } from 'node:child_process'
import { error } from './textos/opciones/error.ts'

/** Lo que se espera, ya salido el programa, a que se cierre su salida. */
const GRACIA = 2000

/**
 * Corre un comando y devuelve lo que escribió. Si falla, el error lleva el final de la salida.
 *
 * Al salir el programa puede quedar salida por leer: se contesta cuando se cierra. Si dejó a otro con ella abierta, no se
 * cierra hasta que ese acabe: pasada la gracia se contesta con lo leído.
 */
export function correr(comando: string, cwd: string, env?: Record<string, string>): Promise<string> {
  return new Promise((ok, falla) => {
    const proc = spawn(comando, {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...(env ? { env: { ...process.env, ...env } } : {})
    })
    let salida = ''
    proc.stdout.on('data', (d) => (salida += d))
    proc.stderr.on('data', (d) => (salida += d))
    proc.on('error', falla)
    const acabar = (code: number | null) =>
      code === 0
        ? ok(salida.trim())
        : falla(salida.trim() ? new Error(salida.trim().slice(-600)) : error('salioConCodigo', comando, String(code)))
    let gracia: ReturnType<typeof setTimeout> | undefined
    proc.on('exit', (code) => (gracia = setTimeout(acabar, GRACIA, code)))
    proc.on('close', (code) => {
      clearTimeout(gracia)
      acabar(code)
    })
  })
}
