/**
 * El video de mapas en Remotion. No se edita a mano: el director (`components/director.py`) lo escribe en
 * `src/edicion.json` y `src/geometria.json`. Un solo mapa de principio a fin: lo pinta `pinta.ts` en un lienzo, con las
 * cuentas de `mapa.ts`, y encima van las capas de texto y las fotos. Las capas que van pegadas a un lugar llevan
 * `data-ancla` y se mueven con él; el reloj del año sale de las mismas marcas que mueven las fronteras.
 *
 * Todo es una función del cuadro. Antes de dibujar, a las capas se les funde lo que el usuario cambió en el Editor
 * (`public/edicion.json`: `capas` y `material`). Las rutas son de `public/`. Lo que no es del mapa (`capas.tsx`, `edicion.ts` y
 * `material.ts`) es común y lo pone `nuevo.py` desde `video-base/capas/`.
 */
import { useLayoutEffect, useMemo, useRef, useState, type FC } from "react";
import { AbsoluteFill, continueRender, delayRender, getRemotionEnvironment, staticFile, useCurrentFrame } from "remotion";
import { anunciaEscenas, Capas, desenfoque, Entrada, enVivo, Escenas, mueveCapa, numeros, Pistas, type Clip, type Sonido } from "./capas";
import json from "./edicion.json";
import { conCapas, entradaEn, leerEdicion, type Edicion } from "./edicion";
import geometria from "./geometria.json";
import { camaraEn, proyecta, relojEn, tope, anoEn, type Camara, type Geometria, type Mapa } from "./mapa";
import { conMaterial } from "./material";
import { Escenario } from "./escena";
import { Pintor, type Aspecto } from "./pinta";
import { cargarRelieve, type Relieve } from "./suelo";

type Letras = { tam: number; renglones: string[] };
type Doc = {
  titulo: string;
  fps: number;
  ancho: number;
  alto: number;
  duracion: number;
  css: string;
  clips: Clip[];
  videos: [];
  huecos?: Record<string, unknown>;
  escenas: { nombre: string; f0: number; f1: number }[];
  sonido?: Sonido;
  aspecto: Aspecto;
  mapa: Mapa;
  portada?: { f: number; cam: [number, number, number, number]; v: Letras; h: Letras };
};

export const datos = json as unknown as Doc;
export const forma = geometria as unknown as Geometria;
const M = datos.mapa;

anunciaEscenas(datos.escenas, datos.fps);

/** Las fuentes del estilo viven en public/assets/mapas/fonts. */
export const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/mapas/fonts/${f}`)}")`);
export const cargarFuentes = () =>
  Promise.all([...document.fonts].filter((f) => f.family.replace(/["']/g, "").startsWith("Mapas")).map((f) => f.load())).catch(() => []);
export const formato = datos.alto > datos.ancho ? "vertical" : "horizontal";

/** Lo que cambia con el cuadro dentro de una capa que lleva `d` cuadros puesta y a la que le quedan `quedan`. */
function mover(el: HTMLElement, d: number, quedan: number, dura: number, c: Camara) {
  // Con una placa detrás, la caja mide lo que su renglón más largo: CSS la dejaría del ancho entero.
  if (datos.aspecto === "cartel")
    for (const x of el.querySelectorAll<HTMLElement>(".ma-titulo:not([data-justo]), .ma-nota:not([data-justo])")) {
      const r = document.createRange();
      r.selectNodeContents(x);
      x.style.width = `${Math.ceil(r.getBoundingClientRect().width / (el.getBoundingClientRect().width / datos.ancho)) + 1}px`;
      x.dataset.justo = "1";
    }
  for (const x of el.querySelectorAll<HTMLElement>("[data-ancla]")) {
    const [ax, ay] = numeros(x.dataset.ancla);
    const [dx, dy, w, h] = numeros(x.dataset.corre);
    const [px, py] = proyecta(c, datos.ancho, datos.alto, ax + 360 * Math.round((c.x - ax) / 360), ay);
    x.style.transform = `translate(${px}px,${py}px)`;
    for (const y of x.children) if (!y.classList.contains("ma-hilo")) (y as HTMLElement).style.translate = `${dx}px ${dy}px`;
    // El que se va del cuadro con la cámara se apaga antes de quedar cortado.
    const dentro = Math.min(px + dx - 20, datos.ancho - (px + dx + w) - 20, py + dy - 20, datos.alto - (py + dy + h) - 20);
    x.style.opacity = String(tope(dentro / 40));
  }
  mueveCapa(el, d, quedan, dura);
}

/** El mapa: un lienzo del tamaño del cuadro, pintado entero en cada uno. */
let relieve: Relieve | null = null;
/** El relieve, una sola vez: sin él no se pinta nada. */
export const cargarMapa = async () => {
  relieve ??= await cargarRelieve(staticFile);
};
export const Lienzo: FC<{ f: number; ancho: number; alto: number; cam?: Camara }> = ({ f, ancho, alto, cam }) => {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const pintor = useRef<Pintor | null>(null);
  useLayoutEffect(() => {
    const c = lienzo.current;
    if (!c || !relieve) return;
    pintor.current ??= new Pintor(M, forma, datos.aspecto, ancho, alto, getComputedStyle(c), relieve, getRemotionEnvironment().isRendering ? 1 : 2);
    pintor.current.pinta(c.getContext("2d")!, f, cam);
  }, [f, ancho, alto, cam]);
  return <canvas ref={lienzo} width={ancho} height={alto} />;
};

/** El año y su línea del tiempo: del principio al fin de lo que se cuenta, con una marca en cada fecha con dato. */
const RelojDelMapa: FC<{ f: number }> = ({ f }) => {
  const r = M.relojes.find((x) => f >= x.f0 && f < x.f1);
  if (!r) return null;
  const { x, y, tam, derecha, pista } = M.reloj;
  const { texto, era } = relojEn(r, f);
  const [a, b] = r.limites;
  const en = (v: number) => (b > a ? tope((v - a) / (b - a)) * 100 : 100);
  return (
    <>
      <div className="ma-reloj" style={{ top: y - tam, fontSize: r.tam ?? tam, height: tam, display: "flex", alignItems: "flex-end", ...(derecha ? { right: datos.ancho - x } : { left: x }) }}>
        <span>
          {texto}
          {era >= 0 ? <small>{M.era[era]}</small> : null}
        </span>
      </div>
      {b > a ? (
        <div className="ma-pista" style={{ left: pista[0], top: pista[1], width: pista[2] }}>
          {r.cortes.map(([v, w]) => (
            <b key={v} style={{ left: `${en(v)}%`, width: `calc(${en(w) - en(v)}% + 4px)` }} />
          ))}
          <i style={{ width: `${en(anoEn(r, f))}%` }} />
        </div>
      ) : null}
    </>
  );
};

/** Cuántos quedan en un recuento: la cifra baja con las figuras que se van. */
const Cuenta: FC<{ f: number }> = ({ f }) => {
  const e = M.escenas.find((q) => q.cuenta && f >= q.f0 && f < q.f1);
  if (!e) return null;
  const { x, y, tam, derecha } = M.cuenta ?? { ...M.reloj, y: M.reloj.y - M.reloj.tam * 1.15, tam: M.reloj.tam * 1.5 };
  return (
    <div className="ma-reloj ma-cuenta" style={{ top: y, fontSize: tam, ...(derecha ? { right: datos.ancho - x } : { left: x }) }}>
      {Escenario.quedan(e, f)}
      <small>{e.que}</small>
    </div>
  );
};

export const Mapas: FC = () => {
  const frame = useCurrentFrame();
  const raiz = useRef<HTMLDivElement>(null);
  const [listo] = useState(() => delayRender("Las fuentes del estilo, la edición a mano y las fotos"));
  const [vista, setVista] = useState<{ edicion: Edicion; clips: Clip[] } | null>(null);

  useLayoutEffect(() => {
    void Promise.all([cargarFuentes(), leerEdicion(staticFile("edicion.json")).then(enVivo), cargarMapa()]).then(([, ed]) => {
      const suyo = conMaterial({ fps: datos.fps, huecos: datos.huecos, clips: datos.clips, videos: datos.videos }, ed);
      setVista({ edicion: ed, clips: conCapas(suyo.clips, ed, datos.duracion).clips });
    });
  }, []);
  useLayoutEffect(() => {
    if (!vista) return;
    // Una foto sin cargar saldría en blanco en su primer cuadro.
    const fotos = [...(raiz.current?.querySelectorAll("img") ?? [])].map((i) => i.decode().catch(() => undefined));
    void Promise.all(fotos).then(() => continueRender(listo));
  }, [vista, listo]);

  const cam = useMemo(() => camaraEn(M.camara, frame), [frame]);
  useLayoutEffect(() => {
    for (const el of raiz.current?.querySelectorAll<HTMLElement>(":scope > [data-f0]") ?? []) {
      const [f0, f1] = [Number(el.dataset.f0), Number(el.dataset.f1)];
      const dentro = frame >= f0 && frame < f1;
      el.style.display = dentro ? "" : "none";
      if (dentro) mover(el, frame - f0, f1 >= datos.duracion ? Infinity : f1 - frame, f1 - f0, cam);
    }
  }, [frame, vista, cam]);

  const apaga = Math.max(0, ...M.velos.map((v) => (frame >= v.f0 - 6 && frame < v.f1 + 8 ? Math.min(tope((frame - v.f0 + 7) / 12), tope((v.f1 + 8 - frame) / 12)) : 0)));
  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null;
  return (
    <AbsoluteFill className="ma-marco" data-aspecto={datos.aspecto} data-formato={formato} style={{ filter: desenfoque(entrada) }}>
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: "isolate" }}>
        <div ref={raiz} className="ma-cuadro" style={{ width: datos.ancho, height: datos.alto }}>
          {vista ? <Lienzo f={frame} ancho={datos.ancho} alto={datos.alto} /> : null}
          {apaga ? <div className="ma-apaga" style={{ opacity: apaga }} /> : null}
          {vista ? <RelojDelMapa f={frame} /> : null}
          {vista ? <Cuenta f={frame} /> : null}
          {vista ? <Capas clips={vista.clips} /> : null}
        </div>
      </AbsoluteFill>
      <Entrada entrada={entrada} />
      <Pistas sonido={datos.sonido} duracion={datos.duracion} fps={datos.fps} />
      <Escenas escenas={datos.escenas} />
    </AbsoluteFill>
  );
};
