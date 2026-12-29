"""camara.py — la mesa del caso y la cámara que la recorre. Cada momento tiene su sitio en ella para todo el video: lo que ya se vio se
queda donde estaba y lo que se mueve es la cámara, que va, se acerca a un detalle y al final se aleja a verlo todo.

Una vista es (x, y, acerca): qué punto de la mesa queda en el centro del cuadro y a qué tamaño. En pantalla, un punto `p` de la mesa cae en
`p·acerca + corre`, y como los dos se mueven a la vez y con la misma curva, nada se desliza sobre la mesa.
"""
import math

Caja = tuple[float, float, float, float]
Vista = tuple[float, float, float]

# Entre dos piezas, y lo que se separa cada zona de la anterior.
ENTRE, ENTRE_ZONAS = 58, 120
# De más lejos no se distingue ninguna pieza; de más cerca, se ve el grano.
LEJOS, CERCA = 0.12, 2.4
# Lo que se acerca la cámara por segundo mientras se mira algo, y hasta cuánto: la letra no llega a los bordes.
ACERCA, ACERCA_TOPE = 0.02, 0.1


def acomodar(cajas: list[Caja | None], zonas: list[int], formato: tuple[int, int], azar) -> list[tuple[float, float] | None]:
    """La esquina de cada caja en la mesa: por columnas, cada una donde haya más sitio y una zona debajo de otra. Con las columnas que
    hagan que, vista entera, la mesa llene mejor el cuadro. `None` se queda sin sitio."""
    hay = [c for c in cajas if c]
    ancho = max((c[2] for c in hay), default=1) + ENTRE
    corre_ = [azar.uniform(-16, 16) for _ in cajas]

    def con(n: int) -> list[tuple[float, float] | None]:
        pisos, fuera, zona, va = [0.0] * n, [], zonas[0] if zonas else 0, 0
        for c, z, dx in zip(cajas, zonas, corre_):
            if not c:
                fuera.append(None)
                continue
            if z != zona:
                pisos, zona = [max(pisos) + ENTRE_ZONAS] * n, z
            # Entre las que están casi igual de altas, la más cercana a la última: la cámara no cruza la mesa para nada.
            baja = min(pisos)
            j = min((q for q in range(n) if pisos[q] - baja < 260), key=lambda q: (abs(q - va), pisos[q]))
            fuera.append((j * ancho + (ancho - ENTRE - c[2]) / 2 + dx, pisos[j]))
            pisos[j] += c[3] + ENTRE
            va = j
        return fuera

    def tamano(sitios: list) -> float:
        _, _, w, h = une([(s[0], s[1], c[2], c[3]) for s, c in zip(sitios, cajas) if s])
        return min(formato[0] / w, formato[1] / h)

    return max((con(n) for n in range(2, max(3, len(hay) + 1))), key=tamano) if hay else [None] * len(cajas)


def une(cajas: list[Caja]) -> Caja:
    x, y = min(c[0] for c in cajas), min(c[1] for c in cajas)
    return x, y, max(c[0] + c[2] for c in cajas) - x, max(c[1] + c[3] for c in cajas) - y


def encuadre(caja: Caja, donde: Caja, formato: tuple[int, int], menos: float = LEJOS, mas: float = CERCA) -> Vista:
    """La vista que pone `caja` (de la mesa) en medio de `donde` (del cuadro), tan grande como quepa entre `menos` y `mas`."""
    x, y, w, h = caja
    k = max(menos, min(mas, donde[2] / w, donde[3] / h))
    return (x + w / 2 + (formato[0] / 2 - donde[0] - donde[2] / 2) / k, y + h / 2 + (formato[1] / 2 - donde[1] - donde[3] / 2) / k, k)


def corre(v: Vista, formato: tuple[int, int], lejos: float = 1) -> tuple[float, float, float]:
    """La vista como la escribe la línea de tiempo: x, y y escala de la mesa. `lejos` mayor que 1: lo que está entre la mesa y la cámara."""
    return formato[0] / 2 - lejos * v[0] * v[2], formato[1] / 2 - lejos * v[1] * v[2], v[2]


def se_ve(v: Vista, formato: tuple[int, int], margen: float = 90) -> Caja:
    """El trozo de mesa que entra en el cuadro."""
    w, h = formato[0] / v[2] + 2 * margen, formato[1] / v[2] + 2 * margen
    return v[0] - w / 2, v[1] - h / 2, w, h


def pisa(a: Caja, b: Caja) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


class Camara:
    """El camino entero: `ir` a una vista en su segundo y, mientras no se va a otra, un acercamiento lento."""

    def __init__(self, formato: tuple[int, int], cuadro: float):
        self.formato, self.cuadro = formato, cuadro
        self.tramos: list[tuple[float, float, Vista, Vista, str]] = []
        self.paradas: list[tuple[float, Vista]] = []

    def ir(self, t: float, v: Vista) -> None:
        self.paradas.append((t, v))

    def cierra(self, total: float) -> list[tuple[float, float, Vista, Vista, str]]:
        """Los tramos seguidos, en (desde, hasta, de, a, curva)."""
        red = lambda t: round(t / self.cuadro) * self.cuadro
        paradas = sorted(self.paradas, key=lambda p: p[0])
        esta = None
        for n, (t, v) in enumerate(paradas):
            t = red(t)
            fin = red(paradas[n + 1][0]) if n + 1 < len(paradas) else total
            if esta is None:
                llega = t
            else:
                lejos = math.hypot((v[0] - esta[0]) / self.formato[0], (v[1] - esta[1]) / self.formato[1]) * min(v[2], esta[2])
                dura = min(red(0.62 + 0.24 * min(1.6, lejos)), max(self.cuadro * 4, red((fin - t) * 0.7)))
                llega = red(t + dura)
                if lejos > 0.85:  # de una pieza a otra se levanta la vista: se ve la mesa de paso
                    alto = min(esta[2], v[2]) * (0.8 if lejos < 1.6 else 0.64)
                    # El punto medio, en lo que mueve la línea de tiempo: a la mitad de los dos corrimientos.
                    medio = ((esta[0] + v[0]) / 2, (esta[1] + v[1]) / 2, alto)
                    mitad = red(t + dura / 2)
                    self.tramos += [(t, mitad, esta, medio, "power2.in"), (mitad, llega, medio, v, "power2.out")]
                else:
                    self.tramos.append((t, llega, esta, v, "power3.inOut"))
            if fin - llega > self.cuadro:
                # A paso parejo: con una curva suave se quedaba clavada al llegar y al irse, un segundo o más cada vez.
                esta = (v[0], v[1], v[2] * (1 + min(ACERCA_TOPE, ACERCA * (fin - llega))))
                self.tramos.append((llega, fin, v, esta, "none"))
            else:
                esta = v
        return self.tramos

    def ultima_vez(self, caja: Caja, desde: float) -> float:
        """Hasta qué segundo hay que tener puesto lo que está en `caja`: la última vez que entra en cuadro."""
        ve = desde
        for a, b, de, hasta, _ in self.tramos:
            if b <= ve:
                continue
            for j in range(7):
                f = j / 6
                k = de[2] + (hasta[2] - de[2]) * f
                p = [(de[e] * de[2] + (hasta[e] * hasta[2] - de[e] * de[2]) * f) / k for e in (0, 1)]
                if pisa(caja, se_ve((p[0], p[1], k), self.formato)):
                    ve = b
                    break
        return ve
