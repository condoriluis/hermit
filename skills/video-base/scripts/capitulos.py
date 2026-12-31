"""capitulos.py — las dos versiones de un video narrado, la corta y la larga: cuánto duran, cuántas palabras piden y los
capítulos de la larga para YouTube.

    version = version_de(datos, formato)                 # "corta" o "larga"
    dura = rango(datos, version)                         # (480, 720)
    errores += guion_mal(len(palabras), dura)            # con --revisa: el guion no da para eso, o se pasa
    errores += voz_mal(total, dura)                      # con la voz de verdad, antes de renderizar
    avisos = escribir(PROYECTO, [(e["t0"], e["titulo"]) for e in capitulos], titulo, total)     # capitulos.txt

Un estilo con otras medidas las da: `rango(datos, version, {**DURA, "larga": (300, 600)})` y `capitulos_mal(…, cada=(45, 90))`.
La larga se dibuja por partes de un minuto: `partes.dibujar(PROYECTO, mudo, "MiEstilo")` en su `hacer.py` y
`remate.rematar(..., por_partes=True)` en su `final.py`.
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from monetizar import SEGUNDOS  # noqa: E402

# Cuánto dura cada versión, en segundos, si ni el estilo ni el usuario piden otra cosa.
DURA = {"corta": SEGUNDOS, "larga": (480, 720)}
# A cuántas palabras por segundo se estima lo que aún no tiene voz.
VOZ = 2.7
# Lo que dura un capítulo, si el estilo no dice otra cosa.
CAPITULO = (60, 120)
# Lo que pide YouTube para enseñarlos: el primero en 0:00, tres o más, en orden y de diez segundos o más. De su ayuda, «Video
# chapters»: https://support.google.com/youtube/answer/9884579. Comprobado en diciembre de 2026 con lo que
# un buscador cita de esa página, sin abrirla. Si YouTube lo cambia, se cambia solo aquí.
YOUTUBE_MINIMO, YOUTUBE_SEGUNDOS = 3, 10


def version_de(datos: dict, formato: str) -> str:
    """La que diga `version` y, sin ella, larga en horizontal y corta en vertical."""
    v = datos.get("version")
    return v if v in DURA else "larga" if formato == "horizontal" else "corta"


def rango(datos: dict, version: str, duran: dict[str, tuple[float, float]] = DURA) -> tuple[float, float]:
    """Cuánto tiene que durar: lo de su versión (`duran`, las del estilo) o, si el usuario pidió otra cosa (`dura`, en segundos), eso ±15 %."""
    d = datos.get("dura")
    return (d * 0.85, d * 1.15) if isinstance(d, (int, float)) and not isinstance(d, bool) and d > 0 else duran[version]


def palabras(dura: tuple[float, float], por_segundo: float = VOZ) -> tuple[int, int]:
    """De cuántas a cuántas palabras lleva un guion que dura eso."""
    return round(dura[0] * por_segundo), round(dura[1] * por_segundo)


def guion_mal(cuantas: int, dura: tuple[float, float], quien: str = "el video", por_segundo: float = VOZ) -> list[str]:
    """Si un guion de `cuantas` palabras se aleja más de un 10 % de lo que tiene que durar."""
    s = cuantas / por_segundo
    if not cuantas or dura[0] * 0.9 <= s <= dura[1] * 1.1:
        return []
    menos, mas = palabras(dura, por_segundo)
    return [f"guion.md: {cuantas} palabras son unos {s:.0f} s y {quien} va de {dura[0]:.0f} a {dura[1]:.0f} s (de {menos} a {mas} palabras)"]


def voz_mal(total: float, dura: tuple[float, float], quien: str = "el video") -> list[str]:
    """Lo mismo con lo que mide la voz."""
    if dura[0] * 0.9 <= total <= dura[1] * 1.1:
        return []
    return [f"la voz dura {total:.0f} s y {quien} va de {dura[0]:.0f} a {dura[1]:.0f} s: ajusta el guion y pide la voz otra vez"]


def capitulos_mal(inicios: list[float], total: float, de: str = "estimados", cada: tuple[float, float] = CAPITULO) -> list[str]:
    """Los capítulos que no duran lo que toca (`cada`, en segundos, con un 10 % de margen). `inicios`: en qué segundo entra cada uno."""
    fuera = []
    for n, (a, b) in enumerate(zip(inicios, [*inicios[1:], total])):
        if not cada[0] * 0.9 <= b - a <= cada[1] * 1.1:
            fuera.append(f"capítulo {n + 1}: {b - a:.0f} s ({de}); cada uno va de {cada[0]:g} a {cada[1]:g} s")
    return fuera


def _con_arranque(entradas: list[tuple[float, str]], titulo: str) -> list[tuple[int, str]]:
    """Los capítulos en segundos enteros, con el arranque en 0:00: lleva el `titulo` si ningún capítulo abre el video."""
    suyos = [(int(t), " ".join(str(x).split())) for t, x in entradas]
    return suyos if suyos and suyos[0][0] == 0 else [(0, " ".join(titulo.split())), *suyos]


def lista(entradas: list[tuple[float, str]], titulo: str) -> str:
    """Los capítulos para la descripción de YouTube, uno por línea: `0:00 El arranque`, `1:32 El origen`…"""
    def reloj(s: int) -> str:
        return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"

    return "".join(f"{reloj(s)} {x}\n" for s, x in _con_arranque(entradas, titulo))


def para_youtube(entradas: list[tuple[float, str]], titulo: str, total: float) -> list[str]:
    """Por qué YouTube no enseñaría estos capítulos, o nada."""
    van = _con_arranque(entradas, titulo)
    fuera = [] if len(van) >= YOUTUBE_MINIMO else [f"capítulos: hay {len(van)} con el arranque y YouTube pide {YOUTUBE_MINIMO} o más"]
    for (a, x), b in zip(van, [*(s for s, _ in van[1:]), total]):
        if not x:
            fuera.append(f"capítulos: el de {a} s no lleva título")
        if b - a < YOUTUBE_SEGUNDOS:
            fuera.append(f"capítulos: «{x}» dura {b - a:.0f} s y YouTube pide {YOUTUBE_SEGUNDOS} o más, en orden")
    return fuera


def escribir(proyecto: Path, entradas: list[tuple[float, str]], titulo: str, total: float) -> list[str]:
    """`capitulos.txt` en la raíz del proyecto, y lo que YouTube no aceptaría de él. Sin capítulos (la corta), quita el que
    hubiera de antes."""
    archivo = Path(proyecto) / "capitulos.txt"
    if not entradas:
        archivo.unlink(missing_ok=True)
        return []
    archivo.write_text(lista(entradas, titulo), encoding="utf-8", newline="\n")
    return para_youtube(entradas, titulo, total)
