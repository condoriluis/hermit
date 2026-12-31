// El idioma del video: `idioma` de momentos.json (`es-419` o `en`; sin él, español). Es el único lugar de la plantilla que
// lo lee: de aquí salen cómo se escribe una cifra y toda palabra fija que se ve o se exporta. Lo que escribe el agente
// (guion, tarjetas, titular) ya viene en su idioma, y `scripts/idioma.py` lo revisa antes de la voz.
import momentos from "./datos/momentos.json";
import type { Red } from "./marca";

const pedido = (momentos as { idioma?: unknown }).idioma;
if (pedido !== undefined && pedido !== "es-419" && pedido !== "en")
  throw new Error(`momentos.json: \`idioma\` es ${JSON.stringify(pedido)}. Escribe "en" (inglés) o "es-419" (español), o quítalo: sin él va en español.`);
const INGLES = pedido === "en";

// El `lang` del cuadro. En español no se pone nada, como siempre.
export const LANG = INGLES ? "en" : undefined;

const LOCAL = INGLES ? "en-US" : "es-419";

/** Una cifra como se escribe en el idioma del video (12,500.5), con sus decimales: para la de una pieza propia. */
export const numero = (v: number, decimales = 0) => v.toLocaleString(LOCAL, { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

// El mes y el día de la semana de una hoja de calendario («OCTUBRE», «MIÉRCOLES»), del mismo idioma que las cifras. Una
// fecha sin día («2026-10») no tiene día de la semana.
const deFecha = (ms: number, parte: Intl.DateTimeFormatOptions) =>
  Number.isNaN(ms) ? "" : new Date(ms).toLocaleDateString(LOCAL, { ...parte, timeZone: "UTC" }).toLocaleUpperCase(LOCAL);
export const mesDe = (anio: number, mes: number) => deFecha(Date.UTC(anio, mes - 1, 1), { month: "long" });
export const semanaDe = (anio: number, mes: number, dia: number) => deFecha(Date.UTC(anio, mes - 1, dia), { weekday: "long" });

type Fijas = {
  perfil: string;
  /** Lo que dice la tarjeta del cierre bajo el nombre, y su botón antes y después de pulsarlo. */
  redes: Record<Exclude<Red, "ninguna">, { sub: string; boton: [string, string] }>;
  iconos: (n: number) => string;
  /** Los votos de un post, abreviados. */
  abrevia: (v: number) => string;
  /** La cifra de una barra sin `texto`. */
  barra: (v: number) => string;
};

const ES: Fijas = {
  perfil: "en mi perfil",
  redes: {
    telegram: { sub: "canal de Telegram", boton: ["UNIRME", "TE UNISTE"] },
    whatsapp: { sub: "canal de WhatsApp", boton: ["UNIRME", "TE UNISTE"] },
    instagram: { sub: "en Instagram", boton: ["SEGUIR", "SIGUIENDO"] },
    tiktok: { sub: "en TikTok", boton: ["SEGUIR", "SIGUIENDO"] },
    youtube: { sub: "en YouTube", boton: ["SUSCRIBIRME", "SUSCRITO"] },
    x: { sub: "en X", boton: ["SEGUIR", "SIGUIENDO"] },
    web: { sub: "", boton: ["ENTRAR", "LISTO"] },
  },
  iconos: (n) => `${n} íconos`,
  abrevia: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} mil` : String(Math.round(v))),
  barra: (v) => v.toFixed(1),
};

const EN: Fijas = {
  perfil: "on my profile",
  redes: {
    telegram: { sub: "Telegram channel", boton: ["JOIN", "JOINED"] },
    whatsapp: { sub: "WhatsApp channel", boton: ["FOLLOW", "FOLLOWING"] },
    instagram: { sub: "on Instagram", boton: ["FOLLOW", "FOLLOWING"] },
    tiktok: { sub: "on TikTok", boton: ["FOLLOW", "FOLLOWING"] },
    youtube: { sub: "on YouTube", boton: ["SUBSCRIBE", "SUBSCRIBED"] },
    x: { sub: "on X", boton: ["FOLLOW", "FOLLOWING"] },
    web: { sub: "", boton: ["VISIT", "DONE"] },
  },
  iconos: (n) => `${n} ${n === 1 ? "icon" : "icons"}`,
  // Desde 999,950 ya es «1.0M»: con K diría «1000.0K».
  abrevia: (v) => (v >= 999_950 ? `${(v / 1e6).toFixed(1)}M` : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(Math.round(v))),
  barra: (v) => numero(v, 1),
};

export const FIJAS = INGLES ? EN : ES;

// Una palabra del titular sin los signos de sus puntas. Los de dentro se quedan, y el punto de «.5» también: quitados
// todos, «$1.5» salía «$15». Una sigla con puntos («EE.UU.», «a.m.») se queda entera.
const PUNTAS = INGLES ? ';:!?"“”()' : ';:!?¿¡«»"';
const AL_EMPEZAR = new RegExp(`^(?:[,${PUNTAS}]|\\.(?!\\d))+`);
const AL_ACABAR = new RegExp(`[.,${PUNTAS}]+$`);
const SIGLA = /^(?:\p{L}\.)+\p{L}$|^(?:\p{Lu}{1,2}\.)+\p{Lu}{1,2}$/u;
export const sinSignos = (w: string) => {
  const limpia = w.replace(AL_EMPEZAR, "").replace(AL_ACABAR, "");
  return SIGLA.test(limpia) && w.includes(`${limpia}.`) ? `${limpia}.` : limpia;
};

// Lo que se puede leer como una sola cifra: lo de delante, el entero (con sus miles separados o seguido), sus decimales y
// lo de detrás. En inglés los miles van con coma y los decimales con punto. En español también vale el espacio para los
// miles («31 155») y la coma para los decimales («3,5»), y una coma con grupos de tres dígitos son miles («$12,500»).
const CIFRA = INGLES
  ? /^(\D*?)([1-9]\d{0,2}(?:(,)\d{3})+|\d+)(?:(\.)(\d+))?(\D*)$/
  : /^(\D*?)([1-9]\d{0,2}(?:([,\s])\d{3})(?:\3\d{3})*|\d+)(?:([.,])(\d+))?(\D*)$/;

const leeCifra = (texto: string) => {
  const m = texto.match(CIFRA);
  if (!m) return null;
  const [, prefijo, entero, miles = "", coma = "", decimal = "", sufijo] = m;
  // «12.500» en español son doce mil quinientos o doce y medio, y «1,234,5» no se sabe qué es.
  if (coma && (coma === miles || (!INGLES && coma === "." && !miles && /^[1-9]\d{0,2}$/.test(entero) && decimal.length === 3))) return null;
  const a = Number(`${miles ? entero.split(miles).join("") : entero}.${decimal || 0}`);
  /** `v` con los signos de la escrita. */
  const escribe = (v: number, delante = prefijo) => {
    const [e, d] = v.toLocaleString("en-US", { useGrouping: false, minimumFractionDigits: decimal.length, maximumFractionDigits: decimal.length }).split(".");
    return delante + (miles ? e.replace(/\B(?=(\d{3})+$)/g, miles) : e) + (d ? coma + d : "") + sufijo;
  };
  // A medio camino tiene que verse como la escrita: si ni al final sale igual («007»), no corre.
  if (escribe(a) !== texto) return null;
  const anio = !prefijo && /^\d{4}$/.test(entero) && Number.isInteger(a) && a >= 1000 && a <= 2100 && (INGLES ? /^s?$/ : /^$/).test(sufijo.trim());
  return { a, anio, prefijo, decimales: decimal.length, escribe };
};

// Lo que dice una tarjeta `cifra`, y, si corre, de dónde a dónde y cómo se escribe a medio camino.
export type CifraLeida = { texto: string; corre: { de: number; a: number; escribe: (v: number) => string } | null };

// Una cifra corre al entrar («600+» y «$14.5 M», desde cero; con `cuenta`, desde donde diga) y acaba en `texto`, la que
// escribió el agente: ver correr un número engancha más que verlo quieto. Se quedan quietas las de un dígito y los años
// («1781», «1980s»), que corriendo no dicen nada, la que se puede leer de dos maneras y la que no es la de su `cuenta`.
export const cifraDe = ({ valor, cuenta, prefijo = "", sufijo = "" }: { valor?: string; cuenta?: [number, number]; prefijo?: string; sufijo?: string }): CifraLeida => {
  if (!cuenta) {
    const texto = valor ?? "";
    const c = leeCifra(texto);
    return { texto, corre: c && c.a >= 10 && !c.anio ? { de: 0, a: c.a, escribe: c.escribe } : null };
  }
  const [de, a] = cuenta;
  if (!valor) {
    const escribe = (v: number) => prefijo + numero(v) + sufijo;
    return { texto: escribe(a), corre: { de, a, escribe } };
  }
  // `prefijo` y `sufijo` solo si `valor` no los trae ya.
  const texto = (valor.includes(prefijo.trim()) ? "" : prefijo) + valor + (valor.includes(sufijo.trim()) ? "" : sufijo);
  const c = leeCifra(texto);
  if (c?.a === a) return { texto, corre: { de, a, escribe: c.escribe } };
  // Bajo cero, el menos va donde lo puso el agente («-$40», «−5 °C») y solo mientras el número es negativo.
  if (c && -c.a === a && /[-−]/.test(c.prefijo)) {
    const sinMenos = c.prefijo.replace(/[-−]/, "");
    return { texto, corre: { de, a, escribe: (v) => c.escribe(Math.abs(v), Number(v.toFixed(c.decimales)) < 0 ? c.prefijo : sinMenos) } };
  }
  return { texto, corre: null };
};
