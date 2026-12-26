"""sellos.py — cómo se ve lo propio de un lote de clips: el gancho, la tarjeta de contexto, el comentario y los capítulos.

Un sello es una manera entera: dónde y cómo entra el gancho, sus dos letras, el color de sus paneles, el tono de la
introducción y la transición con que entra el clip. Lo elige `gancho_forma` en `cortes.json` y es el mismo en todo el lote.
«clasico» es el gancho de siempre, el que sale sin elegir nada.
"""
import struct
import sys
import zlib
from pathlib import Path

# La suya y la de video-base: con `python -I` ninguna está.
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))

# Las palabras fijas que se dibujan, por idioma de la pieza (`idioma` en cortes.json). Ninguna se escribe en otro sitio.
FIJOS = {
    "es-419": {"comenta": "Comenta", "intro": "Antes de verlo", "cierre": "Comentario", "video": "Video"},
    "en": {"comenta": "Comment by", "intro": "Before you watch", "cierre": "Comment", "video": "Video"},
}

# `titulo` y `texto`, las dos letras (ids de `shared/recortes.ts`); `portada`, el archivo de la primera; `subtitulos`, los suyos si el corte no dice otros, con
# una de esas dos letras; `sitio`, dónde va el gancho si no hay una cara; `entra`, su animación; `lleva`, la transición; `mayusculas`,
# si sus titulares van en ellas.
SELLOS = {
    "placa": {"titulo": "archivo", "portada": "ArchivoBlack-Regular.ttf", "texto": "figtree", "subtitulos": "archivo", "acento": "amarillo", "sitio": "arriba",
              "entra": ("slide", {"dur": 0.26, "curva": "suave", "direccion": "arriba", "recorrido": 0.9}),
              "panel": ("#14171c", "#0b0d10"), "tinta": "#ffffff", "apagada": "#aeb6c2",
              "tono": {"filtro": "bn", "intensidad": 0.82, "contraste": 1.08}, "lleva": ("latigazo", 0.3, {})},
    "golpe": {"titulo": "anton", "portada": "Anton-Regular.ttf", "texto": "figtree", "subtitulos": "top", "acento": "rojo", "sitio": "abajo",
              "entra": ("palabras", {"dur": 0.16, "curva": "suave", "porPalabra": 0.06, "recorrido": 0.25}),
              "mayusculas": True, "panel": ("#1b0f12", "#0c0708"), "tinta": "#ffffff", "apagada": "#c9b3b5",
              "tono": {"filtro": "cinematografico", "intensidad": 0.9, "saturacion": 0.7}, "lleva": ("latigazo", 0.3, {"dir": "arriba"})},
    "titular": {"titulo": "newsreader", "portada": "Newsreader-Bold.ttf", "texto": "figtree", "subtitulos": "varela", "acento": "naranja", "sitio": "abajo",
                "entra": ("fade", {"dur": 0.25, "curva": "suave"}),
                "panel": ("#221c16", "#120f0b"), "tinta": "#fbf3e6", "apagada": "#cdbfab",
                "tono": {"filtro": "calido", "intensidad": 0.55, "saturacion": 0.75}, "lleva": ("desenfoque", 0.45, {})},
    "margen": {"titulo": "bebas", "portada": "BebasNeue-Regular.ttf", "texto": "figtree", "subtitulos": "minimal", "acento": "cyan", "sitio": "abajo",
               "entra": ("slide", {"dur": 0.3, "curva": "suave", "direccion": "abajo", "recorrido": 0.5}),
               "mayusculas": True, "panel": ("#0e1a26", "#070d14"), "tinta": "#f4faff", "apagada": "#a9bfd1",
               "tono": {"filtro": "frio", "intensidad": 0.6, "saturacion": 0.7}, "lleva": ("empuje", 0.4, {"dir": "izquierda"})},
}
FORMAS = ("clasico", *SELLOS)
# Las palabras que no cierran un renglón: van con la que sigue.
SUELTAS = {"a", "al", "con", "de", "del", "el", "en", "es", "la", "las", "le", "lo", "los", "mi", "ni", "no", "o", "para", "por",
           "que", "se", "si", "sin", "su", "sus", "tu", "un", "una", "y", "the", "of", "to", "in", "and", "an", "is", "for", "on"}


def medir(texto: str, fuente: str, tam: float, plantilla: str = "titulo") -> float:
    """Lo que mide un renglón, en px, como lo dibuja el Editor."""
    import unir

    # El Editor lleva cada letra a su paso más cercano: se mide la que dibuja, no la pedida.
    tam = unir.letra_texto(0, 0, {"tamano": tam})
    e = unir.MEDIDAS_SUB["plantillasTexto"][plantilla]
    _familia, _negrita, clave = unir.cara_texto({"fuente": fuente, "plantilla": plantilla})
    return (unir.ancho_em(texto, e["espaciado"], clave, True) * tam) + 2 * (e["rellenoX"] + e["borde"])


def renglones(texto: str, fuente: str, tam: int, ancho: float, tope: int, plantilla: str = "titulo", junto: str = "", minimo: int = 1) -> tuple[list[str], int]:
    """El texto en los menos renglones que se pueda, parejos y sin dejar un «de» o un «la» al final, y con qué letra cabe.
    Se parte donde acaba una frase, y nunca por la mitad de `junto`, si se puede: por eso la letra baja hasta un quinto.
    `minimo`, los renglones que lleva por lo menos."""
    ps = texto.split()
    junto = " ".join(junto.lower().split())

    def feo(rs: list[str]) -> float:
        mal = sum(r.split()[-1].lower().strip("¿¡«") in SUELTAS for r in rs[:-1])
        # Una frase que acaba a mitad de un renglón, con otra detrás.
        mal += sum(1.2 for r in rs if any(p[-1] in ".?!:" for p in r.split()[:-1]))
        mal += 1.5 if junto and junto in " ".join(rs).lower() and not any(junto in r.lower() for r in rs) else 0
        return mal - sum(0.25 for r in rs[:-1] if r[-1] in ",.:;?!")

    def partir(n: int, letra: int) -> tuple[float, list[str]] | None:
        mejor = None

        def probar(desde: int, quedan: int, van: list[str]) -> None:
            nonlocal mejor
            if quedan == 1:
                todos = [*van, " ".join(ps[desde:])]
                anchos = [medir(r, fuente, letra, plantilla) for r in todos]
                if max(anchos) > ancho:
                    return
                pena = max(anchos) - min(anchos) + ancho * feo(todos)
                if mejor is None or pena < mejor[0]:
                    mejor = (pena, todos)
                return
            for k in range(desde + 1, len(ps) - quedan + 2):
                r = " ".join(ps[desde:k])
                if medir(r, fuente, letra, plantilla) > ancho:
                    break
                probar(k, quedan - 1, [*van, r])

        probar(0, n, [])
        return mejor

    letra, mejor, desde = tam, None, 0
    while letra > 20:
        if mejor and letra < desde * 0.8:
            break
        for n in range(min(minimo, len(ps)), min(tope, len(ps)) + 1):
            if hallado := partir(n, letra):
                desde = desde or letra
                cuesta = feo(hallado[1]) + 4 * (1 - letra / desde) + 0.3 * (n - minimo)
                if mejor is None or cuesta < mejor[0]:
                    mejor = (cuesta, hallado[1], letra)
                break
        letra -= 2
    if mejor:
        return mejor[1], mejor[2]
    return [" ".join(ps)], 20


# ---------- Lo que no es letra: velos y paneles, en PNG ----------

def _rgb(h: str) -> tuple[int, int, int]:
    return int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)


def claro(color: str) -> bool:
    """¿Se lee grande sobre un panel con luz de su mismo color? Un rojo o un morado, no."""
    r, g, b = (((v / 255 + 0.055) / 1.055) ** 2.4 if v > 10 else v / 3295 for v in _rgb(color))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.38


def _png(archivo: Path, ancho: int, alto: int, filas) -> None:
    """Un PNG con transparencia, sin Pillow: `filas` da los bytes RGBA de cada renglón."""
    datos = zlib.compress(b"".join(b"\0" + f for f in filas), 6)

    def trozo(tipo: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + tipo + d + struct.pack(">I", zlib.crc32(tipo + d))

    archivo.parent.mkdir(parents=True, exist_ok=True)
    archivo.write_bytes(b"\x89PNG\r\n\x1a\n" + trozo(b"IHDR", struct.pack(">IIBBBBB", ancho, alto, 8, 6, 0, 0, 0))
                        + trozo(b"IDAT", datos) + trozo(b"IEND", b""))


def _entre(a: tuple, b: tuple, u: float) -> tuple[int, int, int]:
    return tuple(round(x + (y - x) * u) for x, y in zip(a, b))


def _orilla(y: int, x0: float, y0: float, x1: float, y1: float, r: float) -> tuple[float, float] | None:
    """De dónde a dónde llega en el renglón `y` un rectángulo de esquinas redondas; None si no lo toca."""
    c = y + 0.5
    if not y0 <= c <= y1:
        return None
    d = max(y0 + r - c, c - (y1 - r), 0)
    mete = r - max(r * r - d * d, 0) ** 0.5
    return x0 + mete, x1 - mete


def _tramo(ancho: int, a: float, b: float, dentro: bytes, fuera: bytes, mezcla) -> bytes:
    """Un renglón con `dentro` de `a` a `b` y `fuera` en lo demás; el píxel de cada orilla, con su parte."""
    i, j = int(a), int(b)
    return fuera * i + mezcla(1 - (a - i)) + dentro * max(j - i - 1, 0) + (mezcla(b - j) if j < ancho else b"") + fuera * max(ancho - j - 1, 0)


def panel(archivo: Path, ancho: int, alto: int, colores: tuple[str, str], acento: str, radio: int = 26, opaco: float = 0.94,
          filo: str = "izquierda") -> None:
    """Un panel de esquinas redondas con su filo del acento, a la `izquierda` o `abajo`."""
    arriba, abajo, raya = _rgb(colores[0]), _rgb(colores[1]), bytes((*_rgb(acento), 255))
    nada, op = b"\0\0\0\0", round(255 * opaco)
    grueso = 10

    def fila(y: int) -> bytes:
        if filo == "abajo" and y >= alto - grueso:
            return raya * ancho
        col = _entre(arriba, abajo, y / alto)
        a, b = _orilla(y, 0, 0, ancho - 0.01, alto, radio)
        r = _tramo(ancho, a, b, bytes((*col, op)), nada, lambda u: bytes((*col, round(op * u))))
        i = int(a) + 1 if a else 0
        return r if filo == "abajo" else r[:i * 4] + raya * max(grueso - i, 0) + r[max(grueso, i) * 4:]

    _png(archivo, ancho, alto, (fila(y) for y in range(alto)))


def halo(archivo: Path, lado: int, color: str, fuerza: float) -> None:
    """Una luz redonda que se apaga del todo antes de su borde: lo que se mueve dentro de un panel."""
    r, g, b = _rgb(color)

    def fila(y: int) -> bytes:
        dy = (2 * y / lado - 1) ** 2
        return b"".join(bytes((r, g, b, round(255 * fuerza * max(0.0, 1 - (2 * x / lado - 1) ** 2 - dy) ** 2))) for x in range(lado))

    _png(archivo, lado, lado, (fila(y) for y in range(lado)))


def liso(archivo: Path, color: str) -> None:
    """Un cuadrito de un color, para una raya."""
    _png(archivo, 8, 8, (bytes((*_rgb(color), 255)) * 8 for _ in range(8)))


def velo(archivo: Path, ancho: int, alto: int, desde: str, color: str, fuerza: float) -> None:
    """Una sombra que nace en un lado (`abajo`, `arriba` o `izquierda`) para que la letra se lea sobre cualquier imagen."""
    r, g, b = _rgb(color)
    # Sin raya donde empieza: sube despacio, con la curva de una sombra de verdad.
    a = lambda u: round(255 * fuerza * (3 * u * u - 2 * u * u * u))
    if desde == "izquierda":
        una = b"".join(bytes((r, g, b, a(1 - x / ancho))) for x in range(ancho))
        filas = (una for _ in range(alto))
    else:
        filas = (bytes((r, g, b, a(y / alto if desde == "abajo" else 1 - y / alto))) * ancho for y in range(alto))
    _png(archivo, ancho, alto, filas)
