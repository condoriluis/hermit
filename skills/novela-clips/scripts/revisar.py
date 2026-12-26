"""revisar.py — la novela antes de gastar créditos: su mundo, sus escenas, sus personajes y cuánto va a durar.

    python -I -B -X utf8 <skill>/scripts/revisar.py [--en <carpeta>] [--dura <segundos>]

Lee `elenco.json`, la tabla de `guion.md`, los `dialogos/` y el `ELENCO.md` del elenco. Un `elenco.json` mal escrito para
(sale con 1); lo demás son avisos: si el mundo es el de un video de al lado, si las escenas se repiten, si a un personaje se
le describe de dos maneras, si todas las escenas duran lo mismo y si las líneas no dan para lo que tiene que durar. Una novela de antes no tiene `mundo` ni falta
que le hace: sigue como estaba.
"""
import argparse
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import comun  # noqa: E402
import variedad  # noqa: E402
from capitulos import VOZ, rango  # noqa: E402
from momentos import palabras_de  # noqa: E402

# Lo que el montaje deja tras la última palabra (`MARGEN` de unir.py).
COLA = 0.35
# Dónde acaba el aspecto y empieza el sitio en el cuadro: «the pineapple woman in the green dress, on the right».
SITIO = re.compile(r",?\s+(?:on|at|to|in) the (?:far )?(?:left|right|cent(?:er|re)|middle|foreground|background|back|front)\b.*$", re.I)


def mal_escrito(datos: dict, propios: list[str]) -> list[str]:
    """Lo que para: un elenco o un mundo que no existen."""
    elencos = sorted(f.stem for f in (comun.SKILL / "elencos").glob("*.md"))
    fuera = [] if datos.get("elenco") in elencos else [f"elenco.json: `elenco` es {', '.join(elencos)}"]
    if "mundo" in datos and datos["mundo"] not in [*propios, "propio"]:
        fuera.append(f"elenco.json: `mundo` es {', '.join(propios)} o propio, no «{datos['mundo']}»")
    return fuera


def tabla(guion: str) -> list[dict[str, str]]:
    """Las filas de la tabla de escenas: la primera con las columnas Lugar y Plano, por su cabecera en minúsculas."""
    cabeza, filas = None, []
    for linea in guion.splitlines():
        if not linea.strip().startswith("|"):
            if filas:
                break
            cabeza = None
            continue
        celdas = [c.strip() for c in linea.strip().strip("|").split("|")]
        if cabeza is None:
            cabeza = [" ".join(palabras_de(c)) for c in celdas]
        elif {"lugar", "plano"} <= set(cabeza) and not re.fullmatch(r"[\s|:-]+", linea):
            filas.append(dict(zip(cabeza, celdas)))
    return filas


def escenas_iguales(filas: list[dict[str, str]]) -> list[str]:
    """Una novela de seis escenas o más cambia de lugar y de plano, y no pone tres seguidas iguales."""
    if len(filas) < 6:
        return []
    fuera = []
    for que, minimo in (("lugar", 2), ("plano", 3)):
        hay = {" ".join(palabras_de(f.get(que, ""))) for f in filas} - {""}
        if len(hay) < minimo:
            fuera.append(f"guion.md: {len(filas)} escenas con {len(hay)} {que}{'es' if que == 'lugar' else 's'}: lleva {minimo} o más distintos")
    pares = [(f.get("lugar", "").lower(), f.get("plano", "").lower()) for f in filas]
    for k in range(2, len(pares)):
        if pares[k] == pares[k - 1] == pares[k - 2]:
            fuera.append(f"guion.md: las escenas {k - 1} a {k + 1} llevan el mismo lugar y el mismo plano: cambia el plano de una")
            break
    return fuera


def aspectos(dialogos: list[tuple[str, list[dict]]], elenco: str) -> list[str]:
    """Cada personaje se describe igual en todos los clips, con la frase que lleva en ELENCO.md."""
    suyo: dict[str, dict[str, str]] = {}
    for escena, lineas in dialogos:
        for x in lineas:
            if isinstance(x, dict) and x.get("quien") and x.get("aspecto"):
                frase = " ".join(SITIO.sub("", str(x["aspecto"])).split())
                suyo.setdefault(str(x["quien"]), {}).setdefault(frase, escena)
    fuera, plano = [], " ".join(elenco.split()).lower()
    for quien, frases in suyo.items():
        if len(frases) > 1:
            fuera.append(f"{quien} se describe de {len(frases)} maneras: " + "; ".join(f"«{f}» en {e}" for f, e in frases.items())
                         + ". Copia igual la de ELENCO.md")
        elif elenco and (frase := next(iter(frases))).lower() not in plano:
            fuera.append(f"{quien}: ELENCO.md no lleva «{frase}», que es como lo nombran los clips")
    return fuera


def dura_una(texto: str) -> float:
    return min(comun.CLIP, comun.ARRANQUE + len(palabras_de(texto)) / VOZ + COLA)


def compas(dialogos: list[tuple[str, str]]) -> list[str]:
    """Seis escenas o más que duran todas lo mismo suenan a metrónomo."""
    duran = [dura_una(t) for _, t in dialogos]
    if len(duran) < 6 or max(duran) - min(duran) >= 1.5:
        return []
    return [f"las {len(duran)} escenas duran casi lo mismo ({min(duran):.1f} a {max(duran):.1f} s): deja corta la línea del golpe"]


def estimado(dialogos: list[tuple[str, str]]) -> float:
    """Los segundos que dejaría el montaje de esas líneas: un clip se corta tras su última palabra y no pasa de ocho."""
    return sum(dura_una(t) for _, t in dialogos)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--en", type=Path, default=Path.cwd(), help="la carpeta del proyecto")
    p.add_argument("--dura", type=float, help="los segundos que pidió el usuario")
    a = p.parse_args()
    proyecto = a.en.resolve()
    datos, propios = comun.elenco_de(proyecto), comun.mundos()
    if mal := mal_escrito(datos, propios):
        sys.exit("✗ " + "\n✗ ".join(mal))
    avisos = []
    if "mundo" in datos:
        ejes = {"mundo": (*propios, "propio")} if datos["mundo"] == "propio" else {"mundo": tuple(propios)}
        # Uno propio no se compara: cada uno es distinto y su descripción está en el guion.
        if datos["mundo"] != "propio":
            avisos += variedad.avisos(proyecto, "elenco.json", lambda d: {"aspecto": d.get("mundo")}, ejes)
    try:
        guion = (proyecto / "guion.md").read_text(encoding="utf-8-sig")
    except OSError:
        guion = ""
    avisos += escenas_iguales(tabla(guion))
    try:
        reparto = (proyecto.parent / "personajes" / "ELENCO.md").read_text(encoding="utf-8-sig")
    except OSError:
        reparto = ""
    archivos = sorted((proyecto / "dialogos").glob("esc-*.json"))
    lineas = [(f.stem, comun.leer_json(f, [])) for f in archivos]
    avisos += aspectos([(e, x) for e, x in lineas if isinstance(x, list)], reparto)
    dichos = [(f.stem, comun.linea_de(proyecto, f.stem)) for f in sorted((proyecto / "dialogos").glob("esc-*.txt"))]
    if dichos:
        avisos += compas(dichos)
        s, dura = estimado(dichos), rango({"dura": a.dura}, "corta")
        if not dura[0] <= s <= dura[1]:
            que = "alarga las líneas cortas o suma una escena" if s < dura[0] else "quita una escena o acorta sus líneas"
            avisos.append(f"las {len(dichos)} escenas dan unos {s:.0f} s y el video va de {dura[0]:.0f} a {dura[1]:.0f} s: {que} "
                          "ahora, que no cuesta")
    for x in avisos:
        print(f"· Aviso: {x}")
    if not avisos:
        print("✓ Sin avisos: mundo, escenas, personajes y duración")


if __name__ == "__main__":
    main()
