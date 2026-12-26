"""dueno.py — de quién es el video que se corta: lo que se pregunta antes, lo que cambia cada respuesta y dónde queda.

`cortes.json` lo dice en `de_quien`:

    {"es": "propio"}                                             lo grabó el usuario, o es suyo
    {"es": "permiso", "quien": "…", "como": "…"}                 de otra persona, que dijo que sí, y cómo lo dijo
    {"es": "ajeno", "quien": "…"}                                de otra persona, sin permiso

Se apunta lo que cuenta el usuario, con sus palabras: aquí nadie comprueba un permiso ni opina de leyes. Lo ajeno se avisa
y se corta igual: la decisión es suya.
"""
from pathlib import Path

ES = ("propio", "permiso", "ajeno")
PREGUNTA = ("falta `de_quien`: antes de cortar, pregúntale al usuario de quién es el video. "
            "Suyo: {\"es\": \"propio\"}. De otra persona que dijo que sí: {\"es\": \"permiso\", \"quien\": \"…\", \"como\": \"cómo se lo dijo\"}. "
            "De otra persona, sin permiso: {\"es\": \"ajeno\", \"quien\": \"…\"}")
AVISO = ("El video es de otra persona y no consta su permiso. Díselo al usuario con estas palabras: quien lo hizo puede "
         "reclamarlo o pedir que lo quiten, y la red puede bajarlo o dejarlo sin ingresos. Decir de quién es no es tener "
         "permiso, y sumar algo propio tampoco lo da. La decisión es suya; lo más claro es pedírselo a su autor.")
PROPUESTA = ("sin nada propio: {cuales}. Propónle una introducción narrada, una tarjeta con el contexto o un comentario al "
             "final (`intro`, `contexto`, `cierre`): así el clip también dice algo suyo, y no es solo el video de otro cortado.")


def mal(de) -> list[str]:
    """Lo que falla de cómo está escrito `de_quien`. Que falte lo mira `falta`."""
    if de is None:
        return []
    if not isinstance(de, dict) or de.get("es") not in ES:
        return ['`de_quien` lleva `"es"`: "propio", "permiso" o "ajeno"']
    texto = lambda k: isinstance(de.get(k), str) and de[k].strip() and len(de[k]) <= 300
    faltan = [k for k in {"propio": (), "permiso": ("quien", "como"), "ajeno": ("quien",)}[de["es"]] if not texto(k)]
    que = {"quien": "de quién es el video", "como": "cómo dio el permiso, con las palabras del usuario"}
    return [f"`de_quien`: falta `{k}`, {que[k]} (hasta 300 caracteres). Pregúntaselo" for k in faltan]


def falta(proyecto: Path, datos: dict) -> bool:
    """¿Hay que preguntar antes de cortar? Solo en un proyecto del agente (con su `guion.md` o su `fuentes/`) que aún no
    tiene ningún clip: los de antes, y los que arma la sección En vivo de Hermit, siguen como siempre."""
    if datos.get("de_quien") is not None:
        return False
    del_agente = (proyecto / "guion.md").is_file() or (proyecto / "fuentes").is_dir()
    hechos = any((proyecto / "out" / "redes").glob("*.mp4")) or any((proyecto / "editor").glob("*/recortes.json"))
    return del_agente and not hechos


def quien(datos: dict) -> str:
    """El nombre para el crédito: de quién es, si no es del usuario."""
    de = datos.get("de_quien") or {}
    return " ".join(str(de.get("quien") or "").split()) if de.get("es") in ("permiso", "ajeno") else ""


def avisos(datos: dict, sin_nada: list[int]) -> list[str]:
    """Lo que hay que decirle al usuario. `sin_nada`: los números de los clips sin ninguna pieza propia."""
    de = datos.get("de_quien")
    if de is None:
        return ["no consta de quién es el video (`de_quien`): pregúntaselo al usuario y apúntalo"]
    if de["es"] != "ajeno":
        return []
    cuales = f"clip{'s' if len(sin_nada) > 1 else ''} {', '.join(map(str, sin_nada))}"
    return [AVISO, *([PROPUESTA.format(cuales=cuales)] if sin_nada else [])]


def anotar(proyecto: Path, datos: dict) -> None:
    """Con permiso, `permiso.txt` dice de quién y cómo, tal como lo contó el usuario. Uno que ya esté no se toca."""
    de, archivo = datos.get("de_quien") or {}, proyecto / "permiso.txt"
    if de.get("es") == "permiso" and not archivo.exists():
        archivo.write_text(f"De quién es el video: {de['quien'].strip()}\nCómo dio el permiso, según el usuario: {de['como'].strip()}\n",
                           encoding="utf-8", newline="\n")
