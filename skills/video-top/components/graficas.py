"""graficas.py — cómo se cuenta un puesto: su tamaño, su cifra, su mapa, su antes, cómo es por dentro, su detalle, su foto y su clip.

Cada función recibe el momento (`puestos.Cuadro`), sus archivos de `public/` y lo que sabe el top (`extra`). Todas van sobre el
lugar del puesto, a todo el cuadro (`Cuadro.lugar`), y sin recuadro: la gráfica se dibuja encima, a la manera de su mundo
(`Cuadro.marco`). Lo que se nombra después está desde el principio, en contorno, y se enciende con su palabra.
"""
import math

from comp import esc, fr
from cuerpo import Taller, estrato_de
from formas import Forma, dibujada, forma
from globo import Globo
from hechos import contiene
from ranking import numero

CUADRO = 1 / 30
Caja = tuple[float, float, float, float]


def _rotulos(o, cosas: list[tuple[str, str, Caja, str, float]], pieza: str = "tarjeta", tam: int = 46, justo: str = "flex-start") -> None:
    """Los nombres y las medidas de un dibujo, cada par una capa en su sitio del cuadro: (nombre, medida, caja, alineado, segundo)."""
    for nombre, medida, caja, alinea, t in cosas:
        html, i1 = o.el("pst-rotulo", nombre, tam, caja[2], 2 if caja[3] > 130 else 1)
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
    return (t.contorno(f, caja) if espera else "") + t.pieza(f, caja, material, i, brilla=brilla)


# ------------------------------------------------------------------------------------------------------------------- la escala


def escala(o, srcs: list, extra: dict) -> None:
    """Lo que mide, al lado de algo que cualquiera ha visto, dibujados a la misma escala. La cámara sale de lo más chico y se
    aleja hasta que cabe lo más grande."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    cosas = sorted(d["cosas"], key=lambda c: c["mide"])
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
        y = max(piso - 2 * r + 30, (antes or -999) + 170)
        y = min(y, h - 60 - 150 * (len(cosas) - 1 - n))
        antes = y
        alto_punto = min(max(y, piso - 2 * r + 4), piso - 6)
        borde = cx + math.sqrt(max(0.0, r * r - (piso - r - alto_punto) ** 2))
        dib += f'<path class="pst-guia" d="M{borde:.0f} {alto_punto:.0f}L{2 * R + 20:.0f} {y:.0f}H{2 * R + 40:.0f}"/>'
        rot.append((c["nombre"], _con_unidad(d, c), (X + 2 * R + 56, Y + y - 32, w - 2 * R - 60, 130), "flex-start", entran[id(c)] + 0.15))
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
    # Lo conocido, puesto en fila hasta que llega al final de lo otro: cuántas veces cabe, a la vista.
    c, grande = cosas[0], cosas[-1]
    veces = int(grande["mide"] / c["mide"])
    if 3 <= veces <= 40:
        ultimo = entran[id(grande)] + 0.7
        dib += _en_fila(o, t, c, [(c["mide"] * k * j, h - junta * 0.5 + 24, c["mide"] * k, 14) for j in range(veces)], ultimo, None)
    o.pinta(t, dib, dentro_)


def _en_fila(o, t: Taller, c: dict, cajas: list[Caja], desde: float, f: Forma | None) -> str:
    """La cosa chica, una tras otra hasta completar la grande. Sin `f`, como una regla a trozos."""
    fuera = ""
    dura = min(1.3, max(0.3, o.dura - o.entra - desde - 0.7))
    for j, (x, y, w, h) in enumerate(cajas):
        i = o.c.uid("fila")
        fuera += (f'<rect id="{i}" class="{"pst-uno" if j % 2 else "pst-dos"}" x="{x:.1f}" y="{y:.1f}" width="{max(1.0, w - 2):.1f}" height="{h:.1f}"/>' if f is None
                  else t.pieza(f, (x, y, w, h), _suya(c), i, canto=False))
        o.a_(f"#{i}", "opacity:0", "opacity:1", o.entra + desde + dura * j / len(cajas), 0.08, "none")
    return fuera


def _de_pie(o, d: dict, cosas: list[dict], caja: Caja) -> None:
    """Una al lado de otra, en el mismo suelo. La cámara empieza en la más chica y se aleja al nombrar la siguiente."""
    o.marco(caja)
    X, Y, w, h = dentro_ = o.dentro(caja)
    t = Taller(o.c.uid, o.datos["aspecto"])
    piso, techo = h - 128, 10
    chica, grande = cosas[0], cosas[-1]
    anchos = [dibujada(c).ancho / dibujada(c).alto * c["mide"] for c in cosas]
    # Cada una con el ancho de su nombre.
    minimos = [max(220.0, o.ancho_de(c["nombre"], 44) + 30) for c in cosas]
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
        rot.append((c["nombre"], _con_unidad(d, c), (X + cx - columnas[n] / 2, Y + piso + 12, columnas[n], 128), "center", 0.1 if not n else entran[n] + aleja * 0.6))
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
    for n in range(1, len(cosas)):
        a, b = cerca[n - 1], cerca[n]
        # Se queda mirando a la cosa n-1 y se aleja hasta que entra la n; la última toma es la de todas.
        (ox, _), (fx, _) = sitios[n - 1], sitios[n] if n < len(cosas) - 1 else (0.0, 0.0)
        de, a_ = (ox * (1 - a), piso * (1 - a)), (fx * (1 - b), piso * (1 - b))
        cuando = o.t0 + o.entra + entran[n] - 0.15
        o.c.at(f'tl.fromTo("#{g}",{{scale:{a:.3f},x:{de[0]:.1f},y:{de[1]:.1f},svgOrigin:"0 0"}},{{scale:{b:.3f},x:{a_[0]:.1f},y:{a_[1]:.1f},'
               f'duration:{aleja:.4f},ease:"{curva}"{"" if n == 1 else ",immediateRender:false"}}},{fr(cuando):.4f});')
        o.suena(entran[n] - 0.15, "riser_1", 0.10)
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
    html, i = o.el("pst-que", d["que"], 46, texto[2], 2 if o.v else 5)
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
    apila = "veces" in d and prop > 1.3
    y0, hh = (h * 0.24, h * 0.76) if apila else (0, h)
    x0, ww = (w * 0.27, w * 0.73) if "veces" in d and not apila else (0, w)
    cabe_en = lambda c: min(ww / c / prop, hh / math.ceil(n / c), 420)
    columnas = max(range(1, n + 1), key=cabe_en)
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
        dib += t.contorno(f, caja_)
        if "partes" in d and j >= d["partes"][0]:
            continue
        i = o.c.uid("u")
        pieza_ = t.pieza(f, caja_, "acento", i)
        if sobra and j == n - 1:
            r = o.c.uid("rec")
            pieza_ = f'<clipPath id="{r}"><rect x="{caja_[0]:.1f}" y="{caja_[1]:.1f}" width="{caja_[2] * sobra:.1f}" height="{lado:.1f}"/></clipPath><g clip-path="url(#{r})">{pieza_}</g>'
        dib += pieza_
        o.prende(i, cx, cy, empieza + llena * j / n)
    o.pinta(t, dib, caja)


def _serie(o, d: dict, caja: Caja) -> None:
    """Escalones desde cero. Los que faltan se ven en contorno, y cada uno se llena cuando se dice."""
    X, Y, w, h = caja
    t = Taller(o.c.uid, o.datos["aspecto"])
    serie = [(str(e), float(v)) for e, v in d["serie"]]
    tope, paso = max(v for _, v in serie), w / len(serie)
    piso, techo = h - 74, 72
    ancho = paso * 0.8
    dib, rot = "", []
    entran = o.compas([numero(v) for _, v in serie], 0.15, min(1.6, o.dura * 0.45) / len(serie), orden=True)
    for j, (e, v) in enumerate(serie):
        alto, x, i = max(8.0, (piso - techo) * v / tope), paso * j + paso * 0.1, o.c.uid("u")
        f, sitio = Forma(ancho, alto, f"M0 0H{ancho:.1f}V{alto:.1f}H0Z"), (x, piso - alto, ancho, alto)
        dib += t.contorno(f, sitio) + t.pieza(f, sitio, "acento" if j == len(serie) - 1 else "otro", i)
        o.crece(i, x, piso, entran[j], 0.55, "scaleY")
        for texto_, clase_, y, t_ in ((numero(v), "pst-medida", piso - alto - 72, entran[j] + 0.25), (e, "pst-rotulo", piso + 12, 0.1)):
            html, i2 = o.el(clase_, texto_, 50, paso - 8, 1)
            o.bloque(html, (X + paso * j + 4, Y + y, paso - 8, 62), 6, "texto", alinea="center", justo="center", clase="pst-rotulos")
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
    y, tam = (330, 76) if o.v else (210, 72)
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
    arriba, abajo = (330, 1056) if v else (190, 890)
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
    texto = (80, 1080, 900, 220) if o.v and corta else (80, 980, 900, 320) if o.v else (100, 640, 1000, 260) if corta else (100, 600, 1250, 300)
    if not o.v and corta:  # al lado de la lupa
        texto = (100, 640, 760, 260)
    html, i = o.frase(frase, texto[2] - 70, texto[3] - (70 if antes else 10), 3 if o.v and not corta else 2 if o.v else 3 if corta else 2, "pst-que pst-dato")
    o.bloque(antes + html, texto, 7, justo="flex-end")
    o.salen([*ids, i], 0.1)


def _ilustra(o) -> tuple[str, tuple]:
    if not o.d.get("ilustra"):
        return "", ()
    html, i = o.el("pst-ilustra", o.fijos["ilustra"], 40, 600, 1)
    return html, (i,)


def foto(o, srcs: list, extra: dict) -> None:
    """Una foto con lo que dice: a todo el cuadro o, si lo de antes ya lo llenaba, en el marco de su mundo."""
    img, i = o.imagen(srcs[0], o.d.get("foco"), extra["huecos"][0])
    ida = 1 if extra["fotos"] % 2 else -1
    antes, ids = _ilustra(o)
    if extra["llena"]:
        o.filo()
        o.capa(f'<div class="pst-llena">{img}<div class="pst-sombra{o.pie}"></div></div>', 1, "material", hueco=extra["huecos"][0])
        o.base(claro=True, suelo=False)
        _sobre_la_foto(o, o.d["dato"], antes, ids)
    else:
        o.base()
        texto, (x, y, w, h) = o.sitios()
        caja = (60, y, 960, h) if o.v else (x + 60, y, w - 120, h)
        o.capa(f'<div class="pst-retrato pst-de-foto"><div class="pst-dentro">{img}</div></div>', 3, "material", caja, extra["huecos"][0])
        o.explica(o.d["dato"], texto, antes, ids)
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
    """Cómo funciona o cómo es por dentro: una escena con sus piezas, pasos con lo que viaja, un corte por capas o una figura."""
    d = o.d
    if "capas" in d:
        return _capas(o, d)
    o.base()
    texto, caja = o.sitios()
    o.marco(caja)
    (_escena if "escena" in d else _pasos if "pasos" in d else _partes)(o, d, o.dentro(caja))
    o.explica(d["que"], texto)


def _escena(o, d: dict, caja: Caja) -> None:
    """La cosa dibujada, con sus piezas donde van. Lo que tiene `nombre` se enciende al decirlo; lo demás está desde el principio."""
    X, Y, w, h = caja
    t = Taller(o.c.uid, o.datos["aspecto"])
    piezas = d["escena"]
    con = [p for p in piezas if p.get("nombre")]
    entran = dict(zip(map(id, con), o.compas([p["nombre"] for p in con], 0.1, min(0.8, o.dura * 0.6 / max(1, len(con))))))
    dib, haces, ocupado = "", "", []
    for p in piezas:
        cx, cy = w * p["en"][0], h * p["en"][1]
        cuando = entran.get(id(p), 0.0)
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
    o.pinta(t, haces + dib, caja)
    cajas: list[Caja] = []
    for nombre, cx, (sx, sy, sw, sh), cuando in ocupado:
        ancho = min(420, w * 0.42)
        x = min(max(cx - ancho / 2, 0), w - ancho)
        # Debajo de su pieza; si no cabe o tapa a otro, encima; y si no, a su lado.
        sitios = [(x, sy + sh + 8), (x, sy - 70), (min(sx + sw + 10, w - ancho), sy + sh / 2 - 32), (max(0, sx - ancho - 10), sy + sh / 2 - 32)]
        libre = lambda q: 0 <= q[1] <= h - 60 and all(abs(q[0] - a) >= ancho or abs(q[1] - b) >= 66 for a, b, _, _ in cajas)
        qx, qy = next((q for q in sitios if libre(q)), (x, min(max(sy + sh / 2 - 32, 0), h - 62)))
        cajas.append((qx, qy, ancho, 62))
        _rotulos(o, [(nombre, "", (X + qx, Y + qy, ancho, 62), "center", cuando + 0.15)], "tarjeta", 46)


def _pasos(o, d: dict, caja: Caja) -> None:
    X, Y, w, h = caja
    t = Taller(o.c.uid, o.datos["aspecto"])
    pasos, n = d["pasos"], len(d["pasos"])
    entran = o.compas([p["nombre"] for p in pasos], 0.1, min(0.75, (o.dura * 0.6) / n), orden=True)
    ciclo = bool(d.get("ciclo")) and n > 2
    if ciclo:
        r = min(w, h) * 0.16
        centros = [(w / 2 + (w / 2 - r * 1.4) * math.sin(2 * math.pi * j / n), h / 2 - 34 - (h / 2 - r - 40) * math.cos(2 * math.pi * j / n)) for j in range(n)]
    elif o.v and n == 4:
        r = min(w * 0.2, h * 0.19)
        centros = [(w * 0.25, h * 0.2), (w * 0.75, h * 0.2), (w * 0.75, h * 0.7), (w * 0.25, h * 0.7)]
    elif o.v and n == 3:
        r = min(w * 0.23, h * 0.21)
        centros = [(w * 0.24, h * 0.22), (w * 0.76, h * 0.46), (w * 0.24, h * 0.72)]
    else:
        r = min(w / n * 0.4, h * 0.34)
        centros = [(w / n * (j + 0.5), h * 0.45) for j in range(n)]
    ancho_rot = min(w / 2 if o.v or ciclo else w / n, 460) - 16
    # Lo ancho (un puente, un autobús) llena su sitio a lo ancho.
    celda = r * 1.76 if ciclo or (o.v and n > 2) else w / n * 0.84
    medidas = []
    for p in pasos:
        f = dibujada(p)
        k = min(celda / f.ancho, r * 1.76 / f.alto)
        medidas.append((f.ancho * k / 2, f.alto * k / 2))
    dib, rot, detras = "", [], ""
    for a, b in list(zip(range(n), range(1, n))) + ([(n - 1, 0)] if ciclo else []):
        (x0, y0), (x1, y1) = centros[a], centros[b]
        largo = math.hypot(x1 - x0, y1 - y0) or 1
        ux, uy = (x1 - x0) / largo, (y1 - y0) / largo
        # De borde a borde de lo dibujado, con aire.
        deja = [min(hx / max(abs(ux), 0.01), hy / max(abs(uy), 0.01), r * 1.3) + 34 for hx, hy in (medidas[a], medidas[b])]
        if deja[0] + deja[1] > largo - 50:
            deja = [(largo - 50) / 2] * 2
        p, q = (x0 + ux * deja[0], y0 + uy * deja[0]), (x1 - ux * deja[1], y1 - uy * deja[1])
        # Un camino ancho, que se ve entero desde el principio; se llena al decir a dónde lleva.
        i, bola, camino = o.c.uid("fl"), o.c.uid("bola"), f"M{p[0]:.0f} {p[1]:.0f}L{q[0]:.0f} {q[1]:.0f}"
        punta = f"M{q[0] + ux * 26:.0f} {q[1] + uy * 26:.0f}L{q[0] - uy * 30:.0f} {q[1] + ux * 30:.0f}L{q[0] + uy * 30:.0f} {q[1] - ux * 30:.0f}Z"
        detras += (f'<path class="pst-camino" d="{camino}"/><path class="pst-camino-lleno" id="{i}" pathLength="1" d="{camino}"/><path class="pst-punta-llena" id="{i}-p" d="{punta}"/>'
                   f'<g id="{bola}">{t.halo(p[0], p[1], 52)}<circle class="pst-bola" cx="{p[0]:.0f}" cy="{p[1]:.0f}" r="15"/></g>')
        llega = entran[b] if b else entran[-1] + 0.5
        cuando = max(entran[a] + 0.1, llega - 0.35)
        o.traza(i, cuando, 0.35)
        o.a_(f"#{i}-p", "opacity:0.25", "opacity:1", o.entra + cuando + 0.3, 0.12, "none")
        # Lo que viaja no para mientras se ve.
        dx, dy, sigue, vuelta = q[0] - p[0], q[1] - p[1], o.entra + 0.5 + entran[-1], 0.9
        o.a_(f"#{bola}", "x:0,y:0,opacity:0", "x:0,y:0,opacity:1", sigue + 0.12 * a, 0.05, "none")
        for v in range(12):
            if sigue + 0.12 * a + vuelta * (v + 0.95) < o.sale - o.t0:
                o.c.at(f'tl.fromTo("#{bola}",{{x:0,y:0}},{{x:{dx:.0f},y:{dy:.0f},duration:{vuelta * 0.9:.4f},ease:"power1.inOut",immediateRender:false}},'
                       f'{o.t0 + sigue + 0.12 * a + vuelta * v:.4f});')
    for j, (p, (x, y)) in enumerate(zip(pasos, centros)):
        dib += _cosa(o, t, dibujada(p), (x - medidas[j][0], y - medidas[j][1], 2 * medidas[j][0], 2 * medidas[j][1]), p.get("material") or ("acento" if j == n - 1 else "otro"), entran[j], brilla=p.get("material") == "luz")
        rot.append((p["nombre"], "", (X + max(0, min(w - ancho_rot, x - ancho_rot / 2)), Y + min(y + medidas[j][1] + 16, h - 62), ancho_rot, 62), "center", entran[j] + 0.1))
    o.pinta(t, detras + dib, caja)
    _rotulos(o, rot, tam=46)


def _capas(o, d: dict) -> None:
    """Un corte de lado a lado: arriba, el lugar; abajo, la tierra con sus capas a escala, hasta el borde del cuadro. Una columna
    baja hasta donde llega."""
    w, h = o.ancho, o.alto
    capas, unidad = d["capas"], d.get("unidad") or ""
    suelo, fondo, tope = (690, 1300, 1920) if o.v else (430, 890, 1080)
    # El lugar, entero por encima del suelo.
    o.lugar(caja=(0, 0, w, suelo + 40), clase="pst-de-corte")
    o.marcador()
    o.chapa()
    t = Taller(o.c.uid, o.datos["aspecto"])
    y_de = lambda v: suelo + (fondo - suelo) * v / capas[-1]["hasta"]
    alto_rot = 66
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
        a, i1 = o.el("pst-rotulo", c["nombre"], 50, w_rot * 0.58, 1)
        b, i2 = o.el("pst-medida", f"{numero(c['hasta'])} {unidad}".strip(), 50, w_rot * 0.38, 1)
        o.bloque(f'<div class="pst-fila">{a}{b}</div>', (x_rot, ys[j] - 33, w_rot, 66), 6, "tarjeta", justo="center", clase="pst-rotulos")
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
    texto = (80, 326, 920, 230) if o.v else (100, 196, 900, 190)
    html, i = o.frase(d["que"], texto[2] - 50, texto[3] - 20, 2, "pst-que pst-dato")
    o.bloque(html, texto, 7, justo="flex-start")
    o.salen([i], 0.1)


def _partes(o, d: dict, caja: Caja) -> None:
    """Una figura grande con sus partes señaladas."""
    X, Y, w, h = caja
    partes, t = d["partes"], Taller(o.c.uid, o.datos["aspecto"])
    f = _de_trazos(d) if "trazos" in d else dibujada(d)
    # Las señales van encima y debajo, que es donde hay ancho; en una figura alta, a los lados.
    tendida = "trazos" in d or f.alto / f.ancho * w * 0.9 <= h - 260
    if tendida:
        k = min(w * 0.94 / f.ancho, (h - 260) / f.alto)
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
        ancho = min(340, w / 3 - 10)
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
                ly = 122 if arriba else h - 122
                dib += senal(x, y, f"L{ix + ancho / 2:.0f} {ly:.0f}", o.c.uid("sen"), entran[id(p)])
                rot.append(((p["nombre"], "", (X + ix, Y + (0 if arriba else h - 118), ancho, 132), "center", entran[id(p)] + 0.25), "flex-end" if arriba else "flex-start"))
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
                rot.append(((p["nombre"], "", (X + (w - ancho + 10 if lado else 0), Y + ly - 66, ancho - 10, 132), "flex-start" if lado else "flex-end", entran[id(p)] + 0.25), "center"))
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
