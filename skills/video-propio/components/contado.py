"""contado.py — que el video no cuente nada que el usuario no haya contado.

Lo que el usuario dijo va en `fuentes/contado.md`, con sus palabras. Un número, un mes, una cita, un nombre propio o una afirmación
(«nos casamos», «ganó», «récord») que salga en pantalla tiene que estar ahí. Lo demás se titula sin afirmar: «La mesa», «Más cerca».
No lee la intención: solo las palabras. Lo que alguien dice en un clip o en la voz es suyo, y no pasa por aquí.
"""
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
from hechos import sin_respaldo  # noqa: E402
from momentos import palabras_de  # noqa: E402

ARCHIVO = "fuentes/contado.md"
CIFRAS = set("dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis veinte treinta cuarenta cincuenta sesenta setenta "
             "ochenta noventa cien ciento mil millon millones two three four five six seven eight nine ten eleven twelve fifteen twenty thirty forty fifty "
             "sixty seventy eighty ninety hundred thousand million".split())
# Lo que afirma que algo pasó, o lo que alguien es: por la raíz de la palabra.
AFIRMA = ("boda", "casamos", "casaron", "casami", "esposo", "esposa", "novio", "novia", "cumple", "anivers", "bautiz", "gradu", "nacio", "nacimiento", "murio", "falleci", "embaraz",
          "gano", "ganamos", "ganaron", "gana", "campeon", "record", "final", "medalla", "victoria", "derrota", "gol", "mejor", "primer", "ultim", "unic", "nuev", "gratis", "oferta",
          "descuento", "garant", "premi", "oficial", "hijo", "hija", "mama", "papa", "abuel", "herman", "amigo", "amiga",
          "wedding", "married", "bride", "groom", "birthday", "annivers", "graduat", "born", "pregnan", "won", "win", "champion", "medal", "victory", "goal", "best", "first", "last",
          "only", "new", "free", "offer", "discount", "guarante", "award", "official", "son", "daughter", "mom", "dad", "grand", "brother", "sister", "friend")
# Las de arriba que son una palabra corta: enteras, que «goles» no es «golpe» ni «son» es «sonido».
ENTERAS = {"gol", "gana", "final", "mama", "papa", "won", "win", "son", "new", "only", "last", "first", "best", "free", "goal", "mom", "dad", "gano", "born"}


def leer(proyecto: Path) -> str:
    f = Path(proyecto) / ARCHIVO
    return f.read_text(encoding="utf-8-sig") if f.exists() else ""


def _nombres(texto: str) -> list[str]:
    """Las palabras con mayúscula que no abren una frase: casi siempre, un nombre. Un texto todo en mayúsculas no lo dice."""
    if texto.upper() == texto:
        return []
    fuera = []
    for frase in re.split(r"[.!?…:]\s+|[¿¡«\"“]", texto):
        for p in frase.split()[1:]:
            limpia = p.strip(".,;:!?()»\"”'")
            if limpia[:1].isupper() and len(limpia) > 1:
                fuera.append(limpia)
    return fuera


def faltan(texto: str, dicho: str) -> list[str]:
    """Lo de `texto` que no está en lo que el usuario contó."""
    hay = set(palabras_de(dicho))
    fuera = [x.strip("«»") for x in sin_respaldo(texto, dicho)]
    ps = palabras_de(texto)
    fuera += [p for p in ps if p in CIFRAS and p not in hay]
    fuera += [p for p in ps if p not in hay and any(p == a or (a not in ENTERAS and p.startswith(a)) for a in AFIRMA)]
    fuera += [n for n in _nombres(texto) if not set(palabras_de(n)) <= hay]
    return list(dict.fromkeys(fuera))


def errores(proyecto: Path, textos: list[tuple[str, str]], exige: bool) -> list[str]:
    """Lo que el video afirma sin que el usuario lo haya contado. `exige`: la historia necesita lo que contó."""
    dicho = leer(proyecto)
    if exige and len(palabras_de(dicho)) < 20:
        return [f"historia: falta lo que contó el usuario en {ARCHIVO}, con sus palabras (qué pasó, dónde, quiénes): sin eso no hay historia, y no se inventa. "
                "Pregúntaselo, o haz un recap"]
    return [f"{que}: «{t}» dice algo que el usuario no contó ({', '.join(f)}): si te lo dijo, escríbelo en {ARCHIVO}; si no, un título neutro"
            for que, t in textos if (f := faltan(t, dicho))]
