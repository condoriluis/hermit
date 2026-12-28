// Las tarjetas, los letreros de los capítulos y el cierre de un video con `aspecto`: la misma información en cuatro
// materiales distintos (limpia, papel, técnica y bloque) y cuatro cierres (tarjeta, placa, boleto y pantalla). Los textos
// llegan de su capa, ya con lo que el Editor les cambió (edicion-viva.ts), y las medidas, de medidas.ts.
import React, { useContext } from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame } from "remotion";
import { ASPECTO, encima, legible, LETRAS_DE, pielDe, type NombreTarjetas, type Piel } from "../aspecto";
import { renglonesQueCaben, type Campo, type TextoDeCapa } from "../edicion";
import { useCapas } from "../edicion-viva";
import { cifraDe, FIJAS } from "../idioma";
import { MARCA } from "../marca";
import { Insignia, useNegado } from "../piezas/diagrama";
import { esIcono, Glifo, type NombreIcono } from "../piezas/iconos";
import { REDES } from "../piezas/tarjetas";
import { sujeta, suave, TemaContexto } from "../piezas/ui";
import { FPS, HORIZONTAL, PALETA, ROJO, SIGNIFICA, ZONA } from "../tema";
import { corre, en } from "../tiempo";
import { camposDelCierre, type Capa } from "./capas";
import { AL_LADO, ALTO_LETRERO, ANCHO_LETRERO, tamImagen, type Paso, type Tarjeta } from "./guion";
import { ALTO_LINEA, anchoDe, ANCHO_TARJETA, camposDe, HUECO, ICONOS } from "./medidas";
import { PIEZAS } from "./modelos";

const NOMBRE: NombreTarjetas = ASPECTO?.nombre.tarjetas ?? "limpia";
const L = LETRAS_DE;
const icono = (n?: string) => (n && esIcono(n) ? (n as NombreIcono) : undefined);
const colorDe = (c: string | undefined, otro: string) => (c ? ((SIGNIFICA as Record<string, string>)[c] ?? c) : otro);
/** El color de la piel sobre el que va un texto: en `bloque`, el fondo es el color de luz. */
const sobre = (color: string, piel: Piel) => (piel.fondo.startsWith("#") ? legible(color, piel.fondo, 3) : color);

/** Un texto de una capa, con su letra y sus saltos. Si no cabe ni con la mínima, solo los renglones que caben. */
const Letra: React.FC<{ x?: TextoDeCapa; estilo?: React.CSSProperties; em?: number; children?: (t: string) => React.ReactNode }> = ({ x, estilo, em = L.emTexto, children }) => {
  if (!x?.t) return null;
  const t = x.corta ? renglonesQueCaben(x.t, x.tam, { ...x.corta, tam: x.tam, em }).join("\n") : x.t;
  return (
    <div style={{ fontFamily: L.texto, fontWeight: L.pesos[0], fontSize: x.tam, lineHeight: ALTO_LINEA.texto, whiteSpace: "pre-line", ...(x.corta ? { overflowX: "clip", maxWidth: x.corta.ancho } : {}), ...estilo }}>{children ? children(t) : t}</div>
  );
};

/** El marcado de lo que se cita, de izquierda a derecha en su palabra: subrayado, marcador, recuadro o bloque. */
const Marcado: React.FC<{ desde: number; piel: Piel; children: React.ReactNode }> = ({ desde, piel, children }) => {
  const f = useCurrentFrame();
  const k = interpolate(f, [desde, desde + 12], [0, 100], { ...sujeta, easing: suave });
  const base: React.CSSProperties = { backgroundRepeat: "no-repeat", fontWeight: L.pesos[1] };
  const tinta = NOMBRE === "papel" ? "rgba(255,214,64,.72)" : NOMBRE === "bloque" ? piel.texto : piel.viva;
  if (NOMBRE === "papel") return <span style={{ ...base, backgroundImage: `linear-gradient(${tinta},${tinta})`, backgroundSize: `${k}% 78%`, backgroundPosition: "0 60%" }}>{children}</span>;
  if (NOMBRE === "bloque") return <span style={{ ...base, backgroundImage: `linear-gradient(${tinta},${tinta})`, backgroundSize: `${k}% 100%`, color: k > 50 ? piel.fondo : piel.texto, padding: "0 .12em" }}>{children}</span>;
  const alto = NOMBRE === "tecnica" ? "4px" : "9px";
  return <span style={{ ...base, backgroundImage: `linear-gradient(${NOMBRE === "limpia" ? ROJO : tinta},${NOMBRE === "limpia" ? ROJO : tinta})`, backgroundSize: `${k}% ${alto}`, backgroundPosition: "0 96%", paddingBottom: ".04em" }}>{children}</span>;
};

/** El cuerpo de una tarjeta en su material, con lo que lo hace suyo: la cinta del papel, las cotas de la técnica. */
const Cuerpo: React.FC<{ piel: Piel; n: number; ancho?: number; relleno?: string; estilo?: React.CSSProperties; children: React.ReactNode }> = ({ piel, n, ancho, relleno, estilo, children }) => {
  const giro = NOMBRE === "papel" ? (n % 2 ? 1.3 : -1.5) : NOMBRE === "bloque" ? (n % 2 ? -1 : 1) : 0;
  return (
    <div
      style={{
        position: "relative",
        boxSizing: "border-box",
        width: ancho,
        background: NOMBRE === "tecnica" ? `linear-gradient(rgba(255,255,255,.05) 2px, transparent 2px) 0 0/100% 40px, linear-gradient(90deg, rgba(255,255,255,.05) 2px, transparent 2px) 0 0/40px 100%, ${piel.fondo}` : piel.fondo,
        color: piel.texto,
        border: piel.borde,
        borderRadius: piel.radio,
        boxShadow: piel.sombra,
        padding: relleno ?? `${piel.relleno[0]}px ${piel.relleno[1]}px`,
        transform: giro ? `rotate(${giro}deg)` : undefined,
        textAlign: NOMBRE === "limpia" || NOMBRE === "bloque" ? "center" : "left",
        ...estilo,
      }}
    >
      {children}
      {NOMBRE === "papel" ? (
        <div style={{ position: "absolute", left: "50%", top: -24, width: 170, height: 46, marginLeft: -85, background: "rgba(232,205,140,.82)", boxShadow: "0 2px 5px rgba(0,0,0,.18)", transform: `rotate(${n % 2 ? -3 : 2.5}deg)`, clipPath: "polygon(0 0,3% 50%,0 100%,100% 100%,97% 50%,100% 0)" }} />
      ) : null}
      {NOMBRE === "tecnica"
        ? [0, 1, 2, 3].map((k) => (
            <div key={k} style={{ position: "absolute", width: 26, height: 26, [k % 2 ? "right" : "left"]: -12, [k > 1 ? "bottom" : "top"]: -12, background: `linear-gradient(${piel.viva},${piel.viva}) 50% 50%/100% 3px no-repeat, linear-gradient(${piel.viva},${piel.viva}) 50% 50%/3px 100% no-repeat` }} />
          ))
        : null}
    </div>
  );
};

/** Lo que se ajusta a su texto no pasa del ancho de una tarjeta: sin esto, uno largo no saltaba de renglón y se salía del cuadro. */
const CABE: React.CSSProperties = { maxWidth: ANCHO_TARJETA, textWrap: "balance" };

/**
 * La cifra mientras corre, con todos sus números del mismo ancho: la letra de los titulares no los trae así, y al pasar por
 * el «41» la tarjeta entera se encogía un cuadro. Al lado de su cosa, que ahí es grande y se notaba.
 */
const Corriendo: React.FC<{ x: string }> = ({ x }) =>
  AL_LADO ? <>{[...x].map((c, i) => (/\d/.test(c) ? <span key={i} style={{ display: "inline-block", width: "1ch", textAlign: "center" }}>{c}</span> : c))}</> : <>{x}</>;

/** La tarjeta de un paso, en el material del video. */
export const TarjetaAspecto: React.FC<{ t: Tarjeta; p: Paso; desde: number; hasta: number; textos: Record<string, TextoDeCapa> }> = ({ t, p, desde, hasta, textos }) => {
  const f = useCurrentFrame();
  const claro = useContext(TemaContexto) === "claro";
  const piel = pielDe(NOMBRE, claro);
  const rojo = useNegado(t.tipo === "boton" && t.no ? Math.max(en(t.no), desde + 12) : undefined);
  const campos = React.useMemo(() => Object.fromEntries(camposDe(t).map((c) => [c.k, c])) as Record<string, Campo>, [t]);
  const tenue: React.CSSProperties = { color: piel.tenue, marginTop: HUECO };
  switch (t.tipo) {
    case "cifra": {
      const v = textos.valor;
      const suya = cifraDe(t);
      // Cambiada en el Editor, corre la que escribió la persona.
      const c = v && v.t !== suya.texto ? cifraDe({ valor: v.t }) : suya;
      const color = sobre(colorDe(t.color, NOMBRE === "limpia" ? piel.texto : piel.viva), piel);
      const n = icono(t.icono);
      return (
        <Cuerpo piel={piel} n={p.i} estilo={CABE}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: NOMBRE === "limpia" || NOMBRE === "bloque" ? "center" : "flex-start", gap: 24 }}>
            {n ? <Glifo nombre={n} tam={ICONOS.cifra} color={color} peso="fill" /> : null}
            <Letra x={v} em={L.emCifra} estilo={{ fontFamily: L.cifra, fontWeight: L.pesoCifra, lineHeight: ALTO_LINEA.cifra, color, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
              {(texto) => (c.corre && f < desde + 26 ? <Corriendo x={c.corre.escribe(corre(f, desde + 2, desde + 26, c.corre.de, c.corre.a))} /> : texto)}
            </Letra>
          </div>
          {NOMBRE === "tecnica" ? <div style={{ height: 14, marginTop: 6, borderLeft: `3px solid ${piel.viva}`, borderRight: `3px solid ${piel.viva}`, background: `linear-gradient(${piel.viva},${piel.viva}) 50% 50%/100% 3px no-repeat` }} /> : null}
          <Letra x={textos.nota} estilo={{ marginTop: HUECO, fontWeight: L.pesos[1] }} />
          <Letra x={textos.fuente} estilo={tenue} />
        </Cuerpo>
      );
    }
    case "prueba": {
      const n = icono(t.icono);
      const marca = t.subraya ? en(t.subraya) : desde + 14;
      const cita = textos.frase;
      return (
        <Cuerpo piel={piel} n={p.i} ancho={ANCHO_TARJETA} estilo={{ textAlign: "left" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: HUECO, minHeight: ICONOS.prueba }}>
            {t.logo ? <Img src={staticFile(`logos/${t.logo}.png`)} style={{ width: ICONOS.prueba, height: ICONOS.prueba, borderRadius: 12, background: "#fff" }} /> : n ? <Glifo nombre={n} tam={ICONOS.prueba} peso="bold" color={piel.viva} /> : null}
            <Letra x={textos.fuente} estilo={{ color: piel.tenue }} />
          </div>
          <Letra x={cita && { ...cita, t: " " }}>
            {() => (
              <>
                {textos.antes?.t ? `${textos.antes.t} ` : ""}
                <Marcado desde={marca} piel={piel}>
                  {cita?.t}
                </Marcado>
                {textos.despues?.t ? ` ${textos.despues.t}` : ""}
              </>
            )}
          </Letra>
        </Cuerpo>
      );
    }
    case "boton": {
      const n = icono(t.icono);
      const fondo = rojo > 0 ? ROJO : NOMBRE === "limpia" ? piel.fondo : piel.viva;
      const letra = rojo > 0 ? "#ffffff" : NOMBRE === "limpia" ? piel.texto : encima(fondo);
      const negado = rojo > 0.5;
      return (
        <Cuerpo piel={piel} n={p.i} estilo={{ ...CABE, background: negado ? ROJO : fondo, color: letra, borderRadius: NOMBRE === "limpia" ? 999 : piel.radio, borderColor: negado ? ROJO : undefined }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {n ? <Glifo nombre={n} tam={ICONOS.boton} peso="fill" color={letra} /> : null}
            <Letra x={textos.texto} estilo={{ fontWeight: L.pesos[1], textDecoration: negado ? "line-through" : undefined, textDecorationThickness: 6 }} />
          </div>
        </Cuerpo>
      );
    }
    case "post":
      return (
        <Cuerpo piel={piel} n={p.i} ancho={ANCHO_TARJETA} estilo={{ textAlign: "left" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Glifo nombre="User" tam={44} peso="fill" color={piel.viva} />
            <Letra x={textos.sub} estilo={{ color: piel.tenue }} />
          </div>
          <Letra x={textos.titulo} estilo={{ marginTop: HUECO, fontWeight: L.pesos[1] }} />
          <div style={{ display: "flex", gap: 40, marginTop: 22, height: 54, alignItems: "center", fontFamily: L.texto, fontWeight: L.pesos[1], fontSize: 36, color: piel.tenue }}>
            {t.votos ? (
              <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <Glifo nombre="ArrowFatUp" tam={44} peso="fill" color={piel.viva} /> {FIJAS.abrevia(corre(f, desde + 4, desde + 40, 0, t.votos))}
              </span>
            ) : null}
            {t.comentarios ? (
              <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <Glifo nombre="ChatCircle" tam={44} peso="fill" color={piel.tenue} /> {FIJAS.abrevia(corre(f, desde + 4, desde + 40, 0, t.comentarios))}
              </span>
            ) : null}
          </div>
        </Cuerpo>
      );
    case "versus": {
      const cada = (ANCHO_TARJETA - 96) / 2;
      const lado = (k: "a" | "b") => {
        const a = spring({ frame: f - desde - (k === "b" ? 5 : 0), fps: FPS, config: { damping: 14, stiffness: 170 } });
        return (
          <div style={{ transform: `translateX(${(1 - a) * (k === "a" ? -90 : 90)}px)`, opacity: Math.min(1, a * 1.5) }}>
            <Cuerpo piel={piel} n={p.i + (k === "b" ? 1 : 0)} relleno={`${piel.relleno[0]}px 22px`} estilo={{ width: campos[k] ? Math.min(cada, anchoDe(campos[k]) + 64) : cada, textAlign: "center" }}>
              <Letra x={textos[k]} estilo={{ fontWeight: L.pesos[1] }} />
            </Cuerpo>
          </div>
        );
      };
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, width: ANCHO_TARJETA }}>
          {lado("a")}
          <span style={{ width: 68, textAlign: "center", fontFamily: L.texto, fontSize: 92, lineHeight: 1, fontWeight: 800, color: legible(colorDe(t.color, PALETA.luz), claro ? PALETA.claro : PALETA.oscuro, 4.5) }}>≠</span>
          {lado("b")}
        </div>
      );
    }
    case "imagen": {
      const { w, h } = tamImagen(t);
      return (
        <Cuerpo piel={piel} n={p.i} ancho={w} relleno="14px" estilo={{ textAlign: "left" }}>
          <Img src={staticFile(t.src)} style={{ width: "100%", height: h, objectFit: "cover", borderRadius: Math.max(0, piel.radio - 10), display: "block" }} />
          {textos.pie || textos.fuente ? (
            <div style={{ padding: "2px 16px 10px" }}>
              <Letra x={textos.pie} estilo={{ marginTop: HUECO, fontWeight: L.pesos[1] }} />
              <Letra x={textos.fuente} estilo={{ ...tenue, marginTop: textos.pie ? 4 : HUECO }} />
            </div>
          ) : null}
        </Cuerpo>
      );
    }
    case "iconos":
      return (
        <Cuerpo piel={piel} n={p.i}>
          <div style={{ display: "flex", gap: 34, justifyContent: "center" }}>
            {t.iconos.map((x, k) => {
              const a = spring({ frame: f - desde - k * 5, fps: FPS, config: { damping: 13, stiffness: 170 } });
              const n = icono(x);
              return n ? (
                <div key={x} style={{ position: "relative", transform: `scale(${a})`, width: ICONOS.iconos, height: ICONOS.iconos }}>
                  <Glifo nombre={n} tam={ICONOS.iconos} peso="fill" color={sobre(colorDe(t.color, piel.viva), piel)} />
                  {t.tachados ? <div style={{ position: "absolute", left: -6, right: -6, top: "46%", height: 14, background: ROJO, transform: "rotate(-38deg)" }} /> : null}
                </div>
              ) : null;
            })}
          </div>
        </Cuerpo>
      );
    case "logos":
      return (
        <div style={{ display: "flex", gap: 40 }}>
          {t.logos.map((l) => (
            <Insignia key={l} logo={l} tam={ICONOS.logo} />
          ))}
        </div>
      );
    case "pieza": {
      const Pieza = PIEZAS[t.nombre];
      if (!Pieza) throw new Error(`Falta la pieza «${t.nombre}» en src/piezas: corre hacer.py`);
      return <Pieza {...t.props} en={desde} hasta={hasta} />;
    }
  }
};

/**
 * El letrero de un capítulo: un tablón sobre dos postes, plantado a la entrada de su zona, con su número y su título en la
 * letra del video. Se arma mientras la cámara llega.
 */
export const Letrero: React.FC<{ n: number; desde: number; x: TextoDeCapa }> = ({ n, desde, x }) => {
  const f = useCurrentFrame();
  const piel = pielDe(NOMBRE, false);
  const a = spring({ frame: f - desde - 4, fps: FPS, config: { damping: 13, stiffness: 120 } });
  const b = spring({ frame: f - desde - 12, fps: FPS, config: { damping: 15, stiffness: 130 } });
  const poste: React.CSSProperties = { position: "absolute", bottom: 0, width: 26, height: 250, background: "linear-gradient(90deg,#8a6a48,#5f4630)", transformOrigin: "50% 100%", transform: `scaleY(${a})`, borderRadius: 4 };
  const texto = x.corta ? renglonesQueCaben(x.t, x.tam, { ...x.corta, tam: x.tam, em: L.em }).join("\n") : x.t;
  return (
    <div style={{ position: "relative", width: ANCHO_LETRERO, height: ALTO_LETRERO }}>
      <div style={{ ...poste, left: 130 }} />
      <div style={{ ...poste, right: 130 }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 150, transform: `translateY(${(1 - a) * 60}px) rotate(${(1 - a) * -5}deg)`, opacity: Math.min(1, a * 2) }}>
        <Cuerpo piel={piel} n={n} estilo={{ textAlign: "center", padding: "30px 44px 38px" }}>
          <div style={{ fontFamily: L.cifra, fontWeight: L.pesoCifra, fontSize: 92, lineHeight: 1, color: piel.viva }}>{n}</div>
          <div style={{ fontFamily: L.titulo, fontWeight: L.peso, fontSize: x.tam, lineHeight: 1.08, marginTop: 8, whiteSpace: "pre-line", textWrap: "balance", textTransform: L.mayus ? "uppercase" : undefined, opacity: b, transform: `translateY(${(1 - b) * 22}px)`, overflowX: "clip" }}>{texto}</div>
        </Cuerpo>
      </div>
    </div>
  );
};

/** El cierre de la marca en su forma (`cierre` del aspecto), con sus textos de la capa `cierre`. */
export const CierreAspecto: React.FC<{ pero: number; unete: number; enlace: number }> = ({ pero, unete, enlace }) => {
  const f = useCurrentFrame();
  const capa = useCapas().get("cierre" satisfies Capa["id"]);
  const red = MARCA.red;
  if (red === "ninguna" || !capa || !ASPECTO) return null;
  const { f0, textos } = capa;
  const corrido = f0 - pero;
  if (f < f0 || f >= capa.f1) return null;
  const forma = ASPECTO.nombre.cierre;
  const r = REDES[red];
  const clic = unete + 4 + corrido;
  const a = spring({ frame: f - f0, fps: FPS, config: { damping: 15, stiffness: 120 } });
  const hecho = f >= clic + 4;
  const hunde = interpolate(f, [clic, clic + 3, clic + 7], [1, 0.93, 1], sujeta);
  const late = f > f0 + 14 && f < clic ? 1 + 0.02 * Math.sin((f - f0) / 4.2) : 1;
  const luz = PALETA.luz;
  const x = (ZONA.escena.izquierda + ZONA.escena.derecha) / 2;
  const arriba = ZONA.escena.arriba + (HORIZONTAL ? 20 : 30);
  const campos = Object.fromEntries(camposDelCierre().map((c) => [c.k, c]));
  const avatar = (tam: number, borde: string) =>
    MARCA.avatar ? (
      <Img src={staticFile(MARCA.avatar)} style={{ width: tam, height: tam, borderRadius: tam, objectFit: "cover", border: borde, flex: "none" }} />
    ) : (
      <div style={{ width: tam, height: tam, borderRadius: tam, background: r.banda, border: borde, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", flex: "none" }}>
        <Glifo nombre={r.logo} tam={tam * 0.56} peso="fill" />
      </div>
    );
  const boton = (fondo: string, estilo: React.CSSProperties = {}) => {
    const b = hecho ? textos.hecho : textos.boton;
    const c = hecho ? r.color[1] : fondo;
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, padding: "24px 34px", background: c, color: encima(/^#[0-9a-f]{6}$/i.test(c) ? c : "#111111"), transform: `scale(${hunde * late})`, fontFamily: L.texto, fontWeight: L.pesos[1], fontSize: b?.tam, lineHeight: 1.1, whiteSpace: "nowrap", ...estilo }}>
        {hecho ? <Glifo nombre="Check" tam={48} peso="bold" /> : null}
        {b?.t}
      </div>
    );
  };
  const nombre = (estilo: React.CSSProperties = {}) => <Letra x={textos.nombre} em={L.em} estilo={{ fontFamily: L.titulo, fontWeight: L.peso, lineHeight: 1.05, textTransform: L.mayus ? "uppercase" : undefined, ...estilo }} />;
  const sub = (color: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, color, marginTop: 8 }}>
      <Glifo nombre={r.logo} tam={40} peso="fill" />
      <Letra x={textos.sub} />
    </div>
  );
  let cuerpo: React.ReactNode;
  let ancho = 860;
  if (forma === "placa") {
    // Un rótulo horizontal: la foto a un lado, el nombre al otro y el botón debajo, como la placa de una puerta.
    cuerpo = (
      <div style={{ background: "#ffffff", color: "#141414", borderRadius: 18, overflow: "hidden", borderLeft: `26px solid ${luz}`, boxShadow: "0 26px 60px rgba(0,0,0,.4)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 30, padding: "36px 36px 30px 34px", minHeight: 190, boxSizing: "border-box" }}>
          {avatar(170, "none")}
          <div style={{ minWidth: 0 }}>
            {nombre()}
            {sub("#4b4f57")}
          </div>
        </div>
        {boton(luz)}
      </div>
    );
  } else if (forma === "boleto") {
    // Un boleto con sus muescas y su talón, que se corta por la línea de puntos cuando se pulsa el botón.
    const papel = "#f7f0df";
    const corte = interpolate(f, [clic + 2, clic + 12], [0, 1], { ...sujeta, easing: suave });
    const muesca = (lado: "left" | "right"): string => `radial-gradient(circle 26px at ${lado === "left" ? "0" : "100%"} 100%, transparent 25px, ${papel} 26px)`;
    cuerpo = (
      <div style={{ color: "#2b241c", filter: "drop-shadow(0 22px 34px rgba(0,0,0,.4))" }}>
        <div style={{ background: `${muesca("left")} 0 0/51% 100% no-repeat, ${muesca("right")} 100% 0/51% 100% no-repeat`, padding: "28px 48px 34px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", borderRadius: "14px 14px 0 0" }}>
          {avatar(120, "none")}
          <div style={{ height: 12 }} />
          {nombre()}
          {sub("#6d6252")}
        </div>
        <div style={{ background: papel, borderTop: "6px dotted #b9a988", padding: "24px 48px 26px", borderRadius: "0 0 14px 14px", transform: `translateY(${corte * 26}px) rotate(${corte * 2.2}deg)`, transformOrigin: "0 0" }}>
          {boton(luz, { borderRadius: 8 })}
          <div style={{ height: 34, marginTop: 18, background: "repeating-linear-gradient(90deg,#2b241c 0 5px,transparent 5px 11px,#2b241c 11px 20px,transparent 20px 25px,#2b241c 25px 28px,transparent 28px 38px)" }} />
        </div>
      </div>
    );
  } else if (forma === "pantalla") {
    // Una franja de lado a lado, del color de la luz del video, con el nombre enorme.
    ancho = ZONA.escena.derecha - ZONA.escena.izquierda + 180;
    const letra = encima(luz);
    cuerpo = (
      <div style={{ background: luz, color: letra, padding: "46px 90px 50px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", clipPath: `inset(0 ${(1 - a) * 100}% 0 0)` }}>
        {avatar(150, `6px solid ${letra}`)}
        <div style={{ height: 16 }} />
        {nombre()}
        {sub(letra)}
        <div style={{ height: 30 }} />
        {boton(letra, { borderRadius: 999, minWidth: 460 })}
      </div>
    );
  } else {
    cuerpo = (
      <div style={{ background: r.fondo, color: "#ffffff", borderRadius: 30, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,.5)" }}>
        <div style={{ height: 140, background: r.banda }} />
        <div style={{ marginTop: -84, padding: "0 34px 36px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
          {avatar(168, `8px solid ${r.fondo}`)}
          <div style={{ height: 12 }} />
          {nombre()}
          {sub(r.tenue)}
          <div style={{ height: 28 }} />
          {boton(r.color[0], { borderRadius: 18, width: "100%", boxSizing: "border-box" })}
        </div>
      </div>
    );
  }
  const d = spring({ frame: f - enlace - corrido, fps: FPS, config: { damping: 14, stiffness: 150 } });
  return (
    <div style={{ position: "absolute", left: x - ancho / 2, top: arriba, width: ancho }}>
      <div style={{ opacity: Math.min(1, a * 2), transform: forma === "pantalla" ? undefined : `translateY(${(1 - a) * 46}px) scale(${0.94 + 0.06 * a})` }}>{cuerpo}</div>
      {f >= enlace + corrido && campos.donde ? (
        <div style={{ display: "flex", justifyContent: "center", marginTop: forma === "boleto" ? 66 : 34 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, background: "#111111", color: "#ffffff", padding: "14px 30px", borderRadius: forma === "boleto" ? 8 : 999, opacity: Math.min(1, d * 2), transform: `scale(${0.8 + 0.2 * d})` }}>
            <Glifo nombre="Link" tam={44} peso="bold" />
            <Letra x={textos.donde} estilo={{ fontWeight: L.pesos[1] }} />
          </div>
        </div>
      ) : null}
    </div>
  );
};
