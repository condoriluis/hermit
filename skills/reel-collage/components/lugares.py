"""lugares.py — los sitios del collage: cada uno, unas hojas de papel una delante de otra, con sus muebles recortados.

Un lugar se declara, no se programa: `LUGARES[nombre]` dice el dibujo de su pared, el de su suelo, qué hay detrás de la acción
y qué asoma delante de la cámara. `capas_de` las imprime en la tinta del video y dice dónde van; el director les da la cámara.

Las medidas van en personas: 1 es alguien de pie (`talla` del formato), `x` desde el centro y `y` desde el suelo hacia arriba.
Lo de `x` pequeña se ve en los dos formatos; lo de los lados, en horizontal.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from papel import hoja, nube, rasgar, rgb

# El cuadro, dónde pisan, cuánto mide alguien de pie y a qué distancia del centro se ponen dos que se enfrentan.
FORMATOS = {
    "vertical": {"ancho": 1080, "alto": 1920, "suelo": 1325, "talla": 750, "lado": 0.33},
    "horizontal": {"ancho": 1920, "alto": 1080, "suelo": 905, "talla": 640, "lado": 0.78},
}
AIRE = 0.16  # lo que cada hoja sobra por cada lado: la cámara se mueve dentro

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
               "cerca": [("refri", -0.55, 0, 1.12), ("estufa", 0.5, 0, 1.1), ("mesa", 1.25, 0, 1.0), ("planta", -1.25, 0, 1.0)],
               "delante": [("taza", -0.52, 1.9), ("platos", 0.60, 1.5), ("sarten", 1.45, 1.6)]},
    "sala": {"pared": "rayas", "suelo": "tablas",
             "lejos": [("ventana", 0.32, 0.86, 1.1), ("ventana", -1.3, 0.86, 1.0)],
             "cerca": [("sofa", -0.12, 0, 1.15), ("lampara", 0.55, 0, 1.1), ("librero", 1.28, 0, 1.0), ("planta", -1.2, 0, 1.2)],
             "delante": [("planta", -0.58, 1.5), ("libros", 0.5, 1.5), ("libros", 1.5, 1.4)]},
    "recamara": {"pared": "lunares", "suelo": "tablas",
                 "lejos": [("ventana", 0.1, 0.9, 1.15), ("ventana", 1.35, 0.9, 1.0)],
                 "cerca": [("cama", -0.05, 0, 1.45), ("buro", 0.6, 0, 1.1), ("librero", -1.3, 0, 1.0), ("lampara", 1.2, 0, 1.0)],
                 "delante": [("taza", 0.5, 1.9), ("planta", -0.6, 1.4), ("silla", 1.5, 1.2)]},
    "calle": {"pared": "cielo", "suelo": "asfalto", "lomas": ("techos", "techos"),
              "lejos": [("nube", -0.38, 1.6, 1.2), ("nube", 0.42, 1.95, 0.9), ("nube", 1.3, 1.3, 1.2), ("nube", -1.3, 1.25, 1.0)],
              "cerca": [("edificio", -0.62, 0, 0.9), ("casa", 0.55, 0, 1.05), ("edificio", 1.45, 0, 0.85), ("farol", -1.2, 0, 0.8)],
              "delante": [("arbusto", -0.5, 1.5), ("arbusto", 0.62, 1.2), ("caja", 1.4, 1.2)]},
    "parque": {"pared": "cielo", "suelo": "pasto", "lomas": ("loma", "loma"),
               "lejos": [("nube", 0.35, 1.75, 1.3), ("nube", -0.42, 1.35, 0.9), ("nube", 1.35, 1.35, 1.1)],
               "cerca": [("arbol", -0.55, 0, 1.05), ("banca", 0.42, 0, 1.0), ("arbol", 1.35, 0, 0.95), ("farol", -1.3, 0, 0.85)],
               "delante": [("arbusto", -0.55, 1.7), ("arbusto", 0.6, 1.4), ("planta", 1.45, 1.4)]},
    "cielo": {"pared": "cielo", "suelo": "nubes", "lomas": ("loma",),
              "lejos": [("nube", -0.4, 1.55, 1.3), ("nube", 0.4, 1.05, 1.6), ("nube", 1.3, 1.5, 1.2), ("nube", -1.3, 0.9, 1.4)],
              "cerca": [("nube", 0.5, 0.18, 1.5), ("nube", -0.55, 0.5, 1.3), ("nube", 1.3, 0.3, 1.5)],
              "delante": [("nube", -0.4, 2.4), ("nube", 0.55, 2.0), ("nube", 1.5, 2.2)]},
    "oficina": {"pared": "rayas", "suelo": "tablero",
                "lejos": [("ventana", -0.3, 0.9, 1.1), ("ventana", 0.42, 0.9, 1.1), ("ventana", 1.4, 0.9, 1.1)],
                "cerca": [("librero", -0.6, 0, 1.05), ("escritorio", 0.4, 0, 1.25), ("planta", 1.2, 0, 1.3), ("puerta", -1.35, 0, 1.0)],
                "delante": [("taza", -0.5, 2.0), ("caja", 0.6, 1.3), ("telefono", 1.45, 1.4)]},
    "tribunal": {"pared": "tablones", "suelo": "tablero",
                 "lejos": [("columna", -0.6, 0.0, 1.12), ("columna", 0.6, 0.0, 1.12), ("columna", 1.4, 0, 1.12), ("columna", -1.4, 0, 1.12)],
                 "cerca": [("estrado", 0.0, 0.12, 1.5)],
                 "delante": [("mazo", 0.52, 1.0), ("balanza", -0.55, 0.9), ("balanza", 1.5, 1.0)]},
    "ring": {"pared": "rayos", "suelo": "lona", "lejos": [], "cerca": [],
             "delante": [("campana", -0.5, 1.7), ("trofeo", 0.58, 1.3), ("silla", 1.5, 1.2)]},
    "taller": {"pared": "cuadricula", "suelo": "tablas",
               "lejos": [("engrane", -0.42, 1.25, 1.1), ("engrane", 0.45, 1.5, 0.8), ("ventana", 1.3, 0.85, 1.1)],
               "cerca": [("mesa", 0.42, 0, 1.25), ("escalera", -0.6, 0, 1.05), ("librero", 1.35, 0, 1.0), ("caja", -1.25, 0, 1.2)],
               "delante": [("martillo", -0.5, 1.7), ("caja", 0.62, 1.4), ("engrane", 1.5, 1.4)]},
    "mesa": {"pared": "cuadricula", "suelo": "papeles", "lejos": [], "cerca": [], "delante": [("taza", 0.56, 2.0), ("lupa", -0.5, 1.4), ("telefono", 1.5, 1.4)]},
}
for _l in LUGARES.values():  # no hay libros sueltos: son una caja
    _l["delante"] = [("caja" if n == "libros" else n, x, k) for n, x, k in _l["delante"]]


def _mezcla(a: np.ndarray, color, m: np.ndarray, k: float) -> np.ndarray:
    m = (m * k)[..., None]
    return a * (1 - m) + (np.asarray(color, np.float32) if not isinstance(color, str) else rgb(color)) * m


def _lapiz(ancho: int, alto: int, dibuja) -> np.ndarray:
    im = Image.new("L", (ancho, alto), 0)
    dibuja(ImageDraw.Draw(im))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255


def pared(ancho: int, alto: int, tipo: str, color: str, p: dict, semilla: int, u: float) -> np.ndarray:
    """La hoja del fondo con su dibujo, impreso un poco gastado. `u`: cuántos píxeles mide una persona."""
    a = hoja(ancho, alto, color, "fibra" if p["hoja"] == "diario" and tipo not in ("rayas", "lunares", "cuadricula", "cielo") else p["hoja"], semilla)
    claro, oscuro = rgb(p["claro"]), rgb(p["oscuro"])
    y, x = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    gasto = np.clip(0.80 + nube(ancho, alto, 7, semilla + 5) * 0.5, 0, 1)
    if tipo == "azulejos":
        c = u * 0.17
        ix, iy = np.floor(x / c), np.floor(y / c)
        tono = np.sin(ix * 12.9 + iy * 78.2) * 43758.5
        a = a * (1 + ((tono - np.floor(tono)) - 0.5)[..., None] * 0.13)
        junta = np.clip(3.2 - np.minimum(np.minimum(x % c, c - x % c), np.minimum(y % c, c - y % c)), 0, 1)
        luz = np.clip(1 - np.abs(np.minimum(x % c, y % c) - 9) / 2.5, 0, 1)
        a = _mezcla(_mezcla(a, claro, luz, 0.35), claro, junta * gasto, 0.85)
    elif tipo == "rayas":
        c = u * 0.24
        a = _mezcla(a, oscuro, ((x % c) < c * 0.5) * gasto, 0.13)
        a = _mezcla(a, claro, (np.abs(x % c - c * 0.25) < 3) * gasto, 0.5)
        a = _mezcla(a, oscuro, (y > (alto - 420) * 0.84) * gasto * 1.0, 0.16)
    elif tipo == "lunares":
        c = u * 0.2
        fila = np.floor(y / c)
        r = np.hypot((x + (fila % 2) * c / 2) % c - c / 2, y % c - c / 2)
        a = _mezcla(a, claro, np.clip(c * 0.17 - r, 0, 1) * gasto, 0.6)
    elif tipo == "cuadricula":
        c = u * 0.09
        fina = np.maximum((x % c) < 2, (y % c) < 2) * 1.0
        gorda = np.maximum((x % (c * 5)) < 4, (y % (c * 5)) < 4) * 1.0
        a = _mezcla(a, claro if rgb(color).mean() < 150 else oscuro, np.maximum(fina * 0.4, gorda) * gasto, 0.42)
    elif tipo == "rayos":
        cx, cy = ancho / 2, (alto - 420) * 0.7
        ang = np.arctan2(y - cy, x - cx)
        a = _mezcla(a, claro, (np.sin(ang * 14) > 0) * gasto, 0.42)
    elif tipo == "tablones":
        c = u * 0.42
        a = _mezcla(a, oscuro, np.clip(6 - np.abs(x % c - 3), 0, 1) * 1.0, 0.5)
        marco = np.maximum(np.abs(x % c - c / 2) - c * 0.33, np.abs((y % (c * 2)) - c) - c * 0.8)
        a = _mezcla(a, oscuro, np.clip(4 - np.abs(marco), 0, 1) * gasto, 0.38)
        a = _mezcla(a, claro, np.clip(3 - np.abs(marco + 7), 0, 1) * gasto, 0.35)
    elif tipo == "cielo":
        c = u * 0.055  # el cielo se aclara hacia el horizonte en puntos de imprenta
        cerca = np.clip(y / (alto - 420) * 1.3 - 0.1, 0, 1)
        r = np.hypot((x + (np.floor(y / c) % 2) * c / 2) % c - c / 2, y % c - c / 2)
        a = _mezcla(a, claro, np.clip(cerca * c * 0.62 - r, 0, 1) * gasto, 0.62)
    vin = np.clip(np.hypot((x / ancho - 0.5) * 1.1, (y / alto - 0.42)) * 1.5 - 0.35, 0, 1)
    return np.clip(a * (1 - vin[..., None] * 0.30), 0, 255)


def suelo(ancho: int, alto: int, tipo: str, color: str, p: dict, semilla: int, u: float, cx: float) -> np.ndarray:
    """La hoja del suelo, con las líneas de su dibujo yendo a un punto de fuga: no es una franja plana."""
    a = hoja(ancho, alto, color, "kraft" if p["hoja"] == "kraft" else "fibra", semilla)
    claro, oscuro = rgb(p["claro"]), rgb(p["oscuro"])
    y, x = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    gasto = np.clip(0.78 + nube(ancho, alto, 6, semilla + 5) * 0.55, 0, 1)
    f = u * 0.55
    hondo = f / (y + f)            # 1 en el borde de atrás, menos al acercarse
    px, pz = (x - cx) * hondo, f * 2.2 * (1 - hondo) * 2
    tinta = claro if rgb(color).mean() < 128 else oscuro
    if tipo == "tablero":
        c = u * 0.2
        a = _mezcla(a, tinta, ((np.floor(px / c) + np.floor(pz / c)) % 2) * gasto, 0.30)
    elif tipo == "tablas":
        c = u * 0.16
        a = _mezcla(a, oscuro if rgb(color).mean() > 60 else claro, np.clip(2.6 - np.abs(px % c) / hondo * 1.0, 0, 1) * gasto, 0.5)
        tono = np.sin(np.floor(px / c) * 12.9) * 43758.5
        a = a * (1 + ((tono - np.floor(tono)) - 0.5)[..., None] * 0.16)
    elif tipo == "asfalto":
        raya = (np.abs(pz - u * 0.62) < u * 0.045) * ((px % (u * 0.5)) < u * 0.29)
        a = _mezcla(a, tinta, raya * gasto, 0.85)
        a = _mezcla(a, claro, np.clip(nube(ancho, alto, 3, semilla + 8) * 5 - 3.4, 0, 1), 0.35)
    elif tipo == "lona":
        a = _mezcla(a, tinta, (np.abs(pz - u * 0.16) < 7) * gasto, 0.8)
        r = np.hypot(px, (pz - u * 0.75) * 0.9)
        a = _mezcla(a, tinta, (np.abs(r - u * 0.4) < 9) * gasto, 0.6)
    elif tipo in ("pasto", "nubes"):
        a = _mezcla(a, tinta, np.clip(np.sin(x * 0.21 + nube(ancho, alto, 40, semilla + 9) * 9) * np.sin(y * 0.13 + x * 0.02) * 4 - 2.5, 0, 1) * gasto, 0.32)
    elif tipo == "papeles":
        for i in range(5):
            r = np.random.default_rng(semilla + 60 + i)
            t, qx, qz = r.uniform(-0.6, 0.6), r.uniform(-0.8, 0.8) * u, r.uniform(0.3, 1.5) * u
            dx, dz = px - qx, pz - qz
            m = np.maximum(np.abs(dx * np.cos(t) + dz * np.sin(t)) - u * 0.2, np.abs(-dx * np.sin(t) + dz * np.cos(t)) - u * 0.27)
            a = _mezcla(_mezcla(a, oscuro, np.clip(1 - m / 16, 0, 1) * (m > 0), 0.35), claro, np.clip(-m, 0, 1), 0.85)
    sombra = np.clip(1 - y / (u * 0.13), 0, 1)
    return np.clip(a * (1 - sombra[..., None] * 0.34) * (1 - np.clip(y / alto - 0.45, 0, 1)[..., None] * 0.32), 0, 255)


def _techos(semilla: int, alto: float):
    r = np.random.default_rng(semilla)
    cortes = np.sort(r.random(9))
    alturas = r.random(10) * alto

    def onda(t):
        return alturas[np.searchsorted(cortes, t)]
    return onda


def _loma(semilla: int, alto: float):
    f = np.random.default_rng(semilla).random(3) * 6.28
    return lambda t: alto * (0.5 + 0.32 * np.sin(t * 7 + f[0]) + 0.18 * np.sin(t * 15 + f[1]))


def capas_de(lugar: str, k: int, formato: str, p: dict, semilla: int) -> tuple[list[dict], list[dict]]:
    """Las hojas y los muebles de un lugar: `hojas` ({"nombre", "w", "h", "x", "y", "hondo", "hace"}, en píxeles del cuadro: `hace()` la imprime) y
    `piezas` ({"objeto", "x", "y", "alto", "hondo"}, que imprime el director). `hondo`: 0 lejos, 1 la acción, más delante."""
    f, l = FORMATOS[formato], LUGARES[lugar]
    A, H, u, piso = f["ancho"], f["alto"], f["talla"], f["suelo"]
    mx, my = round(A * AIRE), round(H * AIRE * 0.7)
    atras = piso - round(u * 0.13)  # el suelo empieza detrás de los pies
    color, bajo = p["fondos"][k % len(p["fondos"])], p["suelos"][k % len(p["suelos"])]
    W = A + 2 * mx
    hojas = [{"nombre": "pared", "w": W, "h": atras + my + 420, "hace": lambda: Image.fromarray(pared(W, atras + my + 420, l["pared"], color, p, semilla, u).astype(np.uint8)), "x": -mx, "y": -my, "hondo": 0.25}]
    for n, tipo in enumerate(l.get("lomas", ())):
        alto = round(u * (0.95 - 0.33 * n)) + 330
        tono = rgb(color) * (0.80 - 0.16 * n) + rgb(bajo) * (0.10 + 0.16 * n)
        tono = "#" + "".join(f"{int(np.clip(v, 0, 255)):02x}" for v in tono)
        onda = (_techos if tipo == "techos" else _loma)(semilla + 30 + n, u * (0.42 - 0.1 * n))
        hojas.append({"nombre": tipo, "w": W, "h": alto, "hace": lambda alto=alto, tono=tono, n=n, onda=onda: rasgar(hoja(W, alto, tono, "fibra", semilla + 20 + n), arriba=22, semilla=semilla + 40 + n, onda=onda), "x": -mx, "y": atras - alto + 400, "hondo": 0.4 + 0.12 * n, "sombra": True})
    hondo = H - atras + my + 40
    hojas.append({"nombre": "suelo", "w": W, "h": hondo, "hace": lambda: rasgar(suelo(W, hondo, l["suelo"], bajo, p, semilla + 3, u, mx + A / 2), arriba=26, semilla=semilla + 4), "x": -mx, "y": atras - 20, "hondo": 0.85, "sombra": True})
    piezas = []
    for n, x, y, m in l["lejos"]:
        piezas.append({"objeto": n, "x": x, "y": y, "alto": MIDE[n] * m, "hondo": 0.35})
    for n, x, y, m in l["cerca"]:
        piezas.append({"objeto": n, "x": x, "y": y + 0.09, "alto": MIDE[n] * m, "hondo": 0.7})
    abajo = (H - piso) / u
    if formato == "vertical":
        # Lo de abajo no queda vacío: la orilla de una mesa, muy cerca de la cámara, con las cosas de este sitio encima.
        tono = p["suelos"][(k + 2) % len(p["suelos"])]
        orilla = round(H * 0.17)
        hojas.append({"nombre": "orilla", "w": W, "h": orilla, "hace": lambda: rasgar(hoja(W, orilla, tono, "kraft" if p["hoja"] == "kraft" else "fibra", semilla + 70), arriba=30, semilla=semilla + 71), "x": -mx, "y": H - 170, "hondo": 1.5, "sombra": True})
    for i, (n, x, m) in enumerate(l["delante"]):
        if formato == "horizontal":
            # En el centro van los subtítulos: lo de delante, en las esquinas.
            if i > 1 or (n == "arbusto" and i == 1):
                continue
            x = 1.22 if x > 0 else -1.22
        alto_ = MIDE[n] * m * (1.12 if formato == "vertical" else 1)
        # De pie en la orilla o, en horizontal, asomando por las esquinas: más de la mitad queda dentro del cuadro.
        piezas.append({"objeto": n, "x": x * 1.02, "y": -abajo + 0.14 if formato == "vertical" else -abajo - alto_ * 0.42, "alto": alto_, "hondo": 1.5, "delante": True})
    limite = A / u / 2 + 0.45
    return hojas, [q for q in piezas if abs(q["x"]) < limite]
