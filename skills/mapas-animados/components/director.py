"""director.py — de los momentos ya cronometrados a `src/edicion.json` y `src/geometria.json`.

    componer(leido, escenas, subs, total, fotos)  →  Hecho(edicion, geometria, golpes, fallos)

El mapa es el escenario: `mapa` lleva la cámara de todo el video (camara.py) y lo que se dibuja sobre él, cada cosa con su
tramo y en el plano (`territorios`, `rutas`, `flujos`, `frentes`, `comparaciones`, `pines`, `relojes`); lo pinta
`plantilla/src/pinta.ts`. Los textos son capas del Editor; los que van pegados a un lugar llevan `data-ancla`, y la plantilla
los mueve con él. Los tiempos y los sitios salen todos de aquí: `--revisa` lo corre con los tiempos del guion.
"""
import math
import sys
from pathlib import Path
from typing import NamedTuple

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import camara as C  # noqa: E402
import datos as D  # noqa: E402
import declaracion as d  # noqa: E402
import formas as G  # noqa: E402
import letras  # noqa: E402
import mundo  # noqa: E402
import pasado  # noqa: E402
import plano  # noqa: E402
import rotulos as R  # noqa: E402
from comp import FPS, esc  # noqa: E402
from medidas import llena  # noqa: E402
from montaje import nombre_dicho, tramos_de  # noqa: E402
from momentos import palabras_de, titulo_portada  # noqa: E402
from numeros import EN, ES  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_vistas  # noqa: E402

FIJOS = {
    "es-419": {"fuente": "Fuente", "clio": "Fronteras aproximadas: Cliopatria (CC BY 4.0)", "dibujada": "Fronteras aproximadas", "hoy": "Fronteras de hoy: Natural Earth",
               "mas": "y {n} más", "inventado": "Datos de muestra", "disputa": "en disputa", "rayado": "Rayado: zona en disputa", "escala": "Grosor a escala", "real": "{este} a su tamaño real sobre {sobre}", "era": ["a. C.", "d. C."]},
    "en": {"fuente": "Source", "clio": "Approximate borders: Cliopatria (CC BY 4.0)", "dibujada": "Approximate borders", "hoy": "Present-day borders: Natural Earth",
           "mas": "and {n} more", "inventado": "Sample data", "disputa": "disputed", "rayado": "Hatched: disputed area", "escala": "Width to scale", "real": "{este} at its true size over {sobre}", "era": ["BC", "AD"]},
}
# Lo que se inclina el mapa en reposo, por aspecto: el cartel es papel recortado y se ve casi de frente.
REPOSO = {"atlas": 0.46, "noche": 0.56, "cartel": 0.24}
# Lo más cerca que se mira de costumbre: 14 grados de ancho, para saber dónde se está.
TOPE = {True: 76.0, False: 118.0}
# Y lo más cerca de todo, para lo que a esa distancia ocuparía menos de `POCO` de su sitio (un canal de 80 km): se baja hasta que
# lo llena, `LLENA` como mucho. A más, no hay costa ni relieve que enseñar: los datos son de un mapa 1:50 millones.
MAS_CERCA = {True: 520.0, False: 620.0}
POCO, LLENA = 0.25, 0.6
SUELO = {True: 3.4, False: 5.4}
# En vertical lo que se cuenta va abajo, junto a su fuente: en medio dejaría vacío el tercio de abajo. Una ruta no: sus
# nombres quedarían bajo lo que se escribe.
BAJA = {True: 0.85, False: None}
# Lo cerca que se abre el video cuando empieza con un viaje, en píxeles por grado.
FILA = 3.8  # lo que separa a dos naves de una flota, en esloras; el de pinta.ts
TAMANO = {True: 25 * 1.15 * 0.74, False: 25 * 1.1 * 0.74}  # lo grande de una nave de cerca, en vertical y en horizontal
CERCA = {True: 34.0, False: 46.0}
LEE = 24  # los cuadros que pide leer un tramo de fechas
# Lo más que corre el mapa detrás de quien viaja, en anchos de pantalla por segundo: con más, marea.
CORRE = 0.46
JUNTAS = 16  # a menos píxeles, dos marcas de la línea de tiempo no se distinguen
GROSOR = {True: 44.0, False: 40.0}  # el flujo más grande, en píxeles; los demás, en proporción


class Hecho(NamedTuple):
    edicion: dict
    geometria: dict
    golpes: list
    fallos: list


def F(t: float) -> int:
    return round(t * FPS)


def miles(v: float) -> str:
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.10g}"


class _Director:
    def __init__(self, leido: dict, escenas: list[dict], total: float):
        self.l, self.mapa, self.mos = leido, leido["mapa"], leido["momentos"]
        self.m = letras.Mesa(leido["formato"] == "vertical")
        self.v, self.ancho, self.alto = self.m.v, self.m.ancho, self.m.alto
        self.idioma, self.fijos = leido["idioma"], FIJOS[leido["idioma"]]
        self.nombre = leido["aspecto"]
        self.aspecto = letras.ASPECTOS[self.nombre]
        self.fin = F(max([total] + [e["t1"] for e in escenas]))
        self.tramos = []
        for e in escenas:
            a = F(e["t0"])
            self.tramos.append((a, max(a + 1, min(self.fin, F(e["t1"])))))
        self.tramos[-1] = (self.tramos[-1][0], self.fin)
        self.formas = G.Formas()
        self.doc = {"clips": [], "videos": []}
        self.bajo: dict[int, int] = {}  # dónde acaba lo escrito arriba, en los momentos con escena
        self.golpes: list = [(0.0, "impact_1", 0.07)]
        self.pinta: dict = {k: [] for k in ("territorios", "rutas", "flujos", "frentes", "comparaciones", "pines", "relojes", "velos", "hoy", "guias", "escenas")}
        self.rotulos: list[dict] = []
        self.fijas: list[tuple[int, int, tuple]] = []
        # Por dónde va quien viaja en cada ruta: un nombre no se pone en su camino.
        self.viajeros: list[tuple[int, int, object, int]] = []  # el último, medio lado de lo que ocupa
        self.fallos: list[str] = []
        self.llegada: tuple = (-1, None, None)  # el último viaje: en qué momento, a qué punto y a qué lugar llegó
        self.perdidas: set[tuple[str, int]] = set()  # las paradas donde ya se vio perderse a alguien
        # Lo que dice la voz: (cuadro, palabra). Lo que se nombra se ve cuando se nombra.
        self.voz: list[tuple[int, str]] = []
        self.sur = 0.0  # hasta qué latitud baja lo que se cuenta
        self.color: dict[str, int] = {}
        for mo in self.mos:
            for c in mo["g"].get("cuales", []):
                self.tinta(c["id"])

    def tinta(self, id_: str) -> int:
        """El color de un territorio, el mismo en todo el video. Dos con el mismo nombre (Roma república e imperio) son uno."""
        quien = lambda i: self.mapa["territorios"].get(i, {}).get("nombre", i)
        if id_ not in self.color:
            nombres = {quien(i): c for i, c in self.color.items()}
            self.color[id_] = nombres.get(quien(id_), len(set(nombres)) % 3)
        return self.color[id_]

    def oye(self, palabras: list[str], a: int, b: int) -> int | None:
        """El cuadro en que la voz empieza a decir eso entre `a` y `b`, o None."""
        n = len(palabras)
        return next((self.voz[i][0] for i in range(len(self.voz) - n + 1) if a <= self.voz[i][0] < b and [w for _, w in self.voz[i:i + n]] == palabras), None) if n else None

    def oye_lugar(self, id_: str, a: int, b: int) -> int | None:
        return self.oye(nombre_dicho(self.mapa["lugares"][id_]["nombre"]), a, b)

    def oye_cifra(self, v: float, a: int, b: int) -> int | None:
        letras_ = EN if self.idioma == "en" else ES
        return next((f for f, w in self.voz if a <= f < b and (letras_.get(w) == v or w == f"{v:g}")), None)

    def previo(self, id_: str, a: int) -> dict | None:
        """El mismo territorio, si estaba a la vista justo antes de `a`; también con otro id y el mismo nombre (Roma, república
        y luego imperio): para quien mira es la misma tierra, y no se quita para volver a ponerla."""
        nombre = self.mapa["territorios"].get(id_, {}).get("nombre", id_)
        suyos = [t for t in self.pinta["territorios"] if t["f1"] == a and self.mapa["territorios"].get(t["id"], {}).get("nombre", t["id"]) == nombre]
        return next((t for t in suyos if t["id"] == id_), suyos[-1] if suyos else None)

    # ---- Las capas de texto.

    def capa(self, f0: int, f1: int, html: str, pieza: str, z: int = 20, cls: str = "ma-capa", **kw) -> str:
        cid = f"c{len(self.doc['clips']) + 1}"
        self.doc["clips"].append(d.capa(cid, f0, f1, html, pieza=pieza, z=z, cls=cls, editable=d.tipo_de(pieza) in d.EDITABLES, **kw))
        return cid

    def bloque(self, texto: str, cls: str, hueco: tuple, letra: str, *, y: float | None = None, piso: float | None = None, entra: str = "",
               minima: float = letras.MINIMA, x: float | None = None) -> tuple[str, float, float]:
        """Un texto en su hueco: (html, su alto, el ancho del renglón más largo)."""
        ancho, tam, renglones = hueco[-3:]
        fuente = self.aspecto[letra]
        dicho = texto.upper() if letra == "titulo" and self.aspecto["mayus"] else texto
        t, r, _ = letras.cabe(dicho, ancho, tam, fuente, renglones, minima)
        alto = len(r) * t * 1.14
        izq = hueco[0] if x is None and len(hueco) == 4 else x or 0
        donde = f"top:{round(y)}px" if y is not None else f"bottom:{round(self.alto - piso)}px"
        # Con placa detrás (el título, la nota), la caja mide lo que su texto.
        largo = "max-width" if cls in ("ma-titulo", "ma-nota", "ma-fuente") else "width"
        html = (f'<div class="{cls}"{f" data-entra={chr(34)}{entra}{chr(34)}" if entra else ""} style="left:{round(izq)}px;{largo}:{ancho}px;{donde};'
                f'font-size:{t}px"{d.caja(ancho, tam, letras.EM[fuente], renglones)}>{esc(texto)}</div>')
        return html, alto, max((letras.mide(x_, t, fuente) for x_ in r), default=0)

    def rotulo(self, f0: int, f1: int, texto: str, p: tuple, clase: str = "lugar", sub: str = "", radio: float = 0, **mas) -> None:
        """Pide un nombre pegado a un punto del plano; `rotulos.coloca` dice dónde va cuando ya están todos."""
        if f1 - f0 < 6:
            return
        letra = "titulo" if clase == "territorio" else "rotulo"
        fuente = self.aspecto[letra]
        tam = self.m.nombre if clase == "territorio" else self.m.rotulo
        dicho = texto.upper() if letra == "titulo" and self.aspecto["mayus"] else texto
        # Un nombre largo va en dos renglones antes que en letra chica.
        largo = 420 if self.v else 460
        renglones = 1 if letras.mide(dicho, tam, fuente) <= largo else 2
        t, r, bien = letras.cabe(dicho, largo, tam, fuente, renglones, 0.8 if self.v else 0.85)
        if not bien:
            self.fallos.append(f"el nombre «{texto}» no cabe en dos renglones del mapa: acórtalo")
        w = max(letras.mide(x, t, fuente) for x in r) + 8
        h = len(r) * t * 1.08
        if clase == "valor":
            w, h = w + 26, h + 12  # la cifra de un flujo va en su placa: sobre la cinta y sus flechas no se leería
        ts = round(t * 0.86)
        if sub:
            w, h = max(w, letras.mide(sub, ts, self.aspecto["texto"]) + 8), h + ts * 1.2
        self.rotulos.append({"f0": f0, "f1": f1, "p": p, "w": round(w) + 4, "h": round(h) + 2, "radio": radio, "texto": texto, "sub": sub, "clase": clase, "tam": t, "tamano": tam,
                             "renglones": renglones, "tsub": ts, "letra": fuente, "centrado": clase in ("territorio", "zona", "valor"), **mas})

    def sede(self, nombre: str) -> tuple | None:
        """La ciudad que se llama como un territorio: ahí va el nombre de los dos."""
        return next((self.en(i) for i, l in self.mapa["lugares"].items() if palabras_de(l["nombre"]) == palabras_de(nombre)), None)

    def escribe_rotulos(self, cams: list) -> None:
        self.cams = cams
        # Con la ciudad a la vista y con su nombre, el territorio que se llama igual no lo repite.
        ciudades = [r for r in self.rotulos if r["clase"] == "lugar"]
        self.rotulos = [r for r in self.rotulos if r["clase"] != "territorio" or not any(
            c["texto"] == r["texto"] and min(c["f1"], r["f1"]) - max(c["f0"], r["f0"]) > LEE for c in ciudades)]
        donde = lambda f, p: plano.proyecta(cams[f], self.ancho, self.alto, (p[0] + 360 * round((cams[f][0] - p[0]) / 360), p[1]))
        # El nombre de un territorio que en pantalla es más chico que él va al lado, con su línea: encima lo taparía.
        for r in self.rotulos:
            if "forma" in r:
                x0, y0, x1, y1 = plano.recuadro(self.formas.puntos(r["forma"]))
                lado = max(x1 - x0, y1 - y0) * cams[(r["f0"] + r["f1"]) // 2][2]
                if lado < max(r["w"], 110):
                    r |= {"centrado": False, "radio": lado / 2 + 14, "p": ((x0 + x1) / 2, (y0 + y1) / 2)}
        pasan = lambda f: [(x - r, y - r, 2 * r, 2 * r) for a, b, en, r in self.viajeros if a <= f < b for x, y in [donde(f, en(f))]]
        lineas = [(x["f0"], x["f1"], ps) for q in ("rutas", "flujos") for x in self.pinta[q] for ps in ([x["ps"]] if q == "rutas" else [t["ps"] for t in x["tramos"]])]

        def rayas(f: int) -> list:
            """Las rutas, los flujos y las líneas de las tarjetas en un cuadro, punto a punto."""
            fuera = []
            for a, b, ps in lineas:
                if a <= f < b:
                    # Todo el trazo gira junto: cada punto por su lado lo partiría.
                    gira = 360 * round((cams[f][0] - ps[0]) / 360)
                    pares = [q for q in zip(ps[::2], ps[1::2]) if abs((q[0] + gira - cams[f][0]) * cams[f][2]) < self.ancho]
                    px = [plano.proyecta(cams[f], self.ancho, self.alto, (x + gira, y)) for x, y in pares]
                    for (x0, y0), (x1, y1) in zip(px, px[1:]):
                        n = min(60, max(1, int(math.hypot(x1 - x0, y1 - y0) // 16)))
                        fuera += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
            for g in self.pinta["guias"]:
                if g["f0"] <= f < g["f1"]:
                    (x0, y0), (x1, y1) = donde(f, (g["x"], g["y"])), g["a"]
                    fuera += [(x0 + (x1 - x0) * i / 40, y0 + (y1 - y0) * i / 40) for i in range(41)]
            return fuera

        # Con la cámara en marcha, cada nombre sale mientras su lugar está en lo que se lee.
        x0, y0, w, h = self.m.libre
        for r in list(self.rotulos):
            if r["centrado"] and r.get("sitios"):
                fs = range(r["f0"], r["f1"], 6)
                cabe = lambda p: sum(R.dentro((x - r["w"] / 2, y - r["h"] / 2, r["w"], r["h"]), self.m.libre) for x, y in (donde(f, p) for f in fs))
                r["p"] = next((p for p in r["sitios"] if cabe(p) > len(fs) * 0.7), r["p"])
            tramos, va = [], None
            for f in range(r["f0"], r["f1"], 2):
                x, y = donde(f, r["p"])
                techo = max((c[1] + c[3] for a, b, c in self.fijas if a <= f < b and c[1] < y0 + 60 and c[3] < self.alto), default=y0)
                if x0 - 10 <= x <= x0 + w + 10 and techo + (50 if techo > y0 else 0) <= y <= y0 + h:
                    va = [va[0], f + 2] if va else [f, f + 2]
                    if tramos and tramos[-1][0] == va[0]:
                        tramos.pop()
                    tramos.append(va)
                else:
                    va = None
            if r.get("pasa"):
                # Con la cámara en marcha un lugar sale del cuadro y vuelve: se nombra cada vez que se ve.
                self.rotulos.remove(r)
                self.rotulos += [{**r, "f0": max(r["f0"], a), "f1": min(r["f1"], b)} for a, b in tramos if b - a >= LEE]
                continue
            a, b = max(tramos, key=lambda t: t[1] - t[0], default=(0, 0))
            if b - a < 14:
                self.rotulos.remove(r)
                if r["clase"] != "zona" and not r.get("pasa") and not r.get("opcional"):
                    self.fallos.append(f"aviso: momento {self.momento(r) + 1}: «{r['texto']}» queda fuera de lo que se lee y sale sin nombre")
                continue
            r["f0"], r["f1"] = max(r["f0"], a), min(r["f1"], b)
        faltan = R.coloca(self.rotulos, donde, self.m.libre, self.fijas, pasan, rayas, R.TOPE * min(self.ancho, self.alto))
        # A uno que no cabe todo el rato le basta con la mitad en que sí.
        for r in [r for r in faltan if r.get("pasa")]:
            if (n := (r["f1"] - r["f0"]) // 2) >= 20:
                r["f0"] += n
        if any(r.get("pasa") for r in faltan):
            faltan = R.coloca(self.rotulos, donde, self.m.libre, self.fijas, pasan, rayas, R.TOPE * min(self.ancho, self.alto))
        for r in faltan:
            if r.get("opcional") or r.get("pasa"):
                continue
            if r["clase"] == "lugar":
                self.fallos.append(f"aviso: momento {self.momento(r) + 1}{', en vertical' if self.v else ''}: «{r['texto']}» no cabe cerca de su lugar, y no sale ni su punto: pon menos lugares, o acerca el mapa con `vista`")
            else:
                self.fallos.append(f"momento {self.momento(r) + 1}: el nombre «{r['texto']}» no cabe en el mapa sin tapar otra cosa: quita un lugar o acorta nombres")
        for r in self.rotulos:
            if "dx" not in r:
                continue
            if "pin" in r:
                # Un punto lleva su nombre o no está: con la misma entrada y la misma salida.
                self.pinta["pines"].append({**r["pin"], "f0": r["f0"], "f1": r["f1"], "vuelve": r["f0"] > r["pin"]["f0"] + 8})
            caja = d.caja(r["w"], r["tamano"], letras.EM[r["letra"]], r["renglones"])
            # Lejos de su lugar, una línea los une.
            cx, cy = min(max(0, r["dx"]), r["dx"] + r["w"]), min(max(0, r["dy"]), r["dy"] + r["h"])
            largo = math.hypot(cx, cy)
            une = R.hilo(r, r["dx"], r["dy"])
            hilo = (f'<i class="ma-hilo" style="width:{largo - r["radio"] - 6:.0f}px;transform:rotate({math.degrees(math.atan2(cy, cx)):.1f}deg) translateX({r["radio"] + 2}px)"></i>'
                    if une else "")
            # Lo del primer cuadro del video ya está puesto.
            entra = ("aparece" if r.get("puesto") else "sube") + " 0 10" if r["f0"] else ""
            color = f";color:var(--n{r['color']})" if "color" in r else ""
            html = (f'<div class="ma-ancla" data-ancla="{r["p"][0]:.4f} {r["p"][1]:.4f}" data-corre="{r["dx"]} {r["dy"]} {r["w"]} {r["h"]}">{hilo}'
                    f'<div class="ma-rotulo ma-{r["clase"]}" data-entra="{entra}" data-sale="6" style="width:{r["w"]}px;font-size:{r["tam"]}px{color}"{caja}>{esc(r["texto"])}</div>')
            if r["sub"]:
                html += (f'<div class="ma-sub" data-entra="aparece 4 10" data-sale="6" style="width:{r["w"]}px;font-size:{r["tsub"]}px"'
                         f'{d.caja(r["w"], r["tsub"], letras.EM[self.aspecto["texto"]])}>{esc(r["sub"])}</div>')
            self.capa(r["f0"], r["f1"], html + "</div>", "tarjeta" if r["sub"] else "nombre", 12)

    def momento(self, r: dict) -> int:
        return next((i for i, (a, b) in enumerate(self.tramos) if a <= r["f0"] < b), 0)

    # ---- El lugar de cada cosa.

    def en(self, id_: str, cerca: float | None = None) -> tuple:
        return plano.punto(*self.mapa["lugares"][id_]["p"], cerca=cerca)

    def alcance(self, ps: list, caja: tuple) -> float:
        """Lo más cerca que puede ir la cámara a esos puntos, en píxeles por grado: `TOPE`, o lo que pidan si son un sitio pequeño."""
        x0, y0, x1, y1 = plano.recuadro(ps)
        ocupa = TOPE[self.v] * max((x1 - x0) / caja[2], (y1 - y0) / caja[3])
        if not 0 < ocupa < POCO:
            return TOPE[self.v]
        return min(MAS_CERCA[self.v], TOPE[self.v] * (LLENA - (LLENA - POCO) * ocupa / POCO) / ocupa)

    def sin_detalle(self, formas: list) -> float | None:
        """El tope de lo que lleva alguna forma aproximada: tiene cuatro o diez puntos, y de cerca sería un polígono con una
        precisión que nadie sabe."""
        return TOPE[self.v] if any(f["aproximada"] for f in formas) else None

    def encuadra(self, ps: list, caja: tuple, tope: float | None = None) -> tuple:
        """La cámara de un momento, sin acercarse más que `tope` (si no se dice, su `alcance`). De muy lejos no se inclina: arriba se vería el mundo dos veces."""
        tope = tope or self.alcance(ps, caja)
        t = REPOSO[self.nombre]
        self.sur = min(self.sur, *(plano.latitud(max(p[1], -300)) for p in ps))
        cam = plano.encuadra(ps, caja, self.ancho, self.alto, 0.0, tope, SUELO[self.v], self.baja)
        t *= min(1.0, max(0.0, (cam[2] / SUELO[self.v] - 1.15) / 1.2))
        cam = plano.encuadra(ps, caja, self.ancho, self.alto, t, tope, SUELO[self.v], self.baja) if t else cam
        return cam

    def clavada(self, p: tuple, pin: tuple, s: float) -> tuple:
        """La cámara que deja un lugar en un píxel, a esa escala."""
        x, y, t = p[0], p[1], REPOSO[self.nombre]
        self.sur = min(self.sur, plano.latitud(p[1]))
        for _ in range(20):
            a, b = plano.proyecta((x, y, s, t), self.ancho, self.alto, p)
            x, y = x + (a - pin[0]) / s * 0.8, y - (b - pin[1]) / s * 0.8
        return x, y, s, t

    # ---- Cada tratamiento: lo que se ve de `a` a `b`, y su cámara.

    def territorio(self, k: int, mo: dict, a: int, b: int, caja: tuple) -> dict:
        g = mo["g"]
        n0 = a + min(10, (b - a) // 5) if k else 0
        fin = b - max(24, min(60, (b - a) // 5))
        claves: list[tuple[int, list]] = []
        relojes = []
        tope = self.sin_detalle([e for c in g["cuales"] for e in c["etapas"]])
        for c in g["cuales"]:
            es = c["etapas"]
            ns = [self.formas.antigua(es[0]["forma"], es[0]["clio"])]
            cerca = self.formas.cerca_de(ns[0])
            ns += [self.formas.antigua(e["forma"], e["clio"], cerca) for e in es[1:]]
            previo = self.previo(c["id"], a)
            if previo is not None and None not in (previo["hasta"], c.get("desde")) and previo["hasta"] > c["desde"]:
                previo = None  # el año vuelve atrás: es otra cuenta, y empieza con lo que había entonces
            seguido = previo is not None and previo["formas"][-1] == ns[0]
            entra = max(8, min(30, (b - a) // 5))
            # Los cambios que se notan, hasta los que dan tiempo a verse; los demás se saltan.
            cambios, va = [], 0
            for i in range(1, len(ns)):
                x = G.cambio(self.formas.lista[ns[va]], self.formas.lista[ns[i]])
                if x["cuanto"] > 0.012 or i == len(ns) - 1 and x["cuanto"] > 0.002:
                    cambios.append((i, x))
                    va = i
            pasa = previo is not None and not seguido  # de como quedó a como empieza este
            caben = max(1, int((fin - n0 - (entra if pasa else 0)) / (0.55 * FPS)))
            while len(cambios) > caben:
                # Fuera el más chico, que no sea el último: se funde con el que sigue.
                j = min(range(len(cambios) - 1), key=lambda q: cambios[q][1]["cuanto"])
                i_sig = cambios[j + 1][0]
                antes = cambios[j - 1][0] if j else 0
                cambios[j:j + 2] = [(i_sig, G.cambio(self.formas.lista[ns[antes]], self.formas.lista[ns[i_sig]]))]
            t = {"id": c["id"], "f0": a, "f1": b, "color": self.color[c["id"]], "formas": [ns[0]], "etapas": [], "hasta": c.get("hasta"), "aproximada": any(e["aproximada"] for e in es), "clio": any(e["clio"] for e in es)}
            ini = n0 if k else 6
            # Con lo que abre un momento ya está puesto desde su primer cuadro: un mapa vacío que se llena luego no dice nada.
            nada = {"semillas": [], "r": 0}
            t["etapas"].append({"a": a, "b": a, "forma": ns[0], "sube": nada, "baja": nada})
            marcas = [(ini, c.get("desde"))]
            if pasa:
                t["formas"].insert(0, previo["formas"][-1])
                t["etapas"][0]["forma"] = t["formas"][0]
                x = G.cambio(self.formas.lista[t["formas"][0]], self.formas.lista[ns[0]])
                ini = n0 + entra
                t["etapas"].append({"a": n0, "b": ini, "forma": ns[0], "sube": x["sube"], "baja": x["baja"]})
                marcas = [(n0, previo["hasta"]), (ini, c.get("desde"))] if None not in (previo["hasta"], c.get("desde")) else [(ini, c.get("desde"))]
            ps0 = self.formas.puntos(ns[0])
            claves.append((ini, ps0))
            if cambios:
                cola = 0.12 if c["hasta"] > es[cambios[-1][0]]["ano"] else 0
                total = sum(x["cuanto"] for _, x in cambios)
                pesos = [(0.45 / len(cambios) + 0.55 * x["cuanto"] / total) * (1 - cola) for _, x in cambios]
                f = float(ini)
                for (i, x), w in zip(cambios, pesos):
                    f1 = f + (fin - ini) * w
                    # El cambio se ve justo antes de su año, y al dar el año la forma ya es la suya.
                    dura = min(f1 - f - 2, 42)
                    t["etapas"].append({"a": round(f1 - dura), "b": round(f1), "forma": ns[i], "sube": x["sube"], "baja": x["baja"]})
                    t["formas"].append(ns[i])
                    marcas.append((round(f1), es[i]["ano"]))
                    claves.append((round(f1), self.formas.puntos(ns[i]) + self.formas.puntos(t["formas"][-2])))
                    if x["cuanto"] > 0.12:
                        # Suena lo que se nota: un golpe por cada anexión sería un tren.
                        self.golpes.append((round(f1 - dura) / FPS, "subtone_1", round(min(0.1, 0.04 + 0.1 * x["cuanto"]), 3)))
                    f = f1
            if c.get("hasta") is not None and marcas[-1][1] < c["hasta"]:
                marcas.append((max(marcas[-1][0] + 1, fin), c["hasta"]))
            if previo is not None:
                previo["sigue"] = t["viene"] = True
                t["venia"] = bool(previo.get("apagado"))
            self.pinta["territorios"].append(t)
            if "desde" in c:
                relojes.append(marcas)
            nombre = self.mapa["territorios"][c["id"]]["nombre"]
            p = G.adentro([self.formas.lista[n] for n in (t["formas"][0], t["formas"][-1])])
            self.rotulo(a, b, nombre, p, "territorio", pesa=3, forma=t["formas"][-1], sitios=[*filter(None, [self.sede(nombre)]), p], puesto=previo is not None or not k, color=self.color[c["id"]])
        if relojes:
            self.reloj_anos(a, b, relojes, k)
        # La cámara abre con lo que crece; con varios territorios, los junta a todos.
        claves.sort(key=lambda x: x[0])
        cams = []
        junto: dict[int, list] = {}
        todos = []
        for f, ps in claves:
            todos = ps if len(g["cuales"]) == 1 else todos + ps
            junto[f] = todos
        for f, ps in junto.items():
            cam = self.encuadra([*ps, *self.extra], caja, tope)
            # Sin ir y venir: si lo nuevo ya cabe y no es mucho más chico, la cámara se queda.
            if cams and cam[2] < cams[-1][1][2] * 1.5 and self.cabe([*ps, *self.extra], cams[-1][1], caja):
                cam = cams[-1][1]
            cams.append((f, cam))
        return {"meta": C.por_claves(cams, b)}

    def cabe(self, ps: list, cam: tuple, caja: tuple, aire: float = 24) -> bool:
        x0, y0, x1, y1 = plano.recuadro([plano.proyecta(cam, self.ancho, self.alto, p) for p in ps[:: max(1, len(ps) // 300)]])
        return x0 >= caja[0] - aire and y0 >= caja[1] - aire and x1 <= caja[0] + caja[2] + aire and y1 <= caja[1] + caja[3] + aire

    def reloj_anos(self, a: int, b: int, relojes: list, k: int) -> None:
        """El año, en el reloj: el mismo que mueve las formas. Con varios territorios, las marcas de todos, en orden."""
        if len(relojes) == 1:
            marcas = relojes[0]
        else:
            # Cada uno a su paso daría dos años a la vez: manda el que más cambia.
            marcas = max(relojes, key=len)
        self.pinta["relojes"].append({"f0": a, "f1": b, "tipo": "ano", "marcas": [{"f": f, "v": v} for f, v in marcas], "limites": [marcas[0][1], marcas[-1][1]],
                                      "cortes": self.cortes({v for _, v in marcas}, marcas[0][1], marcas[-1][1])})

    def cortes(self, vs: set, a: float, b: float) -> list[list[float]]:
        """Las marcas de la línea de tiempo, de cuándo a cuándo: las que caerían una encima de otra van en una sola, más larga."""
        ancho = self.m.reloj["pista"][2]
        fuera: list[list[float]] = []
        for v in sorted(vs):
            if fuera and b > a and (v - fuera[-1][1]) / (b - a) * ancho < JUNTAS:
                fuera[-1][1] = v
            else:
                fuera.append([v, v])
        return fuera

    def reloj_fechas(self, a: int, b: int, pasos: list[tuple[int, int, dict]]) -> None:
        """El reloj de lo que solo tiene fechas sueltas. Cada paso es (llega, sale, fecha): quieto en ella se lee entera, y de
        camino a la siguiente, de cuándo a cuándo. Nunca la de atrás, que ya pasó, ni una inventada en medio."""
        pasos = [(max(a, x), min(b, y), f) for x, y, f in pasos]
        # Lo que no da tiempo a leerse se junta con lo de al lado: fuera la fecha de en medio que deja el tramo más corto.
        leidos = list(range(len(pasos)))
        while len(leidos) > 2:
            tramos = [pasos[y][0] - pasos[x][1] for x, y in zip(leidos, leidos[1:])]
            j = min(range(len(tramos)), key=tramos.__getitem__)
            if tramos[j] >= LEE:
                break
            leidos.pop(j if j == len(tramos) - 1 or j and tramos[j - 1] < tramos[j + 1] else j + 1)
        marcas = []
        for i, (llega, sale, f) in enumerate(pasos):
            j = next((n for n, x in enumerate(leidos) if x >= i), len(leidos) - 1)
            en_ella = leidos[j] == i
            anda = D.tramo_dicho(pasos[leidos[j if en_ella else j - 1]][2], pasos[leidos[min(j + 1, len(leidos) - 1) if en_ella else j]][2], self.idioma)
            ultima = i == len(pasos) - 1
            exacta = en_ella and (sale - llega >= LEE // 2 or ultima or not i)
            if sale > llega or ultima:
                marcas.append({"f": llega, "v": f["t"], "texto": D.dicha(f, self.idioma) if exacta else anda})
            if not ultima:
                marcas.append({"f": sale, "v": f["t"], "texto": anda})
        ancho, tam = self.m.ancho_fecha, self.m.reloj["tam"]
        for m in marcas:
            tam = min(tam, letras.cabe(m["texto"], ancho, tam, self.aspecto["titulo"], 1, 0.3)[0])
        self.pinta["relojes"].append({"f0": a, "f1": b, "tipo": "fecha", "tam": tam, "marcas": marcas, "limites": [pasos[0][2]["t"], pasos[-1][2]["t"]],
                                      "cortes": self.cortes({f["t"] for _, _, f in pasos}, pasos[0][2]["t"], pasos[-1][2]["t"]), "ancho": round(max(letras.mide(m["texto"], tam, self.aspecto["titulo"]) for m in marcas))})

    def sin_perder(self, meta, quien, caja: tuple, aire: float):
        """La misma cámara, que se corre lo justo para que quien viaja no se salga de `caja`. `aire`: qué parte del ancho y del
        alto le queda por delante; una vuelta al mundo pide mucho, para que la cámara la dé con él."""
        x0, y0, w, h = caja
        ax, ay = w * aire, h * 0.06

        def con(f: float) -> tuple:
            x, y, s, t = meta(f)
            p = quien(f)
            p = (p[0] + 360 * round((x - p[0]) / 360) if aire < 0.2 else p[0], p[1])
            for _ in range(6):
                px, py = plano.proyecta((x, y, s, t), self.ancho, self.alto, p)
                dx, dy = px - min(x0 + w - ax, max(x0 + ax, px)), py - min(y0 + h - ay, max(y0 + ay, py))
                x, y = x + dx / s, y - dy / s
            return x, y, s, t
        return con

    def ruta(self, k: int, mo: dict, a: int, b: int, caja: tuple) -> dict:
        g = mo["g"]
        r = g["ruta"]
        tramos = tramos_de(self.mapa, r)
        ps = [tramos[0][2][0]]
        cortes = [0.0]
        for _, _, l in tramos:
            ps += l[1:]
            cortes.append(plano.largos(ps)[-1])
        ls = plano.largos(ps)
        ua, ub = cortes[g["a"]], cortes[g["b"]]
        self.llegada = (k, self._punto(ps, ls, ub), r["paradas"][g["b"]]["lugar"])
        camino = [self._punto(ps, ls, ua + (ub - ua) * i / 60) for i in range(61)]
        # Lo cerca que se va lo dice el tramo entero: por trozos, la cámara se echaría encima cada vez que el viaje afloja.
        tope = self.alcance([*camino, *self.extra], caja)
        n0 = a + min(30, (b - a) // 5) if k else 44  # al abrir, primero se ve quién sale
        if k:
            # Se sale cuando la cámara ya casi llegó: una salida que nadie ve deja al viajero entrando a medio camino.
            sale = self.encuadra(camino[:16], caja, tope)
            n0 = max(n0, a + min(C.cuanto_vuela(self.antes, C.cerca(sale, self.antes[0]), self.ancho, b - a) - 8, round((b - a) * 0.34)))
        # Al final la cámara se abre para que se vea lo recorrido.
        fin = b - max(20, min(84, round((b - a) * 0.3)))
        mios = tramos[g["a"]:g["b"]]
        pesos = [math.sqrt(max(cortes[i + 1] - cortes[i], ls[-1] * 0.01)) for i in range(g["a"], g["b"])]
        espera = min(20, (fin - n0) // (4 * len(mios)))
        llega, fin = self.con_la_voz(r["paradas"][g["a"] + 1:g["b"] + 1], pesos, a, b, n0, fin)
        espera = min(20, min(y - x for x, y in zip([n0, *llega], llega)) // 3)
        marcas = [{"f": n0, "u": round(ua, 4)}]
        llegadas, salidas = [a], [n0]
        for i, f in enumerate(llega):
            u = round(cortes[g["a"] + i + 1], 4)
            marcas.append({"f": f, "u": u})
            llegadas.append(f)
            if i < len(pesos) - 1:
                f += espera
                marcas.append({"f": f, "u": u})
            salidas.append(f if i < len(pesos) - 1 else b)
        self.pinta["rutas"].append({"f0": a, "f1": b, "ps": [round(v, 4) for p in ps for v in p], "marcas": marcas, "medio": r["medio"], "color": 0, "viaja": True, **self.convoy(r, g, llegadas, salidas, b, cortes, ps, ls)})
        en_u = lambda u: self._punto(ps, ls, u)

        def u_en(f: float) -> float:
            if f <= marcas[0]["f"]:
                return marcas[0]["u"]
            for x, y in zip(marcas, marcas[1:]):
                if f <= y["f"]:
                    return x["u"] + (y["u"] - x["u"]) * C.calma((f - x["f"]) / max(1, y["f"] - x["f"]))
            return marcas[-1]["u"]

        self.viajeros.append((a, b, lambda f: en_u(u_en(f)), 34))
        # Detrás del primero, los demás, como los pone la plantilla (`viajeros` de pinta.ts): un nombre tampoco va encima de ellos.
        quedan = self.pinta["rutas"][-1].get("van", 1)
        for n in range(1, quedan) if quedan > 1 else ():
            def cola(f: float, n: int = n) -> tuple:
                e = self.camaras_de(f)
                hueco = FILA * TAMANO[self.v] * self.lejania(e) / e
                espera = (quedan - n) * hueco if ua < 1e-3 else 0.0
                return en_u(min(ls[-1], max(espera, u_en(f) - n * hueco)))
            self.viajeros.append((a, b, cola, 22))
        if quedan > 1 and ua < 1e-3:
            self.viajeros[-quedan] = (a, b, lambda f: en_u(min(ls[-1], max(u_en(f), quedan * FILA * TAMANO[self.v] * self.lejania(self.camaras_de(f)) / self.camaras_de(f)))), 22)
        paradas = r["paradas"][g["a"]:g["b"] + 1]
        vistos: set = set()
        for i, p in enumerate(paradas):
            f0 = a + (n0 - a) // 2 if i == 0 and k else llegadas[i]
            f0 = 0 if i == 0 and not k else f0
            if p["lugar"] in vistos:
                continue
            vistos.add(p["lugar"])
            # Una parada de paso, sin fecha, cede el sitio a los nombres de las demás si no caben todos.
            paso = {} if p["fecha"] or i in (0, len(paradas) - 1) else {"pesa": -1, "opcional": True}
            self.pin(f0, b, p["lugar"], xy=en_u(cortes[g["a"] + i]), pasa=True, radio=30, **paso)
            if i:
                self.golpes.append((f0 / FPS, "click_1", 0.09))
        fechas = [(llegadas[i], salidas[i], p["fecha"]) for i, p in enumerate(paradas) if p["fecha"]]
        if fechas:
            # Lo que sale de una parada sin fecha, o llega a una, va entre las que se saben a cada lado.
            if not paradas[0]["fecha"] and (antes := next((p["fecha"] for p in reversed(r["paradas"][:g["a"]]) if p["fecha"]), None)):
                fechas.insert(0, (a, a, antes))
            if not paradas[-1]["fecha"] and (luego := next((p["fecha"] for p in r["paradas"][g["b"] + 1:] if p["fecha"]), None)):
                fechas.append((b, b, luego))
            self.reloj_fechas(a if fechas[0][0] <= a else fechas[0][0], b, fechas)
        todo = self.encuadra(camino, caja, tope)
        if max(p[0] for p in camino) - min(p[0] for p in camino) > 300:
            # Una vuelta al mundo no tiene centro: se ve entera desde el lado donde están sus paradas.
            xs = sorted({round(en_u(cortes[g["a"] + i])[0] % 360, 2) for i in range(len(paradas))})
            hueco, desde = max(((xs[(i + 1) % len(xs)] - x) % 360 or 360, xs[(i + 1) % len(xs)]) for i, x in enumerate(xs))
            todo = (desde + (360 - hueco) / 2, todo[1] + (70 if self.v else 20) / todo[2], *todo[2:])
        # La cámara sigue a quien viaja, a la distancia en que se ve lo que acaba de pasar y lo que viene, sin que el mapa corra.
        lejos = max(todo[2], CORRE * self.ancho * (fin - n0) / FPS / max(ub - ua, 1e-6))
        ventana = max(24, round((fin - n0) / (6 * len(mios))))
        cerca = []
        for f in range(n0, fin + 1, 4):
            trozo = [en_u(u_en(f + (j - 3) / 5 * ventana)) for j in range(9)]
            c = self.encuadra([*trozo, *self.extra], caja, tope)
            cerca.append((f, (c[0], c[1], min(c[2], lejos), c[3])))
        por = [C.suaviza([math.log(c[i]) if i == 2 else c[i] for _, c in cerca], 7) for i in range(4)]
        sigue = [(f, (x, y, math.exp(s), t)) for (f, _), x, y, s, t in zip(cerca, *por)]

        largo, abre = plano.vuelo(sigue[-1][1], todo, self.ancho)
        # Si no queda tiempo de abrirse entera sin correr, se abre hasta donde da.
        hasta = min(1.0, (b - fin) / max(1.0, largo * C.MAS_LEJOS * FPS * 0.85))
        # El mundo entero, solo para lo que le da la vuelta; lo demás se queda en su zona, con lo recorrido asomando.
        vuelta = max(p[0] for p in camino) - min(p[0] for p in camino) > 300
        hasta = hasta if vuelta else min(hasta, 0.4)
        # El video abre junto a quien viaja, y de ahí se aleja: lo primero que se ve es grande.
        junto = CERCA[self.v] if not k else 0.0
        # De una flota, a su mitad: el puerto en medio dejaría a los primeros bajo lo que se escribe.
        mira = en_u(ua + (min(quedan, 5) / 2 * FILA * TAMANO[self.v] / junto if junto and quedan > 1 else 0))

        def meta(f: float):
            if f >= fin:
                q = min(1.0, (f - fin) / max(1, (b - fin) * 0.92))
                return abre(hasta * q * q * (3 - 2 * q))
            j = min(len(sigue) - 2, max(0, int((f - n0) / 4)))
            (fa, x), (fb, y) = sigue[j], sigue[j + 1]
            q = min(1.0, max(0.0, (f - fa) / (fb - fa)))
            c = tuple(u + (v - u) * q for u, v in zip(x, y))
            if junto > c[2] and (q := C.calma((f - 2) / 56)) < 1:
                c = plano.vuelo((*mira, junto, REPOSO[self.nombre]), c, self.ancho)[1](q)
            return c
        return {"meta": self.sin_perder(meta, lambda f: en_u(u_en(f)), caja, 0.24 if abs(en_u(ub)[0] - en_u(ua)[0]) > 300 else 0.06)}

    def camaras_de(self, f: float) -> float:
        """Los píxeles por grado de un cuadro, ya compuesta la cámara."""
        return self.cams[min(len(self.cams) - 1, max(0, round(f)))][2]

    @staticmethod
    def lejania(s: float) -> float:
        """Lo grande que va una flota según lo cerca que esté: la misma cuenta que `lejania` de pinta.ts."""
        return 0.42 + 0.58 * min(1.0, max(0.0, math.log(s / 3.3) / math.log(8)))

    def convoy(self, r: dict, g: dict, llegadas: list[int], salidas: list[int], b: int, cortes: list[float], ps: list, ls: list[float]) -> dict:
        """Cuántos salen y en qué cuadro se pierde cada uno: al dejar la parada desde la que ya no siguen, o al llegar a ella si el
        momento acaba ahí y da tiempo a verlo. Lo que no dio tiempo se ve al salir, en el momento que siga."""
        paradas = r["paradas"]
        visto = (r["id"], g["a"]) in self.perdidas
        van = r["van"] if not g["a"] else paradas[g["a"]]["quedan"] if visto else paradas[g["a"] - 1]["quedan"]
        fuera: dict = {"van": van, "pierde": [], "como": [], "donde": [], "aparta": []}
        va = van
        for i in range(g["a"], g["b"] + 1):
            k, n = i - g["a"], va - paradas[i]["quedan"]
            if n and i == g["b"]:
                if b - llegadas[k] < 66:
                    break
                self.perdidas.add((r["id"], i))
            for q in range(n):
                fuera["pierde"].append(min(b - 60, llegadas[k] + 6 + 16 * q) if i == g["b"] else min(b - 20, salidas[k] + 14 + 16 * q))
                fuera["como"].append(paradas[i]["pierde"])
                fuera["donde"].append(round(cortes[i], 4))
                fuera["aparta"].append(self.al_agua(ps, ls, cortes[i]))
            va = paradas[i]["quedan"]
        return fuera if van > 1 else {}

    def al_agua(self, ps: list, ls: list[float], u: float) -> int:
        """De qué lado del rumbo hay menos tierra: a la derecha (1) o a la izquierda (-1)."""
        (x0, y0), (x1, y1) = self._punto(ps, ls, u - 1.5), self._punto(ps, ls, u + 1.5)
        x, y = self._punto(ps, ls, u)
        g = math.hypot(x1 - x0, y1 - y0) or 1.0
        nx, ny = (y1 - y0) / g, -(x1 - x0) / g
        seco = lambda lado: sum(mundo.pais_de((x + nx * lado * q + 180) % 360 - 180, plano.latitud(y + ny * lado * q)) is not None for q in (0.6, 1.2, 2, 3, 4))
        return 1 if seco(1) <= seco(-1) else -1

    def con_la_voz(self, paradas: list[dict], pesos: list[float], a: int, b: int, n0: int, fin: int) -> tuple[list[int], int]:
        """En qué cuadro se llega a cada parada, y cuándo acaba el viaje. A la que la voz nombra se llega cuando la nombra, sin
        que ningún tramo vaya a más del triple de su paso; las demás se reparten por lo largo de su camino."""
        total = sum(pesos)
        natural = [n0 + (fin - n0) * sum(pesos[:i + 1]) / total for i in range(len(pesos))]
        fijas: list[tuple[int, float]] = [(-1, n0)]
        desde = a
        for i, p in enumerate(paradas):
            ultima = i == len(paradas) - 1
            dicho = self.oye_lugar(p["lugar"], desde, b)
            if dicho is None:
                continue
            desde = dicho + 1
            antes = natural[fijas[-1][0]] if fijas[-1][0] >= 0 else n0
            lo = fijas[-1][1] + 0.35 * (natural[i] - antes)
            hi = b - 24 if ultima else fin - 0.35 * (natural[-1] - natural[i])
            if ultima:
                lo = max(lo, b - (b - a) * 0.62)
            fijas.append((i, max(lo, min(hi, dicho))))
        if fijas[-1][0] < len(pesos) - 1:
            fijas.append((len(pesos) - 1, float(fin)))
        fuera = []
        for (i, x), (j, y) in zip(fijas, fijas[1:]):
            suyos = pesos[i + 1:j + 1]
            fuera += [round(x + (y - x) * sum(suyos[:n + 1]) / sum(suyos)) for n in range(len(suyos))]
        return fuera, fuera[-1]

    @staticmethod
    def _punto(ps: list, ls: list[float], u: float) -> tuple:
        lo, hi = 0, len(ls) - 1
        while hi - lo > 1:
            m = (lo + hi) // 2
            lo, hi = (m, hi) if ls[m] <= u else (lo, m)
        q = min(1.0, max(0.0, (u - ls[lo]) / max(ls[hi] - ls[lo], 1e-12)))
        return ps[lo][0] + (ps[hi][0] - ps[lo][0]) * q, ps[lo][1] + (ps[hi][1] - ps[lo][1]) * q

    def pin(self, f0: int, f1: int, id_: str, *_, xy: tuple | None = None, nombre: bool = True, clase: str = "lugar", fuerte: bool = False, radio: float = 13,
            dicho: int | None = None, **mas) -> tuple:
        l = self.mapa["lugares"][id_]
        p = xy or self.en(id_)
        self.pinta["pines"].append({"f0": f0, "f1": f1, "x": round(p[0], 4), "y": round(p[1], 4), "clase": clase, "fuerte": fuerte, **({"dicho": dicho} if dicho else {})})
        if nombre:
            self.rotulo(f0, f1, l["nombre"], p, "lugar", radio=radio, sub=self.fijos["disputa"] if l["disputa"] else "", pin=self.pinta["pines"].pop(), **mas)
        return p

    def flujo(self, k: int, mo: dict, a: int, b: int, caja: tuple) -> dict:
        fl = mo["g"]["flujo"]
        tope = max(t["valor"] for t in fl["tramos"])
        ref = self.en(fl["tramos"][0]["de"])[0]
        n0 = a + min(24, (b - a) // 5) if k else 0
        # Unos pocos salen de uno en uno, y cada uno cuando la voz dice su cifra; muchos, seguidos.
        paso = (b - a) // (2 * len(fl["tramos"])) if len(fl["tramos"]) < 5 else max(2, (b - a) // (3 * len(fl["tramos"])))
        usados: dict = {}
        todos = []
        lista = []
        for i, t in enumerate(sorted(fl["tramos"], key=lambda t: -t["valor"])):
            p = self.en(t["de"], ref)
            pasos = [p]
            for q in [*t["por"], self.mapa["lugares"][t["a"]]["p"]]:
                pasos.append(plano.punto(*q, cerca=pasos[-1][0]))
            par = frozenset((t["de"], t["a"]))
            usados[par] = usados.get(par, 0) + 1
            l = plano.suave(pasos, 14) if len(pasos) > 2 else plano.arco(pasos[0], pasos[-1], 1 / 6 + 0.09 * (usados[par] - 1), 0 if usados[par] % 2 else -1)
            todos += l
            f = n0 + i * paso
            dicho = self.oye_cifra(t["valor"], n0, a + round((b - a) * 0.8))
            if i and dicho:
                f = max(n0 + 8, dicho - 16)
            grosor = t["valor"] / tope * GROSOR[self.v]
            lista.append({"ps": [round(v, 4) for q in l for v in q], "grosor": round(grosor, 3), "f": f, "color": i % 3 if len(fl["tramos"]) <= 3 else 0})
            if grosor < 2:
                self.fallos.append(f"aviso: en «{fl['id']}», el tramo de {t['de']} a {t['a']} es {tope / t['valor']:.0f} veces menor que el mayor: a escala casi no se ve")
            medio = l[len(l) // 2]
            # El primero ya corre mientras la voz lo presenta; su cifra espera a que la diga.
            self.rotulo(max(f + 16, dicho or 0), b, miles(t["valor"]), medio, "valor", radio=0, pesa=2)
        puestos = {}
        for t in fl["tramos"]:
            for x in (t["de"], t["a"]):
                if x not in puestos:
                    puestos[x] = self.pin(n0, b, x, xy=self.en(x, ref), puesto=not k)
            if i < 5:
                self.golpes.append((f / FPS, "subtone_1", 0.12 if not i else 0.08))
        self.pinta["flujos"].append({"f0": a, "f1": b, "tramos": lista})
        if isinstance(fl["fecha"], int):
            self.reloj_fechas(a, b, [(a, b, D.fecha(fl["fecha"]))])
        return {"meta": C.quieta(self.encuadra([*todos, *self.extra], caja), a, b)}

    def frente(self, k: int, mo: dict, a: int, b: int, caja: tuple) -> dict:
        fr, lineas = mo["g"]["frente"], mo["g"]["lineas"]
        ref = plano.punto(*lineas[0]["puntos"][0])[0]
        n0 = a + min(24, (b - a) // 5) if k else 0
        fin = b - max(30, min(75, (b - a) // 4))
        ls = []
        for l in lineas:
            ps = [plano.punto(*l["puntos"][0], cerca=ref)]
            for q in l["puntos"][1:]:
                ps.append(plano.punto(*q, cerca=ps[-1][0]))
            ps = plano.reparte(plano.suave(ps, 10), 72)
            # Todas en el mismo sentido, o al pasar de una a otra se daría la vuelta.
            if ls and math.dist(ps[0], ls[0][0]) + math.dist(ps[-1], ls[0][-1]) > math.dist(ps[-1], ls[0][0]) + math.dist(ps[0], ls[0][-1]):
                ps.reverse()
            ls.append(ps)
        bandos = [plano.punto(*x["en"], cerca=ref) for x in fr["bandos"]]

        def lado(p: tuple) -> float:
            j = min(range(1, 71), key=lambda i: math.dist(ls[0][i], p))
            (x0, y0), (x1, y1) = ls[0][j - 1], ls[0][j + 1]
            return (x1 - x0) * (p[1] - y0) - (y1 - y0) * (p[0] - x0)
        if lado(bandos[0]) * lado(bandos[1]) > 0:
            self.fallos.append(f"frentes.{fr['id']}: los dos `en` caen del mismo lado del frente")
        # Los nombres, en su lado pero cerca de la línea: la cámara se queda con el frente y no con el país.
        for j, p in enumerate(bandos):
            q = min((p1 for l in ls for p1 in l), key=lambda p1: math.dist(p1, p))
            bandos[j] = (q[0] + (p[0] - q[0]) * 0.36, q[1] + (p[1] - q[1]) * 0.36)
        marcas = [{"f": n0, "i": 0}]
        n = len(ls) - 1
        for i in range(1, n + 1):
            f1 = round(n0 + 14 + (fin - n0 - 14) * i / n)
            antes = marcas[-1]["f"]
            marcas += [{"f": round(antes + (f1 - antes) * 0.4), "i": i - 1}, {"f": f1, "i": i}]
            self.golpes.append((marcas[-2]["f"] / FPS, "subtone_1", 0.08))
        self.pinta["frentes"].append({"f0": a, "f1": b, "lineas": [[round(v, 4) for p in l for v in p] for l in ls], "marcas": marcas, "lado": 1 if lado(bandos[0]) > 0 else -1, "muro": fr["muro"]})
        for i, (x, p) in enumerate(zip(fr["bandos"], bandos)):
            self.rotulo(n0, b, x["nombre"], p, "territorio", pesa=3, puesto=not k, color=i)
        for x in fr["batallas"]:
            self.pin(n0 + 8, b, x, xy=self.en(x, ref), clase="batalla")
        # Se llega a cada línea en una marca y se sale de ella en la que sigue.
        self.reloj_fechas(a, b, [(marcas[2 * i]["f"] if i else a, marcas[2 * i + 1]["f"] if i < n else b, l["fecha"]) for i, l in enumerate(lineas)])
        batallas = [self.en(x, ref) for x in fr["batallas"]]
        ven = [*(p for l in ls for p in l), *bandos, *batallas, *self.extra]
        return {"meta": C.quieta(self.encuadra(ven, caja, max(TOPE[self.v] * 2, self.alcance(ven, caja)) if fr["muro"] else None), a, b)}

    def lugar(self, k: int, mo: dict, a: int, b: int, caja: tuple, foto: str | None) -> dict:
        l = mo["g"]["lugar"]
        if "escena" in mo["g"]:
            return self.escena(k, mo, a, b, self.en(l["id"]))
        c = self.m.tarjeta(bool(mo.get("foto")))
        p = self.en(l["id"])
        parte = 0.42 if self.v else 0.4
        s = TOPE[self.v] * parte
        if mo.get("km"):
            # Con lo que mide el lugar, la cámara baja hasta que ocupa esa misma parte del ancho.
            grados = mo["km"] / (math.radians(plano.RADIO) * math.cos(math.radians(l["p"][1])))
            s = max(s, min(MAS_CERCA[self.v], self.ancho * parte / grados))
        cam = self.clavada(p, c["pin"], s)
        n0 = a + (min(22, (b - a) // 4) if k else 0)
        self.pin(n0, b, l["id"], nombre=False, fuerte=True)
        # La tarjeta, de abajo arriba: su alto es el de lo que lleva.
        textos = [("nombre", l["nombre"], "titulo", "ma-t-nombre"), ("cuando", mo.get("cuando"), "texto", "ma-t-cuando"), ("texto", mo.get("texto"), "texto", "ma-t-texto")]
        if l["disputa"]:
            cuando = self.fijos["disputa"]
            textos[1] = ("cuando", f"{mo['cuando']} · {cuando}" if mo.get("cuando") else cuando, "texto", "ma-t-cuando")
        aire = c["aire"]
        alto_foto = c["foto"][1] if c["foto"] else 0
        y, piezas = alto_foto + aire - 6, []
        for clave, texto, letra, cls in textos:
            if texto:
                html, h, _ = self.bloque(texto, cls, c[clave], letra, y=y, x=aire, minima=0.6 if clave == "nombre" else 0.85)
                piezas.append(html)
                y += h + (8 if clave == "nombre" else 14)
        alto = round(y + aire - 18)
        top = round(c["piso"] - alto if self.v else c["medio"] - alto / 2)
        caja_t = (c["x"], top, c["w"], alto)
        # Ningún nombre encima de la tarjeta ni del lugar del que se habla.
        self.fijas += [(n0, b, caja_t), (a, b, (c["pin"][0] - 26, c["pin"][1] - 26, 52, 52))]
        entra = f"sube {0 if not k else 0} 14"
        self.capa(n0, b, f'<div class="ma-tarjeta" data-entra="{entra}" data-sale="6" style="left:{c["x"]}px;top:{top}px;width:{c["w"]}px;height:{alto}px">{"".join(piezas)}</div>', "tarjeta", 24)
        if foto:
            self.foto(n0, b, foto, mo, (c["x"], top, c["w"], alto_foto), "ma-foto ma-foto-t", 25)
        self.guia(n0 + 4, b, p, caja_t, c["pin"])
        self.golpes.append((n0 / FPS, "click_1", 0.1))
        return {"meta": C.quieta(cam, a, b)}

    def escena(self, k: int, mo: dict, a: int, b: int, p: tuple) -> dict:
        """El lugar por dentro: la cámara baja hasta él. De texto, solo cómo se llama y cuándo."""
        g = mo["g"]
        e = {"f0": a, "f1": b, **g["escena"]}
        if "recuento" in g:
            r = g["recuento"]
            # Se van cuando la voz ya dijo cuántos eran, y quedan los que quedan cuando dice cuántos.
            f0 = max(a + 24, (self.oye_cifra(r["de"], a, b) or a) + 10)
            f1 = max(f0 + 30, min(b - 45, max(f0 + 54, (self.oye_cifra(r["quedan"], f0, b) or round(a + (b - a) * 0.6)) + 12)))
            e |= {"suelo": "recuento", "cuenta": {"de": r["de"], "a": r["quedan"], "f0": f0, "f1": f1}, "que": str(r["que"]).strip()}
            self.bajo[k] = self.m.cuenta["y"] + round(self.m.cuenta["tam"] * 0.96)
            e["letras"] = self.bajo[k]
            self.golpes += [(f0 / FPS, "swish_1", 0.1), (f1 / FPS, "subtone_1", 0.16)]
        else:
            x, w = self.m.titulo[:2]
            nombre, h, ancho = self.bloque(g["lugar"]["nombre"], "ma-lugar", (x, w, 104 if self.v else 96, 2), "titulo", y=self.m.y_titulo, entra="sube 6 14" if a else "", minima=0.6)
            self.capa(a, b, nombre, "titular", 30)
            alto = h
            cuando = " · ".join(filter(None, [mo.get("cuando"), self.fijos["disputa"] if g["lugar"]["disputa"] else ""]))
            if cuando:
                html, h2, _ = self.bloque(cuando, "ma-cuando", (x, w, 48 if self.v else 44, 1), "texto", y=self.m.y_titulo + h + 10, entra="sube 12 14" if a else "", minima=0.8)
                self.capa(a, b, html, "texto", 30)
                alto += h2 + 10
            self.fijas.append((a, b, (x - 20, self.m.y_titulo - 12, ancho + 40, alto + 24)))
            self.bajo[k] = self.m.y_titulo + alto
            e["letras"] = self.bajo[k]
            self.golpes.append((a / FPS, "impact_1", 0.08))
        self.pinta["escenas"].append(e)
        self.sur = min(self.sur, plano.latitud(p[1]))
        # El mapa sigue debajo, ya encima del lugar: al salir de la escena se sube desde ahí.
        return {"meta": lambda f: (p[0], p[1], TOPE[self.v] * 1.5, 0.0)}

    def guia(self, f0: int, f1: int, p: tuple, c: tuple, pin: tuple) -> None:
        """La línea del lugar a su tarjeta."""
        self.pinta["guias"].append({"f0": f0, "f1": f1, "x": round(p[0], 4), "y": round(p[1], 4), "a": [round(min(max(pin[0], c[0] + 60), c[0] + c[2] - 60)), c[1]] if self.v else [c[0], round(min(max(pin[1], c[1] + 50), c[1] + c[3] - 50))]})

    def foto(self, f0: int, f1: int, src: str, mo: dict, c: tuple, cls: str, z: int) -> None:
        hueco = mo.get("_hueco")
        html = (f'<div class="{cls}" data-entra="sube 0 14" data-sale="6" style="left:{round(c[0])}px;top:{round(c[1])}px;width:{round(c[2])}px;height:{round(c[3])}px">'
                f'<img{d.marca_de(hueco)} src="{esc(src)}" data-acerca="1 1.07"></div>')
        self.doc["clips"].append(d.material(f"c{len(self.doc['clips']) + 1}", f0, f1, html=html, z=z, cls="ma-capa", hueco=hueco))

    def lamina(self, k: int, mo: dict, a: int, b: int, foto: str | None) -> dict:
        """Una foto o un documento, a lo grande, con una línea hasta su lugar."""
        c = self.m.lamina()
        p = self.en(mo["g"]["lugar"]["id"])
        cam = self.clavada(p, c["pin"], TOPE[self.v] * 0.34)
        n0 = a + (min(20, (b - a) // 4) if k else 0)
        aire = c["aire"]
        html, h, _ = self.bloque(mo["pie"], "ma-t-pie", c["pie"], "texto", y=aire * 2 + c["foto"][1] - 6, x=aire, minima=0.95)
        alto = round(aire * 2 + c["foto"][1] + h + aire * 0.7)
        top = round(c["piso"] - alto if self.v else c["medio"] - alto / 2)
        caja_t = (c["x"], top, c["w"], alto)
        self.fijas.append((n0, b, caja_t))
        self.capa(n0, b, f'<div class="ma-tarjeta ma-lamina" data-entra="sube 0 14" data-sale="6" style="left:{c["x"]}px;top:{top}px;width:{c["w"]}px;height:{alto}px">{html}</div>', "tarjeta", 24)
        if foto:
            self.foto(n0, b, foto, mo, (c["x"] + aire, top + aire, c["foto"][0], c["foto"][1]), "ma-foto", 25)
        if self.llegada[0] == k - 1 and self.llegada[2] == mo["g"]["lugar"]["id"]:
            # Quien acaba de llegar ahí no se va mientras se enseña la foto.
            # Si de ahí sigue, un viaje se apaga mientras el otro se enciende: sin eso la nave parpadea.
            luego = self.mos[k + 1]["g"] if k + 1 < len(self.mos) and self.mos[k + 1]["tipo"] == "ruta" else {}
            self.pinta["rutas"][-1]["posa"] = a
            self.pinta["rutas"][-1]["f1"] = b + (9 if luego.get("ruta") is self.mos[k - 1]["g"]["ruta"] else 0)
            self.viajeros += [(a, b, *v[2:]) for v in self.viajeros if v[1] == a]
        self.pin(n0, b, mo["g"]["lugar"]["id"], fuerte=True)
        self.guia(n0 + 4, b, p, caja_t, c["pin"])
        self.golpes.append((n0 / FPS, "click_1", 0.09))
        return {"meta": C.quieta(cam, a, b)}

    def comparacion(self, k: int, mo: dict, a: int, b: int, caja: tuple) -> dict:
        e, s = mo["g"]["este"], mo["g"]["sobre"]
        ne, ns = self.formas.pon(e["forma"]), self.formas.pon(s["forma"])
        # Los trozos lejanos de cada uno se quedan en casa: Brasil se compara sin sus islas.
        tam = [plano.area(p[0]) for p in e["forma"]]
        suyos = [p[0] for p, t in zip(e["forma"], tam) if t >= max(tam) * 0.03]
        ts = [plano.area(p[0]) for p in s["forma"]]
        alla = plano.centro([p[0] for p, t in zip(s["forma"], ts) if t >= max(ts) * 0.03])
        casa = plano.centro(suyos)
        x0 = plano.punto(*casa, cerca=self.formas.cerca_de(ne))
        x1 = plano.punto(*alla, cerca=x0[0])
        viaje = a + min(90, round((b - a) * 0.28)) if k else 20
        llega = min(b - 30, viaje + max(24, min(100, round((b - a) * 0.3))))
        pasos = []
        for i in range(13):
            q = i / 12
            c = (x0[0] + (x1[0] - x0[0]) * q, plano.latitud(x0[1] + (x1[1] - x0[1]) * q))
            pasos.append([[plano.punto(*p, cerca=c[0]) for p in plano.movida(r, casa, c)] for r in suyos])
        self.pinta["comparaciones"].append({"f0": a, "f1": b, "sobre": ns, "a": viaje, "b": llega, "pasos": [[[round(v, 3) for p in r for v in p] for r in paso] for paso in pasos]})
        self.golpes += [(viaje / FPS, "swish_1", 0.08), (llega / FPS, "subtone_1", 0.14)]
        tope = self.sin_detalle([e, s])
        antes = self.encuadra([q for r in pasos[0] for q in r], caja, tope)
        despues = self.encuadra([*(q for r in pasos[-1] for q in r), *((x + 360 * round((x1[0] - self.formas.cerca_de(ns)) / 360), y) for x, y in self.formas.puntos(ns))], caja, tope)
        despues = C.cerca(despues, antes[0])
        _, en = plano.vuelo(antes, despues, self.ancho)

        def meta(f: float):
            if f <= viaje:
                return C.quieta(antes, a, viaje)(f)
            if f >= llega:
                return C.quieta(despues, llega, b)(f)
            return en(C.calma((f - viaje) / (llega - viaje)))
        gira = 360 * round((x1[0] - self.formas.cerca_de(ns)) / 360)
        self.rotulo(a + 6 if k else 0, viaje, e["nombre"], x0, "territorio", pesa=3, puesto=not k)
        self.rotulo(llega, b, e["nombre"], x1, "territorio", pesa=3, acento=True)
        grande = max(self.formas.lista[ns], key=lambda p: (plano.recuadro(p[0])[2] - plano.recuadro(p[0])[0]) * (plano.recuadro(p[0])[3] - plano.recuadro(p[0])[1]))[0]
        abajo = min(grande, key=lambda p: p[1])
        self.rotulo(llega, b, s["nombre"], (abajo[0] + gira, abajo[1]), "lugar", pesa=1, radio=4)
        return {"meta": meta}

    # ---- Lo que acompaña.

    def con(self, k: int, mo: dict, a: int, b: int) -> None:
        """Lo que sigue a la vista de antes: apagado, para que se note lo nuevo."""
        for x in mo["g"]["con"]:
            if "forma" in x:
                f = x["forma"]
                n = self.formas.antigua(f["forma"], f["clio"])
                self.tinta(f["id"])
                previo = self.previo(f["id"], a)
                if previo is not None and previo["formas"][-1] != n:
                    previo = None
                nada = {"semillas": [], "r": 0}
                self.pinta["territorios"].append({"id": f["id"], "f0": a, "f1": b, "color": self.color[f["id"]], "formas": [n], "hasta": f["ano"], "aproximada": f["aproximada"], "clio": f["clio"], "apagado": True,
                                                  "etapas": [{"a": a, "b": a, "forma": n, "sube": nada, "baja": nada}]})
                if previo is not None:
                    previo["sigue"] = True
                    self.pinta["territorios"][-1] |= {"viene": True, "venia": bool(previo.get("apagado"))}
                self.rotulo(a + 4 if k else 0, b, f["nombre"], G.adentro([self.formas.lista[n]]), "territorio", sitios=G.adentros([self.formas.lista[n]]), pesa=1, opcional=True, apagado=True, forma=n, color=self.color[f["id"]])
            elif "ruta" in x:
                ps = [p for i, (_, _, l) in enumerate(tramos_de(self.mapa, x["ruta"])) for p in (l if not i else l[1:])]
                u = round(plano.largos(ps)[-1], 4)
                self.pinta["rutas"].append({"f0": a, "f1": b, "ps": [round(v, 4) for p in ps for v in p], "marcas": [{"f": a, "u": u}], "medio": x["ruta"]["medio"], "color": 1, "viaja": False})
            else:
                self.pin(a, b, x["lugar"]["id"], opcional=True)

    def disputas(self, cams: list, llega: list[int]) -> set[int]:
        """Las zonas en disputa que se ven con las fronteras de hoy llevan su nombre. Devuelve los momentos donde salen."""
        fuera = set()
        for k, (a, b) in enumerate(self.tramos):
            if not self.hoy(self.mos[k]):
                continue
            cam = cams[min(b - 1, max(llega[k], a) + 8)]
            ven = []
            for z in pasado.disputas():
                ps = [plano.punto(*p, cerca=cam[0]) for pol in z["poligonos"] for p in pol[0]]
                x0, y0, x1, y1 = plano.recuadro([plano.proyecta(cam, self.ancho, self.alto, p) for p in ps])
                if x1 > 0 and x0 < self.ancho and y1 > 0 and y0 < self.alto and max(x1 - x0, y1 - y0) > 14:
                    fuera.add(k)
                    if (x1 - x0) * (y1 - y0) > 2600:
                        ven.append(((x1 - x0) * (y1 - y0), z))
            for _, z in sorted(ven, key=lambda v: -v[0])[:3]:
                self.rotulo(max(llega[k], a), b, z["en" if self.idioma == "en" else "es"], G.adentro([[[[plano.punto(*p) for p in r] for r in pol] for pol in z["poligonos"]]]), "zona", self.fijos["disputa"], opcional=True)
        return fuera

    def hoy(self, mo: dict) -> bool:
        """Si van las fronteras de hoy: por sí solas, nunca en un video que cuenta algo de otro tiempo."""
        if mo.get("fronteras"):
            return mo["fronteras"] == "hoy"
        return not any(self.de_antes(m) for m in self.mos)

    @staticmethod
    def de_antes(mo: dict) -> bool:
        g = mo["g"]
        viejo = any("desde" in c for c in g.get("cuales", [])) or "frente" in g or any(x.get("forma", {}).get("ano") for x in g["con"])
        viejo = viejo or any(g.get(x) and g[x]["ano"] for x in ("este", "sobre"))
        fechas = [p["fecha"]["ano"] for p in g["ruta"]["paradas"] if p["fecha"]] if "ruta" in g else [g["flujo"]["fecha"]] if "flujo" in g else []
        return viejo or any(not isinstance(f, int) or f < 1990 for f in fechas)

    def fuentes(self, k: int, disputa: bool, debajo: list = ()) -> str:
        """La línea de la fuente: de dónde salen las fronteras y los datos de lo que se ve. Entera, en FUENTES.md."""
        mo, g = self.mos[k], self.mos[k]["g"]
        ids: list[str] = []
        clio = any(t["clio"] for t in debajo)
        dibujada = not clio and any(t["aproximada"] for t in debajo)
        for c in g.get("cuales", []):
            for e in c["etapas"]:
                ids += e["fuente"]
                clio, dibujada = clio or e["clio"], dibujada or e["aproximada"] and not e["clio"]
        for x in [x["forma"] for x in g["con"] if "forma" in x] + [g[q] for q in ("este", "sobre") if q in g]:
            ids += x["fuente"]
            clio, dibujada = clio or x["clio"], dibujada or x["aproximada"] and not x["clio"]
        for q in ("ruta", "flujo", "frente", "lugar"):
            if q in g:
                ids += g[q]["fuente"]
        for l in g.get("lugares", []):
            ids += l["fuente"]
        for h in [mo["hecho"]] if isinstance(mo.get("hecho"), str) else mo.get("hecho") or []:
            ids += self.mapa["hechos"].get(h, {}).get("fuente", [])
        nombres = list(dict.fromkeys(self.mapa["fuentes"][i]["nombre"] for i in ids))
        if clio:
            # Ya va dicha con las fronteras.
            nombres = [n for n in nombres if not n.startswith(D.CLIOPATRIA)]
        fijo = [self.fijos["inventado"]] if self.mapa["inventado"] else []
        fijo += [self.fijos["clio"]] if clio else [self.fijos["dibujada"]] if dibujada else []
        fijo += [self.fijos["hoy"]] if self.hoy(mo) else []
        fijo += [self.fijos["rayado"]] if disputa else []
        _, ancho, tam, renglones = self.m.fuente
        # Si ni una cabe con su título, van solo los autores: la línea de la fuente nunca falta.
        autores = list(dict.fromkeys(n.split(", ")[0] for n in nombres))
        for nombres, n in [*((nombres, n) for n in range(len(nombres), 0, -1)), *((autores, n) for n in range(len(autores), -1, -1))]:
            datos = [f"{self.fijos['fuente']}: {', '.join(nombres[:n])}{' ' + self.fijos['mas'].format(n=len(nombres) - n) if n < len(nombres) else ''}"] if n else []
            texto = ". ".join(datos + fijo)
            if letras.cabe(texto, ancho, tam, self.aspecto["texto"], renglones, 1.0)[2]:
                return texto
        return ". ".join(fijo)

    def subtitulos(self, subs: list) -> None:
        x, ancho, tam, _ = self.m.subtitulo
        fuente = self.aspecto["titulo"] if self.nombre != "atlas" else "newsreader"
        util = ancho + 120
        estilo = {"palabras": 5 if self.v else 8, "archivo": letras.ARCHIVO[fuente], "tam_v": tam / util, "tam_h": tam / util}
        # En mayúsculas antes de partirlas: así se miden y así se pintan.
        dichas = [(a, b, w.upper()) for a, b, w in subs] if self.aspecto["mayus"] else subs
        for g in grupos_de_lineas(dichas, estilo, util, util * 2 if self.v else util // 2):
            ps = palabras_vistas(g)
            f0, f1 = F(ps[0][0]), F(ps[-1][1])
            if f1 <= f0:
                continue
            trozos = [(F(a) - f0, max(F(b) - f0, F(a) - f0 + 1)) for a, b, _ in ps]
            spans = " ".join(f'<span class="w" data-t="{a} {b}">{esc(w)}</span>' for (a, b), (_, _, w) in zip(trozos, ps))
            self.capa(f0, min(f1, self.fin), f'<div class="ma-karaoke" style="left:{x}px;width:{ancho}px;top:{self.m.y_subtitulo}px;font-size:{tam}px"'
                      f'{d.caja(ancho, tam, letras.EM[fuente])}>{spans}</div>', "subtitulo", 60)

    # ---- Todo junto.

    def componer(self, subs: list, fotos: dict[int, str]) -> Hecho:
        self.voz = [(F(t), w) for t, _, dicho in subs for w in palabras_de(dicho)]
        metas, notas, escenas = [], {}, []
        con_titulo = [bool(mo.get("titulo")) for mo in self.mos]
        for k, (mo, (a, b)) in enumerate(zip(self.mos, self.tramos)):
            g, tipo = mo["g"], mo["tipo"]
            tiene_reloj = "desde" in g or tipo == "frente" or tipo == "ruta" and any(p["fecha"] for p in g["ruta"]["paradas"][g["a"]:g["b"] + 1]) or tipo == "flujo" and isinstance(g["flujo"]["fecha"], int)
            caja = self.m.foco(tiene_reloj, con_titulo[k], "" if g["vista"] and tipo != "ruta" else tipo, bool(mo.get("nota")) or tipo in ("flujo", "comparacion"))
            self.baja = None if tipo == "ruta" else BAJA[self.v]
            self.extra = [plano.punto(*p) for p in g["vista"]]
            if "escena" not in g:
                self.con(k, mo, a, b)
            self.antes = metas[-1]["meta"](a) if metas else None
            if tipo in ("territorio", "ruta", "flujo", "frente", "comparacion"):
                meta = getattr(self, tipo)(k, mo, a, b, caja)
            elif tipo == "lugar":
                meta = self.lugar(k, mo, a, b, caja, fotos.get(k))
            elif tipo == "recuento":
                # Se cuenta donde acabó el viaje, y de ahí se sale después.
                llego = self.llegada[1] if self.llegada[0] == k - 1 else None
                meta = self.escena(k, mo, a, b, llego or (metas[-1]["meta"](a)[:2] if metas else (0, 20)))
            elif tipo == "foto":
                meta = self.lamina(k, mo, a, b, fotos.get(k))
            elif tipo == "lugares":
                ps = [self.en(l["id"]) for l in g["lugares"]]
                # Cada uno por el lado del mundo en que quedan más juntos.
                xs = sorted(p[0] for p in ps)
                hueco, corte = max(((y - x, y) for x, y in zip(xs, xs[1:])), default=(0, 0))
                if hueco > 360 - (xs[-1] - xs[0]):
                    ps = [(x + 360 if x < corte else x, y) for x, y in ps]
                n0 = a + (min(24, (b - a) // 5) if k else 0)
                # A lo largo de la mitad del momento, para que siempre haya uno que llega; el que la voz nombra, no más tarde.
                paso = min(24, max(1, (b - a) // (2 * len(ps))))
                for i, (l, p) in enumerate(zip(g["lugares"], ps)):
                    f0, dicho = n0 + i * paso, self.oye_lugar(l["id"], n0, b)
                    f0 = min(f0, max(n0, dicho - 4)) if dicho else f0
                    self.pin(f0, b, l["id"], xy=p, puesto=not k, dicho=dicho if dicho and dicho > f0 + 20 else None,
                             importa=3 - 2 * i / len(ps) + (3 if dicho else 0))  # el que la voz nombra, y luego los primeros de la lista
                    if i % 3 == 0:
                        self.golpes.append((f0 / FPS, "tick_1", 0.07))
                meta = {"meta": C.quieta(self.encuadra([*ps, *self.extra], caja), a, b)}
            else:
                meta = None
            if g["vista"] and tipo not in ("ruta", "comparacion"):
                meta = {"meta": C.quieta(self.encuadra(self.extra, caja), a, b)}
            if meta is None:
                # Una idea o un capítulo no paran el viaje: la cámara se aleja de donde está, o se adelanta a lo que viene.
                antes = metas[-1]["meta"](self.tramos[k - 1][1]) if metas else (0, 20, SUELO[self.v] * 1.4, 0)
                lejos = (antes[0], antes[1], max(SUELO[self.v] * 1.2, antes[2] * 0.62), antes[3])
                meta = {"meta": C.quieta(lejos, a, b)}
                self.pinta["velos"].append({"f0": a, "f1": b})
                # Lo que había se queda debajo, apagado: el mapa no se vacía para volver a llenarse.
                puestos = {t["id"] for t in self.pinta["territorios"] if t["f0"] == a}
                for t in [t for t in self.pinta["territorios"] if t["f1"] == a and t["id"] not in puestos]:
                    t["sigue"] = True
                    self.pinta["territorios"].append({**{q: t[q] for q in ("id", "color", "hasta", "aproximada", "clio")}, "f0": a, "f1": b, "formas": t["formas"][-1:], "apagado": True, "viene": True,
                                                      "venia": bool(t.get("apagado")), "etapas": [{"a": a, "b": a, "forma": t["formas"][-1], "sube": {"semillas": [], "r": 0}, "baja": {"semillas": [], "r": 0}}]})
            metas.append({"f0": a, "f1": b, **meta})
            if self.hoy(mo):
                self.pinta["hoy"].append({"f0": a, "f1": b})
            nota = mo.get("nota")
            if tipo == "flujo":
                fl = g["flujo"]
                cuando = D.ano_dicho(fl["fecha"], self.idioma) if isinstance(fl["fecha"], int) else str(fl["fecha"])
                nota = nota or f"{fl['nombre']}, {fl['unidad']} ({cuando}). {self.fijos['escala']}."
            elif tipo == "comparacion" and not nota:
                nota = self.fijos["real"].format(este=g["este"]["nombre"], sobre=g["sobre"]["nombre"])
            if nota:
                notas[k] = nota
            escenas.append({"nombre": f"{k + 1}. {(mo.get('titulo') or mo.get(tipo) if isinstance(mo.get(tipo), str) else mo.get('titulo') or mo['palabra'])[:48]}", "f0": a, "f1": b})
        for k in range(len(self.mos) - 2, -1, -1):
            if any(v["f0"] == metas[k]["f0"] for v in self.pinta["velos"]):
                # Con el mapa apagado se va hacia lo que viene: al encenderse ya se está encima.
                sigue = metas[k + 1]["meta"](metas[k + 1]["f0"])
                s = max(SUELO[self.v] * 1.2, min(sigue[2] * 0.62, TOPE[self.v] * 0.4))
                metas[k]["meta"] = C.quieta((*sigue[:2], s, sigue[3]), metas[k]["f0"], metas[k]["f1"])
        cams, llega = C.recorre(metas, self.fin, self.ancho)
        # Mundo, región, costa, detalle: tres momentos a la misma distancia se ven como uno solo que no acaba.
        lejos = [(k, cams[(max(llega[k], a) + b) // 2][2]) for k, (mo, (a, b)) in enumerate(zip(self.mos, self.tramos)) if mo["tipo"] not in ("texto", "capitulo", "foto") and "escena" not in mo["g"]]
        for (i, x), (j, y), (k, z) in zip(lejos, lejos[1:], lejos[2:]):
            if k == i + 2 and max(x, y, z) < min(x, y, z) * 1.15:
                self.fallos.append(f"aviso: los momentos {i + 1}, {j + 1} y {k + 1} se ven desde la misma distancia: acerca uno con `vista`, o baja a un lugar con `escena`")
        vuelos = 0
        for k, (mo, (a, b)) in enumerate(zip(self.mos, self.tramos)):
            # Suena el vuelo, y solo si lo hay: más cuanto más largo, y no siempre igual.
            if k and mo["tipo"] not in ("texto", "capitulo") and llega[k] - a >= 24:
                self.golpes.append((a / FPS, ("deslize_1", "swish_1", "deslize_2")[vuelos % 3], round(0.03 + 0.0006 * (llega[k] - a), 3)))
                vuelos += 1
        if self.voz:
            # El final se cierra: un golpe suave al acabar la voz, no un corte.
            self.golpes.append((min(self.voz[-1][0] + 12, self.fin - 36) / FPS, "cierre_1", 0.1))

        # Lo fijo de la pantalla: el título (dura hasta el siguiente), la nota, la fuente y las ideas a lo grande.
        en_disputa = self.disputas(cams, llega)
        for k, (mo, (a, b)) in enumerate(zip(self.mos, self.tramos)):
            entra = lambda e: e if a else ""
            grande = mo["tipo"] in ("texto", "capitulo")
            if mo.get("titulo") and not grande:
                html, h, w = self.bloque(mo["titulo"], "ma-titulo", self.m.titulo, "titulo", y=self.m.y_titulo, entra=entra("sube 0 14"))
                self.capa(a, b, html, "titular", 30)
                self.fijas.append((a, b, (self.m.titulo[0] - 20, self.m.y_titulo - 12, w + 40, h + 24)))
            if k in notas:
                html, h, w = self.bloque(notas[k], "ma-nota", self.m.nota, "texto", piso=self.m.piso_nota, entra=entra("sube 8 14"), minima=0.9)
                self.capa(a, b, html, "texto", 30)
                self.fijas.append((a, b, (self.m.nota[0] - 12, self.m.piso_nota - h - 10, w + 24, h + 14)))
            if grande:
                tam_max = self.m.texto
                texto = mo[mo["tipo"]]
                _, h, _ = self.bloque(texto, "", tam_max, "titulo", y=0, minima=0.6)
                y = 480 if self.v else max(200, 470 - h / 2)
                html, h, _ = self.bloque(texto, f"ma-idea{' ma-cap' if mo['tipo'] == 'capitulo' else ''}", tam_max, "titulo", y=y, entra="sube 0 16", minima=0.6)
                if mo.get("sub"):
                    html += self.bloque(mo["sub"], "ma-idea-sub", (self.m.texto[0], self.m.texto[1], 44, 2), "texto", y=y + h + 26, entra="sube 8 16", minima=0.85)[0]
                self.capa(a, b, html, "tarjeta", 30)
                self.fijas.append((a, b, (0, 0, self.ancho, self.alto)))
                self.golpes.append((a / FPS, "subboom_1" if mo["tipo"] == "capitulo" else "impact_1", 0.07))
            debajo = grande and [t for t in self.pinta["territorios"] if t["f0"] == a]
            # Una idea a lo grande lleva la suya si se apoya en un `hecho` o si debajo siguen las fronteras de antes.
            texto = self.fuentes(k, k in en_disputa, debajo or []) if not grande or debajo or mo.get("hecho") else ""
            if texto:
                # Dentro de un lugar, en vertical, la gente llega hasta los subtítulos: la fuente va arriba, bajo el nombre.
                piso = self.bajo[k] + 22 + self.m.fuente[2] * 2.4 if self.v and k in self.bajo else self.m.piso_fuente
                if self.v and k in self.bajo:
                    # Hasta aquí se oscurece el cielo de la escena (escena.ts, `filtro`).
                    next(e for e in self.pinta["escenas"] if e["f0"] == a)["letras"] = round(piso)
                html = self.bloque(texto, "ma-fuente", self.m.fuente, "texto", piso=piso, entra=entra("aparece 0 8"), minima=1.0)[0]
                self.capa(a, b, html.replace('class="ma-fuente"', 'class="ma-fuente" data-arriba=""', 1) if self.v and k in self.bajo else html, "texto", 30)
        for r in self.pinta["relojes"]:
            q = self.m.reloj
            w = max(q["pista"][2], r.pop("ancho", 0))
            self.fijas.append((r["f0"], r["f1"], (q["x"] - w if q["derecha"] else q["x"], q["y"] - q["tam"], w, q["pista"][1] - q["y"] + q["tam"] + 26)))
        # Un nombre entra cuando la cámara ya llegó: en pleno vuelo no se lee y se cruza con los demás.
        for r in self.rotulos:
            k = max(i for i, (a, _) in enumerate(self.tramos) if a <= r["f0"])
            if llega[k] - 6 > r["f0"] and llega[k] + 6 < r["f1"]:
                r["f0"] = llega[k] - 6
        self.escribe_rotulos(cams)
        self.subtitulos(subs)
        # Lo último no se va: el video acaba con el mapa entero a la vista.
        for lista in self.pinta.values():
            for x in lista:
                if x.get("f1") == self.fin:
                    x["f1"] = self.fin + 60
        self.pinta["camara"] = C.hornea(cams)
        for t in self.pinta["territorios"]:
            t.pop("formas"), t.pop("hasta")
        geometria = G.geometria(self.formas, cams, self.ancho, self.alto, bool(self.pinta["hoy"]), self.sur, TOPE[self.v] * 2)
        titulo = titulo_portada(self.l["doc"]["portada_titulo"])
        edicion = {"titulo": titulo, "fps": FPS, "ancho": self.ancho, "alto": self.alto, "duracion": self.fin,
                   "css": (SKILL / "assets" / "tokens.css").read_text(encoding="utf-8"), "clips": self.doc["clips"], "videos": [], "escenas": escenas, "audio": None,
                   "aspecto": self.nombre, "idioma": self.idioma, "mapa": {**self.pinta, "reloj": self.m.reloj, "cuenta": self.m.cuenta, "era": self.fijos["era"]}, "portada": self.portada(titulo, cams)}
        return Hecho(edicion, geometria, sorted(self.golpes), self.fallos)

    def portada(self, titulo: str, cams: list) -> dict:
        """La portada: el mapa del momento que mejor cuenta el video (un territorio, una ruta…), encuadrado bajo el título."""
        orden = ("ruta", "territorio", "frente", "flujo", "comparacion", "lugares", "lugar")
        k = min(range(len(self.mos)), key=lambda i: (orden.index(self.mos[i]["tipo"]) if self.mos[i]["tipo"] in orden else 99, i > 0, -(self.tramos[i][1] - self.tramos[i][0])))
        a, b = self.tramos[k]
        f = max(a, b - 8)
        cam = cams[f]
        dicho = titulo.upper() if self.aspecto["mayus"] else titulo
        fuera = {"f": f}
        # En vertical se ve entera y, en la cuadrícula del perfil, recortada: el título va en la zona que queda en las dos.
        for clave, (ancho, alto, tope, renglones) in {"v": (760, 470, 210, 3), "h": (620, 560, 170, 4)}.items():
            t, r = llena(dicho, ancho, alto, tope, self.aspecto["titulo"], renglones)
            fuera[clave] = {"tam": t, "renglones": r}
        fuera["cam"] = [round(cam[0], 4), round(cam[1], 4), round(cam[2] / self.ancho, 6), round(cam[3], 4)]
        return fuera


def componer(leido: dict, escenas: list[dict], subs: list, total: float, fotos: dict[int, str] | None = None) -> Hecho:
    return _Director(leido, escenas, total).componer(subs, fotos or {})
