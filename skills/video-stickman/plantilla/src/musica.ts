import { FPS, clamp, suave } from "./base";
import { PALABRAS } from "./palabras";

/**
 * CUÁNTO SUENA LA MÚSICA · baja mientras se habla, sube en las pausas largas y en el final, y se va con el último cuadro.
 * Una sola cuenta para los tres: la composición, el render y la pista del Editor (`ganancia` de `src/edicion.json`).
 */
export const VOLUMEN_MUSICA = 0.3;
/** cuánto queda bajo la voz: 0,3 × 0,53 = 0,16 */
const BAJO_LA_VOZ = 0.53;
/** una pausa más corta que esto no la suelta: subir y bajar entre dos frases se nota */
const PAUSA = 1;

/** Los tramos en que se habla, con las pausas cortas dentro. */
const HABLA: [number, number][] = [];
for (const [, a, b] of PALABRAS) {
  const u = HABLA[HABLA.length - 1];
  if (u && a - u[1] < PAUSA) u[1] = Math.max(u[1], b);
  else HABLA.push([a, b]);
}

/** De 0 a 1 en el segundo `t` de un video que acaba en `fin`. */
export const gananciaMusica = (t: number, fin: number) => {
  const habla = Math.max(0, ...HABLA.map(([a, b]) => suave(t, a - 0.3, a) * (1 - suave(t, b, b + 0.5))));
  return (1 - (1 - BAJO_LA_VOZ) * habla) * clamp(t / 0.05) * (1 - suave(t, fin - 0.6, fin - 0.03));
};

/** La misma curva, una muestra cada 50 ms: lo que el Editor traduce a los fundidos y al «bajar con la voz» de la pista. */
export const gananciasMusica = (cuadros: number) =>
  Array.from({ length: Math.ceil((cuadros / FPS) * 20) + 1 }, (_, i) => Math.round(gananciaMusica(i / 20, cuadros / FPS) * 1000) / 1000);
