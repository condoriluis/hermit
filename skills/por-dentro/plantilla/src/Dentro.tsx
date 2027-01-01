/**
 * El video de «Por dentro» en Remotion. No se edita a mano: el director (`components/director.py`) lo escribe en
 * `src/edicion.json`. Un objeto de principio a fin: `plan.ts` dice cómo está en cada cuadro, `estudio.ts` lo dibuja en un
 * lienzo, y encima van las capas de texto. Un rótulo lleva `data-ancla` (su pieza y el punto del que cuelga) y su hilo la
 * sigue; el texto no se mueve, para que se lea.
 *
 * Con el aspecto `gigante` no hay objeto: el mundo es el de `gigante/`, y las letras, placas que cuelgan (`gigante/placas.ts`).
 *
 * Todo es una función del cuadro. Antes de dibujar, a las capas se les funde lo que el usuario cambió en el Editor
 * (`public/edicion.json`). Lo que no es del objeto (`capas.tsx`, `edicion.ts`, `material.ts`) es común y lo pone `nuevo.py`.
 */
import { lazy, Suspense, useLayoutEffect, useRef, useState, type FC } from "react";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { proyecta } from "./camara.ts";
import { anunciaEscenas, Capas, desenfoque, Entrada, enVivo, Escenas, mueveCapa, Pistas, type Clip, type Sonido } from "./capas";
import json from "./edicion.json";
import { conCapas, entradaEn, leerEdicion, type Edicion } from "./edicion";
import { ESCENARIOS, type Aspecto } from "./escenarios.ts";
import { Estudio } from "./estudio.ts";
import type { V3 } from "./formas.ts";
import { cuelga } from "./gigante/placas.ts";
import type { Doc as Gigante } from "./gigante/plan.ts";
import { cargarObjeto, type Cargado } from "./objeto.ts";
import { donde, Guion, orilla, type Estado, type Plan } from "./plan.ts";

type Letras = { tam: number; renglones: string[]; placas?: string };
type Doc = {
  titulo: string;
  fps: number;
  ancho: number;
  alto: number;
  duracion: number;
  css: string;
  clips: Clip[];
  escenas: { nombre: string; f0: number; f1: number }[];
  sonido?: Sonido;
  aspecto: Aspecto | "gigante";
  escenario: string;
  dentro: Plan;
  gigante?: Gigante;
  portada?: { f: number; v: Letras; h: Letras };
};
export const datos = json as unknown as Doc;
anunciaEscenas(datos.escenas, datos.fps);
/** El 3D de los gigantes, que pesa, solo se carga en un video que lo lleva. */
const Mundo = datos.gigante ? lazy(() => import("./gigante/Mundo").then((m) => ({ default: m.Mundo }))) : null;
/** Mientras llega, el render espera. */
export const Espera: FC = () => {
  useLayoutEffect(() => {
    const h = delayRender("El mundo del gigante", { timeoutInMilliseconds: 180000 });
    return () => continueRender(h);
  }, []);
  return null;
};

export const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/dentro/fonts/${f}`)}")`);
export const cargarFuentes = () => Promise.all([...document.fonts].filter((f) => f.family.replace(/["']/g, "").startsWith("Dentro")).map((f) => f.load())).catch(() => []);
/** Sobre un fondo claro, las letras van en tinta. */
export const claro = datos.aspecto === "lamina" || (datos.aspecto === "estudio" && !!ESCENARIOS[datos.escenario]?.claro);

/** El objeto dibujado en un estado, en un lienzo del tamaño del cuadro. */
export const Lienzo: FC<{ c: Cargado; e: Estado; ancho: number; alto: number }> = ({ c, e, ancho, alto }) => {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const estudio = useRef<Estudio | null>(null);
  useLayoutEffect(() => {
    if (!lienzo.current) return;
    estudio.current ??= new Estudio(lienzo.current, c.objeto, c.mallas, ancho, alto, datos.aspecto as Aspecto, datos.escenario);
    estudio.current.dibuja(e);
  }, [c, e, ancho, alto]);
  return <canvas ref={lienzo} width={ancho} height={alto} />;
};

/** El hilo de un rótulo: de su borde al punto de su pieza, que se mueve. Crece al llegar. */
function hila(el: HTMLElement, e: Estado, d: number) {
  const x = el.querySelector<HTMLElement>("[data-ancla]");
  const [hilo, punta] = [el.querySelector<HTMLElement>(".pd-hilo"), el.querySelector<HTMLElement>(".pd-punta")];
  if (!x || !hilo || !punta) return;
  const [pieza, ...p] = (x.dataset.ancla ?? "").split(" ");
  // Si la pieza está cambiada por otra, cuelga de la que se ve.
  const suya = Object.keys(e.objeto.piezas).find((id) => id.startsWith(`${pieza}@`) && (e.ve[id] ?? 1) > 0.5) ?? pieza;
  const [px, py] = proyecta(e.camara, donde(e, suya, p.map(Number) as V3), datos.ancho / datos.alto);
  const b: [number, number] = [px * datos.ancho, py * datos.alto];
  // Sale del borde del nombre y llega a su punto.
  const a = orilla([x.offsetLeft, x.offsetTop, x.offsetWidth, x.offsetHeight], b);
  const k = Math.min(1, d / 9);
  const cota = el.querySelector<HTMLElement>(".pd-cota");
  if (cota) {
    const q = (cota.dataset.cota ?? "").split(" ").map(Number);
    const [m, n] = [0, 3].map((i) => proyecta(e.camara, donde(e, suya, q.slice(i, i + 3) as V3), datos.ancho / datos.alto)).map(([u, v]) => [u * datos.ancho, v * datos.alto]);
    const largo = Math.hypot(n[0] - m[0], n[1] - m[1]);
    cota.style.width = `${largo * k}px`;
    cota.style.transform = `translate(${m[0]}px,${m[1]}px) rotate(${Math.atan2(n[1] - m[1], n[0] - m[0])}rad)`;
    punta.style.display = "none";
  }
  const [dx, dy] = [(a[0] - b[0]) * k, (a[1] - b[1]) * k];
  hilo.style.transform = `translate(${b[0]}px,${b[1]}px) rotate(${Math.atan2(dy, dx)}rad)`;
  hilo.style.width = `${Math.hypot(dx, dy)}px`;
  punta.style.transform = `translate(${b[0]}px,${b[1]}px) scale(${Math.min(1, d / 5)})`;
}

export const Dentro: FC = () => {
  const frame = useCurrentFrame();
  const raiz = useRef<HTMLDivElement>(null);
  const [listo] = useState(() => delayRender("El objeto, las fuentes del estilo y la edición a mano", { timeoutInMilliseconds: 110000 }));
  const [vista, setVista] = useState<{ c: Cargado | null; g: Guion | null; edicion: Edicion; clips: Clip[] } | null>(null);

  useLayoutEffect(() => {
    void Promise.all([datos.gigante ? null : cargarObjeto(staticFile), leerEdicion(staticFile("edicion.json")).then(enVivo), cargarFuentes()]).then(([c, ed]) => {
      setVista({ c, g: c && new Guion(c.objeto, c.mallas, datos.dentro), edicion: ed, clips: conCapas(datos.clips, ed, datos.duracion).clips });
    });
  }, []);
  useLayoutEffect(() => {
    if (vista) continueRender(listo);
  }, [vista, listo]);

  const e = vista?.g?.en(frame) ?? null;
  useLayoutEffect(() => {
    if (!vista) return;
    for (const el of raiz.current?.querySelectorAll<HTMLElement>(":scope > [data-f0]") ?? []) {
      const [f0, f1] = [Number(el.dataset.f0), Number(el.dataset.f1)];
      const dentro = frame >= f0 && frame < f1;
      el.style.display = dentro ? "" : "none";
      if (!dentro) continue;
      const quedan = f1 >= datos.duracion ? Infinity : f1 - frame;
      if (e) hila(el, e, frame - f0);
      mueveCapa(el, frame - f0, quedan, f1 - f0);
      // Las placas se van para arriba; lo demás se apaga.
      if (datos.gigante) cuelga(el, (frame - f0) / datos.fps, quedan / datos.fps);
      else el.style.opacity = quedan < 5 ? String(quedan / 5) : "";
    }
  });

  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null;
  return (
    <AbsoluteFill className="pd-marco" data-aspecto={datos.aspecto} data-claro={claro ? "" : undefined} data-formato={datos.alto > datos.ancho ? "vertical" : "horizontal"} style={{ filter: desenfoque(entrada) }}>
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: "isolate" }}>
        <div ref={raiz} className="pd-cuadro" style={{ width: datos.ancho, height: datos.alto }}>
          {vista?.c && e ? <Lienzo c={vista.c} e={e} ancho={datos.ancho} alto={datos.alto} /> : null}
          {Mundo && datos.gigante ? (
            <Suspense fallback={<Espera />}>
              <Mundo doc={datos.gigante} f={frame} fps={datos.fps} duracion={datos.duracion} ancho={datos.ancho} alto={datos.alto} />
            </Suspense>
          ) : null}
          {vista ? <Capas clips={vista.clips} /> : null}
        </div>
      </AbsoluteFill>
      <Entrada entrada={entrada} />
      <Pistas sonido={datos.sonido} duracion={datos.duracion} fps={datos.fps} />
      <Escenas escenas={datos.escenas} />
    </AbsoluteFill>
  );
};
