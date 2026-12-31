// Los lugares por dentro: la cámara baja del mapa y encuentra la playa, el estrecho o el campo de batalla, armado con las
// maquetas de `piezas.ts`; y el recuento, donde cada persona es una figura y las que faltan se ven irse. Qué piezas lleva y
// cuántas lo dice `mapa.json`; dónde va cada una sale de aquí, siempre igual. Todo es una función del cuadro.
import { azar, deEscena, dibuja, sombra, type Mirada, type Puesta, type Taller, type V3 } from "./cuerpo";
import { calma, llega, tope, type Escena, type Suelos } from "./mapa";
import { pieza, TALLERES } from "./piezas";

type Ctx = CanvasRenderingContext2D;
type Aspecto = "atlas" | "noche" | "cartel";
type Rgb = [number, number, number];
export const COLORES = {
  atlas: { cielo: ["#8fb0ac", "#f1dfb2"], nube: "#fbf0d2", mar: ["#2f6670", "#9dc0b0"], arena: "#e6cd92", campo: "#a9a562", nieve: "#eeeada", raya: "#2a1c12", luz: "#fff6d8", sol: "#fff3c4", bruma: "#d9d2ae" },
  noche: { cielo: ["#050918", "#2b3d74"], nube: "#26366a", mar: ["#0a1430", "#2c4a86"], arena: "#4a4a6e", campo: "#26385a", nieve: "#7f95c8", raya: "#050817", luz: "#ffdca0", sol: "#ffe9bf", bruma: "#26376b" },
  cartel: { cielo: ["#f0a202", "#ffd98a"], nube: "#fffaf0", mar: ["#1d8a99", "#7cc6cc"], arena: "#f8e2ad", campo: "#8dbd6a", nieve: "#f4fbfc", raya: "#14213d", luz: "#ffffff", sol: "#fffaf0", bruma: "#ffe2a8" },
};
/** La noche con otra luz, para lo que pasó de día: el sol que se va, o una tormenta. Del mismo azul. */
export const HORAS = {
  atardecer: { cielo: ["#141b40", "#d0745a"], nube: "#5b426b", mar: ["#141c40", "#a8646a"], arena: "#77605f", campo: "#4a4a5c", nieve: "#a896b4", sol: "#ffc27a", bruma: "#8d5a66" },
  tormenta: { cielo: ["#0d1326", "#5a6988"], nube: "#27314d", mar: ["#101a36", "#54688f"], arena: "#5a5c74", campo: "#33434f", nieve: "#8595b8", sol: "#5a6988", bruma: "#48557a" },
};
/**
 * El cielo se oscurece hacia arriba, como con un filtro de cámara, hasta donde baja lo escrito: el nombre, la fecha y la
 * fuente van en crema y en oro, y sobre el cielo claro, una nube o la arena no se leían. En `cartel`, que es plano, al revés:
 * se aclara del color de su cielo y las letras van en tinta (`tokens.css`).
 */
export const FILTRO: Record<Aspecto, { color: string; alfa: number }> = {
  atlas: { color: "#12303a", alfa: 0.78 },
  noche: { color: "#050918", alfa: 0.72 },
  cartel: { color: "#f7b733", alfa: 0.82 },
};
const SE_VA = 0.27; // lo que tarda en irse, del alto: con menos, el horizonte parecía cortado
/** Cuánto oscurece el filtro a la altura `y`: entero hasta `letras`, y se va en lo que sigue. */
export const filtroEn = (aspecto: Aspecto, y: number, letras: number, alto: number) => FILTRO[aspecto].alfa * (1 - calma((y - letras) / (alto * SE_VA)));
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as Rgb;

/** Dónde empieza el agua de cada suelo: positivo, en el agua, y cuánto se ha metido. */
const AGUA: Record<Suelos, (x: number, y: number) => number> = {
  playa: (x, y) => y - 15.5 - x * 0.42 - Math.sin(x * 0.55) * 0.8,
  puerto: (x, y) => y - 15 - x * 0.1,
  isla: (x, y) => y - 16.5 - x * 0.12 - Math.sin(x * 0.5) * 0.7,
  estrecho: (x, y) => 3.4 + y * 0.14 + Math.sin(y * 0.4 + x * 0.3) * 0.7 - Math.abs(x - Math.sin(y * 0.09) * 2.2),
  mar: () => 9,
  campo: () => -9,
  nieve: () => -9,
  frontera: () => -9,
  recuento: (_, y) => y - 33,
};

/** Lo que ocupa más que una persona: monturas y tropas enteras. */
const TROPA = (n: string) => /legion$|hueste|caravana|elefante|camello|caballo|jinete/.test(n);

/** Dónde se pone cada pieza: su papel en la escena. */
const PAPEL: Record<string, string> = {
  nao: "flota", galera: "flota", vapor: "flota", tempano: "flota", balangay: "orilla", bote: "orilla", palmera: "marco", arbol: "bosque", pino: "bosque", clavero: "bosque", choza: "pueblo", casa: "pueblo", templo: "pueblo", tienda: "pueblo", guerrero: "uno", germano: "uno", arquero: "uno", legionario: "uno", marinero: "uno", estandarte: "uno",
  legion: "uno", caballo: "uno", soldado: "otro", enemigo: "otro", elefante: "otro", hueste: "otro", capitan: "centro", hielo: "pared", volcan: "fondo", montana: "fondo", cerro: "fondo", saco: "primero", barril: "primero", fardo: "primero", clavo: "primero", roca: "primero", hoguera: "primero", mata: "primero",
  muralla: "linea", torre: "torres", muelle: "muelle", camello: "uno", caravana: "uno",
};

/** El papel de cada pieza. Dos ejércitos nunca van juntos: con legionarios, los guerreros y los arqueros están enfrente. */
function papeles(e: Escena): (n: string) => string {
  const legion = e.piezas.some(([n]) => n === "legionario" || n === "legion");
  return (n) => (legion && /^(guerrero|germano|arquero)$/.test(n) ? "otro" : (PAPEL[n] ?? "primero"));
}

/** En vertical, una batalla se reparte a lo hondo y no a lo ancho: unas filas cerca, bajo los subtítulos, y las demás detrás. */
function honda(e: Escena, v: boolean): boolean {
  if (!v || e.cuenta || !/^(campo|nieve|playa)$/.test(e.suelo)) return false;
  const hay = new Set(e.piezas.map(([n]) => papeles(e)(n)));
  return hay.has("uno") && hay.has("otro");
}
const PASO_HONDO = 0.15; // lo que avanza ahí la cámara: más, y los de delante se saldrían por abajo
// Entre los de delante y los de detrás queda un hueco de suelo: por ahí va el subtítulo, que encima de la gente no se leía.
// De qué hondura a qué hondura no pisa nadie.
const HUECO = [7.7, 14.9];
const BAJO_SUBTITULO = 0.756; // dónde acaba, en partes del alto (`Mesa.y_subtitulo` de letras.py)
const CERCA = 6; // los de cada bando que van delante
/** Hasta dónde llega el cuadro a un lado, a esa hondura y con la cámara ya encima. */
const media = (y: number) => (y - PASO_HONDO) / 3;

/** Las piezas de una escena, puestas. `v`: en vertical cabe menos a lo ancho. */
export function reparte(e: Escena, v: boolean): (Puesta & { nombre: string; papel: string; i: number })[] {
  const fuera: (Puesta & { nombre: string; papel: string; i: number })[] = [];
  const ancho = v ? 0.62 : 1.25;
  const usados: Record<string, number> = {};
  const total: Record<string, number> = {};
  const papelDe = papeles(e);
  const aLoHondo = honda(e, v);
  for (const [n, c] of e.piezas) total[papelDe(n)] = (total[papelDe(n)] ?? 0) + c;
  const agua = AGUA[e.suelo];
  for (const [nombre, cuantas] of e.piezas) {
    const papel = papelDe(nombre);
    for (let k = 0; k < cuantas; k++) {
      const i = (usados[papel] = (usados[papel] ?? -1) + 1);
      const n = total[papel];
      const r = (q: number) => azar(i * 17.3 + q * 5.7 + nombre.length * 3.1);
      let [x, y, z, s, a] = [0, 0, 0, 1, 0];
      if (papel === "flota") {
        const lejos = e.suelo === "estrecho" && v ? 23 : e.suelo === "estrecho" || e.suelo === "mar" ? 19 : e.suelo === "recuento" ? 40 : e.suelo === "isla" ? 24 : 27;
        const q = i - (n - 1) / 2;
        [x, y, s] = [e.suelo === "estrecho" ? (i % 2 ? 0.9 : -0.6) + Math.sin((lejos + i * 8) * 0.09) * 2.2 : (q * 6.4 + 1.5) * ancho * (lejos / 20), lejos + (e.suelo === "estrecho" ? i * 8 : (i % 2) * 5 + r(1) * 2), nombre === "tempano" ? 0.8 + r(2) : e.suelo === "estrecho" && v ? 0.76 : 0.92];
        // En un recuento, a un lado: en medio están la gente y su cifra.
        if (e.suelo === "recuento") x = v ? 6.7 + i * 4 : -10 - i * 6;
        a = e.suelo === "estrecho" ? Math.PI / 2 + 0.25 : e.suelo === "mar" ? 0.35 : Math.PI + 0.35 - r(3) * 0.4;
      } else if (papel === "orilla") {
        x = ((i - (n - 1) / 2) * 3.6 + (r(1) - 0.5)) * ancho * 1.2;
        y = 17;
        for (let g = 9; g < 40; g += 0.25) if (agua(x, g) > 0.6 !== agua(x, g - 0.25) > 0.6) { y = g + 0.5; break; }
        y += r(2) * 0.8 + (i % 2) * 1.4;
        if (aLoHondo) x = 1.3 + i * 2.1; // del lado de los que llegan, no entre los que esperan
        a = nombre === "bote" ? -Math.PI / 2 - 0.35 + r(4) * 0.5 : 0.5 + r(4) * 0.5;
      } else if (papel === "marco") {
        const lado = i % 2 ? 1 : -1;
        const q = i >> 1;
        [x, y, s] = [lado * (3.2 + q * 1.9 + r(1)) * (v ? 0.86 : 1.95), 9.5 + q * 3.4 + r(2) * 1.6, 1.12 + r(3) * 0.4];
        a = lado > 0 ? Math.PI + r(4) : r(4);
      } else if (papel === "bosque") {
        const fila = Math.floor(i / 6);
        if (e.suelo === "isla") {
          // A los dos lados, para que en medio se vea el mar y la isla.
          const lado = i % 2 ? 1 : -1;
          const q = i >> 1;
          [x, y, s] = [lado * ((v ? 2.3 : 4.4) + (q % 3) * 1.35 + r(1) * 0.5), 11.6 + Math.floor(q / 3) * 2.3 + (q % 3) * 0.7 + r(2) * 0.6, 1.15 + r(3) * 0.4];
        } else [x, y, s] = [(((i % 6) - 2.5) * 3.1 + (r(1) - 0.5) * 1.8 + (fila % 2) * 1.5) * ancho * 1.35, 22 + fila * 3.4 + r(2) * 2, 1.05 + r(3) * 0.55];
        a = r(4) * 6;
      } else if (papel === "pueblo") {
        [x, y, s] = [((i - (n - 1) / 2) * 3.7 + (r(1) - 0.5)) * ancho * 1.5 + (e.suelo === "playa" ? -3.4 * ancho : 0), (e.suelo === "playa" ? 14.4 : e.suelo === "puerto" ? 11 : 24) + (i % 2) * 3.4, nombre === "templo" ? 1.5 : 1.25];
        a = -0.35 + r(4) * 0.7;
      } else if (papel === "uno" || papel === "otro") {
        const lado = papel === "uno" ? -1 : 1;
        const tropa = TROPA(nombre);
        const hondo = tropa ? 3 : Math.max(3, Math.ceil(Math.sqrt(n / (v ? 1.4 : 0.8))));
        const [fila, col] = [i % hondo, Math.floor(i / hondo)];
        x = lado * ((v ? 1.05 : 2.1) + col * (tropa ? 2.7 : 0.72) + (r(1) - 0.5) * 0.34 + (fila % 2) * 0.3);
        y = (e.suelo === "campo" ? 11.8 : v ? 10.6 : 10) + fila * (tropa ? 3.1 : 1.02) + (r(2) - 0.5) * 0.4;
        // En vertical, lo grande va detrás de los suyos: delante taparía a todos.
        if (tropa && v) [x, y] = [lado * (2.2 + col * 2.5 + (fila % 2) * 1.6), 16.5 + fila * 2.6];
        if (aLoHondo) {
          const playa = e.suelo === "playa";
          const suelto = !tropa && nombre !== "estandarte";
          // En la playa, los de la barca no pasan del agua.
          const cerca = suelto && !(playa && papel === "otro") && (usados[`${papel} cerca`] ?? 0) < CERCA;
          const j = (usados[`${papel} ${tropa ? "tropa" : cerca ? "cerca" : "detras"}`] ??= 0);
          usados[`${papel} ${tropa ? "tropa" : cerca ? "cerca" : "detras"}`] = j + 1;
          if (cerca) {
            const q = j % 3;
            y = HUECO[0] - (j < 3 ? 0.2 : 0) - r(2) * 0.1;
            // En la playa enfrente no hay nadie cerca: los de aquí se reparten hacia ese lado, que quedaba vacío.
            if (playa) x = -(media(7.9) - 0.55) + (j / (CERCA - 1)) * (media(7.9) - 0.5) + (r(1) - 0.5) * 0.14;
            else x = lado * (0.55 + ((q + (j < 3 ? 0 : 0.5)) * (media(7.9) - 1.12)) / 2 + (r(1) - 0.5) * 0.14);
          } else if (tropa) {
            y = 21 + (j >> 1) * 3.2;
            x = lado * (2.3 + (j % 2) * 3.2);
          } else {
            const [f, q] = [Math.floor(j / 5), j % 5];
            y = HUECO[1] + f * (playa ? 0.75 : 1.05) + r(2) * 0.45;
            x = lado * (0.75 + (q * (media(y) - 1.5)) / 4 + (r(1) - 0.5) * 0.42 + (f % 2) * 0.3);
          }
        }
        // Sin nadie enfrente, las monturas van a ese lado, que está libre, y no detrás de las casas.
        const sola = tropa && papel === "uno" && !total.otro && e.piezas.some(([q]) => papelDe(q) === "uno" && !TROPA(q));
        if (sola) {
          const j = (usados.sola = (usados.sola ?? -1) + 1);
          [x, y] = [(v ? 1.5 : 2.4) + (j % 2) * (v ? 0.9 : 1.6), 10.9 + j * 1.9];
        }
        // A la orilla, los de la barca vienen del agua.
        if (!aLoHondo && e.suelo === "playa" && papel === "otro") y += 4.6 + x * 0.42;
        a = sola ? Math.PI - 0.12 : lado < 0 ? (e.suelo === "playa" ? 0.65 : 0.12) : e.suelo === "playa" ? Math.PI + 0.65 : Math.PI - 0.12;
        s = aLoHondo && y < HUECO[1] ? 1 : 1 + r(3) * 0.1;
      } else if (papel === "centro") {
        [x, y, a] = aLoHondo && e.suelo !== "playa" ? [i * 1.2, HUECO[1] - 0.2, Math.PI - 0.4] : e.suelo === "playa" ? [0.85, aLoHondo ? HUECO[1] - 0.2 : 13.2, Math.PI + 0.5] : [0.4 + i * 1.2, 9.4, Math.PI - 0.4];
        s = 1.12;
      } else if (papel === "pared") {
        const lado = i % 2 ? 1 : -1;
        const q = i >> 1;
        y = 10.5 + q * 5.6;
        [x, s, a] = [Math.sin(y * 0.09) * 2.2 + lado * (3.4 + y * 0.14 + 1.5 + r(1) * 0.4), 1.25 + q * 0.1 + r(2) * 0.2, -lado * (Math.PI / 2 - 0.42)];
      } else if (papel === "fondo") {
        const q = i - (n - 1) / 2;
        [x, y, s] = [(q * (nombre === "volcan" ? 15 : 13) + (r(1) - 0.5) * 5) * ancho * 1.5 + (nombre === "volcan" ? 1.5 : 0), 46 + r(2) * 14, (nombre === "volcan" ? 3.3 : 2.8) + r(3) * 1.4];
        a = r(4) * 6;
      } else if (papel === "linea") {
        const q = i - (n - 1) / 2;
        [x, y] = [q * 1.98, 14 + q * 0.62];
        a = 0.302;
      } else if (papel === "torres") {
        // Repartidas por el muro, no una junto a otra.
        const t = (n > 1 ? i / (n - 1) - 0.5 : 0.3) * (v ? 3.4 : 7);
        [x, y, s, a] = [t * 1.98, 14 + t * 0.62, 1.35, 0.302];
      } else if (papel === "muelle") [x, y, s, a] = [0.5, 16.4, 1.25, Math.PI / 2];
      else {
        const lado = i % 2 ? 1 : -1;
        const q = i >> 1;
        [x, y, s] = [lado * ((v ? 1.0 : 2.6) + (q % 3) * 0.62 + r(1) * 0.2), 9.1 + Math.floor(q / 3) * 1.0 + r(2) * 0.7, nombre === "clavo" ? 1.15 : nombre === "roca" ? 1.2 : 1.1];
        a = r(4) * 6;
        // En el muro, las hogueras van del lado sin guardia: delante de ellos los taparían.
        if (e.suelo === "frontera" && nombre === "hoguera") [x, y] = [(v ? 1.5 : 2.4) + i * (v ? 1.3 : 3.4), 11.2 + (i % 2) * 0.9];
      }
      if (AGUA[e.suelo](x, y) > 0.2 && !/flota|orilla|pared|fondo/.test(papel)) z = -0.3; // con los pies en el agua
      fuera.push({ malla: pieza(nombre, k), x, y, z, s, a, nombre, papel, i });
    }
  }
  // El primer plano, a los lados: da fondo a la escena y llena lo que queda bajo los subtítulos.
  if (e.suelo !== "estrecho" && e.suelo !== "mar" && !e.cuenta && !aLoHondo)
    for (let k = 0; k < 10; k++) {
      const lado = k % 2 ? 1 : -1;
      const r = (q: number) => azar(k * 11.3 + q * 3.7 + e.suelo.length);
      const seco = e.suelo === "nieve" || e.suelo === "puerto";
      const nombre = seco || k % 5 > 2 ? "roca" : "mata";
      const y = 5.3 + (k >> 1) * 0.62 + r(1) * 0.4;
      fuera.push({ malla: pieza(nombre, k), x: lado * (y * (v ? 0.25 : 0.6) + 0.15 + r(2) * 0.55), y, z: 0, s: nombre === "roca" ? 0.42 + r(3) * 0.4 : 1.05 + r(3) * 0.5, a: r(4) * (nombre === "roca" ? 6 : 0.6), nombre, papel: "borde", i: k });
    }
  return fuera;
}

/** El ojo de una escena en un cuadro: baja del mapa, y luego avanza despacio. */
export function mirada(e: Escena, f: number, w: number, h: number): Mirada & { ojo: V3; horizonte: number; foco: number } {
  return desde(e, f, w, h, puesta(e, w, h).lejos);
}

function desde(e: Escena, f: number, w: number, h: number, lejos: number) {
  const v = h > w;
  const d = f - e.f0;
  const baja = e.f0 ? 1 - llega(d / 40) : 0;
  const anda = d / Math.max(1, e.f1 - e.f0);
  const cuenta = e.suelo === "recuento";
  const hondo = honda(e, v);
  const alto = cuenta ? (v ? 8.2 : 6.4) : e.suelo === "estrecho" ? 3.9 : e.suelo === "frontera" ? 1.9 : hondo ? 5.2 : 3.1;
  const horizonte = h * (cuenta ? (v ? 0.25 : 0.15) : v ? 0.4 : 0.4) - baja * h * 0.14;
  // El muro, más de cerca: es quien lo cuida lo que se mira.
  const foco = w * (v ? 1.5 : 0.7) * (e.suelo === "frontera" ? 1.32 : 1) * lejos;
  // De lado, según lo que cabe a lo ancho: en vertical, el mismo paso sacaría a la gente del cuadro.
  const paso = (hondo ? 0.6 : cuenta ? 0.7 : 1.5) * Math.min(1, (0.7 * w) / (foco / lejos));
  const ojo: V3 = [(anda - 0.5) * paso, anda * (hondo ? PASO_HONDO : cuenta ? 1.2 : 1.7) - baja * 5, alto + baja * 7];
  return { ojo, horizonte, foco, ...deEscena(ojo, w, horizonte, foco) };
}

type Pieza = ReturnType<typeof reparte>[number];
const MARGEN = 0.02; // lo que un grupo deja libre a cada lado, del ancho del cuadro

/** De qué píxel a qué píxel va una pieza a lo ancho. */
export function bordes(p: Puesta, m: Mirada): [number, number] {
  const [cos, sen, s] = [Math.cos(p.a ?? 0), Math.sin(p.a ?? 0), p.s ?? 1];
  let [a, b] = [Infinity, -Infinity];
  for (const [x, y, z] of p.malla.v) {
    const [px] = m.proyecta([p.x + (x * cos - y * sen) * s, p.y + (x * sen + y * cos) * s, (p.z ?? 0) + z * s]);
    a = Math.min(a, px);
    b = Math.max(b, px);
  }
  return [a, b];
}

/** El recuadro de una pieza en pantalla. */
function recuadro(p: Puesta, m: Mirada): [number, number, number, number] {
  const [cos, sen, s] = [Math.cos(p.a ?? 0), Math.sin(p.a ?? 0), p.s ?? 1];
  const c: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y, z] of p.malla.v) {
    const [px, py] = m.proyecta([p.x + (x * cos - y * sen) * s, p.y + (x * sen + y * cos) * s, (p.z ?? 0) + z * s]);
    [c[0], c[1], c[2], c[3]] = [Math.min(c[0], px), Math.min(c[1], py), Math.max(c[2], px), Math.max(c[3], py)];
  }
  return c;
}

/** Lo suelto del primer plano (rocas, fardos, matas) se aparta de quien tendría detrás; si no halla sitio, no sale. */
function despeja(e: Escena, ps: Pieza[], w: number, h: number, lejos: number): Pieza[] {
  const cuadros: number[] = [];
  for (let f = e.f0 + 30; f < e.f1; f += 10) cuadros.push(f);
  cuadros.push(e.f1 - 1);
  const miradas = cuadros.map((f) => desde(e, f, w, h, lejos));
  const gente = ps.filter((p) => /^(uno|otro|centro)$/.test(p.papel));
  const cajas = cuadros.map((f, i) => gente.map((p) => recuadro(movida(e, p, f), miradas[i])));
  const libre = (o: Pieza) =>
    miradas.every((m, i) => {
      const c = recuadro(o, m);
      return cajas[i].every((g, k) => gente[k].y <= o.y - 0.3 || c[2] + 6 < g[0] || g[2] + 6 < c[0] || c[3] < g[1] || g[3] + 6 < c[1]);
    });
  return ps.flatMap((o) => {
    if (!/^(primero|borde)$/.test(o.papel) || libre(o)) return [o];
    const fuera = o.x < 0 ? -1 : 1;
    // Primero, más cerca de quien mira; luego, hacia los lados.
    for (const dy of [0, -0.6, -1.2, -1.8, -2.4])
      for (const dx of [0, 0.4, 0.8, 1.2, 1.6, 2.2, -0.4, -0.8]) {
        const q = { ...o, x: o.x + fuera * dx, y: o.y + dy };
        if (libre(q)) return [q];
      }
    return [];
  });
}

/** Una pieza en el cuadro `f`: el barco se mece y los dos bandos avanzan uno hacia el otro. */
function movida(e: Escena, p: Pieza, f: number): Pieza {
  const d = f - e.f0;
  const ola = Math.sin(f / 19 + p.i * 1.7);
  if (p.papel === "flota" || p.papel === "orilla") return { ...p, x: p.x + (p.papel === "flota" ? Math.cos(p.a!) * d * 0.006 : 0), y: p.y + (p.papel === "flota" ? Math.sin(p.a!) * d * 0.012 : 0), z: p.z! + ola * 0.09, ladeo: ola * 0.045, cabeceo: Math.sin(f / 23 + p.i) * 0.03 };
  if (p.papel === "uno" || p.papel === "otro") {
    // Avanzan unos hacia otros, y se plantan.
    const k = llega(d / 95) * (p.papel === "uno" ? 0.75 : 0.45);
    return { ...p, x: p.x + Math.cos(p.a!) * (k - 0.75), y: p.y + Math.sin(p.a!) * (k - 0.75), z: p.z! + Math.abs(Math.sin(f / 5 + p.i * 2)) * 0.05 * (1 - tope(d / 95)), cabeceo: Math.sin(f / 13 + p.i) * 0.03 };
  }
  if (p.papel === "marco") return { ...p, ladeo: Math.sin(f / 31 + p.i) * 0.02 };
  return p;
}

/** Los grupos de gente y animales, enteros dentro del cuadro de principio a fin. Primero la cámara se queda más atrás, que
 *  no mezcla a los dos bandos; lo que aún se salga se aprieta y, si no basta, se corre hacia el centro. */
function encaja(e: Escena, ps: Pieza[], w: number, h: number): { ps: Pieza[]; lejos: number } {
  const cuadros = Array.from({ length: 9 }, (_, i) => Math.round(e.f0 + ((e.f1 - 1 - e.f0) * i) / 8));
  const [x0, x1] = [w * MARGEN, w * (1 - MARGEN)];
  const gente = ps.filter((p) => /^(uno|otro|centro)$/.test(p.papel));
  let lejos = 1;
  for (const f of cuadros) {
    const m = desde(e, f, w, h, 1);
    for (const p of gente) {
      const [a, b] = bordes(movida(e, p, f), m);
      lejos = Math.min(lejos, (w / 2 - x0) / Math.max(1, w / 2 - a, b - w / 2));
    }
  }
  lejos = Math.max(0.6, lejos);
  const miradas = cuadros.map((f) => desde(e, f, w, h, lejos));
  // Lo que enmarca, casas incluidas, se abre lo mismo, que se quede en las orillas y no en medio.
  const fuera = ps.map((p) => ({ ...p, x: /^(borde|marco|pueblo)$/.test(p.papel) ? p.x / lejos : p.x }));
  // Los de delante, tan cerca como haga falta para que ni su cabeza ni su lanza lleguen al subtítulo, midan lo que midan.
  if (honda(e, h > w))
    for (const p of fuera) {
      if (!/^(uno|otro)$/.test(p.papel) || p.y > HUECO[0]) continue;
      const tope_ = h * (BAJO_SUBTITULO + 0.009 * azar(p.x * 7.7));
      for (let n = 0; n < 40 && p.y > 5 && Math.min(...cuadros.map((f, i) => recuadro(movida(e, p, f), miradas[i])[1])) < tope_; n++) p.y -= 0.05;
    }
  for (const papel of ["uno", "otro", "centro"]) {
    const suyas = fuera.filter((p) => p.papel === papel);
    if (!suyas.length) continue;
    let apretado = 1;
    for (let n = 0; n < 12; n++) {
      // Cuánto hay que mover a cada lado, en unidades de la escena.
      let [izq, der] = [0, 0];
      for (const [i, f] of cuadros.entries())
        for (const p of suyas) {
          const q = movida(e, p, f);
          const [a, b] = bordes(q, miradas[i]);
          const u = miradas[i].mide([q.x, q.y, 0]);
          izq = Math.max(izq, (x0 - a) / u);
          der = Math.max(der, (b - x1) / u);
        }
      if (izq < 0.004 && der < 0.004) break;
      const xs = suyas.map((p) => p.x);
      const [a, b] = [Math.min(...xs), Math.max(...xs)];
      const falta = Math.max(izq, der) + 0.01;
      // Primero se aprieta contra su lado de dentro, que no se echa encima del otro bando.
      const k = izq > 0.004 && der > 0.004 ? 0.9 : Math.max(0.72 / apretado, 1 - falta / Math.max(0.01, b - a));
      if (b - a > 0.3 && k < 0.999) {
        const dentro = izq > 0.004 && der > 0.004 ? (a + b) / 2 : izq > der ? b : a;
        for (const p of suyas) p.x = dentro + (p.x - dentro) * k;
        apretado *= k;
      } else for (const p of suyas) p.x += izq > der ? falta : -falta;
    }
  }
  return { ps: h > w && !e.cuenta ? despeja(e, fuera, w, h, lejos) : fuera, lejos };
}

const puestas = new WeakMap<Escena, Map<boolean, ReturnType<typeof encaja>>>();

/** Una escena armada para un formato, una sola vez. */
function puesta(e: Escena, w: number, h: number): ReturnType<typeof encaja> {
  let suyas = puestas.get(e);
  if (!suyas) puestas.set(e, (suyas = new Map()));
  let una = suyas.get(h > w);
  if (!una) suyas.set(h > w, (una = encaja(e, reparte(e, h > w), w, h)));
  return una;
}

/** Lo que hay en una escena en un cuadro. */
export function quienes(e: Escena, f: number, w: number, h: number): Pieza[] {
  return puesta(e, w, h).ps.map((p) => movida(e, p, f));
}

/** De dónde salió uno, hacia qué lado y cuánto lleva andado (0 a 1). */
type Pasos = { x: number; y: number; lado: number; ido: number };

export class Escenario {
  private base: (typeof COLORES)["atlas"];
  private c: (typeof COLORES)["atlas"];
  private t: Taller;
  private suelo: CanvasRenderingContext2D | null = null;

  constructor(
    private aspecto: Aspecto,
    private w: number,
    private h: number,
    private q: number,
  ) {
    this.c = this.base = COLORES[aspecto];
    this.t = TALLERES[aspecto];
  }

  /** Dónde está el sol, o la luna, y su radio. */
  private astro(e: Escena, hor: number): [number, number, number] {
    return [this.w * (e.cuenta ? 0.84 : 0.16), hor * 0.84, Math.min(this.w, this.h) * (this.aspecto === "noche" ? 0.055 : 0.085)];
  }

  private resplandor(x: Ctx, e: Escena, hor: number): CanvasGradient {
    const [sx, sy, r] = this.astro(e, hor);
    const luz = x.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 7);
    luz.addColorStop(0, `${this.c.sol}cc`);
    luz.addColorStop(1, `${this.c.sol}00`);
    return luz;
  }

  private cielo(x: Ctx, e: Escena, f: number, hor: number) {
    const { w, c, aspecto } = this;
    const g = x.createLinearGradient(0, 0, 0, Math.max(10, hor));
    g.addColorStop(0, c.cielo[0]);
    g.addColorStop(1, c.cielo[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, w, hor + 2);
    // El sol (o la luna), bajo y a un lado: de ahí viene la luz de todo.
    const llueve = e.hora === "tormenta";
    // Junto al horizonte: arriba van el nombre y la fecha.
    const [sx, sy, r] = this.astro(e, hor);
    if (!llueve) {
      x.fillStyle = this.resplandor(x, e, hor);
      x.fillRect(0, 0, w, hor);
      x.fillStyle = c.sol;
      x.beginPath();
      x.arc(sx, sy, r, 0, 7);
      x.fill();
    }
    if (aspecto === "noche") {
      // Estrellas, solo de noche.
      for (let i = 0; i < (e.hora === "noche" ? 90 : 0); i++) {
        x.globalAlpha = 0.25 + 0.6 * azar(i * 3);
        x.beginPath();
        x.arc(azar(i) * w, azar(i + 200) * hor * 0.9, 1 + 1.6 * azar(i + 90), 0, 7);
        x.fill();
      }
      x.globalAlpha = 1;
    } else if (aspecto === "atlas") {
      // El cielo del grabado: rayas parejas, más juntas arriba.
      x.strokeStyle = c.raya;
      x.lineWidth = 1.3;
      for (let y = 6, i = 0; y < hor * 0.94; y += 7 + i * 0.16, i++) {
        x.globalAlpha = 0.2 * (1 - y / hor);
        x.beginPath();
        x.moveTo(0, y);
        for (let q = 0; q <= w; q += 40) x.lineTo(q, y + Math.sin(q * 0.011 + i) * 1.6);
        x.stroke();
      }
      x.globalAlpha = 1;
    }
    for (let i = 0; i < 6; i++) {
      const cx = ((azar(i * 7 + e.f0) * 1.5 * w + f * (0.35 + 0.25 * azar(i))) % (1.5 * w)) - 0.25 * w;
      const k = (0.6 + azar(i + 9)) * Math.min(w, this.h) * 0.065;
      // Enteras sobre el horizonte, que no las corte.
      const cy = Math.min(hor * (0.3 + 0.58 * azar(i * 5 + 1)), hor - k * 1.5);
      const bolas: [number, number, number][] = [[-1.5, 0.1, 0.6], [-0.7, -0.25, 0.85], [0.25, -0.4, 1], [1.1, -0.05, 0.75], [1.8, 0.15, 0.5]];
      const via = (mas: number) => {
        x.beginPath();
        for (const [a, b, r] of bolas) {
          x.moveTo(cx + a * k + r * k * 0.8 + mas, cy + b * k);
          x.arc(cx + a * k, cy + b * k, r * k * 0.8 + mas, 0, 7);
        }
        x.roundRect(cx - 2.1 * k - mas, cy - k * 0.1, 4.4 * k + mas * 2, k * 0.9 + mas, k * 0.4);
      };
      x.save();
      if (aspecto !== "noche") {
        x.globalAlpha = aspecto === "atlas" ? 0.55 : 1;
        x.fillStyle = aspecto === "atlas" ? c.raya : "#e59a00";
        via(aspecto === "atlas" ? 1.8 : 0);
        if (aspecto === "cartel") x.translate(5, 7);
        x.fill();
        if (aspecto === "cartel") x.translate(-5, -7);
      }
      x.globalAlpha = aspecto === "noche" ? 0.55 : 1;
      x.fillStyle = c.nube;
      via(0);
      x.fill();
      x.restore();
    }
  }

  private piso(x: Ctx, e: Escena, f: number, ojo: V3, hor: number, foco: number) {
    const { w, h, q, c, aspecto } = this;
    const [W, H] = [Math.ceil(w / q), Math.ceil(h / q)];
    if (!this.suelo) {
      const l = document.createElement("canvas");
      [l.width, l.height] = [W, H];
      this.suelo = l.getContext("2d")!;
    }
    const im = this.suelo.createImageData(W, H);
    const sal = new Uint32Array(im.data.buffer);
    const [m0, m1, luz, raya, br, cielo] = [rgb(c.mar[0]), rgb(c.mar[1]), rgb(c.luz), rgb(c.raya), rgb(c.bruma), rgb(c.cielo[1])];
    const seco = rgb(e.suelo === "campo" || e.suelo === "frontera" ? c.campo : e.suelo === "nieve" || e.suelo === "estrecho" ? c.nieve : c.arena);
    const verde = rgb(c.campo);
    const agua = AGUA[e.suelo];
    const papel = aspecto === "atlas" ? 1 : aspecto === "noche" ? 0.35 : 0.3;
    for (let j = Math.max(0, Math.floor(hor / q)); j < H; j++) {
      const py = (j + 0.5) * q - hor;
      if (py <= 0.4) continue;
      const d = (ojo[2] * foco) / py;
      const Y = d + ojo[1];
      const dX = (q * d) / foco;
      let X = ojo[0] + ((0.5 * q - w / 2) * d) / foco;
      const lejos = tope((d - 16) / 70);
      const pu = foco / d; // píxeles por unidad
      // A lo lejos el suelo se vuelve cielo: sin eso, el horizonte es un corte.
      const [z1, z2] = [lejos * 0.75, tope((d - 34) / 110)];
      const alto = (ojo[2] * foco) / (d * d); // lo que mide en pantalla una unidad de fondo
      // Los senos, cada ocho píxeles y a rectas entre medias: varían despacio, y por píxel eran lo más caro.
      const tierra = (x_: number) => Math.sin(x_ * 0.9 + Y * 1.7) * Math.sin(x_ * 1.6 - Y * 0.6) * 0.055 + Math.sin(x_ * 0.31 + Y * 0.22) * 0.05;
      const orilla = (x_: number) => agua(x_, Y) + 0.16 * Math.sin(f / 17 + x_ * 0.8);
      const claro = (x_: number) => Math.sin(x_ * 0.7 + Y * 0.4 + f / 60);
      let [a1, n1, k1] = [orilla(X), tierra(X), claro(X)];
      let [a0, n0, k0] = [a1, n1, k1];
      // Las rayas de la fila: a qué distancia unas de otras, y su sitio.
      const go = 2 ** Math.ceil(Math.log2(9 / alto));
      const gs = 2 ** Math.ceil(Math.log2(8 / alto));
      const [ro, rs] = [Math.sqrt(go), Math.sqrt(gs)];
      for (let i = 0, o = j * W; i < W; i++, X += dX, o++) {
        if ((i & 7) === 0) {
          [a0, n0, k0] = [a1, n1, k1];
          const Xs = X + dX * 8;
          [a1, n1, k1] = [orilla(Xs), tierra(Xs), claro(Xs)];
        }
        const t8 = (i & 7) / 8;
        const a = a0 + (a1 - a0) * t8;
        let [R, G, B] = [0, 0, 0];
        if (a > 0) {
          const k = Math.min(1, Math.exp(-a * 0.42) * 0.85 + 0.12 + 0.1 * (k0 + (k1 - k0) * t8));
          R = m0[0] + (m1[0] - m0[0]) * k;
          G = m0[1] + (m1[1] - m0[1]) * k;
          B = m0[2] + (m1[2] - m0[2]) * k;
          // Olas: rayas tumbadas, a rachas.
          const fr = Y / go + 0.22 * Math.sin(X * 1.3 / go + f / 24) + f / 190;
          const nl = Math.floor(fr);
          const m = (Math.abs(fr - nl - 0.5) * go) * alto;
          const racha = m > 1.7 ? 0 : tope(Math.sin(X * 0.6 / ro + nl * 2.1 + f / 70) * 1.2 + 0.35);
          const z = tope(1.7 - m) * racha * (aspecto === "atlas" ? 0.42 : 0.2);
          const t = aspecto === "atlas" ? raya : luz;
          R += (t[0] - R) * z;
          G += (t[1] - G) * z;
          B += (t[2] - B) * z;
          // La espuma de la orilla: dos cordones que van y vienen.
          const e1 = tope(1 - Math.abs(a - 0.12) / 0.14) + 0.7 * tope(1 - Math.abs(a - 0.72 - 0.2 * Math.sin(f / 23)) / 0.09);
          if (e1 > 0) {
            const z1 = Math.min(1, e1) * 0.9;
            R += (luz[0] - R) * z1;
            G += (luz[1] - G) * z1;
            B += (luz[2] - B) * z1;
          }
        } else {
          [R, G, B] = seco;
          // Tierra adentro, hierba.
          if (e.suelo === "isla" || e.suelo === "playa") {
            const z = tope((-a - 5.5 + Math.sin(X * 1.9) * 0.5 + Math.sin(Y * 2.3 + X) * 0.4) / 1.2) * 0.9;
            R += (verde[0] - R) * z;
            G += (verde[1] - G) * z;
            B += (verde[2] - B) * z;
          }
          const n = n0 + (n1 - n0) * t8;
          const moja = tope(1 + a / 0.7) * 0.24;
          let l = 1 + n - moja;
          if (e.suelo === "puerto") {
            // Losas del muelle.
            const [lx, ly] = [X / 1.1 + (Math.floor(Y / 0.9) & 1) * 0.5, Y / 0.9];
            const junta = Math.min(Math.abs(lx - Math.round(lx)) * 1.1 * pu, Math.abs(ly - Math.round(ly)) * 0.9 * alto);
            l -= tope(1.3 - junta) * 0.26 * tope(alto / 9);
            l += 0.035 * Math.sin(Math.floor(lx + 0.5) * 12.9 + Math.floor(ly + 0.5) * 78.2);
          } else {
            const fr = (Y + 0.12 * Math.sin(X * 2.1)) / gs;
            const nl = Math.floor(fr);
            const m = Math.abs(fr - nl - 0.5) * gs * alto;
            if (m < 1.2) l -= tope(1.2 - m) * tope(Math.sin(X * 2.3 / rs + nl * 5.1) * 1.5 - 0.55) * 0.32 * papel;
          }
          R *= l;
          G *= l;
          B *= l;
        }
        R += (br[0] - R) * z1;
        G += (br[1] - G) * z1;
        B += (br[2] - B) * z1;
        R += (cielo[0] - R) * z2;
        G += (cielo[1] - G) * z2;
        B += (cielo[2] - B) * z2;
        sal[o] = 0xff000000 | (Math.min(255, B) << 16) | (Math.min(255, G) << 8) | Math.min(255, R);
      }
    }
    this.suelo.putImageData(im, 0, 0);
    x.imageSmoothingQuality = "high";
    x.drawImage(this.suelo.canvas, 0, 0, W * q, H * q);
    // La luz del sol sigue en el suelo, tumbada: acabada en el horizonte, sería una raya.
    if (e.hora === "tormenta") return;
    x.save();
    x.translate(0, hor);
    x.scale(1, 0.3);
    x.translate(0, -hor);
    x.fillStyle = this.resplandor(x, e, hor);
    x.fillRect(0, hor, w, (h - hor) / 0.3);
    x.restore();
  }

  /** Cuántos quedan de un recuento en un cuadro. */
  static quedan(e: Escena, f: number): number {
    const c = e.cuenta;
    if (!c) return 0;
    return Math.round(c.de + (c.a - c.de) * calma((f - c.f0) / Math.max(1, c.f1 - c.f0)));
  }

  private gente(e: Escena, f: number): (Puesta & { pasos?: Pasos })[] {
    const c = e.cuenta!;
    const v = this.h > this.w;
    const tope_ = 400;
    // Más de cuatrocientas no se distinguen: cada figura vale por varias, y así lo dice la nota.
    const n = Math.min(tope_, c.de);
    const quedan = Math.max(1, Math.round((c.a * n) / c.de));
    const cols = v ? Math.max(6, Math.round(Math.sqrt(n * 0.95))) : Math.max(8, Math.round(Math.sqrt(n * 3)));
    const filas = Math.ceil(n / cols);
    const [px, py] = v ? [Math.min(0.62, 7.6 / cols), Math.min(1.25, 13.4 / filas)] : [Math.min(0.8, 17 / cols), Math.min(1.3, 12 / filas)];
    const orden = Array.from({ length: n }, (_, i) => i).sort((a, b) => azar(a * 1.7 + 3) - azar(b * 1.7 + 3));
    const turno = new Map(orden.map((i, k) => [i, k]));
    // A medio irse cada uno, la cifra ya lo descontó: el que hace `k` deja de contar en este cuadro.
    const cuando = (k: number) => {
      let [a, b] = [0, 1];
      for (let i = 0; i < 14; i++) {
        const u = (a + b) / 2;
        if (calma(u) * (n - quedan) < k) a = u;
        else b = u;
      }
      return Math.max(c.f0, c.f0 + (c.f1 - c.f0) * a - 14);
    };
    const junta = calma((f - c.f1 - 6) / 40);
    const trajes = ["marinero", "soldado", "marinero", "arquero", "marinero", "soldado"];
    return Array.from({ length: n }, (_, i) => {
      const k = turno.get(i)!;
      const [fila, col] = [Math.floor(i / cols), i % cols];
      let x = (col - (cols - 1) / 2 + (fila % 2) * 0.5 - 0.25) * px + (azar(i) - 0.5) * 0.14;
      // La de delante pisa por encima de los subtítulos, y la de atrás, por debajo de lo escrito arriba.
      const frente = v ? 17.2 : 13.9;
      let y = frente + fila * py + (azar(i + 50) - 0.5) * 0.2;
      x *= Math.sqrt(y / frente);
      // Los que quedan son los últimos del turno. Se van de uno en uno, y al final los que quedan se juntan delante.
      const suyo = cuando(k);
      const ido = k >= n - quedan ? 0 : tope((f - suyo) / 26);
      // Se van andando, cada uno por su lado, y en la arena quedan sus pasos.
      const lado = x < 0 ? -1 : 1;
      const [x0, y0] = [x, y];
      x += lado * ido * 1.7;
      y += (azar(x0 * 9.1 + y0 * 3.3) - 0.5) * 2 * ido;
      if (k >= n - quedan) {
        const j = k - (n - quedan);
        const por = Math.ceil(quedan / (quedan > 9 ? 2 : 1));
        const [tx, ty] = [((j % por) - (por - 1) / 2 + (j >= por ? 0.5 : 0) - 0.25) * (v ? 0.92 : 1.2), (v ? 18.4 : 14.9) + Math.floor(j / por) * 1.5];
        x += (tx - x) * junta;
        y += (ty - y) * junta;
      }
      return { malla: pieza(trajes[i % 6] === "arquero" ? "marinero" : trajes[i % 6], 0), x, y, z: Math.abs(Math.sin((ido ? f / 3 : f / 9) + i)) * 0.03 * ((junta > 0 && junta < 1) || ido ? 3 : 1), a: ido ? (lado < 0 ? Math.PI : 0) : -Math.PI / 2 + (azar(i + 7) - 0.5) * 0.7, s: k >= n - quedan ? 1 + 0.4 * junta : 1, alfa: 1 - tope((ido - 0.45) / 0.55), sinSombra: ido > 0.4, pasos: ido ? { x: x0, y: y0, lado, ido } : undefined };
    });
  }

  /** La escena en el cuadro `f`. */
  pinta(x: Ctx, e: Escena, f: number) {
    this.c = this.aspecto === "noche" && e.hora && e.hora !== "noche" ? { ...this.base, ...HORAS[e.hora] } : this.base;
    const m = mirada(e, f, this.w, this.h);
    const { ojo, horizonte: hor, foco } = m;
    this.cielo(x, e, f, hor);
    this.piso(x, e, f, ojo, hor, foco);
    // En un recuento, arriba solo hay cielo y mar: la nave y la gente van encima, con toda su luz.
    if (e.letras && e.cuenta) this.filtro(x, e.letras);
    const van: (Puesta & { nombre?: string; pasos?: Pasos })[] = quienes(e, f, this.w, this.h);
    if (e.cuenta) van.push(...this.gente(e, f));
    van.sort((a, b) => b.y - a.y);
    for (const p of van) if (p.pasos) this.huella(x, p.pasos, m);
    for (const p of van) {
      const lejos = p.y - ojo[1];
      if (lejos < 2.2) continue;
      const bruma = tope((lejos - 20) / 62) * 0.72;
      if (AGUA[e.suelo](p.x, p.y) < 0.2) sombra(x, p, m, this.t, 0.34 * (1 - bruma));
      else this.reflejo(x, p, m, f);
      if ((p.alfa ?? 1) < 0.02) continue;
      if ((p.alfa ?? 1) < 1) dibuja(x, p, m, this.t, this.c.bruma);
      else dibuja(x, { ...p, bruma }, m, this.t, this.c.bruma);
      if (p.nombre === "hoguera") this.fuego(x, p, m, f);
    }
    if (e.hora === "tormenta") this.lluvia(x, f);
    if (e.letras && !e.cuenta) this.filtro(x, e.letras);
  }

  /** El filtro del cielo, encima de lo ya pintado. */
  private filtro(x: Ctx, letras: number) {
    const fin = letras + this.h * SE_VA;
    const g = x.createLinearGradient(0, 0, 0, fin);
    const [r, v, a] = rgb(FILTRO[this.aspecto].color);
    for (let i = 0; i <= 12; i++) {
      const y = i ? letras + ((fin - letras) * (i - 1)) / 11 : 0;
      g.addColorStop(Math.min(1, y / fin), `rgba(${r},${v},${a},${filtroEn(this.aspecto, y, letras, this.h).toFixed(3)})`);
    }
    x.fillStyle = g;
    x.fillRect(0, 0, this.w, fin);
  }

  /** El resplandor de una hoguera, que respira. */
  private fuego(x: Ctx, p: Puesta, m: Mirada, f: number) {
    const [a, b] = m.proyecta([p.x, p.y, 0.5]);
    const r = m.mide([p.x, p.y, 0]) * (3.2 + 0.25 * Math.sin(f / 5) + 0.15 * Math.sin(f / 3.1));
    const g = x.createRadialGradient(a, b, 0, a, b, r);
    g.addColorStop(0, "rgba(255,190,90,.55)");
    g.addColorStop(0.35, "rgba(255,150,60,.2)");
    g.addColorStop(1, "rgba(255,140,50,0)");
    x.save();
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = this.aspecto === "noche" ? 1 : 0.4;
    x.fillStyle = g;
    x.fillRect(a - r, b - r, r * 2, r * 2);
    x.restore();
  }

  /** Los pasos de quien se fue: dos pies en su sitio y el rastro hacia su lado, que no se borra. */
  private huella(x: Ctx, p: Pasos, m: Mirada) {
    x.save();
    const sesgo = (azar(p.x * 9.1 + p.y * 3.3) - 0.5) * 0.3;
    for (let k = 0; k < 7; k++) {
      if (k > 1 && (k - 1) / 6 > p.ido) break;
      const en: V3 = [p.x + p.lado * Math.max(0, k - 0.5) * 0.26, p.y + (k % 2 ? 0.1 : -0.1) + k * sesgo, 0];
      const [[a, b], g] = [m.proyecta(en), m.mide(en)];
      for (const [corre, color, alfa] of [[0.014, this.c.luz, 0.5], [0, this.c.raya, 0.5 - k * 0.035]] as const) {
        x.globalAlpha = alfa;
        x.fillStyle = color;
        x.beginPath();
        x.ellipse(a, b + g * corre, g * 0.085, g * 0.03, 0, 0, 7);
        x.fill();
      }
    }
    x.restore();
  }

  /** La lluvia: rayas al sesgo, en dos planos. Vuelven a empezar, y a su paso nunca se ve el mismo dibujo. */
  private lluvia(x: Ctx, f: number) {
    const { w, h } = this;
    x.save();
    x.strokeStyle = this.aspecto === "atlas" ? this.c.raya : this.c.luz;
    x.lineCap = "round";
    for (const [n, largo, grueso, alfa, corre] of [[110, 46, 1.4, 0.16, 47], [60, 92, 2.4, 0.2, 71]]) {
      x.globalAlpha = alfa;
      x.lineWidth = grueso;
      x.beginPath();
      for (let i = 0; i < n; i++) {
        const y = ((azar(i * 3 + n) * (h + 200) + f * corre * (0.85 + 0.3 * azar(i + n))) % (h + 200)) - 100;
        const px = azar(i * 7 + n) * (w + 300) - y * 0.16;
        x.moveTo(px, y);
        x.lineTo(px - largo * 0.16, y + largo);
      }
      x.stroke();
    }
    x.restore();
  }

  /** En el agua no hay sombra: hay una mancha que tiembla y la espuma del costado. */
  private reflejo(x: Ctx, p: Puesta, m: Mirada, f: number) {
    const [px, py] = m.proyecta([p.x, p.y, 0]);
    const s = m.mide([p.x, p.y, 0]) * (p.s ?? 1);
    let r = 0;
    for (const v of p.malla.v) if (v[2] < 1) r = Math.max(r, Math.abs(v[0]), Math.abs(v[1]));
    const ancho = r * s * (0.35 + 0.65 * Math.abs(Math.cos(p.a ?? 0)));
    x.save();
    x.fillStyle = this.c.raya;
    x.globalAlpha = 0.26;
    x.beginPath();
    x.ellipse(px + ancho * 0.1, py + s * 0.12, ancho * 1.05, Math.max(3, s * 0.3), 0, 0, 7);
    x.fill();
    x.strokeStyle = this.c.luz;
    x.lineWidth = Math.max(1, s * 0.035);
    for (let i = 0; i < 2; i++) {
      x.globalAlpha = 0.6 - i * 0.25;
      x.beginPath();
      x.ellipse(px, py + s * 0.08, ancho * (1.0 + i * 0.16 + 0.03 * Math.sin(f / 9 + i)), Math.max(3, s * (0.24 + i * 0.09)), 0, 0.2, Math.PI - 0.2);
      x.stroke();
    }
    x.restore();
  }
}
