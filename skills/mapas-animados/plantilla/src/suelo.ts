// El suelo del mapa, píxel a píxel: relieve de verdad (`assets/relieve`), la luz, la trama del grabado y el mar con su fondo
// y sus olas. Cada aspecto es un material: `atlas`, una carta grabada y coloreada a mano; `noche`, relieve con la luz de un
// lado; `cartel`, capas de papel recortado. Todo va clavado al plano: si la cámara se mueve, se mueve con ella.
import { OJO, tope, type Camara } from "./mapa";

type Ctx = CanvasRenderingContext2D;
type Aspecto = "atlas" | "noche" | "cartel";
type Rgb = [number, number, number];
type Gris = { w: number; h: number; d: Uint8Array };

/** El relieve en varios tamaños (de lejos se lee uno chico, o temblaría) y el color de cada tierra. */
export type Relieve = { niveles: Gris[]; tinte: { w: number; h: number; d: Uint8ClampedArray } };

const lee = (im: HTMLImageElement, w: number, h: number, y0: number, alto: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = alto;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(im, 0, (y0 / h) * im.naturalHeight, im.naturalWidth, (alto / h) * im.naturalHeight, 0, 0, w, alto);
  return x.getImageData(0, 0, w, alto).data;
};

export async function cargarRelieve(ruta: (s: string) => string): Promise<Relieve> {
  const [r, t] = await Promise.all(
    ["relieve.webp", "tinte.webp"].map(async (n) => {
      const im = new Image();
      im.src = ruta(`assets/mapas/${n}`);
      await im.decode();
      return im;
    }),
  );
  const [w, h] = [r.naturalWidth, r.naturalHeight];
  const base: Gris = { w, h, d: new Uint8Array(w * h) };
  // Por franjas: entero en color serían cien megas.
  const franja = 400;
  for (let y = 0; y < h; y += franja) {
    const alto = Math.min(franja, h - y);
    const q = lee(r, w, h, y, alto);
    for (let i = 0, n = w * alto, o = y * w; i < n; i++) base.d[o + i] = q[i * 4];
  }
  const niveles = [base];
  while (niveles[niveles.length - 1].w > 700) {
    const a = niveles[niveles.length - 1];
    const b: Gris = { w: a.w >> 1, h: a.h >> 1, d: new Uint8Array((a.w >> 1) * (a.h >> 1)) };
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const i = y * 2 * a.w + x * 2;
        // Al achicarse, el relieve se aplana: se le devuelve parte de su contraste.
        b.d[y * b.w + x] = Math.min(255, Math.max(0, 128 + ((a.d[i] + a.d[i + 1] + a.d[i + a.w] + a.d[i + a.w + 1]) / 4 - 128) * 1.16));
      }
    niveles.push(b);
  }
  return { niveles, tinte: { w: t.naturalWidth, h: t.naturalHeight, d: lee(t, t.naturalWidth, t.naturalHeight, 0, t.naturalHeight) } };
}

const rgb = (h: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as Rgb;

/** El paso de unas rayas que en pantalla miden de `min` a su doble, y cuánto se ven las de en medio. */
const paso = (s: number, min: number): [number, number] => {
  const g = 2 ** Math.ceil(Math.log2(min / s));
  return [g, tope((g * s - min) / (min * 0.6))];
};

/** Desde cuántos píxeles por grado empieza a verse la cuadrícula del relieve (una celda, 12), y en cuántos más ya se lee redondo. */
const CELDAS = 240;
const DEL_TODO = 90;

/** El relieve en un punto, con una curva por las dieciséis celdas de alrededor (B-spline cúbica): entre cuatro y a rectas, de
 *  muy cerca se ven los cuadros. `y` va dentro del dibujo; `x` da la vuelta al mundo. */
export function redondo(g: Gris, x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [u0, u3] = [(1 - u) ** 3, u ** 3];
  const [u1, u2] = [3 * u3 - 6 * u * u + 4, 1 + 3 * u + 3 * u * u - 3 * u3];
  const [x0, x1, x2, x3] = [(i - 1 + g.w) % g.w, i % g.w, (i + 1) % g.w, (i + 2) % g.w];
  const fila = (k: number) => {
    const o = Math.min(g.h - 1, Math.max(0, j + k)) * g.w;
    return g.d[o + x0] * u0 + g.d[o + x1] * u1 + g.d[o + x2] * u2 + g.d[o + x3] * u3;
  };
  const v3 = v ** 3;
  return (fila(-1) * (1 - v) ** 3 + fila(0) * (3 * v3 - 6 * v * v + 4) + fila(1) * (1 + 3 * v + 3 * v * v - 3 * v3) + fila(2) * v3) / 36;
}

export class Suelo {
  private lejos: Float32Array;
  /** Lo cerca que está la costa, por cuartos de píxel: una tabla cuesta menos que una exponencial por píxel. */
  private cerca = Float32Array.from({ length: 400 }, (_, i) => Math.exp(-(i + 0.5) / 120));
  private chico: Ctx;
  private salida: Ctx;
  private imagen: ImageData;
  private W: number;
  private H: number;
  private fw: number;
  private fh: number;

  /** `q`: los píxeles del cuadro por cada uno que se calcula (1 en el video, 2 en el monitor en vivo). */
  constructor(
    private r: Relieve,
    private aspecto: Aspecto,
    private w: number,
    private h: number,
    private q: number,
    private color: Record<"hondo" | "orilla" | "bajo" | "alto" | "tinta" | "luz", string>,
  ) {
    const lienzo = (a: number, b: number) => {
      const c = document.createElement("canvas");
      c.width = a;
      c.height = b;
      return c.getContext("2d", { willReadFrequently: true })!;
    };
    [this.W, this.H] = [Math.ceil(w / q), Math.ceil(h / q)];
    [this.fw, this.fh] = [Math.ceil(w / 4) + 1, Math.ceil(h / 4) + 1];
    this.lejos = new Float32Array(this.fw * this.fh);
    this.chico = lienzo(this.fw, this.fh);
    this.salida = lienzo(this.W, this.H);
    this.imagen = this.salida.createImageData(this.W, this.H);
  }

  /** Lo lejos que queda la costa de cada punto, en píxeles: hacia el mar, positivo; hacia tierra, negativo. */
  private costa(tierra: Ctx) {
    const { fw, fh, lejos: d, chico: x } = this;
    x.clearRect(0, 0, fw, fh);
    x.drawImage(tierra.canvas, 0, 0, fw * 4, fh * 4, 0, 0, fw, fh);
    const a = x.getImageData(0, 0, fw, fh).data;
    const n = fw * fh;
    const tope_ = 90;
    const pasa = (g: Float32Array) => {
      for (let y = 0; y < fh; y++)
        for (let i = y * fw, e = i + fw, u = i; i < e; i++) {
          let v = g[i];
          if (i > u) v = Math.min(v, g[i - 1] + 4);
          if (y) {
            v = Math.min(v, g[i - fw] + 4);
            if (i > u) v = Math.min(v, g[i - fw - 1] + 5.66);
            if (i < e - 1) v = Math.min(v, g[i - fw + 1] + 5.66);
          }
          g[i] = v;
        }
      for (let y = fh - 1; y >= 0; y--)
        for (let u = y * fw, i = u + fw - 1; i >= u; i--) {
          let v = g[i];
          if (i < u + fw - 1) v = Math.min(v, g[i + 1] + 4);
          if (y < fh - 1) {
            v = Math.min(v, g[i + fw] + 4);
            if (i > u) v = Math.min(v, g[i + fw - 1] + 5.66);
            if (i < u + fw - 1) v = Math.min(v, g[i + fw + 1] + 5.66);
          }
          g[i] = v;
        }
    };
    const fuera = new Float32Array(n);
    const dentro = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = a[i * 4 + 3] / 255;
      fuera[i] = k >= 0.99 ? 0 : k > 0.01 ? (1 - k) * 4 : tope_;
      dentro[i] = k <= 0.01 ? 0 : k < 0.99 ? k * 4 : tope_;
    }
    pasa(fuera);
    pasa(dentro);
    for (let i = 0; i < n; i++) d[i] = fuera[i] - dentro[i];
  }

  /** Pinta el suelo entero en `x`. `tierra` es la mancha de la tierra, ya dibujada. */
  pinta(x: Ctx, c: Camara, tierra: Ctx, f: number) {
    this.costa(tierra);
    const { W, H, q, w, h, r, aspecto, lejos, fw } = this;
    const sal = new Uint32Array(this.imagen.data.buffer);
    const [hondo, orilla, bajo, alto, tinta, luz] = (["hondo", "orilla", "bajo", "alto", "tinta", "luz"] as const).map((k) => rgb(this.color[k]));
    const [sen, cos] = [Math.sin(c.t), Math.cos(c.t)];
    // De qué tamaño se lee el relieve: entre dos, para que al acercarse no salte.
    const nivel = Math.max(0, Math.min(r.niveles.length - 1.001, Math.log2(r.niveles[0].w / 360 / c.s) + 0.25));
    const [n0, kn] = [Math.floor(nivel), nivel - Math.floor(nivel)];
    const [A, B] = [r.niveles[n0], r.niveles[n0 + 1]];
    const T = r.tinte;
    const redondea = tope((c.s - CELDAS) / DEL_TODO);
    const [gr, mr] = paso(c.s, 5.2);
    const [go, mo] = paso(c.s, 11);
    const [atlas, noche] = [aspecto === "atlas", aspecto === "noche"];
    const cercano = 1 - 0.42 * tope((c.s - 14) / 50);
    const onda = (Math.PI * 2) / (go * 7);
    const marea = f / 46;
    // Lo que vale para todo el cuadro, fuera de la cuenta de cada píxel: son dos millones.
    const vaiven = 0.02 * Math.sin(marea * Math.PI * 2 * 0.16);
    const [Ad, Bd, Td, Aw, Bw, Tw, ab] = [A.d, B.d, T.d, A.w, B.w, T.w, T.w * 4];
    const DE_CERCA = this.cerca;
    for (let j = 0; j < H; j++) {
      const py = (j + 0.5) * q;
      const b = py - h / 2;
      const dy = (b * OJO) / Math.max(OJO * 0.05, OJO * cos + b * sen);
      const ws = (OJO / Math.max(OJO * 0.2, OJO - dy * sen)) * c.s;
      const Y = c.y - dy / c.s;
      const lat = (Math.atan(Math.exp((Y * Math.PI) / 180)) * 360) / Math.PI - 90;
      const v = tope((90 - lat) / 180);
      const [ay, by] = [Math.min(A.h - 1.001, v * A.h), Math.min(B.h - 1.001, v * B.h)];
      const [a0, b0] = [(ay | 0) * Aw, (by | 0) * Bw];
      const [aky, bky] = [ay - (ay | 0), by - (by | 0)];
      const tf = Math.min(T.h - 1.001, Math.max(0, v * T.h - 0.5));
      const [t0, tky] = [(tf | 0) * Tw, tf - (tf | 0)];
      const dX = q / ws;
      let X = c.x + (0.5 * q - w / 2) / ws;
      const fy = Math.min(this.fh - 1.001, py / 4 - 0.5 < 0 ? 0 : py / 4 - 0.5);
      const [f0, fky] = [(fy | 0) * fw, fy - (fy | 0)];
      const pliegueY = Math.abs((((Y + 17) % 44) + 44) % 44 - 22);
      const sombraY = (((((Y + 17) % 88) + 88) % 88) - 44) / 44;
      const [aY, bY, yOla] = [2.1 * Math.sin(Y * 0.07 + 0.4), Y * 0.17, (Y * 1.1) / go];
      const mancha = (x_: number) => Math.sin(x_ * 0.11 + aY) + Math.sin(bY + 1.9 * Math.sin(x_ * 0.053 + 1.1));
      let [tramo, mancha0, mancha1, vaiven0, vaiven1] = [-1, 0, 0, 0, 0];
      for (let i = 0, o = j * W; i < W; i++, X += dX, o++) {
        const px = (i + 0.5) * q;
        const fx = px / 4 - 0.5 < 0 ? 0 : px / 4 - 0.5;
        const fi = fx | 0;
        const fk = fx - fi;
        const l0 = lejos[f0 + fi] + (lejos[f0 + fi + 1] - lejos[f0 + fi]) * fk;
        const l1 = lejos[f0 + fw + fi] + (lejos[f0 + fw + fi + 1] - lejos[f0 + fw + fi]) * fk;
        const d = l0 + (l1 - l0) * fky;
        let u = (X + 180) / 360;
        u -= Math.floor(u);
        let R: number;
        let G: number;
        let Bz: number;
        if (d < 5) {
          // Tierra (y un filo de más, que tapa la costa).
          const ax = u * Aw;
          const ai = ax | 0;
          const ak = ax - ai;
          const a1 = ai + 1 >= Aw ? 0 : ai + 1;
          const p = Ad[a0 + ai] + (Ad[a0 + a1] - Ad[a0 + ai]) * ak;
          const p2 = Ad[a0 + Aw + ai] + (Ad[a0 + Aw + a1] - Ad[a0 + Aw + ai]) * ak;
          let e = p + (p2 - p) * aky;
          const bx = u * Bw;
          const bi = bx | 0;
          const bk = bx - bi;
          const b1 = bi + 1 >= Bw ? 0 : bi + 1;
          const s1 = Bd[b0 + bi] + (Bd[b0 + b1] - Bd[b0 + bi]) * bk;
          const s2 = Bd[b0 + Bw + bi] + (Bd[b0 + Bw + b1] - Bd[b0 + Bw + bi]) * bk;
          e += (s1 + (s2 - s1) * bky - e) * kn;
          if (redondea > 0) e += (redondo(A, ax, ay) - e) * redondea;
          e = (e - 128) / 128;
          const tx = u * Tw - 0.5;
          const ti = tx < 0 ? 0 : tx | 0;
          const tk = tx < 0 ? 0 : tx - ti;
          const m0 = (t0 + ti) * 4;
          const m1 = ti + 1 >= Tw ? t0 * 4 : m0 + 4;
          const tr = (Td[m0] * (1 - tk) + Td[m1] * tk) * (1 - tky) + (Td[m0 + ab] * (1 - tk) + Td[m1 + ab] * tk) * tky;
          const tg = (Td[m0 + 1] * (1 - tk) + Td[m1 + 1] * tk) * (1 - tky) + (Td[m0 + ab + 1] * (1 - tk) + Td[m1 + ab + 1] * tk) * tky;
          const tb = (Td[m0 + 2] * (1 - tk) + Td[m1 + 2] * tk) * (1 - tky) + (Td[m0 + ab + 2] * (1 - tk) + Td[m1 + ab + 2] * tk) * tky;
          // Lo verde que es y lo blanco que es: selva, desierto o nieve.
          const verde = tope((tg - tr + 6) / 46);
          const nieve = tope((Math.min(tr, tb) - 205) / 34);
          if (atlas) {
            const k = 0.92 + verde * -0.1;
            R = (bajo[0] + (150 - bajo[0]) * verde * 0.62) * k;
            G = (bajo[1] + (158 - bajo[1]) * verde * 0.5) * k;
            Bz = (bajo[2] + (96 - bajo[2]) * verde * 0.55) * k;
            R += (alto[0] - R) * nieve;
            G += (alto[1] - G) * nieve;
            Bz += (alto[2] - Bz) * nieve;
            if (e > 0) {
              const z = Math.min(1, e * 1.5) * 0.62;
              R += (luz[0] - R) * z;
              G += (luz[1] - G) * z;
              Bz += (luz[2] - Bz) * z;
            } else {
              const z = Math.min(1, -e * 1.35);
              const y1 = z * 0.5;
              R += (118 - R) * y1;
              G += (78 - G) * y1;
              Bz += (44 - Bz) * y1;
              // La trama del buril: más gruesa cuanto más sombra.
              const fr = (X * 0.8 + Y) / gr;
              const nl = Math.floor(fr);
              const m = Math.abs(fr - nl - 0.5) * gr * ws * 0.78;
              const grueso = z * 2.5 * ((nl & 1) === 0 ? 1 : mr);
              const raya = tope(grueso - m + 0.35) * tope(z * 5 - 0.35) * 0.72;
              R += (tinta[0] - R) * raya;
              G += (tinta[1] - G) * raya;
              Bz += (tinta[2] - Bz) * raya;
            }
            // El lavado de la orilla, como el que se daba a mano.
            const z = tope(1 + d / 15) * 0.3;
            R += (150 - R) * z;
            G += (92 - G) * z;
            Bz += (44 - Bz) * z;
          } else if (noche) {
            // De cerca, el relieve se lee en grande: menos contraste, o tapa lo que va encima.
            e *= cercano;
            const k = 0.62 + 0.38 * tope(0.5 + e * 1.5) + verde * 0.08;
            R = (bajo[0] + (44 - bajo[0]) * verde * 0.6) * k;
            G = (bajo[1] + (74 - bajo[1]) * verde * 0.6) * k;
            Bz = (bajo[2] + (92 - bajo[2]) * verde * 0.6) * k;
            if (e > 0) {
              const z = Math.min(1, e * 1.5) * 0.62;
              R += (alto[0] - R) * z;
              G += (alto[1] - G) * z;
              Bz += (alto[2] - Bz) * z;
            } else {
              const z = Math.min(1, -e * 1.5) * 0.66;
              R -= R * z;
              G -= G * z;
              Bz -= Bz * z * 0.86;
            }
            const z = tope(1 + d / 11) * 0.34;
            R += (alto[0] - R) * z;
            G += (alto[1] - G) * z;
            Bz += (alto[2] - Bz) * z;
          } else {
            // Papel: tres tonos planos, según la tierra y su relieve.
            const n = e < -0.2 ? 0.8 : e > 0.24 ? 1.06 : 1;
            R = bajo[0] + (142 - bajo[0]) * verde * 0.55;
            G = bajo[1] + (190 - bajo[1]) * verde * 0.55;
            Bz = bajo[2] + (122 - bajo[2]) * verde * 0.55;
            R = Math.min(255, (R + (alto[0] - R) * nieve) * n);
            G = Math.min(255, (G + (alto[1] - G) * nieve) * n);
            Bz = Math.min(255, (Bz + (alto[2] - Bz) * nieve) * n);
          }
        } else {
          // Mar: más hondo cuanto más lejos de tierra, con manchas grandes que dicen que se mueve.
          // Los senos, cada ocho píxeles y a rectas entre medias: varían despacio, y por píxel eran lo más caro del cuadro.
          const t8 = i >> 3;
          if (t8 !== tramo) {
            tramo = t8;
            const X0 = X - (i & 7) * dX;
            [mancha0, vaiven0] = [mancha(X0), Math.sin(X0 * onda + yOla)];
            [mancha1, vaiven1] = [mancha(X0 + dX * 8), Math.sin((X0 + dX * 8) * onda + yOla)];
          }
          const k8 = (i & 7) / 8;
          const m1 = mancha0 + (mancha1 - mancha0) * k8;
          const cerca = DE_CERCA[(d * 4) | 0];
          if (aspecto === "cartel") {
            const z = d < 24 ? 0.85 : d < 52 ? 0.42 : 0;
            const filo = (d >= 24 && d < 31) || (d >= 52 && d < 58) ? 0.86 : 1;
            R = (hondo[0] + (orilla[0] - hondo[0]) * z) * filo;
            G = (hondo[1] + (orilla[1] - hondo[1]) * z) * filo;
            Bz = (hondo[2] + (orilla[2] - hondo[2]) * z) * filo;
          } else {
            const z = Math.min(1, cerca * 0.95 + 0.1 + m1 * 0.055);
            R = hondo[0] + (orilla[0] - hondo[0]) * z;
            G = hondo[1] + (orilla[1] - hondo[1]) * z;
            Bz = hondo[2] + (orilla[2] - hondo[2]) * z;
          }
          // Las olas del grabado: a rachas, y más juntas cerca de tierra.
          const fr = Y / go + 0.24 * (vaiven0 + (vaiven1 - vaiven0) * k8) + vaiven;
          const nl = Math.floor(fr);
          const m = Math.abs(fr - nl - 0.5) * go * ws;
          // Entre raya y raya no hay nada que pintar.
          if (m < 4) {
            const racha = tope(Math.sin(X * onda * 0.31 + nl * 2.4 + marea * 0.4) * 0.9 + m1 * 0.22 + cerca * 0.8 - 0.12);
            const raya = tope(1.5 - m) * racha * ((nl & 1) === 0 ? 1 : mo);
            if (atlas) {
              const z = raya * 0.34;
              R += (tinta[0] * 0.6 - R) * z;
              G += (tinta[1] * 0.9 - G) * z;
              Bz += (tinta[2] * 1.2 - Bz) * z;
              // La luz sobre el lomo de la ola.
              const m2 = Math.abs(fr - nl - 0.5 + 2.4 / (go * ws)) * go * ws;
              const z2 = tope(1.4 - m2) * racha * 0.2 * ((nl & 1) === 0 ? 1 : mo);
              R += (luz[0] - R) * z2;
              G += (luz[1] - G) * z2;
              Bz += (luz[2] - Bz) * z2;
            } else {
              const z = raya * (noche ? 0.1 : 0.16);
              R += (luz[0] - R) * z;
              G += (luz[1] - G) * z;
              Bz += (luz[2] - Bz) * z;
            }
          }
        }
        if (atlas) {
          // El papel, doblado y vuelto a abrir: cada paño con su luz y el doblez marcado.
          const x88 = (X + 9) / 88;
          const xp = x88 - Math.floor(x88);
          const pl = Math.min(Math.abs((xp < 0.5 ? xp : xp - 0.5) * 88 - 22), pliegueY) * ws;
          let l = 1 + 0.049 * (xp * 2 - 1) + 0.03 * sombraY;
          if (pl < 7) l += tope(1 - Math.abs(pl - 4) / 3) * 0.09 - tope(1 - pl / 2.2) * 0.17;
          R *= l;
          G *= l;
          Bz *= l;
        }
        sal[o] = 0xff000000 | (Math.min(255, Bz) << 16) | (Math.min(255, G) << 8) | Math.min(255, R);
      }
    }
    this.salida.putImageData(this.imagen, 0, 0);
    x.imageSmoothingQuality = "high";
    x.drawImage(this.salida.canvas, 0, 0, W * q, H * q);
  }
}
