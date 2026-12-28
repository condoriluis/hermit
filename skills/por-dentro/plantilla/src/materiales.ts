/** De qué está hecha cada pieza. Los números son de la luz que devuelve cada cosa; el grano se dibuja en el sombreador. */
export type Material = {
  color: string;
  metal: number;
  aspero: number;
  /** El acabado: `liso`, `cepillado` (rayas finas), `fundido` (grano de arena), `carne` (vetas), `veta` (madera). */
  acabado: "liso" | "cepillado" | "fundido" | "carne" | "veta" | "torneado";
  /** Cuánto se nota el acabado. */
  grano: number;
  /** Los cantos, gastados por el uso: más claros y pulidos (de 0 a 1). */
  gasto?: number;
  /** El color de su corte, si por dentro es de otro. */
  dentro?: string;
  barniz?: number;
  /** Deja pasar la luz: de 0 (nada) a 1. */
  claro?: number;
};
export const MATERIALES: Record<string, Material> = {
  laton: { color: "#d9a441", metal: 1, aspero: 0.27, acabado: "cepillado", grano: 0.5, gasto: 0.8 },
  "laton-pulido": { color: "#e3b04b", metal: 1, aspero: 0.14, acabado: "torneado", grano: 0.25 },
  bronce: { color: "#b0713a", metal: 1, aspero: 0.3, acabado: "fundido", grano: 0.3 },
  cobre: { color: "#d87a52", metal: 1, aspero: 0.22, acabado: "torneado", grano: 0.3 },
  acero: { color: "#c3c8cf", metal: 1, aspero: 0.24, acabado: "torneado", grano: 0.35 },
  "acero-cepillado": { color: "#b4b9c0", metal: 1, aspero: 0.34, acabado: "cepillado", grano: 0.8 },
  cromo: { color: "#dfe3e8", metal: 1, aspero: 0.08, acabado: "liso", grano: 0 },
  "acero-azulado": { color: "#3e5f93", metal: 1, aspero: 0.2, acabado: "liso", grano: 0.1 },
  hierro: { color: "#54585f", metal: 0.55, aspero: 0.52, acabado: "fundido", grano: 0.9, dentro: "#a4a9b0" },
  aluminio: { color: "#8d9299", metal: 0.95, aspero: 0.44, acabado: "fundido", grano: 0.6, dentro: "#c3c7cc" },
  "acero-oscuro": { color: "#565b63", metal: 1, aspero: 0.3, acabado: "torneado", grano: 0.3 },
  oro: { color: "#f0bb4e", metal: 1, aspero: 0.2, acabado: "liso", grano: 0.1 },
  esmalte: { color: "#a31a14", metal: 0, aspero: 0.32, acabado: "liso", grano: 0.1, dentro: "#a9adb3", barniz: 0.6 },
  plastico: { color: "#23262b", metal: 0, aspero: 0.42, acabado: "fundido", grano: 0.25 },
  goma: { color: "#1c1d1f", metal: 0, aspero: 0.78, acabado: "fundido", grano: 0.4 },
  ceramica: { color: "#f1eee7", metal: 0, aspero: 0.18, acabado: "liso", grano: 0.05, barniz: 1 },
  vidrio: { color: "#dcebf2", metal: 0, aspero: 0.05, acabado: "liso", grano: 0, claro: 0.82 },
  madera: { color: "#8a5a34", metal: 0, aspero: 0.55, acabado: "veta", grano: 0.9 },
  rubi: { color: "#c2183f", metal: 0, aspero: 0.08, acabado: "liso", grano: 0, barniz: 1 },
  musculo: { color: "#a8342f", metal: 0, aspero: 0.4, acabado: "carne", grano: 1, dentro: "#c4564c", barniz: 0.8 },
  arteria: { color: "#c8453b", metal: 0, aspero: 0.36, acabado: "carne", grano: 0.4, dentro: "#e08a78", barniz: 0.8 },
  vena: { color: "#55679b", metal: 0, aspero: 0.38, acabado: "carne", grano: 0.4, dentro: "#8f9cc4", barniz: 0.8 },
  tejido: { color: "#e6c3a5", metal: 0, aspero: 0.45, acabado: "carne", grano: 0.4, barniz: 0.6 },
  grasa: { color: "#e3b566", metal: 0, aspero: 0.4, acabado: "fundido", grano: 0.6, barniz: 0.7 },
  hueso: { color: "#eadfc8", metal: 0, aspero: 0.5, acabado: "fundido", grano: 0.6 },
};

/** Hasta qué altura se ve una pieza que aparece en la lámina: el borde sube desde abajo. */
export const barrido = (min: number, max: number, ve: number) => {
  const aire = 0.1 + (max - min) * 0.04;
  return min - aire + (max - min + 2 * aire) * ve;
};
/** Lo conocido (la tarjeta y su chip, la moneda y su centro) es una sola cosa: su borde es uno, el de todo junto. */
export function juntas(altos: Record<string, [number, number]>): Record<string, [number, number]> {
  const suyos = Object.entries(altos).filter(([id]) => id.split("-")[0] === "escala");
  const todo: [number, number] = [Math.min(...suyos.map(([, a]) => a[0])), Math.max(...suyos.map(([, a]) => a[1]))];
  return { ...altos, ...Object.fromEntries(suyos.map(([id]) => [id, todo])) };
}
