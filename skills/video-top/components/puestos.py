"""puestos.py — de los momentos de un top con `puestos`, ya con sus segundos, a la edición entera (`src/edicion.json`).

El agente dice qué se ve en cada palabra; aquí se decide dónde va en cada formato, cómo entra, cómo se mueve y qué suena. Lo
mismo de entrada da siempre el mismo video. (Un top de antes, con `escenas`, lo arma `director.py`, como siempre.)

    c, cues = montar(momentos_t, archivos, proyecto, formato, datos, total, subs, hechos)   la edición, y los efectos con su segundo
    guardar(proyecto, c, datos, sonido)                                                      →  src/edicion.json
    armar_portada(proyecto, formato, datos, foto)                                            →  src/portada.json

Cada momento son varias capas (`video-base/scripts/comp.py`): su suelo, que entra tapando lo de antes; sus dibujos, que son
adornos; sus fotos y clips; y sus letras, siempre editables y con la caja donde caben (`data-caja`). Cómo se ve cada mundo
está en `assets/puestos.css`; aquí van los sitios.
"""
import json
import math
import os
import re
import shutil
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(AQUI))  # al final: esto lo importa contar.py
sys.path.append(str(SKILL / "scripts"))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
from bancos import es_local  # noqa: E402
from comp import FPS, Comp, esc, fr  # noqa: E402
from declaracion import con_huecos, escribir, marca_de  # noqa: E402
from formas import Forma, forma  # noqa: E402
from globo import Globo  # noqa: E402
from hechos import contiene  # noqa: E402
from numeros import llano  # noqa: E402
from medidas import cabe, mide  # noqa: E402
from ranking import FORMATOS, barajados, fotos_de, numero, partes_de, puestos_de, se_mide, tiras_de, tratamiento_de, valor_de  # noqa: E402

CUADRO = 1 / FPS
# La letra más chica de un cuadro, en px: la que aún se lee en un teléfono, también en horizontal (a 480×270 mide 10).
MINIMA = 40
# Lo que tarda cada paso entre dos momentos, en segundos, y su curva.
PASOS = {"cuchilla": (0.36, "power3.inOut"), "hoja": (0.5, "power3.out"), "escaner": (0.46, "power2.inOut"),
         "bloques": (0.4, "steps(8)"), "pagina": (0.5, "expo.inOut")}
# Con qué letra va la frase de una gráfica: la de los títulos, menos donde es demasiado ancha para una frase.
FRASE_EN_TITULO = {"cartel", "lamina", "plano", "revista"}
Caja = tuple[float, float, float, float]
# Cuánto queda la última imagen después de la última palabra, en segundos: que dé tiempo a leerla.
COLA = 2.4
# Hasta cuántos puestos caben con su foto en la pregunta del final.
CON_FOTO = 6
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
        self.t, self.d = tratamiento_de(m), partes_de(m)
        self.ancho, self.alto = FORMATOS[formato]
        self.v = formato == "vertical"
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

    def compas(self, textos: list[str], desde: float = 0.1, paso: float = 0.35, orden: bool = False, suena: bool = True) -> list[float]:
        """Cuándo entra cada cosa de una serie: con su palabra. La primera no espera, que el recuadro no quede vacío; con `orden`,
        ninguna se adelanta a la de antes."""
        todas = [_raices(x) for x in textos]
        propias = [[r for r in rs if not any(r in otras for j, otras in enumerate(todas) if j != k)] or rs for k, rs in enumerate(todas)]
        fuera = [self.dicho(rs, desde + paso * j) if rs else desde + paso * j for j, rs in enumerate(propias)]
        primera = min(range(len(fuera)), key=fuera.__getitem__)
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
        fuente = self.mundo["titulo" if titulo else "texto"]
        _, ancha, em = aspecto.FUENTES[fuente]
        mayus = titulo and self.mundo["mayus"]
        visto = texto.upper() if mayus else texto
        letra, _, entra = cabe(visto, ancho * 0.97, tam, ancha, renglones, minima=min(1.0, minima / tam))
        while not entra and letra > 18 and max(mide(w, letra, ancha) for w in visto.split()) > ancho * 0.97:
            letra -= 2
        i = self.c.uid("t")
        return (f'<div class="pst-letra-{"titulo" if titulo else "texto"}{" pst-mayus" if mayus else ""} {clase}" id="{i}" '
                f'style="font-size:{letra}px;max-width:{round(ancho)}px;{estilo}" data-caja="{round(ancho)} {round(tam)} {em:g} {renglones}">'
                f'{esc(texto)}</div>', i)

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
            else:
                self.a_(f"#{i}", f"y:{y},opacity:0", "y:0,opacity:1", ini, 0.6)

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

    def suelo(self, clase: str = "") -> None:
        """El suelo de su mundo y, delante de él, el filo con el que pasa."""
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
        self.capa(f'<div class="pst-suelo {clase}"></div>', 0)

    def marcador(self, claro: bool = False) -> None:
        """Por dónde va el top, sin letras: una marca por puesto, a la manera de su estructura."""
        n, e = len(self.tabla), self.datos["estructura"]
        vistos = self.vistos
        orden = self.orden_de_salida
        x0, y0, w = (80, 158, 920) if self.v else (100, 40, 1720)
        w = min(w, n * (64 if e in ("eliminacion", "duelos") else 150))
        caja = (x0, y0, w, 44)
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
        self.capa(f'<div class="pst-marcador{" pst-en-foto" if claro else ""}">{self.svg(dentro, caja[2], caja[3])}</div>', 8, "progreso", caja)

    def chapa(self, claro: bool = False) -> None:
        """De qué puesto se habla: su número y su nombre, o su categoría."""
        if not self.suyos:
            return
        n = self.m.get("de") or self.suyos[0]
        p, e = self.tabla[n], self.datos["estructura"]
        sello = "" if e in ("duelos", "categorias") else self.el("pst-chapa-num", str(n), 52, 90, 1, titulo=True)[0]
        nombre = p["categoria"]["nombre"] if e == "categorias" else p["nombre"]
        texto = self.el("pst-chapa-nombre", nombre, 46, 700, 1)[0]
        self.capa(f'<div class="pst-chapa{" pst-en-foto" if claro else ""}">{sello}{texto}</div>', 8, "tarjeta",
                  (80, 218, 900, 78) if self.v else (100, 92, 900, 78))

    def base(self, claro: bool = False, suelo: bool = True) -> None:
        if suelo:
            self.suelo()
        self.marcador(claro)
        self.chapa(claro)

    def panel(self, dentro: str, caja: Caja, z: int = 3, clase: str = "") -> str:
        """El recuadro de una gráfica, con el marco de su mundo. Lo que se sale de él no se ve."""
        return self.capa(f'<div class="pst-panel {clase}"><div class="pst-dentro">{dentro}</div></div>', z, "adorno", caja)

    def sitios(self) -> tuple[Caja, Caja]:
        """Dónde van la frase y la gráfica: cambian de lado de un momento a otro."""
        if self.v:
            return ((80, 322, 920, 270), (80, 610, 920, 640)) if self.lado else ((80, 990, 900, 262), (80, 322, 920, 640))
        return ((100, 210, 560, 690), (720, 196, 1100, 680)) if self.lado else ((1260, 210, 560, 690), (100, 196, 1100, 680))

    def explica(self, texto: str, caja: Caja, antes: str = "", ids: tuple = ()) -> None:
        """La frase de la gráfica en su sitio, con lo que vaya encima de ella (`antes`)."""
        html, i = self.frase(texto, caja[2], (caja[3] if self.v else 560) - (70 if antes else 0), 3 if self.v else 6)
        arriba = self.v and caja[1] > 900
        self.bloque(antes + html, caja, 6, justo="flex-start" if arriba or self.v else "center", clase="pst-explica")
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
        return (f'<img id="{i}"{marca_de(hueco)} src="{esc(src)}" style="object-position:{x * 100:.0f}% {y * 100:.0f}%;'
                f'transform-origin:{x * 100:.0f}% {y * 100:.0f}%;{estilo}">', i)

    def retrato(self, p: dict, src: str | None, hueco: str | None, caja: Caja, z: int, clase: str = "", acento: str = "pst-uno") -> str:
        """La foto de un puesto o, sin ella, su silueta, en el marco de su mundo."""
        x, y, w, h = caja
        if src:
            img, i = self.imagen(src, None, hueco)
            capa = self.capa(f'<div class="pst-retrato {clase}"><div class="pst-dentro">{img}</div></div>', z, "material", caja, hueco)
            self.camara(f"#{i}", 1.03, 1.12, x=8 if self.lado else -8)
            return capa
        f = dibujada(p)
        return self.capa(f'<div class="pst-retrato pst-sin-foto {clase}"><div class="pst-dentro">'
                         f'{self.svg(self.figura(f, w * 0.12, h * 0.12, w * 0.76, h * 0.76, acento), w, h)}</div></div>', z, "adorno", caja)


def dibujada(d: dict) -> Forma:
    """La silueta de una cosa: la de `formas.py` o la que trae."""
    return Forma(d["caja"][0], d["caja"][1], d["trazo"]) if "trazo" in d else forma(d.get("forma", "moneda"))


# ------------------------------------------------------------------------------------------------------------- lo que arma el top

# Dónde va cada cosa en la tarjeta de un puesto, por mundo: el número, su imagen, su nombre con su valor, y el tamaño del número.
TARJETAS = {
    "cartel": {"v": {"num": (30, 210, 640, 960), "img": (400, 330, 680, 640), "nom": (60, 945, 960, 320), "tam": 1050},
               "h": {"num": (60, 90, 760, 860), "img": (780, 0, 1140, 1080), "nom": (520, 560, 1240, 330), "tam": 980}},
    "lamina": {"v": {"num": (420, 225, 240, 240), "img": (190, 480, 700, 470), "nom": (100, 970, 880, 290), "tam": 180},
               "h": {"num": (1010, 130, 240, 240), "img": (140, 130, 800, 740), "nom": (1010, 400, 800, 460), "tam": 180}},
    "plano": {"v": {"num": (80, 230, 520, 620), "img": (380, 400, 600, 550), "nom": (80, 975, 900, 290), "tam": 780},
              "h": {"num": (90, 110, 620, 620), "img": (900, 130, 880, 740), "nom": (100, 660, 860, 240), "tam": 760}},
    "arcade": {"v": {"num": (60, 300, 400, 560), "img": (470, 250, 530, 670), "nom": (80, 970, 920, 290), "tam": 420},
               "h": {"num": (1010, 120, 810, 330), "img": (110, 150, 800, 720), "nom": (1010, 470, 810, 400), "tam": 340}},
    "revista": {"v": {"num": (560, 240, 480, 660), "img": (0, 420, 640, 780), "nom": (400, 890, 620, 370), "tam": 760},
                "h": {"num": (1060, 60, 760, 560), "img": (0, 0, 980, 1080), "nom": (1060, 590, 780, 320), "tam": 720}},
}


def puesto(o: Cuadro, srcs: list, extra: dict) -> None:
    """La tarjeta de un puesto: es el golpe del formato, y cada mundo lo da a su manera."""
    if o.datos["estructura"] == "eliminacion":
        return tablero(o, srcs, extra)
    n = o.m["puesto"]
    p, sitio, mundo = o.tabla[n], TARJETAS[o.nombre_mundo]["v" if o.v else "h"], o.nombre_mundo
    fuerte = n == 1
    o.suelo("pst-suelo-puesto pst-suelo-golpe")
    o.marcador(o.nombre_mundo == "cartel")
    o.retrato(p, srcs[0] if srcs else None, extra["huecos"][0] if srcs else None, sitio["img"], 2, "pst-de-puesto")
    por_cat = o.datos["estructura"] == "categorias"
    x, y, w, h = sitio["num"]
    if por_cat:
        # Aquí no hay un número que valga: manda la categoría, y su trofeo es el nombre.
        num, i = o.el("pst-categoria", p["categoria"]["nombre"], 120 if o.v else 110, 860 if o.v else min(w, 800), 2, titulo=True)
        caja = (100, 225, 880, 250) if o.v else (sitio["nom"][0], max(110, sitio["nom"][1] - 270), 800, 250)
        o.bloque(num, caja, 5, "puesto", alinea="center" if o.v or mundo == "lamina" else "flex-start", justo="center")
    else:
        num, i = o.el("pst-num", str(n), sitio["tam"], w, 1, titulo=True)
        o.bloque(num, sitio["num"], 1 if mundo in ("cartel", "revista") else 5, "puesto", alinea="center", justo="center", clase="pst-caja-num")
    letra = {"cartel": 150, "plano": 150, "lamina": 104, "arcade": 88, "revista": 108}[mundo]
    centro = mundo in ("lamina", "arcade") and o.v
    nom, i2 = o.grande("pst-nombre", p["nombre"], letra, sitio["nom"][2] - 60, sitio["nom"][3] - 130, 2, minima=54)
    html, ids = nom, [i2]
    if valor := valor_de(o.datos, p):
        val, i3 = o.el("pst-valor", valor, 78 if mundo != "arcade" else 60, sitio["nom"][2] - 60, 1)
        html, ids = html + val, [i2, i3]
    elif not se_mide(o.datos):
        val, i3 = o.el("pst-valor pst-seleccion", "Selección", 44, sitio["nom"][2] - 60, 1)
        html, ids = html + val, [i2, i3]
    o.bloque(html, sitio["nom"], 6, "tarjeta", alinea="center" if centro else "flex-start", justo="center" if mundo != "plano" else "flex-start",
             clase="pst-placa")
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
    # Lo que viene, en tiras y sin orden. El 1 no se enseña: su sitio queda en blanco.
    x, y, w, h = (80, 790, 920, 470) if o.v else (1020, 130, 800, 760)
    tiras, quedan = extra["tiras"], list(zip(srcs, extra["huecos"]))
    repasa: list[str] = []
    # Cuatro van de dos en dos; en horizontal, tres van una debajo de otra; con más, tiras.
    columnas = 2 if len(tiras) == 4 else 1 if len(tiras) == 3 and not o.v else len(tiras)
    paso, fila = w / columnas, h / math.ceil(len(tiras) / columnas)
    for j, n in enumerate(tiras):
        p, caja = o.tabla[n], (x + paso * (j % columnas), y + fila * (j // columnas), paso - 14, fila - 14)
        if n == 1 and o.datos["estructura"] != "categorias":
            capa = o.capa('<div class="pst-tapado"></div>', 3, "adorno", caja)
            signo, _ = o.el("pst-signo-chico", "?", 200, paso - 30, 1, titulo=True)
            dentro = o.bloque(signo, caja, 4, "texto", alinea="center", justo="center")
            sel = (f"#{capa} .pst-tapado", f"#{dentro} .pst-columna")
        else:
            src, hueco = quedan.pop(0) if p.get("foto") else (None, None)
            capa = o.retrato(p, src, hueco, caja, 3, "pst-tira", "pst-dos")
            sel = (f"#{capa} .pst-retrato",)
        for s in sel:
            # Ya están en el primer cuadro: asientan, no esperan.
            o.a_(s, f"y:{70 if j % 2 else -70}", "y:0", 0.05 * j, 0.6, "steps(6)" if o.nombre_mundo == "arcade" else "expo.out")
            repasa.append(s)
    letra = {"cartel": 230, "plano": 230, "lamina": 150, "arcade": 132, "revista": 160}[o.nombre_mundo]
    ancho = 920 if o.v else 840
    html, i = o.grande("pst-promesa", o.m["titulo"], letra, ancho, 515 if o.v else 780, 4 if o.v else 5, minima=70)
    capa = o.bloque(html, (80, 230, ancho, 515) if o.v else (100, 120, ancho, 780), 5, "tarjeta", justo="center", clase="pst-apertura")
    o.a_(f"#{i}", "scale:0.94", "scale:1", 0, 0.5, "steps(4)" if o.nombre_mundo == "arcade" else "power3.out")
    o.camara(f"#{capa} .pst-columna", 1.0, 1.035)
    # Si la promesa se alarga, los repasa de uno en uno.
    if o.dura > 3.5:
        cada = min(1.0, (o.dura - 2.2) / len(repasa))
        for j, s in enumerate(repasa):
            _late(o, s, 1.6 + cada * j)


def cierre(o: Cuadro, srcs: list, extra: dict) -> None:
    """La pregunta del final, sobre los que salieron."""
    o.suelo("pst-suelo-puesto")
    letra = {"cartel": 190, "plano": 200, "lamina": 128, "arcade": 92, "revista": 138}[o.nombre_mundo]
    ancho = 920 if o.v else 1640
    html, i = o.grande("pst-promesa", o.m["cierre"], letra, ancho, 550 if o.v else 430, 4 if o.v else 3, minima=64)
    o.bloque(html, (80, 230, ancho, 540) if o.v else (120, 90, ancho, 440), 5, "tarjeta", justo="center", clase="pst-apertura")
    o.salen([i])
    caja = (80, 800, 920, 470) if o.v else (120, 560, 1680, 330)
    todos = list(range(1, len(o.tabla) + 1))
    if len(todos) > CON_FOTO:
        return _celdas(o, todos, caja, set(), None, 0.25)
    # Todos otra vez, cada uno con su imagen y su nombre: de lo que se pregunta, a la vista.
    x, y, w, h = caja
    columnas = (1 if len(todos) == 3 else 2) if o.v else len(todos)
    hueco, filas = 22, math.ceil(len(todos) / columnas)
    cw, ch = (w - hueco * (columnas - 1)) / columnas, (h - hueco * (filas - 1)) / filas
    sobra = cw - min(ch, cw * 0.36) - 22 if o.v else cw - 32
    if max(len(q) for n in todos for q in o.tabla[n]["nombre"].split()) * aspecto.FUENTES[o.mundo["texto"]][2] * 42 > sobra:
        return _celdas(o, todos, caja, set(), None, 0.25)  # una palabra tan larga no cabe junto a su imagen
    quedan = list(zip(srcs, extra["huecos"]))
    for j, n in enumerate(todos):
        p, cx, cy = o.tabla[n], x + (cw + hueco) * (j % columnas), y + (ch + hueco) * (j // columnas)
        src, hueco_ = quedan.pop(0) if p.get("foto") else (None, None)
        lado = min(ch, cw * 0.36)
        # Cada uno en su ficha: el suelo del título tiene dos colores.
        ficha = o.capa('<div class="pst-celda"></div>', 2, "adorno", (cx, cy, cw, ch))
        o.a_(f"#{ficha} .pst-celda", "y:60,opacity:0", "y:0,opacity:1", o.entra + 0.2 + 0.08 * j, 0.4, "steps(5)" if o.nombre_mundo == "arcade" else "power3.out")
        img, nom = ((cx, cy, lado, ch), (cx + lado + 18, cy, cw - lado - 22, ch)) if o.v else ((cx, cy, cw, ch - 126), (cx + 16, cy + ch - 116, cw - 32, 112))
        capa = o.retrato(p, src, hueco_, img, 3, "pst-tira", "pst-dos")
        html, i2 = o.el("pst-celda-nombre", p["nombre"], 46, nom[2], 2, minima=40)
        o.bloque(html, nom, 5, "tarjeta", justo="center")
        t = 0.2 + 0.08 * j
        o.a_(f"#{capa} .pst-retrato", "y:60,opacity:0", "y:0,opacity:1", o.entra + t, 0.4, "steps(5)" if o.nombre_mundo == "arcade" else "power3.out")
        o.salen([i2], t + 0.08, y=20)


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
    o.suelo()
    o.marcador()
    ancho = 860 if o.v else 820
    arriba, i1 = o.el("pst-antetitulo", "Se ordena por" if mide_ and c.get("mide") else "Cada uno en lo suyo" if mide_ else "Es una selección", 50, ancho, 1)
    grande = c.get("mide") if mide_ and c.get("mide") else c["texto"]
    letra = {"cartel": 170, "plano": 180, "lamina": 116, "arcade": 80, "revista": 124}[o.nombre_mundo]
    medio, i2 = o.el("pst-criterio", grande[0].upper() + grande[1:], letra if len(grande) < 34 else round(letra * 0.66), ancho, 3 if len(grande) < 34 else 5,
                     titulo=True, minima=54)
    ids, html = [i1, i2], arriba + medio
    if mide_ and c.get("mide") and c.get("texto"):
        t, i = o.el("pst-que", c["texto"], 52, ancho, 3)
        html, ids = html + t, [*ids, i]
    if fuente := extra["fuente"](c.get("hecho")):
        t, i = o.el("pst-fuente", f"Fuente: {fuente}", 42, ancho, 2)
        html, ids = html + t, [*ids, i]
    o.bloque(html, (110, 280, ancho, 610) if o.v else (120, 150, ancho, 740), 5, justo="center", clase="pst-regla")
    o.salen(ids[:2], 0.02, 0.14)
    for i, t in zip(ids[2:], o.compas([x for x in (c.get("texto") if len(ids) == 4 or not fuente else "", fuente) if x], 0.3, 0.14)):
        o.salen([i], t)
    # La regla: una marca por puesto, más larga cuanto más mide. En una selección, todas iguales.
    w, h = (900, 330) if o.v else (800, 700)
    valores = [p.get("valor") for p in sorted(o.datos["puestos"], key=lambda p: -p["puesto"])]
    parejas = not mide_ or not c.get("mide")
    linea, n = "", len(valores)
    paso = max(0.08, min(3.0, o.dura * 0.45) / n)
    for j, v in enumerate(valores):
        i = o.c.uid("r")
        alto = h / n * 0.5
        y = h / n * j + alto / 2
        linea += (f'<rect id="{i}" class="pst-dos" x="0" y="{y:.0f}" width="{w * 0.7:.0f}" height="{alto:.0f}"/>' if parejas else
                  _vara(o, valores, v, w, alto, y, "pst-uno" if j == n - 1 else "pst-dos", i)[1])
        o.crece(i, 0, y, 0.3 + paso * j, 0.6, "scaleX")
    o.capa(f'<div class="pst-medidas">{o.svg(linea, w, h)}</div>', 3, "adorno", (90, 920, w, h) if o.v else (1010, 180, w, h))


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
        return _celdas(o, orden, (80, 250, 920, 1010) if o.v else (110, 130, 1700, 770), set(fuera), None, 0.0)
    p = o.tabla[cae]
    ancho = 500 if o.v else 620
    o.retrato(p, srcs[0] if srcs else None, extra["huecos"][0] if srcs else None, (620, 240, 380, 400) if o.v else (100, 140, 620, 370), 3)
    sello, i1 = o.el("pst-fuera", "Queda" if cae == 1 else "Fuera", 64, 400, 1, titulo=True)
    nom, i2 = o.grande("pst-nombre", p["nombre"], {"cartel": 120, "plano": 130, "lamina": 88, "arcade": 60, "revista": 92}[o.nombre_mundo], ancho - 60,
                       230 if o.v else 160, 2, minima=46)
    html, ids = sello + nom, [i1, i2]
    if valor := valor_de(o.datos, p):
        v, i3 = o.el("pst-valor", valor, 66, ancho, 1)
        html, ids = html + v, [*ids, i3]
    o.bloque(html, (90, 235, ancho, 430) if o.v else (100, 535, ancho, 365), 6, "puesto", justo="center", clase="pst-placa-caida")
    o.salen(ids, 0.1, 0.1)
    _celdas(o, orden, (80, 690, 920, 570) if o.v else (800, 150, 1020, 730), set(o.vistos), cae, 0.0)


def pista(o: Cuadro, srcs: list, extra: dict) -> None:
    """El primero, tapado: un bulto cerrado que se abre un poco más con cada pista."""
    va, total = extra["pista"], extra["pistas"]
    o.suelo("pst-suelo-puesto")
    o.marcador(o.nombre_mundo == "cartel")
    caja = (190, 250, 700, 640) if o.v else (120, 130, 760, 760)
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
    signo, i0 = o.el("pst-signo", "?", 360, 400, 1, titulo=True)
    o.bloque(signo, (caja[0] + w / 2 - 200, caja[1] + h * 0.25, 400, h * 0.62), 4, "texto", alinea="center", justo="center")
    o.a_(f"#{i0}", "scale:0.7,opacity:0", "scale:1,opacity:1", o.entra + 0.05, 0.4, "back.out(2)")
    o.suena(0.1, "subboom_1", 0.10)
    sello, i1 = o.el("pst-antetitulo", f"Pista {va} de {total}", 52, 860 if o.v else 800, 1)
    texto, i2 = o.frase(o.m["pista"], 880 if o.v else 820, 290 if o.v else 560, 3 if o.v else 5, "pst-que pst-pista")
    o.bloque(sello + texto, (90, 930, 900, 370) if o.v else (980, 170, 840, 700), 6, justo="flex-start" if o.v else "center")
    o.salen([i1, i2], 0.15, 0.15)


def duelo(o: Cuadro, srcs: list, extra: dict) -> None:
    """Dos frente a frente. Cuál gana no se sabe todavía: aquí no hay números."""
    o.suelo()
    o.marcador()
    quedan = list(zip(srcs, extra["huecos"]))
    entran = o.compas([o.tabla[x]["nombre"] for x in o.m["duelo"]], 0.2, 0.3, suena=False)
    for n, p in enumerate(o.tabla[x] for x in o.m["duelo"]):
        src, hueco = quedan.pop(0) if p.get("foto") else (None, None)
        if o.v:
            img, nom = (80, 230 + n * 540, 920, 380), (80, 620 + n * 540, 920, 130)
        else:
            img, nom = (100 + n * 880, 130, 840, 560), (100 + n * 880, 710, 840, 180)
        capa = o.retrato(p, src, hueco, img, 2, "pst-de-duelo", "pst-dos" if n else "pst-uno")
        o.a_(f"#{capa} .pst-retrato", f"x:{(-1 if n == 0 else 1) * o.ancho * 0.6:.0f}", "x:0", o.entra * 0.5, 0.5, "steps(6)" if o.nombre_mundo == "arcade" else "expo.out")
        html, i = o.el(f"pst-nombre pst-lado-{n}", p["nombre"], 96 if o.nombre_mundo in ("cartel", "plano") else 62 if o.nombre_mundo == "arcade" else 78, nom[2] - 40,
                       1 if o.v else 2, titulo=True, minima=48)
        o.bloque(html, nom, 6, "puesto", alinea="center", justo="center")
        o.salen([i], entran[n])
    contra, i = o.el("pst-contra", "contra", 58, 300, 1, titulo=True)
    # Encima de la junta de los dos.
    o.bloque(contra, (370, 700 + 18, 340, 110) if o.v else (790, 370, 340, 110), 7, "texto", alinea="center", justo="center")
    o.a_(f"#{i}", "scale:2.2,opacity:0", "scale:1,opacity:1", o.entra + min(entran) + 0.35, 0.26, "power4.in")
    o.suena(min(entran) + 0.55, "golpe", 0.45)


def gana(o: Cuadro, srcs: list, extra: dict) -> None:
    """El resultado: los dos valores crecen a la misma escala, y uno pasa al otro."""
    o.suelo()
    o.marcador()
    par = [o.tabla[x] for x in o.suyos]
    es_menor = o.datos["criterio"].get("orden") == "menor"
    x, w = (80, 920) if o.v else (120, 1680)
    # Cada barra corre cuando se dice su valor, y al final, quién gana.
    corren = o.compas([valor_de(o.datos, p) for p in par], 0.1, min(1.2, o.dura * 0.25), suena=False)
    sello_en = max(o.dicho(["gana", "wins"], max(corren) + 1.2), min(max(corren) + 0.7, o.dura - o.entra - 0.7))
    for n, p in enumerate(par):
        y = (300 if o.v else 142) + n * (490 if o.v else 384)
        ganador = p["puesto"] == o.m["gana"]
        nom, i1 = o.el("pst-nombre", p["nombre"], 104 if o.nombre_mundo in ("cartel", "plano") else 60 if o.nombre_mundo == "arcade" else 80, w * (1 if o.v else 0.6), 1,
                       titulo=True, minima=48)
        val, i2 = o.el("pst-valor", valor_de(o.datos, p), 80, w * (1 if o.v else 0.36), 1)
        o.bloque(nom + val, (x, y, w, 230 if o.v else 150), 6, "puesto", justo="flex-end", clase="pst-resultado" + (" pst-gano" if ganador else ""))
        i = o.c.uid("barra")
        alto = 130 if o.v else 150
        largo, vara = _vara(o, [q["valor"] for q in par], p["valor"], w, alto, 0, "pst-uno" if ganador else "pst-dos", i)
        o.capa(f'<div class="pst-medidas">{o.svg(f"""<rect class="pst-riel" x="0" y="0" width="{w}" height="{alto}"/>{vara}""", w, alto)}</div>',
               4, "adorno", (x, y + (245 if o.v else 165), w, alto))
        # Al mismo paso los dos: el que mide menos se para antes.
        dura = max(0.25, 0.8 * largo / w)
        o.crece(i, 0, 0, corren[n], dura, "scaleX")
        o.suena(corren[n], "swish_1", 0.14)
        o.salen([i1], 0.02)
        o.salen([i2], corren[n] + 0.1, y=0)
    html, i = o.el("pst-sello-gana", "Gana" + (" el menor" if es_menor and not o.datos["criterio"].get("fecha") else ""), 64, 420, 1, titulo=True)
    n = o.suyos.index(o.m["gana"])
    # En la esquina de su mitad, donde no hay nombre ni barra.
    o.bloque(html, (560, 262 + n * 490, 440, 110) if o.v else (1400, 142 + n * 384, 400, 110), 7, "texto", alinea="flex-end", justo="center")
    o.a_(f"#{i}", "scale:2.4,rotation:-10,opacity:0", "scale:1,rotation:-4,opacity:1", o.entra + sello_en, 0.24, "power4.in")
    o.suena(sello_en - 0.8, "riser_1", 0.16)
    o.suena(sello_en + 0.2, "golpe", 0.6)


# --------------------------------------------------------------------------------------------------- lo que cuenta cada puesto


def _rotulos(o: Cuadro, cosas: list[tuple[str, str, Caja, str, float]], pieza: str = "tarjeta", tam: int = 46, justo: str = "flex-start") -> None:
    """Los nombres y las medidas de un dibujo, cada par una capa en su sitio del cuadro: (nombre, medida, caja, alineado, segundo)."""
    for nombre, medida, caja, alinea, t in cosas:
        html, i1 = o.el("pst-rotulo", nombre, tam, caja[2], 2 if caja[3] > 130 else 1)
        ids = [i1]
        if medida:
            m, i2 = o.el("pst-medida", medida, tam + 6, caja[2], 1)
            html, ids = html + m, [i1, i2]
        o.bloque(html, caja, 6, pieza, alinea=alinea, justo=justo)
        o.salen(ids, t, 0.08, 20)


def escala(o: Cuadro, srcs: list, extra: dict) -> None:
    """Lo que mide, al lado de algo que cualquiera ha visto, dibujados a la misma escala. La cámara sale de lo conocido y se aleja
    hasta que cabe lo otro."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    X, Y, w, h = caja
    unidad = d.get("unidad") or ""
    cosas = sorted(d["cosas"], key=lambda c: c["mide"])
    conocida = next(c for c in cosas if c.get("conocida"))
    con_unidad = lambda c: f"{numero(c['mide'])} {unidad}".strip()
    clase = lambda c: "pst-dos" if c is conocida else "pst-uno"
    eje = d.get("eje", "alto")
    aleja = min(1.4, o.dura * 0.4)
    entran = dict(zip((id(c) for c in cosas), o.compas([f"{c['nombre']} {numero(c['mide'])}" for c in cosas], 0.15, 0.4, suena=eje != "alto")))
    if eje == "area":
        # Círculos con el área de su valor, apoyados en el mismo punto: el chico dentro del grande.
        R = min(h - 90, w * 0.6) / 2
        cx, piso = 50 + R, h - 45
        dibujo, rot, antes = "", [], None
        for n, c in enumerate(reversed(cosas)):
            r = R * math.sqrt(c["mide"] / cosas[-1]["mide"])
            i = o.c.uid("a")
            dibujo += f'<circle class="pst-disco {clase(c)}" id="{i}" cx="{cx:.0f}" cy="{piso - r:.1f}" r="{r:.1f}"/>'
            o.crece(i, cx, piso, entran[id(c)], 0.6)
            y = max(piso - 2 * r + 30, (antes or -999) + 170)
            y = min(y, h - 60 - 150 * (len(cosas) - 1 - n))
            antes = y
            alto_punto = min(max(y, piso - 2 * r + 4), piso - 6)
            borde = cx + math.sqrt(max(0.0, r * r - (piso - r - alto_punto) ** 2))
            dibujo += f'<path class="pst-guia" d="M{borde:.0f} {alto_punto:.0f}L{2 * R + 66:.0f} {y:.0f}H{2 * R + 86:.0f}"/>'
            rot.append((c["nombre"], con_unidad(c), (X + 2 * R + 100, Y + y - 32, w - 2 * R - 120, 130), "flex-start", entran[id(c)] + 0.15))
        o.panel(o.svg(dibujo, w, h), caja)
        _rotulos(o, rot, tam=44)
    elif eje == "largo":
        # Una debajo de otra, con el mismo principio.
        renglon = 104
        k = (w - 90) / cosas[-1]["mide"]
        altos = [dibujada(c).alto / dibujada(c).ancho * c["mide"] for c in cosas]
        k = min(k, (h - 60 - (renglon + 40) * len(cosas)) / sum(altos))
        junta = (h - 30 - sum(a * k + renglon for a in altos)) / len(cosas)
        arriba = 15.0
        dibujo, rot = "", []
        for n, c in enumerate(cosas):
            f, largo = dibujada(c), c["mide"] * k
            y = arriba + junta * 0.5
            i = o.c.uid("a")
            suyo = largo * f.alto / f.ancho
            piso = y + renglon + suyo
            arriba += suyo + renglon + junta
            dibujo += f'<g id="{i}">{o.figura(f, 45, piso - suyo, largo, suyo, clase(c))}<path class="pst-cota" d="M45 {piso + 6:.0f}H{45 + largo:.0f}"/></g>'
            o.a_(f"#{i}", f'scaleX:0,svgOrigin:"45 {piso:.0f}"', "scaleX:1", o.entra + entran[id(c)], 0.7, "steps(7)" if o.nombre_mundo == "arcade" else "power3.out")
            rot.append((c["nombre"], con_unidad(c), (X + 45, Y + y, w - 90, 110), "flex-start", entran[id(c)] + 0.05))
        o.panel(o.svg(dibujo, w, h), caja)
        for nombre, medida, c_, _, t in rot:
            a, i1 = o.el("pst-rotulo", nombre, 46, c_[2] * 0.56, 1)
            b, i2 = o.el("pst-medida", medida, 52, c_[2] * 0.4, 1)
            o.bloque(f'<div class="pst-fila">{a}{b}</div>', (c_[0], c_[1], c_[2], 80), 6, "tarjeta")
            o.salen([i1, i2], t, 0.08, 20)
    else:
        piso = h - 200
        techo = 46
        # La cámara se aleja cuando se nombra lo otro: hasta entonces, solo está lo conocido.
        otras = [t for c in cosas if c is not conocida for t in (o.dicho(f"{c['nombre']} {numero(c['mide'])}", 0.35),)]
        sale_ = max(0.35, min(min(otras), 2.6, o.dura - o.entra - aleja - 0.9))
        anchos = [dibujada(c).ancho / dibujada(c).alto * c["mide"] for c in cosas]
        minimo = 230 if len(cosas) == 3 else 300
        k = (piso - techo) / cosas[-1]["mide"]
        while sum(max(a * k, minimo) for a in anchos) + 30 * len(cosas) > w - 40:
            k *= 0.97
        columnas = [max(a * k, minimo) for a in anchos]
        x = (w - sum(columnas) - 30 * (len(cosas) - 1)) / 2
        dibujo, rot, cota = "", [], ""
        for n, (c, a, cw) in enumerate(zip(cosas, anchos, columnas)):
            hh, ww = c["mide"] * k, a * k
            dibujo += o.figura(dibujada(c), x + (cw - ww) / 2, piso - hh, ww, hh, clase(c))
            if c is conocida:
                foco, suyo = x + cw / 2, hh
            if n == len(cosas) - 1:
                cx = min(w - 14, x + (cw + ww) / 2 + 26)
                cota = f"M{cx:.0f} {piso:.0f}V{piso - hh:.0f}M{cx - 12:.0f} {piso:.0f}H{cx + 12:.0f}M{cx - 12:.0f} {piso - hh:.0f}H{cx + 12:.0f}"
            t = 0.1 if c is conocida else sale_ + aleja * 0.6 + 0.1 * n
            rot.append((c["nombre"], con_unidad(c), (X + x - 8, Y + piso + 16, cw + 16, 180), "center", t))
            x += cw + 30
        g, ic = o.c.uid("cam"), o.c.uid("cota")
        dibujo = (f'<g id="{g}">{dibujo}<path class="pst-piso" d="M{-w} {piso:.0f}H{2 * w}"/></g>'
                  f'<path class="pst-cota" id="{ic}" pathLength="1" d="{cota}"/>')
        senal, luego = o.c.uid("onda"), sale_ + aleja + 0.8
        dibujo += f'<circle class="pst-onda" id="{senal}" cx="{foco:.0f}" cy="{piso - suyo / 2:.0f}" r="60" style="opacity:0"/>'
        while luego + 1.2 < o.dura - o.entra:
            o.c.at(f'tl.fromTo("#{senal}",{{scale:0.3,opacity:0.9,svgOrigin:"{foco:.0f} {piso - suyo / 2:.0f}"}},'
                   f'{{scale:1.5,opacity:0,duration:1.1,ease:"power2.out",immediateRender:false}},{o.t0 + o.entra + luego:.4f});')
            luego += 1.9
        o.panel(o.svg(dibujo, w, h), caja)
        cerca = max(1.0, min(14.0, (piso - techo) * 0.62 / max(suyo, 1)))
        o.a_(f"#{g}", f'scale:{cerca:.3f},svgOrigin:"{foco:.0f} {piso:.0f}"', "scale:1", o.entra + sale_, aleja, "steps(12)" if o.nombre_mundo == "arcade" else "power3.inOut")
        o.traza(ic, sale_ + aleja, 0.5)
        o.suena(sale_, "riser_1", 0.10)
        _rotulos(o, rot, tam=44)
    o.explica(d["que"], texto)


def cifra(o: Cuadro, srcs: list, extra: dict) -> None:
    """Un número y lo que quiere decir, dibujado con cosas que se pueden contar o con escalones."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    X, Y, w, h = caja
    f = forma(d["forma"]) if d.get("forma") else None
    dibujo = ""
    una = lambda x, y, clase, i: (o.figura(f, x, y, lado * prop * 0.86, lado * 0.86, clase, i) if f else
                                  f'<rect class="{clase}" id="{i}" x="{x:.1f}" y="{y:.1f}" width="{lado * 0.86:.1f}" height="{lado * 0.86:.1f}"/>')
    llena = min(1.6, o.dura * 0.45)
    empieza = min(o.dicho(d["valor"], 0.15), max(0.15, o.dura - o.entra - llena - 0.9))
    if "serie" not in d:
        n = d["partes"][1] if "partes" in d else math.ceil(d.get("cuantas") or d["veces"])
        # Cada una en su celda, de la proporción de lo que se dibuja: un autobús va acostado y una persona, de pie.
        prop = max(0.5, min(2.6, f.ancho / f.alto)) if f else 1
        # Lo que se cuenta va al lado de uno solo; si es ancho, debajo.
        apila = "veces" in d and prop > 1.3
        y0, hh = (h * 0.27, h * 0.73) if apila else (0, h)
        x0, ww = (60 + w * 0.26, w * 0.74 - 120) if "veces" in d and not apila else (60, w - 120)
        cabe_en = lambda c: min(ww / c / prop, (hh - (60 if apila else 120)) / math.ceil(n / c), 330)
        columnas = max(range(1, n + 1), key=cabe_en)
        lado = cabe_en(columnas)
        filas = math.ceil(n / columnas)
        if "veces" in d:
            lado = min(lado, h * 0.2 if apila else w * 0.22 / prop)
        ox, oy = x0 + (ww - lado * prop * columnas) / 2, y0 + (hh - lado * filas) / 2
        if "veces" in d:
            # La medida con que se cuenta: uno solo, al lado, del mismo tamaño que cada uno de los otros.
            i = o.c.uid("u")
            cx, cy = (w / 2, h * 0.135) if apila else (30 + w * 0.12, h / 2)
            raya = f"M60 {h * 0.27:.0f}H{w - 60:.0f}" if apila else f"M{w * 0.26 + 20:.0f} 60V{h - 60:.0f}"
            dibujo += una(cx - lado * prop * 0.43, cy - lado * 0.43, "pst-dos", i) + f'<path class="pst-cota" d="{raya}"/>'
            o.crece(i, cx, cy, 0.05, 0.4)
        sobra = d["veces"] - math.floor(d["veces"]) if "veces" in d else 0
        for j in range(n):
            i = o.c.uid("u")
            x, y = ox + lado * prop * (j % columnas) + lado * prop * 0.07, oy + lado * (j // columnas) + lado * 0.07
            suyo = "pst-uno" if "partes" not in d or j < d["partes"][0] else "pst-apagado"
            if "partes" in d and suyo == "pst-uno":
                # Todas están desde el principio, apagadas; se encienden cuando se dice cuántas.
                g = o.c.uid("u")
                dibujo += una(x, y, "pst-apagado", g)
                o.crece(g, x + lado * prop * 0.43, y + lado * 0.43, 0.02 + 0.3 * j / n, 0.25)
            pieza_ = una(x, y, suyo, i)
            if sobra and j == n - 1:
                r = o.c.uid("rec")
                pieza_ = f'<clipPath id="{r}"><rect x="{x:.1f}" y="{y:.1f}" width="{lado * prop * 0.86 * sobra:.1f}" height="{lado:.1f}"/></clipPath><g clip-path="url(#{r})">{pieza_}</g>'
            dibujo += pieza_
            o.crece(i, x + lado * prop * 0.43, y + lado * 0.43, (0.02 + 0.3 * j / n if suyo == "pst-apagado" else (min(empieza, 0.8) if "cuantas" in d else empieza) + llena * j / n), 0.25)
    else:
        serie = [(str(e), float(v)) for e, v in d["serie"]]
        tope, paso = max(v for _, v in serie), (w - 80) / len(serie)
        piso, techo = h - 84, 96
        rot = []
        entran = o.compas([numero(v) for _, v in serie], 0.15, llena / len(serie), orden=True)
        for j, (e, v) in enumerate(serie):
            alto, x, i = max(8.0, (piso - techo) * v / tope), 40 + paso * j, o.c.uid("u")
            ultimo = j == len(serie) - 1
            dibujo += f'<rect class="{"pst-uno" if ultimo else "pst-dos"} pst-escalon" id="{i}" x="{x:.0f}" y="{piso - alto:.0f}" width="{paso + 1:.0f}" height="{alto:.0f}"/>'
            t = entran[j]
            o.crece(i, x, piso, t, 0.45, "scaleY")
            for texto_, clase_, y, t_ in ((numero(v), "pst-medida", piso - alto - 68, t + 0.2), (e, "pst-rotulo", piso + 12, 0.1)):
                html, i2 = o.el(clase_, texto_, 46, paso - 8, 1)
                rot.append((html, i2, (X + x + 4, Y + y, paso - 8, 62), t_))
        for html, i2, c_, t_ in rot:
            o.bloque(html, c_, 6, "texto", alinea="center", justo="center")
            o.salen([i2], t_, y=12)
        dibujo += f'<path class="pst-piso" d="M20 {piso}H{w - 20:.0f}"/>'
    o.panel(o.svg(dibujo, w, h), caja)
    letra = {"cartel": 210, "plano": 220, "lamina": 150, "arcade": 116, "revista": 160}[o.nombre_mundo]
    valor, iv = o.el("pst-cifra", d["valor"], min(letra, 112) if o.v else letra, texto[2], 1 if o.v else 2, titulo=True, minima=70)
    html, i = o.el("pst-que", d["que"], 52, texto[2], 2 if o.v else 5)
    o.bloque(valor + html, texto, 6, justo="flex-start" if o.v else "center", clase="pst-explica")
    o.salen([iv, i], 0.02, 0.18)


def mapa(o: Cuadro, srcs: list, extra: dict) -> None:
    """El globo gira hasta el lugar y se acerca."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    _, _, w, h = caja
    R = min(w, h) * 0.46
    g = Globo(d["lon"], d["lat"], R)
    giro = g.giro(14)
    px, py, _ = g.punto(g.lon, g.lat)
    ox, oy = w / 2 - R, h / 2 - R
    ids = [o.c.uid("g") for _ in giro]
    cam, quieto, pin, onda = (o.c.uid(x) for x in ("cam", "llega", "pin", "onda"))
    cuadros = "".join(f'<path class="pst-tierra pst-giro" id="{i}" d="{t}"/>' for i, t in zip(ids, giro))
    dibujo = (f'<g transform="translate({_px(ox)} {_px(oy)})"><g id="{cam}"><circle class="pst-mar" cx="{R:.0f}" cy="{R:.0f}" r="{R:.0f}"/>'
              f'<path class="pst-meridianos" d="{g.red}"/>{cuadros}'
              f'<g id="{quieto}"><path class="pst-tierra" d="{g.tierra}"/><path class="pst-pais" d="{g.pais}"/></g>'
              f'<circle class="pst-borde" cx="{R:.0f}" cy="{R:.0f}" r="{R:.0f}"/></g>'
              f'<circle class="pst-onda" id="{onda}" cx="{px:.0f}" cy="{py:.0f}" r="60"/>'
              f'<path class="pst-pin" id="{pin}" d="M{px:.1f} {py:.1f}l-26 -48a30 30 0 1 1 52 0Z"/></g>')
    o.panel(o.svg(dibujo, w, h), caja, clase="pst-cielo")
    for n, i in enumerate(ids):
        t = o.t0 + o.entra * 0.4 + n * 2 * CUADRO
        o.c.at(f'tl.set("#{i}",{{autoAlpha:1}},{t:.4f});')
        o.c.at(f'tl.set("#{i}",{{autoAlpha:0}},{t + 2 * CUADRO:.4f});')
    llega = o.entra * 0.4 + len(ids) * 2 * CUADRO
    o.c.at(f'tl.fromTo("#{quieto}",{{autoAlpha:0}},{{autoAlpha:1,duration:0.01}},{o.t0 + llega:.4f});')
    origen = f'svgOrigin:"{px:.0f} {py:.0f}"'
    o.a_(f"#{cam}", f"scale:1,{origen}", "scale:2.3", llega - 0.1, 0.9, "steps(9)" if o.nombre_mundo == "arcade" else "power3.inOut")
    o.a_(f"#{pin}", "y:-420,opacity:0", "y:0,opacity:1", llega + 0.3, 0.4, "bounce.out")
    o.suena(llega + 0.45 - o.entra, "click_1", 0.24)
    o.a_(f"#{onda}", f"scale:0.2,opacity:0.9,{origen}", "scale:2.6,opacity:0", llega + 0.65, 1.1, "power2.out")
    letra = {"cartel": 150, "plano": 160, "lamina": 108, "arcade": 76, "revista": 116}[o.nombre_mundo]
    nombre, i1 = o.el("pst-lugar", d["nombre"], min(letra, 110) if o.v else letra, texto[2], 1 if o.v else 3, titulo=True, minima=56)
    html, ids = nombre, [i1]
    pais = d.get("pais", g.nombre)
    if pais and not contiene(d["nombre"], pais):
        t, i = o.el("pst-valor", pais, 58, texto[2] - 60, 1)
        if o.v:  # sobre el mapa, en su esquina: abajo no cabe con la frase
            o.bloque(t, (caja[0] + 20, caja[1] + h - 100, texto[2], 84), 6, "texto")
            o.salen([i], llega + 0.8)
        else:
            html, ids = html + t, [*ids, i]
    if d.get("que"):
        t, i = o.el("pst-que", d["que"], 48, texto[2], 2 if o.v else 5)
        html, ids = html + t, [*ids, i]
    o.bloque(html, texto, 6, justo="flex-start" if o.v else "center", clase="pst-explica")
    o.salen(ids, max(0.0, llega * 0.5), 0.14)


def antes_ahora(o: Cuadro, srcs: list, extra: dict) -> None:
    """La misma vista en dos fechas, con una cortina que se corre: primero todo es antes, y el ahora le gana la mitad."""
    d = o.d
    o.base()
    if o.v:
        caja, sitio = (0, 322, 1080, 710), (80, 1050, 900, 210)
    else:
        caja, sitio = (100, 196, 1240 if d.get("que") else 1720, 680), (1390, 210, 430, 690)
    X, Y, w, h = caja
    dura = min(1.3, o.dura * 0.35)
    corre = o.entra + max(0.2, min(o.dicho(d["ahora"]["rotulo"], min(1.2, o.dura * 0.25)), o.dura - o.entra - dura - 0.9))
    o.suena(corre - o.entra, "swish_1", 0.18)
    ini, fin = 'clipPath:"inset(0% 0% 0% 100%)"', 'clipPath:"inset(0% 0% 0% 50%)"'
    for n, (lado, src) in enumerate(zip(("antes", "ahora"), srcs)):
        img, i = o.imagen(src, None, extra["huecos"][n])
        ic = o.c.uid("lado")
        o.capa(f'<div class="pst-cortina pst-{lado}" id="{ic}">{img}</div>', 3 + n, "material", caja, extra["huecos"][n])
        o.camara(f"#{i}", 1.02, 1.08)
        if n:
            o.a_(f"#{ic}", ini, fin, corre, dura, "steps(9)" if o.nombre_mundo == "arcade" else "power2.inOut")
        html, it = o.el(f"pst-fecha pst-fecha-{lado}", d[lado]["rotulo"], 56, w / 2 - 80, 1, titulo=True, minima=44)
        o.bloque(html, (X + (w / 2 + 40 if n else 40), Y + 34, w / 2 - 80, 96), 7, "texto", alinea="flex-end" if n else "flex-start", justo="center")
        o.salen([it], corre - o.entra + dura * 0.7 if n else 0.15, y=0)
    i = o.c.uid("tirador")
    o.capa(f'<div class="pst-tirador" id="{i}"><i></i></div>', 6, "adorno", (X + w - 6, Y, 12, h))
    o.a_(f"#{i}", "x:0", f"x:{-w / 2:.0f}", corre, dura, "steps(9)" if o.nombre_mundo == "arcade" else "power2.inOut")
    o.a_(f"#{i}", "opacity:0", "opacity:1", corre - 0.1, 0.1, "none")
    if d.get("que"):
        html, i = o.frase(d["que"], sitio[2], sitio[3], 3 if o.v else 7)
        o.bloque(html, sitio, 6, justo="flex-start" if o.v else "center", clase="pst-explica")
        o.salen([i], 0.1)


def dibujo(o: Cuadro, srcs: list, extra: dict) -> None:
    """Cómo funciona o cómo es por dentro: pasos con lo que viaja de uno a otro, un corte por capas o una figura con señales."""
    d = o.d
    o.base()
    texto, caja = o.sitios()
    (_pasos if "pasos" in d else _capas if "capas" in d else _partes)(o, d, caja)
    o.explica(d["que"], texto)


def _pasos(o: Cuadro, d: dict, caja: Caja) -> None:
    X, Y, w, h = caja
    pasos, n = d["pasos"], len(d["pasos"])
    cada = min(0.75, (o.dura * 0.6) / n)
    entran = o.compas([p["nombre"] for p in pasos], 0.1, cada, orden=True)
    dib, rot = "", []
    if d.get("ciclo") and n > 2:
        r = 105 if o.v else 100
        rx, ry = w / 2 - 190, h / 2 - r - 62
        centros = [(w / 2 + rx * math.sin(2 * math.pi * j / n), h / 2 - 34 - ry * math.cos(2 * math.pi * j / n)) for j in range(n)]
    elif o.v and n == 4:
        r = 110
        centros = [(w * 0.27, h * 0.22), (w * 0.73, h * 0.22), (w * 0.73, h * 0.69), (w * 0.27, h * 0.69)]
    else:
        r = 132 if o.v and n == 3 else min(190, w / n * 0.35)
        centros = [(w / n * (j + 0.5), h * (0.45 if n < 3 or not o.v else 0.6 if j % 2 else 0.28)) for j in range(n)]
    ancho_rot = min(w / (2 if d.get("ciclo") or (o.v and n == 4) else n) - 16, 400)
    pares = list(zip(range(n), range(1, n))) + ([(n - 1, 0)] if d.get("ciclo") else [])
    for a, b in pares:
        (x0, y0), (x1, y1) = centros[a], centros[b]
        largo = math.hypot(x1 - x0, y1 - y0) or 1
        ux, uy = (x1 - x0) / largo, (y1 - y0) / largo
        # El rótulo va debajo de su dibujo: una flecha que baja sale de más abajo.
        libra = lambda baja: r + (96 if baja else 18)
        p, q = (x0 + ux * libra(uy > 0.7), y0 + uy * libra(uy > 0.7)), (x1 - ux * libra(uy < -0.7), y1 - uy * libra(uy < -0.7))
        i, bola = o.c.uid("fl"), o.c.uid("bola")
        punta = (f"M{q[0]:.0f} {q[1]:.0f}l{-ux * 26 - uy * 16:.0f} {-uy * 26 + ux * 16:.0f}M{q[0]:.0f} {q[1]:.0f}l{-ux * 26 + uy * 16:.0f} {-uy * 26 - ux * 16:.0f}")
        dib += (f'<path class="pst-flecha" id="{i}" pathLength="1" d="M{p[0]:.0f} {p[1]:.0f}L{q[0]:.0f} {q[1]:.0f}"/><path class="pst-punta" id="{i}-p" d="{punta}"/>'
                f'<circle class="pst-bola" id="{bola}" cx="{p[0]:.0f}" cy="{p[1]:.0f}" r="13"/>')
        # La flecha llega con el paso al que apunta.
        llega = entran[b] if b else entran[-1] + 0.5
        t = max(entran[a] + 0.1, llega - 0.35)
        o.traza(i, t, 0.35)
        o.a_(f"#{i}-p", "opacity:0", "opacity:1", o.entra + t + 0.3, 0.12, "none")
        # Lo que viaja no para mientras se ve.
        dx, dy = q[0] - p[0], q[1] - p[1]
        sigue = o.entra + 0.5 + entran[-1]
        o.a_(f"#{bola}", "x:0,y:0,opacity:0", "x:0,y:0,opacity:1", sigue + 0.12 * a, 0.05, "none")
        vuelta = 0.9
        for v in range(12):
            if sigue + 0.12 * a + vuelta * (v + 0.95) < o.sale - o.t0:
                o.c.at(f'tl.fromTo("#{bola}",{{x:0,y:0}},{{x:{dx:.0f},y:{dy:.0f},duration:{vuelta * 0.9:.4f},ease:"power1.inOut",immediateRender:false}},'
                       f'{o.t0 + sigue + 0.12 * a + vuelta * v:.4f});')
    for j, (p, (x, y)) in enumerate(zip(pasos, centros)):
        i = o.c.uid("paso")
        dib += (f'<g id="{i}"><circle class="pst-nodo" cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}"/>'
                + o.figura(dibujada(p), x - r * 0.62, y - r * 0.62, r * 1.24, r * 1.24, "pst-uno" if j == n - 1 else "pst-dos") + "</g>")
        o.crece(i, x, y, entran[j], 0.45)
        rot.append((p["nombre"], "", (max(X + 8, min(X + w - ancho_rot - 8, X + x - ancho_rot / 2)), Y + y + r + 12, ancho_rot, 128 if n > 2 and not o.v else 64), "center", entran[j] + 0.1))
    o.panel(o.svg(dib, w, h), caja)
    _rotulos(o, rot, tam=44)


def _capas(o: Cuadro, d: dict, caja: Caja) -> None:
    """Un corte hacia abajo, con las capas a escala; la marca baja hasta donde llega."""
    X, Y, w, h = caja
    capas, unidad = d["capas"], d.get("unidad") or ""
    fondo, techo = capas[-1]["hasta"], 30
    alto = h - techo - 26
    y_de = lambda v: techo + alto * v / fondo
    dib, rot, antes, arriba = "", [], 0.0, -999.0
    izq = w * 0.42
    cada = min(0.4, o.dura * 0.4 / len(capas))
    ocupa = 58
    # Los rótulos van a la altura de su capa; si son delgadas, se separan y una guía los une.
    ys = []
    for c in capas:
        ys.append(max((y_de(antes) + y_de(c["hasta"])) / 2, (ys[-1] if ys else -999) + ocupa))
        antes = c["hasta"]
    if ys[-1] > h - 44:
        ys[-1] = h - 44
        for j in range(len(ys) - 2, -1, -1):
            ys[j] = min(ys[j], ys[j + 1] - ocupa)
    antes = 0.0
    for j, c in enumerate(capas):
        i, y0, y1 = o.c.uid("capa"), y_de(antes), y_de(c["hasta"])
        dib += (f'<rect class="pst-capa" id="{i}" x="0" y="{y0:.1f}" width="{izq:.0f}" height="{max(2.0, y1 - y0):.1f}" style="--n:{(j + 1) / len(capas):.2f}"/>'
                f'<path class="pst-guia" id="{i}-g" d="M{izq:.0f} {(y0 + y1) / 2:.0f}L{izq + 34:.0f} {ys[j]:.0f}H{izq + 48:.0f}"/>')
        o.crece(i, 0, y0, 0.1 + cada * j, 0.4, "scaleY")
        o.a_(f"#{i}-g", "opacity:0", "opacity:0.6", o.entra + 0.2 + cada * j, 0.2, "none")
        rot.append((c["nombre"], f"{numero(c['hasta'])} {unidad}".strip(), (X + izq + 62, Y + ys[j] - 30, w - izq - 84, 60), 0.2 + cada * j))
        antes = c["hasta"]
    baja = d.get("baja")
    if baja:
        i, il = o.c.uid("marca"), o.c.uid("hilo")
        y = y_de(baja)
        # Baja cuando se dice cuánto, y llega con el nombre de la capa donde para.
        t = max(0.2 + cada * len(capas), min(o.dicho(numero(baja), 0.0), o.dura * 0.4))
        donde = next(c["nombre"] for c in capas if baja <= c["hasta"])
        dura = max(0.8, min(o.dicho(donde, t + 1.6) - t, 4.0, o.dura - o.entra - t - 0.6))
        o.suena(t, "swish_1", 0.10)
        o.suena(t + dura, "click_1", 0.2)
        dib += (f'<path class="pst-hilo" id="{il}" d="M{izq * 0.5:.0f} 0V{y:.0f}"/>'
                f'<g id="{i}"><circle class="pst-onda-fija" cx="{izq * 0.5:.0f}" cy="{y:.0f}" r="34"/><circle class="pst-punto" cx="{izq * 0.5:.0f}" cy="{y:.0f}" r="17"/></g>')
        o.a_(f"#{il}", f'scaleY:0,svgOrigin:"{izq * 0.5:.0f} 0"', "scaleY:1", o.entra + t, dura, "power2.inOut")
        o.a_(f"#{i}", f"y:{-y:.0f}", "y:0", o.entra + t, dura, "power2.inOut")
        html, im = o.el("pst-medida pst-marca-valor", f"{numero(baja)} {unidad}".strip(), 48, izq - 30, 1)
        o.bloque(html, (X + 15, Y + (y - 112 if y > 140 else y + 44), izq - 30, 66), 7, "texto", alinea="center", justo="center")
        o.salen([im], t + dura * 0.9, y=0)
    o.panel(o.svg(dib, w, h), caja)
    for nombre, medida, c_, t in rot:
        a, i1 = o.el("pst-rotulo", nombre, 44, c_[2] * 0.56, 1)
        b, i2 = o.el("pst-medida", medida, 44, c_[2] * 0.42, 1)
        o.bloque(f'<div class="pst-fila">{a}{b}</div>', c_, 6, "tarjeta", justo="center")
        o.salen([i1, i2], t, 0.05, 14)


def _partes(o: Cuadro, d: dict, caja: Caja) -> None:
    """Una figura grande con sus partes señaladas."""
    X, Y, w, h = caja
    partes = d["partes"]
    if "trazos" in d:
        lado = min(h - 60, w * 0.42)
        fx, fy, fw, fh = (w - lado) / 2, (h - lado) / 2, lado, lado
        ids = [o.c.uid("tz") for _ in d["trazos"]]
        fig = f'<g transform="translate({fx:.1f} {fy:.1f}) scale({lado / 100:.4f})">' + "".join(
            f'<path class="pst-trazo" id="{i}" pathLength="1" d="{t}"/>' for i, t in zip(ids, d["trazos"])) + "</g>"
        for j, i in enumerate(ids):
            o.traza(i, 0.1 + 0.8 * j / len(ids), 0.7)
    else:
        f = dibujada(d)
        # Una figura tendida (un puente, un tren) llena el panel a lo ancho, con sus nombres encima y debajo.
        tendida = f.alto / f.ancho * w * 0.88 <= h - 360
        k = w * 0.88 / f.ancho if tendida else min(w * 0.44 / f.ancho, (h - 90) / f.alto)
        fw, fh = f.ancho * k, f.alto * k
        fx, fy = (w - fw) / 2, (h - fh) / 2
        i = o.c.uid("fig")
        fig = o.figura(f, fx, fy, fw, fh, "pst-dos", i)
        o.a_(f"#{i}", f'scale:0.86,opacity:0,svgOrigin:"{w / 2:.0f} {h / 2:.0f}"', "scale:1,opacity:1", o.entra, 0.6)
    entran = dict(zip(map(id, partes), o.compas([p["nombre"] for p in partes], 0.7, 0.35)))
    if "trazos" not in d and tendida:
        return _tendida(o, partes, caja, fig, (fx, fy, fw, fh), entran)
    dib, rot = fig, []
    # Cada señal sale hacia el lado que le queda más cerca; en un mismo lado, una debajo de otra.
    lados: dict[int, list] = {0: [], 1: []}
    for p in sorted(partes, key=lambda p: p["punto"][1]):
        lado = int(p["punto"][0] >= 0.5)
        if len(lados[lado]) >= 2 and len(lados[1 - lado]) < 2:
            lado = 1 - lado
        lados[lado].append(p)
    ancho_rot = min(w * 0.34, (w - fw) / 2 - 26)
    for lado, suyas in lados.items():
        antes = -999.0
        for p in suyas:
            x, y = fx + fw * p["punto"][0], fy + fh * p["punto"][1]
            ly = min(max(y - 40, antes + 150, 60), h - 70)
            antes = ly
            lx = w - ancho_rot + 6 if lado else ancho_rot - 6
            i, t = o.c.uid("sen"), entran[id(p)]
            dib += (f'<circle class="pst-punto" id="{i}-c" cx="{x:.0f}" cy="{y:.0f}" r="13"/>'
                    f'<path class="pst-senal" id="{i}" pathLength="1" d="M{x:.0f} {y:.0f}L{lx - (30 if lado else -30):.0f} {ly:.0f}H{lx:.0f}"/>')
            o.crece(f"{i}-c", x, y, t, 0.3)
            o.traza(i, t + 0.1, 0.35)
            rot.append((p["nombre"], "", (X + w - ancho_rot + 14 if lado else X + 10, Y + ly - 56, ancho_rot - 24, 136), "flex-start" if lado else "flex-end", t + 0.25))
    o.panel(o.svg(dib, w, h), caja)
    _rotulos(o, rot, "tarjeta", 44)


def _tendida(o: Cuadro, partes: list[dict], caja: Caja, dib: str, figura: Caja, entran: dict) -> None:
    """Las partes de una figura a lo ancho: las de arriba, encima; las de abajo, debajo; ninguna sobre otra."""
    X, Y, w, h = caja
    fx, fy, fw, fh = figura
    ancho, rot = min(300, w / 3 - 10), []
    filas: dict[bool, list] = {True: [], False: []}
    for p in sorted(partes, key=lambda p: p["punto"][1]):
        arriba = p["punto"][1] < 0.5
        filas[arriba if len(filas[arriba]) < 3 else not arriba].append(p)
    for arriba, suyas in filas.items():
        suyas.sort(key=lambda p: p["punto"][0])
        for j, p in enumerate(suyas):
            x, y = fx + fw * p["punto"][0], fy + fh * p["punto"][1]
            # Bajo su punto si cabe; si no, corrido lo justo para dejar sitio a las que faltan.
            antes = rot[-1][2][0] - X + ancho + 10 if j else 10
            ix = max(antes, min(x - ancho / 2, w - 10 - (ancho + 10) * (len(suyas) - j) + 10))
            ly = 150 if arriba else h - 150
            i, t = o.c.uid("sen"), entran[id(p)]
            dib += (f'<circle class="pst-punto" id="{i}-c" cx="{x:.0f}" cy="{y:.0f}" r="13"/>'
                    f'<path class="pst-senal" id="{i}" pathLength="1" d="M{x:.0f} {y:.0f}L{ix + ancho / 2:.0f} {ly:.0f}"/>')
            o.crece(f"{i}-c", x, y, t, 0.3)
            o.traza(i, t + 0.1, 0.35)
            rot.append((p["nombre"], "", (X + ix, Y + (12 if arriba else h - 142), ancho, 132), "center", t + 0.25))
    o.panel(o.svg(dib, w, h), caja)
    for r, alto in ((r, "flex-end" if r[2][1] < Y + h / 2 else "flex-start") for r in rot):
        _rotulos(o, [r], "tarjeta", 46, alto)


def detalle(o: Cuadro, srcs: list, extra: dict) -> None:
    """La foto entera y, de ella, lo que nadie mira: una lupa se abre en su sitio y lo trae grande."""
    d, src = o.d, srcs[0]
    o.base()
    texto, caja = o.sitios()
    X, Y, w, h = caja
    fx, fy, fr_ = d["foco"]
    prop = extra["proporcion"](src)
    # La foto cubre el recuadro, corrida lo justo para que el detalle se vea.
    aw, ah = (w, w / prop) if w / prop >= h else (h * prop, h)
    ox, oy = (min(0.0, max(t - s, t / 2 - f * s)) for t, s, f in ((w, aw, fx), (h, ah, fy)))
    cx, cy, r = ox + aw * fx, oy + ah * fy, max(34.0, aw * fr_)
    R = min(w, h) * 0.37
    cerca = R / r
    # La lupa se abre hacia donde hay sitio, sin salirse.
    lx = min(max(cx + (w * 0.22 if cx < w / 2 else -w * 0.22), R + 24), w - R - 24)
    ly = min(max(cy + (h * 0.12 if cy < h / 2 else -h * 0.12), R + 24), h - R - 24)
    ii = o.c.uid("img")
    todo = f'<img id="{ii}" src="{esc(src)}" style="left:{ox:.1f}px;top:{oy:.1f}px;width:{aw:.1f}px;height:{ah:.1f}px">'
    velo, aro, lupa = (o.c.uid(x) for x in ("velo", "aro", "lupa"))
    dentro = (f'<div class="pst-lupa" id="{lupa}" style="left:{lx - R:.0f}px;top:{ly - R:.0f}px;width:{2 * R:.0f}px;height:{2 * R:.0f}px">'
              f'<img src="{esc(src)}" style="left:{R - aw * cerca * fx:.1f}px;top:{R - ah * cerca * fy:.1f}px;width:{aw * cerca:.1f}px;height:{ah * cerca:.1f}px"></div>')
    linea = f'<circle class="pst-aro" id="{aro}" cx="{cx:.0f}" cy="{cy:.0f}" r="{r:.0f}"/>'
    o.capa(f'<div class="pst-panel pst-con-foto"><div class="pst-dentro">{todo}<div class="pst-velo" id="{velo}"></div>'
           f'{o.svg(linea, w, h)}{dentro}</div></div>', 3, "material", caja)
    abre = o.entra + min(1.0, o.dura * 0.28)
    o.suena(abre - o.entra, "swish_1", 0.14)
    o.a_(f"#{aro}", f'scale:2.4,opacity:0,svgOrigin:"{cx:.0f} {cy:.0f}"', "scale:1,opacity:1", o.entra + 0.3, 0.45)
    o.a_(f"#{velo}", "opacity:0", "opacity:1", abre, 0.4, "none")
    o.a_(f"#{lupa}", f"x:{cx - lx:.0f},y:{cy - ly:.0f},scale:{r / R:.3f},opacity:0", "x:0,y:0,scale:1,opacity:1", abre, 0.6,
         "steps(7)" if o.nombre_mundo == "arcade" else "back.out(1.3)")
    o.a_(f"#{lupa} img", "scale:1", "scale:1.14", abre, max(0.5, o.sale - o.t0 - abre), "none")
    o.explica(d["que"], texto)


def _con_dato(o: Cuadro, caja: Caja | None) -> None:
    """El dato que da una foto o un clip, y si solo ilustra."""
    d = o.d
    ilustra, ids = "", []
    if d.get("ilustra"):
        ilustra, i = o.el("pst-ilustra", "Imagen ilustrativa", 40, 600, 1)
        ids.append(i)
    if caja is None:
        texto = (80, 920, 900, 330) if o.v else (100, 560, 1250, 340)
        html, i = o.frase(d["dato"], texto[2] - 70, texto[3] - 70, 3 if o.v else 2, "pst-que pst-dato")
        o.bloque(ilustra + html, texto, 7, justo="flex-end")
        o.salen([*ids, i], 0.1)
    else:
        o.explica(d["dato"], caja, ilustra, tuple(ids))


def foto(o: Cuadro, srcs: list, extra: dict) -> None:
    """Una foto con lo que dice: a todo el cuadro o en el marco de su mundo, por turnos."""
    llena = extra["fotos"] % 2 == (0 if o.nombre_mundo in ("cartel", "arcade", "plano") else 1)
    img, i = o.imagen(srcs[0], o.d.get("foco"), extra["huecos"][0])
    ida = 1 if extra["fotos"] % 2 else -1
    if llena:
        o.capa(f'<div class="pst-llena">{img}<div class="pst-sombra"></div></div>', 1, "material", hueco=extra["huecos"][0])
        o.base(claro=True, suelo=False)
        _con_dato(o, None)
    else:
        o.base()
        texto, caja = o.sitios()
        o.capa(f'<div class="pst-retrato pst-de-foto"><div class="pst-dentro">{img}</div></div>', 3, "material", caja, extra["huecos"][0])
        _con_dato(o, texto)
    o.camara(f"#{i}", *((1.03, 1.15) if ida > 0 else (1.15, 1.04)), x=16 * ida)


def clip(o: Cuadro, srcs: list, extra: dict) -> None:
    v = o.c.video(o.t0, o.sale, srcs[0], float(o.d.get("desde") or 0), o.z + 1, velocidad=float(o.d.get("velocidad") or 1), style="inset:0",
                  hueco=extra["huecos"][0])
    o.pasa(v, 0, 0)
    o.camara(f"#{v} .pst-clip", 1.0, 1.06)
    o.capa('<div class="pst-sombra"></div>', 2)
    o.base(claro=True, suelo=False)
    _con_dato(o, None)


DIBUJA = {"titulo": titulo, "criterio": criterio, "tablero": tablero, "puesto": puesto, "pista": pista, "duelo": duelo, "gana": gana, "cierre": cierre,
          "escala": escala, "cifra": cifra, "mapa": mapa, "antes_ahora": antes_ahora, "dibujo": dibujo, "detalle": detalle, "foto": foto, "clip": clip}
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
    palabras, v, h, _ = SUBTITULOS[a["mundo"]]
    return {"palabras": palabras, "archivo": aspecto.FUENTES[_letra_de_subtitulo(a)][0], "tam_v": v, "tam_h": h}


def limpia(texto: str) -> str:
    """Una palabra como se ve en el subtítulo: con sus signos de pregunta y sin el punto ni la coma del final."""
    return re.sub(r"[{}\\]", "", texto).strip().rstrip(".,;:")


def se_lee(momentos_t: list[dict], ini: float, dicho: str) -> bool:
    """Si lo que se dice ya está escrito en grande: sobre el título o el cierre, su subtítulo lo repetiría."""
    m = next((m for m in momentos_t if m["t0"] - CUADRO <= ini < m["t1"]), None)
    return bool(m and any(isinstance(m.get(t), str) and contiene(m[t], dicho) for t in ("titulo", "cierre", "pista")))


def subtitulos(c: Comp, a: dict, lineas: list, formato: str, momentos_t: list[dict]) -> None:
    ancho, _ = FORMATOS[formato]
    v = formato == "vertical"
    _, tv, th, mayus = SUBTITULOS[a["mundo"]]
    tam, em = round(ancho * (tv if v else th)), aspecto.FUENTES[_letra_de_subtitulo(a)][2]
    for g in lineas:
        palabras = [(i, f, limpia(t)) for i, f, t in g if limpia(t)]
        if not palabras or palabras[-1][1] - palabras[0][0] < CUADRO or se_lee(momentos_t, palabras[0][0], " ".join(t for _, _, t in palabras)):
            continue
        partes = []
        for ini, fin, t in palabras:
            w = c.uid("w")
            partes.append(f'<span class="w" id="{w}">{esc(t.upper() if mayus else t)}</span>')
            c.at(f'tl.set("#{w}",{{className:"w on"}},{fr(ini):.4f});')
            c.at(f'tl.set("#{w}",{{className:"w"}},{fr(fin):.4f});')
        c.clip(palabras[0][0], palabras[-1][1],
               f'<div class="pst-renglon" style="bottom:{490 if v else 52}px"><div class="pst-subtitulo" style="font-size:{tam}px" '
               f'data-caja="{ancho - 180} {tam} {em:g} 1">{" ".join(partes)}</div></div>', 90000, pieza="subtitulo", style="inset:0")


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
    """Ancho entre alto de una imagen de public/; sin Pillow, 4:3."""
    try:
        from PIL import Image

        with Image.open(proyecto / "public" / src) as im:
            return max(0.4, min(2.6, im.width / im.height))
    except (ImportError, OSError):
        return 4 / 3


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
    van = {"fotos": 0, "pista": 0}
    pistas = sum("pista" in m for m in momentos_t)

    def fuente(ids) -> str:
        h = (hechos or {}).get(ids if isinstance(ids, str) else (ids or [""])[0])
        return h.nombre_de_fuente()[:60] if h else ""

    vistos: set[int] = set()
    cues = [(max(momentos_t[-1]["t0"], total - COLA + 0.1), "outro_1", 0.4)]
    dichas = [(i, w) for g in subs or [] for i, _, w in g]
    for k, m in enumerate(momentos_t):
        t = tratamiento_de(m)
        # Lo de antes sigue debajo mientras el siguiente lo tapa.
        sale = c.dur if k + 1 == n else min(c.dur, m["t1"] + PASOS[aspecto.MUNDOS[datos["aspecto"]["mundo"]]["pasa"]][0] + 2 * CUADRO)
        o = Cuadro(c, datos, formato, k, m, m["t0"], m["t1"], sale, de_quien[k], dichas)
        o.vistos, o.orden_de_salida, o.reparto = set(vistos), salida, reparto
        van["pista"] += t == "pista"
        suyo = m.get("puesto")
        c.escena(f"{k + 1} · {f'Puesto {suyo}' if t == 'puesto' else 'Duelo' if t == 'duelo' else 'Resultado' if t == 'gana' else NOMBRES[t]}", m["t0"], m["t1"])
        DIBUJA[t](o, materiales[k], {**van, "pistas": pistas, "tiras": tiras_de(datos), "huecos": [i.get("hueco") for i in con[k]] or [None, None], "fuente": fuente,
                                     "proporcion": lambda s: proporcion(proyecto, s)})
        o.acerca()
        cues += [*_suena_al_entrar(o), *((s, *x) for s, *x in o.cues if o.t0 <= s < o.t1)]
        van["fotos"] += t == "foto"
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
