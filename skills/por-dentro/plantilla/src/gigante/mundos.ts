/** Los gigantes que hay y cómo se pinta un cuadro de cada uno. */
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import type { Vistazo } from "../mundo/escena.ts";
import { Ascensor, VISTAS as ASCENSOR } from "./ascensor.ts";
import type { Gigante, Vistas } from "./base.ts";
import { Edificio, VISTAS as EDIFICIO } from "./edificio.ts";
import { encuadra, type Cual, type Plano } from "./plan.ts";
import { Puente, VISTAS as PUENTE } from "./puente.ts";

type Clase = new (lienzo: HTMLCanvasElement, w: number, h: number, letra: Font) => Gigante;
const TODOS: Record<Cual, { clase: Clase; vistas: Vistas<never> }> = {
  puente: { clase: Puente, vistas: PUENTE },
  ascensor: { clase: Ascensor, vistas: ASCENSOR },
  edificio: { clase: Edificio, vistas: EDIFICIO },
};
export const claseDe = (c: Cual) => TODOS[c].clase;
export const vistasDe = (c: Cual) => TODOS[c].vistas as unknown as Vistas<Gigante>;
/** Las que cortan el suelo o van entre cuatro paredes, sin lo de fuera. */
const SIN_FUERA = new Set(["roca", "fondo", "choque", "puerta", "llegada", "duda", "oficina", "capas", "aisladores", "ondas", "foso", "zapatos"]);

/** Pone la vista de `p` a los `t` segundos de empezar y devuelve desde dónde se mira. `T`: los del video. */
export function pon(m: Gigante, cual: Cual, p: Plano, t: number, T: number, ancho: number, alto: number): Vistazo {
  m.vacia(SIN_FUERA.has(p.vista));
  const v = vistasDe(cual)[p.vista]({ m, t, T, valor: p.valor ?? 1, estados: p.estados ?? {} });
  return { ...v, cam: encuadra(v.cam, p, ancho, alto, v.ancha, v.gira), hora: p.hora ?? v.hora, clima: p.clima ?? v.clima };
}
