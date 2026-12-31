"""dibujos.py — lo que la Historia narrada dibuja sola (SVG), para las escenas sin foto ni clip.

Tres cosas, con los colores del `tono` de la historia (`TONOS`): un **lugar** entero compuesto para su formato
(`lugar`), una o dos **personas** de espaldas, sin cara (`personas`), y un **objeto** (`objeto`). Todo es propio: no hay
nada que anotar en `FUENTES.md`. Las funciones son puras: lo mismo de entrada da el mismo SVG, y `semilla` solo mueve
lo que no cuenta nada (qué ventanas están encendidas, dónde cae la luna), para que dos historias no repitan el fondo.
"""
import random

LUGARES = ("ventana", "puerta", "calle", "mesa", "camino")
OBJETOS = ("carta", "llave", "anillo", "maleta", "telefono", "caja", "foto")
POSES = ("espaldas", "pie")
PELOS = ("corto", "largo", "recogido", "capucha")
ROPAS = ("acento", "clara", "media", "oscura")
PIELES = {"clara": "#e3b594", "media": "#b97f5a", "oscura": "#6f452f"}

# Los tonos: la paleta entera de una historia. Los de dibujar son `cielo`…`sombra`; los demás los usa `escenas.py`.
TONOS = {
    # La noche: azul profundo y una lámpara.
    "noche": dict(
        cielo="#1a2a52", cielo2="#3f5b93", astro="#f6e7bd", pared="#1c2440", pared2="#121830", suelo="#0e1326",
        mueble="#2c365c", luz="#ffc45c", sombra="#090c18", acento="#ffc45c", clara="#c9d2ec", media="#4f6197",
        oscura="#1a2038", fondo="#141b33", fondo2="#24305a", tinta="#f3f0e6", papel="#f3ead6", voz="#ffc45c",
        grado="saturate(.82) contrast(1.08) brightness(.86)", velo="rgba(6,9,20,.62)"),
    # La casa: barro, crema y sol de tarde.
    "hogar": dict(
        cielo="#f7c98b", cielo2="#fbe6c0", astro="#fff4d8", pared="#e9c7a0", pared2="#d6a678", suelo="#a8623f",
        mueble="#8a4a31", luz="#fff0c9", sombra="#4a241b", acento="#cf4b27", clara="#fbeedb", media="#c98455",
        oscura="#5d2f24", fondo="#f1d9b8", fondo2="#e2b384", tinta="#3c1d16", papel="#fff8ea", voz="#ffb066",
        grado="sepia(.2) saturate(1.12) contrast(1.02)", velo="rgba(60,26,16,.5)"),
    # La oficina: luz fría y un solo azul.
    "frio": dict(
        cielo="#a9c3d8", cielo2="#e4eef5", astro="#ffffff", pared="#cfdbe5", pared2="#b3c3d1", suelo="#8397a8",
        mueble="#5a6f82", luz="#f7fcff", sombra="#1c2a38", acento="#1c62d6", clara="#f4f8fb", media="#7f98ad",
        oscura="#31465a", fondo="#dbe5ed", fondo2="#b7c8d6", tinta="#13202c", papel="#ffffff", voz="#7cc0ff",
        grado="saturate(.68) contrast(1.06) brightness(1.03) hue-rotate(-6deg)", velo="rgba(12,24,36,.52)"),
    # El papel: tinta sobre crema y un sello rojo; las fotos, en blanco y negro.
    "papel": dict(
        cielo="#d8d0bf", cielo2="#efe9dc", astro="#fffdf6", pared="#e6dfd0", pared2="#cdc4b1", suelo="#9b917e",
        mueble="#5d564a", luz="#fffaf0", sombra="#1f1c17", acento="#c02f1d", clara="#faf6ec", media="#a89d88",
        oscura="#3b362d", fondo="#eee7d9", fondo2="#d9cfbb", tinta="#1f1c17", papel="#fffdf7", voz="#ff8069",
        grado="grayscale(1) contrast(1.16) brightness(1.02)", velo="rgba(24,20,14,.52)"),
    # La calle: verde de semáforo y amarillo de letrero.
    "calle": dict(
        cielo="#0d3b3c", cielo2="#2b7a6c", astro="#f4e04d", pared="#12494a", pared2="#0c3334", suelo="#082324",
        mueble="#1d6462", luz="#f4e04d", sombra="#041516", acento="#f4e04d", clara="#d9f2e6", media="#3f9384",
        oscura="#0b2d2e", fondo="#0c3435", fondo2="#17605b", tinta="#f3fff8", papel="#f7f6e4", voz="#f4e04d",
        grado="saturate(1.18) contrast(1.14) brightness(.9)", velo="rgba(2,18,18,.6)"),
}


def _n(x: float) -> str:
    return f"{x:.1f}".rstrip("0").rstrip(".")


def _rect(x, y, w, h, color, r=0, extra=""):
    return f'<rect x="{_n(x)}" y="{_n(y)}" width="{_n(w)}" height="{_n(h)}" rx="{_n(r)}" fill="{color}"{extra}/>'


def _poli(puntos, color, extra=""):
    return f'<polygon points="{" ".join(f"{_n(x)},{_n(y)}" for x, y in puntos)}" fill="{color}"{extra}/>'


def _circulo(x, y, r, color, extra=""):
    return f'<circle cx="{_n(x)}" cy="{_n(y)}" r="{_n(r)}" fill="{color}"{extra}/>'


def _trazo(d, color, ancho, extra=""):
    return (f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{_n(ancho)}" stroke-linecap="round" '
            f'stroke-linejoin="round"{extra}/>')


def _degradado(id, a, b, vertical=True):
    fin = 'x2="0" y2="1"' if vertical else 'x2="1" y2="0"'
    return (f'<linearGradient id="{id}" x1="0" y1="0" {fin}><stop offset="0" stop-color="{a}"/>'
            f'<stop offset="1" stop-color="{b}"/></linearGradient>')


def _halo(id, color, fuerza=0.75):
    return (f'<radialGradient id="{id}"><stop offset="0" stop-color="{color}" stop-opacity="{fuerza}"/>'
            f'<stop offset="1" stop-color="{color}" stop-opacity="0"/></radialGradient>')


def suelo_de(w: float, h: float) -> float:
    """La altura del suelo: en vertical, por encima de los subtítulos; en horizontal, casi abajo."""
    return h * (0.70 if h > w else 0.80)


def centro_de(w: float, h: float) -> float:
    """Dónde va lo que importa del lugar: al centro en vertical y a un tercio en horizontal (la persona, al otro)."""
    return w * (0.5 if h > w else 0.64)


def lugar(nombre: str, w: int, h: int, tono: str, semilla: int = 0, id: str = "l") -> str:
    """Un lugar dibujado a todo el cuadro de `w`×`h`, compuesto para esa medida. `id` hace únicos sus degradados."""
    t, azar = TONOS[tono], random.Random(semilla)
    u, v = min(w, h) / 1080, h > w
    y0, cx = suelo_de(w, h), centro_de(w, h)
    defs = [_degradado(f"{id}c", t["cielo"], t["cielo2"]), _degradado(f"{id}p", t["pared"], t["pared2"]),
            _halo(f"{id}h", t["luz"]), _halo(f"{id}s", t["luz"], 0.4)]
    cielo, pared, halo, suave = (f"url(#{id}{x})" for x in "cphs")
    p: list[str] = []

    if nombre == "ventana":
        an, al = (640 * u, 860 * u) if v else (760 * u, 620 * u)
        x, y = cx - an / 2, h * (0.13 if v else 0.09)
        p += [_rect(0, 0, w, h, pared), _rect(0, y0, w, h - y0, t["suelo"]), _rect(0, y0 - 26 * u, w, 26 * u, t["mueble"])]
        p.append(f'<clipPath id="{id}v"><rect x="{_n(x)}" y="{_n(y)}" width="{_n(an)}" height="{_n(al)}"/></clipPath>'
                 f'<g clip-path="url(#{id}v)">')
        p.append(_rect(x, y, an, al, cielo))
        ax, ay = x + an * azar.uniform(0.24, 0.76), y + al * azar.uniform(0.2, 0.34)
        p += [_circulo(ax, ay, 230 * u, suave), _circulo(ax, ay, 64 * u, t["astro"])]
        bx = x - 20 * u
        while bx < x + an:
            b, a = azar.uniform(70, 130) * u, azar.uniform(0.18, 0.42) * al
            p.append(_rect(bx, y + al - a, b, a, t["mueble"], extra=' opacity=".75"'))
            for fy in range(int(a // (46 * u))):
                if azar.random() < 0.55:
                    p.append(_rect(bx + b * azar.choice((0.2, 0.58)), y + al - a + (18 + fy * 46) * u, 14 * u, 20 * u, t["luz"],
                                   extra=' opacity=".8"'))
            bx += b + 8 * u
        p.append("</g>")
        g = 20 * u
        p += [f'<rect x="{_n(x)}" y="{_n(y)}" width="{_n(an)}" height="{_n(al)}" fill="none" stroke="{t["clara"]}" stroke-width="{_n(g)}"/>',
              _rect(cx - g / 3, y, g * 0.66, al, t["clara"]), _rect(x, y + al * 0.42, an, g * 0.66, t["clara"]),
              _rect(x - 44 * u, y + al, an + 88 * u, 34 * u, t["clara"], 6 * u)]
        for lado in (-1, 1):
            q = cx + lado * (an / 2 + 26 * u)
            fin = q + lado * 150 * u
            p.append(f'<path d="M{_n(q - lado * 70 * u)} {_n(y - 50 * u)} C{_n(q + lado * 10 * u)} {_n(y + al * .4)} '
                     f'{_n(q - lado * 20 * u)} {_n(y + al * .8)} {_n(q + lado * 30 * u)} {_n(y + al + 110 * u)} L{_n(fin)} '
                     f'{_n(y + al + 110 * u)} L{_n(fin)} {_n(y - 50 * u)}Z" fill="{t["acento"]}" opacity=".92"/>')
            for k in (0.35, 0.65):
                xx = q + lado * 150 * u * k
                p.append(_trazo(f"M{_n(xx)} {_n(y - 40 * u)}L{_n(xx + lado * 14 * u)} {_n(y + al + 100 * u)}", t["sombra"], 5 * u,
                                ' opacity=".28"'))
        p.append(_rect(x - 170 * u, y - 66 * u, an + 340 * u, 18 * u, t["mueble"], 9 * u))
        p.append(_poli([(cx - an * .42, y0), (cx + an * .42, y0), (cx + an * .8, h), (cx - an * .62, h)], t["luz"], ' opacity=".16"'))

    elif nombre == "puerta":
        an, al = (400 * u, 860 * u) if v else (360 * u, 690 * u)
        x, y = cx - an / 2, y0 - al
        p += [_rect(0, 0, w, h, pared), _rect(0, y0, w, h - y0, t["suelo"])]
        paso = 150 * u
        k = 0
        while k * paso < w:
            p.append(_rect(k * paso, 0, 3 * u, y0, t["sombra"], extra=' opacity=".12"'))
            k += 1
        p += [_rect(0, y0 - 210 * u, w, 10 * u, t["mueble"], extra=' opacity=".7"'), _rect(0, y0 - 30 * u, w, 30 * u, t["mueble"])]
        p += [_circulo(cx, y + al * .5, 760 * u, suave), _rect(x - 34 * u, y - 34 * u, an + 68 * u, al + 34 * u, t["mueble"], 6 * u),
              _rect(x, y, an, al, t["luz"])]
        # La hoja, entreabierta hacia dentro: se ve en escorzo y deja pasar la luz.
        hoja = an * azar.uniform(0.42, 0.56)
        p.append(_poli([(x, y), (x + hoja, y + 46 * u), (x + hoja, y0 - 26 * u), (x, y0)], t["oscura"]))
        for f0, f1 in ((0.08, 0.44), (0.54, 0.9)):
            p.append(_poli([(x + hoja * .2, y + al * f0 + 8 * u), (x + hoja * .8, y + al * f0 + 34 * u),
                            (x + hoja * .8, y + al * f1 - 6 * u), (x + hoja * .2, y + al * f1)], t["sombra"], ' opacity=".4"'))
        p.append(_circulo(x + hoja * .87, y + al * .52, 13 * u, t["acento"]))
        p.append(_poli([(x + hoja * .7, y0), (x + an, y0), (x + an * 1.9, h), (x - an * .1, h)], t["luz"], ' opacity=".5"'))
        # Un cuadro torcido en la pared.
        fx, fy = (w * .1, h * .3) if v else (w * .16, h * .22)
        p.append(f'<g transform="rotate({azar.choice((-4, 3, 5))} {_n(fx + 80 * u)} {_n(fy + 100 * u)})">'
                 + _rect(fx, fy, 160 * u, 200 * u, t["mueble"], 4 * u) + _rect(fx + 16 * u, fy + 16 * u, 128 * u, 168 * u, t["clara"])
                 + _poli([(fx + 16 * u, fy + 184 * u), (fx + 70 * u, fy + 90 * u), (fx + 144 * u, fy + 184 * u)], t["media"]) + "</g>")

    elif nombre == "calle":
        p.append(_rect(0, 0, w, h, cielo))
        ax, ay = w * azar.uniform(.18, .8), h * (0.17 if v else 0.2)
        p += [_circulo(ax, ay, 300 * u, suave), _circulo(ax, ay, 74 * u, t["astro"])]
        for capa, (color, tope, op) in enumerate(((t["pared"], .56, .7), (t["pared2"], .42, 1))):
            bx = -azar.uniform(0, 90) * u
            while bx < w:
                b, a = azar.uniform(170, 290) * u, y0 * azar.uniform(tope - .14, tope)
                p.append(_rect(bx, y0 - a, b, a, color, extra=f' opacity="{op}"'))
                if capa:
                    p.append(_rect(bx - 8 * u, y0 - a, b + 16 * u, 16 * u, t["mueble"]))
                    for fy in range(int((a - 60 * u) // (96 * u))):
                        for fx in range(int((b - 30 * u) // (70 * u))):
                            encendida = azar.random() < .34
                            p.append(_rect(bx + (30 + fx * 70) * u, y0 - a + (54 + fy * 96) * u, 36 * u, 52 * u,
                                           t["luz"] if encendida else t["sombra"], 3 * u, f' opacity="{.92 if encendida else .35}"'))
                bx += b + 6 * u
        p += [_rect(0, y0, w, h - y0, t["suelo"]), _rect(0, y0, w, 26 * u, t["mueble"])]
        lx, ly = cx + (230 * u if v else 330 * u), y0 - 760 * u
        p += [_poli([(lx - 128 * u, ly + 36 * u), (lx - 72 * u, ly + 36 * u), (lx + 190 * u, y0 + 150 * u), (lx - 400 * u, y0 + 150 * u)],
                    t["luz"], ' opacity=".2"'),
              f'<ellipse cx="{_n(lx - 105 * u)}" cy="{_n(y0 + 150 * u)}" rx="{_n(296 * u)}" ry="{_n(40 * u)}" fill="{t["luz"]}" opacity=".28"/>',
              _trazo(f"M{_n(lx)} {_n(y0 + 40 * u)}V{_n(ly + 60 * u)}Q{_n(lx)} {_n(ly)} {_n(lx - 90 * u)} {_n(ly + 6 * u)}", t["sombra"], 18 * u),
              _circulo(lx - 100 * u, ly + 36 * u, 120 * u, halo), _rect(lx - 142 * u, ly + 6 * u, 84 * u, 30 * u, t["sombra"], 12 * u)]

    elif nombre == "mesa":
        p += [_rect(0, 0, w, h, pared), _rect(0, y0 - 40 * u, w, h, t["suelo"])]
        for k in range(1, 6):
            p.append(_rect(0, (y0 - 40 * u) * k / 6, w, 3 * u, t["sombra"], extra=' opacity=".1"'))
        ly = h * (0.19 if v else 0.2)
        my, ancho_m = y0 - 150 * u, (430 * u if v else 560 * u)
        p += [_poli([(cx - 110 * u, ly + 90 * u), (cx + 110 * u, ly + 90 * u), (cx + ancho_m * 1.05, my), (cx - ancho_m * 1.05, my)],
                    t["luz"], ' opacity=".26"'),
              _rect(cx - 3 * u, 0, 6 * u, ly, t["sombra"]), _circulo(cx, ly + 96 * u, 190 * u, halo),
              f'<path d="M{_n(cx - 130 * u)} {_n(ly + 96 * u)}Q{_n(cx - 110 * u)} {_n(ly - 14 * u)} {_n(cx)} {_n(ly - 14 * u)}T{_n(cx + 130 * u)} '
              f'{_n(ly + 96 * u)}Z" fill="{t["acento"]}"/>']
        # Dos sillas vacías, detrás de la mesa.
        for lado in (-1, 1):
            sx = cx + lado * ancho_m * .55
            p += [_rect(sx - 80 * u, my - 250 * u, 160 * u, 26 * u, t["oscura"], 12 * u)]
            p += [_rect(sx + d * u - 9 * u, my - 240 * u, 18 * u, 250 * u, t["oscura"], 6 * u) for d in (-64, 0, 64)]
        p += [_poli([(cx - ancho_m, my), (cx + ancho_m, my), (cx + ancho_m * 1.16, my + 84 * u), (cx - ancho_m * 1.16, my + 84 * u)], t["mueble"]),
              _rect(cx - ancho_m * 1.16, my + 84 * u, ancho_m * 2.32, 34 * u, t["oscura"], 4 * u)]
        p += [_rect(cx + lado * ancho_m - 20 * u, my + 118 * u, 40 * u, 330 * u, t["oscura"]) for lado in (-1, 1)]
        tx, ty = cx - 190 * u, my + 30 * u
        p += [_trazo(f"M{_n(tx + 38 * u)} {_n(ty - 62 * u)}q{_n(46 * u)} {_n(2 * u)} {_n(4 * u)} {_n(42 * u)}", t["clara"], 11 * u),
              f'<path d="M{_n(tx - 44 * u)} {_n(ty - 80 * u)}h{_n(88 * u)}q0 {_n(80 * u)} {_n(-30 * u)} {_n(84 * u)}h{_n(-28 * u)}q{_n(-30 * u)} '
              f'{_n(-4 * u)} {_n(-30 * u)} {_n(-84 * u)}Z" fill="{t["clara"]}"/>',
              _poli([(cx + 70 * u, my + 22 * u), (cx + 236 * u, my + 14 * u), (cx + 262 * u, my + 60 * u), (cx + 86 * u, my + 70 * u)], t["papel"]),
              _trazo(f"M{_n(cx + 104 * u)} {_n(my + 36 * u)}l{_n(116 * u)} {_n(-5 * u)}M{_n(cx + 110 * u)} {_n(my + 50 * u)}l{_n(80 * u)} {_n(-3 * u)}",
                     t["media"], 4 * u)]

    else:  # camino
        hz = y0 - (330 * u if v else 230 * u)
        ax = cx + azar.uniform(-120, 120) * u
        # El sol, entero por encima de las montañas y dentro del cuadro también en el encuadre cercano.
        rs, ay = (130 * u, hz - 370 * u) if v else (108 * u, hz - 300 * u)
        p += [_rect(0, 0, w, h, cielo), _circulo(ax, ay, 430 * u, suave), _circulo(ax, ay, rs, t["astro"])]
        for color, alto, desfase in ((t["pared"], 190, 0), (t["pared2"], 96, 1)):
            puntos, n = [(0, h)], 9
            for k in range(n + 1):
                puntos.append((w * k / n, hz + 40 * u - (alto * (0.45 + 0.55 * azar.random())) * u * (1 if (k + desfase) % 2 else .45)))
            d = f"M0 {_n(h)}L" + " ".join(f"{_n(x)} {_n(y)}" for x, y in puntos[1:]) + f"L{_n(w)} {_n(h)}Z"
            p.append(f'<path d="{d}" fill="{color}" stroke="{color}" stroke-width="{_n(60 * u)}" stroke-linejoin="round"/>')
        p += [_rect(0, hz + 40 * u, w, h, t["suelo"]),
              _poli([(cx - 26 * u, hz + 40 * u), (cx + 26 * u, hz + 40 * u), (cx + 640 * u, h), (cx - 640 * u, h)], t["oscura"])]
        largo = h - hz - 40 * u
        for k in range(7):
            a, b = (k / 7) ** 1.7, ((k + .5) / 7) ** 1.7
            p.append(_poli([(cx - (2 + 12 * a) * u, hz + 40 * u + largo * a), (cx + (2 + 12 * a) * u, hz + 40 * u + largo * a),
                            (cx + (2 + 12 * b) * u, hz + 40 * u + largo * b), (cx - (2 + 12 * b) * u, hz + 40 * u + largo * b)], t["luz"]))
        lado = azar.choice((-1, 1)) if v else 1  # en horizontal, a la izquierda va la persona
        for k in range(4):
            e = .22 + .3 * k
            px, py = cx + lado * (110 + 250 * k) * u, hz + 40 * u + largo * .11 * k
            p += [_rect(px - 7 * u * e, py - 460 * u * e, 14 * u * e + 2, 470 * u * e, t["sombra"]),
                  _rect(px - 70 * u * e, py - 420 * u * e, 140 * u * e, 12 * u * e + 1, t["sombra"])]

    return (f'<svg class="hn-lugar" viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">'
            f'<defs>{"".join(defs)}</defs>{"".join(p)}</svg>')


# ------------------------------------------------------------------ las personas, de espaldas

def _cabeza(x: float, y: float, r: float, pelo: str, piel: str, color_pelo: str, ropa: str) -> str:
    """Una cabeza vista por detrás: `x`,`y` es su centro y `r` su radio. Solo hay pelo, orejas y cuello: nunca una cara."""
    cuello = _rect(x - r * .4, y + r * .5, r * .8, r * 1.15, piel, r * .25)
    orejas = _circulo(x - r * .93, y + r * .16, r * .2, piel) + _circulo(x + r * .93, y + r * .16, r * .2, piel)
    if pelo == "capucha":
        return cuello + (f'<path d="M{_n(x - r * 1.75)} {_n(y + r * 2.05)}C{_n(x - r * 1.1)} {_n(y + r * 1.5)} {_n(x - r * 1.62)} {_n(y - r * 1.3)} '
                         f'{_n(x)} {_n(y - r * 1.3)}S{_n(x + r * 1.1)} {_n(y + r * 1.5)} {_n(x + r * 1.75)} {_n(y + r * 2.05)}Q{_n(x)} {_n(y + r * 2.5)} '
                         f'{_n(x - r * 1.75)} {_n(y + r * 2.05)}Z" fill="{ropa}"/>'
                         + _trazo(f"M{_n(x - r * 1.5)} {_n(y + r * 2.0)}Q{_n(x)} {_n(y + r * 2.4)} {_n(x + r * 1.5)} {_n(y + r * 2.0)}", "#000", r * .07, ' opacity=".22"')
                         + _trazo(f"M{_n(x)} {_n(y - r * 1.2)}V{_n(y + r * 2.1)}", "#000", r * .05, ' opacity=".16"'))
    casco = (f'<path d="M{_n(x - r)} {_n(y + r * .42)}C{_n(x - r * 1.12)} {_n(y - r * .7)} {_n(x - r * .6)} {_n(y - r * 1.12)} {_n(x)} {_n(y - r * 1.12)}'
             f'S{_n(x + r * 1.12)} {_n(y - r * .7)} {_n(x + r)} {_n(y + r * .42)}C{_n(x + r * .8)} {_n(y + r * 1.0)} {_n(x - r * .8)} {_n(y + r * 1.0)} '
             f'{_n(x - r)} {_n(y + r * .42)}Z" fill="{color_pelo}"/>')
    if pelo == "largo":
        melena = (f'<path d="M{_n(x - r * 1.04)} {_n(y - r * .2)}C{_n(x - r * 1.3)} {_n(y + r * 1.2)} {_n(x - r * 1.2)} {_n(y + r * 2.1)} '
                  f'{_n(x - r * .86)} {_n(y + r * 2.5)}Q{_n(x)} {_n(y + r * 2.8)} {_n(x + r * .86)} {_n(y + r * 2.5)}C{_n(x + r * 1.2)} {_n(y + r * 2.1)} '
                  f'{_n(x + r * 1.3)} {_n(y + r * 1.2)} {_n(x + r * 1.04)} {_n(y - r * .2)}Z" fill="{color_pelo}"/>')
        hebras = "".join(_trazo(f"M{_n(x + d * r * .5)} {_n(y - r * .3)}Q{_n(x + d * r * .72)} {_n(y + r * 1.1)} {_n(x + d * r * .55)} {_n(y + r * 2.3)}",
                                "#fff", r * .04, ' opacity=".14"') for d in (-1, 0, 1))
        return cuello + melena + casco + hebras
    if pelo == "recogido":
        return cuello + orejas + casco + _circulo(x, y - r * 1.22, r * .5, color_pelo) + _trazo(
            f"M{_n(x - r * .3)} {_n(y - r * .86)}Q{_n(x)} {_n(y - r * .72)} {_n(x + r * .3)} {_n(y - r * .86)}", "#fff", r * .06, ' opacity=".25"')
    return cuello + orejas + casco


def _persona(x: float, base: float, e: float, pose: str, quien: dict, t: dict, lado: int = 1) -> str:
    """Una persona de espaldas. `pose`: `espaldas` (de los hombros a la cabeza, cerca) o `pie` (entera, sobre `base`)."""
    piel = PIELES[quien.get("piel") or "media"]
    ropa = t[quien.get("ropa") or "media"]
    pelo = quien.get("pelo") or "corto"
    color_pelo = t["sombra"]
    if pose == "espaldas":
        r = 118 * e
        cy = base - 700 * e
        cuerpo = (f'<path d="M{_n(x - 400 * e)} {_n(base + 60 * e)}C{_n(x - 392 * e)} {_n(base - 330 * e)} {_n(x - 330 * e)} {_n(base - 430 * e)} '
                  f'{_n(x - 130 * e)} {_n(base - 486 * e)}Q{_n(x)} {_n(base - 440 * e)} {_n(x + 130 * e)} {_n(base - 486 * e)}'
                  f'C{_n(x + 330 * e)} {_n(base - 430 * e)} {_n(x + 392 * e)} {_n(base - 330 * e)} {_n(x + 400 * e)} {_n(base + 60 * e)}Z" ')
        pliegues = "".join(_trazo(f"M{_n(x + d * 236 * e)} {_n(base - 250 * e)}Q{_n(x + d * 214 * e)} {_n(base - 100 * e)} {_n(x + d * 236 * e)} {_n(base + 60 * e)}",
                                  "#000", 7 * e, ' opacity=".2"') for d in (-1, 1))
        contraluz = f'<g transform="translate({_n(9 * e)} {_n(-7 * e)})">{cuerpo}fill="{t["luz"]}" opacity=".85"/></g>'
        tela = f'{cuerpo}fill="{ropa}"/>{pliegues}'
        return contraluz + tela + _cabeza(x, cy, r, pelo, piel, color_pelo, ropa)
    # De pie, entera: 640 de alto con e = 1. Una mano cae y la otra va al bolsillo de `lado`: dos brazos iguales y
    # tiesos parecen un muñeco.
    def va(puntos: str, d: int = 1) -> str:
        """Un trazado escrito con el centro en 0 y el suelo en 0, puesto en su sitio; `d` lo refleja."""
        fuera = []
        for x_y in puntos.split():
            letra = x_y[0] if x_y[0].isalpha() else ""
            px, _, py = x_y[len(letra):].partition(",")
            fuera.append(letra + (f"{_n(x + d * float(px) * e)} {_n(base + float(py) * e)}" if py else ""))
        return " ".join(fuera)

    r = 45 * e
    cy = base - 592 * e
    piernas = "".join(
        f'<path d="{va("M0,-292 L70,-292 C72,-190 60,-120 57,-16 L25,-16 C25,-120 18,-190 0,-236 Z", d)}" fill="{t["sombra"]}"/>'
        f'<path d="{va("M21,-2 C19,-24 30,-30 41,-30 C54,-30 64,-22 63,-2 Z", d)}" fill="{t["sombra"]}"/>' for d in (-1, 1))
    cae = "M58,-514 C96,-506 108,-470 110,-420 C112,-372 110,-330 105,-280 L79,-280 C80,-340 78,-390 66,-440 Z"
    bolsillo = "M58,-514 C98,-506 110,-468 122,-404 C128,-376 126,-362 114,-344 L84,-286 L58,-302 L88,-368 C84,-400 76,-424 66,-440 Z"
    mano = f'<path d="{va("M81,-284 L103,-284 C107,-262 104,-240 92,-238 C80,-240 78,-262 81,-284 Z", -lado)}" fill="{piel}"/>'
    brazos = mano + f'<path d="{va(cae, -lado)}" fill="{ropa}"/><path d="{va(bolsillo, lado)}" fill="{ropa}"/>'
    # Donde el brazo se separa del cuerpo.
    pliegues = (_trazo(va("M72,-452 C82,-400 82,-340 80,-290", -lado), "#000", 4 * e, ' opacity=".2"')
                + _trazo(va("M72,-452 C80,-424 86,-396 88,-370 L64,-312", lado), "#000", 4 * e, ' opacity=".2"')
                + _trazo(va("M-46,-276 Q0,-266 46,-276"), "#000", 4 * e, ' opacity=".14"'))
    torso = f'<path d="{va("M-24,-534 C-44,-522 -66,-518 -84,-498 C-76,-440 -70,-390 -72,-340 L-75,-268 Q0,-254 75,-268 L72,-340 C70,-390 76,-440 84,-498 C66,-518 44,-522 24,-534 Z")}" '
    contraluz = f'<g transform="translate({_n(6 * e)} {_n(-4 * e)})">{torso}fill="{t["luz"]}" opacity=".8"/></g>'
    piso = f'<ellipse cx="{_n(x)}" cy="{_n(base)}" rx="{_n(120 * e)}" ry="{_n(14 * e)}" fill="#000" opacity=".32"/>'
    return piso + piernas + contraluz + f'{torso}fill="{ropa}"/>' + brazos + pliegues + _cabeza(x, cy, r, pelo, piel, color_pelo, ropa)


def personas(quienes: list[dict], pose: str, w: int, h: int, tono: str) -> str:
    """
    De una a dos personas de espaldas, para ir encima de un lugar o de una foto. `quienes`: `pelo`, `ropa` y `piel` de cada
    una. En vertical, al centro; en horizontal, a la izquierda, con el lugar a la derecha.
    """
    t = TONOS[tono]
    u, v = min(w, h) / 1080, h > w
    cx = w * (0.5 if v else 0.3)
    dos = len(quienes) > 1
    if pose == "espaldas":
        # En vertical, los hombros pasan por detrás de los subtítulos y siguen hasta el borde de abajo.
        e = u * ((1.02 if v else 1.0) * (.74 if dos else 1))
        base, aparte = h, 262 * e
        if v:
            base = h - 330 * u if not dos else h - 420 * u
        dentro = "".join(_persona(cx + d * aparte, base, e, pose, q, t) for d, q in zip((-1, 1) if dos else (0,), quienes))
        # Por debajo de la base sigue la ropa: sin esto, en vertical el cuerpo flotaría.
        falda = "".join(_rect(cx + d * aparte - 400 * e, base + 58 * e, 800 * e, h - base, t[q.get("ropa") or "media"])
                        for d, q in zip((-1, 1) if dos else (0,), quienes)) if v else ""
        dentro = falda + dentro
    else:
        e, base = u * (1.12 if v else 1.0), suelo_de(w, h) + 70 * u
        aparte = 176 * e
        dentro = "".join(_persona(cx + d * aparte, base, e, pose, q, t, d or 1) for d, q in zip((-1, 1) if dos else (0,), quienes))
    return f'<svg class="hn-lugar" viewBox="0 0 {w} {h}" width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg">{dentro}</svg>'


# ------------------------------------------------------------------ los objetos

def objeto(nombre: str, tono: str) -> str:
    """Un objeto dibujado, en un cuadrado de 700×700."""
    t = TONOS[tono]
    papel, tinta, acento, media, oscura, clara, luz = (t[k] for k in ("papel", "sombra", "acento", "media", "oscura", "clara", "luz"))
    if nombre == "carta":
        d = (_rect(150, 90, 400, 330, papel, 8) + "".join(_rect(190, 140 + k * 40, 320 - 70 * (k % 3), 10, media, 5, ' opacity=".7"') for k in range(6))
             + _rect(80, 290, 540, 340, clara, 14) + _poli([(80, 304), (350, 500), (620, 304), (620, 630), (80, 630)], papel)
             + _trazo("M88 624L300 462M612 624L400 462", media, 6) + _trazo("M86 300L350 498L614 300", media, 6)
             + _circulo(350, 498, 46, acento) + _circulo(350, 498, 30, "#000", ' opacity=".16"') + _trazo("M336 498l10 12 20-24", papel, 7))
    elif nombre == "llave":
        d = ('<g transform="rotate(-38 350 350)">' + _rect(300, 322, 330, 56, acento, 10) + _rect(520, 370, 40, 74, acento, 6)
             + _rect(584, 370, 40, 54, acento, 6) + f'<circle cx="210" cy="350" r="112" fill="none" stroke="{acento}" stroke-width="58"/>'
             + _rect(300, 328, 330, 12, "#fff", 6, ' opacity=".35"') + _trazo("M126 300A98 98 0 0 1 240 256", "#fff", 11, ' opacity=".35"') + "</g>")
    elif nombre == "anillo":
        d = (f'<ellipse cx="350" cy="450" rx="176" ry="176" fill="none" stroke="{acento}" stroke-width="44"/>'
             + _trazo("M206 372A176 176 0 0 0 200 520", "#fff", 12, ' opacity=".45"') + _poli([(262, 170), (438, 170), (490, 226), (350, 344), (210, 226)], clara)
             + _poli([(262, 170), (310, 226), (210, 226)], "#fff", ' opacity=".7"') + _poli([(310, 226), (390, 226), (350, 344)], media, ' opacity=".55"')
             + _poli([(438, 170), (390, 226), (490, 226)], media, ' opacity=".35"') + _trazo("M210 226H490M262 170L310 226L350 170L390 226L438 170", tinta, 4, ' opacity=".35"')
             + "".join(_trazo(f"M{x} {y}l{a} {b}", luz, 9) for x, y, a, b in ((350, 128, 0, -52), (506, 150, 36, -38), (194, 150, -36, -38))))
    elif nombre == "maleta":
        d = (_trazo("M268 210V140Q268 112 296 112H404Q432 112 432 140V210", media, 26) + _rect(96, 204, 508, 370, acento, 38)
             + _rect(96, 330, 508, 26, "#000", 0, ' opacity=".18"') + "".join(_rect(x, 204, 46, 370, oscura) + _rect(x - 5, 316, 56, 54, luz, 8) for x in (180, 474))
             + _rect(120, 226, 460, 12, "#fff", 6, ' opacity=".28"') + "".join(_rect(x, 566, 60, 26, oscura, 10) for x in (136, 504))
             + f'<g transform="rotate(8 350 460)">{_rect(278, 420, 144, 84, papel, 8)}{_rect(298, 442, 100, 10, media, 5)}{_rect(298, 466, 70, 10, media, 5)}</g>')
    elif nombre == "telefono":
        d = ('<g transform="rotate(-7 350 350)">' + _rect(196, 46, 308, 608, media, 48) + _rect(214, 66, 272, 568, oscura, 34)
             + _rect(312, 82, 76, 18, tinta, 9) + _rect(236, 262, 228, 96, papel, 20) + _circulo(274, 310, 22, acento) + _rect(310, 290, 126, 12, media, 6)
             + _rect(310, 316, 84, 12, media, 6) + _rect(236, 374, 228, 96, papel, 20, ' opacity=".45"') + _rect(300, 606, 100, 9, clara, 4) + "</g>"
             + _circulo(498, 150, 38, acento))
    elif nombre == "caja":
        d = (_poli([(130, 270), (350, 190), (570, 270), (350, 356)], oscura) + _poli([(130, 270), (350, 356), (350, 630), (130, 530)], media)
             + _poli([(570, 270), (350, 356), (350, 630), (570, 530)], acento) + _poli([(130, 270), (350, 356), (270, 440), (50, 340)], clara)
             + _poli([(570, 270), (350, 356), (430, 440), (650, 340)], clara) + _poli([(130, 270), (350, 190), (300, 110), (90, 180)], media)
             + _poli([(570, 270), (350, 190), (400, 110), (610, 180)], media) + _poli([(130, 270), (350, 356), (270, 440), (50, 340)], "#000", ' opacity=".08"'))
    else:  # foto
        d = ('<g transform="rotate(5 350 350)">' + _rect(120, 70, 460, 560, papel, 10) + _rect(154, 104, 392, 396, t["cielo2"])
             + _circulo(436, 206, 46, t["astro"]) + f'<path d="M154 420Q250 340 350 396T546 372V500H154Z" fill="{t["pared2"]}"/>'
             + "".join(_circulo(x, y, 30, tinta) + f'<path d="M{x - 52} 500Q{x - 54} {y + 44} {x} {y + 38}T{x + 52} 500Z" fill="{c}"/>'
                       for x, y, c in ((300, 330, acento), (396, 352, oscura))) + "</g>"
             + '<g transform="rotate(-6 350 90)">' + _rect(262, 48, 176, 54, luz, 2, ' opacity=".72"') + "</g>")
    return f'<svg viewBox="0 0 700 700" xmlns="http://www.w3.org/2000/svg">{d}</svg>'
