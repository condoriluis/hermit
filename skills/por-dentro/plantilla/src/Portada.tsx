/**
 * La portada, dibujada con el propio objeto abierto y el título enorme. En vertical, los dos quedan en la zona que la
 * cuadrícula del perfil enseña; en horizontal, el título va a la izquierda.
 */
import { lazy, Suspense, useEffect, useState, type FC } from "react";
import { AbsoluteFill, continueRender, delayRender, staticFile, useVideoConfig } from "remotion";
import { cargarFuentes, claro, css, datos, Espera, Lienzo } from "./Dentro";
import { cargarObjeto, type Cargado } from "./objeto.ts";
import { Guion } from "./plan.ts";

const Cubierta = datos.gigante ? lazy(() => import("./gigante/Mundo").then((m) => ({ default: m.Cubierta }))) : null;

/** La de un gigante: su mejor vista, con el título en las placas de los letreros. */
const DelGigante: FC = () => {
  const { width: w, height: h } = useVideoConfig();
  const [espera] = useState(() => delayRender("Las letras de la portada"));
  useEffect(() => void cargarFuentes().then(() => continueRender(espera)), [espera]);
  const placas = (h > w ? datos.portada?.v : datos.portada?.h)?.placas ?? "";
  return (
    <AbsoluteFill className="pd-marco" data-aspecto="gigante">
      <style>{css}</style>
      <div className="pd-cuadro" style={{ width: w, height: h }}>
        {Cubierta && datos.gigante ? (
          <Suspense fallback={<Espera />}>
            <Cubierta doc={datos.gigante} ancho={w} alto={h} />
          </Suspense>
        ) : null}
        <div className="pd-capa pd-quietas" dangerouslySetInnerHTML={{ __html: placas }} />
      </div>
    </AbsoluteFill>
  );
};

const DelObjeto: FC = () => {
  const { width: w, height: h } = useVideoConfig();
  const [espera] = useState(() => delayRender("La portada", { timeoutInMilliseconds: 110000 }));
  const [c, pon] = useState<Cargado | null>(null);
  useEffect(() => void Promise.all([cargarObjeto(staticFile), cargarFuentes()]).then(([x]) => pon(x)), []);
  useEffect(() => {
    if (c) continueRender(espera);
  }, [c, espera]);
  const p = datos.portada;
  if (!p || !c) return null;
  const vertical = h > w;
  const { tam, renglones } = vertical ? p.v : p.h;
  const plan = { ...datos.dentro, ancho: w, alto: h };
  const e = new Guion(c.objeto, c.mallas, plan).posa(p.f, vertical ? { x: 0.13, y: 0.42, w: 0.74, h: 0.39 } : { x: 0.46, y: 0.07, w: 0.5, h: 0.86 });
  return (
    <AbsoluteFill className="pd-marco" data-aspecto={datos.aspecto} data-claro={claro ? "" : undefined}>
      <style>{css}</style>
      <div className="pd-cuadro" style={{ width: w, height: h }}>
        <Lienzo c={c} e={e} ancho={w} alto={h} />
        <div className="pd-portada" style={{ fontSize: tam, left: vertical ? 120 : 60, top: vertical ? 300 : 0, height: vertical ? 420 : h, display: "flex", alignItems: vertical ? "flex-start" : "center" }}>
          <div>
            {renglones.map((r) => (
              <div key={r}>{r}</div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Portada: FC = () => (datos.gigante ? <DelGigante /> : <DelObjeto />);
