/**
 * El aspecto cómic de una historia real. No se edita a mano: `components/comic.py` escribe `src/edicion.json`. Debajo, un
 * lienzo de three.js con los dibujos (`comic-planos.ts` dice qué hace cada uno en cada cuadro); encima, las letras y los
 * subtítulos, que son capas del Editor. Todo es una función del cuadro: el video sale igual en cada render.
 *
 * Lo que una letra hace va en sus atributos: `data-llega` (cómo entra), `data-sale` (cómo se va), `data-tiembla`, `data-cuenta`
 * (un número o un tiempo que avanza), `data-vuelta` (la aguja de un reloj), `data-traza` (una línea que se dibuja) y
 * `data-sigue` (el punto de una lámina del que cuelga). Las capas `material` no se montan: son la fila con que el Editor
 * cambia un dibujo por el del usuario (`comic-suyos.ts`).
 */
import { type FC, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, continueRender, delayRender, getRemotionEnvironment, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { type ComicDoc, direccion } from "./comic-planos";
import { mide, Motor } from "./comic-motor";
import { conSuyos, type Suyo, suyosDe } from "./comic-suyos";
import { entra, golpe, lim, mezcla, rebota, sale, suave } from "./comic-tiempos";
import json from "./edicion.json";
import { conCapas, type Edicion, entradaEn, leerEdicion } from "./edicion";
import { sinPerdidos } from "./material";

type Clip = { id: string; f0: number; f1: number; z: number; cls: string; style: string; html: string; pieza: string; editable?: boolean };
type Pista = { src: string; desde: number; hasta: number; volumen: number; ganancia?: number[] };
type Datos = {
  titulo: string; fps: number; ancho: number; alto: number; duracion: number; css: string; clips: Clip[]; escenas: { nombre: string; f0: number; f1: number }[];
  audio: string | null; huecos?: unknown; sonido?: { musica?: Pista; voz?: Pista; sfx?: Pista[] }; comic: ComicDoc & { portada?: { f: number; html: string } };
};
export const datos = json as unknown as Datos;
if (datos.comic) mide(datos.ancho, datos.alto);
const ruta = (s: string) => { const [archivo, version] = s.split("?"); return staticFile(archivo) + (version ? `?${version}` : ""); };
const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/historia/fonts/${f}`)}")`);

if (typeof window !== "undefined" && datos.comic)
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = datos.escenas.map((e) => ({ escena: e.nombre, nombre: e.nombre, desde: Math.round((e.f0 / datos.fps) * 1000) / 1000, hasta: Math.round((e.f1 / datos.fps) * 1000) / 1000 }));

const cargarFuentes = () => Promise.all([...document.fonts].filter((f) => f.family.includes("Comic")).map((f) => f.load())).catch(() => []);

/** La edición a mano. En vivo, sin los archivos que ya no están: se ve el dibujo del estilo y el Editor avisa. */
const laEdicion = async () => {
  const ed = await leerEdicion(staticFile("edicion.json"));
  return getRemotionEnvironment().isRendering ? ed : sinPerdidos(ed, (src) => fetch(staticFile(src), { method: "HEAD" }).then((r) => r.ok));
};

/** La página dibujada en un lienzo. En vivo va a la mitad: se ve igual en la previa y no calienta la máquina. */
const Pagina: FC<{ f: number; dir: ReturnType<typeof direccion>; suyos: Map<string, Suyo> }> = ({ f, dir, suyos }) => {
  const lienzo = useRef<HTMLCanvasElement>(null), motor = useRef<Motor | null>(null);
  const k = getRemotionEnvironment().isRendering ? 1 : 0.5;
  useLayoutEffect(() => {
    const espera = delayRender("Los dibujos del cuadro", { timeoutInMilliseconds: 110000 });
    let vale = true;
    motor.current ??= new Motor(lienzo.current!, k, suyos);
    const p = conSuyos(dir.pagina(f), suyos);
    motor.current.trae(p.vinetas.flatMap((v) => v.escena.capas.map((c) => c.tex)).filter((t) => !t.startsWith("s:"))).then(
      () => { if (vale) motor.current!.dibuja(p); continueRender(espera); },
      (e: unknown) => { continueRender(espera); throw e; },
    );
    return () => { vale = false; };
  }, [f, dir, k, suyos]);
  return <canvas ref={lienzo} style={{ position: "absolute", inset: 0, width: datos.ancho, height: datos.alto }} />;
};

const dos = (n: number) => String(n).padStart(2, "0");
const numeros = (v: string | undefined) => (v ?? "").split(" ").map(Number);

/** Pone una letra como le toca en el cuadro `f`. `d` son los que lleva puesta y `q`, los que le quedan. */
function anima(el: HTMLElement, f: number, d: number, q: number, dir: ReturnType<typeof direccion>) {
  for (const x of el.querySelectorAll<HTMLElement>("[data-llega]")) {
    const [como, retraso, dura, gira] = (x.dataset.llega ?? "").split(" "), r = d - Number(retraso), n = Number(dura) || 8, g = Number(gira) || 0;
    let [tx, ty, e, op] = [0, 0, 1, r < 0 ? 0 : 1];
    if (como === "rebota") e = rebota((r + 3) / n) * (1 + 0.0025 * Math.max(0, r));
    else if (como === "lado") tx = -700 * (1 - sale((r + 1) / n));
    else if (como === "cae") { ty = -420 * (1 - rebota((r + 2) / n)); }
    else if (como === "sube") ty = -1.6 * Math.max(0, r);
    if (como === "sube") e = rebota((r + 2) / n);
    const tiembla = Number(x.dataset.tiembla) || 0;
    tx += Math.sin(f * 2.9) * 5 * tiembla; ty += Math.cos(f * 3.7) * 5 * tiembla;
    if (x.dataset.late) for (const l of numeros(x.dataset.late)) e *= 1 + 0.16 * golpe(d, l, 12);
    const fuera = x.dataset.sale;
    if (fuera && q < 9) { const s = entra((9 - q) / 9, 2); if (fuera === "sube") ty -= 1500 * s; else if (fuera === "lado") tx -= 1300 * s; else e *= 1 - s; }
    x.style.opacity = String(op);
    x.style.transform = `translate(${tx}px,${ty}px) rotate(${g}deg) scale(${Math.max(0.001, e)})`;
  }
  for (const x of el.querySelectorAll<HTMLElement>("[data-cuenta]")) {
    const [a, b, f0, f1, forma] = (x.dataset.cuenta ?? "").split(" "), v = mezcla(Number(a), Number(b), sale(lim((d - Number(f0)) / Math.max(1, Number(f1) - Number(f0))), 1.6)), n = Math.round(v);
    x.textContent = forma === "reloj" ? `${dos(Math.floor(n / 60))}:${dos(n % 60)}` : forma === "decimal" ? v.toFixed(1) : n.toLocaleString("es-MX", { useGrouping: n >= 10000 || forma === "miles" });
  }
  for (const x of el.querySelectorAll<SVGElement>("[data-vuelta]")) {
    const [u, f0, f1, r] = numeros(x.dataset.vuelta), v = u * suave((d - f0) / Math.max(1, f1 - f0)), a = v * 6.2832 - 1.5708, [X, Y] = [Math.cos(a), Math.sin(a)];
    x.querySelector(".cmc-arco")?.setAttribute("d", v >= 0.999 ? `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0z` : `M0 0L0 ${-r}A${r} ${r} 0 ${v > 0.5 ? 1 : 0} 1 ${X * r} ${Y * r}z`);
    x.querySelector(".cmc-aguja")?.setAttribute("d", `M0 0L${X * r * 0.85} ${Y * r * 0.85}`);
  }
  for (const x of el.querySelectorAll<SVGElement>("[data-traza]")) {
    const [desde, hasta, f0, f1] = numeros(x.dataset.traza), u = suave((d - f0) / Math.max(1, f1 - f0));
    x.style.strokeDasharray = `${lim((u - desde) / (hasta - desde))} 2`;
    x.style.opacity = u > desde ? "1" : "0";
  }
  for (const x of el.querySelectorAll<HTMLElement>("[data-cambia]")) for (const [n, h] of [...x.children].entries()) (h as HTMLElement).style.display = n === Math.floor(d / 3) % x.children.length ? "" : "none";
  for (const x of el.querySelectorAll<HTMLElement>("[data-sigue]")) {
    const [capa, px, py] = (x.dataset.sigue ?? "").split(" "), p = dir.punto(f, capa, [Number(px), Number(py)]);
    if (p) x.style.transform = `translate(${p[0]}px,${p[1]}px)`;
  }
  const ws = [...el.querySelectorAll<HTMLElement>(".w")];
  if (!ws.length) return;
  // Las palabras: las copias que deja el Editor (`data-de`) se reparten el tramo de la suya.
  const entran = ws.map((w, i) => { const [a, b] = numeros(w.dataset.t), de = w.dataset.de; if (!de) return a; const suyas = ws.filter((z) => z.dataset.de === de), j = suyas.indexOf(w) + 1; return a + ((b - a) * j) / (suyas.length + 1) || a + i * 0; });
  const siempre = el.querySelector("[data-siempre]") !== null, crece = el.querySelector("[data-frase]") !== null;
  for (const [i, w] of ws.entries()) {
    const a = entran[i], on = d >= a - 1, ya = on && (i === ws.length - 1 || d < entran[i + 1] - 1);
    w.classList.toggle("dicha", on); w.classList.toggle("on", ya);
    if (crece) { const e = siempre ? 1 : sale((d - a + 3) / 5); w.style.opacity = e > 0 ? "1" : "0"; w.style.transform = `scale(${Math.max(0.001, e * (1 + 0.05 * (siempre && !on ? 0 : golpe(d, a - 1, 8))))})`; }
    else w.style.transform = on ? `translateY(${-13 * golpe(d, a - 1, 7)}px)` : "";
  }
  const caja = el.querySelector<HTMLElement>("[data-cartela]");
  if (caja) caja.style.transform = `scale(${0.9 + 0.1 * rebota((d + 2) / 7)}) rotate(${-0.8 + 0.8 * lim(d / 60)}deg)`;
}

const estilo = (t: string, z: number) => Object.fromEntries([["zIndex", z], ...t.split(";").map((d) => d.split(":")).filter((d) => d.length > 1).map(([k, ...v]) => [k.trim().replace(/-([a-z])/g, (_, l: string) => l.toUpperCase()), v.join(":").trim()])]);

/** Las pistas del monitor en vivo; el video final lleva la mezcla de `hacer.py`. */
const Pistas: FC = () => {
  const S = datos.sonido;
  if (!S) return datos.audio ? <Audio src={ruta(datos.audio)} /> : null;
  const g = S.musica?.ganancia;
  const pista = (p: Pista, nombre: string, n: number | ((f: number) => number), loop = false) => (
    <Sequence key={`${nombre}${p.desde}${p.src}`} from={p.desde} durationInFrames={Math.max(1, p.hasta - p.desde)} name={nombre} showInTimeline={false}>
      <Audio src={ruta(p.src)} name={nombre} volume={n} loop={loop} loopVolumeCurveBehavior="extend" />
    </Sequence>
  );
  return (<>
    {S.voz && pista(S.voz, "Voz", S.voz.volumen)}
    {S.musica && pista(S.musica, "Música", (f) => S.musica!.volumen * (g?.length ? g[Math.min(g.length - 1, Math.max(0, Math.floor((f / datos.fps) * 20)))] : 1), true)}
    {S.sfx?.map((s) => pista(s, "Efecto", s.volumen))}
  </>);
};

export const Comic: FC = () => {
  const f = useCurrentFrame();
  const raiz = useRef<HTMLDivElement>(null);
  const dir = useMemo(() => direccion(datos.comic), []);
  const [listo] = useState(() => delayRender("La letra y la edición a mano"));
  const [vista, setVista] = useState<{ edicion: Edicion; clips: Clip[]; suyos: Map<string, Suyo> } | null>(null);
  useLayoutEffect(() => { void Promise.all([laEdicion(), cargarFuentes()]).then(([ed]) => setVista({ edicion: ed, suyos: suyosDe(datos.huecos, ed), clips: conCapas(datos.clips.filter((c) => c.pieza !== "material"), ed, datos.duracion).clips })); }, []);
  useLayoutEffect(() => { if (vista) continueRender(listo); }, [vista, listo]);
  const clips = vista?.clips.filter((c) => f >= c.f0 && f < c.f1) ?? [];
  useLayoutEffect(() => { for (const el of raiz.current?.querySelectorAll<HTMLElement>(":scope > [data-f0]") ?? []) { const [a, b] = [Number(el.dataset.f0), Number(el.dataset.f1)]; anima(el, f, f - a, b >= datos.duracion ? Infinity : b - f, dir); } });
  const e = vista ? entradaEn(f, datos.escenas, vista.edicion) : null;
  return (
    <AbsoluteFill className="cmc" style={{ background: "#17121f" }}>
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: "isolate", filter: e?.tipo === "desenfoque" ? `blur(${(1 - e.k) * 14}px)` : undefined }}>
        {vista && <Pagina f={f} dir={dir} suyos={vista.suyos} />}
        <div ref={raiz} style={{ position: "absolute", inset: 0 }}>
          {/* Una capa nueva por cuadro par o impar: Chrome a veces deja pegada la tinta del cuadro de antes. */}
          {clips.map((c) => <div key={c.id} id={c.id} className={c.cls} style={{ ...estilo(c.style, c.z), willChange: "transform", opacity: f % 2 ? 1 : 0.9999 }} data-f0={c.f0} data-f1={c.f1} dangerouslySetInnerHTML={{ __html: c.html }} />)}
        </div>
      </AbsoluteFill>
      {e && e.tipo !== "desenfoque" && <AbsoluteFill style={{ background: e.tipo === "destello" ? "#fff" : "#000", opacity: e.tipo === "destello" ? 0.85 * (1 - e.k) : 1 - e.k }} />}
      <Pistas />
      {datos.escenas.map((x, i) => <Sequence key={i} from={x.f0} durationInFrames={Math.max(1, x.f1 - x.f0)} name={x.nombre} layout="none">{null}</Sequence>)}
    </AbsoluteFill>
  );
};

/** La portada de respaldo: un cuadro de la historia, sin sus letras, con el título enorme. */
export const PortadaComic: FC = () => {
  const { width, height } = useVideoConfig();
  const dir = useMemo(() => direccion(datos.comic), []);
  const [listo] = useState(() => delayRender("La letra de la portada"));
  const [suyos, setSuyos] = useState<Map<string, Suyo> | null>(null);
  useLayoutEffect(() => { void Promise.all([laEdicion(), cargarFuentes()]).then(([ed]) => setSuyos(suyosDe(datos.huecos, ed))); }, []);
  useLayoutEffect(() => { if (suyos) continueRender(listo); }, [suyos, listo]);
  const k = width / datos.ancho;
  return (
    <AbsoluteFill className="cmc" style={{ background: "#17121f" }}>
      <style>{css}</style>
      <div style={{ position: "absolute", width: datos.ancho, height: datos.alto, transformOrigin: "0 0", transform: `scale(${k})` }}>
        {suyos && <Pagina f={datos.comic.portada?.f ?? 0} dir={dir} suyos={suyos} />}
        <div dangerouslySetInnerHTML={{ __html: datos.comic.portada?.html ?? "" }} />
      </div>
      <div style={{ height }} />
    </AbsoluteFill>
  );
};
