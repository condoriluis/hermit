// Las fronteras de antes que los datos dan a rectas, como cortadas con tijera: de lejos nadie sabe por dónde iban, y un corte
// recto dice una precisión que no hay. Aquí se redondean y se acercan a la divisoria que tengan al lado, la línea entre la
// ladera con luz y la que está en sombra. Solo los tramos largos y rectos, tierra adentro: lo que los datos dibujan con
// detalle (un río, una costa) no se toca. Siguen siendo aproximadas, y la pantalla lo dice.
import type { Relieve } from "./suelo";

type Linea = number[];
const PASO = 0.2; // grados entre dos puntos del tramo
const LARGO = 0.42; // desde qué largo un tramo es un corte
const LEJOS = 0.85; // hasta dónde se aparta

/** `tierra`: los anillos de la tierra, en el plano. Devuelve cómo pasar un anillo de una forma por el relieve. */
export function porElRelieve(tierra: Linea[], r: Relieve): (anillo: Linea) => Linea {
  const Q = 4;
  const c = document.createElement("canvas");
  c.width = c.height = 360 * Q;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.beginPath();
  for (const t of tierra)
    for (const g of [-360, 0, 360]) {
      for (let i = 0; i < t.length; i += 2) x[i ? "lineTo" : "moveTo"]((t[i] + g + 180) * Q, (180 - t[i + 1]) * Q);
      x.closePath();
    }
  x.fill();
  const mascara = x.getImageData(0, 0, c.width, c.height).data;
  const enTierra = (px: number, py: number) => {
    const [i, j] = [Math.floor((((px + 180) % 360) + 360) % 360 * Q), Math.floor((180 - py) * Q)];
    return j >= 0 && j < c.height && mascara[(j * c.width + i) * 4 + 3] > 127;
  };
  const adentro = (px: number, py: number) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => enTierra(px + Math.cos((k * Math.PI) / 4), py + Math.sin((k * Math.PI) / 4)));
  // Los montes en grande: una sierra cuenta, una loma no.
  const n = r.niveles.reduce((a, b) => (Math.abs(b.w - 1350) < Math.abs(a.w - 1350) ? b : a));
  const luz = (px: number, py: number) => {
    const lat = (Math.atan(Math.exp((py * Math.PI) / 180)) * 360) / Math.PI - 90;
    const [i, j] = [Math.floor(((((px + 180) % 360) + 360) % 360) / 360 * n.w) % n.w, Math.min(n.h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * n.h)))];
    return n.d[j * n.w + i] - 128;
  };
  const cumbre = (px: number, py: number) => (luz(px - 0.45, py + 0.25) + luz(px - 0.8, py + 0.45) - luz(px + 0.45, py - 0.25) - luz(px + 0.8, py - 0.45)) / 80;

  return (a) => {
    // Los puntos del anillo, con los cortes a trozos; `s`, los que se pueden mover.
    const p: { x: number; y: number; s: number }[] = [];
    for (let i = 0; i < a.length; i += 2) {
      const [x0, y0] = [a[i], a[i + 1]];
      const [x1, y1] = [a[(i + 2) % a.length], a[(i + 3) % a.length]];
      const l = Math.hypot(x1 - x0, y1 - y0);
      const k = l >= LARGO ? Math.ceil(l / PASO) : 1;
      for (let q = 0; q < k; q++) {
        const [px, py] = [x0 + ((x1 - x0) * q) / k, y0 + ((y1 - y0) * q) / k];
        p.push({ x: px, y: py, s: k > 1 && adentro(px, py) ? 1 : 0 });
      }
    }
    const N = p.length;
    if (N < 8 || !p.some((q) => q.s)) return a;
    const en = (i: number) => p[((i % N) + N) % N];
    /** La media de los vecinos, con más peso los de cerca. */
    const media = (de: (i: number) => number, i: number, R: number) => {
      let [suma, peso] = [0, 0];
      for (let k = -R; k <= R; k++) {
        const w = 1 - Math.abs(k) / (R + 1);
        suma += de(i + k) * w;
        peso += w;
      }
      return suma / peso;
    };
    // Lo que se mueve entra poco a poco: junto a un punto fijo, nada.
    const suelto = p.map((q, i) => (q.s ? Math.min(1, [...Array(6).keys()].findIndex((k) => !en(i - k).s || !en(i + k).s) < 0 ? 1 : [...Array(6).keys()].findIndex((k) => !en(i - k).s || !en(i + k).s) / 6) : 0));
    const base = p.map((q, i) => ({ x: q.x + (media((k) => en(k).x, i, 6) - q.x) * suelto[i], y: q.y + (media((k) => en(k).y, i, 6) - q.y) * suelto[i] }));
    const b = (i: number) => base[((i % N) + N) % N];
    const normal = base.map((_, i) => {
      const [dx, dy] = [b(i + 2).x - b(i - 2).x, b(i + 2).y - b(i - 2).y];
      const l = Math.hypot(dx, dy) || 1;
      return [-dy / l, dx / l];
    });
    const corre = base.map((q, i) => {
      if (!suelto[i]) return 0;
      let [mejor, donde] = [-9, 0];
      for (let d = -LEJOS; d <= LEJOS + 1e-6; d += 0.17) {
        const v = cumbre(q.x + normal[i][0] * d, q.y + normal[i][1] * d) - Math.abs(d) * 0.25;
        if (v > mejor) [mejor, donde] = [v, d];
      }
      return donde;
    });
    const o = (i: number) => corre[((i % N) + N) % N];
    return base.flatMap((q, i) => {
      const d = media(o, i, 5) * suelto[i];
      return [q.x + normal[i][0] * d, q.y + normal[i][1] * d];
    });
  };
}
