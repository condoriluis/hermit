// Tipos de clave.mjs (JS para que lo use render.mjs en Node sin TypeScript; los tests lo importan desde server/).

/** La clave de la capa para estas `props`, con el proyecto de overlays de `raiz` (por defecto, el de clave.mjs). */
export function claveOverlays(props: unknown, raiz?: string): string
/** Dónde se guarda la clave del video `salida`. */
export function rutaClave(salida: string): string
/** Si `salida` es el video de estas props: existe y su clave es la de ahora. */
export function vigente(props: unknown, salida: string, raiz?: string): boolean
