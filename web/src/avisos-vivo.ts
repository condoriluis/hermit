import type { AudioMotor, Elemento, EscenaMotor, PiezaMotor } from './Monitor'

/** Lo que dice la vista en vivo (`server/motor-pagina.jsx`, o la página en vivo de una skill). */
export type AvisoVivo =
  | { vivo: 'escenas'; escenas: EscenaMotor[]; audios: AudioMotor[] }
  | { vivo: 'piezas'; piezas: PiezaMotor[] }
  | { vivo: 'error'; mensaje: string }
  | { vivo: 'listo'; duracion: number; fps?: number; ancho: number; alto: number }
  | { vivo: 'tiempo'; t: number; playing: boolean }
  | { vivo: 'elegido'; elemento: Elemento | null }
  | { vivo: 'tecla'; code: string; shift: boolean }

type Datos = Record<string, unknown>
const esNumero = (v: unknown): v is number => typeof v === 'number' && !Number.isNaN(v)
const texto = (v: unknown) => (typeof v === 'string' ? v : '')
const textos = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
/** Los datos de una lista que traen su tramo (`desde` y `hasta`). */
const tramos = (v: unknown) =>
  (Array.isArray(v) ? (v as (Datos | null)[]) : []).flatMap((x) =>
    x && esNumero(x.desde) && esNumero(x.hasta) ? [{ ...x, desde: x.desde, hasta: x.hasta } as Datos & Tramo] : []
  )
type Tramo = { desde: number; hasta: number }
/** Las teclas que la vista le pasa al monitor (`TECLAS` de `server/motor-pagina.jsx`). */
const TECLAS = ['Space', 'ArrowLeft', 'ArrowRight', 'Escape']

function elementoDe(v: Datos): Elemento | undefined {
  const caja = v.caja as Datos | undefined
  if (!caja || !esNumero(caja.x) || !esNumero(caja.y) || !esNumero(caja.w) || !esNumero(caja.h) || !esNumero(v.t))
    return
  return {
    tipo: texto(v.tipo),
    texto: texto(v.texto),
    componentes: textos(v.componentes),
    caja: { x: caja.x, y: caja.y, w: caja.w, h: caja.h },
    t: v.t,
    clave: texto(v.clave) || undefined
  }
}

/**
 * Un mensaje de la vista en vivo, con la forma que espera el monitor; nada si no es de los suyos. La página la hizo un
 * agente: lo que diga es un dato que se comprueba, no algo en lo que confiar.
 */
export function avisoVivo(datos: unknown): AvisoVivo | undefined {
  if (!datos || typeof datos !== 'object') return
  const d = datos as Datos
  switch (d.vivo) {
    case 'escenas':
      return {
        vivo: 'escenas',
        escenas: tramos(d.escenas).map(({ desde, hasta, nombre, escena }) => ({
          nombre: texto(nombre),
          desde,
          hasta,
          escena: texto(escena) || undefined
        })),
        audios: tramos(d.audios).flatMap(({ desde, hasta, src, recorte }) =>
          typeof src === 'string' ? [{ src, desde, hasta, recorte: esNumero(recorte) ? recorte : 0 }] : []
        )
      }
    case 'piezas':
      return {
        vivo: 'piezas',
        piezas: tramos(d.piezas).map((x) => ({
          clave: texto(x.clave),
          componentes: textos(x.componentes),
          tipo: texto(x.tipo),
          texto: texto(x.texto),
          desde: x.desde,
          hasta: x.hasta
        }))
      }
    case 'error':
      return { vivo: 'error', mensaje: texto(d.mensaje).slice(0, 400) }
    case 'listo':
      return {
        vivo: 'listo',
        duracion: esNumero(d.duracion) ? d.duracion : 0,
        fps: esNumero(d.fps) ? d.fps : undefined,
        ancho: esNumero(d.ancho) ? d.ancho : 0,
        alto: esNumero(d.alto) ? d.alto : 0
      }
    case 'tiempo':
      return esNumero(d.t) ? { vivo: 'tiempo', t: d.t, playing: !!d.playing } : undefined
    case 'elegido': {
      if (!d.elemento) return { vivo: 'elegido', elemento: null }
      const elemento = elementoDe(d.elemento as Datos)
      return elemento && { vivo: 'elegido', elemento }
    }
    case 'tecla':
      return TECLAS.includes(d.code as string) ? { vivo: 'tecla', code: d.code as string, shift: !!d.shift } : undefined
  }
}
