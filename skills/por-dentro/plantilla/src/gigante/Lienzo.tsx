/** El mundo del gigante en su lienzo: pinta el cuadro que toca. Dos navegadores que dibujan tramos distintos dan lo mismo. */
import { useEffect, useLayoutEffect, useRef, useState, type FC } from "react";
import { continueRender, delayRender, getRemotionEnvironment, staticFile } from "remotion";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { TTFLoader } from "three/examples/jsm/loaders/TTFLoader.js";
import type { Gigante } from "./base.ts";
import { claseDe, pon } from "./mundos.ts";
import type { Cual, Plano } from "./plan.ts";

/** Por software, el primer cuadro tarda: compila los materiales y hace los modelos. */
const PACIENCIA = 180_000;
type Props = { cual: Cual; color: string; decimal?: string; plano: Plano; /** Segundos de la vista. */ t: number; /** Segundos del video. */ T: number; ancho: number; alto: number; escala?: number };

export const Lienzo: FC<Props> = ({ cual, color, decimal = ",", plano, t, T, ancho, alto, escala }) => {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [mundo, setMundo] = useState<Gigante | null>(null);
  // La espera se pide ya montado: detrás de un Suspense, React puede empezar este componente, dejarlo y empezar otro, y la
  // espera del que dejó no la soltaba nadie.
  const espera = useRef<number | null>(null);
  useLayoutEffect(() => {
    const h = delayRender("La escena en 3D", { timeoutInMilliseconds: PACIENCIA });
    espera.current = h;
    return () => continueRender(h);
  }, []);
  // En el monitor en vivo, a media medida: se mueve sin esperar.
  const k = escala ?? (getRemotionEnvironment().isRendering ? 1 : 0.5);
  useEffect(() => {
    let vivo = true;
    let hecho: Gigante | null = null;
    void fetch(staticFile("assets/dentro/fonts/ArchivoBlack-Regular.ttf"))
      .then((r) => r.arrayBuffer())
      .then((ttf) => {
        if (!vivo || !lienzo.current) return;
        hecho = new (claseDe(cual))(lienzo.current, Math.round(ancho * k), Math.round(alto * k), new Font(new TTFLoader().parse(ttf)));
        hecho.color = color;
        hecho.decimal = decimal;
        setMundo(hecho);
      });
    return () => {
      vivo = false;
      hecho?.r.dispose();
    };
  }, [cual, color, decimal, ancho, alto, k]);
  useLayoutEffect(() => {
    if (!mundo) return;
    mundo.dibuja(pon(mundo, cual, plano, t, T, ancho, alto), T + 3);
    if (espera.current !== null) continueRender(espera.current);
  }, [mundo, cual, plano, t, T, ancho, alto]);
  // Lo de otra época se ve como una película de entonces.
  const filtro = plano.pelicula ? "grayscale(.9) sepia(.34) contrast(1.16) brightness(1.06)" : undefined;
  return <canvas ref={lienzo} width={Math.round(ancho * k)} height={Math.round(alto * k)} style={{ width: ancho, height: alto, display: "block", filter: filtro }} />;
};
