"""guion.py — `guion.md` por partes, para un estilo que cuenta su historia en unas fijas (`## Pregunta`, `## Causa`…).

    PARTES = {"pregunta": "Pregunta", "cambio": "Cambio", "causa": "Causa", "huella": "Huella"}
    partes, errores = leer_partes(PROYECTO, PARTES)     # la primera abre, la última cierra y las de en medio van como quieran
    errores += abre_con_pregunta(partes) + largo_mal(partes, version, (65, 90))
    lugares = donde_entra(momentos, palabras(partes))   # en qué palabra entra cada momento
    escenas, subs, total = parejo(lugares, palabras(partes))     # sus tiempos, sin voz todavía

Los errores van sin el nombre del archivo: quien revisa los junta por archivo. Se estima a `VOZ` palabras por segundo.
"""
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from capitulos import VOZ  # noqa: E402
from capitulos import palabras as cuantas  # noqa: E402
from momentos import busca, palabras_de  # noqa: E402

# En tres segundos se dicen nueve palabras; hasta estas se espera por la pregunta.
PREGUNTA = 12


def leer_partes(proyecto: Path, partes: dict[str, str]) -> tuple[list[dict], list[str]]:
    """Lo que se dice, por partes: `[{"parte", "texto"}]`, y lo que falla de su forma. `partes`: cada una, sin acentos ni
    mayúsculas, y su nombre."""
    archivo = Path(proyecto) / "guion.md"
    if not archivo.exists():
        return [], ["falta en la raíz del proyecto"]
    primera, *_, ultima = partes
    leidas: list[dict] = []
    errores = []
    for linea in archivo.read_text(encoding="utf-8-sig").splitlines():
        s = linea.strip()
        if m := re.match(r"##\s+(.+)$", s):
            n = " ".join(palabras_de(m[1]))
            if n not in partes:
                errores.append(f"«{m[1]}» no es una parte: van {', '.join(f'## {x}' for x in partes.values())}")
            leidas.append({"parte": n, "texto": ""})
        elif s and not s.startswith(("#", "**")):
            if leidas:
                leidas[-1]["texto"] = f"{leidas[-1]['texto']} {s}".strip()
            else:
                errores.append(f"hay texto antes de `## {partes[primera]}`")
    if not errores:
        orden = [p["parte"] for p in leidas]
        if faltan := [nombre for k, nombre in partes.items() if k not in orden]:
            errores.append(f"le falta {', '.join(f'## {f}' for f in faltan)}")
        elif orden[0] != primera or orden[-1] != ultima:
            errores.append(f"empieza por ## {partes[primera]} y acaba en ## {partes[ultima]}")
    return leidas, errores


def palabras(partes: list[dict]) -> list[str]:
    """Todo lo que se dice, palabra por palabra, como lo compara `momentos.py`."""
    return palabras_de(" ".join(p["texto"] for p in partes))


def frases(partes: list[dict]) -> list[str]:
    return [f.strip() for p in partes for f in re.split(r"(?<=[.?!…])\s+", p["texto"]) if palabras_de(f)]


def abre_con_pregunta(partes: list[dict]) -> list[str]:
    """La primera frase es la pregunta que el video contesta, y se dice en tres segundos."""
    if not (dichas := frases(partes)):
        return ["vacío"]
    if "?" not in dichas[0]:
        return [f"la primera frase es la pregunta del video, y «{dichas[0][:60]}» no pregunta nada"]
    n = len(palabras_de(dichas[0]))
    return [f"la pregunta tiene {n} palabras: en tres segundos se dicen 9 (hasta {PREGUNTA})"] if n > PREGUNTA else []


def largo_mal(partes: list[dict], version: str, dura: tuple[float, float]) -> list[str]:
    """Si el guion se aleja de lo que dura su versión, con el margen de una voz que lee más despacio o más deprisa."""
    n = len(palabras(partes))
    if not n or dura[0] * 0.85 <= n / VOZ <= dura[1] * 1.12:
        return []
    menos, mas = cuantas(dura)
    return [f"{n} palabras son unos {n / VOZ:.0f} s, y la {version} dura de {dura[0]:.0f} a {dura[1]:.0f}: van de {menos} a {mas} palabras"]


def donde_entra(momentos: list[dict], dichas: list[str]) -> list[int]:
    """En qué palabra del guion entra cada momento, el primero en 0; vacía si alguna no está (lo dice `momentos.anclar`)."""
    fuera, va = [], 0
    for mo in momentos:
        i = busca(dichas, mo["palabra"], int(mo.get("vez") or 1), 0 if mo.get("vez") else va)
        if i < 0:
            return []
        fuera.append(i)
        va = i + 1
    return [0, *fuera[1:]]


def parejo(lugares: list[int], dichas: list[str]) -> tuple[list[dict], list[tuple[float, float, str]], float]:
    """Los tiempos de cada momento, los subtítulos y el total como si la voz leyera parejo: para revisar sin ella."""
    escenas = [{"t0": a / VOZ, "t1": b / VOZ} for a, b in zip(lugares, [*lugares[1:], len(dichas)])]
    return escenas, [(i / VOZ, (i + 1) / VOZ, w) for i, w in enumerate(dichas)], len(dichas) / VOZ
