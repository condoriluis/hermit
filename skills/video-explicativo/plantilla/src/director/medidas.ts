// Lo que mide y lo que dice cada tarjeta en un video con `aspecto`: sus textos, cada uno con la letra más grande que cabe,
// y el tamaño de la tarjeta entera. Es lo que la cámara encuadra (guion.ts), lo que se declara en el Editor (capas.ts) y lo
// que dibuja TarjetaAspecto.tsx: las tres cosas salen de aquí.
import { ASPECTO, LETRAS_DE, pielDe } from "../aspecto";
import { campo, renglonesDe, type Campo } from "../edicion";
import { cifraDe } from "../idioma";
import { ZONA } from "../tema";
import type { Tarjeta } from "./guion";

/** Lo más ancho que puede ser una tarjeta (px): la zona útil menos el margen del encuadre. */
export const ANCHO_TARJETA = Math.min(820, ZONA.escena.derecha - ZONA.escena.izquierda - 80);

export const ALTO_LINEA = { cifra: 1.06, texto: 1.2 };
/** Lo que ocupa cada parte de una tarjeta que no es texto. */
export const HUECO = 14;
export const ICONOS = { cifra: 128, prueba: 54, boton: 66, iconos: 190, logo: 140 };

/** Un letrero va en un renglón mientras su letra no baje de 46 px; si no cabe así, en dos. */
const enUno = (k: string, t: string, o: { ancho: number; max: number; min: number; em: number }): Campo => {
  const uno = campo(k, t, { ...o, min: 46, renglones: 1 });
  return renglonesDe(t, uno.tam, o.ancho, o.em) === 1 ? { ...uno, renglones: 2 } : campo(k, t, { ...o, renglones: 2 });
};

/** Los textos de una tarjeta, en el orden en que se leen. */
export const camposDe = (t: Tarjeta): Campo[] => {
  const L = LETRAS_DE;
  const [, ex] = pielDe(ASPECTO?.nombre.tarjetas ?? "limpia", true).relleno;
  const dentro = ANCHO_TARJETA - 2 * ex - 12;
  const texto = { em: L.emTexto };
  const pie = (k: string, s: string | undefined, max: number, min: number, renglones: number, ancho = dentro) => (s?.trim() ? [campo(k, s.trim(), { ...texto, ancho, max, min, renglones })] : []);
  switch (t.tipo) {
    case "cifra":
      return [
        campo("valor", cifraDe(t).texto, { ancho: dentro - (t.icono ? ICONOS.cifra + 24 : 0), max: 176, min: 70, em: L.emCifra, renglones: 1 }),
        ...pie("nota", t.nota, 50, 40, 2),
        ...pie("fuente", t.fuente, 32, 28, 2),
      ];
    case "prueba": {
      const trozos = [t.antes ?? "", t.frase, t.despues ?? ""].map((x) => x.trim());
      const cita = campo("cita", trozos.filter(Boolean).join(" "), { ...texto, ancho: dentro, max: 62, min: 46, renglones: 5 });
      return [...pie("fuente", t.fuente, 36, 30, 2, dentro - ICONOS.prueba - 18), { ...cita, partes: ["antes", "frase", "despues"].map((k, i) => ({ k, t: trozos[i] })) }];
    }
    case "boton":
      return [enUno("texto", t.texto, { ...texto, ancho: dentro - (t.icono ? ICONOS.boton + 16 : 0), max: 64, min: 42 })];
    case "post":
      return [...pie("sub", t.sub, 36, 30, 1), campo("titulo", t.titulo, { ...texto, ancho: dentro, max: 56, min: 42, renglones: 5 })];
    case "versus": {
      const cada = (ANCHO_TARJETA - 96) / 2 - 56;
      const a = campo("a", t.a, { ...texto, ancho: cada, max: 66, min: 38, renglones: 2 });
      const b = campo("b", t.b, { ...texto, ancho: cada, max: 66, min: 38, renglones: 2 });
      const tam = Math.min(a.tam, b.tam);
      return [{ ...a, tam }, { ...b, tam }];
    }
    case "imagen":
      return [...pie("pie", t.pie, 46, 38, 2, dentro + 2 * ex - 60), ...pie("fuente", t.fuente, 30, 28, 2, dentro + 2 * ex - 60)];
    default:
      return [];
  }
};

/** Lo ancho (con el margen de la medida por carácter) y lo alto de un campo ya partido en renglones. */
const caja = (c: Campo, linea = ALTO_LINEA.texto) => {
  const n = renglonesDe(c.t, c.tam, c.ancho, c.em);
  return { w: n > 1 ? c.ancho : Math.min(c.ancho, [...c.t].length * c.em * c.tam), h: n * c.tam * linea };
};
export const anchoDe = (c: Campo) => Math.ceil(caja(c).w);

/** Lo que mide la tarjeta entera, a su tamaño de diseño (px). `foto`: lo que mide la imagen de una tarjeta `imagen`. */
export const medidaDe = (t: Tarjeta, foto: { w: number; h: number }): { w: number; h: number } => {
  const [ey, ex] = pielDe(ASPECTO?.nombre.tarjetas ?? "limpia", true).relleno;
  const c = Object.fromEntries(camposDe(t).map((x) => [x.k, x]));
  const suma = (...cs: (Campo | undefined)[]) => cs.reduce((s, x) => s + (x ? caja(x).h + HUECO : 0), 0);
  switch (t.tipo) {
    case "cifra": {
      const v = caja(c.valor, ALTO_LINEA.cifra);
      const icono = t.icono ? ICONOS.cifra + 24 : 0;
      return { w: Math.max(v.w + icono, c.nota ? caja(c.nota).w : 0, c.fuente ? caja(c.fuente).w : 0) + 2 * ex + 12, h: Math.max(v.h, icono && ICONOS.cifra) + suma(c.nota, c.fuente) + 2 * ey };
    }
    case "prueba":
      return { w: ANCHO_TARJETA, h: Math.max(ICONOS.prueba, suma(c.fuente)) + caja(c.cita).h + 2 * ey + HUECO };
    case "boton": {
      const b = caja(c.texto);
      return { w: b.w + (t.icono ? ICONOS.boton + 16 : 0) + 2 * ex + 12, h: Math.max(b.h, t.icono ? ICONOS.boton : 0) + 2 * ey };
    }
    case "post":
      return { w: ANCHO_TARJETA, h: suma(c.sub, c.titulo) + 90 + 2 * ey };
    case "versus":
      return { w: ANCHO_TARJETA, h: Math.max(caja(c.a).h, caja(c.b).h) + 2 * ey + 8 };
    case "imagen":
      return { w: foto.w, h: foto.h + suma(c.pie, c.fuente) + 48 };
    case "iconos":
      return { w: Math.min(ANCHO_TARJETA, t.iconos.length * (ICONOS.iconos + 34) + 2 * ex), h: ICONOS.iconos + 2 * ey };
    case "logos":
      return { w: Math.min(ANCHO_TARJETA, t.logos.length * 180), h: 160 };
    case "pieza":
      return { w: Math.min(ANCHO_TARJETA, t.w), h: t.h };
  }
};
