"""aspecto.py — cómo se ve cada historia: su par de letras, su color y su trama, elegidos para lo que cuenta.

`momentos.json` lo dice en `aspecto`: `{"letra": "prensa", "color": "oxido", "trama": "papel"}`. Cada letra trae además
su manera de componer (dónde se alinea el texto, cómo se enseña una foto, cómo va su fecha), así que dos historias con
otra letra no son la misma plantilla con otras palabras. Si una vecina ya lleva la misma letra con el mismo color,
`hacer.py --revisa` lo avisa.

Las fuentes son las de `video-base/assets/fonts`; aquí no hay ninguna copia.
"""
# Cada fuente: su archivo en video-base/assets/fonts y su nombre en `declaracion.EM` (lo que ocupa cada carácter).
FUENTES = {
    "Playfair Display": ("PlayfairDisplay-Bold.ttf", "Playfair Display"),
    "Newsreader": ("Newsreader-Bold.ttf", "Newsreader mixta"),
    "Anton": ("Anton-Regular.ttf", "Anton"),
    "Archivo": ("Archivo-Bold.ttf", "Archivo mixta"),
    "Bebas Neue": ("BebasNeue-Regular.ttf", "Bebas Neue"),
    "Figtree": ("Figtree-Bold.ttf", "Figtree"),
    "Courier Prime": ("CourierPrime-Bold.ttf", "Courier Prime"),
    "Bodoni Moda": ("BodoniModa-Bold.ttf", "Bodoni Moda mixta"),
    "Arimo": ("Arimo-Bold.ttf", "Arimo"),
    "Archivo Black": ("ArchivoBlack-Regular.ttf", "Archivo Black mixta"),
    "JetBrains Mono": ("JetBrainsMono-Bold.ttf", "JetBrains Mono"),
    "Inter": ("Inter-Bold.ttf", "Inter mixta"),
}
# Las de un documento: la de un periódico y la de un informe o una carta. Van en toda historia.
PERIODICO, INFORME = "Newsreader", "Courier Prime"

# `titulo` y `texto`: el par de letras. `mayus`: si los títulos van en mayúsculas. `alinea`: a la izquierda o al centro.
# `fotos`: en qué orden se enseñan las fotos (`plena`, a todo el cuadro; `copia`, una copia sobre la mesa; `partida`, a un
# lado con su fecha en grande). `rotulo`: cómo va la fecha y el lugar (`bloque`, `regla` o `limpio`). `alto`: el interlineado
# de los títulos.
LETRAS = {
    "prensa": {"titulo": "Playfair Display", "texto": "Newsreader", "mayus": False, "alinea": "centro",
               "fotos": ("copia", "plena", "partida"), "rotulo": "limpio", "alto": 1.08},
    "cartel": {"titulo": "Anton", "texto": "Archivo", "mayus": True, "alinea": "izquierda",
               "fotos": ("plena", "partida", "copia"), "rotulo": "bloque", "alto": 1.08},
    "fabrica": {"titulo": "Bebas Neue", "texto": "Figtree", "mayus": True, "alinea": "izquierda",
                "fotos": ("partida", "plena", "copia"), "rotulo": "regla", "alto": 1.0},
    "maquina": {"titulo": "Courier Prime", "texto": "Courier Prime", "mayus": False, "alinea": "izquierda",
                "fotos": ("copia", "partida", "plena"), "rotulo": "regla", "alto": 1.12},
    "gala": {"titulo": "Bodoni Moda", "texto": "Arimo", "mayus": False, "alinea": "centro",
             "fotos": ("plena", "copia", "partida"), "rotulo": "limpio", "alto": 1.08},
    "titular": {"titulo": "Archivo Black", "texto": "Newsreader", "mayus": False, "alinea": "izquierda",
                "fotos": ("partida", "copia", "plena"), "rotulo": "bloque", "alto": 1.06},
    "tecnica": {"titulo": "JetBrains Mono", "texto": "Inter", "mayus": False, "alinea": "izquierda",
                "fotos": ("plena", "partida", "copia"), "rotulo": "regla", "alto": 1.12},
}

# `fondo` y su `letra`; el `acento` y la letra que va `sobre` él; el `papel` y su `tinta`; y `vivo`, la palabra que se dice
# en los subtítulos de una historia de fondo oscuro. Van en una placa de `fondo`, con su `letra`; en una de fondo claro, la palabra
# que se dice va marcada en `acento`.
COLORES = {
    "oxido": {"fondo": "#1c1512", "letra": "#f3e7d6", "acento": "#d9592f", "sobre": "#1c1512", "papel": "#efe3cf", "tinta": "#221813", "vivo": "#ff9a6b"},
    "cobalto": {"fondo": "#0d1b3a", "letra": "#eaf0ff", "acento": "#f2b632", "sobre": "#0d1b3a", "papel": "#e9edf6", "tinta": "#0f1a30", "vivo": "#ffcf5c"},
    "botella": {"fondo": "#10271f", "letra": "#eaf3e6", "acento": "#e8a13c", "sobre": "#10271f", "papel": "#ece9d8", "tinta": "#14241c", "vivo": "#ffc168"},
    "vino": {"fondo": "#2a0f18", "letra": "#fbe9e4", "acento": "#ef7f86", "sobre": "#2a0f18", "papel": "#f2e6df", "tinta": "#2a1118", "vivo": "#ff9fa5"},
    "petroleo": {"fondo": "#082b30", "letra": "#e4f5f2", "acento": "#ff7a4d", "sobre": "#082b30", "papel": "#e6ebe2", "tinta": "#0b2427", "vivo": "#ff9d7a"},
    "grafito": {"fondo": "#17181a", "letra": "#f1f1ee", "acento": "#ffd23f", "sobre": "#17181a", "papel": "#e8e6df", "tinta": "#17181a", "vivo": "#ffd23f"},
    "arena": {"fondo": "#e9dfca", "letra": "#231d15", "acento": "#a92c1a", "sobre": "#fdf4e3", "papel": "#fbf6ea", "tinta": "#231d15", "vivo": "#ffb59f"},
    "niebla": {"fondo": "#dfe5e8", "letra": "#14202a", "acento": "#0f5f8c", "sobre": "#f4fafc", "papel": "#fbfcfc", "tinta": "#14202a", "vivo": "#8fd3f7"},
    "mostaza": {"fondo": "#dba22c", "letra": "#231600", "acento": "#741b10", "sobre": "#ffedc7", "papel": "#fff4d9", "tinta": "#231600", "vivo": "#ffd36b"},
}
TRAMAS = ("papel", "cuadricula", "puntos", "lisa")
CLAVES = {"letra": LETRAS, "color": COLORES, "trama": TRAMAS}
# Lo que hace distinta una historia de su vecina (`variedad.avisos` de video-base): con otra trama se ven igual.
DISTINGUEN = {"letra": LETRAS, "color": COLORES}


def es_claro(a: dict) -> bool:
    """Si el fondo de esta historia es claro."""
    r, g, b = (int(COLORES[a["color"]]["fondo"][i:i + 2], 16) for i in (1, 3, 5))
    return 0.299 * r + 0.587 * g + 0.114 * b > 128


def fuentes_de(a: dict) -> list[str]:
    """Las fuentes que usa esta historia, sin repetir: las de su letra y las de los documentos."""
    letra = LETRAS[a["letra"]]
    return list(dict.fromkeys([letra["titulo"], letra["texto"], PERIODICO, INFORME]))


def css(a: dict) -> str:
    """Las fuentes y las variables de esta historia, detrás de tokens.css."""
    letra, color = LETRAS[a["letra"]], COLORES[a["color"]]
    caras = "\n".join(f'@font-face {{ font-family: "His {f}"; src: url("fonts/{FUENTES[f][0]}") format("truetype"); '
                      f'font-display: block; }}' for f in fuentes_de(a))
    variables = "".join(f"--his-{k}:{v};" for k, v in color.items())
    # La palabra que se dice: de otro color en un fondo oscuro; en uno claro, en un bloque de acento.
    dicha = (color["sobre"], color["acento"]) if es_claro(a) else (color["vivo"], "transparent")
    variables += f"--his-dicha:{dicha[0]};--his-dicha-fondo:{dicha[1]};"
    return (f'{caras}\n:root{{{variables}--his-titulo:"His {letra["titulo"]}";--his-texto:"His {letra["texto"]}";'
            f'--his-periodico:"His {PERIODICO}";--his-informe:"His {INFORME}";'
            f'--his-interlinea:{letra["alto"]};}}')
