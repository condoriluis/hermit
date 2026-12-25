import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { ContextMenuParams, MenuItemConstructorOptions } from 'electron'
import { ponerIdioma } from '../shared/idioma.ts'
import { opcionesClicDerecho, opcionesMenu } from './clic-derecho.ts'

afterEach(() => ponerIdioma('es-419'))

const puede = {
  canUndo: false,
  canRedo: false,
  canCut: false,
  canCopy: false,
  canPaste: false,
  canDelete: false,
  canSelectAll: false,
  canEditRichly: false
}

function menu(
  p: Partial<Pick<ContextMenuParams, 'isEditable' | 'selectionText'>> & { editFlags?: Partial<typeof puede> }
) {
  const hecho: string[] = []
  const wc = {
    cut: () => hecho.push('cut'),
    copy: () => hecho.push('copy'),
    paste: () => hecho.push('paste'),
    selectAll: () => hecho.push('selectAll')
  }
  const opciones = opcionesClicDerecho(wc, {
    isEditable: false,
    selectionText: '',
    ...p,
    editFlags: { ...puede, ...p.editFlags }
  })
  return { opciones, hecho }
}

test('un campo vacío deja pegar lo copiado con el ratón', () => {
  const { opciones, hecho } = menu({ isEditable: true, editFlags: { canPaste: true, canSelectAll: true } })
  assert.deepEqual(
    opciones.map((o) => o.label ?? '—'),
    ['Cortar', 'Copiar', 'Pegar', '—', 'Seleccionar todo']
  )
  assert.deepEqual(
    opciones.filter((o) => o.enabled).map((o) => o.label),
    ['Pegar', 'Seleccionar todo']
  )
  const pegar = opciones.find((o) => o.label === 'Pegar')!
  ;(pegar.click as () => void)()
  assert.deepEqual(hecho, ['paste'])
})

test('un texto seleccionado fuera de un campo solo se copia', () => {
  const { opciones, hecho } = menu({ selectionText: 'lo que dijo el agente', editFlags: { canCopy: true } })
  assert.deepEqual(
    opciones.map((o) => o.label),
    ['Copiar']
  )
  ;(opciones[0].click as () => void)()
  assert.deepEqual(hecho, ['copy'])
})

test('donde no hay nada que hacer no sale menú', () => {
  assert.deepEqual(menu({}).opciones, [])
  assert.deepEqual(menu({ selectionText: '  \n' }).opciones, [])
})

test('con la app en inglés, el clic derecho sale en inglés', () => {
  ponerIdioma('en')
  const { opciones, hecho } = menu({ isEditable: true, editFlags: { canCopy: true } })
  assert.deepEqual(
    opciones.map((o) => o.label ?? '—'),
    ['Cut', 'Copy', 'Paste', '—', 'Select all']
  )
  ;(opciones.find((o) => o.label === 'Copy')!.click as () => void)()
  assert.deepEqual(hecho, ['copy'])
})

/** Cada opción de un menú y sus submenús, con lo que hace y cómo se llama. */
const planas = (opciones: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] =>
  opciones.flatMap((o) => [o, ...planas((o.submenu as MenuItemConstructorOptions[] | undefined) ?? [])])

test('el menú de la app tiene lo mismo en los dos idiomas, y ningún nombre queda en el de Electron', () => {
  for (const mac of [true, false])
    for (const consola of [true, false]) {
      ponerIdioma('es-419')
      const es = planas(opcionesMenu({ mac, consola }))
      ponerIdioma('en')
      const en = planas(opcionesMenu({ mac, consola }))
      assert.deepEqual(
        es.map((o) => o.role ?? o.type),
        en.map((o) => o.role ?? o.type)
      )
      // El de la app lo nombra macOS, con el de la app.
      const sinNombre = [...es, ...en].filter((o) => !o.label && o.type !== 'separator' && o.role !== 'appMenu')
      assert.deepEqual(sinNombre, [])
      assert.equal(
        es.some((o) => o.role === 'toggleDevTools'),
        consola,
        'las herramientas de desarrollo, solo en el repo'
      )
      assert.equal(
        es.some((o) => o.role === 'quit'),
        mac
      )
    }
  ponerIdioma('es-419')
  assert.deepEqual(
    opcionesMenu({ mac: true, consola: false }).map((o) => o.label),
    [undefined, 'Editar', 'Ver', 'Ventana']
  )
  ponerIdioma('en')
  assert.deepEqual(
    opcionesMenu({ mac: false, consola: false }).map((o) => o.label),
    ['Edit', 'View']
  )
})
