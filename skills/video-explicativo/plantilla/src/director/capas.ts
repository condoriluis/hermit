// Lo que se escribe en el video y se puede cambiar desde el Editor, como capas de `src/edicion.json`: el titular del
// gancho, los letreros de los capítulos, las tarjetas, la nota del contador y el cierre, cada una con sus textos y los
// cuadros en que se ve. Lo declara `escribir.mjs` y lo dibujan sus componentes con lo cambiado puesto (edicion-viva.ts).
// Solo en un video con `aspecto`: los de antes declaran sus tarjetas de solo lectura, como siempre.
import { ASPECTO, LETRAS_DE } from "../aspecto";
import { campo, htmlDeCampos, type Campo } from "../edicion";
import { FIJAS } from "../idioma";
import { MARCA } from "../marca";
import { DURACION } from "../tiempo";
import { ZONA } from "../tema";
import { TITULAR } from "./gancho";
import { CANAL, CAPITULOS_V, conTarjeta, CUENTAS, etiqueta, GUION, letreroDe, PASOS, saleTarjeta } from "./guion";
import { camposDe } from "./medidas";

export type Capa = { id: string; f0: number; f1: number; pieza: "titular" | "tarjeta" | "textos"; editable?: boolean; html: string };

const L = LETRAS_DE;
/** El titular del gancho: en dos renglones como mucho, con la letra más grande que cabe. */
export const CAMPO_TITULAR: Campo | null = TITULAR && campo("titular", TITULAR.palabras.map((p) => p.t).join(" "), { ancho: ZONA.texto.ancho, max: L.tam, min: 70, em: L.em + 0.02, renglones: 2 });

/** Los textos del cierre. La foto y el logo son de la marca de la carpeta, no del video. */
export const camposDelCierre = (): Campo[] => {
  if (MARCA.red === "ninguna") return [];
  const dice = FIJAS.redes[MARCA.red];
  const t = { em: L.emTexto };
  return [
    campo("nombre", MARCA.nombre, { ancho: 560, max: 84, min: 44, em: L.em, renglones: 2 }),
    ...(dice.sub ? [campo("sub", dice.sub, { ...t, ancho: 560, max: 38, min: 32, renglones: 1 })] : []),
    campo("boton", dice.boton[0], { ...t, ancho: 560, max: 50, min: 38, renglones: 1 }),
    campo("hecho", dice.boton[1], { ...t, ancho: 520, max: 50, min: 38, renglones: 1 }),
    campo("donde", MARCA.red === "web" ? MARCA.nombre : FIJAS.perfil, { ...t, ancho: 640, max: 46, min: 36, renglones: 1 }),
  ];
};

export const CAPAS: Capa[] = (() => {
  if (!ASPECTO) return [];
  const fuera: Capa[] = [];
  if (TITULAR && CAMPO_TITULAR) fuera.push({ id: "titular", f0: 0, f1: TITULAR.hasta, pieza: "titular", editable: true, html: htmlDeCampos([CAMPO_TITULAR]) });
  for (const c of CAPITULOS_V) if (c.p) fuera.push({ id: `capitulo-${c.n}`, f0: c.desde, f1: c.hasta + 14, pieza: "titular", editable: true, html: htmlDeCampos([letreroDe(c.titulo)]) });
  for (const p of PASOS) {
    if (!conTarjeta(p) || !p.tarjeta) continue;
    const campos = camposDe(p.tarjeta);
    // Una pieza propia, unos íconos o unos logos no llevan texto que cambiar: su fila es de referencia.
    fuera.push({ id: `txt-${p.i + 1}`, f0: p.desde, f1: saleTarjeta(p), ...(campos.length ? { pieza: "tarjeta" as const, editable: true, html: htmlDeCampos(campos) } : { pieza: "textos" as const, html: etiqueta(p.tarjeta) }) });
  }
  if (GUION.contador && CUENTAS.length) {
    const nota = campo("nota", GUION.contador.nota, { ancho: 700, max: 40, min: 32, em: L.emTexto + 0.16, renglones: 1 });
    fuera.push({ id: "contador", f0: Math.max(CUENTAS[0].desde, TITULAR ? TITULAR.hasta + 6 : 0), f1: CANAL?.pero ?? DURACION, pieza: "tarjeta", editable: true, html: htmlDeCampos([nota]) });
  }
  if (CANAL && MARCA.red !== "ninguna") fuera.push({ id: "cierre", f0: CANAL.pero, f1: DURACION, pieza: "tarjeta", editable: true, html: htmlDeCampos(camposDelCierre()) });
  return fuera.filter((c) => c.f1 > c.f0);
})();
