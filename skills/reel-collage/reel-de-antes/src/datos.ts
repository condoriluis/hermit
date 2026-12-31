import voz from "../public/voz.json";
import lista from "./textos.json";

// El formato del reel, el de la línea `Formato:` del mensaje: lo pone `nuevo.py --formato` y lo leen la composición y
// los scripts (comun.py). Un reel se compone en uno solo desde el principio; cómo va cada plano en cada uno, en
// «El formato» de ESCENAS.md.
export type Formato = "vertical" | "horizontal";
export const FORMATO = "vertical" as Formato;
export const HORIZONTAL = FORMATO === "horizontal";
/** El valor de cada formato: `segun(780, 1240)` es 780 en vertical y 1240 en horizontal. */
export const segun = <T,>(vertical: T, horizontal: T): T => (HORIZONTAL ? horizontal : vertical);

export const FPS = 30;
export const W = segun(1080, 1920);
export const H = segun(1920, 1080);
/** El alto de los recortes respecto al vertical: en horizontal, plano abierto a lo ancho y lugar para volar. Las poses
 * ya lo traen (`pose()`); a las criaturas y la utilería dales su alto del vertical por esto. */
export const ESCALA = segun(1, 0.75);

type Palabra = { w: string; a: number; b: number };
type Frase = { i: number; texto: string; inicio: number; fin: number; palabras: Palabra[] };
const frases = voz.frases as Frase[];

// Frase de la voz -> fotograma. Las frases están numeradas como en audio/voz.py.
export const ini = (i: number) => Math.round(frases[i].inicio * FPS);
export const fin = (i: number) => Math.round(frases[i].fin * FPS);

/** Fotograma en que empieza la palabra `w` (por prefijo, sin acentos) dentro de la frase `i`. */
export const palabra = (i: number, w: string, despuesDe = 0) => {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const p = frases[i].palabras.find((p, k) => k >= despuesDe && norm(p.w).startsWith(norm(w)));
  if (!p) throw new Error(`No encontré "${w}" en la frase ${i}: ${frases[i].texto}`);
  return Math.round(p.a * FPS);
};

export const COLA = Math.round(0.2 * FPS); // el reel corta en la última palabra, como los de referencia
export const DURACION = Math.round(voz.duracion * FPS) + COLA;

// Los cortes del sketch, en fotogramas, de la línea de voz: la única verdad de la composición y de la declaración del
// Editor (`src/edicion.json`, la escribe final.py con `scripts/escribir.mjs`). Reel.tsx los usa; no se repiten en dos
// sitios. El 2 y el 12 son del guion de ejemplo: cámbialos con tu sketch.
export const PRIMERA_DEL_SKETCH = 2; // la frase donde termina el gancho
export const PATADA = palabra(3, "patea"); // en el verbo, no al empezar la frase
export const SALE = PATADA + 12; // sale del cuadro por la derecha
export const CHOCA = SALE + 10; // entra al otro escenario y choca con la pared
export const CARGA = palabra(4, "carga");

/** Las escenas del reel, en fotogramas: el gancho (el clip) y las dos del sketch. */
export const ESCENAS = [
  { nombre: "gancho", f0: 0, f1: ini(PRIMERA_DEL_SKETCH) },
  { nombre: "fondo", f0: ini(PRIMERA_DEL_SKETCH), f1: SALE },
  { nombre: "pared", f0: SALE, f1: DURACION },
];

// ---- Los textos en pantalla
// Los comentarios y los letreros del reel son una lista de datos (`textos.json`), no JSX: los dibuja `Textos`
// (piezas.tsx) y los declara para el Editor `declarar.py` (con `escribir.mjs`), así que el video y el Editor dicen lo
// mismo. Cada uno entra y sale en un momento de la voz: `{ "ini": i }`, `{ "fin": i }` o `{ "palabra": [i, "patea"] }`
// (los de arriba); sin `desde`, desde el principio, y sin `hasta`, hasta el final. Cómo: «Los textos» de ESCENAS.md.
type Momento = { ini: number } | { fin: number } | { palabra: [number, string] };
// Los campos de cada tipo, todos obligatorios: lo que la fila del Editor dice es justo lo que el video dibuja.
const CAMPOS = { tarjeta: ["usuario", "hace", "texto", "likes"], texto: ["texto"] } as const;
type Campos = { tipo: "tarjeta"; usuario: string; hace: string; texto: string; likes: string } | { tipo: "texto"; texto: string };
type Entrada = Campos & { id: string; desde?: Momento; hasta?: Momento; y?: number };
export type Texto = Campos & { id: string; desde: number; hasta: number; y?: number };
const cuadro = (m: Momento) => ("ini" in m ? ini(m.ini) : "fin" in m ? fin(m.fin) : palabra(m.palabra[0], m.palabra[1]));
export const TEXTOS: Texto[] = (lista as unknown as Entrada[]).map(({ desde, hasta, ...t }) => {
  const d = desde ? cuadro(desde) : 0;
  const h = hasta ? cuadro(hasta) : DURACION;
  // El tipo se lee como llega de la lista (un texto cualquiera), antes de que el tipo de la entrada lo acote: así un
  // tipo que no es ninguno de los dos se puede nombrar en el error.
  const { id, tipo }: { id: string; tipo: string } = t;
  if (tipo !== "tarjeta" && tipo !== "texto") throw new Error(`textos.json: "${id}" es de tipo "${tipo}" (tarjeta o texto)`);
  const falta = CAMPOS[t.tipo].filter((c) => typeof (t as Record<string, unknown>)[c] !== "string");
  if (falta.length) throw new Error(`textos.json: a "${t.id}" (${t.tipo}) le falta ${falta.join(", ")}`);
  if (h <= d) throw new Error(`textos.json: "${t.id}" sale (${h}) antes de entrar (${d})`);
  return { ...t, desde: d, hasta: h };
});
