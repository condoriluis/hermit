import { DATOS } from "./catalogo/lugares";
import { FPS, H, W, enSala, type Sala } from "./base";
import { FICHA } from "./ficha";
import { PLANOS, TT, camara, sujetos } from "./mundo";
import { PALABRAS } from "./palabras";

/**
 * Estudio Stickman · CUADROS SIN NADIE. Recorre el video con su cámara de verdad, sin dibujar nada, y dice dónde no hay a
 * quién mirar: ni el sujeto del plano ni ningún personaje. Lo corre `plan.py` antes de dibujar.
 *
 * Un latigazo entre dos lugares deja un par de cuadros vacíos y está bien. Más que eso, o justo cuando empieza una frase,
 * el espectador se queda sin saber a quién mira. Es cosa de encuadre: no sabe si algo se pone delante (eso lo ve el revisor).
 */
/** lo más que puede durar un vacío (cuadros) y lo que se mira desde que arranca cada frase o cada plano */
const VACIO = Math.round(0.2 * FPS), ARRANQUE = 3;
/** cuánto alto de pantalla ocupa, como poco, una cara que se ve (de 0 a 1) */
const CHICA = 0.022;
/** un plano `general` sin nadie más largo que esto es una postal */
const POSTAL = 1;

export type Vacio = { a: number; b: number; plano: number; frase: boolean };

/** un personaje guardado detrás del decorado no cuenta: más lejos que esto de lo que se mira (veces), no se le ve */
const DETRAS = 1.5;
/** el gancho: en el primer segundo alguien ocupa, de la cabeza a los pies, al menos esta parte del alto del cuadro */
const GANCHO = 1 / 3;

const personas = (FICHA.actores ?? []).map((a) => ({ id: a.id, sala: DATOS[a.lugar ?? FICHA.lugar].sala as Sala }));

/** quiénes salen en el cuadro en el segundo t: el sujeto del plano (o del que se deja) y los personajes de ese lugar */
const enCuadro = (t: number): { ids: string[]; plano: number } | null => {
  const c = camara(t), pl = c.plano;
  if ("libre" in pl) return null;
  const f = c.look.clone().sub(c.pos).normalize(), tan = Math.tan(((c.fov / 2) * Math.PI) / 180), sala = pl.sala as Sala, lejos = c.look.distanceTo(c.pos) * DETRAS;
  const llano = Math.hypot(f.x, f.z) || 1, r = { x: -f.z / llano, z: f.x / llano };
  const mira = [pl.sujeto, pl.con].filter((x): x is string => !!x);
  const ant = PLANOS[c.indice - 1];
  if (c.llegando && ant && !("libre" in ant) && ant.sala === sala) mira.push(...[ant.sujeto, ant.con].filter((x): x is string => !!x));
  const ids = [...new Set([...mira, ...personas.filter((p) => p.sala === sala).map((p) => p.id)])];
  return { plano: c.indice + 1, ids: ids.filter((id) => {
    const s = sujetos(sala, id, t), q = enSala(sala, s.p).sub(c.pos), z = q.dot(f);
    if (z < 0.3 || (z > lejos && !mira.includes(id))) return false;
    // el alto de la cámara: perpendicular a donde mira y a su derecha
    const x = (q.x * r.x + q.z * r.z) / (z * tan * (W / H)), y = (q.y * llano - (q.x * f.x + q.z * f.z) * (f.y / llano)) / (z * tan);
    return Math.abs(x) < 0.88 && Math.abs(y) < 0.92 && (!s.cuerpo || s.cuerpo.cara / (z * tan) > CHICA);
  }) };
};

/** cuándo arranca cada frase: tras un signo que la cierra */
const frases = () => PALABRAS.filter((_, i) => i === 0 || /[.!?…:]["»”)]*$/.test(PALABRAS[i - 1][0])).map((w) => w[1]);

/** cuánto del alto del cuadro ocupa, en el primer segundo, el personaje más grande del primer plano. `null` si abre con una cosa */
const arranque = (): number | null => {
  const pl = PLANOS[0];
  if (!pl || "libre" in pl) return null;
  const ids = [pl.sujeto, pl.con].filter((x): x is string => personas.some((p) => p.id === x));
  if (!ids.length) return null;
  const hasta = Math.min(1, PLANOS[1]?.t ?? 1);
  let mayor = 0;
  for (let t = 0; t < hasta; t += 0.1) {
    const c = camara(t), f = c.look.clone().sub(c.pos).normalize(), tan = Math.tan(((c.fov / 2) * Math.PI) / 180);
    for (const id of ids) {
      const s = sujetos(pl.sala as Sala, id, t);
      if (s.cuerpo) mayor = Math.max(mayor, (s.p[1] + s.cuerpo.cara - s.cuerpo.pisa[1]) / (2 * tan * enSala(pl.sala as Sala, s.p).sub(c.pos).dot(f)));
    }
  }
  return mayor;
};

/** `lejos`: lo que ocupa quien abre el video, si es poco para enganchar */
export const vacios = (): { huecos: Vacio[]; postales: number[]; lejos: number | null } => {
  const fin = Math.round(TT.FIN * FPS), cuadros = Array.from({ length: fin }, (_, f) => enCuadro(f / FPS));
  const arranca = new Set([...frases(), ...PLANOS.map((p) => p.t)].flatMap((s) => Array.from({ length: ARRANQUE }, (_, n) => Math.ceil(s * FPS - 1e-6) + n)));
  const huecos: Vacio[] = [];
  for (let f = 0; f < fin; f++) {
    if (!cuadros[f] || cuadros[f]!.ids.length) continue;
    let g = f, frase = false;
    for (; g < fin && cuadros[g] && !cuadros[g]!.ids.length; g++) frase ||= arranca.has(g);
    if (frase || g - f > VACIO) huecos.push({ a: f / FPS, b: g / FPS, plano: cuadros[f]!.plano, frase });
    f = g;
  }
  const gente = new Set(personas.map((p) => p.id));
  const postales = PLANOS.flatMap((p, i) => {
    const b = PLANOS[i + 1]?.t ?? TT.FIN;
    if ("libre" in p || p.tipo !== "general" || b - p.t <= POSTAL) return [];
    const suyos = cuadros.slice(Math.ceil(p.t * FPS), Math.floor(b * FPS));
    return suyos.filter((c) => c?.ids.some((id) => gente.has(id))).length < suyos.length / 3 ? [i + 1] : [];
  });
  const abre = arranque();
  return { huecos, postales, lejos: abre !== null && abre < GANCHO ? abre : null };
};
