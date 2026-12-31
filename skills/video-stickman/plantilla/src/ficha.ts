import { V3 } from "./base";
import { Cara, Tipo } from "./personaje";
import { PlanoCualquiera } from "./camara";
import type { NombreCosa } from "./catalogo/cosas";
import type { NombrePelaje } from "./animales";

/**
 * FICHA · la escena declarada, sin código 3D.
 *
 * El agente escribe ESTO (el lugar del catálogo, los actores con sus claves de tiempo,
 * los puntos de cámara, los planos y los destellos) y el motor (src/motor.tsx) arma la escena
 * con las piezas ya depuradas de src/catalogo/. No se escribe ni una medida de mobiliario.
 *
 * Clave = un estado del actor que se cumple EN `t`; `mezcla` = segundos de fundido ANTES de t
 * (0 = corte seco). Lo que no se declara en una clave se hereda de la anterior.
 * `pose` es un nombre del catálogo de movimientos del motor:
 *   humano: parado · camina · acostado · acostadoLado · acostadoFetal · sentado · agachado · deRodillas · firma · senala · manosArriba
 *   animal: parado · camina · acostado · sentado · echa
 *
 * pos = posición en coordenadas LOCALES de la sala (suelo y = 0). OJO con las superficies
 * elevadas (camas, mesas, camitas): las poses de reposo están pensadas para el suelo; sobre
 * una superficie suma su altura a pos.y (en el dormitorio: ≈ +0,6 para una persona acostada). Un perro o un gato
 * pisa justo en pos.y: sobre algo, pos.y es la altura de esa superficie (en `dormitorio`, la cama 0,56 y la camita 0,19).
 *
 * Los segundos se sacan de la voz con `cuando("la caja")` (src/cuando.ts): el plano entra cuando se nombra.
 *
 * Cada lugar trae sus propios puntos de cámara y letreros (src/catalogo/lugares.ts): se usan por su nombre como
 * `sujeto` de un plano, sin declararlos en `puntos`.
 *
 * Un lugar nuevo NO se inventa aquí: se crea una vez como pieza en src/catalogo/ con sus
 * medidas verificadas por el revisor, se registra en LUGARES (motor.tsx) y se usa en la ficha.
 *
 * Una historia puede pasar por VARIOS lugares: `lugar` es el principal y `otros` los demás.
 * Cada uno ocupa su sala de SALAS y la cámara barre de una a otra entre planos de salas
 * distintas. Actores, puntos y destellos pueden declarar `lugar` (sin él, el principal);
 * los planos eligen sala con su `sala` de siempre.
 */

export type PoseHumano = "parado" | "camina" | "acostado" | "acostadoLado" | "acostadoFetal" | "sentado" | "agachado" | "deRodillas" | "firma" | "senala" | "manosArriba";
export type PoseBestia = "parado" | "camina" | "acostado" | "sentado" | "echa";

export type Clave = {
  t: number;
  mezcla?: number;
  pose?: PoseHumano | PoseBestia;
  pos?: V3;
  giro?: number;
  cara?: Cara;
  escala?: number;
  cabeza?: { giro?: number; cabeceo?: number; ladeo?: number };
  /** solo un perro o un gato: a quién mira (el `id` de un actor, de un objeto con `pos` o de un punto): la cabeza lo sigue */
  mira?: string;
  /** solo un perro o un gato: la cola y las orejas, si no van con su cara */
  cola?: "alta" | "baja";
  orejas?: "atentas" | "atras" | "sueltas";
};

export type ActorFicha = {
  id: string;
  /** cómo lo llama la voz, si no es la primera palabra de su `id` («la doctora»): el revisor cuida que salga entero ahí */
  nombre?: string;
  tipo: Tipo;
  /** `true` con `tipo: "perro"` o `"gato"`: solo si la historia va de una mascota o la necesita, nunca de adorno */
  animal?: boolean;
  /** solo un perro o un gato que el guion no nombra: lo que dice de él el encargo, con sus palabras (`plan.py`) */
  pedido?: string;
  /** su pelaje. Perro: `canela`, `manchas`, `manto`. Gato: `gris`, `atigrado`, `bicolor`. Otro video, otro pelaje */
  pelaje?: NombrePelaje;
  /** el color de su collar, o `false`: sin él */
  collar?: string | false;
  semilla?: number;
  /** lugar donde está (uno de `lugar`/`otros`); sin declarar, el principal */
  lugar?: string;
  claves: Clave[];
};

/** punto de cámara que no es actor (una zona de la sala, un objeto) */
export type Punto = { p: V3; tam?: number; mira?: number; lugar?: string };

/** algo que la historia nombra (src/catalogo/cosas.tsx): apoyado en `pos`, o en las manos del actor `lleva`. Se ve de
 *  `desde` a `hasta` (segundos); la cámara lo mira por su `id`, como a un actor */
export type ObjetoFicha = { id: string; cosa: NombreCosa; pos?: V3; lleva?: string; giro?: number; escala?: number; desde?: number; hasta?: number; lugar?: string };

/** destello en `c`, `antes` segundos antes del tiempo de voz `en` (una clave de TT) */
export type DestelloFicha = { c: V3; en: string; antes?: number; dur?: number; radio?: number; lugar?: string };

export type Ficha = {
  /** `"horizontal"`: 1920×1080, compuesto para ese cuadro. Sin declarar, vertical (1080×1920) */
  formato?: "vertical" | "horizontal";
  /** idioma del vídeo; sin declarar, español. En inglés, INGLES.md de la skill */
  idioma?: "es-419" | "en";
  /** con qué mano se dibuja, según el tema (src/aspectos.ts). Sin declarar, `cuento`: el de siempre */
  aspecto?: "cuento" | "tinta" | "acuarela" | "comic" | "cuaderno" | "grabado";
  /** el usuario pidió ese aspecto, o es de una serie que lo conserva: no se compara con los videos de al lado */
  aspectoFijo?: true;
  /** la melodía, según el tono de la historia (tools/sonidos.py), o `false`: sin música de fondo (la línea
   *  `Música: ninguna`). Sin declarar, `marimba`: la de siempre */
  musica?: false | "marimba" | "intriga" | "aventura" | "ternura" | "travesura";
  /** los letreros del decorado con otro texto (`src/catalogo/lugares.ts` dice cuáles hay): `{ cafe: "BAR LUNA" }`, o con
   *  el hecho de fuentes/investigacion.md que cuenta. Vacío = sin ese letrero */
  rotulos?: Record<string, string | { texto: string; hecho?: string | string[] }>;
  /** `true`: la historia es inventada. No se le piden fuentes, y la descripción lo dice */
  ficcion?: true;
  /** `true`: el vídeo se publica para ganar dinero (`Duración: 65 a 90 s`). Se comprueba solo, con la voz y al final */
  monetizar?: true;
  /** lugar del catálogo (src/catalogo/ + LUGARES en motor.tsx) */
  lugar: string;
  /** más lugares del catálogo, cada uno en su sala (la cámara barre de uno a otro) */
  otros?: string[];
  actores: ActorFicha[];
  puntos: Record<string, Punto>;
  planos: PlanoCualquiera[];
  /** lo que se nombra y hay que ver: una lata, un saco, unos panes… */
  objetos?: ObjetoFicha[];
  /** cada efecto en su segundo: [segundo, tipo, volumen] (los tipos, en src/Video.tsx) */
  efectos?: [number, string, number][];
  destellos?: DestelloFicha[];
  /** instantes que anima el decorado del lugar (los nombres los define cada pieza del catálogo):
   *  una clave de TT o un segundo. P. ej. almacen: { saqueo: "una", diosaSale: "grande" } */
  momentos?: Record<string, string | number>;
  /** estilo del vídeo: subtítulos palabra a palabra (colores hex; sin declarar, los de siempre) */
  estilo?: { subtitulos?: { activa?: string; resto?: string; inactiva?: string } };
};

/* ═════════════ ejemplo mínimo (reemplázalo por la ficha del video) ═════════════ */
export const FICHA: Ficha = {
  lugar: "dormitorio",
  actores: [
    {
      id: "protagonista",
      tipo: "nino",
      semilla: 3,
      claves: [
        // de pie junto a la cama; luego se sienta en el borde y al final se levanta
        { t: 0, pose: "parado", pos: [1.6, 0, -5.6], giro: -0.5, cara: "normal", mezcla: 0 },
        { t: 2.0, pose: "sentado", pos: [1.6, 0.3, -5.6], giro: -0.4, mezcla: 0.4 },
        { t: 4.0, pose: "parado", pos: [1.6, 0, -5.6], giro: -0.4, cara: "sorpresa", mezcla: 0.3 },
      ],
    },
  ],
  puntos: {
    sala: { p: [0, 1.7, -4.5], tam: 7, mira: 0 },
    cama: { p: [-0.4, 0.8, -6.4], tam: 3.6, mira: 0 },
  },
  planos: [
    { t: 0, sala: "dormitorio", sujeto: "sala", tipo: "general", angulo: "frente", mov: "acercar" },
    { t: 1.0, sala: "dormitorio", sujeto: "protagonista", tipo: "medio", angulo: "dcha", mov: "quieto" },
    { t: 2.5, sala: "dormitorio", sujeto: "protagonista", tipo: "primer", angulo: "frente", mov: "acercar" },
    { t: 4.0, sala: "dormitorio", sujeto: "cama", tipo: "medio", angulo: "dcha", altura: "alto", mov: "quieto" },
  ],
};
