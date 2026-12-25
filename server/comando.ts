import { spawn } from 'node:child_process'
import { error } from './textos/opciones/error.ts'

/** Corre un comando y devuelve lo que escribió. Si falla, el error lleva el final de la salida. */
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
    proc.on('exit', (code) =>
      code === 0
        ? ok(salida.trim())
        : falla(salida.trim() ? new Error(salida.trim().slice(-600)) : error('salioConCodigo', comando, String(code)))
    )
  })
}
