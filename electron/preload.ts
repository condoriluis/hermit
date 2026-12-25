/**
 * Lo que la ventana de Hermit (main.ts) le da a la interfaz: `window.hermit` (`PuenteHermit`). Corre antes que la página,
 * aislado de ella.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { EstadoNavegador, PreguntaCierre, PuenteHermit } from '../shared/types.ts'

const puente: PuenteHermit = {
  actualizacion: () => ipcRenderer.invoke('actualizacion'),
  actualizar: () => ipcRenderer.invoke('actualizar'),
  traer: () => ipcRenderer.send('traer'),
  anclada: () => ipcRenderer.invoke('anclada'),
  anclar: () => ipcRenderer.invoke('anclar'),
  // Los controles de ventana del header (main.ts). En Mac la interfaz no los usa.
  ventana: {
    minimizar: () => ipcRenderer.send('ventana:minimizar'),
    alternar: () => ipcRenderer.send('ventana:alternar'),
    cerrar: () => ipcRenderer.send('ventana:cerrar'),
    estado: () => ipcRenderer.invoke('ventana:estado'),
    oirEstado: (cb) => {
      const oir = (_e: IpcRendererEvent, max: boolean) => cb(max)
      ipcRenderer.on('ventana:estado', oir)
      return () => void ipcRenderer.off('ventana:estado', oir)
    },
    oirCierre: (cb) => {
      const oir = (_e: IpcRendererEvent, p: PreguntaCierre | null) => cb(p)
      ipcRenderer.on('ventana:preguntar', oir)
      return () => void ipcRenderer.off('ventana:preguntar', oir)
    },
    oirGuardar: (cb) => {
      const oir = (_e: IpcRendererEvent, id: number) => cb(id)
      ipcRenderer.on('ventana:guardar', oir)
      return () => void ipcRenderer.off('ventana:guardar', oir)
    },
    responderCierre: (r) => ipcRenderer.send('ventana:responder', r)
  },
  // El navegador integrado (navegador.ts).
  navegador: {
    ver: (hilo, caja, pantalla) => ipcRenderer.send('navegador:ver', hilo, caja, pantalla),
    ir: (hilo, url) => ipcRenderer.send('navegador:ir', hilo, url),
    hacer: (hilo, accion) => ipcRenderer.send('navegador:hacer', hilo, accion),
    oir: (cb) => {
      const oir = (_e: IpcRendererEvent, estado: EstadoNavegador) => cb(estado)
      ipcRenderer.on('navegador:estado', oir)
      return () => void ipcRenderer.off('navegador:estado', oir)
    },
    oirPestana: (cb) => {
      const oir = (_e: IpcRendererEvent, hilo: string, url: string) => cb(hilo, url)
      ipcRenderer.on('navegador:pestana', oir)
      return () => void ipcRenderer.off('navegador:pestana', oir)
    },
    estados: () => ipcRenderer.invoke('navegador:estados')
  }
}

contextBridge.exposeInMainWorld('hermit', puente)
