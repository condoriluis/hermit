"""aspecto.py — cómo se ve cada análisis: su diseño y su color, elegidos para lo que cuenta.

`montaje.json` lo dice en `aspecto`: `{"diseno": "gaceta", "color": "pizarra"}`. Un diseño no es solo una letra: trae
además su lugar, el material de su mesa, su luz, cómo caen los papeles y cómo se mueve la cámara (`assets/disenos/`, los papeles).
Si un vecino ya lleva el mismo diseño con el mismo color, `hacer.py --revisa` lo avisa.

Las fuentes son las de `video-base/assets/fonts`; aquí no hay ninguna copia, salvo la de los subtítulos de siempre.
"""
from pathlib import Path

DISENOS_CSS = Path(__file__).resolve().parent.parent / "assets" / "disenos"

# Cada fuente: su archivo en video-base/assets/fonts, su nombre en `declaracion.EM` y el que tiene en `anchos.json`.
FUENTES = {
    "Newsreader": ("Newsreader-Bold.ttf", "Newsreader mixta", "newsreader"),
    "Archivo": ("Archivo-Bold.ttf", "Archivo mixta", "archivo-var"),
    "Archivo Black": ("ArchivoBlack-Regular.ttf", "Archivo Black mixta", "archivo"),
    "Inter": ("Inter-Bold.ttf", "Inter mixta", "inter-700"),
    "Anton": ("Anton-Regular.ttf", "Anton", "anton"),
    "JetBrains Mono": ("JetBrainsMono-Bold.ttf", "JetBrains Mono", "jbmono"),
    "Figtree": ("Figtree-Bold.ttf", "Figtree", "figtree"),
}
# `titulo` y `texto`: el par de letras; `subs`, cuál de las dos lleva los subtítulos: un video no lleva una tercera. `mayus`: si los
# títulos van en mayúsculas. `alto`: su interlineado.
# `lugar`: dónde pasa (`maqueta.py`), con su mesa, lo de detrás y su luz; `claro`, si es de día. `llega`: cómo cae un papel en la mesa,
# `giro`, cuánto se queda torcido, y `camara`, con qué curva y a qué paso se mueve: (curva, veces lo normal). `cruza`: hacia dónde se
# va a la prueba siguiente (x, y) y qué objeto pasa delante.
DISENOS = {
    "gaceta": {"subs": "Archivo", "titulo": "Newsreader", "texto": "Archivo", "mayus": False, "alto": 1.06,
               "lugar": "archivo", "claro": False, "llega": "desliza", "giro": 1.0, "camara": ("power2.inOut", 1.0), "cruza": (-1, 0, "carpeta")},
    "presupuesto": {"subs": "Archivo Black", "titulo": "Archivo Black", "texto": "Inter", "mayus": False, "alto": 1.08,
                    "lugar": "estudio", "claro": True, "llega": "encaja", "giro": 0.0, "camara": ("power3.inOut", 0.85), "cruza": (-1, 0, "plano")},
    "pleno": {"subs": "Archivo", "titulo": "Anton", "texto": "Archivo", "mayus": True, "alto": 1.14,
              "lugar": "hemiciclo", "claro": False, "llega": "baja", "giro": 0.4, "camara": ("sine.inOut", 1.25), "cruza": (1, 0, "acta")},
    "auditoria": {"subs": "JetBrains Mono", "titulo": "JetBrains Mono", "texto": "JetBrains Mono", "mayus": False, "alto": 1.16,
                  "lugar": "oficina", "claro": False, "llega": "golpea", "giro": 0.0, "camara": ("expo.inOut", 0.7), "cruza": (0, -1, "archivador")},
    "barrio": {"subs": "Figtree", "titulo": "Figtree", "texto": "Figtree", "mayus": False, "alto": 1.08,
               "lugar": "corcho", "claro": True, "llega": "cuelga", "giro": 1.5, "camara": ("power1.inOut", 1.0), "cruza": (0, 1, "fotos")},
}

# `fondo` y su `letra`; el `acento` y la letra que va `sobre` él; el `papel` de los documentos y su `tinta`; `reves`, el
# suelo de la otra versión, con su letra y su acento; y `vivo`, la cifra en los subtítulos sobre una foto o un fondo oscuro.
# `mesa`, `pared` y `luz`: la mesa donde se ponen las pruebas, el lugar de detrás y la lámpara (`maqueta.py`).
COLORES = {
    "pizarra": {"fondo": "#13212c", "mesa": "#33424d", "pared": "#1b2731", "luz": "#ffe2b0", "letra": "#f1f6f8", "acento": "#ffc23d", "sobre": "#13212c", "papel": "#f4f1e8", "tinta": "#17222b",
                "reves": "#f4f1e8", "reves-letra": "#17222b", "reves-acento": "#8a5a00", "vivo": "#ffd21f"},
    "imprenta": {"fondo": "#f3efe5", "mesa": "#5b3620", "pared": "#2a1d17", "luz": "#ffd9a0", "letra": "#17181c", "acento": "#b3261e", "sobre": "#fff6f0", "papel": "#fffdf7", "tinta": "#17181c",
                 "reves": "#1d1e23", "reves-letra": "#f3efe5", "reves-acento": "#ff9a8c", "vivo": "#ffd21f"},
    "salvia": {"fondo": "#dbe6da", "mesa": "#3c4a35", "pared": "#1d2a20", "luz": "#ffe7b4", "letra": "#11241b", "acento": "#14603d", "sobre": "#f2fbf4", "papel": "#fbfdf8", "tinta": "#11241b",
               "reves": "#11261d", "reves-letra": "#e9f3e8", "reves-acento": "#84dba8", "vivo": "#d8ff5c"},
    "cielo": {"fondo": "#e2eaf4", "mesa": "#2f3f5c", "pared": "#17223a", "luz": "#ffe6bd", "letra": "#101d36", "acento": "#1c49b0", "sobre": "#f3f7ff", "papel": "#fcfdff", "tinta": "#101d36",
              "reves": "#101d36", "reves-letra": "#e8effa", "reves-acento": "#9dbcff", "vivo": "#ffe14a"},
    "ladrillo": {"fondo": "#38160f", "mesa": "#6a2f1d", "pared": "#2c140e", "luz": "#ffcf9a", "letra": "#fdefe7", "acento": "#ff9e6d", "sobre": "#38160f", "papel": "#f8ece2", "tinta": "#33160f",
                 "reves": "#f8ece2", "reves-letra": "#33160f", "reves-acento": "#a13a12", "vivo": "#ffc44d"},
    "tiza": {"fondo": "#15302a", "mesa": "#2b4a40", "pared": "#13251f", "luz": "#f6eeb8", "letra": "#eef7f1", "acento": "#9fe3b4", "sobre": "#15302a", "papel": "#f1f3e9", "tinta": "#15302a",
             "reves": "#f1f3e9", "reves-letra": "#15302a", "reves-acento": "#1f6a44", "vivo": "#e6ff66"},
}
CLAVES = {"diseno": DISENOS, "color": COLORES}


def es_claro(color: str) -> bool:
    """Si sobre ese color el subtítulo va en letra oscura y sin contorno."""
    r, g, b = (int(color[i:i + 2], 16) for i in (1, 3, 5))
    return 0.299 * r + 0.587 * g + 0.114 * b > 128


def fuentes_de(a: dict) -> list[str]:
    """Las fuentes que usa este análisis, sin repetir."""
    d = DISENOS[a["diseno"]]
    return list(dict.fromkeys([d["titulo"], d["texto"]]))


def css(a: dict) -> str:
    """Las fuentes, las variables y lo propio de este diseño, detrás de analisis.css."""
    d, color = DISENOS[a["diseno"]], COLORES[a["color"]]
    caras = "\n".join(f'@font-face {{ font-family: "Pol {f}"; src: url("fonts/{FUENTES[f][0]}") format("truetype"); '
                      f'font-display: block; }}' for f in fuentes_de(a))
    variables = "".join(f"--po-{k}:{v};" for k, v in color.items())
    # El subrayado de un documento va sobre su papel: con un acento claro no se vería, y ahí va el de la otra versión.
    marca = color["acento" if es_claro(color["fondo"]) else "reves-acento"]
    variables += f"--po-marca:{marca};"
    # Las letras que van sobre el lugar, sin papel debajo: claras de noche y de tinta de día, con su sombra o su niebla.
    aire = ((color["tinta"], marca, "rgba(252,251,246,.9)", "rgba(252,251,246,.72)", "rgba(255,252,244,.9)") if d["claro"]
            else ("#ffffff", color["vivo"], "rgba(0,0,0,.75)", "rgba(9,9,12,.5)", "rgba(8,8,10,.8)"))
    variables += "".join(f"--po-aire{k}:{v};" for k, v in zip(("", "-vivo", "-sombra", "-velo", "-franja"), aire))
    variables += f"--po-sombra:rgba(0,0,0,{0.6 if d['claro'] else 0.72});"
    propio = (DISENOS_CSS / f"{a['diseno']}.css").read_text(encoding="utf-8")
    return (f'{caras}\n:root{{{variables}--po-titulo:"Pol {d["titulo"]}";--po-texto:"Pol {d["texto"]}";'
            f'--po-subtitulos:"Pol {d["subs"]}";}}\n{propio}')
