// El idioma del video: `idioma` de la ficha (`es-419` o `en`; sin él, español). Es el único lugar de la plantilla que lo
// lee: de aquí salen el `lang`, dónde se corta un subtítulo y toda palabra fija que se ve o se exporta. Lo que escribe el
// agente (el guion, los carteles) ya viene en su idioma, y `scripts/idioma.py` lo revisa antes de la voz.
import { FICHA } from "./ficha";
import type { TipoPlano } from "./camara";

const pedido: unknown = FICHA.idioma;
if (pedido !== undefined && pedido !== "es-419" && pedido !== "en")
  throw new Error(`src/ficha.ts: \`idioma\` es ${JSON.stringify(pedido)}. Escribe "en" (inglés) o "es-419" (español), o quítalo: sin él va en español.`);
const INGLES = pedido === "en";

// El `lang` del cuadro. En español no se pone nada, como siempre.
export const LANG = INGLES ? "en" : undefined;

type Fijas = {
  /** Los dos renglones del papel de la patente (objetos.tsx). */
  patente: [string, string];
  /** El nombre de un plano en el carril de escenas del Editor. */
  plano: (tipo: TipoPlano) => string;
  mapa: string;
};

const ES: Fijas = { patente: ["PATENTE", "jeringuilla desechable"], plano: (tipo) => tipo, mapa: "mapa" };

const PLANOS_EN: Record<TipoPlano, string> = { general: "wide", entero: "full", medio: "medium", primer: "close-up", detalle: "detail", dron: "drone" };
const EN: Fijas = { patente: ["PATENT", "disposable syringe"], plano: (tipo) => PLANOS_EN[tipo] ?? tipo, mapa: "map" };

export const FIJAS = INGLES ? EN : ES;

// En inglés el punto y la coma van dentro de las comillas («“Never,”»), y el de «Dr.» o «U.S.» no acaba nada.
const ABREVIATURA = /^["“‘(]*(?:Mr|Mrs|Ms|Dr|St|vs|[ap]\.m|[A-HJ-Z]|[A-Z](?:\.[A-Z])+)\.["”’)]*$/;

// En español, tampoco el de «Dr.», «EE. UU.», «p. m.», «a. C.» o una inicial. Sin I, V ni X: «Carlos V.» sí acaba la frase.
const TRATO = /^["“«(¿¡]*(?:dra?|sra?|srta|sres|dña|uds?|mrs?|profa?|ing|lic|arq|gral|cnel|sgto|st[ao]?|avda|av|núm|pág|ej|vs)\.$/i;
const LETRAS = /^["“«(¿¡]*(?:EE|UU|EE\.UU|JJ|OO|JJ\.OO|FF|AA|[apdm]|[ap]\.m|[ad]\.C|[A-HJ-UWYZ]|[A-Z](?:\.[A-Z])+)\.$/;
const cierraEnEspanol = (w: string) => /[.,:…]$|[?!]["”’»)]*$/.test(w) && !TRATO.test(w) && !LETRAS.test(w);

/** Si el grupo de subtítulos se corta después de esta palabra. */
export const cierraGrupo = (w: string) => (INGLES ? /[.,:;?!…]["”’)]*$/.test(w) && !ABREVIATURA.test(w) : cierraEnEspanol(w));

// Lo que no se separa de lo que sigue: un tratamiento de su nombre («Dr. Smith»), una inicial de su apellido («F. Kennedy»)
// y las dos mitades de una abreviatura («EE. UU.», «p. m.»).
const TITULO = /^["“‘(]*(?:Mr|Mrs|Ms|Dr|St|vs)\.$/;
const INICIAL = /^["“«(¿¡]*[A-Z]\.$/;
/** Si estas dos palabras seguidas van en el mismo subtítulo. */
export const vanJuntas = (w: string, sigue: string) =>
  (INGLES ? TITULO : TRATO).test(w) || (INICIAL.test(w) && /^[A-ZÁÉÍÓÚÑ]/.test(sigue)) || (!INGLES && LETRAS.test(w) && LETRAS.test(sigue));

/** La palabra como se ve en el subtítulo, sin su punto ni su coma. */
export const sinSignos = (w: string) =>
  INGLES ? (ABREVIATURA.test(w) ? w : w.replace(/(?<!\.)[.,](?=["”’)]*$)/, "")) : w.replace(/[.,]$/, "");
