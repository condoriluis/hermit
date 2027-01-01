/**
 * El plan de un video del aspecto `gigante`: qué vista se ve en cada cuadro, con qué luz, con qué tiempo y desde qué tan cerca. Lo
 * escribe `components/gigante.py` con los nombres de `components/gigantes.json`. Aquí no hay dibujo ni three: eso es de `base.ts` y de cada
 * gigante.
 */
export type V3 = [number, number, number];
export type Camara = { pos: V3; mira: V3; fov: number; corre: [number, number] };
/** Cuando una vista vuelve, la cámara rodea `eje` (si no, lo que mira): lo que gira la segunda vez y la tercera, en radianes. */
export type Giro = { eje?: V3; da?: [number, number] };
export const GIRO: [number, number] = [0.42, -0.38];
export type Cual = "puente" | "ascensor" | "edificio";
export type Plano = {
  f0: number;
  f1: number;
  forma: string;
  vista: string;
  /** Si lleva algo escrito arriba: en horizontal, lo que se mira se va a la derecha. */
  letrero?: boolean;
  /** 0, despejado de día, a 3, de noche; y de 0, despejado, a 1, tormenta. Sin ellos, los de la vista. */
  hora?: number;
  clima?: number;
  /** Cuánto se cierra el lente: 1, como está; 1.3, más cerca. */
  acerca?: number;
  /** Cuántas veces salió ya esa vista, hasta dos: vuelve desde otro lado. */
  otra?: number;
  /** Lo que mide de verdad lo que se enseña, en metros (`medida` de su hecho). */
  valor?: number;
  /** Lo que cambia con la voz: a los cuántos segundos de la vista se dice la palabra de cada estado. Lo que no se dice, no pasa. */
  estados?: Record<string, number>;
  /** Como una película de entonces. */
  pelicula?: boolean;
};
export type Doc = { cual: Cual; color: string; decimal: string; planos: Plano[]; portada: { vista: string; t: number; valor?: number } };

export const planoEn = (planos: Plano[], f: number): Plano => planos.find((p) => f >= p.f0 && f < p.f1) ?? planos[planos.length - 1];

/** Cada vaivén dura esto, y cabe un número entero de ellos en el video: así el final empata con el principio. */
export const PASO = 45 / 14;
/** Los segundos con que se mueve todo en el cuadro `f` de un video de `dura` cuadros: los suyos, estirados un pelo para que cuadre. */
export function reloj(f: number, fps: number, dura: number): number {
  const s = dura / fps;
  return ((f / fps) * Math.max(1, Math.round(s / PASO)) * PASO) / s;
}

/** La cámara de una vista, compuesta para un cuadro alto, en el que toca: a lo ancho se cierra y le deja sitio a las letras. */
export function encuadra(c: Camara, p: Pick<Plano, "letrero" | "acerca" | "otra">, ancho: number, alto: number, ancha?: Partial<Camara>, gira?: Giro): Camara {
  const q = ancho > alto ? { ...c, fov: c.fov * 0.74, corre: [c.corre[0] + (p.letrero ? 0.2 : 0), c.corre[1]] as [number, number], ...ancha } : c;
  const t = Math.tan((q.fov * Math.PI) / 360) / (p.acerca ?? 1);
  const a = p.otra ? (gira?.da ?? GIRO)[Math.min(p.otra, 2) - 1] : 0;
  const [x, , z] = gira?.eje ?? q.mira;
  const vuelta = (v: V3): V3 => [x + (v[0] - x) * Math.cos(a) + (v[2] - z) * Math.sin(a), v[1], z - (v[0] - x) * Math.sin(a) + (v[2] - z) * Math.cos(a)];
  return { ...q, pos: vuelta(q.pos), mira: vuelta(q.mira), fov: (Math.atan(t) * 360) / Math.PI };
}
