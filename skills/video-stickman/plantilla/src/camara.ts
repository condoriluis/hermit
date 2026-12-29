import * as THREE from "three";
import { HORIZONTAL, H, Sala, V3, W, clamp, enSala, mix } from "./base";
import { APAISADO as TUMBADO, VERTICAL as DE_PIE } from "./cuadro";
import { encuadraPareja } from "./pareja";

/**
 * Estudio Stickman · CÁMARA POR PLANOS (v2, 2 dic 2026).
 *
 * Nadie escribe coordenadas de cámara: cada plano dice A QUIÉN se mira y CÓMO,
 * igual que en un guion de rodaje («primer plano del ingeniero, desde la izquierda, acercándose»).
 * La cámara se coloca sola para que la cara quede en el tercio de arriba y, si cabe, los pies encima de los subtítulos.
 * De un plano a otro nunca pasa por donde no hay nadie: cada plano empieza con su sujeto en el cuadro (`vacios.ts` lo mira).
 */

export type TipoPlano = "general" | "entero" | "medio" | "primer" | "detalle" | "dron";
export type Angulo = "frente" | "izq" | "dcha" | "perfilIzq" | "perfilDcha" | "espalda";
export type Altura = "normal" | "bajo" | "alto";
export type Mov = "acercar" | "alejar" | "rodearIzq" | "rodearDcha" | "subir" | "bajar" | "quieto";
export type Entrada = "deslizar" | "barrido" | "corte";

export type Plano = {
  /** segundo en el que empieza (sale de palabras.ts) */
  t: number;
  sala: Sala;
  /** a quién se mira: un actor («ingeniero») o un objeto («cubo») de esa sala */
  sujeto: string;
  /** con quién (o con qué) comparte el cuadro: la cámara se pone para que quepan los dos, lo más cerca que se pueda */
  con?: string;
  tipo: TipoPlano;
  angulo?: Angulo;
  altura?: Altura;
  mov?: Mov;
  /** cómo se llega a este plano desde el anterior (por defecto: barrido entre salas; dentro de la sala, deslizar si a quien se va ya se le ve, y si no, corte) */
  entrada?: Entrada;
  /** cuánto dura la llegada (s) */
  llegada?: number;
  /** solo en horizontal: en qué lado queda. Sin decirlo, un personaje deja el aire hacia donde mira y un objeto va al centro */
  lado?: "izq" | "centro" | "dcha";
  /** qué hecho de `fuentes/investigacion.md` cuenta este plano («H3»), si cuenta uno: lo mira `plan.py` */
  hecho?: string | string[];
};
/** Plano libre (vista de maqueta desde muy arriba): posición y mirada en coordenadas del MUNDO */
export type PlanoLibre = { t: number; libre: { pos: V3; look: V3; fov?: number }; entrada?: Entrada; llegada?: number; sujeto?: string };
export type PlanoCualquiera = Plano | PlanoLibre;

/** Lo que la cámara necesita saber de un sujeto en el instante t (coordenadas de la sala) */
export type InfoSujeto = {
  /** punto a encuadrar: el centro de la cabeza (actores) o del objeto */
  p: V3;
  /** hacia dónde mira el sujeto (radianes, 0 = hacia +z, hacia el público) */
  mira: number;
  /** tamaño del objeto en metros (para el plano detalle) */
  tam?: number;
  /** true si es un personaje (la cara va en el tercio de arriba) */
  actor?: boolean;
  /** lo que ocupa al lado de una persona (1): a un gato, la cámara se le acerca */
  talla?: number;
  /** lo que ocupa un actor en el cuadro: dónde pisa, cuánto sobresale a cada lado y el radio de su cabeza */
  cuerpo?: { pisa: V3; radio: number; cara: number };
};
export type Sujetos = (sala: Sala, id: string, t: number) => InfoSujeto;

const FOV = 40;
const TAN = Math.tan(((FOV / 2) * Math.PI) / 180);
/** media altura de lo que se ve, en metros, según el tipo de plano */
// el personaje tiene la cabeza MUY grande (0,72 m) y el cuadro es estrecho (9:16): un primer plano
// tiene que dejar ver la cabeza entera de lado a lado, así que es más abierto que en cine
const VERTICAL: Record<TipoPlano, number> = { primer: 0.85, medio: 1.25, entero: 1.75, general: 2.9, detalle: 0.5, dron: 3.8 };
// apaisado hay ancho de sobra y el alto manda: la figura se acerca, y lo que la rodea llena los lados
const APAISADO: Record<TipoPlano, number> = { primer: 0.74, medio: 1.02, entero: 1.5, general: 2.3, detalle: 0.34, dron: 3.2 };
const MEDIA_ALTURA = HORIZONTAL ? APAISADO : VERTICAL;
/** qué parte del tamaño de un objeto es la media altura del cuadro: en vertical lo limita el ancho; apaisado, el alto */
const POR_TAM = HORIZONTAL ? 0.44 : 0.95;
/** cuánto queda la cara por encima del centro, como poco (en apaisado, los subtítulos van más abajo) */
const CARA = HORIZONTAL ? 0.3 : 0.4;
const { suelo: SUELO, techo: TECHO } = HORIZONTAL ? TUMBADO : DE_PIE;
/** cuánto queda una cosa por encima del centro: en medio de lo que dejan libre los subtítulos. Un sitio ancho con su suelo
 *  (una mesa, un corrillo) queda más abajo, o por debajo solo se vería suelo; una clase desde el aire, más arriba */
const alturaDe = (tipo: TipoPlano, tam = 0.4) => (HORIZONTAL ? 0.18 : tipo === "dron" ? 0.3 : tipo === "general" ? 0.18 : tipo === "detalle" ? 0.2 : tam > 2 ? 0.1 : 0.26);
/** hasta dónde llega un animal a cada lado, de 0 a 1 */
const LADO = 0.9;
const GIRO: Record<Angulo, number> = { frente: 0, izq: 0.62, dcha: -0.62, perfilIzq: 1.3, perfilDcha: -1.3, espalda: Math.PI - 0.45 };
const ELEV: Record<Altura, number> = { normal: 0.1, bajo: -0.22, alto: 0.5 };

/** cuánto se acerca a un animal: del todo en un primer plano, y a medias en los abiertos, que cuentan dónde está */
const tallaEn = (tipo: TipoPlano, talla = 1) => (tipo === "general" || tipo === "dron" ? mix(1, talla, 0.45) : talla);

const esLibre = (p: PlanoCualquiera): p is PlanoLibre => "libre" in p;
const ARRIBA = new THREE.Vector3(0, 1, 0);
/** el salto entre dos lugares: cuánto gira la cámara al salir de uno (radianes) y cuánto le falta por girar al llegar al
 *  otro. Al llegar es poco: el plano empieza con su sujeto ya en el cuadro */
const SALE = 0.5, LLEGA = HORIZONTAL ? 0.24 : 0.12;
/** cuánto dura cada mitad (s). La primera es del plano que se deja: el lugar cambia justo cuando la voz lo dice */
const SALIDA = 0.2, LLEGADA = 0.3;
/** lo que nadie anda en un cuadro (m): si el sujeto se mueve más, es que la ficha lo ha cambiado de sitio */
const SALTO = 0.35;
const suaveTotal = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);

export type Toma = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; foco?: { p: THREE.Vector3; tam: number; actor: boolean } };

/** dónde se pone la cámara para un plano, en el instante t (k = 0..1, avance dentro del plano) */
const tomaDe = (pl: PlanoCualquiera, t: number, k: number, sujetos: Sujetos): Toma => {
  if (esLibre(pl)) return { pos: new THREE.Vector3(...pl.libre.pos), look: new THREE.Vector3(...pl.libre.look), fov: pl.libre.fov ?? 34 };
  const s = sujetos(pl.sala, pl.sujeto, t);
  let e = pl.tipo === "detalle" ? Math.max(0.18, (s.tam ?? 0.4 * (s.talla ?? 1)) * (HORIZONTAL ? 0.62 : 0.95)) : Math.max(MEDIA_ALTURA[pl.tipo] * tallaEn(pl.tipo, s.talla), s.actor ? 0 : (s.tam ?? 0) * POR_TAM);
  let giro = s.mira + GIRO[pl.angulo ?? "frente"];
  // en vertical, un lugar entero pide mucha distancia: se acerca y se gira algo menos, para que la cámara no salga por la pared
  if (!HORIZONTAL && pl.tipo === "general" && !s.actor) { e = Math.min(e, 4.7); if (giro - s.mira !== GIRO.espalda) giro = s.mira + (giro - s.mira) * 0.8; }
  // un detalle se mira un poco desde arriba: lo que está sobre una mesa se ve entero, y su tablero no se llena de tinta
  let elev = pl.tipo === "dron" ? 0.85 : pl.tipo === "general" ? (HORIZONTAL || !s.actor ? 0.22 : 0.12) : pl.tipo === "detalle" && !pl.altura ? 0.32 : ELEV[pl.altura ?? "normal"];
  // un animal es más largo que alto: de la nariz a la cola, a la derecha de la cámara. Cabe entero, y en un primer plano se intenta
  const largo = (g: number) => {
    // el hocico sale por delante de la cabeza
    const c = s.cuerpo!, hocico = c.cara * 1.5, b = (c.pisa[0] - s.p[0]) * Math.cos(g) - (c.pisa[2] - s.p[2]) * Math.sin(g);
    return [Math.min(-hocico, b - c.radio), Math.max(hocico, b + c.radio)];
  };
  const animal = !!s.cuerpo && !!s.talla && !pl.con && pl.tipo !== "detalle";
  if (animal) { const [a, b] = largo(giro); e = Math.max(e, Math.min(e * (pl.tipo === "primer" ? 1.12 : 1.6), (b - a) / 2 / (LADO * 0.92 * (W / H)))); }
  const mov = pl.mov ?? "acercar";
  // quien sale entero cabe de la cabeza a los pies encima de los subtítulos, también cuando la cámara acaba de acercarse
  const alto = s.cuerpo ? (s.p[1] - s.cuerpo.pisa[1]) * Math.cos(elev) : 0;
  if (pl.tipo === "entero" && s.cuerpo && !pl.con) e = Math.max(e, (alto + s.cuerpo.cara) / (TECHO - SUELO) / (mov === "acercar" || mov === "alejar" ? 0.92 : 1));
  if (mov === "acercar") e *= mix(1.12, 0.92, k);
  if (mov === "alejar") e *= mix(0.92, 1.12, k);
  if (mov === "rodearIzq") giro += mix(-0.22, 0.22, k);
  if (mov === "rodearDcha") giro -= mix(-0.22, 0.22, k);
  if (mov === "subir") elev += mix(-0.12, 0.18, k);
  if (mov === "bajar") elev -= mix(-0.12, 0.18, k);
  if (pl.con) {
    // de dos, el ángulo se cuenta desde el público, y la cámara va baja: que no sobre suelo
    const g = giro - s.mira, el = pl.altura ? elev : elev - (pl.tipo === "general" ? 0.16 : 0.04);
    const otro = sujetos(pl.sala, pl.con, t);
    const aire = mov === "acercar" ? mix(1.1, 1, k) : mov === "alejar" ? mix(1, 1.1, k) : 1.03;
    const { look: mira, d } = encuadraPareja(s, otro, g, el, { horizontal: HORIZONTAL, tan: TAN, minima: (MEDIA_ALTURA[pl.tipo] * tallaEn(pl.tipo, s.talla) * 0.8) / TAN, aire });
    const look = new THREE.Vector3(...mira);
    const pos = look.clone().add(new THREE.Vector3(Math.sin(g) * Math.cos(el), Math.sin(el), Math.cos(g) * Math.cos(el)).multiplyScalar(d));
    return { pos: enSala(pl.sala, [pos.x, pos.y, pos.z]), look: enSala(pl.sala, [look.x, look.y, look.z]), fov: FOV, foco: { p: enSala(pl.sala, s.p), tam: s.tam ?? 0.4, actor: !!s.actor } };
  }
  const d = e / TAN;
  // quien sale entero o en un general pisa justo encima de los subtítulos: lo que sobra es lugar, y no suelo; de más cerca, la
  // cara sube hasta donde cabe la cabeza
  const cara = s.cuerpo ? Math.min(TECHO - s.cuerpo.cara / e, Math.max(pl.tipo === "general" ? 0.05 : CARA, SUELO + alto / e)) : CARA;
  const baja = (s.actor ? cara : alturaDe(pl.tipo, s.tam)) * e;
  const look = new THREE.Vector3(s.p[0], s.p[1] - baja * Math.cos(elev), s.p[2]);
  let corre = 0;
  if (HORIZONTAL) {
    // regla de los tercios: quien mira a un lado deja ese lado libre; de frente se queda en el centro
    const lado = pl.lado ? { izq: 1, centro: 0, dcha: -1 }[pl.lado] : s.actor ? clamp(Math.sin(s.mira - giro) * 2.2, -1, 1) : 0;
    corre = lado * 0.3 * e * (W / H);
  }
  if (animal) {
    // se encuadra el cuerpo y no solo la cabeza: si cabe, entero; si no, lo que se pueda sin cortar la cara
    const [a, b] = largo(giro), w = LADO * e * (W / H), cara = Math.max(0, w - s.cuerpo!.cara * 1.5);
    corre = clamp(HORIZONTAL && b - a < 2 * w ? clamp(corre, b - w, a + w) : (a + b) / 2, -cara, cara);
  }
  look.x += Math.cos(giro) * corre;
  look.z -= Math.sin(giro) * corre;
  const pos = look.clone().add(new THREE.Vector3(Math.sin(giro) * Math.cos(elev), Math.sin(elev), Math.cos(giro) * Math.cos(elev)).multiplyScalar(d));
  return { pos: enSala(pl.sala, [pos.x, pos.y, pos.z]), look: enSala(pl.sala, [look.x, look.y, look.z]), fov: FOV, foco: { p: enSala(pl.sala, s.p), tam: s.tam ?? 0.4, actor: !!s.actor } };
};

/** un instante antes de que empiece el plano `pl`: cómo se quedó el anterior */
const justoAntes = (pl: PlanoCualquiera) => pl.t - 1 / 30;
/** ¿la ficha cambia de sitio a quien mira `pl` entre `a` y `b`? */
const salta = (pl: Plano, a: number, b: number, sujetos: Sujetos) =>
  [pl.sujeto, pl.con].some((id) => {
    if (!id) return false;
    for (let t = a, p = sujetos(pl.sala, id, a).p; t < b; t += 1 / 30) {
      const q = sujetos(pl.sala, id, t + 1 / 30).p;
      if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > SALTO) return true;
      p = q;
    }
    return false;
  });
/** ¿se ve a alguien de estos dos planos desde esta toma? */
const seVeAlguien = (toma: Toma, planos: Plano[], t: number, sujetos: Sujetos) => {
  const f = toma.look.clone().sub(toma.pos).normalize(), r = f.clone().cross(ARRIBA).normalize(), u = r.clone().cross(f);
  const tan = Math.tan(((toma.fov / 2) * Math.PI) / 180);
  return planos.some((pl) => [pl.sujeto, pl.con].some((id) => {
    if (!id) return false;
    const q = enSala(pl.sala, sujetos(pl.sala, id, t).p).sub(toma.pos), z = q.dot(f);
    return z > 0.3 && Math.abs(q.dot(r)) < 0.9 * z * tan * (W / H) && Math.abs(q.dot(u)) < 0.9 * z * tan;
  }));
};
const deslizada = (a: Toma, b: Toma, w: number): Toma => ({ pos: a.pos.clone().lerp(b.pos, w), look: a.look.clone().lerp(b.look, w), fov: mix(a.fov, b.fov, w), foco: b.foco });

/** cómo se llega al plano `i` y cuánto dura. Quien escribe la ficha puede mandarlo; sin decirlo, dentro de una sala se
 *  desliza si a quien se va es el mismo o ya sale en el cuadro, y por el camino siempre se ve a alguien. Si no, corta */
const llegadaDe = (planos: PlanoCualquiera[], i: number, fin: number, sujetos: Sujetos): { entrada: Entrada; dur: number } => {
  const pl = planos[i], ant = planos[i - 1];
  // en un plano corto se llega antes: lo que se nombra tiene que verse, no solo pasar
  const de = (entrada: Entrada, s: number) => ({ entrada, dur: pl.llegada ?? Math.min(s, 0.3 * (fin - pl.t)) });
  if (esLibre(pl) || esLibre(ant)) return de(pl.entrada ?? "barrido", 0.6);
  if (pl.sala !== ant.sala) return de(pl.entrada ?? "barrido", LLEGADA);
  if (pl.entrada) return de(pl.entrada, 0.5);
  const va = de("deslizar", 0.5), a = tomaDe(ant, justoAntes(pl), 1, sujetos);
  const mismo = [pl.sujeto, pl.con].some((id) => id && (id === ant.sujeto || id === ant.con));
  if (!mismo && !seVeAlguien(a, [{ ...pl, con: undefined }], pl.t, sujetos)) return de("corte", 0);
  for (let n = 1; n < 10; n++) {
    const t = pl.t + (va.dur * n) / 10;
    if (!seVeAlguien(deslizada(a, tomaDe(pl, t, 0, sujetos), suaveTotal(n / 10)), [ant, pl], t, sujetos)) return de("corte", 0);
  }
  return va;
};

/**
 * La cámara en el instante t. `planos` va ordenado por tiempo.
 * Entre planos de la misma sala, se desliza o corta; entre salas, un latigazo: gira en la que deja antes de que la voz
 * cambie de lugar, y acaba de girar en la que llega.
 */
export const camaraPorPlanos = (planos: PlanoCualquiera[], t: number, sujetos: Sujetos) => {
  let i = 0;
  while (i < planos.length - 1 && t >= planos[i + 1].t) i++;
  const pl = planos[i];
  const fin = i < planos.length - 1 ? planos[i + 1].t : pl.t + 3;
  const k = clamp((t - pl.t) / Math.max(0.1, fin - pl.t));
  let toma = tomaDe(pl, t, k, sujetos);
  let llegando = false, giro = 0;
  const latigazo = (a: PlanoCualquiera, b: PlanoCualquiera, entrada: Entrada) => entrada === "barrido" && !esLibre(a) && !esLibre(b) && a.sala !== b.sala;
  /** hacia qué lado gira al pasar de un plano al siguiente */
  const lado = (a: Toma, b: Toma) => Math.sign(b.pos.x - a.pos.x) || 1;
  const gira = (x: Toma, rad: number): Toma => ({ ...x, look: x.pos.clone().add(x.look.clone().sub(x.pos).applyAxisAngle(ARRIBA, rad)) });
  if (i > 0) {
    const ant = planos[i - 1], { entrada, dur } = llegadaDe(planos, i, fin, sujetos);
    const u = (t - pl.t) / dur;
    if (entrada !== "corte" && u < 1) {
      llegando = true;
      if (latigazo(ant, pl, entrada)) {
        const falta = Math.pow(1 - clamp(u), 3);
        toma = gira(toma, lado(tomaDe(ant, justoAntes(pl), 1, sujetos), toma) * LLEGA * falta);
        giro = falta;
      } else {
        // si la ficha se lleva a quien se estaba mirando, la cámara no lo persigue: sale de donde lo dejó
        const quieta = !esLibre(ant) && salta(ant, justoAntes(pl), pl.t + dur, sujetos);
        toma = deslizada(tomaDe(ant, quieta ? justoAntes(pl) : t, 1, sujetos), toma, suaveTotal(clamp(u)));
      }
    }
  }
  if (i < planos.length - 1) {
    const sig = planos[i + 1], s = Math.min(SALIDA, 0.25 * (fin - pl.t));
    const u = clamp((t - (sig.t - s)) / s);
    if (u > 0 && latigazo(pl, sig, sig.entrada ?? "barrido")) {
      llegando = true;
      toma = gira(toma, -lado(toma, tomaDe(sig, sig.t, 0, sujetos)) * SALE * u * u * u);
      giro = Math.max(giro, u * u);
    }
  }
  // respiración de dron: la imagen nunca está muerta
  toma.pos.x += Math.sin(t * 0.9) * 0.025;
  toma.pos.y += Math.sin(t * 1.3 + 1) * 0.02;
  // `llegando`: la cámara va de un plano a otro. `giro`: 0 quieta, 1 en lo más rápido de un latigazo (`Video.tsx` lo desenfoca)
  return { ...toma, plano: pl, indice: i, llegando, giro };
};
