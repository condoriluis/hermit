import { PALABRAS } from "./palabras";
import { FICHA } from "./ficha";
import { montar, Entorno } from "./motor";
import { camaraPorPlanos } from "./camara";
import { FPS } from "./base";
import { FIJAS } from "./idioma";
import { capasDeLetreros } from "./letreros";

/**
 * EL MUNDO DEL SHORT — la escena YA NO se escribe aquí.
 *
 * Vive en `src/ficha.ts` (declarativa: lugar, actores con sus claves de tiempo, puntos de
 * cámara, planos, destellos) y el motor (`src/motor.tsx`) la arma con las piezas del
 * catálogo (`src/catalogo/`). Este archivo solo queda como superficie: tiempos de voz (TT),
 * los planos y la cámara.
 *
 * Para un video nuevo:
 *  1. Escribe la ficha en `src/ficha.ts`: el lugar (del catálogo o uno nuevo creado una vez
 *     en src/catalogo/ y registrado en LUGARES), los actores con sus claves y los planos.
 *  2. `TT` lleva un tiempo por cada momento clave de la voz (sale de src/palabras.ts).
 *  3. Si hace falta un lugar nuevo: crea `src/catalogo/<lugar>.tsx` con sus medidas
 *     verificadas por `npm run revisar`, regístralo en LUGARES (motor.tsx) y dale su hueco
 *     en SALAS (src/base.ts). Se reutiliza en todos los videos que lo necesiten.
 *  4. `npm run revisar` hasta ✅ y `npm run render`.
 */

export const TT = {
  // un tiempo por momento clave de la voz; ajusta los nombres a los de tu guion
  inicio: 0,
  medio: PALABRAS[Math.floor(PALABRAS.length / 2)]?.[1] ?? 2,
  final: (PALABRAS[PALABRAS.length - 1]?.[2] ?? 4) + 0.4,
  // la última imagen se queda para que se lea, y la música cierra con su acorde
  FIN: (PALABRAS[PALABRAS.length - 1]?.[2] ?? 4) + 1.5,
};

/* ═════════════ la escena, armada por el motor desde la ficha ═════════════ */
const M = montar(FICHA, TT);
export const sujetos = M.sujetos;
export const PLANOS = FICHA.planos;
export const camara = (t: number) => camaraPorPlanos(PLANOS, t, sujetos);
export { Entorno };
export const Mundo = M.Mundo;

/**
 * Los planos como escenas: cada uno dura hasta el siguiente (el último, hasta el fin de la voz). Es lo que el monitor
 * en vivo marca bajo la línea y lo que el Editor dibuja en su carril de escenas (`escenas` de `src/edicion.json`, que
 * arma `scripts/declarar.py`). Una sola verdad para los dos: la lista de planos.
 */
export const ESCENAS = PLANOS.map((p, i) => ({
  // `escena` es el id con que el Editor guarda la entrada elegida a mano (`edicion.json`, V8): `plano-N`, el mismo
  // que lee `entradaEn` de Video.tsx con el `indice` que da `camara(t)`.
  escena: `plano-${i + 1}`,
  nombre: "libre" in p ? FIJAS.mapa : `${p.sujeto} · ${FIJAS.plano(p.tipo)}`,
  f0: Math.round(p.t * FPS),
  f1: Math.round((i < PLANOS.length - 1 ? PLANOS[i + 1].t : TT.FIN) * FPS),
}));

/** Las tarjetas de los letreros: lo que `declarar.py` declara editable y lo que `letrerosEn` cambia en el render. */
export const CAPAS = capasDeLetreros(PLANOS as { sala?: string }[], ESCENAS);
