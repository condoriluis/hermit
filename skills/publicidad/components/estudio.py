"""estudio.py — el plató de un anuncio, dibujado con luz de verdad: volúmenes, una luz con su penumbra, lo que rebota y la
sombra donde dos cosas se tocan. Solo numpy: ni 3D de fuera ni imágenes de nadie.

    cam = Camara((0, 1.1, 4.2), (0, 0, 0), 1080, 1920, escala=700, en=(540, 1300))
    rgb = foto([cosa(caja((0, 0.1, 0), (0.5, 0.1, 0.5), 0.02), "#c8431b")], cam, Luz())      # (alto, ancho, 3), de 0 a 1
    x, y = cam.pixel((0, 0.2, 0))                                                            # dónde cae ese punto

Una `cosa` es una distancia (cuánto falta de un punto a su superficie) y de qué está hecha. Se camina por cada rayo hasta
tocar algo; de ahí salen la forma, la sombra y la luz. Los mismos datos dan siempre la misma imagen.
"""
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

import numpy as np

F = np.float32
LEJOS = 16.0


# ---------- El color ----------

def lineal(c: str) -> np.ndarray:
    """Un `#rrggbb` como luz, que se suma y se multiplica."""
    v = np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], F) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4).astype(F)


def en_pantalla(x: np.ndarray) -> np.ndarray:
    """La luz como la enseña una pantalla: lo que pasa del blanco se dobla en vez de cortarse."""
    x = np.maximum(x, 0)
    x = np.where(x > 0.8, 0.8 + 0.2 * (1 - np.exp(-(x - 0.8) / 0.2)), x)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


# ---------- Las formas: cuánto falta de cada punto a su superficie ----------

def _n(v):
    return np.sqrt(np.sum(v * v, axis=-1))


def suelo(y: float = 0.0):
    return lambda p: p[:, 1] - y


def ciclorama(fondo: float, curva: float = 0.9):
    """El suelo que sube y se hace pared sin esquina, como en un plató."""
    def d(p):
        a, b = p[:, 1], p[:, 2] + fondo
        dentro = np.minimum(np.maximum(curva - a, 0), curva), np.minimum(np.maximum(curva - b, 0), curva)
        return np.minimum(np.minimum(a, b), np.where((a < curva) & (b < curva), curva - np.hypot(*dentro), 9.0))
    return d


def caja(centro, medio, canto: float = 0.02, giro: float = 0.0):
    c, m, (co, se) = np.array(centro, F), np.array(medio, F) - canto, (np.cos(giro), np.sin(giro))

    def d(p):
        q = p - c
        q = np.stack([co * q[:, 0] - se * q[:, 2], q[:, 1], se * q[:, 0] + co * q[:, 2]], axis=1)
        q = np.abs(q) - m
        return _n(np.maximum(q, 0)) + np.minimum(q.max(axis=1), 0) - canto
    return d


def cilindro(centro, radio: float, medio: float, canto: float = 0.02):
    """De pie; `medio` es la mitad de su alto."""
    c = np.array(centro, F)

    def d(p):
        q = p - c
        a, b = np.hypot(q[:, 0], q[:, 2]) - radio + canto, np.abs(q[:, 1]) - medio + canto
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - canto
    return d


def disco(centro, radio: float, medio: float, canto: float = 0.02):
    """Un cilindro acostado, de cara a la cámara."""
    c = np.array(centro, F)

    def d(p):
        q = p - c
        a, b = np.hypot(q[:, 0], q[:, 1]) - radio + canto, np.abs(q[:, 2]) - medio + canto
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - canto
    return d


def esfera(centro, radio: float):
    c = np.array(centro, F)
    return lambda p: _n(p - c) - radio


def aro(centro, radio: float, grueso: float):
    """Un anillo de pie, de cara a la cámara."""
    c = np.array(centro, F)

    def d(p):
        q = p - c
        return np.hypot(np.hypot(q[:, 0], q[:, 1]) - radio, q[:, 2]) - grueso
    return d


def arco(centro, ancho: float, alto: float, grueso: float, fondo: float, canto: float = 0.02):
    """Una puerta: dos jambas y su medio punto. `centro` es el pie, al medio."""
    c = np.array(centro, F)

    def d(p):
        q = p - c
        x, y = np.abs(q[:, 0]), q[:, 1]
        recto = alto - ancho
        plano = np.where(y > recto, np.abs(np.hypot(x, y - recto) - ancho) - grueso, np.maximum(np.abs(x - ancho) - grueso, -y))
        a, b = plano + canto, np.abs(q[:, 2]) - fondo + canto
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - canto
    return d


def torneado(perfil, centro=(0, 0, 0)):
    """Un cuerpo de torno: `perfil(r, y, giro)` da la distancia en el corte."""
    c = np.array(centro, F)

    def d(p):
        q = p - c
        return perfil(np.hypot(q[:, 0], q[:, 2]), q[:, 1], np.arctan2(q[:, 0], q[:, 2]))
    return d


def cerca(d, centro, radio: float):
    """`d`, sin calcularla donde no hace falta: fuera de la esfera que la envuelve basta la distancia a la esfera."""
    c = np.array(centro, F)

    def rapida(p):
        fuera = _n(p - c) - radio
        m = fuera < 0.06
        if m.any():
            fuera[m] = d(p[m])
        return fuera
    return rapida


# ---------- De qué está hecha una cosa ----------

@dataclass
class Cosa:
    lejos: object
    color: object  # `#rrggbb`, o una función de los puntos que da su color
    brillo: object = 0.0  # cuánto refleja el plató, de 0 a 1; o una función de los puntos
    pulido: float = 30.0  # lo cerrado de su reflejo
    metal: bool = False
    propia: float = 0.0  # la luz que da ella sola
    relieve: object = None  # una función de los puntos: cuánto se levanta su superficie
    fino: float = 0.003  # lo más pequeño que se nota de ese relieve


def cosa(lejos, color, brillo=0.0, pulido=30.0, metal=False, propia=0.0, relieve=None, fino=0.003) -> Cosa:
    return Cosa(lejos, color, brillo, pulido, metal, propia, relieve, fino)


@dataclass
class Luz:
    """La principal: de dónde viene, su fuerza, lo ancha que es (lo blanda que cae su sombra) y su tono."""
    desde: tuple = (-2.4, 4.2, 3.0)
    fuerza: float = 2.1
    ancha: float = 0.16
    tono: str = "#fff6ea"
    relleno: float = 0.55
    cielo: str = "#ffffff"
    rebote: str = "#ffffff"
    recorta: object = None  # lo que se interpone (una ventana, unas hojas): una función de los puntos, de 0 a 1
    foco: tuple | None = None  # (punto, radio): la luz cae solo ahí, con su borde blando
    ventanas: list = field(default_factory=list)  # lo que se refleja: (dirección, medio ancho, medio alto, fuerza)


class Camara:
    def __init__(self, ojo, mira, ancho: int, alto: int, escala: float, en: tuple[float, float] | None = None):
        """`escala`: los píxeles que ocupa una unidad a la distancia de `mira`, que cae en el píxel `en` (el centro, si no se
        dice). Mover `en` no inclina nada: es la misma foto con el cuadro corrido."""
        self.ojo, self.ancho, self.alto = np.array(ojo, F), ancho, alto
        self.cx, self.cy = en or (ancho / 2, alto / 2)
        f = np.array(mira, F) - self.ojo
        lejos = float(np.linalg.norm(f))
        self.f = f / lejos
        d = np.cross(self.f, np.array([0, 1, 0], F))
        self.d = d / np.linalg.norm(d)
        self.u = np.cross(self.d, self.f)
        self.k = 1 / (escala * lejos)

    def rayos(self, dx: float = 0.0, dy: float = 0.0) -> np.ndarray:
        x = (np.arange(self.ancho, dtype=F) + 0.5 + dx - self.cx) * self.k
        y = -(np.arange(self.alto, dtype=F) + 0.5 + dy - self.cy) * self.k
        v = self.f + x[None, :, None] * self.d + y[:, None, None] * self.u
        return (v / _n(v)[..., None]).reshape(-1, 3).astype(F)

    def pixel(self, punto) -> tuple[float, float]:
        v = np.array(punto, F) - self.ojo
        z = float(v @ self.f)
        return float(v @ self.d) / z / self.k + self.cx, self.cy - float(v @ self.u) / z / self.k


# ---------- La foto ----------

def _todo(cosas):
    def d(p):
        m = cosas[0].lejos(p)
        for c in cosas[1:]:
            m = np.minimum(m, c.lejos(p))
        return m
    return d


def _camina(d, ojo, v, hasta: float, pasos: int = 110):
    """Por cada rayo, hasta dónde se llega y si tocó algo."""
    t = np.zeros(len(v), F) + 0.02
    vivos, toca = np.arange(len(v)), np.zeros(len(v), bool)
    for _ in range(pasos):
        falta = d(ojo + v[vivos] * t[vivos, None])
        t[vivos] += falta * 0.92
        ya = falta < 0.0006 * (1 + t[vivos])
        toca[vivos[ya]] = True
        vivos = vivos[~ya & (t[vivos] < hasta)]
        if not len(vivos):
            break
    return t, toca


def _sombra(d, p, hacia, largo, ancha: float, pasos: int = 34):
    """Cuánto de la luz llega a cada punto, con la penumbra de una luz que tiene tamaño."""
    s, t = np.ones(len(p), F), np.full(len(p), 0.015, F)
    vivos = np.arange(len(p))
    for _ in range(pasos):
        h = d(p[vivos] + hacia[vivos] * t[vivos, None])
        s[vivos] = np.minimum(s[vivos], 0.5 + 0.5 * h / (ancha * t[vivos]))
        t[vivos] += np.clip(h, 0.012, 0.22)
        vivos = vivos[(s[vivos] > 0.004) & (t[vivos] < largo[vivos])]
        if not len(vivos):
            break
    s = np.clip(s, 0, 1)
    return s * s * (3 - 2 * s)


def _reflejo(luz: Luz, r, pulido: float):
    """Lo que un plató enseña en lo que brilla: el cielo arriba, el suelo abajo y sus ventanas de luz."""
    y = r[:, 1]
    base = (0.10 + 0.30 * np.clip(y * 0.5 + 0.5, 0, 1))[:, None] * lineal(luz.cielo)
    borde = 0.6 / max(4.0, pulido)
    for hacia, ancho, alto, fuerza in luz.ventanas:
        n = np.array(hacia, F) / np.linalg.norm(hacia)
        d = np.cross(np.array([0, 1, 0], F), n)
        d /= np.linalg.norm(d)
        u, z = np.cross(n, d), np.maximum(r @ n, 1e-3)
        a, b = np.abs(r @ d) / z, np.abs(r @ u) / z
        suave = lambda x, m: 1 / (1 + np.exp(np.clip((x - m) / borde, -30, 30)))
        base = base + (suave(a, ancho) * suave(b, alto) * (r @ n > 0) * fuerza)[:, None] * lineal(luz.tono)
    return base


def _mira(cosas: list[Cosa], cam: Camara, luz: Luz, v, fondo):
    """El color de cada rayo, y qué cosa tocó (-1, ninguna)."""
    d = _todo(cosas)
    t, toca = _camina(d, cam.ojo, v, LEJOS)
    fuera, cual = np.zeros((len(v), 3), F), np.full(len(v), -1)
    if fondo is not None:
        z = v @ cam.f
        fuera[:] = fondo((v @ cam.d / z / cam.k + cam.cx) / cam.ancho, (cam.cy - v @ cam.u / z / cam.k) / cam.alto)
    cuales = np.flatnonzero(toca)
    p, w = cam.ojo + v[cuales] * t[cuales, None], v[cuales]
    if not len(p):
        return fuera, cual
    de = cual[cuales] = np.argmin(np.stack([c.lejos(p) for c in cosas]), axis=0)
    n = np.zeros_like(p)
    for q in np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F):
        n += q * d(p + q * 0.0012)[:, None]
    n /= np.maximum(_n(n), 1e-6)[:, None]
    for k, c in enumerate(cosas):
        if c.relieve is not None and (m := de == k).any():
            pm, h = p[m], c.relieve(p[m])
            g = np.stack([c.relieve(pm + np.eye(3, dtype=F)[i] * c.fino) - h for i in range(3)], axis=1) / c.fino
            nm = n[m] - g + (np.sum(g * n[m], axis=1))[:, None] * n[m]
            n[m] = nm / _n(nm)[:, None]
    hacia = np.array(luz.desde, F) - p
    largo = _n(hacia)
    hacia /= largo[:, None]
    directa = np.maximum(np.sum(n * hacia, axis=1), 0)
    con_luz = directa > 0
    directa[con_luz] *= _sombra(d, p[con_luz] + n[con_luz] * 0.004, hacia[con_luz], largo[con_luz], luz.ancha)
    if luz.recorta is not None:
        directa *= luz.recorta(p)
    if luz.foco:
        q = p - np.array(luz.foco[0], F)
        directa *= np.exp(-(np.sum(q * q, axis=1) / luz.foco[1] ** 2) ** 1.5)
    junto = np.zeros(len(p), F)
    for k in range(1, 6):
        h = 0.021 * k * k
        junto += (h - d(p + n * h)) / (1.7 ** k)
    junto = np.clip(1 - 1.9 * junto, 0.05, 1)
    arriba = 0.5 + 0.5 * n[:, 1]
    ambiente = (junto * luz.relleno)[:, None] * (arriba[:, None] * lineal(luz.cielo) + (1 - arriba[:, None]) * 0.55 * lineal(luz.rebote))
    llega = directa[:, None] * luz.fuerza * lineal(luz.tono) + ambiente
    pinta = np.zeros_like(p)
    r = w - 2 * np.sum(w * n, axis=1)[:, None] * n
    for k, c in enumerate(cosas):
        m = de == k
        if not m.any():
            continue
        color = c.color(p[m]) if callable(c.color) else lineal(c.color)
        suya = color * (0.0 if c.metal else 1.0) * llega[m]
        if c.brillo:
            cuanto = c.brillo(p[m]) if callable(c.brillo) else c.brillo
            fres = cuanto + (1 - cuanto) * 0.7 * np.power(np.clip(1 + np.sum(w[m] * n[m], axis=1), 0, 1), 5)
            ref = _reflejo(luz, r[m], c.pulido) * (0.35 + 0.65 * junto[m])[:, None]
            suya = suya * (1 - 0.6 * fres)[:, None] + ref * fres[:, None] * (color if c.metal else 1.0)
        pinta[m] = suya + color * c.propia
    fuera[cuales] = pinta
    return fuera, cual


def _por_trozos(hace, v):
    """Los rayos, repartidos en los núcleos que hay: numpy trabaja fuera del candado de Python."""
    trozos = [v[k:k + 120_000] for k in range(0, len(v), 120_000)] or [v]
    with ThreadPoolExecutor(max(1, os.cpu_count() or 1)) as fila:
        fuera = list(fila.map(hace, trozos))
    return np.concatenate([a for a, _ in fuera]), np.concatenate([b for _, b in fuera])


def _de_a_poco(hace, cam: Camara) -> np.ndarray:
    """La misma imagen con la cuarta parte de los rayos donde todo es liso, y cuatro por píxel donde hay un borde o una veta."""
    from PIL import Image

    chica = (cam.alto // 2, cam.ancho // 2)
    luces, cual = _por_trozos(hace, cam.rayos(0.5, 0.5).reshape(cam.alto, cam.ancho, 3)[::2, ::2].reshape(-1, 3))
    c, q = en_pantalla(luces).reshape(*chica, 3), cual.reshape(chica)
    borde = np.zeros(chica, bool)
    for eje in (0, 1):
        salta = (np.diff(q, axis=eje) != 0) | (np.abs(np.diff(c, axis=eje)).max(axis=2) > 0.03)
        borde |= np.pad(salta, [(0, 1) if e == eje else (0, 0) for e in (0, 1)]) | np.pad(salta, [(1, 0) if e == eje else (0, 0) for e in (0, 1)])
    ancho = borde.copy()  # un píxel más por cada lado
    ancho[1:] |= borde[:-1]
    ancho[:-1] |= borde[1:]
    ancho[:, 1:] |= borde[:, :-1]
    ancho[:, :-1] |= borde[:, 1:]
    borde = ancho.repeat(2, 0).repeat(2, 1)
    rgb = np.stack([np.asarray(Image.fromarray(c[..., k].astype(F)).resize((cam.ancho, cam.alto), Image.BILINEAR)) for k in range(3)], axis=2).reshape(-1, 3)
    cuales = np.flatnonzero(borde.reshape(-1))
    if len(cuales):
        rgb[cuales] = sum(en_pantalla(_por_trozos(hace, cam.rayos(dx, dy)[cuales])[0]) for dx, dy in ((-0.375, -0.125), (0.125, -0.375), (0.375, 0.125), (-0.125, 0.375))) / 4
    return rgb.reshape(cam.alto, cam.ancho, 3)


def foto(cosas: list[Cosa], cam: Camara, luz: Luz, fondo=None, alfa: bool = False) -> np.ndarray:
    """La imagen, de 0 a 1. `fondo(x, y)`: la luz donde no hay nada, con `x` e `y` de 0 a 1. Con `alfa`, cuatro canales. Los
    bordes se miran con cuatro rayos más: una línea inclinada sale lisa."""
    hace = lambda v: _mira(cosas, cam, luz, v, fondo)
    forma = (cam.alto, cam.ancho)
    if not alfa and cam.alto % 2 == cam.ancho % 2 == 0:
        return _de_a_poco(hace, cam)
    luces, cual = _por_trozos(hace, cam.rayos())
    rgb, tapa = en_pantalla(luces), (cual >= 0).astype(F)
    c, q = rgb.reshape(*forma, 3), cual.reshape(forma)
    borde = np.zeros(forma, bool)
    for eje in (0, 1):
        salta = (np.diff(q, axis=eje) != 0) | (np.abs(np.diff(c, axis=eje)).max(axis=2) > 0.07)
        borde |= np.pad(salta, [(0, 1) if e == eje else (0, 0) for e in (0, 1)]) | np.pad(salta, [(1, 0) if e == eje else (0, 0) for e in (0, 1)])
    cuales = np.flatnonzero(borde.reshape(-1))
    if len(cuales):
        suma, pisa = np.zeros((len(cuales), 3), F), np.zeros(len(cuales), F)
        for dx, dy in ((-0.375, -0.125), (0.125, -0.375), (0.375, 0.125), (-0.125, 0.375)):
            luces, toca = _por_trozos(hace, cam.rayos(dx, dy)[cuales])
            toca = (toca >= 0).astype(F)
            suma += en_pantalla(luces) * (toca[:, None] if alfa else 1)
            pisa += toca
        rgb[cuales] = suma / (np.maximum(pisa, 1)[:, None] if alfa else 4)
        tapa[cuales] = pisa / 4
    rgb = rgb.reshape(*forma, 3)
    return np.concatenate([rgb, tapa.reshape(*forma, 1)], axis=2) if alfa else rgb


def a_archivo(img: np.ndarray, archivo, tamano: tuple[int, int] | None = None, grano: float = 0.006) -> None:
    """A disco; con un grano mínimo, que un degradado liso hace franjas en el video. `tamano`: el final, si se dibujó en otro."""
    from PIL import Image

    im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA" if img.shape[2] == 4 else "RGB")
    if tamano and im.size != tuple(tamano):
        im = im.resize(tamano, Image.LANCZOS)
    if grano and im.mode == "RGB":
        ruido = np.random.default_rng(7).normal(0, grano * 255, (im.height, im.width, 1))
        im = Image.fromarray(np.clip(np.asarray(im, F) + ruido, 0, 255).astype(np.uint8))
    im.save(archivo, **({"quality": 95, "subsampling": 0} if str(archivo).endswith(".jpg") else {}))
