// El personaje, abajo (en vertical, al centro; en horizontal, en el tercio de la derecha: `ZONA.personaje`): una foto
// recortada como sticker (lo único de collage del video). Habla como un muñeco:
// abre la boca en cada sílaba (la foto `abierta` de su pose, que solo cambia la boca; scripts/bocas.py) y
// rebota con la voz. Cambia de pose con un golpe en la palabra que la pide y, en las poses que sostienen algo (la
// moneda, el cartel, el celular), enseña encima lo que se está explicando (`objeto`, en el ancla de la pose). Cuando
// sostiene algo sube un poco, para que se vea sobre el texto de TikTok.
import React from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import datos from "../datos/personaje.json";
import { BOCA } from "../tiempo";
import { ZONA } from "../tema";
import { chueco } from "./ui";
import { sitioDelPersonaje } from "../director/personaje";

type Bocas = { cerrada: string; abierta?: string };
type Ancla = { x: number; y: number; ancho: number; alto: number; radio: number };
const POSES = datos.poses as Record<string, Bocas>;
const ANCLAS = datos.anclas as Record<string, Ancla>;

/** Lo que enseña en lo que sostiene: una imagen (`src`) o algo dibujado (`nodo`), del tamaño del ancla. */
export type Objeto = { src?: string; nodo?: React.ReactNode };
export type Tramo = { desde: number; pose: string; x?: number; objeto?: Objeto; sube?: number };

/**
 * ¿Boca abierta en cada cuadro? La sílaba que suena en este cuadro o el siguiente (la boca se adelanta un poco al
 * sonido). Abre con más voz de la que la cierra y cada estado dura al menos dos cuadros: sin eso, la boca abría o cerraba
 * un solo cuadro de 16 a 48 veces por video, y se veía como un parpadeo.
 */
const ABIERTA = (() => {
  const fuera: boolean[] = [];
  let abre = false;
  let desde = -2;
  for (let f = 0; f < BOCA.length; f++) {
    const nivel = ((BOCA[f] ?? 0) + (BOCA[f + 1] ?? 0)) / 2;
    if ((abre ? nivel < 0.2 : nivel > 0.35) && f - desde >= 2) {
      abre = !abre;
      desde = f;
    }
    fuera.push(abre);
  }
  return fuera;
})();
const abierta = (f: number) => ABIERTA[f] ?? false;

export const Personaje: React.FC<{ tramos: Tramo[]; entra: number; sale?: number }> = ({ tramos, entra, sale }) => {
  const f = useCurrentFrame();
  if (f < entra - 1 || (sale !== undefined && f > sale + 12)) return null;
  const actual = Math.max(0, tramos.findLastIndex((t) => t.desde <= f));
  const tramo = tramos[actual];
  const bocas = POSES[tramo.pose];
  if (!bocas) throw new Error(`No hay pose «${tramo.pose}»`);
  const lado = ZONA.personaje.alto;
  const { top, x, giro, escala, baja } = sitioDelPersonaje(tramos, f, entra, sale, chueco);
  const ancla = ANCLAS[tramo.pose];
  const foto = bocas.abierta && abierta(f) ? bocas.abierta : bocas.cerrada;

  return (
    <div
      data-perro
      style={{
        position: "absolute",
        left: x - lado / 2,
        top,
        width: lado,
        height: lado,
        transform: `translateY(${baja}px) rotate(${giro}deg) scale(${escala})`,
        transformOrigin: "50% 100%",
        filter: "drop-shadow(0 18px 24px rgba(0,0,0,0.5))",
      }}
    >
      <Img src={staticFile(foto)} style={{ width: lado, height: lado }} />
      {tramo.objeto && ancla ? (
        <div
          style={{
            position: "absolute",
            left: (ancla.x - ancla.ancho / 2) * lado,
            top: (ancla.y - ancla.alto / 2) * lado,
            width: ancla.ancho * lado,
            height: ancla.alto * lado,
            borderRadius: ancla.radio * lado,
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {tramo.objeto.src ? <Img src={staticFile(tramo.objeto.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : tramo.objeto.nodo}
        </div>
      ) : null}
    </div>
  );
};

/** El lado del lienzo del personaje, para dibujar lo que sostiene a su escala. */
export const anchoAncla = (pose: string) => (ANCLAS[pose]?.ancho ?? 0) * ZONA.personaje.alto;
