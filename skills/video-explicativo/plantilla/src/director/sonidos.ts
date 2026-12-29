// Los sonidos de un video con `aspecto`: cada uno sale de lo que pasa en su momento (algo cae en su sitio, una cifra corre,
// una foto se toma, un botón dice que no, algo se apaga, la cámara cruza a otra zona…), y uno que se repite va cambiando de
// toma. Los archivos los hizo scripts/sonidos.py. Un video de antes sigue con los tres de siempre (`SONIDOS`, en guion.ts).
//
// `EFECTOS` es lo que suena y lo que se declara en el Editor: el archivo, el cuadro en que entra y su volumen, ya resueltos.
import { ASPECTO } from "../aspecto";
import { cifraDe } from "../idioma";
import { FPS } from "../tema";
import { en } from "../tiempo";
import { ACTUA_EL_GANCHO, CANAL, conTarjeta, PASOS, REMATES, TOMAS, LARGA_V, VISITAS, GUION, type Paso } from "./guion";

type Suceso = "asienta" | "brota" | "papel" | "tecla" | "cambia" | "viaje" | "cuenta" | "trazo" | "foto" | "niega" | "apaga" | "remate" | "choque" | "capitulo" | "cierre";
/** De cada suceso: su archivo en `public/sfx` (sin el número de la toma), cuántas tomas tiene, su volumen bajo la voz y cuántos cuadros antes entra (para que su golpe caiga a tiempo). */
export const SUCESOS: Record<Suceso, { archivo: string; tomas: number; volumen: number; antes?: number }> = {
  asienta: { archivo: "golpe", tomas: 3, volumen: 0.3 },
  brota: { archivo: "pop_gota", tomas: 2, volumen: 0.24 },
  papel: { archivo: "papel", tomas: 2, volumen: 0.3 },
  tecla: { archivo: "click_suave", tomas: 2, volumen: 0.3 },
  cambia: { archivo: "interruptor", tomas: 2, volumen: 0.22 },
  viaje: { archivo: "whoosh_aire", tomas: 3, volumen: 0.2, antes: 4 },
  cuenta: { archivo: "tick_cuenta", tomas: 1, volumen: 0.22 },
  trazo: { archivo: "deslize", tomas: 1, volumen: 0.26 },
  foto: { archivo: "obturador", tomas: 1, volumen: 0.28 },
  niega: { archivo: "bleep", tomas: 1, volumen: 0.26 },
  apaga: { archivo: "sweepdown", tomas: 1, volumen: 0.24 },
  remate: { archivo: "hit", tomas: 3, volumen: 0.3 },
  choque: { archivo: "impact", tomas: 1, volumen: 0.3 },
  // Su golpe cae a 1.05 s: la cámara llega al letrero.
  capitulo: { archivo: "riser", tomas: 1, volumen: 0.32, antes: 4 },
  cierre: { archivo: "cierre", tomas: 1, volumen: 0.28 },
};

/** Lo que pasa en un paso, en su orden de importancia. */
const pasa = (p: Paso, entradas: Set<number>): { f: number; s: Suceso }[] => {
  const fuera: { f: number; s: Suceso }[] = [];
  const t = conTarjeta(p) ? p.tarjeta : undefined;
  if (p.pose && REMATES.has(p.pose) && p.i > 0) fuera.push({ f: p.desde, s: "remate" });
  if (p.cosa && entradas.has(p.desde)) fuera.push({ f: p.desde, s: GUION.cosas[p.cosa].icono ? "brota" : "asienta" });
  if (p.gris) fuera.push({ f: p.desde + 2, s: "apaga" });
  else if (p.anima && !entradas.has(p.desde)) fuera.push({ f: p.desde + 1, s: "cambia" });
  // El gancho entra con su cosa ya puesta, y un poco después le pasa lo suyo.
  else if (p.anima && p.i === 0 && ACTUA_EL_GANCHO) fuera.push({ f: ACTUA_EL_GANCHO, s: "cambia" });
  switch (t?.tipo) {
    case "cifra":
      fuera.push({ f: p.desde + 2, s: cifraDe(t).corre ? "cuenta" : "papel" });
      break;
    case "imagen":
      fuera.push({ f: p.desde + 1, s: "foto" });
      break;
    case "prueba":
      fuera.push({ f: p.desde, s: "papel" }, { f: t.subraya ? en(t.subraya) : p.desde + 14, s: "trazo" });
      break;
    case "boton":
      fuera.push({ f: p.desde, s: "tecla" });
      if (t.no) fuera.push({ f: Math.max(en(t.no), p.desde + 12), s: "niega" });
      break;
    case "versus":
      fuera.push({ f: p.desde + 3, s: "choque" });
      break;
    case undefined:
      break;
    default:
      fuera.push({ f: p.desde, s: "papel" });
  }
  return fuera;
};

const MINUTO = 60 * FPS;
/** Cuántos efectos caben en un minuto cualquiera, y cuántos cuadros pasan entre dos del mismo suceso. */
export const POR_MINUTO = LARGA_V ? 12 : 18;
const DEL_MISMO = LARGA_V ? 8 * FPS : 12;
/** Cuando no caben todos, el orden en que se quedan. */
const IMPORTA: Suceso[] = ["capitulo", "cierre", "niega", "cuenta", "foto", "trazo", "choque", "remate", "papel", "asienta", "brota", "apaga", "tecla", "cambia", "viaje"];

export type Efecto = { f: number; s: string; volumen: number };
export const EFECTOS: Efecto[] = (() => {
  if (!ASPECTO) return [];
  const van: { f: number; s: Suceso }[] = [];
  const entradas = new Set(Object.values(VISITAS).flatMap((vs) => vs.map((v) => v.desde)));
  for (const p of PASOS) {
    if (p.letrero !== undefined) van.push({ f: p.letrero, s: "capitulo" });
    van.push(...pasa(p, entradas));
  }
  if (CANAL) van.push({ f: CANAL.pero, s: "cierre" }, { f: CANAL.unete + 4, s: "tecla" });
  let antes: number[] | null = null;
  for (const t of TOMAS) {
    const c = t.cosas[0].p;
    // Donde ya suena el capítulo o el cierre, el viaje sobra.
    if (antes && Math.hypot(c[0] - antes[0], c[2] - antes[2]) > 3 && !van.some((x) => (x.s === "capitulo" || x.s === "cierre") && Math.abs(x.f - t.en) < 30)) van.push({ f: t.en, s: "viaje" });
    antes = c;
  }
  // Dos a la vez como mucho, y nunca dos del mismo: lo demás se amontona debajo de la voz. Y un tope por minuto: diez
  // minutos con un efecto cada dos segundos cansan. Se quedan los que cuentan algo; el viaje y el cambio, si caben.
  const quedan: typeof van = [];
  for (const x of van.sort((p, q) => IMPORTA.indexOf(p.s) - IMPORTA.indexOf(q.s) || p.f - q.f)) {
    if (quedan.filter((q) => Math.abs(q.f - x.f) < 6).length >= 2 || quedan.some((q) => q.s === x.s && Math.abs(q.f - x.f) < DEL_MISMO)) continue;
    const con = [...quedan.map((q) => q.f), x.f];
    if (con.every((de) => de > x.f || x.f >= de + MINUTO || con.filter((f) => f >= de && f < de + MINUTO).length <= POR_MINUTO)) quedan.push(x);
  }
  quedan.sort((p, q) => p.f - q.f);
  const vez: Partial<Record<Suceso, number>> = {};
  return quedan.map(({ f, s }) => {
    const { archivo, tomas, volumen, antes: a = 0 } = SUCESOS[s];
    const k = (vez[s] = (vez[s] ?? 0) + 1);
    return { f: Math.max(0, f - a), s: tomas > 1 ? `${archivo}-${((k - 1) % tomas) + 1}` : archivo, volumen };
  });
})();
