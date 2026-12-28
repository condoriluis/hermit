// El texto, palabra por palabra al ritmo de la voz (arriba en vertical; en horizontal, en el tercio de abajo, junto al
// personaje: `ZONA.texto`): el relleno en gris, lo que carga sentido en negrita, y una palabra por frase con la caja
// de selección de Figma (borde azul y dos tiradores). Cada palabra entra con desenfoque en ~5 cuadros y el renglón se
// recentra poco a poco mientras entra. La frase nueva borra la anterior; el primer renglón no se mueve y el segundo cae
// debajo.
import { measureText } from "@remotion/layout-utils";
import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import datos from "../datos/momentos.json";
import { cuadro, FRASES, PALABRAS } from "../tiempo";
import { AZUL, FAMILIA_FUENTE, LETRA, PALETA, SUBTAM, ZONA } from "../tema";
import { ASPECTO, encima, LETRAS_DE } from "../aspecto";
import { useEdicion } from "../edicion-viva";
import { esIcono, Glifo } from "./iconos";

// La misma letra en los dos formatos: un horizontal se ve más chico, y encogida no se lee a 480×270.
const TAM = SUBTAM;
const ENTRA = 5; // cuadros
const ANTES = 1; // la palabra asoma un cuadro antes de oírse
// El interlineado, la separación entre palabras y el tamaño del ícono salen del tamaño elegido (`tam` en el componente).

const suave = Easing.bezier(0.2, 0.7, 0.2, 1);

type Ficha = { texto: string; icono?: string | null; clave: boolean; caja: boolean; desde: number; ancho: number };

/** El ícono delante de una palabra: un nombre de Phosphor («LockSimpleOpen») o una imagen de public («logos/x.png»). */
const IconoPalabra: React.FC<{ valor: string; color: string; tam: number }> = ({ valor, color, tam }) => (
  <span style={{ display: "inline-flex", verticalAlign: "-0.12em", marginRight: tam * 0.2 }}>
    {esIcono(valor) ? (
      <Glifo nombre={valor} tam={tam * 0.92} color={color} />
    ) : (
      <Img src={staticFile(valor)} style={{ width: tam * 0.92, height: tam * 0.92, borderRadius: tam, display: "block" }} />
    )}
  </span>
);

// Lo que carga sentido, en negra; el relleno, más fino y algo transparente, del mismo color: en gris (#8a8a8a sobre
// casi negro) no se leía en el celular.
const PESO = { clave: ASPECTO ? LETRAS_DE.pesos[1] : 800, relleno: ASPECTO ? LETRAS_DE.pesos[0] : 600 };
const RELLENO = 0.74;

const medir = (texto: string, clave: boolean, tam: number, fuente: string) =>
  measureText({ text: texto, fontFamily: fuente, fontSize: tam, fontWeight: String(clave ? PESO.clave : PESO.relleno), letterSpacing: "-0.01em" })
    .width;

/** Cómo se marca la palabra de cada frase: la caja de selección de siempre, o la marca de la letra del video. */
const MARCA_CAJA = ASPECTO ? LETRAS_DE.marca : "color";
const CON_CONTADOR = Boolean((datos as { contador?: unknown }).contador);

/** La palabra de subtítulo ya resuelta: texto, marcas del karaoke y su segundo en la voz. */
type PalabraKaraoke = { t: string; icono?: string | null; clave: boolean; caja: boolean; s: number };

export const Subtitulos: React.FC<{ texto: string; tenue: string }> = ({ texto, tenue }) => {
  const f = useCurrentFrame();
  // La edición a mano (`public/edicion.json`, V8): estilo y, si el Editor las guardó, las frases con su texto y
  // tiempos por palabra (`frases`); sin ellas, las que midió la voz (`voz.json`).
  const ed = useEdicion().subtitulos;
  const tam = ed?.tamano && ed.tamano > 0 ? ed.tamano : TAM;
  const fuente = ed?.fuente ? (FAMILIA_FUENTE[ed.fuente] ?? LETRA) : LETRAS_DE.texto;
  const colorEd = ed?.color ?? texto;
  const dx = ed?.desplazaX ?? 0;
  const dy = ed?.desplazaY ?? 0;
  const cajaColor = ed?.cajaColor ?? (ASPECTO && MARCA_CAJA !== "color" ? PALETA.luz : AZUL);
  const espacio = tam * 0.27;
  const icono = tam * 1.12;
  const paso = tam * 1.16;
  // Las frases que se dibujan: las del Editor si las hay; si no, las medidas (índice `i` → su segundo en PALABRAS).
  const frases: PalabraKaraoke[][] = ed?.frases?.length
    ? ed.frases.map((fr) => fr.palabras.map((p) => ({ t: p.t, icono: p.icono ?? null, clave: !!p.clave, caja: !!p.caja, s: p.s })))
    : FRASES.map((fr) => fr.palabras.map((p) => ({ t: p.t, icono: p.icono, clave: p.clave, caja: p.caja, s: PALABRAS[p.i]?.s ?? 0 })));
  const n = frases.findLastIndex((fr) => fr.length > 0 && cuadro(fr[0].s) - ANTES <= f);
  if (n < 0) return null;
  const fichas: Ficha[] = frases[n].map((p) => ({
    texto: p.t,
    icono: p.icono,
    clave: p.clave,
    caja: p.caja,
    desde: cuadro(p.s) - ANTES,
    ancho: medir(p.t, p.clave, tam, fuente) + (p.icono ? icono : 0),
  }));

  // Los renglones salen de la frase entera, así no cambian mientras aparecen las palabras.
  const renglones: Ficha[][] = [[]];
  let usado = 0;
  for (const ficha of fichas) {
    const extra = (renglones.at(-1)!.length ? espacio : 0) + ficha.ancho;
    if (usado + extra > ZONA.texto.ancho && renglones.at(-1)!.length) {
      renglones.push([]);
      usado = 0;
    }
    renglones.at(-1)!.push(ficha);
    usado += (renglones.at(-1)!.length > 1 ? espacio : 0) + ficha.ancho;
  }

  const avance = (fi: Ficha) => interpolate(f, [fi.desde, fi.desde + ENTRA], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: suave });
  // Lo que se está diciendo ahora va entero; lo ya dicho se apaga poco a poco (el gris del que habla de los
  // subtítulos palabra a palabra: el ojo sabe en qué palabra va la voz sin tener que leer todo). La palabra con
  // caja —la que carga el sentido— se apaga menos: sigue leyéndose.
  const recientes = (fi: Ficha) =>
    interpolate(f, [fi.desde + ENTRA + 10, fi.desde + ENTRA + 26], [1, fi.clave ? 0.72 : 0.5], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: suave,
    });

  return (
    <>
      {renglones.map((renglon, r) => {
        // Ancho de lo que ya se ve: la palabra que entra suma su ancho poco a poco, y el renglón se recentra solo.
        let visible = 0;
        renglon.forEach((fi, k) => (visible += avance(fi) * (fi.ancho + (k ? espacio : 0))));
        let x = ZONA.texto.x + dx - visible / 2;
        // Con contador debajo, los renglones de más crecen hacia arriba: hacia abajo se encimaban con él («cebolla.» sobre «40×»).
        const y = ZONA.texto.centro - tam / 2 + dy + (r - (CON_CONTADOR ? renglones.length - 1 : 0)) * paso;
        return renglon.map((fi, k) => {
          const a = avance(fi);
          const izquierda = x + (k ? espacio * a : 0);
          x += a * (fi.ancho + (k ? espacio : 0));
          if (a <= 0) return null;
          // En una placa del color de la luz, la palabra lleva el color que se lee encima.
          const color = fi.caja && MARCA_CAJA === "placa" && /^#[0-9a-f]{6}$/i.test(cajaColor) ? encima(cajaColor) : colorEd;
          return (
            <div key={`${r}-${k}`} style={{ position: "absolute", left: izquierda, top: y, height: tam * 1.15, whiteSpace: "nowrap" }}>
              {fi.caja ? <Caja ancho={fi.ancho} alto={tam * 1.12} avance={a} color={cajaColor} /> : null}
              <span
                style={{
                  display: "inline-block",
                  fontFamily: fuente,
                  fontSize: tam,
                  fontWeight: fi.clave ? PESO.clave : PESO.relleno,
                  letterSpacing: "-0.01em",
                  lineHeight: 1.12,
                  color,
                  opacity: a * (fi.clave ? 1 : RELLENO) * recientes(fi),
                  filter: `blur(${(1 - a) * 12}px)`,
                  transform: `translateY(${(1 - a) * 10}px)`,
                }}
              >
                {fi.icono ? <IconoPalabra valor={fi.icono} color={color} tam={tam} /> : null}
                {fi.texto}
              </span>
            </div>
          );
        });
      })}
    </>
  );
};

const Caja: React.FC<{ ancho: number; alto: number; avance: number; color: string }> = ({ ancho, alto, avance, color }) => {
  const pad = 10;
  if (MARCA_CAJA !== "color") {
    const base: React.CSSProperties = { position: "absolute", left: -pad, width: (ancho + pad * 2) * avance, background: color };
    if (MARCA_CAJA === "placa") return <div style={{ ...base, top: -2, height: alto + 2 }} />;
    if (MARCA_CAJA === "raya") return <div style={{ ...base, left: 0, width: ancho * avance, top: alto * 0.94, height: 7 }} />;
    if (MARCA_CAJA === "tinta") return <div style={{ ...base, top: alto * 0.5, height: alto * 0.42, opacity: 0.55 }} />;
    return (
      <svg width={ancho + pad * 2} height={26} viewBox="0 0 100 26" preserveAspectRatio="none" style={{ position: "absolute", left: -pad, top: alto * 0.84, clipPath: `inset(-10px ${(1 - avance) * 100}% -10px 0)`, overflow: "visible" }}>
        <path d="M2 14 C 22 4, 44 20, 62 11 S 92 9, 98 15" fill="none" stroke={color} strokeWidth={10} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  const tirador = (estilo: React.CSSProperties) => (
    <div
      style={{
        position: "absolute",
        width: 17,
        height: 17,
        borderRadius: 9,
        background: color,
        transform: `scale(${interpolate(avance, [0.3, 1], [0, 1], { extrapolateLeft: "clamp" })})`,
        ...estilo,
      }}
    />
  );
  return (
    <div
      style={{
        position: "absolute",
        left: -pad,
        top: -2,
        width: ancho + pad * 2,
        height: alto + 4,
        border: `3px solid ${color}`,
        background: `color-mix(in srgb, ${color} 16%, transparent)`,
        opacity: avance,
      }}
    >
      {tirador({ left: -10, top: -10 })}
      {tirador({ right: -10, bottom: -10 })}
    </div>
  );
};
