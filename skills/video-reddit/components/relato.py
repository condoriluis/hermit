"""relato.py — el director de una Historia narrada con su mundo: los mismos personajes y lugares, del principio al final.

De `escenas.json` (con `mundo`) y los tiempos de la voz salen, en dos pasos:

1. `Plan`: qué pasa y cuándo, sin dibujar nada. Las escenas seguidas en el mismo sitio y a la misma luz son un solo
   `Tramo`: un escenario por el que la cámara viaja y la gente entra, anda, se sienta y sale. Con el plan, `revisa_relato.py`
   mide el ritmo y `sonidos.py` sabe qué suena.
2. `Relato(...).armar()`: ese plan en `src/edicion.json` (`Comp`): cada tramo con sus planos de profundidad, lo que va encima
   (un objeto, un teléfono, una cifra, la frase del giro, los títulos) y los subtítulos.

Los videos de antes, sin `mundo`, los sigue armando `escenas.py`, que no cambia.
"""
import json
import math
import os
import re
import sys
import zlib
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI))  # los dos al final: hacer.py importa este
sys.path.append(str(AQUI.parent.parent / "video-base" / "scripts"))
import cosas  # noqa: E402
import escenas as antes  # noqa: E402
import gente  # noqa: E402
import paleta  # noqa: E402
import sitios  # noqa: E402
from comp import Comp, esc, fr  # noqa: E402
from declaracion import EM, caja, con_huecos  # noqa: E402
from director import tarjeta_reddit  # noqa: E402
from bancos import es_local  # noqa: E402
from disco import guardar_json  # noqa: E402
from subtitulos import ESTILOS, palabras_vistas  # noqa: E402
from trazos import elip, forma, grupo, n, rect, svg  # noqa: E402
from tramos import es_clip  # noqa: E402

TRATOS = {"lugar": "Lugar", "persona": "Persona", "mensaje": "Mensaje", "objeto": "Objeto", "cifra": "Cifra", "giro": "Giro",
          "capitulo": "Capítulo", "recuerdo": "Recuerdo", "paso": "Paso del tiempo", "llamada": "Llamada"}
DE_LEER = ("mensaje", "cifra", "giro", "capitulo")  # lo que se lee: dos seguidas son dos pantallas de texto
CON_MATERIAL = ("lugar", "persona", "objeto")
PLANOS = {"general": (0.88, 1.2), "medio": (1.25, 1.8), "cerca": (1.8, 2.4), "detalle": (2.6, 3.0), "rostro": (4.0, 4.9)}  # el zoom en horizontal y en vertical
JUNTO = 150  # a cuánto queda quien está `junto` a otro: se tocan
ABRAZO = 96  # y en un abrazo: la cabeza de cada uno pasa el hombro del otro
TREN = ("llega", "sale")
# A qué tamaño se ve cada objeto cuando está en la mesa de un lugar.
EN_MESA = {"carta": .2, "llave": .14, "anillo": .1, "maleta": .36, "telefono": .15, "caja": .32, "foto": .2, "reloj": .2, "taza": .15, "plato": .26, "cuaderno": .24, "dinero": .2,
           "flor": .34, "radio": .32, "casete": .15, "boleto": .16, "camara": .22, "telefono_fijo": .27, "vela": .24, "zapatos": .24}
COLA = 2.8  # lo que sigue el video tras la última palabra: el final se mira, no se corta
GANCHO = 2.9  # lo que dura el título sobre la primera imagen
QUIETO = 5.2  # sin nada nuevo en tantos segundos, la cámara busca otra cosa al empezar una frase
ANDA = 440.0  # px por segundo a paso normal
FUNDE, PASA, CORTINA = 0.5, 2.2, 0.6  # lo que tarda en entrar un recuerdo, otra hora del día y un capítulo

# La letra de los títulos es la del tono; la de los subtítulos y los teléfonos, una sola, que se lee en cualquier pantalla.
VOZ = {"noche": ("Reddit HN Inter", "Inter-SemiBold.ttf", "Inter SemiBold"), "hogar": ("Reddit HN Varela", "VarelaRound-Regular.ttf", "Varela Round mixta"),
       "frio": ("Reddit HN Inter", "Inter-SemiBold.ttf", "Inter SemiBold"), "papel": ("Reddit HN Courier", "CourierPrime-Bold.ttf", "Courier Prime"),
       "calle": ("Reddit HN Inter", "Inter-SemiBold.ttf", "Inter SemiBold")}
GRUESA = {"Inter-SemiBold.ttf": "Inter-Bold.ttf"}  # la de los subtítulos, un peso más; a las que no lo tienen, se lo da el navegador
DICE_FICCION = "Historia de ficción"


def fuentes_de(tono: str) -> dict[str, str]:
    """Las letras del tono: familia → archivo. Dos, o una sola que hace los dos trabajos."""
    v = antes.VESTIDO[tono]["letra"]
    # El número de vía se dibuja con la de los subtítulos.
    return {v[0]: v[1], VOZ[tono][0]: VOZ[tono][1], **({f"{VOZ[tono][0]} gruesa": GRUESA[VOZ[tono][1]]} if VOZ[tono][1] in GRUESA else {})}


# ------------------------------------------------------------------ medidas

class Medidas(antes.Medidas):
    """Lo que ocupa cada texto en un formato. Los títulos y las frases van a un lado de lo que se ve, nunca encima."""

    def __init__(self, ancho: int, alto: int, tono: str):
        super().__init__(ancho, alto, tono)
        u, v = self.u, self.v
        self.voz = VOZ[tono][2]
        # Dónde pone la cámara lo que mira: sola, o con un texto al lado.
        self.foco = (540 * u, 830 * u) if v else (960 * u, 452 * u)
        self.foco_texto = (540 * u, 1010 * u) if v else (1330 * u, 470 * u)
        self.foco_reloj = (540 * u, 800 * u) if v else (960 * u, 420 * u)
        self.foco_chat = (540 * u, 800 * u) if v else (560 * u, 470 * u)
        self.texto = (100 * u, 236 * u, 800 * u, 430 * u) if v else (110 * u, 150 * u, 800 * u, 620 * u)  # x, y, ancho y alto
        self.gancho = (self.texto[2], (124 if v else 118) * u, 3)
        self.frase = (self.texto[2], (124 if v else 128) * u, 3 if v else 4)
        self.titulo = (self.texto[2] if v else 1100 * u, (108 if v else 112) * u, 2)
        self.nota = (690 * u if v else 860 * u, (104 if v else 100) * u, 4)
        # El teléfono: su ancho, la caja de cada globo y lo que caben de alto.
        self.tel = (720 * u, 236 * u, 1340 * u) if v else (640 * u, 44 * u, 880 * u)  # ancho, arriba y abajo
        self.globo = (self.tel[0] - 76 * u) * 0.86 - 52 * u, (47 if v else 37) * u, 4

    def alto_chat(self, mensajes: list[dict]) -> float:
        an, tam, _ = self.globo
        alto = (190 if self.v else 158) * self.u
        for m in mensajes:
            alto += min(antes.renglones_de(m["texto"], tam, an, EM[self.voz]), 9) * tam * 1.26 + 58 * self.u
        return alto


# ------------------------------------------------------------------ el plan

class Tramo:
    """Un escenario mientras dura: el lugar, la luz, quién está y por dónde va la cámara."""

    def __init__(self, k: int, e: dict, en: str, luz: str, tipo: str):
        self.k, self.en, self.luz, self.tipo = k, en, luz, tipo  # tipo: sitio, recuerdo, llamada o material
        self.t0, self.t1, self.entra = e["t0"], e["t1"], "corte"
        self.escenas: list[int] = []
        self.gente: dict[str, dict] = {}  # nombre → {"actos": […], "cosas": […]}
        self.tomas: list[dict] = []
        self.sucesos: list[tuple] = []  # (segundo, qué, dato)
        self.sobre: list[tuple] = []  # (segundo, [cosas que hay en la mesa])
        self.lluvia = False
        self.vuelta, self.visita = False, 0  # se mira del otro lado, y con qué luz
        self.hasta = e["t1"]  # con lo que sigue debajo de la entrada del siguiente


def hora_de(texto) -> tuple[int, int] | None:
    """«22:14» → (22, 14), o nada si no es una hora."""
    h = re.fullmatch(r"\s*(\d{1,2}):(\d{2})\s*", str(texto))
    return (int(h[1]), int(h[2])) if h and int(h[1]) < 24 and int(h[2]) < 60 else None


def color_de(datos: dict) -> int:
    """Lo que varía de una historia a otra en sus dibujos: sale de su título."""
    return zlib.crc32(str(datos.get("portada_titulo")).encode("utf-8")) % 997


def quienes(e: dict) -> list[dict] | None:
    q = e.get("quien")
    return None if q is None else [{"es": x} if isinstance(x, str) else x for x in q]


def vista_de(datos: dict, en: str) -> str:
    return (datos["mundo"].get("vistas") or {}).get(en, "")


def mirada(q: dict, mira: int) -> int:
    return {"izquierda": -1, "derecha": 1}.get(q.get("mira"), mira)


def sitio_de(en: str, q: dict, hay: list[dict]) -> tuple[float, float, int, str]:
    """Dónde está alguien: en un puesto del lugar o, con `junto`, al lado de otro y mirándolo."""
    _, puestos, _ = sitios.puntos(en)
    otro = next((o for o in hay if o["es"] == q.get("junto")), None)
    if otro is None:
        return puestos[q["donde"]]
    x, y, mira, _ = puestos[otro["donde"]]
    mira = mirada(otro, mira)
    return x + (ABRAZO if q.get("hace") == "abraza" else JUNTO) * mira, y, -mira, "pie"


def puesto_libre(en: str, ocupados: set) -> str:
    """El primer sitio de pie que nadie usa: donde se pone quien no dice `donde`."""
    _, puestos, _ = sitios.puntos(en)
    orden = [p for p in ("centro", "lado", *puestos) if p in puestos]
    return next((p for p in orden if p not in ocupados and puestos[p][3] == "pie"), next(p for p in orden if p not in ocupados))


class Plan:
    """Todo lo que pasa, con sus segundos. `frases`: en cuáles empieza a decirse una frase nueva."""

    def __init__(self, datos: dict, escenas: list[dict], frases: list[float], total: float, ancho: int, alto: int):
        self.datos, self.escenas, self.total = datos, escenas, total
        self.frases = sorted(frases)
        self.dur = total + COLA
        self.v = alto > ancho
        self.w, self.h = ancho, alto
        self.u = min(ancho, alto) / 1080
        self.m = Medidas(ancho, alto, datos["tono"])
        self.semilla = color_de(datos)
        self.relojes: dict[int, tuple] = {}  # escena → el reloj de pared que da la hora
        self.vistas: list[tuple] = []  # (lugar, tramo, x, y, zoom) de cada toma: al volver a un sitio no se repite el encuadre
        self.tramos: list[Tramo] = []
        self.de: dict[int, Tramo] = {}  # escena → su tramo
        self._partir()
        self._visitas()
        for i, t in enumerate(self.tramos):
            t.hasta = min(self.dur, t.t1 + (self._tarda(self.tramos[i + 1]) if i + 1 < len(self.tramos) else COLA))
            if t.tipo in ("sitio", "recuerdo"):
                self._camara(t, self.tramos[i - 1] if i else None)
                self._gente(t)

    # ---- los tramos
    @staticmethod
    def _tarda(t: Tramo) -> float:
        return {"corte": 0.0, "funde": FUNDE, "pasa": PASA, "cortina": CORTINA}[t.entra]

    def _partir(self) -> None:
        en, luz, actual = "", "dia", None
        for k, e in enumerate(self.escenas):
            trato, antes_ = e["trato"], (en, luz)
            en, luz = e.get("en") or en, (e.get("a") if trato == "paso" else e.get("luz")) or luz
            tipo = ("material" if e.get("material") and trato in CON_MATERIAL else trato if trato in ("recuerdo", "llamada") else "sitio")
            sigue = (actual is not None and tipo == actual.tipo and tipo in ("sitio", "recuerdo") and antes_ == (en, luz) and trato not in ("paso", "capitulo"))
            # Un objeto con su foto va encima del sitio donde se está: no lo interrumpe.
            if e.get("material") and trato == "objeto" and actual is not None and actual.tipo in ("sitio", "recuerdo") and antes_ == (en, luz):
                sigue = True
            if not sigue:
                nuevo = Tramo(k, e, en, luz, tipo)
                if actual is not None:
                    nuevo.entra = ("pasa" if trato == "paso" else "cortina" if trato == "capitulo" else "funde" if "recuerdo" in (tipo, actual.tipo) else "corte")
                    if tipo == "material":
                        nuevo.entra = "corte"
                actual = nuevo
                self.tramos.append(actual)
            actual.escenas.append(k)
            actual.t1 = e["t1"]
            if e.get("tiempo") is not None:
                actual.lluvia = e["tiempo"] == "lluvia"
            elif len(self.tramos) > 1 and self.tramos[-2].lluvia and antes_[0] == en:
                actual.lluvia = True
            self.de[k] = actual

    def _visitas(self) -> None:
        """A un lugar al que se vuelve mucho se le mira una vez de un lado y otra del otro, y cada vez con otra luz."""
        van: dict[str, int] = {}
        veces = {t.en: sum(o.en == t.en and o.tipo == "sitio" for o in self.tramos) for t in self.tramos}
        for i, t in enumerate(self.tramos):
            if t.tipo != "sitio" or veces[t.en] < 4:
                continue
            if t.entra == "pasa":  # la misma visita, a otra hora
                t.vuelta, t.visita = self.tramos[i - 1].vuelta, self.tramos[i - 1].visita
                continue
            k = van[t.en] = van.get(t.en, -1) + 1
            t.vuelta, t.visita = k % 2 == 1, k % 4

    # ---- la cámara
    def zoom(self, plano: str) -> float:
        return PLANOS[plano][1 if self.v else 0] * self.u

    def cabe(self, x: float, y: float, z: float, foco: tuple) -> tuple[float, float]:
        """El punto que mira, corrido lo justo para que el cuadro no se salga del escenario."""
        fx, fy = foco
        x0, x1 = -150 + fx / z, sitios.W + 150 - (self.w - fx) / z
        y0, y1 = -220 + fy / z, sitios.H + 330 - (self.h - fy) / z
        return (min(max(x, x0), x1) if x0 <= x1 else sitios.CX), (min(max(y, y0), y1) if y0 <= y1 else (y0 + y1) / 2)

    def encuadre(self, t: Tramo, c: dict) -> tuple[float, float, float]:
        """El cuadro de una toma: lo que mira, con su gente entera. A quien quedaría partido por el borde se le mete o se le saca,
        corriendo la cámara o abriéndola lo justo."""
        if c["plano"] == "reloj":
            z = (2.9 if self.v else 2.5) * self.u
            return (*self.cabe(*c["p"], z, c["foco"]), z)
        z0, (fx, _) = self.zoom(c["plano"]), c["foco"]
        if self.v and c["foco"] == self.m.foco_texto and c["hay"]:
            # Con el título arriba, lo que tiene entre manos quedaría debajo de los subtítulos.
            z0 = {"general": 1.0, "medio": 1.14, "cerca": 1.56, "rostro": 3.6}.get(c["plano"], z0 / self.u) * self.u
        menor = max(self.w / (sitios.W + 300), self.h / (sitios.H + 550))
        gente_ = {q["es"]: (sitio_de(t.en, q, c["hay"])[0], (70 if c["plano"] == "rostro" else 120) * gente.TALLAS[self.datos["mundo"]["personajes"][q["es"]].get("talla") or "adulto"]) for q in c["hay"] if q["es"] != c.get("desde")}
        suyos = [c["ve"]] if c.get("ve") in gente_ else list(gente_)[:2] if c.get("ve") == "todos" else []
        if self.v and len(suyos) == 2:
            (ax, am), (bx, bm) = gente_[suyos[0]], gente_[suyos[1]]
            if (abs(ax - bx) + am + bm) * 1.04 * self.u > self.w:
                # En vertical dos que están lejos no caben: en vez de cortar a los dos, se ve bien a uno.
                suyos = suyos[:1]
                c["ve"] = suyos[0]
                c["p"] = self._punto(t, self.escenas[c["k"]], suyos[0], c["hay"], c["plano"])
        # La mesa de quien está sentado a ella, con lo que hay encima, no se corta por la mitad.
        mesa = None
        if (x_mesa := sitios.mesa_de(t.en)) and c["plano"] in ("general", "medio", "cerca"):
            sobre = self.escenas[c["k"]].get("sobre") or next((s for k in reversed(t.escenas) if k < c["k"] and (s := self.escenas[k].get("sobre")) is not None), [])
            if sobre or any(q.get("donde") in ("mesa", "mesa2") and q["es"] in suyos for q in c["hay"]):
                ancho = 125 * max(0, len(sobre) - 1) + 120
                mesa = (x_mesa - ancho, x_mesa + ancho)
        antes_ = [(x, y, z) for en, i, x, y, z in self.vistas if en == t.en and i != self.tramos.index(t)] if c["plano"] != "rostro" and t.entra != "pasa" else []
        mejor = None
        for abre in (1.24, 1.12, 1, 1.06, .92, .85, .78, .72, .66, .58):
            z = max(z0 * abre, menor)
            for paso in range(-6, 7):
                x, y = self.cabe(c["p"][0] + paso * .035 * self.w / z, c["p"][1], z, c["foco"])
                x0, x1 = x - fx / z, x + (self.w - fx) / z
                pena = abs(paso) * .35 + abs(math.log(abre)) * 6
                pena += 1.6 * min(2, sum(abs(x - vx) * z < .1 * self.w and abs(y - vy) * z < .08 * self.h and abs(math.log(z / vz)) < .09 for vx, vy, vz in antes_))
                if (a := c.get("tras")) and max(z / a["z"], a["z"] / z) < 1.32 and abs(x - a["x"]) * z < 440 * self.u:
                    pena += 8  # un corte pedido lleva a otro encuadre, no al mismo
                if mesa and (visto := min(mesa[1], x1) - max(mesa[0], x0)) > 0:
                    pena += 9 * (1 - visto / (mesa[1] - mesa[0]))
                for quien, (gx, medio) in gente_.items():
                    dentro = min(gx + medio, x1) - max(gx - medio, x0)
                    if quien in suyos:
                        pena += 40 * max(0.0, 1 - dentro / (2 * medio))
                    elif 0 < dentro < 2 * medio:
                        pena += 6 * min(dentro, 2 * medio - dentro) / medio + 1
                if mejor is None or pena < mejor[0] - 1e-6:
                    mejor = (pena, x, y, z)
        return mejor[1:]

    def _punto(self, t: Tramo, e: dict, mira: str | None, quien: list[dict], plano: str | None = None) -> tuple[float, float]:
        """Dónde está lo que la cámara mira: un personaje, dos a la vez o un punto del lugar."""
        anclas, _, _ = sitios.puntos(t.en)

        def de_persona(q: dict) -> tuple[float, float]:
            x, y, _, pose = sitio_de(t.en, q, quien)
            pose = q.get("hace") or pose
            alto = 505 * gente.TALLAS[self.datos["mundo"]["personajes"][q["es"]].get("talla") or "adulto"]
            return x, y - alto + gente.POSES.get(pose, gente.REPOSO)["y"]

        suyos = {q["es"]: q for q in quien}
        if plano == "rostro" and quien:
            q = suyos.get(mira) or quien[0]
            x, y, hacia, pose = sitio_de(t.en, q, quien)
            suyo, hacia = self.datos["mundo"]["personajes"][q["es"]], mirada(q, hacia)
            hace = q.get("hace") or pose
            cx, cy = gente.cabeza_de(gente.angulos(hace if hace in gente.POSES else "pie", suyo), suyo.get("talla") or "adulto")
            return x + hacia * (cx + 26), y + cy + 14  # con aire hacia donde mira
        if mira in suyos:
            return de_persona(suyos[mira])
        if mira in anclas:
            return anclas[mira]
        if e["trato"] in ("lugar", "capitulo", "paso") or not quien:
            return anclas["centro"]
        ps = [de_persona(q) for q in quien[:2]]
        return sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps)

    @staticmethod
    def _ve(e: dict, mira: str | None) -> str | None:
        """A quién tiene que verse entero en una toma: a quien mira, o a los dos primeros si no mira nada."""
        return mira or (None if e["trato"] in ("lugar", "capitulo", "paso") else "todos")

    def _completar(self, t: Tramo, previos: list[dict] | None, e: dict) -> list[dict]:
        """Quién hay en una escena, cada uno con su `donde` y su `hace`: lo que no dice sigue como estaba."""
        dicen = quienes(e)
        if dicen is None:
            return [{k: v for k, v in q.items() if k not in ("entra", "cara")} for q in previos or []]
        estaban = {q["es"]: q for q in previos or []}
        _, puestos, _ = sitios.puntos(t.en)
        fuera, ocupados = [], {q.get("donde") for q in dicen}
        for q in dicen:
            p = estaban.get(q["es"], {})
            junto = q.get("junto") or (p.get("junto") if not q.get("donde") else None)
            donde = f"junto a {junto}" if junto else q.get("donde") or p.get("donde")
            if not junto and donde not in puestos:
                donde = puesto_libre(t.en, ocupados)
            ocupados.add(donde)
            hace = q.get("hace") or (p.get("hace") if donde == p.get("donde") else None) or ("pie" if junto else puestos[donde][3])
            fuera.append({"es": q["es"], "donde": donde, "junto": junto, "hace": hace, "lleva": q["lleva"] if "lleva" in q else None if hace == "abraza" else p.get("lleva"),
                          "mira": q.get("mira") if "mira" in q or donde != p.get("donde") else p.get("mira"), **{c: q[c] for c in ("entra", "cara") if q.get(c)}})
        return fuera

    def _camara(self, t: Tramo, previo: Tramo | None) -> None:
        """Las tomas: cada escena, y dentro de ella cada uno de sus `planos`. Donde nada cambia en mucho rato, una más al empezar una frase."""
        hay = list(previo.presentes[-1]) if previo is not None and t.entra == "pasa" and getattr(previo, "presentes", None) else []
        t.presentes = []
        crudas: list[dict] = []
        plano = None
        for i, k in enumerate(t.escenas):
            e = self.escenas[k]
            hay = self._completar(t, hay, e)
            t.presentes.append(hay)
            trato = e["trato"]
            base = {"k": k, "foco": self.m.foco, "hay": hay, "desde": e.get("desde")}
            if k == 0 and self.con_gancho():
                base["foco"] = self.m.foco_texto
            elif trato == "giro" or (trato == "cifra" and not self.v):
                base["foco"] = self.m.foco_texto
            elif trato == "mensaje":
                base["foco"] = self.m.foco_chat
            pedido = e.get("plano")
            if trato == "cifra" and antes.forma_de(e) == "reloj" and not e.get("pie") and (pared := sitios.reloj_de(t.en)):
                # La hora la da un reloj que está en la pared de ese lugar: la cámara va a él.
                self.relojes[k] = pared
                crudas.append({**base, "t": e["t0"], "p": pared[:2], "ve": None, "hay": [], "plano": "reloj", "foco": self.m.foco_reloj, "como": "corte"})
                plano = None
                continue
            if trato in ("mensaje", "objeto", "cifra") and not (pedido or e.get("mira") or i == 0):
                # Lo que va encima no mueve el fondo: solo lo aparta para dejarle sitio.
                if crudas and base["foco"] != crudas[-1]["foco"]:
                    ult = crudas[-1]
                    crudas.append({**base, "t": e["t0"], "p": ult["p"], "ve": ult.get("ve"), "plano": ult["plano"], "como": "viaje", "auto": True})
                    if trato == "mensaje" and hay:
                        crudas[-1] |= {"p": self._punto(t, e, hay[0]["es"], hay), "ve": hay[0]["es"], "plano": "medio"}
                continue
            propio = pedido or ("general" if trato in ("capitulo", "paso") or (trato == "lugar" and i == 0 and not e.get("mira")) else "cerca" if trato == "giro"
                                else "medio" if plano in (None, "general", "cerca") else "cerca")
            plano = propio
            como = e.get("como") or ("corte" if i == 0 or plano == "rostro" or e.get("desde") else "viaje")
            crudas.append({**base, "t": e["t0"], "p": self._punto(t, e, e.get("mira"), hay, plano), "ve": self._ve(e, e.get("mira")), "plano": plano, "como": como})
            for pl in e.get("planos") or []:
                plano = pl.get("plano") or ("cerca" if plano != "cerca" else "medio")
                crudas.append({**base, "desde": pl.get("desde"), "t": pl["t"], "p": self._punto(t, e, pl.get("mira") or e.get("mira"), hay, plano), "ve": self._ve(e, pl.get("mira") or e.get("mira")), "plano": plano, "como": pl.get("como") or ("corte" if plano == "rostro" or pl.get("desde") or crudas[-1].get("desde") else "viaje")})
        ultima = t is self.tramos[-1] and self.escenas[-1]
        if ultima and self.datos.get("cierre") and ultima["trato"] not in ("giro", "cifra", "mensaje") and crudas:
            plano = "general" if self.v or crudas[-1]["plano"] == "general" else "medio"
            crudas.append({**crudas[-1], "t": self.total - .2, "foco": self.m.foco_texto, "plano": plano, "como": "viaje"})
        fin = t.hasta
        tapado = [(self.escenas[k]["t0"], self.escenas[k]["t1"]) for k in t.escenas if self.escenas[k]["trato"] in ("mensaje", "objeto", "cifra")]
        k = 0
        while k < len(crudas):
            a, b = crudas[k]["t"], crudas[k + 1]["t"] if k + 1 < len(crudas) else min(fin, self.total)
            if b - a > QUIETO:
                medio = a + min((b - a) / 2, 4.2)
                buenas = [f for f in self.frases if a + 2.2 < f < b - 1.7 and not any(x - .3 < f < y for x, y in tapado)]
                corte = min(buenas, key=lambda f: abs(f - medio)) if buenas else None
                if corte is None and b - a > QUIETO + 1.5 and not any(x - .3 < medio < y for x, y in tapado):
                    corte = medio
                if corte is not None:
                    crudas.insert(k + 1, self._otra(t, crudas[k], corte))
            k += 1
        for i, c in enumerate(crudas):
            if i and c["como"] == "viaje" and crudas[i - 1].get("desde") != c.get("desde"):
                c["como"] = "corte"  # lo que enmarca no se quita a la vista
            if t.vuelta:
                c["foco"] = (self.w - c["foco"][0], c["foco"][1])
            if c.get("desde") and c["desde"] != "detras":
                # Por encima del hombro: quien mira tapa un lado, y lo que ve se corre al otro.
                suyo = next((q for q in c["hay"] if q["es"] == c["desde"]), None)
                c["lado"] = -1 if suyo and sitio_de(t.en, suyo, c["hay"])[0] <= c["p"][0] else 1
                c["foco"] = (self.w * (.5 - c["lado"] * (.07 if self.v else .12)), c["foco"][1])
            if i and c["como"] == "corte":
                c["tras"] = crudas[i - 1]
            x, y, z = self.encuadre(t, c)
            c.pop("tras", None)
            if self.v and c["foco"][1] == self.m.foco[1] and c["plano"] not in ("rostro", "reloj"):
                # En vertical el suelo no se queda con medio cuadro: los pies pisan justo encima de los subtítulos, o quedan fuera.
                pisa = 1370 * self.u - (sitios.G + 30 - c["p"][1]) * z
                c["foco"] = (c["foco"][0], min(max(pisa, self.m.foco[1]), 1040 * self.u))
                x, y = self.cabe(x, c["p"][1], z, c["foco"])
            if c["plano"] in ("general", "medio", "cerca") and c["foco"] != self.m.foco_chat:
                # A quien está en el cuadro no se le corta la cabeza: la cámara sube lo justo.
                altos = [self._punto(t, {"trato": "persona"}, q["es"], c["hay"])[1] - 175 for q in c["hay"]
                         if x - c["foco"][0] / z < sitio_de(t.en, q, c["hay"])[0] < x + (self.w - c["foco"][0]) / z and q.get("hace") != "saluda"]
                if altos and 0 < (sobra := y - c["foco"][1] / z - min(altos)) < 420:
                    y = self.cabe(x, y - sobra, z, c["foco"])[1]
            self.vistas.append((t.en, self.tramos.index(t), x, y, z))
            c |= {"t": c["t"], "x": x, "y": y, "z": z, "t1": crudas[i + 1]["t"] if i + 1 < len(crudas) else fin}
            if i and c["como"] == "corte":
                a = crudas[i - 1]
                # Un corte entre dos encuadres casi iguales es un salto: ahí la cámara viaja.
                if c.get("desde") == a.get("desde") and max(z / a["z"], a["z"] / z) < 1.3 and math.hypot(x - a["x"], y - a["y"]) * z < 420 * self.u:
                    c["como"] = "viaje"
        t.tomas = crudas

    def _otra(self, t: Tramo, c: dict, cuando: float) -> dict:
        """La toma que sigue cuando la escena se queda mucho rato en la misma: a quien está ahí, más cerca, o a lo que tiene alrededor."""
        e, hay = self.escenas[c["k"]], c["hay"]
        anclas, _, _ = sitios.puntos(t.en)
        miradas = [q["es"] for q in hay]
        if c["plano"] == "rostro":
            quien, plano = c.get("ve") if c.get("ve") in miradas else miradas[0], "medio"
        elif len(miradas) > 1 and c["plano"] != "cerca":
            quien, plano = miradas[zlib.crc32(f"{cuando:.1f}".encode()) % len(miradas)], "cerca"
        elif miradas and c["plano"] in ("general", "medio"):
            quien, plano = miradas[0], "cerca" if c["plano"] == "medio" else "medio"
        elif miradas:
            quien, plano = None, "medio"
        else:
            lejos = sorted((a for a in anclas if a != "centro"), key=lambda a: -abs(anclas[a][0] - c["p"][0]))
            quien, plano = lejos[len(lejos) // 2], "medio" if c["plano"] != "medio" else "cerca"
        return {**c, "desde": None, "t": cuando, "p": self._punto(t, {**e, "trato": "persona"}, quien, hay, plano), "ve": quien if quien in miradas or not miradas else "todos", "plano": plano, "como": "viaje"}

    def toma_en(self, t: Tramo, cuando: float) -> dict:
        return next((c for c in reversed(t.tomas) if c["t"] <= cuando + 1e-6), t.tomas[0])

    # ---- la gente
    def _gente(self, t: Tramo) -> None:
        """Lo que hace cada uno: dónde aparece, por dónde anda y qué postura lleva, sin dos cosas a la vez."""
        estado: dict[str, dict] = {}
        for i, (k, hay) in enumerate(zip(t.escenas, t.presentes)):
            e = self.escenas[k]
            for q in hay:
                nombre = q["es"]
                x, y, mira, _ = sitio_de(t.en, q, hay)
                mira = mirada(q, mira)
                g = t.gente.setdefault(nombre, {"actos": [], "cosas": []})
                if q["lleva"] and q["lleva"] not in g["cosas"]:
                    g["cosas"].append(q["lleva"])
                s = estado.get(nombre)
                t0 = max(e["t0"], s["libre"] if s else e["t0"])
                if s is None or s.get("fuera"):
                    if i == 0 and not q.get("entra"):
                        g["actos"].append({"que": "esta", "t": t.t0, "x": x, "y": y, "mira": mira, "hace": q["hace"], "lleva": q["lleva"], "cara": q.get("cara")})
                        libre = t.t0
                    else:
                        c = self.toma_en(t, e["t0"])
                        por = q.get("entra") or ("izquierda" if x < sitios.CX else "derecha")
                        borde = c["x"] - c["foco"][0] / c["z"] - 90 if por == "izquierda" else c["x"] + (self.w - c["foco"][0]) / c["z"] + 90
                        if k == 0:  # la primera imagen nunca está vacía: quien abre la historia ya va a mitad de camino
                            borde += (1 if por == "izquierda" else -1) * (150 + 230 / c["z"])
                        if q["donde"] == "vagon" and not q.get("entra"):  # del tren se baja por su puerta
                            libre = self._andar(g, t0 + .3, e, x - 46 * mira, sitios.G - 92, x, y, q, mira, aparece=True)
                        else:
                            libre = self._andar(g, t0, e, borde, y if y > sitios.G - 60 else sitios.G + 30, x, y, q, mira, aparece=True)
                elif e.get("como") == "corte" and i and s["libre"] <= t0 + .05 and self.toma_en(t, e["t0"] + .01)["como"] == "corte" and not q.get("entra"):
                    # Un corte pedido salta también el rato que tarda en llegar: ya está en su sitio.
                    g["actos"].append({"que": "esta", "t": t0, "x": x, "y": y, "mira": mira, "hace": q["hace"], "lleva": q["lleva"], "cara": q.get("cara")})
                    libre = t0
                elif (s["x"], s["y"]) != (x, y):
                    if s["hace"] in gente.SENTADAS or s["hace"] == "agachado":
                        g["actos"].append({"que": "postura", "t": t0, "dura": 0.42, "hace": "pie", "lleva": s["lleva"]})
                        t0 += 0.36
                    libre = self._andar(g, t0, e, s["x"], s["y"], x, y, q, mira)
                elif (s["hace"], s["mira"], s["lleva"], s.get("cara")) != (q["hace"], mira, q["lleva"], q.get("cara")):
                    g["actos"].append({"que": "postura", "t": t0 + 0.12, "dura": 0.5, "hace": q["hace"], "mira": mira, "lleva": q["lleva"], "cara": q.get("cara")})
                    libre = t0 + 0.62
                else:
                    libre = s["libre"]
                estado[nombre] = {"x": x, "y": y, "mira": mira, "hace": q["hace"], "lleva": q["lleva"], "cara": q.get("cara"), "libre": libre}
            for nombre, s in estado.items():
                if nombre in {q["es"] for q in hay} or s.get("fuera"):
                    continue
                g, t0 = t.gente[nombre], max(e["t0"], s["libre"])
                c = self.toma_en(t, e["t0"])
                izq, der = c["x"] - c["foco"][0] / c["z"] - 170, c["x"] + (self.w - c["foco"][0]) / c["z"] + 170
                sale = izq if s["x"] - izq < der - s["x"] else der
                if e.get("como") == "corte":  # tras un corte nadie ha visto dónde estaba: cruza el cuadro, y se le ve irse
                    sale = der if sale == izq else izq
                    s["x"] = min(max(s["x"], izq + 250), der - 250)
                if s["hace"] in gente.SENTADAS:
                    g["actos"].append({"que": "postura", "t": t0, "dura": 0.42, "hace": "pie", "lleva": s["lleva"]})
                    t0 += 0.36
                dura = max(0.5, abs(sale - s["x"]) / ANDA)
                g["actos"].append({"que": "anda", "t": t0, "dura": dura, "x0": s["x"], "y0": s["y"], "x": sale, "y": s["y"], "lleva": s["lleva"], "se_va": True})
                s["fuera"] = True
                s["libre"] = t0 + dura
            self._sucesos(t, k, e)

    def _andar(self, g, t0, e, x0, y0, x, y, q, mira, aparece=False) -> float:
        """Un trayecto a pie: a su paso, o algo más deprisa si la escena es corta."""
        largo, sitio = math.hypot(x - x0, y - y0), max(e["t1"] - t0 - 0.35, 0.8)
        dura = max(0.55, largo / ANDA)
        if dura > sitio:
            dura = max(sitio, largo / (ANDA * 1.5))
        g["actos"].append({"que": "anda", "t": t0, "dura": dura, "x0": x0, "y0": y0, "x": x, "y": y, "lleva": q["lleva"], "aparece": aparece})
        g["actos"].append({"que": "postura", "t": t0 + dura, "dura": 0.38, "hace": q["hace"], "mira": mira, "lleva": q["lleva"], "cara": q.get("cara")})
        return t0 + dura + 0.4

    def _sucesos(self, t: Tramo, k: int, e: dict) -> None:
        if e.get("sobre") is not None:
            t.sobre.append((e["t0"], list(e["sobre"])))
        for clave in ("puerta", "tren", "hora", "luces"):
            if e.get(clave):
                t.sucesos.append((e["t0"], clave, e[clave]))

    # ---- lo que se sabe del conjunto
    def con_gancho(self) -> bool:
        return self.escenas[0]["trato"] not in ("cifra", "mensaje") and not self.datos.get("post")

    def cambios(self) -> list[float]:
        """Los segundos en que cambia lo que se ve: una toma, un acto, un globo, algo que entra encima."""
        ts = {0.0}
        for t in self.tramos:
            ts.add(t.t0)
            ts |= {c["t"] for c in t.tomas} | {a["t"] for g in t.gente.values() for a in g["actos"]}
        for e in self.escenas:
            ts |= {e["t0"], *(g["t"] for g in e.get("mensajes") or [])}
        return sorted(fr(x) for x in ts if x < self.dur)


# ------------------------------------------------------------------ los tiempos

def anclas(escenas: list[dict]) -> list[dict]:
    """Las escenas y, detrás de cada una, sus mensajes y sus planos con `palabra`, en el orden en que se dicen."""
    fuera = []
    solo = lambda d: {x: d[x] for x in ("palabra", "vez") if x in d}  # noqa: E731
    for k, e in enumerate(escenas):
        fuera.append({**solo(e), "_k": k})
        fuera += [{**solo(g), "_k": k, "_j": j} for j, g in enumerate(e.get("mensajes") or []) if g.get("palabra")]
        fuera += [{**solo(p), "_k": k, "_p": j} for j, p in enumerate(e.get("planos") or [])]
    return fuera


def con_tiempos(escenas: list[dict], anclados: list[dict], total: float) -> list[dict]:
    """Cada escena con su `t0` y su `t1`, y cada mensaje y cada plano con su `t`."""
    copia = [{**e, **({"planos": [dict(p) for p in e["planos"]]} if e.get("planos") else {})} for e in escenas]
    for a in anclados:
        if "_p" in a:
            copia[a["_k"]]["planos"][a["_p"]]["t"] = a["t0"]
    fuera = antes.con_tiempos(copia, [a for a in anclados if "_p" not in a], total)
    for e in fuera:
        for x in (e, *(e.get("planos") or [])):
            x |= {c: en_cuadro(x[c]) for c in ("t0", "t1", "t") if c in x}
    return fuera


def en_cuadro(t: float) -> float:
    """El segundo del cuadro en que algo empieza, un pelo antes: así, en ese cuadro, la cámara y la gente ya están en su sitio."""
    return max(0.0, fr(t) - .0008)


def frases_de(palabras: list[tuple[float, str]]) -> list[float]:
    """Los segundos en que empieza una frase, de las palabras con su puntuación: tras un punto o, si va larga, tras una coma."""
    fuera, desde = [0.0], 0.0
    for (_, antes_), (t, _) in zip(palabras, palabras[1:]):
        fin = antes_.rstrip("»\"”')")[-1:]
        if fin in ".!?…" and fin or fin in ",;:" and fin and t - desde > 2.4:
            fuera.append(t)
            desde = t
    return fuera


# ------------------------------------------------------------------ dibujar el plan

def _obj(d: dict) -> str:
    return "{" + ",".join(f"{k}:{v}" for k, v in d.items()) + "}"


def en_el_suelo(en: str) -> tuple[float, float]:
    """Dónde se deja algo en un lugar sin mesa: en el suelo, entre quien esté en medio y quien esté a un lado."""
    _, p, _ = sitios.puntos(en)
    return (p["centro"][0] + p["lado"][0]) / 2 if "lado" in p else p["centro"][0] + 260, p["centro"][1] + 4


def quieto_en_la_mesa(s, que: list[str]) -> str:
    """Lo que hay en la mesa (o en el suelo) de un lugar, sin moverse: para la portada."""
    x, y = s.mesa or en_el_suelo(s.nombre)
    return "".join(grupo(cosas.cosa(nombre, f"pm{q}", s.p)[0], mover=f"translate({n(x + (q - (len(que) - 1) / 2) * 250 - 350 * EN_MESA[nombre])} {n(y + 8 - cosas.BASE * EN_MESA[nombre])}) scale({EN_MESA[nombre]})")
                   for q, nombre in enumerate(que))


class Relato(antes.Escenas):
    """El plan, en capas de `Comp`. Hereda de `Escenas` lo que hace con las fotos y los clips del usuario."""

    def __init__(self, c: Comp, datos: dict, plan: Plan):
        super().__init__(c, datos["tono"], plan.semilla)
        self.datos, self.plan, self.m = datos, plan, plan.m

    def cola(self, e: dict) -> float:
        return min(self.c.dur, e["t1"] + (COLA if e is self.plan.escenas[-1] else 0))

    def entra(self, id: str, k: int, e: dict) -> None:
        """Entre escenas de este mundo se corta; lo que entra de otra forma lo dice su tramo."""

    # ---- lo que se mueve solo
    def vivos(self, lista: list, t0: float, t1: float) -> None:
        dur = max(t1 - t0, 0.5)
        for que, id, d in lista:
            sel, o = f'"#{id}"', f'svgOrigin:"{n(d.get("x", 0))} {n(d.get("y", 0))}"'
            vueltas = lambda s: max(0, math.ceil(dur / s))  # noqa: E731
            fromto = lambda a, b, en=0.0: self.c.at(f"tl.fromTo({sel},{{{a},immediateRender:false}},{{{b}}},{t0 + en:.4f});")  # noqa: E731
            claves = lambda b, a="", en=0.0: self.c.at(f"tl.to({sel},{{{a}keyframes:{{{b}}},{t0 + en:.4f});")  # noqa: E731
            if que == "mece":
                fromto(f"rotation:{-d['grados']},{o}", f"rotation:{d['grados']},duration:{d['dura']},ease:\"sine.inOut\",yoyo:true,repeat:{vueltas(d['dura'])}")
            elif que == "vaiven":
                fromto("x:0", f"x:{d['dx']},duration:{d['dura']},ease:\"sine.inOut\",yoyo:true,repeat:{vueltas(d['dura'])}")
            elif que == "pasa":
                fromto("x:0", f"x:{n(d['dx'] * dur / 10)},duration:{dur:.3f},ease:\"none\"")
            elif que == "corre":
                fromto("x:0", f"x:{-d['dx']},duration:{d['dura']},ease:\"none\",repeat:{vueltas(d['dura'])}")
            elif que == "gira":
                fromto(f"rotation:0,{o}", f"rotation:{n(360 * dur / d['vuelta'])},duration:{dur:.3f},ease:\"none\"")
            elif que == "humo":
                claves(f'y:[18,0,-18,-40],opacity:[0,1,.8,0],easeEach:"none"}},duration:2.6,ease:"none",repeat:{vueltas(2.6)}')
            elif que == "parpadea":
                fromto("opacity:1", f'opacity:.25,duration:.42,ease:"sine.inOut",yoyo:true,repeat:{vueltas(.42)}')
            elif que == "late":
                claves(f'opacity:[1,1,.35,1]}},duration:1.1,ease:"none",repeat:{vueltas(1.1)}')
            elif que == "tiembla":
                claves(f'rotation:[0,2.4,-2.4,2.4,-2.4,2,-2,0,0,0,0,0,0,0],easeEach:"none"}},duration:1.5,ease:"none",repeat:{vueltas(1.5)}', f"{o},")
            elif que == "tictac":
                fromto(f"rotation:-.8,{o}", f'rotation:.8,duration:.5,ease:"steps(1)",yoyo:true,repeat:{vueltas(.5)}')
            elif que == "asoma":
                fromto(f"y:{d['dy']}", 'y:0,duration:1.1,ease:"power3.out"', 0.45)
            elif que == "brilla":
                fromto(f"rotation:-2.5,{o}", f'rotation:2.5,duration:1.6,ease:"sine.inOut",yoyo:true,repeat:{vueltas(1.6)}')
            elif que == "escribe":
                self.c.at(f'tl.fromTo("#{id} path",{{opacity:0,immediateRender:false}},{{opacity:1,duration:.3,stagger:.4}},{t0 + .5:.4f});')
            elif que == "destello":
                self.c.at(f"tl.set({sel},{{opacity:0}},{t0:.4f});")
                claves('opacity:[0,1,0]},duration:.5,ease:"none"', "", min(0.9, dur * .5))
            elif que == "llama":
                claves(f'scaleY:[1,1.08,.95,1.05,1],rotation:[-3,2,-1,3,-3]}},duration:1.7,ease:"none",repeat:{vueltas(1.7)}', f"{o},")

    # ---- un tramo entero
    def estado(self, x, y, z, foco, prof) -> dict:
        """Dónde queda un plano de profundidad `prof` cuando la cámara mira (x, y) con zoom `z`: cuanto más lejos, menos se mueve."""
        px, py = sitios.CX + (x - sitios.CX) * prof, (sitios.G - 330) + (y - sitios.G + 330) * prof
        u = self.m.u
        s = u * (1 + (z / u - 1) * (0.35 + 0.65 * min(prof, 1.6)))
        return {"x": foco[0] - px * s, "y": foco[1] - py * s, "s": s}

    def mover_camara(self, planos: list[tuple[str, float]], tomas: list[dict], borde: str = "") -> None:
        for i, c in enumerate(tomas):
            dura = max(c["t1"] - c["t"], 1 / 30)
            lento = min(dura, 9.0)
            # Tras llegar, la cámara no se clava: se acerca despacio, o se aparta si la escena se cierra.
            acerca = 1 + (0.011 if c["plano"] != "general" else 0.016) * lento
            fin = c["t1"] > self.plan.total  # la última: la cámara se aparta
            z1 = c["z"] / acerca if fin else c["z"] * acerca
            x1, y1 = self.plan.cabe(c["x"], c["y"], z1, c["foco"])
            llega = 0.0
            if i and c["como"] == "viaje":
                a = tomas[i - 1]
                lejos = math.hypot(c["x"] - a["x"], c["y"] - a["y"]) * c["z"] / self.m.u
                llega = min(0.85 + lejos / 1500, 2.0, dura * 0.72)
            for id, prof in planos:
                en, va = self.estado(c["x"], c["y"], c["z"], c["foco"], prof), self.estado(x1, y1, z1, c["foco"], prof)
                js = lambda s: f'x:{s["x"]:.2f},y:{s["y"]:.2f},scale:{s["s"]:.5f}'  # noqa: E731
                if llega:
                    self.c.at(f'tl.to("#{id}",{{{js(en)},duration:{llega:.4f},ease:"power2.inOut"}},{c["t"]:.4f});')
                    self.c.at(f'tl.to("#{id}",{{{js(va)},duration:{dura - llega:.4f},ease:"sine.inOut"}},{c["t"] + llega:.4f});')
                else:
                    self.c.at(f'tl.fromTo("#{id}",{{{js(en)}}},{{{js(va)},duration:{dura:.4f},ease:"none",immediateRender:false}},{c["t"]:.4f});')
            if borde:
                # Lo más cercano se mueve más que nada; en un rostro o un detalle no cabe, y se queda fuera.
                u = self.m.u
                de = lambda x, z, c=c: f'x:{max(-330, min(330, (sitios.CX - x) * .3)) * u:.1f},y:{(620 if c["plano"] in ("rostro", "detalle", "reloj") or c.get("desde") else 40 * (z / u - 1.2)) * u:.1f},scale:{1 + .12 * (z / u - 1):.4f}'  # noqa: E731
                if llega:
                    self.c.at(f'tl.to("#{borde}",{{{de(c["x"], c["z"])},duration:{llega:.4f},ease:"power2.inOut"}},{c["t"]:.4f});')
                    self.c.at(f'tl.to("#{borde}",{{{de(x1, z1)},duration:{dura - llega:.4f},ease:"sine.inOut"}},{c["t"] + llega:.4f});')
                else:
                    self.c.at(f'tl.fromTo("#{borde}",{{{de(c["x"], c["z"])}}},{{{de(x1, z1)},duration:{dura:.4f},ease:"none",immediateRender:false}},{c["t"]:.4f});')

    def persona_svg(self, id: str, nombre: str, g: dict, p: dict) -> str:
        quien = self.datos["mundo"]["personajes"][nombre]
        lleva = "".join(grupo(cosas.en_mano(q, p), f"{id}-c-{q}") for q in g["cosas"])
        dentro = grupo(gente.rig(id, quien, p, lleva), f"{id}-rig")
        if any(a.get("hace") == gente.ESPALDAS for a in g["actos"]):
            dentro += grupo(gente.espalda(f"{id}-e", quien, p), f"{id}-esp")
        return grupo(grupo(dentro, f"{id}-lado"), f"{id}-pos")

    def actuar(self, id: str, nombre: str, g: dict, t: Tramo) -> None:
        """Las animaciones de un personaje en su tramo, desde sus actos."""
        c, quien = self.c, self.datos["mundo"]["personajes"][nombre]
        actos = g["actos"]
        if not actos:
            return
        esp = any(a.get("hace") == gente.ESPALDAS for a in actos)
        en_cara = lambda si, cuando: [c.at(f'tl.set("#{id}-rig",{{opacity:{0 if si else 1}}},{cuando:.4f});'), c.at(f'tl.set("#{id}-esp",{{opacity:{1 if si else 0}}},{cuando:.4f});')] if esp else None  # noqa: E731
        lleva_ya, mira_ya, de_espaldas = object(), 1, False

        def pone(cual, cuando):
            for q in g["cosas"]:
                c.at(f'tl.set("#{id}-c-{q}",{{opacity:{1 if q == cual else 0}}},{cuando:.4f});')

        primero = actos[0]
        if primero["que"] == "anda":
            c.at(f'tl.set("#{id}-pos",{{x:{n(primero["x0"])},y:{n(primero["y0"])},opacity:0}},{t.t0:.4f});')
            en_cara(False, t.t0)
        for a in actos:
            if a.get("lleva") != lleva_ya:
                lleva_ya = a.get("lleva")
                pone(lleva_ya, a["t"] if a is not primero else t.t0)
            hace = a.get("hace")
            if a["que"] == "esta":
                mira_ya, de_espaldas = a["mira"], hace == gente.ESPALDAS
                c.at(f'tl.set("#{id}-pos",{{x:{n(a["x"])},y:{n(a["y"])}}},{a["t"]:.4f});')
                c.at(f'tl.set("#{id}-lado",{{scaleX:{mira_ya},svgOrigin:"0 0"}},{a["t"]:.4f});')
                en_cara(de_espaldas, a["t"])
                c.js += gente.poner(id, self.pose(hace, quien, lleva_ya, a.get("cara")), a["t"])
            elif a["que"] == "anda":
                if a.get("aparece"):  # hasta que entra no está, aunque la cámara mire hacia allí
                    c.at(f'tl.set("#{id}-pos",{{opacity:1}},{a["t"]:.4f});')
                if a.get("se_va"):
                    c.at(f'tl.set("#{id}-pos",{{opacity:0}},{a["t"] + a["dura"]:.4f});')
                mira_ya = 1 if a["x"] >= a["x0"] else -1
                if de_espaldas:
                    en_cara(False, a["t"])
                    de_espaldas = False
                c.at(f'tl.set("#{id}-lado",{{scaleX:{mira_ya},svgOrigin:"0 0"}},{a["t"]:.4f});')
                largo = math.hypot(a["x"] - a["x0"], a["y"] - a["y0"])
                e = gente.TALLAS[quien.get("talla") or "adulto"]
                if lleva_ya not in (None, "maleta", "bolso", "paraguas", "llaves", "telefono"):
                    c.js += gente.poner(id, self.pose("lleva", quien, lleva_ya), a["t"], 0.2)
                    c.js += gente.anda(id, a["t"], a["dura"], largo / (gente.ZANCADA * e), lleva=True)
                else:
                    c.js += gente.anda(id, a["t"], a["dura"], largo / (gente.ZANCADA * e))
                c.at(f'tl.fromTo("#{id}-pos",{{x:{n(a["x0"])},y:{n(a["y0"])}}},{{x:{n(a["x"])},y:{n(a["y"])},duration:{a["dura"]:.4f},ease:"none",immediateRender:false}},{a["t"]:.4f});')
            else:
                gira = a.get("mira", mira_ya) != mira_ya or (hace == gente.ESPALDAS) != de_espaldas
                if gira:
                    # Darse la vuelta: se estrecha, cambia y se abre.
                    nuevo = a.get("mira", mira_ya)
                    c.at(f'tl.to("#{id}-lado",{{scaleX:{mira_ya * .16:.2f},svgOrigin:"0 0",duration:.12,ease:"sine.in"}},{a["t"]:.4f});')
                    c.at(f'tl.fromTo("#{id}-lado",{{scaleX:{nuevo * .16:.2f}}},{{scaleX:{nuevo},svgOrigin:"0 0",duration:.14,ease:"sine.out",immediateRender:false}},{a["t"] + .1201:.4f});')
                    en_cara(hace == gente.ESPALDAS, a["t"] + .12)
                    mira_ya, de_espaldas = nuevo, hace == gente.ESPALDAS
                if hace != gente.ESPALDAS:
                    c.js += gente.poner(id, self.pose(hace, quien, lleva_ya, a.get("cara")), a["t"], a["dura"])
        c.js += gente.respira(id, t.t0, t.hasta - t.t0, 0)
        if esp:
            c.js += gente.respira(f"{id}-e", t.t0, t.hasta - t.t0, 0)
        c.js += gente.parpadea(id, t.t0, t.hasta, zlib.crc32(nombre.encode()))
        self.gestos(id, actos, t, quien)

    @staticmethod
    def pose(hace: str, quien: dict, lleva, cara: str | None = None) -> dict:
        a = gente.angulos(hace if hace in gente.POSES else "pie", quien, cara)
        if lleva in ("taza", "plato", "caja", "papel", "ramo") and hace in ("pie", "habla"):
            a |= {"bh": -28, "bc": -66, **({"lh": -32, "lc": -58} if lleva in ("plato", "caja") else {})}
        return a

    def gestos(self, id: str, actos: list[dict], t: Tramo, quien: dict) -> None:
        """Al empezar una frase, quien está quieto en escena la acusa: mueve la cabeza y, si está de pie, una mano; cada uno a su tiempo. En el giro, abre los ojos."""
        tarda = zlib.crc32(id[-2:].encode()) % 4 * .13
        for k in t.escenas:
            e = self.plan.escenas[k]
            if e["trato"] == "giro" and e["t1"] - e["t0"] > 1.2:
                self.c.at(f'tl.to("#{id}-parpa",{{scale:1.3,svgOrigin:"0 0",duration:.16,ease:"back.out(2)",yoyo:true,repeat:1,repeatDelay:.7}},{e["t0"] + .12:.4f});')
        ocupado = [(a["t"] - .1, a["t"] + a.get("dura", 0) + .2) for a in actos]
        for j, f in enumerate(x for x in self.plan.frases if t.t0 + .8 < x < t.t1 - .9):
            if any(a - 1.2 < f < b for a, b in ocupado):
                continue
            hace = next((a.get("hace") for a in reversed(actos) if a["t"] <= f and a.get("hace")), "pie")
            if hace == gente.ESPALDAS:
                continue
            base = self.pose(hace, quien, None)
            d = 7 if j % 2 else -6
            self.c.at(f'tl.to("#{id}-ca",{{rotation:{n(base["ca"] + d)},svgOrigin:"0 0",duration:.38,ease:"sine.inOut",yoyo:true,repeat:1,repeatDelay:.25}},{f + tarda:.4f});')
            f += tarda
            if hace == "pie" and j % 2 == 0:
                lleva = next((a.get("lleva") for a in reversed(actos) if a["t"] <= f), None)
                if not lleva:
                    self.c.at(f'tl.to("#{id}-bc",{{rotation:{n(base["bc"] - 58)},svgOrigin:"0 0",duration:.4,ease:"sine.inOut",yoyo:true,repeat:1,repeatDelay:.3}},{f:.4f});')

    def escenario(self, t: Tramo, id: str, en: str, luz: str, gente_: dict, tomas: list[dict], t0: float, t1: float, recorte: str = "", sucesos=(), lluvia=False, semilla=0, sobre=(), reloj=None, borde=False, vuelta=False, persiana=False) -> str:
        """El HTML de un lugar con su gente, y sus movimientos entre `t0` y `t1`. Con `persiana`, sus rayas de luz en la pared."""
        s = sitios.sitio(en, id, self.tono, luz, self.semilla + semilla, vuelta, vista_de(self.datos, en))
        # En un abrazo, el más alto va delante: así se ve su cara por encima del hombro del otro.
        talla = lambda a: gente.TALLAS[self.datos["mundo"]["personajes"][a[1][0]].get("talla") or "adulto"] if any(x.get("hace") == "abraza" for x in a[1][1]["actos"]) else 0  # noqa: E731
        gente_svg = "".join(self.persona_svg(f"{id}g{j}", nombre, g, s.p) for j, (nombre, g) in sorted(enumerate(gente_.items()), key=talla))
        mesa = self.en_la_mesa(id, s, sobre, t0, t1)
        capas, puesta = [], False
        nombres = [a[0] for a in s.planos]
        for nombre, prof, d in s.planos:
            if not puesta and (nombre == "delante" or (nombre == "cerca" and "delante" not in nombres)):
                d, puesta = gente_svg + d if nombre == "delante" else d, True
                if nombre == "cerca":
                    capas.append([1.0, gente_svg])
            if capas and capas[-1][0] == prof:
                capas[-1][1] += d
            else:
                capas.append([prof, d])
        if not puesta:
            capas.append([1.0, gente_svg])
        if mesa:
            next(a for a in reversed(capas) if a[0] == 1.0)[1] += mesa
        if lluvia:
            capas = self.llover(capas, id, s, t0, t1, en)
        if reloj and en not in sitios.RELOJ_PROPIO:
            x, y, r = reloj
            primera = next(a for a in capas if a[0] == 1.0)
            primera[1] = sitios.reloj(id, x, y, r, s.p) + primera[1]
        planos, html = [], []
        for j, (prof, d) in enumerate(capas):
            pid = f"{id}p{j}"
            planos.append((pid, prof))
            borroso = ' style="filter:blur(5px)"' if prof > 1.2 else ""
            html.append(f'<div class="nr-plano" id="{pid}"{borroso}>{svg(d, sitios.W, sitios.H, s.defs if not j else "")}</div>')
            if persiana and prof == sitios.PARED:
                planos.append((f"{id}persiana", prof))
                html.append(f'<div class="nr-plano nr-persiana" id="{id}persiana"></div>')
        if borde:
            html.append(f'<div class="nr-borde" id="{id}bo">{svg(sitios.borde(en, self.tono, luz), 1080, 520)}</div>')
        for j, c in enumerate(tomas):
            if c.get("desde"):
                html.append(self.ante(f"{id}an{j}", id, en, luz, c, list(gente_)))
        self.mover_camara(planos, tomas, f"{id}bo" if borde else "")
        self.vivos(s.vivos, t0, t1)
        self.suceder(id, s, sucesos, t0)
        noche = " noche" if luz == "noche" else ""
        noche += " vuelta" if vuelta else ""
        return f'<div class="nr-mundo{noche}" id="{id}"{recorte}>{"".join(html)}</div>'

    def ante(self, aid: str, id: str, en: str, luz: str, c: dict, quienes_: list[str]) -> str:
        """Lo que hay entre la cámara y la escena en una toma: una estantería, un marco, o la espalda de quien mira."""
        w, h = self.plan.w, self.plan.h
        t0, t1 = c["t"], c["t1"]
        if c["desde"] == "detras":
            d = sitios.antes_de(en, self.tono, luz, w, h)
        else:
            quien = {**self.datos["mundo"]["personajes"][c["desde"]]}
            e = (3.3 if self.plan.v else 2.5) * self.m.u
            x, y = w * (.5 + c["lado"] * (.44 if self.plan.v else .36)), h * (.56 if self.plan.v else .3) + 636 * e * gente.TALLAS[quien.get("talla") or "adulto"]
            d = grupo(gente.espalda(aid, quien, paleta.de(self.tono, luz)), mover=f"translate({n(x)} {n(y)}) scale({e:.3f})")
            pos = f"#{id}g{quienes_.index(c['desde'])}-pos"
            self.c.at(f'tl.set("{pos}",{{autoAlpha:0}},{t0:.4f});')
            self.c.at(f'tl.set("{pos}",{{autoAlpha:1}},{t1:.4f});')
        self.c.at(f'tl.set("#{aid}m",{{opacity:1}},{t0:.4f});')
        self.c.at(f'tl.set("#{aid}m",{{opacity:0}},{t1:.4f});')
        s = -c.get("lado", 1)
        self.c.at(f'tl.fromTo("#{aid}m",{{x:{-14 * s * self.m.u:.1f},scale:1.03}},{{x:{14 * s * self.m.u:.1f},scale:1.07,duration:{max(t1 - t0, .1):.4f},ease:"none",immediateRender:false}},{t0:.4f});')
        return f'<div class="nr-ante{"" if c["desde"] == "detras" else " hombro"}" id="{aid}m">{svg(d, w, h)}</div>'

    def en_la_mesa(self, id: str, s, sobre, t0: float, t1: float) -> str:
        """Lo que hay encima de la mesa del lugar, repartido a lo ancho; cambia cuando una escena lo dice."""
        if not sobre:
            return ""
        x, y = s.mesa or en_el_suelo(s.nombre)
        d = ""
        for j, (desde, que) in enumerate(sobre):
            hasta = sobre[j + 1][0] if j + 1 < len(sobre) else t1
            dentro = ""
            for q, nombre in enumerate(que):
                e = EN_MESA[nombre]
                dibujo, vivos = cosas.cosa(nombre, f"{id}s{j}{q}", s.p)
                en = x + (q - (len(que) - 1) / 2) * 250
                dentro += elip(en, y + 7, 330 * e, 8, s.p["sombra"], .3) + grupo(dibujo, mover=f"translate({n(en - 350 * e)} {n(y + 8 - cosas.BASE * e)}) scale({e})")
                self.vivos(vivos, desde, hasta)
            d += grupo(dentro, f"{id}s{j}")
            self.c.at(f'tl.set("#{id}s{j}",{{opacity:{1 if desde <= t0 else 0}}},{t0:.4f});')
            if desde > t0:
                self.c.at(f'tl.fromTo("#{id}s{j}",{{opacity:0,y:-22}},{{opacity:1,y:0,duration:.3,ease:"power2.out",immediateRender:false}},{desde:.4f});')
            if j + 1 < len(sobre):
                self.c.at(f'tl.set("#{id}s{j}",{{opacity:0}},{hasta:.4f});')
        return d

    def llover(self, capas, id, s, t0, t1, en):
        """Lluvia: detrás de la ventana en un interior; por delante de todo, en la calle."""
        dentro = any(a[0] == "pared" for a in s.planos)
        if dentro and "ventana" not in s.anclas:
            return capas  # sin ventana, la lluvia solo se oye
        import random
        azar = random.Random(7)
        gotas = "".join(f'<path d="M{n(azar.uniform(-300, sitios.W + 600))} {n(azar.uniform(0, 1200))} l-26 {n(azar.uniform(70, 130))}" stroke="{s.p["claro"]}" stroke-width="{4 if dentro else 5}" stroke-linecap="round" opacity="{azar.uniform(.25, .6):.2f}"/>'
                        for _ in range(110))
        lluvia = grupo("".join(grupo(gotas, mover=f"translate({k * -260} {k * 1200})") for k in range(-2, 3)), f"{id}-lluvia")
        self.c.at(f'tl.fromTo("#{id}-lluvia",{{x:0,y:0,immediateRender:false}},{{x:-260,y:1200,duration:.8,ease:"none",repeat:{math.ceil((t1 - t0) / .8)}}},{t0:.4f});')
        if dentro:
            capas[0][1] += lluvia
        else:
            i = next(j for j, a in enumerate(capas) if a[0] == 1.0)
            capas[i][1] += lluvia
        return capas

    def suceder(self, id: str, s, sucesos, t0: float) -> None:
        """Lo que pasa en el lugar: una puerta que se abre, un tren que llega o se va, la hora de su reloj."""
        c = self.c
        for cuando, que, dato in sucesos:
            if que == "puerta":
                va = 0.24 if dato == "abre" else 1
                c.at(f'tl.fromTo("#{id}-hoja",{{scaleX:{1 if dato == "abre" else .24},svgOrigin:"0 0"}},{{scaleX:{va},duration:.7,ease:"power2.inOut",immediateRender:false}},{cuando:.4f});')
            elif que == "tren":
                if dato == "llega":
                    c.at(f'tl.set("#{id}-tren",{{x:3900}},{t0:.4f});')
                    c.at(f'tl.fromTo("#{id}-tren",{{x:3900}},{{x:0,duration:3.4,ease:"power2.out",immediateRender:false}},{cuando:.4f});')
                    # Parado, abre la puerta y su luz cae en el andén.
                    abre = f'duration:.7,ease:"power2.inOut",immediateRender:false}},{cuando + 3.4:.4f});'
                    c.at(f'tl.fromTo("#{id}-hojaa",{{x:0}},{{x:-92,{abre}')
                    c.at(f'tl.fromTo("#{id}-hojab",{{x:0}},{{x:92,{abre}')
                    c.at(f'tl.fromTo("#{id}-umbral",{{opacity:0}},{{opacity:1,{abre}')
                else:
                    c.at(f'tl.fromTo("#{id}-tren",{{x:0}},{{x:-3900,duration:4.6,ease:"power2.in",immediateRender:false}},{cuando:.4f});')
            elif que == "luces":
                # La lámpara se apaga (o se enciende) y con ella el cuarto.
                on, off = ("opacity:1", "brightness(1)"), ("opacity:0", "brightness(.74)")
                de, a = (on, off) if dato == "apaga" else (off, on)
                luces = f'#{id} [fill*="{id}luz)"],#{id} [fill*="{id}haz)"]'
                c.at(f"tl.fromTo('{luces}',{{{de[0]}}},{{{a[0]},duration:.12,ease:\"none\",immediateRender:false}},{cuando:.4f});")
                c.at(f'tl.fromTo("#{id} .nr-plano",{{filter:"{de[1]}"}},{{filter:"{a[1]}",duration:.16,ease:"none",immediateRender:false}},{cuando:.4f});')
            elif que == "hora":
                h, mi = (int(x) for x in dato.split(":"))
                ox = {"deposito": "2420 470", "estacion": "1700 670"}.get(s.nombre if hasattr(s, "nombre") else "", "")
                if ox:
                    c.at(f'tl.set("#{id}-hora",{{rotation:{(h % 12 + mi / 60) * 30:.1f},svgOrigin:"{ox}"}},{t0:.4f});')
                    c.at(f'tl.set("#{id}-minuto",{{rotation:{mi * 6},svgOrigin:"{ox}"}},{t0:.4f});')

    def tramo(self, i: int, t: Tramo) -> None:
        c, id = self.c, f"m{i}"
        if t.tipo == "llamada":
            return self.llamada(i, t)
        z = 10 + 2 * i
        otra_luz = self.con_otra_luz(t)
        dentro = self.escenario(t, id, t.en, t.luz, t.gente, t.tomas, t.t0, t.hasta, sucesos=t.sucesos, lluvia=t.lluvia, sobre=t.sobre, semilla=zlib.crc32(t.en.encode()) % 91,
                                reloj=next((self.plan.relojes[k] for k in t.escenas if k in self.plan.relojes), None), borde=self.m.v, vuelta=t.vuelta, persiana=otra_luz == 3)
        if otra_luz:
            dentro += f'<div class="nr-visita v{otra_luz}"></div>'
        cap = c.clip(t.t0, t.hasta, dentro + ('<div class="nr-memoria"></div>' if t.tipo == "recuerdo" else ""), z, pieza="adorno", cls=f"{c.capa}{' nr-recuerdo' if t.tipo == 'recuerdo' else ''}")
        for j, (nombre, g) in enumerate(t.gente.items()):
            self.actuar(f"{id}g{j}", nombre, g, t)
        tarda = self.plan._tarda(t)
        if t.entra in ("funde", "pasa"):
            c.at(f'tl.fromTo("#{cap}",{{opacity:0}},{{opacity:1,duration:{tarda},ease:"sine.inOut",immediateRender:false}},{fr(t.t0):.4f});')
        elif t.entra == "cortina":
            c.at(f'tl.fromTo("#{cap}",{{clipPath:"inset(0% 0% 0% 100%)"}},{{clipPath:"inset(0% 0% 0% 0%)",duration:{tarda},ease:"power3.inOut",immediateRender:false}},{fr(t.t0):.4f});')
        if t.entra == "pasa" and i:
            # Las dos horas del mismo sitio, con la misma cámara: solo cambia la luz.
            previo = self.plan.tramos[i - 1]
            viejos = [(f"m{i - 1}p{j}", p) for j, p in enumerate(self.profundidades(previo))]
            viejos += [(f"m{i - 1}persiana", sitios.PARED)] if self.con_otra_luz(previo) == 3 else []
            if previo.en == t.en and viejos:
                self.mover_camara(viejos, [{**t.tomas[0], "t1": t.t0 + PASA, "como": "corte"}])
        self.enfocar(i, t)

    def con_otra_luz(self, t: Tramo) -> int:
        """La luz con que se ve un sitio al que se vuelve (`nr-visita` de mundo.css); 0, la suya de siempre."""
        return t.visita if t.en in (*sitios.PARED_LIBRE, "deposito") and t.luz != "dia" else 0

    def profundidades(self, t: Tramo) -> list[float]:
        s = sitios.sitio(t.en, "x", self.tono, t.luz, 0)
        fuera = []
        for _, prof, _ in s.planos:
            if not fuera or fuera[-1] != prof:
                fuera.append(prof)
        return fuera

    def enfocar(self, i: int, t: Tramo) -> None:
        """El foco pasa a lo que va delante y vuelve; en el giro, el lugar entero toma el color de la historia."""
        c, id = self.c, f"m{i}"
        tapa = lambda k: self.plan.escenas[k]["trato"] in ("mensaje", "objeto", "cifra") and k not in self.plan.relojes  # noqa: E731
        for j, k in enumerate(t.escenas):
            e = self.plan.escenas[k]
            sigue = j + 1 < len(t.escenas) and tapa(t.escenas[j + 1])
            previa = j and tapa(t.escenas[j - 1])
            if tapa(k):
                de_lado = e["trato"] == "mensaje" and not self.m.v
                fuera = "blur(3px) brightness(.86)" if de_lado else "blur(11px) brightness(.62)"
                if j == 0 or previa:
                    c.at(f'tl.set("#{id}",{{filter:"{fuera}"}},{fr(e["t0"]):.4f});')
                else:
                    c.at(f'tl.fromTo("#{id}",{{filter:"blur(0px) brightness(1)"}},{{filter:"{fuera}",duration:.4,ease:"power2.out",immediateRender:false}},{fr(e["t0"]):.4f});')
                if not sigue and j + 1 < len(t.escenas):
                    c.at(f'tl.fromTo("#{id}",{{filter:"{fuera}"}},{{filter:"blur(0px) brightness(1)",duration:.35,ease:"power2.out",immediateRender:false}},{fr(e["t1"]):.4f});')
                    c.at(f'tl.set("#{id}",{{filter:"none"}},{fr(e["t1"]) + .36:.4f});')
            elif e["trato"] == "giro":
                c.at(f'tl.set("#{id}",{{filter:"grayscale(1) contrast(1.25) brightness({1.5 if t.luz == "noche" else 1.1})"}},{fr(e["t0"]):.4f});')
                c.at(f'tl.set("#{id}",{{filter:"none"}},{fr(e["t1"]):.4f});')

    def llamada(self, i: int, t: Tramo) -> None:
        """Dos sitios a la vez: cada uno en su mitad, con quien habla en ella."""
        c, u, e = self.c, self.m.u, self.plan.escenas[t.k]
        lados = quienes(e)
        html = []
        for j, q in enumerate(lados):
            en, luz = q.get("en") or t.en, q.get("luz") or t.luz
            _, puestos, _ = sitios.puntos(en)
            donde = q.get("donde") or puesto_libre(en, set())
            x, y, _, pose = puestos[donde]
            hace = q.get("hace") or ("telefono_sentado" if pose == "sentado" else "telefono")
            gente_ = {q["es"]: {"actos": [{"que": "esta", "t": t.t0, "x": x, "y": y, "mira": 1 if j == 0 else -1, "hace": hace, "lleva": "telefono"}], "cosas": ["telefono"]}}
            foco = (540 * u, (470 + 640 * j) * u) if self.m.v else ((500 + 920 * j) * u, 440 * u)
            z = (1.5 if self.m.v else 1.42) * u
            alto = 480 * gente.TALLAS[self.datos["mundo"]["personajes"][q["es"]].get("talla") or "adulto"]
            toma = {"t": t.t0, "t1": t.hasta, "x": x + (90 if j == 0 else -90), "y": y - alto + gente.POSES[hace]["y"], "z": z, "foco": foco, "plano": "medio", "como": "corte", "k": t.k}
            # El corte entre las dos mitades va en diagonal, con su filete.
            if self.m.v:
                recorte = f'polygon(0 0,100% 0,100% {(800 - 40) * u:.0f}px,0 {(800 + 40) * u:.0f}px)' if j == 0 else f'polygon(0 {(800 + 48) * u:.0f}px,100% {(800 - 32) * u:.0f}px,100% 100%,0 100%)'
            else:
                recorte = f'polygon(0 0,{(960 + 50) * u:.0f}px 0,{(960 - 50) * u:.0f}px 100%,0 100%)' if j == 0 else f'polygon({(960 + 60) * u:.0f}px 0,100% 0,100% 100%,{(960 - 40) * u:.0f}px 100%)'
            falso = Tramo(t.k, e, en, luz, "sitio")
            falso.hasta = t.hasta
            html.append(self.escenario(falso, f"m{i}{'ab'[j]}", en, luz, gente_, [toma], t.t0, t.hasta, f' style="clip-path:{recorte}"', semilla=zlib.crc32(en.encode()) % 91))
            self.actuar(f"m{i}{'ab'[j]}g0", q["es"], gente_[q["es"]], falso)
        cap = c.clip(t.t0, t.hasta, f'<div class="nr-partida"></div>{"".join(html)}', 10 + 2 * i, pieza="adorno")
        eje = "y" if self.m.v else "x"
        for j, s in enumerate((-1, 1)):
            c.at(f'tl.fromTo("#m{i}{"ab"[j]}",{{{eje}:{s * 90 * u:.0f},opacity:.0}},{{{eje}:0,opacity:1,duration:.42,ease:"power3.out",immediateRender:false}},{fr(t.t0):.4f});')
        return cap

    # ---- lo que va encima
    def texto_en(self, k, e, t0, t1, frase, medida, clase, sitio, entra=True, pieza="texto", z=1520) -> None:
        an, tam, renglones = medida
        letra = antes.letra_de(frase, tam, an, self.m.em, renglones) or math.ceil(tam * .7)
        tid = self.c.uid("t")
        self.c.clip(t0, t1, f'<div class="nr-caja {clase} t-{self.tono}" style="{sitio}"><div id="{tid}" style="font-size:{letra}px;max-width:{an + 6:.0f}px"{caja(an, tam, self.m.fuente, renglones)}>{esc(frase)}</div></div>', z, pieza=pieza)
        if entra:
            self.c.at(f'tl.fromTo("#{tid}",{{y:{34 * self.m.u:.0f},opacity:0}},{{y:0,opacity:1,duration:.45,ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        if t1 < self.c.dur - .1:
            self.c.at(f'tl.to("#{tid}",{{opacity:0,duration:.22,ease:"sine.in"}},{fr(t1) - .24:.4f});')

    def lado_texto(self, abajo: bool = False) -> str:
        x, y, an, al = self.m.texto
        return f"left:{x:.0f}px;top:{y:.0f}px;width:{an:.0f}px;height:{al:.0f}px;" + ("justify-content:flex-end" if abajo else "justify-content:center")

    def sombra(self, t0: float, t1: float, clase: str = "") -> None:
        """La base sobre la que se lee un texto: oscurece solo su lado."""
        sid = self.c.uid("s")
        self.c.clip(t0, t1, f'<div class="nr-base {clase} {"v" if self.m.v else "h"}" id="{sid}"></div>', 1500, pieza="velo")
        if t0 > 0:
            self.c.at(f'tl.fromTo("#{sid}",{{opacity:0}},{{opacity:1,duration:.4,ease:"sine.out",immediateRender:false}},{fr(t0):.4f});')
        if t1 < self.c.dur - .1:
            self.c.at(f'tl.to("#{sid}",{{opacity:0,duration:.3,ease:"sine.in"}},{fr(t1) - .31:.4f});')

    def rotulo_de(self, k: int, e: dict) -> None:
        """Dónde y cuándo estamos: entra con la escena y se va cuando ya se leyó."""
        texto = str(e.get("rotulo") or "").strip()
        if not texto:
            return
        t0 = e["t0"] + (GANCHO if k == 0 and self.plan.con_gancho() else 0.25)
        t1 = min(self.cola(e), t0 + max(2.6, len(texto) * .085))
        if t1 - t0 < 1.0:
            return
        an, tam, renglones = self.m.rotulo
        letra = antes.letra_de(texto, tam, an, self.m.em, renglones) or math.ceil(tam * .7)
        u, rid = self.m.u, self.c.uid("r")
        lugar = f"left:{100 * u:.0f}px;top:{(250 if self.m.v else 84) * u:.0f}px"
        self.c.clip(t0, t1, f'<div class="hn-rotulo t-{self.tono}" style="{lugar}"><div id="{rid}" style="font-size:{letra}px;max-width:{an + 80 * u:.0f}px;box-sizing:border-box"'
                    f'{caja(an, tam, self.m.fuente, renglones)}>{esc(texto)}</div></div>', 1530, pieza="texto")
        self.c.at(f'tl.fromTo("#{rid}",{{clipPath:"inset(0% 100% 0% 0%)",x:-24}},{{clipPath:"inset(0% -20% -30% -5%)",x:0,duration:.5,ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        self.c.at(f'tl.to("#{rid}",{{opacity:0,duration:.25,ease:"sine.in"}},{fr(t1) - .26:.4f});')

    def objeto_de(self, k: int, e: dict, t: Tramo, suyos: list) -> None:
        """Lo que importa, de cerca: en la mesa o en las manos de alguien, con el lugar detrás fuera de foco."""
        if suyos:
            return super().objeto(k, e, 520, suyos)
        c, m, u, v = self.c, self.m, self.m.u, self.m.v
        t0, t1 = e["t0"], self.cola(e)
        p = paleta.de(self.tono, t.luz)
        id = c.uid("o")
        dibujo, vivos = cosas.cosa(e["dibujo"], id, p)
        lado = (730 if v else 660) * u
        abre = k == 0 and self.plan.con_gancho()  # al lado del título, no debajo
        base = (1230 if v and abre else 1090 if v else 800) * u
        x, y = (m.w - lado) / 2 + (0 if v or not abre else 400 * u), base - lado * cosas.BASE / 700
        en_manos = e.get("manos")
        cam, ent = c.uid("cam"), c.uid("e")
        if en_manos:
            col = {**gente.colores(self.datos["mundo"]["personajes"][en_manos], p)}
            tras, delante = cosas.manos(col, p)
            cuerpo = f'<g>{tras}{dibujo}{delante}</g>'
            suelo = ""
        else:
            cuerpo = elip(350, cosas.BASE + 6, 300, 26, p["sombra"], .38) + dibujo
            suelo = (f'<div class="nr-mesa" style="top:{base - 96 * u:.0f}px;background:linear-gradient(180deg,{paleta.mezcla(p["madera"], p["luz"], .28)},{p["madera"]} 14%,{paleta.mezcla(p["madera"], p["sombra"], .62)})"></div>')
        halo = f'<div class="nr-halo" style="left:{x - lado * .35:.0f}px;top:{y - lado * .3:.0f}px;width:{lado * 1.7:.0f}px;height:{lado * 1.5:.0f}px;background:radial-gradient(ellipse,{p["luz"]},transparent 66%)"></div>'
        c.clip(t0, t1, f'<div class="nr-cam" id="{cam}">{halo}<div class="nr-cam" id="{ent}">{suelo}<svg class="nr-cosa" viewBox="0 0 700 700" style="left:{x:.0f}px;top:{y:.0f}px;width:{lado:.0f}px;height:{lado:.0f}px" '
               f'xmlns="http://www.w3.org/2000/svg">{cuerpo}</svg></div></div>', 520, pieza="adorno")
        c.at(f'tl.fromTo("#{cam}",{{scale:1,transformOrigin:"50% {46 if v else 44}%"}},{{scale:{1 + .018 * min(6, t1 - t0):.3f},duration:{t1 - t0:.4f},ease:"none",immediateRender:false}},{fr(t0):.4f});')
        if k:
            de_corte = t.escenas[0] == k  # tras un corte ya está ahí: si entrara, el primer cuadro saldría vacío
            baja = 90 if de_corte else 420 if en_manos else 260
            c.at(f'tl.fromTo("#{ent}",{{y:{baja * u:.0f},opacity:{int(de_corte)}}},{{y:0,opacity:1,duration:.5,ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        self.vivos(vivos, t0, t1)

    def mensaje_de(self, k: int, e: dict, t: Tramo) -> None:
        """Los mensajes, en el teléfono de quien los lee: cada globo llega en su palabra."""
        if e.get("papel"):
            return self.nota_de(k, e, t)
        c, m, u = self.c, self.m, self.m.u
        t0, t1 = e["t0"], self.cola(e)
        an, tam, renglones = m.globo
        ancho, arriba, abajo = m.tel
        alto = max(m.alto_chat(e["mensajes"]), (760 if m.v else 640) * u)
        izq = (m.w - ancho) / 2 - (20 * u if m.v else 0) if m.v else 1130 * u
        y = arriba + max(0.0, (abajo - arriba - alto) / 2)
        globos, ids, previo = [], [], None
        for g in e["mensajes"]:
            desde = fr(t0 + .25 if previo is None else previo + .5)
            if g["de"] == "otro" and g["t"] - desde >= .5:
                pid = c.uid("p")
                globos.append(f'<div class="nr-b otro hn-escribe" id="{pid}" style="display:none"><i></i><i></i><i></i></div>')
                c.at(f'tl.set("#{pid}",{{display:"flex"}},{desde:.4f});')
                c.at(f'tl.set("#{pid}",{{display:"none"}},{fr(g["t"]):.4f});')
                for q in range(int((g["t"] - desde) / .3)):
                    c.at(f'tl.set("#{pid} i",{{opacity:.35}},{fr(desde + q * .3):.4f});')
                    c.at(f'tl.set("#{pid} i:nth-child({q % 3 + 1})",{{opacity:1}},{fr(desde + q * .3) + .001:.4f});')
            previo = g["t"]
            bid = c.uid("b")
            ids.append((bid, g))
            letra = antes.letra_de(g["texto"], tam, an, EM[m.voz], renglones) or math.ceil(tam * .7)
            globos.append(f'<div class="nr-b {g["de"]}" id="{bid}" style="font-size:{letra}px;display:none"{caja(an, tam, m.voz, renglones)}>{esc(g["texto"])}</div>')
        nombre = antes.letra_de(e["con"], 42 * u, ancho - 210 * u, EM[m.voz], 1) or round(30 * u)
        tid, eid = c.uid("tel"), c.uid("e")
        c.clip(t0, t1, f'<div class="nr-cam" id="{tid}"><div class="nr-tel" id="{eid}" style="left:{izq:.0f}px;top:{y:.0f}px;width:{ancho:.0f}px;height:{alto:.0f}px"><div class="nr-tel-cab"><span>{esc(e["con"].strip()[:1].upper())}</span>'
               f'<div style="font-size:{nombre}px"{caja(ancho - 210 * u, 42 * u, m.voz)}>{esc(e["con"])}</div></div><div class="nr-tel-lista">{"".join(globos)}</div></div></div>', 540, pieza="tarjeta")
        c.at(f'tl.fromTo("#{tid}",{{scale:1,rotation:-.6,transformOrigin:"50% 60%"}},{{scale:1.035,rotation:.5,force3D:true,duration:{t1 - t0:.4f},ease:"none",immediateRender:false}},{fr(t0):.4f});')
        if k:
            c.at(f'tl.fromTo("#{eid}",{{y:{m.h - y:.0f},rotation:5}},{{y:0,rotation:0,duration:.5,ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        for bid, g in ids:
            c.at(f'tl.set("#{bid}",{{display:"block"}},{fr(g["t"]):.4f});')
            if k or g["t"] > e["t0"]:
                c.at(f'tl.fromTo("#{bid}",{{scale:.7,opacity:0}},{{scale:1,opacity:1,duration:.26,ease:"back.out(1.5)",immediateRender:false}},{fr(g["t"]):.4f});')

    def nota_de(self, k: int, e: dict, t: Tramo) -> None:
        """Lo escrito a mano: una hoja doblada que se abre."""
        c, m, u = self.c, self.m, self.m.u
        t0, t1 = e["t0"], self.cola(e)
        an, tam, renglones = m.nota
        texto = e["mensajes"][0]["texto"].strip()
        letra = antes.letra_de(texto, tam, an, m.em, renglones) or math.ceil(tam * .7)
        ancho, alto = an + 150 * u, (760 if m.v else 640) * u
        x, y = (m.w - ancho) / 2, m.arriba + (m.abajo - m.arriba - alto) / 2
        cam, hoja_, tid = c.uid("cam"), c.uid("n"), c.uid("t")
        c.clip(t0, t1, f'<div class="nr-cam" id="{cam}"><div class="nr-nota" id="{hoja_}" style="left:{x:.0f}px;top:{y:.0f}px;width:{ancho:.0f}px;height:{alto:.0f}px"><b></b><div id="{tid}" style="font-size:{letra}px;max-width:{an + 6:.0f}px"'
               f'{caja(an, tam, m.fuente, renglones)}>{esc(texto)}</div></div></div>', 540, pieza="tarjeta")
        c.at(f'tl.fromTo("#{cam}",{{scale:1,rotation:-1.4,transformOrigin:"50% 45%"}},{{scale:1.06,rotation:-.4,force3D:true,duration:{t1 - t0:.4f},ease:"none",immediateRender:false}},{fr(t0):.4f});')
        if k:
            c.at(f'tl.fromTo("#{hoja_}",{{scaleY:.06,opacity:0}},{{scaleY:1,opacity:1,duration:.5,ease:"back.out(1.2)",immediateRender:false}},{fr(t0):.4f});')

    def cifra_de(self, k: int, e: dict, t: Tramo) -> None:
        """Una fecha, una hora, una suma o un número, en la cosa que los dice: un calendario que se deshoja, un reloj que llega, un recibo que sale."""
        c, m, u, v = self.c, self.m, self.m.u, self.m.v
        t0, t1 = e["t0"], self.cola(e)
        fo, texto = antes.forma_de(e), str(e["cifra"]).strip()
        if k in self.plan.relojes:
            return self.reloj_de(k, e, t)
        an, tam, fuente = m.cifra(texto, fo)
        if fo == "reloj":
            fuente, an = m.voz, 560 * u
            tam = min(150 * u, an / (EM[m.voz] * len(texto)))
        numero = f'<div class="n" style="font-size:{int(tam)}px"{caja(an, int(tam), fuente)}>{esc(texto)}</div>'
        arriba = str(e.get("arriba") or "").strip()
        tam_a = {"calendario": 62, "reloj": 46, "recibo": 46, "numero": 62}[fo] * u
        fuente_a = m.voz if fo in ("reloj", "recibo") else m.fuente
        letra_a = antes.letra_de(arriba, tam_a, 560 * u, EM[fuente_a], 1) or math.ceil(tam_a * .7)
        alto_ = f'<div class="arriba" style="font-size:{letra_a}px"{caja(560 * u, tam_a, fuente_a)}>{esc(arriba)}</div>' if arriba else ""
        pie = str(e.get("pie") or "").strip()
        an_p, tam_p, n_p = (m.pie[0] if v else 760 * u), m.pie[1], 3
        letra_p = antes.letra_de(pie, tam_p, an_p, m.em, n_p) or math.ceil(tam_p * .7)
        abajo = f'<div class="pie" style="font-size:{letra_p}px;max-width:{an_p:.0f}px"{caja(an_p, tam_p, m.fuente, n_p)}>{esc(pie)}</div>' if pie else ""
        p = paleta.de(self.tono, "dia")
        fid, cam = c.uid("f"), c.uid("cam")
        medida = f"width:{600 * u:.0f}px;height:{(600 if v else 520) * u:.0f}px"
        if fo == "calendario":
            hojas = "".join(f'<div class="nr-hoja suelta" id="{fid}h{j}" style="{medida}"><div class="arriba" style="font-size:{letra_a}px">&nbsp;</div><b></b></div>' for j in range(3))
            cuerpo = f'<div class="nr-taco" style="{medida}"><div class="nr-hoja" id="{fid}" style="{medida}">{alto_}{numero}</div>{hojas}</div>'
        elif fo == "reloj":
            lado = (560 if v else 470) * u
            marcas = "".join(grupo(rect(344, 40, 12, 46 if j % 3 == 0 else 24, p["oscuro"], 5), mover=f"rotate({j * 30} 350 350)") for j in range(12))
            cara = (f'<svg viewBox="0 0 700 700" width="{lado:.0f}" height="{lado:.0f}" xmlns="http://www.w3.org/2000/svg"><circle cx="350" cy="350" r="340" fill="{p["acento"]}"/><circle cx="350" cy="350" r="304" fill="{p["papel"]}"/>{marcas}'
                    + grupo(rect(337, 170, 26, 206, p["sombra"], 13), f"{fid}-hora") + grupo(rect(341, 84, 18, 292, p["sombra"], 9), f"{fid}-minuto") + f'<circle cx="350" cy="350" r="26" fill="{p["acento2"]}"/></svg>')
            cuerpo = f'<div class="nr-reloj" id="{fid}">{cara}{alto_}{numero}</div>'
            hh, mi = hora_de(texto) or (12, 0)
            a, b = (hh % 12 + mi / 60) * 30, mi * 6
            gira = min(1.3, (t1 - t0) * .6)
            c.at(f'tl.fromTo("#{fid}-hora",{{rotation:{a - 100:.1f},svgOrigin:"350 350"}},{{rotation:{a:.1f},duration:{gira:.3f},ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
            c.at(f'tl.fromTo("#{fid}-minuto",{{rotation:{b - 1200:.1f},svgOrigin:"350 350"}},{{rotation:{b:.1f},duration:{gira:.3f},ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        elif fo == "recibo":
            cuerpo = f'<div class="nr-ranura"><div class="hn-recibo" id="{fid}" style="width:{746 * u:.0f}px">{alto_}<div class="raya"></div>{numero}<div class="raya"></div><div class="barras"></div></div></div>'
        else:
            cuerpo = f'<div class="nr-numero" id="{fid}">{alto_}{numero}<i></i></div>'
        sitio = f"left:0;right:0;top:{m.arriba:.0f}px;height:{m.abajo - m.arriba:.0f}px" if v else f"left:{90 * u:.0f}px;width:{860 * u:.0f}px;top:{60 * u:.0f}px;height:{800 * u:.0f}px"
        c.clip(t0, t1, f'<div class="nr-cam" id="{cam}"><div class="nr-cifra t-{self.tono}" style="{sitio}">{cuerpo}{abajo}</div></div>', 540, pieza="tarjeta")
        c.at(f'tl.fromTo("#{cam}",{{scale:1,transformOrigin:"50% 45%"}},{{scale:{1 + .012 * min(6, t1 - t0):.3f},force3D:true,duration:{t1 - t0:.4f},ease:"none",immediateRender:false}},{fr(t0):.4f});')
        if fo == "calendario":
            for j in range(3):
                c.at(f'tl.fromTo("#{fid}h{2 - j}",{{y:0,rotation:0,opacity:1}},{{y:{-560 * u:.0f},x:{(260 + 90 * j) * u:.0f},rotation:{26 + 9 * j},opacity:0,duration:.55,ease:"power2.in",immediateRender:false}},{fr(t0) + .12 + j * .24:.4f});')
        if k:
            de = {"calendario": "y:60,opacity:0", "reloj": "scale:.86,opacity:0", "recibo": f"y:{-760 * u:.0f}", "numero": "scale:1.35,opacity:0"}[fo]
            al = {"calendario": "y:0,opacity:1", "reloj": "scale:1,opacity:1", "recibo": "y:0", "numero": "scale:1,opacity:1"}[fo]
            que = f"#{cam} .nr-taco" if fo == "calendario" else f"#{fid}"
            c.at(f'tl.fromTo("{que}",{{{de}}},{{{al},duration:{.9 if fo == "recibo" else .4},ease:"{"steps(9)" if fo == "recibo" else "power3.out"}",immediateRender:false}},{fr(t0):.4f});')
        if abajo:
            c.at(f'tl.fromTo("#{cam} .pie",{{y:30,opacity:0}},{{y:0,opacity:1,duration:.4,ease:"power2.out",immediateRender:false}},{fr(min(t0 + .9, max(t0, t1 - .5))):.4f});')

    def reloj_de(self, k: int, e: dict, t: Tramo) -> None:
        """La hora, en el reloj de la pared: las agujas corren hasta ella y la cifra se lee debajo."""
        c, m, u, v = self.c, self.m, self.m.u, self.m.v
        t0, t1, id = e["t0"], self.cola(e), f"m{self.plan.tramos.index(t)}"
        rx, ry, r = sitios.RELOJ_PROPIO.get(t.en) or self.plan.relojes[k]
        hh, mi = hora_de(e["cifra"]) or (12, 0)
        a, b, gira = (hh % 12 + mi / 60) * 30, mi * 6, min(1.3, (t1 - t0) * .6)
        for cual, de, fin in (("hora", a - 100, a), ("minuto", b - 1200, b)):
            c.at(f'tl.fromTo("#{id}-{cual}",{{rotation:{de:.1f},svgOrigin:"{n(rx)} {n(ry)}"}},{{rotation:{fin:.1f},duration:{gira:.3f},ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        texto, an = str(e["cifra"]).strip(), 640 * u
        tam = min(170 * u, an / (EM[m.voz] * len(texto)))
        z = next(x["z"] for x in t.tomas if x["plano"] == "reloj" and x["k"] == k)
        y = m.foco_reloj[1] + r * z + (30 if v else 10) * u
        fid = c.uid("f")
        arriba = str(e.get("arriba") or "").strip()
        tam_a = 52 * u
        letra_a = antes.letra_de(arriba, tam_a, 700 * u, EM[m.voz], 1) or math.ceil(tam_a * .7)
        alto_ = f'<div class="arriba" style="font-size:{letra_a}px"{caja(700 * u, tam_a, m.voz)}>{esc(arriba)}</div>' if arriba else ""
        c.clip(t0, t1, f'<div class="nr-cifra nr-hora t-{self.tono}" id="{fid}" style="left:0;right:0;top:{y:.0f}px">{alto_}<div class="n" style="font-size:{int(tam)}px"{caja(an, int(tam), m.voz)}>{esc(texto)}</div></div>', 540, pieza="tarjeta")
        c.at(f'tl.fromTo("#{fid}",{{y:{24 * u:.0f},opacity:0}},{{y:0,opacity:1,duration:.35,ease:"power2.out",immediateRender:false}},{fr(t0):.4f});')

    def giro_de(self, k: int, e: dict, t: Tramo) -> None:
        """La frase que lo cambia todo, al lado de a quien le cambia: el lugar entero toma el color de la historia."""
        c, t0, t1 = self.c, e["t0"], self.cola(e)
        vid = c.uid("g")
        hay = self.plan.toma_en(t, t0)["hay"]
        q = next((x for x in hay if x["es"] == e.get("mira")), hay[0] if hay else {})
        # Se abre algo por donde llega, o por donde mira, y la luz entra hasta él.
        por = q.get("entra") or ("derecha" if q and mirada(q, sitio_de(t.en, q, hay)[2]) > 0 else "izquierda")
        if t.vuelta:
            por = {"derecha": "izquierda", "izquierda": "derecha"}[por]
        lid = c.uid("g")
        c.clip(t0, t1, f'<div class="nr-tinte t-{self.tono}" id="{vid}"></div>', 699, pieza="velo", style="mix-blend-mode:multiply")
        c.clip(t0, t1, f'<div class="nr-entra {por}" id="{lid}"></div>', 700, pieza="velo", style="mix-blend-mode:screen")
        borde, lejos, pie = ("100%", "46%", "-12%") if por == "derecha" else ("0%", "54%", "112%")
        c.at(f'tl.fromTo("#{lid}",{{clipPath:"polygon({borde} 0%,{borde} 0%,{borde} 100%,{borde} 100%)"}},{{clipPath:"polygon({borde} 0%,{lejos} 0%,{pie} 100%,{borde} 100%)",duration:.75,ease:"power3.out",immediateRender:false}},{fr(t0):.4f});')
        c.clip(t0, t1, f'<div class="nr-tinte-base t-{self.tono} {"v" if self.m.v else "h"}"></div>', 701, pieza="velo")
        c.at(f'tl.fromTo("#{vid}",{{filter:"brightness(.42)"}},{{filter:"brightness(1)",duration:.7,ease:"power2.out",immediateRender:false}},{fr(t0):.4f});')
        an, tam, renglones = self.m.frase
        frase = e["frase"].strip()
        letra = antes.letra_de(frase, tam, an, self.m.em, renglones) or math.ceil(tam * .7)
        gid = c.uid("g")
        c.clip(t0, t1, f'<div class="nr-caja nr-frase t-{self.tono}" style="{self.lado_texto()}"><div id="{gid}" style="font-size:{letra}px;max-width:{an + 6:.0f}px"{caja(an, tam, self.m.fuente, renglones)}>{esc(frase)}</div></div>', 1520, pieza="texto")
        c.at(f'tl.fromTo("#{gid}",{{scale:1.16,opacity:0,transformOrigin:"0% 50%"}},{{scale:1,opacity:1,duration:.34,ease:"expo.out",immediateRender:false}},{fr(t0):.4f});')

    def capitulo_de(self, k: int, e: dict, cual: int) -> None:
        """El nombre del capítulo sobre su primer lugar, sin parar la historia."""
        u, m = self.m.u, self.m
        t0, t1 = e["t0"] + .35, min(e["t0"] + 3.9, self.cola(e))
        self.sombra(e["t0"], t1, "abajo" if not m.v else "")
        an, tam, renglones = m.titulo
        letra = antes.letra_de(e["titulo"], tam, an, m.em, renglones) or math.ceil(tam * .7)
        a, b = self.c.uid("t"), self.c.uid("t")
        sitio = self.lado_texto() if m.v else f"left:{110 * u:.0f}px;top:{430 * u:.0f}px;width:{an:.0f}px;height:{380 * u:.0f}px;justify-content:flex-end"
        self.c.clip(t0, t1, f'<div class="nr-caja nr-capitulo t-{self.tono}" style="{sitio}"><p id="{a}" style="font-size:{44 * u:.0f}px"{caja(an, 44 * u, m.voz)}>Capítulo {cual}</p>'
                    f'<div id="{b}" style="font-size:{letra}px;max-width:{an + 6:.0f}px"{caja(an, tam, m.fuente, renglones)}>{esc(e["titulo"])}</div></div>', 1520, pieza="texto")
        for id, en in ((a, 0), (b, .1)):
            self.c.at(f'tl.fromTo("#{id}",{{y:{40 * u:.0f},opacity:0}},{{y:0,opacity:1,duration:.5,ease:"power3.out",immediateRender:false}},{fr(t0 + en):.4f});')
            self.c.at(f'tl.to("#{id}",{{opacity:0,duration:.25,ease:"sine.in"}},{fr(t1) - .27:.4f});')

    def abrir(self) -> None:
        """El título sobre la primera imagen, desde el primer cuadro, y si es ficción, que se sepa."""
        d, m, u = self.datos, self.m, self.m.u
        ficcion = d.get("origen") == "ficcion"
        # Se va con la imagen que titula, no encima de la siguiente.
        cortes = [c["t"] for i, t in enumerate(self.plan.tramos) for j, c in enumerate(t.tomas) if (i or j) and (j == 0 or c["como"] == "corte")]
        t1 = next((c for c in cortes if 2.2 <= c < GANCHO + .4), GANCHO)
        if self.plan.con_gancho():
            self.sombra(0, t1)
            an, tam, renglones = m.gancho
            texto = str(d.get("gancho") or d["portada_titulo"]).strip()
            letra = antes.letra_de(texto, tam, an, m.em, renglones) or math.ceil(tam * .7)
            g = self.c.uid("t")
            self.c.clip(0, t1, f'<div class="nr-caja nr-gancho t-{self.tono}" style="{self.lado_texto()}"><i id="{g}r"></i><div id="{g}" style="font-size:{letra}px;max-width:{an + 6:.0f}px"{caja(an, tam, m.fuente, renglones)}>{esc(texto)}</div></div>', 1520, pieza="texto")
            self.c.at(f'tl.fromTo("#{g}",{{x:0}},{{x:{14 * u:.0f},force3D:true,duration:{t1:.2f},ease:"none"}},0);')
            self.c.at(f'tl.fromTo("#{g}r",{{scaleX:.25,transformOrigin:"0% 50%"}},{{scaleX:1,duration:.9,ease:"power3.out"}},0);')
            self.c.at(f'tl.to("#{g},#{g}r",{{opacity:0,duration:.25,ease:"sine.in"}},{fr(t1) - .26:.4f});')
        if ficcion:
            self.ficcion(0, t1 + 1.6)

    def ficcion(self, t0: float, t1: float) -> None:
        u, m = self.m.u, self.m
        id = self.c.uid("t")
        self.c.clip(t0, t1, f'<div class="nr-ficcion {"v" if m.v else "h"}"><span id="{id}" style="font-size:{38 * u:.0f}px"{caja(560 * u, 38 * u, m.voz)}>{DICE_FICCION}</span></div>', 1540, pieza="texto")
        if t0:
            self.c.at(f'tl.fromTo("#{id}",{{opacity:0}},{{opacity:1,duration:.4,immediateRender:false}},{fr(t0):.4f});')
        if t1 < self.c.dur - .1:
            self.c.at(f'tl.to("#{id}",{{opacity:0,duration:.3}},{fr(t1) - .32:.4f});')

    def cerrar(self) -> None:
        """La última imagen se queda: su frase, si la lleva, y otra vez que es ficción."""
        fin, t0 = self.c.dur, self.plan.total - .1
        texto = str(self.datos.get("cierre") or "").strip()
        ultima = self.plan.escenas[-1]
        if texto and ultima["trato"] not in ("giro", "cifra", "mensaje"):
            self.sombra(t0, fin)
            an, tam, renglones = self.m.frase
            self.texto_en(len(self.plan.escenas), ultima, t0, fin, texto, (an, tam * .82, renglones), "nr-cierre", self.lado_texto())
        if self.datos.get("origen") == "ficcion":
            self.ficcion(max(t0, 0), fin)

    # ---- todo junto
    def escribir_todo(self, archivos: list[list[Path]], proyecto: Path, duracion) -> None:
        c, plan = self.c, self.plan
        material, c.huecos = con_huecos(proyecto, plan.escenas, lambda e: e.get("palabra") or "", es_local, archivos)
        suyos = [[(antes.a_public(proyecto, Path(a), k, j), item, duracion(a) if es_clip(item) else 0.0) for j, (a, item) in enumerate(zip(archivos[k], material[k]))] for k in range(len(plan.escenas))]
        for i, t in enumerate(plan.tramos):
            if t.tipo == "material":
                for k in t.escenas:
                    e = plan.escenas[k]
                    luz = '<div class="hn-contraluz"></div>' if e["trato"] == "persona" else ""
                    self.material(k, {**e, "t1": t.hasta if k == t.escenas[-1] else e["t1"]}, 10 + 2 * i, suyos[k], luz)
            else:
                self.tramo(i, t)
        cap = 0
        for k, e in enumerate(plan.escenas):
            t, trato = plan.de[k], e["trato"]
            nombre = TRATOS[trato] + (f": {e['titulo']}" if trato == "capitulo" else "")
            c.escena(f"{k + 1}. {nombre}", e["t0"], c.dur if k == len(plan.escenas) - 1 else e["t1"])
            if trato == "objeto" and t.tipo != "material":
                self.objeto_de(k, e, t, suyos[k])
            elif trato == "mensaje":
                self.mensaje_de(k, e, t)
            elif trato == "cifra":
                self.cifra_de(k, e, t)
            elif trato == "giro":
                self.giro_de(k, e, t)
            elif trato == "capitulo":
                cap += 1
                self.capitulo_de(k, e, cap)
            self.rotulo_de(k, e)
        self.c.clip(0, c.dur, f'<div class="nr-ambiente t-{self.tono}"></div>', 1400, pieza="velo")
        self.abrir()
        self.cerrar()


# ------------------------------------------------------------------ los subtítulos

def estilo_de_voz(tono: str, ancho: int, alto: int) -> tuple[dict, int]:
    """Cómo se parten los subtítulos: tres palabras en vertical, hasta siete en horizontal, medidas con su letra."""
    v = alto > ancho
    medir = ancho - (200 if v else 560)
    letra = min(ancho, alto) * (0.085 if v else 0.056)
    return {**ESTILOS["varela"], "archivo": GRUESA.get(VOZ[tono][1], VOZ[tono][1]), "palabras": 3 if v else 7, "tam_v": letra / medir, "tam_h": letra / medir}, medir


def subtitulos(c: Comp, lineas: list, tono: str, z: int = 2000) -> None:
    """Lo que se dice, siempre en el mismo sitio. La palabra que suena va del color de la historia."""
    _, medir = estilo_de_voz(tono, c.ancho, c.alto)
    v = c.alto > c.ancho
    letra = round(min(c.ancho, c.alto) * (0.085 if v else 0.056))
    abajo = round(c.alto * (0.24 if v else 0.072))
    for g in lineas:
        palabras = palabras_vistas(g)
        if palabras[-1][1] - palabras[0][0] < 1 / c.fps:
            continue
        partes = []
        for a, b, t in palabras:
            wid = c.uid("w")
            partes.append(f'<span class="w" id="{wid}">{esc(t)}</span>')
            c.at(f'tl.set("#{wid}",{{className:"w on"}},{fr(a):.4f});')
            c.at(f'tl.set("#{wid}",{{className:"w"}},{fr(b):.4f});')
        c.clip(palabras[0][0], palabras[-1][1], f'<div class="nr-voz" style="bottom:{abajo}px;font-size:{letra}px"{caja(medir - 120, letra, "Inter" if VOZ[tono][1] in GRUESA else VOZ[tono][2])}>{" ".join(partes)}</div>', z, pieza="subtitulo")


def css_del_tono(tono: str) -> str:
    """Las letras y los colores del tono, delante de `escenas.css` y `mundo.css`."""
    base = antes.css_del_tono(tono).split(":root{", 1)[1]
    caras = "".join(f'@font-face{{font-family:"{f}";src:url("fonts/{a}") format("truetype");font-display:block}}\n' for f, a in fuentes_de(tono).items() if not f.endswith(" gruesa"))
    if VOZ[tono][1] in GRUESA:
        caras += f'@font-face{{font-family:"{VOZ[tono][0]}";src:url("fonts/{GRUESA[VOZ[tono][1]]}") format("truetype");font-weight:700;font-display:block}}\n'
    base = re.sub(r'--hn-letra-voz:"[^"]*"', f'--hn-letra-voz:"{VOZ[tono][0]}"', base)
    p = paleta.de(tono, "dia")
    return caras + ":root{" + "".join(f"--nr-{k}:{p[k]};" for k in ("acento", "acento2", "luz", "papel", "sombra", "oscuro", "claro")) + base


def armar(plan: Plan, archivos: list[list[Path]], proyecto: Path, duracion=lambda _: 10.0, subs: list | None = None, sonido: dict | None = None,
          audio: str | None = "sonido.wav") -> None:
    """`src/edicion.json` entero, desde el plan."""
    datos, proyecto = plan.datos, Path(proyecto)
    c = Comp(plan.dur, plan.w, plan.h, editables=True, cid="reddit")
    # Los planos del lugar se pintan de una vez: cada uno en su propia capa del navegador, el render tarda el triple. Lo que
    # se mueve despacio con letras (el teléfono, la nota, el título) sí lleva la suya, para que las letras no tiemblen.
    c.pre.append("gsap.config({force3D:false});")
    r = Relato(c, datos, plan)
    r.escribir_todo(archivos, proyecto, duracion)
    if datos.get("post"):
        medida, renglones = (plan.w, plan.h), None
        if plan.w > plan.h:
            escala, renglones = antes.escala_del_post(str(datos["post"].get("titulo") or ""), plan.w, plan.h)
            medida = (round(1920 * escala) + 1, round(1920 * escala))
        tarjeta_reddit(c, datos["post"], *medida, t_salida=antes.T_POST, z=1600, renglones=renglones)
    subtitulos(c, subs or [], datos["tono"])
    c.css += [css_del_tono(datos["tono"]), *((AQUI.parent / "assets" / f).read_text(encoding="utf-8") for f in ("escenas.css", "mundo.css"))]
    aqui = Path.cwd()
    os.chdir(proyecto)  # Comp.write busca el sonido en public/, desde la raíz del proyecto
    try:
        c.write("src/edicion.json", tokens=AQUI.parent / "assets" / "tokens.css", audio=audio, title=datos["portada_titulo"], sonido=sonido)
    finally:
        os.chdir(aqui)
    # Por esta marca `final.py` sabe que se dibuja por partes.
    edicion = proyecto / "src" / "edicion.json"
    guardar_json(edicion, {**json.loads(edicion.read_text(encoding="utf-8")), "mundo": True}, salto=False)
