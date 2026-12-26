"""
Las fronteras del pasado y las zonas en disputa, de sus fuentes a los dos archivos de esta carpeta (LEEME.md):

    python -I -B -X utf8 convertir.py <cliopatria.geojson> <ne_50m_admin_0_breakaway_disputed_areas.geojson>

Solo se corre al traer una versión nueva de los datos, y necesita `shapely` (los estilos no). Cada trazo se simplifica a
0,15 grados y se redondea a 0,05: el mapa entero de hoy está a 1:50 000 000 y de cerca pide lo mismo. Las islas de menos de
0,1 grados cuadrados se quedan fuera, salvo si son todo el territorio.
"""
import gzip
import json
import sys
from pathlib import Path

from shapely.geometry import LinearRing, shape

AQUI = Path(__file__).resolve().parent
FINO, Q, CHICA = 0.15, 20, 0.1
# Sin entrar: la fuente no dice quién reclama Borneo del Norte, y el Alto Karabaj cambió de manos en 2023, después de ella.
FUERA = {"C04", "B38"}
NOMBRES = {"B89": "Crimea", "C02": "Donetsk", "C03": "Lugansk", "B20": "Norte de Chipre", "B04": "Valle de Samdu", "B07": "Aksai Chin",
           "B01": "Arunachal Pradesh"}
INGLES = {"B06": "Shaksgam Valley", "B19": "Western Sahara", "B20": "Northern Cyprus", "B29": "Kuril Islands", "C02": "Donetsk",
          "C03": "Luhansk", "B05": "Kashmir", "C01": "Junagadh"}


def simple(anillo, fino: float, q: int) -> tuple | None:
    """El anillo en enteros, desde su punto más bajo y sin repetir el primero: así dos iguales son el mismo."""
    puntos = [(round(x * q), round(y * q)) for x, y in LinearRing(anillo).simplify(fino).coords]
    fuera = [p for i, p in enumerate(puntos) if not i or p != puntos[i - 1]][:-1]
    if len(fuera) < 3:
        return None
    k = fuera.index(min(fuera))
    return tuple(fuera[k:] + fuera[:k])


def pasos(puntos: tuple) -> list[int]:
    """El primer punto y cuánto se mueve cada uno de los siguientes."""
    d = [*puntos[0]]
    for (x0, y0), (x1, y1) in zip(puntos, puntos[1:]):
        d += [x1 - x0, y1 - y0]
    return d


def guardar(nombre: str, datos: dict) -> None:
    texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (AQUI / nombre).write_bytes(gzip.compress(texto, 9, mtime=0))
    print(f"{nombre}: {(AQUI / nombre).stat().st_size / 1024:.0f} KB")


def pasado(archivo: str) -> None:
    lugar: dict[tuple, int] = {}
    anillos: list[list[int]] = []
    estados: dict[str, list] = {}
    for f in json.loads(Path(archivo).read_text(encoding="utf-8"))["features"]:
        p, g = f["properties"], shape(f["geometry"])
        trozos = [g] if g.geom_type == "Polygon" else list(g.geoms)
        grande = max(trozos, key=lambda t: t.area)
        poligonos = []
        for t in trozos:
            if t.area < CHICA and t is not grande:
                continue
            suyos = []
            for r in [t.exterior, *(h for h in t.interiors if shape({"type": "Polygon", "coordinates": [list(h.coords)]}).area > CHICA)]:
                s = simple(r.coords, FINO, Q) or (simple(r.coords, 0, Q) if r is t.exterior else None)
                if not s:
                    continue
                if s not in lugar:
                    lugar[s] = len(anillos)
                    anillos.append(pasos(s))
                suyos.append(lugar[s])
            if suyos:
                poligonos.append(suyos)
        if poligonos:
            estados.setdefault(p["Name"], []).append([p["FromYear"], p["ToYear"], poligonos])
    for tramos in estados.values():
        tramos.sort(key=lambda t: t[0])
    guardar("pasado.json.gz", {"q": Q, "anillos": anillos, "estados": dict(sorted(estados.items()))})


def disputas(archivo: str) -> None:
    fuera = []
    for f in json.loads(Path(archivo).read_text(encoding="utf-8"))["features"]:
        p = {k.upper(): v for k, v in f["properties"].items()}
        if p["BRK_A3"] in FUERA:
            continue
        g = f["geometry"]
        trozos = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        poligonos = [[pasos(s) for r in t if (s := simple(r, 0.02, 100))] for t in trozos]
        fuera.append({"id": p["BRK_A3"], "es": NOMBRES.get(p["BRK_A3"], p["NAME_ES"]), "en": INGLES.get(p["BRK_A3"], p["BRK_NAME"]),
                      "poligonos": [t for t in poligonos if t]})
    guardar("disputas.json.gz", {"q": 100, "zonas": fuera})


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    pasado(sys.argv[1])
    disputas(sys.argv[2])
