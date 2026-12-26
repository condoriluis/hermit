"""catalogo.py — lo que hay en un collage, sin dibujarlo: formatos, objetos con su tamaño, lugares, estructuras y elenco.

No usa NumPy ni Pillow: con esto basta para revisar un guion (`escenas.py`). Dibujan `lugares.py`, `papel.py` y `director.py`.
"""
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"
PERSONAS = ("maika", "baltasar", "remedios", "rulo")
BICHOS = ("cucaracha", "paloma", "mosquito")
# Cómo se comprime el video, en `hacer.py` y en el «Renderizar» del Editor: con la calidad de la base, la trama de puntos
# de un video de 80 s pesaba 289 MB. Así ocupa menos de la mitad sin que se note al 100 %.
CALIDAD = ("--crf=23", "--x264-preset=medium")
# Las estructuras: cómo se pasa a cada `marca` y qué cuenta su marcador.
ESTRUCTURAS = {
    "escalada": {"pasa": "sube", "cuenta": "intento"},
    "duelo": {"pasa": "rasga", "cuenta": "asalto"},
    "juicio": {"pasa": "archivo", "cuenta": "prueba"},
    "instructivo": {"pasa": "pagina", "cuenta": "paso"},
}

# El cuadro, dónde pisan, cuánto mide alguien de pie y a qué distancia del centro se ponen dos que se enfrentan.
FORMATOS = {
    "vertical": {"ancho": 1080, "alto": 1920, "suelo": 1325, "talla": 750, "lado": 0.33},
    "horizontal": {"ancho": 1920, "alto": 1080, "suelo": 905, "talla": 640, "lado": 0.78},
}

# Lo que mide cada objeto, en personas (la figura entera, de arriba abajo).
MIDE = {
    "cucaracha": 0.42, "despertador": 0.42, "paloma": 0.46, "mosquito": 0.36, "platos": 0.34, "recibo": 0.5, "telefono": 0.42, "sarten": 0.34,
    "escoba": 0.95, "ventilador": 0.72, "canon": 0.62, "trampolin": 0.42, "escalera": 1.35, "cohete": 1.1, "yunque": 0.42, "piano": 0.9,
    "paraguas": 0.7, "lupa": 0.42, "trofeo": 0.42, "mazo": 0.55, "balanza": 0.6, "globo": 1.5, "caja": 0.42, "martillo": 0.36, "megafono": 0.32,
    "refri": 1.12, "estufa": 0.62, "mesa": 0.48, "silla": 0.6, "sofa": 0.6, "lampara": 0.98, "ventana": 0.72, "puerta": 1.3, "cama": 0.62, "buro": 0.38,
    "librero": 1.25, "escritorio": 0.5, "estrado": 0.72, "columna": 1.7, "arbol": 1.6, "arbusto": 0.36, "farol": 1.7, "banca": 0.48, "edificio": 2.0,
    "casa": 1.25, "nube": 0.36, "planta": 0.5, "taza": 0.24, "engrane": 0.5, "campana": 0.34, "mano": 1.0, "palma": 1.1,
}

# Cada lugar: `pared` y `suelo` (el dibujo de su hoja), `lejos` y `cerca` (objeto, x, y, cuánto más grande) y `delante`
# (lo que asoma abajo, delante de la cámara: objeto, x, cuánto más grande). `lomas`: las hojas rasgadas del horizonte.
LUGARES = {
    "cocina": {"pared": "azulejos", "suelo": "tablero",
               "lejos": [("ventana", 0.0, 0.92, 1.0), ("ventana", 1.35, 0.92, 1.0)],
               "cerca": [("refri", -0.55, 0, 1.12), ("estufa", 0.5, 0, 1.1), ("mesa", 1.25, 0, 1.0), ("planta", -1.25, 0, 1.0)]},
    "sala": {"pared": "rayas", "suelo": "tablas",
             "lejos": [("ventana", 0.32, 0.86, 1.1), ("ventana", -1.3, 0.86, 1.0)],
             "cerca": [("sofa", -0.12, 0, 1.15), ("lampara", 0.55, 0, 1.1), ("librero", 1.28, 0, 1.0), ("planta", -1.2, 0, 1.2)]},
    "recamara": {"pared": "lunares", "suelo": "tablas",
                 "lejos": [("ventana", 0.1, 0.9, 1.15), ("ventana", 1.35, 0.9, 1.0)],
                 "cerca": [("cama", -0.05, 0, 1.45), ("buro", 0.6, 0, 1.1), ("librero", -1.3, 0, 1.0), ("lampara", 1.2, 0, 1.0)]},
    "calle": {"pared": "cielo", "suelo": "asfalto", "lomas": ("techos", "techos"),
              "lejos": [("nube", -0.38, 1.6, 1.2), ("nube", 0.42, 1.95, 0.9), ("nube", 1.3, 1.3, 1.2), ("nube", -1.3, 1.25, 1.0)],
              "cerca": [("edificio", -0.62, 0, 0.9), ("casa", 0.55, 0, 1.05), ("edificio", 1.45, 0, 0.85), ("farol", -1.2, 0, 0.8)]},
    "parque": {"pared": "cielo", "suelo": "pasto", "lomas": ("loma", "loma"),
               "lejos": [("nube", 0.35, 1.75, 1.3), ("nube", -0.42, 1.35, 0.9), ("nube", 1.35, 1.35, 1.1)],
               "cerca": [("arbol", -0.55, 0, 1.05), ("banca", 0.42, 0, 1.0), ("arbol", 1.35, 0, 0.95), ("farol", -1.3, 0, 0.85)]},
    "cielo": {"pared": "cielo", "suelo": "nubes", "lomas": ("loma",),
              "lejos": [("nube", -0.4, 1.55, 1.3), ("nube", 0.4, 1.05, 1.6), ("nube", 1.3, 1.5, 1.2), ("nube", -1.3, 0.9, 1.4)],
              "cerca": [("nube", 0.5, 0.18, 1.5), ("nube", -0.55, 0.5, 1.3), ("nube", 1.3, 0.3, 1.5)]},
    "oficina": {"pared": "rayas", "suelo": "tablero",
                "lejos": [("ventana", -0.3, 0.9, 1.1), ("ventana", 0.42, 0.9, 1.1), ("ventana", 1.4, 0.9, 1.1)],
                "cerca": [("librero", -0.6, 0, 1.05), ("escritorio", 0.4, 0, 1.25), ("planta", 1.2, 0, 1.3), ("puerta", -1.35, 0, 1.0)]},
    "tribunal": {"pared": "tablones", "suelo": "tablero",
                 "lejos": [("columna", -0.6, 0.0, 1.12), ("columna", 0.6, 0.0, 1.12), ("columna", 1.4, 0, 1.12), ("columna", -1.4, 0, 1.12)],
                 "cerca": [("estrado", 0.0, 0.12, 1.5)]},
    "ring": {"pared": "rayos", "suelo": "lona", "lejos": [], "cerca": []},
    "taller": {"pared": "cuadricula", "suelo": "tablas",
               "lejos": [("engrane", -0.42, 1.25, 1.1), ("engrane", 0.45, 1.5, 0.8), ("ventana", 1.3, 0.85, 1.1)],
               "cerca": [("mesa", 0.42, 0, 1.25), ("escalera", -0.6, 0, 1.05), ("librero", 1.35, 0, 1.0), ("caja", -1.25, 0, 1.2)]},
    "mesa": {"pared": "cuadricula", "suelo": "papeles", "lejos": [], "cerca": []},
}
# Lo que puede asomar delante en cada lugar: cada vez que el video cambia de sitio salen dos que hace rato no se ven.
DELANTE = {
    "cocina": ("platos", "sarten", "taza", "recibo", "telefono"), "sala": ("planta", "caja", "telefono", "trofeo"),
    "recamara": ("buro", "lupa", "taza", "campana", "planta"), "calle": ("arbusto", "caja", "silla"),
    "parque": ("arbusto", "planta", "caja", "campana"), "cielo": ("nube", "nube"), "oficina": ("telefono", "recibo", "engrane", "taza"),
    "tribunal": ("mazo", "balanza", "recibo", "campana", "lupa"), "ring": ("campana", "trofeo", "silla"),
    "taller": ("martillo", "caja", "engrane", "lupa"), "mesa": ("lupa", "taza", "telefono", "recibo"),
}


def delante_de(lugar: str, usadas: dict, fuera: set) -> list[str]:
    """Las dos cosas que asoman delante de la cámara: las menos vistas en el video (`usadas`), y ninguna de las que actúan."""
    hay = [n for n in DELANTE[lugar] if n not in fuera] or list(DELANTE[lugar])
    hay.sort(key=lambda n: usadas.get(n, 0))
    dos = (hay * 2)[:2]
    for n in dos:
        usadas[n] = usadas.get(n, 0) + 1
    return dos


def de_quien(datos: dict, nombre: str) -> str:
    """El del elenco (`yo`, `rival`) o, si no es uno, una persona o una cosa de la biblioteca por su nombre."""
    return (datos.get("elenco") or {}).get(nombre, nombre)


def poses_del_usuario(proyecto: Path) -> dict[str, Path]:
    """Los recortes del usuario, en `personaje/` del proyecto: `<pose>.png` o `.webp`. Van en lugar de los dibujados."""
    casa = Path(proyecto) / "personaje"
    return {f.stem: f for f in sorted(casa.glob("*")) if f.suffix.lower() in (".png", ".webp")} if casa.is_dir() else {}
