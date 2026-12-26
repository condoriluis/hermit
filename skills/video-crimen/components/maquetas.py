"""maquetas.py — los sitios de un caso con cuerpo: el camino de una noche, con sus luces, y la planta de un lugar vista desde arriba, con
sus muros, su suelo y sus muebles. Solo dibujan: qué hay y dónde lo dice `expediente.json`.
"""
import random
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa expediente.py
from mapas import Planta  # noqa: E402

# Por dónde corre una cronología. `hilo` vale para cualquiera; una calle o una vía, solo si el caso pasó en una.
CAMINOS = ("hilo", "calle", "via")
SUELOS = ("madera", "baldosa", "cemento", "alfombra")
_r = lambda m, x, y, w, h, r=0.03: f'<rect class="exp-o-{m}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/>'
_c = lambda m, x, y, r: f'<circle class="exp-o-{m}" cx="{x}" cy="{y}" r="{r}"/>'
_l = lambda d: f'<path class="exp-mb-raya" d="{d}"/>'
# Cada mueble, desde arriba y en metros: (ancho, fondo, dibujo).
MUEBLES: dict[str, tuple[float, float, str]] = {
    "prensa": (2.2, 1.4, _r("oscuro", 0, 0, 2.2, 1.4, 0.08) + _r("metal", 0.1, 0.12, 0.62, 1.16) + _r("cuerpo", 0.82, 0.12, 0.3, 1.16) + _r("metal", 1.2, 0.12, 0.2, 1.16)
               + _r("papel", 1.46, 0.24, 0.64, 0.92, 0.01) + _l("M0.26 0.12V1.28M0.42 0.12V1.28M0.58 0.12V1.28M1.56 0.42H2M1.56 0.58H2M1.56 0.74H1.86")),
    "mesa": (2.0, 1.0, _r("madera", 0, 0, 2, 1, 0.04) + _l("M0.06 0.26H1.94M0.06 0.5H1.94M0.06 0.74H1.94")),
    "escritorio": (1.6, 0.8, _r("madera", 0, 0, 1.6, 0.8, 0.04) + _r("papel", 0.52, 0.2, 0.34, 0.46, 0.01) + _r("papel", 0.7, 0.16, 0.34, 0.46, 0.01) + _r("cuero", 0.12, 0.16, 0.26, 0.36)
                   + _c("luz", 1.36, 0.24, 0.13) + _l("M0.76 0.28H0.98M0.76 0.38H0.98M0.76 0.48H0.9")),
    "silla": (0.55, 0.55, _r("cuero", 0, 0.08, 0.55, 0.47, 0.08) + _r("oscuro", 0.02, 0, 0.51, 0.11, 0.05)),
    "cama": (2.0, 1.5, _r("madera", 0, 0, 2, 1.5, 0.05) + _r("papel", 0.08, 0.06, 1.86, 1.38, 0.08) + _r("tela", 0.66, 0.04, 1.3, 1.42, 0.08) + _r("lienzo", 0.16, 0.16, 0.4, 0.5, 0.1) + _r("lienzo", 0.16, 0.84, 0.4, 0.5, 0.1)),
    "sofa": (2.0, 0.9, _r("tela", 0, 0, 2, 0.9, 0.16) + _r("oscuro", 0.2, 0.26, 0.78, 0.6, 0.08) + _r("oscuro", 1.02, 0.26, 0.78, 0.6, 0.08)),
    "estante": (2.0, 0.4, _r("madera", 0, 0, 2, 0.4) + "".join(_r(("cuero", "papel", "cuerpo", "tela", "lienzo")[k % 5], round(0.06 + k * 0.19, 2), 0.07, 0.15, 0.26, 0.01) for k in range(10))),
    "armario": (1.4, 0.6, _r("madera", 0, 0, 1.4, 0.6) + _l("M0.7 0V0.6M0.1 0.5H0.6M0.8 0.5H1.3")),
    "cajas": (1.3, 1.2, _r("madera", 0, 0.1, 0.7, 0.7) + _r("lienzo", 0.62, 0.44, 0.68, 0.68) + _l("M0 0.1L0.7 0.8M0.7 0.1L0 0.8M0.62 0.78H1.3M0.96 0.44V1.12")),
    "cocina": (1.8, 0.6, _r("metal", 0, 0, 1.8, 0.6) + _c("oscuro", 0.26, 0.18, 0.11) + _c("oscuro", 0.6, 0.18, 0.11) + _c("oscuro", 0.26, 0.43, 0.11) + _c("oscuro", 0.6, 0.43, 0.11) + _r("vidrio", 1.02, 0.1, 0.62, 0.4, 0.06)),
    "alfombra": (2.4, 1.6, _r("cera", 0, 0, 2.4, 1.6) + _r("lienzo", 0.12, 0.12, 2.16, 1.36) + _r("cera", 0.2, 0.2, 2.0, 1.2)),
    "coche": (4.2, 1.8, _r("cuerpo", 0, 0, 4.2, 1.8, 0.4) + _r("vidrio", 1.0, 0.18, 0.62, 1.44, 0.14) + _r("vidrio", 3.0, 0.22, 0.4, 1.36, 0.1) + _r("oscuro", 1.66, 0.2, 1.3, 1.4, 0.12) + _c("luz", 0.1, 0.34, 0.12) + _c("luz", 0.1, 1.46, 0.12)),
}
# Quien va por el camino: alguien de pie, con abrigo, sin cara.
FIGURA = [("oscuro", '<path d="M25 44H31V62H24ZM33 44H39L40 62H33Z"/>'), ("cuerpo", '<path d="M32 17C42 17 46 23 47 33L49 50H15L17 33C18 23 22 17 32 17Z"/>'),
          ("papel", '<circle cx="32" cy="11" r="8.4"/>'), ("oscuro", '<path d="M23 10C23 1 41 1 41 10 36 7 28 7 23 10Z"/>'), ("raya", '<path d="M32 24V49"/>')]

# Un vagón desde arriba, que va hacia abajo con su farol delante.
TREN = [("oscuro", '<path d="M30 0H34V5H30ZM30 58H34V63H30Z"/>'), ("cuerpo", '<rect x="18" y="3" width="28" height="56" rx="3"/>'), ("metal", '<rect x="23" y="3" width="18" height="56" rx="2"/>'),
        ("oscuro", '<rect x="29" y="12" width="6" height="8" rx="1"/><rect x="29" y="27" width="6" height="8" rx="1"/><rect x="29" y="42" width="6" height="8" rx="1"/>'), ("luz", '<circle cx="24" cy="60" r="2.4"/><circle cx="40" cy="60" r="2.4"/>')]


def edificio(azar: random.Random, x: float, y: float, w: float, h: float) -> str:
    """Una casa de la maqueta: su sombra, su tejado y la fachada que mira hacia abajo, con alguna ventana encendida."""
    if w < 40 or h < 60:
        return ""
    f = min(46, h * 0.34)
    t = "".join(f'<rect class="{"exp-n-ventana" if azar.random() < 0.3 else "exp-n-cristal"}" x="{x + 18 + k * 38:.0f}" y="{y + h - f + 11:.0f}" width="17" height="{f - 20:.0f}"/>'
                for k in range(int((w - 30) // 38)))
    sobre = f'<path class="exp-n-cumbre" d="M{x:.0f} {y + (h - f) / 2:.0f}H{x + w:.0f}"/>'
    if w > 130 and h > 120:
        cx, cy = x + w * azar.uniform(0.2, 0.7), y + (h - f) * azar.uniform(0.1, 0.34)
        sobre += f'<rect class="exp-n-sombra" x="{cx + 9:.0f}" y="{cy + 13:.0f}" width="34" height="26"/><rect class="exp-n-chimenea" x="{cx:.0f}" y="{cy:.0f}" width="34" height="26"/>'
    return (f'<rect class="exp-n-sombra" x="{x + 14:.0f}" y="{y + 22:.0f}" width="{w:.0f}" height="{h:.0f}"/><rect class="exp-n-tejado{azar.choice(("", " exp-n-otro"))}" x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h - f:.0f}"/>'
            f'<rect class="exp-n-fachada" x="{x:.0f}" y="{y + h - f:.0f}" width="{w:.0f}" height="{f:.0f}"/>{sobre}{t}')


def noche(cual: str, azar: random.Random, ancho: int, alto: int, eje: float, cruces: list[float], v: bool) -> str:
    """El camino de borde a borde y lo que tiene a los lados. `eje`: por dónde corre (x en vertical, y en horizontal). `cruces`: dónde
    pasa cada cosa, a lo largo."""
    largo, lado = (alto, ancho) if v else (ancho, alto)
    recto = lambda d, a=-60, b=0: f"M{eje + d:.0f} {a}V{(b or largo + 60):.0f}" if v else f"M{a} {eje + d:.0f}H{(b or largo + 60):.0f}"
    if cual == "hilo":
        return f'<path class="exp-n-cordel-sombra" transform="translate(7 13)" d="{recto(0)}"/><path class="exp-n-cordel" d="{recto(0)}"/><path class="exp-hebra" d="{recto(0)}"/>'
    if cual == "via":
        n = int(largo // 46) + 3
        p = lambda k: -46 + k * 46
        traviesas = "".join(f'<rect x="{eje - 70 if v else p(k) - 9:.0f}" y="{p(k) - 9 if v else eje - 70:.0f}" width="{140 if v else 18}" height="{18 if v else 140}"/>' for k in range(n))
        arboles = ""
        for _ in range(int(largo * lado / 26000)):
            a, b, r = azar.uniform(0, largo), azar.uniform(0, lado), azar.uniform(26, 58)
            if abs(b - eje) < 130 + r:
                continue
            x, y = (b, a) if v else (a, b)
            arboles += (f'<circle class="exp-n-sombra" cx="{x + 12:.0f}" cy="{y + 20:.0f}" r="{r:.0f}"/><circle class="exp-n-copa" cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}"/>'
                        f'<circle class="exp-n-copa-luz" cx="{x - r * 0.2:.0f}" cy="{y - r * 0.24:.0f}" r="{r * 0.58:.0f}"/>')
        return (f'{arboles}<path class="exp-n-balasto" d="{recto(0)}"/><g class="exp-n-traviesa">{traviesas}</g>'
                + "".join(f'<path class="exp-n-sombra-riel" d="{recto(d + 6)}"/><path class="exp-n-riel" d="{recto(d)}"/>' for d in (-42, 42)))
    # Una calle: las casas a los dos lados, una travesía donde pasa cada cosa.
    casas, cortes = "", sorted(cruces)
    while cortes[-1] < largo + 200:
        cortes.append(cortes[-1] + azar.uniform(270, 340))
    while cortes[0] > -200:
        cortes.insert(0, cortes[0] - azar.uniform(270, 340))
    travesias = "".join(f"M-60 {c:.0f}H{lado + 60}" if v else f"M{c:.0f} -60V{lado + 60}" for c in cortes)
    for a, b in zip(cortes, cortes[1:]):
        for desde, hasta in ((-40, eje - 108), (eje + 108, lado + 40)):
            q = desde
            while hasta - q > 60:
                w = min(hasta - q, azar.uniform(210, 330))
                if hasta - q - w < 90:
                    w = hasta - q
                casas += edificio(azar, q, a + 58, w - 14, b - a - 116) if v else edificio(azar, a + 58, q, b - a - 116, w - 14)
                q += w
    return (f'<path class="exp-n-acera" d="{recto(0)}"/><path class="exp-n-acera exp-n-travesia" d="{travesias}"/><path class="exp-n-calzada" d="{recto(0)}"/><path class="exp-n-calzada exp-n-travesia" d="{travesias}"/>'
            f'<path class="exp-n-raya" d="{recto(0)}"/>{casas}')


def figura(i: str) -> str:
    from objetos import cosa

    return cosa("persona", i, FIGURA)


def tren(i: str) -> str:
    from objetos import cosa

    return cosa("tren", i, TREN)


def planta(p_: Planta, d: dict, i: str, ids: list[str]) -> str:
    """El lugar construido: el suelo de cada sala, sus muebles y los muros por encima. `ids`: el de la sombra de cada sala, que se quita
    cuando se enciende su luz."""
    k, salas = p_.k, d["salas"]
    g = max(16.0, min(30.0, 0.26 * k))
    caja = lambda s: (*p_.punto(s), s["ancho"] * k, s["alto"] * k)
    tabla, losa = 0.24 * k, 0.6 * k
    fuera = (f'<defs><pattern id="{i}-madera" width="{tabla * 8:.1f}" height="{tabla * 2:.1f}" patternUnits="userSpaceOnUse"><rect class="exp-s-madera" width="100%" height="100%"/>'
             f'<path class="exp-s-junta" d="M0 0H{tabla * 8:.1f}M0 {tabla:.1f}H{tabla * 8:.1f}M{tabla * 2:.1f} 0V{tabla:.1f}M{tabla * 6:.1f} {tabla:.1f}V{tabla * 2:.1f}"/></pattern>'
             f'<pattern id="{i}-baldosa" width="{losa * 2:.1f}" height="{losa * 2:.1f}" patternUnits="userSpaceOnUse"><rect class="exp-s-baldosa" width="100%" height="100%"/><path class="exp-s-losa" d="M0 0h{losa:.1f}v{losa:.1f}h-{losa:.1f}zM{losa:.1f} {losa:.1f}h{losa:.1f}v{losa:.1f}h-{losa:.1f}z"/></pattern>'
             f'<pattern id="{i}-cemento" width="180" height="180" patternUnits="userSpaceOnUse"><rect class="exp-s-cemento" width="180" height="180"/><path class="exp-s-junta" d="M0 0H180M0 0V180"/></pattern>'
             f'<pattern id="{i}-alfombra" width="14" height="14" patternUnits="userSpaceOnUse"><rect class="exp-s-alfombra" width="14" height="14"/><path class="exp-s-junta" d="M0 0L14 14"/></pattern>'
             f'<radialGradient id="{i}-luz"><stop class="exp-n-luz" offset="0" stop-opacity="0.42"/><stop class="exp-n-luz" offset="1" stop-opacity="0"/></radialGradient><radialGradient id="{i}-foco"><stop class="exp-n-luz" offset="0" stop-opacity="0.95"/><stop class="exp-n-luz" offset="0.5" stop-opacity="0.4"/><stop class="exp-n-luz" offset="1" stop-opacity="0"/></radialGradient></defs>')
    marco = "".join("M{:.0f} {:.0f}h{:.0f}v{:.0f}h-{:.0f}z".format(*q[:4], q[2]) for q in map(caja, salas))
    fuera += f'<path class="exp-m-sombra" transform="translate(26 40)" style="stroke-width:{g:.0f}px" d="{marco}"/>'
    for s in salas:
        x, y, a, b = caja(s)
        fuera += f'<rect x="{x:.0f}" y="{y:.0f}" width="{a:.0f}" height="{b:.0f}" fill="url(#{i}-{s.get("suelo") or "madera"})"/>'
    for m in d.get("muebles") or []:
        mw, mh, dibujo = MUEBLES[m["mueble"]]
        x, y = p_.punto(m)
        fuera += (f'<g transform="translate({x:.1f} {y:.1f}) scale({k:.2f}) rotate({m.get("gira") or 0}) translate({-mw / 2} {-mh / 2})">'
                  f'<rect class="exp-m-bajo" x="0.07" y="0.1" width="{mw}" height="{mh}" rx="0.1"/>{dibujo}</g>')
    for s, suyo in zip(salas, ids):
        x, y, a, b = caja(s)
        r = max(a, b) * 0.62
        fuera += (f'<ellipse cx="{x + a / 2:.0f}" cy="{y + b / 2:.0f}" rx="{min(r, a / 2):.0f}" ry="{min(r, b / 2):.0f}" fill="url(#{i}-luz)"/>'
                  f'<rect class="exp-m-oscuro" id="{suyo}" x="{x:.0f}" y="{y:.0f}" width="{a:.0f}" height="{b:.0f}"/>')
    fuera += (f'<path class="exp-m-pie" transform="translate(5 {g * 0.7:.0f})" style="stroke-width:{g:.0f}px" d="{marco}"/><path class="exp-m-lado" transform="translate(0 {g * 0.4:.0f})" style="stroke-width:{g:.0f}px" d="{marco}"/>'
              f'<path class="exp-m-canto" style="stroke-width:{g:.0f}px" d="{marco}"/>')
    for p in d.get("puertas") or []:
        x, y = p_.punto(p)
        largo, plana = 0.9 * k, p["pared"] == "horizontal"
        a, b = (largo, g * 1.45) if plana else (g * 1.06, largo)
        fuera += f'<rect class="exp-m-vano" x="{x - a / 2:.0f}" y="{y - (g * 0.52 if plana else b / 2):.0f}" width="{a:.0f}" height="{b:.0f}"/>'
        a, b = (largo, g * 0.62) if plana else (g * 0.5, largo)
        fuera += f'<rect class="exp-m-hoja" x="{x - a / 2:.0f}" y="{y - b / 2:.0f}" width="{a:.0f}" height="{b:.0f}" rx="3"/>'
    return fuera
