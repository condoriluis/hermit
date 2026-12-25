import type { BrowserContext } from 'playwright-core'
import type { Dicho } from '../../shared/errores.ts'
import type { IdiomaPieza } from '../../shared/idioma.ts'
import type { RedId } from '../../shared/types.ts'

/** El navegador de las redes, que se abre al pedirlo: las que van por su API no lo piden, y no se abre una ventana de más. */
export type Navegador = () => Promise<BrowserContext>

/** Con quién está abierta la sesión (`null` si no hay) y, si va por un token que caduca, cuándo y si falló al renovarlo. */
export interface Sesion {
  cuenta: string | null
  /** La foto de perfil de la cuenta, si la red la da al mirar la sesión. */
  foto?: string
  caduca?: number
  renovacion?: string
  /** Las páginas de la cuenta (Facebook): sus destinos, con su nombre. */
  paginas?: { id: string; nombre: string }[]
}

/**
 * Lo que sabe hacer cada red. Para sumar YouTube: otro archivo como `tiktok.ts` (por su página) o `instagram.ts` (por la
 * nube de Hermit), y añadirlo a `REDES`.
 */
export interface ModuloRed {
  id: RedId
  nombre: string
  /** La página donde se inicia sesión, en el navegador de las redes. Sin ella, la red va por su API y se conecta con `token`. */
  login?: string
  /** La página de la red para gestionar a mano lo programado (TikTok Studio), con el nombre del botón. Sin ella, la red no lo ofrece. `externo`: se abre en el navegador del sistema, no en el de Hermit. */
  abrir?: { url: string; nombre: string; externo?: boolean }
  /** Hasta cuántos días antes deja programar la red. Lo que cae más lejos espera en la cola, sin error, hasta que entre. */
  horizonteDias?: number
  /**
   * El video se queda fuera de esta computadora desde el primer intento (Instagram, en la nube de Hermit): reintentarlo o
   * quitarlo no necesita el archivo, y lo que falla se sigue viendo aunque ya lo hayas borrado del disco.
   */
  enLaNube?: boolean
  /** Prueba el token de su API, lo guarda (`null` lo quita) y devuelve con quién quedó la sesión. */
  token?(token: string | null): Promise<string | null>
  /**
   * La sesión de la cuenta. `alFoto`, si la red la manda, se llama cuando llega la foto de perfil en segundo plano
   * (puede ser después de responder): la cuenta la guarda y avisa a la interfaz sin esperar otra consulta.
   */
  cuenta(nav: Navegador, alFoto?: (foto: string) => void): Promise<Sesion>
  /**
   * Sube el video y lo deja programado para `cuando` (`'2026-10-12 16:00'`): de ahí sale solo, con Hermit cerrado. Lanza un
   * error si algo no quedó (`SinSesion` si la red cerró la sesión). `ref` es el nombre de esta publicación, que Hermit
   * guarda antes de subir: si la subida se corta o se pierde la respuesta, el reintento lleva la misma, y la red que la
   * usa (Instagram, en la nube) ve que ya lo tenía en vez de programarlo dos veces. `reintento`: ya hubo un intento con
   * esa `ref`, y pudo llegar a la red aunque Hermit no se enterara. `huella`, la del video que se puso en la cola: en una
   * red `enLaNube`, Hermit no mira el archivo antes de un reintento, y si hay que subirlo otra vez tiene que ser ese. Un
   * error con `captura` (un PNG) guarda lo que se veía en la página al fallar. Si en un reintento ve que ya estaba (en
   * TikTok, con otra hora), devuelve la hora con la que quedó.
   */
  programar(
    nav: Navegador,
    p: {
      ruta: string
      huella: string
      texto: string
      tags: string[]
      cuando: string
      ref: string
      reintento: boolean
      cuenta?: string
      /** El de la pieza, para la red que lo pide (YouTube). Sin él, español. */
      idioma?: IdiomaPieza
    }
  ): Promise<void | { cuando: string }>
  /** Quita de la red lo que se dejó con esa `ref`. Si falla, Hermit no la olvida: se puede volver a intentar. */
  quitar?(ref: string): Promise<void>
  /**
   * Lo ya programado cambia de hora volviéndolo a programar con su `ref` (`reintento`), sin subir el video otra vez: «Pasar
   * al ritmo nuevo» lo devuelve a la cola con la hora nueva. Sin esto (TikTok), lo que ya está en la red se queda a su hora.
   */
  mueve?: boolean
  /**
   * La red ya tiene el video de esta `ref` (subido): reintentarlo o cambiarle la hora no necesita el archivo, que pudo
   * irse a la Papelera. Antes de subirlo sí hace falta (YouTube: una vez arriba, el archivo ya no estorba).
   */
  tiene?(ref: string): boolean
  /**
   * Lo que pasó después de programarlo, por `ref`: si ya salió o si falló (con su error). La red lo publica sin Hermit, y
   * Hermit se entera al mirar.
   */
  estados?(): Promise<Record<string, { estado: 'publicado' } | ({ estado: 'error'; error: string } & Dicho)>>
}
