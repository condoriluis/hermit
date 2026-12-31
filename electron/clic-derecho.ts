import type { ContextMenuParams, MenuItemConstructorOptions, WebContents } from 'electron'
import { textos } from './textos.ts'

/**
 * El menú del clic derecho de la ventana: Electron, a diferencia de un navegador, no trae ninguno. En un campo, cortar,
 * copiar, pegar y seleccionar todo; sobre texto seleccionado, copiar; en lo demás, nada. Lo que la interfaz atiende por su
 * cuenta (las filas de los hilos) ni llega aquí.
 */
export function opcionesClicDerecho(
  wc: Pick<WebContents, 'cut' | 'copy' | 'paste' | 'selectAll'>,
  p: Pick<ContextMenuParams, 'isEditable' | 'selectionText' | 'editFlags'>
): MenuItemConstructorOptions[] {
  const t = textos('electron').menu
  const copiar = { label: t.copiar, enabled: p.editFlags.canCopy, click: () => wc.copy() }
  if (p.isEditable) {
    return [
      { label: t.cortar, enabled: p.editFlags.canCut, click: () => wc.cut() },
      copiar,
      { label: t.pegar, enabled: p.editFlags.canPaste, click: () => wc.paste() },
      { type: 'separator' },
      { label: t.seleccionarTodo, enabled: p.editFlags.canSelectAll, click: () => wc.selectAll() }
    ]
  }
  return p.selectionText.trim() ? [copiar] : []
}

/**
 * El menú de la app: Editar y Ver, con sus atajos (recargar, el zoom, la pantalla completa). En Windows no se ve; en Mac es
 * la barra de arriba, con el de la app y el de la ventana. Lo que hace cada opción y su atajo los pone su `role`; su
 * nombre va aquí, porque Electron los trae solo en inglés. `consola`: con las herramientas de desarrollo, solo en el repo;
 * en la que se le instala al cliente le abriría la consola del navegador, que no es cosa de un programa.
 */
export function opcionesMenu({ mac, consola }: { mac: boolean; consola: boolean }): MenuItemConstructorOptions[] {
  const t = textos('electron').menu
  const raya = { type: 'separator' } as const
  const app: MenuItemConstructorOptions = {
    role: 'appMenu',
    submenu: [
      { role: 'about', label: t.acercaDe },
      raya,
      { role: 'services', label: t.servicios },
      raya,
      { role: 'hide', label: t.ocultar },
      { role: 'hideOthers', label: t.ocultarOtros },
      { role: 'unhide', label: t.mostrarTodo },
      raya,
      { role: 'quit', label: t.salir }
    ]
  }
  const eliminar = { role: 'delete', label: t.eliminar } as const
  const todo = { role: 'selectAll', label: t.seleccionarTodo } as const
  const editar: MenuItemConstructorOptions = {
    role: 'editMenu',
    label: t.editar,
    submenu: [
      { role: 'undo', label: t.deshacer },
      { role: 'redo', label: t.rehacer },
      raya,
      { role: 'cut', label: t.cortar },
      { role: 'copy', label: t.copiar },
      { role: 'paste', label: t.pegar },
      ...(mac
        ? ([
            { role: 'pasteAndMatchStyle', label: t.pegarConEstilo },
            eliminar,
            todo,
            raya,
            {
              label: t.sustituciones,
              submenu: [
                { role: 'showSubstitutions', label: t.verSustituciones },
                raya,
                { role: 'toggleSmartQuotes', label: t.comillas },
                { role: 'toggleSmartDashes', label: t.guiones },
                { role: 'toggleTextReplacement', label: t.reemplazo }
              ]
            },
            {
              label: t.voz,
              submenu: [
                { role: 'startSpeaking', label: t.empezarAHablar },
                { role: 'stopSpeaking', label: t.dejarDeHablar }
              ]
            }
          ] satisfies MenuItemConstructorOptions[])
        : [eliminar, raya, todo])
    ]
  }
  const ver: MenuItemConstructorOptions = {
    label: t.ver,
    submenu: [
      { role: 'reload', label: t.recargar },
      ...(consola
        ? ([
            { role: 'forceReload', label: t.recargarSinCache },
            { role: 'toggleDevTools', label: t.herramientas }
          ] satisfies MenuItemConstructorOptions[])
        : []),
      raya,
      { role: 'resetZoom', label: t.tamanoReal },
      { role: 'zoomIn', label: t.acercar },
      { role: 'zoomOut', label: t.alejar },
      raya,
      { role: 'togglefullscreen', label: t.pantallaCompleta }
    ]
  }
  const ventana: MenuItemConstructorOptions = {
    role: 'windowMenu',
    label: t.ventana,
    submenu: [
      { role: 'minimize', label: t.minimizar },
      { role: 'zoom', label: t.zoom },
      raya,
      { role: 'front', label: t.alFrente }
    ]
  }
  return [...(mac ? [app] : []), editar, ver, ...(mac ? [ventana] : [])]
}
