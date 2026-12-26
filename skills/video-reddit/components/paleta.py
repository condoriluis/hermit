"""paleta.py — los colores del mundo de una Historia narrada: el `tono` da la familia y la `luz` la hora.

`de(tono, luz)` devuelve todos los colores con que se dibuja un lugar, su gente y sus objetos. Las superficies se tiñen con
la luz; lo que alumbra (`luz`) y el acento casi no cambian, y por eso de noche lo que importa es lo que se ve.
"""
from functools import lru_cache

LUCES = ("alba", "dia", "tarde", "noche")

# El color de cada superficie a pleno día.
BASES = {
    "noche": dict(pared="#8593bd", pared2="#6b78a6", suelo="#4d5880", mueble="#4b4467", madera="#7d6076", tela="#8f7f9f", claro="#e6e9f5", medio="#9aa5c6",
                  oscuro="#28305a", sombra="#0a0e22", acento="#ffb84d", acento2="#d4634d", luz="#ffd48a", planta="#446e74", papel="#f6eedc", metal="#a9b4d2"),
    "hogar": dict(pared="#edcaa0", pared2="#dcae7e", suelo="#a5633f", mueble="#87492f", madera="#bb7448", tela="#dc9a68", claro="#fff4e0", medio="#d8a578",
                  oscuro="#5c2f23", sombra="#2a120c", acento="#d1482a", acento2="#3d7d79", luz="#ffe0a0", planta="#64804a", papel="#fffaf0", metal="#c9b8a4"),
    "frio": dict(pared="#d3dee8", pared2="#b9c9d7", suelo="#8ea1b2", mueble="#5f7689", madera="#9aa7ae", tela="#7f9ab4", claro="#f7fafc", medio="#a5b8c8",
                 oscuro="#2f4559", sombra="#101c28", acento="#1f66dc", acento2="#df7148", luz="#fff6dd", planta="#5d8a80", papel="#ffffff", metal="#c4d1db"),
    "papel": dict(pared="#e9e2d3", pared2="#d2c9b6", suelo="#a39884", mueble="#6b6355", madera="#948672", tela="#b0a48e", claro="#fbf8ef", medio="#bfb5a0",
                  oscuro="#3f392f", sombra="#191611", acento="#c23220", acento2="#58706f", luz="#fff3cf", planta="#7c8566", papel="#fffdf7", metal="#cbc3b2"),
    "calle": dict(pared="#3f918a", pared2="#2f7774", suelo="#1f5658", mueble="#1f4c55", madera="#4d6a62", tela="#5da596", claro="#e6f7ec", medio="#6db5a4",
                  oscuro="#103c42", sombra="#041416", acento="#f6de45", acento2="#ff6f4c", luz="#fff0a0", planta="#3d8a5f", papel="#f8f6e4", metal="#9cc9bd"),
}
# Cuánto deja pasar de cada color (rojo, verde, azul), y el cielo: arriba, abajo, el astro y las nubes.
HORAS = {
    "alba": dict(filtro=(0.80, 0.74, 0.86), cielo=("#7f8fc4", "#ffc9a8", "#fff0d2", "#f0b6b0")),
    "dia": dict(filtro=(1.0, 1.0, 1.0), cielo=("#7db4dd", "#dff0f4", "#fffbe6", "#ffffff")),
    "tarde": dict(filtro=(0.97, 0.78, 0.66), cielo=("#c9604c", "#ffc77a", "#fff0b8", "#f59a6a")),
    "noche": dict(filtro=(0.46, 0.50, 0.70), cielo=("#070c24", "#2c3d72", "#f7ecc8", "#1b2751")),
}
# Lo que alumbra o importa: apenas se apaga con la hora.
PROPIOS = {"luz": 0.0, "acento": 0.3, "acento2": 0.55, "papel": 0.45, "claro": 0.7}


def rgb(c: str) -> tuple[int, int, int]:
    return int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)


def hexa(v) -> str:
    return "#" + "".join(f"{max(0, min(255, round(x))):02x}" for x in v)


def mezcla(a: str, b: str, k: float) -> str:
    """De `a` a `b`, `k` de 0 a 1."""
    return hexa(x + (y - x) * k for x, y in zip(rgb(a), rgb(b)))


def tintar(color: str, luz: str, cuanto: float = 1.0) -> str:
    """Un color con la luz de esa hora."""
    return hexa(x * (1 + (f - 1) * cuanto) for x, f in zip(rgb(color), HORAS[luz]["filtro"]))


@lru_cache(maxsize=None)
def _de(tono: str, luz: str) -> tuple:
    base, hora = BASES[tono], HORAS[luz]
    if tono == "hogar" and luz == "noche":  # la noche de una casa es parda, no azul
        base = {k: mezcla(c, "#a8543c", 0.2) if PROPIOS.get(k) is None else c for k, c in base.items()}
    fuera = {k: tintar(c, luz, PROPIOS.get(k, 1.0)) for k, c in base.items()}
    # El cielo es el de la hora, con un tercio del color de la historia: la misma noche no es igual en dos tonos.
    arriba, abajo, astro, nube = hora["cielo"]
    propio = tintar(base["pared2"], luz)
    fuera |= {"cielo": mezcla(arriba, propio, 0.38), "cielo2": mezcla(abajo, tintar(base["pared"], luz), 0.3), "astro": astro,
              "nube": mezcla(nube, propio, 0.3), "lejos": mezcla(tintar(base["pared2"], luz), abajo, 0.42),
              "lejos2": mezcla(tintar(base["oscuro"], luz), abajo, 0.2)}
    return tuple(fuera.items())


def de(tono: str, luz: str) -> dict[str, str]:
    """Los colores de una hora en un tono, y cuáles son (`_tono`, `_luz`)."""
    return {**dict(_de(tono, luz)), "_tono": tono, "_luz": luz}


def encendida(luz: str) -> bool:
    """¿Están encendidas las lámparas a esa hora?"""
    return luz in ("noche", "alba")
