import * as THREE from "three";

/**
 * Estudio Stickman · PERSONAJE DIBUJADO A MANO (v3, 2 dic 2026).
 *
 * La cabeza, la cara y la ropa se DIBUJAN (como en un cuaderno) y se pegan en el mundo 3D como un recorte de
 * cartulina que siempre mira a la cámara. El trazo es de tinta: grosor irregular (más gordo abajo, como cuando
 * se aprieta el pincel), bordes que no son perfectos y sombra suave pintada. Nada tiembla: cada personaje tiene
 * su propio dibujo fijo (sale de su nombre).
 *
 * Unidades: todo se mide en «radios de cabeza» (R). La cabeza dibujada mide 2R de ancho.
 */

export type Aspecto = {
  /** color de la ropa */
  ropa: string;
  prenda: "camisa" | "bata" | "vestido" | "jersey" | "chaqueta";
  /** color de la cabeza (por defecto, blanco roto) */
  piel?: string;
  pelo?: { color: string; forma: "corto" | "mono" | "melena" | "flequillo" };
  gorro?: { color: string; forma: "gorra" | "militar" | "boina" };
  gafas?: string;
  barba?: string;
  corbata?: string;
  /** cuello redondo de otro color (blanco en un vestido, por ejemplo) */
  cuello?: string;
  delantal?: string;
  /** complexión del cuerpo: «gordo» ensancha el torso con panza, «flaco» lo afina */
  complexion?: "gordo" | "flaco";
  /** cabeza de animal: el pelo y el gorro no aplican; ojos, hocico, nariz y bigotes van en la capa de la cara */
  animal?: { especie: EspecieAnimal; pelaje?: string; claro?: string };
};
export type EspecieAnimal = "perro" | "gato" | "conejo";
export type GestoCara = "normal" | "sorpresa" | "guino" | "parpadeo" | "concentrado" | "feliz" | "dormido";

const TINTA = "#1e1410";

/* ───────────── utilidades de dibujo ───────────── */

type P = [number, number];
const azar = (semilla: number) => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const semillaDe = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** ruido suave a lo largo de un recorrido (0..1 → -1..1) */
const ondas = (r: () => number, n = 4) => {
  const f = Array.from({ length: n }, (_, k) => ({ k: k + 2, a: (r() - 0.5) * 2 / (k + 1.5), p: r() * 6.283 }));
  return (u: number) => f.reduce((s, o) => s + o.a * Math.sin(o.k * u * 6.283 + o.p), 0);
};
const lienzo = (w: number, h: number, dibuja: (c: CanvasRenderingContext2D) => void) => {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  c.lineJoin = "round";
  c.lineCap = "round";
  dibuja(c);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  return tx;
};
const camino = (c: CanvasRenderingContext2D, pts: P[], cerrar = true) => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (cerrar) c.closePath();
};
/** curva de Bézier cuadrática muestreada */
const bez = (a: P, b: P, d: P, n = 24): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * b[0] + t * t * d[0], u * u * a[1] + 2 * u * t * b[1] + t * t * d[1]];
  });
/** trazo de pincel: más fino en las puntas y con el grosor que cambia por el camino */
const pincel = (c: CanvasRenderingContext2D, pts: P[], w: number, color = TINTA, r?: () => number, puntas = 0.35) => {
  if (pts.length < 2) return;
  const ruido = r ? ondas(r, 3) : () => 0;
  const izq: P[] = [], der: P[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    const u = i / (pts.length - 1);
    const g = (w / 2) * (puntas + (1 - puntas) * Math.sin(Math.PI * u) ** 0.6) * (1 + 0.25 * ruido(u));
    izq.push([p[0] - (ty / l) * g, p[1] + (tx / l) * g]);
    der.push([p[0] + (ty / l) * g, p[1] - (tx / l) * g]);
  });
  c.fillStyle = color;
  camino(c, [...izq, ...der.reverse()]);
  c.fill();
};
/** contorno cerrado de tinta: grosor irregular y más gordo en la parte de abajo-derecha (la «sombra» del trazo) */
const contorno = (c: CanvasRenderingContext2D, pts: P[], w: number, r: () => number) => {
  const ruido = ondas(r, 5);
  const n = pts.length;
  const fuera: P[] = [], dentro: P[] = [];
  pts.forEach((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    const nx = ty / l, ny = -tx / l; // normal hacia fuera (recorrido en sentido horario en pantalla)
    const abajo = Math.max(0, ny * 0.8 + nx * 0.4); // apretar el pincel abajo a la derecha
    const g = w * (0.72 + 0.28 * ruido(i / n) + 0.55 * abajo);
    fuera.push([p[0] + nx * g * 0.55, p[1] + ny * g * 0.55]);
    dentro.push([p[0] - nx * g * 0.45, p[1] - ny * g * 0.45]);
  });
  c.fillStyle = TINTA;
  c.beginPath();
  fuera.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  dentro.reverse().forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill("evenodd");
};
/** forma redonda un poco imperfecta (superelipse con bultitos), en sentido horario en pantalla */
const mancha = (cx: number, cy: number, rx: number, ry: number, r: () => number, cuadrada = 2.3, bultos = 0.022): P[] => {
  const ruido = ondas(r, 4);
  return Array.from({ length: 160 }, (_, i) => {
    const a = (i / 160) * Math.PI * 2;
    const co = Math.cos(a), si = Math.sin(a);
    const k = 1 + bultos * ruido(i / 160);
    return [cx + rx * k * Math.sign(co) * Math.abs(co) ** (2 / cuadrada), cy + ry * k * Math.sign(si) * Math.abs(si) ** (2 / cuadrada)];
  });
};
/** relleno con sombra pintada (más claro arriba-izquierda, sombra suave abajo-derecha) */
const rellenoPintado = (c: CanvasRenderingContext2D, pts: P[], color: string, caja: { x: number; y: number; w: number; h: number }) => {
  c.save();
  camino(c, pts);
  c.clip();
  c.fillStyle = color;
  c.fillRect(caja.x - 50, caja.y - 50, caja.w + 100, caja.h + 100);
  // sombra blanda abajo a la derecha
  c.filter = `blur(${Math.round(caja.w * 0.06)}px)`;
  c.globalAlpha = 0.22;
  c.fillStyle = "#3b2a33";
  c.beginPath();
  c.ellipse(caja.x + caja.w * 0.78, caja.y + caja.h * 0.82, caja.w * 0.55, caja.h * 0.5, -0.5, 0, Math.PI * 2);
  c.fill();
  // luz arriba a la izquierda
  c.globalAlpha = 0.28;
  c.fillStyle = "#ffffff";
  c.beginPath();
  c.ellipse(caja.x + caja.w * 0.3, caja.y + caja.h * 0.25, caja.w * 0.32, caja.h * 0.25, -0.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
};

/* ───────────── cabeza: se dibuja en capas ─────────────
 * fondo (melena o moño, detrás) · piel (la cabeza con su contorno; la barba va aquí) · encima (pelo, gorro, brillo)
 * · visera (va con la cara: se desliza cuando el personaje gira). La cara se pinta entre «piel» y «encima». */

/** tamaño del lienzo de la cabeza y cuántos píxeles mide un radio de cabeza */
export const CAB = { lado: 1024, R: 300, cx: 512, cy: 560 };
const H = (x: number, y: number): P => [CAB.cx + x * CAB.R, CAB.cy - y * CAB.R];

const formaCabeza = (r: () => number) => {
  const pts = mancha(CAB.cx, CAB.cy, CAB.R, CAB.R * 0.97, r, 2.35, 0.018);
  // cada personaje tiene su cabeza: un poco de huevo, de judía o de patata (sale de su nombre)
  const v = azar(Math.floor(r() * 1e9));
  const huevo = (v() - 0.45) * 0.16, ancho = 0.95 + v() * 0.1, judia = (v() - 0.5) * 0.1;
  return pts.map(([x, y]): P => {
    const dx = (x - CAB.cx) / CAB.R, dy = (CAB.cy - y) / CAB.R;
    const k = ancho * (1 + huevo * dy);
    return [CAB.cx + (dx * k + judia * (dy * dy - 0.5)) * CAB.R, y];
  });
};

/** parte de arriba de la cabeza hasta la altura `hasta` (en R), con el borde de abajo ondulado o en picos */
const casquete = (base: P[], hasta: number, extra: number, borde: "onda" | "picos" | "liso" | "raya" | "nuca", r: () => number): P[] => {
  const yCorte = CAB.cy - hasta * CAB.R;
  const ang = (p: P) => {
    const a = Math.atan2(CAB.cy - p[1], p[0] - CAB.cx);
    return a < -Math.PI / 2 ? a + Math.PI * 2 : a;
  };
  const arriba = base.filter(([, y]) => y < yCorte).map(([x, y]): P => [CAB.cx + (x - CAB.cx) * (1 + extra), CAB.cy + (y - CAB.cy) * (1 + extra)]);
  arriba.sort((a, b) => ang(b) - ang(a)); // de izquierda a derecha por arriba
  const izq = arriba[0], der = arriba[arriba.length - 1];
  const fila: P[] = [];
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = der[0] + (izq[0] - der[0]) * u;
    let y = der[1] + (izq[1] - der[1]) * u;
    if (borde === "onda") y += Math.sin(u * Math.PI * 3 + r() * 0.3) * CAB.R * 0.04 + CAB.R * 0.05 * Math.sin(u * Math.PI);
    // raya al lado: el flequillo cae en curva hacia un lado
    if (borde === "raya") y += CAB.R * (0.26 * u ** 1.6 - 0.04 + 0.05 * Math.sin(u * Math.PI) + 0.07 * Math.abs(Math.sin(u * Math.PI * 3.5)));
    // de espaldas: la nuca baja un poco en el centro y acaba en mechones, nada de borde recto de gorro
    if (borde === "nuca") y += CAB.R * (0.09 * Math.sin(u * Math.PI) + 0.045 * Math.abs(Math.sin(u * Math.PI * 6 + 0.4)) + (r() - 0.5) * 0.015);
    if (borde === "picos") y += (i % 2 ? CAB.R * 0.14 : 0) + CAB.R * 0.04 * Math.sin(u * Math.PI);
    fila.push([x, y]);
  }
  return [...arriba, ...fila];
};

export type CapasCabeza = { fondo: THREE.Texture; pielF: THREE.Texture; pielB: THREE.Texture; encimaF: THREE.Texture; encimaB: THREE.Texture; visera: THREE.Texture; barba: THREE.Texture };
const cabezas = new Map<string, CapasCabeza>();
export const capasCabeza = (nombre: string, a: Aspecto): CapasCabeza => {
  const ya = cabezas.get(nombre);
  if (ya) return ya;
  const W = CAB.R * 0.085; // grosor de la tinta
  const L = CAB.lado;
  const piel = a.animal ? (a.animal.pelaje ?? a.piel ?? "#d9b48a") : (a.piel ?? "#f6f0e4");
  const pelo = a.pelo;
  const g = a.gorro;
  const caja = { x: CAB.cx - CAB.R, y: CAB.cy - CAB.R, w: CAB.R * 2, h: CAB.R * 2 };
  // cada capa vuelve a empezar la misma semilla: así la forma de la cabeza es idéntica en todas
  const sem = semillaDe(nombre);
  // la misma melena de frente (detrás de la cabeza) y de espaldas (tapando la nuca): mismo largo
  const formaMelena = () => {
    const r = azar(sem ^ 0x4e1);
    const m = mancha(CAB.cx, CAB.cy - CAB.R * 0.02, CAB.R * 1.14, CAB.R * 1.02, r, 2.6, 0.03);
    const corte = CAB.cy + CAB.R * 0.68;
    return m.map(([x, y]): P => [x, Math.min(y, corte + Math.sin(((x - CAB.cx) / CAB.R) * 7) * CAB.R * 0.03)]);
  };
  const fondo = lienzo(L, L, (c) => {
    const r = azar(sem);
    formaCabeza(r);
    if (pelo?.forma === "melena") {
      // de frente la melena va DETRÁS de la cabeza: se ve por los lados (y se corta antes de la barbilla)
      const melena = formaMelena();
      rellenoPintado(c, melena, pelo.color, { x: CAB.cx - CAB.R * 1.1, y: CAB.cy - CAB.R, w: CAB.R * 2.2, h: CAB.R * 1.8 });
      contorno(c, melena, W, azar(sem ^ 0x4e1));
    }
    if (pelo?.forma === "mono") {
      const m = mancha(CAB.cx + CAB.R * 0.05, CAB.cy - CAB.R * 1.02, CAB.R * 0.34, CAB.R * 0.29, r, 2.1, 0.04);
      rellenoPintado(c, m, pelo.color, { x: CAB.cx - CAB.R * 0.3, y: CAB.cy - CAB.R * 1.3, w: CAB.R * 0.66, h: CAB.R * 0.56 });
      contorno(c, m, W * 0.85, r);
    }
  });
  const capaPiel = (espalda: boolean) =>
    lienzo(L, L, (c) => {
      const r = azar(sem);
      const base = formaCabeza(r);
      rellenoPintado(c, base, piel, caja);
      contorno(c, base, W, r);
    });
  const capaEncima = (espalda: boolean) =>
    lienzo(L, L, (c) => {
      const r = azar(sem);
      const base = formaCabeza(r);
      if (pelo && espalda && pelo.forma === "melena") {
        // de espaldas la melena larga va POR ENCIMA de la cabeza: tapa toda la nuca
        const melena = formaMelena();
        rellenoPintado(c, melena, pelo.color, { x: CAB.cx - CAB.R * 1.1, y: CAB.cy - CAB.R, w: CAB.R * 2.2, h: CAB.R * 1.8 });
        c.save();
        camino(c, melena);
        c.clip();
        c.globalAlpha = 0.4;
        for (let i = 0; i < 8; i++) {
          const x0 = -0.8 + i * 0.23 + (r() - 0.5) * 0.06;
          pincel(c, bez(H(x0 * 0.6, 0.98), H(x0, 0.3), H(x0 * 1.05, -0.55 - r() * 0.1), 20), W * 0.3, TINTA, r, 0.1);
        }
        c.restore();
        c.globalAlpha = 1;
        contorno(c, melena, W, r);
      } else if (pelo) {
        const mono = pelo.forma === "mono";
        const hasta = espalda ? (mono ? -0.18 : -0.3) : pelo.forma === "flequillo" ? 0.6 : 0.55;
        const borde = espalda ? "nuca" : pelo.forma === "flequillo" ? "picos" : pelo.forma === "corto" ? "raya" : "onda";
        const cas = casquete(base, hasta, 0.045, borde, r);
        rellenoPintado(c, cas, pelo.color, { x: CAB.cx - CAB.R, y: CAB.cy - CAB.R * 1.05, w: CAB.R * 2, h: CAB.R * 1.4 });
        // mechones dibujados
        c.save();
        camino(c, cas);
        c.clip();
        c.globalAlpha = 0.45;
        if (espalda) {
          // de espaldas los mechones suben desde la nuca hasta la coronilla (con moño, todos van hacia el moño)
          for (let i = 0; i < 7; i++) {
            const x0 = -0.72 + i * 0.24 + (r() - 0.5) * 0.06;
            const arriba: P = mono ? H(0.05 + x0 * 0.12, 1.0) : H(x0 * 0.55, 1.02);
            pincel(c, bez(H(x0, hasta - 0.12), H(x0 * 0.85, 0.55), arriba, 18), W * 0.3, TINTA, r, 0.15);
          }
        } else {
          for (let i = 0; i < 6; i++) {
            const x0 = -0.62 + i * 0.25 + (r() - 0.5) * 0.08;
            pincel(c, bez(H(x0, 1.0), H(x0 + 0.1, 0.84), H(x0 + 0.05, 0.62 + r() * 0.1), 16), W * 0.3, TINTA, r, 0.1);
          }
        }
        c.globalAlpha = 0.35;
        pincel(c, bez(H(-0.6, 0.78), H(-0.42, 0.95), H(-0.12, 0.98), 16), W * 0.45, "#ffffff", r, 0.1);
        c.restore();
        c.globalAlpha = 1;
        contorno(c, cas, W * 0.85, r);
      }
      if (a.animal) {
        // orejas: las de gato y conejo se ven también de espaldas (van por encima de la cabeza)
        const es = a.animal.especie;
        const cajaOreja = { x: CAB.cx - CAB.R * 1.4, y: CAB.cy - CAB.R * 1.7, w: CAB.R * 2.8, h: CAB.R * 2.4 };
        for (const l of [-1, 1]) {
          if (es === "gato") {
            const o: P[] = [H(l * 0.64, 0.68), H(l * 0.3, 1.5), H(l * 0.02, 0.82)];
            rellenoPintado(c, o, piel, cajaOreja);
            contorno(c, o, W * 0.85, r);
            const i2: P[] = [H(l * 0.52, 0.84), H(l * 0.32, 1.32), H(l * 0.12, 0.9)];
            rellenoPintado(c, i2, "#d98a92", cajaOreja);
          } else if (es === "conejo") {
            const o = mancha(H(l * 0.44, 1.25)[0], H(l * 0.44, 1.25)[1], CAB.R * 0.2, CAB.R * 0.62, r, 2.1, 0.04);
            rellenoPintado(c, o, piel, cajaOreja);
            contorno(c, o, W * 0.85, r);
            const i2 = mancha(H(l * 0.44, 1.16)[0], H(l * 0.44, 1.16)[1], CAB.R * 0.1, CAB.R * 0.44, r, 2, 0.04);
            rellenoPintado(c, i2, "#e8b7a8", cajaOreja);
            contorno(c, i2, W * 0.5, r);
          } else {
            // perro: orejas caídas a los lados de la cara (pequeñas y atrás: no tapan el ojo de perfil)
            const o = mancha(H(l * 0.98, -0.02)[0], H(l * 0.98, -0.02)[1], CAB.R * 0.34, CAB.R * 0.72, r, 2.2, 0.05);
            rellenoPintado(c, o, piel, cajaOreja);
            contorno(c, o, W * 0.8, r);
          }
        }
      }
      if (g) {
        if (g.forma === "boina") {
          const m = mancha(CAB.cx - CAB.R * 0.08, CAB.cy - CAB.R * 0.8, CAB.R * 1.02, CAB.R * 0.36, r, 2.2, 0.03);
          rellenoPintado(c, m, g.color, { x: CAB.cx - CAB.R, y: CAB.cy - CAB.R * 1.15, w: CAB.R * 2, h: CAB.R * 0.75 });
          contorno(c, m, W, r);
        } else {
          const cas = casquete(base, espalda ? 0.3 : 0.48, 0.06, "liso", r);
          rellenoPintado(c, cas, g.color, { x: CAB.cx - CAB.R, y: CAB.cy - CAB.R * 1.06, w: CAB.R * 2, h: CAB.R * 0.8 });
          // costuras de la gorra
          c.save();
          camino(c, cas);
          c.clip();
          c.globalAlpha = 0.5;
          pincel(c, bez(H(0, 1.04), H(0.02, 0.8), H(0, 0.5), 12), W * 0.3, "#000000", r, 0.6);
          c.restore();
          c.globalAlpha = 1;
          contorno(c, cas, W, r);
          if (g.forma === "militar" && !espalda) {
            c.fillStyle = "#e2c25a";
            c.beginPath();
            c.arc(CAB.cx, CAB.cy - CAB.R * 0.76, CAB.R * 0.08, 0, Math.PI * 2);
            c.fill();
          }
        }
      }
      // brillo dibujado arriba a la izquierda (como en los dibujos animados)
      if (!pelo && !g) {
        c.globalAlpha = 0.85;
        pincel(c, bez(H(-0.78, 0.36), H(-0.72, 0.76), H(-0.38, 0.86), 20), W * 0.5, "#ffffff", r, 0.1);
        c.globalAlpha = 1;
      }
    });
  const visera = lienzo(L, L, (c) => {
    const r = azar(sem ^ 0x77);
    if (!g || g.forma === "boina") return;
    const v = mancha(CAB.cx, CAB.cy - CAB.R * 0.47, CAB.R * (g.forma === "militar" ? 0.8 : 1.02), CAB.R * 0.12, r, 2.4, 0.03);
    rellenoPintado(c, v, g.color, { x: CAB.cx - CAB.R, y: CAB.cy - CAB.R * 0.62, w: CAB.R * 2, h: CAB.R * 0.3 });
    contorno(c, v, W * 0.8, r);
  });
  // barba corta y bigote: van en su capa porque giran con la cara
  const barba = lienzo(L, L, (c) => {
    if (!a.barba) return;
    const r = azar(sem ^ 0xbea7);
    const b: P[] = [...bez(H(-1.0, -0.08), H(-0.86, -1.1), H(0, -1.04), 30), ...bez(H(0, -1.04), H(0.86, -1.1), H(1.0, -0.08), 30),
      ...bez(H(0.66, -0.22), H(0.5, -0.74), H(0, -0.7), 20), ...bez(H(0, -0.7), H(-0.5, -0.74), H(-0.66, -0.22), 20)];
    c.fillStyle = a.barba;
    camino(c, b);
    c.fill();
    const bi = mancha(H(0, -0.25)[0], H(0, -0.25)[1], CAB.R * 0.27, CAB.R * 0.075, r, 2.2, 0.06);
    camino(c, bi);
    c.fill();
    // pelitos: puntitos más oscuros y alguno claro
    for (let i = 0; i < 260; i++) {
      const x = (r() - 0.5) * 2, y = -0.2 - r() * 0.9;
      c.fillStyle = r() < 0.7 ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.12)";
      c.fillRect(H(x, y)[0], H(x, y)[1], 5, 9);
    }
    c.globalCompositeOperation = "destination-in";
    c.fillStyle = "#000";
    camino(c, b);
    c.fill();
    c.globalCompositeOperation = "source-over";
    c.fillStyle = a.barba;
    camino(c, bi);
    c.fill();
    pincel(c, bez(H(0.66, -0.22), H(0.5, -0.74), H(0, -0.7), 20).concat(bez(H(0, -0.7), H(-0.5, -0.74), H(-0.66, -0.22), 20).slice(1)), W * 0.32, TINTA, r, 0.1);
  });
  const pielF = capaPiel(false);
  const capas = { fondo, pielF, pielB: pielF, encimaF: capaEncima(false), encimaB: capaEncima(true), visera, barba };
  cabezas.set(nombre, capas);
  return capas;
};

/* ───────────── cara (va en una capa aparte: se desliza cuando el personaje gira) ───────────── */

export const CARA = { w: 1024, h: 768 };
const F = (x: number, y: number): P => [CARA.w / 2 + x * CAB.R, CARA.h / 2 - y * CAB.R];
const caras = new Map<string, THREE.Texture>();
export const texCara = (nombre: string, a: Aspecto, gesto: GestoCara) => {
  const k = `${nombre}|${gesto}`;
  const ya = caras.get(k);
  if (ya) return ya;
  const tx = lienzo(CARA.w, CARA.h, (c) => {
    const r = azar(semillaDe(nombre) ^ 0x9e37);
    const W = CAB.R * 0.075;
    const v = azar(semillaDe(nombre) ^ 0x3c3c);
    const ojoY = 0.06 + v() * 0.1;
    const sep = 0.27 + v() * 0.08;
    const tam = 0.85 + v() * 0.35;
    const cejaA = (v() - 0.5) * 0.12;
    const bocaX = (v() - 0.5) * 0.08;
    const lados = [-1, 1];
    if (a.animal) {
      // hocico, nariz y bigotes: van en la capa de la cara para que se deslicen junto con los ojos
      // (solo de frente: de espaldas la capa de la cara no se pinta)
      const claro = a.animal.claro ?? "#f2e8d8";
      const cajaA = { x: 0, y: 0, w: CARA.w, h: CARA.h };
      const hocico = mancha(F(0, -0.34)[0], F(0, -0.34)[1], CAB.R * 0.48, CAB.R * 0.34, r, 2.2, 0.04);
      rellenoPintado(c, hocico, claro, cajaA);
      contorno(c, hocico, W * 0.8, r);
      const nariz = mancha(F(0, -0.13)[0], F(0, -0.13)[1], CAB.R * 0.15, CAB.R * 0.1, r, 2, 0.06);
      c.fillStyle = "#2a1a12";
      camino(c, nariz);
      c.fill();
      contorno(c, nariz, W * 0.55, r);
      c.globalAlpha = 0.55;
      for (const l of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          pincel(c, bez(F(l * 0.18, -0.28 - k * 0.07), F(l * 0.45, -0.32 - k * 0.08), F(l * 0.7, -0.28 - k * 0.11 + (k - 1) * 0.06), 12), W * 0.26, TINTA, r, 0.2);
        }
      }
      c.globalAlpha = 1;
      // ojos (más grandes y juntos), sin cejas ni boca; parpadean y sorprenden igual
      lados.forEach((l) => {
        const x = l * 0.3;
        const cerrado = gesto === "parpadeo" || gesto === "dormido" || (gesto === "guino" && l < 0);
        if (cerrado) pincel(c, bez(F(x - 0.14, 0.18), F(x, 0.07), F(x + 0.14, 0.18), 16), W * 0.95, TINTA, r);
        else {
          const g = gesto === "sorpresa" ? 1.3 : 1;
          const o = mancha(F(x, 0.17)[0], F(x, 0.17)[1], CAB.R * 0.075 * g, CAB.R * 0.1 * g, r, 2, 0.05);
          c.fillStyle = TINTA;
          camino(c, o);
          c.fill();
          c.fillStyle = "#ffffff";
          c.beginPath();
          c.arc(F(x, 0.17)[0] + CAB.R * 0.026 * g, F(x, 0.17)[1] - CAB.R * 0.036 * g, CAB.R * 0.022 * g, 0, Math.PI * 2);
          c.fill();
        }
      });
      return;
    }
    // cejas
    lados.forEach((l) => {
      const x = l * (sep + 0.03);
      c.save();
      c.translate(0, -(ojoY - 0.1 + l * cejaA) * CAB.R);
      if (gesto === "sorpresa") pincel(c, bez(F(x - 0.16, 0.42), F(x, 0.56), F(x + 0.16, 0.42), 18), W * 1.1, TINTA, r);
      else if (gesto === "concentrado") pincel(c, bez(F(x - l * 0.17, 0.42), F(x, 0.37), F(x + l * 0.17, 0.3), 18), W * 1.25, TINTA, r);
      else if (gesto === "feliz") pincel(c, bez(F(x - 0.16, 0.36), F(x, 0.45), F(x + 0.16, 0.38), 18), W * 1.0, TINTA, r);
      else if (gesto === "dormido") pincel(c, bez(F(x - 0.15, 0.4), F(x, 0.47), F(x + 0.15, 0.4), 18), W * 0.9, TINTA, r);
      else pincel(c, bez(F(x - 0.17, 0.36), F(x, 0.42), F(x + 0.17, 0.37), 18), W * 1.15, TINTA, r);
      c.restore();
    });
    // ojos
    lados.forEach((l) => {
      const x = l * sep;
      const cerrado = gesto === "parpadeo" || gesto === "dormido" || (gesto === "guino" && l < 0);
      if (cerrado) pincel(c, bez(F(x - 0.12, ojoY + 0.01), F(x, ojoY - 0.08), F(x + 0.12, ojoY + 0.01), 16), W * 0.95, TINTA, r);
      else if (gesto === "feliz") pincel(c, bez(F(x - 0.12, ojoY - 0.04), F(x, ojoY + 0.1), F(x + 0.12, ojoY - 0.04), 16), W * 1.05, TINTA, r);
      else {
        const g = (gesto === "sorpresa" ? 1.35 : 1) * tam;
        const alto = gesto === "concentrado" ? 0.05 : 0.085;
        const o = mancha(F(x, ojoY)[0], F(x, ojoY)[1], CAB.R * 0.058 * g, CAB.R * alto * g, r, 2, 0.05);
        c.fillStyle = TINTA;
        camino(c, o);
        c.fill();
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(F(x, ojoY)[0] + CAB.R * 0.022 * g, F(x, ojoY)[1] - CAB.R * 0.03 * g, CAB.R * 0.02 * g, 0, Math.PI * 2);
        c.fill();
      }
    });
    // gafas
    if (a.gafas) {
      lados.forEach((l) => {
        const o = mancha(F(l * sep, ojoY)[0], F(l * sep, ojoY)[1], CAB.R * 0.2, CAB.R * 0.18, r, 2.2, 0.02);
        c.strokeStyle = a.gafas!;
        c.lineWidth = W * 0.75;
        camino(c, o);
        c.stroke();
      });
      pincel(c, bez(F(-0.11, ojoY + 0.03), F(0, ojoY + 0.07), F(0.11, ojoY + 0.03), 10), W * 0.6, a.gafas, r, 0.8);
    }
    // boca (un pelín descentrada: cada uno tiene la suya)
    c.save();
    c.translate(bocaX * CAB.R, 0);
    const bY = -0.36;
    if (gesto === "sorpresa") {
      const o = mancha(F(0, bY)[0], F(0, bY)[1], CAB.R * 0.09, CAB.R * 0.12, r, 2, 0.05);
      c.fillStyle = "#3a1717";
      camino(c, o);
      c.fill();
      contorno(c, o, W * 0.55, r);
    } else if (gesto === "feliz") {
      // sonrisa abierta con lengua
      const sup = bez(F(-0.3, bY + 0.06), F(0, bY + 0.0), F(0.3, bY + 0.06), 20);
      const inf = bez(F(0.3, bY + 0.06), F(0, bY - 0.34), F(-0.3, bY + 0.06), 24);
      const boca = [...sup, ...inf];
      c.fillStyle = "#3a1717";
      camino(c, boca);
      c.fill();
      c.save();
      camino(c, boca);
      c.clip();
      c.fillStyle = "#e0707a";
      c.beginPath();
      c.ellipse(F(0.02, bY - 0.22)[0], F(0, bY - 0.22)[1], CAB.R * 0.16, CAB.R * 0.09, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      camino(c, [...bez(F(-0.28, bY + 0.07), F(0, bY + 0.02), F(0.28, bY + 0.07), 16), ...bez(F(0.28, bY + 0.07), F(0, bY - 0.04), F(-0.28, bY + 0.07), 16)]);
      c.fill();
      c.restore();
      contorno(c, boca, W * 0.6, r);
    } else if (gesto === "concentrado") pincel(c, bez(F(-0.12, bY + 0.02), F(0, bY + 0.0), F(0.13, bY - 0.02), 12), W * 0.95, TINTA, r);
    else if (gesto === "guino") pincel(c, bez(F(-0.16, bY + 0.02), F(0.02, bY - 0.1), F(0.2, bY + 0.06), 16), W * 1.0, TINTA, r);
    else if (gesto === "dormido") pincel(c, bez(F(-0.11, bY + 0.04), F(0, bY + 0.0), F(0.11, bY + 0.04), 14), W * 0.8, TINTA, r);
    else pincel(c, bez(F(-0.15, bY + 0.02), F(0, bY - 0.07), F(0.15, bY + 0.02), 16), W * 0.95, TINTA, r);
    c.restore();
    // mofletes
    c.globalAlpha = 0.18;
    c.fillStyle = "#e86a5a";
    lados.forEach((l) => {
      c.beginPath();
      c.ellipse(F(l * 0.55, -0.16)[0], F(0, -0.16)[1], CAB.R * 0.12, CAB.R * 0.07, 0, 0, Math.PI * 2);
      c.fill();
    });
    c.globalAlpha = 1;
  });
  caras.set(k, tx);
  return tx;
};

/* ───────────── cuerpo (la ropa, vista de frente) ───────────── */

/** el lienzo del cuerpo: px por unidad del mundo y qué parte del torso cubre (y desde la cadera) */
export const CUE = { w: 800, h: 1000, P: 1150, yArriba: 0.66 };
const B = (x: number, y: number): P => [CUE.w / 2 + x * CUE.P, (CUE.yArriba - y) * CUE.P];
const cuerpos = new Map<string, THREE.Texture>();
export const texCuerpo = (nombre: string, a: Aspecto, espalda = false) => {
  const k = `${nombre}|${espalda}`;
  const ya = cuerpos.get(k);
  if (ya) return ya;
  const tx = lienzo(CUE.w, CUE.h, (c) => {
    const r = azar(semillaDe(nombre) ^ 0x51ed);
    const W = CUE.P * 0.026;
    const caja = { x: B(-0.3, 0)[0], y: B(0, 0.6)[1], w: 0.6 * CUE.P, h: 0.8 * CUE.P };
    // complexión: el torso se dibuja más ancho/plano y, en «gordo», la panza abomba la mitad de abajo
    const complex = a.complexion ?? "normal";
    const cxT = B(0, 0.27)[0], cyT = B(0, complex === "gordo" ? 0.25 : 0.27)[1];
    const torso0 = mancha(cxT, cyT, (complex === "gordo" ? 0.24 : complex === "flaco" ? 0.16 : 0.195) * CUE.P, (complex === "flaco" ? 0.28 : 0.3) * CUE.P, r, 3.2, 0.015);
    const torso: P[] =
      complex === "gordo"
        ? torso0.map(([x, y]) => {
            const dy = Math.max(0, (y - cyT) / (0.3 * CUE.P));
            const k = 1 + 0.35 * dy ** 1.4;
            return [cxT + (x - cxT) * k, y + dy * 0.05 * CUE.P];
          })
        : torso0;
    if (a.prenda === "vestido") {
      const falda: P[] = [...bez(B(-0.16, 0.24), B(-0.24, 0.0), B(-0.3, -0.17), 16), ...bez(B(-0.3, -0.17), B(0, -0.22), B(0.3, -0.17), 20), ...bez(B(0.3, -0.17), B(0.24, 0.0), B(0.16, 0.24), 16)].reverse();
      rellenoPintado(c, falda, a.ropa, caja);
      contorno(c, falda, W, r);
    }
    rellenoPintado(c, torso, a.ropa, caja);
    const linea = (pts: P[], w = W * 0.55) => pincel(c, pts, w, TINTA, r, 0.3);
    if (espalda) {
      // de espaldas: solo la prenda, una costura y el cuello
      linea(bez(B(-0.1, 0.5), B(0, 0.47), B(0.1, 0.5), 12), W * 0.45);
      if (a.prenda === "vestido") linea(bez(B(-0.17, 0.25), B(0, 0.23), B(0.17, 0.25), 16), W * 0.45);
      contorno(c, torso, W, r);
      return;
    }
    // detalles de la prenda
    if (a.prenda === "bata") {
      linea(bez(B(-0.07, 0.56), B(-0.06, 0.4), B(0, 0.28), 16));
      linea(bez(B(0.07, 0.56), B(0.06, 0.4), B(0, 0.28), 16));
      linea(bez(B(0, 0.28), B(0.005, 0.12), B(0, 0.0), 16), W * 0.45);
      const bol: P[] = [B(0.07, 0.36), B(0.15, 0.36), B(0.15, 0.27), B(0.07, 0.27)];
      c.fillStyle = "#e2e7ee";
      camino(c, bol);
      c.fill();
      linea([...bol, bol[0]], W * 0.4);
      c.fillStyle = "#2f6fd6";
      c.fillRect(B(0.095, 0.4)[0], B(0, 0.4)[1], 0.018 * CUE.P, 0.08 * CUE.P);
    }
    if (a.prenda === "jersey") {
      c.save();
      camino(c, torso);
      c.clip();
      c.fillStyle = "rgba(0,0,0,0.18)";
      c.fillRect(caja.x, B(0, 0.07)[1], caja.w, 0.08 * CUE.P);
      c.restore();
      linea(bez(B(-0.19, 0.07), B(0, 0.055), B(0.19, 0.07), 16), W * 0.4);
      linea(bez(B(-0.08, 0.57), B(0, 0.49), B(0.08, 0.57), 16), W * 0.5);
    }
    if (a.prenda === "chaqueta") {
      linea(bez(B(0, 0.56), B(0.01, 0.3), B(0, 0.0), 16), W * 0.45);
      [0.45, 0.33, 0.21, 0.09].forEach((y) => {
        c.fillStyle = "#d9c46a";
        c.beginPath();
        c.arc(B(0.035, y)[0], B(0, y)[1], 0.012 * CUE.P, 0, Math.PI * 2);
        c.fill();
      });
      linea(bez(B(-0.17, 0.2), B(-0.1, 0.21), B(-0.03, 0.2), 10), W * 0.4);
    }
    if (a.prenda === "camisa") {
      linea(bez(B(0, 0.52), B(0.005, 0.3), B(0, 0.04), 16), W * 0.4);
      [0.42, 0.3, 0.18].forEach((y) => {
        c.fillStyle = "rgba(255,255,255,0.5)";
        c.beginPath();
        c.arc(B(0.02, y)[0], B(0, y)[1], 0.009 * CUE.P, 0, Math.PI * 2);
        c.fill();
      });
    }
    if (a.prenda === "vestido") linea(bez(B(-0.17, 0.25), B(0, 0.23), B(0.17, 0.25), 16), W * 0.45);
    if (a.delantal) {
      const d: P[] = [B(-0.085, 0.4), B(0.085, 0.4), B(0.1, 0.2), B(0.15, 0.17), B(0.17, -0.12), B(0, -0.15), B(-0.17, -0.12), B(-0.15, 0.17), B(-0.1, 0.2)];
      rellenoPintado(c, d, a.delantal, caja);
      contorno(c, d, W * 0.5, r);
      linea([B(-0.085, 0.4), B(-0.05, 0.55)], W * 0.35);
      linea([B(0.085, 0.4), B(0.05, 0.55)], W * 0.35);
      const bol: P[] = [B(-0.07, 0.07), B(0.07, 0.07), B(0.065, -0.04), B(-0.065, -0.04)];
      linea([...bol, bol[0]], W * 0.35);
    }
    // cuello de camisa (dos picos) o cuello redondo
    const cuello = a.cuello ?? (a.corbata ? "#f4f4f0" : a.prenda === "camisa" ? a.ropa : null);
    if (cuello) {
      lados2.forEach((l) => {
        const p: P[] = a.cuello
          ? mancha(B(l * 0.065, 0.54)[0], B(0, 0.54)[1], 0.075 * CUE.P, 0.045 * CUE.P, r, 2, 0.03)
          : [B(l * 0.012, 0.58), B(l * 0.11, 0.58), B(l * 0.045, 0.49)];
        c.fillStyle = cuello;
        camino(c, p);
        c.fill();
        linea([...p, p[0]], W * 0.4);
      });
    }
    if (a.corbata) {
      const t: P[] = [B(-0.025, 0.55), B(0.025, 0.55), B(0.04, 0.2), B(0, 0.15), B(-0.04, 0.2)];
      c.fillStyle = a.corbata;
      camino(c, t);
      c.fill();
      linea([...t, t[0]], W * 0.4);
    }
    contorno(c, torso, W, r);
  });
  cuerpos.set(k, tx);
  return tx;
};
const lados2 = [-1, 1];

/* ───────────── materiales «de cartulina» ─────────────
 * Pintan las capas sin luz (el dibujo ya trae su sombra). En la pasada de líneas de dibujo.ts escriben
 * la normal con alfa 0: así el trazo del 3D no pinta encima del dibujo (ya tiene su propio contorno). */

/** todos los materiales de cartulina (dibujo.ts los pone en «modo pasada de líneas» un momento) */
export const CARTONES = new Set<THREE.ShaderMaterial>();

const VERT_CARTON = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const SOBRE = /* glsl */ `vec4 sobre(vec4 a, vec4 b){ float o = b.a + a.a * (1. - b.a); return vec4(o > 0. ? (b.rgb * b.a + a.rgb * a.a * (1. - b.a)) / o : vec3(0.), o); }`;
const FIN = /* glsl */ `
  if (prepaso > .5) { if (c.a < .5) discard; gl_FragColor = vec4(.5, .5, 1., 0.); return; }
  if (c.a < .02) discard;
  gl_FragColor = vec4(pow(c.rgb, vec3(1.25)) * brillo, c.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const comun = () => ({ prepaso: { value: 0 }, brillo: { value: 1.12 } });
const crear = (uniforms: Record<string, THREE.IUniform>, frag: string, transparente = true) => {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT_CARTON, fragmentShader: frag, transparent: transparente, depthWrite: true, side: transparente ? THREE.DoubleSide : THREE.FrontSide, forceSinglePass: true });
  m.allowOverride = false;
  CARTONES.add(m);
  return m;
};

/** la cabeza: fondo + piel + cara (se desliza y se estrecha al girar) + pelo/gorro + visera */
export const materialCabeza = () =>
  crear(
    { ...comun(), tFondo: { value: null }, tPiel: { value: null }, tBarba: { value: null }, tEncima: { value: null }, tVisera: { value: null }, tCara: { value: null }, off: { value: new THREE.Vector2() }, sx: { value: 1 }, frente: { value: 1 }, animal: { value: 0 } },
    /* glsl */ `
    uniform sampler2D tFondo; uniform sampler2D tPiel; uniform sampler2D tBarba; uniform sampler2D tEncima; uniform sampler2D tVisera; uniform sampler2D tCara;
    uniform vec2 off; uniform float sx; uniform float frente; uniform float animal; uniform float prepaso; uniform float brillo;
    varying vec2 vUv;
    ${SOBRE}
    vec4 dentro(sampler2D t, vec2 uv){ return (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) ? vec4(0.) : texture2D(t, uv); }
    void main(){
      vec2 P = vec2(vUv.x, 1. - vUv.y) * ${CAB.lado}.;
      vec2 q = vec2(P.x - ${CAB.cx}., ${CAB.cy}. - P.y) / ${CAB.R}.;
      vec4 c = texture2D(tFondo, vUv);
      vec4 piel = texture2D(tPiel, vUv);
      c = sobre(c, piel);
      if (frente > .5) {
        vec2 bq = (q - off * .7) / vec2(mix(1., sx, .8), 1.);
        vec4 barba = dentro(tBarba, vec2((${CAB.cx}. + bq.x * ${CAB.R}.) / ${CAB.lado}., 1. - (${CAB.cy}. - bq.y * ${CAB.R}.) / ${CAB.lado}.));
        barba.a *= smoothstep(.6, .95, piel.a);
        c = sobre(c, barba);
        vec2 f = (q - off) / vec2(sx, 1.);
        // animal: toda la cara (ojos + hocico) se desliza y se comprime menos, para que no se despegue del morro
        if (animal > .5) f = (q - off * .45) / vec2(sx * .8 + .2, 1.);
        vec4 cara = dentro(tCara, vec2((${CARA.w / 2}. + f.x * ${CAB.R}.) / ${CARA.w}., 1. - (${CARA.h / 2}. - f.y * ${CAB.R}.) / ${CARA.h}.));
        cara.a *= smoothstep(.6, .95, piel.a);
        c = sobre(c, cara);
      }
      c = sobre(c, texture2D(tEncima, vUv));
      if (frente > .5) {
        vec2 v = (q - off * .9) / vec2(sx, 1.);
        c = sobre(c, dentro(tVisera, vec2((${CAB.cx}. + v.x * ${CAB.R}.) / ${CAB.lado}., 1. - (${CAB.cy}. - v.y * ${CAB.R}.) / ${CAB.lado}.)));
      }
      ${FIN}
    }`,
  );

/** brazos, piernas, manos y pies: tinta lisa (ya son líneas: no llevan el trazo del 3D alrededor) */
export const materialTinta = (color = 0x17110d) =>
  crear(
    { ...comun(), brillo: { value: 1 }, color: { value: new THREE.Color(color) } },
    /* glsl */ `
    uniform vec3 color; uniform float prepaso; uniform float brillo;
    void main(){
      vec4 c = vec4(color, 1.);
      ${FIN}
    }`,
    false,
  );

/** el cuerpo (la ropa): una sola imagen, de frente o de espaldas */
export const materialCuerpo = () =>
  crear(
    { ...comun(), mapa: { value: null } },
    /* glsl */ `
    uniform sampler2D mapa; uniform float prepaso; uniform float brillo;
    varying vec2 vUv;
    void main(){
      vec4 c = texture2D(mapa, vUv);
      ${FIN}
    }`,
  );

/* ───────────── animal de cuatro patas: cuerpo y medidas ───────────── */

/** medidas del cuerpo quadrúpedo en unidades del mundo (antes de pose.escala).
 *  cadera = altura de la cadera (donde nacen las patas) · seg = largo de cada segmento de pata
 *  (dos por pata, así que la pata recta mide ~2·seg) · cola = largo total · colaSube = elevación
 *  de la base de la cola (0 = caída, 1 = enhiesta) · cabeza = escala de la cabeza dibujada */
export const MEDIDAS_ANIMAL: Record<EspecieAnimal, { largo: number; alto: number; cadera: number; seg: number; cola: number; colaSube: number; colaGrosor: number; cabeza: number }> = {
  perro: { largo: 1.15, alto: 0.55, cadera: 0.5, seg: 0.25, cola: 0.4, colaSube: 0.5, colaGrosor: 1.3, cabeza: 1.05 },
  gato: { largo: 1.0, alto: 0.47, cadera: 0.45, seg: 0.225, cola: 0.5, colaSube: 1.0, colaGrosor: 0.9, cabeza: 1.0 },
  conejo: { largo: 0.85, alto: 0.44, cadera: 0.42, seg: 0.21, cola: 0.15, colaSube: 0.15, colaGrosor: 0.8, cabeza: 1.2 },
};

/** el cuerpo del animal de lado (perfil): un manchón horizontal simétrico con panza clara.
 *  Simétrico a propósito: la misma textura sirve desde cualquier lado (el giro lo da la escena). */
export const texCuerpoAnimal = (nombre: string, a: Aspecto) => {
  const k = `animal|${nombre}`;
  const ya = cuerpos.get(k);
  if (ya) return ya;
  const an = a.animal!;
  const d = MEDIDAS_ANIMAL[an.especie];
  const pelaje = an.pelaje ?? a.piel ?? "#c98d5a";
  const claro = an.claro ?? "#f2e8d8";
  const P = 1000; // píxeles por metro
  const W = Math.round((d.largo + 0.26) * P);
  const H = Math.round((d.alto + 0.3) * P);
  const tx = lienzo(W, H, (c) => {
    const r = azar(semillaDe(nombre) ^ 0xa71);
    // x = a lo largo del cuerpo (0 = centro), y = altura desde el suelo; el lienzo cubre el plano entero
    const B = (x: number, y: number): P => [W / 2 + x * P, H - y * P];
    const caja = { x: 0, y: 0, w: W, h: H };
    const rx = d.largo * 0.44 * P;
    const ry = d.alto * 0.4 * P;
    const cy = d.cadera * 0.68 + ry / P; // el borde de abajo queda a ~0.68 de la cadera (las patas asoman debajo)
    const torso = mancha(B(0, cy)[0], B(0, cy)[1], rx, ry, r, 2.9, 0.02);
    rellenoPintado(c, torso, pelaje, caja);
    // panza más clara, recortada al torso
    c.save();
    camino(c, torso);
    c.clip();
    const panza = mancha(B(0, cy - (ry / P) * 0.42)[0], B(0, cy - (ry / P) * 0.42)[1], rx * 0.74, ry * 0.62, r, 2.4, 0.05);
    rellenoPintado(c, panza, claro, caja);
    // lomo rayado del gato
    if (an.especie === "gato") {
      c.globalAlpha = 0.5;
      for (let i = -1; i <= 1; i++) {
        pincel(c, bez(B(i * d.largo * 0.14, cy + (ry / P) * 0.8), B(i * d.largo * 0.14 + 0.02, cy + (ry / P) * 0.5), B(i * d.largo * 0.14 - 0.02, cy + (ry / P) * 0.25), 14), P * 0.018, "#3a3430", r, 0.3);
      }
      c.globalAlpha = 1;
    }
    c.restore();
    contorno(c, torso, P * 0.026, r);
  });
  cuerpos.set(k, tx);
  return tx;
};
