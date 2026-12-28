/**
 * Estudio Stickman · DOS EN EL MISMO CUADRO (`con` en un plano de la ficha): un perro y su gato, alguien y lo que mira.
 *
 * Son cuentas, sin nada que dibujar: la cámara se pone lo más cerca que puede con los dos enteros. La barbilla más baja
 * queda justo por encima de los subtítulos y los pies pueden pasar por debajo de ellos: así la pareja llena el alto, que en
 * vertical es lo que sobra, y no queda medio cuadro de suelo. Con `debajo` (en vertical, un plano `general` de alguien con un
 * lugar), el lugar llena el cuadro y quien pasa por él va entero por debajo de los subtítulos.
 */
type V3 = [number, number, number];
export type Medido = {
  p: V3;
  tam?: number;
  /** lo que ocupa un actor: dónde pisa, cuánto sobresale a cada lado y el radio de su cabeza. Sin él, es una cosa de `tam` metros */
  cuerpo?: { pisa: V3; radio: number; cara: number };
};
type Punto = { x: number; y: number; z: number };
/** dónde tiene que caber todo, de −1 (abajo, izquierda) a 1 */
const VERTICAL = { asp: 9 / 16, lado: 0.86, techo: 0.8, barbilla: -0.12, pies: -0.84, subtitulos: -0.5 };
const APAISADO = { asp: 16 / 9, lado: 0.8, techo: 0.84, barbilla: -0.36, pies: -0.84, subtitulos: -0.8 };

/** adónde mira la cámara y a qué distancia se pone. `aire` la aleja sin perder a nadie; `minima`, lo más cerca que llega */
export const encuadraPareja = (a: Medido, b: Medido, giro: number, elev: number, { horizontal, tan, minima = 0, aire = 1, debajo = false }: { horizontal: boolean; tan: number; minima?: number; aire?: number; debajo?: boolean }): { look: V3; d: number } => {
  const Q = horizontal ? APAISADO : VERTICAL;
  const [sg, cg, se, ce] = [Math.sin(giro), Math.cos(giro), Math.sin(elev), Math.cos(elev)];
  const r: V3 = [cg, 0, -sg], u: V3 = [-se * sg, ce, -se * cg], f: V3 = [sg * ce, se, cg * ce];
  const medio = a.p.map((v, i) => (v + b.p[i]) / 2) as V3;
  const por = (p: V3, e: V3) => p.reduce((n, v, i) => n + (v - medio[i]) * e[i], 0);
  const ve = (p: V3, dx = 0, dy = 0): Punto => ({ x: por(p, r) + dx, y: por(p, u) + dy, z: por(p, f) });
  const barbillas = [a, b].flatMap((s) => (s.cuerpo ? [ve(s.p, 0, -s.cuerpo.cara)] : []));
  const frentes = [a, b].flatMap((s) => (s.cuerpo ? [ve(s.p, 0, s.cuerpo.cara)] : []));
  const todo = [a, b].flatMap((s) => {
    if (s.cuerpo) { const { pisa, radio, cara } = s.cuerpo; return [ve(pisa, -radio), ve(pisa, radio), ve(s.p, -cara), ve(s.p, cara), ve(s.p, 0, cara)]; }
    const m = (s.tam ?? 0.4) / 2;
    return [ve(s.p, -m, -m * 0.56), ve(s.p, m, m * 0.56)];
  });
  const prueba = (d: number) => {
    let sx = 0, sy = 0, cabe = false;
    const X = (p: Punto) => (p.x - sx) / ((d - p.z) * tan * Q.asp), Y = (p: Punto) => (p.y - sy) / ((d - p.z) * tan);
    const mas = (l: Punto[], v: (p: Punto) => number) => l.reduce((m, p) => (v(p) > v(m) ? p : m));
    // cada vuelta corrige con la distancia de quien manda: el de delante se mueve más en el cuadro que el del fondo
    for (let i = 0; i < 14; i++) {
      const dcha = mas(todo, X), izq = mas(todo, (p) => -X(p));
      cabe = X(dcha) - X(izq) <= 2 * Q.lado && Y(mas(todo, Y)) <= Q.techo + 0.01 && (!debajo || Y(mas(frentes, Y)) <= Q.subtitulos + 0.01);
      sx += ((X(dcha) + X(izq)) * tan * Q.asp) / (1 / (d - dcha.z) + 1 / (d - izq.z));
      const piden = [...todo.map((p) => ({ p, y: Q.pies })), ...(debajo ? [] : barbillas.map((p) => ({ p, y: Q.barbilla })))];
      sy = Math.min(...piden.map(({ p, y }) => p.y - y * (d - p.z) * tan));
    }
    return { sx, sy, cabe };
  };
  let cerca = Math.max(...todo.map((p) => p.z)) + 0.3, lejos = 40;
  for (let i = 0; i < 18; i++) { const m = (cerca + lejos) / 2; if (prueba(m).cabe) lejos = m; else cerca = m; }
  const d = Math.max(lejos, minima) * aire, { sx, sy } = prueba(d);
  return { look: medio.map((v, i) => v + r[i] * sx + u[i] * sy) as V3, d };
};
