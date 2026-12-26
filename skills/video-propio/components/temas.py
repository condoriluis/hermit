"""temas.py — los cinco temas de «Video con tu material»: qué letra, qué colores, qué transición y qué paso lleva cada uno.

Cada tema es una manera de editar, no una paleta: dónde van las fotos lo dice `componer.py`, y cómo se mueve, `Tema.tsx`.
Aquí está lo que se elige (`TEMAS`, `LUCES`) y las palabras que el video pone por su cuenta (`FIJOS`).
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa hacer.py

TEMAS = ("viaje", "familia", "evento", "producto", "deporte")
LUCES = ("dia", "tarde", "noche")
ASPECTOS = {"tema": TEMAS, "luz": LUCES}

# Lo que el video dice sin que nadie lo haya escrito: solo si el plan no trae ese título. No cuentan nada que pueda ser falso.
FIJOS = {
    "es-419": {"viaje": ("El viaje", "Hasta la próxima"), "familia": ("Nosotros", "Para volver a verlo"),
               "evento": ("Ese día", "Gracias"), "producto": ("De cerca", "Así es"), "deporte": ("A jugar", "Hasta el próximo")},
    "en": {"viaje": ("The trip", "Until next time"), "familia": ("Us", "To watch again"),
           "evento": ("That day", "Thank you"), "producto": ("Up close", "This is it"), "deporte": ("Game on", "Until the next one")},
}

# La letra de cada tema: la de sus títulos y la de sus rótulos. `medida`, su nombre en anchos.json; `em`, lo que ocupa un
# carácter, para la caja del Editor; `alto`, el del renglón; `juntas`, el espacio entre letras; `mayus`, si va en mayúsculas.
LETRAS = {
    "viaje": {
        "titulo": {"familia": "Bebas Neue", "archivo": "BebasNeue-Regular.ttf", "medida": "bebas", "em": 0.44, "alto": 0.9, "juntas": 0.01, "mayus": True},
        "rotulo": {"familia": "Courier Prime", "archivo": "CourierPrime-Bold.ttf", "medida": "courier", "em": 0.6, "alto": 1.24, "juntas": 0.0, "mayus": False},
    },
    "familia": {
        "titulo": {"familia": "Caveat", "archivo": "Caveat-Bold.ttf", "medida": "caveat", "em": 0.46, "alto": 0.92, "juntas": 0.0, "mayus": False},
        "rotulo": {"familia": "Newsreader", "archivo": "Newsreader-Bold.ttf", "medida": "newsreader", "em": 0.51, "alto": 1.26, "juntas": 0.0, "mayus": False},
    },
    "evento": {
        "titulo": {"familia": "Bodoni Moda", "archivo": "BodoniModa-Bold.ttf", "medida": "bodoni", "em": 0.55, "alto": 1.06, "juntas": -0.005, "mayus": False},
        "rotulo": {"familia": "Figtree", "archivo": "Figtree-Bold.ttf", "medida": "figtree", "em": 0.54, "alto": 1.34, "juntas": 0.03, "mayus": False},
    },
    "producto": {
        "titulo": {"familia": "Archivo", "archivo": "Archivo-Bold.ttf", "medida": "archivo-var", "em": 0.52, "alto": 0.98, "juntas": -0.03, "mayus": False},
        "rotulo": {"familia": "JetBrains Mono", "archivo": "JetBrainsMono-Bold.ttf", "medida": "jbmono", "em": 0.6, "alto": 1.36, "juntas": -0.02, "mayus": False},
    },
    "deporte": {
        "titulo": {"familia": "Anton", "archivo": "Anton-Regular.ttf", "medida": "anton", "em": 0.48, "alto": 1.2, "juntas": 0.0, "mayus": True},
        "rotulo": {"familia": "Archivo", "archivo": "Archivo-Bold.ttf", "medida": "archivo-var", "em": 0.55, "alto": 1.2, "juntas": 0.0, "mayus": False},
    },
}
# Cuánto mide la letra en cada formato (vertical, horizontal): el título, el de la apertura, el rótulo y el pie de una foto.
TAMANOS = {
    "viaje": {"titulo": (150, 148), "apertura": (212, 218), "rotulo": (46, 48), "pie": (40, 38)},
    "familia": {"titulo": (124, 124), "apertura": (178, 186), "rotulo": (48, 46), "pie": (68, 62)},
    "evento": {"titulo": (122, 124), "apertura": (168, 178), "rotulo": (46, 44), "pie": (38, 36)},
    "producto": {"titulo": (98, 98), "apertura": (138, 142), "rotulo": (48, 46), "pie": (40, 38)},
    "deporte": {"titulo": (156, 152), "apertura": (226, 230), "rotulo": (48, 44), "pie": (40, 36)},
}

# Los colores, cerrados: el fondo, el papel de las fotos, la tinta, la tinta suave, el acento y lo que se escribe sobre él.
COLORES = {
    "viaje": {
        "dia": {"fondo": "#efe5d2", "papel": "#fffdf7", "tinta": "#17313a", "tenue": "#5c6f70", "acento": "#d9482b", "sobre": "#fffaf0"},
        "tarde": {"fondo": "#f3d9bd", "papel": "#fff8ee", "tinta": "#3d1f2b", "tenue": "#7d5a58", "acento": "#1f6f78", "sobre": "#fff6ea"},
        "noche": {"fondo": "#17252f", "papel": "#f4ecdc", "tinta": "#f4e9d3", "tenue": "#a9b3ae", "acento": "#f2a541", "sobre": "#17252f"},
    },
    "familia": {
        "dia": {"fondo": "#f6efe3", "papel": "#fffefb", "tinta": "#40322b", "tenue": "#7b6a5f", "acento": "#c96f4a", "sobre": "#fffaf3"},
        "tarde": {"fondo": "#e9ddd0", "papel": "#fffdf8", "tinta": "#4a2a2c", "tenue": "#806663", "acento": "#8a9a6b", "sobre": "#fffdf5"},
        "noche": {"fondo": "#3b3a45", "papel": "#fbf5ea", "tinta": "#f7eddc", "tenue": "#c3b9ae", "acento": "#e6a98b", "sobre": "#33323c"},
    },
    "evento": {
        "dia": {"fondo": "#1c1a1f", "papel": "#1c1a1f", "tinta": "#fbf6ec", "tenue": "#cfc5b4", "acento": "#d8b677", "sobre": "#1c1a1f"},
        "tarde": {"fondo": "#2a1220", "papel": "#2a1220", "tinta": "#fdf3ea", "tenue": "#d9bfb8", "acento": "#e9a98a", "sobre": "#2a1220"},
        "noche": {"fondo": "#0c1420", "papel": "#0c1420", "tinta": "#f4f6f9", "tenue": "#b5c0cc", "acento": "#c3ccd6", "sobre": "#0c1420"},
    },
    "producto": {
        "dia": {"fondo": "#f4f3ef", "papel": "#e6e4dd", "tinta": "#141414", "tenue": "#5e5c57", "acento": "#ff5a1f", "sobre": "#141414"},
        "tarde": {"fondo": "#ece4da", "papel": "#dccfc0", "tinta": "#211a16", "tenue": "#6a5c51", "acento": "#2f5d50", "sobre": "#f7f1e8"},
        "noche": {"fondo": "#17181b", "papel": "#26282d", "tinta": "#f3f3f0", "tenue": "#a3a5aa", "acento": "#d6ff4b", "sobre": "#17181b"},
    },
    "deporte": {
        "dia": {"fondo": "#101216", "papel": "#101216", "tinta": "#ffffff", "tenue": "#d0d4da", "acento": "#d4ff2a", "sobre": "#101216"},
        "tarde": {"fondo": "#170f0c", "papel": "#170f0c", "tinta": "#ffffff", "tenue": "#e0d2c8", "acento": "#ff6a13", "sobre": "#170f0c"},
        "noche": {"fondo": "#0a0f1f", "papel": "#0a0f1f", "tinta": "#ffffff", "tenue": "#c8d2ea", "acento": "#22d3ff", "sobre": "#0a0f1f"},
    },
}

# El paso: cuánto dura un plano si el plan no lo dice, en segundos, y entre qué va; a cuántos golpes por minuto va su música.
PASO = {
    "viaje": {"plano": 3.4, "entre": (1.6, 6.5), "pulso": (96, 108)},
    "familia": {"plano": 4.4, "entre": (2.4, 8.0), "pulso": (72, 84)},
    "evento": {"plano": 3.8, "entre": (1.8, 7.0), "pulso": (88, 100)},
    "producto": {"plano": 3.0, "entre": (1.4, 6.0), "pulso": (108, 118)},
    "deporte": {"plano": 2.3, "entre": (0.9, 5.0), "pulso": (136, 148)},
}
# Cómo se pasa de una escena a otra, y en cuántos cuadros: la de cambiar de sitio o de parte, la que la alterna para que no
# suene siempre igual, y la de seguir en lo mismo (un corte seco, sobre un golpe de la música).
TRANSICIONES = {
    "viaje": (("latigo", 14), ("latigo-sube", 14)),
    "familia": (("pagina", 24), ("disuelve", 22)),
    "evento": (("cortina", 26), ("telon", 24)),
    "producto": (("placa", 16), ("placa-sube", 16)),
    "deporte": (("tajo", 11), ("golpe", 8)),
}
# Cada cuánto, en segundos, cambia el plano dentro de una misma foto: nada se queda quieto más de esto.
CAMBIA = {"viaje": 3.4, "familia": 4.0, "evento": 3.6, "producto": 3.0, "deporte": 1.5}


def colores(tema: str, luz: str, acento: str | None = None) -> dict:
    c = dict(COLORES[tema][luz])
    if acento:
        c["acento"] = acento
        # Lo que se escribe encima, en el que más se separe: negro o blanco, por su claridad.
        r, g, b = (int(acento[i:i + 2], 16) / 255 for i in (1, 3, 5))
        c["sobre"] = "#141414" if 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2 > 0.22 else "#ffffff"
    return c
