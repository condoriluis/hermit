/**
 * Lo que se mueve un gigante junto a su regla, en metros y según el segundo de la vista: llega a `valor`, que es la medida de su
 * hecho, y nunca pasa de ahí. Sin three ni nada del mundo: se comprueba solo (`server/por-dentro-gigante.test.ts`).
 */
const suave = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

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

/** Cada cuánto lleva número una regla de `valor` metros, y cómo se dice: en metros o, si mide menos de uno, en centímetros. */
export function marcas(valor: number, decimal = ","): { cada: number; dice: string[] } {
  const cada = [0.005, 0.01, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((c) => valor / c <= 4.3) ?? 20;
  const n = Math.floor(valor / cada + 1e-6);
  return { cada, dice: [...Array(n + 1).keys()].map((i) => (valor < 1 ? String(Math.round(i * cada * 1000) / 10).replace(".", decimal) : String(Math.round(i * cada * 10) / 10).replace(".", decimal))) };
}
/** Una regla de `valor` metros y `alto` de alto: cada número, en su raya; la letra, `k` veces la suya, de la que `ancho` dice lo que
 *  ocupa un texto; y lo que la tabla sobra por cada punta para que quepan el primero y el último. */
export function tabla(valor: number, alto: number, ancho: (x: string) => number, decimal?: string) {
  const { cada, dice } = marcas(valor, decimal);
  // entre una cifra y otra queda aire
  const k = Math.min(alto * 0.62, (cada * 0.54) / Math.max(...dice.map(ancho)));
  const numeros = dice.map((d, i) => ({ dice: d, x: i * cada }));
  const sobra = Math.max(...numeros.map(({ dice: d, x }) => Math.max(-x, x - valor) + (ancho(d) * k) / 2), 0) + 0.025 * valor;
  return { cada, numeros, k, sobra };
}

/** Los dientes de la junta a los `t` segundos: lo que les falta para tocarse y cuánto frío hace. Empiezan abiertos; cada estado
 *  entra en el segundo en que la voz lo dice, en el orden en que lo dice. */
export function peines(t: number, estados: Record<string, number>): { abre: number; frio: number } {
  const va = { abre: 0.4, frio: 0 };
  for (const [cual, dicho] of Object.entries(estados).sort((a, b) => a[1] - b[1])) {
    const hiela = cual === "frio";
    va.frio = lerp(va.frio, hiela ? 1 : 0, suave(dicho - 0.05, dicho + 0.3, t));
    va.abre = lerp(va.abre, hiela ? 0.4 : 0.045, suave(dicho, dicho + 0.85, t));
  }
  return va;
}
