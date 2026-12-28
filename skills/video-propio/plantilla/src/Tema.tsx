/**
 * El montaje con tema de «Video con tu material»: viaje, familia, evento, producto o deporte. No se edita a mano: `hacer.py`
 * escribe `montaje.json` con todo medido (qué foto va en qué caja, qué se ve de ella en cada plano, dónde cae el título) y
 * aquí se dibuja y se mueve. Cada tema tiene su papel, su marco, su letra, su manera de entrar y su paso de una escena a otra.
 * Un montaje sin `tema`, el de los proyectos de antes, lo dibuja `Montaje.tsx`, igual que siempre.
 *
 * Lo que el Editor cambió se lee como allá (`edicion.ts` y `material.ts`): las palabras y el tramo de cada texto, la entrada de
 * cada escena, y la foto o el clip puesto en lugar de otro.
 */
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, continueRender, delayRender, getRemotionEnvironment, interpolate, staticFile, useCurrentFrame } from "remotion";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties, type FC, type ReactNode } from "react";
import { cambiosDeCapas, entradaEn, leerEdicion, lineasConCapas, vigilarEdicion, type CambioDeTexto, type CapaHtml, type Edicion, type LineaPropia } from "./edicion";
import { conMaterial, sinPerdidos, type ConEncuadre } from "./material";
import datos from "./montaje.json";

type Ventana = [number, number, number, number];
type Plano = { f0: number; f1: number; de: Ventana; a: Ventana };
type Renglones = { texto: string; renglones: string[]; tam: number };
type Pieza = {
  material: string; src: string; video?: boolean; nat: [number, number]; caja: [number, number, number, number]; giro: number;
  forma: "sangre" | "postal" | "foto" | "panel" | "arco" | "loseta" | "lupa" | "tajada"; poli?: [number, number][]; turno: number; planos: Plano[];
  pie?: Renglones & { lugar: [number, number] | null };
};
type Bloque = { x: number; y: number; w: number; lado: "izquierda" | "centro" | "derecha"; pega: "arriba" | "abajo" | "medio"; sobre: boolean; aire: number; caja: [number, number, number, number]; titulo?: Renglones; subtitulo?: Renglones };
type Paso = "corte" | "latigo" | "latigo-sube" | "pagina" | "disuelve" | "cortina" | "telon" | "placa" | "placa-sube" | "tajo" | "golpe";
type Escena = { id: string; nombre: string; desde: number; hasta: number; entra: { tipo: Paso; n: number }; piezas: Pieza[]; barrido?: [number, number]; bloque?: Bloque };
type Letra = { familia: string; archivo: string; alto: number; juntas: number; mayus: boolean };
type Material = { id: string; f0: number; src: string; desde: number; hueco: string };
type Sonido = {
  musica?: { src: string; volumen: number; ganancia: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
type Datos = {
  ancho: number; alto: number; fps: number; duracion: number; tema: "viaje" | "familia" | "evento" | "producto" | "deporte"; luz: string;
  colores: { fondo: string; papel: string; tinta: string; tenue: string; acento: string; sobre: string };
  letras: { titulo: Letra; rotulo: Letra }; semilla: number; golpes: number[]; escenas: Escena[];
  subtitulos?: { letra: number; margen: number; lineas: LineaPropia[] }; capas?: CapaHtml[]; material?: Material[]; huecos?: unknown; sonido?: Sonido;
};
const D = datos as unknown as Datos;
const { ancho: W, alto: H, fps: FPS, tema: TEMA, colores: C } = D;
const S = D.sonido;
const VERTICAL = H > W;
const ESCENAS = D.escenas ?? [];
const EN_PANTALLA = ESCENAS.map((e) => ({ nombre: e.nombre, f0: e.desde }));

if (typeof window !== "undefined" && TEMA) {
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = ESCENAS.map((e) => ({
    escena: e.nombre,
    nombre: e.nombre,
    desde: Math.round((e.desde / FPS) * 1000) / 1000,
    hasta: Math.round((e.hasta / FPS) * 1000) / 1000,
  }));
}

const Cambios = createContext<Record<string, CambioDeTexto>>({});
const Suyos = createContext<Record<string, Material & ConEncuadre>>({});

// ---------- Curvas ----------
const sale = Easing.bezier(0.16, 1, 0.3, 1); // llega frenando
const cruza = Easing.bezier(0.76, 0, 0.18, 1); // arranca, cruza y frena
const camara = Easing.bezier(0.33, 0.24, 0.55, 0.96); // casi pareja: la cámara no arranca ni para en seco
const tramo = (f: number, desde: number, n: number, curva = sale) => curva(Math.min(1, Math.max(0, (f - desde) / Math.max(1, n))));
const mezcla = (a: number, b: number, k: number) => a + (b - a) * k;
/** Un número fijo por lugar, para lo que cambia de una página a otra sin moverse de un cuadro a otro. */
const azar = (n: number) => {
  const x = Math.sin((n + 1) * 127.1 + D.semilla * 0.731) * 43758.5453;
  return x - Math.floor(x);
};
const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const conAlfa = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;

const css = TEMA
  ? [D.letras.titulo, D.letras.rotulo].map((l) => `@font-face { font-family: "${l.familia}"; src: url("${staticFile(`assets/fonts/${l.archivo}`)}") format("truetype"); font-weight: 100 900; }`).join("\n")
  : "";
const RUIDO = (f: string, op: number) =>
  `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='420' height='420'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${f}' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .2  0 0 0 0 .16  0 0 0 0 .12  0 0 0 ${op} 0'/></filter><rect width='420' height='420' filter='url(%23n)'/></svg>")`;

// ---------- Las fotos y los clips ----------

/** Lo que se ve de una foto en el cuadro `f` de su escena, llevado a su caja. */
const Vista: FC<{ p: Pieza; f: number; pre: number }> = ({ p, f, pre }) => {
  const suyo = useContext(Suyos)[p.material];
  const pl = p.planos.find((x) => f < x.f1) ?? p.planos[p.planos.length - 1];
  // El primer plano ya viene andando cuando la escena asoma, y el último no se para al irse.
  const ini = pl.f0 === 0 ? -pre : pl.f0;
  const fin = pl === p.planos[p.planos.length - 1] ? pl.f1 + 15 : pl.f1;
  const k = camara(Math.min(1, Math.max(0, (f - ini) / Math.max(1, fin - ini))));
  const [x, y, w, h] = pl.de.map((v, i) => mezcla(v, pl.a[i], k));
  const [nw, nh] = p.nat;
  const [sx, sy] = [p.caja[2] / (w * nw), p.caja[3] / (h * nh)];
  const estilo: CSSProperties = { position: "absolute", left: 0, top: 0, width: nw, height: nh, maxWidth: "none", transformOrigin: "0 0", transform: `translate(${px(-x * nw * sx)}, ${px(-y * nh * sy)}) scale(${sx}, ${sy})` };
  if (!suyo) {
    // El clip trae medio segundo de más a cada lado (`ASOMA` de hacer.py): lo que se ve mientras una escena pasa a otra.
    return p.video ? <OffthreadVideo src={staticFile(p.src)} trimBefore={Math.max(0, 15 - pre)} muted style={estilo} /> : <Img src={staticFile(p.src)} style={estilo} />;
  }
  const con = { ...estilo, ...suyo.encuadre };
  if (suyo.foto) return <Img src={staticFile(suyo.src)} style={con} />;
  return <OffthreadVideo src={staticFile(suyo.src)} trimBefore={suyo.desde - pre > 0 ? suyo.desde - pre : undefined} muted style={con} />;
};

/** El tinte de cada tema sobre las fotos: las de un teléfono y las de otro se ven del mismo video. */
const VELO: Record<Datos["tema"], [string, number]> = {
  viaje: ["linear-gradient(160deg, #ffb45e, #2f6f86)", 0.2],
  familia: ["linear-gradient(180deg, #ffd9a0, #b98a78)", 0.24],
  evento: ["linear-gradient(180deg, #e8b878, #4a3560)", 0.16],
  producto: ["linear-gradient(180deg, #ffffff, #8b8f98)", 0.1],
  deporte: ["linear-gradient(200deg, #b9dcff, #2a3350)", 0.16],
};
const Imagen: FC<{ p: Pieza; b?: Bloque; f: number; pre: number }> = ({ p, b, f, pre }) => (
  <>
    <Vista p={p} f={f} pre={pre} />
    {b?.sobre && TEMA !== "producto" && <div style={{ position: "absolute", left: -p.caja[0], top: -p.caja[1], width: W, height: H, background: sombra(b) }} />}
    <div style={{ position: "absolute", inset: 0, background: VELO[TEMA][0], opacity: VELO[TEMA][1], mixBlendMode: "soft-light" }} />
  </>
);

/** La sombra bajo un título que va sobre una foto: una mancha del tamaño del texto que se deshace hacia los lados. El resto de
 *  la foto queda con su color, y el papel de alrededor, igual. */
const sombra = (b: Bloque) => {
  const [x, y, w, h] = b.caja;
  const n = (a: number) => `rgba(8,10,14,${a})`;
  // Con paradas en curva: en línea recta, donde acaba se ve como un borde.
  return `radial-gradient(${w * 0.75 + 420}px ${h * 0.8 + 330}px at ${x + w / 2}px ${y + h / 2}px, ${n(0.56)}, ${n(0.5)} 24%, ${n(0.34)} 45%, ${n(0.17)} 64%, ${n(0.06)} 82%, ${n(0.015)} 93%, ${n(0)})`;
};

const enPoli = (poli: [number, number][], corre = 0) => `polygon(${poli.map(([x, y]) => `calc(${x * 100}% ) calc(${y * 100}% + ${corre}px)`).join(", ")})`;

/** Una foto en su marco, el de su tema, con su manera de entrar. La primera de la escena ya está puesta cuando esta asoma. */
const Marco: FC<{ p: Pieza; e: Escena; i: number; f: number; pre: number; fuera: Set<string> }> = ({ p, e, i, f, pre, fuera }) => {
  const [x, y, w, h] = p.caja;
  const n = i * 7 + p.turno;
  // Llegan una tras otra, pero ya vienen mientras la escena entra: nadie mira un hueco. En una tira, todas están puestas: la que
  // llega tarde le pasaría por encima a las demás.
  const t0 = p.turno === 0 || e.barrido ? -99 : (TEMA === "deporte" ? 3 : TEMA === "familia" ? 7 : 5) * p.turno - (e.entra.n ? 9 : 12);
  const caja: CSSProperties = { position: "absolute", left: x, top: y, width: w, height: h };
  const vista = <Imagen p={p} b={e.bloque} f={f} pre={pre} />;
  const pie = p.pie && !fuera.has(`${e.id}-pie-${p.turno + 1}`) && <Pie e={e} p={p} f={f} />;
  // La primera escena abre a la manera de su tema, y desde el primer cuadro ya se ve casi todo: la foto aterriza en el mapa, el
  // arco se abre, o los cortes chocan.
  const abre = i === 0;
  if (p.forma === "sangre" && abre && TEMA === "deporte" && f < 14) {
    return (
      <div style={{ ...caja, overflow: "hidden", background: C.acento }}>
        {[0, 1, 2].map((t) => {
          const q = tramo(f, t * 3 - 2, 8);
          const borde = (m: number) => `${(m / 3) * 100}%`;
          const [a, z] = [borde(t), borde(t + 1)];
          return <div key={t} style={{ position: "absolute", inset: 0, clipPath: VERTICAL ? `polygon(0 calc(${a} + 50px), 100% calc(${a} - 50px), 100% calc(${z} - 50px), 0 calc(${z} + 50px))` : `polygon(calc(${a} + 80px) 0, calc(${z} + 80px) 0, calc(${z} - 80px) 100%, calc(${a} - 80px) 100%)`, transform: VERTICAL ? `translateX(${px((1 - q) * (t % 2 ? 1 : -1) * W * 0.22)})` : `translateY(${px((1 - q) * (t % 2 ? 1 : -1) * H * 0.22)})` }}>{vista}</div>;
        })}
      </div>
    );
  }
  if (p.forma === "sangre") return <div style={{ ...caja, overflow: "hidden" }}>{vista}</div>;
  if (p.forma === "postal") {
    const k = tramo(f, t0, 20);
    const cae = abre ? 1 - tramo(f, -3, 24) : 0;
    const borde = Math.round(Math.min(w, h) * 0.024) + 6;
    return (
      <div style={{ ...caja, transform: `translate(${px((1 - k) * (p.turno % 2 ? W : -W) * 0.9)}, ${px((1 - k) * 160)}) rotate(${p.giro + (1 - k) * (p.turno % 2 ? 9 : -9) + Math.sin((f + n * 40) / 70) * 0.25 + cae * 7}deg) scale(${1 + cae * 0.3})`, transformOrigin: abre ? "60% 90%" : undefined }}>
        <div style={{ position: "absolute", inset: -borde, background: "#fffaf0", boxShadow: `0 3px 6px rgba(30,22,12,.22), 0 ${px(26 + cae * 90)} ${px(60 + cae * 80)} rgba(30,22,12,.34)` }} />
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>{vista}</div>
        <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 0 0 1.5px rgba(23,49,58,.28)" }} />
        {pie}
      </div>
    );
  }
  if (p.forma === "foto") {
    // Cae sobre la página: se ve venir por su sombra, que se junta con ella al posarse.
    const k = tramo(f, t0, 24);
    const lejos = 1 - k;
    const borde = Math.round(Math.min(w, h) * 0.026) + 7;
    const cinta = azar(n) > 0.42;
    const abajo = p.pie && !p.pie.lugar ? p.pie.tam * 1.5 : 0;
    return (
      <div style={{ ...caja, opacity: Math.min(1, k * 2.4), transform: `translateY(${px(-lejos * 60)}) scale(${1 + lejos * 0.16}) rotate(${p.giro + lejos * 5}deg)` }}>
        <div style={{ position: "absolute", inset: `${-borde}px ${-borde}px ${abajo ? -borde - abajo : -borde}px`, background: "#fffdf8", backgroundImage: RUIDO("0.7", 0.05), boxShadow: `0 1px 2px rgba(60,40,28,.35), 0 ${px(9 + lejos * 60)} ${px(20 + lejos * 70)} rgba(60,40,28,${0.32 - lejos * 0.14}), 0 ${px(26 + lejos * 60)} 60px rgba(60,40,28,.16)` }} />
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          {vista}
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(118deg, rgba(255,255,255,.16), rgba(255,255,255,0) 34%)", boxShadow: "inset 0 0 0 1px rgba(60,40,28,.16)" }} />
        </div>
        {cinta ? <Cinta ancho={Math.min(230, w * 0.34)} arriba={-borde - 24} n={n} /> : <Esquinas borde={borde} abajo={abajo} />}
        {pie}
      </div>
    );
  }
  if (p.forma === "panel" || p.forma === "arco") {
    const k = tramo(f, t0, 26, cruza);
    const arco = p.forma === "arco";
    const alto = h > w;
    const llega = abre ? 1 - tramo(f, 2, 34, cruza) : 0;
    const recorte = abre ? `inset(${llega * 9}% ${llega * 13}% 0 round ${w}px ${w}px 0 0)` : alto ? `inset(${(1 - k) * 50}% 0)` : `inset(0 ${(1 - k) * 50}%)`;
    const radio = arco ? `${w / 2}px ${w / 2}px 0 0` : 0;
    const q = tramo(f, 2 + Math.max(0, t0), 34, cruza);
    return (
      <div style={caja}>
        <div style={{ position: "absolute", inset: 0, clipPath: abre && llega === 0 ? undefined : recorte }}>
          <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: radio, transform: `scale(${1 + llega * 0.14})` }}>{vista}</div>
        </div>
        {/* El filete de oro: por fuera en el arco, y por dentro en un panel, que llega al borde. */}
        <div style={{ position: "absolute", inset: arco ? -20 : 18, border: `2px solid ${conAlfa(C.acento, arco ? 0.9 : 0.6)}`, borderRadius: arco ? `${w / 2 + 20}px ${w / 2 + 20}px 0 0` : 0, clipPath: `inset(${(1 - q) * 100}% 0 0 0)` }} />
        {pie}
      </div>
    );
  }
  if (p.forma === "loseta") {
    const k = tramo(f, t0, 18, cruza);
    const desde = ["inset(100% 0 0 0)", "inset(0 0 0 100%)", "inset(0 100% 0 0)"][n % 3];
    return (
      <div style={{ ...caja, overflow: "hidden", background: C.papel, clipPath: k >= 1 ? undefined : desde.replace("100%", `${(1 - k) * 100}%`) }}>
        <div style={{ position: "absolute", inset: 0, transform: `scale(${1 + (1 - k) * 0.18})` }}>{vista}</div>
        {pie}
      </div>
    );
  }
  if (p.forma === "lupa") {
    const k = tramo(f, 10, 20);
    return (
      <div style={{ ...caja, transform: `scale(${0.001 + k})`, transformOrigin: "12% 18%" }}>
        <div style={{ position: "absolute", inset: -12, borderRadius: "50%", background: C.fondo, boxShadow: "0 30px 70px rgba(0,0,0,.28)" }} />
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden" }}>{vista}</div>
        <div style={{ position: "absolute", inset: -3, borderRadius: "50%", border: `5px solid ${C.acento}` }} />
      </div>
    );
  }
  // Al abrir, los cortes ya están casi en su sitio y chocan: no hay un cuadro vacío.
  const k = abre ? 0.9 + 0.1 * tramo(f, 1 + p.turno * 5, 8) : tramo(f, t0, 9);
  const lado = p.turno % 2 ? 1 : -1;
  const poli = p.poli ?? [[0, 0], [1, 0], [1, 1], [0, 1]];
  return (
    <div style={{ ...caja, transform: VERTICAL ? `translateX(${px((1 - k) * W * lado)}) translateY(${px((1 - k) * -120 * lado)})` : `translateY(${px((1 - k) * H * lado)})` }}>
      {/* La raya de acento que asoma por el borde del corte. */}
      <div style={{ position: "absolute", inset: 0, background: C.acento, clipPath: enPoli(poli), transform: VERTICAL ? "translateY(-14px)" : "translateX(-14px)" }} />
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", clipPath: enPoli(poli) }}>{vista}</div>
      {pie}
    </div>
  );
};

/** La cinta de papel que sujeta una foto: deja ver lo de abajo, y su filo va rasgado. */
const Cinta: FC<{ ancho: number; arriba: number; n: number }> = ({ ancho, arriba, n }) => {
  const filo = (x: number, s: number) => Array.from({ length: 7 }, (_, i) => `${x + (i % 2 ? s : 0)}% ${(i / 6) * 100}%`);
  return (
    <div style={{ position: "absolute", left: `calc(50% - ${ancho / 2}px + ${(azar(n + 3) - 0.5) * 60}px)`, top: arriba, width: ancho, height: 54, rotate: `${(azar(n + 5) - 0.5) * 7}deg`, filter: "drop-shadow(0 2px 2px rgba(60,40,28,.22))" }}>
      <div style={{ position: "absolute", inset: 0, background: conAlfa(C.acento, 0.55), backgroundImage: "repeating-linear-gradient(90deg, rgba(255,255,255,.2) 0 5px, rgba(255,255,255,0) 5px 13px)", clipPath: `polygon(${filo(0, 2.4).join(",")},${filo(97.6, 2.4).reverse().join(",")})` }} />
    </div>
  );
};
/** Las cuatro esquineras de un álbum. */
const Esquinas: FC<{ borde: number; abajo: number }> = ({ borde, abajo }) => (
  <>
    {[[0, 0, 0], [1, 0, 90], [1, 1, 180], [0, 1, 270]].map(([x, y, g]) => (
      <svg key={g} width={64} height={64} viewBox="0 0 64 64" style={{ position: "absolute", [x ? "right" : "left"]: -borde - 7, [y ? "bottom" : "top"]: -borde - 7 - (y ? abajo : 0), rotate: `${g}deg`, filter: "drop-shadow(0 2px 2px rgba(60,40,28,.3))" }}>
        <path d="M0 0H64L0 64Z" fill={C.acento} />
        <path d="M6 6H48L6 48Z" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="1.5" />
      </svg>
    ))}
  </>
);

// ---------- El papel de cada tema ----------

/** Curvas de nivel de un mapa que no es de ningún sitio. */
const NIVELES = (() => {
  if (TEMA !== "viaje") return [];
  const curva = (cx: number, cy: number, r: number, s: number) =>
    `${Array.from({ length: 73 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2;
      const q = r * (1 + 0.2 * Math.sin(a * 2 + s) + 0.1 * Math.sin(a * 3 - s * 1.7) + 0.045 * Math.sin(a * 5 + r / 130));
      return `${i ? "L" : "M"}${(cx + Math.cos(a) * q * 1.25).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`;
    }).join("")}Z`;
  return [0, 1, 2].flatMap((c) => Array.from({ length: 11 }, (_, k) => curva(W * [0.12, 0.92, 0.5][c], H * [0.2, 0.52, 0.96][c], 40 + k * 62, azar(c) * 6)));
})();
/** Una rama dibujada a línea, para la esquina libre de una página. */
const Rama: FC<{ n: number; f: number }> = ({ n, f }) => {
  const k = tramo(f, 4, 50);
  const hojas = 7 + Math.floor(azar(n) * 4);
  const derecha = azar(n + 1) > 0.5;
  const arriba = azar(n + 2) > 0.72;
  return (
    <svg width={420} height={560} viewBox="0 0 420 560" style={{ position: "absolute", [derecha ? "right" : "left"]: -70, [arriba ? "top" : "bottom"]: -60, transform: `scale(${derecha ? -1 : 1}, ${arriba ? -1 : 1}) rotate(${8 + azar(n + 3) * 14}deg)`, opacity: 0.55 }}>
      <path d="M60 560C110 420 170 260 330 60" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - k} fill="none" stroke={C.acento} strokeWidth="4" strokeLinecap="round" />
      {Array.from({ length: hojas }, (_, i) => {
        const t = 0.16 + (i / hojas) * 0.8;
        const q = Math.min(1, Math.max(0, (k - t * 0.8) * 5));
        const [x, y] = [60 + 60 * t + 210 * t * t, 560 - 440 * t - 60 * t * t];
        return <path key={i} d="M0 0C24 -34 74 -46 112 -26C82 10 36 20 0 0Z" fill={conAlfa(C.acento, i % 3 ? 0.35 : 0.6)} transform={`translate(${x} ${y}) rotate(${i % 2 ? -100 : 14}) scale(${q * (1.05 - t * 0.4)})`} />;
      })}
    </svg>
  );
};

const Papel: FC<{ i: number; f: number }> = ({ i, f }) => {
  if (TEMA === "viaje") {
    return (
      <AbsoluteFill style={{ background: C.fondo }}>
        <svg width={W} height={H} style={{ position: "absolute", inset: 0, transform: `translate(${px(-f * 0.12)}, ${px(-i * 40 + f * 0.06)}) scale(1.12)` }}>
          {NIVELES.map((d, k) => <path key={k} d={d} fill="none" stroke={C.tinta} strokeOpacity={k % 11 % 4 === 0 ? 0.2 : 0.1} strokeWidth={k % 11 % 4 === 0 ? 2.4 : 1.4} />)}
        </svg>
        <AbsoluteFill style={{ backgroundImage: RUIDO("0.8", 0.16) }} />
      </AbsoluteFill>
    );
  }
  if (TEMA === "familia") {
    // Las páginas no son todas la misma hoja: cambian de tono, de textura y de lado del lomo.
    const hoja = Math.floor(azar(i + 11) * 3);
    const lomo = i % 2 ? "to left" : "to right";
    return (
      <AbsoluteFill style={{ background: C.fondo }}>
        {hoja > 0 && <AbsoluteFill style={{ background: hoja === 1 ? conAlfa(C.acento, 0.16) : "rgba(150,120,92,.14)" }} />}
        <AbsoluteFill style={{ backgroundImage: hoja === 2 ? RUIDO("0.02 0.6", 0.2) : RUIDO("0.55", 0.17) }} />
        <Rama n={i * 5} f={f} />
        <AbsoluteFill style={{ background: `linear-gradient(${lomo}, rgba(60,40,28,.42), rgba(60,40,28,.1) 4%, rgba(255,255,255,.12) 7%, rgba(60,40,28,0) 13%)` }} />
      </AbsoluteFill>
    );
  }
  if (TEMA === "evento") {
    return (
      <AbsoluteFill style={{ background: `radial-gradient(90% 60% at 50% ${40 + azar(i) * 20}%, ${conAlfa(C.acento, 0.2)}, ${conAlfa(C.acento, 0)} 70%), ${C.fondo}` }}>
        {Array.from({ length: 26 }, (_, k) => {
          const [a, b, c] = [azar(k + i * 31), azar(k * 3 + i), azar(k * 7 + 2)];
          return <div key={k} style={{ position: "absolute", left: a * W, top: ((b * H - f * (0.25 + c * 0.7)) % H + H) % H, width: 3 + c * 7, height: 3 + c * 7, borderRadius: "50%", background: C.acento, opacity: 0.1 + 0.32 * Math.abs(Math.sin(f / 46 + k)) * c }} />;
        })}
      </AbsoluteFill>
    );
  }
  if (TEMA === "producto") {
    const paso = VERTICAL ? W / 4 : W / 8;
    return (
      <AbsoluteFill style={{ background: C.fondo }}>
        <AbsoluteFill style={{ backgroundImage: `linear-gradient(90deg, ${conAlfa(C.tinta, 0.1)} 1.5px, transparent 1.5px), linear-gradient(${conAlfa(C.tinta, 0.1)} 1.5px, transparent 1.5px)`, backgroundSize: `${paso}px ${paso}px` }} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: C.fondo }}>
      <AbsoluteFill style={{ backgroundImage: `repeating-linear-gradient(${VERTICAL ? 171 : 99}deg, ${conAlfa(C.tinta, 0.07)} 0 3px, transparent 3px 22px)`, backgroundPositionX: px(f * 1.4) }} />
      <AbsoluteFill style={{ background: `linear-gradient(200deg, ${conAlfa(C.acento, 0.2)}, transparent 46%)` }} />
    </AbsoluteFill>
  );
};

// ---------- Los textos ----------

type Trazo = { linea: string; i: number; n: number; k: (desde: number, dura: number, curva?: (t: number) => number) => number };
/** Un renglón del título, con la entrada de su tema. */
const renglon = ({ linea, i, n, k }: Trazo): ReactNode => {
  const tapado: CSSProperties = { display: "block", clipPath: "inset(-.16em -.3em -.14em -.3em)" };
  if (TEMA === "familia") {
    // Los renglones ya están, a lápiz, y la tinta los repasa: a medio escribir también se lee entero.
    const q = k(2 + i * 8, 16, Easing.inOut(Easing.quad)) * 118;
    const tinta = q >= 118 ? undefined : `linear-gradient(to right, #000 ${q - 18}%, rgba(0,0,0,.34) ${q}%)`;
    return <span key={i} style={{ display: "block", WebkitMaskImage: tinta, maskImage: tinta, margin: "-.3em", padding: ".3em" }}>{linea}</span>;
  }
  if (TEMA === "evento") {
    const q = k(3 + i * 6, 30);
    return <span key={i} style={{ display: "block", opacity: q, letterSpacing: `${(1 - q) * 0.09}em`, transform: `translateY(${(1 - q) * 0.22}em)` }}>{linea}</span>;
  }
  if (TEMA === "deporte") {
    const q = k(1 + i * 3, 9);
    const golpe = i === n - 1 && n > 1;
    return (
      <span key={i} style={{ display: "block", transform: `translateX(${(1 - q) * (i % 2 ? 60 : -60)}%)`, opacity: Math.min(1, q * 3) }}>
        <span style={{ display: "inline-block", position: "relative", ...(golpe ? { color: C.sobre } : {}) }}>
          {golpe && <span style={{ position: "absolute", inset: ".03em -.14em .05em", background: C.acento, transform: `scaleX(${k(1 + i * 3, 5)})`, transformOrigin: "0 50%" }} />}
          <span style={{ position: "relative" }}>{linea}</span>
        </span>
      </span>
    );
  }
  const q = k(2 + i * 4, TEMA === "producto" ? 15 : 20);
  return <span key={i} style={tapado}><span style={{ display: "block", transform: `translateY(${(1 - q) * 118}%) rotate(${TEMA === "viaje" ? (1 - q) * 3 : 0}deg)`, transformOrigin: "0 100%" }}>{linea}</span></span>;
};

const letraDe = (l: Letra, tam: number): CSSProperties => ({ fontFamily: `"${l.familia}"`, fontWeight: 700, whiteSpace: "nowrap", fontSize: tam, lineHeight: l.alto, letterSpacing: `${l.juntas}em`, textTransform: l.mayus ? "uppercase" : undefined });

/** Un texto con lo que el Editor le cambió: sus renglones, su letra y desde qué cuadro entra. */
const useTexto = (id: string, clase: string, suyo: Renglones, f: number, desde: number) => {
  const cambio = useContext(Cambios)[id];
  const nuevo = cambio?.textos[clase];
  const ini = cambio?.inicioMovido ? cambio.f0 : desde;
  const visible = !(cambio?.inicioMovido && f < cambio.f0) && !(cambio?.finMovido && f >= cambio.f1);
  const local = f - ini;
  const k = (d: number, dura: number, curva = sale) => tramo(local, d, dura, curva);
  return { lineas: nuevo ? nuevo.texto.split("\n") : suyo.renglones, letra: nuevo?.letra, visible, k, local };
};

const Titulo: FC<{ e: Escena; b: Bloque; t: Renglones; f: number; desde: number; color: string }> = ({ e, b, t, f, desde, color }) => {
  const x = useTexto(`${e.id}-titulo`, "titulo", t, f, desde);
  return (
    <div style={{ ...letraDe(D.letras.titulo, t.tam), color, visibility: x.visible ? undefined : "hidden", ...(TEMA === "evento" ? { WebkitTextStroke: ".016em currentColor" } : {}), ...(TEMA === "deporte" ? { transform: "skewX(-8deg)", transformOrigin: "0 100%" } : {}), ...(b.sobre && TEMA !== "producto" ? { textShadow: "0 2px 6px rgba(0,0,0,.4), 0 2px 30px rgba(0,0,0,.5)" } : {}), ...x.letra }}>
      {x.lineas.map((linea, i) => renglon({ linea, i, n: x.lineas.length, k: x.k }))}
    </div>
  );
};

/** El rótulo de debajo: una etiqueta de papel en `viaje`, una tira en `deporte`, y en los demás, el texto con su seña. */
const Rotulo: FC<{ e: Escena; b: Bloque; t: Renglones; f: number; desde: number; color: string }> = ({ e, b, t, f, desde, color }) => {
  const x = useTexto(`${e.id}-subtitulo`, "subtitulo", t, f, desde);
  const entra = b.titulo ? 9 + b.titulo.renglones.length * 3 : 3;
  const base: CSSProperties = { ...letraDe(D.letras.rotulo, t.tam), marginTop: b.titulo ? b.aire : 0, visibility: x.visible ? undefined : "hidden" };
  const texto = x.lineas.map((l, i) => <span key={i} style={{ display: "block" }}>{l}</span>);
  if (TEMA === "viaje" || TEMA === "deporte") {
    const q = x.k(entra, TEMA === "deporte" ? 8 : 18, TEMA === "deporte" ? sale : cruza);
    const viaje = TEMA === "viaje";
    return (
      <div style={{ ...base, ...x.letra }}>
        <div style={{ display: "inline-block", maxWidth: b.w, padding: ".3em .62em", background: viaje ? C.acento : "#ffffff", color: viaje ? C.sobre : "#101216", clipPath: `inset(0 ${(1 - q) * 100}% 0 0)`, ...(viaje ? {} : { transform: "skewX(-8deg)" }) }}>{texto}</div>
      </div>
    );
  }
  const q = x.k(entra, 24);
  if (TEMA === "producto") {
    return (
      <div style={{ ...base, color, ...x.letra, display: "flex", gap: ".7em", justifyContent: b.lado === "derecha" ? "flex-end" : undefined, clipPath: `inset(-.2em ${(1 - q) * 102 - 2}% -.2em 0)` }}>
        <span style={{ flex: "none", width: ".62em", height: ".62em", marginTop: ".36em", background: C.acento }} />
        <span>{texto}</span>
      </div>
    );
  }
  return (
    <div style={{ ...base, color, opacity: q, transform: `translateY(${(1 - q) * 14}px)`, ...x.letra, position: "relative" }}>
      {TEMA === "evento" && b.titulo && <span style={{ position: "absolute", left: "50%", top: px(-b.aire * 0.55), width: px(150 * x.k(entra, 34, cruza)), height: 2, background: C.acento, translate: "-50% 0" }} />}
      {texto}
    </div>
  );
};

/** El título y su rótulo, en su lugar. `solo`: qué textos se dibujan (los que siguen en su escena, o los que el Editor sacó). */
const Letrero: FC<{ e: Escena; f: number; desde: number; solo: (id: string) => boolean }> = ({ e, f, desde, solo }) => {
  const b = e.bloque;
  if (!b) return null;
  // En `producto`, lo que va sobre una foto va en su etiqueta de papel: una sombra ensucia un fondo claro de estudio.
  const etiqueta = b.sobre && TEMA === "producto";
  const color = b.sobre && !etiqueta ? "#fffaf0" : C.tinta;
  const mitad = b.pega === "medio";
  const conTitulo = b.titulo && solo(`${e.id}-titulo`);
  const conRotulo = b.subtitulo && solo(`${e.id}-subtitulo`);
  if (!conTitulo && !conRotulo) return null;
  return (
      <div style={{ position: "absolute", left: b.x, width: b.w, ...(b.pega === "abajo" ? { bottom: H - b.y } : { top: b.y }), ...(mitad ? { transform: "translateY(-50%)" } : {}), textAlign: ({ izquierda: "left", centro: "center", derecha: "right" } as const)[b.lado] }}>
        {etiqueta && <div style={{ position: "absolute", left: b.caja[0] - b.x - 26, top: b.caja[1] - (b.pega === "abajo" ? b.y - b.caja[3] : b.y) - 22, width: b.caja[2] + 52, height: b.caja[3] + 46, background: C.fondo, clipPath: `inset(0 ${(1 - tramo(f, desde, 14, cruza)) * 100}% 0 0)` }} />}
        <div style={{ position: "relative" }}>
          {b.titulo && <div style={{ visibility: conTitulo ? undefined : "hidden" }}><Titulo e={e} b={b} t={b.titulo} f={f} desde={desde} color={color} /></div>}
          {b.subtitulo && <div style={{ visibility: conRotulo ? undefined : "hidden" }}><Rotulo e={e} b={b} t={b.subtitulo} f={f} desde={desde} color={b.sobre && !etiqueta ? color : C.tenue} /></div>}
        </div>
      </div>
  );
};

/** Lo escrito al pie de una foto, en el borde de su marco; donde no hay marco, sobre su esquina. */
const Pie: FC<{ e: Escena; p: Pieza; f: number }> = ({ e, p, f }) => {
  const t = p.pie as NonNullable<Pieza["pie"]>;
  const x = useTexto(`${e.id}-pie-${p.turno + 1}`, "pie", t, f, 0);
  const enPapel = !t.lugar;
  const l = enPapel ? D.letras.titulo : D.letras.rotulo;
  const q = x.k(10 + p.turno * 10, 20, Easing.inOut(Easing.quad));
  return (
    <div style={{ position: "absolute", left: 0, right: 0, ...(enPapel ? { top: "100%", height: t.tam * 1.5, display: "flex", alignItems: "center", justifyContent: "center" } : { left: t.lugar?.[0], bottom: t.lugar?.[1] }), visibility: x.visible ? undefined : "hidden" }}>
      <div style={{ ...letraDe(l, t.tam), color: enPapel ? "#40322b" : "#fffaf0", ...(enPapel ? {} : { display: "inline-block", padding: ".2em .5em", background: "rgba(10,12,16,.72)" }), clipPath: `inset(-.2em ${(1 - q) * 102 - 2}% -.2em -.2em)`, textAlign: "center", ...x.letra }}>
        {x.lineas.map((s, i) => <span key={i} style={{ display: "block" }}>{s}</span>)}
      </div>
    </div>
  );
};

// ---------- Una escena, y el paso a la siguiente ----------

const PRE = (e: Escena | undefined) => Math.floor((e?.entra.n ?? 0) / 2);

const Cuadro: FC<{ e: Escena; i: number; f: number; pre: number }> = ({ e, i, f, pre }) => {
  const cambios = useContext(Cambios);
  const local = f - e.desde;
  const dura = e.hasta - e.desde;
  // Un texto cuyo tramo sale del de su escena va sobre todas (`Encima`), no dentro de la suya.
  const fuera = useMemo(() => new Set(Object.entries(cambios).filter(([, c]) => c.f0 < e.desde || c.f1 > e.hasta).map(([id]) => id)), [cambios, e]);
  const k = Math.min(1, Math.max(0, (local + pre) / (dura + pre)));
  const b = e.barrido;
  const corre = Easing.inOut(Easing.sin)(k);
  // Con marcos quietos en la página, la página entera se acerca apenas.
  const zoom = b || e.piezas[0].forma === "sangre" ? 1 : 1 + 0.022 * k;
  const golpe = TEMA === "deporte" ? Math.max(0, ...D.golpes.filter((g) => g <= f && f - g < 9).map((g) => Math.exp(-(f - g) / 2.6))) : 0;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Papel i={i} f={local + pre} />
      <AbsoluteFill style={{ transform: b ? `translate(${px(b[0] * corre)}, ${px(b[1] * corre)})` : `scale(${zoom + golpe * 0.02})` }}>
        {e.piezas.map((p) => <Marco key={p.material} p={p} e={e} i={i} f={local} pre={pre} fuera={fuera} />)}
      </AbsoluteFill>
      {TEMA === "familia" && <Sol f={f} />}
      <Letrero e={e} f={f} desde={i === 0 ? -24 : e.desde - Math.floor(pre / 2)} solo={(id) => !fuera.has(id)} />
    </AbsoluteFill>
  );
};

/** Cómo se ve la escena que entra (`dentro`) o la que se va, a la parte `k` del paso. */
const pasoDe = (tipo: Paso, k: number, dentro: boolean): CSSProperties => {
  const c = cruza(k);
  const rapido = Math.sin(Math.PI * Math.min(1, Math.max(0, k)));
  if (tipo === "latigo") return { transform: `translateX(${px((dentro ? 1 - c : -c) * W)})`, filter: rapido > 0.12 ? "url(#barrido-x)" : undefined };
  if (tipo === "latigo-sube") return { transform: `translateY(${px((dentro ? 1 - c : -c) * H)})`, filter: rapido > 0.12 ? "url(#barrido-y)" : undefined };
  if (tipo === "pagina") return dentro ? {} : { transform: `perspective(${W * 2.4}px) rotateY(${px(-104 * Easing.inOut(Easing.cubic)(k)).replace("px", "deg")})`, transformOrigin: "0 50%", backfaceVisibility: "hidden" };
  if (tipo === "disuelve") return dentro ? { opacity: Easing.inOut(Easing.sin)(k) } : { filter: `brightness(${1 + 0.1 * rapido})` };
  if (tipo === "cortina") return dentro ? { clipPath: `inset(0 ${(1 - c) * 50}%)` } : { transform: `scale(${1 + 0.05 * c})` };
  if (tipo === "telon") return dentro ? { clipPath: `inset(${(1 - c) * 50}% 0)` } : { transform: `scale(${1 + 0.05 * c})` };
  // La placa de color cruza primero, y la escena la sigue.
  const tras = cruza(Math.max(0, (k - 0.22) / 0.78));
  if (tipo === "placa") return dentro ? { clipPath: `inset(0 0 0 ${(1 - tras) * 100}%)` } : { transform: `translateX(${-c * 9}%)` };
  if (tipo === "placa-sube") return dentro ? { clipPath: `inset(${(1 - tras) * 100}% 0 0 0)` } : { transform: `translateY(${-c * 9}%)` };
  if (tipo === "tajo") {
    const x = mezcla(-30, 130, cruza(k));
    return dentro ? { clipPath: `polygon(-40% 0, ${x + 15}% 0, ${x - 15}% 100%, -40% 100%)` } : { transform: `translateX(${c * 6}%)` };
  }
  if (tipo === "golpe") return dentro ? { opacity: k < 0.38 ? 0 : 1, transform: `scale(${1 + 0.2 * (1 - sale(Math.max(0, (k - 0.38) / 0.62)))})` } : { transform: `scale(${1 + 0.16 * Math.min(1, k / 0.38) ** 2})` };
  return {};
};
/** Lo que se pone encima mientras una escena pasa a otra: el filo, la sombra o la placa. */
const Filo: FC<{ tipo: Paso; k: number }> = ({ tipo, k }) => {
  const c = cruza(k);
  if (tipo === "tajo") {
    const x = mezcla(-30, 130, c);
    const n = 5;
    return <AbsoluteFill style={{ background: C.acento, clipPath: `polygon(${x + 15}% 0, ${x + 15 + n}% 0, ${x - 15 + n}% 100%, ${x - 15}% 100%)` }} />;
  }
  if (tipo === "placa" || tipo === "placa-sube") {
    const tras = cruza(Math.max(0, (k - 0.22) / 0.78));
    const [a, b] = [(1 - c) * 100, tras * 100];
    return <AbsoluteFill style={{ background: C.acento, clipPath: tipo === "placa" ? `inset(0 ${b}% 0 ${a}%)` : `inset(${a}% 0 ${b}% 0)` }} />;
  }
  if (tipo === "cortina" || tipo === "telon") {
    const q = (1 - c) * 50;
    const raya: CSSProperties = { position: "absolute", background: C.acento, opacity: Math.min(1, (1 - k) * 5) };
    return tipo === "cortina"
      ? <>{[`${q}%`, `${100 - q}%`].map((l) => <div key={l} style={{ ...raya, left: l, top: 0, bottom: 0, width: 3 }} />)}</>
      : <>{[`${q}%`, `${100 - q}%`].map((t) => <div key={t} style={{ ...raya, top: t, left: 0, right: 0, height: 3 }} />)}</>;
  }
  return null;
};
/** El revés de la página que se pasa, y la sombra que deja en la de abajo. */
const Reves: FC<{ k: number }> = ({ k }) => {
  const g = -104 * Easing.inOut(Easing.cubic)(k);
  return (
    <AbsoluteFill style={{ transform: `perspective(${W * 2.4}px) rotateY(${g}deg)`, transformOrigin: "0 50%" }}>
      <AbsoluteFill style={{ background: `linear-gradient(to right, rgba(60,40,28,.05), rgba(60,40,28,${0.42 * Math.sin((Math.PI * -g) / 180)}))` }} />
      {g < -90 && <AbsoluteFill style={{ background: C.fondo }} />}
    </AbsoluteFill>
  );
};

/** En `familia`, el sol por una ventana: los vidrios de luz que cruzan la página muy despacio, con la sombra de una rama. Va
 *  sobre el papel y las fotos, y bajo lo escrito. */
const Sol: FC<{ f: number }> = ({ f }) => {
  const dx = mezcla(-0.1, 0.12, f / Math.max(1, D.duracion)) * W;
  const m = Math.sin(f / 34) * 2.2;
  const u = Math.max(W, H);
  return (
    <AbsoluteFill style={{ mixBlendMode: "soft-light", opacity: 0.85 }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs><filter id="suave" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16" /></filter></defs>
        <rect width={W} height={H} fill="#5c4639" opacity=".42" />
        <g filter="url(#suave)" transform={`translate(${dx} 0) skewX(-19)`}>
          {[0, 1].flatMap((a) => [0, 1, 2].map((b) => <rect key={`${a}${b}`} x={W * (0.24 + a * 0.5)} y={H * (0.02 + b * 0.32)} width={W * 0.46} height={H * 0.295} fill="#fff1cf" />))}
          <g transform={`translate(${W * 0.98} ${-u * 0.03}) rotate(${128 + m})`} fill="#4a382e" opacity=".8">
            <rect width={u * 0.46} height={u * 0.004} />
            {Array.from({ length: 12 }, (_, k) => <ellipse key={k} cx={u * (0.06 + k * 0.034)} cy={(k % 2 ? 1 : -1) * u * 0.026} rx={u * 0.034} ry={u * 0.0105} transform={`rotate(${(k % 2 ? 1 : -1) * 38} ${u * (0.04 + k * 0.034)} 0)`} />)}
          </g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** Lo que acompaña todo el video y no salta entre escenas: la ruta, el filete, la mira o el marcador. */
const Hilo: FC<{ f: number }> = ({ f }) => {
  const p = f / Math.max(1, D.duracion - 1);
  const ruta = useMemo(() => {
    const [x0, x1, y] = VERTICAL ? [90, 990, 128] : [96, 1824, 62];
    const n = 60;
    const punto = (k: number) => [mezcla(x0, x1, k), y + Math.sin(k * 9 + D.semilla) * 15 + Math.sin(k * 21) * 5] as const;
    return { punto, d: (hasta: number) => Array.from({ length: n + 1 }, (_, i) => punto((i / n) * hasta)).map(([x, z], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${z.toFixed(1)}`).join("") };
  }, []);
  if (TEMA === "viaje") {
    const [x, y] = ruta.punto(p);
    return (
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <g style={{ filter: "drop-shadow(0 1px 3px rgba(0,0,0,.45))" }}>
          <path d={ruta.d(1)} fill="none" stroke="#fffaf0" strokeOpacity=".75" strokeWidth="4" strokeDasharray="3 15" strokeLinecap="round" />
          <path d={ruta.d(Math.max(0.001, p))} fill="none" stroke={C.acento} strokeWidth="6" strokeLinecap="round" />
          <circle cx={x} cy={y} r="15" fill="#fffaf0" />
          <circle cx={x} cy={y} r="8" fill={C.acento} />
        </g>
      </svg>
    );
  }
  if (TEMA === "evento") return <div style={{ position: "absolute", inset: VERTICAL ? 26 : 24, border: `1.5px solid ${conAlfa(C.acento, 0.5)}` }} />;
  if (TEMA === "producto") {
    const m = VERTICAL ? 40 : 36;
    return (
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, filter: "drop-shadow(0 0 2px rgba(0,0,0,.5))" }}>
        {[[m, m], [W - m, m], [m, H - m], [W - m, H - m]].map(([x, y]) => <path key={`${x}${y}`} d={`M${x - 14} ${y}h28M${x} ${y - 14}v28`} stroke="#fff" strokeWidth="2" opacity=".7" />)}
      </svg>
    );
  }
  if (TEMA !== "deporte") return null;
  const [x, y, alto, hueco] = VERTICAL ? [80, 116, 10, 8] : [96, 50, 10, 10];
  return (
    <div style={{ position: "absolute", left: x, right: x, top: y, height: alto, display: "flex", gap: hueco, transform: "skewX(-24deg)" }}>
      {ESCENAS.map((e) => (
        <div key={e.id} style={{ flex: e.hasta - e.desde, background: "rgba(255,255,255,.32)" }}>
          <div style={{ height: "100%", background: C.acento, width: `${Math.min(1, Math.max(0, (f - e.desde) / (e.hasta - e.desde))) * 100}%` }} />
        </div>
      ))}
    </div>
  );
};

/** Los subtítulos de la voz, con la letra del rótulo de su tema: cada palabra se enciende cuando se dice. */
const Dicho: FC<{ lineas: LineaPropia[]; f: number }> = ({ lineas, f }) => {
  const t = f / FPS;
  const s = D.subtitulos;
  if (!s) return null;
  return lineas.filter((l) => t >= l.inicio && t < l.fin).map((l) => (
    <div key={l.id} style={{ position: "absolute", left: VERTICAL ? 80 : 260, right: VERTICAL ? 160 : 260, bottom: s.margen, textAlign: "center", ...letraDe({ ...D.letras.rotulo, alto: 1.42 }, l.letra ?? s.letra), ...(l.ancho ? { whiteSpace: "nowrap", overflow: "hidden" } : { textWrap: "balance" }) }}>
      {/* Sobre una banda oscura: se lee encima de cualquier foto. */}
      <span style={{ background: "rgba(12,14,18,.66)", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone", borderRadius: 10, padding: ".12em .42em .16em" }}>
        {l.palabras.map((p, i) => <span key={i} style={{ color: t >= p.s ? "#ffffff" : "rgba(255,255,255,.66)" }}>{i > 0 && " "}{p.t}</span>)}
      </span>
    </div>
  ));
};

const Entrada: FC<{ tipo: "destello" | "fundido"; k: number }> = ({ tipo, k }) => (
  <AbsoluteFill style={{ backgroundColor: tipo === "destello" ? "#ffffff" : "#000000", opacity: tipo === "destello" ? interpolate(k, [0, 0.2, 1], [0, 0.85, 0]) : interpolate(k, [0, 1], [1, 0]) }} />
);

const enVivo = async (ed: Edicion) =>
  getRemotionEnvironment().isRendering
    ? ed
    : sinPerdidos(ed, async (src) => {
        const r = await fetch(staticFile(src));
        void r.body?.cancel();
        return r.ok;
      });

const gananciaMusica = (f: number) => {
  const g = S?.musica?.ganancia;
  return g?.length ? g[Math.min(g.length - 1, Math.max(0, Math.floor((f / FPS) * 20)))] : 1;
};

export const Tema: FC = () => {
  const f = useCurrentFrame();
  const [espera] = useState(() => delayRender("Las fuentes del video y la edición a mano"));
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  useEffect(() => {
    const url = staticFile("edicion.json");
    const fuentes = Promise.all([D.letras.titulo, D.letras.rotulo].map((l) => document.fonts.load(`700 90px "${l.familia}"`, "Añ¿¡8"))).catch(() => {});
    void Promise.all([leerEdicion(url).then(enVivo), fuentes]).then(([ed]) => setEdicion(ed));
    if (!getRemotionEnvironment().isRendering) return vigilarEdicion(url, (ed) => void enVivo(ed).then(setEdicion));
  }, []);
  useLayoutEffect(() => {
    if (edicion) continueRender(espera);
  }, [edicion, espera]);
  const { cambios, lineas, suyos } = useMemo(() => {
    const capas = D.capas ?? [];
    const { videos } = conMaterial({ fps: FPS, clips: [], videos: D.material ?? [], huecos: D.huecos }, edicion);
    return {
      suyos: Object.fromEntries(videos.filter((v) => v.encuadre).map((v) => [v.id, v])),
      cambios: cambiosDeCapas(capas, edicion ?? {}, D.duracion),
      lineas: lineasConCapas(D.subtitulos?.lineas ?? [], capas, edicion ?? {}, D.duracion, FPS),
    };
  }, [edicion]);
  const entrada = entradaEn(f, EN_PANTALLA, edicion ?? {});
  // El paso que se está dando, si hay uno: el de la escena `j`, que empieza a entrar antes de su corte.
  const j = ESCENAS.findIndex((e, i) => i > 0 && e.entra.n > 0 && f >= e.desde - PRE(e) && f < e.desde - PRE(e) + e.entra.n);
  const paso = j > 0 ? ESCENAS[j].entra : null;
  const k = paso ? (f - (ESCENAS[j].desde - PRE(ESCENAS[j])) + 0.5) / paso.n : 0;
  const veloz = Math.sin(Math.PI * k) ** 1.6;
  return (
    <Cambios.Provider value={cambios}>
      <Suyos.Provider value={suyos}>
        <AbsoluteFill style={{ background: C.fondo, overflow: "hidden" }}>
          <style>{css}</style>
          <svg width="0" height="0" style={{ position: "absolute" }}>
            <filter id="barrido-x" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation={`${(veloz * W * 0.055).toFixed(1)} 0`} edgeMode="duplicate" /></filter>
            <filter id="barrido-y" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation={`0 ${(veloz * H * 0.045).toFixed(1)}`} edgeMode="duplicate" /></filter>
            <filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1" /></feComponentTransfer></filter>
          </svg>
          {/* «Desenfoque» deja el alfa de las escenas otra vez a 1: en los bordes baja al mezclarse con lo que hay fuera y saldría
              una línea. No es una capa con `backdrop-filter`: con el cuadro reducido, como en la previa del Editor, Chromium
              refleja la imagen. */}
          <AbsoluteFill style={{ background: C.fondo, filter: entrada?.tipo === "desenfoque" ? `blur(${(1 - entrada.k) * 24}px) url(#opaco)` : undefined }}>
            {ESCENAS.map((e, i) => {
              const pre = i === 0 ? 0 : PRE(e);
              const sigue = ESCENAS[i + 1];
              const fin = sigue ? sigue.desde + (sigue.entra.n - PRE(sigue)) : D.duracion;
              const dentro = j === i;
              const seVa = j === i + 1 && paso;
              return (
                <Sequence key={e.id} name={e.nombre} from={e.desde - pre} durationInFrames={Math.max(1, fin - e.desde + pre)} style={{ zIndex: seVa && paso.tipo === "pagina" ? 2 : 1 }}>
                  <AbsoluteFill style={dentro && paso ? pasoDe(paso.tipo, k, true) : seVa ? pasoDe(paso.tipo, k, false) : undefined}>
                    <Cuadro e={e} i={i} f={f} pre={pre} />
                    {dentro && paso?.tipo === "pagina" && <AbsoluteFill style={{ background: "linear-gradient(to right, rgba(40,26,18,.55), rgba(40,26,18,.12))", opacity: 1 - sale(k) }} />}
                  </AbsoluteFill>
                  {seVa && paso.tipo === "pagina" && <Reves k={k} />}
                </Sequence>
              );
            })}
            {paso && <AbsoluteFill style={{ zIndex: 3 }}><Filo tipo={paso.tipo} k={k} /></AbsoluteFill>}
          </AbsoluteFill>
          <AbsoluteFill style={{ zIndex: 4 }}>
            <Hilo f={f} />
            {(TEMA === "viaje" || TEMA === "evento") && <AbsoluteFill style={{ backgroundImage: RUIDO("0.9", 0.5), backgroundPosition: `${(f * 137) % 420}px ${(f * 71) % 420}px`, opacity: 0.09 }} />}
            {ESCENAS.map((e) => {
              const suyos = Object.entries(cambios).filter(([id, c]) => id.startsWith(`${e.id}-`) && (c.f0 < e.desde || c.f1 > e.hasta) && f >= c.f0 && f < c.f1);
              return suyos.length ? <Encima key={e.id} e={e} f={f} ids={new Set(suyos.map(([id]) => id))} /> : null;
            })}
            <Dicho lineas={lineas} f={f} />
          </AbsoluteFill>
          {entrada && entrada.tipo !== "desenfoque" && <AbsoluteFill style={{ zIndex: 5 }}><Entrada tipo={entrada.tipo} k={entrada.k} /></AbsoluteFill>}
          {S?.musica && <Audio src={staticFile(S.musica.src)} volume={(x) => (S.musica as NonNullable<Sonido["musica"]>).volumen * gananciaMusica(x)} />}
          {S?.voz && <Sequence from={S.voz.desde} durationInFrames={S.voz.hasta - S.voz.desde}><Audio src={staticFile(S.voz.src)} volume={S.voz.volumen} /></Sequence>}
          {S?.sfx?.map((s, i) => (
            <Sequence key={`sfx-${i}`} from={s.desde} durationInFrames={Math.max(1, s.hasta - s.desde)}><Audio src={staticFile(s.src)} volume={s.volumen} /></Sequence>
          ))}
        </AbsoluteFill>
      </Suyos.Provider>
    </Cambios.Provider>
  );
};

/** Los textos que el Editor sacó del tramo de su escena, en su sitio de siempre y sobre lo que haya. */
const Encima: FC<{ e: Escena; f: number; ids: Set<string> }> = ({ e, f, ids }) => (
  <>
    <Letrero e={e} f={f} desde={e.desde} solo={(id) => ids.has(id)} />
    {e.piezas.filter((p) => p.pie && ids.has(`${e.id}-pie-${p.turno + 1}`)).map((p) => (
      <div key={p.material} style={{ position: "absolute", left: p.caja[0], top: p.caja[1], width: p.caja[2], height: p.caja[3], rotate: `${p.giro}deg` }}><Pie e={e} p={p} f={f - e.desde} /></div>
    ))}
  </>
);
