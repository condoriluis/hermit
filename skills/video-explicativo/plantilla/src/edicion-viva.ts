// La edición a mano, al alcance de lo que dibuja: el contexto de React con lo que hay en `public/edicion.json` y las capas
// del video (director/capas.ts) ya con sus cambios. Las cuentas están en edicion.ts, que no importa nada.
import { createContext, useContext } from "react";
import { CAPAS } from "./director/capas";
import { conCapas, textosDeCapa, type EdicionVideo, type TextoDeCapa } from "./edicion";
import { DURACION } from "./tiempo";

export const EdicionContexto = createContext<EdicionVideo>({});
export const useEdicion = () => useContext(EdicionContexto);

/** Una capa como quedó: sus cuadros y lo que dice cada uno de sus textos. */
export type CapaViva = { f0: number; f1: number; movida: boolean; textos: Record<string, TextoDeCapa> };

const hechas = new WeakMap<EdicionVideo, Map<string, CapaViva>>();
/** Las capas del video con lo que el Editor les cambió, por su id. Se calculan una vez por edición. */
export const useCapas = () => {
  const ed = useEdicion();
  let mapa = hechas.get(ed);
  if (!mapa) {
    const { clips, corridas, finales } = conCapas(CAPAS, ed, DURACION);
    mapa = new Map(clips.map((c) => [c.id, { f0: c.f0, f1: c.f1, movida: c.id in corridas || c.id in finales, textos: textosDeCapa(c.html) }]));
    hechas.set(ed, mapa);
  }
  return mapa;
};
