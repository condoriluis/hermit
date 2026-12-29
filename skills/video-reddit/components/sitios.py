"""sitios.py — los lugares de una Historia narrada, dibujados por planos de profundidad.

Cada lugar se dibuja una vez, en un escenario de `W`×`H` que no es el del video: la cámara (relato.py) lo recorre y cada
formato lo encuadra a su manera. `sitio(nombre, …)` devuelve:

- `planos`: de atrás hacia delante, `(nombre, profundidad, svg)`. La gente va en un plano de profundidad 1, detrás de `delante`.
- `anclas`: los puntos que la cámara puede mirar, por su nombre en español (`ANCLAS`).
- `puestos`: dónde se pone alguien: `(x, y, hacia dónde mira, postura)`.
- `vivos`: lo que se mueve solo (una cortina, el vapor, un tren): `(qué, id, datos)`, que relato.py convierte en movimiento.

El suelo por donde se anda está en `G`. Todo es propio: no hay nada que anotar en `FUENTES.md`.
"""
import math
import random
import sys
from functools import lru_cache
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import paleta  # noqa: E402
from paleta import mezcla  # noqa: E402
from trazos import circ, elip, forma, grad, grupo, halo, linea, n, poli, rect, svg  # noqa: E402

W, H, G = 2800, 2400, 1500
CX = W / 2
PARED = 0.92  # la profundidad de la pared de un interior


class _Plano:
    def __init__(self, nombre, prof):
        self.nombre, self.prof, self.d = nombre, prof, []

    def __iadd__(self, x):
        self.d.append(x if isinstance(x, str) else "".join(x))
        return self


class _Set:
    """Lo que un lugar va dejando mientras se dibuja."""

    def __init__(self, id: str, p: dict, semilla: int):
        self.id, self.p, self.azar = id, p, random.Random(semilla)
        self.anclas: dict = {}
        self.puestos: dict = {}
        self.vivos: list = []
        self.planos: list[_Plano] = []
        self.de_noche = paleta.encendida(p["_luz"])
        self.defs = (grad(f"{id}cielo", p["cielo"], p["cielo2"]) + grad(f"{id}pared", mezcla(p["pared"], p["sombra"], 0.2), p["pared"])
                     + grad(f"{id}suelo", p["suelo"], mezcla(p["suelo"], p["sombra"], 0.55)) + halo(f"{id}luz", p["luz"], 0.85)
                     + halo(f"{id}suave", p["luz"], 0.42) + grad(f"{id}haz", p["luz"], p["luz"], True, 0.3, 0.0)
                     + grad(f"{id}vidrio", p["claro"], p["claro"], True, 0.3, 0.05) + grad(f"{id}piso", p["sombra"], p["sombra"], True, 0.0, 0.5))

    def plano(self, nombre, prof):
        x = _Plano(nombre, prof)
        self.planos.append(x)
        return x

    def u(self, que):
        return f"url(#{self.id}{que})"

    def vivo(self, que, clave, **datos):
        self.vivos.append((que, f"{self.id}-{clave}", datos))
        return f"{self.id}-{clave}"


# ------------------------------------------------------------------ piezas que se repiten

def _cielo(s, a, y1=H):
    p = s.p
    a += rect(-200, -200, W + 400, y1 + 200, s.u("cielo"))
    if p["_luz"] == "noche":
        a += [circ(s.azar.uniform(0, W), s.azar.uniform(60, 900), s.azar.uniform(1.5, 4), p["astro"], round(s.azar.uniform(.35, .95), 2)) for _ in range(70)]


def _astro(s, a, x, y, r=74):
    a += [circ(x, y, r * 5, s.u("suave")), circ(x, y, r, s.p["astro"])]
    if s.p["_luz"] == "noche":
        a += [circ(x - r * .3, y - r * .2, r * .2, s.p["lejos"], .3), circ(x + r * .28, y + r * .3, r * .14, s.p["lejos"], .3)]


def _nube(s, a, x, y, e=1.0, op=0.8, clave=""):
    c = s.p["nube"]
    d = (elip(0, 0, 190 * e, 34 * e, c) + circ(-70 * e, -26 * e, 52 * e, c) + circ(10 * e, -44 * e, 70 * e, c) + circ(88 * e, -20 * e, 46 * e, c))
    a += grupo(grupo(d, s.vivo("pasa", clave, dx=120) if clave else ""), mover=f"translate({n(x)} {n(y)})", clase="").replace("<g ", f'<g opacity="{op}" ', 1)


def _edificios(s, a, base, alto, color, op=1.0, ventanas=0.35, ancho=(150, 270), x0=-200, x1=W + 200):
    p, x = s.p, x0
    while x < x1:
        b, h = s.azar.uniform(*ancho), s.azar.uniform(alto * .55, alto)
        dentro = rect(x, base - h, b, h + 40, color) + rect(x - 6, base - h, b + 12, 12, mezcla(color, p["sombra"], .25))
        if s.azar.random() < .3:
            dentro += rect(x + b * .3, base - h - 60, 8, 60, color) + rect(x + b * .3 - 24, base - h - 44, 56, 6, color)
        for fy in range(int((h - 50) // 78)):
            for fx in range(int((b - 30) // 56)):
                si = s.azar.random() < ventanas
                dentro += rect(x + 24 + fx * 56, base - h + 40 + fy * 78, 28, 40, p["luz"] if si and s.de_noche else mezcla(color, p["cielo2"], .4) if si else mezcla(color, p["sombra"], .28), 2)
        a += grupo(dentro).replace("<g>", f'<g opacity="{op}">', 1)
        x += b + 5


VISTAS = ("ciudad", "mar")
CON_VISTA = ("salon", "comedor", "cocina", "dormitorio", "oficina", "cafe", "hospital")


def _fuera(s, a, base, alto, color, ventanas=.35):
    """Lo que se ve por la ventana de un interior: la ciudad, o el mar si la historia pasa en la costa (`mundo.vistas`)."""
    if s.vista != "mar":
        return _edificios(s, a, base, alto, color, ventanas=ventanas)
    p, y = s.p, 960
    mar = mezcla(paleta.tintar("#3f8a93", p["_luz"]), p["cielo"], .5)
    a += [circ(1290, 800, 300, s.u("suave")), circ(1290, 800, 58, p["astro"]), rect(-400, y, W + 800, H, mar), rect(-400, y, W + 800, 6, p["claro"], op=.4),
          forma(f"M-400 {y + 2} L-400 {y - 90} C-100 {y - 130} 300 {y - 90} 640 {y - 34} L800 {y + 2}Z", p["lejos2"])]
    a += [rect(1290 - 34 - k * 16 + s.azar.uniform(-14, 14), y + 22 + k * 26, 68 + k * 32, 7, p["astro"], 4, .55) for k in range(7)]
    a += [grupo(rect(-600, y + 60 + k * 74, W + 1200, 5, p["claro"], op=.22 + k * .05), s.vivo("vaiven", f"mar{k}", dx=60 if k % 2 else -60, dura=2.6 + k * .4)) for k in range(4)]
    a += grupo(poli([(990, y - 2), (990, y - 96), (1056, y - 8)], p["claro"]) + poli([(982, y - 4), (982, y - 78), (942, y - 8)], p["acento"]) + forma(f"M930 {y} H1070 L1046 {y + 24} H954Z", p["mueble"]), s.vivo("mece", "barco", x=1000, y=y + 20, grados=2.2, dura=2.2))


def _interior(s, zocalo=True, papel="rayas"):
    """La pared del fondo y el suelo. Devuelve el plano de la pared, con el hueco de las ventanas por recortar."""
    p = s.p
    a = s.plano("pared", PARED)
    a.huecos = []
    a.papel, a.zocalo = papel, zocalo
    return a


def _cerrar_pared(s, a):
    """La pared se pinta al final, cuando ya se sabe qué huecos lleva."""
    p, agujeros = s.p, "".join(f"M{n(x)} {n(y)}V{n(y + h)}H{n(x + w)}V{n(y)}Z" for x, y, w, h in a.huecos)
    d = f'<path fill-rule="evenodd" fill="{s.u("pared")}" d="M-300 -300H{W + 300}V{G - 60}H-300Z{agujeros}"/>'
    clip = f'<clipPath id="{s.id}cp"><path clip-rule="evenodd" d="M-300 -300H{W + 300}V{G - 60}H-300Z{agujeros}"/></clipPath>'
    adorno = ""
    if a.papel == "rayas":
        adorno = "".join(rect(x, -300, 34, G + 240, p["claro"], op=.06) for x in range(-260, W + 260, 124))
    elif a.papel == "azulejo":
        adorno = "".join(rect(-300, y, W + 600, 4, p["sombra"], op=.12) for y in range(700, G - 60, 84)) + "".join(
            rect(x, 700, 4, G - 760, p["sombra"], op=.12) for x in range(-280, W + 280, 84))
    elif a.papel == "tabla":
        adorno = "".join(rect(x, -300, 5, G + 240, p["sombra"], op=.16) for x in range(-280, W + 280, 150))
    elif a.papel == "medio":
        adorno = rect(-300, G - 430, W + 600, 370, p["mueble"], op=.55) + rect(-300, G - 438, W + 600, 14, p["claro"], op=.35)
    d += clip + grupo(adorno).replace("<g>", f'<g clip-path="url(#{s.id}cp)">', 1)
    if a.zocalo:
        d += rect(-300, G - 96, W + 600, 36, mezcla(p["pared2"], p["claro"], .35)) + rect(-300, G - 64, W + 600, 8, p["sombra"], op=.22)
    a.d.insert(0, d)


def _suelo(s, a, tablas=True):
    p = s.p
    a += rect(-400, G - 62, W + 800, H - G + 400, s.u("suelo"))
    if tablas:
        a += [linea(f"M{n(CX + k * 190)} {G - 60}L{n(CX + k * 520)} {H + 200}", p["sombra"], 4, .16) for k in range(-9, 10)]
        a += [rect(-400, G - 60 + y, W + 800, 3, p["sombra"], op=.1) for y in (70, 190, 370, 620)]


def _ventana(s, pared, medio, x, y, w, h, cortina=True, partes=2):
    """Un hueco en la pared con su marco; la luz que entra cae en el suelo."""
    p = s.p
    pared.huecos.append((x, y, w, h))
    c, g = p["claro"], 18
    pared += (rect(x, y, w, h, s.u("vidrio")) + f'<rect x="{n(x)}" y="{n(y)}" width="{n(w)}" height="{n(h)}" fill="none" stroke="{c}" stroke-width="{g + 6}"/>'
              + "".join(rect(x + w * k / partes - g / 2, y, g, h, c) for k in range(1, partes)) + rect(x, y + h * .4, w, g * .8, c)
              + rect(x - 40, y + h, w + 80, 30, c, 5) + rect(x - 40, y + h + 28, w + 80, 10, p["sombra"], op=.2))
    if not s.de_noche:
        medio += poli([(x + 20, G - 58), (x + w - 20, G - 58), (x + w * 1.35, G + 420), (x + w * .1, G + 420)], s.u("haz"), .62)
    if cortina:
        t = p["acento"] if cortina is True else p[cortina]
        for lado in (-1, 1):
            q = x if lado < 0 else x + w
            tela = (f"M{n(q + lado * 96)} {n(y - 70)} L{n(q - lado * 66)} {n(y - 70)} C{n(q - lado * 30)} {n(y + h * .35)} {n(q - lado * 58)} {n(y + h * .7)} "
                    f"{n(q - lado * 20)} {n(y + h + 190)} L{n(q + lado * 110)} {n(y + h + 190)}Z")
            pl = "".join(linea(f"M{n(q + lado * k)} {n(y - 60)} C{n(q + lado * (k + 6))} {n(y + h * .5)} {n(q + lado * (k + 2))} {n(y + h * .8)} {n(q + lado * (k + 12))} {n(y + h + 180)}",
                               p["sombra"], 6, .2) for k in (-24, 14, 56))
            ident = s.vivo("mece", f"cor{lado + 1}{int(x)}", x=q, y=y - 70, grados=1.1 * lado, dura=3.4)
            pared += grupo(forma(tela, t) + pl, ident)
        pared += rect(x - 130, y - 86, w + 260, 18, p["mueble"], 9) + circ(x - 134, y - 77, 16, p["mueble"]) + circ(x + w + 134, y - 77, 16, p["mueble"])


def _lampara(s, a, x, y, color=None, haz=360):
    """Una lámpara de techo con su cono de luz."""
    p = s.p
    c = color or p["acento"]
    fuerza = 1 if s.de_noche else .4
    d = rect(x - 3, -400, 6, y + 400, p["sombra"])
    d += poli([(x - 92, y + 62), (x + 92, y + 62), (x + haz, G + 60), (x - haz, G + 60)], s.u("haz"), fuerza * .62)
    d += circ(x, y + 70, 330, s.u("luz"), fuerza) + elip(x, y + 62, 60, 16, p["luz"])
    d += forma(f"M{x - 108} {y + 62} C{x - 96} {y - 8} {x - 46} {y - 48} {x} {y - 48} S{x + 96} {y - 8} {x + 108} {y + 62}Z", c)
    d += forma(f"M{x - 108} {y + 62} C{x - 96} {y - 8} {x - 46} {y - 48} {x} {y - 48} C{x - 40} {y - 20} {x - 60} {y + 20} {x - 64} {y + 62}Z", p["sombra"], .18)
    a += d


def _mesa(s, a, x, w, alto=214, color="madera", y=None):
    """Una mesa vista de frente, con su canto y sus patas. `alto` es del suelo al tablero."""
    p, c, y = s.p, s.p[color], y or G + 34
    t = y - alto
    a += elip(x, y + 6, w * .56, 20, p["sombra"], .28)
    a += [rect(x + k * (w / 2 - 46) - 17, t + 30, 34, alto - 26, mezcla(c, p["sombra"], .42), 5) for k in (-1, 1)]
    a += [rect(x - w / 2 + 30, t + 28, w - 60, 40, mezcla(c, p["sombra"], .5)), rect(x - w / 2, t, w, 32, c, 6), rect(x - w / 2, t, w, 9, mezcla(c, p["luz"], .4), 5)]
    return t


def _silla(s, a, x, mira=1, color="mueble", y=None):
    """De perfil, con el respaldo detrás de quien mira a `mira`."""
    p, c, y = s.p, s.p[color], y or G + 18
    o = mezcla(c, p["sombra"], .3)
    a += [elip(x, y + 4, 92, 13, p["sombra"], .28), rect(x - 62, y - 156, 16, 156, o, 4), rect(x + 46, y - 156, 16, 156, o, 4),
          linea(f"M{x - mira * 60} {y - 150} L{x - mira * 82} {y - 440}", c, 19), linea(f"M{x - mira * 66} {y - 250} L{x - mira * 74} {y - 350}", o, 19),
          rect(x - 74, y - 172, 148, 24, c, 8), rect(x - 74, y - 172, 148, 7, mezcla(c, p["luz"], .35), 4)]


def _cuadro(s, a, x, y, w, h, que="monte"):
    p = s.p
    a += [rect(x + 6, y + 10, w, h, p["sombra"], 4, .25), rect(x, y, w, h, p["mueble"], 4), rect(x + 14, y + 14, w - 28, h - 28, p["papel"])]
    ix, iy, iw, ih = x + 28, y + 28, w - 56, h - 56
    if que == "gente":
        a += rect(ix, iy, iw, ih, mezcla(p["pared2"], p["claro"], .4))
        for k, c in ((.32, "acento2"), (.66, "mueble")):
            a += [forma(f"M{n(ix + iw * k - iw * .2)} {n(iy + ih)} Q{n(ix + iw * k)} {n(iy + ih * .4)} {n(ix + iw * k + iw * .2)} {n(iy + ih)}Z", p[c]), circ(ix + iw * k, iy + ih * .46, iw * .1, p["tela"])]
    else:
        a += [rect(ix, iy, iw, ih, p["cielo2"]), poli([(ix, iy + ih), (ix + iw * .4, iy + ih * .35), (ix + iw * .7, iy + ih)], p["acento2"], .8),
              poli([(ix + iw * .3, iy + ih), (ix + iw * .72, iy + ih * .5), (ix + iw, iy + ih)], p["planta"])]


def _planta(s, a, x, y, e=1.0, clave=""):
    p = s.p
    v, o = p["planta"], mezcla(p["planta"], p["sombra"], .3)
    hojas = "".join(forma(f"M0 0 C{n(k * 60 * e)} {n(-60 * e)} {n(k * 120 * e)} {n(-(h - 30) * e)} {n(k * 105 * e)} {n(-h * e)} C{n(k * 56 * e)} {n(-(h - 40) * e)} {n(k * 10 * e)} {n(-90 * e)} 0 0Z", c)
                    for k, h, c in ((-1.1, 210, o), (.9, 190, o), (-.55, 290, v), (.5, 300, v), (.05, 340, mezcla(v, p["luz"], .15)), (1.35, 120, v), (-1.45, 120, v)))
    ident = s.vivo("mece", clave, x=0, y=0, grados=1.6, dura=2.8) if clave else ""
    a += [elip(x, y + 4, 80 * e, 12 * e, p["sombra"], .28), grupo(grupo(hojas, ident), mover=f"translate({n(x)} {n(y - 120 * e)})"),
          forma(f"M{n(x - 62 * e)} {n(y - 130 * e)}H{n(x + 62 * e)}L{n(x + 46 * e)} {n(y)}H{n(x - 46 * e)}Z", p["acento2"]), rect(x - 68 * e, y - 142 * e, 136 * e, 24 * e, mezcla(p["acento2"], p["luz"], .2), 4)]


def _puerta(s, a, x, w=330, h=760, color="mueble", abierta=0.0, clave="hoja"):
    """Una puerta en la pared del fondo. Con `clave`, su hoja se puede abrir (`abre`)."""
    p, y = s.p, G - 60 - h
    a += [rect(x - w / 2 - 34, y - 34, w + 68, h + 34, mezcla(p["pared2"], p["claro"], .45), 4), rect(x - w / 2, y, w, h, p["luz"] if s.de_noche else p["cielo2"]),
          rect(x - w / 2, y, w, h, p["sombra"], op=.12)]
    c = p[color]
    o = mezcla(c, p["sombra"], .28)
    hoja = rect(0, 0, w, h, c) + "".join(rect(w * .14, h * f0, w * .72, h * f1, o, 6) + rect(w * .14, h * f0, w * .72, 8, p["sombra"], 4, .3) for f0, f1 in ((.07, .36), (.53, .38)))
    hoja += circ(w * .88, h * .5, 15, p["metal"]) + circ(w * .88 - 4, h * .5 - 4, 5, "#fff", .6)
    a += grupo(grupo(hoja, f"{s.id}-{clave}"), mover=f"translate({n(x - w / 2)} {n(y)})")
    s.anclas["puerta"] = (x, G - 420)
    s.puestos["puerta"] = (x, G + 6, 1 if x < CX else -1, "pie")


def _derecho(s, d, x):
    """Lo que se lee (una hora, un número), que en un lugar visto del otro lado no puede salir al revés."""
    return grupo(d, mover=f"translate({n(2 * x)} 0) scale(-1 1)") if s.vuelta else d


def _estante(s, a, x, y, w, filas=1, alto=150, que="libros"):
    p = s.p
    for f in range(filas):
        yy = y + f * alto
        px = x + 18
        while px < x + w - 40:
            if que == "libros":
                b, h = s.azar.uniform(16, 34), s.azar.uniform(80, 122)
                c = p[s.azar.choice(("acento2", "tela", "mueble", "claro", "planta", "medio"))]
                a += [rect(px, yy - h, b, h, c, 2), rect(px + 3, yy - h + 16, b - 6, 5, p["luz"], op=.4)]
                px += b + (s.azar.choice((2, 2, 2, 40)))
            elif que == "trastes":
                c = p[s.azar.choice(("claro", "acento2", "metal", "tela"))]
                h = s.azar.uniform(50, 86)
                a += [rect(px, yy - h, 58, h, c, 10), rect(px, yy - h, 58, 10, mezcla(c, p["sombra"], .2), 5)]
                px += 84
            else:
                break
        a += [rect(x, yy, w, 18, p["madera"], 3), rect(x, yy + 18, w, 8, p["sombra"], op=.25)]


def _primer_plano(s, prof=1.42):
    """Algo grande y fuera de foco en el borde: da profundidad cuando la cámara se mueve."""
    return s.plano("cerca", prof)


def _vapor(s, a, x, y, clave):
    c = s.p["claro"]
    d = "".join(linea(f"M{x + k * 20} {y} c-16 -26 16 -40 0 -70 c-14 -26 12 -36 2 -56", c, 9, .5) for k in (-1, 0, 1))
    a += grupo(d, s.vivo("humo", clave))


# ------------------------------------------------------------------ los lugares

def salon(s):
    p = s.p
    f = s.plano("lejos", .5)
    _cielo(s, f)
    _astro(s, f, 1250, 640)
    _nube(s, f, 1650, 720, .9, clave="nu")
    _fuera(s, f, 1500, 420, p["lejos"], ventanas=.3)
    a = _interior(s)
    m = s.plano("medio", 1)
    _suelo(s, m)
    _ventana(s, a, m, 1080, 500, 640, 640)
    _cuadro(s, a, 620, 640, 230, 290, "gente")
    _cuadro(s, a, 380, 760, 170, 170)
    _estante(s, a, 1980, 760, 420, 2, 200)
    m += elip(1400, G + 130, 760, 96, p["acento2"], .7) + elip(1400, G + 130, 640, 74, p["claro"], .16)
    # Un sofá de perfil bajo, a la izquierda, y una lámpara de pie.
    c = p["tela"]
    m += [elip(700, G + 30, 370, 22, p["sombra"], .28), rect(380, G - 330, 640, 230, c, 46), rect(380, G - 330, 640, 60, mezcla(c, p["luz"], .16), 40), rect(396, G - 175, 610, 130, mezcla(c, p["claro"], .14), 28),
          rect(698, G - 172, 6, 120, p["sombra"], op=.18), rect(340, G - 250, 92, 240, mezcla(c, p["sombra"], .14), 40), rect(968, G - 250, 92, 240, mezcla(c, p["sombra"], .14), 40),
          rect(390, G - 16, 30, 40, p["mueble"]), rect(980, G - 16, 30, 40, p["mueble"]), rect(840, G - 262, 130, 120, p["acento"], 22, extra=' transform="rotate(9 900 -200)"')]
    m += [rect(2010, G - 640, 12, 650, p["mueble"]), elip(2016, G + 12, 84, 14, p["mueble"]), circ(2016, G - 660, 330, s.u("luz"), 1 if s.de_noche else .4),
          poli([(1946, G - 760), (2086, G - 760), (2126, G - 610), (1906, G - 610)], p["luz"] if s.de_noche else p["papel"])]
    _planta(s, m, 2300, G + 24, 1.15, "pl")
    s.anclas |= {"ventana": (1400, 830), "sofa": (720, G - 330), "lampara": (2016, G - 600), "cuadro": (735, 780), "centro": (1400, G - 330)}
    s.puestos |= {"sofa": (640, G - 6, 1, "sentado"), "ventana": (1400, G + 14, 1, "espaldas"), "centro": (1420, G + 30, 1, "pie"), "lampara": (1790, G + 26, -1, "pie"), "lado": (1160, G + 30, 1, "pie")}
    c = _primer_plano(s)
    c += [forma(f"M-300 {H + 300} V1500 C-160 1440 60 1480 160 1640 C250 1800 240 2200 260 {H + 300}Z", mezcla(p["mueble"], p["sombra"], .6))]


def recibidor(s):
    p = s.p
    a = _interior(s, papel="medio")
    m = s.plano("medio", 1)
    _suelo(s, m)
    _puerta(s, a, 1400, 350, 790)
    _cuadro(s, a, 1720, 640, 210, 270, "gente")
    _cuadro(s, a, 1980, 700, 170, 170)
    _lampara(s, m, 1400, 330)
    # Un perchero y una consola con su espejo.
    m += [elip(950, G + 14, 90, 13, p["sombra"], .28), rect(942, G - 640, 16, 650, p["mueble"])] + [linea(f"M950 {G - 600} q{k * 60} -10 {k * 70} -60", p["mueble"], 13) for k in (-1, 1)]
    m += [forma(f"M880 {G - 650} C850 {G - 560} 836 {G - 400} 846 {G - 270} L950 {G - 262} L930 {G - 600}Z", p["acento2"]), forma(f"M1020 {G - 650} C1050 {G - 560} 1070 {G - 470} 1062 {G - 380} L970 {G - 380} L968 {G - 610}Z", p["tela"])]
    t = _mesa(s, m, 1930, 420, 300, y=G - 6)
    m += [rect(1880, t - 92, 60, 92, p["acento2"], 16), forma(f"M1910 {t - 90} c-50 -70 -40 -140 -10 -170 c20 60 50 90 10 170z", p["planta"]), rect(2010, t - 14, 90, 14, p["papel"], 2)]
    m += elip(1400, G + 60, 330, 40, p["acento"], .8) + elip(1400, G + 60, 270, 28, p["claro"], .2)
    s.anclas |= {"consola": (1930, t - 60), "perchero": (950, G - 470), "cuadro": (1825, 770), "centro": (1400, G - 330), "suelo": (1400, G + 30)}
    s.puestos |= {"centro": (1330, G + 40, 1, "pie"), "dentro": (1120, G + 34, 1, "pie"), "consola": (1720, G + 30, 1, "pie"), "lado": (1620, G + 34, -1, "pie"), "suelo": (1290, G + 50, 1, "agachado")}
    c = _primer_plano(s)
    c += rect(-420, -200, 560, H + 500, mezcla(p["pared2"], p["sombra"], .62)) + rect(140, -200, 26, H + 500, mezcla(p["claro"], p["sombra"], .5))


def calle(s):
    p = s.p
    f = s.plano("lejos", .35)
    _cielo(s, f)
    _astro(s, f, 1750, 520, 82)
    _nube(s, f, 900, 560, 1.1, clave="nu")
    b = s.plano("fondo", .6)
    _edificios(s, b, G + 40, 760, p["lejos"], ventanas=.3)
    m = s.plano("medio", 1)
    # Tres fachadas con sus portales; la de en medio, la que cuenta.
    for x, w, alto, col, toldo in ((330, 700, 860, "pared2", "acento2"), (1050, 760, 1010, "pared", "acento"), (1830, 760, 800, "tela", "mueble")):
        c = p[col]
        m += [rect(x, G - 40 - alto, w, alto, c), rect(x - 14, G - 58 - alto, w + 28, 30, mezcla(c, p["claro"], .35)), rect(x, G - 40 - alto, 26, alto, p["sombra"], op=.12), rect(x, G - 380, w, 10, mezcla(c, p["sombra"], .3))]
        for fy in range(int((alto - 460) // 230) + 1):
            for fx in range(3):
                vx, vy = x + 78 + fx * (w - 120) / 3, G - alto + 40 + fy * 230
                si = s.azar.random() < (.55 if s.de_noche else .2)
                m += [rect(vx - 10, vy - 10, 150, 172, mezcla(c, p["claro"], .5), 3), rect(vx, vy, 130, 152, p["luz"] if si and s.de_noche else mezcla(p["cielo"], p["oscuro"], .4)), rect(vx + 61, vy, 8, 152, mezcla(c, p["claro"], .5)),
                      rect(vx - 18, vy + 160, 166, 14, mezcla(c, p["sombra"], .2), 3)]
                if si:
                    m += rect(vx, vy, 40, 152, p["tela"], op=.6)
        px = x + w * .5
        m += [rect(px - 96, G - 330, 192, 290, mezcla(c, p["claro"], .4)), rect(px - 80, G - 316, 160, 276, p["mueble"]), circ(px + 56, G - 170, 9, p["metal"]),
              rect(px - 68, G - 300, 136, 70, p["luz"] if s.de_noche else p["cielo2"], 4), rect(px - 110, G - 52, 220, 16, p["claro"], 3)]
        if toldo != "mueble":
            tx = x + w * .5 - 230
            m += [poli([(tx, G - 400), (tx + 460, G - 400), (tx + 500, G - 320), (tx - 40, G - 320)], p[toldo])] + [poli([(tx + k * 92, G - 400), (tx + 46 + k * 92, G - 400), (tx + 46 + k * 100 - 16, G - 320), (tx + k * 100 - 28, G - 320)], p["claro"], .3) for k in range(5)]
    m += [rect(-400, G - 42, W + 800, 130, mezcla(p["medio"], p["suelo"], .45)), rect(-400, G + 84, W + 800, 26, mezcla(p["claro"], p["suelo"], .5)), rect(-400, G + 108, W + 800, H, s.u("suelo"))]
    m += [rect(x, G - 40, 4, 124, p["sombra"], op=.15) for x in range(-300, W + 300, 190)] + [rect(x, G + 330, 220, 20, p["claro"], 4, .5) for x in range(-200, W + 200, 420)]
    # El farol y un árbol.
    fuerza = 1 if s.de_noche else 0
    m += [poli([(1932, G - 740), (2008, G - 740), (2260, G + 90), (1680, G + 90)], s.u("haz"), fuerza), circ(1970, G - 740, 300, s.u("luz"), fuerza), elip(1970, G + 80, 290, 34, p["luz"], .22 * fuerza),
          linea(f"M2080 {G + 70} V{G - 690} Q2080 {G - 790} 1996 {G - 784}", mezcla(p["oscuro"], p["sombra"], .5), 20), rect(1926, G - 790, 90, 44, mezcla(p["oscuro"], p["sombra"], .5), 14), rect(1936, G - 752, 70, 12, p["luz"], 5), rect(2050, G + 40, 60, 40, p["oscuro"], 6)]
    copa = "".join(circ(x, y, r, c) for x, y, r, c in ((-90, -40, 120, p["planta"]), (80, -60, 130, p["planta"]), (0, -150, 130, mezcla(p["planta"], p["luz"], .14)), (20, 10, 110, mezcla(p["planta"], p["sombra"], .25))))
    m += [rect(596, G - 330, 30, 390, p["mueble"]), grupo(grupo(copa, s.vivo("mece", "arbol", x=0, y=230, grados=1.2, dura=3.1)), mover=f"translate(610 {G - 460})")]
    s.anclas |= {"portal": (1430, G - 230), "farol": (1970, G - 640), "balcon": (1430, G - 760), "centro": (1430, G - 300), "cielo": (1500, 560)}
    s.puestos |= {"portal": (1430, G + 30, 1, "pie"), "farol": (1880, G + 50, -1, "pie"), "centro": (1300, G + 50, 1, "pie"), "lado": (1620, G + 50, -1, "pie"), "arbol": (760, G + 46, 1, "pie")}
    c = _primer_plano(s)
    c += [linea(f"M-60 {H + 300} V-300", mezcla(p["oscuro"], p["sombra"], .7), 90)]


def comedor(s):
    p = s.p
    f = s.plano("lejos", .5)
    _cielo(s, f)
    _fuera(s, f, 1450, 360, p["lejos"])
    a = _interior(s, papel="medio")
    m = s.plano("medio", 1)
    _suelo(s, m)
    _ventana(s, a, m, 520, 560, 420, 500, "tela")
    _cuadro(s, a, 1900, 640, 300, 230)
    _estante(s, a, 2260, 900, 360, 1, que="trastes")
    # El aparador, con su radio.
    m += [elip(2230, G + 6, 260, 14, p["sombra"], .28), rect(1990, G - 330, 480, 330, p["mueble"], 8), rect(1976, G - 350, 508, 26, mezcla(p["mueble"], p["luz"], .25), 5)] + [
        rect(2010 + k * 226, G - 300, 208, 270, mezcla(p["mueble"], p["sombra"], .25), 5) for k in range(2)] + [circ(2200 + k * 56, G - 170, 10, p["metal"]) for k in range(2)]
    m += [rect(2060, G - 478, 210, 130, p["acento2"], 18), circ(2120, G - 412, 42, mezcla(p["acento2"], p["sombra"], .5)), rect(2180, G - 450, 70, 34, p["luz"], 5), circ(2196, G - 392, 11, p["claro"]), circ(2232, G - 392, 11, p["claro"])]
    _silla(s, m, 1010, 1)
    _silla(s, m, 1790, -1)
    d = s.plano("delante", 1)
    _lampara(s, d, 1400, 520, haz=420)
    t = _mesa(s, d, 1400, 700, 224)
    s.mesa = (1400, t)
    s.anclas |= {"mesa": (1400, t - 40), "lampara": (1400, 600), "ventana": (730, 800), "radio": (2165, G - 420), "silla": (1790, G - 260), "centro": (1400, G - 400)}
    s.puestos |= {"mesa": (1020, G + 10, 1, "sentado"), "mesa2": (1784, G + 10, -1, "sentado"), "ventana": (720, G + 6, 1, "espaldas"), "centro": (1400, G - 10, 1, "pie"), "radio": (1960, G + 30, 1, "pie"), "puerta": (420, G + 26, 1, "pie")}
    c = _primer_plano(s)
    c += [linea(f"M2760 {H + 300} L2700 1560", mezcla(p["mueble"], p["sombra"], .6), 70), linea("M2520 1580 H2900", mezcla(p["mueble"], p["sombra"], .6), 74)]


def camino(s):
    p = s.p
    f = s.plano("lejos", .25)
    _cielo(s, f)
    _astro(s, f, 1500, 760, 96)
    _nube(s, f, 850, 560, 1.2, clave="nu")
    _nube(s, f, 2050, 420, .9, clave="nv")
    b = s.plano("fondo", .5)
    for color, y, op in ((p["lejos"], 1130, 1), (p["lejos2"], 1230, .8)):
        pts = [(x, y + s.azar.uniform(-120, 60)) for x in range(-300, W + 400, 260)]
        b += forma(f"M-300 {H}L" + " ".join(f"{n(x)} {n(yy)}" for x, yy in pts) + f"L{W + 300} {H}Z", color, op, f' stroke="{color}" stroke-width="70" stroke-linejoin="round"')
    m = s.plano("medio", 1)
    hz = G - 170
    m += [rect(-400, hz, W + 800, H, s.u("suelo")), forma(f"M-400 {hz + 6} C400 {hz - 60} 900 {hz + 20} 1400 {hz - 10} S2500 {hz - 60} {W + 400} {hz + 10} V{hz + 80} H-400Z", mezcla(p["planta"], p["suelo"], .4))]
    m += [poli([(1360, hz + 4), (1440, hz + 4), (2380, H + 200), (420, H + 200)], mezcla(p["oscuro"], p["suelo"], .3)), poli([(1352, hz + 4), (1360, hz + 4), (420, H + 200), (350, H + 200)], p["claro"], .5), poli([(1440, hz + 4), (1448, hz + 4), (2450, H + 200), (2380, H + 200)], p["claro"], .5)]
    for k in range(8):
        a0, a1 = (k / 8) ** 1.8, ((k + .5) / 8) ** 1.8
        m += poli([(1400 - 3 - 16 * a0, hz + 4 + 1070 * a0), (1400 + 3 + 16 * a0, hz + 4 + 1070 * a0), (1400 + 3 + 16 * a1, hz + 4 + 1070 * a1), (1400 - 3 - 16 * a1, hz + 4 + 1070 * a1)], p["luz"])
    o = mezcla(p["oscuro"], p["sombra"], .4)
    for k in range(6):
        e = .24 + .19 * k
        px, py = 1475 + 175 * k * (1 + k * .1), hz + 20 + 30 * k * e
        m += [rect(px - 7 * e, py - 660 * e, 15 * e, 670 * e, o), rect(px - 84 * e, py - 610 * e, 168 * e, 13 * e, o)]
        if k < 5:
            q = .24 + .19 * (k + 1)
            nx, ny = 1475 + 175 * (k + 1) * (1 + (k + 1) * .1), hz + 20 + 30 * (k + 1) * q
            m += linea(f"M{n(px)} {n(py - 604 * e)} Q{n((px + nx) / 2)} {n((py - 604 * e + ny - 604 * q) / 2 + 50 * e)} {n(nx)} {n(ny - 604 * q)}", o, 3)
    m += [rect(640, G - 330, 18, 400, o), poli([(520, G - 350), (760, G - 350), (800, G - 300), (760, G - 250), (520, G - 250)], p["acento"]), rect(550, G - 312, 150, 14, p["claro"], 4, .8)]
    s.anclas |= {"horizonte": (1450, 960), "letrero": (650, G - 290), "camino": (1400, G + 60), "centro": (1400, G - 260)}
    s.puestos |= {"camino": (1400, G + 90, 1, "espaldas"), "centro": (1330, G + 90, 1, "pie"), "letrero": (880, G + 60, -1, "pie"), "lado": (1600, G + 90, -1, "pie")}
    c = _primer_plano(s, 1.5)
    hierba = "".join(linea(f"M{x} {H + 250} q{s.azar.uniform(-40, 40):.0f} -200 {s.azar.uniform(-90, 90):.0f} -{s.azar.uniform(330, 560):.0f}", mezcla(p["planta"], p["sombra"], .55), 20) for x in range(-300, 500, 46))
    c += grupo(hierba, s.vivo("mece", "hier", x=100, y=H + 250, grados=1.4, dura=2.3))


def cocina(s):
    p = s.p
    f = s.plano("lejos", .5)
    _cielo(s, f)
    _astro(s, f, 1180, 740, 60)
    _fuera(s, f, 1400, 380, p["lejos"])
    a = _interior(s, papel="azulejo")
    m = s.plano("medio", 1)
    _suelo(s, m)
    _ventana(s, a, m, 960, 560, 480, 430, "tela")
    _estante(s, a, 1560, 760, 420, 1, que="trastes")
    # La encimera con la estufa, el fregadero bajo la ventana y la nevera.
    y = G - 330
    m += [rect(760, y, 1300, 320, mezcla(p["mueble"], p["claro"], .12)), rect(740, y - 26, 1340, 32, p["claro"], 5), rect(760, G - 26, 1300, 30, p["sombra"], op=.4)]
    m += [rect(784 + k * 256, y + 34, 236, 240, mezcla(p["mueble"], p["sombra"], .12), 6) for k in range(5)] + [rect(880 + k * 256, y + 50, 44, 10, p["metal"], 5) for k in range(5)]
    m += [linea(f"M1200 {y - 26} V{y - 120} Q1200 {y - 160} 1246 {y - 156} V{y - 124}", p["metal"], 14), rect(1110, y - 26, 200, 14, p["metal"], 4)]
    m += [rect(1560, y - 44, 330, 20, p["oscuro"], 5), rect(1572, y + 28, 306, 250, p["oscuro"], 8), rect(1600, y + 80, 250, 140, p["luz"] if s.de_noche else p["sombra"], 8, .55)] + [circ(1610 + k * 56, y + 54, 11, p["claro"]) for k in range(5)]
    m += [rect(1620, y - 150, 180, 108, p["acento"], 12), rect(1606, y - 160, 208, 18, mezcla(p["acento"], p["sombra"], .3), 8), rect(1690, y - 178, 40, 20, p["oscuro"], 8), rect(1798, y - 122, 70, 16, p["oscuro"], 8)]
    _vapor(s, m, 1710, y - 190, "vap")
    m += [elip(2260, G + 8, 200, 14, p["sombra"], .3), rect(2090, G - 830, 340, 836, mezcla(p["claro"], p["acento2"], .28), 26), rect(2090, G - 520, 340, 8, p["sombra"], op=.3), rect(2112, G - 700, 14, 130, p["metal"], 7), rect(2112, G - 460, 14, 170, p["metal"], 7), rect(2230, G - 760, 80, 96, p["papel"], 2), circ(2270, G - 762, 9, p["acento"])]
    # Una mesa chica con su silla, delante.
    _silla(s, m, 560, 1)
    d = s.plano("delante", 1)
    _lampara(s, d, 830, 560, p["acento2"], 330)
    t = _mesa(s, d, 860, 430, 224)
    s.mesa = (860, t)
    s.anclas |= {"mesa": (860, t - 40), "estufa": (1710, y - 100), "ventana": (1200, 780), "nevera": (2250, G - 520), "centro": (1420, G - 360)}
    s.puestos |= {"mesa": (566, G + 10, 1, "sentado"), "estufa": (1500, G + 26, 1, "pie"), "ventana": (1210, G + 16, 1, "espaldas"), "centro": (1370, G + 34, 1, "pie"), "nevera": (1990, G + 30, 1, "pie"), "lado": (1130, G + 34, -1, "pie")}
    c = _primer_plano(s)
    c += forma(f"M2560 {H + 300} V1560 H2590 V1480 C2590 1430 2790 1430 2790 1480 V1560 H3200 V{H + 300}Z", mezcla(p["mueble"], p["sombra"], .6))


def dormitorio(s):
    p = s.p
    f = s.plano("lejos", .5)
    _cielo(s, f)
    _astro(s, f, 1120, 660, 70)
    _fuera(s, f, 1450, 330, p["lejos"])
    a = _interior(s)
    m = s.plano("medio", 1)
    _suelo(s, m)
    _ventana(s, a, m, 860, 540, 460, 560)
    _cuadro(s, a, 1740, 700, 300, 210)
    # La cama de perfil, con la cabecera a la derecha, y la mesa de noche con su lámpara y el reloj.
    y = G - 210
    m += [elip(1840, G + 30, 520, 24, p["sombra"], .3), rect(2230, G - 460, 46, 480, p["madera"], 10), rect(1370, G - 250, 34, 270, p["madera"], 8), rect(1390, y + 60, 860, 84, mezcla(p["madera"], p["sombra"], .25)),
          rect(1392, y - 20, 850, 96, p["claro"], 26), forma(f"M1386 {y - 44} C1560 {y - 86} 1800 {y - 58} 1960 {y - 40} L1960 {y + 96} C1780 {y + 124} 1560 {y + 100} 1382 {y + 118}Z", p["acento2"]),
          linea(f"M1430 {y - 10} C1600 {y - 40} 1760 {y - 20} 1930 {y - 6}", p["sombra"], 5, .2), linea(f"M1430 {y + 50} C1600 {y + 30} 1760 {y + 40} 1930 {y + 50}", p["sombra"], 5, .2), rect(2010, y - 84, 216, 78, p["papel"], 34)]
    m += [rect(2320, G - 230, 200, 236, p["madera"], 6), rect(2306, G - 246, 228, 22, mezcla(p["madera"], p["luz"], .3), 5), rect(2340, G - 190, 160, 74, mezcla(p["madera"], p["sombra"], .28), 5), circ(2420, G - 152, 9, p["metal"]),
          circ(2430, G - 400, 330, s.u("luz"), 1 if s.de_noche else .3), rect(2424, G - 350, 12, 106, p["metal"]), poli([(2388, G - 470), (2472, G - 470), (2506, G - 350), (2354, G - 350)], p["luz"] if s.de_noche else p["papel"])]
    m += elip(1150, G + 150, 420, 60, p["acento"], .6)
    _estante(s, a, 420, 900, 300, 2, 190)
    s.anclas |= {"cama": (1820, y - 60), "ventana": (1090, 800), "mesilla": (2420, G - 330), "centro": (1400, G - 340), "cuadro": (1890, 800)}
    s.puestos |= {"cama": (1560, G - 40, -1, "sentado"), "ventana": (1090, G + 8, 1, "espaldas"), "centro": (1180, G + 40, 1, "pie"), "puerta": (520, G + 30, 1, "pie"), "lado": (1330, G + 40, 1, "pie")}
    c = _primer_plano(s)
    c += rect(-420, -200, 500, H + 500, mezcla(p["pared2"], p["sombra"], .66)) + rect(80, -200, 24, H + 500, mezcla(p["claro"], p["sombra"], .55))


def oficina(s):
    p = s.p
    f = s.plano("lejos", .4)
    _cielo(s, f)
    _nube(s, f, 1500, 640, 1.1, clave="nu")
    _fuera(s, f, 1560, 760, p["lejos"], ventanas=.45)
    a = _interior(s, papel="")
    m = s.plano("medio", 1)
    _suelo(s, m, False)
    m += [rect(x, G - 60, 4, 900, p["sombra"], op=.08) for x in range(-300, W + 300, 260)]
    _ventana(s, a, m, 700, 460, 1400, 640, None, 4)
    a += [rect(700, 470 + k * 24, 1400, 8, p["claro"], op=.75) for k in range(7)]
    a += [circ(2350, 640, 92, p["mueble"]), circ(2350, 640, 78, p["papel"]), linea("M2350 640 V584", p["sombra"], 9)] + [grupo(linea("M2350 640 V576", p["acento"], 5), s.vivo("gira", "seg", x=2350, y=640, vuelta=60))]
    # El archivador y una planta.
    m += [elip(520, G + 6, 170, 13, p["sombra"], .28), rect(380, G - 520, 280, 524, p["metal"], 6)] + [rect(396, G - 504 + k * 128, 248, 112, mezcla(p["metal"], p["sombra"], .1), 4) for k in range(4)] + [rect(480, G - 470 + k * 128, 80, 14, p["mueble"], 6) for k in range(4)]
    _planta(s, m, 2330, G + 14, 1.2, "pl")
    _silla(s, m, 1200, 1, "oscuro")
    d = s.plano("delante", 1)
    t = _mesa(s, d, 1560, 820, 236, "madera")
    d += [rect(1690, t - 240, 330, 206, p["oscuro"], 12), rect(1704, t - 226, 302, 178, p["luz"] if s.de_noche else p["cielo2"], 5, .9), rect(1836, t - 40, 38, 40, p["oscuro"]), rect(1780, t - 10, 150, 12, p["oscuro"], 5),
          rect(1490, t - 14, 150, 14, p["claro"], 5), rect(1260, t - 26, 130, 26, p["papel"], 3), rect(1252, t - 40, 136, 15, p["acento2"], 3)]
    d += [linea(f"M2040 {t} V{t - 170} L1980 {t - 250}", p["acento"], 13), poli([(1930, t - 230), (1990, t - 290), (2020, t - 250), (1960, t - 200)], p["acento"]), circ(1940, t - 200, 240, s.u("luz"), 1 if s.de_noche else .15)]
    s.mesa = (1440, t)
    s.anclas |= {"mesa": (1540, t - 80), "ventana": (1400, 760), "reloj": (2350, 640), "archivo": (520, G - 330), "centro": (1450, G - 380)}
    s.puestos |= {"mesa": (1206, G + 10, 1, "sentado"), "ventana": (900, G + 8, 1, "espaldas"), "archivo": (760, G + 26, -1, "pie"), "centro": (980, G + 34, 1, "pie"), "lado": (2150, G + 30, -1, "pie")}
    c = _primer_plano(s)
    c += rect(-420, 1500, 760, H, mezcla(p["mueble"], p["sombra"], .62), 20)


def _bulto(s, x, y, que, c):
    """Lo que alguien dejó: con la base en (x, y)."""
    p, o = s.p, mezcla(c, s.p["sombra"], .3)
    if que == "maleta":
        return rect(x - 80, y - 118, 160, 118, c, 14) + rect(x - 48, y - 118, 14, 118, o) + rect(x + 34, y - 118, 14, 118, o) + linea(f"M{x - 28} {y - 118} v-22 h56 v22", o, 11)
    if que == "caja":
        return rect(x - 74, y - 104, 148, 104, c, 3) + rect(x - 74, y - 104, 148, 26, mezcla(c, p["luz"], .2), 3) + rect(x - 30, y - 62, 60, 30, p["papel"], 2)
    if que == "bolso":
        return forma(f"M{x - 66} {y} L{x - 52} {y - 84} H{x + 52} L{x + 66} {y}Z", c) + linea(f"M{x - 32} {y - 84} C{x - 30} {y - 150} {x + 30} {y - 150} {x + 32} {y - 84}", o, 10)
    if que == "paraguas":
        return linea(f"M{x} {y - 6} V{y - 150} q0 -24 20 -22", o, 9) + poli([(x - 22, y - 120), (x + 22, y - 120), (x + 4, y - 4), (x - 4, y - 4)], c)
    if que == "sombrero":
        return elip(x, y - 10, 78, 12, c) + forma(f"M{x - 44} {y - 12} C{x - 44} {y - 82} {x + 44} {y - 82} {x + 44} {y - 12}Z", c) + rect(x - 45, y - 32, 90, 14, o)
    return (rect(x - 62, y - 78, 124, 78, c, 12) + circ(x - 24, y - 40, 24, o) + rect(x + 14, y - 62, 34, 18, p["luz"], 3))


def deposito(s):
    p = s.p
    a = _interior(s, papel="tabla")
    m = s.plano("medio", 1)
    _suelo(s, m)
    # Las estanterías con lo que nadie ha reclamado, cada cosa con su etiqueta.
    cosas = ("maleta", "caja", "bolso", "maleta", "sombrero", "radio", "paraguas", "caja", "maleta", "bolso")
    colores = ("mueble", "tela", "acento2", "medio", "planta", "oscuro", "madera", "claro")
    for x0, w in ((300, 840), (1240, 900)):
        a += [rect(x0 - 16, 560, 22, G - 620, mezcla(p["mueble"], p["sombra"], .25)), rect(x0 + w - 6, 560, 22, G - 620, mezcla(p["mueble"], p["sombra"], .25)), rect(x0, 560, w, G - 620, p["sombra"], op=.24)]
        for f in range(4):
            y = 740 + f * 200
            x = x0 + 100
            while x < x0 + w - 60:
                q, c = s.azar.choice(cosas), p[s.azar.choice(colores)]
                a += [_bulto(s, x, y, q, c), linea(f"M{n(x + 30)} {n(y - 60)} l18 26", p["papel"], 3), rect(x + 36, y - 36, 30, 20, p["papel"], 2)]
                x += s.azar.uniform(160, 205)
            a += [rect(x0, y, w, 22, p["madera"], 2), rect(x0, y + 22, w, 9, p["sombra"], op=.3)]
    _puerta(s, a, 2420, 320, 760, "acento2")
    a += [circ(2420, 470, 84, p["mueble"]), circ(2420, 470, 70, p["papel"]), _derecho(s, grupo(linea("M2420 470 V426", p["sombra"], 9), f"{s.id}-hora") + grupo(linea("M2420 470 V414", p["sombra"], 6), f"{s.id}-minuto"), 2420)]
    _silla(s, m, 1010, 1, "oscuro")
    d = s.plano("delante", 1)
    _lampara(s, d, 1400, 480, p["acento2"], 460)
    t = _mesa(s, d, 1400, 900, 250, "madera")
    d += [rect(1030, t - 20, 170, 20, p["papel"], 3), rect(1036, t - 34, 158, 15, p["acento2"], 3), rect(1690, t - 66, 90, 66, p["metal"], 10), circ(1735, t - 66, 16, p["acento"])]
    s.mesa = (1400, t)
    s.anclas |= {"mesa": (1400, t - 70), "estante": (1690, 960), "estante2": (720, 960), "reloj": (2420, 480), "lampara": (1400, 560), "centro": (1400, G - 420)}
    s.puestos |= {"mesa": (1016, G + 10, 1, "sentado"), "estante": (1760, G + 2, 1, "espaldas"), "centro": (1400, G - 6, 1, "pie"), "lado": (2010, G + 34, -1, "pie"), "puerta": (2420, G + 6, -1, "pie"), "estante2": (800, G + 4, -1, "pie")}
    c = _primer_plano(s)
    c += rect(-420, -200, 540, H + 500, mezcla(p["mueble"], p["sombra"], .64)) + "".join(rect(-420, y, 620, 34, mezcla(p["madera"], p["sombra"], .5)) for y in (900, 1420, 1940))


def _vagon(s, x, w, y0, c):
    """Un vagón por fuera, con las ventanas encendidas."""
    p = s.p
    d = rect(x, y0 - 640, w, 600, c, 30) + rect(x, y0 - 640, w, 50, mezcla(c, p["sombra"], .25), 24) + rect(x, y0 - 220, w, 30, p["acento"]) + rect(x + 10, y0 - 44, w - 20, 34, p["sombra"], 8)
    for k in range(int((w - 90) // 190)):
        d += rect(x + 60 + k * 190, y0 - 530, 140, 210, p["luz"] if s.de_noche else p["cielo2"], 14) + rect(x + 60 + k * 190, y0 - 530, 140, 46, "#ffffff", 14, .18)
        if s.azar.random() < .45:
            d += circ(x + 130 + k * 190, y0 - 388, 30, p["oscuro"]) + forma(f"M{x + 78 + k * 190} {y0 - 320} q52 -86 104 0Z", p["oscuro"])
    return d + "".join(circ(x + q, y0 - 6, 30, mezcla(p["oscuro"], p["sombra"], .6)) for q in (90, 170, w - 170, w - 90))


def _puerta_de_tren(s, x, y0):
    """La puerta de un vagón: la luz de dentro, y dos hojas que se apartan al llegar."""
    p = s.p
    hoja = mezcla(p["acento2"], p["sombra"], .28)
    d = rect(x - 16, y0 - 606, 232, 566, mezcla(p["oscuro"], p["sombra"], .4), 16) + rect(x, y0 - 590, 200, 545, p["luz"], 8) + rect(x + 24, y0 - 330, 8, 280, p["metal"], 4)
    for k, q in enumerate(("a", "b")):
        d += grupo(rect(x + 100 * k, y0 - 590, 100, 545, hoja, 6) + rect(x + 100 * k + 20, y0 - 540, 60, 220, p["luz"] if s.de_noche else p["cielo2"], 10), f"{s.id}-hoja{q}")
    return d


def estacion(s):
    p = s.p
    f = s.plano("lejos", .3)
    _cielo(s, f)
    _astro(s, f, 1980, 560, 70)
    _nube(s, f, 1000, 600, 1.0, clave="nu")
    _edificios(s, f, 1400, 420, p["lejos"], ventanas=.4)
    t = s.plano("tren", .9)
    t += [rect(-400, G - 210, W + 800, 200, mezcla(p["suelo"], p["sombra"], .5)), rect(-400, G - 130, W + 800, 10, p["metal"])]
    s.tren = grupo("".join(_vagon(s, k * 1000, 980, G - 120, mezcla(p["acento2"], p["claro"], .12)) for k in range(3)) + _puerta_de_tren(s, 1022, G - 120), f"{s.id}-tren")
    t += s.tren
    m = s.plano("medio", 1)
    m += [rect(-400, G - 70, W + 800, 30, p["acento"]), rect(-400, G - 42, W + 800, H, s.u("suelo"))] + [rect(x, G - 40, 4, 700, p["sombra"], op=.12) for x in range(-300, W + 300, 170)] + [rect(-400, G + 120, W + 800, 4, p["sombra"], op=.12)]
    # La luz que sale por la puerta del vagón cuando se abre.
    m += f'<g id="{s.id}-umbral" opacity="0">' + poli([(1010, G - 70), (1240, G - 70), (1420, G + 330), (830, G + 330)], p["luz"], .34) + "</g>"
    # El andén: columnas, marquesina, el reloj, el banco y el número de vía.
    o = mezcla(p["oscuro"], p["sombra"], .25)
    m += [rect(-400, 420, W + 800, 70, o), rect(-400, 486, W + 800, 14, p["acento2"])] + [poli([(x, 500), (x + 60, 500), (x + 30, 540)], p["acento2"]) for x in range(-380, W + 380, 62)]
    for x in (560, 1400, 2240):
        m += [rect(x - 24, 490, 48, G - 520, o), rect(x - 40, G - 70, 80, 44, o, 6), linea(f"M{x} 640 Q{x} 520 {x - 130} 500 M{x} 640 Q{x} 520 {x + 130} 500", o, 18),
              circ(x, 610, 240, s.u("luz"), 1 if s.de_noche else .1)]
    m += [linea("M1700 490 V590", o, 10), circ(1700, 670, 88, o), circ(1700, 670, 74, p["papel"]), _derecho(s, grupo(linea("M1700 670 V624", p["sombra"], 9), f"{s.id}-hora") + grupo(linea("M1700 670 V612", p["sombra"], 6), f"{s.id}-minuto"), 1700)]
    m += [linea("M1050 490 V570", o, 8), rect(950, 570, 200, 150, p["acento"], 12), _derecho(s, linea("M1018 612 C1034 588 1084 588 1084 618 C1084 640 1058 645 1044 645 C1062 645 1090 652 1090 678 C1090 710 1030 710 1014 684", p["sombra"], 17), 1050)]
    m += [elip(1940, G + 20, 260, 16, p["sombra"], .3), rect(1700, G - 164, 480, 26, p["madera"], 6)] + [rect(1700, G - 330 + k * 52, 480, 34, p["madera"], 6) for k in range(3)] + [rect(x, G - 340, 16, 350, o, 4) for x in (1740, 2130)]
    s.anclas |= {"banco": (1930, G - 260), "reloj": (1700, 670), "via": (1050, 660), "tren": (1300, G - 330), "centro": (1300, G - 330), "anden": (1400, G - 60)}
    s.puestos |= {"banco": (1840, G + 4, -1, "sentado"), "banco2": (2060, G + 4, -1, "sentado"), "centro": (1180, G + 40, 1, "pie"), "lado": (1540, G + 40, -1, "pie"), "via": (980, G + 30, 1, "espaldas"), "lejos": (700, G + 40, 1, "pie"), "vagon": (1125, G - 4, -1, "pie")}
    c = _primer_plano(s)
    c += rect(2760, -300, 150, H + 600, mezcla(p["oscuro"], p["sombra"], .7))


def tren(s):
    p = s.p
    f = s.plano("lejos", .2)
    _cielo(s, f)
    _astro(s, f, 1500, 600, 66)
    b = s.plano("fondo", .5)
    # El paisaje pasa: dos tramos iguales, para que dé la vuelta sin salto.
    pts = [(x, 1040 + s.azar.uniform(-120, 90)) for x in range(0, 2800, 200)]
    monte = " ".join(f"{x} {n(y)}" for x, y in pts)
    tramo = forma(f"M0 {n(pts[0][1])}L{monte}L2800 {n(pts[0][1])}V1500H0Z", p["lejos2"])
    for x in range(100, 2800, 350):
        tramo += rect(x, 860, 14, 500, mezcla(p["oscuro"], p["sombra"], .3)) + rect(x - 50, 900, 114, 10, mezcla(p["oscuro"], p["sombra"], .3))
        q = x + s.azar.uniform(90, 200)
        tramo += rect(q - 6, 1130, 12, 120, p["mueble"]) + circ(q, 1090, 76, mezcla(p["planta"], p["sombra"], .25))
    b += grupo("".join(grupo(tramo, mover=f"translate({k * 2800} 0)") for k in range(-1, 3)), s.vivo("corre", "paisaje", dx=2800, dura=7.5))
    a = _interior(s, papel="", zocalo=False)
    m = s.plano("medio", 1)
    _suelo(s, m, False)
    for x in (520, 1080, 1640, 2200):
        _ventana(s, a, m, x - 210, 620, 420, 470, None, 1)
    a += [rect(-300, 440, W + 600, 70, mezcla(p["pared2"], p["sombra"], .3)), rect(-300, 506, W + 600, 14, p["metal"]), rect(-300, 1130, W + 600, 310, mezcla(p["pared2"], p["mueble"], .5)), rect(-300, 1130, W + 600, 14, p["acento"])]
    a += [rect(-300, 380, W + 600, 26, p["luz"], op=.95 if s.de_noche else .5), _bulto(s, 830, 440, "maleta", p["mueble"]), _bulto(s, 1900, 440, "bolso", p["acento2"])]
    for x, mira in ((880, 1), (1920, -1)):
        c = p["tela"]
        m += [elip(x, G + 14, 150, 14, p["sombra"], .3), rect(x - 120, G - 168, 240, 120, mezcla(c, p["sombra"], .1), 24), rect(x - 100, G - 50, 200, 60, p["oscuro"], 6), rect(x - mira * 104 - 44, G - 520, 88, 470, c, 34), rect(x - mira * 104 - 44, G - 520, 88, 84, p["claro"], 30)]
    d = s.plano("delante", 1)
    t = G - 236
    d += [rect(1290, t, 220, 24, p["claro"], 8), rect(1384, t + 20, 32, 250, p["metal"])]
    s.mesa = (1400, t)
    s.anclas |= {"ventana": (1400, 860), "mesa": (1400, t - 40), "asiento": (880, G - 330), "asiento2": (1920, G - 330), "centro": (1400, G - 360)}
    s.puestos |= {"asiento": (900, G + 4, 1, "sentado"), "asiento2": (1900, G + 4, -1, "sentado"), "centro": (1400, G + 30, 1, "pie"), "pasillo": (560, G + 40, 1, "pie")}
    c = _primer_plano(s)
    c += rect(2700, 1200, 400, H, mezcla(p["tela"], p["sombra"], .6), 60)


def cafe(s):
    p = s.p
    f = s.plano("lejos", .45)
    _cielo(s, f)
    _fuera(s, f, 1500, 780, p["lejos"], ventanas=.5)
    a = _interior(s, papel="medio")
    m = s.plano("medio", 1)
    _suelo(s, m)
    _ventana(s, a, m, 420, 520, 900, 660, None, 3)
    a += [poli([(380, 440), (1360, 440), (1400, 540), (340, 540)], p["acento"])] + [poli([(380 + k * 140, 440), (450 + k * 140, 440), (450 + k * 151 - 6, 540), (380 + k * 151 - 40, 540)], p["claro"], .35) for k in range(7)]
    _estante(s, a, 1660, 760, 760, 2, 190, "trastes")
    # La barra con la cafetera.
    m += [elip(2060, G + 6, 480, 16, p["sombra"], .3), rect(1620, G - 360, 880, 364, p["mueble"], 6), rect(1596, G - 384, 928, 34, p["claro"], 6)] + [rect(1650 + k * 168, G - 320, 150, 280, mezcla(p["mueble"], p["sombra"], .2), 5) for k in range(5)]
    m += [rect(2060, G - 560, 280, 176, p["metal"], 14), rect(2060, G - 560, 280, 40, p["acento2"], 14), rect(2110, G - 470, 44, 40, p["oscuro"], 5), rect(2240, G - 470, 44, 40, p["oscuro"], 5), rect(1760, G - 460, 180, 76, s.u("vidrio"), 10), elip(1850, G - 392, 70, 12, p["madera"])]
    _vapor(s, m, 2200, G - 580, "vap")
    _silla(s, m, 660, 1)
    _silla(s, m, 1290, -1)
    d = s.plano("delante", 1)
    _lampara(s, d, 975, 480, haz=360)
    y = G + 30
    d += [elip(975, y, 150, 16, p["sombra"], .3), rect(965, y - 220, 20, 214, p["oscuro"]), elip(975, y - 4, 90, 12, p["oscuro"]), rect(775, y - 236, 400, 28, p["madera"], 14), rect(775, y - 236, 400, 9, mezcla(p["madera"], p["luz"], .4), 6)]
    s.mesa = (975, y - 236)
    s.anclas |= {"mesa": (975, y - 290), "barra": (2060, G - 460), "ventana": (870, 800), "centro": (1400, G - 360)}
    s.puestos |= {"mesa": (670, G + 10, 1, "sentado"), "mesa2": (1284, G + 10, -1, "sentado"), "barra": (1540, G + 30, 1, "pie"), "centro": (1420, G + 36, -1, "pie"), "puerta": (360, G + 30, 1, "pie"), "ventana": (900, G - 4, 1, "espaldas")}
    c = _primer_plano(s)
    c += [linea(f"M2740 {H + 300} L2690 1600", mezcla(p["mueble"], p["sombra"], .6), 70), linea("M2500 1610 H2900", mezcla(p["mueble"], p["sombra"], .6), 70)]


def hospital(s):
    p = s.p
    f = s.plano("lejos", .5)
    _cielo(s, f)
    _fuera(s, f, 1450, 500, p["lejos"], ventanas=.4)
    a = _interior(s, papel="")
    m = s.plano("medio", 1)
    _suelo(s, m, False)
    a += [rect(-300, 1110, W + 600, 16, p["acento2"], op=.8), rect(-300, 1140, W + 600, 300, p["claro"], op=.16)]
    _ventana(s, a, m, 620, 540, 460, 460, "claro")
    _puerta(s, a, 2420, 330, 760, "claro")
    m += [rect(1180, 380, 500, 24, p["luz"], 8), poli([(1180, 404), (1680, 404), (1960, G + 60), (900, G + 60)], s.u("haz"), 1 if s.de_noche else .5)]
    # La cama con el respaldo levantado, el monitor y el suero.
    y = G - 260
    m += [elip(1500, G + 26, 480, 20, p["sombra"], .28), rect(1060, y + 30, 880, 40, p["metal"], 8), rect(1130, y + 70, 16, 200, p["metal"]), rect(1850, y + 70, 16, 200, p["metal"]), circ(1138, G + 14, 20, p["oscuro"]), circ(1858, G + 14, 20, p["oscuro"]),
          poli([(1640, y + 30), (1930, y - 240), (1978, y - 200), (1760, y + 40)], p["metal"]), rect(1070, y - 26, 700, 62, p["papel"], 24), poli([(1660, y - 20), (1900, y - 250), (1940, y - 200), (1760, y + 10)], p["papel"]),
          forma(f"M1066 {y - 50} C1240 {y - 90} 1440 {y - 70} 1580 {y - 50} L1580 {y + 60} H1062Z", p["acento2"])]
    m += [rect(2050, G - 700, 12, 706, p["metal"]), rect(2006, G - 700, 100, 10, p["metal"]), rect(2020, G - 690, 50, 100, p["claro"], 12, .8), linea(f"M2044 {G - 590} C2030 {G - 420} 1960 {G - 400} 1900 {G - 380}", p["claro"], 4, .8)]
    m += [rect(880, G - 660, 230, 170, p["oscuro"], 12), rect(896, G - 644, 198, 138, p["sombra"], 6), rect(984, G - 490, 20, 496, p["metal"])]
    m += grupo(linea(f"M900 {G - 575} h50 l14 -40 l18 76 l16 -36 h30 l12 -26 l16 44 l10 -18 h24", p["acento"], 6), s.vivo("late", "pulso"))
    s.anclas |= {"cama": (1560, y - 80), "monitor": (995, G - 580), "ventana": (850, 760), "puerta": (2420, G - 420), "centro": (1450, G - 360)}
    s.puestos |= {"cama": (1560, y + 126, -1, "sentado"), "lado": (780, G + 34, 1, "pie"), "centro": (2160, G + 34, -1, "pie"), "ventana": (850, G + 4, 1, "espaldas")}
    c = _primer_plano(s)
    c += grupo(rect(-400, -200, 620, H + 500, mezcla(p["acento2"], p["sombra"], .55)) + "".join(rect(x, -200, 14, H + 500, p["sombra"], op=.3) for x in range(-380, 200, 90)), s.vivo("mece", "biombo", x=-100, y=-200, grados=.4, dura=3.8))


def escalera(s):
    p = s.p
    a = _interior(s, papel="medio", zocalo=False)
    m = s.plano("medio", 1)
    _suelo(s, m, False)
    # Un tramo que sube hacia la derecha, con su baranda; al pie, los buzones.
    c = p["madera"]
    pasos = 13
    d = f"M1180 {G - 60}"
    for k in range(pasos):
        d += f" V{G - 60 - (k + 1) * 62} H{1180 + (k + 1) * 92}"
    m += [forma(d + f" H{W + 400} V{G - 60}Z", mezcla(c, p["sombra"], .38))]
    for k in range(pasos):
        x, y = 1180 + k * 92, G - 60 - (k + 1) * 62
        m += [rect(x - 10, y, 110, 14, mezcla(c, p["luz"], .3), 3), rect(x + 36, y - 230, 9, 232, p["oscuro"])]
    m += linea(f"M1214 {G - 350} L{1220 + pasos * 92} {G - 352 - pasos * 62}", p["acento2"], 24) + rect(1190, G - 380, 40, 320, p["mueble"], 8) + circ(1210, G - 392, 30, p["acento2"])
    a += [rect(560, 860, 420, 330, p["metal"], 8)] + [rect(578 + (k % 3) * 132, 880 + (k // 3) * 102, 120, 88, mezcla(p["metal"], p["oscuro"], .22), 5) for k in range(9)] + [rect(600 + (k % 3) * 132, 900 + (k // 3) * 102, 76, 8, p["sombra"], op=.5) for k in range(9)] + [rect(616, 1096, 70, 26, p["papel"], 2)]
    _lampara(s, m, 1000, 380, haz=480)
    m += [rect(300, G - 30, 330, 30, p["acento"], 8, .7)]
    s.anclas |= {"buzon": (770, 1020), "escalones": (1700, G - 480), "arriba": (2200, G - 880), "centro": (1100, G - 330)}
    s.puestos |= {"buzon": (900, G + 14, -1, "pie"), "centro": (1050, G + 26, 1, "pie"), "escalones": (1456, G - 236, -1, "pie"), "sentado": (1390, G - 72, -1, "sentado"), "arriba": (2008, G - 606, -1, "pie"), "puerta": (420, G + 26, 1, "pie")}
    c = _primer_plano(s)
    c += rect(-420, -200, 480, H + 500, mezcla(p["pared2"], p["sombra"], .66))


def playa(s):
    p = s.p
    f = s.plano("lejos", .2)
    _cielo(s, f)
    _astro(s, f, 1560, 780, 104)
    _nube(s, f, 780, 560, 1.2, clave="nu")
    _nube(s, f, 2240, 460, 1.0, clave="nv")
    b = s.plano("fondo", .55)
    mar = mezcla(paleta.tintar("#3f8a93", p["_luz"]), p["cielo"], .5)
    b += [rect(-400, 1120, W + 800, H, mar), rect(-400, 1120, W + 800, 8, p["claro"], op=.4), forma("M-400 1122 L-400 1010 C-100 960 200 1010 420 1070 L560 1122Z", p["lejos2"])]
    b += [rect(1548 - 50 - k * 22 + s.azar.uniform(-20, 20), 1150 + k * 34, 100 + k * 44, 9, p["astro"], 5, .55) for k in range(7)]
    b += grupo(poli([(2080, 1110), (2080, 960), (2180, 1100)], p["claro"]) + poli([(2070, 1104), (2070, 990), (2010, 1100)], p["acento"]) + forma("M1990 1112 H2200 L2166 1146 H2026Z", p["mueble"]), s.vivo("mece", "barco", x=2090, y=1140, grados=2.4, dura=2.2))
    m = s.plano("medio", 1)
    ola = lambda y, op, k: grupo(forma(f"M-600 {y} " + " ".join(f"q100 {-26 if j % 2 else 26} 200 0" for j in range(20)) + f" V{y + 120} H-600Z", p["claro"], op), s.vivo("vaiven", f"ola{k}", dx=150 if k % 2 else -150, dura=2.8 + k * .5))  # noqa: E731
    m += [rect(-600, G - 210, W + 1200, 200, mezcla(mar, p["claro"], .18)), ola(G - 200, .28, 0), ola(G - 130, .5, 1),
          forma(f"M-600 {G - 60} C200 {G - 110} 900 {G - 30} 1500 {G - 66} S2600 {G - 110} {W + 600} {G - 50} V{H + 400} H-600Z", s.u("suelo")), forma(f"M-600 {G - 60} C200 {G - 110} 900 {G - 30} 1500 {G - 66} S2600 {G - 110} {W + 600} {G - 50} V{G - 10} C2400 {G - 60} 1700 {G - 10} 1300 {G - 20} S200 {G - 60} -600 {G - 14}Z", mezcla(p["suelo"], p["sombra"], .3), .5)]
    m += [elip(s.azar.uniform(0, W), G + s.azar.uniform(60, 700), s.azar.uniform(20, 60), 7, p["sombra"], .12) for _ in range(26)]
    m += [elip(820, G + 26, 230, 16, p["sombra"], .28), rect(620, G - 150, 400, 24, p["madera"], 6), rect(650, G - 130, 24, 150, p["mueble"]), rect(966, G - 130, 24, 150, p["mueble"])]
    s.anclas |= {"mar": (1500, 1080), "banco": (820, G - 190), "horizonte": (1500, 900), "barco": (2090, 1040), "centro": (1420, G - 300)}
    s.puestos |= {"orilla": (1470, G + 16, 1, "espaldas"), "orilla2": (1660, G + 20, 1, "espaldas"), "banco": (780, G + 18, 1, "sentado"), "centro": (1330, G + 60, 1, "pie"), "lado": (1600, G + 60, -1, "pie"), "lejos": (400, G + 60, 1, "pie")}
    c = _primer_plano(s, 1.5)
    hierba = "".join(linea(f"M{x} {H + 250} q{s.azar.uniform(-40, 40):.0f} -220 {s.azar.uniform(-120, 60):.0f} -{s.azar.uniform(360, 620):.0f}", mezcla(p["planta"], p["sombra"], .5), 16) for x in range(2500, 3300, 44))
    c += grupo(hierba, s.vivo("mece", "hier", x=2900, y=H + 250, grados=1.8, dura=2.1))


def azotea(s):
    p = s.p
    f = s.plano("lejos", .25)
    _cielo(s, f)
    _astro(s, f, 1850, 500, 88)
    _nube(s, f, 1050, 620, 1.1, clave="nu")
    b = s.plano("fondo", .5)
    _edificios(s, b, 1560, 640, p["lejos"], .9, .4)
    c2 = s.plano("cercanos", .72)
    _edificios(s, c2, 1620, 420, p["lejos2"], 1, .42, (200, 330))
    m = s.plano("medio", 1)
    o = mezcla(p["pared2"], p["sombra"], .25)
    m += [rect(-400, G - 210, W + 800, 170, p["pared2"]), rect(-400, G - 236, W + 800, 34, mezcla(p["pared2"], p["claro"], .4), 4), rect(-400, G - 44, W + 800, H, s.u("suelo"))]
    # El cuarto de la escalera, el tanque de agua y la ropa tendida.
    m += [rect(2060, G - 760, 560, 720, p["pared"]), rect(2036, G - 786, 608, 36, mezcla(p["pared"], p["claro"], .35), 4), rect(2240, G - 560, 220, 520, p["mueble"], 4), circ(2430, G - 300, 11, p["metal"]), circ(2350, G - 640, 200, s.u("luz"), 1 if s.de_noche else 0), rect(2320, G - 660, 60, 26, p["luz"], 6)]
    m += [rect(470, G - 500, 14, 460, o), rect(690, G - 500, 14, 460, o), rect(440, G - 800, 300, 310, p["acento2"], 14), poli([(430, G - 800), (750, G - 800), (590, G - 890)], mezcla(p["acento2"], p["sombra"], .3))] + [rect(440, G - 740 + k * 96, 300, 10, p["sombra"], op=.2) for k in range(3)]
    m += [rect(890, G - 620, 14, 600, o), rect(1960, G - 620, 14, 600, o), linea(f"M897 {G - 600} Q1430 {G - 530} 1967 {G - 600}", p["claro"], 5)]
    for k, (x, w, h, c) in enumerate(((1010, 170, 230, "claro"), (1240, 130, 170, "acento"), (1720, 180, 210, "tela"))):
        yy = G - 580 + 46 * (1 - ((x + w / 2 - 1430) / 540) ** 2)
        m += grupo(rect(x, yy, w, h, p[c], 4) + rect(x + w * .3, yy + 8, 5, h - 16, p["sombra"], op=.12) + rect(x + w * .7, yy + 8, 5, h - 16, p["sombra"], op=.12), s.vivo("mece", f"ropa{k}", x=x + w / 2, y=yy, grados=2.6, dura=1.9 + k * .3))
    s.anclas |= {"ciudad": (1450, 1060), "ropa": (1430, G - 480), "tanque": (590, G - 640), "puerta": (2350, G - 360), "centro": (1430, G - 300)}
    s.puestos |= {"borde": (1470, G + 4, 1, "espaldas"), "borde2": (1680, G + 6, 1, "espaldas"), "centro": (1350, G + 50, 1, "pie"), "lado": (1640, G + 50, -1, "pie"), "puerta": (2220, G + 20, -1, "pie"), "lejos": (820, G + 40, 1, "pie")}
    c = _primer_plano(s)
    c += rect(-420, 1700, 720, H, mezcla(p["pared2"], p["sombra"], .6), 10)


def coche(s):
    p = s.p
    f = s.plano("lejos", .15)
    _cielo(s, f)
    _astro(s, f, 1700, 560, 70)
    b = s.plano("fondo", .45)
    pts = [(x, 1120 + s.azar.uniform(-90, 60)) for x in range(0, 2800, 200)]
    tramo = forma(f"M0 {n(pts[0][1])}L" + " ".join(f"{x} {n(y)}" for x, y in pts) + f"L2800 {n(pts[0][1])}V1700H0Z", p["lejos2"])
    for x in range(160, 2800, 460):
        tramo += rect(x, 840, 14, 640, mezcla(p["oscuro"], p["sombra"], .3)) + linea(f"M{x + 7} 850 q0 -40 60 -40", mezcla(p["oscuro"], p["sombra"], .3), 12) + circ(x + 76, 820, 150, s.u("luz"), 1 if s.de_noche else 0)
    b += grupo("".join(grupo(tramo, mover=f"translate({k * 2800} 0)") for k in range(-1, 3)), s.vivo("corre", "paisaje", dx=2800, dura=8.5))
    m = s.plano("medio", 1)
    m += [rect(-400, G - 60, W + 800, H, s.u("suelo")), rect(-400, G - 70, W + 800, 16, p["claro"], op=.4)]
    raya = "".join(rect(x, G + 190, 230, 22, p["claro"], 5, .6) for x in range(-2800, 5600, 467))
    m += grupo(raya, s.vivo("corre", "raya", dx=2335, dura=2.6))
    # El coche de perfil, abierto por las ventanas: detrás, los asientos; delante, la carrocería.
    m += [rect(1010, G - 330, 130, 240, p["mueble"], 26), rect(1450, G - 330, 130, 240, p["mueble"], 26), rect(1000, G - 372, 84, 90, p["mueble"], 26), rect(1440, G - 372, 84, 90, p["mueble"], 26)]
    d = s.plano("delante", 1)
    c = p["acento2"]
    o = mezcla(c, p["sombra"], .3)
    d += [elip(1420, G + 146, 800, 26, p["sombra"], .4), rect(720, G + 20, 1420, 86, mezcla(p["sombra"], p["oscuro"], .25), 20)]
    d += [f'<path fill="{c}" fill-rule="evenodd" d="M640 {G + 40} C620 {G - 60} 640 {G - 170} 720 {G - 190} L900 {G - 214} L1040 {G - 460} C1070 {G - 502} 1100 {G - 520} 1160 {G - 520} H1640 C1700 {G - 520} 1732 {G - 498} 1762 {G - 456} L1910 {G - 216} C2090 {G - 200} 2190 {G - 160} 2210 {G - 60} L2216 {G + 40}Z '
          f'M984 {G - 214} L1088 {G - 418} C1104 {G - 446} 1130 {G - 462} 1170 {G - 462} H1360 V{G - 214}Z M1410 {G - 462} H1630 C1668 {G - 462} 1690 {G - 448} 1708 {G - 420} L1826 {G - 214} H1410Z"/>',
          rect(660, G - 110, 1540, 10, o, 5), rect(1378, G - 200, 8, 230, o), rect(1286, G - 176, 64, 14, p["metal"], 7), rect(1690, G - 176, 64, 14, p["metal"], 7), rect(2150, G - 130, 60, 46, p["luz"], 12), rect(640, G - 140, 40, 56, p["acento"], 10),
          poli([(2206, G - 120), (2210, G - 90), (3100, G + 160), (3100, G - 240)], p["luz"], .2 if s.de_noche else 0)]
    rueda = lambda x, k: circ(x, G + 40, 108, p["sombra"]) + grupo(grupo(circ(0, 0, 62, p["metal"]) + "".join(linea(f"M0 0 L{n(50 * a)} {n(50 * q)}", o, 13) for a, q in ((1, 0), (-.5, .87), (-.5, -.87))), s.vivo("gira", f"rueda{k}", x=0, y=0, vuelta=.7)), mover=f"translate({x} {G + 40})")  # noqa: E731
    d += [rueda(930, 0), rueda(1920, 1)]
    s.anclas |= {"volante": (1560, G - 330), "camino": (2300, G - 160), "asiento": (1200, G - 320), "centro": (1430, G - 230), "cielo": (1600, 640)}
    s.puestos |= {"volante": (1500, G + 62, 1, "sentado"), "asiento": (1066, G + 62, 1, "sentado")}
    s.mesa = None


SITIOS = {"salon": salon, "recibidor": recibidor, "calle": calle, "comedor": comedor, "camino": camino, "cocina": cocina, "dormitorio": dormitorio, "oficina": oficina, "deposito": deposito,
          "estacion": estacion, "tren": tren, "cafe": cafe, "hospital": hospital, "escalera": escalera, "playa": playa, "azotea": azotea, "coche": coche}
EN_MARCHA = ("tren", "coche")  # donde el que se mueve es el mundo


SIN_LAMPARA = ("playa", "camino", "azotea", "coche")
# Los relojes: los que un lugar ya tiene, con sus agujas, y dónde se cuelga uno en la pared de los demás.
RELOJ_PROPIO = {"deposito": (2420, 470, 70), "estacion": (1700, 670, 74)}
PARED_LIBRE = {"salon": (1400, 700), "recibidor": (1400, 700), "comedor": (1400, 760), "cocina": (1500, 600), "dormitorio": (1100, 700), "oficina": (2050, 640), "cafe": (1500, 640),
               "hospital": (1400, 680), "escalera": (1010, 660)}


def reloj_de(nombre: str) -> tuple[float, float, float] | None:
    """Dónde está el reloj de un lugar, visto en el plano de su gente, y su radio; None donde no hay pared."""
    if nombre in RELOJ_PROPIO:
        x, y, r = RELOJ_PROPIO[nombre]
        prof = PARED if nombre == "deposito" else 1
        return CX + (x - CX) / prof, (G - 330) + (y - G + 330) / prof, r
    return (*PARED_LIBRE[nombre], 104) if nombre in PARED_LIBRE else None


def reloj(id: str, x: float, y: float, r: float, p: dict) -> str:
    """Un reloj colgado, con su sombra en la pared y sus agujas a las doce."""
    d = circ(x + 12, y + 16, r, p["sombra"], .3) + circ(x, y, r, p["acento"]) + circ(x, y, r * .86, p["papel"])
    d += "".join(grupo(rect(x - 3, y - r * .78, 6, r * (.15 if j % 3 == 0 else .08), p["sombra"], 2), mover=f"rotate({j * 30} {n(x)} {n(y)})") for j in range(12))
    return d + grupo(linea(f"M{n(x)} {n(y)} V{n(y - r * .46)}", p["sombra"], 10), f"{id}-hora") + grupo(linea(f"M{n(x)} {n(y)} V{n(y - r * .66)}", p["sombra"], 6), f"{id}-minuto") + circ(x, y, 9, p["acento2"])


# ------------------------------------------------------------------ lo que queda pegado a la cámara, en vertical

BORDES = {"salon": "respaldo", "recibidor": "planta", "calle": "planta", "comedor": "silla", "camino": "hierba", "cocina": "silla", "dormitorio": "respaldo", "oficina": "libros", "deposito": "maletas",
          "estacion": "banco", "tren": "respaldo", "cafe": "mesa", "hospital": "reja", "escalera": "barandal", "playa": "hierba", "azotea": "reja", "coche": "respaldo"}


def borde(nombre: str, tono: str, luz: str) -> str:
    """Lo que hay entre la cámara y la escena, a contraluz y sin foco: el borde de abajo del cuadro, en una caja de 1080 × 520 con sitio de sobra a los lados."""
    p, que = paleta.de(tono, luz), BORDES[nombre]
    c, filo = mezcla(mezcla(p["mueble"], p["oscuro"], .5), p["sombra"], .5), mezcla(p["mueble"], p["luz"], .42)
    x0, w = -420, 1920
    if que == "silla":
        d = "".join(rect(x, 96 + b, 400, 62, c, 28) + rect(x + 14, 100 + b, 372, 8, filo, 4, .55) + "".join(rect(x + 34 + k * 74, 140 + b, 30, 420, c, 8) for k in range(5)) for x, b in ((-330, 60), (90, 0), (700, 90), (1160, 40)))
    elif que == "mesa":
        d = rect(x0, 250, w, 420, c) + rect(x0, 246, w, 10, filo, 4, .6)
        for x in (-200, 170, 820, 1240):
            d += elip(x, 236, 118, 20, c) + elip(x, 228, 118, 16, filo, .35)
        d += "".join(f'<circle cx="{x + 150}" cy="172" r="40" fill="none" stroke="{c}" stroke-width="20"/>' + rect(x, 100, 150, 154, c, 26) + rect(x + 12, 104, 126, 8, filo, 4, .55) for x in (350, 990))
    elif que == "respaldo":
        d = "".join(rect(x, 110 + b, 560, 520, c, 90) + linea(f"M{x + 70} {116 + b} H{x + 490}", filo, 9, .5) for x, b in ((-400, 50), (150, 0), (760, 70), (1330, 30)))
    elif que == "banco":
        d = "".join(rect(x0, 130 + k * 92, w, 60, c, 16) + rect(x0, 132 + k * 92, w, 7, filo, 3, .5) for k in range(3)) + "".join(rect(x, 90, 44, 480, c, 12) for x in (-120, 470, 1080))
    elif que == "barandal":
        d = "".join(rect(x, 200 - x * .12, 34, 520, c, 10) for x in range(-400, 1500, 128)) + poli([(x0, 190), (x0 + w, -40), (x0 + w, 44), (x0, 274)], c) + linea(f"M{x0} 196 L{x0 + w} -34", filo, 9, .55)
    elif que == "reja":
        d = "".join(rect(x, 150, 24, 460, c, 8) for x in range(-400, 1500, 112)) + rect(x0, 120, w, 54, c, 20) + rect(x0, 122, w, 8, filo, 4, .55)
    elif que == "libros":
        d = rect(x0, 300, w, 260, c) + rect(x0, 296, w, 9, filo, 4, .55)
        for x, alto in ((-260, 3), (120, 4), (760, 2), (1140, 4)):
            d += "".join(rect(x + (k % 2) * 22, 300 - (k + 1) * 44, 300 - (k % 3) * 24, 42, c, 7) + rect(x + (k % 2) * 22 + 8, 302 - (k + 1) * 44, 250, 5, filo, 2, .4) for k in range(alto))
    elif que == "maletas":
        d = ""
        for x, an, b in ((-390, 420, 90), (70, 360, 20), (470, 460, 130), (970, 380, 50), (1370, 300, 100)):
            d += f'<rect x="{x + an / 2 - 70}" y="{80 + b}" width="140" height="80" rx="24" fill="none" stroke="{c}" stroke-width="24"/>' + rect(x, 130 + b, an, 480, c, 36) + rect(x + 30, 134 + b, an - 60, 8, filo, 4, .55)
    elif que == "planta":
        # Macetas con hojas anchas, cada una con su nervio: desenfocadas se siguen leyendo como una planta.
        d = ""
        for x, b in ((-250, 40), (210, 90), (850, 10), (1310, 70)):
            for k in range(7):
                a, largo = math.radians(-66 + k * 22), 250 - 26 * abs(k - 3) + 22 * math.sin(k * 2.1 + x)
                px, py = x + largo * math.sin(a), 330 + b - largo * math.cos(a)
                qx, qy = 46 * math.cos(a), 46 * math.sin(a)
                mx, my = (x + px) / 2, (330 + b + py) / 2
                d += forma(f"M{x} {330 + b} Q{n(mx - qx)} {n(my - qy)} {n(px)} {n(py)} Q{n(mx + qx)} {n(my + qy)} {x} {330 + b}Z", c) + linea(f"M{x} {330 + b} L{n(px)} {n(py)}", filo, 5, .3)
            d += poli([(x - 130, 322 + b), (x + 130, 322 + b), (x + 104, 700), (x - 104, 700)], c) + rect(x - 142, 312 + b, 284, 52, c, 10) + rect(x - 134, 314 + b, 268, 8, filo, 4, .55)
    else:  # hierba
        d = rect(x0, 420, w, 300, c)
        for k in range(46):
            x, a, t = x0 + k * w / 46, 190 * (.6 + .4 * abs(math.sin(k * 2.3))), 46 * math.sin(k * 1.7)
            d += forma(f"M{n(x - 13)} 430 Q{n(x - 13 + t * .4)} {n(430 - a * .6)} {n(x + t)} {n(430 - a)} Q{n(x + 13 + t * .4)} {n(430 - a * .5)} {n(x + 13)} 430Z", c if k % 4 else mezcla(c, filo, .16))
    return d


def antes_de(nombre: str, tono: str, luz: str, w: int, h: int) -> str:
    """Mirar desde detrás de algo: lo que enmarca el cuadro, a contraluz y sin foco. En el depósito, una estantería; en los demás, el marco de una puerta."""
    p = paleta.de(tono, luz)
    c, filo, v = mezcla(mezcla(p["mueble"], p["oscuro"], .5), p["sombra"], .55), mezcla(p["mueble"], p["luz"], .42), h > w
    a = w * (.13 if v else .12)
    d = rect(-80, -80, a + 80, h + 160, c) + rect(a - 9, -80, 9, h + 160, filo, op=.5) + rect(w - a * .7, -80, a + 80, h + 160, c)
    if nombre != "deposito":
        return d + rect(-80, -80, w + 160, 80 + h * .07, c)
    d += rect(-80, h * .1, w + 160, h * .032, c) + rect(-80, h * .1 + h * .032 - 7, w + 160, 7, filo, op=.35)
    piso = h * (.87 if v else .9)
    d += rect(-80, piso, w + 160, h, c) + rect(-80, piso, w + 160, 8, filo, op=.5)
    for x, an, al in ((a * .6, w * .2, h * .1), (w * .78, w * .26, h * (.2 if v else .3))):
        d += f'<rect x="{x + an / 2 - 50:.0f}" y="{piso - al - 44:.0f}" width="100" height="70" rx="20" fill="none" stroke="{c}" stroke-width="20"/>' + rect(x, piso - al, an, al + 10, c, 26) + rect(x + 26, piso - al + 4, an - 52, 7, filo, 3, .5)
    d += rect(w * .3, h * .1 - h * .07, w * .2, h * .075, c, 20) + rect(w * .62, h * .1 - h * .09, w * .13, h * .095, c, 8)
    return d


@lru_cache(maxsize=None)
def _de(nombre: str, id: str, tono: str, luz: str, semilla: int, vuelta: bool = False, vista: str = ""):
    p = paleta.de(tono, luz)
    p["_lumbre"] = .5 if nombre in SIN_LAMPARA else 1  # cuánto calienta a su gente lo que alumbra allí
    s = _Set(id, p, semilla)
    s.mesa, s.nombre, s.vuelta, s.vista = None, nombre, vuelta, vista
    SITIOS[nombre](s)
    for a in s.planos:
        if a.nombre == "pared":
            _cerrar_pared(s, a)
    s.planos = [(a.nombre, a.prof, "".join(a.d)) for a in s.planos]
    return s


def sitio(nombre: str, id: str, tono: str, luz: str, semilla: int = 0, vuelta: bool = False, vista: str = ""):
    """Un lugar dibujado. `vuelta`: se verá del otro lado, en espejo, y lo que se lee va al derecho. `id` hace únicos sus degradados y lo que se mueve; `semilla`, lo que no cuenta nada; `vista`, lo que hay tras su ventana."""
    return _de(nombre, id, tono, luz, semilla, vuelta, vista)


@lru_cache(maxsize=None)
def mesa_de(nombre: str) -> float | None:
    """La x del medio de su mesa, si tiene."""
    m = _de(nombre, "x", "hogar", "dia", 0).mesa
    return m[0] if m else None


def puntos(nombre: str) -> tuple[dict, dict, bool]:
    """Las anclas, los puestos y si tiene una mesa donde dejar algo: lo que `--revisa` necesita saber de un lugar."""
    s = _de(nombre, "x", "hogar", "dia", 0)
    return s.anclas, s.puestos, bool(s.mesa)
