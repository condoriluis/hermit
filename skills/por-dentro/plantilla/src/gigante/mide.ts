/**
 * Lo que se mueve un gigante junto a su regla, en metros y según el segundo de la vista: llega a `valor`, que es la medida de su
 * hecho, y nunca pasa de ahí. Sin three ni nada del mundo: se comprueba solo (`server/por-dentro-gigante.test.ts`).
 */
const suave = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Lo que se va de lado el centro de un puente. */
export const ladea = (t: number, valor: number) => valor * suave(0.3, 1.5, t);

/** Lo que se corre un edificio en su junta: llega y vuelve un poco. */
export const corre = (t: number, valor: number) => valor * (suave(0.45, 1.35, t) - 0.12 * Math.sin(Math.min(1, Math.max(0, (t - 1.35) / 0.7)) * Math.PI));

/** Lo que lleva caído la cabina `d` segundos después de quedarse sin sogas: cae libre, el freno muerde y para justo en `valor`. */
export function cae(d: number, valor: number): { y: number; frena: number; quieta: boolean } {
  if (d <= 0) return { y: 0, frena: 0, quieta: false };
  const libre = valor * 0.55;
  const t1 = Math.sqrt((2 * libre) / 9.8);
  const v = 9.8 * t1;
  const t2 = (2 * (valor - libre)) / v;
  if (d < t1) return { y: 4.9 * d * d, frena: 0, quieta: false };
  const q = Math.min(1, (d - t1) / t2);
  return { y: libre + v * t2 * (q - (q * q) / 2), frena: q, quieta: q >= 1 };
}
