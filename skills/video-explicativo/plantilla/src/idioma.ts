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

// Una palabra del titular sin sus signos. En inglés solo los de las puntas: quitados todos, «$1.5» salía «$15».
export const sinSignos = (w: string) => (INGLES ? w.replace(/^[.,;:!?"“”()]+|[.,;:!?"“”()]+$/g, "") : w.replace(/[.,;:!?¿¡«»"]/g, ""));

// Una cifra que corre desde cero al entrar («600+», «$14.5 M»): ver correr un número engancha más que verlo quieto. No
// las de un dígito, ni un año («1781»), que corriendo no dicen nada, ni en español los miles con espacio («31 155»). En
// inglés la coma separa los miles («$12,500») y «1980s» también es un año.
export const cuentaDe = (valor: string) => {
  if (INGLES) {
    const m = valor.match(/^(\D*?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(\D*)$/);
    if (!m) return null;
    const [, prefijo, entero, decimal = "", sufijo] = m;
    const a = Number(`${entero.replace(/,/g, "")}.${decimal || 0}`);
    const anio = !prefijo && /^s?$/.test(sufijo.trim()) && /^\d{4}$/.test(entero) && !decimal && a >= 1000 && a <= 2100;
    return a < 10 || anio ? null : { de: 0, a, prefijo, sufijo, decimales: decimal.length };
  }
  const m = valor.match(/^(\D*?)(\d+(?:[.,]\d+)?)(\D*)$/);
  if (!m) return null;
  const n = Number(m[2].replace(",", "."));
  const anio = !m[1] && !m[3].trim() && n >= 1000 && n <= 2100 && Number.isInteger(n);
  if (n < 10 || anio) return null;
  return { de: 0, a: n, prefijo: m[1], sufijo: m[3], decimales: (m[2].split(/[.,]/)[1] ?? "").length };
};
