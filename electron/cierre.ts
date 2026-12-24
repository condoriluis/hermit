/**
 * Cerrar Hermit sin perder nada y sin quedarse nunca atascada (issue 528): qué se pregunta, qué se guarda y en qué orden
 * se detiene todo, y cuándo se pone una versión nueva ya bajada. Aquí no entra Electron: la ventana, la página y el
 * servidor los da main.ts (`VentanaCierre`), y así cada caso se prueba solo (cierre.test.ts).
 *
 * El orden: se le pregunta al servidor qué trabaja; si algo, se dice y se elige, también con «No volver a mostrar» (que
 * solo calla la pregunta general); la página acaba de guardar; el servidor cierra en orden; y al final se corta lo que
 * quede. Toda espera tiene su límite (`LIMITES`), y con la página o el servidor colgados siempre queda el diálogo del
 * sistema para cerrar. Si el equipo se apaga no se pregunta ni se espera nada (`apagar`).
 */
import type { PreguntaCierre } from '../shared/tipos/ventana.ts'

/** Cuánto se espera a cada quien, en milisegundos. */
export const LIMITES = {
  /** A que el servidor diga qué trabaja. En Windows, saber que un servidor muerto no está tarda unos 2 s. */
  trabajo: 3000,
  /** A que la página enseñe la pregunta. Después, la persona contesta cuando quiera. */
  pagina: 4000,
  /** A que la página guarde lo último. Ella se rinde antes (`TOPE_GUARDAR`, 3 s), para decir qué quedó sin guardar. */
  guardar: 4000,
  /** A que el servidor cierre en orden, antes de cortarlo. */
  servidor: 2000,
  /** A que la ventana se cierre y Hermit salga, antes de hacerlo a la fuerza: una página colgada no se cierra sola. */
  ventana: 3000,
  /** Lo que vale el aviso de que el equipo se apaga: otra app pudo cancelarlo. */
  apagado: 120_000,
  /** Con la versión nueva lista, cada cuánto se mira si ya acabó todo. */
  vuelta: 5000
} as const

type Pregunta = Omit<PreguntaCierre, 'id'>
export type Respuesta = { si: boolean; sinAviso?: boolean }
/** La versión nueva ya bajada: se pone sola al acabar lo que trabaja, o cuando la persona lo diga. */
export type Espera = 'acabar' | 'ti'

/** Lo que hace falta de la ventana, la página y el servidor (main.ts). */
export interface VentanaCierre {
  /** Si el servidor es de esta ventana. Si no (el repo, u otra Hermit ya abierta), cerrarla no detiene nada. */
  conServidor(): boolean
  /** Si la página de Hermit está cargada y puede contestar. */
  conPagina(): boolean
  /** Se marcó «No volver a mostrar». */
  sinAviso(): boolean
  callar(): void
  /** Lo que trabaja ahora. Falla si el servidor contesta mal; si no está, no trabaja nada. */
  trabajos(): Promise<string[]>
  /** La página enseña la pregunta, y contesta con `vista` y luego `responder`. Con `null`, quita la que tenga. */
  preguntar(p: PreguntaCierre | null): void
  /** El diálogo del sistema: para cuando no hay página o no contesta. */
  preguntarSistema(p: Pregunta): Promise<Respuesta>
  /** La página guarda lo último y contesta con `guardado`. */
  guardar(id: number): void
  /** El servidor cierra lo suyo en orden. */
  cerrarServidor(): Promise<unknown>
  /** Corta el servidor y todo lo que lanzó. `colgado`: no contestó al cerrarlo, y puede no atender a que se le pida salir. */
  cortar(colgado: boolean): void
  /** Quita la ventana de la vista: ya no se toca nada en ella. */
  esconder(): void
  /** Sale de Hermit. `aLaFuerza`: la página está colgada, y no se cerraría sola. */
  salir(aLaFuerza: boolean): void
  /** Pone la versión bajada: cierra Hermit y la vuelve a abrir. */
  instalar(): void
  /** Lo que dice el header de la versión ya bajada; sin `espera`, se está poniendo. */
  esperar(espera?: Espera): void
}

const TARDE = Symbol('tarde')
/** Lo que dé `p`, o `TARDE` si pasa el límite. Lo que falle, falla. */
function conLimite<T>(p: Promise<T>, ms: number): Promise<T | typeof TARDE> {
  let reloj: ReturnType<typeof setTimeout>
  return Promise.race([p, new Promise<typeof TARDE>((ok) => (reloj = setTimeout(ok, ms, TARDE)))]).finally(() =>
    clearTimeout(reloj)
  )
}

const PAGINA_MUDA = 'La ventana no contesta: puede perderse lo último que cambiaste.'

/** Lo que se pregunta, con las mismas palabras en el diálogo de Hermit y en el del sistema. */
export const PREGUNTAS = {
  general: (): Pregunta => ({
    titulo: '¿Cerrar Hermit?',
    texto: 'Se cierra por completo, sin quedarse de fondo. Ahora no hay nada trabajando.',
    si: 'Cerrar Hermit',
    no: 'Cancelar',
    casilla: true
  }),
  trabajando: (lista: string[], poner: boolean): Pregunta => ({
    titulo: 'Hermit está trabajando',
    texto: poner ? 'Si pones ahora la versión nueva, se corta esto:' : 'Si cierras ahora, se corta esto:',
    lista,
    si: poner ? 'Ponerla de todos modos' : 'Cerrar de todos modos',
    no: 'Esperar'
  }),
  sinRespuesta: (poner: boolean): Pregunta => ({
    titulo: 'Hermit no contesta',
    texto: 'No se puede saber si hay algo a medias. Si lo hay, se corta.',
    si: poner ? 'Ponerla de todos modos' : 'Cerrar de todos modos',
    no: 'Esperar'
  }),
  /** Sin `lista`, la página no contestó: no se sabe qué falta, ni si falta algo. */
  sinGuardar: (lista: string[] | undefined, poner: boolean): Pregunta => ({
    titulo: lista ? 'Falta guardar un cambio' : 'La ventana no contesta',
    texto: lista
      ? 'No se pudo guardar. Si sigues, se pierde esto:'
      : 'Si sigues, puede perderse lo último que cambiaste.',
    ...(lista && { lista }),
    si: poner ? 'Ponerla de todos modos' : 'Cerrar de todos modos',
    no: 'Esperar'
  })
}

export function crearCierre(v: VentanaCierre) {
  /** Ya se decidió cerrar: nada lo para. */
  let ido = false
  /** Se está preguntando o guardando: otro clic en la X no empieza otra vez. */
  let enCurso = false
  /** En esta vuelta, la página no contestó a tiempo: ya no se le pide nada. */
  let muda = false
  let apagando = false
  let turno = 0
  /** La pregunta que tiene la página, hasta que se contesta. */
  let abierta:
    | { p: PreguntaCierre; reloj?: ReturnType<typeof setTimeout>; noContesta(): void; fin(r: Respuesta): void }
    | undefined
  let guardando: { id: number; fin(faltan: string[]): void } | undefined

  /** Lo que trabaja, o `undefined` si el servidor no contesta: no se sabe. */
  async function trabajos() {
    const r = await conLimite(v.trabajos(), LIMITES.trabajo).catch((): typeof TARDE => TARDE)
    return r === TARDE ? undefined : r
  }

  /** Se la enseña a la página. Si no contesta que la enseña, pasa al diálogo del sistema. */
  function mandar() {
    const a = abierta
    if (!a) return
    clearTimeout(a.reloj)
    a.reloj = setTimeout(a.noContesta, LIMITES.pagina)
    try {
      v.preguntar(a.p)
    } catch {
      a.noContesta()
    }
  }

  function alSistema(p: Pregunta, decirMuda = muda) {
    return v
      .preguntarSistema(decirMuda ? { ...p, texto: `${PAGINA_MUDA} ${p.texto}` } : p)
      .catch((): Respuesta => ({ si: false }))
  }

  function preguntar(p: Pregunta): Promise<Respuesta> {
    if (muda || !v.conPagina()) return alSistema(p)
    return new Promise((ok) => {
      const fin = (r: Respuesta | Promise<Respuesta>) => {
        clearTimeout(abierta?.reloj)
        abierta = undefined
        ok(r)
      }
      const noContesta = () => {
        muda = true
        // Si despierta tarde, que no enseñe una pregunta que ya hace el sistema.
        quitarPregunta()
        fin(alSistema(p))
      }
      abierta = { p: { ...p, id: ++turno }, noContesta, fin }
      mandar()
    })
  }

  function quitarPregunta() {
    try {
      v.preguntar(null)
    } catch {
      // Sin página no hay nada que quitar.
    }
  }

  /** Lo que quedó sin guardar, o `undefined` si la página no contestó a tiempo. */
  async function guardar() {
    const id = ++turno
    const dicho = new Promise<string[]>((fin) => (guardando = { id, fin }))
    try {
      v.guardar(id)
      const r = await conLimite(dicho, LIMITES.guardar)
      return r === TARDE ? undefined : r
    } catch {
      return undefined
    } finally {
      guardando = undefined
    }
  }

  /**
   * Una vuelta entera: preguntar, guardar y cerrar. `sola`: la versión nueva se pone sin que nadie lo pida ahora, y con
   * algo trabajando no pregunta, espera. Dice en qué quedó si no se cerró.
   */
  async function vuelta(poner: boolean, sola = false): Promise<'trabaja' | 'no' | 'sin-guardar' | undefined> {
    muda = false
    let hay = await trabajos()
    if (ido) return
    if (sola && hay?.length !== 0) return 'trabaja'
    /** Ya se dijo qué se corta, o que no se sabe. */
    let dicho = false
    const decir = async () => {
      if (dicho || hay?.length === 0) return true
      dicho = true
      return (await preguntar(hay ? PREGUNTAS.trabajando(hay, poner) : PREGUNTAS.sinRespuesta(poner))).si
    }
    if (hay?.length === 0 && !poner && !v.sinAviso()) {
      const r = await preguntar(PREGUNTAS.general())
      if (ido) return
      if (!r.si) return 'no'
      if (r.sinAviso) v.callar()
      // Mientras se lo pensaba pudo empezar algo.
      hay = await trabajos()
      if (ido) return
    }
    const sigue = await decir()
    if (ido) return
    if (!sigue) return 'no'
    // Con la página muda ya se dijo que puede perderse lo último.
    if (!muda && v.conPagina()) {
      const faltan = await guardar()
      if (ido) return
      if (!faltan) muda = true
      if (!faltan || faltan.length) {
        const p = PREGUNTAS.sinGuardar(faltan, poner)
        const r = await (faltan ? preguntar(p) : alSistema(p, false))
        if (ido) return
        if (!r.si) return 'sin-guardar'
        // Lo mismo aquí: se pudo tardar en contestar.
        if (!dicho) hay = await trabajos()
        if (ido) return
        const sigue = await decir()
        if (ido) return
        if (!sigue) return 'no'
      }
    }
    ido = true
    if (poner) v.esperar()
    else v.esconder()
    const cerro = v.conServidor() ? await conLimite(v.cerrarServidor(), LIMITES.servidor).catch(() => {}) : undefined
    v.cortar(cerro === TARDE)
    if (poner) v.instalar()
    else v.salir(muda)
  }

  async function hacer(poner: boolean, sola = false) {
    enCurso = true
    try {
      return await vuelta(poner, sola)
    } finally {
      enCurso = false
    }
  }

  /** La versión nueva ya está bajada, y cómo espera. */
  let espera: Espera | undefined
  const anotar = (e: Espera) => v.esperar((espera = e))

  /**
   * Mira si ya se puede poner. Dos vueltas seguidas sin nada: entre un video de un lote y el siguiente hay un hueco.
   */
  async function mirar(quieto: boolean) {
    if (ido || espera === 'ti') return
    let ahora = false
    // Con otra pregunta a la vista, espera su turno.
    if (!enCurso) {
      if (quieto) {
        if ((await hacer(true, true)) === 'sin-guardar') return anotar('ti')
      } else ahora = (await trabajos())?.length === 0
    }
    if (!ido) setTimeout(() => void mirar(ahora), LIMITES.vuelta)
  }

  /** Cierra ya, sin preguntar ni esperar. */
  function forzar() {
    ido = true
    v.cortar(false)
    v.salir(muda)
  }

  return {
    /** Ya se está cerrando: que el servidor se pare no es una caída. */
    cerrando: () => ido,
    /**
     * Alguien pide cerrar (la X, Cmd+Q, el Dock). `true`: que siga, no hay nada que preguntar. Si no, se detiene: Hermit
     * pregunta y, si se decide, se cierra sola.
     */
    pedir(): boolean {
      if (ido || apagando || !v.conServidor()) return true
      // Con la pregunta a la vista, se enseña otra vez: si la página se colgó desde entonces, sale la del sistema.
      if (enCurso) mandar()
      else void hacer(false)
      return false
    },
    /** La página ya enseña esa pregunta: se espera a la persona, sin límite. */
    vista(id: number) {
      if (abierta?.p.id === id) clearTimeout(abierta.reloj)
    },
    /** Lo que se contestó en la página. Lo de una pregunta de antes no cuenta. */
    responder(id: number, r: Respuesta) {
      if (abierta?.p.id === id) abierta.fin(r)
    },
    /** Lo que la página no pudo guardar. */
    guardado(id: number, faltan: string[]) {
      if (guardando?.id === id) guardando.fin(faltan)
    },
    /**
     * El equipo se apaga o se cierra la sesión: no se le hace esperar. La página guarda lo que alcance, y lo que el sistema
     * pida cerrar se cierra. Si ya se estaba preguntando, se deja de preguntar.
     */
    apagar() {
      if (ido) return
      apagando = true
      setTimeout(() => (apagando = false), LIMITES.apagado)
      try {
        if (v.conPagina()) v.guardar(++turno)
      } catch {
        // No había página.
      }
      if (enCurso) forzar()
    },
    forzar,
    /** Acabó de bajar la versión nueva. */
    async lista() {
      const r = enCurso ? 'trabaja' : await hacer(true, true)
      if (ido) return
      if (r === 'sin-guardar') return anotar('ti')
      anotar('acabar')
      setTimeout(() => void mirar(false), LIMITES.vuelta)
    },
    /** «Poner ahora» en el header. Con algo trabajando, lo dice antes. */
    async ponerYa() {
      if (ido || enCurso || !espera) return
      if ((await hacer(true)) === 'sin-guardar') anotar('ti')
    }
  }
}

/** No hay nadie escuchando en ese puerto: el servidor ya no está. */
const ausente = (e: unknown) => (e as { cause?: { code?: string } })?.cause?.code === 'ECONNREFUSED'

/** Lo que trabaja en el servidor de `url` (`GET /api/ocupado`). Si no hay nadie escuchando, no trabaja nada. */
export async function trabajosDe(url: string): Promise<string[]> {
  const pedir = () => fetch(`${url}/api/ocupado`)
  // Una conexión de antes, con un servidor que ya se fue, falla de otra forma: la segunda es nueva y lo dice claro.
  const r = await pedir()
    .catch(pedir)
    .catch((e) => {
      if (ausente(e)) return undefined
      throw e
    })
  if (!r) return []
  const { trabajos } = (await r.json()) as { trabajos?: unknown }
  if (!r.ok || !Array.isArray(trabajos)) throw new Error(`El servidor contestó ${r.status}`)
  return trabajos.map(String)
}

/** El servidor cierra sus agentes y sus registros en orden (`POST /api/cerrar`), y se queda quieto hasta que se le corta. */
export const cerrarServidorDe = (url: string) => fetch(`${url}/api/cerrar`, { method: 'POST' })
