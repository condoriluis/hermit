/**
 * Los dibujos que el usuario puso desde el Editor en lugar de los del estilo (`material` de `public/edicion.json`, por su
 * hueco). Un dibujo es el mismo en todos los planos donde sale: se cambia una vez y cambia en todos.
 */
import { cambiosDe } from "./material";

/** `lleno`: el dibujo llena el cuadro (un fondo), así que el del usuario lo cubre; uno recortado cabe entero en su sitio. */
export type Suyo = { src: string; x: number; y: number; zoom: number; lleno: boolean };

/** El archivo del usuario de cada dibujo cambiado, por su nombre en `public/dibujos/`. */
export function suyosDe(huecos: unknown, ed: unknown): Map<string, Suyo> {
  const hs = (huecos ?? {}) as Record<string, { dibujo?: unknown; lleno?: unknown }>;
  return new Map(
    Object.entries(cambiosDe(huecos, ed)).flatMap(([id, c]): [string, Suyo][] =>
      c.tipo === "foto" && typeof hs[id].dibujo === "string" ? [[hs[id].dibujo, { src: c.src, x: c.x, y: c.y, zoom: c.zoom, lleno: hs[id].lleno === true }]] : [],
    ),
  );
}

type Lamina = { tex: string; huesos?: unknown };
type Hoja = { vinetas: { escena: { capas: Lamina[] } }[] };

/** El cuadro sin lo que era del dibujo de antes: sus piezas recortadas (su hélice, su piloto) y sus articulaciones. */
export function conSuyos<P extends Hoja>(p: P, suyos: Map<string, Suyo>): P {
  if (!suyos.size) return p;
  const capas = (cs: Lamina[]) => cs.filter((c) => !(c.tex.includes("--") && suyos.has(c.tex.split("--")[0]))).map((c) => (suyos.has(c.tex) ? { ...c, huesos: undefined } : c));
  return { ...p, vinetas: p.vinetas.map((v) => ({ ...v, escena: { ...v.escena, capas: capas(v.escena.capas) } })) };
}

/** Dónde va la imagen del usuario (`w`×`h`) en el sitio del dibujo (`W`×`H`): [x, y, ancho, alto]. */
export function sitio(s: Suyo, w: number, h: number, W: number, H: number): [number, number, number, number] {
  const k = (s.lleno ? Math.max(W / w, H / h) : Math.min(W / w, H / h)) * s.zoom;
  return [(W - w * k) * s.x, (H - h * k) * s.y, w * k, h * k];
}
