// El catálogo de maquetas del estilo: quien viaja (naves, ejércitos, caravanas, aviones) y lo que hay en un lugar (gente,
// barcas, árboles, casas, murallas, hielo). Una persona mide 1; lo demás va a su lado. Todas miran hacia +x. Para añadir una:
// una función que devuelva su malla, y su nombre en `PIEZAS`.
import { azar, caja, escala, gira, junta, mueve, palo, tela, torno, type Malla, type Taller, type V3 } from "./cuerpo";

/** Los materiales, por aspecto. */
const MATERIAS = {
  atlas: {
    lana: "#a88f63", pelo2: "#8a5a30", madera: "#8a5a33", madera2: "#6d4326", madera3: "#b3804c", cubierta: "#c99a62", vela: "#f3e6c4", vela2: "#e2cfa2", cruz: "#b5321f", cabo: "#4a3a28", hierro: "#6f6a61",
    piel: "#c98f63", piel2: "#8d5a3a", tela: "#b5321f", tela1: "#17597f", tela2: "#c98a12", tela3: "#7c6a4a", tela4: "#e6d6ae", pelo: "#3a281b", bota: "#4d3826",
    hoja: "#5f7a3c", hoja2: "#7f9447", tronco: "#8a6a42", paja: "#c9a45a", paja2: "#a9843f", roca: "#9a8a6e", roca2: "#7d6e57", arena: "#e2c890", clavo: "#a8402a", hielo: "#e4efec", hielo2: "#a9c8cc",
    nieve: "#f7f4e8", piedra: "#cbb994", piedra2: "#a99770", teja: "#b0563a", oro: "#d8a02a", caballo: "#8c5b38", camello: "#c79a62", metal: "#a9b0ae", vidrio: "#7fa3ad", humo: "#d9cdb0",
  },
  noche: {
    lana: "#9a8a72", pelo2: "#7a4f2e", madera: "#6b4a3a", madera2: "#4a3430", madera3: "#96694a", cubierta: "#a87c56", vela: "#e9e4f2", vela2: "#b9b6d2", cruz: "#ff9d1e", cabo: "#2a2f4a", hierro: "#6d7aa0",
    piel: "#d9a07a", piel2: "#8e6350", tela: "#ff9d1e", tela1: "#2fa8ff", tela2: "#d9a45c", tela3: "#5d6a92", tela4: "#ced6f0", pelo: "#231f35", bota: "#3a3652",
    hoja: "#2f6470", hoja2: "#3f7f80", tronco: "#5e4b55", paja: "#a98452", paja2: "#7d6147", roca: "#4a5a88", roca2: "#35426b", arena: "#8a86a0", clavo: "#ff7b54", hielo: "#cfe6ff", hielo2: "#6f9bd6",
    nieve: "#eaf2ff", piedra: "#8a96c0", piedra2: "#5f6c9a", teja: "#b0604c", oro: "#ffc65c", caballo: "#7a5548", camello: "#a88460", metal: "#a8b6dc", vidrio: "#8fd3ff", humo: "#56648f",
  },
  cartel: {
    lana: "#b59a6c", pelo2: "#8a5428", madera: "#a5552a", madera2: "#7f3c1c", madera3: "#cf7a3c", cubierta: "#e2a35f", vela: "#fffaf0", vela2: "#f1e0ba", cruz: "#e2401b", cabo: "#14213d", hierro: "#56627f",
    piel: "#e0a071", piel2: "#94573a", tela: "#e2401b", tela1: "#27327d", tela2: "#f0a202", tela3: "#1d8a99", tela4: "#fffaf0", pelo: "#14213d", bota: "#37456a",
    hoja: "#2f8a55", hoja2: "#55a862", tronco: "#a5552a", paja: "#f0a202", paja2: "#c98412", roca: "#8b93a8", roca2: "#6a7390", arena: "#f6dca0", clavo: "#c7340f", hielo: "#e8f8fa", hielo2: "#8fd0d8",
    nieve: "#ffffff", piedra: "#e2cfa0", piedra2: "#c1a872", teja: "#d2502a", oro: "#f0a202", caballo: "#a5552a", camello: "#dca25c", metal: "#aab3c6", vidrio: "#9fd8e0", humo: "#fffaf0",
  },
} as const;

const sol = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
export const TALLERES: Record<"atlas" | "noche" | "cartel", Taller> = {
  atlas: { colores: MATERIAS.atlas, sombra: "#2b1a10", luz: "#fff6d8", tinta: "#2a1c12", linea: 1.5, rayado: 0.42, sol: sol(-0.62, -0.42, 0.72), ambiente: 0.24 },
  noche: { colores: MATERIAS.noche, sombra: "#050817", luz: "#fff0cf", tinta: "#060a19", linea: 1.3, rayado: 0, sol: sol(-0.82, 0.05, 0.5), ambiente: 0.16 },
  cartel: { colores: MATERIAS.cartel, sombra: "#14213d", luz: "#ffffff", tinta: "#fffaf0", linea: 2.6, rayado: 0, sol: sol(-0.5, -0.55, 0.72), ambiente: 0.4 },
};

// ---- Los barcos.

/** Un casco: por cada corte del largo, su media manga, la quilla y la borda. Los paños de tablas cambian de color. */
function casco(cortes: [number, number, number, number][], panos: string[], cubierta: string): Malla {
  const v: V3[] = [];
  const caras: Malla["caras"] = [];
  const n = panos.length;
  for (const [x, b, q, z] of cortes)
    for (const lado of [-1, 1])
      for (let j = 0; j <= n; j++) {
        const k = j / n;
        v.push([x, lado * b * Math.min(1, 0.12 + 1.02 * Math.sin((k ** 0.62 * Math.PI) / 2)) * (k > 0.8 ? 1 - (k - 0.8) * 0.5 : 1), q + (z - q) * k]);
      }
  const m = n + 1;
  for (let i = 0; i < cortes.length - 1; i++) {
    const [a, b] = [i * 2 * m, (i + 1) * 2 * m];
    for (let j = 0; j < n; j++) {
      caras.push({ i: [a + j, b + j, b + j + 1, a + j + 1], m: panos[j] });
      caras.push({ i: [a + m + j + 1, b + m + j + 1, b + m + j, a + m + j], m: panos[j] });
    }
    caras.push({ i: [a + n, b + n, b + m + n, a + m + n], m: cubierta });
  }
  for (const [c, al] of [[0, true], [cortes.length - 1, false]] as [number, boolean][])
    for (let j = 0; j < n; j++) {
      const a = c * 2 * m;
      const i = [a + j, a + j + 1, a + m + j + 1, a + m + j];
      caras.push({ i: al ? i : i.reverse(), m: panos[j] });
    }
  return { v, caras };
}

/** Una vela cuadra: de la verga de arriba a la de abajo, hinchada hacia proa. */
const vela = (x: number, z0: number, z1: number, ancho: number, hincha: number, cruz = false, m = "vela"): Malla =>
  junta(
    tela(
      (u, k) => {
        const y = (u - 0.5) * ancho * (1 - 0.16 * k);
        return [x + hincha * Math.sin(Math.PI * u) ** 0.7 * Math.sin(Math.PI * (0.12 + 0.8 * (1 - k))), y, z0 + (z1 - z0) * k + 0.1 * Math.sin(Math.PI * u) * (1 - k)];
      },
      (i, j) => (cruz && ((i === 4 && j > 0 && j < 7) || (j === 4 && i > 1 && i < 7)) ? "cruz" : j === 0 || (i + (j >> 2)) % 3 === 0 ? `${m}2` : m),
      9,
      8,
    ),
    palo([x - 0.06, -ancho * 0.46, z1 + 0.03], [x - 0.06, ancho * 0.46, z1 + 0.03], 0.055, "madera2"),
  );

/** Una nao del siglo XVI: castillos, tres palos y velas cuadras con su cruz. */
function nao(): Malla {
  const cortes: [number, number, number, number][] = [
    [-2.75, 0.62, 0.75, 2.35], [-2.2, 0.86, 0.1, 2.15], [-1.5, 1.0, -0.2, 1.75], [-0.5, 1.08, -0.3, 1.18], [0.6, 1.06, -0.3, 1.14], [1.5, 0.86, -0.22, 1.35], [2.2, 0.5, 0.05, 1.75], [2.7, 0.08, 0.6, 2.05],
  ];
  const popa = mueve(caja(1.75, 1.6, 0.62, "madera3", 0.94), -1.85, 0, 1.95);
  const toldilla = mueve(caja(0.95, 1.36, 0.5, "madera", 0.92), -2.25, 0, 2.55);
  const proa = mueve(caja(1.1, 1.18, 0.55, "madera3", 0.92), 1.72, 0, 1.55);
  const ventanas = [-0.45, 0, 0.45].map((y) => mueve(caja(0.06, 0.24, 0.26, "oro"), -2.78, y, 1.98));
  const jarcia = [-1, 1].flatMap((l) => [0.15, 0.45, 0.75].map((d) => palo([-0.05 - d * 0.7, l * 1.02, 1.2], [0.05, 0, 4.7], 0.018, "cabo", 0.018, 3)));
  return junta(
    casco(cortes, ["madera2", "madera2", "madera", "madera3", "madera2", "madera"], "cubierta"),
    popa, toldilla, proa, ...ventanas, ...jarcia,
    palo([0.05, 0, 1], [0.05, 0, 6.5], 0.11, "madera2", 0.06), palo([1.75, 0, 1.6], [1.85, 0, 5.1], 0.09, "madera2", 0.05), palo([-1.85, 0, 2.4], [-1.9, 0, 4.9], 0.08, "madera2", 0.04),
    palo([2.4, 0, 1.9], [4.0, 0, 2.95], 0.08, "madera2", 0.04),
    mueve(torno([[0.18, 0], [0.24, 0.24]], "madera3", 7), 0.05, 0, 4.75),
    vela(0.3, 1.75, 4.5, 3.1, 0.75, true), vela(0.2, 5.0, 6.1, 1.5, 0.36), vela(2.02, 2.35, 4.35, 2.1, 0.55),
    // La mesana, latina.
    tela((u, k) => [-1.1 - 1.9 * u + 0.75 * k * u, 0.28 * Math.sin(Math.PI * u) * Math.sin(Math.PI * k) + 0.05, 2.75 + 0.35 * u + (0.35 + 2.0 * u) * k], (i, j) => ((i + j) % 3 ? "vela" : "vela2"), 4, 4),
    palo([-0.95, 0, 2.95], [-2.55, 0, 5.4], 0.045, "madera2"),
    tela((u, k) => [0.02 - 1.15 * u, 0.12 * Math.sin(u * 6), 6.4 + 0.34 * k - 0.1 * u], "cruz", 4, 1), tela((u, k) => [1.8 - 0.8 * u, 0.1 * Math.sin(u * 6), 5.0 + 0.26 * k - 0.08 * u], "tela2", 3, 1),
  );
}

/** Una galera de remos, con su vela y su espolón. */
function galera(): Malla {
  const cortes: [number, number, number, number][] = [[-3.4, 0.2, 1.1, 2.1], [-2.8, 0.5, 0.2, 1.25], [-1.6, 0.72, -0.2, 0.95], [0.4, 0.76, -0.24, 0.92], [2.1, 0.56, -0.16, 1.0], [2.9, 0.24, 0.02, 1.25], [3.3, 0.06, 0.3, 1.7]];
  const remos = [-1, 1].flatMap((l) => Array.from({ length: 9 }, (_, i) => palo([-2.2 + i * 0.5, l * 0.66, 0.78], [-2.55 + i * 0.5, l * 1.9, 0.02], 0.035, "madera3", 0.07, 3)));
  const escudos = [-1, 1].flatMap((l) => Array.from({ length: 7 }, (_, i) => mueve(gira(torno([[0.2, 0], [0.12, 0.07]], i % 2 ? "tela" : "oro", 7), l * (Math.PI / 2), "x"), -1.9 + i * 0.6, l * -0.78, 1.0)));
  return junta(
    casco(cortes, ["madera2", "madera", "tela", "madera3"], "cubierta"), ...remos, ...escudos,
    palo([2.7, 0, 0.12], [3.9, 0, 0.12], 0.12, "oro", 0.04), palo([0.2, 0, 0.8], [0.2, 0, 4.4], 0.09, "madera2", 0.05), vela(0.42, 1.6, 4.0, 3.3, 0.7, false, "vela"),
    mueve(caja(0.9, 0.9, 0.75, "tela", 0.8), -2.5, 0, 1.15), palo([-3.35, 0, 2.0], [-3.0, 0, 3.0], 0.06, "oro"),
  );
}

/** Un barco de vapor: casco de hierro largo y bajo, su casa blanca, dos palos sin velas y la chimenea con su humo. */
function vapor(): Malla {
  const cortes: [number, number, number, number][] = [
    [-3.9, 0.34, 0.75, 1.5], [-3.3, 0.72, 0.05, 1.36], [-2.2, 0.92, -0.25, 1.22], [0, 0.96, -0.3, 1.16], [2.0, 0.84, -0.25, 1.24], [3.2, 0.42, -0.1, 1.44], [3.95, 0.05, 0.1, 1.68],
  ];
  const casa = (x: number, z: number, largo: number, ancho: number, alto: number) => [
    mueve(caja(largo, ancho, alto, "tela4"), x, 0, z),
    mueve(caja(largo + 0.16, ancho + 0.14, 0.07, "madera3"), x, 0, z + alto),
    ...[-1, 1].flatMap((l) => Array.from({ length: Math.floor(largo / 0.42) }, (_, i) => mueve(caja(0.2, 0.03, 0.2, "cabo"), x - largo / 2 + 0.3 + i * 0.42, l * (ancho / 2 + 0.005), z + alto * 0.42))),
  ];
  // El humo se queda atrás y se abre: tres bocanadas, cada una mayor.
  const humo = [[-0.55, 4.35, 0.34], [-1.25, 4.75, 0.48], [-2.15, 5.05, 0.6]].map(([x, z, r]) => mueve(torno([[0.05, -r * 0.7], [r * 0.85, -r * 0.35], [r, 0.05], [r * 0.7, r * 0.55], [0.05, r * 0.75]], "humo", 8, 0.12), x, 0.04, z));
  return junta(
    casco(cortes, ["teja", "teja", "hierro", "cabo", "cabo", "tela4"], "cubierta"),
    ...casa(-0.35, 1.16, 3.5, 1.3, 0.62), ...casa(0.35, 1.85, 1.7, 1.05, 0.52),
    mueve(torno([[0.36, 0], [0.34, 0.95]], "tela", 10), -0.35, 0, 2.3), mueve(torno([[0.35, 0], [0.34, 0.42], [0.2, 0.42]], "cabo", 10), -0.35, 0, 3.25),
    palo([2.5, 0, 1.2], [2.42, 0, 4.0], 0.07, "madera2", 0.04), palo([-2.75, 0, 1.2], [-2.83, 0, 3.8], 0.07, "madera2", 0.04),
    ...[[2.42, 3.9, 3.9, 1.75], [2.42, 3.9, 0.9, 2.4], [-2.83, 3.7, -3.85, 1.55], [-2.83, 3.7, -1.9, 1.9]].map(([x0, z0, x1, z1]) => palo([x0, 0, z0], [x1, 0, z1], 0.018, "cabo", 0.018, 3)),
    ...humo,
  );
}

/** Una barca de las islas, con balancines y vela de estera. */
function balangay(): Malla {
  const cortes: [number, number, number, number][] = [[-2.3, 0.05, 0.75, 1.25], [-1.6, 0.34, 0.12, 0.72], [0, 0.46, -0.06, 0.56], [1.6, 0.34, 0.12, 0.72], [2.3, 0.05, 0.75, 1.25]];
  const lados = [-1, 1].flatMap((l) => [palo([-1.5, l * 1.35, 0.08], [1.5, l * 1.35, 0.08], 0.075, "paja"), ...[-0.9, 0.9].map((x) => palo([x, 0, 0.6], [x, l * 1.35, 0.1], 0.045, "madera3"))]);
  return junta(casco(cortes, ["madera2", "madera", "madera3"], "cubierta"), ...lados, palo([0.1, 0, 0.4], [0.1, 0, 2.9], 0.06, "madera2"),
    tela((u, k) => [0.1 + (u - 0.45) * 2.3, 0.3 * Math.sin(Math.PI * u), 0.95 + k * 1.75 + 0.15 * u], (i, j) => ((i + j) % 2 ? "paja" : "paja2"), 6, 4));
}

/** Un bote de remos con su gente. */
const bote = (): Malla =>
  junta(casco([[-1.5, 0.4, 0.1, 0.62], [-0.5, 0.52, -0.06, 0.5], [0.7, 0.46, -0.04, 0.52], [1.5, 0.05, 0.22, 0.78]], ["madera2", "madera3"], "cubierta"),
    ...[-0.9, -0.2, 0.5].map((x, i) => mueve(escala(persona({ ropa: ["tela", "tela3", "tela1"][i], casco: "hierro" }), 0.85), x, 0, 0.2)),
    ...[-1, 1].map((l) => palo([-0.1, l * 0.5, 0.56], [-0.6, l * 1.5, 0.03], 0.03, "madera3", 0.06, 3)));

// ---- La gente.

type Traje = { ropa?: string; piel?: string; pierna?: string; casco?: string; gorro?: string; penacho?: string; escudo?: "redondo" | "largo" | "alto"; colorEscudo?: string; lanza?: number; espada?: boolean; coraza?: string; paso?: number; alza?: number; capa?: string; pelo?: string };

/** Una persona de una unidad de alto. `paso` abre las piernas y `alza` levanta el brazo del arma. */
export function persona(t: Traje = {}): Malla {
  const { ropa = "tela3", piel = "piel", pierna = "bota", paso = 0.1, alza = 0 } = t;
  const mano: V3 = [0.2, -0.17, 0.5 + alza * 0.32];
  const piezas = [
    palo([0, -0.06, 0.4], [paso, -0.07, 0], 0.06, pierna, 0.05), palo([0, 0.06, 0.4], [-paso, 0.07, 0], 0.06, pierna, 0.05),
    escala(torno([[0.17, 0.32], [0.13, 0.5], [0.165, 0.7], [0.07, 0.77]], (j) => (t.coraza && j > 0 ? t.coraza : ropa), 7), 0.8, 1.05, 1),
    mueve(torno([[0.055, 0], [0.095, 0.06], [0.095, 0.13], [0.05, 0.19]], (j) => (j > 1 ? (t.pelo ?? "pelo") : piel), 7), 0.01, 0, 0.77),
    palo([0, -0.17, 0.69], mano, 0.045, t.coraza ? ropa : piel, 0.038), palo([0, 0.17, 0.69], [0.16, 0.15, 0.5], 0.045, t.coraza ? ropa : piel, 0.038),
  ];
  if (t.casco) piezas.push(mueve(torno([[0.125, 0], [0.105, 0.06], [0.03, 0.14]], t.casco, 7), 0.01, 0, 0.87));
  if (t.gorro) piezas.push(mueve(torno([[0.13, 0], [0.12, 0.05], [0.0, 0.1]], t.gorro, 7), 0, 0, 0.89));
  if (t.penacho) piezas.push(tela((u, k) => [-0.13 + 0.26 * u, 0, 0.98 + 0.03 * Math.sin(Math.PI * u) + 0.12 * k * (0.5 + Math.sin(Math.PI * u) / 2)], t.penacho, 4, 1));
  const arma = t.lanza ?? 0;
  if (arma) piezas.push(palo([mano[0] - 0.12 * alza, mano[1], alza ? mano[2] - 0.35 : 0], [mano[0] + 0.45 * alza * arma, mano[1], alza ? mano[2] + arma * 0.62 : arma], 0.018, "madera2", 0.018, 3), mueve(torno([[0.045, 0], [0, 0.14]], "metal", 4), mano[0] + 0.45 * alza * arma, mano[1], alza ? mano[2] + arma * 0.62 : arma));
  if (t.espada) piezas.push(palo(mano, [mano[0] + 0.28, mano[1], mano[2] + 0.34], 0.026, "metal", 0.008, 4));
  if (t.escudo) {
    const c = t.colorEscudo ?? "tela";
    const e = t.escudo === "redondo" ? torno([[0.23, 0], [0.16, 0.05], [0, 0.08]], (j) => (j ? "oro" : c), 9) : null;
    piezas.push(e ? mueve(gira(e, Math.PI / 2, "y"), 0.2, 0.13, 0.52) : tela((u, k) => [0.23 - 0.09 * (2 * u - 1) ** 2, 0.13 + (u - 0.5) * (t.escudo === "largo" ? 0.36 : 0.24), 0.12 + 0.62 * k], (i, j) => ((i === 1 || i === 2) && j === 2 ? "oro" : c), 4, 5));
  }
  if (t.capa) piezas.push(tela((u, k) => [-0.14 - 0.1 * (1 - k), (u - 0.5) * (0.34 - 0.08 * k), 0.16 + 0.56 * k], t.capa, 2, 2));
  return junta(...piezas);
}

const guerrero = () => persona({ ropa: "tela", piel: "piel2", pierna: "piel2", gorro: "tela2", escudo: "alto", colorEscudo: "madera3", lanza: 1.35, alza: 0.7, paso: 0.16 });
/** De los bosques del norte: lana parda, pelo castaño y suelto, escudo de tablas. Sin casco ni coraza. */
const germano = (n: number) => junta(persona({ ropa: ["lana", "tela3", "madera3"][n % 3], piel: "piel", pierna: "bota", pelo: n % 2 ? "pelo2" : "pelo", escudo: "alto", colorEscudo: ["madera3", "madera", "madera2"][n % 3], lanza: 1.4, alza: 0.6, paso: 0.16 }), mueve(torno([[0.11, -0.12], [0.108, 0.0], [0.09, 0.1], [0, 0.15]], n % 2 ? "pelo2" : "pelo", 7), -0.035, 0, 0.87));
const arquero = () => junta(persona({ ropa: "tela2", piel: "piel2", pierna: "piel2", gorro: "tela", alza: 0.45, paso: 0.13 }), tela((u, k) => [0.3 - 0.14 * (2 * u - 1) ** 2, -0.17 + 0.02 * k, 0.35 + 0.6 * u], "madera2", 6, 1));
const soldado = () => persona({ ropa: "tela1", coraza: "metal", casco: "metal", escudo: "redondo", colorEscudo: "tela1", espada: true, alza: 0.5, paso: 0.15 });
const marinero = () => persona({ ropa: "tela4", pierna: "tela3", gorro: "tela", paso: 0.06 });
const capitan = () => persona({ ropa: "tela", coraza: "metal", casco: "metal", penacho: "tela", espada: true, alza: 0.75, capa: "tela", paso: 0.18 });
const legionario = () => persona({ ropa: "tela", coraza: "metal", casco: "oro", escudo: "largo", colorEscudo: "tela", lanza: 1.25, paso: 0.13, piel: "piel" });
const enemigo = () => persona({ ropa: "tela1", coraza: "tela4", casco: "metal", escudo: "redondo", colorEscudo: "tela1", lanza: 1.35, paso: 0.13, piel: "piel2" });

/** Un estandarte con su portador. */
function estandarte(color = "tela"): Malla {
  return junta(persona({ ropa: color, coraza: "metal", casco: "oro", capa: color }), palo([0.2, -0.17, 0], [0.2, -0.17, 2.35], 0.028, "madera2"), palo([0.2, -0.5, 2.1], [0.2, 0.16, 2.1], 0.025, "madera2"),
    tela((u, k) => [0.22 + 0.05 * Math.sin(u * 5 + k * 2), -0.48 + 0.62 * u, 1.38 + 0.7 * k], (i, j) => (j === 0 ? "oro" : i === 1 && j === 2 ? "oro" : color), 3, 4), mueve(torno([[0.06, 0], [0.1, 0.1], [0, 0.22]], "oro", 6), 0.2, -0.17, 2.35));
}

/** Un cuerpo de tropa en filas, con su estandarte delante. */
const tropa = (quien: () => Malla, color: string, filas = 3, hondo = 4): Malla =>
  junta(...Array.from({ length: hondo * filas }, (_, n) => mueve(quien(), -0.62 * Math.floor(n / filas) - 0.2, ((n % filas) - (filas - 1) / 2) * 0.6)), mueve(estandarte(color), 0.55, 0));

// ---- Los animales y los vehículos.

const cuadrupedo = (m: string, alto: number, joroba: boolean, paso = 0.12): Malla =>
  junta(
    escala(gira(torno([[0.1, -0.62], [0.26, -0.45], [0.27, 0], [0.24, 0.4], [0.12, 0.6]], m, 7), Math.PI / 2, "y"), 1, 0.85, 1).v.length ? mueve(escala(gira(torno([[0.1, -0.62], [0.26, -0.45], [0.27, 0], [0.24, 0.4], [0.12, 0.6]], m, 7), Math.PI / 2, "y"), 1, 0.85, 1), 0, 0, alto) : caja(1, 1, 1, m),
    ...[[-0.4, -0.12, paso], [-0.4, 0.12, -paso], [0.4, -0.12, -paso], [0.4, 0.12, paso]].map(([x, y, d]) => palo([x, y, alto - 0.12], [x + d, y, 0], 0.075, m, 0.05)),
    palo([0.5, 0, alto + 0.05], [joroba ? 0.92 : 0.8, 0, alto + (joroba ? 0.62 : 0.5)], 0.13, m, 0.08), palo([joroba ? 0.88 : 0.76, 0, alto + (joroba ? 0.62 : 0.52)], [joroba ? 1.18 : 1.1, 0, alto + (joroba ? 0.54 : 0.34)], 0.1, m, 0.06),
    palo([-0.58, 0, alto + 0.05], [-0.72, 0, alto - 0.42], 0.035, "pelo"), ...(joroba ? [mueve(torno([[0.2, 0], [0.13, 0.17], [0, 0.26]], m, 6), -0.05, 0, alto + 0.2)] : []),
  );
const jinete = (ropa = "tela"): Malla => junta(cuadrupedo("caballo", 0.85, false, 0.2), mueve(persona({ ropa, coraza: "metal", casco: "oro", lanza: 1.2, capa: ropa, paso: 0.02 }), 0, 0, 0.72));
const camello = (): Malla => junta(cuadrupedo("camello", 1.05, true), ...[-1, 1].map((l) => mueve(caja(0.55, 0.26, 0.42, l > 0 ? "tela" : "tela2", 0.85), -0.05, l * 0.34, 0.82)));
const caravana = (): Malla => junta(...[0, 1, 2].map((n) => mueve(camello(), -1.95 * n, 0.12 * (n % 2 ? 1 : -1))), mueve(persona({ ropa: "tela4", gorro: "tela4", lanza: 1.1 }), 1.7, -0.15));
/** Un elefante de guerra, con su torre. */
const elefante = (): Malla =>
  junta(
    mueve(escala(torno([[0.4, 0], [0.62, 0.3], [0.66, 0.75], [0.36, 1.1]], "roca", 9), 1.35, 0.88, 1), 0, 0, 0.75), ...[[-0.5, -0.3], [-0.5, 0.3], [0.5, -0.3], [0.5, 0.3]].map(([x, y]) => palo([x, y, 1], [x + 0.05, y, 0], 0.2, "roca", 0.17, 6)),
    mueve(torno([[0.2, 0], [0.4, 0.2], [0.38, 0.5], [0.12, 0.72]], "roca", 8), 1.05, 0, 1.15), palo([1.36, 0, 1.4], [1.62, 0, 0.65], 0.14, "roca", 0.09), palo([1.62, 0, 0.65], [1.86, 0, 0.5], 0.09, "roca", 0.06),
    ...[-1, 1].flatMap((l) => [palo([1.32, l * 0.2, 1.25], [1.78, l * 0.26, 1.15], 0.05, "nieve", 0.015), tela((u, k) => [0.95 - 0.28 * u, l * (0.34 + 0.34 * u), 1.15 + 0.62 * k], "roca2", 2, 2)]),
    mueve(caja(0.95, 0.95, 0.1, "tela1"), -0.15, 0, 1.82), mueve(caja(0.8, 0.8, 0.6, "madera3", 1.08), -0.15, 0, 1.92), ...[-0.18, 0.18].map((y) => mueve(escala(persona({ ropa: "tela1", casco: "metal", lanza: 1.2 }), 0.8), -0.1, y, 2.2)),
  );

const rueda = (r: number, m = "cabo") => gira(torno([[r, -0.07], [r, 0.07]], m, 10), Math.PI / 2, "x");
const camion = (): Malla => junta(mueve(caja(2.3, 1.1, 1.35, "tela4"), -0.5, 0, 0.45), mueve(caja(0.95, 1.05, 1.05, "tela", 0.92), 1.2, 0, 0.45), mueve(caja(0.05, 0.85, 0.42, "vidrio"), 1.68, 0, 0.98), ...[-1.2, 0.2, 1.2].flatMap((x) => [-0.52, 0.52].map((y) => mueve(rueda(0.3), x, y, 0.3))));
const tren = (): Malla =>
  junta(mueve(gira(torno([[0.5, -1.1], [0.5, 1.1]], "tela", 10), Math.PI / 2, "y"), 0.6, 0, 1.0), mueve(caja(1.1, 1.15, 1.45, "tela1", 0.98), -1.0, 0, 0.45), mueve(caja(1.35, 1.35, 0.12, "cabo"), -1.0, 0, 1.9), mueve(torno([[0.13, 0], [0.13, 0.4], [0.22, 0.6]], "cabo", 7), 1.35, 0, 1.45), mueve(torno([[0.2, 0], [0.16, 0.2]], "oro", 7), 0.6, 0, 1.48),
    ...[-1.2, -0.3, 0.55, 1.35].flatMap((x) => [-0.5, 0.5].map((y) => mueve(rueda(0.32, "hierro"), x, y, 0.32))), ...[1, 2].map((n) => junta(mueve(caja(2.2, 1.15, 1.2, n % 2 ? "tela2" : "tela4"), -1.2 - n * 2.5, 0, 0.45), ...[-0.7, 0.7].flatMap((x) => [-0.5, 0.5].map((y) => mueve(rueda(0.28, "hierro"), -1.2 - n * 2.5 + x, y, 0.28))))));
const avion = (): Malla =>
  junta(gira(torno([[0.03, -2.1], [0.24, -1.4], [0.34, -0.4], [0.34, 1.1], [0.2, 1.75], [0.03, 2.0]], (j) => (j === 1 ? "tela" : "tela4"), 9), Math.PI / 2, "y"), ...[-1, 1].flatMap((l) => [tela((u, k) => [0.45 - 1.25 * u - (0.55 - 0.85 * (1 - k)) * (1 - u) * 0 + (k ? -0.5 * (1 - 0) : 0.35), l * (0.25 + 2.3 * u), 0.02 + 0.12 * u], "metal", 3, 1), tela((u, k) => [-1.55 - 0.5 * u - 0.4 * k, l * (0.1 + 0.85 * u), 0.12], "tela", 2, 1), mueve(gira(torno([[0.13, -0.3], [0.15, 0.3]], "tela", 7), Math.PI / 2, "y"), 0.1, l * 0.95, -0.16)]),
    tela((u, k) => [-1.4 - 0.45 * u - 0.45 * k, 0, 0.2 + 0.85 * u], "tela", 2, 1));

// ---- Los lugares.

function palmera(n = 0): Malla {
  const d = 0.5 + 0.5 * azar(n);
  const alto = 2.5 + azar(n + 3);
  const en = (k: number): V3 => [d * k * k, 0.15 * k, alto * k];
  const hojas = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + azar(n + i);
    const l = 1.15 + 0.35 * azar(n * 3 + i);
    return tela((u, k) => [d + Math.cos(a) * l * u - Math.sin(a) * (k - 0.5) * 0.34 * Math.sin(Math.PI * (0.12 + 0.86 * u)), 0.15 + Math.sin(a) * l * u + Math.cos(a) * (k - 0.5) * 0.34 * Math.sin(Math.PI * (0.12 + 0.86 * u)), alto + 0.42 * Math.sin(u * 2.2) - 0.95 * u * u - Math.abs(k - 0.5) * 0.18], i % 2 ? "hoja" : "hoja2", 4, 2);
  });
  return junta(...[0, 1, 2, 3].map((i) => palo(en(i / 4), en((i + 1) / 4), 0.12 - i * 0.012, i % 2 ? "tronco" : "madera3", 0.1 - i * 0.012)), ...hojas, ...[0, 1, 2].map((i) => mueve(torno([[0.03, 0], [0.1, 0.09], [0.03, 0.19]], "madera2", 6), d + 0.13 * Math.cos(i * 2.1), 0.15 + 0.13 * Math.sin(i * 2.1), alto - 0.2)));
}
const copa = (r: number, m: string, n: number) => torno([[r * 0.45, 0], [r * 0.95, r * 0.35], [r, r * 0.85], [r * 0.7, r * 1.4], [r * 0.12, r * 1.75]], m, 8, 0.09 + n * 0.01);
const arbol = (n = 0): Malla => junta(palo([0, 0, 0], [0, 0, 0.8], 0.11, "tronco", 0.08), mueve(copa(0.62, "hoja", n % 4), 0, 0, 0.55), mueve(copa(0.4, "hoja2", (n + 2) % 4), 0.2 - 0.1 * (n % 3), -0.18, 0.95));
const pino = (n = 0): Malla => junta(palo([0, 0, 0], [0, 0, 0.5], 0.09, "tronco"), ...[0, 1, 2].map((i) => mueve(torno([[0.62 - i * 0.16, 0], [0, 0.95 - i * 0.1]], i % 2 ? "hoja2" : "hoja", 7, 0.05 + (n % 3) * 0.01), 0, 0, 0.35 + i * 0.52)));
/** Un árbol del clavo: copa en punta y sus botones rojos. */
const clavero = (n = 0): Malla =>
  junta(palo([0, 0, 0], [0, 0, 0.7], 0.1, "tronco", 0.08), mueve(torno([[0.35, 0], [0.72, 0.35], [0.66, 0.95], [0.4, 1.6], [0.05, 2.1]], (j) => (j % 2 ? "hoja" : "hoja2"), 9, 0.08), 0, 0, 0.5),
    ...Array.from({ length: 16 }, (_, i) => mueve(torno([[0.02, 0], [0.075, 0.07], [0.02, 0.16]], "clavo", 5), Math.cos(i * 2.4 + n) * (0.74 - 0.025 * i), Math.sin(i * 2.4 + n) * (0.74 - 0.025 * i), 0.75 + i * 0.09)));
/** Un clavo de olor, enorme: el botón con sus cuatro puntas. */
const clavo = (): Malla => junta(palo([0, 0, 0], [0, 0, 1.15], 0.1, "clavo", 0.17, 7), ...[0, 1, 2, 3].map((i) => palo([0, 0, 1.12], [0.34 * Math.cos((i * Math.PI) / 2 + 0.4), 0.34 * Math.sin((i * Math.PI) / 2 + 0.4), 1.36], 0.1, "clavo", 0.03, 5)), mueve(torno([[0.08, 0], [0.2, 0.12], [0.17, 0.27], [0.02, 0.35]], "teja", 8), 0, 0, 1.16));
const saco = (n = 0): Malla => junta(torno([[0.26, 0], [0.36, 0.16], [0.33, 0.42], [0.25, 0.56]], n % 2 ? "paja" : "paja2", 9, 0.04), mueve(torno([[0.24, 0], [0.19, 0.08], [0.02, 0.16]], "clavo", 8, 0.12), 0, 0, 0.54));
const barril = (): Malla => torno([[0.22, 0], [0.28, 0.14], [0.29, 0.36], [0.22, 0.56]], (j) => (j === 1 ? "madera3" : "madera"), 9);
const fardo = (): Malla => caja(0.62, 0.5, 0.44, "tela4", 0.92);
const choza = (n = 0): Malla =>
  junta(...[[-0.65, -0.5], [0.65, -0.5], [-0.65, 0.5], [0.65, 0.5]].map(([x, y]) => palo([x, y, 0], [x, y, 0.65], 0.06, "madera2")), mueve(caja(1.6, 1.25, 0.72, "paja2"), 0, 0, 0.55), mueve(caja(0.32, 0.04, 0.52, "cabo"), 0.1, -0.64, 0.6),
    { v: [[-1.05, -0.95, 1.18], [1.05, -0.95, 1.18], [1.05, 0.95, 1.18], [-1.05, 0.95, 1.18], [-0.7, 0, 2.2 + 0.2 * azar(n)], [0.7, 0, 2.2 + 0.2 * azar(n)]], caras: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4], [3, 2, 1, 0]].map((i, k) => ({ i, m: k % 2 ? "paja2" : "paja" })) });
const casa = (n = 0): Malla => {
  const h = 0.9 + 0.7 * azar(n);
  return junta(caja(1.3, 1.1, h, n % 3 ? "piedra" : "tela4"), ...[-0.35, 0.3].map((x) => mueve(caja(0.2, 0.04, 0.3, "cabo"), x, -0.56, h - 0.45)), { v: [[-0.75, -0.66, h], [0.75, -0.66, h], [0.75, 0.66, h], [-0.75, 0.66, h], [-0.75, 0, h + 0.55], [0.75, 0, h + 0.55]], caras: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]].map((i) => ({ i, m: "teja" })) });
};
const templo = (): Malla =>
  junta(caja(3.4, 2.3, 0.18, "piedra2"), mueve(caja(3.1, 2.0, 0.16, "piedra"), 0, 0, 0.18), mueve(caja(2.1, 1.1, 1.6, "piedra2"), 0, 0.1, 0.34), ...Array.from({ length: 6 }, (_, i) => mueve(torno([[0.15, 0], [0.12, 1.45], [0.17, 1.6]], "nieve", 8), -1.3 + i * 0.52, -0.82, 0.34)), mueve(caja(3.1, 2.0, 0.26, "piedra"), 0, 0, 1.94),
    { v: [[-1.65, -1.08, 2.2], [1.65, -1.08, 2.2], [1.65, 1.08, 2.2], [-1.65, 1.08, 2.2], [0, -1.08, 2.95], [0, 1.08, 2.95]], caras: [{ i: [0, 1, 4], m: "piedra" }, { i: [1, 2, 5, 4], m: "teja" }, { i: [2, 3, 5], m: "piedra" }, { i: [3, 0, 4, 5], m: "teja" }] });
/** Un tramo de muralla de dos unidades, con sus almenas; mira hacia afuera por +y. */
const muralla = (): Malla => junta(caja(2, 0.5, 1.15, "piedra", 1), ...Array.from({ length: 5 }, (_, i) => mueve(caja(0.24, 0.16, 0.24, "piedra"), -0.8 + i * 0.4, 0.17, 1.15)), ...Array.from({ length: 9 }, (_, i) => mueve(caja(0.34, 0.03, 0.16, "piedra2"), -0.75 + (i % 3) * 0.66 + 0.12 * Math.floor(i / 3), -0.26, 0.16 + Math.floor(i / 3) * 0.33)));
const torre = (): Malla => junta(caja(1.05, 1.05, 2.1, "piedra", 0.94), mueve(caja(1.25, 1.25, 0.2, "madera2"), 0, 0, 2.05), ...[[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([x, y]) => palo([x, y, 2.2], [x, y, 2.75], 0.05, "madera2")), mueve(torno([[0.95, 0], [0, 0.62]], "teja", 4), 0, 0, 2.72), mueve(caja(0.3, 0.05, 0.5, "cabo"), 0, -0.52, 0.95), mueve(torno([[0.12, 0], [0.16, 0.12], [0, 0.42]], "oro", 6), 0, 0, 2.25));
const tienda = (n = 0): Malla => ({ v: [[-0.8, -0.6, 0], [0.8, -0.6, 0], [0.8, 0.6, 0], [-0.8, 0.6, 0], [-0.8, 0, 0.95], [0.8, 0, 0.95]], caras: [{ i: [0, 1, 5, 4], m: n % 2 ? "tela4" : "vela" }, { i: [1, 2, 5], m: "vela2" }, { i: [2, 3, 4, 5], m: "vela2" }, { i: [3, 0, 4], m: "vela2" }] });
const hoguera = (): Malla => junta(...[0, 1, 2, 3].map((i) => palo([0.3 * Math.cos(i * 1.57), 0.3 * Math.sin(i * 1.57), 0], [0, 0, 0.3], 0.05, "madera2")), torno([[0.1, 0.12], [0.2, 0.25], [0.1, 0.52], [0, 0.8]], (j) => (j % 2 ? "oro" : "tela"), 6, 0.1));
const montana = (n = 0): Malla => torno([[1.5, 0], [1.12, 0.45], [0.72, 1.0], [0.34, 1.55], [0.04, 1.95]], (j) => (j > 2 ? "nieve" : j > 1 ? "roca" : "roca2"), 9, 0.13 + 0.02 * (n % 3));
const cerro = (n = 0): Malla => escala(torno([[1.7, 0], [1.4, 0.35], [0.8, 0.75], [0.1, 0.95]], (j) => (j % 2 ? "hoja2" : "hoja"), 10, 0.09 + 0.01 * (n % 3)), 1.3, 1, 1);
const volcan = (): Malla => junta(torno([[2.7, 0], [2.0, 0.5], [1.3, 1.25], [0.75, 2.15], [0.42, 2.95], [0.34, 2.9]], (j) => (j < 2 ? "hoja" : j < 3 ? "roca2" : "roca"), 14, 0.06));
const roca = (n = 0): Malla => escala(torno([[0.5, 0], [0.55, 0.22], [0.36, 0.5], [0.08, 0.66]], (j) => (j % 2 ? "roca" : "roca2"), 7, 0.2), 1 + 0.5 * azar(n), 1, 0.8 + 0.5 * azar(n + 1));
/** Un farallón de hielo: una pared de caras partidas, con su pie de roca y la nieve encima. */
const hielo = (n = 0): Malla => {
  const [an, al] = [9, 6];
  const pared = tela(
    (u, k) => {
      const [i, j] = [Math.round(u * an), Math.round(k * al)];
      const r = (q: number) => azar(i * 7.3 + j * 13.1 + n * 31 + q) - 0.5;
      const cima = 3.1 + 1.5 * Math.sin(u * 3 + n) * azar(n + 2) + 0.9 * (azar(i + n * 5) - 0.3);
      return [(u - 0.5) * 5.4 + r(1) * 0.42 * (j ? 1 : 0.3), -0.9 + 0.75 * k + r(2) * 0.62 + (i % 2 ? 0.28 : -0.12), cima * k + (j && j < al ? r(3) * 0.35 : 0)];
    },
    (i, j) => (j === 0 && azar(i * 3 + n) > 0.35 ? "roca2" : azar(i * 5 + j * 11 + n) > 0.66 ? "hielo2" : "hielo"),
    an, al, false,
  );
  const fila = pared.v.slice(-(an + 1));
  const techo: Malla = { v: [...fila, ...fila.map(([x, y, z]) => [x, y + 2.6, z + 0.5] as V3)], caras: Array.from({ length: an }, (_, i) => ({ i: [i, i + 1, i + an + 2, i + an + 1], m: "nieve" })) };
  const lado = (c: number): Malla => ({ v: [...Array.from({ length: al + 1 }, (_, j) => pared.v[j * (an + 1) + c]), [fila[c][0], 2.6, fila[c][2]], [fila[c][0], 2.6, 0]], caras: [{ i: Array.from({ length: al + 3 }, (_, k) => k), m: "hielo2", doble: true }] });
  return junta(pared, techo, lado(0), lado(an));
};
/** Una mata de hierba alta, para el primer plano. */
const mata = (n = 0): Malla => junta(...Array.from({ length: 9 }, (_, i) => {
  const [a, l] = [(azar(n * 9 + i) - 0.5) * 1.9, 0.45 + 0.5 * azar(n * 5 + i)];
  return tela((u, k) => [(i - 4) * 0.07 + a * u * u * 0.55 + (k - 0.5) * 0.085 * (1 - u), (azar(i) - 0.5) * 0.3, l * u], i % 3 ? "hoja" : "hoja2", 3, 1);
}));
const tempano = (n = 0): Malla => torno([[0.6, 0], [0.55, 0.2], [0.3, 0.55 + 0.4 * azar(n)], [0.04, 0.8 + 0.5 * azar(n)]], (j) => (j ? "hielo" : "hielo2"), 6, 0.24);
const muelle = (): Malla => junta(mueve(caja(4, 1.3, 0.12, "madera3"), 0, 0, 0.42), ...Array.from({ length: 9 }, (_, i) => mueve(caja(0.03, 1.32, 0.13, "madera2"), -1.8 + i * 0.45, 0, 0.425)), ...[-1.8, 0, 1.8].flatMap((x) => [-0.6, 0.6].map((y) => palo([x, y, -0.3], [x, y, 0.75], 0.08, "madera2"))));

/** Todas, por su nombre: `n` cambia un poco las que se repiten. */
export const PIEZAS: Record<string, (n: number) => Malla> = {
  nao, galera, vapor, balangay, bote, guerrero, germano, arquero, soldado, marinero, capitan, legionario, enemigo, estandarte: () => estandarte(), palmera, arbol, pino, clavero, clavo, saco, barril, fardo, choza, casa, templo, muralla, torre, tienda, hoguera, montana, cerro, volcan,
  roca, mata, hielo, tempano, muelle, elefante, camello, caballo: () => jinete(), caravana, camion, tren, avion, legion: () => tropa(legionario, "tela"), hueste: () => tropa(enemigo, "tela1"),
};
/** Lo que se dibuja de quien viaja, y lo grande que va en el mapa, en píxeles por unidad. */
export const MEDIOS: Record<string, { pieza: string; s: number; agua?: boolean; aire?: boolean }> = {
  barco: { pieza: "nao", s: 25, agua: true }, galera: { pieza: "galera", s: 25, agua: true }, vapor: { pieza: "vapor", s: 22, agua: true }, avion: { pieza: "avion", s: 32, aire: true }, tren: { pieza: "tren", s: 25 }, camion: { pieza: "camion", s: 30 },
  caballo: { pieza: "caballo", s: 46 }, caravana: { pieza: "caravana", s: 30 }, pie: { pieza: "legion", s: 40 }, ejercito: { pieza: "legion", s: 40 }, hueste: { pieza: "hueste", s: 40 },
};

const hechas = new Map<string, Malla>();
/** La malla de una pieza: se hace una vez por variante. */
export function pieza(nombre: string, n = 0): Malla {
  const clave = `${nombre}|${n % 6}`;
  let m = hechas.get(clave);
  if (!m) hechas.set(clave, (m = (PIEZAS[nombre] ?? PIEZAS.roca)(n % 6)));
  return m;
}
