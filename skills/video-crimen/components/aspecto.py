"""aspecto.py — cómo se ve cada caso: la época (las letras, la mesa donde se trabaja y cómo son las piezas) y su color.

`expediente.json` lo dice en `aspecto`: `{"epoca": "archivador", "color": "ambar"}`, elegidos por cuándo pasó y qué caso es.
Si un video vecino lleva los mismos dos, `hacer.py --revisa` lo avisa (`variedad.py` de video-base).

Las fuentes son las de `video-base/assets/fonts`; aquí no hay ninguna copia.
"""
# Cada fuente: su archivo en video-base/assets/fonts, su nombre en `declaracion.EM` y en `medidas.py`.
FUENTES = {
    "Playfair Display": ("PlayfairDisplay-Bold.ttf", "Playfair Display negrita", "playfair"),
    "Newsreader": ("Newsreader-Bold.ttf", "Newsreader mixta", "newsreader"),
    "Courier Prime": ("CourierPrime-Bold.ttf", "Courier Prime", "courier"),
    "Bebas Neue": ("BebasNeue-Regular.ttf", "Bebas Neue", "bebas"),
    "JetBrains Mono": ("JetBrainsMono-Bold.ttf", "JetBrains Mono", "jbmono"),
    "Archivo": ("Archivo-Bold.ttf", "Archivo mixta", "archivo"),
    "Inter": ("Inter-Bold.ttf", "Inter mixta", "inter-700"),
    "Anton": ("Anton-Regular.ttf", "Anton", "anton"),
    "Figtree": ("Figtree-Bold.ttf", "Figtree", "figtree"),
    "Bodoni Moda": ("BodoniModa-Bold.ttf", "Bodoni Moda mixta", "bodoni"),
    "Arimo": ("Arimo-Bold.ttf", "Arimo", "arimo"),
}

# `titulo` y `texto`: el par de letras del caso, y no hay más: con ellas van también sus periódicos, sus informes y sus letreros; `mayus`, si los títulos van en mayúsculas; `alto`, su interlineado. `mesa`: la
# superficie donde se investiga (`texturas.py`) y `luz`, la lámpara que la alumbra. `objeto`: el color del plástico o la chapa de sus cosas (`objetos.py`). `gira`: cuántos grados se tuerce un papel (en una pantalla, ninguno). `prende`: con qué se
# sujeta cada pieza del tablero (`chincheta`, `clip`, `cinta` o `nada`). `fotos`: en qué orden se enseñan las fotos.
# `musica` y `ambiente`: lo que suena si el caso no dice otra cosa (`ambiente.py`).
EPOCAS = {
    # Hasta los años cuarenta: hemeroteca y madera.
    "hemeroteca": {"titulo": "Playfair Display", "texto": "Newsreader", "mayus": False, "alto": 1.08, "mesa": "madera", "luz": "quinque", "gira": 1.6,
                   "prende": "cinta", "fotos": ("mesa", "lupa", "plena"), "musica": "cuerdas", "objeto": "#2e2a29", "ambiente": "sala"},
    # De los cincuenta a los setenta: carpetas y máquina de escribir.
    "archivador": {"titulo": "Courier Prime", "texto": "Courier Prime", "mayus": False, "alto": 1.12, "mesa": "corcho", "luz": "flexo", "gira": 2.2,
                   "prende": "chincheta", "fotos": ("lupa", "mesa", "plena"), "musica": "pulso", "objeto": "#8f3a26", "ambiente": "lluvia"},
    # Los ochenta y los noventa: cintas de video y grabadoras.
    "cinta": {"titulo": "Bebas Neue", "texto": "JetBrains Mono", "mayus": True, "alto": 1.0, "mesa": "metal", "luz": "tubo", "gira": 0.7,
              "prende": "cinta", "fotos": ("plena", "lupa", "mesa"), "musica": "sintetizador", "objeto": "#c8bca2", "ambiente": "cinta"},
    # Del dos mil para acá: pantallas, teléfonos y registros.
    "pantalla": {"titulo": "Archivo", "texto": "Inter", "mayus": False, "alto": 1.08, "mesa": "vidrio", "luz": "monitor", "gira": 0,
                 "prende": "nada", "fotos": ("plena", "mesa", "lupa"), "musica": "latido", "objeto": "#46515a", "ambiente": "ciudad"},
    # Lo que pasó al aire libre: el monte, el mar, una carretera.
    "campo": {"titulo": "Anton", "texto": "Figtree", "mayus": True, "alto": 1.1, "mesa": "lona", "luz": "linterna", "gira": 1.2,
              "prende": "clip", "fotos": ("plena", "lupa", "mesa"), "musica": "campanas", "objeto": "#646d49", "ambiente": "viento"},
    # Lo que se cuenta desde el juzgado: el sumario y la sala.
    "sumario": {"titulo": "Bodoni Moda", "texto": "Arimo", "mayus": False, "alto": 1.08, "mesa": "fieltro", "luz": "ventana", "gira": 0.5,
                "prende": "clip", "fotos": ("mesa", "plena", "lupa"), "musica": "piano", "objeto": "#4f2d2a", "ambiente": "sala"},
}

# `mesa` y su `letra`; el `acento` (el hilo, los pines) y la letra que va `sobre` él; el `papel`, su `tinta` y la `pluma` con
# que se marca; y `vivo`, la palabra que se dice en los subtítulos.
COLORES = {
    "ambar": {"mesa": "#1e1811", "letra": "#f6ead2", "acento": "#ffb042", "sobre": "#1e1811", "papel": "#efe2c6", "tinta": "#231a10", "pluma": "#b03c12", "vivo": "#ffb042"},
    "rojo": {"mesa": "#1a1214", "letra": "#f7e9e4", "acento": "#f0575c", "sobre": "#1a1214", "papel": "#efe5d8", "tinta": "#221516", "pluma": "#b3202a", "vivo": "#ff9396"},
    "hielo": {"mesa": "#101b26", "letra": "#e8f2f8", "acento": "#6fc3ee", "sobre": "#101b26", "papel": "#e5ecef", "tinta": "#12202b", "pluma": "#1f5f9e", "vivo": "#8fd6ff"},
    "marea": {"mesa": "#0a2427", "letra": "#e3f4f1", "acento": "#45d3b6", "sobre": "#0a2427", "papel": "#e4ebe3", "tinta": "#0c2426", "pluma": "#0b6a60", "vivo": "#74e8cf"},
    "oliva": {"mesa": "#1c2115", "letra": "#f0f2e2", "acento": "#cdd65c", "sobre": "#1c2115", "papel": "#ebe8d3", "tinta": "#1f2415", "pluma": "#5a5f0f", "vivo": "#e0e87c"},
    "violeta": {"mesa": "#1c1729", "letra": "#f0eafa", "acento": "#b9a0f7", "sobre": "#1c1729", "papel": "#eae6ee", "tinta": "#1f1a2b", "pluma": "#5b3fa8", "vivo": "#cdbafc"},
    "lino": {"mesa": "#d6cdb9", "letra": "#211c14", "acento": "#9c2417", "sobre": "#fff4e6", "papel": "#fbf8f0", "tinta": "#211c14", "pluma": "#9c2417", "vivo": "#ffb59f"},
}
# Lo que hace distinto un caso de su vecino (`variedad.avisos`), y todo lo que se elige.
CLAVES = {"epoca": EPOCAS, "color": COLORES}


def css(a: dict) -> str:
    """Las fuentes y las variables de este caso, detrás de expediente.css."""
    e, color = EPOCAS[a["epoca"]], COLORES[a["color"]]
    caras = "\n".join(f'@font-face {{ font-family: "Exp {f}"; src: url("fonts/{FUENTES[f][0]}") format("truetype"); font-display: block; }}'
                      for f in dict.fromkeys([e["titulo"], e["texto"]]))
    variables = "".join(f"--exp-{k}:{v};" for k, v in color.items())
    return (f'{caras}\n:root{{{variables}--exp-titulo:"Exp {e["titulo"]}";--exp-texto:"Exp {e["texto"]}";--exp-alto:{e["alto"]};--exp-objeto:{e["objeto"]};}}')
