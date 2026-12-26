import type { AgentEvent, Entrega, FileDraft, Produce } from '../shared/types.ts'

/** Una sesión viva con el agente: Claude o Codex, con los mismos eventos para la interfaz. */
export interface AgentRun {
  /**
   * Manda un mensaje del usuario, con sus imágenes (rutas), que `text` ya nombra (`conRutas`). Abre un turno. `visto`: solo
   * lo que escribió el usuario, para el agente que enseña los mensajes por su lado (Muse).
   */
  send(text: string, skill?: SkillRef, images?: string[], visto?: string): void
  /** Le pasa un mensaje al agente con su turno en curso, sin abrir otro. Cuándo lo lee depende de cada uno: `entrega`. */
  steer(text: string, images?: string[], visto?: string): void
  /** Compacta el historial del proveedor, sin mandar un mensaje al modelo. */
  compact?(): void
  /** Corta el turno en curso. */
  interrupt(): Promise<void>
  /** Cierra el proceso del agente. */
  close(): void
  /** Cuándo leerá lo que se le mande ahora con `steer`. Sin él, el chat no dice nada. */
  readonly entrega?: Entrega
}

/** Lo que abre cada adaptador: tiene que decir cuándo lee el agente un mensaje que llega a mitad del turno. */
export type Adaptador = AgentRun & { readonly entrega: Entrega }

/** La skill que invoca el mensaje (`/<name>`), por el nombre de su carpeta en `SKILLS` (`skills.ts`). */
export interface SkillRef {
  name: string
  path?: string
}

export interface AgentOptions {
  cwd: string
  model: string
  effort?: string
  /** Para retomar una sesión que ya existía. */
  resume?: string
  /** Un video de un lote: nadie lo mira mientras trabaja (su navegador va sin ventana y con un perfil limpio). */
  lote?: boolean
  /** El hilo: su agente usa la página del hilo en el navegador integrado. */
  hilo?: string
  /**
   * Lo que hace el hilo, para sus instrucciones (`conEstudio`): `true`, un video, con su estudio; o la clase de pieza que no
   * es un video.
   */
  estudio?: boolean | Exclude<Produce, 'video'>
  /** Codex: si trabaja con la llave de API o con la cuenta de ChatGPT. Sin él, lo que esté elegido en Opciones. */
  conLlave?: boolean
  /** Claude: las herramientas y los MCP que no se le ofrecen (`Card.sinHerramientas`). */
  sinHerramientas?: string[]
  onEvent(event: AgentEvent): void
  onProviderSession(id: string): void
  /** Lo que lleva escrito un `Write` antes de terminar. Opcional: no todo proveedor lo da. */
  onDraft?(draft: FileDraft): void
  /**
   * El proceso del agente ya no está: lo que se le mande se perdería, el siguiente mensaje abre otro. Con `caida`, se cayó
   * (no lo cerró Hermit), y `turno` dice si cortó un turno a la mitad.
   */
  onExit?(caida?: { error: string; turno: boolean }): void
}

/**
 * Un agente que no puede arrancar (falta la cuenta o la llave): cada mensaje acaba su turno con `error`, sin mandar nada,
 * y el siguiente vuelve a intentarlo con un agente nuevo.
 */
export function sinArrancar(opts: AgentOptions, error: string): Adaptador {
  return {
    entrega: 'enviado',
    send() {
      opts.onEvent({ t: 'turn_end', at: Date.now(), ok: false, error })
      opts.onExit?.()
    },
    steer() {},
    compact() {
      this.send('')
    },
    async interrupt() {},
    close() {}
  }
}

/** Las imágenes que se pueden adjuntar, por extensión. */
export const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
}

/**
 * El nombre con que se guarda un adjunto: sin acentos, espacios, comillas ni paréntesis («WhatsApp Image 10.46 PM (1).jpeg»
 * pasa a `WhatsApp-Image-10.46-PM-1.jpeg`). Así el agente lo usa en la shell, en Python o en Remotion sin pelearse con
 * las comillas.
 */
export function nombreAdjunto(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/-+(?=\.|$)|^[-.]+/g, '')
  return limpio || 'archivo'
}

/**
 * El texto que le llega al agente, con la ruta de cada imagen al final. La imagen va aparte y el modelo la ve, pero sin
 * su ruta no puede copiarla al proyecto: se ponía a buscarla y a corregir rutas.
 */
export function conRutas(text: string, images: string[]): string {
  return images.length ? `${text}\n\n${images.map((p) => `Imagen adjunta: ${p}`).join('\n')}` : text
}

/** Una cola que se lee con `for await`: los mensajes del usuario entran aquí y el agente los va tomando. */
export class Inbox<T> implements AsyncIterable<T> {
  private items: T[] = []
  private waiting: ((r: IteratorResult<T>) => void) | null = null
  private ended = false

  push(item: T) {
    if (this.waiting) {
      this.waiting({ value: item, done: false })
      this.waiting = null
    } else this.items.push(item)
  }

  end() {
    this.ended = true
    this.waiting?.({ value: undefined, done: true })
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        const item = this.items.shift()
        if (item !== undefined) return Promise.resolve({ value: item, done: false })
        if (this.ended) return Promise.resolve({ value: undefined, done: true })
        return new Promise((resolve) => (this.waiting = resolve))
      }
    }
  }
}

export function stringify(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map((part) =>
        part && typeof part === 'object' && 'text' in part
          ? String(part.text)
          : part?.type === 'image'
            ? '[imagen]'
            : JSON.stringify(part)
      )
      .join('\n')
  }
  return JSON.stringify(value, null, 2)
}
