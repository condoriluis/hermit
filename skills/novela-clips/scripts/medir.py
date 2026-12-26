"""medir.py — cuánto dura la novela ya terminada, y qué le falta o le sobra. No genera ni cambia nada.

    python -I -B -X utf8 <skill>/scripts/medir.py out/<estilo>-<nombre>.mp4 [--dura <segundos>]

Mide el archivo, con su portada. Sin `--dura`, contra los 65 a 90 s de un corto; con ella, lo que pidió el usuario, más o
menos un 15 %. Si no cuadra, dice cuántos segundos faltan o sobran, cuántos clips son y qué escenas quedaron más cortas, y
sale con 1. Un clip nuevo gasta créditos: se propone al usuario y se espera su respuesta.

Mira además el montaje y avisa si la primera voz tarda, si un corte parte una palabra, si todos los planos duran lo mismo y si una escena suena muy por encima
o por debajo de las demás, con el volumen que la iguala. No cambia nada: se pone con `trim` y `setVolume`.
"""
import argparse
import math
import re
import statistics
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import comun  # noqa: E402
import unir  # noqa: E402
import larga  # noqa: E402
from capitulos import rango  # noqa: E402
from monetizar import medir  # noqa: E402


def escenas(proyecto: Path) -> list[tuple[str, float]]:
    """Cuánto dejó el montaje de cada escena, según `revision/transcripcion.txt`."""
    try:
        texto = (proyecto / "revision" / "transcripcion.txt").read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return []
    return [(m[1], float(m[3]) - float(m[2])) for m in re.finditer(r"^(\S+).*? \((\d+\.\d)-(\d+\.\d) s, de ", texto, re.M)]


def informe(total: float, dura: tuple[float, float], hay: list[tuple[str, float]]) -> list[str]:
    """Lo que no cuadra, o nada."""
    s = round(total, 2)
    if dura[0] <= s <= dura[1]:
        return []
    va = f"dura {s:.1f} s y va de {dura[0]:.0f} a {dura[1]:.0f} s"
    if s > dura[1]:
        return [f"{va}: sobran {s - dura[1]:.1f} s.",
                "Se arregla sin gastar: quita la escena que menos cuenta, o acórtala, en el Editor o con el MCP `editor`."]
    faltan = dura[0] - s
    media = sum(d for _, d in hay) / len(hay) if hay else comun.CLIP
    clips = math.ceil(faltan / max(media, 1))
    fuera = [f"{va}: faltan {faltan:.1f} s, " + ("un clip más." if clips == 1 else f"unos {clips} clips más.")]
    if hay:
        cortas = sorted(hay, key=lambda x: x[1])[:3]
        fuera.append("Las escenas que menos dejaron: " + ", ".join(f"{n} ({d:.1f} s)" for n, d in cortas) + ".")
    fuera.append("Cada clip gasta créditos: dile al usuario cuánto falta y qué escena añadirías, y no pidas ninguno hasta que diga "
                 "que sí. No alargues con silencio ni con escenas repetidas.")
    return fuera


# Desde cuántos dB de diferencia con las demás se nota que una escena suena más o menos.
SALTO = 4


# Desde cuándo tarda en empezar la primera voz, y qué diferencia mínima hay entre el plano más corto y el más largo.
TARDA, COMPAS = 0.8, 1.5


def tramos(parte: larga.Parte, linea: list[dict]) -> list[str]:
    """El primer segundo y el compás de los cortes del montaje."""
    fuera = []
    if linea and (primero := linea[0])["normal"] and primero["clip"] in parte.rutas:
        voz = next((s["start"] for s in parte.oir(primero["clip"])[0] if s["end"] > primero["segs"][0][0]), None)
        if voz is not None and (tarda := (voz - primero["segs"][0][0]) / primero["vel"]) > TARDA:
            fuera.append(f"nadie habla hasta el segundo {tarda:.1f}: entra más tarde en {primero['clip']} (`trim`, `desde` {voz - 0.2:.1f})")
    duran = [b["dur"] for b in linea]
    if len(duran) >= 6 and max(duran) - min(duran) < COMPAS:
        fuera.append(f"los {len(duran)} planos duran casi lo mismo ({min(duran):.1f} a {max(duran):.1f} s): cierra uno a mitad de su línea "
                     "o enseña a quien escucha (NOVELA.md, «Cortar sin pedir otro clip»)")
    # Una palabra partida por un corte se queda sin subtítulo: `unir.py` solo escribe las que se oyen enteras, y el final de un
    # clip cae en un cuadro. Por eso los dos bordes se montan 0,03 s.
    for x, y in zip(linea, linea[1:]):
        (de, a), corte = ((parte.clips.get(b["clip"]) or {}).get("fuente") or b["clip"] for b in (x, y)), x["segs"][-1][1]
        if de != a or de not in parte.rutas or abs((sigue := y["segs"][0][0]) - corte) > 0.1:
            continue
        for w in (w for s in unir.subs_de_segmentos(parte.oir(de)[0]) for w in s["palabras"]):
            if w["s"] < min(corte, sigue - 0.002) and w["e"] > max(sigue, corte + 0.002):
                mejor = min(w["s"], w["e"], key=lambda t: abs(t - corte))
                fuera.append(f"el corte de {de} en {corte:.2f} parte «{w['t']}», que se queda sin subtítulo: acaba uno en {mejor + 0.03:.2f} y empieza el otro en {mejor:.2f}")
    return fuera


def niveles(proyecto: Path) -> list[str]:
    """Lo que se nota en el montaje: cómo empieza, el compás y la voz que salta de volumen. Con lo que ya se oyó al montar: si falta, no transcribe nada y no opina."""
    parte = larga.Parte(proyecto, transcribe=False)
    try:
        linea = larga.montaje({**parte.doc, "clips": parte.clips}, parte.rutas, parte.fin)
    except LookupError:
        return []
    ids = larga.en_orden(linea)
    avisos = tramos(parte, linea)
    suenan = {c: v for c in ids if (v := larga.volumen_de(parte, [b for b in linea if b["clip"] == c], parte.clips)) is not None}
    if len(suenan) < 3:
        return avisos
    medio, fuera = statistics.median(suenan.values()), avisos
    for c, v in suenan.items():
        if abs(v - medio) > SALTO:
            tiene = (parte.clips.get(c) or {}).get("volumen")
            pon = min(2.0, (1.0 if tiene is None else float(tiene)) * 10 ** ((medio - v) / 20))
            fuera.append(f"{c} suena {abs(v - medio):.0f} dB por {'encima' if v > medio else 'debajo'} de las demás: ponle volumen {pon:.2f}")
    return fuera


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("video", type=Path)
    p.add_argument("--dura", type=float, help="los segundos que pidió el usuario")
    a = p.parse_args()
    if not a.video.is_file():
        sys.exit(f"✗ No está {a.video}.")
    dura = rango({"dura": a.dura}, "corta")
    total = medir(a.video)
    proyecto = a.video.resolve().parent.parent
    mal = informe(total, dura, escenas(proyecto))
    if not mal:
        print(f"✓ {a.video.name} dura {total:.1f} s: dentro de {dura[0]:.0f} a {dura[1]:.0f} s")
    for x in niveles(proyecto):
        print(f"· Aviso: {x}")
    if mal:
        sys.stdout.flush()
        sys.exit(f"✗ {a.video.name} " + "\n  ".join(mal))


if __name__ == "__main__":
    main()
