"""aspecto.py — las cinco direcciones de un anuncio y los colores de cada uno, que salen siempre de la marca.

Una dirección no es un color: es otra manera de vender. Cambia dónde está el producto (`decorados.py`), con qué letra se habla,
cuánto dura un plano, cómo se pasa al siguiente, cómo entra un texto, qué música suena y cómo se firma.
"""
import colorsys

# Cada fuente: su archivo en `video-base/assets/fonts`, su nombre en `anchos.json` y lo que ocupa cada carácter, en em (la caja
# de un texto editable; las que están en `declaracion.EM` llevan ese mismo número).
FUENTES = {
    "Bodoni Moda": ("BodoniModa-Bold.ttf", "bodoni", 0.55),
    "Figtree": ("Figtree-Bold.ttf", "figtree", 0.51),
    "Archivo Black": ("ArchivoBlack-Regular.ttf", "archivo", 0.6),
    "Inter Black": ("Inter-Black.ttf", "inter-900", 0.62),
    "Inter": ("Inter-Bold.ttf", "inter-700", 0.55),
    "Newsreader": ("Newsreader-Bold.ttf", "newsreader", 0.51),
    "Anton": ("Anton-Regular.ttf", "anton", 0.48),
}

# `plano`: cuánto puede durar una toma sin que cambie el encuadre, en segundos. `pasa`: cómo se llega al plano siguiente, y en
# cuánto. `entra`: cómo aparece un texto. `pulso`: entre qué tempos busca la música el que cae en los cortes.
# `mayus`, `junta` (el espacio entre letras, en em) y `alto` (el interlineado) son del titular.
DIRECCIONES = {
    "premium": {"titulo": "Bodoni Moda", "texto": "Figtree", "mayus": False, "junta": -0.01, "alto": 1.04, "plano": 3.8, "pasa": ("luz", 0.7),
                "entra": "revela", "pulso": (58, 74), "claro": False},
    "tienda": {"titulo": "Archivo Black", "texto": "Figtree", "mayus": True, "junta": -0.02, "alto": 0.98, "plano": 2.2, "pasa": ("latigo", 0.34),
               "entra": "salta", "pulso": (112, 128), "claro": None},
    "app": {"titulo": "Inter Black", "texto": "Inter", "mayus": False, "junta": -0.03, "alto": 1.03, "plano": 3.4, "pasa": ("vuelo", 0.5),
            "entra": "sube", "pulso": (96, 112), "claro": True},
    "testimonio": {"titulo": "Newsreader", "texto": "Figtree", "mayus": False, "junta": -0.01, "alto": 1.1, "plano": 4.0, "pasa": ("funde", 0.6),
                   "entra": "dice", "pulso": (72, 88), "claro": True},
    "lanzamiento": {"titulo": "Anton", "texto": "Inter", "mayus": True, "junta": 0.0, "alto": 1.0, "plano": 2.0, "pasa": ("persiana", 0.36),
                    "entra": "golpea", "pulso": (118, 134), "claro": False},
}
EJES = {"direccion": tuple(DIRECCIONES)}


# ---------- El color ----------

def _rgb(c: str) -> tuple[float, float, float]:
    return tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))


def _hex(rgb) -> str:
    return "#" + "".join(f"{round(min(1, max(0, v)) * 255):02x}" for v in rgb)


def luz_de(c: str) -> float:
    """La luminancia de un color, de 0 a 1 (WCAG)."""
    r, g, b = (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in _rgb(c))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contraste(a: str, b: str) -> float:
    x, y = sorted((luz_de(a), luz_de(b)))
    return (y + 0.05) / (x + 0.05)


def tono(c: str, luz: float | None = None, vivo: float | None = None) -> str:
    """El mismo matiz con otra claridad (`luz`, de 0 a 1) u otra saturación (`vivo`; nunca más de la que da)."""
    h, l, s = colorsys.rgb_to_hls(*_rgb(c))
    return _hex(colorsys.hls_to_rgb(h, l if luz is None else luz, s if vivo is None else min(s, vivo)))


def mezcla(a: str, b: str, k: float) -> str:
    return _hex(x + (y - x) * k for x, y in zip(_rgb(a), _rgb(b)))


def tinta_sobre(c: str, oscura: str = "#101014") -> str:
    """La letra que se lee sobre `c`."""
    return oscura if contraste(c, oscura) >= contraste(c, "#ffffff") else "#ffffff"


def tenue(letra: str, fondo: str, minimo: float = 4.8) -> float:
    """Lo más apagada que puede ir una letra sin dejar de leerse: su opacidad sobre `fondo`."""
    k = .5
    while k < 1 and contraste(mezcla(fondo, letra, k), fondo) < minimo:
        k += .02
    return round(min(k, 1), 2)


def legible(c: str, sobre: str, minimo: float = 4.5) -> str:
    """`c`, o su mismo matiz más claro o más oscuro hasta que se lea sobre `sobre`."""
    h, l, s = colorsys.rgb_to_hls(*_rgb(c))
    paso = 0.03 if luz_de(sobre) < 0.18 else -0.03
    while contraste(_hex(colorsys.hls_to_rgb(h, l, s)), sobre) < minimo and 0 <= l + paso <= 1:
        l += paso
    return _hex(colorsys.hls_to_rgb(h, l, s))


def tonos(direccion: str, marca: dict) -> dict[str, str]:
    """
    Los colores de un anuncio: los de la marca (`color`, y si los trae, `color2` y `fondo`) y los que salen de ellos.
    `fondo` es sobre lo que se lee; `letra`, su letra; `acento`, lo que resalta sobre `fondo`; `marca` y `tinta`, el color
    exacto de la marca y la letra que va encima (la llamada a la acción). Los demás son del plató.
    """
    m = marca.get("color") or "#c8a56a"
    otro = marca.get("color2") or None
    hondo = marca.get("fondo") or tono(m, 0.09, 0.35)
    if luz_de(hondo) > 0.12:  # un fondo de marca claro no sirve de noche
        hondo = tono(m, 0.09, 0.35)
    base = {"marca": m, "tinta": tinta_sobre(m, hondo)}
    if direccion == "premium":
        fondo = mezcla(hondo, "#08090a", 0.45)
        return {**base, "fondo": fondo, "letra": "#f6f1e8", "acento": legible(otro or m, fondo), "hondo": mezcla(hondo, "#3a3d40", 0.28),
                "piedra": mezcla(hondo, "#77736c", 0.55), "frio": mezcla("#cfdcea", m, 0.12)}
    if direccion == "tienda":
        claro = otro if otro and luz_de(otro) > .45 else tono(m, 0.86, 0.75)
        return {**base, "fondo": m, "letra": "#ffffff" if contraste(m, "#ffffff") >= 3 else tinta_sobre(m, hondo), "acento": claro if contraste(claro, m) >= 2.4 else "#ffffff" if contraste(m, "#ffffff") >= 3 else tinta_sobre(m, hondo), "suelo": m, "podio": claro,
                "vivo": mezcla(m, "#ffffff", 0.34) if luz_de(m) < 0.5 else mezcla(m, "#000000", 0.2)}
    if direccion == "app":
        fondo = tono(m, 0.93, 0.55)
        letra = mezcla(hondo, "#0b0d12", 0.4)
        return {**base, "fondo": fondo, "letra": letra, "acento": legible(m, fondo), "suelo": fondo, "podio": tono(m, 0.84, 0.6), "vivo": otro or mezcla(m, "#ffffff", 0.25)}
    if direccion == "testimonio":
        fondo = mezcla("#f4ece0", m, 0.05)
        return {**base, "fondo": fondo, "letra": mezcla("#2c2018", hondo, 0.3), "acento": legible(m, fondo), "pared": mezcla("#e9dcc8", m, 0.14),
                "madera": "#c58f58", "madera_honda": "#6e4425", "podio": "#f1ebe0", "vivo": m}
    fondo = mezcla(hondo, "#0a0a0c", 0.5)
    return {**base, "fondo": fondo, "letra": "#ffffff", "acento": legible(m, fondo), "suelo": mezcla(hondo, "#2a2c31", 0.5), "hondo": fondo,
            "podio": mezcla(m, "#ffffff", 0.8), "vivo": m}
