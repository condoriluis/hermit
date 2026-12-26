"""aspecto.py — cómo se ve cada top: su mundo y su color, elegidos para lo que cuenta.

`top.json` lo dice en `aspecto`: `{"mundo": "lamina", "color": "selva"}`. Un mundo es más que una letra: trae su suelo, su
marco, dónde pone el número de un puesto, cómo dibuja una figura, cómo se pasa de un momento al siguiente y cómo van los
subtítulos (`MUNDOS` aquí, las piezas en `assets/puestos.css` y los sitios en `puestos.py`). El color vale en cualquiera.

Las fuentes son las de `video-base/assets/fonts`; aquí no hay ninguna copia.
"""
# Cada fuente: su archivo, su nombre en `anchos.json` (lo que mide `medidas.py`) y lo que ocupa cada carácter, en em (la caja
# de un texto editable; las que están en `declaracion.EM` llevan ese mismo número).
FUENTES = {
    "Anton": ("Anton-Regular.ttf", "anton", 0.48),
    "Archivo": ("Archivo-Bold.ttf", "archivo-var", 0.52),
    "Playfair Display": ("PlayfairDisplay-Bold.ttf", "playfair", 0.55),
    "Bebas Neue": ("BebasNeue-Regular.ttf", "bebas", 0.44),
    "JetBrains Mono": ("JetBrainsMono-Bold.ttf", "jbmono", 0.6),
    "Silkscreen": ("Silkscreen-Regular.ttf", "silkscreen", 0.84),
    "Inter": ("Inter-Bold.ttf", "inter-700", 0.55),
    "Bodoni Moda": ("BodoniModa-Bold.ttf", "bodoni", 0.55),
    "Caveat": ("Caveat-Bold.ttf", "caveat", 0.42),
    "Figtree": ("Figtree-Bold.ttf", "figtree", 0.51),
}

# `titulo` y `texto`: el par de letras; `nota`, la de los rótulos de un dibujo, si es otra. `mayus`: si los títulos van en mayúsculas. `claro`: si el suelo es el claro del color.
# `alto`: el interlineado de los títulos. `pasa`: cómo entra un momento (`PASOS` de puestos.py).
MUNDOS = {
    "cartel": {"titulo": "Anton", "texto": "Archivo", "mayus": True, "claro": False, "alto": 1.12, "pasa": "cuchilla"},
    "lamina": {"titulo": "Playfair Display", "texto": "Playfair Display", "nota": "Caveat", "mayus": False, "claro": True, "alto": 1.1, "pasa": "hoja"},
    "plano": {"titulo": "Bebas Neue", "texto": "JetBrains Mono", "mayus": True, "claro": False, "alto": 1.0, "pasa": "escaner"},
    "arcade": {"titulo": "Silkscreen", "texto": "Inter", "mayus": True, "claro": False, "alto": 1.12, "pasa": "bloques"},
    "revista": {"titulo": "Bodoni Moda", "texto": "Figtree", "mayus": False, "claro": True, "alto": 1.06, "pasa": "pagina"},
}

# Cómo se revelan las fotos y los clips de cada mundo (un `filter`): la misma luz para todos los de un video.
REVELADO = {"cartel": "contrast(1.1) saturate(1.08)", "lamina": "contrast(0.96) saturate(0.78) sepia(0.1)", "plano": "contrast(1.05) saturate(0.7)",
            "arcade": "contrast(1.08) saturate(1.2)", "revista": "contrast(0.98) saturate(0.86) brightness(1.03)"}

# `oscuro` y `claro`: los dos suelos (la letra va en el otro). `vivo` y `fuerte`: el acento sobre el oscuro y sobre el claro.
# `otro` y `otro_fuerte`: el segundo color, para la otra mitad de un duelo y lo conocido de una escala.
COLORES = {
    "limon": {"oscuro": "#131313", "claro": "#fff8d6", "vivo": "#ffe600", "fuerte": "#b3261e", "otro": "#ff7a45", "otro_fuerte": "#1d6670"},
    "coral": {"oscuro": "#1f1235", "claro": "#fff1e8", "vivo": "#ff8064", "fuerte": "#b8321a", "otro": "#7fe3c6", "otro_fuerte": "#4b3a8c"},
    "menta": {"oscuro": "#052c2d", "claro": "#ecfaf2", "vivo": "#5cf0b2", "fuerte": "#0a6b4e", "otro": "#ffbe55", "otro_fuerte": "#a3481a"},
    "cielo": {"oscuro": "#0c2056", "claro": "#edf4ff", "vivo": "#7accff", "fuerte": "#1a4bc4", "otro": "#ffd84a", "otro_fuerte": "#b23a48"},
    "selva": {"oscuro": "#17301b", "claro": "#f4f2de", "vivo": "#c9f24d", "fuerte": "#33691e", "otro": "#ff9a68", "otro_fuerte": "#9a4a12"},
    "uva": {"oscuro": "#2c1040", "claro": "#f9effe", "vivo": "#f6a3ff", "fuerte": "#83209f", "otro": "#80e5ff", "otro_fuerte": "#1d5f86"},
}
CLAVES = {"mundo": MUNDOS, "color": COLORES}


def tonos(a: dict) -> dict[str, str]:
    """Los colores de este top, ya según su mundo: `fondo`, `letra`, `acento` y `sobre` (la letra que va encima de él), `otro`."""
    c = COLORES[a["color"]]
    if MUNDOS[a["mundo"]]["claro"]:
        return {"fondo": c["claro"], "letra": c["oscuro"], "acento": c["fuerte"], "sobre": c["claro"], "otro": c["otro_fuerte"]}
    return {"fondo": c["oscuro"], "letra": c["claro"], "acento": c["vivo"], "sobre": c["oscuro"], "otro": c["otro"]}


def nota_de(m: dict) -> str:
    """La letra de lo que se apunta sobre un dibujo: la de los textos, menos en la lámina, que lleva notas a mano."""
    return m.get("nota", m["texto"])


def fuentes_de(a: dict) -> list[str]:
    m = MUNDOS[a["mundo"]]
    return list(dict.fromkeys([m["titulo"], m["texto"], nota_de(m)]))


def css(a: dict) -> str:
    """Las fuentes y las variables de este top, detrás de puestos.css."""
    m = MUNDOS[a["mundo"]]
    caras = "\n".join(f'@font-face {{ font-family: "Pst {f}"; src: url("fonts/{FUENTES[f][0]}") format("truetype"); font-display: block; }}'
                      for f in fuentes_de(a))
    c = COLORES[a["color"]]
    return (f'{caras}\n:root{{{"".join(f"--pst-{k}:{v};" for k, v in tonos(a).items())}'
            f'--pst-revelado:{REVELADO[a["mundo"]]};--pst-velo:linear-gradient({c["vivo"]},{c["oscuro"]});'
            f'--pst-titulo:"Pst {m["titulo"]}";--pst-texto:"Pst {m["texto"]}";--pst-nota:"Pst {nota_de(m)}";--pst-interlinea:{m["alto"]};}}')
