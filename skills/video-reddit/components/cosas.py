"""cosas.py — los objetos de una Historia narrada: grandes, para verlos de cerca, y pequeños, para llevarlos en la mano.

`cosa(nombre, id, p)` da el dibujo de uno en un cuadrado de 700×700, apoyado en `BASE`, y lo que se mueve en él, con las
mismas claves que los lugares (`vivos`). `en_mano(nombre, p)` es lo que un personaje lleva, con el asa en (0, 0).
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
from paleta import mezcla  # noqa: E402
from trazos import circ, elip, forma, grupo, linea, n, poli, rect  # noqa: E402

BASE = 610  # donde se apoya un objeto en su cuadrado


def _carta(i, p):
    sobre = rect(90, 270, 520, 340, p["claro"], 12) + poli([(90, 280), (350, 470), (610, 280), (610, 610), (90, 610)], p["papel"]) + linea("M98 604 L290 440 M602 604 L410 440", p["medio"], 5)
    hoja = rect(140, 110, 420, 330, p["papel"], 6) + "".join(rect(180, 160 + k * 38, 330 - 80 * (k % 3), 9, p["medio"], 4) for k in range(6))
    return (forma("M90 282 L350 90 L610 282Z", mezcla(p["claro"], p["sombra"], .16)) + grupo(hoja, f"{i}-hoja") + sobre + circ(350, 476, 40, p["acento"]) + circ(350, 476, 26, p["sombra"], .16),
            [("asoma", f"{i}-hoja", {"dy": 120})])


def _llave(i, p):
    c, o = p["acento"], mezcla(p["acento"], p["sombra"], .3)
    d = f'<circle cx="190" cy="0" r="92" fill="none" stroke="{c}" stroke-width="50"/>' + rect(270, -24, 330, 48, c, 10) + rect(500, 18, 36, 68, c, 5) + rect(558, 18, 36, 50, c, 5) + rect(270, 8, 330, 14, o, 5) \
        + linea("M118 -58 A92 92 0 0 1 236 -80", "#fff", 10, .45)
    return grupo(grupo(d, f"{i}-llave"), mover="translate(20 540) rotate(-14)"), [("brilla", f"{i}-llave", {})]


def _anillo(i, p):
    c = p["acento"]
    aro = f'<ellipse cx="350" cy="440" rx="150" ry="150" fill="none" stroke="{c}" stroke-width="38"/>' + linea("M236 356 A150 150 0 0 0 214 480", "#fff", 11, .5)
    piedra = poli([(272, 180), (428, 180), (476, 232), (350, 336), (224, 232)], p["claro"]) + poli([(272, 180), (314, 232), (224, 232)], "#fff", .8) + poli([(314, 232), (386, 232), (350, 336)], p["medio"], .5) \
        + poli([(428, 180), (386, 232), (476, 232)], p["medio"], .32)
    rayos = grupo("".join(linea(f"M{x} {y}l{a} {b}", p["luz"], 9) for x, y, a, b in ((350, 146, 0, -54), (496, 160, 38, -40), (204, 160, -38, -40))), f"{i}-rayos")
    return aro + piedra + rayos, [("parpadea", f"{i}-rayos", {})]


def _maleta(i, p):
    c, o = p["acento"], mezcla(p["acento"], p["sombra"], .32)
    d = linea("M266 206 V140 Q266 112 294 112 H406 Q434 112 434 140 V206", mezcla(p["mueble"], p["sombra"], .3), 26) + rect(80, 200, 540, 400, c, 36) + rect(80, 356, 540, 20, p["sombra"], op=.2)
    d += "".join(rect(x, 200, 46, 400, o) + rect(x - 6, 340, 58, 54, p["metal"], 8) for x in (166, 488)) + rect(104, 222, 492, 12, "#fff", 6, .28) + "".join(rect(x, 592, 60, 18, p["sombra"], 6) for x in (130, 510))
    etiqueta = linea("M350 170 L388 250", p["papel"], 6) + grupo(rect(330, 250, 130, 190, p["papel"], 8) + circ(395, 272, 9, p["mueble"]) + "".join(rect(350, 306 + k * 32, 90 - 24 * k, 9, p["medio"], 4) for k in range(3)), f"{i}-etiqueta")
    return d + etiqueta, [("mece", f"{i}-etiqueta", {"x": 395, "y": 250, "grados": 5, "dura": 1.7})]


def _telefono(i, p):
    o = mezcla(p["oscuro"], p["sombra"], .5)
    d = rect(200, 30, 300, 580, o, 46) + rect(216, 48, 268, 544, mezcla(p["acento2"], p["sombra"], .45), 32) + rect(308, 62, 84, 18, p["sombra"], 9)
    aviso = rect(236, 190, 228, 108, p["papel"], 22) + circ(280, 244, 24, p["acento"]) + rect(318, 222, 124, 13, p["medio"], 6) + rect(318, 250, 84, 13, p["medio"], 6)
    d += grupo(aviso, f"{i}-aviso") + rect(236, 316, 228, 90, p["papel"], 22, .3) + rect(300, 566, 100, 9, p["claro"], 4)
    ondas = "".join(linea(f"M{350 + k * s} {90 + (k - 180) * .8} q{s * 34} 60 0 {150 - (k - 180) * .2:.0f}", p["luz"], 9, .8) for s in (-1, 1) for k in (190, 226))
    return grupo(d, f"{i}-tiembla") + grupo(ondas, f"{i}-ondas"), [("tiembla", f"{i}-tiembla", {"x": 350, "y": 320}), ("parpadea", f"{i}-ondas", {})]


def _caja(i, p):
    m, o = p["madera"], mezcla(p["madera"], p["sombra"], .35)
    d = poli([(140, 270), (350, 200), (560, 270), (350, 350)], p["sombra"], .85) + poli([(140, 270), (350, 350), (350, 610), (140, 520)], m) + poli([(560, 270), (350, 350), (350, 610), (560, 520)], o)
    tapas = grupo(poli([(140, 270), (350, 350), (280, 440), (62, 340)], mezcla(m, p["luz"], .3)), f"{i}-tapa1") + grupo(poli([(560, 270), (350, 350), (420, 440), (638, 340)], mezcla(m, p["luz"], .16)), f"{i}-tapa2")
    d += tapas + poli([(140, 270), (350, 200), (310, 120), (104, 184)], mezcla(m, p["sombra"], .15)) + poli([(560, 270), (350, 200), (390, 120), (596, 184)], mezcla(m, p["sombra"], .22))
    return d + forma("M250 268 Q350 60 450 268 Q350 320 250 268Z", p["luz"], .26), []


def _foto(i, p):
    d = rect(116, 90, 468, 520, p["papel"], 8) + rect(150, 124, 400, 380, p["cielo2"]) + circ(440, 208, 42, p["astro"]) + forma("M150 420 Q250 340 350 396 T550 372 V504 H150Z", p["lejos2"])
    d += "".join(circ(x, y, 32, c2) + forma(f"M{x - 56} 504 Q{x - 58} {y + 46} {x} {y + 40} T{x + 56} 504Z", c) for x, y, c, c2 in ((296, 322, p["acento"], p["mueble"]), (400, 346, p["acento2"], p["oscuro"])))
    return grupo(grupo(d + poli([(150, 124), (320, 124), (190, 504), (150, 504)], "#fff", .14), f"{i}-papel"), mover="rotate(-4 350 350)"), [("mece", f"{i}-papel", {"x": 350, "y": 610, "grados": 1.6, "dura": 2.2})]


def _reloj(i, p):
    d = circ(210, 176, 62, p["acento"]) + circ(490, 176, 62, p["acento"]) + linea("M232 556 L190 606 M468 556 L510 606", mezcla(p["acento"], p["sombra"], .35), 30) + circ(350, 380, 226, p["acento"]) + circ(350, 380, 186, p["papel"])
    d += "".join(grupo(rect(345, 210, 10, 30 if k % 3 == 0 else 16, p["oscuro"], 4), mover=f"rotate({k * 30} 350 380)") for k in range(12))
    d += grupo(linea("M350 380 V280", p["sombra"], 17), f"{i}-hora") + grupo(linea("M350 380 V236", p["sombra"], 11), f"{i}-minuto") + grupo(linea("M350 410 V226", p["acento2"], 5), f"{i}-seg") + circ(350, 380, 14, p["sombra"])
    return grupo(d, f"{i}-tiembla"), [("gira", f"{i}-seg", {"x": 350, "y": 380, "vuelta": 60}), ("tictac", f"{i}-tiembla", {"x": 350, "y": 610})]


def _taza(i, p):
    c = p["acento"]
    vapor = grupo("".join(linea(f"M{290 + k * 60} 220 c-24 -40 24 -60 0 -104 c-20 -36 18 -52 4 -80", p["claro"], 14, .55) for k in range(3)), f"{i}-humo")
    d = elip(350, 596, 250, 24, mezcla(p["claro"], p["sombra"], .12)) + elip(350, 588, 250, 22, p["claro"]) + f'<path d="M500 330 q110 -10 96 80 q-14 84 -130 78" fill="none" stroke="{c}" stroke-width="34"/>'
    d += forma("M180 270 H520 C520 420 500 540 430 582 H270 C200 540 180 420 180 270Z", c) + elip(350, 270, 170, 34, mezcla(c, p["sombra"], .3)) + elip(350, 276, 146, 24, mezcla(p["mueble"], p["sombra"], .3)) + linea("M214 320 C218 420 232 490 262 540", "#fff", 14, .3)
    return vapor + d, [("humo", f"{i}-humo", {})]


def _plato(i, p):
    vapor = grupo("".join(linea(f"M{270 + k * 80} 340 c-24 -40 24 -60 0 -104 c-20 -36 18 -52 4 -80", p["claro"], 13, .55) for k in range(3)), f"{i}-humo")
    d = elip(350, 566, 310, 60, mezcla(p["claro"], p["sombra"], .22)) + elip(350, 548, 310, 60, p["papel"]) + elip(350, 546, 222, 38, mezcla(p["papel"], p["sombra"], .1))
    d += forma("M190 540 C190 440 300 400 366 420 C450 400 520 470 512 540 C440 572 260 572 190 540Z", mezcla(p["luz"], p["papel"], .4)) + "".join(circ(x, y, 15, p["acento"]) for x, y in ((268, 480), (330, 452), (402, 470), (452, 508), (300, 520)))
    d += forma("M352 440 c40 -56 96 -56 122 -40 c-20 44 -66 64 -122 40Z", p["planta"]) + "".join(rect(x, 330, 10, 250, p["metal"], 5) for x in (-6,)) + "".join(rect(-24 + k * 16, 310, 8, 80, p["metal"], 4) for k in range(4)) + rect(-24, 380, 56, 24, p["metal"], 12)
    return vapor + d + rect(694, 310, 16, 270, p["metal"], 8), [("humo", f"{i}-humo", {})]


def _cuaderno(i, p):
    d = forma("M40 520 C140 470 270 480 350 530 C430 480 560 470 660 520 L640 230 C550 190 430 200 350 250 C270 200 150 190 60 230Z", p["papel"]) + forma("M350 250 C430 200 550 190 640 230 L660 520 C560 470 430 480 350 530Z", p["sombra"], .08)
    d += forma("M40 520 C140 470 270 480 350 530 C430 480 560 470 660 520 L662 560 C560 512 430 520 350 572 C270 520 140 512 38 560Z", p["acento"])
    lineas = "".join(linea(f"M{92 + k * 2} {286 + k * 44} C160 {262 + k * 44} 250 {268 + k * 44} 316 {296 + k * 44}", p["medio"], 6) for k in range(4))
    escrita = "".join(linea(f"M{390} {296 + k * 44} C450 {268 + k * 44} 540 {262 + k * 44} {612 - 60 * (k == 3)} {286 + k * 44}", p["acento2"], 6) for k in range(4))
    return d + lineas + grupo(escrita, f"{i}-tinta"), [("escribe", f"{i}-tinta", {})]


def _dinero(i, p):
    v = mezcla(p["planta"], p["claro"], .25)
    d = ""
    for k in range(5):
        y = 540 - k * 34
        d += grupo(rect(90, y - 60, 520, 118, mezcla(v, p["sombra"], .1 * (k % 2)), 10) + rect(112, y - 40, 476, 78, "none", 6, None, f' stroke="{p["papel"]}" stroke-width="5" stroke-opacity=".7"') + circ(350, y, 34, p["papel"], .8), mover=f"rotate({(-3, 2, -1, 3, -2)[k]} 350 {y})")
    return d + rect(300, 320, 100, 290, p["acento"], 4, .9), []


def _flor(i, p):
    tallo = p["planta"]
    ramas = "".join(linea(f"M350 410 Q{350 + dx * .4:.0f} {300} {350 + dx} {y}", tallo, 13) + circ(350 + dx, y, 50, c) + "".join(circ(350 + dx + 40 * a, y + 40 * b, 30, c) for a, b in ((1, 0), (-1, 0), (.5, .87), (-.5, .87), (.5, -.87), (-.5, -.87))) + circ(350 + dx, y, 22, p["luz"])
                    for dx, y, c in ((-130, 190, p["acento"]), (10, 110, p["claro"]), (140, 210, p["acento"])))
    return grupo(ramas + forma("M340 380 c-90 -20 -120 -80 -112 -120 c60 10 110 60 112 120Z", tallo), f"{i}-ramo") + forma("M262 380 H438 C424 450 470 500 462 560 C458 600 430 610 400 610 H300 C270 610 242 600 238 560 C230 500 276 450 262 380Z", p["acento2"]) + linea("M284 410 C290 470 262 510 268 560", "#fff", 12, .3), \
        [("mece", f"{i}-ramo", {"x": 350, "y": 400, "grados": 2.4, "dura": 2.1})]


def _radio(i, p):
    c, o = p["acento2"], mezcla(p["acento2"], p["sombra"], .45)
    d = linea("M520 230 L600 60", p["metal"], 10) + circ(600, 60, 12, p["metal"]) + rect(70, 220, 560, 380, c, 50) + rect(70, 220, 560, 70, mezcla(c, p["luz"], .2), 40) + circ(230, 430, 124, o)
    d += "".join(f'<circle cx="230" cy="430" r="{r}" fill="none" stroke="{c}" stroke-width="8"/>' for r in (100, 74, 48, 22)) + rect(400, 330, 190, 84, p["luz"], 10) + grupo(rect(440, 336, 7, 72, p["acento"], 3), f"{i}-aguja") + circ(440, 500, 34, p["claro"]) + circ(548, 500, 34, p["claro"])
    ondas = grupo("".join(linea(f"M{20 - k * 34} {380 - k * 26} q-34 {50 + k * 26} 0 {100 + k * 52}", p["luz"], 10, .7) for k in range(2)), f"{i}-ondas")
    return d + ondas, [("vaiven", f"{i}-aguja", {"dx": 110, "dura": 2.6}), ("parpadea", f"{i}-ondas", {})]


def _casete(i, p):
    c, o = p["acento2"], mezcla(p["acento2"], p["sombra"], .5)
    carrete = lambda x, k: circ(x, 390, 56, p["papel"]) + grupo("".join(rect(x - 6, 340, 12, 26, o, extra=f' transform="rotate({a} {x} 390)"') for a in range(0, 360, 60)), f"{i}-c{k}")  # noqa: E731
    d = rect(50, 190, 600, 410, c, 28) + rect(94, 226, 512, 250, p["papel"], 14) + rect(94, 226, 512, 46, p["acento"], 14) + linea("M130 306 H570", p["medio"], 5) + rect(170, 326, 360, 128, o, 64) + carrete(240, 0) + carrete(460, 1)
    d += poli([(170, 600), (200, 510), (500, 510), (530, 600)], mezcla(c, p["sombra"], .25)) + "".join(circ(x, 566, 13, o) for x in (230, 300, 400, 470))
    return d, [("gira", f"{i}-c0", {"x": 240, "y": 390, "vuelta": 3.4}), ("gira", f"{i}-c1", {"x": 460, "y": 390, "vuelta": 3.4})]


def _boleto(i, p):
    d = forma("M40 260 H660 V340 A44 44 0 0 0 660 428 V520 H40 V428 A44 44 0 0 0 40 340Z", p["papel"]) + rect(40, 260, 620, 56, p["acento"]) + linea("M470 330 V510", p["medio"], 6, None, ' stroke-dasharray="4 18"')
    d += rect(80, 350, 250, 26, p["oscuro"], 6) + rect(80, 396, 340, 14, p["medio"], 6) + rect(80, 430, 280, 14, p["medio"], 6) + rect(80, 468, 120, 20, p["acento2"], 6) + "".join(rect(506 + k * 14, 350, 5 + 4 * (k % 3), 140, p["oscuro"]) for k in range(9))
    return grupo(grupo(d, f"{i}-papel"), mover="rotate(-7 350 390) translate(0 60)"), [("mece", f"{i}-papel", {"x": 350, "y": 520, "grados": 1.6, "dura": 1.9})]


def _camara(i, p):
    o = mezcla(p["oscuro"], p["sombra"], .3)
    d = rect(240, 170, 200, 90, o, 16) + rect(60, 230, 580, 370, o, 40) + rect(60, 310, 580, 160, p["acento"]) + circ(350, 410, 160, p["metal"]) + circ(350, 410, 132, p["sombra"]) + circ(350, 410, 86, mezcla(p["acento2"], p["sombra"], .3)) + circ(312, 368, 26, "#fff", .5)
    d += rect(500, 250, 96, 46, p["luz"], 8) + circ(130, 220, 26, p["acento2"])
    return d + grupo(circ(548, 272, 170, p["luz"], .8), f"{i}-flash"), [("destello", f"{i}-flash", {})]


def _fijo(i, p):
    c, o = p["acento"], mezcla(p["acento"], p["sombra"], .35)
    base = forma("M150 600 C140 480 200 360 260 340 H440 C500 360 560 480 550 600Z", c) + circ(350, 470, 104, p["papel"]) + "".join(grupo(circ(350, 398, 16, o), mover=f"rotate({a} 350 470)") for a in range(0, 300, 33)) + circ(350, 470, 34, c)
    auricular = forma("M110 330 C90 230 160 200 350 200 S610 230 590 330 C580 372 470 372 468 320 C466 280 420 276 350 276 S234 280 232 320 C230 372 120 372 110 330Z", o) + linea("M150 260 C190 224 280 222 350 222", "#fff", 11, .3)
    ondas = grupo("".join(linea(f"M{x} {170 + abs(x - 350) * .16:.0f} l{(x - 350) * .16:.0f} -56", p["luz"], 11) for x in (190, 270, 350, 430, 510)), f"{i}-ondas")
    return base + grupo(auricular, f"{i}-tiembla") + ondas, [("tiembla", f"{i}-tiembla", {"x": 350, "y": 280}), ("parpadea", f"{i}-ondas", {})]


def _vela(i, p):
    llama = grupo(forma("M350 90 C410 180 420 220 392 256 C376 276 324 276 308 256 C280 220 290 180 350 90Z", p["acento"]) + forma("M350 160 C380 206 382 232 370 250 C360 262 340 262 330 250 C318 232 320 206 350 160Z", p["luz"]), f"{i}-llama")
    d = circ(350, 200, 240, p["luz"], .16) + rect(280, 290, 140, 300, p["papel"], 14) + forma("M280 300 C300 330 296 380 312 390 C326 398 326 340 344 336 H420 V296 H280Z", p["claro"]) + linea("M350 292 V262", p["sombra"], 8) + elip(350, 592, 190, 26, p["metal"]) + rect(280, 300, 30, 280, "#fff", 10, .2)
    return d + llama, [("llama", f"{i}-llama", {"x": 350, "y": 262})]


def _zapatos(i, p):
    z = lambda x, y, c: grupo(forma("M0 0 C0 -60 6 -120 14 -150 H120 C122 -110 150 -84 214 -66 C270 -52 292 -30 290 0Z", c) + rect(0, -8, 292, 26, mezcla(c, p["sombra"], .5), 8) + linea("M128 -112 l34 -22 M150 -90 l34 -22", p["papel"], 8), mover=f"translate({x} {y})")  # noqa: E731
    return z(120, 530, mezcla(p["acento"], p["sombra"], .22)) + z(210, 592, p["acento"]), []


COSAS = {"carta": _carta, "llave": _llave, "anillo": _anillo, "maleta": _maleta, "telefono": _telefono, "caja": _caja, "foto": _foto, "reloj": _reloj, "taza": _taza, "plato": _plato,
         "cuaderno": _cuaderno, "dinero": _dinero, "flor": _flor, "radio": _radio, "casete": _casete, "boleto": _boleto, "camara": _camara, "telefono_fijo": _fijo, "vela": _vela, "zapatos": _zapatos}
# Lo que se ve en unas manos: lo demás va sobre la mesa.
DE_MANO = ("carta", "llave", "anillo", "telefono", "caja", "foto", "taza", "plato", "cuaderno", "dinero", "casete", "boleto", "camara", "zapatos")
LLEVA = ("maleta", "bolso", "telefono", "taza", "plato", "ramo", "caja", "papel", "paraguas", "llaves")


def cosa(nombre: str, id: str, p: dict) -> tuple[str, list]:
    return COSAS[nombre](id, p)


def manos(c: dict, p: dict) -> tuple[str, str]:
    """Las dos manos que sostienen algo, en el mismo cuadrado: lo que va detrás del objeto y los pulgares de delante."""
    def lado(s):
        m = lambda x: n(350 + s * x)  # noqa: E731
        brazo = forma(f"M{m(300)} 700 L{m(470)} 1300 L{m(800)} 1300 L{m(430)} 640Z", c["ropa"]) + forma(f"M{m(300)} 700 L{m(470)} 1300 L{m(560)} 1300 L{m(350)} 676Z", c["ropa2"], .7) \
            + forma(f"M{m(280)} 690 L{m(428)} 610 L{m(456)} 668 L{m(308)} 754Z", c["camisa"])
        # Los dedos pasan por detrás de lo que sostienen; se ve el dorso y el arranque de cada uno.
        dedos = "".join(linea(f"M{m(300)} {452 + k * 44} L{m(150 + 8 * k)} {470 + k * 42}", c["piel2"], 42) for k in range(4))
        dorso = forma(f"M{m(226)} 440 C{m(262)} 408 {m(320)} 420 {m(346)} 470 C{m(376)} 530 {m(398)} 580 {m(414)} 628 L{m(300)} 694 C{m(256)} 668 {m(226)} 640 {m(214)} 596 C{m(204)} 540 {m(204)} 470 {m(226)} 440Z", c["piel"])
        dorso += "".join(linea(f"M{m(216 + 2 * k)} {486 + k * 42} q{n(s * 26)} -6 {n(s * 50)} 2", c["piel2"], 6) for k in range(3))
        pulgar = linea(f"M{m(330)} 520 C{m(316)} 452 {m(276)} 424 {m(206)} 418", c["piel"], 46) + linea(f"M{m(318)} 552 C{m(296)} 480 {m(262)} 452 {m(200)} 446", c["piel2"], 6) \
            + linea(f"M{m(208)} 410 L{m(190)} 410", mezcla(c["piel"], "#ffffff", .45), 18)
        return brazo + dedos + dorso, pulgar
    a, b = lado(-1), lado(1)
    return a[0] + b[0], a[1] + b[1]


def en_mano(nombre: str, p: dict) -> str:
    """Lo que alguien lleva, colgando de la mano: el asa en (0, 0)."""
    o = mezcla(p["acento"], p["sombra"], .35)
    if nombre == "maleta":
        return linea("M-34 30 V8 H34 V30", o, 9) + rect(-86, 28, 172, 122, p["acento"], 13) + rect(-52, 28, 15, 122, o) + rect(37, 28, 15, 122, o) + rect(-78, 36, 156, 5, "#fff", 2, .3) + rect(50, 60, 26, 38, p["papel"], 3)
    if nombre == "bolso":
        return linea("M-30 54 C-26 -8 26 -8 30 54", o, 9) + forma("M-58 50 H58 L70 138 H-70Z", p["acento2"])
    if nombre == "telefono":
        return grupo(rect(-13, -44, 26, 54, p["sombra"], 6) + rect(-10, -40, 20, 44, p["luz"], 3), mover="rotate(8)")
    if nombre == "taza":
        return rect(-20, -30, 42, 44, p["acento"], 7) + linea("M22 -18 q18 2 16 14 q-2 10 -16 10", p["acento"], 7)
    if nombre == "plato":
        return elip(26, 4, 74, 13, p["papel"]) + forma("M-20 0 C-14 -30 66 -30 72 0Z", p["acento"])
    if nombre == "ramo":
        return poli([(-10, 26), (14, 26), (40, -66), (-30, -66)], p["papel"]) + "".join(circ(x, y, 19, c) for x, y, c in ((-20, -80, p["acento"]), (12, -94, p["claro"]), (36, -74, p["acento"]), (4, -68, p["acento2"])))
    if nombre == "caja":
        return rect(-30, -86, 150, 104, p["madera"], 4) + rect(-30, -86, 150, 22, mezcla(p["madera"], p["luz"], .3), 4)
    if nombre == "papel":
        return grupo(rect(-6, -58, 62, 78, p["papel"], 3) + "".join(rect(4, -44 + k * 15, 42 - 10 * (k % 2), 5, p["medio"], 2) for k in range(4)), mover="rotate(-12)")
    if nombre == "paraguas":
        return linea("M0 -6 V150", o, 8) + poli([(-17, 20), (17, 20), (4, 140), (-4, 140)], p["acento2"])
    return circ(0, 14, 14, "none", None, f' stroke="{p["metal"]}" stroke-width="5"') + "".join(rect(x, 26, 7, 34, p["acento"], 2) for x in (-10, 4))
