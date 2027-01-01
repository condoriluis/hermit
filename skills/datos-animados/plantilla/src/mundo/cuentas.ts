/** Las cuentas sueltas del mundo: pasar de un valor a otro y azar que se repite. Sin three: también las usan las pruebas. */
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lim = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const suave = (a: number, b: number, x: number) => {
  const t = lim((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const sale = (t: number) => 1 - (1 - lim(t)) ** 3;
/** De 0 a 1, pasándose un poco al final. */
export const rebota = (t: number) => {
  const x = lim(t);
  return x <= 0 ? 0 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
};
export const azar = (n: number, s = 0) => {
  const v = Math.sin(n * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
export function ruido(x: number, y: number) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const f = (t: number) => t * t * (3 - 2 * t);
  const [a, b] = [f(x - i), f(y - j)];
  return lerp(lerp(azar(i, j), azar(i + 1, j), a), lerp(azar(i, j + 1), azar(i + 1, j + 1), a), b);
}
/** Ruido de varios tamaños sumados, de 0 a 1. */
export const fbm = (x: number, y: number, o = 4) => {
  let [s, k, a] = [0, 0.5, 0];
  for (let i = 0; i < o; i++) {
    s += k * ruido(x, y);
    a += k;
    k /= 2;
    x = x * 2.03 + 17;
    y = y * 2.03 + 9;
  }
  return s / a;
};
