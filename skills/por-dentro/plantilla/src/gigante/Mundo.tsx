/** El mundo de un video del aspecto `gigante` en el cuadro `f`, y el de su portada. Lo carga `Dentro.tsx` solo si el video lo lleva. */
import type { FC } from "react";
import { Lienzo } from "./Lienzo.tsx";
import { planoEn, reloj, type Doc, type Plano } from "./plan.ts";

type Props = { doc: Doc; ancho: number; alto: number };
export const Mundo: FC<Props & { f: number; fps: number; duracion: number }> = ({ doc, ancho, alto, f, fps, duracion }) => {
  const p = planoEn(doc.planos, f);
  return <Lienzo cual={doc.cual} color={doc.color} decimal={doc.decimal} plano={p} t={(f - p.f0) / fps} T={reloj(f, fps, duracion)} ancho={ancho} alto={alto} />;
};
/** La vista de la portada. El título va en las mismas placas que los letreros. */
export const Cubierta: FC<Props> = ({ doc, ancho, alto }) => {
  const { vista, t, valor } = doc.portada;
  const p: Plano = { f0: 0, f1: 1, forma: "", vista, letrero: true, valor };
  return <Lienzo cual={doc.cual} color={doc.color} decimal={doc.decimal} plano={p} t={t} T={t} ancho={ancho} alto={alto} escala={1} />;
};
