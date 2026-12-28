"""pasado.py — las formas de los territorios: las fronteras de otro tiempo, los países de hoy y las zonas en disputa.

    python -I -B -X utf8 <skill>/components/pasado.py <parte del nombre>       qué estados hay con ese nombre y en qué años

Las de otro tiempo son de Cliopatria (Seshat Global History Databank, CC BY 4.0; `../assets/fronteras/LEEME.md`), con los
nombres en inglés y los años de antes de Cristo en negativo. Son aproximadas, y en pantalla se dice. Una forma es una lista
de polígonos; cada polígono, el anillo de afuera y sus huecos, de (lon, lat).
"""
import gzip
import json
import sys
from functools import lru_cache
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: hacer.py importa este
import mundo  # noqa: E402
import proyeccion  # noqa: E402

CARPETA = Path(__file__).resolve().parent.parent / "assets" / "fronteras"


@lru_cache(maxsize=1)
def _pasado() -> dict:
    return json.loads(gzip.decompress((CARPETA / "pasado.json.gz").read_bytes()))


@lru_cache(maxsize=1)
def disputas() -> list[dict]:
    """Las zonas en disputa de hoy: `{id, es, en, poligonos}`."""
    d = json.loads(gzip.decompress((CARPETA / "disputas.json.gz").read_bytes()))
    return [{**z, "poligonos": [[proyeccion.desenrolla(r, d["q"]) for r in p] for p in z["poligonos"]]} for z in d["zonas"]]


def en_disputa(lon: float, lat: float) -> dict | None:
    """La zona en disputa donde cae un lugar, o None."""
    return next((z for z in disputas() if any(mundo.dentro(lon, lat, p[0]) for p in z["poligonos"])), None)


def nombres() -> list[str]:
    return list(_pasado()["estados"])


def busca(texto: str) -> list[tuple[str, int, int]]:
    """Los estados cuyo nombre lleva ese texto, con su primer y su último año."""
    t = texto.lower()
    return [(n, e[0][0], max(x[1] for x in e)) for n, e in _pasado()["estados"].items() if t in n.lower()]


def lista(nombre: str | list[str]) -> list[str]:
    return nombre if isinstance(nombre, list) else [nombre]


def etapas(nombre: str | list[str], desde: int, hasta: int) -> list[tuple[int, list]]:
    """Cada forma que tuvo un estado entre esos años: (el año desde el que vale, su forma). La primera es la que tenía en
    `desde`, o la primera que hay. Vacía si no existía en esos años. Con varios nombres, uno sigue donde acaba el anterior."""
    d = _pasado()
    fuera: list[tuple[int, list]] = []
    antes = None
    suyas: list = []
    for n in lista(nombre):
        ultimo = max((b for _, b, _ in suyas), default=None)
        suyas += [(max(a, ultimo + 1), b, p) if ultimo is not None else (a, b, p) for a, b, p in d["estados"].get(n, []) if ultimo is None or b > ultimo]
    for a, b, poligonos in suyas:
        if b < desde or a > hasta or poligonos == antes:
            continue
        antes = poligonos
        fuera.append((max(a, desde), [[proyeccion.desenrolla(d["anillos"][i], d["q"]) for i in p] for p in poligonos]))
    return fuera


def hoy(codigos: list[str]) -> list:
    """La forma de unos países de hoy, por su código de dos letras."""
    return [p for pais in mundo.paises() if pais.iso in codigos for p in pais.poligonos]


def codigos() -> set[str]:
    return {p.iso for p in mundo.paises() if p.iso}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    hay = busca(sys.argv[1])
    print("\n".join(f"{n}: de {a} a {b}" for n, a, b in hay) or f"✗ Ningún estado lleva «{sys.argv[1]}» (los nombres están en inglés)")
