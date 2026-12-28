"""formas.py — las formas de un video en el plano, listas para dibujar: `src/geometria.json`.

Las costas y las fronteras de hoy (solo lo que la cámara llega a ver), las zonas en disputa y cada forma de cada territorio,
una sola vez aunque salga en veinte momentos. También cuenta cómo pasa un territorio de una forma a otra (`cambio`).
"""
import itertools
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa el director
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import mundo  # noqa: E402
import proyeccion  # noqa: E402
import pasado  # noqa: E402
import plano  # noqa: E402

# Los enteros de geometria.json, por grado.
Q = 100
# Al sur de esta latitud solo está la Antártida.
POLO = -60.0


def al_plano(anillo: list, cerca: float) -> list:
    """Un anillo de (lon, lat) en el plano, entero de un lado de los 180 grados y por la vuelta que queda junto a `cerca`."""
    r = mundo.seguido(anillo)
    # El fondo de la Antártida baja hasta donde no se ve: un mapa Mercator no llega al polo.
    ps = [(x, -420.0 if y < -84 else proyeccion.mercator(y)) for x, y in r]
    a, _, b, _ = plano.recuadro(ps)
    corre = 360 * round((cerca - (a + b) / 2) / 360)
    return [(x + corre, y) for x, y in ps]


def llana(ps: list) -> list[int]:
    """Los puntos como van en geometria.json: el primero y cuánto se mueve cada uno de los siguientes."""
    fuera, x, y = [], 0, 0
    for a, b in ps:
        i, j = round(a * Q), round(b * Q)
        if not fuera or i != x or j != y:
            fuera += [i - x, j - y]
        x, y = i, j
    return fuera


class Formas:
    def __init__(self):
        self.lista: list[list] = []  # cada forma: sus polígonos, cada uno con sus anillos en el plano
        self._de: dict = {}
        self.antiguas: set[int] = set()  # las de otro tiempo: sus cortes rectos los suaviza la plantilla

    def antigua(self, poligonos: list, si: bool, cerca: float | None = None) -> int:
        """Como `pon`, y si es de otro tiempo lo apunta."""
        n = self.pon(poligonos, cerca)
        if si:
            self.antiguas.add(n)
        return n

    def pon(self, poligonos: list, cerca: float | None = None) -> int:
        """El número de una forma. Todos sus polígonos quedan del lado del mundo del más grande."""
        clave = tuple(tuple(tuple(map(tuple, r)) for r in p) for p in poligonos)
        if clave in self._de:
            return self._de[clave]
        if cerca is None:
            grande = max(poligonos, key=lambda p: plano.area(p[0]))
            xs = [x for x, _ in mundo.seguido(grande[0])]
            cerca = (min(xs) + max(xs)) / 2
        forma = []
        for p in poligonos:
            fuera = al_plano(p[0], cerca)
            centro = sum(x for x, _ in fuera) / len(fuera)
            forma.append([fuera, *(al_plano(h, centro) for h in p[1:])])
        self._de[clave] = len(self.lista)
        self.lista.append(forma)
        return self._de[clave]

    def cerca_de(self, n: int) -> float:
        """La x del centro del polígono más grande de una forma."""
        a, _, b, _ = plano.recuadro(max((p[0] for p in self.lista[n]), key=lambda r: abs(sum(u[0] * v[1] - v[0] * u[1] for u, v in zip(r, r[1:] + r[:1])))))
        return (a + b) / 2

    def puntos(self, n: int) -> list:
        """Los puntos que la cámara encuadra: los de los trozos que cuentan, no los de un islote a medio mundo."""
        cajas = [plano.recuadro(p[0]) for p in self.lista[n]]
        tam = [(c[2] - c[0]) * (c[3] - c[1]) for c in cajas]
        return [q for p, t in zip(self.lista[n], tam) if t >= max(tam) * 0.02 for q in p[0]]


def _celdas(rejilla: plano.Rejilla, forma: list) -> list[set]:
    """Las celdas de cada polígono; el que es más chico que una, la suya."""
    return [rejilla.celdas(p) or {rejilla.de((sum(x for x, _ in p[0]) / len(p[0]), sum(y for _, y in p[0]) / len(p[0])))} for p in forma]


def _semillas(rejilla, trozos: list[set], base: set) -> list[int]:
    """De dónde crece cada trozo que no toca `base`: de su punto más adentro."""
    fuera = []
    for t in trozos:
        if t & base:
            continue
        if len(t) < 4:
            fuera.append(min(t))
            continue
        d = rejilla.lejos(set(range(rejilla.w * rejilla.h)) - t)
        fuera.append(max(t, key=lambda c: (d[c], -c)))
    return fuera


def cambio(a: list | None, b: list, n: int = 96) -> dict:
    """Cómo se pasa de la forma `a` (None: no estaba) a la `b`: lo ganado crece desde lo que había y lo perdido se retira.
    `sube` y `baja` llevan desde dónde (`semillas`, para los trozos sueltos) y hasta dónde (`r`, en grados del plano)."""
    todos = [q for f in (a or [], b) for p in f for q in p[0]]
    rejilla = plano.Rejilla(plano.recuadro(todos), n)
    ca, cb = _celdas(rejilla, a or []), _celdas(rejilla, b)
    ta, tb = set().union(*ca), set().union(*cb)

    def lado(trozos: list[set], de: set, base: set) -> dict:
        nuevas = de - base
        if not nuevas:
            return {"semillas": [], "r": 0}
        sem = _semillas(rejilla, trozos, base)
        d = rejilla.lejos(base | set(sem))
        return {"semillas": [[round(v, 3) for v in rejilla.sitio(c)] for c in sem], "r": round(max(d[c] for c in nuevas) + 2.5 * rejilla.paso, 3)}

    pesa = lambda cs: sum(1 / math.cosh(math.radians(rejilla.sitio(c)[1])) ** 2 for c in cs)
    grande = max(pesa(ta), pesa(tb), 1e-9)
    return {"sube": lado(cb, tb, ta), "baja": lado(ca, ta, tb), "cuanto": pesa(ta ^ tb) / grande}


def adentros(formas: list[list]) -> list[tuple[float, float]]:
    """Los puntos bien adentro de lo que comparten todas esas formas (de la última, si no comparten nada): ahí va el nombre. En su
    trozo más grande: los lejanos no cuentan. De los sitios holgados, el más cercano al centro de su área: el nombre de un
    imperio no va en su provincia más ancha."""
    grande = max(formas[-1], key=lambda p: plano.area([(x, plano.latitud(y)) for x, y in p[0]]))
    rejilla = plano.Rejilla(plano.recuadro(grande[0]), 90)
    cs = [set().union(*_celdas(rejilla, f)) for f in formas]
    comun = set.intersection(*cs) or cs[-1]
    d = rejilla.lejos(set(range(rejilla.w * rejilla.h)) - comun)
    holgado = max(d[c] for c in comun) * 0.6
    cx, cy = sum(c % rejilla.w for c in comun) / len(comun), sum(c // rejilla.w for c in comun) / len(comun)
    lejos = lambda c: ((c % rejilla.w - cx) ** 2 + (c // rejilla.w - cy) ** 2, c)
    primero, *otros = sorted((c for c in comun if d[c] >= holgado), key=lejos)
    # Los demás, de cinco en cinco celdas: para cuando el primero queda fuera del cuadro.
    return [rejilla.sitio(c) for c in [primero, *(c for c in otros if c % rejilla.w % 5 == 2 and c // rejilla.w % 5 == 2)]]


def adentro(formas: list[list]) -> tuple[float, float]:
    return adentros(formas)[0]


def visto(cams: list, ancho: int, alto: int) -> list[tuple[float, float, float, float]]:
    """Lo que la cámara llega a ver, a trozos: un recuadro del plano cada medio segundo, con su aire."""
    fuera = []
    for x, y, s, t in cams[::15]:
        # Inclinado, arriba se ve más lejos.
        k = 1 + 1.6 * math.sin(t)
        w, h = ancho / 2 / s * k * 1.08, alto / 2 / s * k * 1.08
        fuera.append((x - w, y - h, x + w, y + h))
    return fuera


def fondo(cams: list, ancho: int, alto: int, hoy: bool, sur: float = 0.0) -> dict:
    """La tierra, las costas, las fronteras de hoy y las disputas que se ven, con el detalle que pide lo más cerca que se
    acerca la cámara. La Antártida, solo si lo que se cuenta baja hasta ella (`sur`, su latitud): Mercator la estira hasta
    llenar medio cuadro, y ahí no dice nada."""
    cajas = visto(cams, ancho, alto)
    fino = 0.45 / max(c[2] for c in cams)

    def se_ve(r: tuple) -> bool:
        return any(a[0] < r[2] + v and r[0] + v < a[2] and a[1] < r[3] and r[1] < a[3] for a in cajas for v in (-720, -360, 0, 360, 720))

    def traza(ps: list) -> list | None:
        if sur > POLO and max(y for _, y in ps) < POLO:
            return None
        q = al_plano(ps, 0.0)
        return llana(proyeccion.adelgaza(q, fino)) if se_ve(plano.recuadro(q)) else None

    costas, fronteras = proyeccion.trazos()
    # Pasado el borde del plano no hay costa que dibujar: solo las rayas del corte de la Antártida.
    costas = [t for l in costas for polo, g in itertools.groupby(l, key=lambda p: p[1] < -83) if not polo and len(t := list(g)) > 1]
    lista = lambda ls: [t for l in ls if (t := traza(l))]
    zonas = [{"id": z["id"], "poligonos": [[llana(al_plano(r, sum(x for x, _ in p[0]) / len(p[0]))) for r in p] for p in z["poligonos"]]} for z in pasado.disputas()] if hoy else []
    # Un anillo de la tierra va entero: a trozos, el relleno no cerraría. Y sin adelgazar más que su costa, que va encima.
    return {"q": Q, "tierra": [t for p in mundo.paises() for pol in p.poligonos for r in pol if (t := traza(r))],
            "costas": lista(costas), "fronteras": lista(fronteras) if hoy else [], "disputas": zonas}
