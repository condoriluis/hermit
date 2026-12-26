"""graficas.py — cómo se cuenta un puesto: su tamaño, su cifra, su mapa, su antes, cómo es por dentro, su detalle, su foto y su clip.

Cada función recibe el momento (`puestos.Cuadro`), sus archivos de `public/` y lo que sabe el top (`extra`). Todas van sobre el
lugar del puesto, a todo el cuadro (`Cuadro.lugar`), y sin recuadro: la gráfica se dibuja encima, a la manera de su mundo
(`Cuadro.marco`). Lo que se nombra después está desde el principio, en contorno, y se enciende con su palabra.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa puestos.py
sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
from comp import esc, fr  # noqa: E402
from cuerpo import Taller, estrato_de  # noqa: E402
from formas import Forma, dibujada, forma  # noqa: E402
from globo import Globo  # noqa: E402
from hechos import contiene  # noqa: E402
from ranking import numero  # noqa: E402

CUADRO = 1 / 30
# Lo que gira sobre su eje, de pie, y no como una rueda.
DE_PIE = {"lente", "lampara"}
# Lo que llega a su sitio en vez de aparecer, y desde qué lado: 1, por la izquierda.
LLEGAN = {"persona": 1, "auto": -1, "bus": 1, "tren": 1, "barco": 1, "avion": -1}
Caja = tuple[float, float, float, float]


def _rotulos(o, cosas: list[tuple[str, str, Caja, str, float]], pieza: str = "tarjeta", tam: int = 46, justo: str = "flex-start") -> None:
    """Los nombres y las medidas de un dibujo, cada par una capa en su sitio del cuadro: (nombre, medida, caja, alineado, segundo)."""
    tam = round(tam * o.rot)
    for nombre, medida, caja, alinea, t in cosas:
        html, i1 = o.el("pst-rotulo", nombre, tam, caja[2], 2 if caja[3] > 130 * o.rot else 1)
        ids = [i1]
        if medida:
            m, i2 = o.el("pst-medida", medida, tam + 6, caja[2], 1)
            html, ids = html + m, [i1, i2]
        o.bloque(html, caja, 6, pieza, alinea=alinea, justo=justo, clase="pst-rotulos")
        o.salen(ids, t, 0.08, 20)


def _cosa(o, t: Taller, f: Forma, caja: Caja, material: str, cuando: float, espera: bool = True, brilla: bool = False) -> str:
    """Una cosa con cuerpo que se enciende a los `cuando` segundos; hasta entonces, si `espera`, se ve su contorno."""
    i = o.c.uid("cosa")
    o.prende(i, caja[0] + caja[2] / 2, caja[1] + caja[3] / 2, cuando)
    return (_espera(o, t, f, caja) if espera else "") + t.pieza(f, caja, material, i, brilla=brilla)


def _espera(o, t: Taller, f: Forma, caja: Caja, cuando: float = 0.0) -> str:
    """El contorno de lo que falta por decir. En la lámina no es un hueco: es la tinta, que se dibuja sola antes que el color."""
    if o.nombre_mundo != "lamina":
        return t.contorno(f, caja)
    i = o.c.uid("tinta")
    o.traza(i, cuando, min(1.1, o.dura * 0.3), "power1.inOut")
    return t.contorno(f, caja, i)


# ------------------------------------------------------------------------------------------------------------------- la escala


def escala(o, srcs: list, extra: dict) -> None:
    """Lo que mide, al lado de algo que cualquiera ha visto, dibujados a la misma escala. La cámara sale de lo más chico y se
    aleja hasta que cabe lo más grande."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    cosas = sorted(d["cosas"], key=lambda c: c["mide"])
    if d.get("eje") == "largo" and len(cosas) == 2 and 4 <= cosas[1]["mide"] / cosas[0]["mide"] <= 40 and o.dura >= 4:
        return _recorre(o, d, cosas)
    {"alto": _de_pie, "largo": _a_lo_largo, "area": _en_area}[d.get("eje", "alto")](o, d, cosas, caja)
    o.explica(d["que"], texto)


def _con_unidad(d: dict, c: dict) -> str:
    return f"{numero(c['mide'])} {d.get('unidad') or ''}".strip()


def _suya(c: dict) -> str:
    return c.get("material") or ("otro" if c.get("conocida") else "acento")


def _en_area(o, d: dict, cosas: list[dict], caja: Caja) -> None:
    """Círculos con el área de su valor, apoyados en el mismo punto: el chico dentro del grande."""
    o.marco(caja)
    X, Y, w, h = dentro_ = o.dentro(caja)
    t = Taller(o.c.uid, o.datos["aspecto"])
    entran = dict(zip(map(id, cosas), o.compas([f"{c['nombre']} {numero(c['mide'])}" for c in cosas], 0.15, 0.4)))
    disco = forma("disco")
    R = min(h - 20, w * 0.6) / 2
    cx, piso = R, h - 10
    dib, rot, antes = "", [], None
    for n, c in enumerate(reversed(cosas)):
        r = R * math.sqrt(c["mide"] / cosas[-1]["mide"])
        dib += _cosa(o, t, disco, (cx - r, piso - 2 * r, 2 * r, 2 * r), _suya(c), entran[id(c)])
        y = max(piso - 2 * r + 30, (antes or -999) + 150 * o.rot)
        y = min(y, h - 60 - 140 * o.rot * (len(cosas) - 1 - n))
        antes = y
        alto_punto = min(max(y, piso - 2 * r + 4), piso - 6)
        borde = cx + math.sqrt(max(0.0, r * r - (piso - r - alto_punto) ** 2))
        dib += f'<path class="pst-guia" d="M{borde:.0f} {alto_punto:.0f}L{2 * R + 20:.0f} {y:.0f}H{2 * R + 40:.0f}"/>'
        rot.append((c["nombre"], _con_unidad(d, c), (X + 2 * R + 56, Y + y - 32, w - 2 * R - 60, 126 * o.rot), "flex-start", entran[id(c)] + 0.15))
    o.pinta(t, dib, dentro_)
    _rotulos(o, rot, tam=44)


def _a_lo_largo(o, d: dict, cosas: list[dict], caja: Caja) -> None:
    """Una debajo de otra, con el mismo principio."""
    o.marco(caja)
    X, Y, w, h = dentro_ = o.dentro(caja)
    t = Taller(o.c.uid, o.datos["aspecto"])
    entran = dict(zip(map(id, cosas), o.compas([f"{c['nombre']} {numero(c['mide'])}" for c in cosas], 0.15, 0.4)))
    renglon = 100
    altos = [dibujada(c).alto / dibujada(c).ancho * c["mide"] for c in cosas]
    k = min((w - 20) / cosas[-1]["mide"], (h - (renglon + 40) * len(cosas)) / sum(altos))
    junta = (h - sum(a * k + renglon for a in altos)) / len(cosas)
    arriba, dib = 0.0, ""
    for c, a in zip(cosas, altos):
        f, largo, suyo = dibujada(c), c["mide"] * k, a * k
        y = arriba + junta * 0.5
        piso = y + renglon + suyo
        arriba += suyo + renglon + junta
        dib += _cosa(o, t, f, (0, piso - suyo, largo, suyo), _suya(c), entran[id(c)])
        dib += f'<path class="pst-cota" d="M0 {piso + 16:.0f}H{largo:.0f}M0 {piso + 6:.0f}v20M{largo:.0f} {piso + 6:.0f}v20"/>'
        a_, i1 = o.el("pst-rotulo", c["nombre"], 46, w * 0.56, 1)
        b_, i2 = o.el("pst-medida", _con_unidad(d, c), 52, w * 0.4, 1)
        o.bloque(f'<div class="pst-fila">{a_}{b_}</div>', (X, Y + y, w, 80), 6, "tarjeta", clase="pst-rotulos")
        o.salen([i1, i2], entran[id(c)] + 0.05, 0.08, 20)
    o.pinta(t, dib, dentro_)


def _recorre(o, d: dict, cosas: list[dict]) -> None:
    """A todo el cuadro: la cámara empieza pegada a la chica y recorre la grande, poniendo una detrás de otra y contándolas; al
    final se aleja y se ven todas a la vez."""
    chica, grande = cosas
    X, w, h = (60, 960, 1920) if o.v else (90, 1740, 1080)
    dentro_ = (X, 0, w, h)
    t = Taller(o.c.uid, o.datos["aspecto"])
    k, veces = w / grande["mide"], grande["mide"] / chica["mide"]
    fg, fc = dibujada(grande), dibujada(chica)
    ag, uno = w * fg.alto / fg.ancho, chica["mide"] * k
    ac = uno * fc.alto / fc.ancho
    n = math.ceil(veces - 0.05)
    piso = 1010 if o.v else 740
    cerca = max(1.3, min(w * (0.4 if o.v else 0.24) / uno, (180 if o.v else 160) / ac))
    cam = o.c.uid("cam")
    dib = t.pieza(fg, (0, piso - ag, w, ag), _suya(grande)) + f'<path class="pst-piso" d="M{-w:.0f} {piso:.0f}H{3 * w:.0f}"/>'
    entra = max(0.1, o.dicho(f"{chica['nombre']} {numero(chica['mide'])}", 0.3))
    viaja = max(1.6, min(3.6, o.dura - o.entra - entra - 2.4))
    empieza = min(entra + 0.5, max(0.2, o.dura - o.entra - viaja - 1.9))
    ids = []
    # Si tarda en nombrarse la chica, la cámara va por la grande hasta su punta y ahí cae la primera.
    llega = min(entra, empieza - 0.3) if entra > 1.2 else 0.0
    for j in range(n):
        i = o.c.uid("cabe")
        ancho = uno * min(1.0, veces - j)
        cp = o.c.uid("cp")
        t.dentro.append(f'<clipPath id="{cp}"><rect x="{uno * j:.1f}" y="{piso:.0f}" width="{ancho:.1f}" height="{ac + 20:.0f}"/></clipPath>')
        dib += f'<g clip-path="url(#{cp})">{t.pieza(fc, (uno * j, piso + 5, uno, ac), chica.get("material", "planta"), i, canto=False)}</g>'
        cuando = llega if j == 0 else empieza + viaja * (j / n)
        ids.append(cuando)
        if j or llega:
            o.a_(f"#{i}", "opacity:0", "opacity:1", o.entra + cuando, 0.1, "none")
            o.suena(cuando, "click_1", 0.13)
    o.pinta(t, f'<g id="{cam}">{dib}</g>', dentro_)
    pasos = "steps(12)" if o.nombre_mundo == "arcade" else "none"
    y_de = lambda z: piso * (1 - z)
    fin = min(0.0, w * 0.8 - w * cerca)
    ini = o.t0 + o.entra + empieza
    # El origen se dice una vez, con la cámara quieta: puesto otra vez a medio viaje, GSAP lo recalcula y saca todo del cuadro.
    origen = "" if llega else ',svgOrigin:"0 0"'
    if llega:
        o.c.at(f'tl.fromTo("#{cam}",{{scale:{cerca:.3f},x:{w * 0.45 - w * cerca * 0.5:.0f},y:{y_de(cerca):.0f},svgOrigin:"0 0"}},{{scale:{cerca:.3f},x:{w * 0.12:.0f},y:{y_de(cerca):.0f},duration:{o.entra + llega:.4f},ease:"{pasos if pasos != "none" else "sine.inOut"}"}},{fr(o.t0):.4f});')
    o.c.at(f'tl.fromTo("#{cam}",{{scale:{cerca:.3f},x:{w * 0.12:.0f},y:{y_de(cerca):.0f}{origen}}},{{scale:{cerca:.3f},x:{fin:.0f},y:{y_de(cerca):.0f},duration:{viaja:.4f},ease:"{pasos}"{",immediateRender:false" if llega else ""}}},{fr(ini):.4f});')
    o.c.at(f'tl.fromTo("#{cam}",{{scale:{cerca:.3f},x:{fin:.0f},y:{y_de(cerca):.0f}}},{{scale:1,x:0,y:0,duration:1,ease:"{"steps(10)" if pasos != "none" else "power3.inOut"}",immediateRender:false}},{fr(ini + viaja + 0.1):.4f});')
    o.suena(empieza + viaja, "riser_1", 0.12)
    # Lo alto se pierde en el suelo del mundo antes de llegar a las letras.
    o.capa('<div class="pst-bruma"></div>', 5)
    # La cuenta, en grande, y al final cuántas son.
    letra = {"cartel": 190, "plano": 200, "arcade": 110}.get(o.nombre_mundo, 160)
    sitio = (X + w - 320, 240 if o.v else 60, 320, 230)
    cuenta = [o.el("pst-cifra pst-cuenta", str(j + 1), letra, 320, 1, titulo=True, estilo="position:absolute;right:0;top:0;") for j in range(n)]
    o.bloque("".join(a for a, _ in cuenta), sitio, 6, "adorno", alinea="flex-end")
    for j, (_, i) in enumerate(cuenta):
        va = ids[j] + o.entra
        o.c.at(f'tl.set("#{i}",{{autoAlpha:0}},{o.t0:.4f});' if j else f'tl.set("#{i}",{{autoAlpha:{0 if llega else 1}}},{o.t0:.4f});')
        if j or llega:
            o.c.at(f'tl.set("#{i}",{{autoAlpha:1}},{fr(o.t0 + va):.4f});')
        if j < n - 1:
            o.c.at(f'tl.set("#{i}",{{autoAlpha:0}},{fr(o.t0 + o.entra + ids[j + 1]):.4f});')
    ancho = 840
    for c, y, t_ in ((chica, 1212 if o.v else 250, llega + 0.05), (grande, 1118 if o.v else 345, empieza + viaja + 0.5)):
        a_, i1 = o.el("pst-rotulo", c["nombre"], round(48 * o.rot), ancho * 0.6, 1)
        b_, i2 = o.el("pst-medida", _con_unidad(d, c), round(52 * o.rot), ancho * 0.36, 1)
        o.bloque(f'<div class="pst-fila pst-junto">{a_}{b_}</div>', (100, y, ancho, 86 * o.rot), 6, "tarjeta", clase="pst-rotulos")
        o.salen([i1, i2], t_, 0.08, 20)
    if o.v:
        html, i = o.frase(d["que"], 600, 210, 3)
        o.bloque(html, (80, 256, 640, 230), 7, justo="flex-start")
        o.salen([i], 0.05)
    else:
        html, i = o.frase(d["que"], 1100, 110, 1)
        o.bloque(html, (100, 140, 1100, 100), 7, justo="flex-start")
        o.salen([i], 0.05)


def _en_fila(o, t: Taller, c: dict, cajas: list[Caja], desde: float, f: Forma) -> str:
    """La cosa chica, una tras otra hasta completar la grande."""
    fuera = ""
    dura = min(1.3, max(0.3, o.dura - o.entra - desde - 0.7))
    for j, (x, y, w, h) in enumerate(cajas):
        i = o.c.uid("fila")
        fuera += t.pieza(f, (x, y, w, h), _suya(c), i, canto=False)
        o.a_(f"#{i}", "opacity:0", "opacity:1", o.entra + desde + dura * j / len(cajas), 0.08, "none")
    return fuera


def _de_pie(o, d: dict, cosas: list[dict], caja: Caja) -> None:
    """Una al lado de otra, en el mismo suelo. La cámara empieza en la más chica y se aleja al nombrar la siguiente."""
    o.marco(caja)
    X, Y, w, h = dentro_ = o.dentro(caja)
    t = Taller(o.c.uid, o.datos["aspecto"])
    piso, techo = h - 118 * o.rot - 10, 10
    chica, grande = cosas[0], cosas[-1]
    anchos = [dibujada(c).ancho / dibujada(c).alto * c["mide"] for c in cosas]
    # Cada una con el ancho de su nombre.
    minimos = [max(220.0, o.ancho_de(c["nombre"], 44 * o.rot) + 30) for c in cosas]
    sobra = sum(minimos) + 20 * len(cosas) - w
    minimos = [m - max(0.0, sobra) / len(cosas) - 0.1 for m in minimos]
    k = (piso - techo) / grande["mide"]
    while sum(max(a * k, m) for a, m in zip(anchos, minimos)) + 20 * len(cosas) > w:
        k *= 0.97
    columnas = [max(a * k, m) for a, m in zip(anchos, minimos)]
    libre = (w - sum(columnas)) / (len(cosas) + 1)
    x, sitios = libre, []
    for a, cw in zip(anchos, columnas):
        sitios.append((x + cw / 2, a * k))
        x += cw + libre
    # Cuándo se nombra cada una; la cámara llega con su palabra.
    aleja = min(1.2, o.dura * 0.28)
    entran = [0.05]
    for c in cosas[1:]:
        entran.append(max(entran[-1] + 0.5, o.dicho(f"{c['nombre']} {numero(c['mide'])}", entran[-1] + 0.9)))
    ultima = o.dura - o.entra - aleja - 0.9
    if entran[-1] > ultima:
        entran = [e * max(0.35, ultima) / entran[-1] for e in entran]
    dib, rot = "", []
    for n, (c, (cx, ww)) in enumerate(zip(cosas, sitios)):
        alto = c["mide"] * k
        dib += _cosa(o, t, dibujada(c), (cx - ww / 2, piso - alto, ww, alto), _suya(c), entran[n] if n else 0.0)
        rot.append((c["nombre"], _con_unidad(d, c), (X + cx - columnas[n] / 2, Y + piso + 12, columnas[n], 126 * o.rot), "center", 0.1 if not n else entran[n] + aleja * 0.6))
    # La más chica, una encima de otra hasta la punta de la más grande: así se ve cuántas caben.
    suyo, veces = chica["mide"] * k, int(grande["mide"] / chica["mide"])
    if suyo < 110 and 3 <= veces <= 60:
        f = dibujada(chica)
        sw = anchos[0] * k
        cx = sitios[-1][0] - sitios[-1][1] / 2 - sw / 2 - 26
        dib += _en_fila(o, t, chica, [(cx - sw / 2, piso - suyo * (j + 1), sw, suyo) for j in range(veces)], entran[-1] + aleja + 0.25, f)
    g, ic = o.c.uid("cam"), o.c.uid("cota")
    cx = min(w - 6, sitios[-1][0] + sitios[-1][1] / 2 + 34)
    alto = grande["mide"] * k
    cota = f"M{cx:.0f} {piso:.0f}V{piso - alto:.0f}M{cx - 14:.0f} {piso:.0f}H{cx + 14:.0f}M{cx - 14:.0f} {piso - alto:.0f}H{cx + 14:.0f}"
    # Lo que la cámara todavía tiene lejos no se mete en las letras.
    recorte = o.c.uid("rec")
    dib = (f'<clipPath id="{recorte}"><rect x="-80" y="-2000" width="{w + 160:.0f}" height="4000"/></clipPath>'
           f'<g clip-path="url(#{recorte})"><g id="{g}">{dib}<path class="pst-piso" d="M{-3 * w:.0f} {piso:.0f}H{4 * w:.0f}"/></g></g>'
           f'<path class="pst-cota" id="{ic}" pathLength="1" d="{cota}"/>')
    o.pinta(t, dib, dentro_)
    curva = "steps(12)" if o.nombre_mundo == "arcade" else "power3.inOut"
    cerca = [max(1.0, min(40.0, (piso - techo) * 0.8 / (c["mide"] * k))) for c in cosas[:-1]] + [1.0]
    n = 0
    while n < len(cosas) - 1:
        # Dos que se nombran casi a la vez van en el mismo viaje: dos seguidos se pisarían y la cámara se pierde.
        va, n = n, n + 1
        sale_ = entran[n]
        while n < len(cosas) - 1 and entran[n + 1] - entran[n] < aleja + 0.1:
            n += 1
        a, b = cerca[va], cerca[n]
        # Se queda mirando a una y se aleja hasta que entra la siguiente; la última toma es la de todas.
        (ox, _), (fx, _) = sitios[va], sitios[n] if n < len(cosas) - 1 else (0.0, 0.0)
        de, a_ = (ox * (1 - a), piso * (1 - a)), (fx * (1 - b), piso * (1 - b))
        cuando = o.t0 + o.entra + sale_ - 0.15
        origen = "" if va else ',svgOrigin:"0 0"'
        o.c.at(f'tl.fromTo("#{g}",{{scale:{a:.3f},x:{de[0]:.1f},y:{de[1]:.1f}{origen}}},{{scale:{b:.3f},x:{a_[0]:.1f},y:{a_[1]:.1f},'
               f'duration:{aleja:.4f},ease:"{curva}"{",immediateRender:false" if va else ""}}},{fr(cuando):.4f});')
        o.suena(sale_ - 0.15, "riser_1", 0.10)
    o.traza(ic, entran[-1] + aleja * 0.8, 0.5)
    _rotulos(o, rot, tam=44)


# -------------------------------------------------------------------------------------------------------------------- la cifra


def cifra(o, srcs: list, extra: dict) -> None:
    """Un número y lo que quiere decir, dibujado con cosas que se pueden contar o con escalones."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    o.marco(caja)
    (_serie if "serie" in d else _cuenta)(o, d, o.dentro(caja))
    letra = {"cartel": 210, "plano": 220, "lamina": 150, "arcade": 116, "revista": 160}[o.nombre_mundo]
    valor, iv = o.el("pst-cifra", d["valor"], min(letra, 98) if o.v else letra, texto[2], 1 if o.v else 2, titulo=True, minima=70)
    html, i = o.el("pst-que", d["que"], 46 if o.v else 56, texto[2], 2 if o.v else 5)
    o.bloque(valor + html, texto, 6, justo="center", clase="pst-explica pst-junta")
    o.salen([iv, i], 0.02, 0.18)


def _cuenta(o, d: dict, caja: Caja) -> None:
    """Tantas cosas como dice la cifra; si es una parte, las demás se quedan apagadas."""
    X, Y, w, h = caja
    t = Taller(o.c.uid, o.datos["aspecto"])
    f = forma(d.get("forma") or "disco")
    llena = min(1.6, o.dura * 0.45)
    empieza = min(o.dicho(d["valor"], 0.15), max(0.15, o.dura - o.entra - llena - 0.9))
    n = d["partes"][1] if "partes" in d else math.ceil(d.get("cuantas") or d["veces"])
    # Cada una en su celda, de la proporción de lo que se dibuja: un autobús va acostado y una persona, de pie.
    prop = max(0.42, min(3.6, f.ancho / f.alto))
    # Lo que se cuenta va al lado de uno solo; si es ancho, debajo.
    if d.get("forma") in LLEGAN:
        prop = f.ancho / f.alto
    apila = "veces" in d and prop > 1.3
    y0, hh = (h * 0.24, h * 0.76) if apila else (0, h)
    x0, ww = (w * 0.27, w * 0.73) if "veces" in d and not apila else (0, w)
    cabe_en = lambda c: min(ww / c / prop, hh / math.ceil(n / c), 420)
    columnas = max(range(1, n + 1), key=cabe_en)
    # Las personas, de pie en el mismo suelo, si caben en una fila o en dos.
    if d.get("forma") == "persona" and "veces" not in d and n <= 16:
        columnas = n if ww / n >= 84 else math.ceil(n / 2)
    lado = cabe_en(columnas)
    if "veces" in d:
        lado = min(lado, h * 0.2 if apila else w * 0.24 / prop)
    filas = math.ceil(n / columnas)
    # Lo que sobra se reparte entre ellas: llenan su sitio.
    px, py = min(ww / columnas, lado * prop * 1.5), min(hh / filas, lado * 1.5)
    ox, oy = x0 + (ww - px * columnas) / 2, y0 + (hh - py * filas) / 2
    una = lambda cx, cy: (cx - lado * prop * 0.45, cy - lado * 0.45, lado * prop * 0.9, lado * 0.9)
    dib = ""
    if "veces" in d:
        # La medida con que se cuenta: uno solo, del mismo tamaño que cada uno de los otros.
        cx, cy = (w / 2, h * 0.105) if apila else (w * 0.12, h / 2)
        raya = f"M0 {h * 0.225:.0f}H{w:.0f}" if apila else f"M{w * 0.25:.0f} 0V{h:.0f}"
        dib += _cosa(o, t, f, una(cx, cy), "otro", 0.0, espera=False) + f'<path class="pst-cota" d="{raya}"/>'
    sobra = d["veces"] - math.floor(d["veces"]) if "veces" in d else 0
    for j in range(n):
        cx, cy = ox + px * (j % columnas + 0.5), oy + py * (j // columnas + 0.5)
        caja_ = una(cx, cy)
        # Las personas no son un sello: una de cada dos mira al otro lado.
        otra = (lambda g: f'<g transform="translate({2 * cx:.1f} 0) scale(-1 1)">{g}</g>') if d.get("forma") == "persona" and j % 2 else (lambda g: g)
        # Todas están desde el primer cuadro, en contorno: la gráfica nunca es una pauta vacía.
        dib += otra(t.contorno(f, caja_, o.c.uid("tinta") if o.nombre_mundo == "lamina" else ""))
        if "partes" in d and j >= d["partes"][0]:
            continue
        i = o.c.uid("u")
        pieza_ = otra(t.pieza(f, caja_, "acento", i))
        if sobra and j == n - 1:
            r = o.c.uid("rec")
            pieza_ = f'<clipPath id="{r}"><rect x="{caja_[0]:.1f}" y="{caja_[1]:.1f}" width="{caja_[2] * sobra:.1f}" height="{lado:.1f}"/></clipPath><g clip-path="url(#{r})">{pieza_}</g>'
        if d.get("forma") in LLEGAN:
            # Llega andando o rodando a su sitio, por el lado hacia el que mira.
            g, viene = o.c.uid("lle"), (ww + caja_[2]) * LLEGAN[d["forma"]] * (0.45 if d["forma"] == "persona" else 1)
            pieza_ = f'<g id="{g}">{pieza_}</g>'
            o.a_(f"#{g}", f"x:{-viene:.0f},opacity:0", "x:0,opacity:1", o.entra + empieza + llena * j / n, 0.7, "steps(8)" if o.nombre_mundo == "arcade" else "power3.out")
        else:
            o.prende(i, cx, cy, empieza + llena * j / n)
        dib += pieza_
    if d.get("forma") in LLEGAN:
        dib = "".join(f'<path class="pst-piso" d="M{x0 - 30:.0f} {una(0, oy + py * (m + 0.5))[1] + lado * 0.9 + 3:.0f}H{x0 + ww + 30:.0f}"/>' for m in range(filas)) + dib
        orilla = o.c.uid("orilla")
        dib = f'<clipPath id="{orilla}"><rect x="-40" y="-40" width="{w + 80:.0f}" height="{h + 80:.0f}"/></clipPath><g clip-path="url(#{orilla})">{dib}</g>'
    o.pinta(t, dib, caja)


def _serie(o, d: dict, caja: Caja) -> None:
    """Escalones desde cero. Los que faltan se ven en contorno, y cada uno se llena cuando se dice."""
    X, Y, w, h = caja
    t = Taller(o.c.uid, o.datos["aspecto"])
    serie = [(str(e), float(v)) for e, v in d["serie"]]
    tope, paso = max(v for _, v in serie), w / len(serie)
    piso, techo = h - 74 * o.rot, 72 * o.rot
    ancho = paso * 0.8
    dib, rot = "", []
    entran = o.compas([numero(v) for _, v in serie], 0.15, min(1.6, o.dura * 0.45) / len(serie), orden=True, espera=True)
    # Mientras no se dice la primera, suben los contornos, de a uno.
    antes = min(max(0.5, entran[0] - 0.2), 2.4) / len(serie)
    for j, (e, v) in enumerate(serie):
        alto, x, i = max(8.0, (piso - techo) * v / tope), paso * j + paso * 0.1, o.c.uid("u")
        f, sitio = Forma(ancho, alto, f"M0 0H{ancho:.1f}V{alto:.1f}H0Z"), (x, piso - alto, ancho, alto)
        sube = o.c.uid("sube")
        o.crece(sube, x, piso, antes * j, 0.5, "scaleY")
        dib += f'<g id="{sube}">{_espera(o, t, f, sitio)}</g>' + t.pieza(f, sitio, "acento" if j == len(serie) - 1 else "otro", i)
        o.crece(i, x, piso, entran[j], 0.55, "scaleY")
        for texto_, clase_, y, t_ in ((numero(v), "pst-medida", piso - alto - 70 * o.rot, entran[j] + 0.25), (e, "pst-rotulo", piso + 12, 0.1)):
            html, i2 = o.el(clase_, texto_, round(50 * o.rot), paso - 8, 1)
            o.bloque(html, (X + paso * j + 4, Y + y, paso - 8, 62 * o.rot), 6, "texto", alinea="center", justo="center", clase="pst-rotulos")
            o.salen([i2], t_, y=12)
    o.pinta(t, dib + f'<path class="pst-piso" d="M0 {piso}H{w:.0f}"/>', caja)


# --------------------------------------------------------------------------------------------------------------------- el mapa


def mapa(o, srcs: list, extra: dict) -> None:
    """El globo gira hasta el lugar y se acerca."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    _, _, w, h = caja
    R = min(w, h) * 0.47
    g = Globo(d["lon"], d["lat"], R)
    giro = g.giro(14)
    px, py, _ = g.punto(g.lon, g.lat)
    ox, oy = w / 2 - R, h / 2 - R
    ids = [o.c.uid("g") for _ in giro]
    cam, quieto, pin, onda = (o.c.uid(x) for x in ("cam", "llega", "pin", "onda"))
    cuadros = "".join(f'<path class="pst-tierra pst-giro" id="{i}" d="{t}"/>' for i, t in zip(ids, giro))
    luz = o.c.uid("deg")
    dibujo = (f'<defs><radialGradient id="{luz}" cx="0.36" cy="0.3" r="0.75"><stop offset="0.35" stop-color="#000" stop-opacity="0"/>'
              f'<stop offset="1" stop-color="#000" stop-opacity="0.42"/></radialGradient></defs>'
              f'<g transform="translate({ox:.1f} {oy:.1f})"><g id="{cam}"><circle class="pst-mar" cx="{R:.0f}" cy="{R:.0f}" r="{R:.0f}"/>'
              f'<path class="pst-meridianos" d="{g.red}"/>{cuadros}'
              f'<g id="{quieto}"><path class="pst-tierra" d="{g.tierra}"/><path class="pst-pais" d="{g.pais}"/></g>'
              f'<circle cx="{R:.0f}" cy="{R:.0f}" r="{R:.0f}" fill="url(#{luz})"/><circle class="pst-borde" cx="{R:.0f}" cy="{R:.0f}" r="{R:.0f}"/></g>'
              f'<circle class="pst-onda" id="{onda}" cx="{px:.0f}" cy="{py:.0f}" r="60"/>'
              f'<path class="pst-pin" id="{pin}" d="M{px:.1f} {py:.1f}l-30 -56a35 35 0 1 1 60 0Z"/></g>')
    o.panel(o.svg(dibujo, w, h), caja, clase="pst-cielo")
    for n, i in enumerate(ids):
        t = o.t0 + o.entra * 0.4 + n * 2 * CUADRO
        o.c.at(f'tl.set("#{i}",{{autoAlpha:1}},{t:.4f});')
        o.c.at(f'tl.set("#{i}",{{autoAlpha:0}},{t + 2 * CUADRO:.4f});')
    llega = o.entra * 0.4 + len(ids) * 2 * CUADRO
    o.c.at(f'tl.fromTo("#{quieto}",{{autoAlpha:0}},{{autoAlpha:1,duration:0.01}},{o.t0 + llega:.4f});')
    origen = f'svgOrigin:"{px:.0f} {py:.0f}"'
    o.a_(f"#{cam}", f"scale:1,{origen}", "scale:2.4", llega - 0.1, 0.9, "steps(9)" if o.nombre_mundo == "arcade" else "power3.inOut")
    o.a_(f"#{pin}", "y:-420,opacity:0", "y:0,opacity:1", llega + 0.3, 0.4, "bounce.out")
    o.suena(llega + 0.45 - o.entra, "click_1", 0.24)
    o.a_(f"#{onda}", f"scale:0.2,opacity:0.9,{origen}", "scale:2.6,opacity:0", llega + 0.65, 1.1, "power2.out")
    letra = {"cartel": 150, "plano": 160, "lamina": 108, "arcade": 76, "revista": 116}[o.nombre_mundo]
    nombre, i1 = o.el("pst-lugar-nombre", d["nombre"], min(letra, 110) if o.v else letra, texto[2], 1 if o.v else 3, titulo=True, minima=56)
    html, ids = nombre, [i1]
    pais = d.get("pais", g.nombre)
    if pais and not contiene(d["nombre"], pais):
        t, i = o.el("pst-valor", pais, 58, texto[2] - 60, 1)
        if o.v:  # sobre el mapa, en su esquina: abajo no cabe con la frase
            o.bloque(t, (80, caja[1] + h - 110, 800, 84), 6, "texto")
            o.salen([i], llega + 0.8)
        else:
            html, ids = html + t, [*ids, i]
    if d.get("que"):
        t, i = o.el("pst-que", d["que"], 50, texto[2], 2 if o.v else 5)
        html, ids = html + t, [*ids, i]
    o.bloque(html, texto, 6, justo="center", clase="pst-explica pst-junta")
    o.salen(ids, max(0.0, llega * 0.5), 0.14)


# ------------------------------------------------------------------------------------------------------------- las fotos con algo


def antes_ahora(o, srcs: list, extra: dict) -> None:
    """La misma vista en dos fechas, a todo el cuadro, con una cortina que se corre: primero todo es antes, y el ahora le gana
    la mitad."""
    d = o.d
    w, h = o.ancho, o.alto
    dura = min(1.3, o.dura * 0.35)
    corre = o.entra + max(0.2, min(o.dicho(d["ahora"]["rotulo"], min(1.2, o.dura * 0.25)), o.dura - o.entra - dura - 0.9))
    o.suena(corre - o.entra, "swish_1", 0.18)
    curva = "steps(9)" if o.nombre_mundo == "arcade" else "power2.inOut"
    o.filo()
    y, tam = (260, 76) if o.v else (150, 72)
    for n, (lado, src) in enumerate(zip(("antes", "ahora"), srcs)):
        img, i = o.imagen(src, (0.5, 0.42), extra["huecos"][n])
        ic = o.c.uid("lado")
        o.capa(f'<div class="pst-cortina pst-{lado}" id="{ic}">{img}</div>', 1 + n, "material", None, extra["huecos"][n])
        o.camara(f"#{i}", 1.02, 1.09)
        if n:
            o.a_(f"#{ic}", 'clipPath:"inset(0% 0% 0% 100%)"', 'clipPath:"inset(0% 0% 0% 50%)"', corre, dura, curva)
        html, it = o.el(f"pst-fecha pst-fecha-{lado}", d[lado]["rotulo"], tam, w / 2 - 140, 1, titulo=True, minima=44)
        o.bloque(html, (w / 2 + 40 if n else 80, y, w / 2 - 120, 110), 7, "texto", alinea="flex-end" if n else "flex-start", justo="center")
        o.salen([it], corre - o.entra + dura * 0.7 if n else 0.15, y=0)
    i = o.c.uid("tirador")
    o.capa(f'<div class="pst-tirador" id="{i}"><i></i></div>', 4, "adorno", (w - 7, 0, 14, h))
    o.a_(f"#{i}", "x:0", f"x:{-w / 2:.0f}", corre, dura, curva)
    o.a_(f"#{i}", "opacity:0", "opacity:1", corre - 0.1, 0.1, "none")
    o.capa(f'<div class="pst-sombra{o.pie}"></div>', 5)
    o.base(claro=True, suelo=False)
    if d.get("que"):
        _sobre_la_foto(o, d["que"])


def detalle(o, srcs: list, extra: dict) -> None:
    """La foto a todo el cuadro y, de ella, lo que nadie mira: una lupa se abre en el lado libre y lo trae grande, sacado de la
    misma foto a toda su resolución."""
    d, src = o.d, srcs[0]
    p = lupa_de(o.ancho, o.alto, extra["proporcion"](src), d["foco"])
    aw, ah, ox, oy, cx, cy, r, lx, ly, R = p
    fx, fy, _ = d["foco"]
    cerca = R / r
    o.filo()
    ii = o.c.uid("img")
    todo = f'<img id="{ii}" src="{esc(src)}" style="left:{ox:.1f}px;top:{oy:.1f}px;width:{aw:.1f}px;height:{ah:.1f}px">'
    velo, aro, lupa = (o.c.uid(x) for x in ("velo", "aro", "lupa"))
    lente = (f'<div class="pst-lupa" id="{lupa}" style="left:{lx - R:.0f}px;top:{ly - R:.0f}px;width:{2 * R:.0f}px;height:{2 * R:.0f}px">'
             f'<img src="{esc(src)}" style="left:{R - aw * cerca * fx:.1f}px;top:{R - ah * cerca * fy:.1f}px;width:{aw * cerca:.1f}px;height:{ah * cerca:.1f}px"></div>')
    # Del aro a la lupa, dos rectas que la abren.
    ang = math.atan2(ly - cy, lx - cx)
    abre_ = math.acos(max(-1.0, min(1.0, (r - R) / math.hypot(lx - cx, ly - cy))))
    rayas = "".join(f"M{cx + r * math.cos(ang + s * abre_):.0f} {cy + r * math.sin(ang + s * abre_):.0f}L{lx + R * math.cos(ang + s * abre_):.0f} {ly + R * math.sin(ang + s * abre_):.0f}"
                    for s in (1, -1))
    guia = o.c.uid("guia")
    linea = f'<path class="pst-aro pst-abre" id="{guia}" d="{rayas}"/><circle class="pst-aro" id="{aro}" cx="{cx:.0f}" cy="{cy:.0f}" r="{r:.0f}"/>'
    o.capa(f'<div class="pst-llena pst-con-foto"><div class="pst-dentro">{todo}<div class="pst-velo" id="{velo}"></div></div></div>', 1, "material")
    # La lupa va encima de la sombra de las letras.
    o.capa(f'{o.svg(linea, o.ancho, o.alto)}{lente}', 3, "material")
    abre = o.entra + min(1.0, o.dura * 0.28)
    o.suena(abre - o.entra, "swish_1", 0.14)
    o.a_(f"#{aro}", f'scale:2.4,opacity:0,svgOrigin:"{cx:.0f} {cy:.0f}"', "scale:1,opacity:1", o.entra + 0.3, 0.45)
    o.a_(f"#{velo}", "opacity:0", "opacity:1", abre, 0.4, "none")
    o.a_(f"#{guia}", "opacity:0", "opacity:0.8", abre + 0.45, 0.2, "none")
    o.a_(f"#{lupa}", f"x:{cx - lx:.0f},y:{cy - ly:.0f},scale:{r / R:.3f},opacity:0", "x:0,y:0,scale:1,opacity:1", abre, 0.6,
         "steps(7)" if o.nombre_mundo == "arcade" else "back.out(1.3)")
    o.a_(f"#{lupa} img", "scale:1", "scale:1.1", abre, max(0.5, o.sale - o.t0 - abre), "none")
    o.capa(f'<div class="pst-sombra{o.pie} pst-de-detalle"></div>', 2)
    o.base(claro=True, suelo=False)
    _sobre_la_foto(o, d["que"], corta=True)


def lupa_de(W: int, H: int, prop: float, foco) -> tuple[float, ...]:
    """Dónde va la foto (ancho, alto, x, y), el detalle en ella (x, y, radio) y la lupa (x, y, radio): la foto llena el cuadro y se
    corre para dejar el detalle a un lado; la lupa va al otro, sin taparlo."""
    fx, fy, fr_ = foco
    v = H > W
    R = 300 if v else 310
    arriba, abajo = (260, 1006) if v else (150, 860)
    mejor = None
    for zoom in (1.0, 1.12, 1.25, 1.4, 1.6):
        aw, ah = (W * zoom, W * zoom / prop) if W / prop >= H else (H * prop * zoom, H * zoom)
        r = max(38.0, aw * fr_)
        for izq in (True, False):
            for qy in (0.3, 0.42, 0.55, 0.7):
                qx = W * (0.24 if izq else 0.76)
                ox, oy = min(0.0, max(W - aw, qx - aw * fx)), min(0.0, max(H - ah, H * qy - ah * fy))
                cx, cy = ox + aw * fx, oy + ah * fy
                for lx in (W - R - 70, R + 70):
                    for ly in (arriba + R, (arriba + abajo) / 2, abajo - R):
                        lejos = math.hypot(lx - cx, ly - cy) - R - r
                        # Primero, que no tape el detalle; luego, que el detalle esté en el cuadro, fuera de las letras, y la foto poco crecida.
                        fuera = max(0, 60 + r - cx, cx + r + 60 - W) + max(0, arriba - 20 + r - cy, cy + r - abajo)
                        nota = -min(0.0, lejos - 30) * 6 + fuera * 3 + (zoom - 1) * 260 + abs(lejos - 60) * 0.12
                        if mejor is None or nota < mejor[0]:
                            mejor = (nota, (aw, ah, ox, oy, cx, cy, r, lx, ly, R))
    return mejor[1]


def _sobre_la_foto(o, frase: str, antes: str = "", ids: tuple = (), corta: bool = False) -> None:
    """La frase de una foto a todo el cuadro: abajo, sobre su sombra."""
    texto = (80, 1030, 900, 220) if o.v and corta else (80, 930, 900, 320) if o.v else (100, 550, 1250, 300)
    if not o.v and corta:  # al lado de la lupa
        texto = (100, 590, 760, 260)
    html, i = o.frase(frase, texto[2] - 70, texto[3] - (70 if antes else 10), 3 if o.v and not corta else 2 if o.v else 3 if corta else 2, "pst-que pst-dato")
    o.bloque(antes + html, texto, 7, justo="flex-end")
    o.salen([*ids, i], 0.1)


def _ilustra(o) -> tuple[str, tuple]:
    if not o.d.get("ilustra"):
        return "", ()
    html, i = o.el("pst-ilustra", o.fijos["ilustra"], 40, 600, 1)
    return html, (i,)


def foto(o, srcs: list, extra: dict) -> None:
    """Una foto con lo que dice, a todo el cuadro."""
    img, i = o.imagen(srcs[0], o.d.get("foco"), extra["huecos"][0])
    ida = 1 if extra["fotos"] % 2 else -1
    antes, ids = _ilustra(o)
    o.filo()
    o.capa(f'<div class="pst-llena">{img}<div class="pst-sombra{o.pie}"></div></div>', 1, "material", hueco=extra["huecos"][0])
    o.base(claro=True, suelo=False)
    _sobre_la_foto(o, o.d["dato"], antes, ids)
    o.camara(f"#{i}", *((1.03, 1.15) if ida > 0 else (1.15, 1.04)), x=16 * ida)


def clip(o, srcs: list, extra: dict) -> None:
    o.filo()
    v = o.c.video(o.t0, o.sale, srcs[0], float(o.d.get("desde") or 0), o.z + 1, velocidad=float(o.d.get("velocidad") or 1), style="inset:0",
                  hueco=extra["huecos"][0])
    o.pasa(v, 0, 0)
    o.camara(f"#{v} .pst-clip", 1.0, 1.06)
    o.capa(f'<div class="pst-sombra{o.pie}"></div>', 2)
    o.base(claro=True, suelo=False)
    _sobre_la_foto(o, o.d["dato"], *_ilustra(o))


# -------------------------------------------------------------------------------------------------------------------- el dibujo


def dibujo(o, srcs: list, extra: dict) -> None:
    """Cómo funciona o cómo es por dentro: una escena con sus piezas y sus fuerzas, un corte por capas o una figura."""
    d = o.d
    if "capas" in d:
        return _capas(o, d)
    o.base()
    texto, caja = o.sitios()
    o.marco(caja)
    (_escena if "escena" in d else _partes)(o, d, o.dentro(caja))
    o.explica(d["que"], texto)


def _escena(o, d: dict, caja: Caja) -> None:
    """La cosa dibujada, con sus piezas donde van. Lo que tiene `nombre` se enciende al decirlo; lo demás está desde el principio."""
    X, Y, w, h = caja
    t = Taller(o.c.uid, o.datos["aspecto"])
    piezas = d["escena"]
    con = [p for p in piezas if p.get("nombre")]
    entran = dict(zip(map(id, con), o.compas([p["nombre"] for p in con], 0.1, min(0.8, o.dura * 0.6 / max(1, len(con))))))
    dib, haces, encima, ocupado = "", "", "", []
    for p in piezas:
        cuando = entran.get(id(p), 0.0)
        if "fuerza" in p:
            encima += _fuerza(o, t, [(w * a, h * b) for a, b in p["fuerza"]], cuando)
            continue
        cx, cy = w * p["en"][0], h * p["en"][1]
        hace, hacia = p.get("hace"), p.get("hacia")
        i = o.c.uid("esc")
        if hace == "haz":
            # Barre el cuadro entero y se para en lo que alumbra; después sigue yendo y viniendo.
            tx, ty = w * hacia[0], h * hacia[1]
            ang = math.degrees(math.atan2(ty - cy, tx - cx))
            haces += t.haz(cx, cy, math.hypot(o.ancho, o.alto) * 1.1, h * 0.3, i)
            origen = f'svgOrigin:"{cx:.0f} {cy:.0f}"'
            de = ang - 105 if tx >= cx else ang + 105
            curva = "steps(10)" if o.nombre_mundo == "arcade" else "power2.inOut"
            o.a_(f"#{i}", f"rotation:{de:.1f},{origen}", f"rotation:{ang:.1f}", o.entra + cuando, 1.1, curva)
            o.a_(f"#{i} path", "opacity:0", "opacity:1", o.entra + cuando, 0.25, "none")
            va, a, b = o.entra + cuando + 1.5, ang, ang + (14 if tx >= cx else -14)
            while va + 1.0 < o.sale - o.t0:
                o.c.at(f'tl.fromTo("#{i}",{{rotation:{a:.1f}}},{{rotation:{b:.1f},duration:1,ease:"sine.inOut",immediateRender:false}},{o.t0 + va:.4f});')
                a, b, va = b, a, va + 1.0
            o.suena(cuando, "swish_1", 0.18)
            continue
        f = dibujada(p)
        alto = min(h * p["en"][2], w * 0.96 * f.alto / f.ancho)
        ancho = alto * f.ancho / f.alto
        cx, cy = min(max(cx, ancho / 2), w - ancho / 2), min(max(cy, alto / 2), h - alto / 2)
        sitio = (cx - ancho / 2, cy - alto / 2, ancho, alto)
        cuerpo = _cosa(o, t, f, sitio, p.get("material", "otro"), cuando, espera=bool(p.get("nombre")), brilla=p.get("material") == "luz")
        if hace == "gira" and p.get("forma") in DE_PIE:
            dib += cuerpo + _da_vueltas(o, sitio, f, cuando)
            hace = None
            cuerpo = ""
        if hace:
            queda = max(0.6, o.sale - o.t0 - o.entra - cuando)
            cuerpo = f'<g id="{i}">{cuerpo}</g>'
            origen = f'svgOrigin:"{cx:.0f} {cy:.0f}"'
            if hace == "va":
                o.a_(f"#{i}", "x:0,y:0", f"x:{w * hacia[0] - cx:.0f},y:{h * hacia[1] - cy:.0f}", o.entra + cuando + 0.3, min(1.6, queda), "power1.inOut")
            elif hace == "gira":
                o.a_(f"#{i}", f"rotation:0,{origen}", f"rotation:{120 * queda:.0f}", o.entra + cuando, queda, "none")
            else:  # mece, late
                a, b = ("rotation:-3", "rotation:3") if hace == "mece" else ("scale:1", "scale:1.07")
                va = o.entra + cuando + 0.4
                while va + 0.9 < o.sale - o.t0:
                    o.c.at(f'tl.fromTo("#{i}",{{{a},{origen}}},{{{b},duration:0.9,ease:"sine.inOut",immediateRender:false}},{o.t0 + va:.4f});')
                    a, b, va = b, a, va + 0.9
        dib += cuerpo
        if p.get("nombre") and p.get("rotulo") is not False:
            ocupado.append((p["nombre"], cx, sitio, cuando))
    # El rayo va detrás de las piezas: sale de dentro.
    o.pinta(t, haces + dib + encima, caja)
    cajas: list[Caja] = []
    for nombre, cx, (sx, sy, sw, sh), cuando in ocupado:
        ancho, a_r = min(420 * o.rot, w * 0.42), 62 * o.rot
        x = min(max(cx - ancho / 2, 0), w - ancho)
        # Debajo de su pieza; si no cabe o tapa a otro, encima; y si no, a su lado.
        sitios = [(x, sy + sh + 8), (x, sy - a_r - 8), (min(sx + sw + 10, w - ancho), sy + sh / 2 - a_r / 2), (max(0, sx - ancho - 10), sy + sh / 2 - a_r / 2)]
        libre = lambda q: 0 <= q[1] <= h - a_r + 2 and all(abs(q[0] - a) >= ancho or abs(q[1] - b) >= a_r + 4 for a, b, _, _ in cajas)
        qx, qy = next((q for q in sitios if libre(q)), (x, min(max(sy + sh / 2 - a_r / 2, 0), h - a_r)))
        cajas.append((qx, qy, ancho, a_r))
        _rotulos(o, [(nombre, "", (X + qx, Y + qy, ancho, a_r), "center", cuando - 0.05)], "tarjeta", 46)


def _da_vueltas(o, sitio: Caja, f: Forma, cuando: float) -> str:
    """Algo que gira sobre su eje, de pie: los gajos de su cristal pasan de un lado al otro por delante."""
    x, y, w, h = sitio
    cx, cy, vuelta, gajos = x + w / 2, y + h / 2, 2.8, 5
    cp, fuera = o.c.uid("cp"), ""
    curva = "steps(10)" if o.nombre_mundo == "arcade" else "sine.inOut"
    for g in range(gajos):
        i = o.c.uid("gajo")
        fuera += f'<path class="pst-gajo" id="{i}" d="M{cx:.0f} {y:.0f}A{w / 2:.0f} {h / 2:.0f} 0 0 1 {cx:.0f} {y + h:.0f}"/>'
        va = o.entra + cuando + vuelta * g / gajos
        o.a_(f"#{i}", "opacity:0", "opacity:0.75", va, 0.2, "none")
        while va + 0.4 < o.sale - o.t0:
            o.c.at(f'tl.fromTo("#{i}",{{scaleX:-1,svgOrigin:"{cx:.0f} {cy:.0f}"}},{{scaleX:1,duration:{vuelta},ease:"{curva}",immediateRender:false}},{o.t0 + va:.4f});')
            va += vuelta
    k = w / f.ancho
    return f'<clipPath id="{cp}"><path d="{f.lleno}" transform="translate({x - f.x * k:.1f} {y - f.y * k:.1f}) scale({k:.4f})"/></clipPath><g clip-path="url(#{cp})">{fuera}</g>'


def _fuerza(o, t: Taller, puntos: list[tuple[float, float]], cuando: float) -> str:
    """Por dónde va el peso, el agua o la corriente: un camino que se llena y unas puntas que lo recorren sin parar."""
    i = o.c.uid("fza")
    largos = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(puntos, puntos[1:])]
    total = sum(largos) or 1.0

    def en(u: float) -> tuple[float, float, float]:
        falta = u * total
        for (a, b), largo in zip(zip(puntos, puntos[1:]), largos):
            if falta <= largo or b is puntos[-1]:
                k = min(1.0, falta / (largo or 1.0))
                return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
            falta -= largo
        return (*puntos[-1], 0.0)

    d = "M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in puntos)
    fuera = f'<path class="pst-fuerza-pista" d="{d}"/><path class="pst-fuerza" id="{i}" pathLength="1" d="{d}"/>'
    llena = min(1.0, max(0.4, total / 700))
    o.traza(i, cuando, llena)
    o.suena(cuando, "swish_1", 0.08)
    # Las puntas: cada una va de su sitio al de la siguiente, y vuelve a empezar; el ojo ve una sola corriente.
    n = max(2, min(9, round(total / 130)))
    for j in range(n):
        q = o.c.uid("pta")
        (x, y, g), (x2, y2, _) = en((j + 0.15) / n), en(min(1.0, (j + 1.0) / n))
        fuera += f'<g id="{q}"><path class="pst-punta" transform="translate({x:.0f} {y:.0f}) rotate({g:.0f})" d="M-20 -26L22 0L-20 26L-8 0Z"/></g>'
        va, fin = o.entra + cuando + llena * (j + 1) / n, o.sale - o.t0
        o.a_(f"#{q}", "opacity:0", "opacity:1", va, 0.1, "none")
        va = o.entra + cuando + llena + 0.1
        while va + 0.7 < fin:
            o.c.at(f'tl.fromTo("#{q}",{{x:0,y:0}},{{x:{x2 - x:.0f},y:{y2 - y:.0f},duration:0.7,ease:"power1.inOut",immediateRender:false}},{o.t0 + va:.4f});')
            va += 0.7
    return fuera


def _capas(o, d: dict) -> None:
    """Un corte de lado a lado: arriba, el lugar; abajo, la tierra con sus capas a escala, hasta el borde del cuadro. Una columna
    baja hasta donde llega."""
    w, h = o.ancho, o.alto
    capas, unidad = d["capas"], d.get("unidad") or ""
    suelo, fondo, tope = (640, 1250, 1920) if o.v else (430, 870, 1080)
    # El lugar, entero por encima del suelo.
    o.lugar(caja=(0, 0, w, suelo + 40), clase="pst-de-corte")
    o.marcador()
    o.chapa()
    t = Taller(o.c.uid, o.datos["aspecto"])
    y_de = lambda v: suelo + (fondo - suelo) * v / capas[-1]["hasta"]
    alto_rot = 66 * o.rot
    ys, antes = [], 0.0
    for c in capas:
        ys.append(max((y_de(antes) + y_de(c["hasta"])) / 2, (ys[-1] if ys else -999) + alto_rot))
        antes = c["hasta"]
    if ys[-1] > fondo - 34:
        ys[-1] = fondo - 34
        for j in range(len(ys) - 2, -1, -1):
            ys[j] = min(ys[j], ys[j + 1] - alto_rot)
    dib, antes = "", 0.0
    entran = o.compas([c["nombre"] for c in capas], 0.2, min(0.4, o.dura * 0.4 / len(capas)), orden=True, suena=False)
    eje = w * (0.3 if o.v else 0.42)
    x_rot, w_rot = (w * 0.42, w * 0.58 - 90) if o.v else (w * 0.5, 820)
    for j, c in enumerate(capas):
        y0, y1 = y_de(antes), y_de(c["hasta"])
        ultima = j == len(capas) - 1
        # La última sigue hacia abajo y se pierde: dónde acaba no se dibuja, se dice.
        velo = o.c.uid("capa")
        dib += t.capa(c.get("material") or estrato_de(c["nombre"]), 0, y0, tope if ultima else y1, w, j)
        dib += f'<rect class="pst-velo-capa" id="{velo}" x="0" y="{y0:.0f}" width="{w}" height="{(tope if ultima else y1) - y0 + 8:.0f}"/>'
        # Todas están; cada una se aclara al nombrarla.
        o.a_(f"#{velo}", "opacity:0.4", "opacity:0", o.entra + entran[j], 0.4, "power1.out")
        a, i1 = o.el("pst-rotulo", c["nombre"], round(50 * o.rot), w_rot * 0.58, 1)
        b, i2 = o.el("pst-medida", f"{numero(c['hasta'])} {unidad}".strip(), round(50 * o.rot), w_rot * 0.38, 1)
        o.bloque(f'<div class="pst-fila">{a}{b}</div>', (x_rot, ys[j] - alto_rot / 2, w_rot, alto_rot), 6, "tarjeta", justo="center", clase="pst-rotulos")
        o.salen([i1, i2], entran[j] + 0.1, 0.05, 14)
        antes = c["hasta"]
    hondo = t.uid("deg")
    t.dentro.append(f'<linearGradient id="{hondo}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.7"/></linearGradient>')
    dib += f'<rect x="0" y="{fondo - 60}" width="{w}" height="{tope - fondo + 60}" fill="url(#{hondo})"/>'
    baja = d.get("baja")
    if baja:
        y = y_de(baja)
        i, ancho = o.c.uid("pilar"), 120 if o.v else 110
        cuando = max(0.2, min(o.dicho(numero(baja), 0.3), o.dura * 0.4))
        donde = next(c["nombre"] for c in capas if baja <= c["hasta"])
        dura = max(0.8, min(o.dicho(donde, cuando + 1.6) - cuando + 0.2, 4.0, o.dura - o.entra - cuando - 0.6))
        o.suena(cuando, "swish_1", 0.10)
        o.suena(cuando + dura, "golpe", 0.35)
        dib += (f'<path class="pst-contorno" d="M{eje - ancho / 2:.0f} {suelo}V{y - ancho * 0.3:.0f}L{eje:.0f} {y:.0f}L{eje + ancho / 2:.0f} {y - ancho * 0.3:.0f}V{suelo}"/>'
                + t.pilar(eje, suelo - 24, y, ancho, i))
        o.a_(f"#{i}", f'scaleY:0.05,svgOrigin:"{eje:.0f} {suelo - 24}"', "scaleY:1", o.entra + cuando, dura, "steps(12)" if o.nombre_mundo == "arcade" else "power2.inOut")
        html, im = o.el("pst-medida pst-marca-valor", f"{numero(baja)} {unidad}".strip(), 56, 260, 1)
        o.bloque(html, (max(60.0, eje - 130), min(y + 10, fondo - 66), 260, 78), 7, "texto", alinea="center", justo="center")
        o.salen([im], cuando + dura * 0.9, y=0)
    o.pinta(t, dib, (0, 0, w, h), 2)
    texto = (80, 256, 920, 230) if o.v else (100, 150, 900, 190)
    html, i = o.frase(d["que"], texto[2] - 50, texto[3] - 20, 2, "pst-que pst-dato")
    o.bloque(html, texto, 7, justo="flex-start")
    o.salen([i], 0.1)


def _partes(o, d: dict, caja: Caja) -> None:
    """Una figura grande con sus partes señaladas."""
    X, Y, w, h = caja
    partes, t = d["partes"], Taller(o.c.uid, o.datos["aspecto"])
    f = _de_trazos(d) if "trazos" in d else dibujada(d)
    # Las señales van encima y debajo, que es donde hay ancho; en una figura alta, a los lados.
    franja = 130 * o.rot
    tendida = "trazos" in d or f.alto / f.ancho * w * 0.9 <= h - 2 * franja
    if tendida:
        k = min(w * 0.94 / f.ancho, (h - 2 * franja) / f.alto)
    else:
        k = min(w * 0.46 / f.ancho, (h - 30) / f.alto)
    fw, fh = f.ancho * k, f.alto * k
    fx, fy = (w - fw) / 2, (h - fh) / 2
    i = o.c.uid("fig")
    if "trazos" in d:
        fig = _con_grueso(t, d["trazos"], fx, fy, k, i)
    else:
        fig = t.pieza(f, (fx, fy, fw, fh), d.get("material", "otro"), i)
    o.a_(f"#{i}", f'scale:0.86,opacity:0,svgOrigin:"{w / 2:.0f} {h / 2:.0f}"', "scale:1,opacity:1", o.entra * 0.5, 0.5)
    entran = dict(zip(map(id, partes), o.compas([p["nombre"] for p in partes], 0.5, 0.35)))
    dib, rot = fig, []
    senal = lambda x, y, d_, i, t_: (o.crece(f"{i}-c", x, y, t_, 0.3), o.traza(i, t_ + 0.1, 0.35), f'<circle class="pst-aro-fijo" cx="{x:.0f}" cy="{y:.0f}" r="20"/>'
                                     f'<circle class="pst-punto" id="{i}-c" cx="{x:.0f}" cy="{y:.0f}" r="20"/><path class="pst-senal" id="{i}" pathLength="1" d="M{x:.0f} {y:.0f}{d_}"/>')[2]
    if tendida:
        ancho = min(340 * o.rot, w / 3 - 10)
        filas: dict[bool, list] = {True: [], False: []}
        for p in sorted(partes, key=lambda p: p["punto"][1]):
            arriba = p["punto"][1] < 0.5
            filas[arriba if len(filas[arriba]) < 3 else not arriba].append(p)
        for arriba, suyas in filas.items():
            suyas.sort(key=lambda p: p["punto"][0])
            antes = -10.0
            for j, p in enumerate(suyas):
                x, y = fx + fw * p["punto"][0], fy + fh * p["punto"][1]
                # Bajo su punto si cabe; si no, corrido lo justo para dejar sitio a las que faltan.
                ix = max(antes + 10, min(x - ancho / 2, w - ancho - (ancho + 10) * (len(suyas) - j - 1)))
                antes = ix + ancho
                ly = franja - 8 if arriba else h - franja + 8
                dib += senal(x, y, f"L{ix + ancho / 2:.0f} {ly:.0f}", o.c.uid("sen"), entran[id(p)])
                rot.append(((p["nombre"], "", (X + ix, Y + (0 if arriba else h - franja + 12), ancho, franja + 2), "center", entran[id(p)] + 0.25), "flex-end" if arriba else "flex-start"))
    else:
        lados: dict[int, list] = {0: [], 1: []}
        for p in sorted(partes, key=lambda p: p["punto"][1]):
            lado = int(p["punto"][0] >= 0.5)
            lados[lado if len(lados[lado]) < 2 or len(lados[1 - lado]) >= 2 else 1 - lado].append(p)
        ancho = min(w * 0.34, (w - fw) / 2 - 20)
        for lado, suyas in lados.items():
            antes = -999.0
            for p in suyas:
                x, y = fx + fw * p["punto"][0], fy + fh * p["punto"][1]
                antes = ly = min(max(y - 40, antes + 150, 60), h - 70)
                lx = w - ancho if lado else ancho
                dib += senal(x, y, f"L{lx - (30 if lado else -30):.0f} {ly:.0f}H{lx:.0f}", o.c.uid("sen"), entran[id(p)])
                rot.append(((p["nombre"], "", (X + (w - ancho + 10 if lado else 0), Y + ly - franja / 2, ancho - 10, franja + 2), "flex-start" if lado else "flex-end", entran[id(p)] + 0.25), "center"))
    o.pinta(t, dib, caja)
    for r, justo in rot:
        _rotulos(o, [r], "tarjeta", 46, justo)


def _de_trazos(d: dict) -> Forma:
    return Forma(*d.get("caja", (100, 100)), "".join(d["trazos"]))


def _con_grueso(t: Taller, trazos: list[str], x: float, y: float, k: float, i: str) -> str:
    """Un dibujo hecho a trazos: los cerrados son macizos y los abiertos, tubos con su brillo."""
    fuera = ""
    for d in trazos:
        if d.rstrip()[-1] in "Zz":
            fuera += _macizo(t, d, k)
        else:
            fuera += f'<path class="pst-tubo" d="{d}"/><path class="pst-tubo-luz" d="{d}"/>'
    return f'<g id="{i}"><g transform="translate({x:.1f} {y:.1f}) scale({k:.4f})">{fuera}</g></g>'


def _macizo(t: Taller, d: str, k: float) -> str:
    return "".join(f'<path d="{d}" transform="translate({j * 3 / k:.2f} {j * 2 / k:.2f})" class="pst-canto"/>' for j in (4, 3, 2, 1)) + (
        f'<path class="pst-cara" d="{d}" fill="{t.relleno("metal")}"/><path d="{d}" fill="{t.luz()}"/>')


# Qué dibuja cada tratamiento de un puesto.
DIBUJA = {"escala": escala, "cifra": cifra, "mapa": mapa, "antes_ahora": antes_ahora, "dibujo": dibujo, "detalle": detalle, "foto": foto, "clip": clip}
