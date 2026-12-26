/** Carga el objeto del video: su receta y las mallas que dejó hechas `scripts/mallar.mjs`, una sola vez por pestaña. */
import type { Malla, V3 } from "./formas.ts";
import type { Objeto } from "./mecanismo.ts";

export type Partida = { atras?: Malla & { cerco?: V3[] }; frente?: Malla };
export type MallaPieza = Malla & { cerco?: V3[]; cortes: Record<string, Partida> };
export type Cargado = { objeto: Objeto; mallas: Record<string, MallaPieza> };

type Ficha = { min: V3; max: V3; cerco?: V3[]; capa?: number; cortes?: Record<string, { atras?: Ficha; frente?: Ficha }> } & Partial<Record<"pos" | "nor" | "pos2" | "nor2" | "idx", [number, number]>>;

export function leerMallas(indice: Record<string, Ficha>, bin: ArrayBuffer, desde = 0): Record<string, MallaPieza> {
  const f = (x?: [number, number]) => (x ? new Float32Array(bin, desde + x[0], x[1]) : undefined);
  const una = (q?: Ficha): Malla | undefined =>
    q && { pos: f(q.pos)!, nor: f(q.nor)!, pos2: f(q.pos2), nor2: f(q.nor2), idx: new Uint32Array(bin, desde + q.idx![0], q.idx![1]), min: q.min, max: q.max, capa: q.capa };
  return Object.fromEntries(
    Object.entries(indice).map(([id, q]) => [id, { ...una(q)!, cerco: q.cerco, cortes: Object.fromEntries(Object.entries(q.cortes ?? {}).map(([c, r]) => [c, { atras: una(r.atras), frente: una(r.frente) }])) }]),
  );
}

let cargado: Promise<Cargado> | null = null;
/** `sirve` da la dirección de un archivo de `public/` (`staticFile`). */
export const cargarObjeto = (sirve: (archivo: string) => string): Promise<Cargado> =>
  (cargado ??= Promise.all([
    fetch(sirve("objeto.json")).then((r) => r.json() as Promise<Objeto>),
    fetch(sirve("mallas.json")).then((r) => r.json()),
    fetch(sirve("mallas.bin")).then((r) => r.arrayBuffer()),
  ]).then(([objeto, indice, bin]) => ({ objeto, mallas: leerMallas(indice, bin) })));
