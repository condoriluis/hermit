/**
 * El banco de pruebas: el objeto solo, sin guion ni voz, para mirar su modelo antes de contar nada. `scripts/cuadro.py`
 * saca de aquí un cuadro: entero, abierto o en corte, en el segundo que se le pida de su `vida`.
 */
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { encuadra } from "./camara";
import { ASPECTOS, Estudio } from "./estudio";
import type { V3 } from "./formas";
import { vale } from "./mecanismo";
import { apartada, cargarObjeto, esquinas, postura, type Cargado } from "./objeto";

export type Estado = "entero" | "abierto" | "corte";
type Vista = { az?: number; el?: number; fov?: number; vars?: Record<string, number>; planos?: { n: V3; d: number }[]; abre?: number; quita?: string[] };
export type Props = { archivo: string; estado: Estado; aspecto: string };

export const Banco: React.FC<Props> = ({ archivo, estado, aspecto }) => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const lienzo = useRef<HTMLCanvasElement>(null);
  const estudio = useRef<Estudio | null>(null);
  const [c, pon] = useState<Cargado | null>(null);
  const [espera] = useState(() => delayRender("El objeto", { timeoutInMilliseconds: 110000 }));
  useEffect(() => void cargarObjeto(archivo).then(pon), [archivo]);
  useEffect(() => {
    if (!c || !lienzo.current) return;
    estudio.current ??= new Estudio(lienzo.current, c.objeto, c.mallas, width, height, ASPECTOS[aspecto]);
    const banco = (c.objeto.banco ?? {}) as Partial<Record<Estado, Vista>> & { vida?: Record<string, [number, number][]> };
    const vista = banco[estado] ?? {};
    const vars: Record<string, number> = { ...vista.vars };
    for (const [k, tabla] of Object.entries(banco.vida ?? {})) if (!(k in vars)) vars[k] = vale({ con: "t", tabla }, { t: f / fps });
    const abre = vista.abre ?? (estado === "abierto" ? 1 : 0);
    const posturas = postura(c.objeto, vars);
    const ids = Object.keys(posturas).filter((id) => !vista.quita?.includes(id));
    const ps = esquinas(c, posturas, abre, ids);
    const alto = height > width;
    const camara = encuadra(ps, { az: vista.az ?? 28, el: vista.el ?? 14, fov: vista.fov ?? 24 }, alto ? { x: 0.08, y: 0.12, w: 0.84, h: 0.72 } : { x: 0.14, y: 0.09, w: 0.72, h: 0.8 }, width / height);
    const piso = Math.min(...ps.map((p) => p[1]));
    estudio.current.dibuja({
      camara,
      posturas,
      aparta: Object.fromEntries(ids.filter((id) => !id.includes("#")).map((id) => [id, apartada(c.objeto.piezas[id], abre)])),
      corte: vista.planos ?? (estado === "corte" ? [{ n: [0, 0, 1], d: 0 }] : []),
      ve: Object.fromEntries((vista.quita ?? []).map((id) => [id, 0])),
      piso: piso - (abre ? 0.25 : 0),
    });
    continueRender(espera);
  }, [c, f, estado, aspecto, width, height, fps, espera]);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <canvas ref={lienzo} width={width} height={height} />
    </AbsoluteFill>
  );
};
