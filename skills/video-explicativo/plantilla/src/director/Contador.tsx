// El contador vivo (`contador` y `cuenta` de momentos.json): un número que corre con la historia, entre el texto y la
// escena, como el «GOLPES 99» o la población que baja de los videos de 3D que pegan. Corre de un valor al siguiente en
// cada paso que trae `cuenta`, y entra con el primero.
import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { ASPECTO, LETRAS_DE as L } from "../aspecto";
import { useCapas } from "../edicion-viva";
import { numero } from "../idioma";
import { temaEn } from "../capitulos";
import { ANCHO, LETRA, MONO, PALETA, SIGNIFICA, ZONA } from "../tema";
import { CUENTAS, DESDE_CIERRE, enTramos, GUION, TRAMOS_CIFRA } from "./guion";
import { TITULAR } from "./gancho";

export const ContadorVivo: React.FC = () => {
  const f = useCurrentFrame();
  const c = GUION.contador;
  const capa = useCapas().get("contador");
  const x = capa?.textos.nota;
  // Entra cuando ya salió el titular del gancho: los dos en el mismo sitio se encimaban.
  const entraEn = Math.max(CUENTAS[0]?.desde ?? 0, TITULAR ? TITULAR.hasta + 6 : 0);
  if (capa && (f < capa.f0 || f >= capa.f1)) return null;
  if (!c || !CUENTAS.length || (!capa && f < entraEn) || (DESDE_CIERRE !== null && f >= DESDE_CIERRE)) return null;
  let valor = CUENTAS[0].valor;
  for (let k = 1; k < CUENTAS.length; k++) {
    const { desde, valor: a } = CUENTAS[k];
    if (f < desde) break;
    valor = interpolate(f, [desde, desde + 24], [CUENTAS[k - 1].valor, a], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  }
  // Con una cifra en pantalla se esconde: dos números a la vez no se leen (guion.ts, `TRAMOS_CIFRA`).
  const entra = interpolate(f, [capa?.f0 ?? entraEn, (capa?.f0 ?? entraEn) + 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) * (1 - enTramos(TRAMOS_CIFRA, f));
  const color = c.color ? ((SIGNIFICA as Record<string, string>)[c.color] ?? c.color) : PALETA.luz;
  const texto = numero(valor, c.decimales);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: ZONA.escena.arriba + 6, textAlign: "center", opacity: entra, marginLeft: 2 * ZONA.texto.x - ANCHO }}>
      <div style={{ fontFamily: ASPECTO ? L.texto : LETRA, fontWeight: ASPECTO ? L.pesos[1] : 800, fontSize: x?.tam ?? 30, letterSpacing: ASPECTO ? "0.1em" : "0.18em", color: ASPECTO ? temaEn(f).color("texto") : "#ffffff", opacity: ASPECTO ? 0.85 : 0.7, textTransform: "uppercase" }}>{x?.t ?? c.nota}</div>
      <div style={{ fontFamily: ASPECTO ? L.cifra : MONO, fontWeight: ASPECTO ? L.pesoCifra : 700, fontSize: 120, lineHeight: 1, color, fontVariantNumeric: "tabular-nums", textShadow: `0 0 30px ${color}66` }}>
        {(c.prefijo ?? "") + texto + (c.sufijo ?? "")}
      </div>
    </div>
  );
};
