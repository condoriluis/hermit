import * as THREE from "three";
import { HORIZONTAL, H, Sala, V3, W, clamp, enSala, mix } from "./base";
import { encuadraPareja } from "./pareja";

/**
 * Estudio Stickman · CÁMARA POR PLANOS (v2, 2 dic 2026).
 *
 * Nadie escribe coordenadas de cámara: cada plano dice A QUIÉN se mira y CÓMO,
 * igual que en un guion de rodaje («primer plano del ingeniero, desde la izquierda, acercándose»).
 * La cámara se coloca sola para que la cara quede en el tercio de arriba (lejos de los subtítulos)
 * y entre un plano y otro se desliza (nunca se para ni salta).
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
  /** cómo se llega a este plano desde el anterior (por defecto: deslizar dentro de la sala, barrido entre salas) */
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
/** cuánto queda la cara por encima del centro (en apaisado, los subtítulos van más abajo) */
const CARA = HORIZONTAL ? 0.3 : 0.4;
const GIRO: Record<Angulo, number> = { frente: 0, izq: 0.62, dcha: -0.62, perfilIzq: 1.3, perfilDcha: -1.3, espalda: Math.PI - 0.45 };
const ELEV: Record<Altura, number> = { normal: 0.1, bajo: -0.22, alto: 0.5 };

/** cuánto se acerca a un animal: del todo en un primer plano, y a medias en los abiertos, que cuentan dónde está */
const tallaEn = (tipo: TipoPlano, talla = 1) => (tipo === "general" || tipo === "dron" ? mix(1, talla, 0.45) : talla);

const esLibre = (p: PlanoCualquiera): p is PlanoLibre => "libre" in p;
const ARRIBA = new THREE.Vector3(0, 1, 0);
/** cuánto gira la cámara a cada lado del salto entre dos lugares (radianes) */
const LATIGAZO = 0.6;
const suaveTotal = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);

export type Toma = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; foco?: { p: THREE.Vector3; tam: number; actor: boolean } };

/** dónde se pone la cámara para un plano, en el instante t (k = 0..1, avance dentro del plano) */
const tomaDe = (pl: PlanoCualquiera, t: number, k: number, sujetos: Sujetos): Toma => {
  if (esLibre(pl)) return { pos: new THREE.Vector3(...pl.libre.pos), look: new THREE.Vector3(...pl.libre.look), fov: pl.libre.fov ?? 34 };
  const s = sujetos(pl.sala, pl.sujeto, t);
  // un animal es más largo que alto: en vertical, entero, se centra en su cuerpo y no en su cabeza
  if (!HORIZONTAL && s.cuerpo && s.talla && pl.tipo === "entero" && !pl.con) s.p = [mix(s.p[0], s.cuerpo.pisa[0], 0.75), s.p[1], mix(s.p[2], s.cuerpo.pisa[2], 0.75)];
  let e = pl.tipo === "detalle" ? Math.max(0.18, (s.tam ?? 0.4 * (s.talla ?? 1)) * (HORIZONTAL ? 0.62 : 0.95)) : Math.max(MEDIA_ALTURA[pl.tipo] * tallaEn(pl.tipo, s.talla), s.actor ? 0 : (s.tam ?? 0) * POR_TAM);
  let giro = s.mira + GIRO[pl.angulo ?? "frente"];
  // en vertical, un lugar entero pide mucha distancia: se acerca y se gira algo menos, para que la cámara no salga por la pared
  if (!HORIZONTAL && pl.tipo === "general" && !s.actor) { e = Math.min(e, 4.7); if (giro - s.mira !== GIRO.espalda) giro = s.mira + (giro - s.mira) * 0.8; }
  // un detalle se mira un poco desde arriba: lo que está sobre una mesa se ve entero, y su tablero no se llena de tinta
  let elev = pl.tipo === "dron" ? 0.85 : pl.tipo === "general" ? 0.22 : pl.tipo === "detalle" && !pl.altura ? 0.32 : ELEV[pl.altura ?? "normal"];
  const mov = pl.mov ?? "acercar";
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
    const { look: mira, d } = encuadraPareja(s, otro, g, el, { horizontal: HORIZONTAL, tan: TAN, minima: (MEDIA_ALTURA[pl.tipo] * tallaEn(pl.tipo, s.talla) * 0.8) / TAN, aire, debajo: !HORIZONTAL && pl.tipo === "general" && !!s.cuerpo !== !!otro.cuerpo });
    const look = new THREE.Vector3(...mira);
    const pos = look.clone().add(new THREE.Vector3(Math.sin(g) * Math.cos(el), Math.sin(el), Math.cos(g) * Math.cos(el)).multiplyScalar(d));
    return { pos: enSala(pl.sala, [pos.x, pos.y, pos.z]), look: enSala(pl.sala, [look.x, look.y, look.z]), fov: FOV, foco: { p: enSala(pl.sala, s.p), tam: s.tam ?? 0.4, actor: !!s.actor } };
  }
  const d = e / TAN;
  // la cara en el tercio de arriba; los objetos un poco por encima del centro (los subtítulos van abajo)
  const baja = s.actor ? CARA * e : 0.18 * e;
  const look = new THREE.Vector3(s.p[0], s.p[1] - baja * Math.cos(elev), s.p[2]);
  if (HORIZONTAL) {
    // regla de los tercios: quien mira a un lado deja ese lado libre; de frente se queda en el centro
    const lado = pl.lado ? { izq: 1, centro: 0, dcha: -1 }[pl.lado] : s.actor ? clamp(Math.sin(s.mira - giro) * 2.2, -1, 1) : 0;
    const corre = lado * 0.3 * e * (W / H);
    look.x += Math.cos(giro) * corre;
    look.z -= Math.sin(giro) * corre;
  }
  const pos = look.clone().add(new THREE.Vector3(Math.sin(giro) * Math.cos(elev), Math.sin(elev), Math.cos(giro) * Math.cos(elev)).multiplyScalar(d));
  return { pos: enSala(pl.sala, [pos.x, pos.y, pos.z]), look: enSala(pl.sala, [look.x, look.y, look.z]), fov: FOV, foco: { p: enSala(pl.sala, s.p), tam: s.tam ?? 0.4, actor: !!s.actor } };
};

/**
 * La cámara en el instante t. `planos` va ordenado por tiempo.
 * Entre planos de la misma sala, se desliza; entre salas, un latigazo: la cámara gira en una y acaba de girar en la otra.
 */
export const camaraPorPlanos = (planos: PlanoCualquiera[], t: number, sujetos: Sujetos) => {
  let i = 0;
  while (i < planos.length - 1 && t >= planos[i + 1].t) i++;
  const pl = planos[i];
  const fin = i < planos.length - 1 ? planos[i + 1].t : pl.t + 3;
  const k = clamp((t - pl.t) / Math.max(0.1, fin - pl.t));
  let toma = tomaDe(pl, t, k, sujetos);
  let llegando = false, giro = 0;
  if (i > 0) {
    const ant = planos[i - 1];
    const mismaSala = !esLibre(pl) && !esLibre(ant) && pl.sala === ant.sala;
    const entrada = pl.entrada ?? (mismaSala ? "deslizar" : "barrido");
    // en un plano corto se llega antes: lo que se nombra tiene que verse, no solo pasar
    const dur = pl.llegada ?? Math.min(entrada === "deslizar" ? 0.5 : 0.6, 0.3 * (fin - pl.t));
    const u = (t - pl.t) / dur;
    if (entrada !== "corte" && u < 1) {
      llegando = true;
      const a = tomaDe(ant, t, 1, sujetos);
      const w = suaveTotal(clamp(u));
      if (entrada === "barrido" && !mismaSala && !esLibre(pl) && !esLibre(ant)) {
        // de un lugar a otro, un latigazo: gira en el que deja y acaba el giro en el que llega. Nunca cruza el vacío que hay entre los dos
        const lado = Math.sign(toma.pos.x - a.pos.x) || 1;
        const suya = w < 0.5 ? a : toma;
        const mira = suya.look.clone().sub(suya.pos).applyAxisAngle(ARRIBA, -lado * LATIGAZO * (w < 0.5 ? 2 * w : 2 * w - 2));
        giro = 1 - Math.abs(2 * w - 1);
        toma = { ...suya, look: suya.pos.clone().add(mira) };
      } else toma = { pos: a.pos.lerp(toma.pos, w), look: a.look.lerp(toma.look, w), fov: mix(a.fov, toma.fov, w), foco: toma.foco };
    }
  }
  // respiración de dron: la imagen nunca está muerta
  toma.pos.x += Math.sin(t * 0.9) * 0.025;
  toma.pos.y += Math.sin(t * 1.3 + 1) * 0.02;
  // `giro`: 0 quieta, 1 en lo más rápido de un latigazo (`Video.tsx` lo desenfoca)
  return { ...toma, plano: pl, indice: i, llegando, giro };
};
