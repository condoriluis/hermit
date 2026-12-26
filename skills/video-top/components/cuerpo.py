"""cuerpo.py — las cosas de un dibujo con volumen: de qué están hechas, su luz, su canto y su sombra; y las capas de un corte.

    t = Taller(uid, datos["aspecto"])       uno por SVG: junta los degradados que usan sus piezas
    t.pieza(f, (x, y, w, h), "metal", i)    una silueta de `formas.py` con cuerpo; `t.contorno(...)`, la misma, tenue y sin rellenar
    t.capa("arcilla", x, y0, y1, w, k)      un estrato, con su textura y su borde
    t.defs()                                lo que va al principio del SVG

Cada mundo da la luz a su manera (`LUZ`): el cartel, de un tajo; la lámina, con rayas de grabado; el plano, solo contornos; el
arcade, a escalones; la revista, suave. Los mismos datos dan siempre el mismo dibujo.
"""
import math
import random
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa puestos.py
sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import aspecto  # noqa: E402
from formas import Forma  # noqa: E402
from numeros import llano  # noqa: E402

# De qué está hecha una cosa: su color a la luz y a la sombra. Los del top (`acento`, `otro`, `apagado`) salen de su aspecto.
MATERIALES = {
    "metal": ("#c3ccd4", "#4d5963"), "vidrio": ("#d3f1f7", "#5a9fb4"), "luz": ("#fff6cf", "#ffc53d"), "piedra": ("#b3aba0", "#655e57"),
    "ladrillo": ("#c9683f", "#74301c"), "madera": ("#c08a52", "#6a4323"), "agua": ("#6fc3dd", "#1f6687"), "tierra": ("#8f6644", "#4a3220"),
    "hielo": ("#eaf8fd", "#8fc4d8"), "fuego": ("#ffb03a", "#d23c14"), "planta": ("#8fbf5a", "#3c6b2c"), "concreto": ("#c9c6be", "#7b7871"),
}
DEL_TOP = ("acento", "otro", "apagado")
# Los estratos: su color, y cómo se dibuja su grano.
ESTRATOS = {
    "arena": ("#d8b579", "granos"), "arcilla": ("#ab5b3c", "vetas"), "roca": ("#74767f", "facetas"), "agua": ("#2c7ea1", "olas"), "hielo": ("#bfe2ee", "facetas"),
    "nieve": ("#edf4f7", "granos"), "tierra": ("#6d4b30", "piedras"), "grava": ("#8d857a", "piedras"), "lava": ("#c8431b", "facetas"), "concreto": ("#a5a29b", "granos"),
    "madera": ("#9c6a3b", "vetas"), "ceniza": ("#6b6763", "granos"),
}
# Con qué palabras se nombra cada uno, sin tildes.
SE_LLAMA = {
    "arena": "aren|duna|sand", "arcilla": "arcill|barro|limo|lodo|clay|mud", "agua": "agua|mar|oceano|rio|lago|water|sea|ocean", "hielo": "hielo|glaciar|ice",
    "nieve": "nieve|snow", "tierra": "tierra|suelo|humus|soil|dirt|earth", "grava": "grava|canto|cascajo|gravel|pebble", "lava": "lava|magma|manto|nucleo|mantle|core",
    "concreto": "concreto|hormigon|cemento|asfalto|concrete|asphalt", "madera": "madera|corteza|wood|bark", "ceniza": "ceniza|carbon|ash|coal",
    "roca": "roca|piedra|granito|basalto|caliza|rock|stone|granite|limestone|bedrock",
}
# Dónde cae la luz de cada mundo: (parada, blanco o negro, cuánto).
LUZ = {
    "cartel": ((0, "#fff", 0.16), (0.56, "#fff", 0.16), (0.56, "#000", 0.2), (1, "#000", 0.2)),
    "lamina": ((0, "#fff", 0.3), (0.45, "#fff", 0.05), (1, "#000", 0.22)),
    "plano": ((0, "#fff", 0.0), (1, "#fff", 0.0)),
    "arcade": ((0, "#fff", 0.4), (0.2, "#fff", 0.4), (0.2, "#fff", 0.0), (0.6, "#fff", 0.0), (0.6, "#000", 0.25), (0.82, "#000", 0.25), (0.82, "#000", 0.45), (1, "#000", 0.45)),
    "revista": ((0, "#fff", 0.42), (0.3, "#fff", 0.06), (0.6, "#000", 0.06), (1, "#000", 0.4)),
}
# Cuánto canto se le ve a una pieza, en partes de su lado menor.
CANTO = {"cartel": 0.05, "lamina": 0.02, "plano": 0.0, "arcade": 0.05, "revista": 0.028}


def estrato_de(nombre: str) -> str:
    """De qué es una capa por cómo se llama; una que no se conoce es tierra."""
    for cual, raices in SE_LLAMA.items():
        if re.search(rf"\b(?:{raices})", llano(nombre)):
            return cual
    return "tierra"


def mezcla(a: str, b: str, k: float) -> str:
    """El color que está a `k` del camino de `a` a `b`."""
    de = lambda c: [int(c[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * k):02x}" for x, y in zip(de(a), de(b)))


class Taller:
    def __init__(self, uid, a: dict):
        self.uid, self.mundo, self.tonos = uid, a["mundo"], aspecto.tonos(a)
        self.hechos: dict[str, str] = {}
        self.dentro: list[str] = []

    def defs(self) -> str:
        return f"<defs>{''.join(self.dentro)}</defs>" if self.dentro else ""

    def tinte(self, color: str, estrato: bool = False) -> str:
        """Un color de la naturaleza, pasado por el del top: todo es de la misma película. En un plano, las cosas son su tinta."""
        if self.mundo == "plano":
            return mezcla(color, self.tonos["fondo"], 0.45) if estrato else mezcla(color, self.tonos["letra"], 0.45)
        return mezcla(color, self.tonos["fondo"], 0.12)

    def _color(self, material: str) -> tuple[str, str]:
        t = self.tonos
        if material in DEL_TOP:
            c = mezcla(t["letra"], t["fondo"], 0.72) if material == "apagado" else t[material]
            return c, mezcla(c, "#000000", 0.42)
        return tuple(self.tinte(c) for c in MATERIALES[material])

    def _degradado(self, clave: str, paradas: str, dirige: str = 'x1="0" y1="0" x2="1" y2="0"') -> str:
        if clave not in self.hechos:
            self.hechos[clave] = self.uid("deg")
            self.dentro.append(f'<linearGradient id="{self.hechos[clave]}" {dirige}>{paradas}</linearGradient>')
        return f"url(#{self.hechos[clave]})"

    def relleno(self, material: str) -> str:
        claro, oscuro = self._color(material)
        plano = self.mundo in ("cartel", "arcade") and material in DEL_TOP
        return self._degradado(f"m-{material}", f'<stop offset="0" stop-color="{claro}"/><stop offset="1" stop-color="{claro if plano else mezcla(claro, oscuro, 0.55)}"/>',
                               'x1="0" y1="0" x2="0" y2="1"')

    def luz(self) -> str:
        return self._degradado("luz", "".join(f'<stop offset="{p}" stop-color="{c}" stop-opacity="{o}"/>' for p, c, o in LUZ[self.mundo]))

    def trama(self, k: float) -> str:
        """Las rayas de un grabado, para el lado de la sombra: igual de finas en lo grande y en lo chico (`k`, su escala)."""
        suya = f"trama-{k:.1f}"
        if suya not in self.hechos:
            self.hechos[suya] = self.uid("tr")
            self.dentro.append(f'<pattern id="{self.hechos[suya]}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="scale({1 / k:.4f}) rotate(38)">'
                               f'<path d="M0 0H9" stroke="{self.tonos["letra"]}" stroke-width="2.6"/></pattern>')
        if "tapa" not in self.hechos:
            tapa, deg = self.uid("tr"), self.uid("tr")
            self.dentro.append(f'<linearGradient id="{deg}"><stop offset="0.42" stop-color="#000"/><stop offset="0.8" stop-color="#fff"/></linearGradient>'
                               f'<mask id="{tapa}" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#{deg})"/></mask>')
            self.hechos["tapa"] = tapa
        return f'fill="url(#{self.hechos[suya]})" mask="url(#{self.hechos["tapa"]})"'

    def _puesta(self, f: Forma, caja) -> tuple[float, float, float]:
        x, y, w, h = caja
        k = min(w / f.ancho, h / f.alto)
        return x + (w - f.ancho * k) / 2 - f.x * k, y + h - f.alto * k - f.y * k, k

    def contorno(self, f: Forma, caja, i: str = "") -> str:
        """Lo que todavía no se ha dicho: su silueta, tenue."""
        dx, dy, k = self._puesta(f, caja)
        return f'<path class="pst-contorno{" pst-a-tinta" if i else ""}"{f" id={chr(34)}{i}{chr(34)} pathLength={chr(34)}1{chr(34)}" if i else ""} transform="translate({dx:.1f} {dy:.1f}) scale({k:.4f})" d="{f.lleno}"/>'

    def pieza(self, f: Forma, caja, material: str, i: str = "", canto: bool = True, brilla: bool = False) -> str:
        """Una silueta que llena su caja, con su proporción: canto, cara, luz y lo que se recorta encima."""
        dx, dy, k = self._puesta(f, caja)
        claro, oscuro = self._color(material)
        lado = min(f.ancho, f.alto) * k
        grueso = CANTO[self.mundo] * lado if canto else 0
        n = max(1, min(5, round(grueso / 4))) if grueso >= 2 else 0
        dentro = "".join(f'<path d="{f.lleno}" transform="translate({grueso * j / n / k:.2f} {grueso * 0.5 * j / n / k:.2f})" fill="{mezcla(oscuro, "#000000", 0.25)}"/>'
                         for j in range(n, 0, -1))
        if self.mundo == "plano":
            dentro += f'<path class="pst-cara" d="{f.lleno}" fill="{claro}" fill-opacity="0.2" stroke="{claro}"/>'
        else:
            dentro += f'<path class="pst-cara" d="{f.lleno}" fill="{self.relleno(material)}"/><path d="{f.lleno}" fill="{self.luz()}"/>'
            if self.mundo == "lamina":
                dentro += f'<path d="{f.lleno}" {self.trama(k)}/><path class="pst-tinta" d="{f.lleno}"/>'
        if f.linea:
            dentro += f'<path class="pst-corte" style="stroke:{claro if self.mundo == "plano" else mezcla(oscuro, "#000000", 0.3)}" d="{f.linea}"/>'
        halo = self.halo(dx + (f.x + f.ancho / 2) * k, dy + (f.y + f.alto / 2) * k, lado * 1.5) if brilla else ""
        return (f'<g class="pst-cuerpo"{f" id={chr(34)}{i}{chr(34)}" if i else ""}>{halo}<g transform="translate({dx:.1f} {dy:.1f}) scale({k:.4f})">{dentro}</g></g>')

    def halo(self, x: float, y: float, r: float, color: str = "#ffe08a") -> str:
        if "halo" not in self.hechos:
            self.hechos["halo"] = self.uid("deg")
            pasos = ((0, 0.75), (0.3, 0.75), (0.3, 0.4), (0.62, 0.4), (0.62, 0.15), (1, 0.15)) if self.mundo in ("arcade", "cartel") else ((0, 0.85), (0.4, 0.35), (1, 0))
            self.dentro.append(f'<radialGradient id="{self.hechos["halo"]}">' + "".join(f'<stop offset="{p}" stop-color="{color}" stop-opacity="{o}"/>' for p, o in pasos) + "</radialGradient>")
        return f'<circle class="pst-halo" cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}" fill="url(#{self.hechos["halo"]})"/>'

    def haz(self, x: float, y: float, largo: float, abre: float, i: str, color: str = "#ffe9a6") -> str:
        """Un rayo de luz que sale de (x, y) hacia la derecha; quien lo pide lo gira."""
        d = self.uid("deg")
        self.dentro.append(f'<linearGradient id="{d}"><stop offset="0" stop-color="{color}" stop-opacity="0.95"/><stop offset="0.35" stop-color="{color}" stop-opacity="0.5"/>'
                           f'<stop offset="1" stop-color="{color}" stop-opacity="0"/></linearGradient>')
        alto = lambda k: f"M{x:.0f} {y - 14 * k:.0f}L{x + largo:.0f} {y - abre * k:.0f}V{y + abre * k:.0f}L{x:.0f} {y + 14 * k:.0f}Z"
        return f'<g class="pst-haz" id="{i}"><path d="{alto(1)}" fill="url(#{d})"/><path d="{alto(0.45)}" fill="url(#{d})"/></g>'

    def pilar(self, x: float, y0: float, y1: float, w: float, i: str, clase: str = "pst-pilar") -> str:
        """Lo que baja por un corte: una columna, con sus anillos y su punta."""
        claro, oscuro = self._color("concreto")
        cuerpo = f"M{x - w / 2:.1f} {y0:.1f}H{x + w / 2:.1f}V{y1 - w * 0.3:.1f}L{x:.1f} {y1:.1f}L{x - w / 2:.1f} {y1 - w * 0.3:.1f}Z"
        anillos = "".join(f"M{x - w / 2:.1f} {y:.0f}h{w:.1f}" for y in range(round(y0 + w * 0.6), round(y1 - w * 0.4), max(8, round(w * 0.6))))
        cara = (f'fill="{claro}" fill-opacity="0.25" stroke="{claro}" stroke-width="4"' if self.mundo == "plano" else f'fill="{self.relleno("concreto")}"')
        return (f'<g class="{clase}" id="{i}"><path d="{cuerpo}" {cara}/><path d="{cuerpo}" fill="{self.luz()}"/>'
                f'<path d="{anillos}" fill="none" stroke="{oscuro}" stroke-width="3" opacity="0.7"/></g>')

    def capa(self, cual: str, x: float, y0: float, y1: float, w: float, k: int) -> str:
        """Un estrato de lado a lado, con su grano, su borde quebrado y la sombra que le hace el de encima."""
        r = random.Random(f"{cual}-{k}-{round(w)}")
        base, grano = ESTRATOS[cual]
        base = self.tinte(base, True)
        claro, oscuro = mezcla(base, "#ffffff", 0.24), mezcla(base, "#000000", 0.34)
        h = y1 - y0
        borde = [(x + w * j / 24, y0 + (r.uniform(-5, 5) if k else r.uniform(-3, 3))) for j in range(25)]
        contorno = "M" + "L".join(f"{a:.0f} {b:.0f}" for a, b in borde)
        todo = f"{contorno}V{y1 + 8:.0f}H{x:.0f}Z"
        tapa = self.uid("cp")
        self.dentro.append(f'<clipPath id="{tapa}"><path d="{todo}"/></clipPath>')
        trazos = {claro: "", oscuro: ""}
        rayas = {claro: "", oscuro: ""}
        area = w * h
        tonos = (claro, oscuro)
        if grano in ("granos", "piedras"):
            chico = grano == "granos"
            for _ in range(min(900, round(area / (900 if chico else 2600)))):
                a, b, s = r.uniform(x, x + w), r.uniform(y0, y1), r.uniform(2, 5) if chico else r.uniform(7, 24)
                e = r.uniform(0.55, 1)
                trazos[r.choice(tonos)] += f"M{a - s:.0f} {b:.0f}a{s:.1f} {s * e:.1f} 0 1 0 {2 * s:.1f} 0a{s:.1f} {s * e:.1f} 0 1 0 {-2 * s:.1f} 0Z"
            if chico:  # las ondas que deja el viento
                for j in range(max(1, round(h / 62))):
                    b = y0 + 34 + 62 * j
                    rayas[oscuro] += f"M{x:.0f} {b:.0f}" + "".join(f"q{w / 16:.0f} {(-1) ** m * r.uniform(8, 18):.0f} {w / 8:.0f} 0" for m in range(8))
        elif grano == "vetas":
            b = y0 + 14
            while b < y1:
                a = x + r.uniform(0, w * 0.2)
                while a < x + w:
                    largo = r.uniform(w * 0.08, w * 0.3)
                    s = r.uniform(3, 9)
                    trazos[r.choice(tonos)] += f"M{a:.0f} {b:.0f}q{largo / 2:.0f} {-s:.0f} {largo:.0f} 0q{-largo / 2:.0f} {s * 1.7:.0f} {-largo:.0f} 0Z"
                    a += largo + r.uniform(20, w * 0.12)
                b += r.uniform(18, 32)
            for _ in range(round(w / 110)):  # las grietas de lo que se seca
                a, b = r.uniform(x, x + w), r.uniform(y0, y1)
                rayas[oscuro] += f"M{a:.0f} {b:.0f}l{r.uniform(-16, 16):.0f} {r.uniform(18, 40):.0f}l{r.uniform(-18, 18):.0f} {r.uniform(14, 36):.0f}"
        elif grano == "facetas":
            lado = 92
            nx, ny = math.ceil(w / lado) + 1, math.ceil(h / lado) + 1
            p = {(i, j): (x + lado * i + r.uniform(-30, 30), y0 + lado * j + r.uniform(-28, 28) - 20) for i in range(-1, nx + 1) for j in range(-1, ny + 1)}
            caras = {}
            for i in range(-1, nx):
                for j in range(-1, ny):
                    q = [p[i, j], p[i + 1, j], p[i + 1, j + 1], p[i, j + 1]]
                    for tri in ((q[0], q[1], q[2]), (q[0], q[2], q[3])):
                        tono = r.choice((mezcla(base, claro, 0.55), base, mezcla(base, oscuro, 0.4), mezcla(base, oscuro, 0.75)))
                        caras[tono] = caras.get(tono, "") + "M" + "L".join(f"{a:.0f} {b:.0f}" for a, b in tri) + "Z"
                    rayas[oscuro] += f"M{q[0][0]:.0f} {q[0][1]:.0f}L{q[1][0]:.0f} {q[1][1]:.0f}M{q[0][0]:.0f} {q[0][1]:.0f}L{q[3][0]:.0f} {q[3][1]:.0f}"
            trazos.update(caras)
        else:  # olas
            for _ in range(round(area / 5200)):
                a, b, s = r.uniform(x, x + w), r.uniform(y0 + 10, y1), r.uniform(24, 64)
                rayas[r.choice(tonos)] += f"M{a:.0f} {b:.0f}q{s / 2:.0f} {-s / 5:.0f} {s:.0f} 0t{s:.0f} 0"
        dentro = "".join(f'<path fill="{c}" d="{d}" opacity="0.72"/>' for c, d in trazos.items() if d)
        dentro += "".join(f'<path fill="none" stroke="{c}" stroke-width="4" stroke-linecap="round" opacity="0.6" d="{d}"/>' for c, d in rayas.items() if d)
        sombra = self._degradado("sombra", '<stop offset="0" stop-color="#000" stop-opacity="0.42"/><stop offset="1" stop-color="#000" stop-opacity="0"/>',
                                 'x1="0" y1="0" x2="0" y2="1"')
        return (f'<path d="{todo}" fill="{base}"/><g clip-path="url(#{tapa})">{dentro}<rect x="{x:.0f}" y="{y0 - 6:.0f}" width="{w:.0f}" height="46" fill="{sombra}"/></g>'
                f'<path class="pst-filo-capa" d="{contorno}" stroke="{claro}"/>')
