"""aspecto.py — cómo se ve cada collage: de qué papel es, con qué tinta se imprimió y con qué letras se arma.

`escenas.json` lo dice en `aspecto`: `{"papel": "kraft", "letra": "taller"}`. El papel no es solo un color: trae su hoja, su
imprenta (a color, a una tinta con un acento, o a dos tintas), su cinta y su manera de poner los letreros. Si una vecina ya
lleva el mismo papel con la misma letra o la misma estructura, `hacer.py --revisa` lo avisa.

Las fuentes son las de `video-base/assets/fonts`; aquí no hay ninguna copia. Cada letra son dos familias, y no hay más.
"""
# Cada fuente: su archivo en video-base/assets/fonts y su nombre en `declaracion.EM` (lo que ocupa cada carácter).
FUENTES = {
    "Anton": ("Anton-Regular.ttf", "Anton"),
    "Archivo": ("Archivo-Bold.ttf", "Archivo mixta"),
    "Archivo Black": ("ArchivoBlack-Regular.ttf", "Archivo Black"),
    "Bebas Neue": ("BebasNeue-Regular.ttf", "Bebas Neue"),
    "Figtree": ("Figtree-Bold.ttf", "Figtree"),
    "Courier Prime": ("CourierPrime-Bold.ttf", "Courier Prime"),
    "Bodoni Moda": ("BodoniModa-Bold.ttf", "Bodoni Moda"),
    "JetBrains Mono": ("JetBrainsMono-Bold.ttf", "JetBrains Mono"),
}
# `titulo`: letreros y etiquetas, siempre en mayúsculas; `texto`: los subtítulos.
LETRAS = {
    "taller": {"titulo": "Archivo Black", "texto": "Figtree"},
    "cartel": {"titulo": "Anton", "texto": "Archivo"},
    "imprenta": {"titulo": "Bodoni Moda", "texto": "Courier Prime"},
    "manual": {"titulo": "Bebas Neue", "texto": "JetBrains Mono"},
}

# `tinta`: cómo imprime (`papel.entintar`). `fondos`: las hojas de las paredes, una por lugar y en orden; `suelos`, las del
# suelo. `hoja`: la textura de la pared. `letrero`: en qué va una palabra grande (`tira` rasgada, `cinta` de rotular o
# `cartel` de cartulina) con su fondo y su letra. `sub`: la tira del subtítulo, su letra y la de la palabra que se dice.
PAPELES = {
    "kraft": {
        "tinta": {"modo": "color", "oscura": "#2a1a24", "clara": "#f6ead2", "acento": "#d8432a", "filo": "#fbf6ea"},
        "fondos": ("#d9b685", "#e3a24f", "#8fb0a2", "#b9c7c4", "#d98d6e"), "suelos": ("#8a5a3a", "#3f5c5a", "#6b4a34", "#59626b", "#7a3f34"), "hoja": "kraft",
        "letrero": ("tira", "#d8432a", "#fff6e2"), "sub": ("#fbf6ea", "#2a1a1c", "#d8432a"), "cinta": "#e9d9a4", "oscuro": "#2a1a1c", "claro": "#fbf6ea",
    },
    "periodico": {
        "tinta": {"modo": "gris", "oscura": "#1c1917", "clara": "#efe6d2", "acento": "#d8321f", "filo": "#fdfaf1"},
        "fondos": ("#e6dac0", "#d8321f", "#cfc6b1", "#e9e0cb", "#a9a293"), "suelos": ("#23201d", "#efe6d2", "#4b463f", "#23201d", "#8f2417"), "hoja": "diario",
        "letrero": ("cartel", "#1c1917", "#fdfaf1"), "sub": ("#1c1917", "#fdfaf1", "#ff7a5f"), "cinta": "#f2e7c0", "oscuro": "#1c1917", "claro": "#fdfaf1",
    },
    "cartulina": {
        "tinta": {"modo": "color", "oscura": "#23204a", "clara": "#fff3da", "acento": "#ff5a3c", "filo": "#ffffff"},
        "fondos": ("#ffc93c", "#3fb8a8", "#ff8f6b", "#7f9cf0", "#f7a8c4"), "suelos": ("#ff5a3c", "#23204a", "#2f8f83", "#ffc93c", "#5a3f9a"), "hoja": "fibra",
        "letrero": ("cartel", "#23204a", "#ffe27a"), "sub": ("#ffffff", "#23204a", "#e0361a"), "cinta": "#ffffff", "oscuro": "#23204a", "claro": "#ffffff",
    },
    "plano": {
        "tinta": {"modo": "duo", "oscura": "#14264a", "clara": "#f5ecd5", "acento": "#f0813f", "media": "#8fc0cf", "filo": "#fffaf0"},
        "fondos": ("#2b6a94", "#f0813f", "#1d4a78", "#e8dcc0", "#3f8a96"), "suelos": ("#14264a", "#1d4a78", "#f0813f", "#2b6a94", "#e8dcc0"), "hoja": "fibra",
        "letrero": ("cinta", "#f0813f", "#14264a"), "sub": ("#fffaf0", "#14264a", "#d9591a"), "cinta": "#f3e3b0", "oscuro": "#14264a", "claro": "#fffaf0",
    },
    "riso": {
        "tinta": {"modo": "duo", "oscura": "#3b1a5a", "clara": "#fdeee2", "acento": "#ff6f7d", "media": "#ff9aa2", "filo": "#fff8f0"},
        "fondos": ("#ff8f8a", "#ffd166", "#6fc3b4", "#b79ae0", "#fdeee2"), "suelos": ("#3b1a5a", "#e0486a", "#3b1a5a", "#ffd166", "#6fc3b4"), "hoja": "fibra",
        "letrero": ("tira", "#3b1a5a", "#ffe9a8"), "sub": ("#fff8f0", "#3b1a5a", "#e0325a"), "cinta": "#fff2b8", "oscuro": "#3b1a5a", "claro": "#fff8f0",
    },
}
CLAVES = {"papel": PAPELES, "letra": LETRAS}
DISTINGUEN = CLAVES


def css(a: dict) -> str:
    """Las fuentes y las variables de este video, detrás de tokens.css."""
    letra, p = LETRAS[a["letra"]], PAPELES[a["papel"]]
    caras = "\n".join(f'@font-face {{ font-family: "Col {f}"; src: url("fonts/{FUENTES[f][0]}") format("truetype"); font-display: block; }}'
                      for f in dict.fromkeys(letra.values()))
    v = {"titulo": f'"Col {letra["titulo"]}"', "texto": f'"Col {letra["texto"]}"', "oscuro": p["oscuro"], "claro": p["claro"], "acento": p["tinta"]["acento"],
         "letrero": p["letrero"][1], "sobre": p["letrero"][2], "sub": p["sub"][0], "sub-letra": p["sub"][1], "sub-dicha": p["sub"][2]}
    return caras + "\n:root{" + "".join(f"--col-{k}:{x};" for k, x in v.items()) + "}"
