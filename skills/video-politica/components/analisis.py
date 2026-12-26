"""analisis.py — de las escenas de un análisis, ya con sus segundos, a la edición entera (`src/edicion.json`).

El agente dice qué se ve en cada palabra; aquí se decide lo demás: dónde va cada cosa en cada formato, cómo entra, cómo se
pasa a la escena siguiente y qué suena. Lo que da carácter al estilo es la franja de la prueba (`Toma.franja`): cada escena
con un hecho enseña su número y su fuente, y el mismo hecho lleva el mismo número en todo el video.

    armar(escenas_t, archivos, proyecto, leido, total, subs, sonido)   →  src/edicion.json
    cues_de(escenas_t)                                                 →  los efectos, con su segundo
    no_caben(leido)                                                    →  los textos que no entran en su sitio, sin escribir nada

Cada escena son varias capas del contrato (`video-base/scripts/comp.py`): su suelo, que tapa a la anterior; los dibujos, que
son adornos; las fotos, cada una su material; y las letras, siempre en capas editables con la caja donde caben (`data-caja`).
Los videos de antes, con sus fotos y sus titulares, los arma `director.py`.
"""
import hashlib
import os
import re
import shutil
import sys
from pathlib import Path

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
from maqueta import Taller  # noqa: E402
from medidas import cabe, mide  # noqa: E402
from momentos import palabras_de  # noqa: E402
from revisar import CAUSAS, FORMATOS, archivos_de, hechos_de, textos_de, tratamiento_de, trozos  # noqa: E402
from subtitulos import grupos_de_lineas  # noqa: E402

CUADRO = 1 / FPS
# Lo que tarda el suelo de una escena en tapar a la anterior, y desde cuándo entra lo suyo.
PASA, ENTRA = 12 * CUADRO, 9 * CUADRO
# Lo que la cámara se queda mirando lo mismo, en segundos, antes de ir a otra cosa.
QUIETA = 3.2
# La letra más chica de un cuadro, en px: la que aún se lee en un teléfono.
MINIMA = 40
# Hasta cuántas unidades de una promesa se dibujan una a una; con más, una barra.
CELDAS = 60

# Lo que Hermit escribe por su cuenta, en el idioma del video. Lo demás lo escribe el agente. Todo se cambia en el Editor.
ROTULOS = {
    "es": {"prueba": "PRUEBA", "pruebas": "PRUEBAS", "acusacion": "ACUSACIÓN", "claro": "En claro", "compuesto": "Texto original, compuesto aquí",
           "decide": "DECIDE", "paga": "PAGA", "recibe": "RECIBE", "prometido": "PROMETIDO", "hecho": "HECHO", "contexto": "EL CONTEXTO",
           "version": "LA OTRA VERSIÓN", "sin_respuesta": "NO CONTESTÓ", "datos": "LO QUE DICEN LOS DATOS", "ilustra": "Imagen ilustrativa",
           "ia": "Imagen hecha con IA", "capitulo": "CAPÍTULO", "y": "y", "su_cifra": "SU CIFRA",
           "corrientes": "Sin descontar la inflación", "constantes": "Descontada la inflación, a precios de {}", "porcentaje": "Porcentaje {}"},
    "en": {"prueba": "EVIDENCE", "pruebas": "EVIDENCE", "acusacion": "ALLEGATION", "claro": "In plain words", "compuesto": "Original wording, typeset here",
           "decide": "WHO DECIDES", "paga": "WHO PAYS", "recibe": "WHO RECEIVES", "prometido": "PROMISED", "hecho": "DONE", "contexto": "THE CONTEXT",
           "version": "THE OTHER SIDE", "sin_respuesta": "NO REPLY", "datos": "WHAT THE DATA SAYS", "ilustra": "Illustrative image",
           "ia": "AI-generated image", "capitulo": "CHAPTER", "y": "and", "su_cifra": "THEIR FIGURE",
           "corrientes": "Not adjusted for inflation", "constantes": "Adjusted for inflation: {} prices", "porcentaje": "Percent {}"},
}


def numeracion(escenas: list[dict]) -> dict[str, int]:
    """El número de cada prueba: el orden en que su hecho sale por primera vez."""
    fuera: dict[str, int] = {}
    for e in escenas:
        for h in hechos_de(e):
            fuera.setdefault(h, len(fuera) + 1)
    return fuera


def de_donde(fuente: str) -> str:
    """Lo que va antes de la dirección de una fuente: su nombre, la página y la fecha."""
    return re.split(r"\s+[—–]\s+|\s+-\s+(?=https?:)|\s*https?://", fuente)[0].strip(" ,.;")


class Toma:
    """Una escena mientras se arma: su tramo, su altura en la pila, su hueco libre y lo que se repite en los tratamientos."""

    def __init__(self, c: Comp, leido: dict, k: int, e: dict, sale: float, van: dict, huecos: list | None = None):
        self.c, self.k, self.e, self.d, self.van = c, k, e, e[tratamiento_de(e)], van
        self.hechos, self.causas, self.huecos = leido["hechos"], leido.get("causas") or {}, huecos or [None, None]
        self.ancho, self.alto = FORMATOS[leido["formato"]]
        self.v = leido["formato"] == "vertical"
        self.a = leido["datos"]["aspecto"]
        self.diseno, self.color = aspecto.DISENOS[self.a["diseno"]], aspecto.COLORES[self.a["color"]]
        self.idioma = leido["datos"].get("idioma") or "es"
        self.r = ROTULOS[self.idioma]
        self.t0, self.t1, self.sale = fr(e["t0"]), fr(e["t1"]), fr(sale)
        self.dura = self.t1 - self.t0
        self.z = 10 + k * 20
        # Lo que hay detrás del subtítulo: «claro», «oscuro» o «foto» (analisis.css).
        self.sub = "claro" if aspecto.es_claro(self.color["fondo"]) else "oscuro"
        self.tapa = PASA / 2
        # Si la escena pasa en la mesa (`mesa`), y si su papel ya lleva el número de la prueba (`sello`).
        self.en_mesa, self.lleva_sello = False, False
        # Donde va lo de la escena: (x, y, ancho, alto). La franja de la prueba se queda con su parte.
        self.sitio = (70, 220, 900, 1070) if self.v else (96, 64, 1728, 800)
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
        """Cómo aparece lo de una escena, a la manera de su diseño."""
        desde, hasta, dura, curva = {
            "hoja": ("y:46,opacity:0", "y:0,opacity:1", 0.5, "power3.out"),
            "filas": ('clipPath:"inset(0% 100% 0% 0%)"', 'clipPath:"inset(-20% -20% -20% -20%)"', 0.45, "power2.inOut"),
            "lado": ("x:130,opacity:0", "x:0,opacity:1", 0.4, "power4.out"),
            "lector": ('clipPath:"inset(0% 0% 100% 0%)"', 'clipPath:"inset(-20% -20% -20% -20%)"', 0.4, "none"),
            "tarjeta": ("scale:0.86,y:40,opacity:0", "scale:1,y:0,opacity:1", 0.5, "back.out(1.6)"),
        }[self.diseno["pasa"]]
        if self.k == 0 and t <= ENTRA + 0.3:
            return  # el video abre con su primera escena ya puesta, no con un cuadro vacío
        for n, i in enumerate(ids):
            self.a_(f"#{i}", desde, hasta, t + n * paso, dura, curva)

    def crece(self, sel: str, eje: str, x: float, y: float, t: float, dura: float = 0.6) -> None:
        """Una barra que sale de su eje; `x`, `y`, en las medidas del dibujo."""
        self.a_(sel, f'scale{eje}:0,svgOrigin:"{x:.0f} {y:.0f}"', f"scale{eje}:1", t, dura)

    def espera(self, x: float, y: float, w: float, h: float, t: float) -> None:
        """El sitio de lo que aún no se ha dicho, en un trazo fino: la mitad del cuadro no se queda vacía hasta entonces."""
        if t > ENTRA + 0.5:
            i = self.c.uid("espera")
            self.capa(f'<div class="po-espera" id="{i}"></div>', 2, "adorno", x, y, w, h)
            self.a_(f"#{i}", "opacity:1", "opacity:0", t, 0.4, "none")

    def remata(self, capas: list[dict]) -> None:
        """Lo que llevan todas las escenas: nada de esta asoma sobre la anterior mientras el suelo la tapa, y la cámara nunca está del todo quieta: lo de la escena se acerca o se aleja un poco, por turnos, sin mover el margen
        izquierdo, que es el de la franja.
        El suelo, la franja de la prueba y una foto a todo el cuadro, que ya lleva la suya, no se mueven."""
        if self.k and not self.en_mesa:
            for c in capas:
                if c["z"] - self.z not in (0, 9):
                    c["f0"] = max(c["f0"], round((self.t0 + ENTRA) * FPS))
                    if c["z"] - self.z != 7 and c["pieza"] in ("adorno", "material"):
                        self.a_(f"#{c['id']}", "opacity:0", "opacity:1", ENTRA, 0.2, "none")
        if "foto" in self.e or self.en_mesa:
            return
        s0, s1 = (1.0, 1.035) if self.k % 2 == 0 else (1.035, 1.0)
        for c in capas:
            if c["z"] - self.z in (0, 7, 9):
                continue
            x, y = (float(re.search(rf"(?:^|;){lado}:(-?\d+)px", c["style"])[1]) for lado in ("left", "top"))
            self.a_(f"#{c['id']}", f'scale:{s0},transformOrigin:"{self.sitio[0] - x:.0f}px {self.alto / 2 - y:.0f}px"', f"scale:{s1}", 0, self.sale - self.t0, "none")

    def se_enciende(self, i: str, tono: str = "") -> None:
        """Una cita que ya se ve espera apagada, y se enciende cuando la voz la dice."""
        t = self.e.get("t_cita")
        if t is None or t - self.t0 < 1.2:
            return
        letra, fondo = self.color[f"{tono}letra"], self.color["reves" if tono else "fondo"]
        mezcla = "#" + "".join(f"{round(int(letra[k:k + 2], 16) * 0.55 + int(fondo[k:k + 2], 16) * 0.45):02x}" for k in (1, 3, 5))
        self.a_(f"#{i}", f'color:"{mezcla}"', f'color:"{letra}"', t - self.t0, 0.3, "none")

    # ---- la mesa, su cámara y su luz

    def taller(self) -> Taller:
        return Taller(self.c.uid, self.a)

    def mesa(self, vista: str, taller: Taller | None = None, dibujo: str = "", html: str = "", canto: float = 0, cosas: str = "", desde: float = 0, z: int = 0,
             pieza: str = "tarjeta") -> str:
        """La escena sobre la mesa, en una sola capa que lleva la cámara: el lugar, lo dibujado (`dibujo`) y los papeles con sus letras (`html`).
        Devuelve el id de lo que se mueve."""
        t = taller or self.taller()
        self.en_mesa, self.sub = True, "foto"
        fondo = t.cenital(self.ancho, self.alto) + cosas if vista == "cenital" else t.frente(self.ancho, self.alto, canto, dibujo)
        i = self.c.uid("cam")
        capa = self.capa(f'<div class="po-cam" id="{i}">{t.svg(self.ancho, self.alto, fondo)}{html}</div>', z, pieza, desde=desde)
        if desde:
            self.a_(f"#{capa}", f"y:{self.alto}", "y:0", desde, 0.45, "power3.out")
        elif self.k:
            self.a_(f"#{capa}", "opacity:0", "opacity:1", 0, 0.2, "none")
        return i

    def camara(self, i: str, planos: list[tuple], detalles: list[tuple], hasta: float | None = None) -> None:
        """Los planos de una escena: (segundo, escala, x, y, lo que tarda en llegar). Entre uno y otro, la cámara apenas deriva; donde
        pasarían más de `QUIETA` segundos sin que mire a otra cosa, va a uno de los `detalles` (escala, x, y)."""
        fin = hasta if hasta is not None else self.sale - self.t0
        van, n = [planos[0]], 0
        for sig in [*[p for p in planos[1:] if p[0] < fin - 0.7], (fin, None)]:
            while detalles and sig[0] - (van[-1][0] + van[-1][4]) > QUIETA + 0.9:
                t = van[-1][0] + van[-1][4] + QUIETA - 0.9
                van.append((t, *detalles[n % len(detalles)], 0.9))
                n += 1
            if sig[1] is not None:
                van.append(sig if sig[0] >= van[-1][0] + van[-1][4] else (van[-1][0] + van[-1][4], *sig[1:]))
        fx, fy = self.ancho / 2, self.alto * (0.4 if self.v else 0.46)

        def sitio(s: float, cx: float, cy: float) -> str:
            # Nunca enseña lo de fuera de la mesa.
            x, y = (min(0.0, max(lado * (1 - s), f - s * c)) for lado, f, c in ((self.ancho, fx, cx), (self.alto, fy, cy)))
            return f"x:{x:.1f},y:{y:.1f},scale:{s:.4f}"

        t0, s0, x0, y0, _ = van[0]
        esta, llego = (s0, x0, y0), t0
        for k, (t, s, cx, cy, tarda) in enumerate(van[1:] + [(fin, None, None, None, 0)]):
            sigue = "" if k == 0 else ",immediateRender:false"
            deriva = (esta[0] * 1.03, *esta[1:])
            if t > llego + CUADRO:
                self.a_(f"#{i}", sitio(*esta) + ',transformOrigin:"0 0"', sitio(*deriva) + sigue, llego, t - llego, "none")
                sigue = ",immediateRender:false"
            if s is None:
                break
            self.a_(f"#{i}", sitio(*(deriva if t > llego + CUADRO else esta)) + ',transformOrigin:"0 0"', sitio(s, cx, cy) + sigue, t, tarda, "power2.inOut")
            esta, llego = (s, cx, cy), t + tarda

    def velo(self, hasta: float, desde: float = 0, z: int = 1) -> None:
        """La sombra de arriba, hasta debajo de las letras que acaban en `hasta`, para que se lean sobre lo que haya."""
        i = self.c.uid("velo")
        self.capa(f'<div class="po-velo" id="{i}" style="background:linear-gradient(rgba(6,6,8,.95),rgba(6,6,8,.88) {hasta - 30:.0f}px,rgba(6,6,8,0) {hasta + (110 if self.v else 36):.0f}px)"></div>', z, desde=desde)
        if self.k or desde:
            self.a_(f"#{i}", "opacity:0", "opacity:1", desde, 0.2, "none")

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
        return f'<div class="po-estampa" id="{i}">{html}</div>'

    def utiles(self, cuales: str = "") -> str:
        """Lo que hay siempre en la mesa de quien trabaja con papeles: un lápiz y un clip, hacia el borde."""
        x, y = (690, 1790) if self.v else (1560, 900)
        lapiz = (f'<g transform="translate({x} {y}) rotate(-24)"><path d="M10 26H420L470 44L420 62H10Z" fill="#000" opacity="0.35"/><path fill="{self.color["acento"]}" d="M0 0H390V14H0Z"/><path fill="#000" opacity="0.18" d="M0 24H390V36H0Z"/>'
                 f'<path fill="{self.color["acento"]}" d="M0 12H390V26H0Z"/><path fill="#e9c79a" d="M390 0L446 18L390 36Z"/><path fill="#1c1c20" d="M428 12L446 18L428 24Z"/><path fill="#c9ced3" d="M-26 0H0V36H-26Z"/><path fill="#d98a7c" d="M-52 2Q-58 18 -52 34H-26V2Z"/></g>')
        cx, cy = (70, 1650) if self.v else (90, 930)
        clip = "".join(f'<g transform="translate({cx + a} {cy + b}) rotate({g})"><path fill="none" stroke="{c}" stroke-width="7" stroke-linecap="round" d="M0 20V84a18 18 0 0 0 36 0V14a26 26 0 0 0 -52 0V92"/></g>'
                       for a, b, g, c in ((8, 12, 30, "rgba(0,0,0,.4)"), (0, 0, 30, "#c9ced3")))
        return lapiz + clip

    # ---- el suelo y la franja de la prueba

    def suelo(self, tono: str = "fondo", foto: str | None = None) -> str:
        """El suelo de la escena, que tapa a la anterior como lo hace su diseño. `foto`: el HTML de una imagen a todo el cuadro."""
        if tono != "fondo":
            self.sub = {"reves": "claro" if aspecto.es_claro(self.color["reves"]) else "oscuro",
                        "acento": "claro" if aspecto.es_claro(self.color["acento"]) else "oscuro", "foto": "foto"}[tono]
        pasa = self.diseno["pasa"]
        filas = "".join("<i></i>" for _ in range(6)) if pasa == "filas" and not foto else ""
        i = self.c.uid("suelo")
        hueco = self.huecos[0] if foto else None
        capa = self.capa(f'<div class="po-suelo po-suelo-{tono}{" po-con-filas" if filas else ""}" id="{i}">{foto or filas}</div>', 0, "material" if foto else "adorno", hueco=hueco)
        if self.k == 0:
            return capa
        # Cuándo tapa el suelo la línea del subtítulo, que está abajo: ahí cambia de color, ni antes ni después.
        abajo = (ABAJO_SUBS["vertical" if self.v else "horizontal"] + TAM_SUBS["vertical" if self.v else "horizontal"] / 2) / self.alto
        if pasa == "filas" and filas:
            self.tapa = int((1 - abajo) * 6) * CUADRO + (PASA - 5 * CUADRO) / 2
        elif pasa == "lector":
            self.tapa = PASA * (1 - abajo)
        elif pasa != "lado":
            self.tapa = PASA * (abajo / 8) ** 0.25
        if pasa == "filas" and filas:
            for n in range(6):
                self.a_(f"#{i} i:nth-child({n + 1})", f'scaleX:0,transformOrigin:"{0 if n % 2 == 0 else 100}% 50%"', "scaleX:1.002", n * CUADRO, PASA - 5 * CUADRO, "power2.inOut")
        elif pasa in ("hoja", "filas"):
            self.a_(f"#{i}", f"y:{self.alto}", "y:0", 0, PASA, "power3.inOut")
        elif pasa == "lado":
            self.a_(f"#{i}", f"x:{self.ancho + 80}", "x:0", 0, PASA, "power3.inOut")
        elif pasa == "lector":
            self.a_(f"#{i}", 'clipPath:"inset(0% 0% 100% 0%)"', 'clipPath:"inset(0% 0% 0% 0%)"', 0, PASA, "none")
            raya = self.c.uid("raya")
            self.capa(f'<div class="po-raya" id="{raya}"></div>', 9)
            self.a_(f"#{raya}", "y:-20", f"y:{self.alto + 20}", 0, PASA, "none")
        else:
            self.a_(f"#{i}", f'y:{self.alto},borderRadius:"90px 90px 0px 0px"', 'y:0,borderRadius:"0px 0px 0px 0px"', 0, PASA, "power3.inOut")
        return capa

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

    def nota(self, x: float, y: float, w: float, h: float) -> tuple[float, float, float, float]:
        """Al pie, lo que hace falta para leer bien una cuenta: de qué es el porcentaje y si se descontó la inflación."""
        p = self.d.get("precios")
        dice = [self.r["porcentaje"].format(self.d["de"]) if self.d.get("de") else "",
                "" if not p else self.r["corrientes"] if p == "corrientes" else self.r["constantes"].format(p)]
        if not any(dice):
            return x, y, w, h
        letra = [("po-de", " · ".join(filter(None, dice)), 40, 3 if self.v else 2)]
        alto = self.pila(letra, w, 160 if self.v else 110)[2]
        self.entran(self.letras(letra, x, y + h - alto, w, alto), ENTRA + 0.2)
        return x, y, w, h - alto - 20

    def franja(self, tono: str = "fondo", siempre: str = "") -> tuple[float, float, float, float]:
        """La prueba de esta escena: su número, de dónde sale, y cuántas van. Devuelve el sitio que queda para lo demás. Una escena sin
        hecho, o el cierre, que numera los suyos, se quedan con todo."""
        x, y, w, h = self.sitio
        suyos = [i for i in hechos_de(self.e) if i in self.hechos]
        if not suyos or "cierre" in self.e:
            return self.sitio
        hs = [self.hechos[i] for i in dict.fromkeys(suyos)]
        nums = [str(self.van["numeros"][i]) for i in dict.fromkeys(suyos)]
        acusa = any(q.acusacion for q in hs)
        cuales = nums[0] if len(nums) == 1 else f"{', '.join(nums[:-1])} {self.r['y']} {nums[-1]}"
        sello = f"{self.r['acusacion'] if acusa else self.r['prueba' if len(nums) == 1 else 'pruebas']} {cuales}"
        alto, tam_sello = (80, 44) if self.v else (76, 44)
        arriba = (siempre or self.diseno["banda"]) == "arriba"
        by = y if arriba else y + h - alto
        letra = self.diseno["texto"]
        t, _, _ = cabe(sello, w * 0.5, tam_sello, aspecto.FUENTES[letra][2], 1, MINIMA / tam_sello)
        ws = mide(sello, t, aspecto.FUENTES[letra][2]) * 1.03 + 44
        html = self.pila([("po-sello-letra", sello, tam_sello, 1)], ws, alto)[0]
        fuente = self.de_quien(hs, w - ws - 30)
        de = self.pila([("po-fuente", fuente, 40, 1)], w - ws - 30, alto)[0] if fuente else ""
        capa = self.capa(f'<div class="po-franja po-franja-{tono}{" po-de-mesa" if self.en_mesa else ""}{" po-acusa" if acusa else ""}{"" if fuente else " po-sola"}"><div class="po-sello">{html}</div>{de}</div>', 7, "tarjeta",
                         x, by, w if fuente else ws, alto)
        total = len(self.van["numeros"])
        if total <= 16:
            llega = max(int(n) for n in nums)
            puntos = "".join(f'<i class="{"po-ya" if n < llega else ""}"></i>' for n in range(total))
            cuenta = self.c.uid("cuenta")
            self.capa(f'<div class="po-cuenta po-franja-{tono}" id="{cuenta}">{puntos}</div>', 7, x=x, y=by + alto + 8 if arriba else by - 18, w=w, h=10)
            if self.k:
                self.a_(f"#{cuenta}", "opacity:0", "opacity:1", ENTRA, 0.3, "none")
        if self.k:
            self.a_(f"#{capa} .po-franja", 'clipPath:"inset(0% 100% 0% 0%)"', 'clipPath:"inset(-10% -1% -10% -1%)"', ENTRA, 0.45, "power2.out")
        quita = alto + (56 if arriba else 44)
        return (x, y + quita, w, h - quita) if arriba else (x, y, w, h - quita)

    def cabecera(self, x: float, y: float, w: float, h: float) -> tuple[float, float, float, float]:
        """El título de la escena, si lo lleva, y el sitio que queda debajo."""
        if not self.d.get("titulo"):
            return x, y, w, h
        letra = [("po-titulo", self.d["titulo"], 64, 2 if self.v else 1, {"titulo": True})]
        alto, aire = (self.pila(letra, w, 170)[2], 34) if self.v else (110, 20)
        self.entran(self.letras(letra, x, y, w, alto))
        return x, y + alto + aire, w, h - alto - aire

    def imagen(self, src: str, foco=None, n: int = 0) -> tuple[str, str]:
        x, y = foco or (0.5, 0.4)
        i = self.c.uid("img")
        return (f'<img id="{i}"{marca_de(self.huecos[n])} src="{esc(src)}" style="object-position:{x * 100:.0f}% {y * 100:.0f}%;'
                f'transform-origin:{x * 100:.0f}% {y * 100:.0f}%">', i)

    def zoom(self, i: str) -> None:
        """La cámara de siempre: la foto se acerca o se aleja, por turnos, mientras dura su escena."""
        s0, s1 = (1.0, 1.15) if self.van["fotos"] % 2 == 0 else (1.15, 1.0)
        self.van["fotos"] += 1
        self.a_(f"#{i}", f"scale:{s0}", f"scale:{s1}", 0, self.sale - self.t0, "none")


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
    se levanta, grande y subrayada, con lo demás a media luz."""
    d = o.d
    t = max(1.3, min(o.dura * 0.6, o.e["t_cita"] - o.t0 - 0.3 if o.e.get("t_cita") else o.dura * 0.38))
    w, h = (900, 1420) if o.v else (1080, 1240)
    x, y = (80, 270) if o.v else (330, 30)
    if srcs:
        return _original(o, srcs[0], t)
    a, z = d["texto"].split(d["marca"], 1)
    junto = lambda s, lado: " " if s[lado:lado + 1 or None].isspace() else ""
    raya = o.c.uid("m")
    dentro = ((f"<span>{esc(a.strip())}</span>{junto(a, -1)}" if a.strip() else "") + f'<span class="po-marca" id="{raya}">{esc(d["marca"])}</span>'
              + (f"{junto(z, 0)}<span>{esc(z.strip())}</span>" if z.strip() else ""))
    # Quién lo firma va al lado del sello; lo demás, a todo el ancho de la hoja.
    cabeza, _, ha = o.pila([("po-emisor", d["emisor"], 56 if o.v else 62, 3, {"titulo": True}), ("po-titulo-doc", d.get("titulo"), 44, 2, {"aire": 6})], w - 170 - 350, 330)
    cuerpo, _, hb = o.pila([("po-ficha-doc", f"{d['pagina']} · {d['fecha']}", 42, 1, {"aire": 8, "borde": (0, 30)}), ("po-pie-doc", o.r["compuesto"], 40, 2, {"aire": 14}), ("po-texto-doc", d["texto"], 54, 9, {"aire": 18, "alto": 1.4, "dentro": dentro})], w - 170, (1000 if o.v else 810) - ha)
    html = cabeza + cuerpo
    frase = y + 80 + ha + 160 + (hb - 160) * (len(a) + len(d["marca"]) / 2) / max(1, len(d["texto"]))
    o.a_(f"#{raya}", 'backgroundSize:"0% 0.14em"', 'backgroundSize:"100% 0.14em"', max(0.5, t - 0.2), 0.6, "power1.inOut")
    renglones = "".join(f'<i style="width:{ancho}%"></i>' for ancho in (100, 96, 99, 93, 100, 97, 41))
    papel = o.c.uid("papel")
    cam = o.mesa("cenital", cosas=o.utiles(), html=
                 f'<div class="po-papel po-debajo" style="left:{x + 26}px;top:{y + 14}px;width:{w}px;height:{h}px;transform:rotate(3.4deg)"></div>'
                 f'<div class="po-papel" id="{papel}" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px"><div class="po-margen">{html}<div class="po-renglones">{renglones}</div></div>'
                 f'{o.sello()}</div>')
    if o.k:
        o.a_(f"#{papel}", f"x:{o.ancho * 0.5:.0f},y:{o.alto:.0f},rotation:14", "x:0,y:0,rotation:-2.2", 0.05, 0.6, "power3.out")
    else:
        o.a_(f"#{papel}", "rotation:-2.2", "rotation:-2.2", 0, 0.1)
    cx = x + w / 2
    o.camara(cam, [(0, 1.0, cx, y + 420, 0), (0.9, 1.16, cx - 40, y + 330, 0.9) if o.v else (0.9, 1.07, cx - 40, y + 465, 0.9), (t, 1.9, cx, frase, 0.8)], [(1.5, cx - 90, y + 200), (1.3, cx, frase)])
    _frase(o, d["marca"], d.get("claro"), t + 0.35)


def _frase(o: Toma, texto: str, claro: str | None, t: float) -> None:
    """La frase, recortada y grande sobre lo demás a media luz; y lo mismo en claro, en una nota."""
    sombra, tira, im = o.c.uid("sombra"), o.c.uid("tira"), o.c.uid("m")
    o.capa(f'<div class="po-penumbra" id="{sombra}"></div>', 4)
    o.a_(f"#{sombra}", "opacity:0", "opacity:1", max(0, t - 0.4), 0.5, "none")
    w, tope = (960, 700) if o.v else (1500, 520)
    html, _, alto = o.pila([("po-frase", texto, 104 if o.v else 112, 6 if o.v else 4, {"titulo": True, "alto": 1.24, "dentro": f'<span class="po-marca" id="{im}">{esc(texto)}</span>'})], w - 130, tope - 90)
    x, y = (o.ancho - w) / 2, (390 if o.v else 190) + (tope - alto - 90) / 2
    o.capa(f'<div class="po-tira" id="{tira}" style="height:{alto + 96:.0f}px"><div class="po-margen-tira">{html}</div></div>', 6, "tarjeta", x, y, w, alto + 96)
    o.a_(f"#{tira}", "scale:0.62,y:90,opacity:0,rotation:-3", "scale:1,y:0,opacity:1,rotation:-1.2", t, 0.55, "power3.out")
    o.a_(f"#{im}", 'backgroundSize:"0% 0.13em"', 'backgroundSize:"100% 0.13em"', t + 0.45, min(1.2, max(0.4, o.dura - t - 0.8)), "power1.inOut")
    if claro and o.dura - t > 2:
        nota = o.c.uid("nota")
        html, _, na = o.pila([("po-claro", claro, 56, 3)], 620, 230)
        o.capa(f'<div class="po-nota" id="{nota}">{html}</div>', 7, "tarjeta", x + w - 700, y + alto + 70, 700, na + 64)
        o.a_(f"#{nota}", "x:260,y:120,opacity:0,rotation:9", "x:0,y:0,opacity:1,rotation:2.2", min(o.dura - 1.2, t + 1.7), 0.45, "power3.out")


def _original(o: Toma, src: str, t: float) -> None:
    """El documento de verdad, fotografiado, en la mesa: la cámara baja a su frase."""
    d, (zx, zy, zw, zh) = o.d, o.d["zona"]
    prop = o.van["proporcion"](src)
    w = 900 if o.v else 980
    h = w / prop
    x, y = (90, 330) if o.v else (470, 60)
    img, _ = o.imagen(src, (0.5, 0.5))
    papel = o.c.uid("papel")
    cam = o.mesa("cenital", cosas=o.utiles(), html=
                 f'<div class="po-papel po-debajo" style="left:{x + 26}px;top:{y + 14}px;width:{w}px;height:{h:.0f}px;transform:rotate(3.4deg)"></div>'
                 f'<div class="po-papel" id="{papel}" style="left:{x}px;top:{y}px;width:{w}px;height:{h:.0f}px">{img}'
                 f'<i class="po-zona" style="left:{zx * 100:.1f}%;top:{zy * 100:.1f}%;width:{zw * 100:.1f}%;height:{zh * 100:.1f}%"></i>{o.sello()}</div>', pieza="material")
    if o.k:
        o.a_(f"#{papel}", f"x:{o.ancho * 0.5:.0f},y:{o.alto:.0f},rotation:14", "x:0,y:0,rotation:-1.4", 0.05, 0.6, "power3.out")
    cx, cy = x + w * (zx + zw / 2), y + h * (zy + zh / 2)
    o.camara(cam, [(0, 1.0, x + w / 2, y + 420, 0), (0.9, 1.14, x + w / 2, y + 340, 0.9), (t, min(2.0, 0.92 * o.ancho / (w * zw)), cx, cy, 0.8)], [(1.4, cx, cy)])
    _frase(o, d["marca"], d.get("claro") or f"{d['emisor']}, {d['pagina']}, {d['fecha']}", t + 0.35)


def cifra(o: Toma, srcs: list[str]) -> None:
    """La cifra y su gráfica, con el eje en cero: hasta seis puntos son barras; más, una línea."""
    d = o.d
    serie = [(str(e), float(v)) for e, v in d["serie"]]
    o.suelo()
    x, y, w, h = o.nota(*o.franja())
    if o.v:
        texto, (gx, gy, gw, gh) = (x, y, w, 400), (x + 20, y + 500, w - 40, h - 590)
    else:
        texto, (gx, gy, gw, gh) = (x, y, 640, h), (x + 740, y + 90, w - 760, h - 170)
    ids = o.letras([("po-valor", d["valor"], 210 if o.v else 190, 1, {"titulo": True, "alto": 1.02}), ("po-que", d["que"], 56, 3 if o.v else 6, {"aire": 12}),
                    ("po-de", d.get("unidad"), 42, 2, {"aire": 10})], *texto, medio=not o.v)
    o.entran(ids)
    alto, bajo = max(0.0, *(v for _, v in serie)), min(0.0, *(v for _, v in serie))
    ey = lambda v: gy + gh * (alto - v) / (alto - bajo)
    cero, llega, dibujo, sueltas = ey(0), min(1.8, o.dura * 0.45), "", []

    def suelta(clase: str, texto_: str, cx: float, ty: float, ancho: float, t: float) -> None:
        html, i, _ = o.pila([(clase, texto_, 44, 1)], ancho, 60)
        sueltas.append(f'<div class="po-suelta" style="left:{cx - ancho / 2 - gx + 70:.0f}px;top:{ty - gy + 70:.0f}px;width:{ancho:.0f}px">{html}</div>')
        o.a_(f"#{i[0]}", "opacity:0", "opacity:1", t, 0.25, "none")

    if len(serie) <= 6:
        paso = gw / len(serie)
        for n, (rotulo, v) in enumerate(serie):
            i, t = o.c.uid("b"), 0.3 + llega * n / len(serie)
            yv = ey(v)
            dibujo += (f'<rect id="{i}" class="{"po-barra-fin" if n == len(serie) - 1 else "po-barra"}" x="{gx + paso * (n + 0.14):.0f}" y="{min(yv, cero):.0f}" '
                       f'width="{paso * 0.72:.0f}" height="{max(4, abs(yv - cero)):.0f}"/>')
            o.crece(f"#{i}", "Y", gx, cero, t)
            suelta("po-dato", como_se_escribio(v, o), gx + paso * (n + 0.5), yv - 62 if v >= 0 else yv + 8, paso, t + 0.3)
            suelta("po-eje", rotulo, gx + paso * (n + 0.5), max(gy + gh, cero) + (12 if bajo == 0 else 62), paso, 0.3)
    else:
        puntos = [(gx + gw * n / (len(serie) - 1), ey(v)) for n, (_, v) in enumerate(serie)]
        camino, i, f = "M" + "L".join(f"{a:.0f} {b:.0f}" for a, b in puntos), o.c.uid("linea"), o.c.uid("fin")
        dibujo += (f'<path class="po-linea" id="{i}" pathLength="1" d="{camino}"/><circle class="po-punto" id="{f}" cx="{puntos[-1][0]:.0f}" cy="{puntos[-1][1]:.0f}" r="16"/>')
        o.a_(f"#{i}", "strokeDashoffset:1.02", "strokeDashoffset:0", 0.3, llega, "power1.inOut")
        o.a_(f"#{f}", f'scale:0,svgOrigin:"{puntos[-1][0]:.0f} {puntos[-1][1]:.0f}"', "scale:1", 0.3 + llega, 0.3, "back.out(2)")
        valores = [v for _, v in serie]
        cuales, puestas = [len(serie) - 1, 0, valores.index(max(valores)), valores.index(min(valores))], []
        for n in dict.fromkeys(cuales):
            a, b = puntos[n]
            cx = min(max(a, gx + 70), gx + gw - 70)
            if any(abs(cx - p) < 190 for p in puestas):
                continue
            puestas.append(cx)
            arriba = n == 0 or serie[n][1] >= serie[n - 1][1]
            suelta("po-dato", como_se_escribio(serie[n][1], o), cx, b - 74 if arriba else b + 20, 190, 0.3 + llega * n / (len(serie) - 1))
            suelta("po-eje", serie[n][0], cx, gy + gh + (12 if bajo == 0 else 62), 190, 0.3)
    dibujo += f'<path class="po-cero" d="M{gx - 20:.0f} {cero:.0f}H{gx + gw + 20:.0f}"/>'
    o.capa(f'<svg viewBox="0 0 {o.ancho} {o.alto}">{dibujo}</svg>', 3)
    o.capa("".join(sueltas), 4, "tarjeta", gx - 70, gy - 70, gw + 140, gh + 200)


def antes_despues(o: Toma, srcs: list[str]) -> None:
    """Dos mitades iguales: primero el antes; en su palabra, el después y lo que cambió."""
    d = o.d
    o.suelo()
    x, y, w, h = o.cabecera(*o.nota(*o.franja()))
    cambia, aire = o.golpe(0, max(0.9, o.dura * 0.4)), 28
    van = 0
    for n, k in enumerate(("antes", "despues")):
        lado, t = d[k], ENTRA if n == 0 else max(ENTRA, cambia)
        s = (x, y + n * (h + aire) / 2, w, (h - aire) / 2) if o.v else (x + n * (w + aire) / 2, y, (w - aire) / 2, h)
        caja_ = o.c.uid("lado")
        o.espera(*s, t)
        if lado.get("foto"):
            img, i = o.imagen(srcs[van], n=van)
            o.capa(f'<div class="po-mitad po-{k}" id="{caja_}">{img}</div>', 3, "material", *s, hueco=o.huecos[van])
            o.zoom(i)
            van += 1
            ids = o.letras([("po-chapa", lado["rotulo"], 48, 1, {"borde": (44, 20)})], s[0] + 24, s[1] + s[3] - 110, s[2] - 48, 86, abajo=True)
        else:
            o.capa(f'<div class="po-mitad po-{k}" id="{caja_}"></div>', 3, "adorno", *s)
            ids = o.letras([("po-antetitulo", lado["rotulo"], 48, 1), ("po-valor", lado["valor"], 260 if o.v else 280, 1, {"titulo": True, "aire": 6})],
                           s[0] + 50, s[1] + 24, s[2] - 100, s[3] - (48 if o.v or not d.get("cambio") else 154), medio=True, clase=f"po-en-{k}")
        o.entran([caja_, *ids], t, 0.08)
    if d.get("cambio"):
        # Encima de la raya que separa los dos lados.
        ancho = 620
        cx, cy = (x + w - ancho - 20, y + h / 2 - 52) if o.v else (x + w / 2 - ancho / 2, y + h - 120)
        ids = o.letras([("po-chapa po-cambio", d["cambio"], 54, 1, {"borde": (56, 26)})], cx, cy, ancho, 104, 8, medio=True, centro=True, pieza="texto")
        o.entran(ids, max(ENTRA, cambia) + 0.45)


def decisiones(o: Toma, srcs: list[str]) -> None:
    """Quién firmó qué y cuándo: la línea avanza de una decisión a la siguiente."""
    d, pasos = o.d, o.d["pasos"]
    o.suelo()
    x, y, w, h = o.cabecera(*o.nota(*o.franja()))
    n = len(pasos)
    entra = [o.golpe(j, ENTRA + 0.2 + j * min(0.9, o.dura * 0.6 / n)) for j in range(n)]
    entra[0] = max(ENTRA, entra[0])
    linea, marcas = o.c.uid("eje"), []
    letras = [[("po-fecha", p["fecha"], 50 if o.v else 68, 1, {"titulo": True}), ("po-paso", p["que"], 48 if o.v else 58, 2 if o.v and n > 3 else 3 if o.v else 7, {"aire": 4}),
               ("po-de", p.get("quien"), 40 if o.v else 44, 1 if o.v else 3, {"aire": 4})] for p in pasos]
    if not o.v:
        # En horizontal, al medio de lo que queda: arriba del todo deja media pantalla vacía.
        baja = max(0.0, (h - 90 - max(o.pila(q, w / n - 34, h - 90)[2] for q in letras)) / 2)
        y, h = y + baja, h - baja
    if o.v:
        paso, eje = h / n, x + 26
        en = [(eje, y + paso * j + 30) for j in range(n)]
        trazo = f"M{eje} {en[0][1]:.0f}V{en[-1][1]:.0f}"
    else:
        paso, eje = w / n, y + 40
        en = [(x + paso * j + 26, eje) for j in range(n)]
        trazo = f"M{en[0][0]:.0f} {eje:.0f}H{en[-1][0]:.0f}"
    marcas = [o.c.uid("p") for _ in pasos]
    puntos = "".join(f'<rect class="po-hito-espera" x="{a - 18:.0f}" y="{b - 18:.0f}" width="36" height="36"/>' for a, b in en)
    puntos += "".join(f'<rect class="po-hito" id="{i}" x="{a - 18:.0f}" y="{b - 18:.0f}" width="36" height="36"/>' for i, (a, b) in zip(marcas, en))
    o.capa(f'<svg viewBox="0 0 {o.ancho} {o.alto}"><path class="po-camino" d="{trazo}"/><path class="po-camino-hecho" id="{linea}" pathLength="1" d="{trazo}"/>{puntos}</svg>', 3)
    for j, (p, t) in enumerate(zip(pasos, entra)):
        a, b = en[j]
        s = (a + 60, b - 32, w - 90, paso - 14) if o.v else (a - 26, b + 46, paso - 34, h - 90)
        ids = o.letras(letras[j], *s)
        o.entran(ids, t, 0.08)
        o.a_(f"#{marcas[j]}", f'scale:0,svgOrigin:"{a:.0f} {b:.0f}"', "scale:1", t, 0.35, "back.out(2)")
        if j:
            o.a_(f"#{linea}", f"strokeDashoffset:{1 - (j - 1) / (n - 1):.4f}", f"strokeDashoffset:{1 - j / (n - 1):.4f},immediateRender:{'true' if j == 1 else 'false'}", max(0, t - 0.35), 0.4, "power2.inOut")


def quien(o: Toma, srcs: list[str]) -> None:
    """Quién decide, quién paga y quién recibe, cada uno con su sitio en la mesa; las monedas salen de quien paga, pasan por quien decide
    y se amontonan donde llegan."""
    d = o.d
    van = [k for k in ("decide", "paga", "recibe") if d.get(k)]
    if o.v:
        lado, sitios, monton = 510, {"decide": (300, 850), "paga": (540, 1870), "recibe": (770, 1300)}, (300, 968)
        fichas = {"decide": (560, 590, 450), "paga": (60, 1052, 450), "recibe": (60, 1052, 450)}
    else:
        lado, sitios, monton = 450, {"paga": (350, 610), "decide": (960, 590), "recibe": (1570, 610)}, (960, 602)
        fichas = {"paga": (80, 640, 540), "decide": (690, 640, 540), "recibe": (1300, 640, 540)}
    entra = {k: max(0.0 if j == 0 else 0.4, o.golpe(j, ENTRA + j * min(1.4, o.dura * 0.3))) for j, k in enumerate(van)}
    taller, dib, html, abajo = o.taller(), "", "", {}
    for k in sorted(van, key=lambda k: sitios[k][1]):
        x, y = sitios[k]
        g = o.c.uid("sitio")
        cual = d[k].get("maqueta") or {"decide": "ayuntamiento", "paga": "casas", "recibe": "obra"}[k]
        # En vertical, quien paga ocupa todo el primer plano: debajo de los subtítulos hay dibujo, nunca letras.
        suyos = [(x, y, lado)] if k != "paga" or not o.v else [(x - 270, y - 30, 560), (x + 290, y, 600)] if cual == "casas" else [(x, y, 660)]
        dib += f'<g id="{g}">{"".join(taller.pon(cual, *u) for u in suyos)}</g>'
        if o.k or k != van[0]:
            o.a_(f"#{g}", "y:-240,opacity:0", "y:0,opacity:1", entra[k], 0.45, "bounce.out")
        fx, fy, fw = fichas[k]
        letras, _, alto = o.pila([("po-antetitulo", o.r[k], 40, 1), ("po-actor", d[k]["quien"], 58, 2, {"titulo": True}), ("po-paso", d[k].get("que"), 44, 2, {"aire": 2})], fw - 56, min(260, (1345 if o.v else 930) - 40 - fy))
        ficha = o.c.uid("ficha")
        abajo[k] = fy + alto + 40
        html += f'<div class="po-placa{" po-se-va" if k == "paga" and o.v and "recibe" in van else ""}" id="{ficha}" style="left:{fx}px;top:{fy}px;width:{fw}px;height:{alto + 40:.0f}px">{letras}</div>'
        o.a_(f"#{ficha}", "y:40,opacity:0", "y:0,opacity:1", entra[k] + 0.3, 0.35)
        if k == "paga" and o.v and "recibe" in van:
            o.a_(f"#{ficha}", "x:0", "x:-620,immediateRender:false", max(entra["paga"] + 1.2, entra["recibe"] - 0.15), 0.35, "power2.in")
    # El dinero está en la mesa desde el principio, delante de quien decide: quien paga lo aumenta y quien recibe se lo lleva.
    mx, my = monton
    pila = [(mx + (n % 4 - 1.5) * 66 + (n // 4) * 14, my - (n // 4) * 26 + (n % 4 % 2) * 14) for n in range(12)]
    suyo = lambda n: (sitios["recibe"][0] + lado * (-0.4 if o.v else -0.5) + (n % 3) * 62, sitios["recibe"][1] + (24 if o.v else -6) - (n // 3) * 26 + (n % 3) * 9)
    r = 40
    for n, (x, y) in enumerate(pila):
        m, s = o.c.uid("m"), o.c.uid("m")
        dib += f'<g id="{m}"><g id="{s}">{taller.moneda(r)}</g></g>'
        t0 = 0.05 + n * 0.07
        paga = n >= 6 and entra["paga"] > 0.3
        if paga:
            # La otra mitad sale de las casas de quien paga.
            t0 = entra["paga"] + 0.6 + (n - 6) * 0.13
            o.a_(f"#{m}", f"x:{sitios['paga'][0]},y:{sitios['paga'][1] - (420 if o.v else lado * 0.2):.0f}", f"x:{x:.0f},y:{y:.0f}", t0, 0.7, "power1.inOut")
            o.a_(f"#{s}", "y:0", "y:-150,yoyo:true,repeat:1", t0, 0.35, "sine.out")
            o.a_(f"#{m}", "opacity:0", "opacity:1", t0, CUADRO, "none")
        else:
            o.a_(f"#{m}", f"x:{x:.0f},y:{y - 420:.0f},opacity:0", f"x:{x:.0f},y:{y:.0f},opacity:1", t0, 0.35, "bounce.out")
        if "recibe" in van and n % 4 != 3:
            fx, fy = suyo(n - n // 4)
            t1 = entra["recibe"] + 0.45 + (11 - n) * 0.09
            if t1 > t0 + 0.8:
                o.a_(f"#{m}", f"x:{x:.0f},y:{y:.0f}", f"x:{fx:.0f},y:{fy:.0f},immediateRender:false", t1, 0.75, "power1.inOut")
                o.a_(f"#{s}", "y:0", "y:-170,yoyo:true,repeat:1,immediateRender:false", t1, 0.375, "sine.out")
    cam = o.mesa("frente", taller, dib, html, canto=(500 if o.v else 300))
    # Lo más bajo que llega una placa antes de los subtítulos, y a qué altura mira la cámara para que no llegue.
    fondo, fy = (1340, o.alto * 0.4) if o.v else (930, o.alto * 0.46)

    def a_ver(k: str, s: float) -> tuple[float, float, float]:
        return s, (sitios[k][0] + fichas[k][0] + fichas[k][2] / 2) / 2, max(sitios[k][1] - lado * 0.3, max(abajo.values()) - (fondo - fy) / s)

    planos = [(0, 1.0, o.ancho / 2, o.alto / 2, 0)] if entra[van[0]] < 0.3 else [(0, 2.4, mx, my - 20, 0)]
    for k in van:
        if entra[k] > 0.3:
            planos.append((max(0.3, entra[k] - 0.1), *a_ver(k, 1.05 if o.v else 1.16), 0.7))
    planos.append((max(entra.values()) + 2.4, 1.0, o.ancho / 2, o.alto / 2, 0.9))
    o.camara(cam, planos, [(1.3, mx, my - 60), (1.0, o.ancho / 2, o.alto / 2)])
    o.franja("foto", siempre="arriba")


def _contados(o: Toma, taller, cual: str, n: int, vivos: int, y0: float, y1: float, t: float, apaga: bool) -> tuple[str, list[tuple[float, float, float]]]:
    """`n` maquetas llenando la mesa y dónde está cada una. Con `apaga`, empiezan todas con luz y desde `t` se quedan a oscuras las que
    pasan de `vivos`; sin ella, van llegando."""
    sitios, dib = taller.filas(n, o.ancho, y0, y1, *((1.0, 1.0) if cual != "persona" else (0.62, 1.7))), ""
    for j, (x, y, lado) in enumerate(sitios):
        if apaga and j >= vivos:
            i = o.c.uid("u")
            dib += taller.pon(cual, x, y, lado, i)
            # `autoAlpha` y no `opacity`: apagar una luz no es la salida de la capa (`esSalida`, en la plantilla).
            o.a_(f"#{i}", "autoAlpha:1", "autoAlpha:0", t + 0.75 * (n - 1 - j) / max(1, n - vivos), 0.12, "none")
        elif apaga:
            dib += taller.pon(cual, x, y, lado)
        else:
            i = o.c.uid("u")
            dib += f'<g id="{i}">{taller.pon(cual, x, y, lado)}</g>'
            o.a_(f"#{i}", "opacity:0,y:-40", "opacity:1,y:0", t + 1.3 * j / n, 0.18, "power2.out")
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
        dib, sitios = _contados(o, taller, cual, int(total), int(logrado), 720 if o.v else 440, o.alto - (24 if o.v else 34), t, True)
    else:
        # Demasiados para contarlos: una fila que se queda a oscuras a partir de donde se llegó.
        n = 24
        dib, sitios = _contados(o, taller, cual, n, round(n * logrado / total), 720 if o.v else 440, o.alto - (24 if o.v else 34), t, True)
    cam = o.mesa("frente", taller, dib, canto=canto)
    borde = sitios[min(len(sitios) - 1, max(0, int(len(sitios) * logrado / total)))]
    primero = sitios[min(1, len(sitios) - 1)]
    o.camara(cam, [(0, 1.0, o.ancho / 2, o.alto / 2, 0), (t + 1.5, 1.5, borde[0], _bajo_las_letras(o, 1.5), 0.9), (t + 4.2, 1.0, o.ancho / 2, o.alto / 2, 1.0)],
             [(1.7, primero[0], _bajo_las_letras(o, 1.7)), (1.0, o.ancho / 2, o.alto / 2)])
    x, y, w, h = o.franja("foto", siempre="arriba")
    o.velo(590 if o.v else 405)
    col = (w - 40) / 2 if o.v else 520
    numero = lambda clave, n: [("po-antetitulo", o.r[clave], 44, 1), ("po-numero", como_se_escribio(n, o), 220 if o.v else 200, 1, {"titulo": True, "alto": 0.98})]
    uno = o.letras(numero("prometido", meta), x, y, col, 290, clase="po-en-foto")
    dos = o.letras(numero("hecho", logrado), x + col + 40, y, col, 290, clase="po-en-foto po-en-vivo")
    if o.k:
        o.entran(uno)
    o.a_(f"#{dos[0]}", "opacity:0", "opacity:1", t, 0.2, "none")
    o.a_(f"#{dos[1]}", "opacity:0,scale:1.5", "opacity:1,scale:1", t + 0.05, 0.35, "power3.out")


def declaracion(o: Toma, srcs: list[str]) -> None:
    """Lo que dijo, tal cual, quién, dónde y cuándo, y debajo lo que hace falta saber para entenderlo."""
    d = o.d
    o.suelo()
    x, y, w, h = o.franja()
    firma = [("po-quien", d["quien"], 50, 2, {"titulo": True}), ("po-de", d["cargo"], 42, 2, {"aire": 2}), ("po-de", f"{d['donde']}, {d['fecha']}", 40, 2, {"aire": 2})]
    ctx = [("po-antetitulo", o.r["contexto"], 42, 1), ("po-paso", d["contexto"], 48, 4 if o.v else 3, {"aire": 6})]
    if o.v:
        lado = 250 if srcs else 0
        cara, fir = (x, y, lado, lado), (x + lado + (36 if lado else 0), y, w - lado - (36 if lado else 0), 250)
        cita, con = (x, y + 280, w, h - 280 - 330), (x, y + h - 300, w, 300)
    else:
        col = 470
        cara = (x, y, col, h - 270) if srcs else None
        fir = (x, y + h - 250, col, 250) if srcs else (x, y, col, h)
        cita, con = (x + col + 70, y, w - col - 70, h - 270), (x + col + 70, y + h - 240, w - col - 70, 240)
    if srcs:
        img, i = o.imagen(srcs[0], d.get("foco"))
        marco = o.c.uid("cara")
        o.capa(f'<div class="po-retrato" id="{marco}">{img}</div>', 4, "material", *cara, hueco=o.huecos[0])
        o.entran([marco])
        o.a_(f"#{i}", "scale:1.02", "scale:1.1", 0, o.sale - o.t0, "none")
    o.entran(o.letras(firma, *fir, medio=o.v or not srcs), ENTRA + 0.1)
    dice = o.letras([("po-cita", f"«{d['texto']}»", 96, 7 if o.v else 5, {"titulo": True})], *cita, medio=True)
    o.entran(dice, ENTRA + 0.25)
    o.se_enciende(dice[0])
    ficha = o.c.uid("ficha")
    o.capa(f'<div class="po-ficha po-contexto" id="{ficha}"></div>', 3, "adorno", *con)
    ids = o.letras(ctx, con[0] + 40, con[1] + 16, con[2] - 80, con[3] - 32, medio=True, clase="po-en-contexto")
    o.entran([ficha, *ids], min(2.4, o.dura * 0.45), 0.08)


def mapa(o: Toma, srcs: list[str]) -> None:
    """Dónde pasa: los lugares con su número en el mapa y, al lado, cuál es cada uno."""
    d, lugares = o.d, o.d["lugares"]
    o.suelo()
    x, y, w, h = o.franja()
    n = len(lugares)
    fila = 118 if any(p.get("dato") for p in lugares) else 76
    if o.v:
        tit, leyenda = (x, y, w, 150), (x, y + h - fila * n, w, fila)
        vent = (x, y + 170, w, h - 170 - fila * n - 24)
    else:
        vent = (x, y, 1060, h)
        tit, leyenda = (x + 1120, y, w - 1120, 200), (x + 1120, y + 230, w - 1120, min(150, (h - 230) / n))
    o.entran(o.letras([("po-titulo", d["titulo"], 64, 2 if o.v else 3, {"titulo": True})], *tit))
    m = Mapa(lugares, vent[2], vent[3])
    pines, marcas = "", [o.c.uid("p") for _ in lugares]
    for j, p in enumerate(lugares):
        a, b = m.punto(float(p["lon"]), float(p["lat"]))
        t = max(ENTRA, o.golpe(j, ENTRA + 0.4 + 0.5 * j))
        pines += f'<g id="{marcas[j]}"><circle class="po-pin" cx="{a:.0f}" cy="{b:.0f}" r="{34 if n > 1 else 24}"/>' + (
            f'<text class="po-pin-letra" x="{a:.0f}" y="{b + 15:.0f}">{j + 1}</text>' if n > 1 else "") + "</g>"
        o.a_(f"#{marcas[j]}", f'scale:0,svgOrigin:"{a:.0f} {b:.0f}"', "scale:1", t, 0.4, "back.out(2)")
        # El número de la leyenda es el del pin: un dibujo, no un texto que cambiar.
        s = (leyenda[0], leyenda[1] + leyenda[3] * j, leyenda[2], leyenda[3])
        mueve = 74 if n > 1 else 0
        if n > 1:
            num = o.c.uid("num")
            o.capa(f'<svg viewBox="0 0 60 60" id="{num}"><circle class="po-pin" cx="30" cy="30" r="28"/><text class="po-pin-letra" x="30" y="45">{j + 1}</text></svg>', 5, "adorno", s[0], s[1] + 6, 60, 60)
            o.entran([num], t)
        o.entran(o.letras([("po-lugar", p["nombre"], 52, 1, {"titulo": True}), ("po-de", p.get("dato"), 40, 1 if o.v else 2)], s[0] + mueve, s[1], s[2] - mueve, s[3]), t)
    im = o.c.uid("mapa")
    o.capa(f'<div class="po-ventana po-mapa" id="{im}"><svg viewBox="0 0 {vent[2]:.0f} {vent[3]:.0f}"><path class="po-tierra" d="{m.tierra}"/><path class="po-pais" d="{m.suyos}"/>{pines}</svg></div>', 3, "adorno", *vent)
    o.entran([im])


def foto(o: Toma, srcs: list[str]) -> None:
    """La foto de siempre, a todo el cuadro, con su titular; dice dónde y cuándo es, o que no es la del hecho."""
    d = o.d
    img, i = o.imagen(srcs[0], d.get("foco"))
    o.suelo("foto", f'{img}<div class="po-vela"></div>')
    o.zoom(i)
    x, y, w, h = o.franja("foto")
    ilustra = {True: o.r["ilustra"], "ia": o.r["ia"]}.get(d.get("ilustra"))
    letras = [("po-chapa po-ilustra" if ilustra else "po-chapa", ilustra or f"{d['fecha']} · {d['lugar']}", 42, 2, {"borde": (40, 16)}),
              ("po-titular", d.get("titular"), 112 if o.v else 104, 4 if o.v else 3, {"titulo": True, "aire": 18})]
    alto = 640 if o.v else 480
    o.entran(o.letras(letras, x, y + h - alto - 16, w if o.v else 1300, alto, abajo=True))


def version(o: Toma, srcs: list[str]) -> None:
    """Lo que respondió: su carta llega doblada a la misma mesa y se abre cuando la voz la lee; después, su cifra, dibujada como las
    demás. Si no contestó, los sobres que se le mandaron, uno por uno."""
    d = o.d
    partes = [*([("cifra", d["cifra"])] if d.get("cifra") else []), *(("intento", p) for p in d.get("intentos") or []), *([("datos", d["datos"])] if d.get("datos") else [])]
    calla = d.get("sin_respuesta")
    lee = min(o.dura * 0.5, max(0.7, o.e["t_cita"] - o.t0 - 0.35)) if o.e.get("t_cita") else 0.9
    w = 920 if o.v else 1240
    x, y = (o.ancho - w) / 2, 330 if o.v else 70
    margen = 150
    cabeza, _, ha = o.pila([("po-chapa po-chapa-version", o.r["version"], 44, 1, {"borde": (44, 18)}), ("po-quien", d["quien"], 62, 2, {"titulo": True, "aire": 24}), ("po-de", d["fecha"], 42, 1, {"aire": 2})],
                           w - margen, 330)
    cuerpo, _, hb = o.pila([("po-antetitulo", o.r["sin_respuesta"] if calla else None, 44, 1), ("po-cita", calla or f"«{d['texto']}»", 88 if o.v else 92, 7 if o.v else 4, {"titulo": True})],
                           w - margen, min(640, 860 - ha) if o.v else min(430, 690 - ha))
    ha, hb = ha + 100, hb + 100
    # La carta llega sobre su sobre abierto: hasta que se lee, es lo que hay en la mesa.
    sw, sh = w + 90, 760 if o.v else 640
    sobre = (f'<svg class="po-sobre-abierto" style="left:-45px;top:{ha * 0.42:.0f}px;width:{sw}px;height:{sh}px" viewBox="0 0 {sw} {sh}"><path class="po-solapa" d="M0 0H{sw}V{sh}H0Z"/>'
             f'<path class="po-bolsa" d="M0 {sh * 0.34:.0f}L{sw / 2} {sh * 0.72:.0f}L{sw} {sh * 0.34:.0f}V{sh}H0Z"/><path class="po-canto" d="M0 {sh}L{sw * 0.42:.0f} {sh * 0.66:.0f}M{sw} {sh}L{sw * 0.58:.0f} {sh * 0.66:.0f}M0 {sh * 0.34:.0f}L{sw / 2} {sh * 0.72:.0f}L{sw} {sh * 0.34:.0f}"/></svg>')
    carta, hoja, luz = o.c.uid("papel"), o.c.uid("hoja"), o.c.uid("luz")
    cam = o.mesa("cenital", cosas=o.utiles("version"), html=
                 f'<div class="po-carta-toda" id="{carta}" style="left:{x:.0f}px;top:{y}px;width:{w}px;height:{ha + hb:.0f}px">{sobre}'
                 f'<div class="po-papel po-pliego" id="{hoja}" style="left:0;top:{ha - 1:.0f}px;width:{w}px;height:{hb:.0f}px"><div class="po-margen po-margen-cita">{cuerpo}</div><i class="po-doblez" id="{luz}"></i></div>'
                 f'<div class="po-papel" style="left:0;top:0;width:{w}px;height:{ha:.0f}px"><div class="po-margen">{cabeza}</div></div>{o.sello()}</div>')
    if o.k:
        o.a_(f"#{carta}", f"x:{-o.ancho},y:{o.alto * 0.3:.0f},rotation:-12", "x:0,y:0,rotation:1.4", 0.05, 0.6, "power3.out")
    o.a_(f"#{hoja}", 'scaleY:0,transformOrigin:"50% 0%"', "scaleY:1", lee, 0.45, "power2.inOut")
    o.a_(f"#{luz}", "autoAlpha:1", "autoAlpha:0", lee, 0.5, "power1.in")
    medio = x + w / 2
    cuando = [max(lee + 1.4, o.golpe(j, min(o.dura - 1.5, lee + 2.4 + 2.2 * j))) for j in range(len(partes))]
    o.camara(cam, [(0, 1.18, medio, y + ha * 0.6, 0), (lee, 1.0, medio, y + (ha + hb) * 0.5, 0.7)], [(1.24, medio, y + ha + hb * 0.45), (1.0, medio, y + (ha + hb) * 0.5)],
             hasta=cuando[0] if partes and partes[0][0] == "cifra" else None)
    pie = y + ha + hb + 40
    if partes and partes[0][0] == "cifra":
        _su_cifra(o, partes[0][1], cuando[0])
        partes, cuando, pie = partes[1:], cuando[1:], 1010 if o.v else 640
    for j, ((k, p), t) in enumerate(zip(partes, cuando)):
        i = o.c.uid("nota")
        if k == "intento":
            # En vertical, cada sobre cae encima del anterior; en horizontal, a su lado.
            iw, ih = (760, 300) if o.v else (560, 280)
            ix, iy = (160 + 16 * j, min(pie, 1040) + 10 * j) if o.v else (90 + 590 * j, min(pie, 640))
            html = o.pila([("po-quien", p["fecha"], 62, 1, {"titulo": True}), ("po-paso", p["como"], 44, 2)], iw - 120, ih - 50)[0]
            o.capa(f'<div class="po-sobre" id="{i}"><svg viewBox="0 0 {iw} {ih}"><path d="M0 0L{iw / 2} {ih * 0.56}L{iw} 0"/><path d="M0 {ih}L{iw * 0.4} {ih * 0.46}M{iw} {ih}L{iw * 0.6} {ih * 0.46}"/></svg><div class="po-en-sobre">{html}</div></div>',
                   6 + j, "tarjeta", ix, iy, iw, ih)
            o.a_(f"#{i}", f"x:{o.ancho},y:-200,rotation:24", f"x:0,y:0,rotation:{(-3, 2.4, -1.6)[j % 3]}", t, 0.5, "power3.out")
        else:
            nw = 860 if o.v else 900
            html, _, na = o.pila([("po-antetitulo", o.r["datos"], 42, 1), ("po-claro", p["texto"], 60, 4, {"aire": 6})], nw - 100, 330)
            nx, ny = ((o.ancho - nw) / 2, min(pie, 1290 - na - 80)) if o.v else (o.ancho - nw - 90, min(pie, 900 - na - 80))
            o.capa(f'<div class="po-tira po-tira-datos" id="{i}">{html}</div>', 9, "tarjeta", nx, ny, nw, na + 80)
            o.a_(f"#{i}", "y:700,opacity:0,rotation:7", "y:0,opacity:1,rotation:-1.4", t, 0.5, "power3.out")
    o.franja("foto") if not o.lleva_sello else None


def _su_cifra(o: Toma, p: dict, t: float) -> None:
    """La cifra de quien responde, con el mismo trato que la de quien acusa: contada en la mesa si se puede, y si no, sobre la suya."""
    taller, vista = o.taller(), o.c.uid("vista")
    canto = 520 if o.v else 390
    n = next((int(v) for _, v, _ in numeros(p["valor"]) if v.isdigit() and 0 < int(v) <= 200), 0) if p.get("dibujo") else 0
    dib, sitios = _contados(o, taller, p["dibujo"], n, n, 720 if o.v else 440, o.alto - (24 if o.v else 34), t + 0.1, False) if n else (taller.pon("edificio", o.ancho / 2, o.alto * 0.86, o.alto * 0.4), [(o.ancho / 2, o.alto * 0.8, 400)])
    cam = o.mesa("frente", taller, dib, canto=canto, desde=t, z=4)
    a, b = sitios[len(sitios) // 3], sitios[-len(sitios) // 4]
    o.camara(cam, [(t, 1.0, o.ancho / 2, o.alto / 2, 0), (t + 1.7, 1.7, a[0], _bajo_las_letras(o, 1.7), 0.9)], [(1.0, o.ancho / 2, o.alto / 2), (1.9, b[0], _bajo_las_letras(o, 1.9))])
    x, y, w, _ = o.sitio
    o.velo(y + (400 if o.v else 330), t + 0.3, 5)
    ids = o.letras([("po-antetitulo", o.r["su_cifra"], 44, 1), ("po-numero", p["valor"], 220 if o.v else 200, 1, {"titulo": True, "alto": 0.98}), ("po-paso", p["que"], 58, 2, {"aire": 4})], x, y, w, 460, 6,
                   clase="po-en-foto po-en-vivo", desde=t)
    for j, i in enumerate(ids):
        o.a_(f"#{i}", f"opacity:0,{'scale:1.4' if j == 1 else 'y:20'}", f"opacity:1,{'scale:1' if j == 1 else 'y:0'}", t + 0.4 + 0.12 * j, 0.3)


def cierre(o: Toma, srcs: list[str]) -> None:
    """Los hechos que quedan, cada uno con el número de su prueba, y la pregunta."""
    d, hs = o.d, o.d["hechos"]
    o.suelo()
    x, y, w, h = o.sitio
    n = len(hs)
    if o.v:
        zona, preg, fila = (x, y, w), (x, y + h * 0.56, w, h * 0.44), h * 0.53 / n
    else:
        zona, preg, fila = (x, y, 800), (x + 900, y, w - 900, h), h / n
    for j, q in enumerate(hs):
        t, b = max(ENTRA, o.golpe(j, ENTRA + 0.7 * j)), zona[1] + fila * j
        suyos = [i for i in dict.fromkeys([q["hecho"]] if isinstance(q["hecho"], str) else q["hecho"]) if i in o.van["numeros"]]
        num, raya = o.c.uid("num"), o.c.uid("raya")
        o.espera(zona[0], b + (fila - 108) / 2, 92, 92, t)
        o.capa(f'<svg viewBox="0 0 92 92" id="{num}"><rect class="po-hito-num" x="2" y="2" width="88" height="88"/><text class="po-num-letra" x="46" y="64">'
               f'{o.van["numeros"][suyos[0]] if suyos else j + 1}</text></svg>', 5, "adorno", zona[0], b + (fila - 108) / 2, 92, 92)
        o.capa(f'<div class="po-renglon" id="{raya}"></div>', 4, "adorno", zona[0], b + fila - 8, zona[2], 4)
        ids = o.letras([("po-hecho", q["texto"], 56, 3 if o.v else 4)], zona[0] + 122, b, zona[2] - 122, fila - 16, medio=True)
        o.entran([num, *ids], t, 0.08)
        o.a_(f"#{raya}", 'scaleX:0,transformOrigin:"0% 50%"', "scaleX:1", t, 0.5)
    t = o.golpe(n, max(o.golpe(n - 1, ENTRA + 0.7 * (n - 1)) + 0.8, min(1.4, o.dura * 0.4)))
    # Hasta que se pregunta, en su sitio espera el signo.
    signo = o.c.uid("signo")
    o.capa(f'<div class="po-signo" id="{signo}" style="font-size:{min(preg[3] * 0.9, 560):.0f}px">?</div>', 2, "adorno", *preg)
    o.a_(f"#{signo}", "opacity:1", "opacity:0", max(ENTRA, t - 0.1), 0.35, "none")
    ids = o.letras([("po-pregunta", d["pregunta"]["texto"], 92 if o.v else 88, 5 if o.v else 7, {"titulo": True})], *preg, medio=True)
    o.entran(ids, max(ENTRA, t))


def capitulo(o: Toma, srcs: list[str]) -> None:
    o.suelo("acento")
    o.van["capitulo"] += 1
    n, total = o.van["capitulo"], o.van["capitulos"]
    x, y, w, h = o.sitio
    ids = o.letras([("po-antetitulo", f"{o.r['capitulo']} {n} / {total}", 52, 1), ("po-titulo-capitulo", o.d["titulo"], 170 if o.v else 180, 5 if o.v else 3, {"titulo": True, "aire": 20})],
                   x, y, w, h, medio=True, clase="po-en-acento")
    o.entran(ids)


DIBUJA = {"documento": documento, "cifra": cifra, "antes_despues": antes_despues, "decisiones": decisiones, "quien": quien, "promesa": promesa,
          "declaracion": declaracion, "mapa": mapa, "foto": foto, "version": version, "cierre": cierre, "capitulo": capitulo}
NOMBRES = {"documento": "Documento", "cifra": "Cifra", "antes_despues": "Antes y después", "decisiones": "Decisiones", "quien": "Quién decide y quién paga",
           "promesa": "Promesa y resultado", "declaracion": "Declaración", "mapa": "Mapa", "foto": "Foto", "version": "La otra versión", "cierre": "Cierre",
           "capitulo": "Capítulo"}


# ---------------------------------------------------------------------------------------------------- los subtítulos y el sonido

# En mayúsculas, con una de las dos letras del diseño, hasta tres palabras. Se miden en un cuadro algo más angosto, para que en
# vertical no lleguen a los botones de la derecha.
TAM_SUBS = {"vertical": 71, "horizontal": 62}
ANCHO_SUBS = {"vertical": 1000, "horizontal": 1600}
ABAJO_SUBS = {"vertical": 480, "horizontal": 54}
_CIFRA = re.compile(r"\d|^[$€£%]+$")


def lineas_de(palabras: list[tuple[float, float, str]], formato: str, a: dict) -> list:
    letra = aspecto.DISENOS[a["diseno"]]["subs"]
    ancho, alto = ANCHO_SUBS[formato], FORMATOS[formato][1]
    tam = TAM_SUBS[formato] / ancho
    estilo = {"palabras": 3 if formato == "vertical" else 5, "archivo": aspecto.FUENTES[letra][0], "tam_v": tam, "tam_h": tam}
    lineas = grupos_de_lineas([(i, f, t.upper()) for i, f, t in palabras], estilo, ancho, alto)
    for antes, sola in zip(lineas, lineas[1:]):
        # Una palabra no se queda sola en su línea: se lleva la última de la de antes, si es la misma frase y caben.
        if len(sola) == 1 and len(antes) > 2 and sola[0][0] - antes[-1][1] < 0.2 and not re.search(r"[.,;:?!»]$", antes[-1][2]) \
                and len(antes[-1][2] + sola[0][2]) < sum(len(t) for _, _, t in antes):
            sola.insert(0, antes.pop())
    return lineas


def subtitulos(c: Comp, lineas: list, formato: str, detras: list[tuple[float, str]], letra: str) -> None:
    """`detras`: desde qué segundo hay qué detrás del subtítulo. Una línea que pasa de una escena a otra cambia con ella."""
    tam = TAM_SUBS[formato]
    # Lo que mide en mayúsculas; de la que no se sabe, como la más ancha.
    ancha = aspecto.FUENTES[letra][1].removesuffix(" mixta")
    ancha = ancha if ancha in EM else "Archivo Black"
    for g in lineas:
        ps = [(i, f, re.sub(r"[{}\\]", "", t).strip().rstrip(".,;:")) for i, f, t in g]
        ps = [p for p in ps if p[2]]
        if not ps or ps[-1][1] - ps[0][0] < CUADRO:
            continue
        ini, fin, s = ps[0][0], ps[-1][1], c.uid("s")
        clase = next((k for t, k in reversed(detras) if t <= ini + CUADRO), "oscuro")
        for t, k in detras:
            if ini + CUADRO < t < fin:
                c.at(f'tl.set("#{s}",{{className:"po-subs po-sub-{k}"}},{fr(t):.4f});')
        partes = " ".join(f'<span{" class=" + chr(34) + "num" + chr(34) if _CIFRA.search(t) else ""}>{esc(t)}</span>' for _, _, t in ps)
        c.clip(ini, fin, f'<div class="po-subs po-sub-{clase}" id="{s}" style="font-size:{tam}px;bottom:{ABAJO_SUBS[formato]}px"'
                         f'{caja(ANCHO_SUBS[formato] - 120, tam, ancha)}>{partes}</div>', 90000, pieza="subtitulo", style="inset:0")


# Lo que suena con cada tratamiento: (cuánto después de entrar, efecto, volumen). Solo donde pasa algo que se ve, y cada cosa con lo
# suyo: el papel que entra, la raya que subraya, la cuenta que llega. Una declaración entra en silencio: ahí lo que pesa es la voz.
SUENA = {
    "documento": ((0.0, "swish_1", 0.07), (1.2, "click_2", 0.08)), "cifra": ((0.3, "click_1", 0.08), (1.9, "click_3", 0.07)), "antes_despues": (), "decisiones": (),
    "quien": (), "promesa": ((1.3, "click_3", 0.07),), "declaracion": (), "mapa": ((0.0, "swish_1", 0.06),), "foto": ((0.0, "swish_1", 0.05),),
    "version": ((0.0, "subboom_1", 0.09),), "cierre": ((0.0, "impact_1", 0.07),), "capitulo": ((0.0, "impact_1", 0.09),),
}


def cues_de(escenas_t: list[dict]) -> list[tuple[float, str, float]]:
    """Los efectos del video, en (segundo, nombre, ganancia). Los usan la mezcla y las pistas del Editor."""
    cues = [(0.0, "subboom_1", 0.09), (0.0, "riser_1", 0.045)]
    for e in escenas_t:
        cues += [(e["t0"] + t, nombre, g) for t, nombre, g in SUENA[tratamiento_de(e)] if t < e["t1"] - e["t0"]]
        cues += [(t, f"click_{n % 3 + 1}", 0.07) for n, t in enumerate(e["golpes"]) if t is not None]
    return sorted(cues, key=lambda q: q[0])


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
        """Ancho entre alto de una imagen de public/; sin Pillow, o si no se puede leer, una hoja carta."""
        try:
            from PIL import Image

            with Image.open(proyecto / "public" / src) as im:
                return im.width / im.height
        except (ImportError, OSError, TypeError):
            return 0.77
    return de


def componer(leido: dict, escenas_t: list[dict], srcs: list[list[str]], total: float, subs: list, huecos: list[list] | None = None,
             proyecto: Path | None = None) -> tuple[Comp, list[str]]:
    """La composición, sin escribirla, y los textos que no caben."""
    ancho, alto = FORMATOS[leido["formato"]]
    # `editables`: la plantilla funde lo que el Editor cambia en las letras y los subtítulos (`public/edicion.json`).
    c = Comp(max([e["t1"] for e in escenas_t] + [total]), ancho, alto, cid="pol", editables=True)
    c.css.append(aspecto.css(leido["datos"]["aspecto"]))
    van = {"fotos": 0, "capitulo": 0, "capitulos": sum("capitulo" in e for e in escenas_t), "numeros": numeracion(escenas_t), "no_caben": [],
           "proporcion": _proporcion(proyecto)}
    detras = []
    for k, e in enumerate(escenas_t):
        t = tratamiento_de(e)
        # Lo de antes sigue debajo mientras la siguiente lo tapa.
        sale = c.dur if k + 1 == len(escenas_t) else min(c.dur, e["t1"] + PASA + CUADRO)
        o = Toma(c, leido, k, e, sale, van, huecos[k] if huecos else None)
        c.escena(f"{k + 1} · {NOMBRES[t]}", e["t0"], e["t1"])
        desde = len(c.els)
        DIBUJA[t](o, srcs[k])
        o.remata(c.els[desde:])
        # El suelo llega al subtítulo a media pasada.
        detras.append((e["t0"] + (o.tapa if k else 0), o.sub))
    subtitulos(c, subs, leido["formato"], detras, aspecto.DISENOS[leido["datos"]["aspecto"]["diseno"]]["subs"])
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
