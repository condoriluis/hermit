/**
 * La portada del video, dibujada con su propio mapa: el momento que mejor lo cuenta y el título enorme encima. En
 * vertical, el título queda en la zona que la cuadrícula del perfil enseña; en horizontal, a la izquierda.
 */
import { useLayoutEffect, useMemo, useState, type FC } from "react";
import { AbsoluteFill, continueRender, delayRender, useVideoConfig } from "remotion";
import { cargarFuentes, css, datos, Lienzo } from "./Mapas";
import type { Camara } from "./mapa";

export const Portada: FC = () => {
  const { width: w, height: h } = useVideoConfig();
  const [fuentes] = useState(() => delayRender("Las fuentes de la portada"));
  useLayoutEffect(() => {
    void cargarFuentes().then(() => continueRender(fuentes));
  }, [fuentes]);
  const p = datos.portada;
  const vertical = h > w;
  // La misma mirada del video, con lo que cuenta corrido para dejarle sitio al título.
  const cam = useMemo<Camara | undefined>(() => {
    if (!p) return undefined;
    const s = p.cam[2] * w;
    return { x: p.cam[0] - (vertical ? 0 : (w * 0.23) / s), y: p.cam[1] + (vertical ? (h * 0.15) / s : 0), s: s * (vertical ? 1 : 0.78), t: p.cam[3] };
  }, [p, w, h, vertical]);
  if (!p) return null;
  const { tam, renglones } = vertical ? p.v : p.h;
  return (
    <AbsoluteFill className="ma-marco" data-aspecto={datos.aspecto}>
      <style>{css}</style>
      <div className="ma-cuadro" style={{ width: w, height: h }}>
        <Lienzo f={p.f} ancho={w} alto={h} cam={cam} />
        <div style={{ position: "absolute", inset: 0, background: vertical ? "linear-gradient(rgba(var(--velo),.95) 34%, rgba(var(--velo),0) 56%)" : "linear-gradient(90deg, rgba(var(--velo),.96) 38%, rgba(var(--velo),0) 62%)" }} />
        <div className="ma-portada" style={{ fontSize: tam, left: vertical ? 120 : 60, top: vertical ? 330 : 0, height: vertical ? 480 : h, display: "flex", alignItems: vertical ? "flex-end" : "center" }}>
          <div>
            {renglones.map((r) => (
              <div key={r}>{r}</div>
            ))}
            <div style={{ width: vertical ? 150 : 120, height: 14, marginTop: 24, background: "var(--c0)" }} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
