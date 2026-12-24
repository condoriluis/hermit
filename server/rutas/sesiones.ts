/**
 * Las rutas de los hilos: crear uno o un lote, seguir un lote, la confirmación de «otra versión» y las acciones de un hilo
 * (historial, salida, meta, archivar, proyecto, renombrar, borrar, compactar, enviar, empezar, detener y modelo). Van en
 * dos tramos, cada uno en su sitio de la tabla (`server/rutas/tabla.ts`): entre ellos quedan etapas, subtítulos y los
 * demás enrutadores de los módulos, que deben probarse antes que las acciones, y el orden no cambia.
 *
 * Las ayudas (`carpetaDePieza`, de `server/carpeta-de-pieza.ts`, `carpetasDeLote`, `pideConfirmar`) reciben los hilos en
 * cada llamada (`c.sessions`).
 */
import { mkdirSync, readdirSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { leerEstudio } from '../../shared/contexto-estudio.ts'
import { mensaje } from '../../shared/errores.ts'
import { dos } from '../../shared/formato.ts'
import { paraMandar, salidaDe, sinSalidasLargas } from '../../shared/historial.ts'
import { avisoDeVideos } from '../../shared/limites.ts'
import { proveedorDe } from '../../shared/providers.ts'
import { type Card, esDeVideo } from '../../shared/types.ts'
import { carpetasDelHilo, dentroDe, moverProyectos, rutaReal } from '../borrar-hilo.ts'
import { carpetaDePieza } from '../carpeta-de-pieza.ts'
import { tituloCorto } from '../claude.ts'
import { mismaCwd, NO_SE_BORRO, seEscribe } from '../carpetas.ts'
import { estadoRecursos } from '../gobernador.ts'
import { cuerpo as body, json as send } from '../http.ts'
import { permite } from '../permisos.ts'
import { huellaGuardada, olvidarMedidas } from '../recortes/proyecto.ts'
import type { Peticion, Ruta } from '../rutas.ts'
import type { Sessions } from '../sessions.ts'
import { skillRef } from '../skills.ts'
import type { Contexto } from './contexto.ts'

/** `masDeDos`: el usuario ya confirmó el aviso de videos; `api.ts` lo añade al cuerpo y vuelve a pedir. */
const Confirmar = z.object({ masDeDos: z.boolean().optional() })

/** Un hilo nuevo: `AppNuevo.tsx` y `Clips.tsx`, con el modelo elegido (`Choice`). */
const Crear = Confirmar.extend({
  cardId: z.string(),
  model: z.string(),
  effort: z.string().optional(),
  text: z.string(),
  images: z.array(z.string()).optional()
})

/** Un lote (`AppNuevo.tsx`): lo mismo, con un enlace por video. */
const Lote = Crear.extend({ enlaces: z.array(z.string()) })

/** Crear un hilo o un lote, seguir un lote y la confirmación de «otra versión», que va antes que etapas. */
export function rutasSesionesCrear(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sesiones.crear',
      metodo: 'POST',
      ruta: '/api/sessions',
      manejador: async ({ req, res }) => {
        const input = await body(req, Crear)
        const card = c.cards().find((t) => t.id === input.cardId)
        if (!card) return (send(res, 404, { error: 'No existe esa card' }), true)
        if (card.soloCreador && !permite('privadas'))
          return (send(res, 403, { error: 'Esa card es solo del creador de Hermit.' }), true)
        if (esDeVideo(card) && pideConfirmar(c.sessions, res, input.masDeDos)) return true
        mkdirSync(card.cwd, { recursive: true })
        // Uno que sale de Ideas se llama como la idea (su línea `Título:`); los demás, como su primer mensaje, hasta que
        // llegue el título corto.
        const titulo = /^Título: (.+)$/m.exec(input.text)?.[1].trim()
        const title =
          (titulo ?? input.text.split('\n')[0]).slice(0, 80) || (input.images?.length ? 'Imagen' : card.title)
        // Cada pieza nueva (un video, un artículo) nace con su carpeta, como las de un lote: la skill la crea con el nombre
        // que trae la línea `Carpeta:`. Una card sin `produce` es una herramienta y trabaja en `cwd`, sin carpeta propia.
        const nueva = card.produce ? carpetaDePieza(c.sessions, card, title) : undefined // panel de etapas
        const meta = c.sessions.create({
          cardId: card.id,
          title,
          model: input.model,
          effort: input.effort,
          cwd: card.cwd,
          carpeta: nueva
        })
        // La ruta completa, no solo el nombre: la carpeta no depende de dónde esté parado el agente.
        const text = [input.text, nueva && `Carpeta: ${join(card.cwd, nueva)}`].filter(Boolean).join('\n\n')
        c.sessions.send(meta.id, text, card.skill ? skillRef(card.skill) : undefined, input.images)
        // El primer mensaje recortado se cambia por un título corto cuando llega, como un renombrado. Nadie lo espera; si
        // falla, o mientras alguien le puso otro nombre, se queda el que tiene. Sin las líneas que añade la app.
        const pedido = input.text.replace(/^(Formato|Subagentes): .*$/gm, '').trim()
        if (!titulo && pedido && proveedorDe(input.model) === 'claude')
          void tituloCorto(pedido)
            .then((corto) => corto && c.sessions.meta(meta.id)?.title === title && c.sessions.rename(meta.id, corto))
            .catch((e) => console.error('Título corto:', mensaje(e)))
        send(res, 200, meta)
        return true
      }
    },

    // Un lote: un hilo por enlace, cada uno con su carpeta ya nombrada. Esperan su turno en `sessions`.
    {
      nombre: 'sesiones.lote',
      metodo: 'POST',
      ruta: '/api/lotes',
      manejador: async ({ req, res }) => {
        const input = await body(req, Lote)
        const card = c.cards().find((t) => t.id === input.cardId)
        if (!card?.lote) return (send(res, 404, { error: 'Esa card no hace lotes' }), true)
        if (card.soloCreador && !permite('privadas'))
          return (send(res, 403, { error: 'Esa card es solo del creador de Hermit.' }), true)
        const n = input.enlaces.length
        if (n < 2) return (send(res, 400, { error: 'Un lote lleva al menos dos enlaces' }), true)
        // Todos los videos del lote copian a la misma carpeta, cada uno con el nombre de la suya.
        if (pideConfirmar(c.sessions, res, input.masDeDos, n)) return true
        mkdirSync(card.cwd, { recursive: true })
        const videos = carpetasDeLote(c.sessions, card, n).map((carpeta, i) => ({
          carpeta,
          title: `${i + 1}/${n} · ${input.enlaces[i].replace(/^https?:\/\/(www\.)?/, '')}`.slice(0, 80),
          text: [
            input.text,
            `Enlace: ${input.enlaces[i]}`,
            `Lote: video ${i + 1} de ${n}. Carpeta: ${join(card.cwd, carpeta)}`
          ]
            .filter(Boolean)
            .join('\n\n')
        }))
        const { cardId, model, effort } = input
        const metas = c.sessions.crearLote(
          { cardId, model, effort, cwd: card.cwd },
          videos,
          card.skill ? skillRef(card.skill) : undefined,
          input.images
        )
        send(res, 200, metas)
        return true
      }
    },

    {
      nombre: 'sesiones.seguir-lote',
      metodo: 'POST',
      ruta: /^\/api\/lotes\/([\w-]+)\/seguir$/,
      manejador: ({ res, p: l }) => {
        c.sessions.seguirLote(l[0])
        send(res, 200, { ok: true })
        return true
      }
    },

    // «Haz otra versión» pone a trabajar otra vez un video que estaba quieto. Lee el cuerpo y solo contesta si hay que
    // confirmar; si no, sigue a etapas (`etapasApi`), que hace la versión sin leer el cuerpo.
    {
      nombre: 'sesiones.version-confirmar',
      metodo: 'POST',
      ruta: /^\/api\/sessions\/([\w-]+)\/version$/,
      manejador: async ({ req, res, p: otra }) => {
        const meta = c.sessions.meta(otra[0])
        const { masDeDos } = await body(req, Confirmar)
        if (meta && c.sessions.sumaVideo(meta) && pideConfirmar(c.sessions, res, masDeDos)) return true
        return false
      }
    }
  ]
}

/** Archivar y desarchivar (`AppBarra.tsx`, `App.tsx`). */
const Archivar = z.object({ archived: z.boolean() })

/** Meter en un proyecto (`Proyectos.tsx`); vacío o `null`, lo saca. */
const Proyecto = z.object({ proyecto: z.string().nullish() })

/** Renombrar (`Renombrar.tsx`); sin nombre, contesta que escriba uno. */
const Renombrar = z.object({ title: z.string().optional() })

/**
 * Un mensaje (`AppSesion.tsx`, `Etapas.tsx`, `Final.tsx`…). `Etapas.tsx` manda también `steer`: nadie lo lee y el
 * esquema lo deja fuera. `estudio`, lo que el usuario tiene delante en el estudio: si no tiene la forma se descarta, que
 * un fallo del contexto no impide escribir.
 */
const Enviar = Confirmar.extend({
  text: z.string(),
  images: z.array(z.string()).optional(),
  permitirEspera: z.boolean().optional(),
  estudio: z.unknown().optional().transform(leerEstudio)
})

/** El modelo del hilo (`AppSesion.tsx`, el `Choice` del compositor). */
const Modelo = z.object({ model: z.string(), effort: z.string().optional() })

/** Deshacer un turno (el `turno` de su evento `cambios`) o rehacerlo. Lo dice quien lo pide: dos clics no lo deshacen y lo rehacen. */
const DeshacerTurno = z.object({ turno: z.number(), accion: z.enum(['deshacer', 'rehacer']) })

/** Las acciones de un hilo, después de etapas, subtítulos y los demás módulos. */
export function rutasSesionesAcciones(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sesiones.historial',
      metodo: 'GET',
      ruta: /^\/api\/sessions\/([\w-]+)\/historial$/,
      manejador: async ({ res, p: [id] }) => {
        const found = await c.sessions.historial(id)
        // Lo que no cambia nada va como hueco (`paraMandar`), y las salidas largas se piden al abrir su fila.
        send(
          res,
          found ? 200 : 404,
          found ? { ...found, events: paraMandar(sinSalidasLargas(found.events)) } : { error: 'No existe' }
        )
      }
    },
    {
      nombre: 'sesiones.salida',
      metodo: 'GET',
      ruta: /^\/api\/sessions\/([\w-]+)\/salida$/,
      manejador: async ({ res, url, p: [id] }) => {
        const found = await c.sessions.historial(id)
        send(
          res,
          found ? 200 : 404,
          found ? { output: salidaDe(found.events, url.searchParams.get('tool') ?? '') } : { error: 'No existe' }
        )
      }
    },
    {
      nombre: 'sesiones.meta',
      metodo: 'GET',
      ruta: /^\/api\/sessions\/([\w-]+)$/,
      manejador: ({ res, p: [id] }) => {
        const found = c.sessions.get(id)
        send(res, found ? 200 : 404, found ?? { error: 'No existe' })
      }
    },
    {
      nombre: 'sesiones.archivar',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/archive$/,
      manejador: async ({ req, res, p: [id] }) => {
        const { archived } = await body(req, Archivar)
        c.sessions.archive(id, archived)
        send(res, 200, { ok: true })
      }
    },
    {
      nombre: 'sesiones.proyecto',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/proyecto$/,
      manejador: async ({ req, res, p: [id] }) => {
        // Una línea corta: es el nombre de su carpeta en la barra lateral. Vacío, lo saca de la carpeta.
        const { proyecto } = await body(req, Proyecto)
        c.sessions.aProyecto(id, (proyecto ?? '').replace(/\s+/g, ' ').trim().slice(0, 40))
        send(res, 200, { ok: true })
      }
    },
    {
      nombre: 'sesiones.renombrar',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/rename$/,
      manejador: async ({ req, res, p: [id] }) => {
        // Una línea, del largo de los títulos que salen del primer mensaje.
        const { title } = await body(req, Renombrar)
        const limpio = (title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
        if (limpio) c.sessions.rename(id, limpio)
        send(res, limpio ? 200 : 400, limpio ? { ok: true } : { error: 'Escribe un nombre.' })
      }
    },
    {
      nombre: 'sesiones.borrado',
      metodo: ['GET', 'POST'],
      ruta: /^\/api\/sessions\/([\w-]+)\/(borrado)$/,
      manejador: borrarHilo
    },
    {
      nombre: 'sesiones.eliminar',
      metodo: 'POST',
      ruta: /^\/api\/sessions\/([\w-]+)\/(delete)$/,
      manejador: borrarHilo
    },
    {
      nombre: 'sesiones.compactar',
      metodo: 'POST',
      ruta: /^\/api\/sessions\/([\w-]+)\/compactar$/,
      manejador: ({ res, p: [id] }) => {
        try {
          c.sessions.compactar(id)
          send(res, 200, { ok: true })
        } catch (error) {
          send(res, 409, { error: mensaje(error) })
        }
      }
    },
    {
      nombre: 'sesiones.deshacer-turno',
      metodo: 'POST',
      ruta: /^\/api\/sessions\/([\w-]+)\/deshacer-turno$/,
      manejador: async ({ req, res, p: [id] }) => {
        const { turno, accion } = await body(req, DeshacerTurno)
        if (!c.sessions.meta(id)) return (send(res, 404, { error: 'No existe' }), true)
        let hecho: ReturnType<Sessions['deshacerTurno']>
        try {
          hecho = c.sessions.deshacerTurno(id, turno, accion)
        } catch (error) {
          return (send(res, 409, { error: mensaje(error) }), true)
        }
        // El Editor abierto lo recibe como una edición del agente.
        const proyecto = hecho.carpeta
        olvidarMedidas(proyecto)
        c.broadcast({ type: 'recortes', proyecto, evento: 'timeline', huella: huellaGuardada(proyecto) })
        const aviso = await hecho.limpio
        send(res, 200, {
          ok: true,
          accion: accion === 'deshacer' ? 'rehacer' : 'deshacer',
          ...(aviso ? { aviso } : {})
        })
      }
    },
    {
      nombre: 'sesiones.enviar',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/send$/,
      manejador: async ({ req, res, p: [id] }) => {
        // Con el agente trabajando, le llega ya, en mitad del turno; si no, abre uno.
        const input = await body(req, Enviar)
        const meta = c.sessions.meta(id)
        if (meta && c.sessions.sumaVideo(meta) && pideConfirmar(c.sessions, res, input.masDeDos)) return true
        // Sin el archivo que espera su etapa, no se abre un turno nuevo; «generar la voz» lo pide con `permitirEspera`.
        const bloqueo = c.sessions.bloqueoEspera(id, input.text, input.images, input)
        if (bloqueo) {
          send(res, 409, { error: bloqueo })
          return true
        }
        try {
          c.sessions.steer(id, input.text, input.images, input)
          send(res, 200, { ok: true })
        } catch (error) {
          send(res, 409, { error: mensaje(error) })
        }
      }
    },
    {
      nombre: 'sesiones.empezar',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/empezar$/,
      manejador: async ({ req, res, p: [id] }) => {
        const input = await body(req, Confirmar)
        const meta = c.sessions.meta(id)
        if (meta && c.sessions.sumaVideo(meta) && pideConfirmar(c.sessions, res, input.masDeDos)) return true
        c.sessions.empezarYa(id)
        send(res, 200, { ok: true })
      }
    },
    {
      nombre: 'sesiones.detener',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/stop$/,
      manejador: async ({ res, p: [id] }) => {
        await c.sessions.interrupt(id)
        send(res, 200, { ok: true })
      }
    },
    {
      nombre: 'sesiones.modelo',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/model$/,
      manejador: async ({ req, res, p: [id] }) => {
        const { model, effort } = await body(req, Modelo)
        try {
          c.sessions.setModel(id, model, effort)
        } catch (error) {
          return (send(res, 400, { error: mensaje(error) }), true)
        }
        send(res, 200, { ok: true })
      }
    }
  ]

  /**
   * `delete` quita solo el chat. `borrado`: GET dice si tiene archivos propios que borrar (los de su video o sus
   * imágenes) y POST lo quita con ellos (`server/borrar-hilo.ts`): primero se apartan, y si algo falla, vuelven.
   */
  async function borrarHilo({ res, p: [id, action], metodo: method }: Peticion) {
    let movidas: ReturnType<typeof moverProyectos> | undefined
    try {
      const conArchivos = action === 'borrado' && method === 'POST'
      const hilo = c.sessions.meta(id)
      if (!hilo)
        return send(
          res,
          method === 'POST' ? 200 : 404,
          method === 'POST' ? { ok: true } : { error: 'Este chat ya se eliminó.' }
        )
      const mirar = conArchivos || method === 'GET'
      const imagenes = mirar && hilo.imagenEstudio ? c.generarFlow.archivosDelHilo(hilo.imagenEstudio) : undefined
      const videos =
        mirar && !imagenes && c.conEtapas(id)
          ? carpetasDelHilo(hilo, c.sessions.list(), c.sessions.primerUsuario(id)?.text)
          : []
      if (method === 'GET')
        return send(res, 200, { tipo: imagenes?.archivos.length ? 'imagen' : videos.length ? 'video' : null })
      c.sessions.remove(id, () => {
        if (!conArchivos) return
        if (videos.length) {
          if (videos.some((carpeta) => seEscribe(carpeta, c.escribiendo()))) throw new Error(NO_SE_BORRO)
          // Un video que espera subirse a Redes o a YouTube no se borra: la subida se quedaría sin archivo.
          const enCola = [...c.publicar.rutasEnCola(), ...(c.subirLargos?.rutasEnCola() ?? [])]
          if (
            enCola.some((ruta) =>
              videos.some((carpeta) =>
                dentroDe(carpeta, join(rutaReal(dirname(ruta)) ?? dirname(ruta), basename(ruta)))
              )
            )
          )
            throw new Error('Hay un video en cola de publicación. Retíralo de la cola antes de eliminar sus archivos.')
          movidas = moverProyectos(videos)
        } else if (imagenes) movidas = c.generarFlow.moverImagenesDelHilo(imagenes)
      })
    } catch (error) {
      movidas?.restaurar()
      return send(res, 409, { error: mensaje(error) })
    }
    // Lo que estaba en uso se queda anotado y se borra solo después (`porBorrar`): al abrir Hermit o en el siguiente borrado.
    const quedan = (await movidas?.limpiar()) ?? []
    c.porBorrar.anotar(quedan)
    void c.porBorrar.reintentar()
    send(
      res,
      200,
      quedan.length
        ? {
            ok: true,
            aviso: 'El chat se eliminó. Algunos archivos estaban en uso: se borran solos en cuanto se suelten.'
          }
        : { ok: true }
    )
    return true
  }
}

/**
 * Las carpetas de un lote: `lote-1007-1530-01`, `-02`… (mes, día, hora y minuto, y el número del video), con el prefijo
 * de la card delante. Si ese nombre ya lo usa otro lote, aunque sus carpetas aún no existan, va `-2`, `-3`…
 */
function carpetasDeLote(sessions: Sessions, card: Card, n: number): string[] {
  const d = new Date()
  const base = `${card.lote?.prefijo ?? ''}lote-${dos(d.getMonth() + 1)}${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}`
  const usadas = [
    ...readdirSync(card.cwd),
    ...sessions.list().flatMap((s) => (mismaCwd(s.cwd, card.cwd) && s.lote ? [s.lote.carpeta] : []))
  ]
  let nombre = base
  for (let k = 2; usadas.some((u) => u.startsWith(`${nombre}-`)); k++) nombre = `${base}-${k}`
  return Array.from({ length: n }, (_, i) => `${nombre}-${String(i + 1).padStart(Math.max(2, String(n).length), '0')}`)
}

/** Si arrancar `nuevos` videos pasa de los que van sin aviso y no lo han confirmado: lo contesta, y la interfaz pregunta. */
function pideConfirmar(sessions: Sessions, res: ServerResponse, confirmado: boolean | undefined, nuevos = 1): boolean {
  const { libre, total } = estadoRecursos()
  const aviso = confirmado
    ? undefined
    : avisoDeVideos(sessions.videosTrabajando(), nuevos, { ramLibreMb: libre, ramTotalMb: total })
  if (aviso) send(res, 409, { confirmar: true, error: aviso })
  return !!aviso
}
