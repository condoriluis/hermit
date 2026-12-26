/** Carga el objeto del video: su receta, las cuentas de sólidos y las mallas de cada pieza, una sola vez por pestaña. */
import type { ManifoldToplevel } from "manifold-3d";
import { staticFile } from "remotion";
import { Taller, type Malla, type V3 } from "./formas";
import { apartada, postura, punto, type M4, type Objeto } from "./mecanismo";

let cuentas: Promise<ManifoldToplevel> | null = null;
/** Manifold se sirve aparte, sin pasar por el empaquetador: trae su WebAssembly al lado. */
const manifold = () =>
  (cuentas ??= import(/* webpackIgnore: true */ staticFile("assets/dentro/manifold.js")).then(async (m) => {
    const w = (await m.default()) as ManifoldToplevel;
    w.setup();
    return w;
  }));

export type Cargado = { objeto: Objeto; mallas: Record<string, Malla> };
const cargados = new Map<string, Promise<Cargado>>();
export const cargarObjeto = (archivo: string): Promise<Cargado> => {
  let p = cargados.get(archivo);
  if (!p) {
    p = Promise.all([manifold(), fetch(staticFile(archivo)).then((r) => r.json() as Promise<Objeto>)]).then(([w, objeto]) => {
      const organos = Object.fromEntries(Object.entries(objeto.piezas).flatMap(([id, q]) => (q.solido.forma === "organo" ? [[id, q.solido]] : [])));
      const t = new Taller(w, organos);
      return { objeto, mallas: Object.fromEntries(Object.entries(objeto.piezas).map(([id, q]) => [id, t.malla(q.solido)])) };
    });
    cargados.set(archivo, p);
  }
  return p;
};

/** Las esquinas de lo que se ve, ya en su sitio: lo que la cámara tiene que encuadrar. */
export function esquinas(c: Cargado, posturas: Record<string, M4>, abre: number, ids = Object.keys(posturas)): V3[] {
  const ps: V3[] = [];
  for (const id of ids) {
    const suya = id.split("#")[0];
    if (c.objeto.piezas[id]?.cadena) continue;
    const { min, max } = c.mallas[suya];
    const [dx, dy, dz] = apartada(c.objeto.piezas[suya], abre);
    for (let k = 0; k < 8; k++) {
      const q = punto(posturas[id], [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]]);
      ps.push([q[0] + dx, q[1] + dy, q[2] + dz]);
    }
  }
  return ps;
}
export { apartada, postura };
