/** Las curvas del aspecto cómic: funciones puras del cuadro. */
export const lim = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mezcla = (a: number, b: number, k: number) => a + (b - a) * k;
export const sale = (x: number, p = 3) => 1 - (1 - lim(x)) ** p;
export const entra = (x: number, p = 3) => lim(x) ** p;
export const suave = (x: number) => { const k = lim(x); return k * k * (3 - 2 * k); };
export const rebota = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
/** Sacudida que se apaga: 1 al golpe, 0 a los `dura` cuadros. */
export const golpe = (f: number, en: number, dura = 12) => (f < en ? 0 : (1 - lim((f - en) / dura)) ** 2);
export const azar = (i: number, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Los personajes se mueven a 15 poses por segundo, como dibujados cuadro a cuadro; la cámara, a 30. */
export const pose = (f: number) => Math.floor(f / 2) / 15;
/** Cómo se llega de un estado a otro; `comic.py` tiene las mismas (`CURVAS`). */
export const CURVAS = { recta: (x: number) => lim(x), suave, entra: (x: number) => entra(x, 2), sale, rebota, corte: (x: number) => (x > 0 ? 1 : 0) };
export type Curva = keyof typeof CURVAS;
