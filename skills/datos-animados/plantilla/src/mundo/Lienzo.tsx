/**
 * El lugar en 3D debajo de los textos del video: un lienzo con el cuadro que toca y, en una comparación, el rótulo de cada
 * grupo sobre él. Solo se carga en el aspecto `mundo`. Todo sale del cuadro, así que dos navegadores que dibujan tramos
 * distintos dan lo mismo.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC } from "react";
import { continueRender, delayRender, getRemotionEnvironment, staticFile } from "remotion";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { TTFLoader } from "three/examples/jsm/loaders/TTFLoader.js";
import { Elenco } from "./elenco.ts";
import { Plan, type Doc } from "./plan.ts";

/** Por software, el primer cuadro tarda unos segundos: compila los materiales y hace los modelos. */
const PACIENCIA = 180_000;
type Props = {
  doc: Doc;
  ancho: number;
  alto: number;
  duracion: number;
  fps: number;
  f: number;
  /** Lo que dice el rótulo `clave` de la capa `capa`, con lo que cambió el Editor. */
  rotulo?: (capa: string, clave: string) => string;
};

export const Escena: FC<Props> = ({ doc, ancho, alto, duracion, fps, f, rotulo }) => {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const plan = useMemo(() => new Plan(doc, ancho, alto, duracion), [doc, ancho, alto, duracion]);
  const [elenco, setElenco] = useState<Elenco | null>(null);
  // La espera se pide ya montado: detrás de un Suspense, React puede empezar este componente, dejarlo y empezar otro, y la
  // espera del que dejó no la soltaba nadie.
  const espera = useRef<number | null>(null);
  useLayoutEffect(() => {
    const h = delayRender("La escena en 3D", { timeoutInMilliseconds: PACIENCIA });
    espera.current = h;
    return () => continueRender(h);
  }, []);
  const pintado = useRef("");
  // En el monitor en vivo, a media medida: se mueve sin esperar.
  const escala = getRemotionEnvironment().isRendering ? 1 : 0.5;

  useEffect(() => {
    let vivo = true;
    let hecho: Elenco | null = null;
    void fetch(staticFile("assets/datos/fonts/ArchivoBlack-Regular.ttf"))
      .then((r) => r.arrayBuffer())
      .then((ttf) => {
        if (!vivo || !lienzo.current) return;
        hecho = new Elenco(lienzo.current, plan, new Font(new TTFLoader().parse(ttf)), escala);
        pintado.current = "";
        setElenco(hecho);
      });
    return () => {
      vivo = false;
      hecho?.r.dispose();
    };
  }, [plan, escala]);

  const toma = plan.tomaEn(f);
  useLayoutEffect(() => {
    if (!elenco) return;
    // Detrás de una gráfica el lugar está quieto: se pinta una vez.
    const cual = toma.velo ? `velo ${toma.f0}` : String(f);
    if (pintado.current !== cual) elenco.pinta(f, fps);
    pintado.current = cual;
    if (espera.current !== null) continueRender(espera.current);
  }, [elenco, f, fps, toma]);

  const capa = toma.rotulos ?? "";
  return (
    <div className={`da-escena da-toma-${toma.forma}${toma.velo ? " da-velada" : ""}${ancho > alto ? " da-ancha" : ""}`}>
      <canvas ref={lienzo} width={ancho * escala} height={alto * escala} />
      {toma.rotulo && rotulo
        ? plan.rotulosEn(f).map((r) => (
            <div key={r.id} className="da-rotulo" style={{ left: r.x, top: r.y, width: toma.rotulo?.[0], height: toma.rotulo?.[1], borderTopColor: `var(--c${r.color % 3})` }}>
              <div className="da-rotulo-nombre">{rotulo(capa, `fila:${r.id}`)}</div>
              <div className="da-rotulo-cifra">{rotulo(capa, `valor:${r.id}`)}</div>
            </div>
          ))
        : null}
    </div>
  );
};
