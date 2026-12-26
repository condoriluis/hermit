"""decorados.py — dónde está el producto de un anuncio: un plató por dirección, cada uno con sus sitios, dibujados con
`estudio.py` en los colores de la marca.

    archivo = decorado(PROYECTO, "tienda", 0, tonos, ancho, alto, base=(540, 1345), escala=760)

`base` es el píxel donde pisa el producto y `escala`, los que ocupa de alto uno de una unidad: el podio, la mesa y las sombras
salen a su medida. La cara de arriba de lo que lo sostiene está en y = 0. Cada imagen se dibuja una vez y se queda en
`public/decorado/`, por lo que la define.
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa el director
import estudio as es  # noqa: E402

# Súbelo si cambia cómo se dibuja: los proyectos rehacen los suyos.
VERSION = 4


def _baja(f, cuanto: float):
    """La misma forma, más abajo."""
    return lambda p: f(p + np.array([0, cuanto, 0], np.float32))


def _veta(claro: str, oscuro: str):
    """Madera: tablas con su junta, y vetas que corren a lo largo."""
    a, b = es.lineal(claro), es.lineal(oscuro)

    def color(p):
        tabla = np.floor(p[:, 2] / .34)
        x = p[:, 0] + tabla * 3.7
        onda = np.sin(p[:, 2] * 60 + 2.2 * np.sin(x * 1.3 + tabla) + 1.1 * np.sin(x * 3.1 + p[:, 2] * 9))
        fina = np.sin(p[:, 2] * 310 + 4 * np.sin(x * 2.2)) * .5 + .5
        k = np.clip(.30 + .22 * onda + .16 * fina + .10 * np.sin(tabla * 2.4), 0, 1)
        junta = np.abs(p[:, 2] / .34 - np.round(p[:, 2] / .34)) < .012
        return (a * (1 - k[:, None]) + b * k[:, None]) * np.where(junta, .35, 1.0)[:, None]
    return color


def _ventana(x: float, y: float, ancho: float, alto: float, inclina: float = .35):
    """La luz de una ventana de cuatro cristales, con el borde blando y la sombra de unas hojas."""
    def deja(p):
        # Sobre la pared (x, y) y sobre la mesa (x, z), que la recibe más tendida.
        u = p[:, 0] - x + inclina * (p[:, 1] - y) + .30 * np.maximum(p[:, 2] + .9, 0)
        v = p[:, 1] - y - .55 * np.maximum(p[:, 2] + .9, 0)
        s = lambda d, k=22: 1 / (1 + np.exp(np.clip(-d * k, -30, 30)))
        marco = s(ancho - np.abs(u)) * s(alto - np.abs(v)) * (1 - s(.045 - np.abs(u), 60)) * (1 - s(.045 - np.abs(v + .1), 60))
        hojas = np.ones(len(p))
        for k in range(9):
            a = k * 2.399
            cx, cy, g = -ancho * .75 + .34 * np.cos(a) * (k % 3 + 1) * .5, -alto * .1 + .17 * k - .55, a
            du, dv = u - cx, v - cy
            largo, corto = du * np.cos(g) + dv * np.sin(g), -du * np.sin(g) + dv * np.cos(g)
            hojas *= 1 - .7 * s(1 - np.hypot(largo / .30, corto / .075), 6)
        return .13 + .87 * marco * hojas
    return deja


def _premium(sitio: int, c: dict):
    """Un estudio a oscuras con una sola luz."""
    pared = es.cosa(_baja(es.ciclorama(1.9, 1.1), .42), c["hondo"], .05, 14)
    abajo = es.cosa(es.cilindro((0, -.28, 0), .92, .14, .016), c["hondo"], .12, 20)  # el escalón que sigue hasta el borde del cuadro
    piedra = lambda p: es.lineal(c["piedra"]) * (1 + .22 * np.sin(p[:, 0] * 21 + 5 * np.sin(p[:, 1] * 9 + p[:, 2] * 7)) * np.sin(p[:, 2] * 17))[:, None]
    luz = es.Luz((-2.6, 3.4, 1.6), 3.4, .10, "#fff1dc", .20, c["frio"], c["hondo"], foco=((.1, .35, -.7), 1.7),
                 ventanas=[((-1, .3, .2), .3, 1, 1.2)])
    if sitio % 3 == 1:
        halo = es.cosa(es.aro((0, .46, -.62), .50, .011), c["acento"], propia=1.1)
        # El aro alumbra la pared que tiene detrás.
        brilla = lambda p: es.lineal(c["hondo"]) * (1 + 2.6 * np.exp(-((np.hypot(p[:, 0], p[:, 1] - .46) - .66) / .30) ** 2) * (p[:, 2] < -.6))[:, None]
        pared = es.cosa(_baja(es.ciclorama(1.9, 1.1), .42), brilla, .05, 14)
        return [pared, abajo, es.cosa(es.cilindro((0, -.07, 0), .56, .07, .012), piedra, .10, 18), halo], luz, (0, .62, 5.2)
    if sitio % 3 == 2:
        filo = es.cosa(es.caja((.92, .9, -1.25), (.012, 1.7, .012), .004), c["acento"], propia=1.3)
        losa = es.cosa(es.caja((-.1, -.07, 0), (.78, .07, .46), .012, .22), piedra, .10, 18)
        return [pared, abajo, losa, filo], es.Luz((2.4, 3.0, 1.4), 3.2, .10, "#fff1dc", .2, c["frio"], c["hondo"], foco=((-.2, .3, -.6), 1.7)), (-.5, .74, 5.2)
    return [pared, abajo, es.cosa(es.cilindro((0, -.07, 0), .60, .07, .012), piedra, .10, 18)], luz, (.35, .78, 5.2)


def _tienda(sitio: int, c: dict):
    """Un plató de color con sus volúmenes, a plena luz."""
    pared = es.cosa(_baja(es.ciclorama(2.2), .62), c["suelo"])
    luz = es.Luz((-2.6, 4.4, 3.4), .86, .13, "#fffaf2", .52, "#ffffff", c["suelo"])
    podio = [es.cosa(es.cilindro((0, -.08, 0), .52, .08, .018), c["podio"]), es.cosa(es.cilindro((0, -.21, 0), .80, .05, .015), c["vivo"]),
             es.cosa(es.cilindro((0, -.44, 0), 1.10, .18, .02), c["podio"])]
    if sitio % 3 == 1:
        gradas = [es.cosa(es.caja((.98 + .0 * k, -.26 + .17 * k, -.62 - .22 * k), (.62, .17 + .17 * k, .11), .015), c["podio" if k % 2 else "vivo"]) for k in range(4)]
        return [pared, *podio, *gradas, es.cosa(es.esfera((-.92, -.03, -.15), .23), c["vivo"])], luz, (0, 1.05, 5.4)
    if sitio % 3 == 2:
        return [pared, *podio, es.cosa(es.disco((0, .52, -1.5), .92, .06, .02), c["podio"]), es.cosa(es.cilindro((-1.0, .06, -.5), .2, .32, .02), c["vivo"]),
                es.cosa(es.caja((1.02, -.06, -.35), (.2, .2, .2), .02, .5), c["podio"])], luz, (0, .95, 5.4)
    return [pared, *podio, es.cosa(_baja(es.arco((0, 0, -1.15), .86, 2.0, .11, .17), .26), c["podio"]),
            es.cosa(es.caja((-1.06, -.02, -.42), (.24, .24, .24), .02, .4), c["vivo"]), es.cosa(es.esfera((1.02, -.05, -.2), .21), c["podio"])], luz, (0, 1.0, 5.4)


def _app(sitio: int, c: dict):
    """Un espacio claro y limpio, con piezas redondas que se pierden atrás."""
    pie = c.get("pie")  # con el producto de pie en vertical, su peana llega hasta abajo
    pared = es.cosa(_baja(es.ciclorama(2.6, 1.4), 1.0 if pie else .02), c["suelo"])
    luz = es.Luz((-2.2, 4.6, 3.6), .50, .30, "#ffffff", .60, "#ffffff", c["suelo"])
    if pie:
        peana = es.cosa(es.cilindro((0, -.62, 0), .70, .62, .045), c["podio"])
        otra = [es.cosa(es.cilindro((-.74 if sitio % 2 else .78, -.52, -.75), .25, .64, .04), c["podio"]), es.cosa(es.esfera((-.74 if sitio % 2 else .78, .34, -.75), .22), c["vivo"])]
        return [pared, peana, *otra, es.cosa(es.disco((.30 if sitio % 2 else -.34, .74, -1.8), .80, .10, .09), c["podio"])], luz, (0, .8, 5.6)
    if c.get("tumbado"):  # a la izquierda van los textos: nada los cruza
        if sitio % 2:
            return [pared, es.cosa(es.disco((-.06, .95, -1.9), .62, .10, .09), c["vivo"]), es.cosa(es.caja((.80, .30, -1.3), (.24, .75, .16), .15, .3), c["podio"]),
                    es.cosa(es.esfera((.54, .17, -.2), .17), c["podio"])], luz, (0, .8, 5.6)
        return [pared, es.cosa(es.disco((.22, .80, -1.8), .74, .10, .09), c["podio"]), es.cosa(es.esfera((.56, .20, -.6), .20), c["vivo"])], luz, (0, .8, 5.6)
    if sitio % 2:
        return [pared, es.cosa(es.disco((-.5, .95, -1.9), .62, .10, .09), c["vivo"]), es.cosa(es.caja((.95, .30, -1.3), (.30, .75, .16), .15, .3), c["podio"]),
                es.cosa(es.esfera((-1.0, .17, -.7), .19), c["podio"])], luz, (0, .8, 5.6)
    return [pared, es.cosa(es.disco((.42, .86, -1.8), .84, .10, .09), c["podio"]), es.cosa(es.esfera((-.74, .20, -.8), .22), c["vivo"]),
            es.cosa(es.caja((-.70, .95, -2.0), (.22, .62, .12), .11, -.2), c["podio"])], luz, (0, .8, 5.6)


def _testimonio(sitio: int, c: dict):
    """La mesa de una casa, con el sol que entra por la ventana."""
    pared = es.cosa(lambda p: p[:, 2] + 1.25, c["pared"])
    mesa = es.cosa(es.caja((0, -.05, 1.15), (3.4, .05, 1.95), .015), _veta(c["madera"], c["madera_honda"]), .035, 8)
    bajo = es.cosa(_baja(es.suelo(), 1.2), c["madera_honda"])
    luz = es.Luz((-3.0, 3.1, 2.8), 1.9, .11, "#ffe0b8", .66, "#dfe6ee", c["pared"], recorta=_ventana(.25 if sitio % 2 else -.05, .82, .92, .86))
    taza = lambda x, z: [es.cosa(lambda p: np.maximum(es.cilindro((x, .125, z), .105, .125, .014)(p), -es.cilindro((x, .16, z), .088, .125, .01)(p)), c["podio"], .05, 14),
                         es.cosa(lambda p: np.hypot(np.hypot(p[:, 0] - x - .115, p[:, 1] - .125) - .058, p[:, 2] - z) - .015, c["podio"], .05, 14)]
    if sitio % 2:
        libros = [es.cosa(es.caja((-.80, .035 + .072 * k, -.25), (.30 - .03 * k, .033, .21), .006, .12 * (k - 1)), c["vivo" if k == 1 else "podio" if k else "madera_honda"]) for k in range(3)]
        return [pared, mesa, bajo, *libros], luz, (0, .72, 5.0)
    return [pared, mesa, bajo, *taza(.80, -.15)], luz, (0, .72, 5.0)


def _lanzamiento(sitio: int, c: dict):
    """Bloques enormes y una luz dura: algo está por abrirse."""
    luz = es.Luz((-1.9, 3.6, 2.7), 1.25, .05, "#ffffff", .30, "#ffffff", c["suelo"])
    piso = es.cosa(_baja(es.suelo(), 1.1), c["suelo"])
    base = es.cosa(es.caja((0, -.60, 0), (.52, .60, .42), .006), c["podio"])  # un bloque que sale del cuadro por abajo
    if sitio % 3 == 1:
        gradas = [es.cosa(es.caja((-1.15 + .52 * k, .0, -1.35), (.25, 2.9, .3 + .05 * (k % 2)), .006), c["suelo" if k % 2 else "vivo"]) for k in range(6)]
        return [piso, base, *gradas, es.cosa(lambda p: p[:, 2] + 2.4, c["hondo"])], luz, (0, .8, 5.4)
    if sitio % 3 == 2:
        return [piso, base, es.cosa(lambda p: p[:, 2] + 1.7, c["vivo"]), es.cosa(es.caja((-1.05, 1.0, -.95), (.40, 3.4, .12), .006, .35), c["suelo"]),
                es.cosa(es.caja((1.1, 1.0, -1.05), (.40, 3.4, .12), .006, -.35), c["hondo"])], luz, (0, .8, 5.4)
    hoja = lambda x, g: es.cosa(es.caja((x, 1.3, -.8), (.75, 3.4, .10), .006, g), c["suelo"])
    return [piso, base, hoja(-1.12, .10), hoja(1.12, -.10), es.cosa(lambda p: p[:, 2] + 1.9, c["vivo"], propia=.35)], luz, (0, .8, 5.4)


PLATOS = {"premium": _premium, "tienda": _tienda, "app": _app, "testimonio": _testimonio, "lanzamiento": _lanzamiento}
# Cuántos sitios distintos tiene cada uno.
SITIOS = {"premium": 3, "tienda": 3, "app": 2, "testimonio": 2, "lanzamiento": 3}


def decorado(proyecto: Path, direccion: str, sitio: int, tonos: dict, ancho: int, alto: int, base: tuple[float, float], escala: float, pie: bool = False) -> str:
    """La imagen del plató, en `public/decorado/`. `pie`: el producto se apoya en él. Devuelve su ruta relativa a `public/`."""
    tonos = {**tonos, "pie": pie and alto > ancho, "tumbado": ancho > alto}
    que = json.dumps([VERSION, direccion, sitio % SITIOS[direccion], tonos, ancho, alto, [round(b) for b in base], round(escala)], sort_keys=True)
    rel = f"decorado/{direccion}-{hashlib.sha1(que.encode()).hexdigest()[:10]}.jpg"
    archivo = Path(proyecto) / "public" / rel
    if not archivo.exists():
        archivo.parent.mkdir(parents=True, exist_ok=True)
        cosas, luz, ojo = PLATOS[direccion](sitio, tonos)
        tmp = archivo.with_name(f"_{archivo.name}")
        es.a_archivo(es.foto(cosas, es.Camara(ojo, (0, 0, 0), ancho, alto, escala, base), luz), tmp)
        tmp.replace(archivo)
    return rel


def vaho(proyecto: Path) -> str:
    """Una nube de aire frío o de vapor, blanca y transparente, en `public/decorado/`: las dos se mueven con la línea de tiempo."""
    from PIL import Image

    archivo = Path(proyecto) / "public" / "decorado" / f"vaho-{VERSION}.png"
    if not archivo.exists():
        archivo.parent.mkdir(parents=True, exist_ok=True)
        ancho, alto, r, nube = 1200, 520, np.random.default_rng(4), 0
        for k in range(1, 7):
            grano = Image.fromarray(r.random((2 * 2 ** (k - 1) + 1, 3 * 2 ** (k - 1) + 1)).astype(np.float32))
            nube = nube + np.asarray(grano.resize((ancho, alto), Image.BICUBIC)) / 2 ** k
        x, y = np.meshgrid(np.linspace(-1, 1, ancho), np.linspace(-1, 1, alto))
        alfa = np.clip((nube - .34) * 3.4, 0, 1) * np.clip(1 - x * x - y * y, 0, 1) ** 1.1
        img = np.full((alto, ancho, 4), 255, np.uint8)
        img[..., 3] = (alfa * 250).astype(np.uint8)
        tmp = archivo.with_name("_vaho.png")
        Image.fromarray(img, "RGBA").save(tmp)
        tmp.replace(archivo)
    return f"decorado/{archivo.name}"
