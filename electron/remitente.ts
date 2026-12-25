/**
 * Quién puede hablarle a la ventana por IPC: solo la interfaz de Hermit. Cada `ipcMain.on` va con `soloHermit` y cada
 * `ipcMain.handle` con `soloHermitResponde` (main.ts y navegador.ts; lo exige remitente.test.ts). Lo demás que pueda
 * llevar el preload (un marco hijo, la ventana oculta de `about:blank` que abre `enlaces`, los marcos aislados en
 * su propia dirección) se ignora, o se le rechaza si espera respuesta.
 */
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'

/**
 * La dirección de la interfaz: en el repo, la del servidor que ya levantó `npm start` (`HERMIT_VENTANA`); en la que se
 * vende, la de su propio servidor.
 */
export function urlDeHermit() {
  return process.env.HERMIT_VENTANA ?? `http://localhost:${process.env.PORT ?? '4848'}`
}

/** El origen de una dirección, o `null` si no lo tiene (`about:blank`, vacía). */
function origen(url: string) {
  try {
    const o = new URL(url).origin
    return o === 'null' ? null : o
  } catch {
    return null
  }
}

/**
 * Lo manda el marco de arriba de la página de Hermit, con su origen y su dirección. Se miran los dos: la ventana de
 * `about:blank` hereda el origen de quien la abrió.
 */
export function esDeHermit(e: IpcMainEvent | IpcMainInvokeEvent) {
  const marco = e.senderFrame
  if (!marco || marco !== e.sender?.mainFrame) return false
  const propio = origen(urlDeHermit())
  return !!propio && marco.origin === propio && origen(marco.url) === propio
}

/** Para `ipcMain.on`: lo que no manda Hermit se ignora. */
export function soloHermit<A extends unknown[]>(fn: (e: IpcMainEvent, ...args: A) => void) {
  return (e: IpcMainEvent, ...args: A) => {
    if (esDeHermit(e)) fn(e, ...args)
  }
}

/** Para `ipcMain.handle`: lo que no manda Hermit se rechaza. */
export function soloHermitResponde<A extends unknown[], R>(fn: (e: IpcMainInvokeEvent, ...args: A) => R) {
  return (e: IpcMainInvokeEvent, ...args: A) => {
    // texto-fijo: solo le llega a quien no es Hermit
    if (!esDeHermit(e)) throw new Error('Solo la ventana de Hermit puede pedir esto.')
    return fn(e, ...args)
  }
}
