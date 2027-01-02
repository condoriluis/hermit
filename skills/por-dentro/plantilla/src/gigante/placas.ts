/**
 * Cómo se mueven las letras del aspecto `gigante`: placas de acero que cuelgan de dos cables. Entran cayendo, se pasan y se calman;
 * cada una se descuelga de detrás de la anterior, y todas se van para arriba. Lo que se dice llega con un salto, y la palabra que
 * suena brinca un poco. Las medidas las escribe `components/gigante.py`; sus colores están en `assets/tokens.css`.
 */
import { lerp, lim, suave } from "../mundo/cuentas.ts";

/** Lo que gira una placa que lleva `t` segundos colgada. */
export const mece = (t: number, k: number) => 7.5 * Math.exp(-3.1 * t) * Math.cos(t * 8.6 + k * 0.7) * (k % 2 ? -1 : 1) + 0.75 * Math.sin(t * 2.3 + k);

/** Pone una capa en su sitio a los `t` segundos de entrar, cuando le faltan `quedan`. Si la capa no es de las suyas, nada. */
export function cuelga(el: HTMLElement, t: number, quedan: number): void {
  const cuerda = el.querySelector<HTMLElement>("[data-placa]");
  const placa = cuerda?.firstElementChild as HTMLElement | null;
  if (cuerda && placa) {
    // qué lugar lleva, cuánto esperó a la de arriba, de dónde se descuelga y si ya estaba puesta
    const [i, espera, cae, puesta] = (cuerda.dataset.placa ?? "").split(" ").map(Number);
    const s = t + puesta;
    const k = lim(s / 0.3);
    const y = (1 - k) ** 2 * cae + 26 * Math.sin(k * Math.PI) * k;
    cuerda.style.transform = `translateY(${-suave(0.13, 0, quedan) * 760}px) rotate(${mece(t + espera + puesta * 0.55, 0) * 0.32}deg)`;
    placa.style.transform = `translate(-50%, ${y}px) rotate(${i ? mece(s, i) * 0.4 : 0}deg)`;
  }
  const dicho = el.querySelector<HTMLElement>(".pd-karaoke");
  if (dicho) {
    const k = lim(t / 0.13);
    dicho.style.transform = `translate(-50%, ${(1 - k) ** 2 * 22}px) scale(${lerp(0.94, 1, k)})`;
    for (const w of dicho.querySelectorAll<HTMLElement>(".w")) {
      const a = Number((w.dataset.t ?? "0").split(" ")[0]) / 30;
      w.style.transform = w.classList.contains("on") && t >= a ? `translateY(${-5 * Math.exp(-(t - a) * 9)}px)` : "";
    }
  }
}
