import { type ChildProcess, spawn } from 'node:child_process'
import { error } from './textos/opciones/error.ts'

/** Lo que se espera, ya salido el programa, a que se cierre su salida. */
const GRACIA = 2000

/**
 * Llama a `acabar` con el código del programa cuando se cierra su salida: al salir puede quedar algo por leer. Si dejó a
 * otro con ella abierta, no se cierra hasta que ese acabe: pasada la gracia se sigue con lo leído.
 */
export function alCerrar(proc: ChildProcess, acabar: (codigo: number | null) => void) {
  let gracia: ReturnType<typeof setTimeout> | undefined
  proc.on('exit', (codigo) => (gracia = setTimeout(acabar, GRACIA, codigo)))
  proc.on('close', (codigo) => {
    clearTimeout(gracia)
    acabar(codigo)
  })
}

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
    alCerrar(proc, (code) =>
      code === 0
        ? ok(salida.trim())
        : falla(salida.trim() ? new Error(salida.trim().slice(-600)) : error('salioConCodigo', comando, String(code)))
    )
  })
}
