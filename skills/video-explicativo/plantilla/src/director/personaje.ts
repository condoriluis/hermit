// Dónde va el personaje en cada cuadro: su altura, su tamaño y su giro. Solo cuentas, sin dibujar nada (Personaje.tsx lo
// dibuja), para que un test siga al personaje por todo el video.
import { interpolate, spring } from "remotion";
import { ASPECTO } from "../aspecto";
import { ALTO, FPS, ZONA } from "../tema";
import { BOCA } from "../tiempo";
import { AL_LADO, esquinaEn, REMATES } from "./guion";

export type Puesto = { desde: number; pose: string; x?: number; objeto?: unknown; sube?: number };
export type Sitio = { top: number; x: number; giro: number; escala: number; baja: number };

const LADO = ZONA.personaje.alto;

/** El nivel de la voz alrededor del cuadro, suavizado: el rebote sigue las sílabas sin temblar. */
const voz = (f: number) => {
  let suma = 0;
  for (let k = -1; k <= 2; k++) suma += BOCA[f + k] ?? 0;
  return suma / 4;
};
const sujeto = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const cubica = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

const suave = (t: number) => t * t * (3 - 2 * t);

/** Al lado de una tarjeta, el remate espera en su esquina: cuándo sale de ella (null si se queda, o si no estaba ahí). */
const saleDelRincon = (desde: number): { dentro: boolean; en: number | null } => {
  const dentro = AL_LADO && esquinaEn(desde + 4) === 1;
  if (dentro) for (let k = desde + 4; k <= desde + 14; k++) if (esquinaEn(k) < 1) return { dentro, en: k - 1 };
  return { dentro, en: null };
};

/** Lo que baja el pie de la foto para que no asome su orilla de abajo: el filo blanco del recorte y lo que levanta el giro. */
const FILO = 0.035;
const tapaElPie = (giro: number, escala: number) => LADO * escala * (FILO + 0.44 * Math.sin((Math.abs(giro) * Math.PI) / 180));

/**
 * El personaje en un cuadro. Entra de golpe desde abajo y sale igual; cada pose nueva se pega con un golpe (llega más grande
 * y girada, y se asienta), y en un remate (`REMATES`) pega más fuerte y se acerca a la cámara un instante (~0.8 s), como el
 * corte al que reacciona en un video de humor. No si enseña algo: taparía lo que tiene que verse.
 */
export const sitioDelPersonaje = (tramos: Puesto[], f: number, entra: number, sale: number | undefined, chueco: (semilla: number, max: number) => number): Sitio => {
  const actual = Math.max(0, tramos.findLastIndex((t) => t.desde <= f));
  const tramo = tramos[actual];
  const previo = actual > 0 ? tramos[actual - 1] : null;
  const paso = spring({ frame: f - tramo.desde, fps: FPS, config: { damping: 16, stiffness: 140 } });
  const subida = spring({ frame: f - entra, fps: FPS, config: { damping: 13, stiffness: 170, mass: 0.7 } });
  const bajada = sale === undefined ? 0 : interpolate(f, [sale, sale + 8], [0, 1], sujeto) ** 3;
  const sube = interpolate(paso, [0, 1], [previo?.sube ?? 0, tramo.sube ?? 0]);
  const y = ALTO - LADO + 40 + (1 - subida) * LADO + bajada * LADO - sube;
  const golpe = actual > 0 ? spring({ frame: f - tramo.desde, fps: FPS, config: { damping: 10, stiffness: 260, mass: 0.5 } }) : 1;
  const remata = actual > 0 && REMATES.has(tramo.pose) && !tramo.objeto;
  const salida = remata ? saleDelRincon(tramo.desde) : { dentro: false, en: null };
  // Al lado de una tarjeta la pose cambia sin crecer: solo crece una vez, al salir de su esquina. Con el golpe de la pose,
  // crecía, se encogía y volvía a crecer.
  const fuerte = salida.dentro ? 1 : REMATES.has(tramo.pose) ? 2 : 1;
  // Con algo en las manos, derecho: el celular acaba donde acaba la foto, y girado se le cortaba una esquina.
  const giro = (ASPECTO && tramo.objeto ? 0 : chueco(actual + 3, 3)) + (1 - golpe) * 6 * fuerte;
  const nivel = voz(f);
  const rincon = esquinaEn(f);
  // 1.18 y 70 px: con 1.32 y 120 tapaba lo que se estaba explicando (el agua del 5 de noviembre).
  const cerca = (t: number, llega: number) => interpolate(t, [0, llega, 20, 28], [0, 1, 1, 0], { ...sujeto, easing: ASPECTO ? suave : cubica });
  const zoom = !remata ? 0 : salida.en !== null ? cerca(f - salida.en, 9) : salida.dentro ? 0 : cerca(f - tramo.desde, 5) * (AL_LADO ? 1 - rincon : 1);
  const crece = salida.dentro ? 1 : interpolate(golpe, [0, 1], [1 + 0.12 * fuerte, 1]);
  const escala = crece * (1 + nivel * 0.035) * (1 + 0.18 * zoom) * (1 - 0.32 * rincon);
  const baja = rincon * LADO * 0.06;
  const xDe = (t: Puesto) => t.x ?? ZONA.personaje.x;
  const enSitio = previo ? interpolate(paso, [0, 1], [xDe(previo), xDe(tramo)]) : xDe(tramo);
  const x = enSitio + rincon * (ALTO > 1200 ? 330 : 120);
  if (!ASPECTO) return { top: y - nivel * 16 - zoom * 70, x, giro, escala, baja };
  // La foto acaba cortada en recto: lo que no puede subir sin que se le vea la orilla, lo crece desde el pie. Su cabeza
  // llega a donde llegaba, y la orilla queda siempre fuera del cuadro. Los 16 px del rebote de la voz se apartan siempre:
  // descontándolos según suena, cada sílaba lo hinchaba.
  const pide = sube + zoom * 70;
  const puede = Math.max(0, Math.min(pide, 40 + baja - (tramo.objeto ? 0 : 16) - tapaElPie(giro, escala)));
  const crecida = escala + (pide - puede) / LADO;
  const top = Math.max(y + sube - puede - nivel * 16, ALTO - LADO - baja + tapaElPie(giro, crecida)); // La voz lo rebota hasta ahí, no más.
  return { top, x, giro, escala: crecida, baja };
};
