"""rotulos.py — dónde va cada nombre del mapa: pegado a su lugar, sin tapar a otro ni a lo fijo de la pantalla.

Un rótulo va con su lugar mientras la cámara se mueve, así que se comprueba en varios cuadros de su tramo. Se prueba cada
sitio alrededor, del más cercano al más lejano, sin pasar de un tope; al que queda separado la plantilla le dibuja una línea
hasta su lugar, que no cruza otro nombre ni otra línea. Si uno no cabe, se coloca antes que los demás y se vuelve a empezar;
si ni así caben todos, faltan los que menos importan. Todo sale de los datos, siempre igual.
"""
import math
import random

ANGULOS = (0, 180, 90, 270, 35, 145, 325, 215, 60, 120, 300, 240)
ENTRE = (15, 165, 345, 195, 48, 132, 312, 228, 75, 105, 285, 255)  # los de en medio, para un nombre con su línea
LEJOS = (0, 26, 40, 56, 74, 92, 110, 130)
TOPE = 0.115  # cuánto se separa un nombre de su lugar, del lado corto del cuadro: más lejos, se sitúa mal
HILO = 30  # desde qué separación una línea lo une a su lugar
AIRE = 8
SUAVE = 26  # hasta dónde se aparta un nombre para no pisar una línea

Caja = tuple[float, float, float, float]


def chocan(a: Caja, b: Caja, aire: float = AIRE) -> bool:
    return a[0] < b[0] + b[2] + aire and b[0] < a[0] + a[2] + aire and a[1] < b[1] + b[3] + aire and b[1] < a[1] + a[3] + aire


def dentro(a: Caja, b: Caja) -> bool:
    return a[0] >= b[0] and a[1] >= b[1] and a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3]


def hilo(r: dict, dx: float, dy: float) -> tuple[float, float] | None:
    """Dónde toca al nombre la línea que lo une a su lugar, contado desde el lugar; None si va pegado y no la lleva."""
    if r.get("centrado"):
        return None
    x, y = min(max(0, dx), dx + r["w"]), min(max(0, dy), dy + r["h"])
    return (x, y) if math.hypot(x, y) > r.get("radio", 0) + HILO else None


def _se_cruzan(a: tuple, b: tuple, c: tuple, d: tuple) -> bool:
    lado = lambda p, q, r: (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return lado(a, b, c) * lado(a, b, d) <= 0 and lado(c, d, a) * lado(c, d, b) <= 0 and chocan(
        (min(a[0], b[0]), min(a[1], b[1]), abs(a[0] - b[0]), abs(a[1] - b[1])), (min(c[0], d[0]), min(c[1], d[1]), abs(c[0] - d[0]), abs(c[1] - d[1])), 1)


def _corta(a: tuple, b: tuple, c: Caja, aire: float = 4) -> bool:
    """Si la línea de `a` a `b` pasa por una caja."""
    x0, y0, x1, y1 = c[0] - aire, c[1] - aire, c[0] + c[2] + aire, c[1] + c[3] + aire
    return x0 < a[0] < x1 and y0 < a[1] < y1 or _se_cruzan(a, b, (x0, y0), (x1, y1)) or _se_cruzan(a, b, (x0, y1), (x1, y0))


def _sitios(r: dict, hasta: float):
    """Los corrimientos de la esquina del rótulo desde su lugar, del más cercano al más lejano (`hasta`, en píxeles)."""
    w, h, punto = r["w"], r["h"], r.get("radio", 0)
    if r.get("pasa"):
        # Uno que se ve de paso va cerca o no va: con la cámara en marcha, nadie sigue una línea larga.
        hasta = min(hasta, 92)
    if r.get("centrado"):
        yield -w / 2, -h / 2
        for d in (30, 60, 100, 150, 210):
            if d > hasta:
                return
            for a in ANGULOS:
                yield -w / 2 + d * math.cos(math.radians(a)), -h / 2 + d * math.sin(math.radians(a))
        return
    for d in (x for x in LEJOS if x <= hasta):
        for a in (*ANGULOS, *ENTRE) if d > SUAVE else ANGULOS:
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            q = punto + 8 + d
            # Pegado por el lado que mira al lugar.
            yield c * q + (0 if c > 0.4 else -w if c < -0.4 else -w / 2), s * q + (0 if s > 0.4 else -h if s < -0.4 else -h / 2)


def _cerca(r: dict, p: tuple, puntos: list) -> list:
    """Los puntos de una línea que un rótulo puesto cerca de su lugar podría pisar."""
    lx, ly = r["w"] + SUAVE + 40, r["h"] + SUAVE + 40
    return [q for q in puntos if abs(q[0] - p[0]) < lx and abs(q[1] - p[1]) < ly]


def _elige(r: dict, puestos: list[dict], donde, libre: Caja, quietos: dict, pisa: dict, puntos: dict, hasta: float) -> tuple[float, float] | None:
    """El sitio de un rótulo: el más cercano que no pisa una línea; si todos la pisan, el que menos la tapa sin irse lejos."""
    otros = {f: [(donde(f, o["p"]), o) for o in puestos if o["f0"] <= f < o["f1"]] for f in r["cuadros"]}
    hilos = {f: [((x, y), (x + h[0], y + h[1])) for (x, y), o in v if (h := hilo(o, o["dx"], o["dy"]))] for f, v in otros.items()}
    otros = {f: [(x + o["dx"], y + o["dy"], o["w"], o["h"]) for (x, y), o in v] for f, v in otros.items()}

    def cabe(dx: float, dy: float) -> bool:
        suyo = hilo(r, dx, dy)
        for f in r["cuadros"]:
            x, y = r["pixeles"][f]
            c = (x + dx, y + dy, r["w"], r["h"])
            if not dentro(c, libre) or any(chocan(c, e, 4) for e in quietos[f]) or any(chocan(c, o) for o in otros[f]):
                return False
            if any(_corta(a, b, c) for a, b in hilos[f]):
                return False
            if suyo:
                p, q = (x, y), (x + suyo[0], y + suyo[1])
                if any(_corta(p, q, o) for o in otros[f] + puntos[f]) or any(_se_cruzan(p, q, a, b) for a, b in hilos[f]):
                    return False
        return True

    def tapa(dx: float, dy: float) -> int:
        n = 0
        for f, puntos in pisa.items():
            x, y = r["pixeles"][f][0] + dx - 4, r["pixeles"][f][1] + dy - 4
            n += sum(x < px < x + r["w"] + 8 and y < py < y + r["h"] + 8 for px, py in puntos)
        return n

    if not any(pisa.values()):
        return next((q for q in _sitios(r, hasta) if cabe(*q)), None)
    cerca = [(tapa(*q), i, q) for i, q in enumerate(_sitios(r, min(SUAVE, hasta))) if cabe(*q)]
    if cerca:
        return min(cerca)[2]
    return next((q for q in _sitios(r, hasta) if cabe(*q)), None)


def _a_la_vez(rotulos: list[dict]) -> list[list[dict]]:
    """Los rótulos por grupos que coinciden en pantalla: los de momentos distintos no se estorban."""
    grupos: list[list[dict]] = []
    hasta = -1
    for r in sorted(rotulos, key=lambda r: r["f0"]):
        if r["f0"] >= hasta:
            grupos.append([])
        grupos[-1].append(r)
        hasta = max(hasta, r["f1"])
    return grupos


def coloca(rotulos: list[dict], donde, libre: Caja, fijos: list[tuple[int, int, Caja]], pasan=lambda f: [], rayas=lambda f: [], tope: float = 108, vueltas: int = 80) -> list[dict]:
    """Le pone `dx` y `dy` a cada rótulo y devuelve los que no caben. Un rótulo: `{f0, f1, p, w, h, radio}`; `donde(f, p)`
    es el píxel de un punto del plano en un cuadro; `fijos`, las cajas de la pantalla con su tramo; `pasan`, las de quien viaja; `rayas`, los puntos de las líneas del mapa en un
    cuadro: si hay sitio cerca, el nombre no las pisa, y si no, va encima; `tope`, lo más que un nombre se separa de su lugar,
    en píxeles. Si no caben todos, falta lo que menos pesa, por `importa` (10 si no lo dice): primero se salva
    el que más, y luego lo que más sume."""
    for r in rotulos:
        n = max(1, min(16, (r["f1"] - r["f0"]) // 8))
        r["cuadros"] = sorted({round(r["f0"] + (r["f1"] - 1 - r["f0"]) * i / n) for i in range(n + 1)})
        r["pixeles"] = {f: donde(f, r["p"]) for f in r["cuadros"]}
    # Los puntos de los demás tampoco se tapan.
    def estorbos(r: dict, f: int) -> list[Caja]:
        fuera = [c for a, b, c in fijos if a <= f < b] + pasan(f)
        for o in rotulos:
            if o is not r and o["f0"] <= f < o["f1"] and o.get("radio"):
                x, y = donde(f, o["p"])
                q = o["radio"]
                fuera.append((x - q, y - q, 2 * q, 2 * q))
        return fuera

    def puntos(r: dict, f: int) -> list[Caja]:
        """Los lugares de los demás, que una línea no pisa: parecería la suya. Uno pegado al propio no cuenta."""
        x, y = r["pixeles"][f]
        van = [donde(f, o["p"]) for o in rotulos if o is not r and o["f0"] <= f < o["f1"] and "pin" in o]
        return [(a - 8, b - 8, 16, 16) for a, b in van if math.hypot(a - x, b - y) > 22]

    quietos = {id(r): {f: estorbos(r, f) for f in r["cuadros"]} for r in rotulos}
    pisa = {id(r): {f: _cerca(r, r["pixeles"][f], rayas(f)) for f in r["cuadros"]} for r in rotulos if not r.get("centrado")}
    ajenos = {id(r): {f: puntos(r, f) for f in r["cuadros"]} for r in rotulos}
    importa = lambda r: r.get("importa", 10)

    def tanda(orden: list[dict]) -> tuple[dict, list[dict]]:
        """Coloca los rótulos en ese orden: el sitio de cada uno y los que no caben."""
        puestos: list[dict] = []
        fallan = []
        for r in orden:
            sitio = _elige(r, puestos, donde, libre, quietos[id(r)], pisa.get(id(r), {}), ajenos[id(r)], tope - 8 - min(r.get("radio", 0), HILO))
            if sitio:
                r["dx"], r["dy"] = round(sitio[0], 1), round(sitio[1], 1)
                puestos.append(r)
            else:
                fallan.append(r)
        return {id(r): (r["dx"], r["dy"]) for r in puestos}, fallan

    sitio: dict = {}
    fuera: list[dict] = []
    for juntos in _a_la_vez(rotulos):
        orden = sorted(juntos, key=lambda r: (-r.get("pesa", 0), -r["w"] * r["h"]))
        mejor: tuple[tuple, dict, list] | None = None
        for n in range(vueltas):
            if n >= vueltas // 4:
                # Moviendo a los que fallan no cupieron todos: se prueban otros órdenes, siempre los mismos.
                azar = random.Random(n)
                orden = sorted(juntos, key=lambda r: (-r.get("pesa", 0), -importa(r) - 3 * azar.random()))
            sitios, fallan = tanda(orden)
            obligados = [r for r in fallan if not r.get("opcional")]
            falta = max(map(importa, obligados), default=0), sum(map(importa, obligados))
            if mejor is None or falta < mejor[0]:
                mejor = falta, sitios, fallan
            if not obligados:
                break
            orden = obligados + [r for r in orden if r not in obligados]
        sitio |= mejor[1]
        fuera += mejor[2]
    for r in rotulos:
        if id(r) in sitio:
            r["dx"], r["dy"] = sitio[id(r)]
        else:
            # Sin sitio no se dibuja: el de una vuelta que no valió taparía a otro.
            r.pop("dx", None), r.pop("dy", None)
    return fuera
