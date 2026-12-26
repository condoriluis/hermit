"""maqueta.py — lo que se pone sobre la mesa: el lugar, la luz y las cosas, con cuerpo y sombra.

Todo análisis pasa en una mesa: los papeles se ven desde arriba (`Taller.cenital`) y lo que se cuenta o se paga, en maquetas de
cartón vistas de frente (`Taller.frente`), con su lugar detrás. El lugar es el de su diseño (`aspecto.DISENOS`): el archivo, el estudio
con su mesa de luz, el hemiciclo, la oficina o el corcho del barrio, cada uno con su material. Una sola luz, arriba a la izquierda: lo
que mira a ella aclara, lo de la derecha oscurece y la sombra cae hacia abajo a la derecha.

    t = Taller(uid, aspecto)            uno por dibujo: junta sus degradados y sus símbolos
    t.pon("comedor", x, y, lado, i)     una maqueta apoyada en (x, y); con `i`, su luz se puede apagar (`#i` es la encendida)
    t.svg(ancho, alto, dentro)          el dibujo entero, con sus `defs`

Los mismos datos dan siempre el mismo dibujo. Lo que sale aquí son dibujos: nada lleva texto, que va aparte y se edita.
"""
import random
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa el director
import aspecto  # noqa: E402

# Lo que se puede contar en una promesa o respaldar una cifra, uno a uno, y los lugares de quien decide, paga o recibe.
UNIDADES = ("edificio", "comedor", "escuela", "casa", "hospital", "pilar", "arbol", "farola", "cama", "persona", "obrero")
LUGARES = ("ayuntamiento", "ministerio", "casas", "estadio", "obra", "empresa", "escuela", "hospital", "puente", "terreno")


def mezcla(a: str, b: str, k: float) -> str:
    """El color que está a `k` del camino de `a` a `b`."""
    de = lambda c: [int(c[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * k):02x}" for x, y in zip(de(a), de(b)))


def poli(color: str, *puntos: tuple[float, float], mas: str = "") -> str:
    return f'<path fill="{color}" d="M{"L".join(f"{x:g} {y:g}" for x, y in puntos)}Z"{mas}/>'


def recta(color: str, grueso: float, d: str) -> str:
    return f'<path fill="none" stroke="{color}" stroke-width="{grueso:g}" stroke-linecap="round" d="{d}"/>'


class Tonos:
    """De qué color es cada cosa de una maqueta, encendida o a oscuras."""

    def __init__(self, a: dict, viva: bool):
        c = aspecto.COLORES[a["color"]]
        # A oscuras todo se va hacia la mesa: sigue ahí, sin luz.
        va = (lambda x, k=0.74: mezcla(x, mezcla(c["mesa"], "#0b0c10", 0.45), k)) if not viva else (lambda x, k=0: x)
        self.viva = viva
        self.muro, self.lado, self.canto = va("#efe3cb"), va("#ab9470"), va("#fff8e8", 0.66)
        self.dentro, self.dentro2 = va("#f3d9a4", 0.8), va("#d3ac72", 0.8)
        self.piso, self.techo, self.techo2 = va("#c99a62", 0.8), va(c["acento"] if aspecto.es_claro(c["reves"]) else "#b4553a", 0.72), va("#6d2f20", 0.7)
        self.madera, self.madera2 = va("#a86d3c", 0.72), va("#6b4222", 0.72)
        self.vidrio = "#ffdf8c" if viva else mezcla(c["mesa"], "#05060a", 0.6)
        self.metal, self.metal2 = va("#c9ced3"), va("#737c86")
        self.verde, self.verde2 = va("#7fae62"), va("#466e3a")
        self.blanco = va("#fffdf6", 0.68)


def bloque(x: float, y: float, w: float, h: float, dx: float, dy: float, cara: str, lado: str, tapa: str) -> str:
    """Una caja apoyada en y: su cara, su lado (a la derecha, en sombra) y su tapa."""
    return (poli(lado, (x + w, y), (x + w + dx, y - dy), (x + w + dx, y - dy - h), (x + w, y - h)) + poli(tapa, (x, y - h), (x + w, y - h), (x + w + dx, y - h - dy), (x + dx, y - h - dy))
            + poli(cara, (x, y), (x + w, y), (x + w, y - h), (x, y - h)))


def ventanas(x: float, y: float, w: float, h: float, cols: int, filas: int, color: str, marco: str, lleno: float = 0.6) -> str:
    """Una fachada de ventanas dentro de (x, y, w, h), con su alféizar."""
    cw, ch, d, m = w / cols, h / filas, "", ""
    for j in range(filas):
        for i in range(cols):
            a, b = x + cw * (i + (1 - lleno) / 2), y + ch * (j + (1 - lleno) / 2)
            d += f"M{a:.1f} {b:.1f}h{cw * lleno:.1f}v{ch * lleno:.1f}h{-cw * lleno:.1f}Z"
            m += f"M{a - 1:.1f} {b + ch * lleno + 1:.1f}h{cw * lleno + 2:.1f}"
    return f'<path fill="{color}" d="{d}"/>' + recta(marco, 1.6, m)


# ------------------------------------------------------------------------------------------- las maquetas, en 200 × 200
# Se apoyan en y = 180, con el centro en x = 100. Reciben sus tonos y devuelven su dibujo.


def _comedor(c: Tonos) -> str:
    """Una sala abierta por delante: sus ventanas, su lámpara y su mesa puesta; sin luz, con las sillas encima de la mesa."""
    s = poli(c.dentro, (70, 128), (192, 128), (192, 34), (70, 34)) + poli(c.dentro2, (8, 172), (70, 128), (70, 34), (8, 70))
    s += poli(c.canto, (70, 34), (192, 34), (192, 28), (68, 28), (4, 66), (8, 70)) + poli(c.piso, (8, 172), (130, 172), (192, 128), (70, 128))
    s += poli(c.lado, (8, 172), (130, 172), (130, 182), (8, 182)) + poli(mezcla(c.lado, "#000000", 0.35), (130, 172), (192, 128), (192, 138), (130, 182))
    s += ventanas(80, 42, 104, 48, 2, 1, "#bfe0e6" if c.viva else c.vidrio, c.canto, 0.72) + recta(c.canto, 2, "M106 49v34M158 49v34")
    s += poli(c.madera2, (22, 146), (46, 129), (46, 84), (22, 100))
    # La mesa, sus patas y sus bancos.
    s += recta(c.madera2, 4, "M52 160V138M118 160V138M146 142V122") + poli(c.madera2, (36, 164), (112, 164), (120, 158), (44, 158))
    s += poli(c.madera, (44, 138), (122, 138), (154, 116), (76, 116)) + poli(c.madera2, (44, 138), (122, 138), (122, 143), (44, 143)) + poli(c.madera2, (122, 138), (154, 116), (154, 121), (122, 143))
    if c.viva:
        for x, y in ((70, 132), (97, 132), (91, 121), (120, 121)):
            s += f'<ellipse cx="{x}" cy="{y}" rx="9" ry="3.6" fill="{c.blanco}"/><ellipse cx="{x}" cy="{y - 0.6}" rx="5" ry="2" fill="#d5573b"/>'
        s += recta("#2b2320", 2, "M112 28V52") + poli("#2b2320", (98, 66), (126, 66), (117, 52), (107, 52))
        s += '<path fill="url(#po-cono)" d="M98 66H126L160 134H58Z"/><ellipse cx="112" cy="67" rx="13" ry="3.4" fill="#fff6cf"/>'
    else:
        for x, y in ((64, 134), (92, 133), (116, 126)):
            s += recta(c.metal2, 3, f"M{x} {y}h18M{x + 2} {y}v-20M{x + 16} {y}v-20M{x + 6} {y - 5}v-14M{x + 21} {y - 5}v-14")
        s += recta(c.lado, 2, "M112 28V52") + poli(c.lado, (98, 66), (126, 66), (117, 52), (107, 52))
    return s


def _escuela(c: Tonos) -> str:
    s = bloque(8, 180, 142, 62, 42, 26, c.muro, c.lado, c.techo) + ventanas(14, 126, 46, 44, 2, 2, c.vidrio, c.canto) + ventanas(100, 126, 46, 44, 2, 2, c.vidrio, c.canto)
    s += poli(c.lado, (98, 180), (110, 172), (110, 82), (98, 90)) + poli(c.muro, (60, 180), (98, 180), (98, 92), (79, 70), (60, 92)) + poli(c.techo, (55, 94), (79, 65), (91, 57), (115, 86), (103, 94), (79, 70))
    s += f'<circle cx="79" cy="98" r="10" fill="{c.blanco}"/>' + recta("#2b2320", 2, "M79 98V91M79 98l5 3") + poli(c.madera2, (69, 180), (89, 180), (89, 146), (79, 138), (69, 146))
    return s + poli(c.madera, (71, 180), (78, 180), (78, 146), (71, 148)) + recta(c.canto, 3, "M62 180h40")


def _casa(c: Tonos) -> str:
    s = poli(c.lado, (124, 180), (172, 152), (172, 92), (124, 112)) + poli(c.muro, (32, 180), (124, 180), (124, 112), (78, 62), (32, 112))
    s += poli(c.techo, (22, 118), (78, 54), (82, 58), (28, 122)) + poli(c.techo, (78, 54), (130, 28), (184, 90), (130, 120)) + poli(mezcla(c.techo, "#000000", 0.35), (130, 120), (184, 90), (184, 96), (130, 127))
    s += poli(c.lado, (134, 62), (150, 54), (150, 26), (134, 33)) + poli(c.muro, (124, 56), (134, 62), (134, 33), (124, 28))
    s += poli(c.madera2, (44, 180), (66, 180), (66, 134), (44, 134)) + ventanas(76, 124, 40, 34, 1, 1, c.vidrio, c.canto, 0.8) + recta(c.canto, 2, "M96 128v26M80 141h32")
    return s + poli(c.vidrio, (140, 148), (160, 137), (160, 114), (140, 122))


def _hospital(c: Tonos) -> str:
    s = bloque(26, 180, 104, 118, 44, 28, c.muro, c.lado, c.canto) + ventanas(32, 90, 92, 70, 4, 3, c.vidrio, c.lado) + bloque(56, 62, 44, 30, 18, 11, c.blanco, c.lado, c.canto)
    s += poli("#c9423a" if c.viva else c.techo, (74, 36), (82, 36), (82, 43), (89, 43), (89, 51), (82, 51), (82, 58), (74, 58), (74, 51), (67, 51), (67, 43), (74, 43))
    return s + poli(c.vidrio, (62, 180), (94, 180), (94, 164), (62, 164)) + bloque(54, 164, 48, 5, 10, 6, c.techo, c.techo2, c.techo)


def _pilar(c: Tonos) -> str:
    s = bloque(46, 184, 76, 14, 30, 18, c.muro, c.lado, c.canto) + bloque(68, 164, 36, 108, 20, 12, c.muro, c.lado, c.canto)
    s += poli(c.lado, (158, 58), (182, 44), (182, 26), (158, 40)) + poli(c.muro, (68, 72), (104, 72), (158, 58), (158, 40), (14, 40), (14, 58)) + poli(c.canto, (14, 40), (158, 40), (182, 26), (38, 26))
    s += recta(mezcla(c.muro, c.lado, 0.45), 1.5, "M68 98h36M68 128h36")
    return s + ("" if c.viva else recta(c.madera, 2.5, "M52 32V6M68 32V8M84 32V5M100 32V8M116 32V6M132 32V8"))


def _arbol(c: Tonos) -> str:
    s = poli(c.madera2, (92, 180), (110, 180), (106, 118), (96, 118))
    for x, y, r, k in ((122, 92, 40, c.verde2), (74, 96, 38, c.verde2), (98, 62, 44, c.verde), (82, 78, 24, mezcla(c.verde, "#ffffff", 0.18))):
        s += f'<circle cx="{x}" cy="{y}" r="{r}" fill="{k}"/>'
    return s


def _farola(c: Tonos) -> str:
    s = bloque(84, 182, 22, 8, 10, 6, c.metal2, c.metal2, c.metal) + recta(c.metal2, 7, "M97 172V40Q97 24 114 24H132") + recta(c.metal, 2, "M95 172V40")
    s += poli(c.metal2, (118, 34), (152, 34), (145, 22), (125, 22))
    return s + ('<path fill="url(#po-cono)" d="M118 35H152L186 180H60Z"/><ellipse cx="135" cy="36" rx="16" ry="4" fill="#fff6cf"/>' if c.viva else "")


def _cama(c: Tonos) -> str:
    s = recta(c.metal2, 5, "M30 178V96M128 178V120M176 148V104M30 112L78 82V60M30 96L78 66")
    s += poli(c.blanco, (30, 142), (128, 156), (176, 128), (78, 112)) + poli(c.lado, (30, 142), (128, 156), (128, 168), (30, 154)) + poli(mezcla(c.lado, "#000000", 0.3), (128, 156), (176, 128), (176, 140), (128, 168))
    return s + poli(c.techo, (68, 138), (128, 150), (172, 126), (112, 112)) + poli(c.canto, (38, 134), (58, 137), (88, 119), (70, 116))


def _cuerpo(c: Tonos, ropa: str, piel: str) -> str:
    """Alguien de pie: sin cara, que aquí no se inventa ninguna."""
    s = poli("#2d2a2b" if c.viva else c.madera2, (76, 182), (96, 182), (98, 176), (99, 122), (102, 122), (104, 176), (106, 182), (126, 182), (124, 174), (121, 108), (79, 108), (78, 174))
    s += f'<path fill="{ropa}" d="M74 118L76 76Q78 60 100 60Q122 60 124 76L126 118Q100 126 74 118Z"/><path fill="#000" opacity="0.2" d="M110 61Q123 64 124 76L126 118Q118 121 108 122Z"/>'
    s += recta(ropa, 13, "M78 76Q66 94 70 112M122 76Q136 92 138 104") + f'<circle cx="70" cy="118" r="7" fill="{piel}"/><circle cx="140" cy="109" r="7" fill="{piel}"/>'
    return s + poli(piel, (93, 62), (107, 62), (107, 50), (93, 50)) + f'<circle cx="100" cy="38" r="18" fill="{piel}"/><path fill="#000" opacity="0.15" d="M106 21A18 18 0 0 1 106 55A25 25 0 0 0 106 21Z"/>'


def _persona(c: Tonos) -> str:
    return _cuerpo(c, c.techo, c.piso) + f'<path fill="{c.madera2}" d="M80 40Q78 16 100 16Q122 16 120 40Q114 28 100 28Q86 28 80 40Z"/>'


def _obrero(c: Tonos) -> str:
    """Con su casco, su chaleco y su pala."""
    vivo, casco = ("#e8742c", "#f0b429") if c.viva else (c.techo, c.canto)
    s = recta(c.madera, 5, "M146 176V62") + poli(c.metal, (136, 150), (156, 150), (155, 178), (146, 188), (137, 178)) + recta(c.madera2, 5, "M138 62h16")
    s += _cuerpo(c, vivo, c.piso) + recta("#f6f1d2" if c.viva else c.lado, 4.5, "M75 100Q100 108 125 100M88 63L87 104M112 63L113 104")
    return s + f'<path fill="{casco}" d="M80 34Q80 12 100 12Q120 12 120 34Z"/><path fill="{casco}" d="M74 33H128Q130 39 124 39H76Q72 38 74 33Z"/><path fill="#000" opacity="0.18" d="M106 13Q120 15 120 34H128Q130 39 124 39H108Z"/>' + recta("#fff3c4" if c.viva else c.lado, 3, "M90 18Q93 15 98 15")


def _edificio(c: Tonos) -> str:
    s = bloque(38, 180, 86, 116, 42, 26, c.muro, c.lado, c.canto) + ventanas(44, 70, 74, 78, 3, 3, c.vidrio, c.lado)
    return s + poli(c.madera2, (70, 180), (92, 180), (92, 154), (70, 154)) + "".join(poli(c.vidrio, (132 + 18 * i, 86 + 28 * j - 11 * i), (142 + 18 * i, 80 + 28 * j - 11 * i),
                                                                                       (142 + 18 * i, 94 + 28 * j - 11 * i), (132 + 18 * i, 100 + 28 * j - 11 * i)) for i in range(2) for j in range(3))


def _ayuntamiento(c: Tonos) -> str:
    """Escalinata, columnas, frontón y su torre con reloj."""
    s = bloque(26, 156, 134, 70, 30, 18, c.dentro2, c.lado, c.canto) + bloque(84, 72, 28, 34, 12, 7, c.muro, c.lado, c.canto) + poli(c.techo, (82, 38), (98, 14), (110, 8), (126, 31), (114, 38))
    s += poli(c.techo2, (114, 38), (126, 31), (110, 8)) + f'<circle cx="98" cy="54" r="9" fill="{c.blanco}"/>' + recta("#2b2320", 1.6, "M98 54V48M98 54l4 2")
    s += poli(c.canto, (18, 90), (168, 90), (93, 62)) + poli(c.muro, (32, 87), (154, 87), (93, 66)) + poli(c.lado, (168, 90), (184, 80), (109, 54), (93, 62)) + poli(c.canto, (20, 98), (166, 98), (166, 90), (20, 90))
    s += poli(mezcla(c.madera2, "#000000", 0.35), (30, 156), (156, 156), (156, 98), (30, 98)) + poli(c.vidrio, (82, 156), (104, 156), (104, 118), (93, 110), (82, 118))
    for k in range(6):
        x = 28 + k * 23.4
        s += poli(c.muro, (x, 156), (x + 8, 156), (x + 7, 102), (x + 1, 102)) + poli(c.lado, (x + 8, 156), (x + 12, 156), (x + 10.5, 102), (x + 7, 102)) + poli(c.canto, (x - 2, 102), (x + 13, 102), (x + 13, 98), (x - 2, 98))
    for k in range(4):
        s += bloque(20 - k * 5, 162 + k * 6, 146 + k * 10, 6, 16, 6, mezcla(c.canto, c.lado, 0.12 * k), c.lado, c.canto)
    return s


def _ministerio(c: Tonos) -> str:
    s = bloque(22, 180, 116, 134, 40, 24, c.muro, c.lado, c.canto) + ventanas(28, 54, 104, 92, 6, 5, c.vidrio, c.lado, 0.58) + poli(c.madera2, (62, 180), (98, 180), (98, 152), (62, 152))
    s += poli(c.vidrio, (66, 180), (78, 180), (78, 156), (66, 156)) + poli(c.vidrio, (82, 180), (94, 180), (94, 156), (82, 156)) + bloque(52, 152, 56, 6, 14, 8, c.techo, c.techo2, c.techo)
    s += "".join(poli(c.vidrio, (146 + 14 * i, 62 + 24 * j - 8 * i), (153 + 14 * i, 58 + 24 * j - 8 * i), (153 + 14 * i, 71 + 24 * j - 8 * i), (146 + 14 * i, 75 + 24 * j - 8 * i)) for i in range(2) for j in range(4))
    return s + recta(c.metal2, 2.5, "M80 34V6") + poli(c.techo, (81, 7), (104, 11), (81, 18))


def _casas(c: Tonos) -> str:
    """Una manzana: cuatro casas y sus árboles."""
    una = lambda x, y, k: f'<g transform="translate({x} {y}) scale({k})">{_casa(c)}</g>'
    arbol = lambda x, y, k: f'<g transform="translate({x} {y}) scale({k})">{_arbol(c)}</g>'
    return una(6, 14, 0.5) + una(88, 8, 0.52) + arbol(72, 38, 0.34) + una(-6, 74, 0.6) + una(84, 78, 0.58) + arbol(78, 116, 0.36) + arbol(166, 116, 0.3)


def _obra(c: Tonos) -> str:
    """Un edificio a medio levantar: sus pisos de hormigón, sus andamios y sus puntales."""
    s = ""
    for k in range(4):
        y = 180 - k * 34
        s += bloque(26, y, 112, 6, 40, 24, c.muro, c.lado, c.canto)
        if k < 3:
            s += "".join(poli(c.lado, (x, y - 6), (x + 8, y - 6), (x + 8, y - 34), (x, y - 34)) for x in (28, 64, 100, 128)) + poli(mezcla(c.lado, "#000000", 0.45), (40, y - 6), (62, y - 6), (62, y - 34), (40, y - 34))
    s += recta(c.madera, 3, "M32 72V52M50 72V48M68 72V52M86 72V46M104 72V52M122 72V48") + recta(c.metal, 2.4, "M142 176V60M160 165V49M178 154V40M142 150L178 128M142 116L178 94M142 82L178 60M142 150l18-26M160 139l18-26M142 116l18-26M160 105l18-26")
    return s + bloque(8, 184, 30, 9, 10, 6, c.madera, c.madera2, c.canto)


def _estadio(c: Tonos) -> str:
    """Un estadio a medio hacer: el graderío, sus andamios y la grúa."""
    amarillo, sombra = ("#e8ac2f", "#9a6a12") if c.viva else (c.lado, c.madera2)
    s = f'<ellipse cx="96" cy="136" rx="92" ry="42" fill="{c.lado}"/><ellipse cx="96" cy="118" rx="92" ry="42" fill="{c.muro}"/>'
    s += "".join(f'<ellipse cx="96" cy="{119 + k * 3}" rx="{84 - k * 11}" ry="{37 - k * 5}" fill="{mezcla(c.canto, c.lado, 0.2 + 0.4 * (k % 2))}"/>' for k in range(4))
    s += f'<ellipse cx="96" cy="131" rx="42" ry="17" fill="{c.verde}"/><path fill="none" stroke="{c.blanco}" stroke-width="1.6" d="M96 114v34M82 131a14 6 0 1 0 28 0a14 6 0 1 0-28 0"/>'
    # La parte sin acabar: hormigón a la vista y andamios.
    s += poli(c.lado, (120, 170), (186, 146), (186, 118), (120, 142)) + recta(c.metal, 2, "M122 172V132M138 166V126M154 160V120M170 154V114M186 148V110M122 158L186 134M122 144L186 120M122 132L186 110M122 158l16-20M138 152l16-20M154 146l16-20M170 140l16-20")
    s += recta(amarillo, 4, "M34 176V14M44 176V14") + recta(amarillo, 1.8, "".join(f"M34 {y}l10 -10M44 {y}l-10 -10" for y in range(176, 24, -12))) + recta(amarillo, 3.6, "M8 22H148M44 6L148 20M34 6L10 20")
    s += recta(amarillo, 1.5, "".join(f"M{x} 22l8 -{max(3, 14 - (x - 44) // 8)}" for x in range(46, 140, 12))) + poli(sombra, (4, 20), (22, 20), (22, 38), (4, 38)) + poli(c.vidrio, (32, 26), (48, 26), (48, 40), (32, 40))
    return s + recta(c.metal, 1.6, "M124 22V74") + bloque(110, 86, 26, 10, 8, 5, c.madera, c.madera2, c.canto) + bloque(26, 182, 26, 8, 10, 6, c.muro, c.lado, c.canto)


def _empresa(c: Tonos) -> str:
    vidrio = "#8fc3d6" if c.viva else c.vidrio
    s = bloque(74, 180, 66, 158, 34, 20, vidrio, mezcla(vidrio, "#0b1a26", 0.55), c.canto) + bloque(20, 180, 60, 84, 30, 18, c.muro, c.lado, c.canto) + ventanas(25, 104, 50, 56, 3, 3, c.vidrio, c.lado)
    s += recta(mezcla(vidrio, "#ffffff", 0.5), 1.6, "".join(f"M74 {y}h66" for y in range(34, 180, 12)) + "M90 22V180M107 22V180M124 22V180") + poli("#ffffff", (80, 150), (96, 180), (110, 180), (80, 122), mas=' opacity="0.22"')
    return s + poli(c.madera2, (40, 180), (60, 180), (60, 160), (40, 160))


def _puente(c: Tonos) -> str:
    """Un puente que no llega: tres pilares con su tablero y, al otro lado, la orilla que espera."""
    s = poli(c.verde2, (0, 184), (0, 126), (30, 122), (44, 184)) + poli(c.verde, (0, 126), (10, 118), (38, 116), (30, 122)) + poli(c.verde2, (170, 184), (178, 128), (200, 124), (200, 184)) + poli(c.verde, (178, 128), (184, 120), (200, 118), (200, 124))
    s += f'<path fill="{"#5b9bb8" if c.viva else c.vidrio}" d="M40 172H174L170 188H44Z"/>' + recta("#cfe8f0" if c.viva else c.lado, 1.6, "M54 178h22M92 182h26M130 177h20")
    for x in (48, 82, 116):
        s += bloque(x - 7, 184, 20, 6, 8, 5, c.muro, c.lado, c.canto) + bloque(x - 3, 178, 11, 66, 7, 4, c.muro, c.lado, c.canto)
    s += poli(c.lado, (132, 112), (142, 106), (142, 98), (132, 104)) + poli(c.muro, (0, 112), (132, 112), (132, 104), (0, 104)) + poli(c.canto, (0, 104), (132, 104), (142, 98), (6, 98)) + recta(c.madera, 2, "M133 106h12M133 110h9")
    return s + recta("#e8ac2f" if c.viva else c.lado, 2.4, "M100 98V44M106 98V44M100 88l6-10M106 78l-6-10M100 68l6-10M106 58l-6-10M84 48H156M103 34L156 48M103 34L86 48M103 44V34") + recta(c.metal2, 1.4, "M148 48V86") + bloque(140, 94, 15, 7, 5, 3, c.madera, c.madera2, c.canto)


def _terreno(c: Tonos) -> str:
    """El suelo cortado: la capa blanda y el pilote que la cruza hasta la roca."""
    s = poli(c.verde, (10, 62), (160, 62), (190, 46), (40, 46)) + poli(c.verde2, (10, 62), (160, 62), (160, 72), (10, 72)) + poli(c.madera, (10, 72), (160, 72), (160, 148), (10, 148)) + poli(c.madera2, (160, 72), (190, 56), (190, 130), (160, 148))
    s += poli(c.metal2, (10, 148), (160, 148), (160, 184), (10, 184)) + poli(mezcla(c.metal2, "#000000", 0.4), (160, 148), (190, 130), (190, 166), (160, 184)) + poli(mezcla(c.verde2, "#000000", 0.3), (160, 62), (190, 46), (190, 56), (160, 72))
    s += recta(c.piso, 2, "M22 88q14-6 28 0t28 0M94 84q12-5 24 0t24 0M18 112q16-6 32 0t32 0M98 118q12-5 24 0t24 0M26 136q14-5 28 0t28 0M100 140q10-4 20 0t20 0") + recta(c.metal, 2, "M20 160l18 6 14-8M96 170l20-8 16 8M56 176l16-6")
    s += bloque(66, 162, 18, 120, 8, 5, c.muro, c.lado, c.canto) + bloque(54, 44, 42, 12, 12, 7, c.muro, c.lado, c.canto)
    return s + recta(c.techo, 3, "M136 74V146M129 82L136 74L143 82M129 138L136 146L143 138")


DIBUJOS = {k[1:]: v for k, v in list(globals().items()) if k.startswith("_") and k[1:] in {*UNIDADES, *LUGARES}}


class Taller:
    def __init__(self, uid, a: dict):
        self.uid, self.a, self.c = uid, a, aspecto.COLORES[a["color"]]
        self.lugar, self.claro = aspecto.DISENOS[a["diseno"]]["lugar"], aspecto.DISENOS[a["diseno"]]["claro"]
        # El color de la mesa, con el material de su lugar.
        self.tabla = {"archivo": self.c["mesa"], "estudio": mezcla(self.c["mesa"], "#f7f8f4", 0.86), "hemiciclo": mezcla(self.c["mesa"], "#0a0706", 0.5),
                      "oficina": mezcla(self.c["mesa"], "#77828a", 0.5), "corcho": mezcla("#c9995c", self.c["mesa"], 0.1)}[self.lugar]
        self.defs = [f'<linearGradient id="po-cono" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9ad" stop-opacity="0.75"/>'
                     f'<stop offset="1" stop-color="#ffd98a" stop-opacity="0.04"/></linearGradient>',
                     '<radialGradient id="po-cae"><stop offset="0" stop-color="#000" stop-opacity="0.6"/><stop offset="0.6" stop-color="#000" stop-opacity="0.32"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>']
        self.hechos: set[str] = set()

    def svg(self, ancho: float, alto: float, dentro: str, clase: str = "") -> str:
        return f'<svg class="po-dibujo {clase}" viewBox="0 0 {ancho:g} {alto:g}"><defs>{"".join(self.defs)}</defs>{dentro}</svg>'

    def _simbolo(self, cual: str, viva: bool) -> str:
        i = f"po-{cual}-{'viva' if viva else 'oscura'}"
        if i not in self.hechos:
            self.hechos.add(i)
            self.defs.append(f'<g id="{i}">{DIBUJOS[cual](Tonos(self.a, viva))}</g>')
        return i

    def sombra(self, x: float, y: float, w: float, h: float) -> str:
        """La que deja algo apoyado en (x, y): hacia la derecha y hacia quien mira."""
        return f'<ellipse cx="{x + w * 0.14:.1f}" cy="{y:.1f}" rx="{w * 0.66:.1f}" ry="{h:.1f}" fill="url(#po-cae)"/>'

    def pon(self, cual: str, x: float, y: float, lado: float, i: str = "", viva: bool = True) -> str:
        """Una maqueta de `lado` px apoyada en (x, y). Con `i`, va a oscuras y encima, con ese id, la encendida."""
        k = lado / 200
        lugar = f'transform="translate({x - lado / 2:.1f} {y - 180 * k:.1f}) scale({k:.4f})"'
        usa = lambda v, mas="": f'<use href="#{self._simbolo(cual, v)}"{mas}/>'
        return self.sombra(x, y - lado * 0.02, lado, lado * 0.17) + f'<g {lugar}>' + (usa(False) + usa(True, f' id="{i}"') if i else usa(viva)) + "</g>"

    # ---- la mesa y el lugar

    def _luz(self, x: float, y: float, r: float, fuerza: float, color: str) -> str:
        i = self.uid("luz")
        self.defs.append(f'<radialGradient id="{i}" gradientUnits="userSpaceOnUse" cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}"><stop offset="0" stop-color="{color}" stop-opacity="{fuerza}"/>'
                         f'<stop offset="0.5" stop-color="{color}" stop-opacity="{fuerza * 0.36:.2f}"/><stop offset="1" stop-color="{color}" stop-opacity="0"/></radialGradient>')
        return f"url(#{i})"

    def _madera(self, ancho: float, y0: float, alto: float, tablas: int, desde: int, color: str = "") -> str:
        """La mesa: sus tablas y sus vetas, más juntas hacia el fondo si se mira de frente."""
        r, c = random.Random(f"mesa-{ancho}-{tablas}-{desde}"), color or self.c["mesa"]
        claro, oscuro = mezcla(c, "#ffffff", 0.13), mezcla(c, "#000000", 0.42)
        s, vetas = "", {claro: "", oscuro: ""}
        for n in range(tablas):
            a, b = (y0 + alto * (k / tablas) ** (1.5 if desde else 1) for k in (n, n + 1))
            s += f'<rect x="0" y="{a:.0f}" width="{ancho:.0f}" height="{b - a + 1:.0f}" fill="{mezcla(c, claro if n % 2 else oscuro, r.uniform(0.05, 0.34))}"/>'
            for _ in range(9):
                y, x, largo = r.uniform(a + 6, b - 6), r.uniform(-200, ancho * 0.8), r.uniform(ancho * 0.2, ancho * 0.7)
                vetas[r.choice((claro, oscuro))] += f"M{x:.0f} {y:.0f}q{largo / 2:.0f} {r.uniform(-9, 9):.0f} {largo:.0f} {r.uniform(-5, 5):.0f}"
            s += recta(mezcla(c, "#000000", 0.62), 3, f"M0 {b:.0f}H{ancho:.0f}") + recta(claro, 1.4, f"M0 {b + 3:.0f}H{ancho:.0f}")
        return s + "".join(f'<path fill="none" stroke="{k}" stroke-width="2" opacity="0.42" d="{d}"/>' for k, d in vetas.items())

    def _mesa(self, ancho: float, y0: float, alto: float, frente: bool) -> str:
        """La superficie, del material de su lugar."""
        c, r = self.tabla, random.Random(f"{self.lugar}-{ancho}-{frente}")
        base = f'<rect y="{y0:.0f}" width="{ancho}" height="{alto:.0f}" fill="{c}"/>'
        if self.lugar == "archivo":
            return self._madera(ancho, y0, alto, 7 if alto > ancho or (frente and ancho < alto * 1.4) else 5 if frente else 4, int(frente))
        if self.lugar in ("estudio", "oficina"):
            # Una mesa de luz, con la cuadrícula del plano; o un tapete de corte, sobre acero.
            fino, grueso = (mezcla(c, self.c["mesa"], 0.2), mezcla(c, self.c["mesa"], 0.42)) if self.claro else (mezcla(c, "#dfe8ea", 0.13), mezcla(c, "#dfe8ea", 0.3))
            d = {fino: "", grueso: ""}
            if frente:
                ys = [y0 + alto * (k / 12) ** 1.7 for k in range(1, 13)]
                for k, y in enumerate(ys):
                    d[grueso if k % 3 == 2 else fino] += f"M0 {y:.0f}H{ancho}"
                for k in range(-24, 25):
                    d[grueso if k % 4 == 0 else fino] += f"M{ancho / 2 + k * ancho / 18:.0f} {y0:.0f}L{ancho / 2 + k * ancho / 7:.0f} {y0 + alto:.0f}"
            else:
                for k in range(1, int(ancho // 40) + 1):
                    d[grueso if k % 5 == 0 else fino] += f"M{k * 40} {y0:.0f}v{alto:.0f}"
                for k in range(1, int(alto // 40) + 1):
                    d[grueso if k % 5 == 0 else fino] += f"M0 {y0 + k * 40:.0f}H{ancho}"
            s = base + "".join(f'<path fill="none" stroke="{k}" stroke-width="{1.4 if k == fino else 2.4}" d="{x}"/>' for k, x in d.items())
            if self.claro and not frente:
                # El plano que hay debajo del cristal.
                s += f'<g fill="none" stroke="{grueso}" stroke-width="4"><circle cx="{ancho * 0.8:.0f}" cy="{alto * 0.72:.0f}" r="{min(ancho, alto) * 0.24:.0f}"/><circle cx="{ancho * 0.8:.0f}" cy="{alto * 0.72:.0f}" r="{min(ancho, alto) * 0.13:.0f}"/><path d="M0 {alto * 0.9:.0f}L{ancho * 0.5:.0f} {alto * 0.52:.0f}H{ancho}"/></g>'
            if self.claro:
                s += "".join(poli("#ffffff", (x, y0), (x + w, y0), (x + w - alto * 0.5, y0 + alto), (x - alto * 0.5, y0 + alto), mas=' opacity="0.2"') for x, w in ((ancho * 0.5, ancho * 0.14), (ancho * 0.72, ancho * 0.05)))
            return s
        if self.lugar == "corcho":
            if frente:
                return self._madera(ancho, y0, alto, 5, 1, mezcla("#d8b483", self.c["mesa"], 0.08))
            motas = {mezcla(c, "#5e3a16", 0.42): "", mezcla(c, "#5e3a16", 0.2): "", mezcla(c, "#fff0cf", 0.36): ""}
            for k in motas:
                motas[k] = "".join(f"M{r.uniform(0, ancho):.0f} {r.uniform(y0, y0 + alto):.0f}l{r.uniform(5, 15):.0f} {r.uniform(-7, 7):.0f}l{r.uniform(-9, 5):.0f} {r.uniform(4, 12):.0f}Z" for _ in range(460))
            return base + "".join(f'<path fill="{k}" d="{d}"/>' for k, d in motas.items())
        # El hemiciclo: un estrado de madera casi negra con su cartera de piel.
        s = self._madera(ancho, y0, alto, 4, int(frente), c)
        cuero, x, y = mezcla(self.c["pared"], "#000000", 0.2), ancho * 0.045, y0 + alto * (0.1 if frente else 0.035)
        s += f'<rect x="{x:.0f}" y="{y:.0f}" width="{ancho - 2 * x:.0f}" height="{alto * (0.96 if frente else 0.93):.0f}" rx="18" fill="{cuero}"/>'
        return s + f'<rect x="{x + 18:.0f}" y="{y + 18:.0f}" width="{ancho - 2 * x - 36:.0f}" height="{alto * (0.96 if frente else 0.93) - 36:.0f}" rx="10" fill="none" stroke="#c39a4c" stroke-width="4" opacity="0.6"/>'

    # La lámpara de cada lugar: dónde da, hasta dónde llega, cuánta y cuánto se apagan los bordes.
    LUCES = {"archivo": (0.4, 0.34, 0.62, 0.5, 0.72), "estudio": (0.34, 0.24, 0.7, 0.34, 0.2), "hemiciclo": (0.5, 0.36, 0.5, 0.5, 0.92), "oficina": (0.5, 0.1, 0.8, 0.34, 0.6), "corcho": (0.2, 0.12, 0.85, 0.5, 0.3)}

    def cenital(self, ancho: float, alto: float) -> str:
        """La mesa desde arriba, con la mancha de luz de su lámpara y los bordes a media luz."""
        lx, ly, lr, fuerza, borde = self.LUCES[self.lugar]
        s = self._mesa(ancho, 0, alto, False) + f'<rect width="{ancho}" height="{alto}" fill="{self._luz(ancho * lx, alto * ly, max(ancho, alto) * lr, fuerza, self._color_de_luz())}"/>'
        i = self.uid("vela")
        self.defs.append(f'<radialGradient id="{i}" cx="{lx + 0.02}" cy="{ly + 0.04}" r="0.78"><stop offset="{0.28 if self.lugar == "hemiciclo" else 0.45}" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="{borde}"/></radialGradient>')
        return s + f'<rect width="{ancho}" height="{alto}" fill="url(#{i})"/>'

    def _color_de_luz(self) -> str:
        return {"oficina": "#dff0ff", "estudio": "#ffffff"}.get(self.lugar, self.c["luz"])

    def _ventanal(self, ancho: float, alto: float) -> str:
        """El estudio: la ciudad, de día, detrás de sus ventanas."""
        r, i, c = random.Random(f"ciudad-{ancho}"), self.uid("cielo"), self.c["mesa"]
        self.defs.append(f'<linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{mezcla(c, "#dcecf6", 0.8)}"/><stop offset="1" stop-color="#fbf3e2"/></linearGradient>')
        s = f'<rect width="{ancho}" height="{alto}" fill="url(#{i})"/>'
        for k, (tono, sube) in enumerate(((0.62, 0.62), (0.46, 0.4))):
            x, d = -30.0, ""
            while x < ancho:
                w, h = r.uniform(50, 130), alto * sube * r.uniform(0.45, 1.0)
                d += f"M{x:.0f} {alto:.0f}V{alto - h:.0f}h{w:.0f}V{alto:.0f}Z"
                x += w + r.uniform(0, 26)
            s += f'<path fill="{mezcla(c, "#eef3f4", tono)}" d="{d}"/>'
        paso, marco = ancho / (3 if ancho < alto * 3 else 6), mezcla(c, "#ffffff", 0.24)
        return s + "".join(f'<rect x="{k * paso - 11:.0f}" width="22" height="{alto}" fill="{marco}"/><rect x="{k * paso + 11:.0f}" width="8" height="{alto}" fill="#000" opacity="0.12"/>' for k in range(1, round(ancho / paso))) + f'<rect y="{alto * 0.3:.0f}" width="{ancho}" height="14" fill="{marco}"/>'

    def _escanos(self, ancho: float, alto: float) -> str:
        """El hemiciclo: sus escaños en arco, casi a oscuras, y el foco del estrado."""
        c, s = self.c["pared"], f'<rect width="{ancho}" height="{alto}" fill="{mezcla(self.c["pared"], "#000000", 0.62)}"/>'
        for f in range(6):
            y, w, n = alto * (0.16 + 0.17 * f), 46 + 15 * f, int(ancho / (62 + 19 * f)) + 2
            paso, d, e = (62 + 19 * f), "", ""
            for k in range(n):
                x = ancho / 2 + (k - (n - 1) / 2) * paso
                b = y + ((x - ancho / 2) / ancho) ** 2 * -alto * 0.34
                d += f"M{x - w / 2:.0f} {b + w * 0.9:.0f}v{-w * 0.62:.0f}q0 {-w * 0.26:.0f} {w * 0.26:.0f} {-w * 0.26:.0f}h{w * 0.48:.0f}q{w * 0.26:.0f} 0 {w * 0.26:.0f} {w * 0.26:.0f}v{w * 0.62:.0f}Z"
                e += f"M{x - w * 0.3:.0f} {b + 5:.0f}h{w * 0.6:.0f}"
            s += f'<path fill="{mezcla(mezcla(c, self.c["mesa"], 0.7), "#000000", 0.5 - 0.06 * f)}" d="{d}"/>' + recta(mezcla(self.c["mesa"], "#ffd9a0", 0.3), 3, e)
        i = self.uid("foco")
        self.defs.append(f'<linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{self.c["luz"]}" stop-opacity="0.42"/><stop offset="1" stop-color="{self.c["luz"]}" stop-opacity="0.04"/></linearGradient>')
        return s + poli(f"url(#{i})", (ancho * 0.44, 0), (ancho * 0.56, 0), (ancho * 0.92, alto), (ancho * 0.08, alto))

    def _archivadores(self, ancho: float, alto: float) -> str:
        """La oficina: archivadores de acero, cada cajón con su tirador y su etiqueta."""
        c = mezcla(self.c["pared"], "#7d8a92", 0.42)
        s, w, h = f'<rect width="{ancho}" height="{alto}" fill="{mezcla(c, "#000000", 0.5)}"/>', 216, 150
        for k in range(int(ancho / w) + 2):
            x, tono = k * w - 60, mezcla(c, "#000000" if k % 3 == 1 else "#ffffff", 0.1)
            for j in range(int(alto / h) + 2):
                y = alto - (j + 1) * h
                s += (f'<rect x="{x + 4}" y="{y + 4:.0f}" width="{w - 8}" height="{h - 8}" rx="4" fill="{tono}"/><path d="M{x + 6} {y + 6:.0f}h{w - 12}" stroke="{mezcla(tono, "#ffffff", 0.3)}" stroke-width="3"/>'
                      f'<rect x="{x + 62}" y="{y + 30:.0f}" width="92" height="34" fill="{mezcla(tono, "#f3efe2", 0.62)}"/><rect x="{x + 58}" y="{y + 90:.0f}" width="100" height="15" rx="7" fill="{mezcla(tono, "#000000", 0.45)}"/><rect x="{x + 58}" y="{y + 87:.0f}" width="100" height="11" rx="5" fill="{mezcla(tono, "#ffffff", 0.36)}"/>')
        return s

    def _tablon(self, ancho: float, alto: float) -> str:
        """El barrio: el corcho con sus avisos, y la ventana que le da."""
        r, c = random.Random(f"tablon-{ancho}"), mezcla("#c9995c", self.c["mesa"], 0.1)
        s = f'<rect width="{ancho}" height="{alto}" fill="{c}"/>' + "".join(f'<path fill="{k}" d="{"".join(f"M{r.uniform(0, ancho):.0f} {r.uniform(0, alto):.0f}l9 -4l-3 9Z" for _ in range(260))}"/>' for k in (mezcla(c, "#5e3a16", 0.35), mezcla(c, "#fff0cf", 0.35)))
        for k in range(int(ancho / 210) + 1):
            x, y, w, h, g = k * 214 + r.uniform(-40, 30), r.uniform(-30, alto * 0.42), r.uniform(120, 176), r.uniform(130, 210), r.uniform(-7, 7)
            t = r.choice(("#fdf8ea", "#f8e39a", mezcla(self.c["acento"], "#ffffff", 0.66), "#dfeaf0"))
            s += (f'<g transform="translate({x:.0f} {y:.0f}) rotate({g:.1f})"><path fill="#000" opacity="0.22" d="M8 12h{w:.0f}v{h:.0f}h{-w:.0f}Z"/><path fill="{t}" d="M0 0h{w:.0f}v{h:.0f}h{-w:.0f}Z"/>'
                  + recta(mezcla(t, "#4a3a2a", 0.3), 6, "".join(f"M18 {40 + 24 * j}h{(w - 36) * r.uniform(0.6, 1):.0f}" for j in range(int((h - 50) / 24)))) + f'<circle cx="{w / 2:.0f}" cy="12" r="9" fill="{self.c["reves-acento"] if k % 2 else "#d1483a"}"/></g>')
        return s + poli("#fff6dc", (ancho * 0.3, 0), (ancho * 0.52, 0), (ancho * 0.36, alto), (ancho * 0.1, alto), mas=' opacity="0.26"')

    def _estantes(self, ancho: float, alto: float) -> str:
        """El archivo: cajas y tomos en sus estantes, a media luz."""
        r, c = random.Random(f"archivo-{ancho}"), self.c["pared"]
        s, fila = f'<rect width="{ancho}" height="{alto}" fill="{mezcla(c, "#000000", 0.35)}"/>', 176
        tonos = [mezcla(x, c, 0.62) for x in ("#b58a55", "#7d5a3c", "#8d3b30", "#c9b48a", "#4f6271", "#6e6a5e")]
        for y in range(round(alto) - 14, -fila, -fila):
            x = -20
            while x < ancho:
                if r.random() < 0.34:
                    w, h = r.uniform(96, 150), r.uniform(104, 132)
                    t = r.choice(tonos[:4])
                    s += f'<rect x="{x:.0f}" y="{y - h:.0f}" width="{w:.0f}" height="{h:.0f}" fill="{t}"/><rect x="{x + w * 0.24:.0f}" y="{y - h * 0.72:.0f}" width="{w * 0.52:.0f}" height="{h * 0.26:.0f}" fill="{mezcla(t, "#fff6e0", 0.4)}"/>'
                    x += w + 5
                else:
                    for _ in range(r.randint(3, 6)):
                        w, h = r.uniform(18, 38), r.uniform(96, 146)
                        t = r.choice(tonos)
                        s += f'<rect x="{x:.0f}" y="{y - h:.0f}" width="{w:.0f}" height="{h:.0f}" fill="{t}"/><path d="M{x + 3:.0f} {y - h * 0.8:.0f}h{w - 6:.0f}M{x + 3:.0f} {y - h * 0.2:.0f}h{w - 6:.0f}" stroke="{mezcla(t, "#fff0c8", 0.4)}" stroke-width="3"/>'
                        x += w + 2
                    x += r.uniform(4, 40)
            s += f'<rect x="0" y="{y}" width="{ancho}" height="14" fill="{mezcla(c, "#caa06a", 0.3)}"/><rect x="0" y="{y + 14}" width="{ancho}" height="16" fill="#000" opacity="0.42"/>'
        for x in (ancho * 0.34, ancho * 0.76):
            s += f'<rect x="{x:.0f}" y="0" width="20" height="{alto}" fill="{mezcla(c, "#caa06a", 0.22)}"/><rect x="{x + 20:.0f}" y="0" width="14" height="{alto}" fill="#000" opacity="0.35"/>'
        return s

    def frente(self, ancho: float, alto: float, canto: float, dentro: str) -> str:
        """La mesa de frente: el lugar detrás, el canto de la mesa en `canto` y, encima, lo que se pone en ella."""
        s = {"archivo": self._estantes, "estudio": self._ventanal, "hemiciclo": self._escanos, "oficina": self._archivadores, "corcho": self._tablon}[self.lugar](ancho, canto)
        i, v = self.uid("aire"), self.uid("vela")
        # El fondo se queda atrás: a media luz de noche, y con algo de niebla de día.
        niebla, cuanta = ("#fdfbf4", (0.34, 0.2, 0.42)) if self.claro else ("#07080b", (0.62, 0.3, 0.6))
        self.defs.append(f'<linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1">' + "".join(f'<stop offset="{o}" stop-color="{niebla}" stop-opacity="{k}"/>' for o, k in zip((0, 0.7, 1), cuanta)) + "</linearGradient>")
        self.defs.append(f'<linearGradient id="{v}" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="{0.16 if self.claro else 0.34}"/></linearGradient>')
        s += f'<rect width="{ancho}" height="{canto}" fill="url(#{i})"/>' + self._mesa(ancho, canto, alto - canto, True)
        s += f'<rect y="{canto - 3:.0f}" width="{ancho}" height="7" fill="{mezcla(self.tabla, self.c["luz"], 0.5)}"/><rect y="{canto + 4:.0f}" width="{ancho}" height="16" fill="#000" opacity="0.16"/>'
        lx, _, lr, fuerza, borde = self.LUCES[self.lugar]
        s += f'<rect width="{ancho}" height="{alto}" fill="{self._luz(ancho * lx, canto + (alto - canto) * 0.24, max(ancho, alto) * lr, fuerza * 0.85, self._color_de_luz())}"/>'
        if self.lugar == "hemiciclo":
            w = self.uid("vela")
            self.defs.append(f'<radialGradient id="{w}" cx="0.5" cy="0.5" r="0.74"><stop offset="0.4" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.8"/></radialGradient>')
            s += f'<rect width="{ancho}" height="{alto}" fill="url(#{w})"/>'
        return s + dentro + f'<rect width="{ancho}" height="{alto}" fill="url(#{v})" pointer-events="none"/>'

    def filas(self, n: int, ancho: float, y0: float, y1: float, junta: float = 1.0, fino: float = 1.0) -> list[tuple[float, float, float]]:
        """`n` sitios en la mesa, del fondo a primer plano: (x, y donde se apoya, lado). Llenan de lado a lado hasta `y1`, sin subir de
        `y0`. `fino`: cuánto más ancho que lo dibujado es su cuadro."""
        alto = y1 - y0
        cuantas = [c for c in range(1, n + 1) if n % c == 0 or n > 24]
        # Celdas casi cuadradas: lo que se pone en ellas también lo es.
        cols = min(cuantas, key=lambda c: abs((ancho / c) / (alto / -(-n // c)) - 1.32 * junta))
        hay, sitios = -(-n // cols), []
        for j in range(n):
            f = (j // cols) / max(1, hay - 1) if hay > 1 else 1.0
            k = 0.76 + 0.34 * f
            suyas = min(cols, n - (j // cols) * cols)
            paso = ancho * 0.96 / cols * k
            lado = lambda q: min(ancho * 0.96 / cols * q * 0.97 * fino, alto / hay * 1.5 * q)
            y = y0 + lado(0.76) * 0.84 + (alto - lado(0.76) * 0.84) * (f * 0.86 + f * f * 0.14)
            sitios.append((ancho / 2 + paso * (j % cols - (suyas - 1) / 2), y, lado(k)))
        return sitios

    def moneda(self, r: float) -> str:
        """Una moneda, con su canto, centrada en el origen."""
        return (f'<ellipse cx="{r * 0.2:.1f}" cy="{r * 0.62:.1f}" rx="{r * 1.1:.1f}" ry="{r * 0.6:.1f}" fill="#000" opacity="0.35"/><path fill="#8f6212" d="M{-r} 0v{r * 0.26:.1f}a{r} {r * 0.58:.1f} 0 0 0 {2 * r} 0V0Z"/>'
                f'<ellipse rx="{r}" ry="{r * 0.58:.1f}" fill="#f2c245"/><ellipse rx="{r * 0.7:.1f}" ry="{r * 0.38:.1f}" fill="none" stroke="#b07f1d" stroke-width="{max(1.5, r * 0.09):.1f}"/>'
                f'<path fill="none" stroke="#fff0b8" stroke-width="{max(1.5, r * 0.1):.1f}" d="M{-r * 0.86:.1f} {-r * 0.18:.1f}A{r * 0.93:.1f} {r * 0.52:.1f} 0 0 1 {r * 0.2:.1f} {-r * 0.51:.1f}"/>')
