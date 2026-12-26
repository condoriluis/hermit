import * as THREE from "three";
import { FICHA } from "./ficha";

/**
 * Estudio Stickman · utilidades comunes (2 dic 2026, YT 36).
 * Todo se calcula a partir de `t` (segundos): el mismo fotograma siempre da la misma imagen.
 */

export const FPS = 30;
/** El cuadro: vertical, o apaisado si la ficha dice `formato: "horizontal"` (la cámara y los subtítulos se componen aparte). */
export const HORIZONTAL = FICHA.formato === "horizontal";
export const [W, H] = HORIZONTAL ? [1920, 1080] : [1080, 1920];

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0→1 entre a y b, con entrada y salida suaves */
export const suave = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
/** salida rápida y llegada lenta (para cosas que entran) */
export const sale = (t: number, a: number, b: number) => 1 - Math.pow(1 - clamp((t - a) / (b - a)), 3);
/** «pop» con un pequeño rebote al final (0 antes de a, 1 al acabar) */
export const pop = (t: number, a: number, d = 0.45) => {
  const x = clamp((t - a) / d);
  return x <= 0 ? 0 : 1 + Math.sin(x * Math.PI) * 0.16 * (1 - x) - Math.pow(1 - x, 3);
};
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** caída con rebotes desde altura h0 (g en u/s²). Devuelve la altura en el instante tt (tt=0 empieza a caer). */
export const caida = (tt: number, h0: number, g = 22, rest = 0.42, botes = 3) => {
  if (tt <= 0) return h0;
  let t0 = Math.sqrt((2 * h0) / g);
  if (tt < t0) return h0 - 0.5 * g * tt * tt;
  let v = g * t0 * rest;
  let tAcum = t0;
  for (let i = 0; i < botes; i++) {
    const dur = (2 * v) / g;
    if (tt < tAcum + dur) {
      const u = tt - tAcum;
      return v * u - 0.5 * g * u * u;
    }
    tAcum += dur;
    v *= rest;
  }
  return 0;
};
/** instante de cada contacto con el suelo de `caida` (para el sonido) */
export const contactos = (h0: number, g = 22, rest = 0.42, botes = 3) => {
  const out: { t: number; fuerza: number }[] = [];
  let t0 = Math.sqrt((2 * h0) / g);
  out.push({ t: t0, fuerza: 1 });
  let v = g * t0 * rest;
  let acum = t0;
  for (let i = 0; i < botes; i++) {
    acum += (2 * v) / g;
    out.push({ t: acum, fuerza: Math.pow(rest, i + 1) });
    v *= rest;
  }
  return out;
};

export type V3 = [number, number, number];
export const v3 = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);

/**
 * Mundo: cada sala se construye en coordenadas LOCALES (la cámara mira desde +z, la sala se abre hacia +z)
 * y se gira 90° para que todas se abran hacia +x. Así las salas quedan en fila a lo largo de −z
 * y la cámara pasa de una a otra con un travelling lateral, sin cortes.
 */
export const SALAS = {
  tuCocina: 30,
  hangar: -0,
  cocina: -30,
  taller: -60,
  calle: -90,
  hospital: -120,
  dormitorio: -150,
  oficina: -180,
  barraca: -210,
  almacen: -240,
  avenida: -270,
  juzgado: -300,
  escuela: -330,
  despacho: -360,
  tienda: -390,
  carretera: -420,
  casaVigilante: -450,
} as const;
export type Sala = keyof typeof SALAS;
/** de coordenadas locales de una sala a coordenadas del mundo */
export const enSala = (sala: Sala, p: V3): THREE.Vector3 => new THREE.Vector3(p[2], p[1], SALAS[sala] - p[0]);
export const ROT_SALA = Math.PI / 2;

/** Textura de lienzo (carteles, suelos, caras). Se crea una vez. */
export const lienzo = (w: number, h: number, dibuja: (c: CanvasRenderingContext2D) => void, repetir?: [number, number]) => {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  dibuja(c);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  if (repetir) {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(repetir[0], repetir[1]);
  }
  return tx;
};
