// Los subtítulos, frase por frase al ritmo de la voz (arriba en vertical; en horizontal, en el tercio de abajo, junto al
// personaje: `ZONA.texto`): la frase entra entera, con desenfoque, en ~5 cuadros, y la palabra que se dice lleva el color
// de la luz del video (`karaoke.ts`). Lo que carga sentido va en negrita, y una palabra por frase con la caja de
// selección de Figma (borde azul y dos tiradores), que se pone al decirse. La frase nueva borra la anterior; el primer
// renglón no se mueve y el segundo cae debajo.
import { measureText } from "@remotion/layout-utils";
import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import datos from "../datos/momentos.json";
import { cuadro, FRASES, PALABRAS } from "../tiempo";
import { correTexto } from "../director/guion";
import { AZUL, FAMILIA_FUENTE, LETRA, PALETA, SUBTAM, ZONA } from "../tema";
import { ASPECTO, encima, LETRAS_DE, mezcla } from "../aspecto";
import { useEdicion } from "../edicion-viva";
import { esIcono, Glifo } from "./iconos";
import { aHex, ANTES, colorEn, coloresDe, ENTRA, marcaEn, tintaDe, viveEn } from "./karaoke";

// La misma letra en los dos formatos: un horizontal se ve más chico, y encogida no se lee a 480×270.
const TAM = SUBTAM;
/** Cuánto tiñe la caja de selección lo que encierra. */
const TINTE = 0.16;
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

// Lo que carga sentido, en negra; el relleno, más fino. Los dos, enteros: transparentes o en gris no se leían en el celular.
const PESO = { clave: ASPECTO ? LETRAS_DE.pesos[1] : 800, relleno: ASPECTO ? LETRAS_DE.pesos[0] : 600 };

const medir = (texto: string, clave: boolean, tam: number, fuente: string) =>
  measureText({ text: texto, fontFamily: fuente, fontSize: tam, fontWeight: String(clave ? PESO.clave : PESO.relleno), letterSpacing: "-0.01em" })
    .width;

/** Cómo se marca la palabra de cada frase: la caja de selección de siempre, o la marca de la letra del video. */
const MARCA_CAJA = ASPECTO ? LETRAS_DE.marca : "color";
const CON_CONTADOR = Boolean((datos as { contador?: unknown }).contador);

/** La palabra de subtítulo ya resuelta: texto, marcas del karaoke y su segundo en la voz. */
type PalabraKaraoke = { t: string; icono?: string | null; clave: boolean; caja: boolean; s: number };

export const Subtitulos: React.FC<{ texto: string; fondo: string }> = ({ texto, fondo }) => {
  const f = useCurrentFrame();
  // La edición a mano (`public/edicion.json`, V8): estilo y, si el Editor las guardó, las frases con su texto y
  // tiempos por palabra (`frases`); sin ellas, las que midió la voz (`voz.json`).
  const ed = useEdicion().subtitulos;
  const tam = ed?.tamano && ed.tamano > 0 ? ed.tamano : TAM;
  const fuente = ed?.fuente ? (FAMILIA_FUENTE[ed.fuente] ?? LETRA) : LETRAS_DE.texto;
  const dx = ed?.desplazaX ?? 0;
  const dy = ed?.desplazaY ?? 0;
  const cajaColor = ed?.cajaColor ?? (ASPECTO && MARCA_CAJA !== "color" ? PALETA.luz : AZUL);
  // La caja de selección tiñe un poco lo que encierra: ahí la palabra se lee sobre ese color, no sobre el fondo.
  const sobre = { fondo: aHex(fondo) ?? fondo, caja: aHex(cajaColor) };
  const colores = coloresDe(ed?.color ?? texto, fondo, PALETA.luz);
  const enCaja = MARCA_CAJA === "color" && sobre.caja && sobre.fondo.startsWith("#") ? coloresDe(ed?.color ?? texto, mezcla(sobre.fondo, sobre.caja, TINTE), PALETA.luz) : colores;
  // En una placa, la palabra lleva el color que se lee encima, y cambia por donde va la placa.
  const placa = MARCA_CAJA === "placa" && sobre.caja ? encima(sobre.caja) : null;
  const marcaColor = MARCA_CAJA === "tinta" ? tintaDe(cajaColor, fondo, colores.resto) : cajaColor;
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

  // Un solo sitio para toda la frase, para que no se mueva mientras se lee.
  const corre = correTexto(fichas[0].desde, Math.max(fichas[0].desde, (frases[n + 1]?.length ? cuadro(frases[n + 1][0].s) : fichas.at(-1)!.desde + 12) - 4));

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

  // La frase, entera desde su primera palabra; cuál se está diciendo lo dice el color.
  const entra = interpolate(f, [fichas[0].desde, fichas[0].desde + ENTRA], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: suave });
  const sigue = (fi: Ficha) => fichas[fichas.indexOf(fi) + 1]?.desde ?? Number.POSITIVE_INFINITY;

  return (
    <>
      {renglones.map((renglon, r) => {
        let x = ZONA.texto.x + corre + dx - renglon.reduce((s, fi, k) => s + fi.ancho + (k ? espacio : 0), 0) / 2;
        // Con contador debajo, los renglones de más crecen hacia arriba: hacia abajo se encimaban con él («cebolla.» sobre «40×»).
        const y = ZONA.texto.centro - tam / 2 + dy + (r - (CON_CONTADOR ? renglones.length - 1 : 0)) * paso;
        return renglon.map((fi, k) => {
          const izquierda = x + (k ? espacio : 0);
          x = izquierda + fi.ancho;
          const vive = viveEn(f, fi.desde, sigue(fi));
          const marca = marcaEn(f, fi.desde);
          // Sobre la tinta, que es de la misma luz, la palabra marcada no se tiñe: se perdería.
          const color = fi.caja && MARCA_CAJA !== "raya" && MARCA_CAJA !== "brocha" ? (MARCA_CAJA === "color" ? colorEn(enCaja, vive) : colores.resto) : colorEn(colores, vive);
          const palabra = (c: string, estilo: React.CSSProperties = {}) => (
            <span
              style={{
                display: "inline-block",
                fontFamily: fuente,
                fontSize: tam,
                fontWeight: fi.clave ? PESO.clave : PESO.relleno,
                letterSpacing: "-0.01em",
                lineHeight: 1.12,
                color: c,
                opacity: entra,
                filter: entra < 1 ? `blur(${(1 - entra) * 12}px)` : undefined,
                transform: `translateY(${(1 - entra) * 10}px)`,
                ...estilo,
              }}
            >
              {fi.icono ? <IconoPalabra valor={fi.icono} color={c} tam={tam} /> : null}
              {fi.texto}
            </span>
          );
          return (
            <div key={`${r}-${k}`} style={{ position: "absolute", left: izquierda, top: y, height: tam * 1.15, whiteSpace: "nowrap" }}>
              {fi.caja && marca ? <Caja ancho={fi.ancho} alto={tam * 1.12} avance={suave(marca)} color={marcaColor} /> : null}
              {fi.caja && placa && marca === 1 ? palabra(placa) : palabra(color)}
              {fi.caja && placa && marca && marca < 1 ? palabra(placa, { position: "absolute", left: 0, top: 0, clipPath: `inset(-10px ${(1 - suave(marca)) * 100}% -10px -10px)` }) : null}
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
    if (MARCA_CAJA === "tinta") return <div style={{ ...base, top: alto * 0.5, height: alto * 0.42 }} />;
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
        background: `color-mix(in srgb, ${color} ${TINTE * 100}%, transparent)`,
        opacity: avance,
      }}
    >
      {tirador({ left: -10, top: -10 })}
      {tirador({ right: -10, bottom: -10 })}
    </div>
  );
};
