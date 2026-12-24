/**
 * El código que Hermit no escribió y tiene que correr (el motor en vivo de un hilo, la vista en vivo de una skill, el
 * visor 3D) va en su propia dirección, `http://<nombre>.localhost:<puerto>`: para el navegador es otro origen, así que no
 * toca la ventana de Hermit ni su API, y a la vez es un origen de verdad (sus letras, lienzos, sonido y videos van como
 * siempre). El nombre sale de la ruta: el id del hilo, o `visor`. Lo que se le sirve ahí lo decide `server/origen.ts`.
 */
const RUTA = /^\/api\/(?:sessions\/([\w-]+)\/(?:motor|vivo)|modelos3d\/(visor))(?=[/?]|$)/

/**
 * Un id como nombre de una dirección. Los de Hermit (minúsculas y cifras) van tal cual. Uno de otra forma (mayúsculas, `_`,
 * `-`, muy largo, o `visor`, que ya es el del 3D) va en hexadecimal tras `h-`, en trozos de lo que cabe en una etiqueta:
 * así dos hilos nunca comparten dirección, aunque el navegador la pase a minúsculas.
 */
function etiqueta(id: string): string {
  if (/^[a-z0-9]{1,63}$/.test(id) && id !== 'visor') return id
  const hex = [...id].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  return `h-${(hex.match(/.{1,60}/g) ?? []).join('.')}`
}

/** El nombre propio de una ruta de esas; nada si la ruta no va aparte. */
export function nombreAparte(ruta: string): string | undefined {
  const m = RUTA.exec(ruta)
  return m?.[1] ? etiqueta(m[1]) : m?.[2]
}

/** La dirección propia de una ruta de esas. */
export const direccionAparte = (ruta: string, puerto: string | number) =>
  `http://${nombreAparte(ruta)}.localhost:${puerto}${ruta}`
