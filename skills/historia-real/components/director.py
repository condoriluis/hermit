"""director.py — de los momentos de la historia, ya con sus segundos, a la edición entera (`src/edicion.json`).

El agente dice qué se ve en cada palabra; aquí se decide todo lo demás: dónde va cada cosa en cada formato, cómo entra, cómo
se mueve la cámara, cómo se pasa de un momento al siguiente y qué suena. Lo mismo de entrada da siempre el mismo video.

    armar(momentos_t, archivos, proyecto, formato, aspecto, hechos, total, subs, sonido)   →  src/edicion.json
    cues_de(momentos_t)                                                                    →  los efectos, con su segundo

Cada momento son varias capas del contrato (`video-base/scripts/comp.py`): su suelo o su imagen a todo el cuadro, que
entra tapando lo de antes; los dibujos (el mapa, la regla de los años, la gráfica), que son adornos; las fotos y los clips,
cada uno su material; y las letras, siempre en capas editables con la caja donde caben (`data-caja`).
"""
import hashlib
import os
import re
import shutil
import subprocess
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
from hechos import contiene  # noqa: E402
from mapa import Mapa, curva  # noqa: E402
from revisar import FORMATOS, archivos_de, partes_de, tratamiento_de  # noqa: E402
from subtitulos import palabras_vistas  # noqa: E402

FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"
CUADRO = 1 / FPS
# El paso entre dos momentos: el panel de acento abre, y el suelo nuevo, con lo suyo encima, lo alcanza tres cuadros después.
BARRE, SIGUE = 10 * CUADRO, 3 * CUADRO
# La letra más chica de un cuadro, en px: la que aún se lee en un teléfono, también en horizontal (a 480×270 mide 10).
MINIMA = 40
# La pausa entre dos líneas de subtítulos en la que la placa se queda, en segundos.
RESPIRO = 0.3
FUNDE = 9 * CUADRO
LADOS = ("inset(0% 100% 0% 0%)", "inset(100% 0% 0% 0%)", "inset(0% 0% 0% 100%)", "inset(0% 0% 100% 0%)")
ENTERO = "inset(0% 0% 0% 0%)"


def _medidor(fuente: str, tam: int):
    """El ancho de un texto con su letra de verdad; sin Pillow, el de `declaracion.EM`."""
    archivo, em = aspecto.FUENTES[fuente]
    try:
        from PIL import ImageFont

        return ImageFont.truetype(str(FUENTES / archivo), tam).getlength
    except (ImportError, OSError):
        return lambda t: len(t) * EM[em] * tam


def renglones_de(texto: str, fuente: str, tam: int, ancho: float) -> int:
    """Los renglones en que parte `texto` con esa letra en ese ancho; 99 si una palabra sola no entra."""
    mide = _medidor(fuente, tam)
    n = 0
    for parrafo in texto.split("\n"):
        n, va = n + 1, ""
        for palabra in parrafo.split():
            if mide(palabra) > ancho:
                return 99
            junto = f"{va} {palabra}".strip()
            if va and mide(junto) > ancho:
                n, va = n + 1, palabra
            else:
                va = junto
    return n


def letra_que_cabe(texto: str, fuente: str, tam: int, ancho: float, renglones: int) -> int:
    """La letra del estilo o, si el texto no cabe en sus renglones, la más grande que sí, hasta el 45 %. Una palabra que ni
    así entra en el ancho la baja todavía más: ninguna se sale de su caja."""
    menor = max(round(tam * 0.45), min(tam, MINIMA))
    while tam > menor and renglones_de(texto, fuente, tam, ancho * 0.98) > renglones:
        tam -= 2
    while tam > 20 and renglones_de(texto, fuente, tam, ancho * 0.98) == 99:
        tam -= 2
    return tam


def anio_de(texto) -> int | None:
    m = re.search(r"\b(1[0-9]{3}|20[0-9]{2})\b", str(texto or ""))
    return int(m[1]) if m else None


class Toma:
    """Un momento mientras se arma: su tramo, su altura en la pila y lo que se repite en todos los tratamientos."""

    def __init__(self, c: Comp, a: dict, formato: str, k: int, m: dict, t0: float, t1: float, sale: float, hechos: dict,
                 huecos: list | None = None):
        self.c, self.k, self.m, self.d, self.hechos = c, k, m, partes_de(m), hechos
        # El hueco de cada foto o clip del momento, en su orden: el Editor puede poner otro ahí (`declaracion.con_huecos`).
        self.huecos = huecos or [None, None]
        self.ancho, self.alto = FORMATOS[formato]
        self.v = formato == "vertical"
        self.a, self.letra = a, aspecto.LETRAS[a["letra"]]
        self.t0, self.t1, self.sale = fr(t0), fr(t1), fr(sale)
        self.dura = self.t1 - self.t0
        self.z = 10 + k * 10
        self.centro = self.letra["alinea"] == "centro"
        # Por dónde barre su suelo (el índice de `LADOS`), si barre: lo que va encima se descubre con él.
        self.barre: int | None = None

    # ---- las letras

    def el(self, clase: str, texto: str, tam: int, ancho: float, renglones: int = 1, fuente: str | None = None,
           estilo: str = "", titulo: bool = False, dentro: str | None = None) -> tuple[str, str]:
        """Un texto con su caja: (su HTML, su id). `titulo`: con la letra de los títulos, y en mayúsculas si así van.
        `dentro`: el HTML del texto cuando lleva marcas propias."""
        fuente = fuente or self.letra["titulo" if titulo else "texto"]
        visto = texto.upper() if titulo and self.letra["mayus"] else texto
        letra = letra_que_cabe(visto, fuente, tam, ancho, renglones)
        i = self.c.uid("t")
        mayus = " his-mayus" if titulo and self.letra["mayus"] else ""
        cara = "his-letra-titulo" if titulo else "his-letra-texto"
        return (f'<div class="{cara}{mayus} {clase}" id="{i}" style="font-size:{letra}px;max-width:{round(ancho)}px;{estilo}"'
                f'{caja(ancho, tam, aspecto.FUENTES[fuente][1], renglones)}>{dentro or esc(texto)}</div>', i)

    def bloque(self, html: str, x: float, y: float, w: float, h: float, z: int, pieza: str = "tarjeta", abajo: bool = False,
               alinea: str | None = None, clase: str = "", medio: bool = False) -> str:
        """Unas letras en su sitio, una capa editable: en una columna que crece desde arriba, desde `abajo` o del `medio`."""
        lado = alinea or ("center" if self.centro else "flex-start")
        if self.v and self.centro and not alinea:
            x = (self.ancho - w) / 2  # en el eje de los subtítulos
        justo = "flex-end" if abajo else "center" if medio else "flex-start"
        texto = {"center": "center", "flex-end": "right"}.get(lado, "left")
        return self.capa(f'<div class="his-columna {clase}" style="align-items:{lado};justify-content:{justo};text-align:{texto}">{html}</div>',
                         z, pieza, f"left:{round(x)}px;top:{round(y)}px;width:{round(w)}px;height:{round(h)}px")

    def capa(self, html: str, z: int, pieza: str = "adorno", estilo: str = "inset:0", hueco: str | None = None) -> str:
        capa = self.c.clip(self.t0, self.sale, html, self.z + z, pieza=pieza, style=estilo, hueco=hueco)
        if self.barre is not None:
            self.a_(f"#{capa}", *self.barrido(estilo), SIGUE, BARRE, "power2.inOut")
        return capa

    def barrido(self, estilo: str) -> tuple[str, str]:
        """El recorte que descubre una capa a la vez que su suelo, esté donde esté: en píxeles, hasta los bordes del cuadro."""
        lados = {k: float(v) for k, v in re.findall(r"(left|top|width|height):(-?[\d.]+)px", estilo)}
        x, y = lados.get("left", 0), lados.get("top", 0)
        w, h = lados.get("width", self.ancho), lados.get("height", self.alto)
        fin = [-y, x + w - self.ancho, y + h - self.alto, -x]
        ini = list(fin)
        ini[(1, 0, 3, 2)[self.barre]] += self.alto if self.barre % 2 else self.ancho
        return tuple(f'clipPath:"inset({" ".join(f"{v:.0f}px" for v in lado)})"' for lado in (ini, fin))

    # ---- el movimiento

    def a_(self, sel: str, desde: str, hasta: str, t: float, dura: float, curva_: str = "power3.out") -> None:
        dura = max(CUADRO, min(dura, self.sale - self.t0 - t))
        self.c.at(f'tl.fromTo("{sel}",{{{desde}}},{{{hasta},duration:{dura:.4f},ease:"{curva_}"}},{self.t0 + t:.4f});')

    def suben(self, ids: list[str], t: float, paso: float = 0.12, y: int = 44) -> None:
        for n, i in enumerate(ids):
            self.a_(f"#{i}", f"y:{y},opacity:0", "y:0,opacity:1", t + n * paso, 0.55)

    def camara(self, sel: str, s0: float, s1: float, x: float = 0, y: float = 0) -> None:
        """La cámara, que no para mientras dura el momento."""
        self.a_(sel, f"scale:{s0},x:{-x},y:{-y}", f"scale:{s1},x:{x},y:{y}", 0, self.sale - self.t0, "none")

    # ---- el suelo y el paso

    def suelo(self, tono: str = "fondo", detras: tuple | None = None, nitida: bool = False) -> str:
        """El color de la historia y, `detras`, la imagen más cercana, borrosa y muy apagada (`borrosa`): da fondo sin contar nada.
        Va con el hueco de esa imagen: si el usuario la cambia, la plantilla desenfoca la suya. `nitida`: la foto tal cual, para una
        frase, que no tiene otra cosa que mirar."""
        trama = "" if tono == "acento" else f' his-trama-{self.a["trama"]}'
        atras = ""
        if detras:
            i = self.c.uid("detras")
            src, hueco = detras
            de = f' data-{"nitida" if nitida else "fondo"}="{hueco}"' if hueco else ""
            atras = f'<div class="{"his-nitida" if nitida else "his-detras"}"><img id="{i}"{de} src="{esc(src)}"></div>'
        capa = self.capa(f'<div class="his-suelo his-suelo-{tono}{trama}">{atras}</div>', 1)
        if detras:
            self.camara(f"#{i}", *((1.05, 1.24, 30, 12) if nitida else (1.1, 1.3, 24, 16)))
        self.entra(capa)
        return capa

    def entra(self, capa: str, media: bool = False) -> None:
        """La capa que tapa lo de antes: un dibujo barre con el panel de acento; una imagen corta o se funde."""
        if self.k == 0:
            return
        if media:
            if self.k % 3 == 0:
                self.a_(f"#{capa}", "opacity:0", "opacity:1", 0, FUNDE, "none")
            return
        lado = LADOS[self.k % 4]
        panel = self.capa('<div class="his-suelo his-suelo-acento"></div>', 0)
        self.a_(f"#{panel}", f'clipPath:"{lado}"', f'clipPath:"{ENTERO}"', 0, BARRE, "power2.inOut")
        self.a_(f"#{capa}", f'clipPath:"{lado}"', f'clipPath:"{ENTERO}"', SIGUE, BARRE, "power2.inOut")
        self.barre = self.k % 4

    # ---- las imágenes

    def tono(self, fecha=None) -> tuple[str, str]:
        """El color de una imagen: (su filtro, la clase de su velo). El archivo en blanco y negro o de antes de 1970 se
        une en uno solo, con el tinte de la historia; lo de después queda en su color, algo apagado. En la caída, el error y
        sus consecuencias todo es más duro."""
        duro = self.m.get("parte") in ("caída", "error", "consecuencia")
        anio = anio_de(fecha)
        if self.d.get("natural") or (anio or 0) >= 1970 or (anio is None and self.d.get("ilustra")):
            return ("saturate(0.72) contrast(1.12) brightness(0.88)" if duro else "saturate(0.9) contrast(1.05)"), "his-velo-natural"
        return f"grayscale(1) contrast({1.22 if duro else 1.1}) brightness({0.88 if duro else 1.0})", "his-velo-tinta"

    def imagen(self, src: str, filtro: str, foco=None, hueco: str | None = None) -> tuple[str, str]:
        x, y = foco or (0.5, 0.42)
        i = self.c.uid("img")
        return (f'<img id="{i}"{marca_de(hueco)} src="{esc(src)}" style="object-position:{x * 100:.0f}% {y * 100:.0f}%;'
                f'transform-origin:{x * 100:.0f}% {y * 100:.0f}%;filter:{filtro}">', i)

    def fuente(self) -> str:
        ids = self.m.get("hecho")
        h = self.hechos.get(ids if isinstance(ids, str) else (ids or [""])[0])
        return f"Fuente: {h.nombre_de_fuente()}"[:60] if h and h.nombre_de_fuente() else ""


def proporcion(proyecto: Path, src: str) -> float:
    """Ancho entre alto de una imagen de public/, entre 0,66 y 1,6; sin Pillow, 4:3."""
    try:
        from PIL import Image

        with Image.open(proyecto / "public" / src) as im:
            return max(0.66, min(1.6, im.width / im.height))
    except (ImportError, OSError):
        return 4 / 3


# ---------------------------------------------------------------------------------------------------------- los tratamientos


def capitulo(o: Toma, srcs: list[str], extra: dict) -> None:
    n, total = extra["capitulo"], extra["capitulos"]
    o.suelo("acento")
    num, iden = o.el("his-numero", str(n), 900 if o.v else 800, 760, 1, titulo=True)
    capa = o.bloque(num, 0 if o.v else o.ancho * 0.5, 40 if o.v else 0, o.ancho - 40 if o.v else o.ancho * 0.48, o.alto * 0.5 if o.v else o.alto,
                    3, "texto", alinea="flex-end", medio=not o.v)
    o.a_(f"#{iden}", "x:120,opacity:0", "x:0,opacity:1", 0.05, 0.8)
    # Crece desde su borde: el número no se corta con el del cuadro.
    o.a_(f"#{capa} .his-columna", 'scale:1,transformOrigin:"100% 50%"', "scale:1.1", 0, o.sale - o.t0, "none")
    ancho = 860 if o.v else 1180
    preg, ip = o.el("his-pregunta", o.d["pregunta"], 50 if o.v else 46, ancho, 3)
    tit, it = o.el("his-titulo-capitulo", o.d["titulo"], 168 if o.v else 176, ancho, 3 if o.v else 2, titulo=True)
    if o.v:
        letras = o.bloque(preg + tit, 80, 520, ancho, 770, 5, abajo=True)
    else:
        letras = o.bloque(preg + tit, 110, 190, ancho, 700, 5, medio=True, alinea="flex-start")
    # El título también se acerca, menos que el número: la portada no se queda parada mientras se lee.
    gira = f'transformOrigin:"{"50%" if o.v and o.centro else "0%"} {"100%" if o.v else "50%"}"'
    o.a_(f"#{letras} .his-columna", f"scale:1,{gira}", "scale:1.07", 0, o.sale - o.t0, "none")
    o.suben([ip, it], 0.05, 0.12, 70)
    tramos = "".join(f'<i class="{"his-hecho" if j < n else ""}"></i>' for j in range(total))
    o.capa(f'<div class="his-avance" style="{"left:80px;right:80px;top:236px" if o.v else "left:110px;width:520px;top:96px"}">{tramos}</div>', 4)


def mapa(o: Toma, srcs: list[str], extra: dict) -> None:
    lugares = o.d["lugares"]
    o.suelo("mar")
    zona = (150, 560, 700, 600) if o.v else (330, 250, 1180, 520)
    m = Mapa(lugares, o.ancho, o.alto, zona)
    puntos = [m.punto(float(p["lon"]), float(p["lat"])) for p in lugares]
    con_ruta = o.d.get("ruta", True) and len(puntos) > 1
    ids = [o.c.uid("r") for _ in puntos[1:]] if con_ruta else []
    ruta = "".join(f'<path class="his-ruta" id="{i}" pathLength="1" d="{curva(a, b)}"/>' for i, a, b in zip(ids, puntos, puntos[1:]))
    marcas = [o.c.uid("p") for _ in puntos]
    pines = "".join(f'<g id="{i}"><circle class="his-halo" cx="{x:.0f}" cy="{y:.0f}" r="30"/>'
                    f'<circle class="his-pin" cx="{x:.0f}" cy="{y:.0f}" r="13"/></g>' for i, (x, y) in zip(marcas, puntos))
    capa = o.capa(f'<div class="his-camara"><svg viewBox="0 0 {o.ancho} {o.alto}"><path class="his-tierra" d="{m.tierra}"/>'
                  f'<path class="his-pais{" his-pais-solo" if len(lugares) == 1 else ""}" d="{m.paises}"/>{ruta}{pines}</svg></div>', 3)
    ultimo = min(o.dura * 0.72, 0.6 + 0.9 * len(ids))
    paso = (ultimo - 0.5) / max(1, len(ids))
    llegan = [0.1 if n == 0 else 0.5 + paso * n for n in range(len(puntos))] if con_ruta else [0.1 + 0.35 * n for n in range(len(puntos))]
    for n, i in enumerate(ids):
        o.a_(f"#{i}", "strokeDashoffset:1.05", "strokeDashoffset:0", 0.5 + paso * n, paso, "power1.inOut")
    # Un lugar solo es toda la noticia: su nombre va en grande.
    tam = (84 if o.v else 88) if len(lugares) == 1 else 46 if o.v else 42
    puestos: list[tuple[float, float, float, float]] = []
    nombres: list[str] = []
    for n, (p, (x, y)) in enumerate(zip(lugares, puntos)):
        o.a_(f"#{marcas[n]}", f'scale:0,svgOrigin:"{x:.0f} {y:.0f}"', "scale:1", llegan[n], 0.45, "back.out(2)")
        # Su halo late hasta el final: el mapa sigue vivo cuando ya llegó todo.
        t = llegan[n] + 0.5
        while t + 0.8 < o.dura:
            o.a_(f"#{marcas[n]} .his-halo", f'scale:1,opacity:0.5,svgOrigin:"{x:.0f} {y:.0f}"', "scale:2.6,opacity:0", t, 1.5, "power2.out")
            t += 1.6
        ancho = min(760, renglon(o, p["nombre"], tam) + 34)
        alto = round(tam * 1.5)
        # Un lugar visto de cerca no dice nada a quien no lo conoce: debajo, su país.
        pais = p.get("pais", m.pais) if len(lugares) == 1 else None
        if pais and not contiene(p["nombre"], pais):
            ancho = min(760, max(ancho, renglon(o, pais, 50) + 34))
            alto += 74
        else:
            pais = None
        # A la derecha del punto; si no cabe o pisa otro nombre, a la izquierda, arriba o abajo.
        der, izq = o.ancho - (170 if o.v else 96), 70 if o.v else 96
        sitios = [(x + 34, y - alto / 2), (x - 34 - ancho, y - alto / 2), (x - ancho / 2, y - 48 - alto), (x - ancho / 2, y + 48)]
        libres = [s for s in sitios if izq <= s[0] and s[0] + ancho <= der
                  and not any(s[0] < q[0] + q[2] and q[0] < s[0] + ancho and s[1] < q[1] + q[3] and q[1] < s[1] + alto for q in puestos)]
        sx, sy = (libres or [(max(izq, min(der - ancho, x - ancho / 2)), y + 48)])[0]
        puestos.append((sx, sy, ancho, alto))
        html, i = o.el("his-lugar", p["nombre"], tam, ancho, 1)
        ids_lugar = [i]
        if pais:
            suyo, i2 = o.el("his-lugar his-su-pais", pais, 50, ancho, 1)
            html += suyo
            ids_lugar.append(i2)
        # A un lado del punto, pegado a él; arriba o abajo, en su eje.
        lado = "flex-start" if sx > x else "flex-end" if sx + ancho < x else "center"
        nombres.append(o.bloque(html, sx, sy, ancho + 4, alto, 5, "tarjeta" if pais else "texto", alinea=lado if pais else "center", medio=True))
        o.suben(ids_lugar, llegan[n] + 0.05, y=18)
    _acerca(o, capa, nombres, puntos, puestos)
    if o.d.get("titulo"):
        velo = o.capa('<div class="his-velo-titulo"></div>', 4)
        o.a_(f"#{velo}", "opacity:0", "opacity:1", 0, 0.4, "none")
        ancho = 840 if o.v else 1100
        html, i = o.el("his-encabezado", o.d["titulo"], 92 if o.v else 84, ancho, 2, titulo=True)
        o.bloque(html, 80 if o.v else 96, 236 if o.v else 70, ancho, 230, 6, alinea=None if o.v else "flex-start")
        o.suben([i], 0.08)


def _acerca(o: Toma, capa: str, nombres: list[str], puntos: list[tuple[float, float]], puestos: list[tuple[float, float, float, float]]) -> None:
    """La cámara se acerca a los lugares sin parar mientras dura el mapa, y cada nombre va con su punto, sin crecer. Se acerca lo que
    puede sin que un nombre se salga, ni se meta en el título o en el subtítulo."""
    ox, oy = sum(p[0] for p in puntos) / len(puntos), sum(p[1] for p in puntos) / len(puntos)
    arriba = (480 if o.v else 260) if o.d.get("titulo") else 60
    lados = (40, arriba, o.ancho - (120 if o.v else 60), 1300 if o.v else 920)

    def cabe(s: float) -> bool:
        for (px, py), (x, y, w, h) in zip(puntos, puestos):
            dx, dy = (px - ox) * (s - 1), (py - oy) * (s - 1)
            # Solo cuenta lo que empeora: un nombre que ya pasaba de un lado no frena la cámara.
            if (dx < 0 and x + dx < lados[0]) or (dy < 0 and y + dy < lados[1]) or (dx > 0 and x + w + dx > lados[2]) or (dy > 0 and y + h + dy > lados[3]):
                return False
        return True

    dura = o.sale - o.t0
    # Un mapa que dura mucho se acerca más: siempre va igual de vivo.
    tope = round(100 * max(1.16, min(1.3, 1.04 + 0.03 * dura)))
    s = next((q / 100 for q in range(tope, 103, -1) if cabe(q / 100)), 1.03)
    o.a_(f"#{capa} .his-camara", f'scale:1,transformOrigin:"{ox:.0f}px {oy:.0f}px"', f"scale:{s}", 0, dura, "none")
    for nombre, (px, py) in zip(nombres, puntos):
        o.a_(f"#{nombre} .his-columna", "x:0,y:0", f"x:{(px - ox) * (s - 1):.1f},y:{(py - oy) * (s - 1):.1f}", 0, dura, "none")


def renglon(o: Toma, texto: str, tam: int, titulo: bool = False) -> float:
    return _medidor(o.letra["titulo" if titulo else "texto"], tam)(texto)


def ano(o: Toma, srcs: list[str], extra: dict) -> None:
    """La regla de los años corre desde la fecha anterior hasta esta, bajo un cursor que no se mueve."""
    este, antes = o.d["ano"], extra["ano_antes"]
    antes = este - 12 if antes is None or antes == este else antes
    largo = o.alto if o.v else o.ancho
    cabe = min(52, 2600 / abs(este - antes))
    cursor = 560 if o.v else 620
    a, b = min(este, antes), max(este, antes)
    margen = int(largo / cabe) + 2
    cada = 10 if cabe >= 14 else 50 if cabe >= 3 else 100
    chica = 1 if cabe >= 14 else 10
    rayas = []
    for y in range(a - margen, b + margen + 1):
        if y % chica or y < 1:
            continue
        p = (y - este) * cabe
        gorda = y % cada == 0
        medida = 74 if gorda else 44 if y % (chica * 5) == 0 else 24
        if o.v:
            rayas.append(f'<i class="{"his-gorda" if gorda else ""}" style="left:0;top:{p:.1f}px;width:{medida}px;height:{5 if gorda else 3}px"></i>')
            rayas.append(f'<b style="left:92px;top:{p - 24:.1f}px">{y}</b>' if gorda and y != este else "")
        else:
            rayas.append(f'<i class="{"his-gorda" if gorda else ""}" style="bottom:0;left:{p:.1f}px;height:{medida}px;width:{5 if gorda else 3}px"></i>')
            rayas.append(f'<b style="bottom:88px;left:{p - 70:.1f}px;width:140px;text-align:center">{y}</b>' if gorda and y != este else "")
    o.suelo(detras=extra["detras"])
    pista = o.c.uid("pista")
    recorre = (este - antes) * cabe
    if o.v:
        sitio, cur = f"left:0;top:{cursor}px", f"left:0;top:{cursor - 5}px;width:210px;height:10px"
    else:
        sitio, cur = f"left:{cursor}px;bottom:0", f"left:{cursor - 5}px;bottom:0;width:10px;height:150px"
    caja_regla = f"left:0;top:0;width:260px;height:{o.alto}px" if o.v else f"left:0;top:{o.alto - 500}px;width:{o.ancho}px;height:300px"
    o.capa(f'<div class="his-regla" style="{caja_regla}"><div class="his-pista" id="{pista}" style="{sitio}">{"".join(rayas)}</div>'
           f'<div class="his-cursor" style="{cur}"></div></div>', 3)
    llega = min(1.2, o.dura * 0.36)
    eje = "y" if o.v else "x"
    o.a_(f"#{pista}", f"{eje}:{recorre:.1f}", f"{eje}:0", 0, llega, "power3.inOut")
    ancho = 660 if o.v else 1500
    piezas, ids = [], []
    if o.d.get("dia"):
        h, i = o.el("his-dia", o.d["dia"], 56, ancho, 1)
        piezas.append(h)
        ids.append(i)
    grande, ig = o.el("his-ano", str(este), 330 if o.v else 400, ancho, 1, titulo=True)
    que, iq = o.el("his-que", o.d["que"], 62 if o.v else 58, ancho if o.v else 1240, 4 if o.v else 2)
    capa = o.bloque("".join(piezas) + grande + que, 270 if o.v else 96, 330 if o.v else 90, ancho, 900 if o.v else 560, 5,
                    alinea="flex-start", medio=not o.v)
    o.suben(ids, 0.05)
    o.a_(f"#{ig}", "scale:0.86,opacity:0,transformOrigin:\"0% 60%\"", "scale:1,opacity:1", 0.08, 0.6)
    o.suben([iq], 0.3)
    o.camara(f"#{capa} .his-columna", 1.0, 1.03)


def documento(o: Toma, srcs: list[str], extra: dict) -> None:
    d = o.d
    o.suelo("sombra", extra["detras"])
    if srcs:
        return _original(o, srcs[0], extra)
    informe = d.get("clase") == "informe"
    fuente = aspecto.INFORME if informe else aspecto.PERIODICO
    ancho_hoja, alto_max = (900, 1060) if o.v else (1280, 850)
    dentro = ancho_hoja - 130
    titular, texto, marca = d.get("titular"), d.get("texto"), d["marca"]
    base_t = 92 if o.v else 88
    base_x = 46 if titular else 62
    # Todo junto en la hoja: si no cabe a lo alto, las dos letras bajan a la vez.
    factor = 1.0
    while factor > 0.6:
        alto = 240
        if titular:
            alto += renglones_de(titular, fuente, round(base_t * factor), dentro) * base_t * factor * 1.1 + 30
        if texto:
            tam_x = max(MINIMA, round(base_x * factor))
            alto += renglones_de(texto, fuente, tam_x, dentro) * tam_x * 1.42 + 20
        if alto <= alto_max:
            break
        factor -= 0.04
    im = o.c.uid("m")

    def con_marca(t: str) -> str:
        i = t.find(marca)
        if i < 0 or (t is texto and titular and marca in titular):
            return esc(t)
        a, z = t[:i], t[i + len(marca):]
        hueco_a, hueco_z = " " if a[-1:].isspace() else "", " " if z[:1].isspace() else ""
        return ((f"<span>{esc(a.strip())}</span>{hueco_a}" if a.strip() else "") + f'<span class="his-marca" id="{im}">{esc(marca)}</span>'
                + (f"{hueco_z}<span>{esc(z.strip())}</span>" if z.strip() else ""))

    def parrafo(clase: str, t: str, tam: int) -> str:
        tam = max(MINIMA, round(tam * factor))
        n = renglones_de(t, fuente, tam, dentro * 0.98)
        return o.el(clase, t, tam, dentro, max(1, n), fuente=fuente, dentro=con_marca(t))[0]

    medio, _ = o.el("his-medio", d["medio"], 62 if not informe else 44, dentro, 1, fuente=fuente)
    fecha, _ = o.el("his-fecha-doc", d["fecha"], 40, dentro, 1, fuente=fuente)
    pie, _ = o.el("his-pie-doc", "Texto original, compuesto aquí", 40, dentro, 1, fuente=fuente)
    hoja = (f'<div class="his-cabeza">{medio}{fecha}</div>' + (parrafo("his-titular", titular, base_t) if titular else "")
            + (parrafo("his-parrafo", texto, base_x) if texto else "") + pie)
    giro = -1.1 if o.k % 2 else 0.9
    sitio = (90, 190, 900, 1120) if o.v else (((300 if o.k % 2 else 340)), 30, 1280, 880)
    ih = o.c.uid("hoja")
    capa = o.bloque(f'<div class="his-hoja {"his-informe" if informe else "his-periodico"}" id="{ih}" style="width:{ancho_hoja}px">{hoja}</div>',
                    *sitio, 5, alinea="center", medio=True)
    o.a_(f"#{ih}", f"y:{o.alto * 0.2:.0f},rotation:{giro * 4},opacity:0", f"y:0,rotation:{giro},opacity:1", 0, 0.6)
    o.a_(f"#{im}", 'backgroundSize:"0% 100%"', 'backgroundSize:"100% 100%"', min(1.1, o.dura * 0.35), 0.7, "power2.inOut")
    o.camara(f"#{capa} .his-columna", 1.0, 1.06, 0, -8)


def _original(o: Toma, src: str, extra: dict) -> None:
    """El documento de verdad, fotografiado: su frase queda resaltada en su sitio y se lee grande al lado."""
    d = o.d
    x, y, w, h = d["zona"]
    prop = extra["proporcion"](src)
    # Una ventana a todo lo ancho: el papel llega hasta los bordes y la cámara se acerca a la frase sin sacarla de ella.
    cx, cy, cw, ch = (90, 200, 900, 690) if o.v else (96, 60, 1000, 830)
    papel = cw / prop
    alto = min(ch, papel)
    mx, my = x + w / 2, y + h / 2
    sube = min(0, max(alto - papel, alto / 2 - my * papel))
    cerca = max(1.04, min(1.7, 1.88 * min(mx, 1 - mx) / w))
    marco = f"left:{cx}px;top:{cy + (ch - alto) / 2:.0f}px;width:{cw}px;height:{alto:.0f}px"
    dentro = f"top:{sube:.0f}px;height:{papel:.0f}px;transform-origin:{mx * 100:.1f}% {my * 100:.1f}%"
    img, _ = o.imagen(src, "contrast(1.05)", (0.5, 0.5))
    foto = o.capa(f'<div class="his-original" style="{marco}"><div class="his-pagina" style="{dentro}">{img}</div></div>', 4, "material")
    im = o.c.uid("m")
    resalte = o.capa(f'<div class="his-original his-sobre-original" style="{marco}"><div class="his-pagina" style="{dentro}"><i id="{im}" '
                     f'style="left:{x * 100:.1f}%;top:{y * 100:.1f}%;width:{w * 100:.1f}%;height:{h * 100:.1f}%"></i></div></div>', 5)
    for capa in (foto, resalte):
        o.a_(f"#{capa} .his-original", "y:60,opacity:0", "y:0,opacity:1", 0, 0.4)
        o.a_(f"#{capa} .his-pagina", "scale:1", f"scale:{cerca:.3f}", 0.2, min(1.6, o.dura * 0.45), "power2.inOut")
    o.a_(f"#{im}", 'scaleX:0,transformOrigin:"0% 50%"', "scaleX:1", min(1.0, o.dura * 0.3), 0.6, "power2.inOut")
    ancho = 860 if o.v else 640
    marca, i1 = o.el("his-cita-original", d["marca"], 68 if o.v else 62, ancho, 4 if o.v else 6)
    medio, i2 = o.el("his-credito", f"{d['medio']} · {d['fecha']}", 42, ancho, 2)
    if o.v:
        o.bloque(marca + medio, 80, 930, ancho, 360, 6)
    else:
        o.bloque(marca + medio, 1170, 120, ancho, 760, 6, medio=True, alinea="flex-start")
    o.suben([i1, i2], min(0.9, o.dura * 0.28))


def _rotulo(o: Toma, en_foto: bool, x: float, y: float, w: float, h: float, grande: int, abajo: bool, alinea: str | None = None) -> None:
    """La fecha y el lugar de una imagen, o que solo ilustra."""
    d = o.d
    if d.get("ilustra"):
        html, i = o.el("his-ilustra", "Imagen ilustrativa", 40, 520, 1)
        o.bloque(html, x, y, w, h, 7, "texto", abajo=abajo, alinea=alinea)
        o.suben([i], 0.2, y=14)
        return
    clase = f"his-rotulo-{o.letra['rotulo']}" if en_foto else "his-rotulo-suelo"
    fecha, i1 = o.el("his-fecha", d["fecha"], grande, w - 60, 1 if en_foto or o.v else 2, titulo=True)
    lugar, i2 = o.el("his-sitio", d["lugar"], 44 if en_foto else 48, w - 60, 2)
    o.bloque(f'<div class="his-rotulo {clase}">{fecha}{lugar}</div>', x, y, w, h, 7, abajo=abajo, alinea=alinea, medio=not abajo and not en_foto)
    o.suben([i1, i2], 0.12, 0.12, 30)


def foto(o: Toma, srcs: list[str], extra: dict) -> None:
    d, src, hueco = o.d, srcs[0], o.huecos[0]
    filtro, velo = o.tono(d.get("fecha"))
    forma = d.get("forma") or o.letra["fotos"][extra["fotos"] % 3]
    if forma == "partida" and d.get("ilustra"):
        forma = "plena"  # al lado va la fecha en grande, y no hay
    img, i = o.imagen(src, filtro, d.get("foco"), hueco)
    ida = 1 if extra["fotos"] % 2 else -1
    if forma == "plena":
        capa = o.capa(f'<div class="his-lleno">{img}<div class="{velo}"></div><div class="his-grano"></div><div class="his-vineta"></div></div>', 3, "material", hueco=hueco)
        o.entra(capa, media=True)
        o.camara(f"#{i}", *((1.04, 1.16) if ida > 0 else (1.16, 1.05)), x=14 * ida)
        if o.v:
            _rotulo(o, True, 80, 900, 840, 390, 110, True)
        else:
            _rotulo(o, True, 96, 480, 1100, 400, 104, True, "flex-start")
        return
    fondo = extra["borrosa"](src)
    o.suelo(detras=(fondo, hueco) if fondo else None)
    if forma == "copia":
        prop = extra["proporcion"](src)
        if d.get("ilustra"):  # sola, en el medio
            x, y, w, h = (90, 230, 900, 950) if o.v else (360, 60, 1200, 720)
        else:
            x, y, w, h = (90, 220, 900, 760) if o.v else (120 if ida < 0 else 760, 80, 1040, 790)
        aw, ah = (w, w / prop) if w / prop <= h else (h * prop, h)
        left, top = x + (w - aw) / 2, y + (h - ah) / 2
        ic = o.c.uid("copia")
        capa = o.capa(f'<div class="his-copia" id="{ic}" style="left:{left:.0f}px;top:{top:.0f}px;width:{aw:.0f}px;height:{ah:.0f}px">'
                      f'<div class="his-dentro">{img}<div class="{velo}"></div></div></div>', 4, "material", hueco=hueco)
        o.a_(f"#{ic}", f"y:-140,rotation:{7 * ida},scale:1.18,opacity:0", f"y:0,rotation:{1.6 * ida},scale:1,opacity:1", 0, 0.6)
        o.camara(f"#{i}", 1.03, 1.12)
        o.a_(f"#{capa}", "scale:1", "scale:1.035", 0, o.sale - o.t0, "none")
        if d.get("ilustra"):
            _rotulo(o, False, left, top + ah + 34, aw, 60, 120, False, "center")
        elif o.v:
            _rotulo(o, False, 80, 1030, 840, 260, 120, False)
        else:
            _rotulo(o, False, 1230 if ida < 0 else 96, 200, 590, 560, 130, False, "flex-start")
        return
    # partida: la foto llena un lado y la fecha, enorme, el otro.
    if o.v:
        marco = "left:0;top:0;width:1080px;height:1020px"
    else:
        marco = f"left:{0 if ida < 0 else 760}px;top:0;width:1160px;height:1080px"
    o.capa(f'<div class="his-mitad" style="{marco}">{img}<div class="{velo}"></div><div class="his-grano"></div></div>', 4, "material", hueco=hueco)
    o.camara(f"#{i}", 1.14, 1.04, y=8)
    if o.v:
        _rotulo(o, False, 80, 1040, 840, 250, 128, False)
    else:
        _rotulo(o, False, 1230 if ida < 0 else 96, 200, 600, 560, 150, False, "flex-start")


def clip(o: Toma, srcs: list[str], extra: dict) -> None:
    filtro, velo = o.tono(o.d.get("fecha"))
    vid = o.c.video(o.t0, o.sale, srcs[0], float(o.d.get("desde") or 0), o.z + 3, velocidad=float(o.d.get("velocidad") or 1),
                    filtro=filtro, style="inset:0", hueco=o.huecos[0])
    o.entra(vid, media=True)
    o.capa(f'<div class="{velo}"></div><div class="his-grano"></div><div class="his-vineta"></div>', 4)
    o.camara(f"#{vid} .his-clip", 1.0, 1.06)
    if o.v:
        _rotulo(o, True, 80, 900, 840, 390, 110, True)
    else:
        _rotulo(o, True, 96, 480, 1100, 400, 104, True, "flex-start")


def cifra(o: Toma, srcs: list[str], extra: dict) -> None:
    d = o.d
    serie = [(str(e), float(v)) for e, v in d["serie"]]
    sube = serie[-1][1] >= serie[0][1]
    o.suelo(detras=extra["detras"])
    gx, gy, gw, gh = (100, 850, 800, 330) if o.v else (930, 210, 850, 520)
    tope = max(v for _, v in serie)
    barras = len(serie) <= 5
    linea = f'<path class="his-base" d="M{gx - 20} {gy + gh}H{gx + gw + 20}"/>'
    letras, ids = [], []
    llega = min(2.0, o.dura * 0.5)

    def letra(texto: str, x: float, y: float, w: float, clase: str, tam: int, t: float) -> None:
        html, i = o.el(clase, texto, tam, w, 1)
        letras.append(f'<div class="his-suelta" style="left:{x:.0f}px;top:{y:.0f}px;width:{w:.0f}px">{html}</div>')
        ids.append((i, t))

    def numero(v: float) -> str:
        return f"{v:,.0f}" if v >= 1000 or v == int(v) else f"{v:g}"

    if barras:
        paso = gw / len(serie)
        for n, (e, v) in enumerate(serie):
            h = max(6, gh * v / tope)
            x, w = gx + paso * n + paso * 0.14, paso * 0.72
            i = o.c.uid("b")
            linea += (f'<rect id="{i}" class="{"his-barra-fin" if n == len(serie) - 1 else "his-barra"}" x="{x:.0f}" y="{gy + gh - h:.0f}" '
                      f'width="{w:.0f}" height="{h:.0f}"/>')
            t = 0.15 + (llega - 0.15) * n / len(serie)
            # `svgOrigin`, en las medidas del dibujo: crece desde el eje. Con `transform-origin`, GSAP cuenta desde la barra.
            o.a_(f"#{i}", f'scaleY:0,svgOrigin:"{x:.0f} {gy + gh}"', "scaleY:1", t, 0.6)
            letra(numero(v), gx + paso * n, gy + gh - h - 64, paso, "his-dato", 42, t + 0.25)
            letra(e, gx + paso * n, gy + gh + 16, paso, "his-eje", 40, 0.1)
    else:
        puntos = [(gx + gw * n / (len(serie) - 1), gy + gh - gh * v / tope) for n, (_, v) in enumerate(serie)]
        camino = "M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in puntos)
        ir, ic, ip = o.c.uid("linea"), o.c.uid("abre"), o.c.uid("fin")
        linea += (f'<clipPath id="{ic}-c"><rect id="{ic}" x="{gx}" y="{gy - 60}" width="{gw}" height="{gh + 60}"/></clipPath>'
                  f'<path class="his-area" clip-path="url(#{ic}-c)" d="{camino}L{gx + gw} {gy + gh}L{gx} {gy + gh}Z"/>'
                  f'<path class="his-linea" id="{ir}" pathLength="1" d="{camino}"/>'
                  f'<circle class="his-pin" id="{ip}" cx="{puntos[-1][0]:.0f}" cy="{puntos[-1][1]:.0f}" r="17"/>')
        o.a_(f"#{ir}", "strokeDashoffset:1.05", "strokeDashoffset:0", 0.15, llega, "power1.inOut")
        o.a_(f"#{ic}", f'scaleX:0,svgOrigin:"{gx} {gy}"', "scaleX:1", 0.15, llega, "power1.inOut")
        o.a_(f"#{ip}", f'scale:0,svgOrigin:"{puntos[-1][0]:.0f} {puntos[-1][1]:.0f}"', "scale:1", 0.1 + llega, 0.4, "back.out(2.5)")
        alto = max(range(len(serie)), key=lambda n: serie[n][1])
        # Los dos extremos y, si está en medio, el punto más alto.
        for n in sorted({0, alto, len(serie) - 1}):
            x, y = puntos[n]
            w = 190
            sx = min(max(x - w / 2, gx - 40), gx + gw - w + 40)
            t = 0.15 + llega * n / (len(serie) - 1)
            letra(numero(serie[n][1]), sx, y - 74 if y - 74 > gy - 90 else y + 24, w, "his-dato", 42, t)
            if n in (0, len(serie) - 1) or gw / (len(serie) - 1) * min(n, len(serie) - 1 - n) > 170:
                letra(serie[n][0], sx, gy + gh + 16, w, "his-eje", 40, 0.1)
    o.capa(f'<svg viewBox="0 0 {o.ancho} {o.alto}">{linea}</svg>', 3)
    o.capa("".join(letras), 4, "tarjeta")
    for i, t in ids:
        o.suben([i], t, y=16)
    ancho = 860 if o.v else 760
    valor, iv = o.el("his-valor", d["valor"], 230 if o.v else 190, ancho, 1 if o.v else 2, titulo=True)
    que, iq = o.el("his-que", d["que"], 56 if o.v else 54, ancho, 3 if o.v else 4)
    flecha = f'<svg class="his-flecha" viewBox="0 0 60 60"><path d="{"M8 48L48 12M20 12H48V40" if sube else "M8 12L48 48M20 48H48V20"}"/></svg>'
    fuente, i3 = o.el("his-credito", o.fuente(), 40, ancho, 2) if o.fuente() else ("", None)
    html = f"{flecha}{valor}{que}{fuente}"
    capa = o.bloque(html, 80 if o.v else 96, 220 if o.v else 120, ancho, 480 if o.v else 740, 5, alinea="flex-start", medio=not o.v)
    o.a_(f"#{iv}", f"y:{70 if sube else -70},opacity:0", "y:0,opacity:1", 0.05, 0.55)
    o.suben([iq] + ([i3] if i3 else []), 0.2)
    o.camara(f"#{capa} .his-columna", 1.0, 1.025)


def comparacion(o: Toma, srcs: list[str], extra: dict) -> None:
    """Antes y ahora: el antes llena el cuadro y el ahora entra a su lado, a media frase."""
    cambia = max(0.9, o.dura * 0.42)
    for n, (k, src) in enumerate(zip(("antes", "ahora"), srcs)):
        lado = o.d[k]
        filtro, velo = o.tono(lado["rotulo"]) if n == 0 else ("saturate(0.95) contrast(1.05)", "his-velo-natural")
        img, i = o.imagen(src, filtro, hueco=o.huecos[n])
        im = o.c.uid("lado")
        if o.v:
            marco = f"left:0;top:{n * 660}px;width:1080px;height:{660 if n == 0 else 1260}px"
        else:
            marco = f"left:{n * 960}px;top:0;width:960px;height:1080px"
        capa = o.capa(f'<div class="his-mitad" id="{im}" style="{marco}">{img}<div class="{velo}"></div><div class="his-grano"></div></div>', 3 + n, "material",
                      hueco=o.huecos[n])
        if n == 0:
            o.entra(capa, media=True)
            entero = f"width:{o.ancho},height:{o.alto}"
            o.a_(f"#{im}", entero, "width:1080,height:660" if o.v else "width:960,height:1080", cambia, 0.7, "power3.inOut")
        else:
            o.a_(f"#{im}", f"{'y' if o.v else 'x'}:{1260 if o.v else 960}", f"{'y' if o.v else 'x'}:0", cambia, 0.7, "power3.inOut")
        o.camara(f"#{i}", 1.03, 1.12)
        html, it = o.el("his-etiqueta", lado["rotulo"], 54 if o.v else 52, 700, 1, titulo=True)
        if o.v:
            o.bloque(html, 80, 510 if n == 0 else 1160, 760, 110, 7, "texto", abajo=True, alinea="flex-start")
        else:
            o.bloque(html, 96 if n == 0 else 1030, 770, 760, 110, 7, "texto", abajo=True, alinea="flex-start")
        o.suben([it], 0.3 if n == 0 else cambia + 0.45, y=26)
    linea = o.c.uid("corte")
    o.capa(f'<div class="his-corte" id="{linea}" style="{"left:0;top:654px;width:1080px;height:12px" if o.v else "left:954px;top:0;width:12px;height:1080px"}"></div>', 6)
    o.a_(f"#{linea}", f"{'y' if o.v else 'x'}:{1270 if o.v else 970}", f"{'y' if o.v else 'x'}:0", cambia, 0.7, "power3.inOut")


def frase(o: Toma, srcs: list[str], extra: dict) -> None:
    """Una cita, con quién la dijo, o la idea que queda: esta va en papel, al revés que lo demás. Las dos, sobre una foto de la
    historia por la que la cámara sigue pasando: apagada detrás de la cita, impresa en el papel de la idea."""
    d = o.d
    cita = bool(d.get("de"))
    o.suelo("fondo" if cita else "papel", extra["escena"], nitida=True)
    ancho = 860 if o.v else 1480
    texto, i = o.el("his-frase" if cita else "his-idea", d["texto"], 164 if o.v else 150, ancho, 6 if o.v else 3, titulo=True)
    html, ids = texto, [i]
    if cita:
        de, i2 = o.el("his-credito", d["de"], 46 if o.v else 44, ancho, 2)
        html = f'<div class="his-comillas" aria-hidden="true"></div>{texto}{de}'
        ids.append(i2)
    else:
        html = f'<div class="his-barra-idea"></div>{texto}'
    capa = o.bloque(html, 80 if o.v else 220, 230 if o.v else 90, ancho, 1060 if o.v else 800, 5, medio=True)
    o.a_(f"#{i}", f'y:60,opacity:0,clipPath:"inset(0% 0% 100% 0%)"', 'y:0,opacity:1,clipPath:"inset(-20% -10% -20% -10%)"', 0, 0.7)
    o.suben(ids[1:], 0.35)
    o.camara(f"#{capa} .his-columna", 1.0, 1.08)


DIBUJA = {"capitulo": capitulo, "mapa": mapa, "ano": ano, "documento": documento, "foto": foto, "clip": clip, "cifra": cifra,
          "comparacion": comparacion, "frase": frase}
NOMBRES = {"capitulo": "Capítulo", "mapa": "Mapa", "ano": "Año", "documento": "Documento", "foto": "Foto", "clip": "Clip",
           "cifra": "Cifra", "comparacion": "Antes y ahora", "frase": "Frase"}


# ---------------------------------------------------------------------------------------------------- los subtítulos y el sonido


def estilo_de_subtitulos(a: dict) -> dict:
    """El estilo que mide `grupos_de_lineas` (subtitulos.py): la letra de los textos de esta historia."""
    return {"palabras": 5, "archivo": aspecto.FUENTES[aspecto.LETRAS[a["letra"]]["texto"]][0], "tam_v": 0.056, "tam_h": 0.031, "lados": 80,
            "punto": False}


def se_lee(momentos_t: list[dict], ini: float, dicho: str) -> bool:
    """Si lo que se dice ya está escrito en grande: sobre una frase, su subtítulo la repetiría."""
    m = next((m for m in momentos_t if m["t0"] - CUADRO <= ini < m["t1"]), None)
    return bool(m and "frase" in m and contiene(partes_de(m)["texto"], dicho))


def sin_sueltas(lineas: list, a: dict, tam: int, ancho: float) -> list:
    """Una palabra no se queda sola en su línea: se lleva la última de la de antes, si es la misma frase y caben."""
    mide = _medidor(aspecto.LETRAS[a["letra"]]["texto"], tam)
    lineas = [list(g) for g in lineas]
    for antes, sola in zip(lineas, lineas[1:]):
        if len(sola) == 1 and len(antes) > 2 and sola[0][0] - antes[-1][1] <= RESPIRO and not re.search(r"[.,;:?!…»]$", antes[-1][2]) \
                and mide(f"{antes[-1][2]} {sola[0][2]}") <= ancho:
            sola.insert(0, antes.pop())
    return lineas


def subtitulos(c: Comp, a: dict, lineas: list, formato: str, momentos_t: list[dict] = ()) -> None:
    """Cada línea, en su placa del color de la historia: se lee igual sobre una foto, sobre un papel y mientras barre el acento."""
    ancho, _ = FORMATOS[formato]
    v = formato == "vertical"
    e = estilo_de_subtitulos(a)
    tam = round(ancho * e["tam_v" if v else "tam_h"])
    em = aspecto.FUENTES[aspecto.LETRAS[a["letra"]]["texto"]][1]
    vistas = [palabras_vistas(g, punto=False) for g in sin_sueltas(lineas, a, tam, ancho - 2 * e["lados"])]
    vistas = [ps for ps in vistas if ps[-1][1] - ps[0][0] >= CUADRO and not se_lee(momentos_t, ps[0][0], " ".join(t for _, _, t in ps))]
    for palabras, luego in zip(vistas, [*vistas[1:], None]):
        partes = []
        for ini, fin, t in palabras:
            w = c.uid("w")
            partes.append(f'<span class="w" id="{w}">{esc(t)}</span>')
            c.at(f'tl.set("#{w}",{{className:"w on"}},{fr(ini):.4f});')
            c.at(f'tl.set("#{w}",{{className:"w"}},{fr(fin):.4f});')
        empieza, acaba = palabras[0][0], palabras[-1][1]
        # Entre dos líneas seguidas la placa no se apaga: parpadearía.
        if luego and 0 < luego[0][0] - acaba <= RESPIRO:
            acaba = luego[0][0]
        c.clip(empieza, acaba,
               f'<div class="his-pie-video" style="bottom:{500 if v else 64}px"><div class="his-subtitulo" style="font-size:{tam}px"{caja(ancho - 2 * e["lados"], tam, em)}>{" ".join(partes)}</div></div>',
               90000, pieza="subtitulo", style="inset:0")


# Lo que suena con cada tratamiento: (cuánto después de entrar, efecto, volumen).
SUENA = {
    "capitulo": ((0.0, "impact_1", 0.20), (0.0, "subtone_1", 0.12)),
    "mapa": ((0.0, "swish_1", 0.10),),
    "ano": ((0.0, "clicktrain_1", 0.10),),
    "documento": ((0.0, "swish_1", 0.10), (1.1, "tick_1", 0.10)),
    "foto": ((0.0, "click_1", 0.12),),
    "clip": ((0.0, "swish_1", 0.06),),
    "comparacion": ((0.0, "click_1", 0.10),),
    "frase": ((0.0, "subtone_1", 0.10),),
}


def cues_de(momentos_t: list[dict]) -> list[tuple[float, str, float]]:
    """Los efectos de la historia, en (segundo, nombre, ganancia). Los usan la mezcla y las pistas del Editor."""
    cues = [(0.0, "subboom_1", 0.16)]
    for m in momentos_t:
        t, t0 = tratamiento_de(m), m["t0"]
        d = partes_de(m)
        cues += [(t0 + despues, nombre, g) for despues, nombre, g in SUENA.get(t, ())]
        if t == "cifra":
            sube = d["serie"][-1][1] >= d["serie"][0][1]
            cues.append((t0, "riser_1", 0.07) if sube else (t0 + 0.3, "subboom_1", 0.18))
        if t == "mapa":
            cues += [(t0 + 0.2 + 0.5 * n, "tick_1", 0.09) for n in range(len(d["lugares"]))]
        if t == "comparacion":
            cues.append((t0 + max(0.9, (m["t1"] - t0) * 0.42), "swish_1", 0.10))
    return sorted(cues, key=lambda q: q[0])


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
    destino = proyecto / "public" / "material" / f"m{k + 1}-{j + 1}-{p.name}"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.unlink(missing_ok=True)
    try:
        os.link(p, destino)
    except OSError:
        shutil.copy2(p, destino)
    return f"material/{destino.name}"


def borrosa(proyecto: Path, src: str, formato: str) -> str | None:
    """Una imagen de public/ ya desenfocada, a un octavo del cuadro: estirada se ve suave, y no hay un desenfoque que
    calcular en cada cuadro (lo hacía tardar el doble). None si la imagen no se puede leer."""
    ancho, alto = (n // 8 for n in FORMATOS[formato])
    nombre = f"material/fondo-{formato}-{hashlib.sha1(src.encode()).hexdigest()[:8]}.jpg"
    destino = proyecto / "public" / nombre
    destino.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(proyecto / "public" / src), "-frames:v", "1", "-vf",
                        f"scale={ancho}:{alto}:force_original_aspect_ratio=increase,crop={ancho}:{alto},gblur=sigma=4,hue=s=0.4",
                        "-q:v", "2", str(destino)], capture_output=True)
    return nombre if r.returncode == 0 and destino.exists() else None


def armar(momentos_t: list[dict], archivos: list[list], proyecto: Path, formato: str, a: dict, hechos: dict, total: float,
          subs: list | None = None, sonido: dict | None = None, titulo: str = "") -> dict:
    """La edición entera: `src/edicion.json`. `archivos[k]` son los del momento k, en el orden de `archivos_de`."""
    proyecto = Path(proyecto).resolve()
    ancho, alto = FORMATOS[formato]
    # `editables`: la plantilla funde lo que el Editor cambia en las letras y los subtítulos (`public/edicion.json`).
    c = Comp(max([m["t1"] for m in momentos_t] + [total]), ancho, alto, cid="his", editables=True)
    c.css.append(aspecto.css(a))
    capitulos = sum("capitulo" in m for m in momentos_t)
    van = {"fotos": 0, "capitulo": 0, "ano_antes": None}
    materiales = [[material_public(proyecto, f, k, j) for j, f in enumerate(archivos[k] if k < len(archivos) else [])]
                  for k in range(len(momentos_t))]
    # La foto de un documento no: su frase está marcada en un sitio de ese papel, y en otro señalaría lo que no es.
    sueltos = [{**m, "material": [] if tratamiento_de(m) == "documento" else archivos_de(m)} for m in momentos_t]
    con, c.huecos = con_huecos(proyecto, sueltos, lambda m: m.get("palabra") or m.get("t") or 0, es_local, archivos)
    en_documento = {i["foto"] for m in momentos_t if tratamiento_de(m) == "documento" for i in archivos_de(m)}
    for h in c.huecos.values():
        if h["ref"] in en_documento:
            h["sigue"] = True
    huecos = [[i.get("hueco") for i in con[k]] for k in range(len(momentos_t))]
    fondos: dict[str, str | None] = {}
    for k, m in enumerate(momentos_t):
        t = tratamiento_de(m)
        # Lo de antes sigue debajo mientras el siguiente lo tapa.
        ultimo = k + 1 == len(momentos_t)
        sale = c.dur if ultimo else min(c.dur, m["t1"] + BARRE + SIGUE + 2 * CUADRO)
        srcs = materiales[k]
        # La imagen más cercana, antes o después: la del fondo de un dibujo.
        cual = next((j for j in sorted(range(len(momentos_t)), key=lambda j: (abs(j - k), j))
                       if j != k and materiales[j] and "foto" in momentos_t[j]), None)
        detras = None if cual is None else materiales[cual][0]
        if detras not in fondos:
            fondos[detras] = borrosa(proyecto, detras, formato) if detras else None
        # Detrás de una frase: la más cercana; en la que cierra, la del arranque, que la historia acaba donde empezó.
        primera = next((j for j, q in enumerate(momentos_t) if "foto" in q), None)
        suya = primera if ultimo and primera not in (None, k - 1) else cual
        o = Toma(c, a, formato, k, m, m["t0"], m["t1"], sale, hechos, huecos[k])
        if t == "capitulo":
            van["capitulo"] += 1
        c.escena(f"{k + 1} · {NOMBRES[t]}", m["t0"], m["t1"])
        DIBUJA[t](o, srcs, {**van, "capitulos": capitulos, "detras": (fondos[detras], huecos[cual][0]) if fondos[detras] else None,
                           "escena": None if suya is None else (materiales[suya][0], huecos[suya][0]),
                           "proporcion": lambda s: proporcion(proyecto, s),
                           "borrosa": lambda s: borrosa(proyecto, s, formato)})
        van["fotos"] += t == "foto"
        if t == "ano":
            van["ano_antes"] = o.d["ano"]
    subtitulos(c, a, subs or [], formato, momentos_t)
    # Comp.write escribe relativo a la raíz del proyecto.
    antes = Path.cwd()
    os.chdir(proyecto)
    try:
        c.write("src/edicion.json", tokens="public/assets/historia/tokens.css", audio="sonido.wav", title=titulo or "Historia real", sonido=sonido)
    finally:
        os.chdir(antes)
    return {"capas": c.els, "videos": c.vids}


__all__ = ["armar", "archivos_de", "cues_de", "estilo_de_subtitulos"]
