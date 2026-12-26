"""componer.py — de lo que dice el plan a lo que se dibuja: elige la planta de cada escena, encuadra cada foto por lo que importa
en ella, y coloca el título sin tapar a nadie.

Todo va medido aquí, en px y en cuadros: `Tema.tsx` solo lo dibuja y lo mueve. Una ventana (`[x, y, ancho, alto]`) es lo que se
ve de una foto, en partes de la foto; el movimiento de cámara va de una ventana a otra en línea recta, así que lo que está en
las dos no sale nunca del cuadro.
"""
import random
import sys
from itertools import combinations, permutations
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa hacer.py
import temas  # noqa: E402
from medidas import mide  # noqa: E402  (temas.py puso video-base en la ruta)
from plantas import plantas, sin_texto  # noqa: E402

# Un renglón no termina en una de estas: van con lo que sigue.
SUELTAS = set("a al ante bajo con de del desde el en entre es la las lo los mi mis nos o para por que se si sin su sus tu tus un una "
              "unas unos y ya no más muy the an of to in on at for and or with my our your is are it its as by from".split())
# Cuánto se acerca cada tamaño de plano, sobre lo más abierto que cabe en su caja.
CERCA = {"general": 1.0, "medio": 1.45, "detalle": 2.2}
# Hasta cuánto se estira una foto: más se ve blanda.
ESTIRA = 1.9


# ---------- Encuadrar ----------

def abierta(foto: dict, caja) -> tuple[float, float]:
    """El ancho y el alto, en partes de la foto, de la ventana más abierta que llena la caja."""
    aspecto = (caja[2] / caja[3]) / (foto["ancho"] / foto["alto"])
    return (1.0, 1 / aspecto) if aspecto >= 1 else (aspecto, 1.0)


def ventana(foto: dict, caja, cerca: float = 1.0) -> list[float]:
    """Lo que se ve de la foto en esa caja, centrado en su `foco` y sin cortar lo que `cuida`. Si a esa distancia no entra lo
    que cuida, se abre hasta que entre; si ni así, queda abierta y `se_ve_entera` lo dice."""
    w0, h0 = abierta(foto, caja)
    tope = max(1.0, w0 * foto["ancho"] * ESTIRA / caja[2])
    cerca = min(cerca, tope)
    c = foto.get("cuida")
    if c:
        aire = 1.08
        cerca = max(1.0, min(cerca, w0 / max(1e-6, c[2] * aire), h0 / max(1e-6, c[3] * aire)))
    w, h = w0 / cerca, h0 / cerca
    fx, fy = foto["foco"]
    x, y = fx - w / 2, fy - h * 0.48
    if c:  # corrida lo justo para que quepa entero
        x = min(max(x, c[0] + c[2] - w), c[0]) if c[2] <= w else c[0] + c[2] / 2 - w / 2
        y = min(max(y, c[1] + c[3] - h), c[1]) if c[3] <= h else c[1] + c[3] / 2 - h / 2
    return [round(min(max(x, 0), 1 - w), 5), round(min(max(y, 0), 1 - h), 5), round(w, 5), round(h, 5)]


def se_ve_entera(foto: dict, v) -> bool:
    """Si lo que la foto `cuida` se ve entero en la ventana."""
    c = foto.get("cuida")
    e = 0.004
    return not c or (v[0] <= c[0] + e and v[1] <= c[1] + e and v[0] + v[2] >= c[0] + c[2] - e and v[1] + v[3] >= c[1] + c[3] - e)


def en_pantalla(c, v, caja) -> tuple[float, float, float, float]:
    """Dónde cae en pantalla un trozo `c` de la foto que se ve por la ventana `v` en esa caja."""
    ex, ey = caja[2] / v[2], caja[3] / v[3]
    return caja[0] + (c[0] - v[0]) * ex, caja[1] + (c[1] - v[1]) * ey, c[2] * ex, c[3] * ey


def tapa(a, b, aire: float = 0) -> bool:
    return a[0] < b[0] + b[2] + aire and b[0] < a[0] + a[2] + aire and a[1] < b[1] + b[3] + aire and b[1] < a[1] + a[3] + aire


def lo_que_importa(foto: dict) -> list[float]:
    """La caja que se cuida o, sin ella, un rato alrededor del foco: lo que un letrero no debería pisar."""
    fx, fy = foto["foco"]
    return foto.get("cuida") or [max(0, fx - 0.13), max(0, fy - 0.1), 0.26, 0.2]


def acercamientos(planta: dict) -> list[float]:
    """Cuánto se acerca cada caja de una planta con la misma foto: la primera la enseña entera."""
    n = len(planta["cajas"])
    return [1.0, CERCA["detalle"]][:n] if n == 2 else [1.0, 1.7, 2.8][:n]


def mover(foto: dict, caja, cerca: float, segundos: float, aleja: bool) -> tuple[list[float], list[float]]:
    """La cámara de un plano: de una ventana a otra algo más cerrada sobre lo que importa (o al revés), más cuanto más dura."""
    anda = min(0.16, 0.035 + 0.026 * segundos)
    lejos, junto = ventana(foto, caja, cerca), ventana(foto, caja, cerca * (1 + anda))
    if lejos == junto:  # no se puede acercar más (lo que cuida ya la llena, o es una foto chica): se abre
        w0 = abierta(foto, caja)[0]
        lejos = ventana(foto, caja, max(1.0, w0 / junto[2] / (1 + anda)))
    if lejos == junto:  # del todo abierta: pasea por lo que sobra, sin dejar fuera lo que cuida
        sx, sy = 1 - junto[2], 1 - junto[3]
        c = foto.get("cuida") or [*foto["foco"], 0, 0]
        va = list(junto)
        if sx > sy and sx > 0.02:
            va[0] = round(min(max(junto[0] + (0.06 if foto["foco"][0] >= junto[0] + junto[2] / 2 else -0.06), max(0, c[0] + c[2] - junto[2])), min(sx, max(0, c[0]))), 5)
        elif sy > 0.02:
            va[1] = round(min(max(junto[1] + (0.05 if foto["foco"][1] >= junto[1] + junto[3] / 2 else -0.05), max(0, c[1] + c[3] - junto[3])), min(sy, max(0, c[1]))), 5)
        junto = va
    return (junto, lejos) if aleja else (lejos, junto)


# ---------- Escribir ----------

def _reparte(palabras: list[str], ancho: float, tam: float, letra: dict, renglones: int) -> list[str] | None:
    """El texto en esos renglones, parejos y partidos por el sentido; None si no entra."""
    n, mejor = len(palabras), None
    if renglones > n:
        return None
    total = mide(" ".join(palabras), tam, letra["medida"], letra["juntas"])
    for cortes in combinations(range(1, n), renglones - 1) if n <= 14 else ():
        lineas = [palabras[a:b] for a, b in zip((0, *cortes), (*cortes, n))]
        anchos = [mide(" ".join(x), tam, letra["medida"], letra["juntas"]) for x in lineas]
        if max(anchos) > ancho:
            continue
        costo = sum((a - total / renglones) ** 2 for a in anchos) / (tam * tam)
        for x in lineas[:-1]:
            limpia = x[-1].lower().strip("¿¡\"«»")
            costo += 40 if limpia in SUELTAS else -3 if limpia[-1:] in ",.:;?!" else 0
        costo += sum(60 for x in lineas if len(x) == 1 and len(x[0]) < 4)
        # Partir donde ya hay una coma se lee mejor que dejarla en medio de un renglón.
        costo += sum(20 for x in lineas if any(w[-1] in ",.:;?!" for w in x[:-1]))
        if mejor is None or costo < mejor[0]:
            mejor = (costo, [" ".join(x) for x in lineas])
    return mejor and mejor[1]


def _cojea(lineas: list[str]) -> bool:
    """Si un renglón acaba en una palabra que va con la siguiente, es una palabrita sola, o deja una coma en medio."""
    return len(lineas) > 1 and (any(c in x[:-1] for x in lineas for c in (", ", ". ", "; ", ": ")) or any(x.split()[-1].lower().strip("¿¡\"«»") in SUELTAS for x in lineas[:-1]) or any(" " not in x and len(x) < (4 if i == len(lineas) - 1 else 5) for i, x in enumerate(lineas)))


def escribe(texto: str, ancho: float, tam: int, letra: dict, renglones: int, alto: float, minima: float = 0.6) -> dict | None:
    """La letra más grande con que el texto entra en su hueco, y sus renglones. None si no entra ni con la mínima."""
    dicho = " ".join(str(texto or "").split())
    palabras = (dicho.upper() if letra["mayus"] else dicho).split()
    if not palabras:
        return None
    t, coja = tam, None
    # Si a ese tamaño un renglón queda cojo («Y afuera, las»), vale achicar un poco la letra para partirlo bien.
    while t >= tam * minima and not (coja and t < coja["tam"] * 0.76):
        for n in range(1, renglones + 1):
            if n * t * letra["alto"] > alto:
                break
            # En un solo renglón largo se lee peor que en dos con la letra más grande, pero aquí la letra ya es la que toca.
            if lineas := _reparte(palabras, ancho, t, letra, n):
                queda = {"texto": dicho, "renglones": lineas, "tam": t,
                         "ancho": round(max(mide(x, t, letra["medida"], letra["juntas"]) for x in lineas)), "alto": round(n * t * letra["alto"])}
                if not _cojea(lineas):
                    return queda
                coja = coja or queda
        t -= 2
    return coja


def bloque(tema: str, vertical: bool, zona: dict, titulo: str, subtitulo: str, grande: bool, sube: int = 0) -> dict | None:
    """El título y su rótulo, juntos en su zona: medidos, y dónde quedan (`caja`)."""
    k = 0 if vertical else 1
    letras, tamanos = temas.LETRAS[tema], temas.TAMANOS[tema]
    y = zona["y"] - (sube if zona["pega"] == "abajo" else 0)
    sub = escribe(subtitulo, zona["w"] - 40, tamanos["rotulo"][k], letras["rotulo"], 3, zona["alto"] * (0.45 if titulo else 1), 0.82) if subtitulo else None
    if subtitulo and not sub:
        return None
    aire = round(tamanos["rotulo"][k] * (0.75 if tema in ("viaje", "deporte") else 0.6)) if sub and titulo else 0
    # Lo que rodea a las palabras del rótulo cuando va sobre su tira.
    tira = round(tamanos["rotulo"][k] * 0.6) if sub and tema in ("viaje", "deporte") else 0
    tit = escribe(titulo, zona["w"], tamanos["apertura" if grande else "titulo"][k], letras["titulo"], 4 if grande else 3,
                  zona["alto"] - (sub["alto"] + aire + tira if sub else 0), 0.5 if grande else 0.58) if titulo else None
    if titulo and not tit:
        return None
    alto = (tit["alto"] if tit else 0) + aire + (sub["alto"] + tira if sub else 0)
    ancho = max(tit["ancho"] if tit else 0, sub["ancho"] + 40 if sub else 0)
    arriba = y if zona["pega"] == "arriba" else y - alto if zona["pega"] == "abajo" else y - alto / 2
    x = zona["x"] + {"izquierda": 0, "centro": (zona["w"] - ancho) / 2, "derecha": zona["w"] - ancho}[zona["lado"]]
    return {"x": zona["x"], "y": round(y), "w": zona["w"], "lado": zona["lado"], "pega": zona["pega"], "sobre": zona["sobre"], "aire": aire,
            "caja": [round(x), round(arriba), round(ancho), round(alto)], **({"titulo": tit} if tit else {}), **({"subtitulo": sub} if sub else {})}


# ---------- Componer ----------

def _reparto(fotos: list[dict], planta: dict) -> tuple[float, list[dict]] | None:
    """Qué foto va en qué caja para que se corte lo menos posible, y cuánto se pierde. None si a alguna se le corta lo que cuida."""
    cajas = planta["cajas"]
    if planta.get("misma"):
        opciones = [[fotos[0]] * len(cajas)]
    else:
        opciones = [list(p) for p in permutations(fotos)]
    mejor = None
    for orden in opciones:
        pierde = 0.0
        escalas = []
        for j, (f, c) in enumerate(zip(orden, cajas)):
            v = ventana(f, c, acercamientos(planta)[j] if planta.get("misma") else 1.0)
            if not se_ve_entera(f, v):
                break
            if planta.get("misma"):
                # Dos veces casi lo mismo no es un detalle: cada una se ve de otro tamaño que las demás.
                e = c[2] / v[2]
                if any(max(e, x) / min(e, x) < 1.3 for x in escalas) or (escalas and e < escalas[0]):
                    break
                # Y la lupa no se pone sobre lo que agranda.
                if c[5] == "lupa" and tapa(c, en_pantalla(lo_que_importa(f), ventana(f, cajas[0]), cajas[0])):
                    break
                escalas.append(e)
                if j:
                    continue  # el detalle: se elige cortar
            pierde += 1 - v[2] * v[3]
        else:
            pierde /= 1 if planta.get("misma") else len(cajas)
            if mejor is None or pierde < mejor[0] - 1e-6:
                mejor = (pierde, orden)
    return mejor


def _planos(fotos_caja, segundos: float, pedidos, cambia: float, cada_golpe: float, azar) -> list[dict]:
    """Los planos de una foto que se ve sola: uno si dura poco; si no, cortes entre general, medio y detalle."""
    foto, caja = fotos_caja
    if pedidos:
        tamanos = list(pedidos)
    else:
        n = max(2 if segundos > 4.2 else 1, int(segundos / cambia + 0.35))
        tamanos = {1: ["general"], 2: azar.choice([["general", "medio"], ["detalle", "general"], ["general", "detalle"]])}.get(n) or [
            ["general", "medio", "detalle"][i % 3] if i % 2 or i % 3 != 1 else "medio" for i in range(n)]
    n = len(tamanos)
    # Los cortes de adentro, sobre un golpe y no en partes iguales: el primero, más largo.
    pesos = [1.25 if i == 0 else 1.0 if i % 2 else 0.85 for i in range(n)]
    marcas, va = [0.0], 0.0
    for p in pesos[:-1]:
        va += p / sum(pesos) * segundos
        marcas.append(round(va / cada_golpe) * cada_golpe if cada_golpe else va)
    marcas = sorted({round(m, 4) for m in marcas if m < segundos - 0.5})
    fuera, antes = [], None
    for i, m in enumerate(marcas):
        fin = marcas[i + 1] if i + 1 < len(marcas) else segundos
        cerca = CERCA[tamanos[i]]
        de, a = mover(foto, caja, cerca, fin - m, aleja=bool(i % 2))
        if antes and abs(de[2] - antes[2]) < 0.12 * antes[2]:  # un corte a casi lo mismo se ve como un salto: sigue el de antes
            continue
        fuera.append({"en": m, "tam": tamanos[i], "de": de, "a": a})
        antes = a
    for i, p in enumerate(fuera[:-1]):
        p["hasta"] = fuera[i + 1]["en"]
    fuera[-1]["hasta"] = segundos
    return fuera


# Lo que ocupan los subtítulos en vertical y en horizontal: dos renglones, y uno.
DICHO = {True: (80, 1250, 840, 170), False: (260, 910, 1400, 90)}


class Compositor:
    """Compone un video escena a escena, y recuerda lo ya puesto para no repetirse."""

    def __init__(self, tema: str, vertical: bool, semilla: str, golpe: float = 0, sube: int = 0):
        self.tema, self.vertical, self.golpe, self.sube = tema, vertical, golpe, sube
        self.azar = random.Random(f"{tema}-{semilla}")
        self.puestas: list[dict] = []
        self.sencilla = False  # si la anterior era una foto con su título

    def escena(self, fotos: list[dict], segundos: float, titulo: str = "", subtitulo: str = "", papel: str = "medio",
               pedida: str | None = None, planos=None) -> dict:
        """Una escena compuesta: sus piezas con su cámara, y su bloque de texto. `fotos`: `src`, `ancho`, `alto`, `foco`,
        `cuida` y si es `video`. ValueError si no hay manera, con lo que se puede hacer."""
        opciones, no_entra, corta = [], 0, 0
        todas = plantas(self.tema, self.vertical)
        # Si con las de abrir o cerrar no hay manera, sirve cualquiera: mejor otra planta que un título sobre lo que se cuida.
        for p in [*(p for p in todas if papel in p.get("sirve", ("medio",))), None, *(p for p in todas if papel not in p.get("sirve", ("medio",)) and papel != "medio")]:
            if p is None:
                if opciones or papel == "medio":
                    break
                continue
            if pedida and p["nombre"] != pedida:
                continue
            misma = bool(p.get("misma"))
            if (misma and (len(fotos) != 1 or fotos[0].get("video"))) or (not misma and len(p["cajas"]) != len(fotos)):
                continue
            if not (titulo or subtitulo):
                p = sin_texto(p, self.vertical) or p
            reparto = _reparto(fotos, p)
            if not reparto:
                corta += 1
                continue
            pierde, orden = reparto
            texto, pisa = None, 0.0
            if titulo or subtitulo:
                texto, pisa = self._texto(p, orden, titulo, subtitulo, papel != "medio")
                if not texto:
                    no_entra += 1
                    continue
            if self.sube and self._bajo_lo_dicho(p, orden):
                pisa += 3
            costo = pierde * 2.4 + pisa + self.azar.random() * 0.12
            if not texto and not p.get("mudo"):
                costo += 1.6
            if planos and len(p["cajas"]) > 1 and not p.get("abre"):
                costo += 3
            nombres = [q["nombre"] for q in self.puestas]
            costo -= 1.5 if p.get("abre") and papel == "apertura" else 0
            # Una foto y un título, otra foto y otro título: lo que hace que un video parezca una presentación.
            if self.puestas and self.sencilla and texto and len(p["cajas"]) == 1:
                costo += 1.3
            if nombres[-1:] == [p["nombre"]]:
                costo += 1.5
            costo += 0.45 * nombres.count(p["nombre"])
            if len(self.puestas) >= 2 and all(q["plano"] == p["plano"] for q in self.puestas[-2:]):
                costo += 4
            # Los renglones que hubo que achicar cuentan: el título se lee mejor donde entra a su tamaño.
            if texto and texto.get("titulo"):
                pide = temas.TAMANOS[self.tema]["apertura" if papel != "medio" else "titulo"][0 if self.vertical else 1]
                costo += (1 - texto["titulo"]["tam"] / pide) * 1.6 + (0.9 if _cojea(texto["titulo"]["renglones"]) else 0)
            opciones.append((costo, p, orden, texto))
        if not opciones:
            if pedida and not (no_entra or corta):
                hay = [p["nombre"] for p in plantas(self.tema, self.vertical) if papel in p.get("sirve", ("medio",))]
                raise ValueError(f"la planta «{pedida}» no es de {self.tema} para {len(fotos)} foto(s): hay {', '.join(hay)}")
            if no_entra:
                raise ValueError("el título no entra sin tapar lo que se cuida, o es muy largo: acórtalo, o pásalo a otra escena")
            raise ValueError("a alguna foto se le corta lo que se cuida: ponla sola, o achica `cuida` a la cara o al objeto")
        _, planta, orden, texto = min(opciones, key=lambda o: o[0])
        self.puestas.append(planta)
        self.sencilla = bool(texto) and len(planta["cajas"]) == 1
        # La última imagen se queda: no corta.
        return self._arma(planta, orden, texto, fotos, segundos, planos or (["general"] if papel == "cierre" else None))

    def _bajo_lo_dicho(self, planta: dict, orden: list[dict]) -> bool:
        """Si los subtítulos caerían sobre lo que se cuida."""
        cerca = acercamientos(planta) if planta.get("misma") else [1.0] * len(orden)
        return any(tapa(DICHO[self.vertical], en_pantalla(f["cuida"], ventana(f, c, k), c)) for f, c, k in zip(orden, planta["cajas"], cerca) if f.get("cuida"))

    def _texto(self, planta: dict, orden: list[dict], titulo: str, subtitulo: str, grande: bool) -> tuple[dict | None, float]:
        mejor, pisa = None, 9.0
        for zona in planta["textos"]:
            b = bloque(self.tema, self.vertical, zona, titulo, subtitulo, grande, self.sube)
            if not b:
                continue
            if zona["sobre"]:
                cerca = acercamientos(planta) if planta.get("misma") else [1.0] * len(orden)
                cuidadas = [en_pantalla(f["cuida"], v, c) for f, c, k in zip(orden, planta["cajas"], cerca) if f.get("cuida")
                            for v in (*mover(f, c, k, 3, aleja=False), ventana(f, c, k), ventana(f, c, k * 1.16))]
                if any(tapa(b["caja"], c, 14) for c in cuidadas):
                    continue
                focos = [en_pantalla(lo_que_importa(f), ventana(f, c), c) for f, c in zip(orden, planta["cajas"])]
                encima = 0.9 * sum(tapa(b["caja"], c) for c in focos) / len(focos)
            else:
                encima = 0.0
            if encima < pisa:
                mejor, pisa = b, encima
        return (mejor, pisa) if mejor else (None, 0.0)

    def _se_acerca(self, planta: dict, j: int, f: dict, c, cerca: float, texto: dict | None, segundos: float) -> list[dict]:
        """Una foto de varias. Si la escena dura, cada una corta a más cerca en su golpe, por turnos: cinco segundos de solo
        acercarse despacio se sienten quietos. En una tira no: ya camina."""
        n = len(planta["cajas"])
        tam = "detalle" if cerca > 1 else "general"
        de, a = mover(f, c, cerca, segundos, aleja=bool(j % 2))
        entero = [{"en": 0, "hasta": segundos, "tam": tam, "de": de, "a": a}]
        if segundos < 3.4 or f.get("video") or planta.get("barrido"):
            return entero
        en = segundos * (0.4 + 0.36 * j / max(1, n - 1))
        en = round(round(en / self.golpe) * self.golpe if self.golpe else en, 4)
        if not 0.8 <= en <= segundos - 0.8:
            return entero
        de, a = mover(f, c, cerca, en, aleja=bool(j % 2))
        de2, a2 = mover(f, c, cerca * 1.5, segundos - en, aleja=False)
        if min(de[2], a[2]) < 1.2 * max(de2[2], a2[2]):  # a casi lo mismo se ve como un salto
            return entero
        if f.get("cuida"):
            for v in (de2, a2):
                q = en_pantalla(f["cuida"], v, c)
                if (texto and texto["sobre"] and tapa(texto["caja"], q, 6)) or (self.sube and tapa(DICHO[self.vertical], q)):
                    return entero
        return [{"en": 0, "hasta": en, "tam": tam, "de": de, "a": a}, {"en": en, "hasta": segundos, "tam": "detalle" if tam == "detalle" else "medio", "de": de2, "a": a2}]

    def _arma(self, planta: dict, orden: list[dict], texto: dict | None, fotos: list[dict], segundos: float, planos) -> dict:
        piezas = []
        sola = len(planta["cajas"]) == 1
        for j, (f, c) in enumerate(zip(orden, planta["cajas"])):
            if sola:
                if f.get("video"):
                    de, a = mover(f, c, 1.0, min(segundos, 2.5), aleja=False)
                    suyos = [{"en": 0, "hasta": segundos, "tam": "general", "de": de, "a": a}]
                else:
                    suyos = _planos((f, c), segundos, planos, temas.CAMBIA[self.tema], self.golpe, self.azar)
                    if texto and texto["sobre"] and f.get("cuida"):
                        # Con el título encima, ningún plano lleva lo que se cuida debajo de él.
                        libres = [p for p in suyos if not any(tapa(texto["caja"], en_pantalla(f["cuida"], v, c), 6) for v in (p["de"], p["a"]))]
                        if len(libres) != len(suyos):
                            de, a = mover(f, c, 1.0, segundos, aleja=False)
                            suyos = [{"en": 0, "hasta": segundos, "tam": "general", "de": de, "a": a}]
            else:
                cerca = acercamientos(planta)[j] if planta.get("misma") else 1.0
                suyos = self._se_acerca(planta, j, f, c, cerca, texto, segundos)
            piezas.append({"foto": next(i for i, x in enumerate(fotos) if x is f), "caja": list(c[:4]), "giro": c[4], "forma": c[5],
                           **({"poli": [list(q) for q in c[6]]} if len(c) > 6 else {}), "planos": suyos})
        # Entran en el orden en que las puso el plan, no en el de las cajas.
        turnos = sorted(range(len(piezas)), key=lambda k: (piezas[k]["foto"], k))
        for t, k in enumerate(turnos):
            piezas[k]["turno"] = t
        return {"planta": planta["nombre"], "plano": planta["plano"], "piezas": piezas, **({"barrido": list(planta["barrido"])} if planta.get("barrido") else {}),
                **({"bloque": texto} if texto else {})}
