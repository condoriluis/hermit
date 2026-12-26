"""rotulos.py — dónde va cada nombre del mapa: pegado a su lugar, sin tapar a otro ni a lo fijo de la pantalla.

Un rótulo va con su lugar mientras la cámara se mueve, así que se comprueba en varios cuadros de su tramo. Se prueba cada
sitio alrededor, del más cercano al más lejano; al que queda lejos la plantilla le dibuja una línea hasta su lugar. Si uno
no cabe, se coloca antes que los demás y se vuelve a empezar.
"""
import math

ANGULOS = (0, 180, 90, 270, 35, 145, 325, 215, 60, 120, 300, 240)
LEJOS = (0, 26, 56, 92, 136, 190, 250, 320)
AIRE = 8
SUAVE = 26  # hasta dónde se aparta un nombre para no pisar una línea

Caja = tuple[float, float, float, float]


def chocan(a: Caja, b: Caja, aire: float = AIRE) -> bool:
    return a[0] < b[0] + b[2] + aire and b[0] < a[0] + a[2] + aire and a[1] < b[1] + b[3] + aire and b[1] < a[1] + a[3] + aire


def dentro(a: Caja, b: Caja) -> bool:
    return a[0] >= b[0] and a[1] >= b[1] and a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3]


def _sitios(r: dict, hasta: float = LEJOS[-1]):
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
        for a in ANGULOS:
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            q = punto + 8 + d
            # Pegado por el lado que mira al lugar.
            yield c * q + (0 if c > 0.4 else -w if c < -0.4 else -w / 2), s * q + (0 if s > 0.4 else -h if s < -0.4 else -h / 2)


def _cerca(r: dict, p: tuple, puntos: list) -> list:
    """Los puntos de una línea que un rótulo puesto cerca de su lugar podría pisar."""
    lx, ly = r["w"] + SUAVE + 40, r["h"] + SUAVE + 40
    return [q for q in puntos if abs(q[0] - p[0]) < lx and abs(q[1] - p[1]) < ly]


def _elige(r: dict, puestos: list[dict], donde, libre: Caja, quietos: dict, pisa: dict) -> tuple[float, float] | None:
    """El sitio de un rótulo: el más cercano que no pisa una línea; si todos la pisan, el que menos la tapa sin irse lejos."""
    otros = {f: [(donde(f, o["p"]), o) for o in puestos if o["f0"] <= f < o["f1"]] for f in r["cuadros"]}
    otros = {f: [(x + o["dx"], y + o["dy"], o["w"], o["h"]) for (x, y), o in v] for f, v in otros.items()}

    def cabe(dx: float, dy: float) -> bool:
        for f in r["cuadros"]:
            x, y = r["pixeles"][f]
            c = (x + dx, y + dy, r["w"], r["h"])
            if not dentro(c, libre) or any(chocan(c, e, 4) for e in quietos[f]) or any(chocan(c, o) for o in otros[f]):
                return False
        return True

    def tapa(dx: float, dy: float) -> int:
        n = 0
        for f, puntos in pisa.items():
            x, y = r["pixeles"][f][0] + dx - 4, r["pixeles"][f][1] + dy - 4
            n += sum(x < px < x + r["w"] + 8 and y < py < y + r["h"] + 8 for px, py in puntos)
        return n

    if not any(pisa.values()):
        return next((q for q in _sitios(r) if cabe(*q)), None)
    cerca = [(tapa(*q), i, q) for i, q in enumerate(_sitios(r, SUAVE)) if cabe(*q)]
    if cerca:
        return min(cerca)[2]
    return next((q for q in _sitios(r) if cabe(*q)), None)


def coloca(rotulos: list[dict], donde, libre: Caja, fijos: list[tuple[int, int, Caja]], pasan=lambda f: [], rayas=lambda f: [], vueltas: int = 14) -> list[dict]:
    """Le pone `dx` y `dy` a cada rótulo y devuelve los que no caben. Un rótulo: `{f0, f1, p, w, h, radio}`; `donde(f, p)`
    es el píxel de un punto del plano en un cuadro; `fijos`, las cajas de la pantalla con su tramo; `pasan`, las de quien viaja; `rayas`, los puntos de las líneas del mapa en un
    cuadro: si hay sitio cerca, el nombre no las pisa, y si no, va encima."""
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

    quietos = {id(r): {f: estorbos(r, f) for f in r["cuadros"]} for r in rotulos}
    pisa = {id(r): {f: _cerca(r, r["pixeles"][f], rayas(f)) for f in r["cuadros"]} for r in rotulos if not r.get("centrado")}
    orden = sorted(rotulos, key=lambda r: (-r.get("pesa", 0), -r["w"] * r["h"]))
    mejor: tuple[int, dict, list] | None = None
    for _ in range(vueltas):
        puestos: list[dict] = []
        fallan = []
        for r in orden:
            sitio = _elige(r, puestos, donde, libre, quietos[id(r)], pisa.get(id(r), {}))
            if sitio:
                r["dx"], r["dy"] = round(sitio[0], 1), round(sitio[1], 1)
                puestos.append(r)
            else:
                fallan.append(r)
        obligados = [r for r in fallan if not r.get("opcional")]
        if mejor is None or len(obligados) < mejor[0]:
            mejor = len(obligados), {id(r): (r["dx"], r["dy"]) for r in puestos}, fallan
        if not obligados:
            break
        orden = obligados + [r for r in orden if r not in obligados]
    _, sitio, fallan = mejor or (0, {}, [])
    for r in rotulos:
        if id(r) in sitio:
            r["dx"], r["dy"] = sitio[id(r)]
        else:
            # Sin sitio no se dibuja: el de una vuelta que no valió taparía a otro.
            r.pop("dx", None), r.pop("dy", None)
    return fallan
