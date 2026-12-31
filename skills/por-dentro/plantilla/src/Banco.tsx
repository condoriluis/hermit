/**
 * El banco de pruebas: el objeto solo, sin guion ni voz, para mirar su modelo antes de contar nada. `scripts/cuadro.py`
 * saca de aquí un cuadro: una de las vistas de `banco` del objeto, en el segundo que se le pida de su `vida`.
 */
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { encuadra } from "./camara.ts";
import type { Aspecto } from "./escenarios.ts";
import { Estudio } from "./estudio.ts";
import type { V3 } from "./formas.ts";
import { apartada, esquinas, postura, todas, vale } from "./mecanismo.ts";
import { cargarObjeto, type Cargado } from "./objeto.ts";
import { mesaDe, queda } from "./plan.ts";

/** Una vista de `banco`. `fuera` son las piezas que no se ven, como en momentos.json; `quita`, su nombre en los objetos de antes. */
type Vista = { az?: number; el?: number; fov?: number; vars?: Record<string, number>; planos?: { n: V3; d: number }[]; tajo?: string; sale?: number; abre?: number; fuera?: string[]; quita?: string[]; mira?: string[]; fantasma?: string[]; caminos?: string[] };
export type Props = { estado: string; aspecto: Aspecto; escenario: string };

export const Banco: React.FC<Props> = ({ estado, aspecto, escenario }) => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const lienzo = useRef<HTMLCanvasElement>(null);
  const estudio = useRef<Estudio | null>(null);
  const [c, pon] = useState<Cargado | null>(null);
  const [espera] = useState(() => delayRender("El objeto", { timeoutInMilliseconds: 110000 }));
  useEffect(() => void cargarObjeto(staticFile).then(pon), []);
  useEffect(() => {
    if (!c || !lienzo.current) return;
    estudio.current ??= new Estudio(lienzo.current, c.objeto, c.mallas, width, height, aspecto, escenario);
    const banco = (c.objeto.banco ?? {}) as Record<string, Vista> & { vida?: Record<string, [number, number][]> };
    const vista = banco[estado] ?? {};
    const sueltas: Record<string, number> = { ...vista.vars };
    for (const [k, tabla] of Object.entries(banco.vida ?? {})) if (!(k in sueltas)) sueltas[k] = vale({ con: "t", tabla }, { t: f / fps });
    const vars = todas(c.objeto, sueltas);
    const alto = height > width;
    const abre = vista.abre ?? 0;
    const posturas = postura(c.objeto, vars);
    const fuera = [...(vista.fuera ?? []), ...(vista.quita ?? [])];
    const ids = Object.keys(posturas).filter((id) => !fuera.includes(id));
    const ps = esquinas(c.objeto, c.mallas, posturas, abre, !alto, vista.mira ?? ids);
    const camara = encuadra(ps, { az: vista.az ?? 28, el: vista.el ?? 14, fov: vista.fov ?? 24 }, alto ? { x: 0.06, y: 0.13, w: 0.88, h: 0.6 } : { x: 0.1, y: 0.07, w: 0.8, h: 0.8 }, width / height);
    const sale = vista.sale ?? 1;
    const lleva = (vista.tajo && c.objeto.cortes?.[vista.tajo].lleva) || [];
    const uno = (xs?: string[]) => Object.fromEntries((xs ?? []).map((id) => [id, 1]));
    estudio.current.dibuja({
      camara,
      vars,
      posturas,
      aparta: Object.fromEntries(Object.keys(c.objeto.piezas).map((id) => [id, apartada(c.objeto.piezas[id], abre, !alto)])),
      corte: vista.planos ?? [],
      tajo: vista.tajo ? { id: vista.tajo, sale, quietas: vista.fantasma ?? [], enSitio: !!vista.fantasma?.length } : undefined,
      ve: Object.fromEntries([...lleva.map((id) => [id, queda(sale)]), ...fuera.map((id) => [id, 0])]),
      fantasma: uno(vista.fantasma),
      caminos: uno(vista.caminos),
      mesa: mesaDe(esquinas(c.objeto, c.mallas, posturas, abre, !alto), abre ? 0.25 : 0),
    });
    continueRender(espera);
  }, [c, f, estado, aspecto, escenario, width, height, fps, espera]);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <canvas ref={lienzo} width={width} height={height} />
    </AbsoluteFill>
  );
};
