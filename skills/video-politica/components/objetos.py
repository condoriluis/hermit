"""objetos.py — las cosas que se mueven por la mesa: carpetas, sellos, firmas, monedas, la grabadora, el reloj, el ferri, el mapa.

Complementa a `maqueta.py`, que pone el lugar y las maquetas. Aquí nada lleva texto, salvo el número de un pin, que repite el de su
letrero. Todo recibe el `Taller` de su dibujo, por sus colores, y sale en las medidas que se le piden, con la misma luz.
"""
import math
import random
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa el director
from maqueta import Taller, Tonos, bloque, mezcla, poli, recta  # noqa: E402


def cae(x: float, y: float, w: float, h: float, g: float = 0, radio: float = 6) -> str:
    """La sombra de algo tumbado en la mesa."""
    return f'<rect x="{x + 14:.0f}" y="{y + 22:.0f}" width="{w:.0f}" height="{h:.0f}" rx="{radio}" fill="#000" opacity="0.3"' + (f' transform="rotate({g} {x + w / 2:.0f} {y + h / 2:.0f})"' if g else "") + "/>"


def renglones(w: float, y: float, n: int, color: str, paso: float = 44, x: float = 0) -> str:
    """Unas líneas escritas que no se leen: el resto de un papel."""
    r = random.Random(f"{w:.0f}-{n}")
    return recta(color, paso * 0.26, "".join(f"M{x:.0f} {y + k * paso:.0f}h{w * (r.uniform(0.86, 1) if (k + 1) % 5 else 0.46):.0f}" for k in range(n)))


def hoja(t: Taller, w: float, h: float, lineas: int = 0, color: str = "") -> str:
    papel = color or t.c["papel"]
    return (cae(0, 0, w, h, radio=2) + f'<rect width="{w:.0f}" height="{h:.0f}" rx="2" fill="{papel}"/><path d="M0 {h:.0f}H{w:.0f}V0" fill="none" stroke="{mezcla(papel, "#5a4630", 0.3)}" stroke-width="3"/>'
            + (renglones(w * 0.76, h * 0.16, lineas, mezcla(papel, t.c["tinta"], 0.24), h * 0.78 / lineas, w * 0.12) if lineas else ""))


def carpeta(t: Taller, w: float, h: float, color: str = "") -> str:
    """Una carpeta con su pestaña y los papeles que asoman."""
    c = color or {"estudio": mezcla(t.c["mesa"], "#ffffff", 0.35), "hemiciclo": "#5d1f1c", "oficina": "#5f7078", "corcho": "#e0a243"}.get(t.lugar, "#d9b06a")
    s = cae(0, 0, w, h) + f'<path fill="{mezcla(c, "#000000", 0.24)}" d="M0 -{h * 0.09:.0f}h{w * 0.34:.0f}l{w * 0.05:.0f} {h * 0.09:.0f}H{w:.0f}V{h:.0f}H0Z"/>'
    s += f'<rect x="{w * 0.03:.0f}" y="{h * 0.02:.0f}" width="{w * 0.955:.0f}" height="{h * 0.9:.0f}" fill="{t.c["papel"]}"/><path fill="{c}" d="M0 {h * 0.06:.0f}H{w:.0f}V{h:.0f}H0Z"/>'
    return s + poli("#ffffff", (0, h * 0.06), (w * 0.5, h * 0.06), (w * 0.2, h), (0, h), mas=' opacity="0.09"') + recta(mezcla(c, "#ffffff", 0.4), 4, f"M2 {h * 0.06:.0f}H{w - 2:.0f}") + recta(mezcla(c, "#000000", 0.35), 3, f"M{w * 0.03:.0f} {h * 0.94:.0f}H{w * 0.97:.0f}")


def cruza(t: Taller, cual: str, w: float, h: float) -> str:
    """Lo que pasa por delante cuando se va de una prueba a la siguiente."""
    if cual == "carpeta":
        return carpeta(t, w, h)
    if cual == "plano":
        azul = mezcla(t.c["mesa"], "#1d4e86", 0.5)
        lineas = "".join(f"M{x:.0f} 40V{h - 40:.0f}" for x in range(60, int(w) - 40, 60)) + "".join(f"M40 {y}H{w - 40:.0f}" for y in range(60, int(h) - 40, 60))
        return (cae(0, 0, w, h) + f'<rect width="{w}" height="{h}" fill="{azul}"/><path d="{lineas}" stroke="#fff" stroke-width="1.6" opacity="0.2"/>'
                f'<g fill="none" stroke="#fff" stroke-width="6" opacity="0.85"><rect x="30" y="30" width="{w - 60}" height="{h - 60}"/><path d="M{w * 0.12:.0f} {h * 0.5:.0f}H{w * 0.72:.0f}M{w * 0.22:.0f} {h * 0.5:.0f}v{h * 0.22:.0f}M{w * 0.4:.0f} {h * 0.5:.0f}v{h * 0.22:.0f}M{w * 0.58:.0f} {h * 0.5:.0f}v{h * 0.22:.0f}M{w * 0.1:.0f} {h * 0.72:.0f}H{w * 0.88:.0f}"/></g>')
    if cual == "archivador":
        return carpeta(t, w, h) + "".join(f'<g transform="translate({w * k:.0f} {h * 0.03:.0f})"><rect x="-26" width="52" height="16" rx="8" fill="#2d3439"/>' + recta("#d5dce0", 9, "M-14 8V-34a14 14 0 0 1 28 0V8") + "</g>" for k in (0.44, 0.56))
    if cual == "acta":
        return hoja(t, w, h, 9) + f'<path fill="none" stroke="{t.c["acento"]}" stroke-width="16" d="M{w * 0.8:.0f} 0V{h:.0f}"/><circle cx="{w * 0.8:.0f}" cy="{h * 0.8:.0f}" r="{w * 0.075:.0f}" fill="#a3261d"/><circle cx="{w * 0.8:.0f}" cy="{h * 0.8:.0f}" r="{w * 0.05:.0f}" fill="none" stroke="#d2594c" stroke-width="6"/>'
    s = ""
    for k, (g, tono) in enumerate(((-9, "#8fb3c4"), (6, "#d9a05f"), (-2, "#8fae74"))):
        s += (f'<g transform="translate({k * w * 0.16:.0f} {k * h * 0.12:.0f}) rotate({g})">{hoja(t, w * 0.62, h * 0.7, color="#fffdf6")}<rect x="24" y="24" width="{w * 0.62 - 48:.0f}" height="{h * 0.7 - 110:.0f}" fill="{tono}"/>'
              + poli(mezcla(tono, "#20303a", 0.5), (24, h * 0.7 - 86), (w * 0.2, h * 0.3), (w * 0.34, h * 0.46), (w * 0.44, h * 0.36), (w * 0.62 - 24, h * 0.7 - 86)) + "</g>")
    return s


def tampon(color: str, r: float) -> str:
    """La huella redonda de un sello oficial, centrada en el origen."""
    puntas = "".join(f"M{math.cos(a) * r * 0.8:.0f} {math.sin(a) * r * 0.8:.0f}L{math.cos(a) * r * 0.9:.0f} {math.sin(a) * r * 0.9:.0f}" for a in (k * math.pi / 12 for k in range(24)))
    return (f'<g fill="none" stroke="{color}" stroke-width="{r * 0.075:.1f}" opacity="0.86"><circle r="{r}"/><circle r="{r * 0.7:.0f}"/><path d="{puntas}"/>'
            f'<path stroke-linejoin="round" d="M{-r * 0.4:.0f} {r * 0.3:.0f}H{r * 0.4:.0f}M{-r * 0.3:.0f} {r * 0.3:.0f}V{-r * 0.06:.0f}M0 {r * 0.3:.0f}V{-r * 0.06:.0f}M{r * 0.3:.0f} {r * 0.3:.0f}V{-r * 0.06:.0f}M{-r * 0.44:.0f} {-r * 0.1:.0f}H{r * 0.44:.0f}L0 {-r * 0.44:.0f}Z"/></g>')


def firma(n: int, w: float) -> str:
    """El trazo de una firma que no se lee: ninguna es la de nadie."""
    r = random.Random(f"firma-{n}")
    x, d = 0.0, f"M0 {w * 0.05:.0f}"
    while x < w * 0.8:
        p, a = w * r.uniform(0.07, 0.15), w * r.uniform(0.08, 0.2)
        d += f"c{p * 0.2:.0f} {-a:.0f} {p * 0.7:.0f} {-a:.0f} {p * 0.6:.0f} 0s{p * 0.1:.0f} {a * 0.6:.0f} {p * 0.5:.0f} {-a * 0.1:.0f}"
        x += p * 1.1
    return d + f"q{w * 0.1:.0f} {w * 0.08:.0f} {w * 0.24:.0f} {-w * 0.05:.0f}"


def monedas(t: Taller, n: int, w: float, h: float) -> str:
    """`n` monedas apiladas de `h` px de alto en total; apoyada en el origen."""
    n, paso, r = max(1, n), h / max(1, n), w / 2
    canto, borde = max(5.0, paso), r * 0.32
    s, junta, luz = f'<path fill="#a87417" d="M{-r:.0f} 0V{-h:.0f}H{r:.0f}V0a{r:.0f} {borde:.0f} 0 0 1 {-2 * r:.0f} 0Z"/>', "", ""
    s += f'<path fill="#e3b03a" d="M{-r * 0.82:.0f} {borde * 0.56:.0f}V{-h:.0f}H{-r * 0.2:.0f}V{borde * 0.97:.0f}Z" opacity="0.75"/><path fill="#5e3d08" opacity="0.4" d="M{r * 0.45:.0f} {borde * 0.88:.0f}V{-h:.0f}H{r:.0f}V0Z"/>'
    for k in range(1, n):
        junta += f"M{-r:.0f} {-k * paso:.1f}a{r:.0f} {borde:.0f} 0 0 0 {2 * r:.0f} 0"
        luz += f"M{-r * 0.7:.0f} {-k * paso + borde * 0.7 + canto * 0.16:.1f}a{r:.0f} {borde:.0f} 0 0 0 {r * 0.8:.0f} {borde * 0.27:.1f}"
    s += f'<path fill="none" stroke="#6d4508" stroke-width="{min(4, canto * 0.2):.1f}" d="{junta}"/><path fill="none" stroke="#ffe9a6" stroke-width="{min(3, canto * 0.14):.1f}" opacity="0.7" d="{luz}"/>'
    return s + (f'<g transform="translate(0 {-h:.1f})"><ellipse rx="{r:.0f}" ry="{borde:.0f}" fill="#f5cb55"/><ellipse rx="{r * 0.7:.0f}" ry="{borde * 0.66:.0f}" fill="none" stroke="#b07f1d" stroke-width="4"/>'
                f'<path fill="none" stroke="#fff3c4" stroke-width="4" d="M{-r * 0.88:.0f} {-borde * 0.3:.0f}A{r * 0.96:.0f} {borde * 0.94:.0f} 0 0 1 {r * 0.2:.0f} {-borde * 0.93:.0f}"/></g>')


def columna(t: Taller, cual: str, w: float, h: float, viva: bool, n: int = 1) -> str:
    """Una columna de una gráfica, con cuerpo, apoyada en el origen: `monedas`, `pilar` de un puente o un `bloque` de madera. Con `h`
    negativa, cuelga."""
    c = Tonos(t.a, True)
    if h < 0:
        return f'<g transform="translate(0 {-h:.0f})">{columna(t, "bloque", w, -h, viva)}</g>'
    h = max(5.0, h)
    if cual == "monedas":
        return monedas(t, n, w * 0.86, h)
    if cual == "pilar":
        f = w * 0.34
        return (bloque(-f * 0.9, 6, f * 1.8, 16, w * 0.12, w * 0.07, c.muro, c.lado, c.canto) + bloque(-f / 2, -10, f, max(4, h - 26), w * 0.1, w * 0.06, c.muro, c.lado, c.canto)
                + recta(mezcla(c.muro, c.lado, 0.5), 3, "".join(f"M{-f / 2:.0f} {-y}h{f:.0f}" for y in range(50, int(h) - 20, 42))) + bloque(-w * 0.32, -h + 16, w * 0.64, 14, w * 0.12, w * 0.07, c.muro, c.lado, c.canto))
    cara = t.c["acento"] if viva else mezcla("#cfa877", t.c["mesa"], 0.22)
    ancho, i = w * 0.74, t.uid("cara")
    t.defs.append(f'<linearGradient id="{i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{mezcla(cara, "#ffffff", 0.24)}"/><stop offset="0.6" stop-color="{cara}"/><stop offset="1" stop-color="{mezcla(cara, "#000000", 0.16)}"/></linearGradient>')
    return bloque(-ancho / 2, 0, ancho, h, w * 0.14, w * 0.08, f"url(#{i})", mezcla(cara, "#000000", 0.45), mezcla(cara, "#ffffff", 0.45))


def tablero(t: Taller, x0: float, x1: float, y: float, grueso: float) -> str:
    """El tablero de un puente, de `x0` a `x1`, cortado en su final: los hierros a la vista."""
    c = Tonos(t.a, True)
    s = bloque(x0, y + grueso, x1 - x0, grueso, grueso * 0.9, grueso * 0.5, c.muro, c.lado, c.canto) + recta(c.lado, 3, f"M{x0:.0f} {y + grueso * 0.7:.0f}H{x1:.0f}")
    s += recta(c.metal, 3, "".join(f"M{x} {y - 4:.0f}v{-grueso:.0f}" for x in range(int(x0) + 20, int(x1), 56)) + f"M{x0:.0f} {y - grueso:.0f}H{x1:.0f}")
    return s + recta(c.madera, 5, "".join(f"M{x1 + grueso * 0.5:.0f} {y + k:.0f}h{l}" for k, l in ((2, 44), (grueso * 0.36, 30), (grueso * 0.7, 52))))


def orilla(t: Taller, x: float, y: float, w: float, h: float) -> str:
    """Un trozo de tierra con sus casas, en maqueta."""
    c = Tonos(t.a, True)
    s = poli(c.verde2, (x, y), (x + w * 0.08, y - h * 0.86), (x + w, y - h), (x + w, y)) + poli(c.verde, (x + w * 0.08, y - h * 0.86), (x + w * 0.2, y - h * 1.12), (x + w, y - h * 1.2), (x + w, y - h))
    return s + "".join(t.pon(k, x + w * f, y - h * 1.06, w * a) for k, f, a in (("arbol", 0.24, 0.26), ("casa", 0.5, 0.36), ("casa", 0.82, 0.32)))


def grabadora(t: Taller, w: float, h: float) -> tuple[str, list[str]]:
    """Una grabadora con su micrófono y su onda en la pantalla: (el dibujo, los ids de la onda, por grupos, para que se mueva)."""
    i = t.uid("metal")
    t.defs.append(f'<linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6c747b"/><stop offset="0.14" stop-color="#3b4147"/><stop offset="1" stop-color="#1d2125"/></linearGradient>')
    s = cae(0, 0, w, h, radio=36) + f'<rect width="{w}" height="{h}" rx="36" fill="url(#{i})"/><path d="M36 4H{w - 36}" stroke="#aeb6bc" stroke-width="4" stroke-linecap="round"/>'
    # El micrófono, a la izquierda: su rejilla.
    m = h * 0.86
    s += f'<rect x="{-m * 0.34:.0f}" y="{h * 0.07:.0f}" width="{m * 0.72:.0f}" height="{m:.0f}" rx="{m * 0.3:.0f}" fill="#99a2a8"/><path stroke="#4a5156" stroke-width="5" d="' + "".join(f"M{-m * 0.3 + k * 16:.0f} {h * 0.13:.0f}v{m * 0.86:.0f}" for k in range(int(m * 0.66 / 16))) + f'"/><rect x="{m * 0.34:.0f}" y="{h * 0.03:.0f}" width="22" height="{h * 0.94:.0f}" rx="8" fill="#23282c"/>'
    px, py, pw, ph = m * 0.34 + 60, h * 0.17, w * 0.56, h * 0.66
    s += f'<rect x="{px:.0f}" y="{py:.0f}" width="{pw:.0f}" height="{ph:.0f}" rx="14" fill="#0d1a1a"/><path fill="#fff" opacity="0.07" d="M{px:.0f} {py:.0f}h{pw * 0.5:.0f}l{-ph:.0f} {ph:.0f}H{px:.0f}Z"/>'
    r, n, grupos, ids = random.Random("onda"), 34, [""] * 5, []
    for k in range(n):
        a = ph * 0.4 * (0.25 + 0.75 * abs(math.sin(k * 0.42)) * r.uniform(0.5, 1))
        grupos[k % 5] += f"M{px + 26 + k * (pw - 52) / (n - 1):.0f} {py + ph / 2 - a:.0f}v{2 * a:.0f}"
    for d in grupos:
        ids.append(t.uid("onda"))
        s += f'<path id="{ids[-1]}" stroke="{t.c["vivo"]}" stroke-width="{pw / n * 0.52:.1f}" stroke-linecap="round" d="{d}"/>'
    bx = px + pw + (w - px - pw) / 2
    s += f'<circle cx="{bx:.0f}" cy="{h * 0.36:.0f}" r="{h * 0.14:.0f}" fill="#15181b"/><circle cx="{bx:.0f}" cy="{h * 0.36:.0f}" r="{h * 0.085:.0f}" fill="#e23b2e"/><rect x="{bx - h * 0.1:.0f}" y="{h * 0.64:.0f}" width="{h * 0.2:.0f}" height="{h * 0.13:.0f}" rx="8" fill="#8b949a"/>'
    return s, ids


def lupa(t: Taller, r: float) -> str:
    """Una lupa, con el centro de su cristal en el origen."""
    return (f'<path d="M{r * 0.8:.0f} {r * 0.95:.0f}L{r * 1.9:.0f} {r * 2.05:.0f}" stroke="#000" stroke-width="{r * 0.36:.0f}" stroke-linecap="round" opacity="0.3"/><circle cx="12" cy="20" r="{r}" fill="none" stroke="#000" stroke-width="{r * 0.16:.0f}" opacity="0.3"/>'
            f'<path d="M{r * 0.74:.0f} {r * 0.74:.0f}L{r * 1.84:.0f} {r * 1.84:.0f}" stroke="#3a2417" stroke-width="{r * 0.34:.0f}" stroke-linecap="round"/><path d="M{r * 0.9:.0f} {r * 0.8:.0f}L{r * 1.8:.0f} {r * 1.7:.0f}" stroke="#8a5a34" stroke-width="{r * 0.08:.0f}" stroke-linecap="round"/>'
            f'<circle r="{r}" fill="#fff" fill-opacity="0.14" stroke="#c9a24e" stroke-width="{r * 0.16:.0f}"/><path d="M{-r * 0.66:.0f} {-r * 0.3:.0f}A{r * 0.72:.0f} {r * 0.72:.0f} 0 0 1 {-r * 0.1:.0f} {-r * 0.7:.0f}" fill="none" stroke="#fff" stroke-width="{r * 0.1:.0f}" stroke-linecap="round" opacity="0.8"/>')


def reloj(t: Taller, r: float) -> tuple[str, str]:
    """Un reloj con el centro en el origen: (su dibujo, el id de su aguja, que da la vuelta)."""
    i = t.uid("aguja")
    marcas = "".join(f"M{math.sin(k * math.pi / 6) * r * 0.76:.1f} {-math.cos(k * math.pi / 6) * r * 0.76:.1f}L{math.sin(k * math.pi / 6) * r * 0.88:.1f} {-math.cos(k * math.pi / 6) * r * 0.88:.1f}" for k in range(12))
    return (f'<circle cx="8" cy="14" r="{r * 1.06:.0f}" fill="#000" opacity="0.3"/><circle r="{r}" fill="#fffdf6" stroke="{t.c["tinta"]}" stroke-width="{r * 0.13:.0f}"/>' + recta(t.c["tinta"], r * 0.07, marcas)
            + recta(t.c["tinta"], r * 0.1, f"M0 0L{r * 0.4:.0f} {-r * 0.2:.0f}") + f'<g id="{i}"><circle r="{r * 0.7:.0f}" fill="none"/>' + recta(t.c["reves-acento"] if t.claro else "#c0392b", r * 0.09, f"M0 {r * 0.16:.0f}V{-r * 0.66:.0f}") + f'</g><circle r="{r * 0.1:.0f}" fill="{t.c["tinta"]}"/>', i)


def ferri(t: Taller, l: float) -> str:
    """Un ferri visto desde arriba, de `l` px de largo, hacia la derecha y centrado en el origen, con su estela."""
    s = recta("#ffffff", l * 0.03, f"M{-l * 0.55:.0f} {-l * 0.12:.0f}q{-l * 0.4:.0f} {-l * 0.05:.0f} {-l * 0.8:.0f} {-l * 0.18:.0f}M{-l * 0.55:.0f} {l * 0.12:.0f}q{-l * 0.4:.0f} {l * 0.05:.0f} {-l * 0.8:.0f} {l * 0.18:.0f}M{-l * 0.6:.0f} 0h{-l * 0.5:.0f}").replace("<path", '<path opacity="0.65"')
    casco = f"M{-l * 0.5:.0f} {-l * 0.17:.0f}H{l * 0.24:.0f}Q{l * 0.46:.0f} {-l * 0.12:.0f} {l * 0.54:.0f} 0Q{l * 0.46:.0f} {l * 0.12:.0f} {l * 0.24:.0f} {l * 0.17:.0f}H{-l * 0.5:.0f}Z"
    s += f'<path fill="#000" opacity="0.28" transform="translate(8 14)" d="{casco}"/><path fill="#fdfaf0" stroke="#28343c" stroke-width="{l * 0.03:.0f}" d="{casco}"/>'
    s += f'<rect x="{-l * 0.36:.0f}" y="{-l * 0.11:.0f}" width="{l * 0.52:.0f}" height="{l * 0.22:.0f}" rx="4" fill="#c9d2d6"/><rect x="{l * 0.05:.0f}" y="{-l * 0.13:.0f}" width="{l * 0.12:.0f}" height="{l * 0.26:.0f}" rx="4" fill="{t.c["reves-acento"] if t.claro else t.c["acento"]}"/>'
    return s + "".join(f'<rect x="{-l * 0.32 + k * l * 0.115:.0f}" y="{y * l:.0f}" width="{l * 0.085:.0f}" height="{l * 0.07:.0f}" rx="2" fill="{f}"/>' for k, (a, b) in enumerate((("#b8442f", "#3f6b8c"), ("#e2b33c", "#fff"), ("#56636b", "#b8442f"))) for y, f in ((-0.085, a), (0.015, b)))


def mancha(x: float, y: float, rx: float, ry: float, semilla: str) -> str:
    """Una costa inventada alrededor de (x, y), siempre la misma para la misma `semilla`."""
    r = random.Random(semilla)
    ondas = [(k, r.uniform(0.02, 0.2) / k ** 0.45, r.uniform(0, 6.28)) for k in range(2, 13)]
    puntos = []
    for n in range(120):
        a = n * math.pi / 60
        q = 1 + sum(b * math.sin(k * a + f) for k, b, f in ondas)
        puntos.append((x + math.cos(a) * rx * q, y + math.sin(a) * ry * q))
    return "M" + "L".join(f"{a:.0f} {b:.0f}" for a, b in puntos) + "Z"


def relieve(t: Taller, w: float, h: float, tierra: str, suyos: str) -> str:
    """Un mapa en maqueta: el mar con sus fondos y la tierra levantada, con canto, luz y sombra."""
    agua = mezcla(mezcla(t.c["mesa"], "#3d7d9b", 0.55), "#dcebea" if t.claro else "#0c1a24", 0.42 if t.claro else 0.26)
    otra, suya = mezcla("#d9c79c", t.c["mesa"], 0.14 if t.claro else 0.42), mezcla("#ecd9a8", t.c["acento"], 0.12)
    s = f'<rect width="{w:.0f}" height="{h:.0f}" fill="{agua}"/>'
    s += "".join(f'<path d="{tierra + suyos}" fill="none" stroke="#fff" stroke-width="{g}" stroke-linejoin="round" opacity="{o}"/>' for g, o in ((150, 0.045), (96, 0.06), (52, 0.08), (20, 0.13)))
    s += f'<path d="{tierra + suyos}" transform="translate(16 26)" fill="#000" opacity="0.32"/>'
    for d, c in ((tierra, otra), (suyos, suya)):
        if not d:
            continue
        s += "".join(f'<path d="{d}" transform="translate({k * 0.5:.1f} {k})" fill="{mezcla(c, "#3b2a16", 0.55)}"/>' for k in (12, 8, 4)) + f'<path d="{d}" fill="{c}" stroke="{mezcla(c, "#ffffff", 0.45)}" stroke-width="3"/>'
    i = t.uid("lomas")
    r = random.Random(f"{w:.0f}{h:.0f}")
    lomas = "".join(f'M{r.uniform(0, w):.0f} {r.uniform(0, h):.0f}q{a:.0f} {-a * 0.8:.0f} {2 * a:.0f} 0' for a in (r.uniform(14, 40) for _ in range(int(w * h / 9000))))
    t.defs.append(f'<clipPath id="{i}"><path d="{tierra + suyos}"/></clipPath>')
    return s + f'<g clip-path="url(#{i})"><path d="{lomas}" fill="none" stroke="#6b4a22" stroke-width="5" opacity="0.2"/><path d="{lomas}" transform="translate(-3 -4)" fill="none" stroke="#fff" stroke-width="3" opacity="0.35"/></g>'


def pin(t: Taller, n: str, r: float) -> str:
    """Una chincheta clavada en el origen, con su número en la cabeza."""
    c = t.c["reves-acento"] if t.claro else "#c8372b"
    return (f'<ellipse cx="{r * 0.9:.0f}" cy="{r * 0.5:.0f}" rx="{r * 1.1:.0f}" ry="{r * 0.36:.0f}" fill="#000" opacity="0.34"/>' + recta("#e9eef1", r * 0.18, f"M0 0V{-r * 1.4:.0f}")
            + f'<circle cy="{-r * 2.2:.0f}" r="{r}" fill="{c}"/><circle cx="{-r * 0.3:.0f}" cy="{-r * 2.52:.0f}" r="{r * 0.26:.0f}" fill="#fff" opacity="0.55"/>'
            + (f'<text class="po-pin-letra" y="{-r * 2.2 + r * 0.42:.0f}" style="font-size:{r * 1.2:.0f}px">{n}</text>' if n else ""))


def en_plano(t: Taller, cual: str, w: float, h: float, pasos: int) -> tuple[str, list[str], tuple[float, float]]:
    """El plano de una obra, visto desde arriba: lo que se levanta con cada decisión y, al final, lo que falta en punteado.
    (el dibujo, los ids de cada paso, el sitio donde se corta)"""
    azul, ids = mezcla(t.c["mesa"], "#1f4f86", 0.55), [t.uid("tramo") for _ in range(pasos)]
    s = cae(0, 0, w, h, radio=2) + f'<rect width="{w:.0f}" height="{h:.0f}" fill="{azul}"/><path stroke="#fff" stroke-width="1.5" opacity="0.16" d="' + "".join(f"M{x} 0V{h:.0f}" for x in range(40, int(w), 40)) + "".join(f"M0 {y}H{w:.0f}" for y in range(40, int(h), 40)) + '"/>'
    trazo = lambda d, mas="": f'<path fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" d="{d}"{mas}/>'
    if cual == "edificio":
        ancho, piso = w * 0.36, h * 0.72 / (pasos + 1)
        x0, y0 = w * 0.32, h * 0.86
        s += trazo(f"M{w * 0.1:.0f} {y0:.0f}H{w * 0.9:.0f}")
        for k, i in enumerate(ids):
            y = y0 - piso * k
            s += f'<g id="{i}"><rect x="{x0:.0f}" y="{y - piso:.0f}" width="{ancho:.0f}" height="{piso:.0f}" fill="#fff" fill-opacity="0.2"/>' + trazo(f"M{x0:.0f} {y:.0f}v{-piso:.0f}h{ancho:.0f}v{piso:.0f}" + "".join(f"M{x0 + ancho * f:.0f} {y - piso * 0.3:.0f}v{-piso * 0.4:.0f}" for f in (0.2, 0.4, 0.6, 0.8))) + "</g>"
        y = y0 - piso * pasos
        return s + trazo(f"M{x0:.0f} {y:.0f}v{-piso:.0f}h{ancho:.0f}v{piso:.0f}", ' stroke-dasharray="4 20" opacity="0.7"'), ids, (x0 + ancho / 2, y)
    x0, x1, y = w * 0.13, w * 0.87, h * 0.42
    agua, llega = h * 0.76, x0 + (x1 - x0) * 0.66
    s += trazo(f"M0 {y:.0f}H{x0:.0f}L{x0 + w * 0.03:.0f} {h:.0f}M{w:.0f} {y:.0f}H{x1:.0f}L{x1 - w * 0.03:.0f} {h:.0f}") + f'<path fill="#9fd0e6" opacity="0.3" d="M{x0 + w * 0.02:.0f} {agua:.0f}H{x1 - w * 0.02:.0f}L{x1 - w * 0.03:.0f} {h:.0f}H{x0 + w * 0.03:.0f}Z"/>'
    paso = (llega - x0) / pasos
    for k, i in enumerate(ids):
        a, b = x0 + paso * k, x0 + paso * (k + 1)
        p = b - paso * 0.3
        s += f'<g id="{i}"><rect x="{a:.0f}" y="{y - h * 0.05:.0f}" width="{paso:.0f}" height="{h * 0.05:.0f}" fill="#fff" fill-opacity="0.75"/>' + trazo(f"M{a:.0f} {y - h * 0.05:.0f}H{b:.0f}M{a:.0f} {y:.0f}H{b:.0f}M{p - 14:.0f} {y:.0f}V{h * 0.9:.0f}M{p + 14:.0f} {y:.0f}V{h * 0.9:.0f}M{p - 30:.0f} {h * 0.9:.0f}h60") + "</g>"
    return s + trazo(f"M{llega + 20:.0f} {y:.0f}H{x1:.0f}M{llega + 20:.0f} {y - h * 0.05:.0f}H{x1:.0f}", ' stroke-dasharray="4 20" opacity="0.75"'), ids, (llega, y)
