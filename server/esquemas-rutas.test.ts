/**
 * Los cuerpos JSON de las rutas de `server/rutas/` (Spec 5.2, #236), por HTTP a través de sus manejadores, como los
 * contesta `server/index.ts`: lo que manda cada cliente de hoy pasa; un cuerpo de más de 1 MB es 413; un JSON mal
 * escrito, 400; otra forma, 400 con el nombre del campo.
 *
 * Las rutas que con un cuerpo válido tocan algo de fuera (abrir un archivo, instalar, las llaves, las cuentas de los
 * agentes, la carpeta de trabajo) se prueban con su esquema: lo que mandan sus clientes cabe en él.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { after, test } from 'node:test'
import type { z } from 'zod'
import type { Card } from '../shared/types.ts'
import { responderError } from './http.ts'
import { despachar, type Ruta } from './rutas.ts'
import * as agentes from './rutas/agentes.ts'
import { rutasArchivos } from './rutas/archivos.ts'
import { rutasCards } from './rutas/cards.ts'
import { rutasSesionesAcciones, rutasSesionesCrear } from './rutas/sesiones.ts'
import * as sistema from './rutas/sistema.ts'
import type { Contexto } from './rutas/contexto.ts'
import type { Sessions } from './sessions.ts'

const APP = mkdtempSync(join(tmpdir(), 'hermit-esquemas-'))
after(() => rmSync(APP, { recursive: true, force: true }))

/** Una card sin video ni skill (no pide confirmar ni lee skills) y otra que hace lotes. */
const CARDS = [
  { id: 'nota', title: 'Nota', description: '', cwd: join(APP, 'nota') },
  { id: 'lote', title: 'Lote', description: '', cwd: join(APP, 'lote'), lote: {} }
] as Card[]

/** Los hilos de mentira: no lanzan ningún agente. */
const sessions = {
  create: (m: object) => ({ id: 'hilo-1', ...m }),
  send: () => {},
  meta: (id: string) => ({ id, title: 'Hilo' }),
  crearLote: (_base: object, videos: { title: string }[]) =>
    videos.map((v, i) => ({ id: `hilo-${i}`, title: v.title })),
  list: () => [],
  sumaVideo: () => false,
  videosTrabajando: () => 0,
  archive: () => {},
  aProyecto: () => {},
  rename: () => {},
  bloqueoEspera: () => null,
  steer: () => {},
  empezarYa: () => {},
  setModel: () => {},
  deshacerTurno: () => ({ carpeta: join(APP, 'nota'), limpio: Promise.resolve(undefined) })
} as unknown as Sessions

const c = {
  APP,
  ATTACHMENTS: join(APP, 'data', 'attachments'),
  sessions,
  cards: () => CARDS,
  pedirModelos: () => {},
  broadcast: () => {}
} as unknown as Contexto

const rutas: Ruta[] = [
  ...sistema.rutasSistemaTrabajo(c),
  ...agentes.rutasAgentesCuentas(c),
  ...sistema.rutasSistemaLlaves(),
  ...agentes.rutasAgentesAcceso(c),
  ...sistema.rutasSistemaRequisitos(c),
  ...rutasCards(c),
  ...rutasSesionesCrear(c),
  ...rutasSesionesAcciones(c),
  ...rutasArchivos(c),
  ...sistema.rutasSistemaAbrirReiniciar(c)
]

/** Pide `ruta` con ese cuerpo y contesta como `server/index.ts`. `status` 0: la ruta no contestó y sigue buscando. */
async function pedir(
  ruta: string,
  cuerpo: unknown,
  { metodo = 'POST', largo }: { metodo?: string; largo?: number } = {}
) {
  const datos = Buffer.from(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo))
  const req = Object.assign(Readable.from([datos]), {
    method: metodo,
    headers: { 'content-length': String(largo ?? datos.length) }
  }) as unknown as IncomingMessage
  const r = { status: 0, texto: '' }
  const res = {
    writeHead: (status: number) => {
      r.status = status
      return res
    },
    end: (texto: string) => {
      r.texto = texto
      return res
    }
  } as unknown as ServerResponse
  try {
    await despachar(rutas, req, res, new URL(ruta, 'http://localhost'))
  } catch (error) {
    responderError(res, error)
  }
  return { status: r.status, error: r.texto ? String(JSON.parse(r.texto)?.error ?? '') : '' }
}

const MODELO = { model: 'codex:gpt-5.6', effort: 'high' }

/** Lo que mandan los clientes de hoy (`web/src/`) y cómo contesta la ruta. */
const CLIENTES: [ruta: string, cuerpo: object, status: number][] = [
  // `AppNuevo.tsx`, `Clips.tsx` y la vuelta con `masDeDos` de `api.ts`.
  ['/api/sessions', { cardId: 'nota', text: 'Hola', images: [], ...MODELO }, 200],
  ['/api/sessions', { cardId: 'nota', text: 'Saca clips', ...MODELO }, 200],
  ['/api/sessions', { cardId: 'nota', text: 'Hola', images: ['/a.png'], model: 'codex:gpt-5.6', masDeDos: true }, 200],
  [
    '/api/lotes',
    { cardId: 'lote', text: '', enlaces: ['https://a.co/1', 'https://a.co/2'], images: [], ...MODELO, masDeDos: true },
    200
  ],
  // `Final.tsx` y `EntregaPieza.tsx`: sin confirmar, sigue a etapas.
  ['/api/sessions/hilo-1/version', {}, 0],
  ['/api/sessions/hilo-1/version', { masDeDos: true }, 0],
  ['/api/sessions/hilo-1/archive', { archived: true }, 200],
  ['/api/sessions/hilo-1/archive', { archived: false }, 200],
  ['/api/sessions/hilo-1/proyecto', { proyecto: 'Recetas' }, 200],
  ['/api/sessions/hilo-1/proyecto', { proyecto: '' }, 200],
  ['/api/sessions/hilo-1/rename', { title: 'Otro nombre' }, 200],
  // `AppSesion.tsx`, `Referencia.tsx`, `Final.tsx`, `EntregaPieza.tsx` y `Etapas.tsx` (con `steer` y `permitirEspera`).
  ['/api/sessions/hilo-1/send', { text: 'Sigue' }, 200],
  ['/api/sessions/hilo-1/send', { text: 'Mira', images: ['/a.png'] }, 200],
  ['/api/sessions/hilo-1/send', { text: 'Aquí está', steer: true }, 200],
  ['/api/sessions/hilo-1/send', { text: 'La voz', steer: true, permitirEspera: true }, 200],
  ['/api/sessions/hilo-1/send', { text: 'Sigue', masDeDos: true }, 200],
  ['/api/sessions/hilo-1/empezar', {}, 200],
  // El fin de un turno: su `turno` y lo que se pide.
  ['/api/sessions/hilo-1/deshacer-turno', { turno: 5, accion: 'deshacer' }, 200],
  ['/api/sessions/hilo-1/deshacer-turno', { turno: 5, accion: 'rehacer' }, 200],
  ['/api/sessions/hilo-1/model', MODELO, 200],
  ['/api/sessions/hilo-1/model', { model: 'claude-opus-5-5' }, 200],
  // `TusCambios.tsx`: toda la card o un archivo.
  ['/api/cards/nota/original', {}, 200],
  ['/api/cards/nota/original', { skill: 'nota', archivo: 'SKILL.md' }, 200],
  // `ElegirImagen.tsx`: la imagen ya no está en la galería.
  ['/api/piezas/adjuntar', { ruta: '/fotos/gato.png' }, 404]
]

for (const [ruta, cuerpo, status] of CLIENTES)
  test(`${ruta} acepta ${JSON.stringify(cuerpo)}`, async () => {
    const r = await pedir(ruta, cuerpo)
    assert.equal(r.status, status, r.error)
  })

/** Lo que mandan los clientes a las rutas que, con un cuerpo válido, tocan algo de fuera. */
const POR_ESQUEMA: [nombre: string, esquema: () => z.ZodType, cuerpos: object[]][] = [
  ['/api/trabajo (Espacio.tsx)', () => sistema.CuerpoTrabajo, [{ ruta: '/home/yo/Hermit' }, { ruta: null }]],
  ['/api/opciones/:op (Opciones.tsx)', () => sistema.CuerpoLlave, [{ llave: 'AIza' }, { llave: null }]],
  [
    '/api/requisitos/instalar (OpcionesRequisitos.tsx)',
    () => sistema.CuerpoInstalar,
    [{}, { ids: ['ffmpeg'] }, { skill: 'video-crimen' }]
  ],
  [
    '/api/open (Final.tsx, EntregaPieza.tsx, TusCambios.tsx, Timeline.tsx)',
    () => sistema.CuerpoAbrir,
    [{ path: '/a/b.mp4' }, { path: '/a' }]
  ],
  ['/api/opencode/usar|quitar (OpcionesCuentas.tsx)', () => agentes.CuerpoCuentaOpenCode, [{ id: 'cuenta-1' }]],
  ['/api/:otro/llaves (OpcionesCuentas.tsx)', () => agentes.CuerpoLlaves, [{ usar: true }, { usar: false }]],
  [
    '/api/:p/acceso (OpcionesCuentas.tsx)',
    () => agentes.CuerpoAcceso,
    [{ api: true, llave: 'sk-1' }, { api: false }, { api: false, llave: null }]
  ]
]

for (const [nombre, esquema, cuerpos] of POR_ESQUEMA)
  test(`${nombre}: su esquema acepta lo que mandan sus clientes`, () => {
    for (const cuerpo of cuerpos) assert.ok(esquema().safeParse(cuerpo).success, JSON.stringify(cuerpo))
  })

/** Cada ruta con una forma equivocada, y el campo que debe nombrar el 400. */
const MAL: [ruta: string, cuerpo: unknown, campo: string][] = [
  ['/api/sessions', { cardId: 'nota', model: 'codex:gpt-5.6', text: 5 }, 'text'],
  ['/api/lotes', { cardId: 'lote', model: 'codex:gpt-5.6', text: '', enlaces: 'https://a.co' }, 'enlaces'],
  ['/api/sessions/hilo-1/version', { masDeDos: 'sí' }, 'masDeDos'],
  ['/api/sessions/hilo-1/archive', { archived: 'sí' }, 'archived'],
  ['/api/sessions/hilo-1/proyecto', { proyecto: 3 }, 'proyecto'],
  ['/api/sessions/hilo-1/rename', { title: ['a'] }, 'title'],
  ['/api/sessions/hilo-1/send', { text: 'Mira', images: [1] }, 'images.0'],
  ['/api/sessions/hilo-1/empezar', { masDeDos: 1 }, 'masDeDos'],
  ['/api/sessions/hilo-1/model', { model: 3 }, 'model'],
  ['/api/sessions/hilo-1/encargo', { encargo: { serie: { nombre: 'A', archivo: 'a.md' } } }, 'encargo'],
  ['/api/sessions/hilo-1/deshacer-turno', { turno: '5', accion: 'deshacer' }, 'turno'],
  ['/api/sessions/hilo-1/deshacer-turno', { turno: 5, accion: 'borrar' }, 'accion'],
  ['/api/cards/nota/original', { skill: 3, archivo: 'SKILL.md' }, 'skill'],
  ['/api/piezas/adjuntar', { ruta: 3 }, 'ruta'],
  ['/api/trabajo', { ruta: 3 }, 'ruta'],
  ['/api/opciones/youtube', { llave: 3 }, 'llave'],
  ['/api/claude/acceso', { api: true, llave: 3 }, 'llave'],
  ['/api/open', {}, 'path'],
  // Con el código de antes, estas tres llegaban a instalar, a la cuenta de OpenCode y a las llaves de Pi.
  ['/api/requisitos/instalar', { ids: 'ffmpeg' }, 'ids'],
  ['/api/opencode/usar', { id: 3 }, 'id'],
  ['/api/pi/llaves', { usar: 'sí' }, 'usar']
]

for (const [ruta, cuerpo, campo] of MAL)
  test(`${ruta} con otra forma es 400 y nombra «${campo}»`, async () => {
    const r = await pedir(ruta, cuerpo)
    assert.equal(r.status, 400, r.error)
    assert.ok(r.error.startsWith(`${campo}: `), r.error)
  })

for (const ruta of new Set(MAL.map(([ruta]) => ruta))) {
  test(`${ruta} con un JSON mal escrito es 400`, async () => {
    assert.deepEqual(await pedir(ruta, '{"a":'), { status: 400, error: 'JSON inválido' })
  })

  test(`${ruta} con más de 1 MB es 413`, async () => {
    const grande = await pedir(ruta, `{${' '.repeat(1024 * 1024)}`)
    assert.equal(grande.status, 413, grande.error)
    const anunciado = await pedir(ruta, '{', { largo: 2 * 1024 * 1024 })
    assert.equal(anunciado.status, 413, anunciado.error)
  })
}
