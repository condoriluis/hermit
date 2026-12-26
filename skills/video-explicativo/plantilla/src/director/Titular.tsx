// El titular del gancho: la primera frase de la voz (o `titular` de momentos.json), enorme y en mayúsculas, donde van
// los subtítulos, una palabra tras otra con un golpe al decirse. Lo que se lee en el primer segundo y medio decide si el
// que va pasando videos se queda; con la letra de los subtítulos, el gancho se oía pero no se veía.
import React from "react";
import { interpolate, spring, useCurrentFrame } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { ASPECTO, encima, legible, LETRAS_DE as L } from "../aspecto";
import { renglonesQueCaben } from "../edicion";
import { useCapas } from "../edicion-viva";
import { ANCHO, LETRA, PALETA, ZONA } from "../tema";
import { TITULAR } from "./gancho";

export { TITULAR };

const TAM = 132;
/** La letra del titular: 132 px, o la que lo deja en dos renglones (el del doctor falso, de seis palabras, salió en cuatro). */
const tamDe = () => {
  const titular = TITULAR;
  if (!titular) return TAM;
  const ancho = (k: number) => titular.palabras.reduce((s, p) => s + measureText({ text: p.t, fontFamily: LETRA, fontSize: k, fontWeight: "800" }).width + k * 0.28, 0);
  let k = TAM;
  while (k > 70 && ancho(k) > ZONA.texto.ancho * 1.75) k -= 4;
  return k;
};

/** Hasta cuándo se ve el titular, con lo que el Editor le cambió. */
export const useHastaTitular = () => {
  const capa = useCapas().get("titular");
  return TITULAR ? (capa?.f1 ?? TITULAR.hasta) : -1;
};

/** El titular de un video con `aspecto`: en su letra, y la palabra que remata marcada a su manera. */
const TitularAspecto: React.FC = () => {
  const f = useCurrentFrame();
  const capa = useCapas().get("titular");
  const x = capa?.textos.titular;
  if (!capa || !x || f < capa.f0 || f > capa.f1 + 6) return null;
  const sale = interpolate(f, [capa.f1, capa.f1 + 6], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const dicho = L.mayus ? x.t.toUpperCase() : x.t;
  const texto = x.corta ? renglonesQueCaben(dicho, x.tam, { ...x.corta, tam: x.tam, em: L.em }).join("\n") : dicho;
  const palabras = texto.split(/([ \n])/).filter(Boolean);
  const ultima = palabras.findLastIndex((w) => w.trim());
  const luz = legible(PALETA.luz, "#111111", 4.5);
  const alto = x.tam * (L.trazo ? 1.08 : 1.2);
  let k = -1;
  return (
    // Su último renglón cae donde el de siempre: con dos, crece hacia arriba y no se encima con lo que hay debajo.
    <div style={{ position: "absolute", left: ZONA.texto.x - ZONA.texto.ancho / 2 - 20, width: ZONA.texto.ancho + 40, bottom: `calc(100% - ${Math.round(ZONA.texto.centro + x.tam * 0.72)}px)`, fontFamily: L.titulo, fontWeight: L.peso, fontSize: x.tam, wordSpacing: ".06em", textAlign: "center", textWrap: "balance", whiteSpace: "pre-line", lineHeight: `${alto}px`, opacity: sale, transform: `scale(${0.92 + 0.08 * sale})` }}>
      {palabras.map((w, i) => {
        if (!w.trim()) return <React.Fragment key={i}>{w}</React.Fragment>;
        k++;
        // Entero en medio segundo, tenga las palabras que tenga; en el primer cuadro del video ya se leen las primeras.
        const desde = capa.f0 - (capa.f0 ? 0 : 6) + Math.min(k * 3, 15);
        const a = spring({ frame: f - desde, fps: 30, config: { damping: 12, stiffness: 210, mass: 0.6 } });
        const remata = i === ultima;
        const marca: React.CSSProperties = !remata
          ? {}
          : L.marca === "placa"
            ? { background: PALETA.luz, color: encima(PALETA.luz), padding: "0 .16em", WebkitTextStroke: "0", textShadow: "none" }
            : L.marca === "raya"
              ? { textDecoration: "underline", textDecorationColor: luz, textDecorationThickness: ".07em", textUnderlineOffset: ".12em", fontStyle: "italic" }
              : L.marca === "tinta"
                ? { background: "#ffffff", color: "#111111", padding: "0 .14em", textShadow: "none" }
                : { color: luz };
        const base: React.CSSProperties = L.trazo ? { WebkitTextStroke: `${Math.round(x.tam * L.trazo)}px #111111`, paintOrder: "stroke fill", textShadow: "0 10px 30px rgba(0,0,0,.45)" } : { textShadow: "0 3px 5px rgba(0,0,0,.75), 0 0 34px rgba(0,0,0,.7)" };
        return (
          <span key={i} style={{ display: "inline-block", fontFamily: L.titulo, fontWeight: L.peso, fontSize: x.tam, color: "#ffffff", ...base, ...marca, opacity: f < desde ? 0 : Math.min(1, a * 2), transform: `translateY(${(1 - a) * x.tam * 0.25}px) scale(${1.22 - 0.22 * a})` }}>
            {w}
          </span>
        );
      })}
    </div>
  );
};

export const Titular: React.FC = () => (ASPECTO ? <TitularAspecto /> : <TitularDeSiempre />);

const TitularDeSiempre: React.FC = () => {
  const f = useCurrentFrame();
  if (!TITULAR || f > TITULAR.hasta + 6) return null;
  const TAM = tamDe();
  const sale = interpolate(f, [TITULAR.hasta, TITULAR.hasta + 6], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Los renglones, del ancho del texto: las palabras que caben en uno, a tamaño fijo.
  const renglones: { t: string; desde: number; ancho: number }[][] = [[]];
  let usado = 0;
  const espacio = TAM * 0.28;
  for (const p of TITULAR.palabras) {
    const ancho = measureText({ text: p.t, fontFamily: LETRA, fontSize: TAM, fontWeight: "800" }).width;
    if (usado + ancho > ZONA.texto.ancho && renglones.at(-1)!.length) {
      renglones.push([]);
      usado = 0;
    }
    renglones.at(-1)!.push({ ...p, ancho });
    usado += ancho + espacio;
  }
  const ultima = TITULAR.palabras.length - 1;
  let k = -1;
  return (
    // En dos renglones sube medio renglón: bajando, el segundo se encimaba con la foto del gancho. Centrado en
    // ZONA.texto.x: el margen 2x − ANCHO lo hace en cualquier formato (con x − 540, en horizontal caía 343 px a la
    // derecha, encima del personaje y de la duración de YouTube en la miniatura; 9 nov 2026).
    <div style={{ position: "absolute", left: 0, right: 0, top: ZONA.texto.centro - TAM * 0.62 - (renglones.length > 1 ? TAM * 0.6 : 0), opacity: sale, transform: `scale(${0.9 + 0.1 * sale})` }}>
      {renglones.map((r, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "center", gap: espacio, height: TAM * 1.05, marginLeft: 2 * ZONA.texto.x - ANCHO }}>
          {r.map((p) => {
            k++;
            const a = spring({ frame: f - p.desde, fps: 30, config: { damping: 11, stiffness: 220, mass: 0.6 } });
            if (f < p.desde) return <span key={k} style={{ width: p.ancho }} />;
            return (
              <span
                key={k}
                style={{
                  display: "inline-block",
                  fontFamily: LETRA,
                  fontWeight: 800,
                  fontSize: TAM,
                  lineHeight: 1,
                  letterSpacing: "-0.02em",
                  // La última palabra, la que remata, del color de la luz del video.
                  color: k === ultima ? PALETA.luz : "#ffffff",
                  WebkitTextStroke: `${Math.round(TAM * 0.076)}px #111111`,
                  paintOrder: "stroke fill",
                  textShadow: "0 10px 30px rgba(0,0,0,0.45)",
                  // Entra un 25 % más grande y desde abajo: con 1.6 tapaba a la de al lado («TU PIERNADORMIDA», «RETENIDOPAGA»).
                  transform: `translateY(${(1 - a) * TAM * 0.25}px) scale(${interpolate(a, [0, 1], [1.25, 1])}) rotate(${(1 - a) * -4}deg)`,
                  opacity: Math.min(1, a * 2),
                }}
              >
                {p.t}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};
