"""analisis.py — de las escenas de un análisis, ya con sus segundos, a la edición entera (`src/edicion.json`).

El agente dice qué se ve en cada palabra; aquí se decide lo demás: dónde va cada cosa en cada formato, cómo entra, cómo se
pasa a la escena siguiente y qué suena. Todo pasa en la misma mesa, con su lugar detrás (`maqueta.py`): los papeles, desde arriba, y
lo que se cuenta o se paga, en maquetas vistas de frente. Cada escena con un hecho enseña su número y su fuente (`Toma.franja` o
`Toma.sello`), y el mismo hecho lleva el mismo número en todo el video. La de una imagen genérica
(`ilustra`) va sin ellos.

    armar(escenas_t, archivos, proyecto, leido, total, subs, sonido)   →  src/edicion.json
    cues_de(escenas_t, leido)                                          →  los efectos, con su segundo
    no_caben(leido)                                                    →  los textos que no entran en su sitio, sin escribir nada

Cada escena son varias capas del contrato (`video-base/scripts/comp.py`): la mesa con sus papeles y su cámara; las fotos, cada una su
material; y las letras, siempre en capas editables con la caja donde caben (`data-caja`).
Los videos de antes, con sus fotos y sus titulares, los arma `director.py`.
"""
import hashlib
import itertools
import math
import os
import re
import shutil
import sys
from pathlib import Path
from types import SimpleNamespace

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(AQUI))  # al final: hacer.py importa este
sys.path.append(str(SKILL / "scripts"))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
from bancos import es_local  # noqa: E402
from comp import FPS, Comp, esc, fr  # noqa: E402
from declaracion import EM, caja, con_huecos, marca_de  # noqa: E402
from hechos import numeros  # noqa: E402
from mapa import Mapa  # noqa: E402
from maqueta import LUGARES, UNIDADES, Taller, mezcla  # noqa: E402
import medidas  # noqa: E402
from medidas import cabe, mide  # noqa: E402
from momentos import palabras_de  # noqa: E402
import objetos  # noqa: E402
from revisar import CAUSAS, FORMATOS, archivos_de, hechos_de, textos_de, tratamiento_de, trozos  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_vistas  # noqa: E402

CUADRO = 1 / FPS
# Lo que tarda la cámara en ir de una prueba a la siguiente, y desde cuándo entra lo suyo.
PASA, ENTRA = 14 * CUADRO, 9 * CUADRO
# Lo que la cámara se queda mirando lo mismo, en segundos, antes de ir a otra cosa.
QUIETA = 3.2
# La letra más chica de un cuadro, en px: la que aún se lee en un teléfono.
MINIMA = 40
# Hasta cuántas unidades de una promesa se dibujan una a una; con más, una barra.
CELDAS = 60

# Lo que Hermit escribe por su cuenta, en el idioma del video. Lo demás lo escribe el agente. Todo se cambia en el Editor.
ROTULOS = {
    "es": {"prueba": "PRUEBA", "pruebas": "PRUEBAS", "acusacion": "ACUSACIÓN", "claro": "En claro",
           "decide": "DECIDE", "paga": "PAGA", "recibe": "RECIBE", "prometido": "PROMETIDO", "hecho": "HECHO", "contexto": "EL CONTEXTO",
           "version": "LA OTRA VERSIÓN", "sin_respuesta": "NO CONTESTÓ", "datos": "LO QUE DICEN LOS DATOS",
           "capitulo": "CAPÍTULO", "y": "y", "su_cifra": "SU CIFRA", "inventado": "Mapa inventado",
           "corrientes": "Sin descontar la inflación", "constantes": "Descontada la inflación, a precios de {}", "porcentaje": "Porcentaje {}"},
    "en": {"prueba": "EVIDENCE", "pruebas": "EVIDENCE", "acusacion": "ALLEGATION", "claro": "In plain words",
           "decide": "WHO DECIDES", "paga": "WHO PAYS", "recibe": "WHO RECEIVES", "prometido": "PROMISED", "hecho": "DONE", "contexto": "THE CONTEXT",
           "version": "THE OTHER SIDE", "sin_respuesta": "NO REPLY", "datos": "WHAT THE DATA SAYS",
           "capitulo": "CHAPTER", "y": "and", "su_cifra": "THEIR FIGURE", "inventado": "Invented map",
           "corrientes": "Not adjusted for inflation", "constantes": "Adjusted for inflation: {} prices", "porcentaje": "Percent {}"},
}


def es_generica(e: dict) -> bool:
    """La escena cuya imagen no es la del hecho (`ilustra`): no lleva número ni fuente encima, que la harían pasar por la prueba."""
    return bool((e.get("foto") or {}).get("ilustra"))


def numeracion(escenas: list[dict]) -> dict[str, int]:
    """El número de cada prueba: el orden en que su hecho sale con él en pantalla por primera vez."""
    fuera: dict[str, int] = {}
    for e in (e for e in escenas if not es_generica(e)):
        for h in hechos_de(e):
            fuera.setdefault(h, len(fuera) + 1)
    return fuera


def de_donde(fuente: str) -> str:
    """Lo que va antes de la dirección de una fuente: su nombre, la página y la fecha."""
    return re.split(r"\s+[—–]\s+|\s+-\s+(?=https?:)|\s*https?://", fuente)[0].strip(" ,.;")


# Hacia dónde se corre un encuadre para no cortar nada, de lo más cerca a lo más lejos.
CORRE = sorted(((40 * a, 40 * b) for a in range(-7, 8) for b in range(-4, 5)), key=lambda p: math.hypot(*p))


class Toma:
    """Una escena mientras se arma: su tramo, su altura en la pila, su hueco libre y lo que se repite en los tratamientos."""

    def __init__(self, c: Comp, leido: dict, k: int, e: dict, sale: float, van: dict, huecos: list | None = None):
        self.c, self.k, self.e, self.d, self.van = c, k, e, e[tratamiento_de(e)], van
        self.hechos, self.causas, self.huecos = leido["hechos"], leido.get("causas") or {}, huecos or [None, None]
        self.ancho, self.alto = FORMATOS[leido["formato"]]
        self.v = leido["formato"] == "vertical"
        self.a = leido["datos"]["aspecto"]
        self.diseno, self.color = aspecto.DISENOS[self.a["diseno"]], aspecto.COLORES[self.a["color"]]
        # El color de los sellos y los subrayados, sobre papel.
        self.marca = self.color["acento" if aspecto.es_claro(self.color["fondo"]) else "reves-acento"]
        self.idioma = leido["datos"].get("idioma") or "es"
        self.r = ROTULOS[self.idioma]
        self.t0, self.t1, self.sale = fr(e["t0"]), fr(e["t1"]), fr(sale)
        self.dura = self.t1 - self.t0
        self.z = 10 + k * 20
        # La última vista de la mesa (`cenital` o `frente`) y la primera, y si su papel ya lleva el número de la prueba (`sello`).
        self.vista, self.abre, self.lleva_sello = "", "", False
        # Donde va lo de la escena: (x, y, ancho, alto). La franja de la prueba se queda con su parte.
        self.sitio = (70, 220, 900, 1070) if self.v else (96, 64, 1728, 800)
        # Las tarjetas con letras que lleva la cámara, (x, y, ancho, alto, desde, hasta), y hasta dónde llega lo que va quieto arriba.
        self.cajas, self.techo = [], 0.0
        self.quien = f"escena {k + 1} («{e.get('palabra', '')}»)"

    def golpe(self, j: int, si_no: float) -> float:
        """Cuándo entra la parte `j`, contado desde la escena: en su `palabra` o, sin ella, `si_no`."""
        t = self.e["golpes"][j] if j < len(self.e.get("golpes") or []) else None
        return min(self.dura, max(0.0, t - self.t0)) if t is not None else min(si_no, max(0.0, self.dura * 0.7))

    # ---- las letras

    def pila(self, letras: list[tuple], w: float, h: float) -> tuple[str, list[str], float]:
        """Unas letras, una debajo de otra, en `w` por `h`: (su HTML, sus ids, lo que ocupan de alto). Si no caben, bajan todas a la vez.
        Cada una es (clase, texto, tamaño, renglones) y, si quiere, un diccionario: `titulo` (con la letra de los títulos), `aire` (lo
        que deja arriba), `borde` (lo que su caja le quita al ancho y suma al alto), `dentro` (el HTML, si lleva marcas) y `alto`."""
        letras = [(*x, {})[:5] for x in letras if x[1]]
        for paso in range(13):
            factor, total, hechas, malas = 1 - paso * 0.05, 0.0, [], []
            for clase, texto, tam, renglones, o in letras:
                fuente = self.diseno["titulo" if o.get("titulo") else "texto"]
                mayus = bool(o.get("titulo") and self.diseno["mayus"]) or bool(o.get("mayus"))
                ancho_letra = w - (o.get("borde") or (0, 0))[0]
                alto = o.get("alto") or (self.diseno["alto"] if o.get("titulo") else 1.24)
                quiere = max(MINIMA, round(tam * factor))
                t, r, entra = cabe(texto.upper() if mayus else texto, ancho_letra * 0.97, quiere, aspecto.FUENTES[fuente][2], renglones, MINIMA / quiere)
                malas += [] if entra else [texto]
                total += len(r) * t * alto + o.get("aire", 0) + (o.get("borde") or (0, 0))[1]
                hechas.append((clase, texto, t, tam, renglones, fuente, mayus, ancho_letra, alto, o))
            if not malas and total <= h + 1:
                break
        else:
            self.van["no_caben"].append(f"{self.quien}: no cabe «{max(malas or [x[1] for x in letras], key=len)[:60]}» en este formato y diseño: acórtalo")
        fuera, ids = [], []
        for clase, texto, t, tam, renglones, fuente, mayus, ancho_letra, alto, o in hechas:
            i = self.c.uid("t")
            ids.append(i)
            fuera.append(f'<div class="{"po-letra-titulo" if o.get("titulo") else "po-letra-texto"}{" po-mayus" if mayus else ""} {clase}" id="{i}" '
                         f'style="font-size:{t}px;line-height:{alto};max-width:{round(ancho_letra + (o.get("borde") or (0, 0))[0])}px;margin-top:{o.get("aire", 0)}px"'
                         f'{caja(ancho_letra, max(tam, MINIMA), aspecto.FUENTES[fuente][1], renglones)}>{o.get("dentro") or esc(texto)}</div>')
        return "".join(fuera), ids, total

    def letras(self, letras: list[tuple], x: float, y: float, w: float, h: float, z: int = 6, clase: str = "", medio: bool = False,
               pieza: str = "tarjeta", centro: bool = False, abajo: bool = False, desde: float = 0) -> list[str]:
        """Unas letras en su sitio, una capa editable. Devuelve sus ids, para que entren."""
        html, ids, _ = self.pila(letras, w, h)
        justo = "center" if medio else "flex-end" if abajo else "flex-start"
        self.capa(f'<div class="po-columna {clase}" style="justify-content:{justo}{";align-items:center;text-align:center" if centro else ""}">{html}</div>',
                  z, pieza, x, y, w, h, desde=desde)
        return ids

    def capa(self, html: str, z: int, pieza: str = "adorno", x: float = 0, y: float = 0, w: float | None = None, h: float | None = None,
             hueco: str | None = None, desde: float = 0) -> str:
        estilo = f"left:{round(x)}px;top:{round(y)}px;width:{round(self.ancho if w is None else w)}px;height:{round(self.alto if h is None else h)}px"
        return self.c.clip(self.t0 + desde, self.sale, html, self.z + z, pieza=pieza, style=estilo, hueco=hueco)

    # ---- el movimiento

    def a_(self, sel: str, desde: str, hasta: str, t: float, dura: float, curva: str = "power3.out") -> None:
        dura = max(CUADRO, min(dura, self.sale - self.t0 - t))
        self.c.at(f'tl.fromTo("{sel}",{{{desde}}},{{{hasta},duration:{dura:.4f},ease:"{curva}"}},{self.t0 + t:.4f});')

    def entran(self, ids: list[str], t: float = ENTRA, paso: float = 0.1) -> None:
        """Cómo aparecen las letras que van sobre el lugar."""
        if self.k == 0 and t <= ENTRA + 0.3:
            return  # el video abre con su primera escena ya puesta, no con un cuadro vacío
        for n, i in enumerate(ids):
            self.a_(f"#{i}", "y:34,opacity:0", "y:0,opacity:1", t + n * paso, 0.4)

    def llega(self, sel: str, t: float, giro: float = 0.0, n: int = 0) -> None:
        """Un papel que cae en la mesa, a la manera de su lugar, y se queda con su `giro`; `n` cambia de lado de uno a otro. Llega de
        arriba o de un lado, nunca de abajo: ahí está el subtítulo."""
        g, lado = giro * self.diseno["giro"], 1 if n % 2 == 0 else -1
        if self.k == 0 and t <= 0.4:
            return self.a_(sel, f"rotation:{g}", f"rotation:{g}", 0, 0.1)
        desde, dura, curva = {
            "desliza": (f"x:{lado * self.ancho * 0.75:.0f},y:{-self.alto * 0.7:.0f},scale:1.06,rotation:{g + lado * 14}", 0.6, "power3.out"),
            "encaja": (f"x:{lado * self.ancho * 1.05:.0f},y:0,scale:1,rotation:{g}", 0.5, "power4.out"),
            "baja": (f"x:0,y:{-self.alto:.0f},scale:1.25,rotation:{g + lado * 4}", 0.75, "power2.out"),
            "golpea": (f'x:0,y:0,scale:1.5,rotation:{g},transformOrigin:"50% 100%"', 0.24, "power3.in"),
            "cuelga": (f'x:0,y:{-self.alto * 0.4:.0f},scale:1.1,rotation:{g - lado * 20},transformOrigin:"50% 0%"', 0.6, "power3.out"),
        }[self.diseno["llega"]]
        self.a_(sel, desde, f"x:0,y:0,scale:1,rotation:{g}", t, dura, curva)
        # Hasta que llega no se ve, ni en el paso de una escena a otra; y no se posa a medio aparecer.
        self.a_(sel, "opacity:0", "opacity:1", t, 0.12 if self.diseno["llega"] in ("golpea", "cuelga") else CUADRO, "none")
        self.suena(t + dura * 0.35, "papel_1", 0.13)

    def suena(self, t: float, nombre: str, volumen: float) -> None:
        """Lo que suena con lo que se ve, en su segundo de la escena."""
        self.van["suena"].append((self.t0 + max(0.0, t), nombre, volumen))

    def cambio(self, antes: "Toma | None", suyas: list[dict], viejas: list[dict]) -> None:
        """De la prueba anterior a esta: la cámara va por la misma mesa, de un sitio a otro, o sube del papel a la maqueta. En la costura
        pasa por delante un objeto del lugar."""
        if antes is None:
            return
        dx, dy, objeto = self.diseno["cruza"]
        if antes.vista != self.abre:
            dx, dy = 0, 1 if self.abre == "frente" else -1
        ax, ay = dx * self.ancho, dy * self.alto
        curva = "power2.inOut"
        for c in viejas:
            if c["f1"] > round(self.t0 * FPS) and c["f0"] < round(self.t0 * FPS):
                self.a_(f"#{c['id']}", "x:0,y:0", f"x:{ax},y:{ay},immediateRender:false", 0, PASA, curva)
        for c in suyas:
            if c["f0"] <= round(self.t0 * FPS):
                self.a_(f"#{c['id']}", f"x:{-ax},y:{-ay}", "x:0,y:0", 0, PASA, curva)
        t, i = self.taller(), self.c.uid("cruza")
        w, h = (900, 1050) if self.v else (980, 900)
        x, y = (self.ancho - w) / 2, (self.alto - h) / 2 - (60 if self.v else 0)
        lejos = (self.ancho + w) / 2 + 60 if dx else (self.alto + h) / 2 + 60
        fuera = fr(self.t0 + PASA)
        self.c.clip(self.t0, fuera, f'<div class="po-cruza" id="{i}">{t.svg(w, h, objetos.cruza(t, objeto, w, h))}</div>', self.z + 18, pieza="adorno",
                    style=f"left:{x:.0f}px;top:{y:.0f}px;width:{w}px;height:{h}px")
        self.a_(f"#{i}", f"x:{-dx * lejos:.0f},y:{-dy * lejos:.0f},rotation:{-7 * (dx or dy)}", f"x:{dx * lejos:.0f},y:{dy * lejos:.0f},rotation:{5 * (dx or dy)}", 0, PASA, curva)
        self.suena(0.02, "papel_1", 0.11)

    # ---- la mesa, su cámara y su luz

    def taller(self) -> Taller:
        return Taller(self.c.uid, self.a)

    def mesa(self, vista: str, taller: Taller | None = None, dibujo: str = "", html: str = "", canto: float = 0, cosas: str = "", desde: float = 0, z: int = 0,
             pieza: str = "tarjeta") -> str:
        """La escena sobre la mesa, en una sola capa que lleva la cámara: el lugar, lo dibujado (`dibujo`) y los papeles con sus letras (`html`).
        Con `desde`, la cámara sube o baja hasta ella a media escena, y lo de antes sale del cuadro. Devuelve el id de lo que se mueve."""
        t = taller or self.taller()
        fondo = t.cenital(self.ancho, self.alto) + cosas if vista == "cenital" else t.frente(self.ancho, self.alto, canto, dibujo)
        i = self.c.uid("cam")
        antes = [c["id"] for c in self.c.els if c["z"] >= self.z] if desde else []
        capa = self.capa(f'<div class="po-cam" id="{i}">{t.svg(self.ancho, self.alto, fondo)}{html}</div>', z, pieza, desde=desde)
        if desde:
            baja = self.alto * (1 if vista == "frente" else -1)
            self.a_(f"#{capa}", f"y:{-baja}", "y:0", desde, 0.6, "power2.inOut")
            for c in antes:
                self.a_(f"#{c}", "y:0", f"y:{baja},immediateRender:false", desde, 0.6, "power2.inOut")
        self.abre, self.vista = self.abre or vista, vista
        return i

    def encima(self, html: str, z: int, pieza: str = "tarjeta", hueco: str | None = None, desde: float = 0) -> str:
        """Algo más en la mesa, en su propia capa y con la misma cámara: una foto, que el Editor cambia sola."""
        i = self.c.uid("cam")
        self.capa(f'<div class="po-cam" id="{i}">{html}</div>', z, pieza, hueco=hueco, desde=desde)
        return i

    def papel(self, x: float, y: float, w: float, h: float, html: str, clase: str = "", mas: str = "", margen: str = "") -> tuple[str, str]:
        """Una hoja con sus letras: (su HTML, su id)."""
        i = self.c.uid("papel")
        return (f'<div class="po-papel {clase}" id="{i}" style="left:{x:.0f}px;top:{y:.0f}px;width:{w:.0f}px;height:{h:.0f}px">{mas}'
                f'<div class="po-margen"{f" style={chr(34)}inset:{margen}{chr(34)}" if margen else ""}>{html}</div></div>', i)

    def dibujo(self, svg: str, x: float, y: float, w: float, h: float, taller: Taller | None = None, i: str = "", clase: str = "", giro: float = 0) -> str:
        """Algo dibujado, suelto entre los papeles, con su propio id para moverse."""
        t = taller or self.taller()
        return (f'<div class="po-cosa {clase}"{f" id={chr(34)}{i}{chr(34)}" if i else ""} style="left:{x:.0f}px;top:{y:.0f}px;width:{w:.0f}px;height:{h:.0f}px{f";transform:rotate({giro}deg)" if giro else ""}">'
                f'{t.svg(round(w), round(h), svg)}</div>')

    def mira(self, s: float, x: float, y: float, bajo: float | None = None, cima: float | None = None) -> tuple[float, float, float]:
        """Un encuadre a escala `s` hacia (x, y) en el que lo escrito hasta `bajo` no llega al subtítulo, ni lo que empieza en `cima`
        se mete debajo de la franja de la prueba. Si a esa escala no caben las dos cosas, se acerca menos."""
        limite, fy = (1340, self.alto * 0.4) if self.v else (935, self.alto * 0.46)
        franja = 335 if self.v else 155
        if bajo and cima:
            s = max(1.0, min(s, (limite - franja) / max(1, bajo - cima)))
        y = max(y, bajo - (limite - fy) / s) if bajo else y
        return s, x, min(y, cima + (fy - franja) / s) if cima else y

    def caja(self, x: float, y: float, w: float, h: float, desde: float = 0.0, hasta: float = math.inf) -> None:
        """Una tarjeta que, con la cámara quieta, se ve entera o no se ve (`entero`)."""
        self.cajas.append((x, y, w, h, desde, hasta))

    def encuadre(self, s: float, cx: float, cy: float) -> tuple[float, float]:
        """Dónde queda la mesa al mirar a (cx, cy) a escala `s`: nunca enseña lo de fuera de ella."""
        fx, fy = self.ancho / 2, self.alto * (0.4 if self.v else 0.46)
        return min(0.0, max(self.ancho * (1 - s), fx - s * cx)), min(0.0, max(self.alto * (1 - s), fy - s * cy))

    def entero(self, s: float, cx: float, cy: float, cajas: list[tuple]) -> bool:
        """Si en este encuadre cada tarjeta está entera o del todo fuera, y ninguna queda debajo del subtítulo ni de lo de arriba."""
        px, py = self.encuadre(s, cx, cy)
        sub0, sub1 = SUBTITULO["vertical" if self.v else "horizontal"]
        for x, y, w, h, *_ in cajas:
            a, b, c, d = px + s * x, py + s * y, px + s * (x + w), py + s * (y + h)
            if c <= 4 or a >= self.ancho - 4 or d <= self.techo - 40 or b >= self.alto - 4:
                continue
            if a < -4 or c > self.ancho + 4 or b < self.techo - 6 or d > self.alto + 4 or (d > sub0 and b < sub1):
                return False
        return True

    def ajusta(self, plano: tuple, hasta: float) -> tuple:
        """El plano (segundo, escala, x, y, lo que tarda) más parecido en el que nada se queda a medias hasta `hasta`, con lo que la cámara
        se acerca mientras tanto."""
        t, s, cx, cy, tarda = plano
        cajas = [c for c in self.cajas if c[4] < hasta - 0.2 and c[5] > t + tarda]
        for acerca in (1.03, 1.012, 1.0):
            for menos in range(26):
                z = s - 0.03 * menos if s - 0.03 * menos > 1.0 else 1.0
                for dx, dy in CORRE:
                    if self.entero(z, cx + dx, cy + dy, cajas) and self.entero(z * acerca, cx + dx, cy + dy, cajas):
                        return (t, z, cx + dx, cy + dy, tarda, acerca)
                if z == 1.0:
                    break
        self.van["no_caben"].append(f"{self.quien}: una tarjeta queda cortada o debajo del subtítulo en el segundo {t:.1f} de la escena: acorta sus textos")
        return (t, 1.0, cx, cy, tarda, 1.0)

    def camara(self, i: str | list[str], planos: list[tuple], detalles: list[tuple], hasta: float | None = None) -> None:
        """Los planos de una escena: (segundo, escala, x, y, lo que tarda en llegar). Entre uno y otro, la cámara apenas deriva; donde
        pasarían más de `QUIETA` segundos sin que mire a otra cosa, va a uno de los `detalles` (escala, x, y). `i`: lo que se mueve,
        o varios que se mueven a la vez."""
        curva, paso = self.diseno["camara"]
        planos = [(*p[:4], p[4] * paso) for p in planos]
        fin = hasta if hasta is not None else self.sale - self.t0
        van, n = [planos[0]], 0
        for sig in [*[p for p in planos[1:] if p[0] < fin - 0.7], (fin, None)]:
            while detalles and sig[0] - (van[-1][0] + van[-1][4]) > QUIETA + 0.9:
                t = van[-1][0] + van[-1][4] + QUIETA - 0.9
                van.append((t, *detalles[n % len(detalles)], 0.9 * paso))
                n += 1
            if sig[1] is not None:
                van.append(sig if sig[0] >= van[-1][0] + van[-1][4] else (van[-1][0] + van[-1][4], *sig[1:]))
        van = [self.ajusta(p, van[k + 1][0] if k + 1 < len(van) else fin) for k, p in enumerate(van)]

        def sitio(s: float, cx: float, cy: float) -> str:
            x, y = self.encuadre(s, cx, cy)
            return f"x:{x:.1f},y:{y:.1f},scale:{s:.4f}"

        t0, s0, x0, y0, _, d0 = van[0]
        for cam in [i] if isinstance(i, str) else i:
            esta, llego, acerca = (s0, x0, y0), t0, d0
            for k, (t, s, cx, cy, tarda, luego) in enumerate(van[1:] + [(fin, None, None, None, 0, 1.0)]):
                sigue = "" if k == 0 else ",immediateRender:false"
                deriva = (esta[0] * acerca, *esta[1:])
                if t > llego + CUADRO:
                    self.a_(f"#{cam}", sitio(*esta) + ',transformOrigin:"0 0"', sitio(*deriva) + sigue, llego, t - llego, "none")
                    sigue = ",immediateRender:false"
                if s is None:
                    break
                self.a_(f"#{cam}", sitio(*(deriva if t > llego + CUADRO else esta)) + ',transformOrigin:"0 0"', sitio(s, cx, cy) + sigue, t, tarda, curva)
                esta, llego, acerca = (s, cx, cy), t + tarda, luego

    def velo(self, hasta: float, desde: float = 0, z: int = 1) -> None:
        """La media luz de arriba, hasta las letras que acaban en `hasta`: el lugar se sigue viendo detrás."""
        self.capa(f'<div class="po-velo" style="height:{hasta + (150 if self.v else 80):.0f}px"></div>', z, desde=desde)

    def sello(self) -> str:
        """El número de la prueba, estampado en su papel: la fuente ya la dice él mismo."""
        nums = [self.van["numeros"][i] for i in dict.fromkeys(hechos_de(self.e)) if i in self.hechos]
        if not nums:
            return ""
        self.lleva_sello = True
        acusa = any(self.hechos[i].acusacion for i in hechos_de(self.e) if i in self.hechos)
        i = self.c.uid("sello")
        html = self.pila([("po-sello-num", f"{self.r['acusacion' if acusa else 'prueba']} {nums[0]}", 52, 1)], 330, 80)[0]
        self.a_(f"#{i}", "scale:2.2,opacity:0,rotation:-9", "scale:1,opacity:1,rotation:-9", 0.75, 0.22, "power3.in")
        self.suena(0.95, "sello_1", 0.16)
        return f'<div class="po-estampa" id="{i}">{html}</div>'

    def utiles(self, t: Taller, carpeta: bool = True) -> str:
        """Lo que hay siempre en la mesa de quien trabaja con papeles: una carpeta con lo que ya se vio, hacia el borde, y un lápiz."""
        s = ""
        if carpeta:
            # Fuera del subtítulo: debajo de él en vertical, a su izquierda en horizontal.
            cx, cy, w, h, g = (-150, 1610, 760, 560, -8) if self.v else (-430, 640, 620, 560, -7)
            s += f'<g transform="translate({cx} {cy}) rotate({g})">{objetos.cruza(t, self.diseno["cruza"][2], w, h)}</g>'
        x, y = (690, 1790) if self.v else (1560, 900)
        s += (f'<g transform="translate({x} {y}) rotate(-24)"><path d="M10 26H420L470 44L420 62H10Z" fill="#000" opacity="0.35"/><path fill="{self.color["acento"]}" d="M0 0H390V14H0Z"/><path fill="#000" opacity="0.18" d="M0 24H390V36H0Z"/>'
              f'<path fill="{self.color["acento"]}" d="M0 12H390V26H0Z"/><path fill="#e9c79a" d="M390 0L446 18L390 36Z"/><path fill="#1c1c20" d="M428 12L446 18L428 24Z"/><path fill="#c9ced3" d="M-26 0H0V36H-26Z"/><path fill="#d98a7c" d="M-52 2Q-58 18 -52 34H-26V2Z"/></g>')
        return s

    # ---- la franja de la prueba

    def de_quien(self, hs: list, ancho: float) -> str:
        """Lo que va junto al número, en un renglón: en qué va la acusación, si lo es, y de dónde sale, con todo lo que quepa. Si la escena
        ya enseña quién firma (un documento, una declaración), no se repite."""
        letra = aspecto.FUENTES[self.diseno["texto"]][2]
        va = " · ".join(dict.fromkeys(f"{CAUSAS[c][1][self.idioma]}, {fecha}" for c, fecha in (self.causas[q.id] for q in hs if q.id in self.causas)))
        dice = f" {' '.join(palabras_de(' · '.join(textos_de(self.d))))} "
        nuevos = [q for q in hs if f" {' '.join(palabras_de(q.nombre_de_fuente()))} " not in dice]
        nombres = list(dict.fromkeys(q.nombre_de_fuente() for q in nuevos))
        sin_fecha = " · ".join(dict.fromkeys(CAUSAS[self.causas[q.id][0]][1][self.idioma] for q in hs if q.id in self.causas))
        sin_dia = re.sub(r", \d{1,2} (?:de )?(?=\w+ (?:de )?\d{4})", ", ", va)
        cabe_en = lambda x: cabe(x, ancho * 0.97, 40, letra, 1, 1)[2]
        if not nombres:
            return next((p for p in (va, sin_dia) if cabe_en(p)), sin_fecha)
        prueba = []
        if len(nuevos) == 1 and nuevos[0].fuentes:
            entera = de_donde(nuevos[0].fuentes[0])
            prueba = [entera, f"{nombres[0]}, {entera.rsplit(', ', 1)[-1]}" if ", " in entera else entera]
        prueba += [" · ".join(nombres), *([f"{nombres[0]} · +{len(nombres) - 1}"] if len(nombres) > 1 else []), nombres[0]]
        # Un nombre que ni solo cabe se corta en una palabra: entero va en FUENTES.md.
        partes = nombres[0].split()
        prueba += [" ".join(partes[:n]).rstrip(",") + "…" for n in range(len(partes) - 1, 0, -1)]
        if va:
            prueba = [f"{va} · {p}" for p in prueba] + [va, sin_dia, sin_fecha]
        return next((p for p in prueba if cabe_en(p)), prueba[-1])

    def nota(self) -> str:
        """Lo que hace falta para leer bien una cuenta: de qué es el porcentaje y si se descontó la inflación."""
        p = self.d.get("precios")
        dice = [self.r["porcentaje"].format(self.d["de"]) if self.d.get("de") else "",
                "" if not p else self.r["corrientes"] if p == "corrientes" else self.r["constantes"].format(p)]
        return " · ".join(filter(None, dice))

    def franja(self) -> tuple[float, float, float, float]:
        """La prueba de esta escena: su número, de dónde sale, y cuántas van. Devuelve el sitio que queda para lo demás. Una escena sin
        hecho, la de una imagen genérica o el cierre, que numera los suyos, se quedan con todo."""
        x, y, w, h = self.sitio
        suyos = [i for i in hechos_de(self.e) if i in self.hechos]
        if not suyos or "cierre" in self.e or es_generica(self.e):
            return self.sitio
        hs = [self.hechos[i] for i in dict.fromkeys(suyos)]
        nums = [str(self.van["numeros"][i]) for i in dict.fromkeys(suyos)]
        acusa = any(q.acusacion for q in hs)
        cuales = nums[0] if len(nums) == 1 else f"{', '.join(nums[:-1])} {self.r['y']} {nums[-1]}"
        sello = f"{self.r['acusacion'] if acusa else self.r['prueba' if len(nums) == 1 else 'pruebas']} {cuales}"
        alto, tam_sello = (80, 44) if self.v else (76, 44)
        letra = self.diseno["texto"]
        t, _, _ = cabe(sello, w * 0.5, tam_sello, aspecto.FUENTES[letra][2], 1, MINIMA / tam_sello)
        ws = mide(sello, t, aspecto.FUENTES[letra][2]) * 1.03 + 44
        html = self.pila([("po-sello-letra", sello, tam_sello, 1)], ws, alto)[0]
        fuente = self.de_quien(hs, w - ws - 30)
        de = self.pila([("po-fuente", fuente, 40, 1)], w - ws - 30, alto)[0] if fuente else ""
        capa = self.capa(f'<div class="po-franja{" po-acusa" if acusa else ""}{"" if fuente else " po-sola"}"><div class="po-sello">{html}</div>{de}</div>', 7, "tarjeta",
                         x, y, w if fuente else ws, alto)
        self.techo = y + alto + 18
        total = len(self.van["numeros"])
        if total <= 16:
            llega = max(int(n) for n in nums)
            puntos = "".join(f'<i class="{"po-ya" if n < llega else ""}"></i>' for n in range(total))
            cuenta = self.c.uid("cuenta")
            self.capa(f'<div class="po-cuenta" id="{cuenta}">{puntos}</div>', 7, x=x, y=y + alto + 8, w=w, h=10)
            if self.k:
                self.a_(f"#{cuenta}", "opacity:0", "opacity:1", ENTRA, 0.3, "none")
        if self.k:
            self.a_(f"#{capa} .po-franja", 'clipPath:"inset(0% 100% 0% 0%)"', 'clipPath:"inset(-10% -1% -10% -1%)"', ENTRA, 0.45, "power2.out")
        return x, y + alto + 48, w, h - alto - 48

    def imagen(self, src: str, foco=None, n: int = 0) -> tuple[str, str]:
        x, y = foco or (0.5, 0.4)
        i = self.c.uid("img")
        return (f'<img id="{i}"{marca_de(self.huecos[n])} src="{esc(src)}" style="object-position:{x * 100:.0f}% {y * 100:.0f}%;'
                f'transform-origin:{x * 100:.0f}% {y * 100:.0f}%">', i)


def como_se_escribio(valor, o: Toma) -> str:
    """Un número de una gráfica como lo escribe su hecho («1.250,5» o «1,250.5»): cada país tiene su manera."""
    suyo = f"{abs(valor):g}" if abs(valor) < 1e6 else str(round(abs(valor)))
    for i in hechos_de(o.e):
        for crudo, v, _ in numeros(o.hechos[i].texto) if i in o.hechos else ():
            if v == numeros(suyo)[0][1]:
                return ("−" if valor < 0 else "") + crudo
    return ("−" if valor < 0 else "") + suyo


# ---------------------------------------------------------------------------------------------------------- los tratamientos


def documento(o: Toma, srcs: list[str]) -> None:
    """El papel en la mesa, con quién lo firma, su página y su fecha. Cuando la voz llega a la frase, la cámara entra en ella y la frase
    se levanta, grande y subrayada, dentro de la luz de la lámpara."""
    d = o.d
    t = max(1.3, min(o.dura * 0.6, o.e["t_cita"] - o.t0 - 0.3 if o.e.get("t_cita") else o.dura * 0.38))
    w = 900 if o.v else 1080
    x, y = (90, 250) if o.v else (420, 34)
    if srcs:
        return _original(o, srcs[0], t)
    a, z = d["texto"].split(d["marca"], 1)
    junto = lambda s, lado: " " if s[lado:lado + 1 or None].isspace() else ""
    raya = o.c.uid("m")
    dentro = ((f"<span>{esc(a.strip())}</span>{junto(a, -1)}" if a.strip() else "") + f'<span class="po-marca" id="{raya}">{esc(d["marca"])}</span>'
              + (f"{junto(z, 0)}<span>{esc(z.strip())}</span>" if z.strip() else ""))
    # Quién lo firma va al lado del sello; lo demás, a todo el ancho de la hoja.
    cabeza, _, ha = o.pila([("po-emisor", d["emisor"], 56 if o.v else 62, 3, {"titulo": True}), ("po-titulo-doc", d.get("titulo"), 44, 2, {"aire": 6})], w - 170 - 350, 330)
    cuerpo, _, hb = o.pila([("po-ficha-doc", f"{d['pagina']} · {d['fecha']}", 42, 1, {"aire": 8, "borde": (0, 30)}), ("po-texto-doc", d["texto"], 54, 9, {"aire": 18, "alto": 1.4, "dentro": dentro})], w - 170, (940 if o.v else 745) - ha)
    frase = y + 80 + ha + 100 + (hb - 100) * (len(a) + len(d["marca"]) / 2) / max(1, len(d["texto"]))
    o.a_(f"#{raya}", 'backgroundSize:"0% 0.14em"', 'backgroundSize:"100% 0.14em"', max(0.5, t - 0.2), 0.6, "power1.inOut")
    # La página acaba antes del subtítulo: ninguna de sus letras se cruza con él.
    h = 80 + ha + hb + 74
    html, papel = o.papel(x, y, w, h, cabeza + cuerpo, mas=o.sello())
    o.caja(x, y, w, h, 0.15, t)
    cam = o.mesa("cenital", cosas=o.utiles(o.taller()), html=f'<div class="po-papel po-debajo" style="left:{x + 26}px;top:{y + 14}px;width:{w}px;height:{h}px;transform:rotate(3.4deg)"></div>{html}')
    o.llega(f"#{papel}", 0.15, -2.2)
    cx = x + w / 2
    o.camara(cam, [(0, 1.0, cx, y + 420, 0), (0.9, 1.18 if o.v else 1.3, cx, y + h / 2, 0.9), (t, 1.9, cx, frase, 0.8)], [(1.0, cx, y + h / 2), (1.12, cx, y + h / 2)] if t > 5 else [(1.9, cx, frase + 40), (1.75, cx, frase)])
    _frase(o, d["marca"], d.get("claro"), t + 0.35)


def _frase(o: Toma, texto: str, claro: str | None, t: float) -> None:
    """La frase, recortada y grande en el charco de luz; y lo mismo en claro, en una nota."""
    sombra, tira, im = o.c.uid("sombra"), o.c.uid("tira"), o.c.uid("m")
    o.capa(f'<div class="po-penumbra" id="{sombra}" style="--po-luz-1:{66 if o.v else 78}%;--po-luz-2:{70 if o.v else 87}%;--po-luz-3:{0.6 if o.v else 0.98}"></div>', 4)
    o.a_(f"#{sombra}", "opacity:0", "opacity:1", max(0, t - 0.4), 0.5, "none")
    w, tope = (960, 700) if o.v else (1500, 520)
    html, _, alto = o.pila([("po-frase", texto, 104 if o.v else 112, 6 if o.v else 4, {"titulo": True, "alto": 1.24, "dentro": f'<span class="po-marca" id="{im}">{esc(texto)}</span>'})], w - 130, tope - 90)
    x, y = (o.ancho - w) / 2, (390 if o.v else 190) + (tope - alto - 90) / 2
    o.capa(f'<div class="po-tira" id="{tira}" style="height:{alto + 96:.0f}px"><div class="po-margen-tira">{html}</div></div>', 6, "tarjeta", x, y, w, alto + 96)
    o.a_(f"#{tira}", "scale:0.62,y:90,opacity:0,rotation:-3", f"scale:1,y:0,opacity:1,rotation:{-1.2 * o.diseno['giro']}", t, 0.55, "power3.out")
    o.suena(t + 0.05, "papel_1", 0.14)
    o.a_(f"#{im}", 'backgroundSize:"0% 0.13em"', 'backgroundSize:"100% 0.13em"', t + 0.45, min(1.2, max(0.4, o.dura - t - 0.8)), "power1.inOut")
    if claro and o.dura - t > 2:
        nota = o.c.uid("nota")
        html, _, na = o.pila([("po-claro", claro, 56, 3)], 620, 230)
        o.capa(f'<div class="po-nota" id="{nota}">{html}</div>', 7, "tarjeta", x + w - 700, y + alto + 70, 700, na + 64)
        cuando = min(o.dura - 1.2, t + 1.7)
        o.a_(f"#{nota}", "x:300,y:-120,opacity:0,rotation:9", f"x:0,y:0,opacity:1,rotation:{2.2 * o.diseno['giro']}", cuando, 0.45, "power3.out")
        o.suena(cuando + 0.15, "papel_1", 0.12)


def _original(o: Toma, src: str, t: float) -> None:
    """El documento de verdad, fotografiado, en la mesa: la cámara baja a su frase."""
    d, (zx, zy, zw, zh) = o.d, o.d["zona"]
    prop = o.van["proporcion"](src)
    # En vertical la página cabe entera encima del subtítulo; en horizontal, su pie se pierde en la sombra, y sus letras con él.
    w = min(900, 1060 * prop) if o.v else 980
    h = w / prop
    x, y = ((o.ancho - w) / 2, 270) if o.v else (470, 60)
    img, _ = o.imagen(src, (0.5, 0.5))
    papel = o.c.uid("papel")
    cam = o.mesa("cenital", cosas=o.utiles(o.taller()), html=
                 f'<div class="po-papel po-debajo" style="left:{x + 26}px;top:{y + 14}px;width:{w}px;height:{h:.0f}px;transform:rotate(3.4deg)"></div>'
                 f'<div class="po-papel" id="{papel}" style="left:{x}px;top:{y}px;width:{w}px;height:{h:.0f}px">{img}'
                 f'<i class="po-zona" style="left:{zx * 100:.1f}%;top:{zy * 100:.1f}%;width:{zw * 100:.1f}%;height:{zh * 100:.1f}%"></i>{o.sello()}</div>', pieza="material")
    o.llega(f"#{papel}", 0.15, -1.4)
    if o.v:
        o.caja(x, y, w, h, 0.15, t)
    else:
        o.capa('<div class="po-pie-oscuro"></div>', 3)
    cx, cy = x + w * (zx + zw / 2), y + h * (zy + zh / 2)
    o.camara(cam, [(0, 1.0, x + w / 2, y + 420, 0), (0.9, 1.14, x + w / 2, y + (h / 2 if o.v else 340), 0.9), (t, min(2.0, 0.92 * o.ancho / (w * zw)), cx, cy, 0.8)], [(1.4, cx, cy)])
    _frase(o, d["marca"], d.get("claro") or f"{d['emisor']}, {d['pagina']}, {d['fecha']}", t + 0.35)


def _primer_plano(o: Toma, taller: Taller, cual: str | None = None) -> str:
    """En vertical, lo que hay en la mesa por delante del subtítulo: de lo que se habla, en maqueta, o unos tomos. Nunca lleva letras."""
    if not o.v:
        return ""
    if cual:
        return "".join(taller.pon(cual, x, y, 430) for x, y in ((120, 1895), (560, 1925), (985, 1890)))
    tapas = (o.color["acento"], mezcla(o.color["mesa"], "#8a5a34", 0.5), mezcla(o.color["mesa"], "#3e5468", 0.6))
    s = ""
    for x, y0, n in ((-60, 1940, 3), (640, 1960, 2)):
        for k in range(n):
            c, w, y = tapas[(k + (x > 0)) % 3], 560 - 46 * k, y0 - 92 * k
            s += (f'<g transform="translate({x + 22 * k} 0)">' + (taller.sombra(w / 2, y, w * 0.9, 60) if not k else "") + f'<path fill="{mezcla(c, "#ffffff", 0.22)}" d="M0 {y - 88}l46 -26H{w + 40}L{w} {y - 88}Z"/>'
                  f'<path fill="{c}" d="M0 {y - 88}H{w}V{y}H0Z"/><path fill="#f3ead2" d="M{w} {y - 80}l40 -26v70L{w} {y - 8}Z"/><path fill="#000" opacity="0.18" d="M0 {y - 20}H{w}V{y}H0Z"/><path stroke="#e8cf94" stroke-width="7" d="M44 {y - 84}V{y - 4}M70 {y - 84}V{y - 4}M{w - 60} {y - 84}V{y - 4}"/></g>')
    return s


def _pie(cual: str, n: int, gw: float) -> float:
    """El aire entre una columna y su rótulo: el canto de las monedas y su sombra bajan más que un bloque."""
    return 20 if cual != "monedas" else 34 + min(gw / n * 0.94, 270) * 0.86 * 0.16


def _columnas(o: Toma, taller: Taller, serie: list[tuple[str, float, str]], sitio: tuple[float, float, float, float], cual: str, entra: list[float], tope: float,
              dice: list[float] | None = None) -> tuple[str, str, list[tuple[float, float]]]:
    """Las columnas de una cuenta, de pie en la mesa y desde cero: (el dibujo, sus letras, dónde acaba cada una). `tope` es lo que
    mide de alto el sitio entero; `dice`, cuándo sale el número de cada una, si no es al subir."""
    gx, top, gw, base = sitio
    n = len(serie)
    alto, bajo = max(0.0, tope, *(v for _, v, _ in serie)), min(0.0, *(v for _, v, _ in serie))
    ey = lambda v: top + (base - top) * (alto - v) / (alto - bajo)
    cero, paso, dib, html, puntas = ey(0), gw / n, "", "", []
    pie, letra = _pie(cual, n, gw), aspecto.FUENTES[o.diseno["texto"]][2]
    valores = [v for _, v, _ in serie]
    quien_ = range(n) if n <= 8 else []
    if n > 8:
        # Con muchas, solo el principio, el final, la más alta y la más baja llevan letras, si no se pisan.
        for j in dict.fromkeys((n - 1, 0, valores.index(max(valores)), valores.index(min(valores)))):
            if all(abs(j - q) * paso > 190 for q in quien_):
                quien_.append(j)
    if bajo < 0:
        dib += f'<path fill="{mezcla(taller.tabla, "#000000", 0.3)}" d="M{gx - 20:.0f} {cero:.0f}h{gw + 40:.0f}v16h{-gw - 40:.0f}Z"/>'
    for j, (rotulo, v, texto) in enumerate(serie):
        i, cx = o.c.uid("b"), gx + paso * (j + 0.5)
        w = min(paso * 0.94, 270)
        dib += f'<g transform="translate({cx:.0f} {cero:.0f})"><g id="{i}">{taller.sombra(0, 0, w * 0.9, 26)}{objetos.columna(taller, cual, w, cero - ey(v), j == n - 1, round(26 * abs(v) / max(alto, -bajo)))}</g></g>'
        t = entra[j]
        if t > 0.05:
            o.a_(f"#{i}", f'scaleY:0,transformOrigin:"50% {100 if v >= 0 else 0}%"', "scaleY:1", t, 0.7, "power2.out")
        o.suena(t + 0.1, "moneda_1" if cual == "monedas" else "madera_1", 0.1)
        puntas.append((cx, ey(v)))
        if j not in quien_:
            continue
        ancho = paso if n <= 8 else 200
        a = min(max(cx - ancho / 2, gx - 40), gx + gw + 40 - ancho)
        uno, ids, ha = o.pila([("po-dato", texto, 96 if n < 3 else 56 if n <= 5 else 48, 1, {"titulo": n < 3})], ancho, 120)
        dos, eje, hb = o.pila([("po-eje", rotulo, 46 if n < 3 else 42, 2 if n < 3 else 1)], ancho, 110)
        html += f'<div class="po-suelta" style="left:{a:.0f}px;top:{(ey(v) - ha - (34 if cual != "monedas" else 44) if v >= 0 else ey(v) + 10):.0f}px;width:{ancho:.0f}px">{uno}</div>'
        html += f'<div class="po-suelta" style="left:{a:.0f}px;top:{(cero if bajo == 0 else base + 50) + pie:.0f}px;width:{ancho:.0f}px">{dos}</div>'
        t = dice[j] - 0.4 if dice else t
        for dicho, tam, alto_, arr in ((texto, 96 if n < 3 else 56 if n <= 5 else 48, ha, ey(v) - ha - 34 if v >= 0 else ey(v) + 10), (rotulo, 46 if n < 3 else 42, hb, (cero if bajo == 0 else base + 50) + pie)):
            suyo = min(ancho, mide(dicho, tam, letra) * 1.08)
            o.caja(cx - suyo / 2 if a == cx - ancho / 2 else a, arr, suyo, alto_, max(0, t))
        if t > 0.05:
            o.a_(f"#{ids[0]}", "opacity:0,y:30", "opacity:1,y:0", t + 0.45, 0.25)
            o.a_(f"#{eje[0]}", "opacity:0", "opacity:1", max(0, t), 0.25, "none")
    return dib, html, puntas


def _de_que(o: Toma, dibujo: str | None = None) -> str:
    """De qué son las columnas: el dinero, de monedas; lo demás, de madera."""
    return "pilar" if dibujo in ("pilar", "puente") else "monedas" if o.d.get("precios") else "bloque"


def cifra(o: Toma, srcs: list[str]) -> None:
    """La cifra, y su cuenta de pie en la mesa, desde cero. Si el plan ponía una meta, su marca queda arriba, y lo que falta, en hueco."""
    d, meta = o.d, o.d.get("meta")
    serie = [(str(e), float(v), como_se_escribio(v, o)) for e, v in d["serie"]]
    x, y, w, _ = o.franja()
    letras = [("po-valor", d["valor"], 200 if o.v else 180, 1, {"titulo": True, "alto": 1.0}), ("po-que", d["que"], 54, 3 if o.v else 6, {"aire": 6}),
              ("po-de", d.get("unidad"), 40, 2, {"aire": 8}), ("po-de", o.nota(), 40, 3 if o.v else 5, {"aire": 8})]
    ancho = w if o.v else 590
    alto = o.pila(letras, ancho, 480 if o.v else 700)[2]
    # En vertical van quietas, arriba; en horizontal, en la mesa, y la cámara puede dejarlas para ir a las columnas.
    suyas, ids, _ = o.pila(letras, ancho, 480 if o.v else 700)
    if o.v:
        ids = o.letras(letras, x, y, ancho, alto + 10, clase="po-en-aire")
    o.entran(ids, ENTRA, 0.12)
    canto = 560 if o.v else 330
    sitio = (90, max(y + alto + 190, 740), 900, 1230) if o.v else (770, 330, 1070, 850)
    n, taller, s = len(serie), o.taller(), 1.04 if o.v else 1.06
    sitio = (*sitio[:3], sitio[3] + 20 - _pie(_de_que(o, d.get("dibujo")), n, sitio[2]))
    llega = min(2.4, o.dura * 0.4)
    entra = [0.35 + llega * j / n if o.k or j else 0.0 for j in range(n)]
    dib, html, puntas = _columnas(o, taller, serie, sitio, _de_que(o, d.get("dibujo")), entra, float(meta["valor"]) if meta else 0)
    fin = puntas[-1]
    planos = [(0, 1.0, o.ancho / 2, o.alto / 2, 0)]
    if meta:
        t = max(entra[-1] + 0.6, o.golpe(0, entra[-1] + 0.9))
        marca, hueco, ficha = o.c.uid("meta"), o.c.uid("hueco"), o.c.uid("ficha")
        my = sitio[1] + (sitio[3] - sitio[1]) * (1 - float(meta["valor"]) / max(float(meta["valor"]), *(v for _, v, _ in serie)))
        cuerda = o.color["reves-acento"] if taller.claro else o.color["vivo"]
        cw = min(270, sitio[2] / n * 0.94) * 0.74
        if fin[1] - my > 90:
            # Lo que falta para llegar, en hueco, sobre la última.
            dib += (f'<g id="{hueco}"><rect x="{fin[0] - cw / 2:.0f}" y="{my:.0f}" width="{cw:.0f}" height="{fin[1] - my - 100:.0f}" fill="{cuerda}" fill-opacity="0.16" stroke="{cuerda}" stroke-width="5" stroke-dasharray="16 14"/></g>')
            o.a_(f"#{hueco}", 'scaleY:0,transformOrigin:"50% 100%"', "scaleY:1", t + 0.3, 0.7, "power2.out")
        dib += f'<g id="{marca}"><path d="M{sitio[0] - 30:.0f} {my:.0f}H{sitio[0] + sitio[2] + 30:.0f}" stroke="#000" stroke-width="9" opacity="0.35" transform="translate(4 9)"/><path d="M{sitio[0] - 30:.0f} {my:.0f}H{sitio[0] + sitio[2] + 30:.0f}" stroke="{cuerda}" stroke-width="9"/></g>'
        o.a_(f"#{marca}", 'scaleX:0,transformOrigin:"0% 50%"', "scaleX:1", t, 0.45, "power2.out")
        letra, _, ha = o.pila([("po-actor", f"{como_se_escribio(meta['valor'], o)} {meta['que']}", 50, 2, {"titulo": True})], (620 if o.v else 560) - 56, 130)
        html += f'<div class="po-placa" id="{ficha}" style="left:{sitio[0] - 20:.0f}px;top:{my - ha - 56:.0f}px;width:{620 if o.v else 560}px;height:{ha + 40:.0f}px">{letra}</div>'
        o.caja(sitio[0] - 20, my - ha - 56, 620 if o.v else 560, ha + 40, t + 0.2)
        o.a_(f"#{ficha}", "y:-40,opacity:0", "y:0,opacity:1", t + 0.2, 0.35)
        o.suena(t, "madera_1", 0.12)
        planos.append((t - 0.2, 1.0, o.ancho / 2, o.alto / 2, 0.7))
        hasta = t
    else:
        hasta = o.dura
    # En horizontal, si caben, las columnas solas; si no, todo a la vez, que nunca se queda media letra en el borde.
    cerca = o.mira(1.55, 1330, sitio[3] - 150, sitio[3] + 75, min(b for _, b in puntas) - 110) if not o.v else None
    cerca = cerca if cerca and cerca[0] >= 1.45 else None
    if hasta > 3:
        planos.insert(1, (entra[0] + 0.5, *o.mira(s, puntas[0][0] if o.v else o.ancho / 2, o.alto / 2, sitio[3] + 75, None if o.v else y), 1.2))
        planos.insert(2, (entra[-1] + 0.1, *(cerca or o.mira(s, fin[0] if o.v else o.ancho / 2, o.alto / 2, sitio[3] + 75, None if o.v else y)), 1.0))
    delante = d.get("dibujo") if d.get("dibujo") in UNIDADES and d.get("dibujo") != "pilar" else None
    if not o.v:
        html += f'<div class="po-en-aire po-cosa" style="left:{x}px;top:{y}px;width:{ancho}px;height:{alto + 10:.0f}px">{suyas}</div>'
        o.caja(x, y, ancho * 0.97, alto)
    cam = o.mesa("frente", taller, dib + _primer_plano(o, taller, delante), html, canto=canto)
    o.camara(cam, planos, [o.mira(s, fin[0] if o.v else o.ancho / 2, fin[1] + 60, sitio[3] + 75, None if o.v else y), (1.0, o.ancho / 2, o.alto / 2)])
    if o.v:
        o.velo(y + alto)


def antes_despues(o: Toma, srcs: list[str]) -> None:
    """La misma medida dos veces, en dos columnas desde cero; o el mismo lugar, en dos fotos que caen en la mesa."""
    d = o.d
    x, y, w, _ = o.franja()
    cambia = o.golpe(0, max(0.9, o.dura * 0.4))
    tope = 260 if o.v else 180
    arriba = [("po-titulo", d.get("titulo"), 60, 2 if o.v else 1, {"titulo": True}), ("po-de", o.nota(), 40, 3, {"aire": 8})]
    alto = o.pila(arriba, w, tope)[2] if any(q[1] for q in arriba) else 0
    if alto:
        # El título va quieto: la cámara no lo mete debajo de la franja.
        o.entran(o.letras(arriba, x, y, w, alto + 10, clase="po-en-aire"))
        o.techo = y + alto
    if not srcs:
        taller = o.taller()
        serie = [(d[k]["rotulo"], _mide(d[k]["valor"]), d[k]["valor"]) for k in ("antes", "despues")]
        sitio = (70, max(y + alto + 170, 640), 940, 1190) if o.v else (90, max(y + alto + 160, 340), 1060, 815)
        sitio = (*sitio[:3], sitio[3] + 20 - _pie(_de_que(o), 2, sitio[2]))
        fondo = taller.pon(d["maqueta"], *((800, 760, 520) if o.v else (1500, 740, 720))) if d.get("maqueta") else ""
        dib, html, puntas = _columnas(o, taller, serie, sitio, _de_que(o), [0.0, 0.3] if not o.k else [0.35, cambia], 0, [0.0 if not o.k else 0.35, cambia])
        if d.get("cambio"):
            i = o.c.uid("ficha")
            letra, _, ha = o.pila([("po-actor", d["cambio"], 54, 2, {"titulo": True})], 360, 130)
            cx = sitio[0] + sitio[2] / 4
            html += f'<div class="po-placa" id="{i}" style="left:{cx - 200:.0f}px;top:{max(o.techo + 8, puntas[0][1] - ha - 225):.0f}px;width:416px;height:{ha + 40:.0f}px">{letra}</div>'
            o.caja(cx - 200, max(o.techo + 8, puntas[0][1] - ha - 225), 416, ha + 40, cambia + 0.6)
            o.a_(f"#{i}", "y:-60,opacity:0", "y:0,opacity:1", cambia + 0.6, 0.35)
        arr = sitio[1] - 100
        cam = o.mesa("frente", taller, fondo + dib + _primer_plano(o, taller), html, canto=560 if o.v else 330)
        o.camara(cam, [(0, *o.mira(1.1, o.ancho * 0.44, sitio[3] - 220, sitio[3] + 90, arr), 0), (max(0.3, cambia - 0.1), 1.0, o.ancho / 2, o.alto / 2, 0.8),
                       (cambia + 2.2, *o.mira(1.2, puntas[1][0], (puntas[1][1] + sitio[3]) / 2, sitio[3] + 90, arr), 0.9)], [(1.0, o.ancho / 2, o.alto / 2), o.mira(1.12, puntas[1][0], sitio[3] - 300, sitio[3] + 90, arr)])
        o.velo(y + alto if alto else 320) if o.v else None
        return
    # Dos copias en papel, cada una con su pie.
    cams, sitios = [o.mesa("cenital", cosas=o.utiles(o.taller()))], []
    y0 = y + alto + 16
    for n, k in enumerate(("antes", "despues")):
        ph = ((1335 - y0) / 2 - 10) if o.v else min(640, 900 - y0)
        s = (90, y0 + n * (ph + 20), 900, ph) if o.v else (96 + n * 880, y0, 848, ph)
        sitios.append(s)
        img, i = o.imagen(srcs[n], n=n)
        copia, t = o.c.uid("copia"), 0.1 if n == 0 else cambia
        cams.append(o.encima(f'<div class="po-copia" id="{copia}" style="left:{s[0]:.0f}px;top:{s[1]:.0f}px;width:{s[2]:.0f}px;height:{s[3]:.0f}px"><div class="po-imagen">{img}</div></div>', 3 + n, "material", o.huecos[n], desde=0 if n == 0 else max(0, t - 0.05)))
        o.llega(f"#{copia}", t, -1.6 if n == 0 else 1.6, n)
        o.caja(*s, t)
        pie, ids, _ = o.pila([("po-pie", d[k]["rotulo"], 50, 1, {"titulo": True})], s[2] - 60, 80)
        cams.append(o.encima(f'<div class="po-suelta po-del-pie" style="left:{s[0] + 30:.0f}px;top:{s[1] + s[3] - 84:.0f}px;width:{s[2] - 60:.0f}px">{pie}</div>', 5 + n, desde=0 if n == 0 else max(0, t - 0.05)))
        if o.k or n:
            o.a_(f"#{ids[0]}", "opacity:0", "opacity:1", t + 0.5, 0.2, "none")
    a, b = ((s[0] + s[2] / 2, s[1] + s[3] / 2) for s in sitios)
    cerca, fondo, cima = 1.05 if o.v else 1.2, max(s[1] + s[3] for s in sitios) - 10, None if o.v else y0
    o.camara(cams, [(0, *o.mira(1.0, o.ancho / 2, o.alto / 2), 0), (0.7, *o.mira(cerca, *a, fondo if not o.v else None, y0), 0.7), (cambia - 0.1, *o.mira(cerca, *b, fondo, cima), 0.7), (cambia + 2.4, 1.0, o.ancho / 2, o.alto / 2, 0.9)],
             [o.mira(cerca, *a, fondo, cima), (1.0, o.ancho / 2, o.alto / 2)])
    if d.get("cambio"):
        i = o.c.uid("tira")
        html, _, ha = o.pila([("po-actor", d["cambio"], 54, 1, {"titulo": True})], 520, 80)
        o.capa(f'<div class="po-nota" id="{i}">{html}</div>', 8, "tarjeta", (o.ancho - 600) / 2, (sitios[1][1] - 70) if o.v else 820, 600, ha + 56)
        o.a_(f"#{i}", "scale:1.4,opacity:0", "scale:1,opacity:1", cambia + 1.0, 0.25, "power3.in")


def _mide(valor: str) -> float:
    """Lo que vale un «9,6 millones» para dibujarlo al lado de otro."""
    _, v, unidad = numeros(valor)[0]
    return float(v) * (1000.0 if re.search(r"\b(mil|miles|thousand)\b", valor.lower()) and unidad != "%" else 1.0)


def decisiones(o: Toma, srcs: list[str]) -> None:
    """Quién firmó qué y cuándo: cada decisión es un papel que cae en la mesa, se firma y se sella. Con `plano`, lo que se levanta con
    cada una se dibuja debajo, y se queda donde se queda."""
    d, pasos = o.d, o.d["pasos"]
    n, taller = len(pasos), o.taller()
    entra = [max(0.15, o.golpe(j, 0.3 + j * min(1.3, o.dura * 0.6 / n))) for j in range(n)]
    x, y, w, _ = o.franja()
    letras = [("po-titulo", d.get("titulo"), 58, 2 if o.v else 1, {"titulo": True}), ("po-de", o.nota(), 40, 3 if o.v else 1, {"aire": 2})]
    y0, cosas, tramos = y, "", []
    if any(q[1] for q in letras):
        html, ids, ha = o.pila(letras, (w if o.v else 1560) - 70, 260 if o.v else 190)
        o.capa(f'<div class="po-tira po-rotulo">{html}</div>', 6, "tarjeta", x, y, w if o.v else 1560, ha + 28)
        y0 += ha + 28 + 22
        o.techo = y + ha + 28
    if d.get("plano"):
        px, py, pw, ph = (40, 1450, 1000, 430) if o.v else (60, 650, 1800, 470)
        svg, tramos, fin = objetos.en_plano(taller, d["plano"], pw, ph, n)
        cosas = f'<g transform="translate({px} {py})">{svg}</g>'
    html, sitios, tinta = "", [], mezcla(o.color["tinta"], "#1f3f9a", 0.5)
    for j, p in enumerate(pasos):
        if o.v:
            paso = (1345 - y0) / n
            s = (60 + 30 * (j % 2), y0 + paso * j, 930, paso - 14)
            tw, th = s[2] - 60 - 200, s[3] - 24
            sello, trazo = (s[2] - 105, s[3] * 0.42, min(66, s[3] * 0.36)), (s[2] - 210, s[3] - 26, 150)
        else:
            paso = (1920 - 150) / n
            s = (75 + paso * j, y0 + 18 * (j % 2), paso - 22, (690 if tramos else 790) - y0)
            tw, th = s[2] - 56, s[3] - 56
            sello, trazo = (s[2] - 70, s[3] + 38, 54), (34, s[3] + 44, 190)
        cuerpo, _, _ = o.pila([("po-fecha", p["fecha"], 52 if o.v else 62, 1, {"titulo": True}), ("po-paso", p["que"], 46 if o.v else 50 if tramos else 62, 2 if o.v and n > 3 else 3 if o.v else 7, {"aire": 2}),
                               ("po-de", p.get("quien"), 40, 1 if o.v else 3, {"aire": 4})], tw, th)
        sid, fid = o.c.uid("sello"), o.c.uid("firma")
        alto = s[3] + (0 if o.v else 100)
        dib = (f'<path id="{fid}" pathLength="1" d="{objetos.firma(j, trazo[2])}" transform="translate({trazo[0]:.0f} {trazo[1]:.0f})" fill="none" stroke="{tinta}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 1.02"/>'
               f'<g transform="translate({sello[0]:.0f} {sello[1]:.0f}) rotate({(-12, 8, -5, 14, -9)[j]})"><g id="{sid}">{objetos.tampon(o.marca, sello[2])}</g></g>')
        hoja, i = o.papel(s[0], s[1], s[2], alto, cuerpo, mas=f'<svg class="po-dibujo" viewBox="0 0 {s[2]:.0f} {alto:.0f}">{dib}</svg>', margen=f"{12 if o.v else 24}px {s[2] - 30 - tw:.0f}px {12 if o.v else 24}px 30px")
        # Cae grande, en medio de lo que queda libre, y va a su sitio cuando se ha leído o llega la siguiente.
        t, cx, cy = entra[j], s[0] + s[2] / 2, s[1] + alto / 2
        libre = 1845 - s[0]
        corre, baja = (0, 800 - (s[1] + s[3] / 2)) if o.v else (s[0] + libre / 2 - cx, (y0 + 935) / 2 - cy)
        crece = 1.07 if o.v else max(1.0, min(1.25, (935 - y0 - 24) / alto, libre / s[2]))
        va = max(t + 1.3, entra[j + 1] - 0.25 if o.v else min(entra[j + 1] - 0.25, t + 2.4)) if j + 1 < n else 0
        aparte = j + 1 < n and (baja > 120 if o.v else corre > 60)
        if aparte:
            fuera = o.c.uid("lugar")
            hoja = f'<div class="po-cosa" id="{fuera}" style="left:0;top:0;width:{o.ancho}px;height:{o.alto}px;transform-origin:{cx:.0f}px {s[1] + s[3] / 2 if o.v else cy:.0f}px">{hoja}</div>'
            o.a_(f"#{fuera}", f"x:{corre:.0f},y:{baja:.0f},scale:{crece:.3f}", "x:0,y:0,scale:1", va, 0.55, "power2.inOut")
            o.caja(cx + corre - s[2] * crece / 2, cy + baja - alto * crece / 2, s[2] * crece, alto * crece, t, va)
        html += hoja
        sitios.append((s[0] + s[2] / 2, s[1] + s[3] / 2))
        o.caja(s[0], s[1], s[2], alto, va if aparte else t)
        o.llega(f"#{i}", t, (-1.6, 1.2, -0.8, 1.6, -1.2)[j], j)
        o.a_(f"#{fid}", "strokeDashoffset:1.02", "strokeDashoffset:0", t + 0.55, 0.5, "power1.inOut")
        o.a_(f"#{sid}", 'scale:2,opacity:0,transformOrigin:"50% 50%"', "scale:1,opacity:1", t + 0.95, 0.16, "power3.in")
        o.suena(t + 1.08, "sello_1", 0.15)
        if tramos:
            o.a_(f"#{tramos[j]}", 'scaleX:0,transformOrigin:"0% 50%"' if d["plano"] == "puente" else 'scaleY:0,transformOrigin:"50% 100%"', "scaleX:1" if d["plano"] == "puente" else "scaleY:1", t + 0.7, 0.8, "power1.inOut")
    cam = o.mesa("cenital", taller, cosas=cosas or o.utiles(taller), html=html)
    bajo, cima = 1330 if o.v else None if tramos else 890, y0
    s = 1.03 if o.v else 1.25
    planos = [(0, 1.0, o.ancho / 2, o.alto / 2, 0)]
    for j, t in enumerate(entra):
        planos.append((max(0.35, t + (0.1 if j else 0.25)), *(o.mira(s, *sitios[j], bajo, cima)), 0.6))
        if tramos and not o.v:
            # Primero el papel y, al sellarse, lo que se levantó con él.
            planos.append((t + 1.7, *o.mira(1.1, px + pw * (0.2 + 0.15 * j), 900, None, cima), 0.8))
    planos.append((entra[-1] + (3.4 if tramos else 2.2), 1.0, o.ancho / 2, o.alto / 2, 0.9))
    o.camara(cam, planos, [(1.0, o.ancho / 2, o.alto / 2), o.mira(s, *sitios[-1], bajo, cima)])


def quien(o: Toma, srcs: list[str]) -> None:
    """Quién decide, quién paga y quién recibe, cada uno con su sitio en la mesa; las monedas salen de quien paga, pasan por quien decide
    y se amontonan donde llegan."""
    d = o.d
    van = [k for k in ("decide", "paga", "recibe") if d.get(k)]
    o.franja()
    if o.v:
        lado, sitios, monton = 590, {"decide": (315, 900), "paga": (540, 1990), "recibe": (755, 1330)}, (330, 975)
        fichas = {"decide": (590, 600, 440), "paga": (50, 1052, 450), "recibe": (50, 1052, 450)}
    else:
        lado, sitios, monton = 510, {"paga": (320, 610), "decide": (960, 600), "recibe": (1600, 610)}, (650, 600)
        fichas = {"paga": (50, 650, 560), "decide": (680, 650, 560), "recibe": (1310, 650, 560)}
    entra = {k: max(0.0 if j == 0 else 0.4, o.golpe(j, ENTRA + j * min(1.4, o.dura * 0.3))) for j, k in enumerate(van)}
    taller, dib, html, abajo = o.taller(), "", "", {}
    for k in sorted(van, key=lambda k: sitios[k][1]):
        x, y = sitios[k]
        g = o.c.uid("sitio")
        cual = d[k].get("maqueta") or {"decide": "ayuntamiento", "paga": "casas", "recibe": "obra"}[k]
        # En vertical, quien paga ocupa todo el primer plano: debajo de los subtítulos hay dibujo, nunca letras.
        suyos = [(x, y, lado)] if k != "paga" or not o.v else [(x - 280, y - 20, 590), (x + 300, y, 610)] if cual == "casas" else [(x, y + 20, 640)]
        dib += f'<g id="{g}">{"".join(taller.pon(cual, *u) for u in suyos)}</g>'
        # El primero ya está cuando se llega; los demás se ponen al nombrarlos.
        if k != van[0]:
            o.a_(f"#{g}", "y:-240,opacity:0", "y:0,opacity:1", entra[k], 0.45, "bounce.out")
            o.suena(entra[k] + 0.18, "madera_1", 0.15)
        fx, fy, fw = fichas[k]
        letras, _, alto = o.pila([("po-antetitulo", o.r[k], 40, 1), ("po-actor", d[k]["quien"], 58 if o.v else 50, 2, {"titulo": True}), ("po-paso", d[k].get("que"), 44, 3 if o.v else 2, {"aire": 2})], fw - 56, min(300, (1345 if o.v else 945) - 40 - fy))
        ficha = o.c.uid("ficha")
        abajo[k] = fy + alto + 40
        html += f'<div class="po-placa{" po-se-va" if k == "paga" and o.v and "recibe" in van else ""}" id="{ficha}" style="left:{fx}px;top:{fy}px;width:{fw}px;height:{alto + 40:.0f}px">{letras}</div>'
        o.caja(fx, fy, fw, alto + 40, entra[k] + 0.3, entra["recibe"] if k == "paga" and o.v and "recibe" in van else math.inf)
        o.a_(f"#{ficha}", "y:-40,opacity:0", "y:0,opacity:1", entra[k] + 0.3, 0.35)
        if k == "paga" and o.v and "recibe" in van:
            o.a_(f"#{ficha}", "x:0", "x:-620,immediateRender:false", max(entra["paga"] + 1.2, entra["recibe"] - 0.15), 0.35, "power2.in")
    # El dinero está en la mesa desde el principio, delante de quien decide: quien paga lo aumenta y quien recibe se lo lleva.
    mx, my = monton
    r, ax = (46, 74) if o.v else (42, 56)
    pila = [(mx + (n % 4 - 1.5) * ax + (n // 4) * 12, my - (n // 4) * 28 + (n % 4 % 2) * 16) for n in range(12)]
    suyo = lambda n: ((sitios["recibe"][0] - lado * 0.36 + (n % 3) * 74, sitios["recibe"][1] + 14 - (n // 3) * 28 + (n % 3) * 9) if o.v else (1235 + (n % 3) * 60, 612 - (n // 3) * 28 + (n % 3) * 10))
    for n, (x, y) in enumerate(pila):
        m, s = o.c.uid("m"), o.c.uid("m")
        dib += f'<g id="{m}"><g id="{s}">{taller.moneda(r)}</g></g>'
        t0 = 0.05 + n * 0.07
        paga = n >= 6 and entra["paga"] > 0.3
        if paga:
            # La otra mitad sale de las casas de quien paga.
            t0 = entra["paga"] + 0.6 + (n - 6) * 0.13
            o.a_(f"#{m}", f"x:{sitios['paga'][0]},y:{sitios['paga'][1] - (470 if o.v else lado * 0.2):.0f}", f"x:{x:.0f},y:{y:.0f}", t0, 0.7, "power1.inOut")
            o.a_(f"#{s}", "y:0", "y:-150,yoyo:true,repeat:1", t0, 0.35, "sine.out")
            o.a_(f"#{m}", "opacity:0", "opacity:1", t0, CUADRO, "none")
            o.suena(t0 + 0.66, "moneda_1", 0.07)
        else:
            o.a_(f"#{m}", f"x:{x:.0f},y:{y - 420:.0f},opacity:0", f"x:{x:.0f},y:{y:.0f},opacity:1", t0, 0.35, "bounce.out")
        if "recibe" in van and n % 4 != 3:
            fx, fy = suyo(n - n // 4)
            t1 = entra["recibe"] + 0.45 + (11 - n) * 0.09
            if t1 > t0 + 0.8:
                o.a_(f"#{m}", f"x:{x:.0f},y:{y:.0f}", f"x:{fx:.0f},y:{fy:.0f},immediateRender:false", t1, 0.75, "power1.inOut")
                o.a_(f"#{s}", "y:0", "y:-170,yoyo:true,repeat:1,immediateRender:false", t1, 0.375, "sine.out")
                if n % 2:
                    o.suena(t1 + 0.7, "moneda_1", 0.07)
    # Lo alto de quien decide tampoco se mete debajo de la franja.
    o.caja(sitios["decide"][0] - 40, sitios["decide"][1] - lado * 0.87, 80, 60)
    cam = o.mesa("frente", taller, dib, html, canto=(500 if o.v else 300))
    fin = max(abajo.values())

    def a_ver(k: str, s: float) -> tuple[float, float, float]:
        # La torre de quien decide no cruza la franja de la prueba.
        return o.mira(s, (sitios[k][0] + fichas[k][0] + fichas[k][2] / 2) / 2, sitios[k][1] - lado * 0.3, fin if k != "decide" or not o.v else abajo["decide"],
                      None if o.v and k != "decide" else sitios[k][1] - lado * 0.87)

    planos = [(0, *a_ver(van[0], 1.3 if o.v else 1.16), 0)]
    for k in van:
        if entra[k] > 0.3:
            planos.append((max(0.3, entra[k] - 0.1), *a_ver(k, (1.3 if k == "decide" else 1.05) if o.v else 1.16), 0.7))
    planos.append((max(entra.values()) + 2.4, 1.0, o.ancho / 2, o.alto / 2, 0.9))
    o.camara(cam, planos, [(1.3, mx, my - 60), (1.0, o.ancho / 2, o.alto / 2)])


def _contados(o: Toma, taller: Taller, cual: str, n: int, vivos: int, y0: float, y1: float, t: float, apaga: bool) -> tuple[str, list[tuple[float, float, float]]]:
    """`n` maquetas llenando la mesa y dónde está cada una. Con `apaga`, empiezan todas con luz y desde `t` se quedan a oscuras las que
    pasan de `vivos`; sin ella, van llegando."""
    de_pie = cual in ("persona", "obrero")
    sitios, dib = taller.filas(n, o.ancho, y0, y1, *((0.62, 1.7) if de_pie else (1.0, 1.0))), ""
    for j, (x, y, lado) in enumerate(sitios):
        if apaga and j >= vivos:
            i = o.c.uid("u")
            dib += taller.pon(cual, x, y, lado, i)
            # `autoAlpha` y no `opacity`: apagar una luz no es la salida de la capa (`esSalida`, en la plantilla).
            cuando = t + 0.75 * (n - 1 - j) / max(1, n - vivos)
            o.a_(f"#{i}", "autoAlpha:1", "autoAlpha:0", cuando, 0.12, "none")
            o.suena(cuando, "luz_1", 0.08)
        elif apaga:
            dib += taller.pon(cual, x, y, lado)
        else:
            i = o.c.uid("u")
            dib += f'<g id="{i}">{taller.pon(cual, x, y, lado)}</g>'
            o.a_(f"#{i}", "opacity:0,y:-40", "opacity:1,y:0", t + 1.3 * j / n, 0.18, "power2.out")
            if j % max(1, n // 7) == 0:
                o.suena(t + 1.3 * j / n + 0.1, "madera_1", 0.06)
    return dib, sitios


def _bajo_las_letras(o: Toma, s: float) -> float:
    """A qué altura mira la cámara, a escala `s`, para que la primera fila siga entera debajo de las cifras."""
    fila, alto = (720, o.alto * 0.4) if o.v else (440, o.alto * 0.46)
    return fila + (alto - fila) / s


def promesa(o: Toma, srcs: list[str]) -> None:
    """Lo prometido, uno a uno y con su luz puesta. Al decir lo que hay, se apagan las que faltan."""
    d = o.d
    meta, logrado = d["meta"], d["logrado"]
    total, cual = max(meta, logrado), d.get("dibujo") or "edificio"
    t = o.golpe(0, min(1.4, o.dura * 0.3))
    canto = 520 if o.v else 390
    taller = o.taller()
    if all(float(v).is_integer() for v in (meta, logrado)) and total <= CELDAS:
        dib, sitios = _contados(o, taller, cual, int(total), int(logrado), 720 if o.v else 440, o.alto - 24 if o.v else 930, t, True)
    else:
        # Demasiados para contarlos: una fila que se queda a oscuras a partir de donde se llegó.
        n = 24
        dib, sitios = _contados(o, taller, cual, n, round(n * logrado / total), 720 if o.v else 440, o.alto - 24 if o.v else 930, t, True)
    cam = o.mesa("frente", taller, dib, canto=canto)
    borde = sitios[min(len(sitios) - 1, max(0, int(len(sitios) * logrado / total)))]
    primero = sitios[min(1, len(sitios) - 1)]
    o.camara(cam, [(0, 1.0, o.ancho / 2, o.alto / 2, 0), (t + 1.5, 1.5, borde[0], _bajo_las_letras(o, 1.5), 0.9), (t + 4.2, 1.0, o.ancho / 2, o.alto / 2, 1.0)],
             [(1.7, primero[0], _bajo_las_letras(o, 1.7)), (1.0, o.ancho / 2, o.alto / 2)])
    x, y, w, h = o.franja()
    o.velo(590 if o.v else 405)
    col = (w - 40) / 2 if o.v else 520
    numero = lambda clave, n: [("po-antetitulo", o.r[clave], 44, 1), ("po-numero", como_se_escribio(n, o), 220 if o.v else 200, 1, {"titulo": True, "alto": 0.98})]
    uno = o.letras(numero("prometido", meta), x, y, col, 290, clase="po-en-aire")
    dos = o.letras(numero("hecho", logrado), x + col + 40, y, col, 290, clase="po-en-aire po-en-vivo")
    if o.k:
        o.entran(uno)
    o.a_(f"#{dos[0]}", "opacity:0", "opacity:1", t, 0.2, "none")
    o.a_(f"#{dos[1]}", "opacity:0,scale:1.5", "opacity:1,scale:1", t + 0.05, 0.35, "power3.out")


# Dónde se dijo, para saber qué hay en la mesa: una grabadora o el papel y la lupa.
HABLADO = {"radio", "entrevista", "television", "tv", "podcast", "rueda", "conferencia", "discurso", "pleno", "sesion", "comision", "mitin", "debate", "canal", "interview", "speech",
           "hearing", "press", "rally", "show", "broadcast"}


def declaracion(o: Toma, srcs: list[str]) -> None:
    """Lo que dijo, en el recorte de donde salió, con quién, dónde y cuándo; al lado, la grabadora que suena mientras se lee, o la lupa
    si es por escrito. Con foto, su retrato sujeto al papel. Después llega lo que hace falta saber para entenderlo."""
    d, taller = o.d, o.taller()
    o.franja()
    lee = min(o.dura * 0.5, max(0.6, o.e["t_cita"] - o.t0)) if o.e.get("t_cita") else 0.8
    x, y, w = (60, 345, 960) if o.v else (560, 170, 1290)
    cara = (260 if o.v else 300) if srcs else 0
    cabeza, _, ha = o.pila([("po-emisor", d["donde"], 54, 2, {"titulo": True}), ("po-de", d["fecha"], 40, 1)], w - 130 - (cara + 30 if cara else 0), 170)
    ha = max(ha, cara - 70 if cara else 0)
    cuerpo, ids, hb = o.pila([("po-cita", f"«{d['texto']}»", 104, 6 if o.v else 4, {"titulo": True}), ("po-quien", d["quien"], 48, 2, {"titulo": True, "aire": 18}), ("po-de", d["cargo"], 40, 2)],
                             w - 130, (530 if o.v else 520) - max(0, ha - 120))
    h = ha + hb + 116
    # Lo que hace falta saber llega debajo; en horizontal, al lado, encima de la grabadora.
    nw = 880 if o.v else 520
    ctx, _, hc = o.pila([("po-antetitulo", o.r["contexto"], 40, 1), ("po-claro", d["contexto"], 46, 4 if o.v else 7, {"aire": 4})], nw - 80, 1345 - 50 - (y + h) + 26 if o.v else 440)
    recorte, papel = o.papel(x, y, w, h, f'<div class="po-cabecera" style="height:{ha + 14:.0f}px">{cabeza}</div>{cuerpo}', "po-recorte", margen="46px 65px")
    habla = HABLADO & set(palabras_de(d["donde"]))
    cosa, ondas = "", []
    if habla:
        gw, gh = (900, 330) if o.v else (740, 300)
        svg, ondas = objetos.grabadora(taller, gw, gh)
        sitio = f"translate(170 {1500}) rotate(-4)" if o.v else "translate(120 960) rotate(-86)"
        cosa = f'<g transform="{sitio}">{svg}</g>'
    else:
        cosa = (f'<g transform="translate({120 if o.v else 60} {1470 if o.v else 260}) rotate(-7)">{objetos.hoja(taller, 700 if o.v else 420, 560, 9)}</g><g transform="translate({640 if o.v else 250} {1660 if o.v else 520})">'
                f"{objetos.lupa(taller, 150 if o.v else 130)}</g>")
    ficha = o.c.uid("nota")
    nx, ny = (x + 60, y + h - 26) if o.v else (28, 925 - hc - 50)
    cams = [o.mesa("cenital", taller, cosas=cosa, html=recorte)]
    if srcs:
        img, i = o.imagen(srcs[0], d.get("foco"))
        marco, clip = o.c.uid("cara"), objetos.recta("#c9ced3", 9, "M20 70V22a16 16 0 0 1 32 0V84")
        cams.append(o.encima(f'<div class="po-copia po-cara" id="{marco}" style="left:{x + w - cara - 40}px;top:{y - 30}px;width:{cara}px;height:{cara * 1.16:.0f}px"><div class="po-imagen">{img}</div>'
                             f'<svg class="po-clip" viewBox="0 0 72 100">{clip}</svg></div>', 3, "material", o.huecos[0]))
        o.llega(f"#{marco}", 0.45, 3, 1)
    cams.append(o.encima(f'<div class="po-nota po-contexto" id="{ficha}" style="left:{nx}px;top:{ny:.0f}px;width:{nw}px;height:{hc + 50:.0f}px">{ctx}</div>', 5))
    o.llega(f"#{papel}", 0.15, -1.5)
    o.caja(x, y, w, h, 0.15)
    for n, i in enumerate(ondas):
        # La onda se mueve mientras se lee la cita.
        o.a_(f"#{i}", 'scaleY:0.22,transformOrigin:"50% 50%"', f'scaleY:1,yoyo:true,repeat:{max(1, int((o.sale - o.t0 - lee) / (0.16 + 0.03 * n)))}', lee + 0.02 * n, 0.16 + 0.03 * n, "steps(3)")
    if ondas:
        o.suena(max(0.1, lee - 0.25), "luz_1", 0.12)
    t = min(o.dura - 1.4, max(lee + 1.6, o.dura * 0.5))
    lado = -1 if o.diseno["llega"] != "cuelga" else 1
    o.a_(f"#{ficha}", f"x:{lado * o.ancho},y:-140,rotation:-8,opacity:0", f"x:0,y:0,opacity:1,rotation:{1.1 * o.diseno['giro']}", t, 0.55, "power3.out")
    o.suena(t + 0.2, "papel_1", 0.13)
    o.caja(nx, ny, nw, hc + 50, t)
    medio, fondo = x + w / 2, max(y + h, ny + hc + 50)
    o.camara(cams, [(0, *(1.0, o.ancho / 2, o.alto / 2), 0), (max(0.5, lee - 0.5), *o.mira(1.08 if o.v else 1.16, medio, y + h * 0.5, None, y - 5), 0.7), (t - 0.2, 1.0, o.ancho / 2, o.alto / 2, 0.7),
                    (t + 1.6, *o.mira(1.05, medio if o.v else 900, ny + hc / 2, fondo, y), 0.9)], [o.mira(1.04 if o.v else 1.08, medio, y + h * 0.4, fondo, y), (1.0, o.ancho / 2, o.alto / 2)])


def mapa(o: Toma, srcs: list[str]) -> None:
    """Dónde pasa: un mapa con su relieve en la mesa; la cámara va a cada lugar cuando se nombra y su letrero se clava allí. Con `cruza`,
    lo que se tarda en ir de uno a otro, con su ferri y su reloj. Un lugar inventado sale en una costa inventada, y lo dice."""
    d, lugares, taller = o.d, o.d["lugares"], o.taller()
    n, cruza_ = len(lugares), d.get("cruza")
    x, y, w, _ = o.franja()
    hx, hy, hw, hh = (20, 290, 1040, 1660) if o.v else (40, 30, 1840, 1080)
    letras = [("po-titulo", d["titulo"], 58, 2 if o.v else 2, {"titulo": True}), ("po-de", o.r["inventado"] if d.get("inventado") else None, 40, 1, {"aire": 2})]
    tw = 960 if o.v else 760
    rotulo, _, ha = o.pila(letras, tw - 70, 220)
    o.capa(f'<div class="po-tira po-rotulo" style="height:{ha + 28:.0f}px">{rotulo}</div>', 6, "tarjeta", x, y, tw, ha + 28)
    o.techo = y + ha + 28
    vx, vy, vw, vh = (90, y + ha + 60, 900, 1300 - (y + ha + 60)) if o.v else (120, 330, 1680, 560)
    if d.get("inventado"):
        en = [(vx + vw * float(p["x"]), vy + vh * float(p["y"])) for p in lugares]
        tierra, suyos = "", ""
        for j, (p, (a, b)) in enumerate(zip(lugares, en)):
            semilla = f"{d['titulo']}-{p['nombre']}"
            if p.get("isla"):
                suyos += objetos.mancha(a - hx, b - hy, hw * (0.2 if o.v else 0.13), hw * (0.16 if o.v else 0.1), semilla)
            else:
                # Tierra firme: una costa que se sale del mapa por el lado que tiene más cerca.
                r = max(hw, hh) * 0.42
                lados = {(a - hx): (-r * 0.78, 0), (hx + hw - a): (r * 0.78, 0), (b - hy) * 1.4: (0, -r * 0.78)}
                qx, qy = lados[min(lados)]
                tierra += objetos.mancha(a - hx + qx, b - hy + qy, r, r, semilla)
    else:
        m = Mapa(lugares, vw, vh, (vx - hx, vy - hy, hw, hh))
        en = [(hx + a, hy + b) for a, b in (m.punto(float(p["lon"]), float(p["lat"])) for p in lugares)]
        tierra, suyos = m.tierra, m.suyos
    entra = [max(ENTRA, o.golpe(j, 0.6 + 1.1 * j)) for j in range(n)]
    pines, html, puestos = "", "", [(x, y, tw, ha + 40)] + ([(vx, vy - 200, 0, 0)])
    ruta_ = []
    if cruza_:
        t = max(entra[-1] + 0.5, o.golpe(n, entra[-1] + 1.2))
        (a, b), (c, e) = en[0], en[-1]
        largo, g = math.hypot(c - a, e - b), math.degrees(math.atan2(e - b, c - a))
        ruta_ = [(a + (c - a) * f - 40, b + (e - b) * f - 45, 80, 90) for f in (k / 10 for k in range(1, 10))]
        ruta = o.c.uid("ruta")
        pines += f'<path id="{ruta}" d="M{a:.0f} {b:.0f}L{c:.0f} {e:.0f}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-dasharray="2 24"/>'
        o.a_(f"#{ruta}", "opacity:0", "opacity:1", t, 0.3, "none")
        cw, cx_, cy_ = (640, 60, 1180) if o.v else (680, 1190, 770)
        svg, aguja = objetos.reloj(taller, 62)
        dice, _, hr = o.pila([("po-actor", cruza_["valor"], 70, 1, {"titulo": True}), ("po-paso", cruza_["que"], 42, 1)], cw - 230, 150)
        ficha = o.c.uid("ficha")
        html += (f'<div class="po-placa" id="{ficha}" style="left:{cx_}px;top:{cy_}px;width:{cw}px;height:160px;padding-left:180px"><svg class="po-reloj" viewBox="-80 -80 160 160">{svg}</svg>{dice}</div>')
        puestos.append((cx_, cy_, cw, 170))
        o.caja(cx_, cy_, cw, 160, t)
        o.a_(f"#{ficha}", "y:-60,opacity:0", "y:0,opacity:1", t, 0.4)
        o.a_(f"#{aguja}", "rotation:0", "rotation:360", t + 0.3, max(1.0, o.dura - t - 0.5), f"steps({max(12, round((o.dura - t) * 8))})")
        if cruza_["en"] == "ferri":
            i = o.c.uid("ferri")
            pines += f'<g id="{i}"><g transform="rotate({g:.1f})">{objetos.ferri(taller, 170)}</g></g>'
            va = lambda f: f"x:{a + (c - a) * f:.0f},y:{b + (e - b) * f:.0f}"
            o.a_(f"#{i}", va(min(0.42, 270 / largo)), va(1 - min(0.35, 215 / largo)), t, max(1.0, o.sale - o.t0 - t), "power1.inOut")
            o.a_(f"#{i}", "opacity:0", "opacity:1", t, 0.2, "none")
    for j, p in enumerate(lugares):
        a, b = en[j]
        i, ficha = o.c.uid("pin"), o.c.uid("ficha")
        pines += f'<g transform="translate({a:.0f} {b:.0f})"><g id="{i}">{objetos.pin(taller, str(j + 1) if n > 1 else "", 30)}</g></g>'
        o.a_(f"#{i}", "y:-260,opacity:0", "y:0,opacity:1", entra[j], 0.4, "bounce.out")
        o.suena(entra[j] + 0.16, "madera_1", 0.13)
        letra, _, hl = o.pila([("po-lugar", p["nombre"], 50, 1, {"titulo": True}), ("po-de", p.get("dato"), 40, 2)], 384, 170)
        lw, lh = 440, hl + 36
        # El letrero, donde no pise a otro ni a un pin.
        opciones = [(a + 60, b - 50), (a - lw - 60, b - 50), (a - lw / 2, b + 40), (a - lw / 2, b - lh - 130), (a + 60, b + 40), (a - lw - 60, b + 40), (a + 60, b - lh - 90), (a - lw - 60, b - lh - 90),
                    (a - lw / 2, b + 200), (a - lw / 2, b - lh - 280)]
        estorba = [*puestos, *ruta_, *((c - 45, e - 105, 90, 115) for c, e in en)]

        def pisa(s: tuple[float, float]) -> float:
            q = (max(vx - 50, min(vx + vw + 50 - lw, s[0])), max(y + ha + 40, min((1340 if o.v else 925) - lh, s[1])))
            tapa = sum(max(0, min(q[0] + lw, u[0] + u[2]) - max(q[0], u[0])) * max(0, min(q[1] + lh, u[1] + u[3]) - max(q[1], u[1])) for u in estorba)
            return tapa * 10 + abs(q[0] - s[0]) + abs(q[1] - s[1])

        s = min(opciones, key=pisa)
        s = (max(vx - 50, min(vx + vw + 50 - lw, s[0])), max(y + ha + 40, min((1340 if o.v else 925) - lh, s[1])))
        puestos.append((*s, lw, lh))
        o.caja(*s, lw, lh, entra[j] + 0.3)
        html += f'<div class="po-placa po-letrero" id="{ficha}" style="left:{s[0]:.0f}px;top:{s[1]:.0f}px;width:{lw}px;height:{lh:.0f}px">{letra}</div>'
        o.a_(f"#{ficha}", "scale:0.6,opacity:0", "scale:1,opacity:1", entra[j] + 0.3, 0.3, "back.out(1.6)")
    agua = objetos.cae(hx, hy, hw, hh, radio=4) + f'<svg x="{hx}" y="{hy}" width="{hw}" height="{hh}" viewBox="0 0 {hw} {hh}">{objetos.relieve(taller, hw, hh, tierra, suyos)}</svg>'
    pliegues = "".join(f'<path d="M{hx + hw * f:.0f} {hy}v{hh}" stroke="{q}" stroke-width="5" opacity="0.12"/>' for k in (1, 2, 3) for f, q in ((k / 4, "#000"), (k / 4 + 0.004, "#fff")))
    cam = o.mesa("cenital", taller, cosas=agua + pliegues + pines, html=html)
    cerca = lambda j, s: o.mira(s, (en[j][0] + puestos[(3 if cruza_ else 2) + j][0] + 220) / 2, (en[j][1] + puestos[(3 if cruza_ else 2) + j][1] + 60) / 2, max(q[1] + q[3] for q in puestos[2:]), None if o.v else min(q[1] for q in puestos[(3 if cruza_ else 2):]) - 40)
    planos = [(0, 1.0, o.ancho / 2, o.alto / 2, 0)] + [(max(0.35, q - 0.25), *cerca(j, 1.25 if o.v else 1.6), 0.8) for j, q in enumerate(entra) if not cruza_]
    planos.append(((t - 0.2) if cruza_ else entra[-1] + 2.2, 1.0, o.ancho / 2, o.alto / 2, 0.9))
    o.camara(cam, planos, [o.mira(1.12, o.ancho / 2, o.alto / 2, 1330 if o.v else 930), (1.0, o.ancho / 2, o.alto / 2)] if cruza_ else [cerca(n - 1, 1.2)])


def foto(o: Toma, srcs: list[str]) -> None:
    """La foto cae en la mesa y la cámara entra en ella hasta llenar el cuadro; dice dónde y cuándo es, si es la del hecho."""
    d = o.d
    mesa = o.mesa("cenital", cosas=o.utiles(o.taller()))
    img, _ = o.imagen(srcs[0], d.get("foco"))
    x, y, w, h, s, cy = (110, 250, 860, 1434, 1.42, 832) if o.v else (260, 130, 1400, 820, 1.46, 510)
    copia = o.c.uid("copia")
    suya = o.encima(f'<div class="po-copia po-llena" id="{copia}" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px"><div class="po-imagen">{img}<div class="po-vela"></div></div></div>', 2, "material", o.huecos[0])
    o.llega(f"#{copia}", 0.1)
    fx, fy = d.get("foco") or (0.5, 0.4)
    cx, my = x + w * fx, y + h * fy
    entra = 0.75 if o.k else 0.0
    # Sin `foco`, la cámara la recorre de un lado a otro, sin enseñar su borde.
    borde = o.ancho / 2 / (s * 1.45) + 45
    o.camara([mesa, suya], [(0, 1.0, o.ancho / 2, o.alto / 2, 0), (0.7, s, o.ancho / 2, cy, 0.8)] if o.k else [(0, s, o.ancho / 2, cy, 0)], [(s * 1.28, cx, my), (s, o.ancho / 2, cy)] if d.get("foco") else [(s * 1.45, x + borde, my), (s * 1.45, x + w - borde, my), (s, o.ancho / 2, cy)])
    x, y, w, h = o.franja()
    chapa = [] if d.get("ilustra") else [("po-chapa", f"{d['fecha']} · {d['lugar']}", 42, 2, {"borde": (40, 16)})]
    titular = [("po-titular", d["titular"], 112 if o.v else 104, 4 if o.v else 3, {"titulo": True, "aire": 18})] if d.get("titular") else []
    letras = chapa + titular
    if not letras:
        return
    ancho = w if o.v else 1300
    alto = o.pila(letras, ancho, 640 if o.v else 480)[2]
    # Dónde y cuándo es se dice desde que se ve; su titular, cuando ya llena el cuadro.
    ids = o.letras(letras, x, (1335 if o.v else 915) - alto, ancho, alto + 8, clase="po-en-foto")
    if chapa and o.k:
        o.a_(f"#{ids[0]}", "opacity:0", "opacity:1", 0.35, 0.2, "none")
    if titular:
        o.a_(f"#{ids[-1]}", "opacity:0,y:-50", "opacity:1,y:0", entra + 0.3, 0.45)


def version(o: Toma, srcs: list[str]) -> None:
    """Lo que respondió: su carta llega doblada a la misma mesa y se abre cuando la voz la lee; después, su cifra, dibujada como las
    demás. Si no contestó, los sobres que se le mandaron, uno por uno."""
    d = o.d
    partes = [*([("cifra", d["cifra"])] if d.get("cifra") else []), *(("intento", p) for p in d.get("intentos") or []), *([("datos", d["datos"])] if d.get("datos") else [])]
    calla = d.get("sin_respuesta")
    lee = min(o.dura * 0.5, max(0.7, o.e["t_cita"] - o.t0 - 0.35)) if o.e.get("t_cita") else 0.9
    # En horizontal, los sobres sin respuesta van al lado de la carta.
    aparte = bool(d.get("intentos")) and not o.v
    w = 920 if o.v else 1080 if aparte else 1240
    x, y = 70 if aparte else (o.ancho - w) / 2, 330 if o.v else 70
    margen = 150
    cabeza, _, ha = o.pila([("po-chapa po-chapa-version", o.r["version"], 44, 1, {"borde": (44, 18)}), ("po-quien", d["quien"], 62, 2, {"titulo": True, "aire": 24}), ("po-de", d["fecha"], 42, 1, {"aire": 2})],
                           w - margen, 330)
    cuerpo, _, hb = o.pila([("po-antetitulo", o.r["sin_respuesta"] if calla else None, 44, 1), ("po-cita", calla or f"«{d['texto']}»", 88 if o.v else 92, 7 if o.v else 4, {"titulo": True})],
                           w - margen, min(620, (560 if d.get("intentos") else 840) - ha) if o.v else min(430, 690 - ha))
    ha, hb = ha + 100, hb + 80
    # La carta llega sobre su sobre abierto: hasta que se lee, es lo que hay en la mesa.
    sw, sh = w + 90, 760 if o.v else 640
    sobre = (f'<svg class="po-sobre-abierto" style="left:-45px;top:{ha * 0.42:.0f}px;width:{sw}px;height:{sh}px" viewBox="0 0 {sw} {sh}"><path class="po-solapa" d="M0 0H{sw}V{sh}H0Z"/>'
             f'<path class="po-bolsa" d="M0 {sh * 0.34:.0f}L{sw / 2} {sh * 0.72:.0f}L{sw} {sh * 0.34:.0f}V{sh}H0Z"/><path class="po-canto" d="M0 {sh}L{sw * 0.42:.0f} {sh * 0.66:.0f}M{sw} {sh}L{sw * 0.58:.0f} {sh * 0.66:.0f}M0 {sh * 0.34:.0f}L{sw / 2} {sh * 0.72:.0f}L{sw} {sh * 0.34:.0f}"/></svg>')
    carta, hoja, luz = o.c.uid("papel"), o.c.uid("hoja"), o.c.uid("luz")
    cam = o.mesa("cenital", cosas=o.utiles(o.taller()), html=
                 f'<div class="po-carta-toda" id="{carta}" style="left:{x:.0f}px;top:{y}px;width:{w}px;height:{ha + hb:.0f}px">{sobre}'
                 f'<div class="po-papel po-pliego" id="{hoja}" style="left:0;top:{ha - 1:.0f}px;width:{w}px;height:{hb:.0f}px"><div class="po-margen po-margen-cita">{cuerpo}</div><i class="po-doblez" id="{luz}"></i></div>'
                 f'<div class="po-papel" style="left:0;top:0;width:{w}px;height:{ha:.0f}px"><div class="po-margen">{cabeza}</div></div>{o.sello()}</div>')
    o.llega(f"#{carta}", 0.15, 1.4, 1)
    o.caja(x, y, w, ha, 0.15)
    o.caja(x, y + ha, w, hb, lee)
    o.a_(f"#{hoja}", 'scaleY:0,transformOrigin:"50% 0%"', "scaleY:1", lee, 0.45, "power2.inOut")
    o.a_(f"#{luz}", "autoAlpha:1", "autoAlpha:0", lee, 0.5, "power1.in")
    o.suena(lee, "papel_1", 0.15)
    medio = x + w / 2
    cuando = [max(lee + 1.4, o.golpe(j, min(o.dura - 1.5, lee + 2.4 + 2.2 * j))) for j in range(len(partes))]
    contada = bool(partes and partes[0][0] == "cifra" and partes[0][1].get("dibujo"))
    fin = y + ha + hb
    cerca = o.mira(1.05 if o.v else 1.02, medio, y + ha + hb * 0.45, fin)
    planos = [(0, 1.0 if o.v else 1.06, medio, y + ha * 0.6, 0), (max(0.0, lee - 0.75), 1.0, medio, y + (ha + hb) * 0.5, 0.7), (lee + 1.6, *cerca, 0.9)]
    if lee > 3:
        # Mientras se dice quién responde, su nombre y su sello.
        planos.insert(1, (lee * 0.42, 1.12 if o.v else 1.45, medio, y + ha * 0.5 + (0 if o.v else 60), 0.8))
    if partes:
        planos.append((max(lee + 2.6, cuando[0] - 0.4), 1.0, medio, y + (ha + hb) * 0.5, 0.6))
    o.camara(cam, planos, [cerca, (1.0, medio, y + (ha + hb) * 0.5)], hasta=cuando[0] + 0.6 if contada else None)
    pie = fin + 40
    if partes and partes[0][0] == "cifra":
        p, t = partes[0][1], cuando[0]
        if contada:
            _su_cifra(o, p, t)
        else:
            # Sin dibujo, su cifra llega en una nota, encima de su carta.
            i, nw = o.c.uid("nota"), 820 if o.v else 860
            html, _, na = o.pila([("po-antetitulo", o.r["su_cifra"], 42, 1), ("po-numero", p["valor"], 170, 1, {"titulo": True, "alto": 1.0}), ("po-claro", p["que"], 52, 2, {"aire": 2})], nw - 90, 400)
            o.capa(f'<div class="po-nota" id="{i}">{html}</div>', 6, "tarjeta", *((130, 860 - na / 2) if o.v else (980, 470 - na / 2)), nw, na + 64)
            o.a_(f"#{i}", f"x:{o.ancho},y:-120,rotation:12", f"x:0,y:0,rotation:{1.8 * o.diseno['giro']}", t, 0.5, "power3.out")
            o.suena(t + 0.15, "papel_1", 0.14)
        partes, cuando, pie = partes[1:], cuando[1:], 1010 if o.v else 640
    for j, ((k, p), t) in enumerate(zip(partes, cuando)):
        i = o.c.uid("nota")
        if k == "intento":
            # En vertical, cada sobre cae encima del anterior; en horizontal, a su lado.
            iw, ih = (760, 260) if o.v else (580, 250)
            ix, iy = (160 + 16 * j, min(pie, 1075) + 8 * j) if o.v else (1250 + 24 * (j % 2), 150 + 262 * j)
            html = o.pila([("po-quien", p["fecha"], 62, 1, {"titulo": True}), ("po-paso", p["como"], 44, 2)], iw - 120, ih - 50)[0]
            o.capa(f'<div class="po-sobre" id="{i}"><svg viewBox="0 0 {iw} {ih}"><path d="M0 0L{iw / 2} {ih * 0.56}L{iw} 0"/><path d="M0 {ih}L{iw * 0.4} {ih * 0.46}M{iw} {ih}L{iw * 0.6} {ih * 0.46}"/></svg><div class="po-en-sobre">{html}</div></div>',
                   6 + j, "tarjeta", ix, iy, iw, ih)
            o.a_(f"#{i}", f"x:{o.ancho},y:-200,rotation:24", f"x:0,y:0,rotation:{(-3, 2.4, -1.6)[j % 3]}", t, 0.5, "power3.out")
        else:
            nw = 860 if o.v else 900
            html, _, na = o.pila([("po-antetitulo", o.r["datos"], 42, 1), ("po-claro", p["texto"], 60, 4, {"aire": 6})], nw - 100, 330)
            nx, ny = ((o.ancho - nw) / 2, min(pie, 1290 - na - 80)) if o.v else (o.ancho - nw - 90, min(pie, 900 - na - 80))
            o.capa(f'<div class="po-tira po-tira-datos" id="{i}">{html}</div>', 9, "tarjeta", nx, ny, nw, na + 80)
            o.a_(f"#{i}", f"x:{o.ancho},y:-120,rotation:7", f"x:0,y:0,rotation:{-1.4 * o.diseno['giro']}", t, 0.5, "power3.out")
        o.suena(t + 0.15, "papel_1", 0.14)
    o.franja() if not o.lleva_sello else None


def _su_cifra(o: Toma, p: dict, t: float) -> None:
    """La cifra de quien responde, con el mismo trato que la de quien acusa: contada en la mesa. Su carta se queda apoyada al fondo."""
    taller, canto, o.cajas = o.taller(), 520 if o.v else 390, []
    n = next((int(v) for _, v, _ in numeros(p["valor"]) if v.isdigit() and 0 < int(v) <= 200), 0) if p["dibujo"] in UNIDADES else 0
    if n:
        dib, sitios = _contados(o, taller, p["dibujo"], n, n, 720 if o.v else 440, o.alto - 24 if o.v else 930, t + 0.55, False)
    else:
        lado = 1000 if o.v else 700
        cx, base = (540, 1330 + 90) if o.v else (1280, 940)
        dib, sitios = taller.pon(p["dibujo"], cx, base, lado), [(cx, base, lado)]
    # La carta, apartada pero a la vista, de pie contra el fondo.
    cx, cy, cw, ch = (800, 330, 200, 262) if o.v else (1560, 150, 216, 270)
    carta = (f'<g transform="translate({cx} {cy}) rotate(4)"><path fill="#b8965f" d="M-26 {ch * 0.42:.0f}H{cw + 26}V{ch + 10}H-26Z"/>{objetos.hoja(taller, cw, ch * 0.92, 6)}'
             f'<path fill="#dcc294" d="M-26 {ch * 0.6:.0f}L{cw / 2} {ch * 0.84:.0f}L{cw + 26} {ch * 0.6:.0f}V{ch + 10}H-26Z"/></g>')
    cam = o.mesa("frente", taller, carta + dib, canto=canto, desde=t, z=4)
    a, b = sitios[len(sitios) // 3], sitios[-len(sitios) // 4]
    planos = [(t, 1.0, o.ancho / 2, o.alto / 2, 0), (t + 2.3, 1.7, a[0], _bajo_las_letras(o, 1.7), 0.9)] if n else [(t, 1.0, o.ancho / 2, o.alto / 2, 0), (t + 1.2, 1.2, b[0], b[1] - b[2] * 0.4, 0.9)]
    o.camara(cam, planos, [(1.0, o.ancho / 2, o.alto / 2), (1.9, b[0], _bajo_las_letras(o, 1.9)) if n else (1.35, b[0], b[1] - b[2] * 0.45)])
    x, y, w, _ = o.sitio
    ancho = 700 if o.v else 1240 if n else 600
    letras = [("po-antetitulo", o.r["su_cifra"], 44, 1), ("po-numero", p["valor"], 200, 1, {"titulo": True, "alto": 0.98}), ("po-paso", p["que"], 50, 3 if o.v or not n else 2, {"aire": 2})]
    ids = o.letras(letras, x, y, ancho, 460 if o.v else 350 if n else 600, 6, clase="po-en-aire po-en-vivo", desde=t + 0.3)
    o.velo(620 if o.v else 400, t + 0.6, 5)
    for j, i in enumerate(ids):
        o.a_(f"#{i}", f"opacity:0,{'scale:1.4' if j == 1 else 'y:20'}", f"opacity:1,{'scale:1' if j == 1 else 'y:0'}", t + 0.5 + 0.12 * j, 0.3)


def _miniatura(o, taller: Taller, hecho: str, w: float, h: float) -> str:
    """La prueba de un hecho, en pequeño, como se vio la primera vez."""
    e = next((q for q in o.van["escenas"] if hecho in hechos_de(q) and "cierre" not in q and not es_generica(q)), None)
    t = (e and tratamiento_de(e)) or "documento"
    d = (e or {}).get(t, {})
    papel = lambda s="": f'<g transform="translate({w * 0.16:.0f} {h * 0.05:.0f}) rotate(-3)">{objetos.hoja(taller, w * 0.66, h * 0.88, 6)}{s}</g>'
    if t == "promesa":
        cual, vivos = d.get("dibujo") or "edificio", round(6 * d["logrado"] / max(d["meta"], d["logrado"]))
        return "".join(taller.pon(cual, w * (0.2 + 0.31 * (k % 3)), h * (0.5 + 0.46 * (k // 3)), w * 0.34, viva=k < vivos) for k in range(6))
    if t in ("cifra", "antes_despues") and not archivos_de(e):
        valores = [float(v) for _, v in d["serie"]] if t == "cifra" else [_mide(d[k]["valor"]) for k in ("antes", "despues")]
        valores = valores if len(valores) < 4 else [valores[0], valores[len(valores) // 2], valores[-1]]
        cual = "pilar" if d.get("dibujo") == "pilar" else "monedas" if d.get("precios") else "bloque"
        return "".join(f'<g transform="translate({w * (k + 0.5) / len(valores):.0f} {h * 0.94:.0f})">{objetos.columna(taller, cual, w / len(valores) * 0.8, h * 0.84 * v / max(1e-9, *valores), k == len(valores) - 1, 9)}</g>' for k, v in enumerate(valores))
    if t in ("quien", "capitulo"):
        return taller.pon((d.get("recibe") or d.get("decide") or {}).get("maqueta") or d.get("dibujo") or "ayuntamiento", w / 2, h * 0.95, min(w, h * 1.05))
    if t == "declaracion" and HABLADO & set(palabras_de(d["donde"])):
        return f'<g transform="translate({w * 0.12:.0f} {h * 0.3:.0f}) rotate(-8) scale({w / 1000:.3f})">{objetos.grabadora(taller, 880, 330)[0]}</g>'
    if t == "version":
        return (f'<g transform="translate({w * 0.06:.0f} {h * 0.14:.0f}) rotate(-4)">{objetos.cae(0, 0, w * 0.86, h * 0.7)}<path fill="#e8d3a6" d="M0 0H{w * 0.86:.0f}V{h * 0.7:.0f}H0Z"/><path fill="none" stroke="#a9885a" stroke-width="5" d="M0 0L{w * 0.43:.0f} {h * 0.4:.0f}L{w * 0.86:.0f} 0"/></g>')
    if t in ("foto", "mapa") or t == "antes_despues":
        return f'<g transform="translate({w * 0.1:.0f} {h * 0.08:.0f})">{objetos.cruza(taller, "fotos", w * 0.86, h * 0.86)}</g>'
    if t == "decisiones":
        return papel(f'<g transform="translate({w * 0.44:.0f} {h * 0.64:.0f}) rotate(-12)">{objetos.tampon(o.marca, h * 0.19)}</g>')
    return papel(f'<path d="M{w * 0.08:.0f} {h * 0.42:.0f}h{w * 0.5:.0f}" stroke="{o.marca}" stroke-width="{h * 0.07:.0f}" opacity="0.8"/>')


def fondo_de_portada(a: dict, escenas: list[dict], w: int, h: int) -> str:
    """La página del fondo de la portada sin foto: la primera prueba en su mesa, y a media luz donde va el título."""
    taller, color = Taller(lambda p, n=itertools.count(): f"{p}{next(n)}", a), aspecto.COLORES[a["color"]]
    o = SimpleNamespace(van={"escenas": escenas}, marca=color["acento" if aspecto.es_claro(color["fondo"]) else "reves-acento"])
    hecho = next((i for e in escenas for i in hechos_de(e)), "")
    x, y, ancho, alto = (w * 0.51, h * 0.24, w * 0.45, h * 0.6) if w > h else (w * 0.09, h * 0.575, w * 0.8, h * 0.3)
    dentro = f'<g transform="translate({x:.0f} {y:.0f})">{_miniatura(o, taller, hecho, ancho, alto)}</g>'
    vela = ("90deg, rgba(0,0,0,.72) 0 34%, transparent 66%" if w > h else "180deg, rgba(0,0,0,.6) 0 44%, transparent 60%")
    return (f'<!doctype html><meta charset="utf-8"><style>body{{margin:0}}svg,i{{position:absolute;inset:0;width:{w}px;height:{h}px}}i{{background:linear-gradient({vela})}}</style>'
            + taller.svg(w, h, taller.frente(w, h, h * (0.46 if w > h else 0.5), dentro)) + "<i></i>")


def cierre(o: Toma, srcs: list[str]) -> None:
    """Las pruebas que quedan vuelven a la mesa, cada una con su número y su hecho; y encima, la pregunta."""
    d, hs, taller = o.d, o.d["hechos"], o.taller()
    n, html, sitios, entra = len(hs), "", [], []
    for j, q in enumerate(hs):
        suyos = [i for i in dict.fromkeys([q["hecho"]] if isinstance(q["hecho"], str) else q["hecho"]) if i in o.van["numeros"]]
        t = max(0.1, o.golpe(j, 0.2 + 0.9 * j))
        if o.v:
            alto = 590 / n
            s, mini = (60 + 36 * (j % 2), 225 + (alto + 14) * j, 924, alto), (250, alto - 20)
            letra, mx, my, mt, ma = (290, 0), 20, 10, s[2] - 290 - 40, alto - 24
        else:
            ancho = 1770 / n
            s, mini = (75 + ancho * j, 70 + 26 * (j % 2), ancho - 28, 520), (min(300, ancho - 160), 230)
            letra, mx, my, mt, ma = (0, 0), 30, 24, s[2] - 72, 225
        num = o.v and (f"{o.r['prueba']} {o.van['numeros'][suyos[0]]}" if suyos else None) or (f"{o.r['prueba']} {o.van['numeros'][suyos[0]]}" if suyos else None)
        dice, _, _ = o.pila([("po-antetitulo", num, 40, 1), ("po-hecho", q["texto"], 54 if o.v else 56, 3 if o.v else 4, {"titulo": True, "aire": 2})], mt, ma)
        dib = o.dibujo(_miniatura(o, taller, suyos[0] if suyos else "", *mini), mx, my, *mini, taller)
        hoja, i = o.papel(*s, dice, "po-ficha-cierre", mas=dib, margen=f"12px 40px 12px {letra[0]}px" if o.v else f"{mini[1] + 40}px 36px 16px 36px")
        html += hoja
        o.llega(f"#{i}", t, (-1.3, 1.1, -0.9)[j], j)
        o.caja(*s, t)
        sitios.append((s[0] + s[2] / 2, s[1] + s[3] / 2))
        entra.append(t)
    t = o.golpe(n, max(entra[-1] + 0.8, min(1.4, o.dura * 0.4)))
    pw, tope = (980, 500) if o.v else (1700, 330)
    preg, ids, hp = o.pila([("po-pregunta", d["pregunta"]["texto"], 92 if o.v else 88, 5 if o.v else 3, {"titulo": True})], pw - 120, tope - 90)
    px, py = (o.ancho - pw) / 2, (1322 - hp - 80 if o.v else 915 - hp - 70)
    s = 1.08 if o.v else 1.16
    # Las hojas del montón acaban, con su giro, antes del subtítulo, también con la cámara en su plano más cercano.
    fondo = SUBTITULO["vertical" if o.v else "horizontal"][0] / (max(s, 1.1) * 1.03) - 8
    hojas = ((120, 620, 640, -4), (400, 600, 660, 5)) if o.v else ((250, 760, 640, -4), (960, 700, 600, 5))
    baja = lambda w, h, g: h * math.cos(math.radians(g)) + (w * math.sin(math.radians(g)) if g > 0 else 0)
    papeles = "".join(f'<g transform="translate({x} {fondo - baja(w, h, g):.0f}) rotate({g})">{objetos.hoja(taller, w, h, 9)}</g>' for x, w, h, g in hojas)
    cam = o.mesa("cenital", taller, cosas=papeles + o.utiles(taller), html=html)
    tira = o.c.uid("tira")
    o.capa(f'<div class="po-tira po-la-pregunta" id="{tira}" style="height:{hp + 80:.0f}px"><div class="po-margen-tira">{preg}</div></div>', 6, "tarjeta", px, py, pw, hp + 80)
    o.a_(f"#{tira}", f"x:{o.ancho * 1.05:.0f},y:-110,rotation:5", f"x:0,y:0,rotation:{-0.8 * o.diseno['giro']}", t, 0.6, "power3.out")
    o.suena(t + 0.2, "papel_1", 0.15)
    bajo = 820 if o.v else 600
    planos = [(0, 1.0, o.ancho / 2, o.alto / 2, 0)] + [(max(0.4, q + 0.05), *o.mira(s, *sitios[j], bajo), 0.6) for j, q in enumerate(entra)] + [(t - 0.1, 1.0, o.ancho / 2, o.alto / 2, 0.7)]
    o.camara(cam, planos, [(1.1, o.ancho / 2, 560 if o.v else 330), (1.0, o.ancho / 2, o.alto / 2)])


def capitulo(o: Toma, srcs: list[str]) -> None:
    """De qué va el capítulo: su maqueta, grande y sola en la mesa, y su título."""
    o.van["capitulo"] += 1
    n, total = o.van["capitulo"], o.van["capitulos"]
    taller = o.taller()
    # Sin `dibujo`, lo primero que se va a ver.
    sigue = [x for e in o.van["escenas"][o.k:] for v in ([e[tratamiento_de(e)]] + trozos(e)) for x in (v.get("dibujo"), v.get("maqueta")) if x in (*UNIDADES, *LUGARES)]
    cual = o.d.get("dibujo") or next(iter(sigue), "ministerio")
    x, y, w, _ = o.sitio
    letras = [("po-antetitulo", f"{o.r['capitulo']} {n} / {total}", 50, 1), ("po-titulo-capitulo", o.d["titulo"], 128 if o.v else 132, 4 if o.v else 5, {"titulo": True, "aire": 14})]
    ancho = w if o.v else 860
    alto = o.pila(letras, ancho, 480 if o.v else 700)[2]
    mx, base, lado = (560, 1335, 820) if o.v else (1460, 930, 820)
    cam = o.mesa("frente", taller, taller.pon(cual, mx, base, lado) + _primer_plano(o, taller), canto=600 if o.v else 420)
    o.entran(o.letras(letras, x, y if o.v else 130 + max(0, (640 - alto) / 2), ancho, alto + 10, clase="po-en-aire po-en-vivo"), 0.3, 0.14)
    o.camara(cam, [(0, 1.0, o.ancho / 2, o.alto / 2, 0), (0.5, 1.12 if o.v else 1.07, mx, base - lado * (0.3 if o.v else 0.42), 1.6)], [(1.2 if o.v else 1.1, mx + 60, base - lado * 0.35), (1.0, o.ancho / 2, o.alto / 2)])
    o.velo(y + alto) if o.v else None
    o.suena(0.1, "impact_1", 0.08)


DIBUJA = {"documento": documento, "cifra": cifra, "antes_despues": antes_despues, "decisiones": decisiones, "quien": quien, "promesa": promesa,
          "declaracion": declaracion, "mapa": mapa, "foto": foto, "version": version, "cierre": cierre, "capitulo": capitulo}
NOMBRES = {"documento": "Documento", "cifra": "Cifra", "antes_despues": "Antes y después", "decisiones": "Decisiones", "quien": "Quién decide y quién paga",
           "promesa": "Promesa y resultado", "declaracion": "Declaración", "mapa": "Mapa", "foto": "Foto", "version": "La otra versión", "cierre": "Cierre",
           "capitulo": "Capítulo"}


# ---------------------------------------------------------------------------------------------------- los subtítulos y el sonido

# En mayúsculas, con una de las dos letras del diseño, hasta tres palabras, y en su placa oscura (`.po-subs`): se leen igual sobre un
# papel blanco, que la cámara puede pasar por ahí de camino. Se miden en un cuadro algo más angosto, para que en
# vertical no lleguen a los botones de la derecha.
SUBTITULO = {"vertical": (1346, 1449), "horizontal": (948, 1038)}  # dónde cae su placa, de arriba abajo
TAM_SUBS = {"vertical": 71, "horizontal": 62}
ANCHO_SUBS = {"vertical": 1000, "horizontal": 1600}
ABAJO_SUBS = {"vertical": 480, "horizontal": 50}
_CIFRA = re.compile(r"\d|^[$€£%]+$")


def lineas_de(palabras: list[tuple[float, float, str]], formato: str, a: dict) -> list:
    letra = aspecto.DISENOS[a["diseno"]]["subs"]
    ancho, alto = ANCHO_SUBS[formato], FORMATOS[formato][1]
    tam = TAM_SUBS[formato] / ancho
    estilo = {"palabras": 3 if formato == "vertical" else 5, "archivo": aspecto.FUENTES[letra][0], "tam_v": tam, "tam_h": tam, "punto": False}
    # Sin comillas (`SKILL.md`): fuera antes de medir.
    lineas = grupos_de_lineas([(i, f, re.sub("[«»“”„]", "", t).upper()) for i, f, t in palabras], estilo, ancho, alto)
    for antes, sola in zip(lineas, lineas[1:]):
        # Una palabra no se queda sola en su línea: se lleva la última de la de antes, si es la misma frase y caben.
        if len(sola) == 1 and len(antes) > 2 and sola[0][0] - antes[-1][1] < 0.2 and not re.search(r"[.,;:?!»]$", antes[-1][2]) \
                and len(antes[-1][2] + sola[0][2]) < sum(len(t) for _, _, t in antes):
            sola.insert(0, antes.pop())
    return lineas


def subtitulos(c: Comp, lineas: list, formato: str, letra: str) -> None:
    tam = TAM_SUBS[formato]
    # Lo que mide en mayúsculas; de la que no se sabe, como la más ancha.
    ancha = aspecto.FUENTES[letra][1].removesuffix(" mixta")
    ancha = ancha if ancha in EM else "Archivo Black"
    vistas = [ps for ps in (palabras_vistas(g, punto=False) for g in lineas) if ps[-1][1] - ps[0][0] >= CUADRO]
    for ps, luego in zip(vistas, [*vistas[1:], None]):
        ini, fin, s = ps[0][0], ps[-1][1], c.uid("s")
        # Entre dos líneas seguidas la placa no se apaga: parpadearía.
        if luego and 0 < luego[0][0] - fin <= 0.3:
            fin = luego[0][0]
        partes = " ".join(f'<span{" class=" + chr(34) + "num" + chr(34) if _CIFRA.search(t) else ""}>{esc(t)}</span>' for _, _, t in ps)
        c.clip(ini, fin, f'<div class="po-pie-video" style="bottom:{ABAJO_SUBS[formato]}px"><div class="po-subs" id="{s}" style="font-size:{tam}px"'
                         f'{caja(ANCHO_SUBS[formato] - 120, tam, ancha)}>{partes}</div></div>', 90000, pieza="subtitulo", style="inset:0")


def cues_de(escenas_t: list[dict], leido: dict) -> list[tuple[float, str, float]]:
    """Los efectos del video, en (segundo, nombre, ganancia): los de lo que cae, se estampa o se apaga, en el momento en que se ve
    (`Toma.suena`). Los usan la mezcla y las pistas del Editor. Dos iguales casi a la vez son uno."""
    total = escenas_t[-1]["t1"]
    c, van = _dibujar(leido, escenas_t, [["x.jpg"] * len(archivos_de(e)) for e in escenas_t], total, None, None)
    cues = [(0.0, "subboom_1", 0.09)]
    for t, nombre, g in sorted(van["suena"]):
        if t < total - 0.05 and not any(n == nombre and t - a < 0.09 for a, n, _ in cues[-6:]):
            cues.append((t, nombre, g))
    return cues


# ------------------------------------------------------------------------------------------------------------------- la edición


def en_public(proyecto: Path, archivo) -> str:
    """Una foto, relativa a `public/`, que es lo único que Remotion sirve: la de fuera entra por un enlace duro en
    `public/material/`, y su original sigue en `fuentes/`. El nombre lleva su carpeta: dos «1.jpg» no son la misma."""
    p = Path(archivo)
    p = p if p.is_absolute() else proyecto / p
    try:
        return p.resolve().relative_to((proyecto / "public").resolve()).as_posix()
    except ValueError:
        pass
    destino = proyecto / "public" / "material" / f"a-{hashlib.sha1(str(archivo).encode()).hexdigest()[:6]}-{p.name}"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.unlink(missing_ok=True)
    try:
        os.link(p, destino)
    except OSError:
        shutil.copy2(p, destino)
    return f"material/{destino.name}"


def _proporcion(proyecto: Path | None):
    def de(src: str) -> float:
        """Ancho entre alto de una imagen de public/; si no se puede leer, una hoja carta."""
        return (medidas.proporcion(proyecto / "public" / src) if proyecto else None) or 0.77
    return de


def _dibujar(leido: dict, escenas_t: list[dict], srcs: list[list[str]], total: float, huecos: list[list] | None, proyecto: Path | None) -> tuple[Comp, dict]:
    ancho, alto = FORMATOS[leido["formato"]]
    # `editables`: la plantilla funde lo que el Editor cambia en las letras y los subtítulos (`public/edicion.json`).
    c = Comp(max([e["t1"] for e in escenas_t] + [total]), ancho, alto, cid="pol", editables=True)
    c.css.append(aspecto.css(leido["datos"]["aspecto"]))
    van = {"capitulo": 0, "capitulos": sum("capitulo" in e for e in escenas_t), "numeros": numeracion(escenas_t), "no_caben": [], "suena": [],
           "proporcion": _proporcion(proyecto), "escenas": escenas_t}
    antes, viejas = None, []
    for k, e in enumerate(escenas_t):
        t = tratamiento_de(e)
        # Lo de antes sigue ahí mientras la cámara llega a lo siguiente.
        sale = c.dur if k + 1 == len(escenas_t) else min(c.dur, e["t1"] + PASA + CUADRO)
        o = Toma(c, leido, k, e, sale, van, huecos[k] if huecos else None)
        c.escena(f"{k + 1} · {NOMBRES[t]}", e["t0"], e["t1"])
        desde = len(c.els)
        DIBUJA[t](o, srcs[k])
        suyas = c.els[desde:]
        o.cambio(antes, suyas, viejas)
        antes, viejas = o, suyas
    return c, van


def componer(leido: dict, escenas_t: list[dict], srcs: list[list[str]], total: float, subs: list, huecos: list[list] | None = None,
             proyecto: Path | None = None) -> tuple[Comp, list[str]]:
    """La composición, sin escribirla, y los textos que no caben."""
    c, van = _dibujar(leido, escenas_t, srcs, total, huecos, proyecto)
    subtitulos(c, subs, leido["formato"], aspecto.DISENOS[leido["datos"]["aspecto"]["diseno"]]["subs"])
    return c, van["no_caben"]


def no_caben(leido: dict) -> list[str]:
    """Los textos que no entran en su sitio, medidos con su letra antes de que haya voz."""
    escenas_t = [{**e, "t0": 6.0 * k, "t1": 6.0 * (k + 1), "golpes": [None] * len(trozos(e))} for k, e in enumerate(leido["escenas"])]
    return componer(leido, escenas_t, [["x.jpg"] * len(archivos_de(e)) for e in escenas_t], 6.0 * len(escenas_t), [])[1]


def armar(escenas_t: list[dict], archivos: list[list], proyecto: Path, leido: dict, total: float, subs: list, sonido: dict | None = None) -> None:
    """La edición entera: `src/edicion.json`. `archivos[k]` son los de la escena k, en el orden de `archivos_de`."""
    proyecto = Path(proyecto).resolve()
    srcs = [[en_public(proyecto, f) for f in fs] for fs in archivos]
    # La foto de un documento no se cambia desde el Editor: su frase está recuadrada en un sitio de ese papel.
    sueltos = [{**e, "material": [] if "documento" in e else archivos_de(e)} for e in escenas_t]
    con, doc = con_huecos(proyecto, sueltos, lambda e: e.get("palabra") or e["t0"], es_local, archivos)
    huecos = [[*(i.get("hueco") for i in con[k]), None, None] for k in range(len(escenas_t))]
    c, _ = componer(leido, escenas_t, srcs, total, subs, huecos, proyecto)
    c.huecos = doc
    # Comp.write escribe relativo a la raíz del proyecto.
    antes = Path.cwd()
    os.chdir(proyecto)
    try:
        c.write("src/edicion.json", tokens="public/assets/politica/analisis.css", audio="sonido.wav", title=leido["datos"]["titulo"], sonido=sonido)
    finally:
        os.chdir(antes)
