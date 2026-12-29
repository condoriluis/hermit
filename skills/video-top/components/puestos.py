"""puestos.py — de los momentos de un top con `puestos`, ya con sus segundos, a la edición entera (`src/edicion.json`).

El agente dice qué se ve en cada palabra; aquí se decide dónde va en cada formato, cómo entra, cómo se mueve y qué suena. Lo
mismo de entrada da siempre el mismo video. (Un top de antes, con `escenas`, lo arma `director.py`, como siempre.)

    c, cues = montar(momentos_t, archivos, proyecto, formato, datos, total, subs, hechos)   la edición, y los efectos con su segundo
    guardar(proyecto, c, datos, sonido)                                                      →  src/edicion.json
    armar_portada(proyecto, formato, datos, foto)                                            →  src/portada.json

Cada momento son varias capas (`video-base/scripts/comp.py`): su suelo, que entra tapando lo de antes; sus dibujos, que son
adornos; sus fotos y clips; y sus letras, siempre editables y con la caja donde caben (`data-caja`). Cómo se ve cada mundo
está en `assets/puestos.css`; aquí van los sitios. Lo que cuenta un puesto (su escala, su mapa, su dibujo…) lo dibuja `graficas.py`.
"""
import json
import math
import os
import re
import shutil
import sys
from copy import copy
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(AQUI))  # al final: esto lo importa contar.py
sys.path.append(str(SKILL / "scripts"))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import duelos  # noqa: E402
import graficas  # noqa: E402
from bancos import es_local  # noqa: E402
from comp import FPS, Comp, esc, fr  # noqa: E402
from cuerpo import Taller  # noqa: E402
from declaracion import con_huecos, escribir, marca_de  # noqa: E402
from fijos import fijos  # noqa: E402
from formas import Forma, dibujada  # noqa: E402
from hechos import contiene  # noqa: E402
from numeros import llano  # noqa: E402
import medidas  # noqa: E402
from medidas import cabe, mide  # noqa: E402
from ranking import FORMATOS, barajados, fotos_de, numero, partes_de, puestos_de, se_mide, tiras_de, tomas, tratamiento_de, valor_de  # noqa: E402
from subtitulos import palabras_vistas  # noqa: E402

CUADRO = 1 / FPS
# La letra más chica de un cuadro, en px: la que aún se lee en un teléfono, también en horizontal (a 480×270 mide 10).
MINIMA = 40
# Lo que tarda cada paso entre dos momentos, en segundos, y su curva.
PASOS = {"cuchilla": (0.36, "power3.inOut"), "hoja": (0.5, "power3.out"), "escaner": (0.46, "power2.inOut"),
         "bloques": (0.4, "steps(8)"), "pagina": (0.5, "expo.inOut")}
# Con qué letra va la frase de una gráfica: la de los títulos, menos donde es demasiado ancha para una frase.
FRASE_EN_TITULO = {"cartel", "lamina", "plano", "revista"}
Caja = tuple[float, float, float, float]
# La apertura: hasta cuándo aguanta sola su tarjeta (el título ya dicho); con más, los que quepan llenan el cuadro de uno en uno, por lo menos este rato.
TARJETA_SOLA, DESFILE = (2.6, 3.8), 0.75
# Cuánto queda la última imagen después de la última palabra, en segundos: que dé tiempo a leerla.
COLA = 2.4
# Hasta cuántos puestos caben con su foto en la pregunta del final.
CON_FOTO = 6
# En vertical, el renglón de los subtítulos (de aquí a aquí) y dónde cabe un nombre debajo, antes de la franja que tapa la red (y 1612).
RENGLON = (1310, 1445)
# En vertical, dónde acaban las letras del criterio y empieza su regla.
ARRIBA_DE_LA_REGLA = 800
PIE = duelos.PIE
# Lo que no distingue una cosa de otra al buscar cuándo se nombra.
VACIAS = {"los", "las", "una", "uno", "del", "que", "con", "por", "para", "sus", "the", "and", "for", "cada"}


def _raices(texto: str) -> list[str]:
    """Las palabras de un texto que lo nombran: sus cifras (sin comas) y las de tres letras o más."""
    fuera = []
    for w in re.findall(r"\d[\d.,]*|[^\W\d_]+", llano(texto)):
        w = w.rstrip(".,").replace(",", "")
        if w[0].isdigit() or (len(w) > 2 and w not in VACIAS):
            fuera.append(w)
    return fuera


def _es_la_misma(a: str, b: str) -> bool:
    """«junta» y «juntas» son la misma; «1962» solo es «1962»."""
    if a == b or a[0].isdigit() or b[0].isdigit():
        return a == b
    n = max(4, min(len(a), len(b)) - 1)
    return a[:n] == b[:n] and min(len(a), len(b)) >= 4


def _px(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".")


class Cuadro:
    """Un momento mientras se arma: su tramo, su altura en la pila y lo que se repite en todos."""

    def __init__(self, c: Comp, datos: dict, formato: str, k: int, m: dict, t0: float, t1: float, sale: float, suyos: list[int],
                 dichas: list[tuple[float, str]] = ()):
        self.c, self.datos, self.k, self.m, self.suyos = c, datos, k, m, suyos
        self.t, self.d, self.fijos = tratamiento_de(m), partes_de(m), fijos(datos)
        # La foto del puesto del que se habla, con su hueco; y cuántos momentos suyos van.
        self.foto: tuple[str, str | None] | None = None
        self.toma = 0
        self.proporcion = lambda src: 4 / 3
        self.ancho, self.alto = FORMATOS[formato]
        self.v = formato == "vertical"
        # La sombra de las letras sobre una foto: una banda en vertical; el pie del cuadro en horizontal.
        self.pie = " pst-de-vertical" if self.v else ""
        # Los rótulos de un dibujo: en horizontal se ve en un cuadro más chico, y van más grandes.
        self.rot = 1.0 if self.v else 1.32
        self.nombre_mundo = datos["aspecto"]["mundo"]
        self.mundo = aspecto.MUNDOS[self.nombre_mundo]
        self.tabla = {p["puesto"]: p for p in datos["puestos"]}
        self.t0, self.t1, self.sale = fr(t0), fr(t1), fr(sale)
        self.dura = self.t1 - self.t0
        self.z = 10 + k * 10
        self.lado = k % 2
        # Con el paso a medias ya se ve lo que entra: lo suyo empieza ahí.
        self.entra = 0.0 if k == 0 else PASOS[self.mundo["pasa"]][0] * 0.55
        # Lo que dice la voz en este momento, con el segundo en que lo dice; lo que suena, y las capas que mueve la cámara.
        self.dichas = [(t - t0, r) for t, w in dichas if t0 - CUADRO <= t < t1 for r in _raices(w)]
        self.cues: list[tuple[float, str, float]] = []
        self.capas: list[tuple[str, Caja]] = []

    # ---- la voz

    def dicho(self, texto: str | list[str], defecto: float) -> float:
        """Cuándo se nombra algo, para que entre con su palabra (`t` de `crece`, `salen`…). Manda su cifra, si la tiene; lo que
        la voz no nombra entra en `defecto`. Siempre queda un rato para verlo."""
        raices = _raices(texto) if isinstance(texto, str) else texto
        raices = [r for r in raices if r[0].isdigit()] or raices
        oido = next((t for t, w in self.dichas if any(_es_la_misma(w, r) for r in raices)), None)
        t = defecto if oido is None else oido - self.entra - 0.12
        return max(0.05, min(t, self.dura - self.entra - 0.9))

    def compas(self, textos: list[str], desde: float = 0.1, paso: float = 0.35, orden: bool = False, suena: bool = True, espera: bool = False) -> list[float]:
        """Cuándo entra cada cosa de una serie: con su palabra. La primera no espera, que el recuadro no quede vacío, salvo con
        `espera`; con `orden`, ninguna se adelanta a la de antes."""
        todas = [_raices(x) for x in textos]
        propias = [[r for r in rs if not any(r in otras for j, otras in enumerate(todas) if j != k)] or rs for k, rs in enumerate(todas)]
        fuera = [self.dicho(rs, desde + paso * j) if rs else desde + paso * j for j, rs in enumerate(propias)]
        primera = min(range(len(fuera)), key=fuera.__getitem__)
        if not espera:
            fuera[0 if orden else primera] = min(fuera[0 if orden else primera], 0.6)
        for j in range(1, len(fuera)) if orden else ():
            fuera[j] = max(fuera[j], fuera[j - 1] + 0.18)
        ultima = max(0.05, self.dura - self.entra - 0.7)
        if max(fuera) > ultima:
            fuera = [t * ultima / max(fuera) for t in fuera]
        for t in fuera[1:] if suena else ():
            self.suena(t, "click_1", 0.11)
        return fuera

    def suena(self, t: float, nombre: str, ganancia: float) -> None:
        self.cues.append((self.t0 + self.entra + t, nombre, ganancia))

    def acerca(self) -> None:
        """La cámara de todo el momento, que se acerca despacio mientras dura: nada se queda quieto. El suelo, el marcador y la chapa
        no se mueven, que son los mismos en el momento siguiente."""
        s = 1 + min(0.04, 0.008 * (self.sale - self.t0))
        cx, cy = (540, 960) if self.v else (960, 520)
        for i, (x, y, _, _) in self.capas:
            self.a_(f"#{i}", f'scale:1,transformOrigin:"{_px(cx - x)}px {_px(cy - y)}px"', f"scale:{s:.4f}", 0, self.sale - self.t0, "none")

    # ---- las letras

    def el(self, clase: str, texto: str, tam: int, ancho: float, renglones: int = 1, titulo: bool = False, estilo: str = "",
           minima: int = MINIMA) -> tuple[str, str]:
        """Un texto con su caja: (su HTML, su id). La letra baja hasta que entra; nunca de `minima`, salvo una palabra que ni así."""
        nota = not titulo and clase.startswith(("pst-rotulo", "pst-medida")) and "nota" in self.mundo
        fuente = aspecto.nota_de(self.mundo) if nota else self.mundo["titulo" if titulo else "texto"]
        # La letra a mano es menuda: para leerse igual, va más grande.
        tam = round(tam * 1.3) if nota else tam
        _, ancha, em = aspecto.FUENTES[fuente]
        mayus = titulo and self.mundo["mayus"]
        visto = texto.upper() if mayus else texto
        letra, _, entra = cabe(visto, ancho * 0.97, tam, ancha, renglones, minima=min(1.0, minima / tam))
        while not entra and letra > 18 and max(mide(w, letra, ancha) for w in visto.split()) > ancho * 0.97:
            letra -= 2
        i = self.c.uid("t")
        return (f'<div class="pst-letra-{"titulo" if titulo else "nota" if nota else "texto"}{" pst-mayus" if mayus else ""} {clase}" id="{i}" '
                f'style="font-size:{letra}px;max-width:{round(ancho)}px;{estilo}" data-caja="{round(ancho)} {round(tam)} {em:g} {renglones}">'
                f'{esc(texto)}</div>', i)

    def ancho_de(self, texto: str, tam: float) -> float:
        """Lo que ocupa un texto en la letra de los rótulos."""
        return mide(texto, tam * (1.3 if "nota" in self.mundo else 1), aspecto.FUENTES[aspecto.nota_de(self.mundo)][1])

    def grande(self, clase: str, texto: str, tope: int, ancho: float, alto: float, renglones: int, titulo: bool = True,
               minima: int = 44) -> tuple[str, str]:
        """Un texto lo más grande que entra en su hueco, de ancho y de alto: en un renglón o en varios, lo que dé más letra."""
        fuente = self.mundo["titulo" if titulo else "texto"]
        inter = self.mundo["alto"] if titulo else 1.22
        visto = texto.upper() if titulo and self.mundo["mayus"] else texto
        mejor = (0, 1)
        for n in range(1, renglones + 1):
            tam = min(tope, int(alto / (n * inter)))
            letra, _, entra = cabe(visto, ancho * 0.97, tam, aspecto.FUENTES[fuente][1], n, minima=min(1.0, 30 / tam))
            if entra and letra > mejor[0] * 1.12:
                mejor = (letra, n)
        letra, n = mejor if mejor[0] else (minima, renglones)
        return self.el(clase, texto, max(minima, int(letra)), ancho, n, titulo=titulo, minima=minima)

    def frase(self, texto: str, ancho: float, alto: float, renglones: int, clase: str = "pst-que") -> tuple[str, str]:
        """La frase que explica una gráfica."""
        tope = {"cartel": 118, "plano": 124, "lamina": 88, "revista": 92}.get(self.nombre_mundo, 74)
        return self.grande(clase, texto, tope, ancho, alto, renglones, titulo=self.nombre_mundo in FRASE_EN_TITULO)

    def bloque(self, html: str, caja: Caja, z: int, pieza: str = "tarjeta", alinea: str = "flex-start", justo: str = "flex-start",
               clase: str = "") -> str:
        """Unas letras en su sitio, una capa editable, en una columna."""
        texto = {"center": "center", "flex-end": "right"}.get(alinea, "left")
        return self.capa(f'<div class="pst-columna {clase}" style="align-items:{alinea};justify-content:{justo};text-align:{texto}">{html}</div>',
                         z, pieza, caja)

    def capa(self, html: str, z: int, pieza: str = "adorno", caja: Caja | None = None, hueco: str | None = None) -> str:
        x, y, w, h = caja or (0, 0, self.ancho, self.alto)
        capa = self.c.clip(self.t0, self.sale, html, self.z + z, pieza=pieza, hueco=hueco,
                           style=f"left:{_px(x)}px;top:{_px(y)}px;width:{_px(w)}px;height:{_px(h)}px")
        self.pasa(capa, x, y)
        if z not in (0, 8):
            self.capas.append((capa, (x, y, w, h)))
        return capa

    def svg(self, dentro: str, w: float, h: float, clase: str = "") -> str:
        return f'<svg class="{clase}" viewBox="0 0 {_px(w)} {_px(h)}">{dentro}</svg>'

    # ---- el movimiento

    def a_(self, sel: str, desde: str, hasta: str, t: float, dura: float, curva: str = "power3.out") -> None:
        t = min(t, max(0.0, self.sale - self.t0 - 2 * CUADRO))
        dura = max(CUADRO, min(dura, self.sale - self.t0 - t))
        self.c.at(f'tl.fromTo("{sel}",{{{desde}}},{{{hasta},duration:{dura:.4f},ease:"{curva}"}},{self.t0 + t:.4f});')

    def salen(self, ids: list[str], t: float = 0.0, paso: float = 0.1, y: int = 40) -> None:
        """Unas letras que entran una tras otra, a la manera de su mundo."""
        for n, i in enumerate(ids):
            ini = self.entra + t + n * paso
            if self.nombre_mundo == "arcade":
                self.a_(f"#{i}", f"y:{y},opacity:0", "y:0,opacity:1", ini, 0.3, "steps(4)")
            elif self.nombre_mundo == "cartel":
                self.a_(f"#{i}", "scale:1.35,opacity:0", "scale:1,opacity:1", ini, 0.26, "power4.out")
            elif self.nombre_mundo == "plano":
                self.a_(f"#{i}", 'clipPath:"inset(-20% 100% -20% 0%)"', 'clipPath:"inset(-20% -5% -20% 0%)"', ini, 0.42, "power2.out")
            else:  # lo que se nombra se lee desde su palabra
                self.a_(f"#{i}", f"y:{y},opacity:0", "y:0,opacity:1", ini, 0.6 if y >= 40 else 0.25)

    def crece(self, i: str, x: float, y: float, t: float, dura: float = 0.5, eje: str = "scale") -> None:
        """Algo de un dibujo que crece desde un punto, en las medidas de su SVG."""
        curva = "steps(5)" if self.nombre_mundo == "arcade" else "back.out(1.5)" if eje == "scale" else "power3.out"
        self.a_(f"#{i}", f'{eje}:0,svgOrigin:"{_px(x)} {_px(y)}"', f"{eje}:1", self.entra + t, dura, curva)

    def traza(self, i: str, t: float, dura: float, curva: str = "power1.inOut") -> None:
        """Una línea (`pathLength="1"`) que se dibuja."""
        self.a_(f"#{i}", "strokeDashoffset:1.05", "strokeDashoffset:0", self.entra + t, dura, curva)

    def camara(self, sel: str, s0: float, s1: float, x: float = 0, y: float = 0) -> None:
        """La cámara, que no para mientras dura el momento."""
        self.a_(sel, f"scale:{s0},x:{-x},y:{-y}", f"scale:{s1},x:{x},y:{y}", 0, self.sale - self.t0, "none")

    def desde(self, t: float, hasta: float, lado: int):
        """Otro cuadro del mismo momento, que empieza `t` segundos después y entra como entra un momento."""
        o = copy(self)
        o.t0, o.sale, o.k, o.lado, o.capas = fr(self.t0 + t), min(self.sale, fr(self.t0 + hasta)), max(1, self.k), lado, []
        o.dura, o.entra = hasta - t, PASOS[self.mundo["pasa"]][0] * 0.55
        return o

    def pasa(self, capa: str, x: float, y: float) -> None:
        """Una capa que entra con su momento, tapando el de antes: el mismo borde en todas, estén donde estén."""
        if self.k == 0:
            return
        dura, curva = PASOS[self.mundo["pasa"]]
        w, h = self.ancho, self.alto
        como = self.mundo["pasa"]
        if como in ("hoja", "pagina"):
            eje, de = ("y", h) if como == "hoja" else ("x", w if self.lado else -w)
            self.a_(f"#{capa}", f"{eje}:{de}", f"{eje}:0", 0, dura, curva)
            return
        sesgo = w * 0.3
        if como == "cuchilla":
            borde = lambda e: [(-2 * sesgo, 0), (e + sesgo, 0), (e, h), (-2 * sesgo, h)]
            ini, fin = borde(-sesgo), borde(w)
            if self.lado:
                ini, fin = ([(w - a, b) for a, b in p] for p in (ini, fin))
        elif como == "escaner":
            ini, fin = [(0, 0), (0, 0), (0, h), (0, h)], [(0, 0), (w, 0), (w, h), (0, h)]
        else:
            ini, fin = [(0, 0), (w, 0), (w, 0), (0, 0)], [(0, 0), (w, 0), (w, h), (0, h)]
        poli = lambda p: "clipPath:\"polygon(" + ", ".join(f"{a - x:.0f}px {b - y:.0f}px" for a, b in p) + ')"'
        self.a_(f"#{capa}", poli(ini), poli(fin), 0, dura, curva)

    # ---- lo que lleva todo momento

    def filo(self) -> None:
        """El borde con el que pasa el momento, delante de todo lo suyo."""
        como, (dura, curva) = self.mundo["pasa"], PASOS[self.mundo["pasa"]]
        if self.k and como in ("cuchilla", "escaner"):
            i, w, h = self.c.uid("filo"), self.ancho, self.alto
            sesgo = w * 0.3
            grueso = 90 if como == "cuchilla" else 10
            puntos = [(0, 0), (grueso, 0), (grueso, h), (0, h)] if como == "escaner" else (
                [(sesgo, 0), (sesgo + grueso, 0), (grueso, h), (0, h)] if not self.lado else [(0, 0), (grueso, 0), (sesgo + grueso, h), (sesgo, h)])
            filo = "M" + "L".join(f"{_px(a)} {_px(b)}" for a, b in puntos) + "Z"
            de, a = (-sesgo, w) if como == "cuchilla" else (0, w)
            if como == "cuchilla" and self.lado:
                de, a = w - grueso, -sesgo - grueso
            self.c.clip(self.t0, self.t0 + dura + CUADRO, f'<svg class="pst-suelta" id="{i}" viewBox="0 0 {w} {h}"><path class="pst-filo" d="{filo}"/></svg>',
                        self.z + 9, pieza="adorno", style="inset:0")
            self.a_(f"#{i}", f"x:{de:.0f}", f"x:{a:.0f}", 0, dura, curva)

    def suelo(self, clase: str = "") -> None:
        """El suelo de su mundo."""
        self.filo()
        self.capa(f'<div class="pst-suelo {clase}"></div>', 0)

    def lugar(self, caja: Caja | None = None, clase: str = "", donde: str = "") -> None:
        """Dónde pasa lo que se cuenta: la foto del puesto a todo el cuadro, revelada y velada por su mundo, que se mueve despacio.
        Cada momento suyo la encuadra de otra manera. Sin foto, su silueta, enorme, en el suelo del mundo. Es el mismo hueco que
        la de su tarjeta: si el Editor la cambia, cambia en todos."""
        if not self.foto:
            self.suelo()
            if self.suyos:
                f, (w, h) = dibujada(self.tabla[self.m.get("de") or self.suyos[0]]), (self.ancho, self.alto)
                i = self.c.uid("bulto")
                self.capa(f'<div class="pst-suelta pst-bulto" id="{i}">{self.svg(self.figura(f, -w * 0.1, h * 0.24, w * 1.2, h * 0.8, "pst-apagado"), w, h)}</div>', 0)
                self.camara(f"#{i}", 1.0, 1.05)
            return
        self.filo()
        src, hueco = self.foto
        s0, s1, x, foco = ((1.04, 1.14, 14, (0.5, 0.5)), (1.5, 1.36, -26, (0.5, 0.4)), (1.22, 1.34, 20, (0.42, 0.55)), (1.66, 1.5, -18, (0.56, 0.36)))[self.toma % 4]
        img, i = self.imagen(src, (0.5, 0.8) if caja else foco, hueco)
        if self.v:
            donde = donde or ("arriba" if self.sitios()[0][1] < 700 else "abajo")
        else:
            donde = donde or ("izquierda" if self.sitios()[0][0] < 700 else "derecha")
        self.capa(f'<div class="pst-lugar pst-letras-{donde} {clase}">{img}<div class="pst-velo-lugar"></div></div>', 0, "material", caja, hueco)
        if caja:
            self.camara(f"#{i}", 1.0, 1.06)
        else:
            self.camara(f"#{i}", s0, s1, x=x)

    def marcas(self) -> tuple[str, float]:
        """Por dónde va el top, sin letras: una marca por puesto, a la manera de su estructura. En un alto de 44: (dibujo, ancho)."""
        n, e = len(self.tabla), self.datos["estructura"]
        vistos = self.vistos
        orden = self.orden_de_salida
        w = min(920 if self.v else 1720, n * 64)
        paso = w / n
        dentro = ""
        for j, p in enumerate(orden):
            va = p in self.suyos
            clase = "pst-va" if va else "pst-ya" if p in vistos else "pst-falta"
            x = paso * j
            if e == "eliminacion":
                dentro += f'<circle class="{clase}" cx="{x + 22:.0f}" cy="22" r="15"/>'
                dentro += f'<path class="pst-tacha" d="M{x + 8:.0f} 36L{x + 36:.0f} 8"/>' if p in vistos and not va else ""
            elif e == "duelos":
                dentro += f'<path class="{clase}" d="M{x + 4:.0f} 22L{x + 22:.0f} 6L{x + 40:.0f} 22L{x + 22:.0f} 38Z"/>'
            elif e == "oculto" and p == 1 and not va:
                dentro += f'<path class="pst-sello" d="M{x + 4:.0f} 18h30v22h-30ZM{x + 10:.0f} 18v-6a9 9 0 0 1 18 0v6"/>'
            else:
                # La escalera de la cuenta sube hasta el 1; las categorías van parejas.
                alto = 14 if e == "categorias" else 10 + 30 * (j + 1) / n
                dentro += f'<rect class="{clase}" x="{x:.0f}" y="{42 - alto:.0f}" width="{paso - 12:.0f}" height="{alto:.0f}"/>'
        return dentro, w

    def marcador(self, claro: bool = False) -> None:
        """Las marcas solas, en lo que no es de un puesto."""
        dentro, w = self.marcas()
        self.capa(f'<div class="pst-marcador{" pst-en-foto" if claro else ""}">{self.svg(dentro, w, 44)}</div>', 8, "progreso",
                  (80, 158, w, 44) if self.v else (100, 40, w, 44))

    def chapa(self, claro: bool = False) -> None:
        """De qué puesto se habla y por dónde va el top, en una sola pieza: su número, su nombre (o su categoría) y las marcas."""
        n = self.m.get("de") or self.suyos[0]
        p, e = self.tabla[n], self.datos["estructura"]
        ancho, alto, tam = 920 if self.v else 1000, 62, 42
        sello = "" if e in ("duelos", "categorias") else self.el("pst-chapa-num", str(n), tam, 80, 1, titulo=True)[0]
        nombre = p["categoria"]["nombre"] if e == "categorias" else p["nombre"]
        dentro, w = self.marcas()
        # Las marcas ceden antes que el nombre.
        queda = ancho - (80 if sello else 0) - 44 - 40
        suyo = min(mide(nombre, tam, aspecto.FUENTES[self.mundo["texto"]][1]) / 0.96 + 4, queda - 130)
        texto = self.el("pst-chapa-nombre", nombre, tam, suyo, 1)[0]
        cabe_ = min(w * 0.62, queda - suyo)
        marcas = f'<div class="pst-chapa-marcas"><svg viewBox="0 0 {w:.0f} 44" style="width:{cabe_:.0f}px;height:{44 * cabe_ / w:.0f}px">{dentro}</svg></div>'
        self.capa(f'<div class="pst-chapa{" pst-en-foto" if claro else ""}">{sello}{texto}{marcas}</div>', 8, "tarjeta",
                  (80, 158, ancho, alto) if self.v else (100, 40, ancho, alto))

    def base(self, claro: bool = False, suelo: bool = True) -> None:
        if suelo:
            self.lugar()
            claro = bool(self.foto) and self.nombre_mundo not in ("lamina", "revista")
        (self.chapa if self.suyos else self.marcador)(claro)

    def panel(self, dentro: str, caja: Caja, z: int = 3, clase: str = "") -> str:
        """El recuadro de una gráfica, con el marco de su mundo. Lo que se sale de él no se ve."""
        return self.capa(f'<div class="pst-panel {clase}"><div class="pst-dentro">{dentro}</div></div>', z, "adorno", caja)

    def sitios(self) -> tuple[Caja, Caja]:
        """Dónde van la frase y la gráfica, a la manera de su mundo: el cartel y la lámina las cambian de lado; el plano y la revista
        las titulan; el arcade las comenta debajo. En vertical la gráfica va de borde a borde y ocupa casi la mitad del cuadro."""
        if self.v:
            arriba = {"plano": True, "revista": True, "arcade": False}.get(self.nombre_mundo, bool(self.lado))
            abajo = (80, 1040, 920, 200) if self.nombre_mundo == "arcade" else (80, 1034, 920, 216)
            return ((80, 250, 920, 216), (0, 482, 1080, 776)) if arriba else (abajo, (0, 244, 1080, 776))
        return ((100, 180, 480, 690), (600, 140, 1320, 740)) if self.lado else ((1350, 180, 470, 690), (0, 140, 1320, 740))

    def dentro(self, caja: Caja) -> Caja:
        """Lo que queda para el dibujo dentro del sitio de una gráfica, sin tocar los bordes del cuadro."""
        x, y, w, h = caja
        al_pie = 116 if self.nombre_mundo == "lamina" else 80  # la regla
        return (80, y + 40, 920, h - al_pie) if self.v else (x + 100, y + 40, w - 200, h - al_pie)

    def marco(self, caja: Caja) -> None:
        """Sobre qué se dibuja una gráfica en cada mundo, encima de la foto: una franja cortada por la cuchilla, los filetes de una
        lámina, las reglas de un plano, una pantalla de juego o el blanco de una página."""
        X, Y, w, h = caja
        mundo = self.nombre_mundo
        if mundo == "cartel":
            # La franja cruza el cuadro de lado a lado; sus dos filos son los de la cuchilla.
            if self.v:
                p, q = [(0, 34), (w, -26), (w, h + 26), (0, h - 34)], 1
                filos = f'<path class="pst-uno" d="M0 34L{w} -26V-12L0 40Z"/><path class="pst-uno" d="M0 {h - 40}L{w} {h + 2}V{h + 26}L0 {h - 34}Z"/>'
            else:
                a = -Y
                b = self.alto - Y
                p, q = ([(64, a), (w, a), (w, b), (-30, b)], 1) if X else ([(0, a), (w + 24, a), (w - 70, b), (0, b)], 0)
                filos = f'<path class="pst-uno" d="M{64 if q else w + 8} {a}h16L{-14 if q else w - 70} {b}h-16Z"/>'
            dentro = f'<path class="pst-franja" d="M{"L".join(f"{_px(a)} {_px(b)}" for a, b in p)}Z"/>{filos}'
        elif mundo == "lamina":
            # Se dibuja en la página, sin recuadro: cruces de registro en las esquinas y una regla que se traza al pie.
            m, i = 60, self.c.uid("regla")
            cruces = "".join(f"M{x - 18} {y}h36M{x} {y - 18}v36" for x in (m, w - m) for y in (24, h - 24))
            marcas = "".join(f"M{m + 60 + 40 * k} {h - 24}v{-20 if k % 5 == 0 else -11}" for k in range(int((w - 2 * m - 120) / 40) + 1))
            dentro = f'<path class="pst-filete-fino" d="{cruces}"/><path class="pst-regla-a-mano" id="{i}" pathLength="1" d="M{m + 60} {h - 24}H{w - m - 60}{marcas}"/>'
            self.traza(i, 0.1, min(1.4, self.dura * 0.4))
        elif mundo == "plano":
            m = 34
            marcas = "".join(f"M{m + 40 * k} {h - 8}v{-22 if k % 5 == 0 else -12}" for k in range(int((w - 2 * m) / 40) + 1)) + "".join(
                f"M{m} {h - 8 - 40 * k}h{22 if k % 5 == 0 else 12}" for k in range(int((h - 16) / 40) + 1))
            esquinas = "".join(f"M{x} {y + dy * 54}V{y}H{x + dx * 54}" for x, dx in ((m, 1), (w - m, -1)) for y, dy in ((8, 1), (h - 8, -1)))
            dentro = (f'<rect class="pst-cianotipo" x="{m}" y="8" width="{w - 2 * m}" height="{h - 16}"/><path class="pst-regla-fina" d="{marcas}"/><path class="pst-esquinas" d="{esquinas}"/>')
        elif mundo == "arcade":
            m = 36
            dentro = (f'<rect class="pst-pantalla" x="{m}" y="6" width="{w - 2 * m}" height="{h - 12}"/>'
                      + "".join(f'<rect class="pst-barrido" x="{m}" y="{y}" width="{w - 2 * m}" height="6"/>' for y in range(18, int(h) - 12, 24))
                      + f'<rect class="pst-borde-pantalla" x="{m}" y="6" width="{w - 2 * m}" height="{h - 12}"/>'
                      + "".join(f'<rect class="pst-uno" x="{x}" y="{y}" width="26" height="26"/>' for x in (m - 13, w - m - 13) for y in (-7, h - 19)))
        else:
            dentro = f'<path class="pst-filete" d="M80 0H{w - 80}"/><path class="pst-filete-fino" d="M80 {h}H{w - 80}"/>'
        self.capa(self.svg(dentro, w, h, "pst-tabla"), 0, "adorno", caja)

    def pinta(self, taller, dib: str, caja: Caja, z: int = 3) -> None:
        """Un dibujo en su sitio, sin recuadro: lo que se sale de él se ve."""
        self.capa(f'<div class="pst-dibujo">{self.svg(taller.defs() + dib, caja[2], caja[3])}</div>', z, "adorno", caja)

    def prende(self, i: str, x: float, y: float, t: float) -> None:
        """Una cosa que estaba en contorno y se llena."""
        curva = "steps(4)" if self.nombre_mundo == "arcade" else "back.out(1.8)"
        self.a_(f"#{i}", f'scale:0.82,opacity:0,svgOrigin:"{_px(x)} {_px(y)}"', "scale:1,opacity:1", self.entra + t, 0.4, curva)

    def explica(self, texto: str, caja: Caja, antes: str = "", ids: tuple = ()) -> None:
        """La frase de la gráfica en su sitio, con lo que vaya encima de ella (`antes`)."""
        html, i = self.frase(texto, caja[2], (caja[3] - 26 if self.v else 560) - (70 if antes else 0), 2 if self.v else 6)
        self.bloque(antes + html, caja, 6, justo="center", clase="pst-explica")
        self.salen([*ids, i], 0.05)

    # ---- las figuras

    def figura(self, f: Forma, x: float, y: float, w: float, h: float, clase: str, i: str = "") -> str:
        """Una silueta que llena la caja (x, y, w, h), con su proporción."""
        k = min(w / f.ancho, h / f.alto)
        dx, dy = x + (w - f.ancho * k) / 2 - f.x * k, y + h - f.alto * k - f.y * k
        linea = f'<path class="pst-corte" d="{f.linea}"/>' if f.linea else ""
        dentro = f'<g transform="translate({_px(dx)} {_px(dy)}) scale({k:.4f})"><path class="pst-lleno" d="{f.lleno}"/>{linea}</g>'
        return f'<g class="pst-figura {clase}"{f" id={chr(34)}{i}{chr(34)}" if i else ""}>{dentro}</g>'

    def imagen(self, src: str, foco=None, hueco: str | None = None, estilo: str = "") -> tuple[str, str]:
        x, y = foco or (0.5, 0.45)
        i = self.c.uid("img")
        return (f'<img id="{i}"{marca_de(hueco)} src="{esc(src)}" style="object-position:{round(x * 100, 1):g}% {round(y * 100, 1):g}%;'
                f'transform-origin:{round(x * 100, 1):g}% {round(y * 100, 1):g}%;{estilo}">', i)

    def encuadre(self, p: dict, src: str, w: float, h: float, sitio: tuple[float, float]) -> tuple[float, float]:
        """El `object-position` que deja lo que importa de la foto (`foco`; sin él, su centro) en `sitio` de su caja."""
        prop, (fx, fy) = self.proporcion(src), p.get("foco") or (0.5, None)
        aw, ah = max(w, h * prop), max(h, w / prop)

        def corre(donde: float, total: float, caja: float, en: float) -> float:
            return 0.5 if total - caja < 1 else max(0.0, min(1.0, (donde * total - en * caja) / (total - caja)))

        return corre(fx, aw, w, sitio[0]), sitio[1] if fy is None else corre(fy, ah, h, 0.5)

    def retrato(self, p: dict, src: str | None, hueco: str | None, caja: Caja, z: int, clase: str = "", acento: str = "pst-uno", corte: str = "",
                sitio: tuple[float, float] = (0.5, 0.45)) -> str:
        """La foto de un puesto o, sin ella, su silueta, en el marco de su mundo. `sitio`: dónde de la caja queda lo que importa."""
        x, y, w, h = caja
        corte = f' style="clip-path:{corte}"' if corte else ""
        if src:
            img, i = self.imagen(src, self.encuadre(p, src, w, h, sitio), hueco)
            capa = self.capa(f'<div class="pst-retrato {clase}"{corte}><div class="pst-dentro">{img}</div></div>', z, "material", caja, hueco)
            self.camara(f"#{i}", 1.03, 1.12, x=8 if self.lado else -8)
            return capa
        f = dibujada(p)
        return self.capa(f'<div class="pst-retrato pst-sin-foto {clase}"{corte}><div class="pst-dentro">'
                         f'{self.svg(self.figura(f, w * 0.12, h * 0.12, w * 0.76, h * 0.76, acento), w, h)}</div></div>', z, "adorno", caja)


def _mosaico(o: Cuadro, filas: list[int], y0: float, altos: tuple[float, ...] = ()) -> list[tuple[Caja, str]]:
    """En vertical, imágenes que llenan el cuadro desde `y0` hasta el borde de abajo: (su caja, su corte). `altos`: la parte de cada
    fila. El cartel las corta a la cuchilla y la revista a sangre; las que llevan marco se salen por abajo."""
    marco = {"cartel": 0, "revista": 0, "plano": 66}.get(o.nombre_mundo, 50)
    hueco = {"cartel": 12, "revista": 10, "plano": 50}.get(o.nombre_mundo, 26)
    sesgo = 46 if o.nombre_mundo == "cartel" else 0
    alto = o.alto + (50 if marco else 0) - y0 - hueco * (len(filas) - 1)
    fuera, y = [], y0
    for f, n in enumerate(filas):
        h = alto * (altos[f] if altos else 1 / len(filas))
        w = (o.ancho - 2 * marco - hueco * (n - 1)) / n
        for j in range(n):
            x = marco + (w + hueco) * j
            # En las orillas del cuadro el corte va recto.
            a, b = x - (sesgo / 2 if j else 0), x + w + (sesgo / 2 if j < n - 1 else 0)
            corte = f"polygon({sesgo if j else 0}px 0,100% 0,calc(100% - {sesgo if j < n - 1 else 0}px) 100%,0 100%)" if sesgo else ""
            fuera.append(((a, y, b - a, h), corte))
        y += h + hueco
    return fuera


# ------------------------------------------------------------------------------------------------------------- lo que arma el top

# Dónde va cada cosa en la tarjeta de un puesto en horizontal, por mundo: el número, su imagen, su nombre con su valor, y el tamaño del número.
TARJETAS = {
    "cartel": {"num": (60, 90, 760, 860), "img": (780, 0, 1140, 1080), "nom": (520, 560, 1240, 330), "tam": 980},
    "lamina": {"num": (1010, 130, 240, 240), "img": (140, 130, 800, 740), "nom": (1010, 400, 800, 460), "tam": 180},
    "plano": {"num": (90, 110, 620, 620), "img": (900, 130, 880, 740), "nom": (100, 660, 860, 240), "tam": 760},
    "arcade": {"num": (1010, 120, 810, 330), "img": (110, 150, 800, 720), "nom": (1010, 470, 810, 400), "tam": 340},
    "revista": {"num": (1060, 60, 760, 560), "img": (0, 0, 980, 1080), "nom": (1060, 590, 780, 320), "tam": 720},
}


def _tarjeta_v(o: Cuadro, n: int, por_cat: bool) -> dict:
    """En vertical, la imagen baja hasta el borde del cuadro. Las tarjetas no se repiten: entra por la derecha, por la izquierda o
    desde abajo con el nombre junto al número; la del 1 lo llena todo. El tamaño del número lo pone su mundo."""
    j = o.orden_de_salida.index(n)
    va = "1" if n == 1 else ("a", "b")[j % 2] if por_cat else ("a", "b", "c")[j % 3]
    H, pie = o.alto, (60, 1000, 940, 320)
    if o.nombre_mundo in ("cartel", "revista"):
        y = 500 if por_cat else {"a": 300, "b": 300, "c": 790, "1": 0 if o.nombre_mundo == "cartel" else 380}[va]
        img = {"a": (220, y, 860, H - y), "b": (0, y, 860, H - y), "c": (0, y, 1080, H - y), "1": (0, y, 1080, H - y)}[va]
        num = {"a": (30, 230, 600, 800), "b": (450, 230, 600, 800), "c": (30, 250, 400, 560), "1": (20, 230, 480, 800)}[va]
        s = round((H - y) * 0.2126)
        corte = "" if o.nombre_mundo == "revista" else {
            "a": f"polygon({s}px 0,100% 0,100% 100%,0 100%)", "b": f"polygon(0 0,calc(100% - {s}px) 0,100% 100%,0 100%)",
            "c": "polygon(0 230px,100% 0,100% 100%,0 100%)", "1": "polygon(0 230px,100% 0,100% 100%,0 100%)" if por_cat else "polygon(660px 0,100% 0,100% 100%,0 100%,0 1500px)"}[va]
        if o.nombre_mundo == "revista" and va in "ab":
            img = (380 if va == "a" else 0, y, 700, H - y)
            num = (0 if va == "a" else 670, 230, 410, 800)
    else:
        # Con marco: se sale por abajo y por su lado, y el número pisa la esquina.
        y = 510 if por_cat else {"a": 330, "b": 330, "c": 700, "1": 290}[va]
        img = {"a": (330, y, 810, H - y + 50), "b": (-60, y, 810, H - y + 50), "c": (60, y, 960, H - y + 50), "1": (60, y, 960, H - y + 50)}[va]
        num = {"a": (30, 230, 400, 520), "b": (650, 230, 400, 520), "c": (50, 230, 330, 520), "1": (30, 215, 330, 440)}[va]
        corte = ""
    tam = {"cartel": {"c": 600}.get(va, 890), "revista": {"c": 520}.get(va, 700), "plano": 560, "arcade": 330, "lamina": 180}[o.nombre_mundo]
    return {"img": img, "num": num, "nom": (440, 240, 580, 440) if va == "c" else pie, "tam": tam, "corte": corte, "va": va}


def puesto(o: Cuadro, srcs: list, extra: dict) -> None:
    """La tarjeta de un puesto: es el golpe del formato, y cada mundo lo da a su manera."""
    if o.datos["estructura"] == "eliminacion":
        return tablero(o, srcs, extra)
    n = o.m["puesto"]
    por_cat = o.datos["estructura"] == "categorias"
    p, sitio, mundo = o.tabla[n], _tarjeta_v(o, n, por_cat) if o.v else TARJETAS[o.nombre_mundo], o.nombre_mundo
    fuerte, va = n == 1, sitio.get("va", "")
    o.suelo("pst-suelo-puesto pst-suelo-golpe" + (" pst-suelo-espejo" if va == "b" else ""))
    o.marcador(o.nombre_mundo in ("cartel", "revista") if o.v else o.nombre_mundo == "cartel")
    o.retrato(p, srcs[0] if srcs else None, extra["huecos"][0] if srcs else None, sitio["img"], 2, "pst-de-puesto", corte=sitio.get("corte", ""),
              sitio=({"1": 0.62, "b": 0.38}.get(va, 0.5) if mundo == "cartel" else 0.5, 0.45))
    x, y, w, h = sitio["num"]
    if por_cat:
        # Aquí no hay un número que valga: manda la categoría, y su trofeo es el nombre.
        num, i = o.el("pst-categoria", p["categoria"]["nombre"], 104 if o.v else 110, 860 if o.v else min(w, 800), 2, titulo=True)
        caja = (100, 240, 880, 240) if o.v else (sitio["nom"][0], max(110, sitio["nom"][1] - 270), 800, 250)
        o.bloque(num, caja, 5, "puesto", alinea="center" if o.v or mundo == "lamina" else "flex-start", justo="center")
    else:
        num, i = o.el("pst-num", str(n), sitio["tam"], w, 1, titulo=True)
        o.bloque(num, sitio["num"], 1 if mundo in ("cartel", "revista") and va != "1" else 5, "puesto", alinea="center", justo="center" if not o.v or mundo == "cartel" else "flex-start",
                 clase="pst-caja-num")
    letra = {"cartel": 150, "plano": 150, "lamina": 104, "arcade": 88, "revista": 108}[mundo]
    nom, i2 = o.grande("pst-nombre", p["nombre"], letra, sitio["nom"][2] - 60, sitio["nom"][3] - 130, 2, minima=54)
    html, ids = nom, [i2]
    if valor := valor_de(o.datos, p):
        val, i3 = o.el("pst-valor", valor, 78 if mundo != "arcade" else 60, sitio["nom"][2] - 60, 1)
        html, ids = html + val, [i2, i3]
    elif not se_mide(o.datos):
        val, i3 = o.el("pst-valor pst-seleccion", o.fijos["sello"], 44, sitio["nom"][2] - 60, 1)
        html, ids = html + val, [i2, i3]
    o.bloque(html, sitio["nom"], 6, "tarjeta", justo=("center" if va == "c" else "flex-end") if o.v else "center" if mundo != "plano" else "flex-start",
             clase="pst-placa" + (" pst-en-vertical" if o.v else ""))
    _golpe(o, i, fuerte)
    o.salen(ids[:1], 0.18)
    # El valor, cuando se dice.
    for i in ids[1:]:
        o.salen([i], o.dicho(valor_de(o.datos, p), 0.3) if se_mide(o.datos) else 0.3)


def _golpe(o: Cuadro, i: str, fuerte: bool) -> None:
    """El número que cae. En el 1, más fuerte."""
    mundo, ini = o.nombre_mundo, o.entra
    if mundo == "cartel":
        o.a_(f"#{i}", f"scale:{2.6 if fuerte else 2.0},opacity:0", "scale:1,opacity:1", ini, 0.3, "power4.in")
        for k, x in enumerate((-22, 16, -10, 5, 0) if fuerte else (-12, 8, -4, 0)):
            o.c.at(f'tl.to("#{i}",{{x:{x},duration:0.05,ease:"power1.out"}},{o.t0 + ini + 0.3 + k * 0.05:.4f});')
    elif mundo == "arcade":
        o.a_(f"#{i}", f"y:{-420 if fuerte else -300},opacity:1", "y:0,opacity:1", ini, 0.42, "steps(6)")
    elif mundo == "plano":
        o.a_(f"#{i}", 'clipPath:"inset(100% 0% 0% 0%)"', 'clipPath:"inset(0% -10% 0% -10%)"', ini, 0.7 if fuerte else 0.5, "power2.inOut")
    elif mundo == "lamina":
        o.a_(f"#{i}", "scale:0.4,rotation:-14,opacity:0", "scale:1,rotation:0,opacity:1", ini, 0.6, "back.out(1.8)")
    else:
        o.a_(f"#{i}", f"y:{260 if fuerte else 180},opacity:0", "y:0,opacity:1", ini, 0.7, "expo.out")
    if fuerte:
        f = o.c.uid("fl")
        o.c.clip(o.t0 + ini, min(o.t0 + 0.6, o.sale), f'<div id="{f}" class="pst-destello"></div>', o.z + 9, pieza="flash", style="inset:0")
        o.a_(f"#{f}", "opacity:0.75", "opacity:0", ini, 0.3, "power2.out")


def _late(o: Cuadro, sel: str, t: float) -> None:
    """Un latido: lo que se señala crece un poco y vuelve."""
    for a, b, s, curva in ((1, 1.07, t, "power2.out"), (1.07, 1, t + 0.22, "power2.inOut")):
        if s + 0.3 < o.sale - o.t0:
            o.c.at(f'tl.fromTo("{sel}",{{scale:{a}}},{{scale:{b},duration:0.22,ease:"{curva}",immediateRender:false}},{o.t0 + s:.4f});')


def titulo(o: Cuadro, srcs: list, extra: dict) -> None:
    """La promesa del top, en grande, con cuántos son."""
    o.suelo("pst-suelo-puesto")
    sola = _tarjeta_sola(o, len(extra["tiras"]))
    # Lo que viene, en tiras y sin orden. El 1 no se enseña: su sitio queda en blanco.
    x, y, w, h = 1020, 130, 800, 760
    tiras, quedan = extra["tiras"], list(zip(srcs, extra["huecos"]))
    repasa: list[tuple[str, ...]] = []  # cada puesto, con todo lo suyo: el recuadro del 1 y su «?» son uno solo
    del_desfile: list[tuple[int, str | None, str | None]] = []
    # Cuatro van de dos en dos; en horizontal, tres van una debajo de otra; con más, tiras.
    columnas = 2 if len(tiras) == 4 else 1 if len(tiras) == 3 else len(tiras)
    paso, fila = w / columnas, h / math.ceil(len(tiras) / columnas)
    # En vertical llenan todo lo de abajo: cosas altas, en tiras de una sola fila; lo demás, en dos, que se vea entero.
    una = o.datos["criterio"].get("eje") == "alto"
    caen = _mosaico(o, [len(tiras)] if una or len(tiras) < 3 else [len(tiras) // 2, len(tiras) - len(tiras) // 2], 780) if o.v else []
    for j, n in enumerate(tiras):
        p = o.tabla[n]
        caja, corte = caen[j] if o.v else ((x + paso * (j % columnas), y + fila * (j // columnas), paso - 14, fila - 14), "")
        if n == 1 and o.datos["estructura"] != "categorias":
            capa = o.capa(f'<div class="pst-tapado" style="clip-path:{corte or "none"}"></div>', 3, "adorno", caja)
            signo, _ = o.el("pst-signo-chico", "?", 340 if o.v else 200, caja[2] - 30, 1, titulo=True)
            de = max(0, caja[0])
            dentro = o.bloque(signo, (de, caja[1], min(o.ancho, caja[0] + caja[2]) - de, min(caja[3], 1330 - caja[1])) if o.v else caja, 4, "texto", alinea="center", justo="center")
            sel = (f"#{capa} .pst-tapado", f"#{dentro} .pst-columna")
            del_desfile.append((0, None, None))
        else:
            src, hueco = quedan.pop(0) if p.get("foto") else (None, None)
            capa = o.retrato(p, src, hueco, caja, 3, "pst-tira", "pst-dos", corte)
            sel = (f"#{capa} .pst-retrato",)
            del_desfile.append((n, src, hueco))
        for s in sel:
            # Ya están en el primer cuadro: asientan, no esperan.
            o.a_(s, f"y:{(110 if j % 2 else 50) if o.v else 70 if j % 2 else -70}", "y:0", 0.05 * j, 0.6, "steps(6)" if o.nombre_mundo == "arcade" else "expo.out")
        repasa.append(sel)
    letra = {"cartel": 230, "plano": 230, "lamina": 150, "arcade": 132, "revista": 160}[o.nombre_mundo]
    ancho = 920 if o.v else 840
    html, i = o.grande("pst-promesa", o.m["titulo"], letra, ancho, 515 if o.v else 780, 4 if o.v else 5, minima=70)
    capa = o.bloque(html, (80, 230, ancho, 515) if o.v else (100, 120, ancho, 780), 5, "tarjeta", justo="center", clase="pst-apertura")
    o.a_(f"#{i}", "scale:0.94", "scale:1", 0, 0.5, "steps(4)" if o.nombre_mundo == "arcade" else "power3.out")
    o.camara(f"#{capa} .pst-columna", 1.0, 1.035)
    # Si la promesa se alarga, los repasa de uno en uno.
    dura = o.dura if sola is None else sola
    if dura > 3.5:
        cada = min(1.6, (dura - 2.2) / len(repasa))
        for j, suyos in enumerate(repasa):
            for s in suyos:
                _late(o, s, 1.6 + cada * j)
    if sola is not None:
        van, tapados = [x for x in del_desfile if x[0]], [x for x in del_desfile if not x[0]]
        caben = int((o.dura - sola) / DESFILE + 1e-6) - len(tapados)
        _desfile(o, [*van[:caben], *tapados], sola)


def _tarjeta_sola(o: Cuadro, cuantos: int) -> float | None:
    """Cuánto dura sola la tarjeta del título: hasta que se acaba de decir. None, si no queda tiempo para enseñar a uno y al tapado."""
    raices = _raices(o.m["titulo"])
    # Las primeras palabras seguidas que son del título: lo que se repite más tarde ya no es él.
    dicho = 0.0
    for t, w in o.dichas:
        if t - dicho > 1.6:
            break
        if any(_es_la_misma(w, r) for r in raices):
            dicho = t
    sola = min(TARJETA_SOLA[1], max(TARJETA_SOLA[0], dicho + 0.7))
    return sola if o.dura - sola >= DESFILE * min(2, cuantos) else None


def _desfile(o: Cuadro, van: list[tuple[int, str | None, str | None]], t: float) -> None:
    """Lo que viene, de uno en uno y a todo el cuadro, con el paso de su mundo; el 1, tapado, al final. Donde ya se sabe quiénes
    son (un duelo, una eliminación, unas categorías), con su nombre."""
    cada = (o.dura - t) / len(van)
    con_nombre = o.datos["estructura"] in ("duelos", "eliminacion", "categorias")
    for j, (n, src, hueco) in enumerate(van):
        fin = o.sale - o.t0 if j + 1 == len(van) else t + cada * (j + 1) + PASOS[o.mundo["pasa"]][0] + 2 * CUADRO
        q = o.desde(t + cada * j, fin, j % 2)
        q.z += 8  # por encima de la tarjeta y por debajo del momento siguiente
        q.filo()
        o.cues.append((q.t0, "swish_1" if j % 2 else "click_3", 0.14))
        if not n:
            q.capa('<div class="pst-tapado pst-desfila"></div>', 0)
            signo, i = q.el("pst-signo-chico", "?", 760 if o.v else 580, 700, 1, titulo=True)
            q.bloque(signo, (190, 300, 700, 900) if o.v else (610, 90, 700, 720), 0, "texto", alinea="center", justo="center")
            q.a_(f"#{i}", "scale:0.7", "scale:1", 0, 0.5, "steps(5)" if o.nombre_mundo == "arcade" else "back.out(1.8)")
            o.suena(t + cada * j, "subboom_1", 0.14)
            continue
        p = o.tabla[n]
        if src:
            img, i = q.imagen(src, q.encuadre(p, src, o.ancho, o.alto, (0.5, 0.45)), hueco)
            q.capa(f'<div class="pst-llena pst-desfila">{img}</div>', 0, "material", hueco=hueco)
            q.camara(f"#{i}", *((1.04, 1.12) if j % 2 else (1.12, 1.04)), x=14 * (-1) ** j)
        else:
            w, h = o.ancho, o.alto
            q.capa(f'<div class="pst-suelo pst-desfila"></div>{q.svg(q.figura(dibujada(p), w * 0.14, h * 0.16, w * 0.72, h * 0.5, "pst-uno" if j % 2 else "pst-dos"), w, h)}', 0)
        if con_nombre:
            nom, i = q.el(f"pst-nombre pst-lado-{j % 2}", p["nombre"], {"cartel": 128, "plano": 136, "arcade": 70}.get(o.nombre_mundo, 104), 860 if o.v else 1100, 1, titulo=True, minima=52)
            q.bloque(nom, (80, 1130, 920, 150) if o.v else (100, 700, 1160, 170), 0, "puesto", justo="flex-end", clase="pst-en-duelo")
            q.salen([i], 0.02)


def cierre(o: Cuadro, srcs: list, extra: dict) -> None:
    """La pregunta del final, sobre los que salieron."""
    todos = list(range(1, len(o.tabla) + 1))
    # Una palabra tan larga que no cabe junto a su imagen, o demasiados: los nombres solos, en su cuadrícula.
    palabra = max(len(q) for n in todos for q in o.tabla[n]["nombre"].split()) * aspecto.FUENTES[o.mundo["texto"]][2] * 42
    filas_v = {2: [2], 3: [1, 2], 4: [2, 2], 5: [2, 3], 6: [3, 3]}.get(len(todos), [])
    solos = len(todos) > CON_FOTO or bool(o.v and palabra > 1080 / max(filas_v) - 130)
    if solos and o.v and extra["lugares"]:
        o.foto = next(iter(extra["lugares"].values()))
        o.lugar(donde="arriba")
    else:
        o.suelo("pst-suelo-puesto")
    letra = {"cartel": 190, "plano": 200, "lamina": 128, "arcade": 92, "revista": 138}[o.nombre_mundo]
    ancho = 920 if o.v else 1640
    html, i = o.grande("pst-promesa", o.m["cierre"], letra, ancho, 510 if o.v else 430, 4 if o.v else 3, minima=64)
    o.bloque(html, (80, 220, ancho, 520) if o.v else (120, 90, ancho, 440), 5, "tarjeta", justo="center", clase="pst-apertura")
    o.salen([i])
    caja = (80, 800, 920, 470) if o.v else (120, 560, 1680, 330)
    if solos:
        return _celdas(o, todos, caja, set(), None, 0.25)
    # Todos otra vez, cada uno con su imagen y su nombre: de lo que se pregunta, a la vista.
    quedan = list(zip(srcs, extra["huecos"]))
    if o.v:
        return _de_pie(o, todos, filas_v, quedan)
    x, y, w, h = caja
    hueco = 22
    cw, ch = (w - hueco * (len(todos) - 1)) / len(todos), h
    if palabra > cw - 32:
        return _celdas(o, todos, caja, set(), None, 0.25)
    for j, n in enumerate(todos):
        p, cx, cy = o.tabla[n], x + (cw + hueco) * j, y
        src, hueco_ = quedan.pop(0) if p.get("foto") else (None, None)
        # Cada uno en su ficha: el suelo del título tiene dos colores.
        ficha = o.capa('<div class="pst-celda"></div>', 2, "adorno", (cx, cy, cw, ch))
        o.a_(f"#{ficha} .pst-celda", "y:60,opacity:0", "y:0,opacity:1", o.entra + 0.2 + 0.08 * j, 0.4, "steps(5)" if o.nombre_mundo == "arcade" else "power3.out")
        img, nom = (cx, cy, cw, ch - 126), (cx + 16, cy + ch - 116, cw - 32, 112)
        capa = o.retrato(p, src, hueco_, img, 3, "pst-tira", "pst-dos")
        html, i2 = o.el("pst-celda-nombre", p["nombre"], 46, nom[2], 2, minima=40)
        o.bloque(html, nom, 5, "tarjeta", justo="center")
        t = 0.2 + 0.08 * j
        o.a_(f"#{capa} .pst-retrato", "y:60,opacity:0", "y:0,opacity:1", o.entra + t, 0.4, "steps(5)" if o.nombre_mundo == "arcade" else "power3.out")
        o.salen([i2], t + 0.08, y=20)


def _de_pie(o: Cuadro, todos: list[int], filas: list[int], quedan: list) -> None:
    """El cierre en vertical: las imágenes llenan lo de abajo, cada una con su nombre en su placa, fuera de los subtítulos."""
    dos = len(filas) > 1
    cajas = _mosaico(o, filas, 780, (0.31, 0.69) if dos else ())
    for j, (n, ((x, y, w, h), corte)) in enumerate(zip(todos, cajas)):
        p, t, lejos = o.tabla[n], 0.02 + 0.08 * j, j >= filas[0] or not dos
        src, hueco = quedan.pop(0) if p.get("foto") else (None, None)
        capa = o.retrato(p, src, hueco, (x, y, w, h), 3, "pst-tira", "pst-dos", corte, (0.5, 0.45 if lejos else 0.2))
        o.a_(f"#{capa} .pst-retrato", "y:90,opacity:0", "y:0,opacity:1", o.entra + t, 0.45, "steps(5)" if o.nombre_mundo == "arcade" else "power3.out")
        # Al pie de su imagen, nunca sobre lo alto de lo que se ve. Los que llegan al borde, entre los subtítulos y la franja que tapa la red.
        a, b = max(50, x + (50 if corte else 24)), min(1000, x + w - (50 if corte else 24))
        html, i = o.el("pst-celda-nombre pst-de-imagen", p["nombre"], 48, b - a - 40, 2, minima=40)
        o.bloque(html, (a, PIE if lejos else y + h - 164, b - a, 140), 5, justo="flex-end")
        o.salen([i], t + 0.1, y=20)


def _vara(o: Cuadro, valores: list[float], v: float, w: float, alto: float, y: float, clase: str, i: str) -> tuple[float, str]:
    """Lo que mide un puesto, a la escala del más largo. Un año no crece desde cero: es un punto en una línea del tiempo."""
    if not o.datos["criterio"].get("fecha"):
        largo = max(10.0, w * v / (max(valores) or 1))
        return largo, f'<rect id="{i}" class="{clase}" x="0" y="{y:.0f}" width="{largo:.0f}" height="{alto:.0f}"/>'
    a, b = min(valores), max(valores)
    largo = w * (0.12 + 0.88 * (v - a) / ((b - a) or 1)) if a != b else w
    return largo, (f'<g id="{i}"><rect class="{clase}" x="0" y="{y + alto * 0.42:.0f}" width="{largo:.0f}" height="{alto * 0.16:.0f}"/>'
                   f'<rect class="{clase}" x="{largo - alto:.0f}" y="{y:.0f}" width="{alto:.0f}" height="{alto:.0f}"/></g>')


def criterio(o: Cuadro, srcs: list, extra: dict) -> None:
    """Con qué se decide el orden, y de dónde sale. Sin una medida, que es una selección."""
    c, mide_ = o.datos["criterio"], se_mide(o.datos)
    # Detrás, el lugar del primero que sale.
    if o.v and (suyo := next((extra["lugares"][n] for n in o.orden_de_salida if n in extra["lugares"]), None)):
        o.foto, o.toma = suyo, 2
    o.lugar(clase="pst-tras-la-regla", donde="arriba" if o.v else "")
    o.marcador(bool(o.foto) and o.nombre_mundo not in ("lamina", "revista"))
    ancho = 860 if o.v else 820
    arriba, i1 = o.el("pst-antetitulo", o.fijos["ordena" if mide_ and c.get("mide") else "cada_uno" if mide_ else "seleccion"], 50, ancho, 1)
    grande = c.get("mide") if mide_ and c.get("mide") else c["texto"]
    letra = {"cartel": 170, "plano": 180, "lamina": 116, "arcade": 80, "revista": 124}[o.nombre_mundo]
    dice = grande[0].upper() + grande[1:]
    # En vertical las letras se quedan encima de la regla: lo más grandes que caben ahí.
    medio, i2 = (o.grande("pst-criterio", dice, letra, ancho, 230, 3, minima=54) if o.v else
                 o.el("pst-criterio", dice, round(letra * (1 if len(grande) < 34 else 0.66)), ancho, 3 if len(grande) < 34 else 5, titulo=True, minima=54))
    ids, html = [i1, i2], arriba + medio
    if mide_ and c.get("mide") and c.get("texto"):
        t, i = o.grande("pst-que", c["texto"], 52, ancho, 120, 2, titulo=False, minima=40) if o.v else o.el("pst-que", c["texto"], 52, ancho, 3)
        html, ids = html + t, [*ids, i]
    if fuente := extra["fuente"](c.get("hecho")):
        t, i = o.el("pst-fuente", o.fijos["fuente"].format(fuente), 42, ancho, 2)
        html, ids = html + t, [*ids, i]
    o.bloque(html, (80, 250, ancho, ARRIBA_DE_LA_REGLA - 270) if o.v else (120, 150, ancho, 740), 5, justo="flex-start" if o.v else "center", clase="pst-regla")
    o.salen(ids[:2], 0.02, 0.14)
    for i, t in zip(ids[2:], o.compas([x for x in (c.get("texto") if len(ids) == 4 or not fuente else "", fuente) if x], 0.3, 0.14)):
        o.salen([i], t)
    _a_escala(o, extra, not mide_ or not c.get("mide"))


def _reglas(tope: float, caben: int) -> list[float]:
    """Las marcas redondas de una regla que llega hasta `tope`, cuantas `caben` como mucho."""
    paso = 10.0 ** math.floor(math.log10(tope)) if tope > 0 else 1.0
    paso = next((paso * k for k in (0.2, 0.25, 0.5, 1, 2, 2.5, 5) if tope / (paso * k) <= caben + 0.2), paso)
    return [paso * k for k in range(1, int(tope / paso) + 1)]


def _a_escala(o: Cuadro, extra: dict, parejas: bool) -> None:
    """La regla del criterio: con `eje`, las siluetas de todos a la misma escala; sin él, una barra por puesto. En vertical acaban
    encima de los subtítulos: debajo, el 1 quedaba tras ellos y tras los botones de la red. Lo que no se mide no lleva barras de mentira: en vertical, las fotos de los que se eligieron."""
    c, en_orden = o.datos["criterio"], sorted(o.datos["puestos"], key=lambda p: -p["puesto"])
    X, Y, w, h = (0, ARRIBA_DE_LA_REGLA, 1080, (o.alto if parejas else RENGLON[0] - 20) - ARRIBA_DE_LA_REGLA) if o.v else (1010, 180, 800, 700)
    valores, n = [p.get("valor") for p in en_orden], len(en_orden)
    paso = max(0.08, min(3.0, o.dura * 0.45) / n)
    if parejas and o.v:
        # El 1 sigue tapado, salvo por categorías, que no hay un primero.
        van = [p for p in en_orden if p["puesto"] in extra["lugares"]][:4]
        for j, (p, (caja, corte)) in enumerate(zip(van, _mosaico(o, [len(van)], Y) if van else [])):
            src, hueco = extra["lugares"][p["puesto"]]
            capa = (o.capa(f'<div class="pst-tapado" style="clip-path:{corte or "none"}"></div>', 3, "adorno", caja) if p["puesto"] == 1 and o.datos["estructura"] != "categorias"
                    else o.retrato(p, src, hueco, caja, 3, "pst-tira", corte=corte))
            o.a_(f"#{capa}", f"y:{o.alto - Y}", "y:0", o.entra + 0.25 + paso * j, 0.5, "steps(6)" if o.nombre_mundo == "arcade" else "power3.out")
        return
    tope = max([abs(v) for v in valores if v is not None] or [1]) or 1
    eje = None if parejas or c.get("fecha") or min(valores) <= 0 else c.get("eje")
    # Los números de la regla van en su propio margen; en vertical, además, los botones de la red tienen el suyo a la derecha.
    al_lado, libre = (200, 150) if o.v else (120, 0)
    filas = [(h / n * j, h / n) for j in range(n)]
    figuras = [dibujada(p) for p in en_orden] if eje and all("forma" in p or "trazo" in p for p in en_orden) else []
    # A escala de verdad: si a lo ancho no caben, todas más chicas; si quedan enanas, mejor las barras.
    if figuras and eje == "alto":
        k = min([(h - 20) / tope, *((w - al_lado - libre) / n * 0.94 / (f.ancho / f.alto * v) for f, v in zip(figuras, valores))])
    elif figuras:
        k = min([(w - 60 - libre) / tope, *(alto * 0.84 / (f.alto / f.ancho * v) for f, v, (_, alto) in zip(figuras, valores, filas))])
    if figuras and k * tope < (0.55 * h if eje == "alto" else 0.6 * w):
        figuras = []
    t, dib, marcas = Taller(o.c.uid, o.datos["aspecto"]), "", []
    if figuras:
        for j, (p, f, v) in enumerate(zip(en_orden, figuras, valores)):
            fila = (w - al_lado - libre) / n
            fw, fh = (v * k * f.ancho / f.alto, v * k) if eje == "alto" else (v * k, v * k * f.alto / f.ancho)
            fx, fy = (al_lado + fila * (j + 0.5) - fw / 2, h - fh) if eje == "alto" else (30, filas[j][0] + filas[j][1] * 0.94 - fh)
            i, cp = o.c.uid("r"), o.c.uid("cp")
            t.dentro.append(f'<clipPath id="{cp}"><rect id="{i}" x="{fx - 30:.0f}" y="{fy - 30:.0f}" width="{fw + 60:.0f}" height="{fh + 60:.0f}"/></clipPath>')
            dib += f'<g clip-path="url(#{cp})">{t.pieza(f, (fx, fy, fw, fh), p.get("material") or ("acento" if j == n - 1 else "otro"))}</g>'
            if eje != "alto":
                dib += f'<path class="pst-piso" d="M0 {fy + fh:.0f}H{w}"/>'
            o.a_(f"#{i}", f'{"scaleY" if eje == "alto" else "scaleX"}:0.02,svgOrigin:"{fx - 30:.0f} {fy + fh + 30:.0f}"', f'{"scaleY" if eje == "alto" else "scaleX"}:1', o.entra + 0.3 + paso * j, 0.7,
                 "steps(6)" if o.nombre_mundo == "arcade" else "power3.out")
    else:
        eje, k = "largo", (w - libre) / tope
        for j, v in enumerate(valores):
            (y, fila), i = filas[j], o.c.uid("r")
            alto = fila * (0.74 if o.v else 0.5)
            y += alto / 2 * (0.35 if o.v else 1)
            dib += (f'<rect id="{i}" class="pst-dos" x="0" y="{y:.0f}" width="{w * 0.7:.0f}" height="{alto:.0f}"/>' if parejas else
                    _vara(o, valores, v, w - libre, alto, y, "pst-uno" if j == n - 1 else "pst-dos", i)[1])
            o.crece(i, 0, y, 0.3 + paso * j, 0.6, "scaleX")
    # La regla, con sus números donde los subtítulos no llegan.
    if not parejas and not c.get("fecha"):
        for v in _reglas(tope, 6 if eje == "alto" else 4):
            i = o.c.uid("raya")
            sitio = (0, h - v * k) if eje == "alto" else ((30 if figuras else 0) + v * k, 0)
            dib = f'<path class="pst-raya-de-regla" id="{i}" d="M{sitio[0]:.0f} {sitio[1]:.0f}{"H" if eje == "alto" else "V"}{w if eje == "alto" else h}"/>' + dib
            marcas.append((i, v, sitio))
        for i, v, (x, y) in marcas:
            o.a_(f"#{i}", "opacity:0", "opacity:1", o.entra + 0.15, 0.3, "none")
            ancho = 210
            caja = (X + (80 if o.v else 0), max(0, Y + y - 58), ancho, 56) if eje == "alto" else (X + x - ancho - 8, Y - 62, ancho, 56)
            if caja[1] + 56 > (1320 if o.v else 880) or caja[0] < 20 or caja[0] + ancho > (1020 if o.v else 1860):
                continue
            html, it = o.el("pst-medida pst-de-regla", valor_de(o.datos, {"valor": v}), 44, ancho, 1)
            o.bloque(html, caja, 4, alinea="flex-start" if eje == "alto" else "flex-end")
            o.salen([it], 0.15, y=0)
    o.pinta(t, dib, (X, Y, w, h))


def _celdas(o: Cuadro, orden: list[int], caja: Caja, fuera: set[int], cae: int | None, t: float) -> None:
    """Los puestos en su cuadrícula: los que ya cayeron, tachados; el que cae ahora, con su golpe."""
    x, y, w, h = caja
    n = len(orden)
    columnas = (1 if n <= 4 else 2) if o.v else (n if n <= 3 else math.ceil(n / 2))
    if not o.v and h < 400:
        columnas = min(n, 5)
    hueco = 18
    # Con una palabra larga («Hidroeléctrica»), menos columnas y más anchas mientras queden renglones de altura.
    larga = max(len(q) for p in orden for q in o.tabla[p]["nombre"].split()) * aspecto.FUENTES[o.mundo["texto"]][2] * 40
    # En una celda angosta el número va encima del nombre, que así entra grande.
    while True:
        filas = math.ceil(n / columnas)
        cw, ch = (w - hueco * (columnas - 1)) / columnas, min((h - hueco * (filas - 1)) / filas, 300 if o.v else 340)
        angosta = cw < 430 and ch >= 170
        if o.v or columnas <= 2 or larga <= cw - (70 if angosta else 140) or (h + hueco) / math.ceil(n / (columnas - 1)) - hueco < 90:
            break
        columnas -= 1
    tapado = {1} if o.datos["estructura"] == "oculto" and 1 not in o.vistos and 1 not in o.suyos and o.t != "cierre" else set()
    for j, p in enumerate(orden):
        cx, cy = x + (cw + hueco) * (j % columnas), y + (ch + hueco) * (j // columnas)
        sello = "" if o.datos["estructura"] in ("duelos", "categorias") or (o.t == "tablero" and not o.vistos and o.datos["estructura"] != "oculto") \
            or (cae and p != cae and p not in fuera) else o.el("pst-celda-num", str(p), 64, 84, 1, titulo=True)[0]
        nombre, _ = o.el("pst-celda-nombre", "¿?" if p in tapado else o.tabla[p]["nombre"], 58 if columnas == 1 else 50, cw - (70 if not sello or angosta else 140 if p < 10 else 170),
                         1 if ch < 130 else 2, minima=40)
        clase = ("pst-cayo" if p in fuera else "pst-cae" if p == cae else "") + (" pst-angosta" if angosta else "")
        i = o.c.uid("celda")
        raya = '<svg class="pst-raya" viewBox="0 0 100 100" preserveAspectRatio="none">'
        raya = raya + f'<path{f" id={chr(34)}{i}-x{chr(34)}" if p == cae else ""} pathLength="1" d="M2 54L98 46"/></svg>' if p in fuera or (p == cae and p != 1) else ""
        o.capa(f'<div class="pst-celda {clase}" id="{i}">{sello}{nombre}{raya}</div>', 5 if p == cae else 4, "tarjeta", (cx, cy, cw, ch))
        if o.t in ("tablero", "cierre"):
            o.a_(f"#{i}", "scale:0.8,opacity:0", "scale:1,opacity:1", o.entra + t + 0.06 * j, 0.36, "steps(4)" if o.nombre_mundo == "arcade" else "back.out(1.6)")
        elif p == cae and p != 1:
            o.a_(f"#{i}-x", "strokeDashoffset:1.05", "strokeDashoffset:0", o.entra + 0.25, 0.22, "power3.in")
            o.a_(f"#{i}", "rotation:0,y:0", f"rotation:{-3 if j % 2 else 3},y:14", o.entra + 0.5, 0.3, "bounce.out")
        elif p == cae:
            o.a_(f"#{i}", "scale:0.92", "scale:1.03", o.entra + 0.2, 0.5, "back.out(2.4)")


def tablero(o: Cuadro, srcs: list, extra: dict) -> None:
    """Todos a la vez: los que siguen, los que ya salieron y, en `eliminacion`, el que cae."""
    cae = o.m.get("puesto")
    o.suelo()
    o.marcador()
    orden = o.reparto
    if cae is None:
        fuera = o.vistos if o.datos["estructura"] == "eliminacion" else set()
        if o.v:
            # Debajo, sus fotos hasta el borde; la del 1 no, que todavía no se sabe.
            van = [n for n in orden if n in extra["lugares"] and (n != 1 or n in o.vistos)][:4]
            for j, (n, (caja, corte)) in enumerate(zip(van, _mosaico(o, [len(van)], 1180) if van else [])):
                capa = o.retrato(o.tabla[n], *extra["lugares"][n], caja, 3, "pst-tira", corte=corte)
                o.a_(f"#{capa} .pst-retrato", "y:220,opacity:0", "y:0,opacity:1", o.entra + 0.2 + 0.1 * j, 0.5, "steps(6)" if o.nombre_mundo == "arcade" else "power3.out")
            return _celdas(o, orden, (80, 240, 920, 890 if van else 1010), set(fuera), None, 0.0)
        return _celdas(o, orden, (110, 130, 1700, 770), set(fuera), None, 0.0)
    p = o.tabla[cae]
    ancho = 900 if o.v else 620
    # En vertical, su foto llena lo de abajo.
    caja, corte = _mosaico(o, [1], 1170)[0] if o.v else ((100, 140, 620, 370), "")
    o.retrato(p, srcs[0] if srcs else None, extra["huecos"][0] if srcs else None, caja, 3, "pst-tira" if o.v else "", corte=corte)
    sello, i1 = o.el("pst-fuera", o.fijos["queda" if cae == 1 else "fuera"], 64, 400, 1, titulo=True)
    nom, i2 = o.grande("pst-nombre", p["nombre"], {"cartel": 120, "plano": 130, "lamina": 88, "arcade": 60, "revista": 92}[o.nombre_mundo], ancho - 60,
                       150 if o.v else 160, 2, minima=46)
    html, ids = sello + nom, [i1, i2]
    if valor := valor_de(o.datos, p):
        v, i3 = o.el("pst-valor", valor, 66, ancho, 1)
        html, ids = html + v, [*ids, i3]
    o.bloque(html, (90, 220, ancho, 380) if o.v else (100, 535, ancho, 365), 6, "puesto", justo="center", clase="pst-placa-caida")
    o.salen(ids, 0.1, 0.1)
    _celdas(o, orden, (80, 615, 920, 515) if o.v else (800, 150, 1020, 730), set(o.vistos), cae, 0.0)


def pista(o: Cuadro, srcs: list, extra: dict) -> None:
    """El primero, tapado: un bulto cerrado que se abre un poco más con cada pista."""
    va, total = extra["pista"], extra["pistas"]
    # En vertical la pista va arriba, donde el suelo de una tarjeta tiene dos colores.
    o.suelo("" if o.v else "pst-suelo-puesto")
    o.marcador(o.nombre_mundo == "cartel")
    # En vertical, el bulto llena lo de abajo y la pista va encima.
    caja = (-90, 640, 1260, 1340) if o.v else (120, 130, 760, 760)
    _, _, w, h = caja
    # La lona que lo tapa, y el candado con tantos pasadores abiertos como pistas van.
    lona = (f'<path class="pst-lona" d="M{w * 0.08:.0f} {h}L{w * 0.12:.0f} {h * 0.42:.0f}Q{w * 0.2:.0f} {h * 0.1:.0f} {w * 0.5:.0f} {h * 0.08:.0f}'
            f'Q{w * 0.8:.0f} {h * 0.1:.0f} {w * 0.88:.0f} {h * 0.42:.0f}L{w * 0.92:.0f} {h}Q{w * 0.82:.0f} {h * 0.93:.0f} {w * 0.73:.0f} {h}'
            f'Q{w * 0.62:.0f} {h * 0.93:.0f} {w * 0.5:.0f} {h}Q{w * 0.39:.0f} {h * 0.93:.0f} {w * 0.28:.0f} {h}Q{w * 0.18:.0f} {h * 0.93:.0f} {w * 0.08:.0f} {h}Z"/>'
            f'<path class="pst-pliegue" d="M{w * 0.5:.0f} {h * 0.08:.0f}Q{w * 0.3:.0f} {h * 0.4:.0f} {w * 0.28:.0f} {h * 0.95:.0f}'
            f'M{w * 0.5:.0f} {h * 0.08:.0f}Q{w * 0.72:.0f} {h * 0.4:.0f} {w * 0.73:.0f} {h * 0.95:.0f}"/>')
    i = o.c.uid("lona")
    o.capa(f'<div class="pst-suelta" id="{i}">{o.svg(lona, w, h)}</div>', 3, "adorno", caja)
    o.a_(f"#{i}", 'rotation:-1.4,transformOrigin:"50% 100%"', "rotation:1.4", 0, o.sale - o.t0, "sine.inOut")
    signo, i0 = o.el("pst-signo", "?", 480 if o.v else 360, 400, 1, titulo=True)
    o.bloque(signo, (340, 800, 400, 520) if o.v else (caja[0] + w / 2 - 200, caja[1] + h * 0.25, 400, h * 0.62), 4, "texto", alinea="center", justo="center")
    o.a_(f"#{i0}", "scale:0.7,opacity:0", "scale:1,opacity:1", o.entra + 0.05, 0.4, "back.out(2)")
    o.suena(0.1, "subboom_1", 0.10)
    sello, i1 = o.el("pst-antetitulo", o.fijos["pista"].format(va, total), 52, 860 if o.v else 800, 1)
    texto, i2 = o.frase(o.m["pista"], 880 if o.v else 820, 290 if o.v else 560, 3 if o.v else 5, "pst-que pst-pista")
    o.bloque(sello + texto, (90, 230, 900, 390) if o.v else (980, 170, 840, 700), 6, justo="center")
    o.salen([i1, i2], 0.15, 0.15)


DIBUJA = {"titulo": titulo, "criterio": criterio, "tablero": tablero, "puesto": puesto, "pista": pista, "duelo": duelos.duelo, "gana": duelos.gana, "cierre": cierre,
          **graficas.DIBUJA}
NOMBRES = {"titulo": "Título", "criterio": "Criterio", "tablero": "Tablero", "pista": "Pista", "cierre": "Cierre", "escala": "Escala", "cifra": "Cifra",
           "mapa": "Mapa", "antes_ahora": "Antes y ahora", "dibujo": "Dibujo", "detalle": "Detalle", "foto": "Foto", "clip": "Clip"}


# ---------------------------------------------------------------------------------------------------- los subtítulos y el sonido

# Las palabras de cada línea y su letra, en partes del ancho del cuadro (vertical, horizontal).
SUBTITULOS = {"cartel": (4, 0.074, 0.040, True), "lamina": (5, 0.056, 0.031, False), "plano": (4, 0.048, 0.027, False),
              "arcade": (4, 0.054, 0.029, False), "revista": (5, 0.056, 0.031, False)}


def _letra_de_subtitulo(a: dict) -> str:
    return aspecto.MUNDOS[a["mundo"]]["titulo" if a["mundo"] == "cartel" else "texto"]


def estilo_de_subtitulos(a: dict) -> dict:
    """El estilo que mide `grupos_de_lineas` (subtitulos.py)."""
    palabras, v, h, mayus = SUBTITULOS[a["mundo"]]
    return {"palabras": palabras, "archivo": aspecto.FUENTES[_letra_de_subtitulo(a)][0], "tam_v": v, "tam_h": h,
            "lados": 90, "mayusculas": mayus, "punto": False}


def se_lee(momentos_t: list[dict], ini: float, dicho: str) -> bool:
    """Si lo que se dice ya está escrito en grande: sobre el título o el cierre, su subtítulo lo repetiría."""
    m = next((m for m in momentos_t if m["t0"] - CUADRO <= ini < m["t1"]), None)
    return bool(m and any(isinstance(m.get(t), str) and contiene(m[t], dicho) for t in ("titulo", "cierre", "pista")))


def subtitulos(c: Comp, a: dict, lineas: list, formato: str, momentos_t: list[dict]) -> None:
    ancho, _ = FORMATOS[formato]
    v = formato == "vertical"
    e, mayus = estilo_de_subtitulos(a), SUBTITULOS[a["mundo"]][3]
    tam, em = round(ancho * e["tam_v" if v else "tam_h"]), aspecto.FUENTES[_letra_de_subtitulo(a)][2]
    for g in lineas:
        palabras = palabras_vistas(g, punto=False)
        if palabras[-1][1] - palabras[0][0] < CUADRO or se_lee(momentos_t, palabras[0][0], " ".join(t for _, _, t in palabras)):
            continue
        partes = []
        for ini, fin, t in palabras:
            w = c.uid("w")
            partes.append(f'<span class="w" id="{w}">{esc(t.upper() if mayus else t)}</span>')
            c.at(f'tl.set("#{w}",{{className:"w on"}},{fr(ini):.4f});')
            c.at(f'tl.set("#{w}",{{className:"w"}},{fr(fin):.4f});')
        c.clip(palabras[0][0], palabras[-1][1],
               f'<div class="pst-renglon" style="bottom:{490 if v else 52}px"><div class="pst-subtitulo" style="font-size:{tam}px" '
               f'data-caja="{ancho - 2 * e["lados"]} {tam} {em:g} 1">{" ".join(partes)}</div></div>', 90000, pieza="subtitulo", style="inset:0")


# Lo que suena al entrar cada momento; lo de dentro lo dice quien lo dibuja, con su segundo (`Cuadro.suena`).
SUENA = {"titulo": ("impact_1", 0.22), "criterio": ("swish_1", 0.12), "tablero": ("swish_1", 0.12), "puesto": ("swish_1", 0.16), "pista": ("swish_1", 0.12),
         "duelo": ("swish_1", 0.16), "gana": ("click_3", 0.16), "cierre": ("swish_1", 0.14), "escala": ("swish_1", 0.12), "cifra": ("click_3", 0.18),
         "mapa": ("swish_1", 0.12), "antes_ahora": ("click_3", 0.16), "dibujo": ("click_3", 0.16), "detalle": ("click_1", 0.14), "foto": ("click_3", 0.20),
         "clip": ("swish_1", 0.12)}


def _suena_al_entrar(o: Cuadro) -> list[tuple[float, str, float]]:
    cues = [(o.t0, *SUENA[o.t])]
    if o.t == "puesto":
        uno = o.m["puesto"] == 1
        cues.append((o.t0 + o.entra + 0.1, "golpe", 0.85 if uno else 0.65))
        if uno:
            cues += [(max(0.0, o.t0 - 0.8), "riser_1", 0.42), (o.t0 + o.entra, "subboom_1", 0.22)]
    return cues


# ------------------------------------------------------------------------------------------------------------------- la edición


def material_public(proyecto: Path, archivo, k: int, j: int) -> str:
    """El material, relativo a `public/`, que es lo único que Remotion sirve: lo de fuera entra por un enlace duro en
    `public/material/`, y su original sigue en `fuentes/`."""
    p = Path(archivo)
    p = p if p.is_absolute() else proyecto / p
    try:
        return p.resolve().relative_to((proyecto / "public").resolve()).as_posix()
    except ValueError:
        pass
    destino = proyecto / "public" / "material" / (f"m{k + 1}-{j + 1}-{p.name}" if k >= 0 else f"portada-{p.name}")
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.unlink(missing_ok=True)
    try:
        os.link(p, destino)
    except OSError:
        shutil.copy2(p, destino)
    return f"material/{destino.name}"


def proporcion(proyecto: Path, src: str) -> float:
    """Ancho entre alto de una imagen de public/; si no se puede leer, 4:3."""
    return max(0.4, min(2.6, medidas.proporcion(proyecto / "public" / src) or 4 / 3))


def _escribir(proyecto: Path, c: Comp, ruta: str, datos: dict, audio: str | None, sonido: dict | None) -> None:
    """`Comp.write` escribe relativo a la raíz del proyecto; el mundo va además en el documento: con él la plantilla sabe que
    este top es de los de `puestos` (`Root.tsx`)."""
    antes = Path.cwd()
    os.chdir(proyecto)
    try:
        c.write(ruta, tokens="public/assets/top/puestos.css", audio=audio, title=datos["titulo"], sonido=sonido)
        escribir(ruta, {**json.loads(Path(ruta).read_text(encoding="utf-8")), "mundo": datos["aspecto"]["mundo"]})
    finally:
        os.chdir(antes)


def montar(momentos_t: list[dict], archivos: list[list], proyecto: Path, formato: str, datos: dict, total: float, subs: list | None = None,
           hechos: dict | None = None) -> tuple[Comp, list[tuple[float, str, float]]]:
    """La edición entera y lo que suena en ella: (segundo, efecto, volumen). `archivos[k]` son los del momento k, en el orden de
    `fotos_de`; `subs`, los subtítulos, que dicen además cuándo se nombra cada cosa."""
    proyecto = Path(proyecto).resolve()
    ancho, alto = FORMATOS[formato]
    # `editables`: la plantilla funde lo que el Editor cambia en las letras y los subtítulos (`public/edicion.json`).
    c = Comp(max([m["t1"] for m in momentos_t] + [total]), ancho, alto, cid="pst", editables=True)
    c.capa = f"pst-layer pst-m-{datos['aspecto']['mundo']}"
    c.css.append(aspecto.css(datos["aspecto"]))
    n = len(momentos_t)
    materiales = [[material_public(proyecto, f, k, j) for j, f in enumerate(archivos[k] if k < len(archivos) else [])] for k in range(n)]
    # La foto de un detalle no se cambia: la lupa apunta a un sitio de esa foto, y en otra señalaría lo que no es.
    sueltos = [{**m, "material": [] if tratamiento_de(m) == "detalle" else fotos_de(datos, m)} for m in momentos_t]
    con, c.huecos = con_huecos(proyecto, sueltos, lambda m: m.get("palabra") or m.get("t0") or 0, es_local, archivos)
    fijas = {i["foto"] for m in momentos_t if tratamiento_de(m) == "detalle" for i in fotos_de(datos, m)}
    for h in c.huecos.values():
        if h["ref"] in fijas:
            h["sigue"] = True
    de_quien = puestos_de(momentos_t, datos["estructura"])
    salida = [p for ns, m in zip(de_quien, momentos_t) if tratamiento_de(m) in ("puesto", "duelo") for p in ns]
    salida = list(dict.fromkeys(salida))
    reparto = barajados(len(datos["puestos"]))
    datos_de = {p["puesto"]: p for p in datos["puestos"]}
    van = {"fotos": 0, "pista": 0, "duelo": 0}
    # Cuántos duelos y cuántos resultados faltan, contando el de ahora: el último va aparte.
    quedan = {x: sum(tratamiento_de(m) == x for m in momentos_t) for x in ("duelo", "gana")}
    pistas = sum("pista" in m for m in momentos_t)

    def fuente(ids) -> str:
        h = (hechos or {}).get(ids if isinstance(ids, str) else (ids or [""])[0])
        return h.nombre_de_fuente()[:60] if h else ""

    # De cada puesto, la foto de su tarjeta: es el lugar de todo lo que se cuenta de él.
    lugares: dict[int, tuple[str, str | None]] = {}
    for k, m in enumerate(momentos_t):
        t = tratamiento_de(m)
        con_foto = [n for n in ([m["puesto"]] if t == "puesto" else m["duelo"] if t == "duelo" else []) if datos_de[n].get("foto")]
        for j, n in enumerate(con_foto):
            lugares.setdefault(n, (materiales[k][j], con[k][j].get("hueco")))
    van_tomas = {}
    vistos: set[int] = set()
    cues = [(max(momentos_t[-1]["t0"], total - COLA + 0.1), "outro_1", 0.4)]
    dichas = [(i, w) for g in subs or [] for i, _, w in g]
    for k, m in enumerate(momentos_t):
        t = tratamiento_de(m)
        # Lo de antes sigue debajo mientras el siguiente lo tapa.
        sale = c.dur if k + 1 == n else min(c.dur, m["t1"] + PASOS[aspecto.MUNDOS[datos["aspecto"]["mundo"]]["pasa"]][0] + 2 * CUADRO)
        o = Cuadro(c, datos, formato, k, m, m["t0"], m["t1"], sale, de_quien[k], dichas)
        o.vistos, o.orden_de_salida, o.reparto = set(vistos), salida, reparto
        o.proporcion = lambda s: proporcion(proyecto, s)
        van["pista"] += t == "pista"
        if t in graficas.DIBUJA and de_quien[k]:
            suyo_ = de_quien[k][0]
            o.foto, o.toma = lugares.get(suyo_), van_tomas.get(suyo_, 0)
            van_tomas[suyo_] = o.toma + 1
        suyo = m.get("puesto")
        c.escena(f"{k + 1} · {f'Puesto {suyo}' if t == 'puesto' else 'Duelo' if t == 'duelo' else 'Resultado' if t == 'gana' else NOMBRES[t]}", m["t0"], m["t1"])
        DIBUJA[t](o, materiales[k], {**van, "pistas": pistas, "tiras": tiras_de(datos), "huecos": [i.get("hueco") for i in con[k]] or [None, None], "fuente": fuente, "lugares": lugares, "duelo": (van["duelo"] - (t == "gana"), quedan["duelo" if t == "duelo" else "gana"] == 1),
                                     "proporcion": o.proporcion})
        o.acerca()
        cues += [*_suena_al_entrar(o), *((s, *x) for s, *x in o.cues if o.t0 <= s < o.t1)]
        van["fotos"] += t == "foto"
        van["duelo"] += t == "duelo"
        if t in quedan:
            quedan[t] -= 1
        # Un puesto queda visto al abrirse; en un duelo, el que pierde al decir quién gana.
        if t == "puesto":
            vistos.add(suyo)
        elif t == "gana":
            vistos |= set(de_quien[k]) - ({m["gana"]} if m["gana"] != 1 else set())
    subtitulos(c, datos["aspecto"], subs or [], formato, momentos_t)
    return c, sorted(cues)


def guardar(proyecto: Path, c: Comp, datos: dict, sonido: dict | None) -> None:
    """`src/edicion.json`, con las pistas de `narracion.sonar`."""
    _escribir(Path(proyecto).resolve(), c, "src/edicion.json", datos, "sonido.wav", sonido)


def de_portada(datos: dict) -> dict:
    """El puesto que se ve en la portada: el 1 o, si está tapado, el primero que sale."""
    return (max if datos["estructura"] == "oculto" else min)(datos["puestos"], key=lambda p: p["puesto"])


def armar_portada(proyecto: Path, formato: str, datos: dict, src: str | None) -> None:
    """La portada, un cuadro: cuántos son, enorme; su título, en la zona que enseña la cuadrícula del perfil; y su imagen. En
    horizontal es la miniatura. `src`: la foto, relativa a public/; sin ella, la silueta de un puesto."""
    proyecto = Path(proyecto).resolve()
    v = formato == "vertical"
    ancho, alto = (1080, 1920) if v else (1280, 720)
    c = Comp(1 / FPS, ancho, alto, cid="pst")
    c.capa = f"pst-layer pst-m-{datos['aspecto']['mundo']}"
    c.css.append(aspecto.css(datos["aspecto"]))
    m = {"palabra": "", "titulo": datos["portada_titulo"]}
    o = Cuadro(c, datos, formato, 0, m, 0, 1 / FPS, 1 / FPS, [])
    o.ancho, o.alto = ancho, alto
    o.proporcion = lambda s: proporcion(proyecto, s)
    o.capa('<div class="pst-suelo pst-suelo-puesto"></div>', 0)
    o.retrato(de_portada(datos), src, None, (120, 860, 740, 620) if v else (660, 60, 560, 600), 2, "pst-de-portada")
    titulo_ = datos["portada_titulo"]
    # «5» y debajo «Faros más altos»; con un artículo delante, o si ya dice cuántos son, el número sobra.
    con_numero = not re.search(rf"\b{len(datos['puestos'])}\b|^\W*(?:el|la|los|las|lo|un|una|the|a|an)\b", titulo_, re.I)
    cuantos, _ = o.el("pst-cuantos", str(len(datos["puestos"])), 250 if v else 230, 400, 1, titulo=True)
    alto_ = (540 if v else 590) - (290 if con_numero else 0)
    html, _ = o.grande("pst-promesa", titulo_, 260 if v else 190, 740 if v else 550, alto_, 3 if con_numero else 4, minima=60)
    o.bloque((cuantos if con_numero else "") + html, (120, 300, 740, 540) if v else (64, 60, 570, 600), 5, justo="center" if not v else "flex-end", clase="pst-apertura")
    _escribir(proyecto, c, "src/portada.json", datos, None, None)
