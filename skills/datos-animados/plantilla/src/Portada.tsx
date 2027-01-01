/**
 * La portada del video, dibujada con sus datos: el título enorme y, debajo, las barras de la tabla que lo cuenta, con la
 * protagonista en su color; en el aspecto `mundo`, la escena de lo primero que se cuenta. En vertical, el título queda en la zona que la cuadrícula del perfil enseña.
 */
import { Suspense, useLayoutEffect, useState, type FC } from "react";
import { AbsoluteFill, continueRender, delayRender, useVideoConfig } from "remotion";
import { cargarFuentes, css, datos, Escena, Espera, tinte } from "./Datos";

export const Portada: FC = () => {
  const { width: w, height: h } = useVideoConfig();
  const [fuentes] = useState(() => delayRender("Las fuentes de la portada"));
  useLayoutEffect(() => {
    void cargarFuentes().then(() => continueRender(fuentes));
  }, [fuentes]);
  const p = datos.portada;
  if (!p) return null;
  const vertical = h > w;
  const zona = vertical ? { x: 120, w: 740, y: 890, h: 440 } : { x: 700, w: 520, y: 90, h: 540 };
  const hueco = 14;
  const paso = (zona.w + hueco) / p.valores.length;
  const [tam, renglones] = vertical ? [p.tam, p.renglones] : [p.tamH, p.renglonesH];
  return (
    <AbsoluteFill className="da-marco" data-aspecto={datos.aspecto} style={tinte}>
      <style>{css}</style>
      <div className="da-cuadro" style={{ width: w, height: h }}>
        <div className="da-fondo" />
        {Escena && p.mundo ? (
          <Suspense fallback={<Espera />}>
            <Escena doc={p.mundo} ancho={w} alto={h} duracion={1} fps={datos.fps} f={0} />
          </Suspense>
        ) : (
        <svg width={w} height={h} style={{ position: "absolute", inset: 0 }}>
          {p.valores.map((v, i) => (
            <rect key={i} x={zona.x + i * paso} y={zona.y + zona.h * (1 - v)} width={paso - hueco} height={zona.h * v} fill={i === p.lider ? "var(--c0)" : "var(--neutro)"} />
          ))}
          <rect x={zona.x} y={zona.y + zona.h} width={zona.w} height={6} fill="var(--eje)" />
        </svg>
        )}
        <div className="da-portada" style={{ fontSize: tam, left: vertical ? 120 : 60, top: vertical ? 310 : 0, height: vertical ? 550 : h, width: vertical ? 740 : 620 }}>
          <div>
            {renglones.map((r) => (
              <div key={r}><span className={datos.mundo ? "da-r" : undefined}>{p.clave && r.includes(p.clave) ? <>{r.split(p.clave)[0]}<span className="da-clave">{p.clave}</span>{r.split(p.clave).slice(1).join(p.clave)}</> : r}</span></div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
