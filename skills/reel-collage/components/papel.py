"""papel.py — de una figura (esculpida en `taller/`, una foto de banco o un recorte del usuario) a un papel impreso y cortado
con tijera: su tinta y su trama, su filo blanco irregular, su canto y, aparte, su sombra.

    pieza = imprimir(im, alto=900, tinta=INK, semilla=3)      # Image RGBA, con aire alrededor (`AIRE`)
    sombra = sombra_de(pieza)                                # a un cuarto: estirada se ve suave y pesa poco
    fondo = hoja(1300, 2300, "#e9dcc0", "fibra", 5)          # una hoja de papel, sin costuras
    tira = rasgar(hoja(...), arriba=40, semilla=2)           # con el borde de arriba rasgado y su blanco

Solo numpy y Pillow. La misma entrada da siempre la misma imagen, píxel por píxel: la semilla es de la pieza.
"""
import numpy as np
from PIL import Image, ImageFilter

AIRE = 26  # el margen de cada pieza: donde caben el filo y el canto

rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def nube(ancho: int, alto: int, celda: float, semilla: int, octavas: int = 1) -> np.ndarray:
    """Ruido suave de -1 a 1, con manchas de unos `celda` píxeles."""
    r = np.random.default_rng(semilla)
    fuera, peso = np.zeros((alto, ancho), np.float32), 0.0
    for o in range(octavas):
        c = max(1.0, celda / 2 ** o)
        chico = r.random((int(alto / c) + 3, int(ancho / c) + 3)).astype(np.float32)
        im = Image.fromarray(chico, "F").resize((int(chico.shape[1] * c) + 1, int(chico.shape[0] * c) + 1), Image.BICUBIC)
        fuera += (np.asarray(im)[:alto, :ancho] * 2 - 1) / 2 ** o
        peso += 1 / 2 ** o
    return fuera / peso


def trama(ancho: int, alto: int, celda: float, angulo: float) -> np.ndarray:
    """La pantalla de puntos de una imprenta: de 0, el centro del punto, a 1."""
    y, x = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    a = np.deg2rad(angulo)
    u, v = (x * np.cos(a) + y * np.sin(a)) / celda, (-x * np.sin(a) + y * np.cos(a)) / celda
    return 0.5 - 0.25 * (np.cos(2 * np.pi * u) + np.cos(2 * np.pi * v))


def _puntos(luz: np.ndarray, celda: float, angulo: float) -> np.ndarray:
    """Cuánta tinta cae en cada píxel: 1 lleno, 0 papel."""
    alto, ancho = luz.shape
    return np.clip((1 - luz - trama(ancho, alto, celda, angulo)) * celda * 0.9 + 0.5, 0, 1)


def _gauss(a: np.ndarray, r: float) -> np.ndarray:
    return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def entintar(c: np.ndarray, tinta: dict, semilla: int) -> np.ndarray:
    """La imagen (0 a 255) como sale de la imprenta de este video: `tinta["modo"]`.

    - `color`: revista vieja: sus colores en pocos tonos y las sombras en puntos de la tinta oscura.
    - `gris`: periódico: puntos negros sobre papel, y solo lo que más color tiene lleva el color de acento.
    - `duo`: dos tintas planas del video, la clara y la oscura, con puntos entre las dos.
    """
    alto, ancho = c.shape[:2]
    luz = (c @ np.array([0.3, 0.59, 0.11], np.float32)) / 255
    luz = np.clip((luz - 0.06) / 0.80, 0, 1) ** 0.82
    celda = tinta.get("celda", 8)
    oscura, clara = rgb(tinta["oscura"]), rgb(tinta["clara"])
    grano = nube(ancho, alto, 2.2, semilla)[..., None]
    if tinta["modo"] == "color":
        maxi, mini = c.max(-1, keepdims=True), c.min(-1, keepdims=True)
        vivo = np.clip((c - (maxi + mini) / 2) * 1.22 + (maxi + mini) / 2, 0, 255)
        plano = np.clip(vivo / np.maximum(luz[..., None] * 255, 26) * 0.5, 0, 1.25)  # su color, casi sin su sombra
        base = np.clip(plano * 255 * (0.62 + 0.5 * np.round(luz * 5)[..., None] / 5), 0, 255) * 0.55 + vivo * 0.52
        base = np.clip(base * (0.90 + 0.1 * clara / 255), 0, 255)
        p = _puntos(np.clip(luz * 1.12 + 0.24, 0, 1), celda, 22)[..., None] * 0.58
        fuera = base * (1 - p) + (oscura * 0.75 + base * 0.12) * p
    elif tinta["modo"] == "gris":
        sat = (c.max(-1) - c.min(-1)) / np.maximum(c.max(-1), 40)
        calido = np.clip((c[..., 0] - c[..., 2]) / 90, 0, 1)
        acento = np.clip((sat - 0.62) * 7, 0, 1) * calido
        acento = _gauss(acento, 2)[..., None]
        papel = clara * (1 - acento) + rgb(tinta["acento"]) * acento
        p = _puntos(np.clip(luz + 0.04, 0, 1), celda, 45)[..., None]
        fuera = papel * (1 - p) + oscura * p
    else:
        p = _puntos(np.clip(luz * 0.96 + 0.02, 0, 1), celda, 30)[..., None]
        medio = rgb(tinta.get("media", tinta["acento"]))
        base = np.where(luz[..., None] > 0.5, clara, medio * 0.55 + clara * 0.45)
        fuera = base * (1 - p) + oscura * p
    return np.clip(fuera + grano * 7, 0, 255)


def imprimir(im: Image.Image, alto: int, tinta: dict, semilla: int = 0, filo: float = 9, recorta: bool = False) -> Image.Image:
    """Una figura con transparencia, impresa y cortada a mano: sale con `AIRE` de margen a cada lado. `filo`: el blanco que
    deja la tijera, en píxeles. `recorta` quita antes lo transparente de alrededor."""
    im = im.convert("RGBA")
    if recorta and (caja := im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()):
        im = im.crop(caja)
    ancho = max(1, round(im.width * alto / im.height))
    im = im.resize((ancho, alto), Image.LANCZOS)
    lienzo = Image.new("RGBA", (ancho + 2 * AIRE, alto + 2 * AIRE), (0, 0, 0, 0))
    lienzo.paste(im, (AIRE, AIRE))
    W, H = lienzo.size
    a = np.asarray(lienzo, np.float32)
    alfa = a[..., 3] / 255
    # Debajo del filo no puede verse el borde sin color de la figura: el color se estira hacia fuera.
    corrida = np.asarray(Image.fromarray((a[..., :3] * alfa[..., None]).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), np.float32)
    peso = np.maximum(_gauss(alfa, 3), 1e-3)[..., None]
    color = np.where(alfa[..., None] > 0.9, a[..., :3], corrida / peso)
    dentro = entintar(np.clip(color, 0, 255), tinta, semilla)
    # El corte: la silueta abierta `filo` píxeles, con el pulso de la mano y sin entrar en los huecos chicos.
    ancha = _gauss(np.asarray(Image.fromarray((np.clip(alfa * 3, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2 * max(1, round(filo * 0.7)) + 1)), np.float32) / 255, filo * 0.62)
    pulso = nube(W, H, 46, semilla + 7, 2) * 0.17 + nube(W, H, 9, semilla + 8) * 0.045
    corte = np.clip((ancha - 0.40 + pulso) * filo * 0.9 + 0.5, 0, 1)
    corte = np.maximum(corte, np.clip(alfa * 1.6 - 0.3, 0, 1))
    blanco = rgb(tinta.get("filo", "#fbf6ea")) + nube(W, H, 3, semilla + 9)[..., None] * 5
    # La tinta entró un pelo corrida respecto al corte, como en una impresión barata.
    m = np.clip(alfa * 1.4 - 0.2, 0, 1)[..., None]
    fuera = blanco * (1 - m) + dentro * m
    # El canto: luz en el borde de arriba a la izquierda y sombra en el de abajo a la derecha.
    suave = _gauss(corte, 1.6)
    gy, gx = np.gradient(suave)
    borde = np.clip((gx + gy) * 1.6, -1, 1)[..., None]
    fuera = np.clip(fuera + np.where(borde > 0, borde * 60, borde * 120), 0, 255)
    return Image.fromarray(np.dstack([fuera, corte * 255]).astype(np.uint8), "RGBA")


def sombra_de(pieza: Image.Image, blando: float = 9, fuerza: float = 0.55) -> Image.Image:
    """La sombra de una pieza, a un cuarto de su tamaño y del mismo encuadre: quien la pone la corre y la aclara."""
    chica = pieza.getchannel("A").resize((max(1, pieza.width // 4), max(1, pieza.height // 4)), Image.BOX)
    a = chica.filter(ImageFilter.GaussianBlur(blando / 4)).point(lambda v: round(v * fuerza))
    s = Image.new("RGBA", chica.size, (24, 14, 10, 0))
    s.putalpha(a)
    return s


# ------------------------------------------------------------------------------------------------------------------- las hojas


def hoja(ancho: int, alto: int, color: str, tipo: str = "fibra", semilla: int = 0, tinta: str | None = None) -> np.ndarray:
    """Una hoja lisa, 0 a 255. `tipo`: `fibra` (cartulina), `kraft`, `diario` (con sus renglones de texto), `arrugada`."""
    base = np.broadcast_to(rgb(color), (alto, ancho, 3)).copy()
    fino, medio = nube(ancho, alto, 1.8, semilla), nube(ancho, alto, 300, semilla + 1, 3)
    base += (fino * 6 + medio * 9)[..., None]
    if tipo == "kraft":
        r = np.random.default_rng(semilla + 2)
        largo = Image.fromarray(r.random((alto // 2 + 2, ancho // 14 + 2)).astype(np.float32), "F").resize((ancho, alto), Image.BICUBIC)
        base += ((np.asarray(largo) - 0.5) * 20)[..., None]
        motas = np.clip(nube(ancho, alto, 5, semilla + 3) * 6 - 4.4, 0, 1)[..., None]
        base -= motas * 24
    elif tipo == "diario":
        r = np.random.default_rng(semilla + 2)
        t = np.zeros((alto, ancho), np.float32)
        col, paso = 330, 17
        for x in range(14, ancho, col):
            for y in range(12, alto, paso):
                if (y // paso) % 19 > 16:
                    continue
                p = x
                while p < min(ancho, x + col - 34):
                    n = int(r.integers(12, 58))
                    t[y:y + 8, p:min(p + n, x + col - 34)] = r.uniform(0.35, 0.75)
                    p += n + 8
        t *= 0.6 + 0.4 * (r.random((alto, ancho)) > 0.35)
        base -= (_gauss(t, 1.0) * 74)[..., None]
    elif tipo == "arrugada":
        n = nube(ancho, alto, 190, semilla + 4, 3)
        gy, gx = np.gradient(np.abs(n))
        base += np.clip((gx + gy) * 1500, -20, 20)[..., None]
    return np.clip(base, 0, 255)


def rasgar(hoja_: np.ndarray, arriba: float = 0, abajo: float = 0, izq: float = 0, der: float = 0, semilla: int = 0, onda=None) -> Image.Image:
    """Una hoja con los lados que se pidan rasgados: cuántos píxeles entra el rasgado. Deja ver el blanco de dentro del
    papel. `onda(x)`, de 0 a 1, dobla el borde de arriba (una loma, unos techos)."""
    alto, ancho = hoja_.shape[:2]
    y, x = np.mgrid[0:alto, 0:ancho].astype(np.float32)

    def borde(largo: int, hondo: float, s: int) -> tuple[np.ndarray, np.ndarray]:
        g = nube(largo, 1, 130, s, 3)[0] * 0.55 + nube(largo, 1, 11, s + 1, 2)[0] * 0.16
        linea = hondo * (0.62 + g)
        return linea, linea + 9 + 7 * nube(largo, 1, 24, s + 2, 2)[0]

    dentro, tinta = np.ones((alto, ancho), np.float32), np.ones((alto, ancho), np.float32)
    for hondo, eje, pos, largo, s in ((arriba, 1, y, ancho, 1), (abajo, 1, alto - 1 - y, ancho, 11), (izq, 0, x, alto, 21), (der, 0, ancho - 1 - x, alto, 31)):
        if not hondo:
            continue
        l1, l2 = borde(largo, hondo, semilla + s)
        if onda is not None and s == 1:
            extra = onda(np.arange(largo) / largo) * 1.0
            l1, l2 = l1 + extra, l2 + extra
        l1, l2 = (l1[None, :], l2[None, :]) if eje else (l1[:, None], l2[:, None])
        dentro = np.minimum(dentro, np.clip(pos - l1 + 0.5, 0, 1))
        tinta = np.minimum(tinta, np.clip((pos - l2) / 2 + 0.5, 0, 1))
    blanco = np.array([250, 246, 236], np.float32) + (nube(ancho, alto, 3, semilla + 41) * 12)[..., None]
    fuera = blanco * (1 - tinta[..., None]) + hoja_ * tinta[..., None]
    return Image.fromarray(np.dstack([np.clip(fuera, 0, 255), dentro * 255]).astype(np.uint8), "RGBA")


def cinta(ancho: int, alto: int, color: str = "#e8d9a6", semilla: int = 0) -> Image.Image:
    """Un trozo de cinta: deja ver lo de abajo, con las puntas dentadas."""
    y, x = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    d = 5 * np.abs(((y / 11) % 1) * 2 - 1)
    a = np.clip(x - d, 0, 1) * np.clip(ancho - 1 - x - d, 0, 1)
    c = rgb(color) + (nube(ancho, alto, 26, semilla) * 12 + np.sin(x * 0.5 + nube(ancho, alto, 60, semilla + 1) * 4) * 4)[..., None]
    return Image.fromarray(np.dstack([np.clip(c, 0, 255), a * 205]).astype(np.uint8), "RGBA")


__all__ = ["AIRE", "cinta", "entintar", "hoja", "imprimir", "nube", "rasgar", "rgb", "sombra_de"]
