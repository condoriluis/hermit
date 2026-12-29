// Pinta las gráficas de `src/edicion.json`: dónde va cada cosa lo dice `graficas.ts`; aquí solo hay trazos, colores (los
// del aspecto, `assets/tokens.css`) y letra. Los nombres que se leen (filas, eventos, rondas) salen de la capa de rótulos
// de cada gráfica, ya con lo que el Editor les cambió, y se ven en el tramo de esa capa.
import type { FC, ReactNode } from "react";
import {
  type Duelo,
  duelo,
  type Grafico,
  type Letra,
  type Linea,
  linea,
  llega,
  type Mapa,
  mapa,
  mide,
  type Pais,
  type Partes,
  partes,
  cercano,
  chica,
  nace,
  posicionConPausas,
  posicion,
  type Ranking,
  ranking,
  type Silueta,
  silueta,
  type Tamanos,
  tamanos,
  type Tira,
  tira,
  tope,
  encaja,
} from "./graficas";

export type Textos = { sinDato: string; ejeDesde: string };
type Props<G> = { g: G; f: number; l: Letra; rotulo: (k: string) => string; textos: Textos; paises: Record<string, Pais>; recto: boolean };

/** El color de una fila: uno de los tres de los protagonistas, o el neutro de las demás. */
const tono = (c: number) => (c < 0 ? "var(--neutro)" : `var(--c${c})`);

const T: FC<{ x: number; y: number; tam: number; children: ReactNode; ancla?: "start" | "middle" | "end"; tenue?: boolean; alfa?: number; clase?: string }> = ({
  x,
  y,
  tam,
  children,
  ancla = "start",
  tenue,
  alfa = 1,
  clase,
}) => (
  <text x={x} y={y} fontSize={tam} textAnchor={ancla} opacity={alfa} className={clase} fill={tenue ? "var(--tinta2)" : "var(--tinta)"}>
    {children}
  </text>
);

/** Renglones de un texto; `y` es la línea base del primero. */
const Renglones: FC<{ x: number; y: number; tam: number; r: string[]; ancla?: "start" | "middle" | "end"; tenue?: boolean; alfa?: number }> = ({ x, y, tam, r, ...p }) => (
  <>
    {r.map((t, i) => (
      <T key={i} x={x} y={y + i * tam * 1.12} tam={tam} {...p}>
        {t}
      </T>
    ))}
  </>
);

/** Una barra con la punta del dato redondeada y la base recta, sobre el cero. */
const Barra: FC<{ x: number; y: number; w: number; h: number; r: number; izquierda?: boolean; fill: string; opacity?: number }> = ({ x, y, w, h, r, izquierda, ...p }) => {
  const q = Math.min(r, w, h / 2);
  const d = izquierda
    ? `M${x + w},${y}H${x + q}Q${x},${y} ${x},${y + q}V${y + h - q}Q${x},${y + h} ${x + q},${y + h}H${x + w}Z`
    : `M${x},${y}H${x + w - q}Q${x + w},${y} ${x + w},${y + q}V${y + h - q}Q${x + w},${y + h} ${x + w - q},${y + h}H${x}Z`;
  return w > 0.05 ? <path d={d} {...p} /> : null;
};

const Rank: FC<Props<Ranking>> = ({ g, f, l, rotulo, textos, recto }) => {
  const r = ranking(g, f, l);
  const orden = [...r.filas].filter((q) => q.alfa > 0.01).sort((a, b) => a.delante - b.delante);
  const negativos = r.cero > g.zona.x + (g.vertical ? 4 : 404);
  return (
    <>
      {orden.map((q) => {
        const e = encaja(rotulo(`fila:${q.id}`), q.nombre.w, q.nombre.tam, q.nombre.renglones, l, chica(g).nombre);
        const yN = q.nombre.derecha ? q.nombre.y - ((e.renglones.length - 1) * e.tam * 1.12) / 2 + e.tam * 0.36 : q.nombre.y + e.tam * 0.36;
        const xN = q.nombre.derecha ? q.nombre.x + q.nombre.w : q.nombre.x;
        const xP = q.nombre.derecha ? q.nombre.x + q.nombre.w + 62 : q.nombre.x - e.tam * 0.45;
        return (
          <g key={q.id} opacity={q.alfa}>
            <Barra {...q.barra} r={recto ? 0 : 6} izquierda={(q.valor ?? 0) < 0} fill={tono(q.color)} opacity={q.hay * (0.45 + 0.55 * q.rotulo)} />
            <g opacity={q.rotulo}>
            <T x={xP} y={q.nombre.y + q.nombre.tam * 0.36} tam={q.nombre.tam * 0.9} ancla="end" tenue>
              {q.puesto}
            </T>
            <Renglones x={xN} y={yN} tam={e.tam} r={e.renglones} ancla={q.nombre.derecha ? "end" : "start"} />
            {q.hay > 0.02 ? (
              <T x={q.cifra.x} y={q.cifra.y + q.cifra.tam * 0.36} tam={q.cifra.tam} alfa={q.hay} clase="cifra">
                {q.cifra.texto}
              </T>
            ) : null}
            {q.cifra.texto ? null : (
              <T x={g.vertical ? g.zona.x + g.zona.w : r.cero + 14} ancla={g.vertical ? "end" : "start"} y={q.cifra.y + q.cifra.tam * 0.3} tam={q.cifra.tam * 0.8} tenue>
                {textos.sinDato}
              </T>
            )}
            </g>
          </g>
        );
      })}
      {/* El cero, siempre a la vista: de ahí salen todas las barras. */}
      <rect x={r.cero - 1.5} y={r.eje.y} width={3} height={r.eje.h} fill="var(--eje)" opacity={negativos ? 1 : 0.75} />
    </>
  );
};

const Lin: FC<Props<Linea>> = ({ g, f, l, rotulo, textos }) => {
  const r = linea(g, f, l, rotulo);
  const entra = llega((f - nace(g)) / 14);
  const corta = `corta-${g.id}`;
  const { x, y, w, h } = r.plano;
  const camino = (t: [number, number][]) => t.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const huecos = r.series.filter((s) => s.color >= 0).flatMap((s) => s.huecos.map((q) => ({ q, id: s.id, color: s.color })));
  const vistos = new Set<string>();
  const dichos: [number, number][] = [];
  return (
    <g opacity={entra}>
      <clipPath id={corta}>
        <rect x={x - 12} y={y - 14} width={w + 24} height={h + 28} />
      </clipPath>
      {r.ticks.map((t, i) => (
        <g key={i} opacity={t.alfa}>
          <rect x={x} y={t.y - (t.cero ? 1.5 : 0.75)} width={w} height={t.cero ? 3 : 1.5} fill={t.cero ? "var(--eje)" : "var(--raya)"} />
          <T x={x - 14} y={t.y + r.tEje * 0.35} tam={r.tEje} ancla="end" tenue>
            {t.texto}
          </T>
        </g>
      ))}
      {r.tiempos.map((t, i) => (
        <T key={t.texto} x={t.x} y={y + h + 42} tam={r.tEje} ancla={i ? "middle" : "start"} tenue>
          {t.texto}
        </T>
      ))}
      {r.desde ? (
        <T x={x + 10} y={y + h - 12} tam={r.tEje} tenue>
          {`${textos.ejeDesde} ${r.desde}`}
        </T>
      ) : null}
      {r.eventos.map((e, i) =>
        e.alfa > 0 ? (
          <g key={i} opacity={e.alfa}>
            <rect x={e.xe - 1} y={e.y - e.tam} width={2} height={y + h - e.y + e.tam} fill="var(--tinta2)" opacity={0.7} />
            <Renglones x={e.x} y={e.y} tam={e.tam} r={e.renglones} />
          </g>
        ) : null,
      )}
      <g clipPath={`url(#${corta})`}>
        {huecos.map(({ q: [q0, q1], id, color }) => {
          const q = [tope(q0, x, x + w), tope(q1, x, x + w)]; // lo que se ve de él en esta ventana
          const k = `${q[0].toFixed(0)}-${q[1].toFixed(0)}`;
          if (vistos.has(k)) return null;
          vistos.add(k);
          const ancho = q[1] - q[0];
          const tH = chica(g).nota;
          const cabe = [`${rotulo(`fila:${id}`)}: ${textos.sinDato}`, textos.sinDato].find((t) => mide(t, tH, l) < ancho - 12);
          // En un hueco angosto se dice igual, asomando por los lados, si no pisa a lo que dijo otro hueco.
          const [dice, medio] = [cabe ?? textos.sinDato, tope((q[0] + q[1]) / 2, x + mide(textos.sinDato, tH, l) / 2, x + w)];
          const desde = medio - mide(dice, tH, l) / 2;
          const libre = !dichos.some(([m, n]) => desde < n + 12 && desde + mide(dice, tH, l) > m - 12);
          if (libre && ancho > 40) dichos.push([desde, desde + mide(dice, tH, l)]);
          return (
            <g key={`${id}-${k}`}>
              {/* El tramo sin dato, del color de la línea a la que le falta. */}
              <rect x={q[0]} y={y} width={Math.max(0, ancho)} height={h} fill={tono(color)} opacity={0.13} />
              {libre && ancho > 40 ? (
                <g stroke="var(--fondo)" strokeWidth={9} strokeLinejoin="round" paintOrder="stroke">
                  <T x={medio} y={y + h - 18} tam={tH} ancla="middle" tenue>
                    {dice}
                  </T>
                </g>
              ) : null}
            </g>
          );
        })}
        {[...r.series]
          .sort((a, b) => (a.color < 0 ? 0 : 1) - (b.color < 0 ? 0 : 1) || b.color - a.color)
          .map((s) => (
            <g key={s.id} opacity={s.alfa}>
              {s.trozos.map((t, i) => (
                <g key={i}>
                  {s.color >= 0 ? <path d={camino(t)} fill="none" stroke="var(--fondo)" strokeWidth={13} strokeLinejoin="round" strokeLinecap="round" /> : null}
                  <path d={camino(t)} fill="none" stroke={tono(s.color)} strokeWidth={s.color >= 0 ? 7 : 3} strokeLinejoin="round" strokeLinecap="round" />
                </g>
              ))}
              {/* Un dato suelto entre dos huecos también se ve; con pocos periodos, cada dato lleva su punto. */}
              {s.color >= 0 &&
                s.puntos
                  .filter((p) => g.periodos.length <= 12 || s.trozos.some((t) => t.length === 1 && t[0][0] === p[0]))
                  .map((p) => <circle key={p[0]} cx={p[0]} cy={p[1]} r={8} fill={tono(s.color)} stroke="var(--fondo)" strokeWidth={3} />)}
              {s.color >= 0 && s.punta ? <circle cx={s.punta[0]} cy={s.punta[1]} r={12} fill={s.falta ? "var(--fondo)" : tono(s.color)} stroke={s.falta ? tono(s.color) : "var(--fondo)"} strokeWidth={4} /> : null}
            </g>
          ))}
      </g>
      {r.rotulos.map((q) => (
        <g key={q.id} opacity={q.alfa}>
          <Renglones x={q.x} y={q.yNombre} tam={q.tam} r={q.renglones} />
          <T x={q.x} y={q.yCifra} tam={q.tamCifra} tenue={!q.cifra} clase="cifra">
            {q.cifra ?? textos.sinDato}
          </T>
        </g>
      ))}
    </g>
  );
};

const Tam: FC<Props<Tamanos>> = ({ g, f, l, rotulo }) => {
  const r = tamanos(g, f, l, rotulo);
  const entra = llega((f - nace(g)) / 16);
  return (
    <g opacity={entra}>
      <g>
        {[...r.figuras].reverse().map((o, n) => {
          if (!o.alfa) return null;
          const fill = o.color >= 0 ? tono(o.color) : n % 2 ? "var(--neutro2)" : "var(--neutro)";
          return g.figura === "cuadro" ? (
            <rect key={o.id} x={o.x} y={o.y} width={o.d} height={o.d} fill={fill} opacity={o.alfa} stroke="var(--fondo)" strokeWidth={o.d > 14 ? 4 : 0} />
          ) : (
            <circle key={o.id} cx={o.x + o.d / 2} cy={o.y + o.d / 2} r={o.d / 2} fill={fill} opacity={o.alfa} stroke="var(--fondo)" strokeWidth={o.d > 14 ? 4 : 0} />
          );
        })}
      </g>
      <rect x={r.cx - r.D / 2 - 20} y={r.base} width={r.D + 40} height={3} fill="var(--eje)" />
      {r.rotulos.map((q) => {
        const o = r.figuras.find((x) => x.id === q.id);
        const [dx, dy] = q.desde;
        const alto = q.y - q.h / 2 + q.tam;
        return (
          <g key={q.id} opacity={q.alfa}>
            {/* Lo que a esta escala casi no se ve no se agranda: se rodea con un aro. */}
            {o && o.d < 10 ? <circle cx={o.x + o.d / 2} cy={o.y + o.d / 2} r={16} fill="none" stroke="var(--tinta)" strokeWidth={3} /> : null}
            <path d={`M${dx},${dy}H${Math.max(dx, r.cx + r.D / 2) + 8}L${q.x - 14},${alto - q.tam * 0.35}`} fill="none" stroke="var(--tinta2)" strokeWidth={2} />
            <circle cx={dx} cy={dy} r={5} fill="var(--tinta)" />
            <Renglones x={q.x} y={alto} tam={q.tam} r={q.renglones} />
            <T x={q.x} y={alto + (q.renglones.length - 1) * q.tam * 1.12 + q.tamCifra * 1.08} tam={q.tamCifra} clase="cifra">
              {q.cifra}
            </T>
          </g>
        );
      })}
    </g>
  );
};

const Map_: FC<Props<Mapa>> = ({ g, f, l, rotulo, textos, paises }) => {
  const r = mapa(g, f, paises, l, textos.sinDato);
  const corta = `corta-${g.id}`;
  const entra = llega((f - nace(g)) / 14);
  const deClase = new Map(r.paises.map((p) => [p.id, p]));
  const relleno = (c: number) => (c < 0 ? "var(--tierra)" : g.divide ? `var(--div${c})` : `var(--clase${c})`);
  const { plano } = r;
  const { yLista: y0, altoFila } = r;
  const enColumna = g.vertical || r.alLado;
  const wC = r.wLista / (enColumna ? 1 : Math.max(1, r.lista.length));
  const nombrando = Math.max(0, ...r.lista.map((p) => p.dice));
  return (
    <g opacity={entra}>
      <clipPath id={corta}>
        <rect {...{ x: plano.x, y: plano.y, width: plano.w, height: plano.h }} />
      </clipPath>
      {/* Sin dato no es «poco»: va rayado, para que no dependa solo del color. */}
      <pattern id={`raya-${g.id}`} width={11} height={11} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={11} height={11} fill="var(--tierra)" />
        <rect width={2.5} height={11} fill="var(--eje)" opacity={0.4} />
      </pattern>
      <pattern id={`raya-${g.id}-m`} width={11} height={11} patternUnits="userSpaceOnUse" patternTransform={`scale(${1 / r.escala}) rotate(45)`}>
        <rect width={11} height={11} fill="var(--tierra)" />
        <rect width={2.5} height={11} fill="var(--eje)" opacity={0.4} />
      </pattern>
      <g clipPath={`url(#${corta})`}>
        <g transform={`translate(${r.dx} ${r.dy}) scale(${r.escala})`}>
          {Object.entries(paises).map(([id, p]) => {
            const q = deClase.get(id);
            const deEste = r.lista.some((x) => x.id === id);
            const comun = { stroke: deEste ? "var(--tinta)" : "var(--fondo)", strokeWidth: (deEste ? 3.5 : 1.6) / r.escala, strokeLinejoin: "round" as const };
            if (!p.d) return q ? <circle key={id} cx={p.c[0]} cy={p.c[1]} r={8 / r.escala} fill={relleno(q.clase)} opacity={q.alfa} {...comun} /> : null;
            return (
              <g key={id}>
                <path d={p.d} fill={q && q.clase < 0 ? `url(#raya-${g.id}-m)` : "var(--tierra)"} {...comun} />
                {q && q.clase >= 0 ? <path d={p.d} fill={relleno(q.clase)} opacity={q.alfa} {...comun} /> : null}
              </g>
            );
          })}
        </g>
        {r.lista.map((p) => (
          <g key={p.id} opacity={p.alfa}>
            {p.dice > 0 ? <circle cx={p.pin[0]} cy={p.pin[1]} r={r.r + 14 * p.dice} fill="none" stroke="var(--tinta)" strokeWidth={5 * p.dice} /> : null}
            <circle cx={p.pin[0]} cy={p.pin[1]} r={r.r} fill="var(--tinta)" stroke="var(--fondo)" strokeWidth={3} />
            <text x={p.pin[0]} y={p.pin[1] + 10} fontSize={29} textAnchor="middle" fill="var(--fondo)">
              {p.n}
            </text>
          </g>
        ))}
      </g>
      {r.leyenda.map((c) => (
        <g key={c.t}>
          <rect x={c.x} y={c.y} width={c.w} height={18} fill={c.c < 0 ? `url(#raya-${g.id})` : relleno(c.c)} stroke="var(--raya)" strokeWidth={c.c < 0 ? 1.5 : 0} />
          <T x={c.x} y={c.yTexto} tam={c.tam} tenue>
            {c.t}
          </T>
        </g>
      ))}
      {r.lista.map((p, i) => {
        const x = r.xLista + (enColumna ? 0 : i * wC);
        // Mientras la voz nombra a uno, los demás ceden sin dejar de leerse.
        const alfa = p.alfa * (1 - 0.35 * nombrando * (1 - p.dice));
        if (r.alLado) {
          // Al lado del mapa: el nombre, y debajo su cifra en grande.
          const e = encaja(rotulo(`fila:${p.id}`), wC - 58, g.vertical ? 38 : 44, 2, l, chica(g).nombre);
          const cifra = p.texto ?? textos.sinDato;
          const tam = encaja(cifra, wC, p.texto === null ? 48 : g.vertical ? 84 : 100, 1, l).tam;
          const y = y0 + i * altoFila + Math.max(0, (altoFila - e.renglones.length * e.tam * 1.12 - tam * 1.1) / 2);
          return (
            <g key={p.id} opacity={alfa}>
              <circle cx={x + 22} cy={y + e.tam * 0.6} r={22} fill="var(--tinta)" />
              <text x={x + 22} y={y + e.tam * 0.6 + 10} fontSize={29} textAnchor="middle" fill="var(--fondo)">
                {p.n}
              </text>
              <Renglones x={x + 58} y={y + e.tam * 0.96} tam={e.tam} r={e.renglones} />
              <T x={x} y={y + e.renglones.length * e.tam * 1.12 + tam * 0.92} tam={tam} clase="cifra" tenue={p.texto === null}>
                {cifra}
              </T>
            </g>
          );
        }
        const y = y0 + (g.vertical ? i * altoFila + altoFila * 0.5 : 26);
        const tam = g.vertical ? 40 : 34;
        const wCifra = 260;
        const e = encaja(rotulo(`fila:${p.id}`), g.vertical ? g.zona.w - 60 - wCifra : wC - 70, tam, 1, l);
        return (
          <g key={p.id} opacity={alfa}>
            <circle cx={x + 22} cy={y} r={22} fill="var(--tinta)" />
            <text x={x + 22} y={y + 10} fontSize={29} textAnchor="middle" fill="var(--fondo)">
              {p.n}
            </text>
            <T x={x + 58} y={y + tam * 0.36} tam={e.tam}>
              {e.renglones[0]}
            </T>
            <T x={g.vertical ? g.zona.x + g.zona.w : x + 58} y={g.vertical ? y + tam * 0.36 : y + tam * 1.6} tam={tam * 1.12} ancla={g.vertical ? "end" : "start"} clase="cifra" tenue={p.texto === null}>
              {p.texto ?? textos.sinDato}
            </T>
          </g>
        );
      })}
    </g>
  );
};

const Due: FC<Props<Duelo>> = ({ g, f, l, rotulo, textos, recto }) => {
  const r = duelo(g, f, l, rotulo);
  const entra = llega((f - nace(g)) / 14);
  return (
    <g opacity={entra}>
      {r.nombres.map((e, n) => {
        const x = n ? g.zona.x + g.zona.w : g.zona.x;
        return (
          <g key={n}>
            <rect x={n ? r.medio + 3 : g.zona.x} y={g.zona.y} width={r.mitad} height={12} fill={tono(n)} />
            <Renglones x={x} y={g.zona.y + 12 + e.tam * 1.1} tam={e.tam} r={e.renglones} ancla={n ? "end" : "start"} />
          </g>
        );
      })}
      {r.rondas.map((q) => {
        const { y, h } = q.lados[0].barra;
        return (
          <g key={q.id}>
            {/* Las rondas que faltan se anuncian apagadas; el centro de todas está a la vista. */}
            <Renglones x={r.medio} y={q.yTexto - (q.nombre.renglones.length - 1) * q.nombre.tam * 1.12} tam={q.nombre.tam} r={q.nombre.renglones} ancla="middle" tenue alfa={0.75 + 0.25 * q.alfa} />
            <rect x={r.medio - 1.5} y={y} width={3} height={h + 6} fill="var(--eje)" opacity={0.4 + 0.6 * q.alfa} />
            {(q.alfa > 0 ? q.lados : []).map((s, n) => {
              const x = n ? g.zona.x + g.zona.w : g.zona.x;
              const t = q.tam * 1.25;
              return (
                <g key={n} opacity={q.alfa}>
                  <Barra {...s.barra} r={recto ? 0 : 6} izquierda={!n} fill={tono(n)} />
                  <T x={x + (n ? -1 : 1) * (s.gana ? t * 0.95 : 0)} y={q.yTexto} tam={t} ancla={n ? "end" : "start"} tenue={!s.gana} clase="cifra">
                    {s.texto ?? textos.sinDato}
                  </T>
                  {s.gana ? (
                    <path
                      d={`M${x + (n ? -t * 0.72 : t * 0.05)},${q.yTexto - t * 0.36}l${t * 0.22},${t * 0.24}l${t * 0.42},${-t * 0.5}`}
                      fill="none"
                      stroke={tono(n)}
                      strokeWidth={t * 0.14}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pathLength={1}
                      strokeDasharray="1 1"
                      strokeDashoffset={1 - llega((q.va - 26) / 10)}
                      opacity={q.va > 26 ? 1 : 0}
                    />
                  ) : null}
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
};

const Par: FC<Props<Partes>> = ({ g, f, l, rotulo }) => {
  const r = partes(g, f, l, rotulo);
  const entra = llega((f - nace(g)) / 20);
  const c = r.columna;
  return (
    <g>
      <T x={r.total.x} y={r.total.y} tam={encaja(r.total.texto, g.zona.w, r.total.tam, 1, l).tam} alfa={entra} clase="cifra">
        {r.total.texto}
      </T>
      {r.abre < 1 ? <rect x={c.x} y={c.y + c.h * (1 - entra)} width={c.w} height={c.h * entra} fill="var(--neutro2)" /> : null}
      {r.abre > 0
        ? r.trozos.map((t, i) => (
            <rect key={t.id} x={t.x} y={t.y} width={t.w} height={t.h} fill={t.color >= 0 ? tono(t.color) : i % 2 ? "var(--neutro2)" : "var(--neutro)"} opacity={t.alfa * tope(r.abre * 2)} />
          ))
        : null}
      {r.rotulos.map((q) => {
        const alto = q.enLinea ? q.y - (q.renglones.length * q.tam * 1.12) / 2 + q.tam * 0.92 : q.y - q.h / 2 + q.tam;
        const yG = q.enLinea ? q.y : alto + q.tam * 0.55;
        return q.alfa > 0 ? (
          <g key={q.id} opacity={q.alfa}>
            <path d={`M${q.desde[0] + 8},${q.desde[1]}h18L${q.x - 34},${yG}h18`} fill="none" stroke="var(--tinta2)" strokeWidth={2} />
            <Renglones x={q.x} y={alto} tam={q.tam} r={q.renglones} />
            <text x={q.enLinea ? q.x + q.w : q.x} y={q.enLinea ? q.y + q.tamCifra * 0.36 : alto + (q.renglones.length - 1) * q.tam * 1.12 + q.tamCifra * 1.08} textAnchor={q.enLinea ? "end" : "start"} fontSize={q.tamCifra} className="cifra" fill="var(--tinta)">
              {q.cifra}
              {q.por ? <tspan fill="var(--tinta2)">{`  ${q.por}`}</tspan> : null}
            </text>
          </g>
        ) : null;
      })}
    </g>
  );
};

const Tir: FC<Props<Tira>> = ({ g, f, l, rotulo }) => {
  const r = tira(g, f, l, rotulo);
  return (
    <g opacity={llega((f - nace(g)) / 14)}>
      <rect x={r.eje.x0} y={r.eje.y} width={r.eje.x1 - r.eje.x0} height={3} fill="var(--eje)" />
      <rect x={r.eje.cero - 1.5} y={r.eje.y - 12} width={3} height={24} fill="var(--eje)" />
      {[...r.puntos].reverse().map((o) => (
        <circle key={o.id} cx={o.x} cy={o.y} r={o.r * o.alfa * (o.color >= 0 ? 1.35 : 1)} fill={tono(o.color)} stroke="var(--fondo)" strokeWidth={2.5} />
      ))}
      {r.rotulos.map((q) => (
        <g key={q.id} opacity={q.alfa}>
          <Renglones x={q.x} y={q.y + q.tam} tam={q.tam} r={q.renglones} tenue />
          <T x={q.x} y={q.y + q.tam + (q.renglones.length - 1) * q.tam * 1.12 + r.tam * 1.2} tam={r.tam} clase="cifra">
            {q.cifra}
          </T>
        </g>
      ))}
    </g>
  );
};

const Sil: FC<Props<Silueta>> = ({ g, f, recto }) => (
  <>
    {silueta(g, f).map((q) => (
      <rect key={q.id} x={q.x} y={q.y} width={q.w} height={q.h} rx={recto ? 0 : 6} fill={tono(q.color)} />
    ))}
  </>
);

const FORMAS = { ranking: Rank, linea: Lin, tamanos: Tam, mapa: Map_, duelo: Due, partes: Par, tira: Tir, silueta: Sil } as unknown as Record<Grafico["forma"], FC<Props<Grafico>>>;

/** El periodo en grande y su pista, mientras los datos corren. */
const Reloj: FC<{ g: Grafico; f: number }> = ({ g, f }) => {
  const r = g.reloj;
  if (!r) return null;
  const p = posicionConPausas(g.marcas, f);
  const [a, b] = [g.marcas[0].p, g.marcas[g.marcas.length - 1].p];
  const k = b > a ? (p - a) / (b - a) : 1;
  return (
    <g opacity={llega((f - nace(g)) / 12)}>
      <text x={r.x} y={r.y} fontSize={r.tam} textAnchor={r.derecha ? "end" : "start"} className="reloj" fill="var(--tinta)">
        {g.periodos[cercano(p)] ?? ""}
      </text>
      <rect x={r.pista.x} y={r.pista.y} width={r.pista.w} height={6} fill="var(--raya)" />
      <rect x={r.pista.x} y={r.pista.y} width={r.pista.w * k} height={6} fill="var(--c0)" />
    </g>
  );
};

export const Grafica: FC<Props<Grafico> & { ancho: number; alto: number }> = ({ ancho, alto, ...p }) => {
  const F = FORMAS[p.g.forma];
  return F ? (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} className="da-grafica">
      <F {...p} />
      <Reloj g={p.g} f={p.f} />
    </svg>
  ) : null;
};
