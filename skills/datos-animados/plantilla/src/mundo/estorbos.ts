/**
 * Lo que se encima en un video del mundo, medido con sus cámaras de verdad: una cara, unas manos o una cifra donde van los
 * subtítulos, una cifra sobre el título o dos planos seguidos iguales. Lo usan `hacer.py` (`scripts/estorbos.mjs`) y las pruebas.
 */
import { ocupa, proyecta, rincones, type Recuadro, type V3 } from "./encuadre.ts";
import { Plan, type Doc, type Toma } from "./plan.ts";
import { letrasDe } from "./puestas.ts";

/** Hasta dónde llegan hacia abajo las manos de cada gesto, en metros de alguien de 1,76: las que cuelgan a un lado no cuentan. */
const MANOS: Record<string, number> = { sorpresa: 1.24, preocupa: 1.44, celebra: 1.46, abanica: 1.14, piensa: 0.94, senala: 1.1, pie: 1.2, anda: 1.2, prende: 1 };

/** Lo más que se queda un encuadre, en cuadros: tres segundos. */
export const QUIETO = 90;

export type Estorbo = { toma: number; plano: number; f: number; que: "cara" | "manos" | "cifra" | "pies" | "titulo" | "repetido" | "largo"; cuanto: number };

export function estorbos(doc: Doc, ancho: number, alto: number, duracion: number): Estorbo[] {
  const plan = new Plan(doc, ancho, alto, duracion);
  const aspecto = ancho / alto;
  const fuera: Estorbo[] = [];
  doc.tomas.forEach((t: Toma, k) => {
    if (t.velo) return;
    const banda = plan.linea(t) * alto + 14;
    t.planos.forEach((p, i) => {
      const fin = (t.planos[i + 1]?.f0 ?? t.f1) - 1;
      const suma = (f: number, que: Estorbo["que"], cuanto: number) => { if (!fuera.some((x) => x.toma === k && x.plano === i && x.que === que)) fuera.push({ toma: k, plano: i, f, que, cuanto: Math.round(cuanto) }); };
      const antes = t.planos[i - 1];
      const titulos = (p.textos ?? t.textos).filter(([, y, , h]) => y + h < alto * 0.6);
      const igual = (c: "tipo" | "grupo" | "vista" | "gente") => antes?.[c] === p[c];
      if (antes && (t.gesto || t.puesta || t.gigante) && igual("tipo") && igual("grupo") && igual("vista") && igual("gente")) suma(p.f0, "repetido", 0);
      if (fin + 1 - p.f0 > QUIETO) suma(p.f0, "largo", fin + 1 - p.f0);
      const llega = 16;
      for (const f of [p.f0 + Math.min(llega, Math.floor((fin - p.f0) / 2)), Math.max(p.f0 + Math.min(llega, fin - p.f0), Math.round((p.f0 + fin) / 2)), fin]) {
        const e = plan.en(f);
        const baja = (q: V3) => proyecta(e.cam, q, aspecto).y * alto;
        for (const q of e.gente) {
          const v = proyecta(e.cam, [q.x, q.y + 1.4 * q.s, q.z], aspecto);
          // A quien se ve a medias por la orilla no se le mira.
          if (v.lejos < 0.3 || v.x < 0.03 || v.x > 0.97) continue;
          if (baja([q.x, q.y + 1.22 * q.s, q.z]) > banda) suma(f, "cara", baja([q.x, q.y + 1.22 * q.s, q.z]) - banda);
          else if (baja([q.x, q.y + MANOS[q.gesto] * q.s, q.z]) > banda) suma(f, "manos", baja([q.x, q.y + MANOS[q.gesto] * q.s, q.z]) - banda);
        }
        const letras: V3[][] = [];
        const foco = p.grupo ?? -1;
        if (t.puesta) for (const r of letrasDe(t.puesta, foco, p.vista).renglones) { letras.push(rincones([r.x, r.y, r.z], r.ancho, r.alto, 0.1, r.ry)); }
        else if (e.letras.length && e.gente.length) letras.push(e.letras.flatMap((l) => rincones([l.x + 0.3 * l.k, l.y, l.z], 0.6 * l.k, 0.72 * l.k, 0.1, l.ry)));
        const cajas: Recuadro[] = letras.map((ps) => ocupa(e.cam, ps, aspecto));
        for (const c of cajas) {
          if (c.y1 * alto > banda) suma(f, "cifra", c.y1 * alto - banda);
          for (const [x, y, w, h] of titulos) if (c.x1 * ancho > x && c.x0 * ancho < x + w && c.y0 * alto < y + h - 4 && c.y1 * alto > y) suma(f, "titulo", y + h - c.y0 * alto);
        }
      }
    });
  });
  return fuera;
}
