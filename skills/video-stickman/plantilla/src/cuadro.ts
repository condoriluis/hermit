/**
 * Estudio Stickman · EL CUADRO: dónde van los subtítulos y qué queda libre para la imagen. Lo leen la cámara, las parejas
 * (`pareja.ts`), los subtítulos (`Video.tsx`) y el revisor: si la franja se mueve, se mueve para todos.
 *
 * Los subtítulos van en un renglón, apoyados en `pie`: en vertical, justo encima de lo que tapan los botones de las apps
 * (los últimos 480 px); apaisado, encima de la barra del reproductor (los últimos 110 px).
 */
export type Cuadro = {
  /** píxeles: dónde se apoya el renglón y el margen a cada lado */
  pie: number;
  lado: number;
  /** palabras por renglón, como mucho */
  palabras: number;
  /** de −1 (abajo) a 1 (arriba): hasta dónde llega la imagen por arriba, dónde pisa quien sale entero y la franja del texto */
  techo: number;
  suelo: number;
  subs: [number, number];
};
export const VERTICAL: Cuadro = { pie: 1430, lado: 70, palabras: 3, techo: 0.84, suelo: -0.33, subs: [-0.36, -0.5] };
export const APAISADO: Cuadro = { pie: 945, lado: 110, palabras: 5, techo: 0.86, suelo: -0.54, subs: [-0.56, -0.76] };
/** el alto de un renglón, en veces el tamaño de la letra */
export const RENGLON = 1.08;
