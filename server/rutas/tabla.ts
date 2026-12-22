/**
 * Todas las rutas de `/api` que contesta `server/index.ts`, en el orden en que se prueban (`server/rutas.ts`): las suyas y,
 * entre ellas, los enrutadores de los módulos (`delega`). Gana la primera que coincide, así que el orden importa: las de
 * `/api/codex` y `/api/opencode` van antes que la genérica `/api/:otro/…`, y etapas y subtítulos antes que las acciones
 * de un hilo. `server/rutas.test.ts` fija la lista y el orden.
 *
 * Lo de `index.ts` llega por el `Contexto`: funciones y getters, nunca una copia. `modelos`, `cargandoModelos` y `avance`
 * cambian mientras el servidor corre, y las cards se vuelven a leer con `olvidarCards()`.
 */
import { spawn } from 'node:child_process'
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { basename, dirname, extname, join } from 'node:path'
import { paraMandar, salidaDe, sinSalidasLargas } from '../../shared/historial.ts'
import { mensaje } from '../../shared/errores.ts'
import { PROVEEDORES, type Proveedor, proveedorDe } from '../../shared/providers.ts'
import { esDeVideo, type Card, type Model, type ServerPush } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import { cambiarAcceso } from '../acceso.ts'
import { nombreAdjunto } from '../agent.ts'
import { actualizarAgentes, agentesAlDia, asegurarAgente, estadoAgentes, rutaAgente } from '../agentes.ts'
import type { articulos } from '../articulos.ts'
import type { avances } from '../avances.ts'
import { carpetasDelHilo, dentroDe, moverProyectos, type pendientes, rutaReal } from '../borrar-hilo.ts'
import { tituloCorto } from '../claude.ts'
import { type comunidad, llaveDelCreador } from '../comunidad.ts'
import { conectarCodex, cuentaCodex, limitesCodex } from '../cuenta-codex.ts'
import {
  cancelarOpenCode,
  conectarOpenCode,
  cuentaOpenCode,
  limitesOpenCode,
  quitarCuentaOpenCode,
  usarCuentaOpenCode
} from '../cuenta-opencode.ts'
import { conectarClaude, cuentaClaude, limitesClaude } from '../cuenta.ts'
import { type CredencialDictado, dictado, dictadoAdmin } from '../dictado.ts'
import type { enVivo } from '../en-vivo.ts'
import { enlacesApi } from '../enlaces.ts'
import type { equipo } from '../equipo.ts'
import type { espacio } from '../espacio.ts'
import { etapasApi, imagenPieza, piezasApi } from '../etapas.ts'
import type { flow } from '../flow/index.ts'
import { cuerpo as body, json as send } from '../http.ts'
import type { ideas } from '../ideas/index.ts'
import type { miniaturas } from '../miniaturas.ts'
import type { modelos3d } from '../modelos3d.ts'
import type { modelos3dAcciones } from '../modelos3d-acciones.ts'
import { guardarMeta, guardarYoutube, opciones } from '../opciones.ts'
import { esCreador, permite } from '../permisos.ts'
import type { previas } from '../previas.ts'
import { OTROS, sinLimites } from '../proveedores.ts'
import type { radar } from '../radar/index.ts'
import type { recortes } from '../recortes.ts'
import type { redes } from '../redes/index.ts'
import { instalar, requisitos } from '../requisitos.ts'
import type { Peticion, Ruta } from '../rutas.ts'
import type { Sessions } from '../sessions.ts'
import {
  cambiosDeCard,
  duplicateCard,
  guardarSkillTuya,
  marcasDe,
  removeCard,
  seriesDe,
  skillRef,
  volverAOriginal
} from '../skills.ts'
import type { subtitulos } from '../subtitulos.ts'
import { abrirCarpetaTrabajo, cambiarTrabajo, estadoTrabajo } from '../trabajo.ts'
import { type Agente, version } from '../version.ts'
import type { voz } from '../voz/index.ts'
import type { youtube } from '../youtube.ts'

/** Lo de `server/index.ts` que usan las rutas. Lo que cambia va como getter o función, para leerlo en cada petición. */
export type Contexto = {
  APP: string
  VERSION: string
  CARDS: string
  CARDS_TUYAS: string
  ATTACHMENTS: string
  ATTACHMENT_TYPES: Record<string, string>
  sessions: Sessions
  cards(): Card[]
  cardsVisibles(): Card[]
  /** Que la próxima `cards()` las vuelva a leer: el `cwd` de cada card cambia con la carpeta de trabajo. */
  olvidarCards(): void
  readonly modelos: Model[]
  readonly cargandoModelos: boolean
  pedirModelos(): void
  readonly avance: ReturnType<typeof avances> | undefined
  broadcast(msg: ServerPush): void
  conEtapas(id: string): boolean
  pideConfirmar(res: ServerResponse, confirmado: boolean | undefined, nuevos?: number): boolean
  carpetaDePieza(card: Card, title: string): string
  carpetasDeLote(card: Card, n: number): string[]
  aWav(file: string): Promise<string | null>
  credencialDictado: CredencialDictado
  ocupado(): string | null
  reiniciar(): void
  miniatura: ReturnType<typeof miniaturas>['miniatura']
  cuadro: ReturnType<typeof miniaturas>['cuadro']
  fotoPrevia: ReturnType<typeof miniaturas>['previa']
  porBorrar: ReturnType<typeof pendientes>
  disco: ReturnType<typeof espacio>
  maquina: ReturnType<typeof equipo>
  narrar: ReturnType<typeof voz>
  generarFlow: ReturnType<typeof flow>
  blog: ReturnType<typeof articulos>
  enVivoApi: ReturnType<typeof enVivo>
  publicar: ReturnType<typeof redes>
  subirLargos: ReturnType<typeof youtube>
  previa: ReturnType<typeof previas>
  idear: ReturnType<typeof ideas> | undefined
  acciones3d: ReturnType<typeof modelos3dAcciones>
  biblioteca3d: ReturnType<typeof modelos3d>
  subtitular: ReturnType<typeof subtitulos>
  noticias: ReturnType<typeof radar>
  comunidadApi: ReturnType<typeof comunidad>
  recortesApi: ReturnType<typeof recortes>
}

/** La tabla, en orden. Solo arma cierres: no toca el contexto hasta que llega una petición. */
export function tabla(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sistema.estado',
      metodo: 'GET',
      ruta: '/api/state',
      manejador: ({ res }) => {
        if (
          !c.cargandoModelos &&
          (['claude', 'codex', 'opencode'] as const).some(
            (p) => rutaAgente(p) && !c.modelos.some((m) => proveedorDe(m.id) === p)
          )
        )
          c.pedirModelos()
        send(res, 200, {
          cards: c.cardsVisibles(),
          sessions: c.sessions.list(),
          models: c.modelos,
          app: c.APP,
          version: c.VERSION,
          avances: c.avance?.todos() ?? {},
          creador: esCreador()
        })
        return true
      }
    },
    { nombre: 'espacio', delega: (req, res, url) => c.disco.api(req, res, url.pathname) }, // espacio en disco
    {
      nombre: 'sistema.trabajo',
      metodo: 'GET',
      ruta: '/api/trabajo',
      manejador: ({ res }) => {
        send(res, 200, estadoTrabajo(c.APP))
        return true
      }
    },
    {
      nombre: 'sistema.cambiar-trabajo',
      metodo: 'POST',
      ruta: '/api/trabajo',
      manejador: async ({ req, res }) => {
        try {
          const b = (await body(req)) as { ruta?: string | null }
          const estado = cambiarTrabajo(c.APP, b.ruta ?? null)
          // El cwd de cada card sale de `carpetaTrabajo`: sin esto, seguiría apuntando a la carpeta vieja.
          c.olvidarCards()
          send(res, 200, estado)
        } catch (e) {
          send(res, 400, { error: mensaje(e) })
        }
        return true
      }
    },
    {
      nombre: 'sistema.abrir-trabajo',
      metodo: 'POST',
      ruta: '/api/trabajo/abrir',
      manejador: ({ res }) => {
        abrirCarpetaTrabajo(c.APP)
        send(res, 200, { ok: true })
        return true
      }
    },
    { nombre: 'equipo', delega: (req, res, url) => c.maquina.api(req, res, url.pathname) }, // tu equipo
    { nombre: 'voz', delega: (req, res, url) => c.narrar.api(req, res, url.pathname) }, // voz de AI Studio
    { nombre: 'flow', delega: (req, res, url) => c.generarFlow.api(req, res, url.pathname) }, // Google Flow
    // artículos: la config del blog, solo el creador
    {
      nombre: 'articulos',
      activa: () => permite('articulos'),
      delega: (req, res, url) => c.blog.api(req, res, url.pathname)
    },
    // clips en vivo: solo el creador
    {
      nombre: 'en-vivo',
      activa: () => permite('clips'),
      delega: (req, res, url) => c.enVivoApi.api(req, res, url.pathname)
    },
    // El dictado (`server/dictado.ts`): si puedes dictar, y para el creador, Opciones → Dictado (`/api/admin/dictado`).
    {
      nombre: 'sistema.dictado',
      metodo: '*',
      ruta: '/api/dictado',
      manejador: ({ req, res }) => dictado(c.credencialDictado, req, res)
    },
    {
      nombre: 'sistema.dictado-admin',
      metodo: '*',
      ruta: '/api/admin/dictado',
      manejador: ({ req, res }) => dictadoAdmin(llaveDelCreador(), req, res)
    },

    {
      nombre: 'sistema.opciones',
      metodo: 'GET',
      ruta: '/api/opciones',
      manejador: ({ res }) => {
        send(res, 200, opciones())
        return true
      }
    },

    {
      nombre: 'agentes.codex-cuenta',
      metodo: 'GET',
      ruta: '/api/codex/cuenta',
      manejador: async ({ res }) => {
        send(res, 200, await cuentaCodex())
        return true
      }
    },
    {
      nombre: 'agentes.codex-conectar',
      metodo: 'POST',
      ruta: '/api/codex/conectar',
      manejador: async ({ res }) => {
        send(res, 200, await conectarCodex())
        c.pedirModelos()
        return true
      }
    },

    // La cuenta de OpenCode (`server/cuenta-opencode.ts`): mirarla, conectar otra, dejar de esperar al navegador, usar
    // otra de las conectadas o quitarla. Sus modelos dependen de la cuenta: cada cambio los vuelve a pedir.
    {
      nombre: 'agentes.opencode-cuenta',
      metodo: 'GET',
      ruta: /^\/api\/opencode\/(cuenta)$/,
      manejador: cuentaDeOpenCode
    },
    {
      nombre: 'agentes.opencode',
      metodo: 'POST',
      ruta: /^\/api\/opencode\/(conectar|cancelar|usar|quitar)$/,
      manejador: cuentaDeOpenCode
    },

    // La cuenta de los demás agentes (`server/proveedores.ts`): mirarla (`?fresco` vuelve a mirar), conectarla, dejar de
    // esperarla, quitarla o darle las llaves de Hermit (`{usar}`). Sus modelos dependen de la cuenta: cada cambio los vuelve a pedir.
    {
      nombre: 'agentes.otro-cuenta',
      metodo: 'GET',
      ruta: /^\/api\/(\w+)\/(cuenta)$/,
      si: (p) => !!OTROS[p[0] as Proveedor],
      manejador: cuentaDeOtro
    },
    {
      nombre: 'agentes.otro',
      metodo: 'POST',
      ruta: /^\/api\/(\w+)\/(conectar|cancelar|salir|llaves)$/,
      si: (p) => !!OTROS[p[0] as Proveedor],
      manejador: cuentaDeOtro
    },

    // `meta` es un token, no una llave, pero llega igual: `{ llave }`.
    {
      nombre: 'sistema.opciones-llave',
      metodo: 'POST',
      ruta: /^\/api\/opciones\/(youtube|meta)$/,
      manejador: async ({ req, res, p: op }) => {
        const { llave } = await body<{ llave: string | null }>(req)
        try {
          send(
            res,
            200,
            await { youtube: guardarYoutube, meta: guardarMeta }[op[0] as 'youtube' | 'meta'](llave?.trim() || null)
          )
        } catch (error) {
          send(res, 400, { error: mensaje(error) })
        }
        return true
      }
    },

    // `?fresco` (Opciones) vuelve a mirar; sin él vale lo último que se vio bien.
    {
      nombre: 'agentes.claude-cuenta',
      metodo: 'GET',
      ruta: '/api/claude/cuenta',
      manejador: async ({ res, url }) => {
        send(res, 200, await cuentaClaude(c.APP, url.searchParams.has('fresco')))
        return true
      }
    },

    {
      nombre: 'agentes.claude-conectar',
      metodo: 'POST',
      ruta: '/api/claude/conectar',
      manejador: async ({ res }) => {
        send(res, 200, await conectarClaude(c.APP))
        return true
      }
    },

    // Pagar con la cuenta o con una llave de API (`server/acceso.ts`). Devuelve la cuenta como queda.
    {
      nombre: 'agentes.acceso',
      metodo: 'POST',
      ruta: /^\/api\/(claude|codex|deepseek|gemini)\/acceso$/,
      manejador: async ({ req, res, p: acceso }) => {
        const { api, llave } = await body<{ api: boolean; llave?: string | null }>(req)
        const p = acceso[0] as Proveedor
        try {
          await cambiarAcceso(p, !!api, llave)
          const soloLlave = p === 'deepseek' || p === 'gemini'
          send(
            res,
            200,
            await (p === 'codex' ? cuentaCodex() : soloLlave ? OTROS[p]!.cuenta() : cuentaClaude(c.APP, true))
          )
          if (soloLlave) c.pedirModelos()
        } catch (error) {
          send(res, 400, { error: mensaje(error) })
        }
        return true
      }
    },

    // Opciones y hover del contexto: cuotas reales de cada plan, como mucho una consulta por minuto.
    {
      nombre: 'agentes.limites',
      metodo: 'GET',
      ruta: /^\/api\/(\w+)\/limites$/,
      si: (p) => PROVEEDORES.includes(p[0] as Proveedor),
      manejador: async ({ res, p: lim }) => {
        try {
          send(
            res,
            200,
            await (lim[0] === 'codex'
              ? limitesCodex()
              : lim[0] === 'opencode'
                ? limitesOpenCode()
                : lim[0] === 'claude'
                  ? limitesClaude()
                  : sinLimites())
          )
        } catch (error) {
          send(res, 500, { error: mensaje(error) })
        }
        return true
      }
    },

    {
      nombre: 'sistema.requisitos',
      metodo: 'GET',
      ruta: '/api/requisitos',
      manejador: async ({ res, url }) => {
        send(
          res,
          200,
          await requisitos(c.APP, url.searchParams.has('fresco'), url.searchParams.get('skill') ?? undefined)
        )
        return true
      }
    },

    // Sin `ids`, todo lo que falta; con `skill`, de lo que pide esa skill.
    {
      nombre: 'sistema.instalar-requisitos',
      metodo: 'POST',
      ruta: '/api/requisitos/instalar',
      manejador: async ({ req, res }) => {
        const { ids, skill } = await body<{ ids?: string[]; skill?: string }>(req)
        send(res, 200, await instalar(c.APP, ids, skill))
        return true
      }
    },

    // El programa de cada agente, que se baja al elegirlo (`server/agentes.ts`). Al acabar, su catálogo de modelos.
    {
      nombre: 'agentes.estado',
      metodo: 'GET',
      ruta: '/api/agentes',
      manejador: ({ res }) => (send(res, 200, estadoAgentes()), true)
    },
    {
      nombre: 'agentes.descargar',
      metodo: 'POST',
      ruta: /^\/api\/(\w+)\/descargar$/,
      si: (p) => PROVEEDORES.includes(p[0] as Proveedor),
      manejador: ({ res, p: baja }) => {
        void asegurarAgente(baja[0] as Proveedor).catch(() => {})
        return (send(res, 200, estadoAgentes()), true)
      }
    },

    {
      nombre: 'agentes.version',
      metodo: 'GET',
      ruta: /^\/api\/(\w+)\/version$/,
      si: (p) => PROVEEDORES.includes(p[0] as Proveedor),
      manejador: ({ res, p: ver }) => (send(res, 200, version(ver[0] as Agente)), true)
    },
    // «Actualizar los agentes», arriba del hilo nuevo: Claude Code, Codex y OpenCode en su versión más nueva.
    {
      nombre: 'agentes.al-dia',
      metodo: 'GET',
      ruta: '/api/agentes/al-dia',
      manejador: async ({ res }) => (send(res, 200, await agentesAlDia()), true)
    },
    {
      nombre: 'agentes.actualizar',
      metodo: 'POST',
      ruta: '/api/agentes/actualizar',
      manejador: async ({ res }) => (send(res, 200, await actualizarAgentes()), true)
    },

    // Las series de la skill de una card, para elegir una al crear un video. Se leen cada vez: viven en las skills, y
    // todo estilo de video (la card con `produce: 'video'`) tiene las de video-base.
    {
      nombre: 'cards.series',
      metodo: 'GET',
      ruta: /^\/api\/cards\/([\w-]+)\/series$/,
      manejador: ({ res, p: ser }) => {
        const card = c.cards().find((t) => t.id === ser[0])
        return (send(res, 200, card?.skill ? seriesDe(card.skill, esDeVideo(card)) : []), true)
      }
    },

    // Sus marcas (una por canal), para elegir cuál lleva el video: el compositor manda la línea `Marca:`.
    {
      nombre: 'cards.marcas',
      metodo: 'GET',
      ruta: /^\/api\/cards\/([\w-]+)\/marcas$/,
      manejador: ({ res, p: mar }) => {
        const card = c.cards().find((t) => t.id === mar[0])
        return (send(res, 200, card ? marcasDe(card.cwd) : { otras: [] }), true)
      }
    },

    // «Con tus cambios»: lo que el usuario (o su agente) cambió en la skill de una card, y volver a la original, entera o
    // un archivo. Solo en la app que se vende, que trae la original (`server/originales.ts`). Sin la card, 404 con
    // cualquier método; con ella y otro método, sigue buscando.
    {
      nombre: 'cards.cambios',
      metodo: '*',
      ruta: /^\/api\/cards\/([\w-]+)\/(cambios|original)$/,
      manejador: async ({ req, res, p: cam, metodo: method }) => {
        const todas = c.cards()
        const card = todas.find((t) => t.id === cam[0])
        if (!card) return (send(res, 404, { error: 'No existe esa card' }), true)
        if (cam[1] === 'cambios' && method === 'GET')
          return (send(res, 200, await cambiosDeCard(card, todas, join(c.APP, 'data'))), true)
        if (cam[1] === 'original' && method === 'POST') {
          const { skill, archivo } = await body<{ skill?: string; archivo?: string }>(req)
          await volverAOriginal(card, todas, join(c.APP, 'data'), skill && archivo ? { skill, archivo } : undefined)
          return (send(res, 200, await cambiosDeCard(card, todas, join(c.APP, 'data'))), true)
        }
        return false
      }
    },

    // Duplicar y borrar, en el repo. En la app que se vende, solo se borran los estilos tuyos: con su card se va su skill,
    // a una copia (`guardarSkillTuya`), si no la usa otra card.
    {
      nombre: 'cards.duplicar-borrar',
      metodo: 'POST',
      ruta: /^\/api\/cards\/([\w-]+)\/(duplicate|delete)$/,
      manejador: ({ res, p: [id, action] }) => {
        const todas = c.cards()
        const card = todas.find((t) => t.id === id)
        if (!card) return (send(res, 404, { error: 'No existe esa card' }), true)
        if (VENTA && !card.tuya)
          return (send(res, 403, { error: 'Las cards de Hermit no se duplican ni se borran.' }), true)
        const archivo = card.tuya ? c.CARDS_TUYAS : c.CARDS
        if (action === 'duplicate') return (send(res, 200, { id: duplicateCard(archivo, id) }), true)
        if (card.tuya) {
          if (c.sessions.list().some((s) => s.cardId === id && (s.running || s.background?.length))) {
            return (send(res, 409, { error: 'Un hilo de este estilo está trabajando. Espera a que termine.' }), true)
          }
          if (card.skill && !todas.some((t) => t.id !== id && t.skill === card.skill))
            guardarSkillTuya(c.APP, card.skill, join(c.APP, 'data'))
        }
        removeCard(archivo, id)
        send(res, 200, { ok: true })
        return true
      }
    },

    {
      nombre: 'sesiones.crear',
      metodo: 'POST',
      ruta: '/api/sessions',
      manejador: async ({ req, res }) => {
        const input = await body<{
          cardId: string
          model: string
          effort?: string
          text: string
          images?: string[]
          masDeDos?: boolean
        }>(req)
        const card = c.cards().find((t) => t.id === input.cardId)
        if (!card) return (send(res, 404, { error: 'No existe esa card' }), true)
        if (card.soloCreador && !permite('privadas'))
          return (send(res, 403, { error: 'Esa card es solo del creador de Hermit.' }), true)
        if (esDeVideo(card) && c.pideConfirmar(res, input.masDeDos)) return true
        mkdirSync(card.cwd, { recursive: true })
        // Uno que sale de Ideas se llama como la idea (su línea `Título:`); los demás, como su primer mensaje, hasta que
        // llegue el título corto.
        const titulo = /^Título: (.+)$/m.exec(input.text)?.[1].trim()
        const title =
          (titulo ?? input.text.split('\n')[0]).slice(0, 80) || (input.images?.length ? 'Imagen' : card.title)
        // Cada pieza nueva (un video, un artículo) nace con su carpeta, como las de un lote: la skill la crea con el nombre
        // que trae la línea `Carpeta:`. Una card sin `produce` es una herramienta y trabaja en `cwd`, sin carpeta propia.
        const nueva = card.produce ? c.carpetaDePieza(card, title) : undefined // panel de etapas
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
        const input = await body<{
          cardId: string
          model: string
          effort?: string
          text: string
          enlaces: string[]
          images?: string[]
          masDeDos?: boolean
        }>(req)
        const card = c.cards().find((t) => t.id === input.cardId)
        if (!card?.lote) return (send(res, 404, { error: 'Esa card no hace lotes' }), true)
        if (card.soloCreador && !permite('privadas'))
          return (send(res, 403, { error: 'Esa card es solo del creador de Hermit.' }), true)
        const n = input.enlaces.length
        if (n < 2) return (send(res, 400, { error: 'Un lote lleva al menos dos enlaces' }), true)
        // Todos los videos del lote copian a la misma carpeta, cada uno con el nombre de la suya.
        if (c.pideConfirmar(res, input.masDeDos, n)) return true
        mkdirSync(card.cwd, { recursive: true })
        const videos = c.carpetasDeLote(card, n).map((carpeta, i) => ({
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
        const { masDeDos } = await body<{ masDeDos?: boolean }>(req)
        if (meta && c.sessions.sumaVideo(meta) && c.pideConfirmar(res, masDeDos)) return true
        return false
      }
    },
    {
      nombre: 'etapas',
      delega: (req, res, url) => etapasApi(req, res, url, c.sessions, c.cards(), c.broadcast, c.miniatura)
    }, // panel de etapas
    {
      nombre: 'piezas',
      delega: (req, res, url) =>
        piezasApi(req, res, url, c.sessions, c.cards(), c.publicar?.marcas, c.cuadro, c.miniatura, c.fotoPrevia)
    }, // galerías; `publicar.marcas`, de redes
    { nombre: 'redes', activa: () => !!c.publicar, delega: (req, res, url) => c.publicar.api(req, res, url) }, // redes
    // videos largos de YouTube
    { nombre: 'youtube', activa: () => !!c.subirLargos, delega: (req, res, url) => c.subirLargos.api(req, res, url) },
    { nombre: 'previas', delega: (req, res, url) => c.previa.api(req, res, url) }, // previas de las cards
    { nombre: 'ideas', activa: () => !!c.idear, delega: (req, res, url) => c.idear!.api(req, res, url) }, // ideas
    { nombre: 'modelos3d-acciones', delega: (req, res, url) => c.acciones3d.api(req, res, url) }, // modelos 3D
    { nombre: 'modelos3d', delega: (req, res, url) => c.biblioteca3d.api(req, res, url) }, // modelos 3D
    { nombre: 'subtitulos', delega: (req, res, url) => c.subtitular.api(req, res, url) }, // subtítulos
    { nombre: 'radar', delega: (req, res, url) => c.noticias.api(req, res, url) }, // radar
    { nombre: 'comunidad', delega: (req, res, url) => c.comunidadApi.api(req, res, url) }, // comunidad
    { nombre: 'enlaces', delega: (req, res, url) => enlacesApi(req, res, url) }, // tarjeta de los enlaces
    { nombre: 'recortes', delega: (req, res, url) => c.recortesApi.api(req, res, url) }, // recortes de los videos de clips

    // Las acciones de un hilo. Una acción que no está aquí no es de nadie: ninguna ruta de abajo empieza por
    // `/api/sessions/`, y sigue la interfaz. Las que no miran el método contestan a cualquiera (Spec 6 las cierra).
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
        const { archived } = await body<{ archived: boolean }>(req)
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
        const { proyecto } = await body<{ proyecto?: string | null }>(req)
        c.sessions.aProyecto(
          id,
          String(proyecto ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40)
        )
        send(res, 200, { ok: true })
      }
    },
    {
      nombre: 'sesiones.renombrar',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/rename$/,
      manejador: async ({ req, res, p: [id] }) => {
        // Una línea, del largo de los títulos que salen del primer mensaje.
        const { title } = await body<{ title?: string }>(req)
        const limpio = String(title ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80)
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
      nombre: 'sesiones.enviar',
      metodo: '*',
      ruta: /^\/api\/sessions\/([\w-]+)\/send$/,
      manejador: async ({ req, res, p: [id] }) => {
        // Con el agente trabajando, le llega ya, en mitad del turno; si no, abre uno.
        const input = await body<{ text: string; images?: string[]; masDeDos?: boolean; permitirEspera?: boolean }>(req)
        const meta = c.sessions.meta(id)
        if (meta && c.sessions.sumaVideo(meta) && c.pideConfirmar(res, input.masDeDos)) return true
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
        const input = await body<{ masDeDos?: boolean }>(req)
        const meta = c.sessions.meta(id)
        if (meta && c.sessions.sumaVideo(meta) && c.pideConfirmar(res, input.masDeDos)) return true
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
        const { model, effort } = await body<{ model: string; effort?: string }>(req)
        try {
          c.sessions.setModel(id, model, effort)
        } catch (error) {
          return (send(res, 400, { error: mensaje(error) }), true)
        }
        send(res, 200, { ok: true })
      }
    },

    // Una imagen de «Mis imágenes» como adjunto: se copia a `data/attachments` y vuelve con su `path`, igual que una
    // subida. Solo entra lo que la galería lista como imagen terminada; ninguna otra ruta del disco se acepta.
    {
      nombre: 'archivos.adjuntar-pieza',
      metodo: 'POST',
      ruta: '/api/piezas/adjuntar',
      manejador: async ({ req, res }) => {
        const { ruta } = await body<{ ruta?: string }>(req)
        const pieza = imagenPieza(c.cards(), c.sessions, String(ruta ?? ''))
        if (!pieza) return send(res, 404, { error: 'Esa imagen ya no está.' })
        mkdirSync(c.ATTACHMENTS, { recursive: true })
        const file = join(
          c.ATTACHMENTS,
          `${Date.now()}-${nombreAdjunto(pieza.archivo.split(/[\\/]/).pop() ?? 'imagen.png')}`
        )
        copyFileSync(pieza.ruta, file)
        send(res, 200, { path: file, size: statSync(file).size })
        return true
      }
    },

    {
      nombre: 'archivos.subir',
      metodo: 'POST',
      ruta: '/api/upload',
      manejador: async ({ req, res, url }) => {
        mkdirSync(c.ATTACHMENTS, { recursive: true })
        const file = join(
          c.ATTACHMENTS,
          `${Date.now()}-${nombreAdjunto(basename(url.searchParams.get('name') ?? 'archivo'))}`
        )
        await new Promise((ok, fail) => req.pipe(createWriteStream(file)).on('finish', ok).on('error', fail))
        // `wav`: la voz de una etapa que pide un WAV, como la grabó el celular (m4a, mp3…). Si FFmpeg no puede, va tal cual.
        const wav = url.searchParams.has('wav') && extname(file).toLowerCase() !== '.wav' ? await c.aWav(file) : null
        send(res, 200, { path: wav ?? file })
        return true
      }
    },

    // Los adjuntos, para dibujarlos en el composer y en el mensaje, y oír en el panel de etapas lo que se entregó. Solo
    // sirve lo de `data/attachments`. Con su tamaño: sin él, un audio no sabe cuánto dura.
    {
      nombre: 'archivos.adjunto',
      metodo: 'GET',
      ruta: /^\/api\/attachments\/([^/]+)$/,
      manejador: ({ res, p: a }) => {
        const file = join(c.ATTACHMENTS, basename(decodeURIComponent(a[0])))
        if (!existsSync(file)) return (send(res, 404, { error: 'No existe' }), true)
        res.writeHead(200, {
          'content-type': c.ATTACHMENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
          'content-length': statSync(file).size,
          'cache-control': 'max-age=31536000, immutable'
        })
        createReadStream(file).pipe(res)
        return true
      }
    },

    {
      nombre: 'sistema.abrir',
      metodo: 'POST',
      ruta: '/api/open',
      manejador: async ({ req, res }) => {
        const { path: target, abrir } = await body<{ path: string; abrir?: boolean }>(req)
        // El frontend une con `/`, que en Linux y Mac es el separador; en Windows el Explorador y `start` piden `\`.
        const p = process.platform === 'win32' ? target.replaceAll('/', '\\') : target
        // `abrir` lo abre con su app (el navegador, para un `.html`); si no, solo se señala en su carpeta: el Explorador
        // y el Finder saben; en Linux se abre la carpeta que lo tiene.
        const [programa, args] = abrir
          ? process.platform === 'win32'
            ? ['cmd.exe', ['/c', 'start', '""', `"${p}"`]]
            : process.platform === 'darwin'
              ? ['open', [p]]
              : ['xdg-open', [p]]
          : process.platform === 'win32'
            ? ['explorer.exe', [`/select,${p}`]]
            : process.platform === 'darwin'
              ? ['open', ['-R', p]]
              : ['xdg-open', [existsSync(p) && statSync(p).isDirectory() ? p : dirname(p)]]
        spawn(programa, args, { detached: true, stdio: 'ignore' })
          .on('error', () => {})
          .unref()
        send(res, 200, { ok: true })
        return true
      }
    },

    {
      nombre: 'sistema.reiniciar',
      metodo: 'POST',
      ruta: '/api/restart',
      manejador: ({ res }) => {
        if (c.ocupado()) return (send(res, 409, { error: c.ocupado() }), true)
        send(res, 200, { ok: true })
        setTimeout(c.reiniciar, 100)
        return true
      }
    }
  ]

  /** `/api/opencode/:accion`: `cuenta` con GET, las demás con POST (las dos entradas de arriba). */
  async function cuentaDeOpenCode({ req, res, p: oc }: Peticion) {
    try {
      const id = oc[0] === 'usar' || oc[0] === 'quitar' ? (await body<{ id: string }>(req)).id : ''
      const { cambio, ...cuenta } = await {
        cuenta: cuentaOpenCode,
        conectar: conectarOpenCode,
        cancelar: cancelarOpenCode,
        usar: () => usarCuentaOpenCode(id),
        quitar: () => quitarCuentaOpenCode(id)
      }[oc[0] as 'cuenta']()
      send(res, 200, cuenta)
      if (cambio || id) c.pedirModelos()
    } catch (error) {
      send(res, 400, { error: mensaje(error) })
    }
    return true
  }

  /** `/api/:otro/:accion`, con `:otro` en `OTROS`: `cuenta` con GET, las demás con POST (las dos entradas de arriba). */
  async function cuentaDeOtro({ req, res, url, p: otro }: Peticion) {
    const o = OTROS[otro[0] as Proveedor]!
    try {
      const usar = otro[1] === 'llaves' && !!(await body<{ usar?: boolean }>(req)).usar
      const llaves = o.llaves
      const hacer = {
        cuenta: () => o.cuenta(url.searchParams.has('fresco')),
        conectar: o.conectar,
        cancelar: o.cancelar,
        salir: o.salir,
        llaves: llaves && (() => llaves(usar))
      }[otro[1] as 'cuenta']
      if (!hacer) throw new Error('Este agente no admite eso.')
      send(res, 200, await hacer())
      if (otro[1] !== 'cuenta' || url.searchParams.has('fresco')) c.pedirModelos()
    } catch (error) {
      send(res, 400, { error: mensaje(error) })
    }
    return true
  }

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
