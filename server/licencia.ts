/**
 * La clave de la app que se vende (`VENTA`): la de una cuenta gratis, con la que se entra a la comunidad, o la de un
 * apoyo, que quita el recordatorio (`web/src/Licencia.tsx`). Hermit abre sin ella. El apoyo se paga en la página de Hermit,
 * que da la clave; la cuenta se crea aquí (`/api/licencia/unirse`). El cobro es el Worker de Hermit
 * (`hermit-licencias`), con PayPal y QR: aquí solo se le pregunta. Su respuesta llega firmada y se guarda en `data/licencia.json`. Sin
 * internet, vale hasta su `hasta` (una semana como mucho), y editar el archivo no la alarga. Se vuelve a preguntar al
 * abrir y cada 6 horas.
 */
import { execFile } from 'node:child_process'
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { type Dicho, ErrorConClave, errorDe } from '../shared/errores.ts'
import { idioma } from '../shared/idioma.ts'
import type { Licencia } from '../shared/types.ts'
import { cuerpo, ErrorHttp, json as enviar } from './http.ts'
import { guardar } from './disco.ts'
import { preguntarAlRegistro } from './registro.ts'
import { dicho, enIdioma } from './textos/index.ts'

/** El servicio de cobro y licencias de Hermit. */
export const COBRO = process.env.HERMIT_COBRO ?? 'https://hermit-licencias.myhermit.workers.dev'
/** La llave con la que se comprueba lo que firma el cobro (la privada es su secreto `FIRMA`). */
const PUBLICA = createPublicKey({
  key: Buffer.from('MCowBQYDK2VwAyEAnhJOy/LfHgI2Czf7c7eIwSW+OsfH/0vhKJ4U7pfCwZc=', 'base64'),
  format: 'der',
  type: 'spki'
})
const CADA = 6 * 3600_000

/** `data/licencia.json`. `datos` es lo que firmó el cobro, en texto, tal cual. */
interface Archivo {
  clave?: string
  email?: string
  datos?: string
  firma?: string
  /** Solo si Windows no dio el id de esta computadora. */
  equipo?: string
}

/** Lo firmado (`firmada` en licencias/src/licencias.ts). */
interface Firmado extends Omit<Licencia, 'error'> {
  clave: string
  equipo: string
  hasta: string
}

const correr = promisify(execFile)

/** Los cuerpos de `web/src/Licencia.tsx`: la clave que se escribe y el correo de la cuenta gratis. */
const PedidoClave = z.object({ clave: z.string() })
const PedidoUnirse = z.object({ email: z.string() })

/** Lo que no pudo ser, con su estado. La `clave` del cobro es suya (`licencias.<x>`): aquí se pasa tal cual. */
class Rechazo extends ErrorConClave {
  status: number
  constructor(status: number, { texto, ...suyo }: Dicho & { texto: string }) {
    super(texto, suyo)
    this.status = status
  }
}

const sinConexion = () => errorDe(new Rechazo(502, dicho('opciones', 'sinConexion')))

export function licencia(app: string) {
  const archivo = join(app, 'data', 'licencia.json')
  let a: Archivo = leer()
  // De Windows cada vez: copiada a otra computadora, la licencia no vale ahí hasta volver a preguntar, y cuenta como otra.
  // Sin detener el arranque, que preguntarle costaba 300 ms: lo que necesita saberlo espera a `listo`.
  let equipo = ''
  const listo = equipoDeEstaComputadora().then((id) => {
    equipo = id ?? a.equipo ?? nuevoEquipo()
  })
  /** Por qué no se pudo revisar la última vez, o por qué dijo que no el cobro. */
  let error: (Dicho & { error: string }) | undefined

  void revisar()
  setInterval(() => void revisar(), CADA).unref()

  function leer(): Archivo {
    try {
      return JSON.parse(readFileSync(archivo, 'utf8'))
    } catch {
      return {}
    }
  }

  function escribir() {
    mkdirSync(dirname(archivo), { recursive: true })
    guardar(archivo, `${JSON.stringify(a, null, 2)}\n`)
  }

  function nuevoEquipo(): string {
    const nuevo = randomUUID()
    a.equipo = nuevo
    escribir()
    return nuevo
  }

  /** Lo firmado, si la firma es buena y es de esta clave y esta computadora. */
  function firmado(): Firmado | undefined {
    if (!a.datos || !a.firma) return
    try {
      if (!verify(null, Buffer.from(a.datos), PUBLICA, Buffer.from(a.firma, 'base64'))) return
      const d = JSON.parse(a.datos) as Firmado
      return d.clave === a.clave && d.equipo === equipo ? d : undefined
    } catch {
      return
    }
  }

  function activa(): boolean {
    const d = firmado()
    return !!d?.activa && Date.now() < Date.parse(d.hasta)
  }

  function estado(): Licencia {
    const d = firmado()
    return {
      activa: activa(),
      clave: a.clave,
      email: d?.email ?? a.email,
      plan: d?.plan,
      monto: d?.monto,
      estado: d?.estado,
      pagadaHasta: d?.pagadaHasta,
      folio: d?.folio,
      fundador: d?.fundador,
      // Sin su clave al lado: aquí `clave` es la de la persona.
      error: error && enIdioma(error.error, error)
    }
  }

  async function cobro<T>(ruta: string, cuerpo: object): Promise<T> {
    const r = await fetch(`${COBRO}${ruta}`, {
      method: 'POST',
      // El cobro contesta en este idioma; uno de antes no lo conoce y contesta en español.
      headers: { 'content-type': 'application/json', 'x-hermit-idioma': idioma() === 'en' ? 'en' : 'es-419' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(20_000)
    })
    const j = (await r.json().catch(() => ({}))) as T & Dicho & { error?: string }
    if (!r.ok)
      throw new Rechazo(
        r.status,
        typeof j.error === 'string'
          ? { texto: j.error, clave: j.clave, datos: j.datos }
          : dicho('opciones', 'cobroRespondio', r.status)
      )
    return j
  }

  /** Pregunta al cobro si la clave sigue activa y guarda lo que firme. Sin conexión, vale lo guardado. */
  async function revisar(): Promise<Licencia> {
    await listo
    if (!a.clave) return estado()
    try {
      const { datos, firma } = await cobro<{ datos: string; firma: string }>('/licencia', { clave: a.clave, equipo })
      a = { ...a, datos, firma }
      error = undefined
    } catch (e) {
      // Una clave que no existe se olvida; una que usan otras computadoras deja de valer aquí.
      if (e instanceof Rechazo && e.status === 404) a = { email: a.email, equipo: a.equipo }
      if (e instanceof Rechazo && e.status === 409) a = { ...a, datos: undefined, firma: undefined }
      error = e instanceof Rechazo ? errorDe(e) : activa() ? undefined : sinConexion()
    }
    escribir()
    return estado()
  }

  /** `/api/licencia*`. */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const ruta = url.pathname
    const metodo = req.method ?? 'GET'
    if (ruta.startsWith('/api/licencia')) await listo
    try {
      // `?fresco`: la suscripción en Opciones, recién leída.
      if (ruta === '/api/licencia' && metodo === 'GET')
        return enviar(res, 200, url.searchParams.has('fresco') ? await revisar() : estado())
      // La clave que dio la página al pagar, una de otra computadora o la de antes de reinstalar.
      if (ruta === '/api/licencia/clave' && metodo === 'POST') {
        const clave = (await cuerpo(req, PedidoClave)).clave.replace(/\s+/g, '').toUpperCase()
        const { datos, firma } = await cobro<{ datos: string; firma: string }>('/licencia', { clave, equipo })
        a = { clave, datos, firma, equipo: a.equipo }
        error = undefined
        escribir()
        return enviar(res, 200, estado())
      }
      // La cuenta gratis, con su correo: el cobro le manda su clave, que se escribe luego en `/api/licencia/clave`
      // (`enviada`). Solo la da aquí si esta computadora ya tenía una.
      if (ruta === '/api/licencia/unirse' && metodo === 'POST') {
        const { email } = await cuerpo(req, PedidoUnirse)
        const { clave } = await cobro<{ clave?: string }>('/suscribir', {
          email,
          plan: 'gratis',
          equipo,
          acepto: true,
          porCorreo: true
        })
        if (!clave) return enviar(res, 200, { ...estado(), enviada: true })
        const { datos, firma } = await cobro<{ datos: string; firma: string }>('/licencia', { clave, equipo })
        a = { clave, datos, firma, equipo: a.equipo }
        error = undefined
        escribir()
        return enviar(res, 200, estado())
      }
      if (ruta === '/api/licencia/cancelar' && metodo === 'POST') {
        if (!a.clave) throw new Rechazo(400, dicho('opciones', 'sinSuscripcion'))
        const { datos, firma } = await cobro<{ datos: string; firma: string }>('/cancelar', { clave: a.clave, equipo })
        a = { ...a, datos, firma }
        error = undefined
        escribir()
        return enviar(res, 200, estado())
      }
      // Para la ventana de Electron, al buscar la versión nueva de cada sistema (licencias/).
      if (ruta === '/api/licencia/credencial' && metodo === 'GET') return enviar(res, 200, (await credencial()) ?? {})
      // Con un año pagado de una vez: el pago del siguiente.
      if (ruta === '/api/licencia/pago' && metodo === 'POST') {
        if (!a.clave) throw new Rechazo(400, dicho('opciones', 'sinSuscripcion'))
        return enviar(res, 200, await cobro<{ enlace: string }>('/pago', { clave: a.clave, equipo }))
      }
    } catch (e) {
      // Un cuerpo mal escrito o demasiado grande lo contesta `server/index.ts` con su 400 o 413.
      if (e instanceof ErrorHttp) throw e
      const rechazo = e instanceof Rechazo
      return enviar(res, rechazo && e.status < 500 ? e.status : 502, rechazo ? errorDe(e) : sinConexion())
    }
    return false
  }

  /** Con qué entra a la comunidad (`server/comunidad.ts`): la clave y esta computadora, mientras esté activa. */
  const credencial = async () => {
    await listo
    return activa() && a.clave ? { clave: a.clave, equipo } : undefined
  }

  return { api, credencial }
}

/**
 * El id del sistema de esta computadora, resumido: no cambia al reinstalar Hermit. En Windows, MachineGuid; en Mac, el
 * IOPlatformUUID; en Linux, /etc/machine-id.
 */
export async function equipoDeEstaComputadora(): Promise<string | undefined> {
  try {
    const id =
      process.platform === 'win32'
        ? /MachineGuid\s+REG_SZ\s+(\S+)/.exec(
            await preguntarAlRegistro(['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'])
          )?.[1]
        : process.platform === 'darwin'
          ? /"IOPlatformUUID" = "([^"]+)"/.exec(
              (await correr('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8', timeout: 5000 }))
                .stdout
            )?.[1]
          : (await readFile('/etc/machine-id', 'utf8')).trim()
    return id ? createHash('sha256').update(`hermit:${id}`).digest('hex').slice(0, 32) : undefined
  } catch {
    return
  }
}
