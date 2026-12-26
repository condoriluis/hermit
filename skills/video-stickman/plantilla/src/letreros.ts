import { DATOS } from "./catalogo/lugares";
import { huellaDeCapa, type Edicion } from "./edicion";
import { FICHA } from "./ficha";
import { LANG } from "./idioma";

/**
 * LETREROS · los textos pintados en el decorado (la tienda, la señal, la pizarra). Cada lugar trae los suyos en los dos
 * idiomas (`rotulos` de catalogo/lugares.ts); la ficha los cambia con `rotulos`, y el usuario, en el Editor: cada lugar
 * con letreros declara una tarjeta editable, y el cambio llega aquí por `public/edicion.json` (`capas`).
 */
const lugares = [...new Set([FICHA.lugar, ...(FICHA.otros ?? [])])];

/** Los textos de la ficha, con su nombre entero: `cafe` vale como `avenida.cafe` si solo un lugar tiene ese letrero. */
const TEXTOS: Record<string, string> = {};
for (const n of lugares) for (const [id, r] of Object.entries(DATOS[n]?.rotulos ?? {})) TEXTOS[`${n}.${id}`] = LANG === "en" ? r.en : r.es;
for (const [clave, v] of Object.entries(FICHA.rotulos ?? {})) {
  const suyos = Object.hasOwn(TEXTOS, clave) ? [clave] : Object.keys(TEXTOS).filter((k) => k.endsWith(`.${clave}`));
  if (suyos.length !== 1)
    throw new Error(`src/ficha.ts: \`rotulos\` nombra «${clave}», ${suyos.length ? `y lo tienen varios lugares: escribe ${suyos.join(" o ")}` : `que no está en sus lugares. Los que hay: ${Object.keys(TEXTOS).join(", ") || "ninguno"}`}.`);
  TEXTOS[suyos[0]] = typeof v === "string" ? v : v.texto;
}
export { TEXTOS };

const escribir = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
export type CapaLetreros = { id: string; f0: number; f1: number; html: string; pieza: "tarjeta"; editable: true; lugar: string };

/** Una tarjeta por lugar con letreros, desde su primer plano hasta el último: cada renglón es un campo del Editor. */
export const capasDeLetreros = (planos: { sala?: string }[], escenas: { f0: number; f1: number }[]): CapaLetreros[] =>
  lugares.flatMap((lugar) => {
    const suyas = escenas.filter((_, i) => planos[i].sala === DATOS[lugar]?.sala);
    const html = Object.entries(TEXTOS)
      .filter(([k, v]) => k.startsWith(`${lugar}.`) && v.trim())
      .flatMap(([k, v]) => v.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => `<span data-rotulo="${k}">${escribir(l)}</span>`))
      .join("");
    if (!suyas.length || !html) return [];
    return [{ id: `rotulos-${lugar}`, f0: Math.min(...suyas.map((e) => e.f0)), f1: Math.max(...suyas.map((e) => e.f1)), html, pieza: "tarjeta" as const, editable: true as const, lugar }];
  });

const cuadro = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);
/**
 * Los letreros en el cuadro `f`, con lo que el Editor les cambió: `null` = no se ve (fuera del tramo que puso el
 * usuario). Un cambio hecho sobre otra versión de los letreros (su `huella` no es la de ahora) no se aplica.
 */
export const letrerosEn = (capas: CapaLetreros[], ed: Edicion, f: number): Record<string, string | null> => {
  const out: Record<string, string | null> = { ...TEXTOS };
  for (const c of capas) {
    const o = ed.capas && Object.hasOwn(ed.capas, c.id) ? ed.capas[c.id] : undefined;
    if (!o || typeof o !== "object" || o.huella !== huellaDeCapa(c.pieza, c.html, c.f0, c.f1)) continue;
    const claves = [...c.html.matchAll(/data-rotulo="([^"]+)"/g)].map((m) => m[1]);
    // un letrero de un solo renglón llega como `texto`; los demás, en `textos`, uno por renglón
    const nuevos: unknown[] = Array.isArray(o.textos) ? o.textos : claves.length === 1 ? [o.texto] : [];
    if (nuevos.some((t) => typeof t === "string")) {
      const viejos = claves.map((k, i) => TEXTOS[k].split("\n").map((l) => l.trim()).filter(Boolean)[i - claves.indexOf(k)]);
      const lineas: Record<string, string[]> = {};
      claves.forEach((k, i) => (lineas[k] ??= []).push(typeof nuevos[i] === "string" ? (nuevos[i] as string) : viejos[i]));
      for (const [k, l] of Object.entries(lineas)) out[k] = l.join("\n");
    }
    const f0 = cuadro(o.f0) ?? c.f0, f1 = cuadro(o.f1) ?? c.f1;
    if (f1 > f0 && (f0 !== c.f0 || f1 !== c.f1) && (f < f0 || f >= f1)) for (const k of claves) out[k] = null;
  }
  return out;
};
