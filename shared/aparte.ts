/**
 * El código que Hermit no escribió y tiene que correr (el motor en vivo de un hilo, la vista en vivo de una skill, el
 * visor 3D) va en su propia dirección, `http://<nombre>.localhost:<puerto>`: para el navegador es otro origen, así que no
 * toca la ventana de Hermit ni su API, y a la vez es un origen de verdad (sus letras, lienzos, sonido y videos van como
 * siempre). El nombre sale de la ruta: el id del hilo, o `visor`. Lo que se le sirve ahí lo decide `server/origen.ts`.
 */
const RUTA = /^\/api\/(?:sessions\/([\w-]+)\/(?:motor|vivo)|modelos3d\/(visor))(?=[/?]|$)/

/** El nombre propio de una ruta de esas (en minúsculas, como lo deja el navegador); nada si la ruta no va aparte. */
export function nombreAparte(ruta: string): string | undefined {
  const m = RUTA.exec(ruta)
  return (m?.[1] ?? m?.[2])?.toLowerCase()
}

/** La dirección propia de una ruta de esas. */
export const direccionAparte = (ruta: string, puerto: string | number) =>
  `http://${nombreAparte(ruta)}.localhost:${puerto}${ruta}`
