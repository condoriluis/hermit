/**
 * CARAS CORTADAS · lo que el revisor mira de cada persona del plano, no solo de su protagonista: que el borde de arriba o
 * uno de los lados no le parta la cabeza, sobre todo cuando la frase la nombra. Son cuentas, sin nada que dibujar.
 */
const limpia = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

/** los actores que la voz nombra de `a` a `b`: por la primera palabra de su id (`tenderoTienda` es «tendero») o por su
 *  `nombre` («la doctora», «Elena Rubira»). Un plural («12 niños») nombra al grupo, no a cada uno */
export const nombrados = (actores: { id: string; nombre?: string }[], palabras: [string, number, number][], a: number, b: number): string[] => {
  const dichas = palabras.filter(([, desde]) => desde >= a - 0.05 && desde < b - 0.05).map(([w]) => limpia(w));
  return actores
    .filter((x) => [x.id.split(/(?=[A-Z])/)[0].replace(/\d+$/, ""), ...(x.nombre ?? "").split(/\s+/)].map(limpia).some((n) => n.length > 2 && dichas.includes(n)))
    .map((x) => x.id);
};

/** por dónde corta el cuadro una cabeza, o `null`. `x`, `y`, `rx`, `ry` van en pantalla (de -1 a 1). Rozar el borde o
 *  estar casi entera fuera no es un corte; a quien nadie nombra se le mira si
 *  da la cara y no está al fondo. Al enseñar en detalle lo que
 *  alguien lleva en las manos (`sostiene`), su cara puede quedar fuera, pero no por la frente */
export const caraCortada = (c: { x: number; y: number; rx: number; ry: number; nombrada: boolean; deFrente: boolean; sostiene: boolean }): "arriba" | "un lado" | null => {
  if (c.ry < 0.05 || c.y + c.ry < -1) return null;
  const arriba = (c.y + c.ry - 1) / (2 * c.ry);
  const lado = (Math.abs(c.x) + c.rx - 1) / (2 * c.rx);
  const corta = Math.max(arriba, lado);
  if (corta <= 0.1 || corta >= 0.9 || Math.min(1 - Math.max(0, arriba), 1 - Math.max(0, lado)) <= 0.1) return null;
  if (!c.nombrada && (!c.deFrente || c.ry < 0.18 || (c.sostiene && corta > 0.5))) return null;
  return arriba >= lado ? "arriba" : "un lado";
};
