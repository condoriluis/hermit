"""expediente.py — de los momentos de un caso, ya con sus segundos, a la edición entera (`src/edicion.json`).

Todo pasa sobre una misma mesa de trabajo que no se corta en todo el video: cada momento deja sus papeles más allá y la
cámara va hasta ellos. El agente dice qué se ve en cada palabra; aquí se decide dónde va cada cosa en cada formato, cómo
llega y qué suena. Lo mismo de entrada da siempre el mismo video.

    armar(momentos_t, archivos, proyecto, formato, datos, total, subs, sonido)   →  src/edicion.json
    cues_de(momentos_t)                                                                  →  los efectos, con su segundo

Cada momento son capas del contrato (`video-base/scripts/comp.py`): los papeles y los dibujos, que son adornos; las fotos y los
clips, cada uno su material; y las letras, siempre en capas editables con la caja donde caben (`data-caja`). Las de un momento
llegan y se van juntas (`Toma.capa`). El tablero es uno solo: cada vez que vuelve trae lo que ya tenía y suma lo nuevo.
"""
import math
import os
import random
import re
import shutil
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(AQUI))  # al final: caso.py importa este
sys.path.append(str(SKILL / "scripts"))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
from bancos import es_local  # noqa: E402
from comp import FPS, Comp, esc, fr  # noqa: E402
from declaracion import caja, con_huecos, marca_de  # noqa: E402
from dibujos import dibujo  # noqa: E402
from hechos import contiene  # noqa: E402
from mapas import ZONA_PLANTA, Calles, Paises, Planta, camino, tramo  # noqa: E402
from medidas import mide, parte  # noqa: E402
from revisar import FORMATOS, RESERVADO, archivos_de, partes_de, reloj_de, tratamiento_de  # noqa: E402

CUADRO = 1 / FPS
# Lo que tarda la cámara de un momento al siguiente.
PASO = 15 * CUADRO
VIAJE = "power3.inOut"
# La letra más chica de un cuadro, en px.
MINIMA = 40
# Por dónde sigue la mesa en cada paso: nunca se vuelve por donde se vino.
RUMBO = ((1, 0), (0, 1), (1, 0), (0, -1))
# Cada cuánto se repite la superficie de la mesa.
LOSA = 960
ALTURA = {"titulo": None, "texto": 1.24, "prensa": 1.16, "maquina": 1.24}
FAMILIA = {"prensa": aspecto.PRENSA, "maquina": aspecto.MAQUINA}

# Los letreros que pone el estilo, en el idioma del video.
LETREROS = {
    "es": {"sin_confirmar": "Sin confirmar", "croquis": "Croquis sin escala", "compuesto": "Recreación con su texto original",
           "teoria": "Teoría {} de {}", "favor": "A favor", "contra": "En contra", "ilustra": "Imagen ilustrativa", "prueba": "Prueba",
           "abierto": "Sigue abierto", "capitulo": "Capítulo {}", "pagina": "Página {} de {}",
           "víctima": "Víctima", "desaparecida": "Desaparición", "testigo": "Testigo", "persona de interés": "Persona de interés",
           "sospechoso": "Bajo sospecha", "acusado": "Acusación formal", "condenado": "Con condena", "absuelto": "Absolución",
           "investigador": "Investigación"},
    "en": {"sin_confirmar": "Unconfirmed", "croquis": "Sketch, not to scale", "compuesto": "Recreated with its original text",
           "teoria": "Theory {} of {}", "favor": "For", "contra": "Against", "ilustra": "Illustrative image", "prueba": "Evidence",
           "abierto": "Still open", "capitulo": "Chapter {}", "pagina": "Page {} of {}",
           "víctima": "Victim", "desaparecida": "Missing", "testigo": "Witness", "persona de interés": "Person of interest",
           "sospechoso": "Suspected", "acusado": "Charged", "condenado": "Convicted", "absuelto": "Acquitted", "investigador": "Investigator"},
}


def renglones(texto: str, fuente: str, tam: float, ancho: float) -> int:
    """Los renglones en que parte con esa letra; 99 si una palabra sola no entra."""
    nombre = aspecto.FUENTES[fuente][2]
    van = parte(texto, ancho * 0.97, tam, nombre)
    return 99 if any(mide(r, tam, nombre) > ancho for r in van) else max(1, len(van))


def letra_que_cabe(texto: str, fuente: str, tam: int, ancho: float, caben: int) -> int:
    """La letra del estilo o, si no entra en sus renglones, la más grande que sí, sin bajar de `MINIMA` salvo por una palabra
    que sola no quepa."""
    while tam > MINIMA and renglones(texto, fuente, tam, ancho) > caben:
        tam -= 2
    while tam > 24 and renglones(texto, fuente, tam, ancho) == 99:
        tam -= 2
    return tam


class Toma:
    """Un momento mientras se arma: su tramo, su altura en la pila y lo que se repite en todos los tratamientos."""

    def __init__(self, c: Comp, a: dict, formato: str, k: int, m: dict, sale: float, ultimo: bool, huecos: list, rotulos: dict):
        self.c, self.k, self.m, self.d, self.r = c, k, m, partes_de(m), rotulos
        self.a, self.epoca = a, aspecto.EPOCAS[a["epoca"]]
        self.ancho, self.alto = FORMATOS[formato]
        self.v = formato == "vertical"
        self.t0, self.t1, self.sale, self.ultimo = fr(m["t0"]), fr(m["t1"]), fr(sale), ultimo
        self.dura = self.t1 - self.t0
        self.z = 10 + k * 10
        self.huecos = huecos or [None]
        self.azar = random.Random(f"{k}-{m.get('palabra')}")
        # Dónde se pone lo de este momento: lejos de los bordes, de los subtítulos y de lo que la red tapa.
        self.zona = (90, 200, 900, 1080) if self.v else (96, 54, 1728, 820)

    @property
    def llega(self) -> float:
        """Cuándo se empieza a contar: con la cámara ya casi quieta."""
        return PASO * 0.7 if self.k else 0.1

    # ---- las letras

    def el(self, clase: str, texto: str, tam: int, ancho: float, caben: int = 1, letra: str = "texto", dentro: str | None = None,
           estilo: str = "") -> tuple[str, str, int]:
        """Un texto con su caja: (su HTML, su id, lo que mide de alto)."""
        fuente = FAMILIA.get(letra) or self.epoca[letra]
        mayus = letra == "titulo" and self.epoca["mayus"]
        visto = texto.upper() if mayus else texto
        va = letra_que_cabe(visto, fuente, tam, ancho, caben)
        n = renglones(visto, fuente, va, ancho)
        i = self.c.uid("t")
        html = (f'<div class="exp-l-{letra}{" exp-mayus" if mayus else ""} {clase}" id="{i}" style="font-size:{va}px;max-width:{round(ancho)}px;{estilo}"'
                f'{caja(ancho, tam, aspecto.FUENTES[fuente][1], caben)}>{dentro or esc(texto)}</div>')
        return html, i, math.ceil((1 if n == 99 else n) * va * (ALTURA[letra] or self.epoca["alto"]))

    def chapa(self, texto: str, clase: str = "", tam: int = 42, ancho: float = 520) -> tuple[str, str, int]:
        """Un letrero corto del estilo, en su cinta."""
        return self.el(f"exp-chapa {clase}", texto, tam, ancho, 1, "maquina")

    def giro(self, k: float = 1) -> float:
        return round(self.azar.uniform(0.35, 1) * self.azar.choice((-1, 1)) * self.epoca["gira"] * k, 2)

    # ---- las capas

    def capa(self, html: str, z: int, sitio: tuple | None = None, pieza: str = "tarjeta", hueco: str | None = None) -> str:
        """Una capa en su `sitio` (x, y, ancho, alto), que llega y se va con las demás del momento."""
        estilo = "inset:0" if sitio is None else "left:{:.0f}px;top:{:.0f}px;width:{:.0f}px;height:{:.0f}px".format(*sitio)
        capa = self.c.clip(self.t0, self.sale, html, self.z + z, pieza=pieza, style=estilo, hueco=hueco)
        self.viaja(capa)
        return capa

    def viaja(self, capa: str) -> None:
        if self.k:
            x, y = self.hacia(self.k)
            self.c.at(f'tl.fromTo("#{capa}",{{x:{x},y:{y}}},{{x:0,y:0,duration:{PASO:.4f},ease:"{VIAJE}"}},{self.t0:.4f});')
        if not self.ultimo:
            x, y = self.hacia(self.k + 1)
            # Se apaga al salir del cuadro (`opacity` va de 12 a 0): así el Editor sabe que es la salida y la corre con el fin.
            self.c.at(f'tl.fromTo("#{capa}",{{x:0,y:0,opacity:12}},{{x:{-x},y:{-y},opacity:0,duration:{PASO:.4f},ease:"{VIAJE}",immediateRender:false}},{self.t1:.4f});')

    def hacia(self, k: int) -> tuple[int, int]:
        x, y = RUMBO[(k - 1) % len(RUMBO)]
        return x * self.ancho, y * self.alto

    def dibuja(self, svg: str, z: int, clase: str = "", dentro: tuple | None = None) -> str:
        """Un dibujo a todo el cuadro, o del tamaño de su hoja."""
        w, h = dentro[2:] if dentro else (self.ancho, self.alto)
        return self.capa(f'<svg class="{clase}" viewBox="0 0 {w:.0f} {h:.0f}">{svg}</svg>', z, dentro, "adorno")

    # ---- el movimiento

    def a_(self, sel: str, desde: str, hasta: str, t: float, dura: float, curva: str = "power3.out") -> None:
        t = min(t, max(0.0, self.dura - 0.4))
        dura = max(CUADRO, min(dura, self.sale - self.t0 - t))
        self.c.at(f'tl.fromTo("{sel}",{{{desde}}},{{{hasta},duration:{dura:.4f},ease:"{curva}"}},{self.t0 + t:.4f});')

    def sale_(self, ids: list[str], t: float, paso: float = 0.14, y: int = 26) -> None:
        for n, i in enumerate(ids):
            self.a_(f"#{i}", f"y:{y},opacity:0", "y:0,opacity:1", t + n * paso, 0.45)

    def traza(self, i: str, t: float, dura: float, curva: str = "power1.inOut") -> None:
        self.a_(f"#{i}", "strokeDashoffset:1.02", "strokeDashoffset:0", t, dura, curva)

    def cae(self, i: str, t: float, gira: float = 0) -> None:
        self.a_(f"#{i}", f"scale:1.22,rotation:{gira * 2.4},opacity:0", f"scale:1,rotation:{gira},opacity:1", t, 0.42, "back.out(1.3)")

    def respira(self, sel: str, hasta: float = 1.03) -> None:
        """La cámara, que no para mientras dura el momento."""
        self.a_(sel, "scale:1", f"scale:{hasta}", 0, self.sale - self.t0, "none")


def marcado(texto: str, marca: str | None, clase: str, i: str) -> str:
    """`texto` con su `marca` dentro de un `<span>`, y lo reservado, tachado."""
    n = texto.find(marca) if marca else -1

    def suelto(s: str) -> str:
        return esc(s).replace(esc(RESERVADO), '<i class="exp-tachado"></i>')

    if n < 0:
        return suelto(texto)
    a, z = texto[:n], texto[n + len(marca):]
    entre = lambda s: f"<span>{suelto(s.strip())}</span>" if s.strip() else ""
    return (entre(a) + (" " if a[-1:].isspace() else "") + f'<span class="{clase}" id="{i}">{suelto(marca)}</span>'
            + (" " if z[:1].isspace() else "") + entre(z))


def rasgado(w: float, h: float, azar: random.Random, lados: str = "abajo") -> str:
    """El contorno de un papel arrancado."""
    salto = lambda: azar.uniform(-7, 7)
    arriba = [(x, max(0, 9 + salto())) for x in range(0, round(w), 34)] if "arriba" in lados else [(0, 0)]
    abajo = [(x, h - 10 + salto()) for x in range(round(w), 0, -34)] if "abajo" in lados else [(w, h)]
    return camino([*arriba, (w, 0 if "arriba" not in lados else 8), *abajo, (0, h - 6)]) + "Z"


def papel(o: Toma, sitio: tuple, z: int, giro: float = 0, clase: str = "", lados: str = "", detras: bool = False, pin: bool = True) -> str:
    """Una hoja sobre la mesa, con su sombra. Las letras van en otra capa, con el mismo giro."""
    x, y, w, h = sitio
    d = rasgado(w, h, o.azar, lados) if lados else f"M0 0H{w:.0f}V{h:.0f}H0Z"
    otra = f'<path class="exp-papel exp-otra" transform="rotate({-giro * 2 - 1.2:.1f} {w / 2:.0f} {h / 2:.0f})" d="{d}"/>' if detras else ""
    return o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)"><svg viewBox="0 0 {w:.0f} {h:.0f}">'
                  f'<path class="exp-sombra" transform="translate(10 18)" d="{d}"/>{otra}<path class="exp-papel {clase}" d="{d}"/></svg>'
                  f'{prende(o, w) if pin else ""}</div>', z, sitio, "adorno")


def prende(o: Toma, w: float, al: float = 0.5) -> str:
    """Con qué está sujeta una hoja: lo dice la época."""
    que = o.epoca["prende"]
    if que == "clip":  # muerde la hoja: en su esquina, donde no llega el texto
        al = 0.94
    return "" if que == "nada" else f'<i class="exp-p-{que}" style="left:{w * al:.0f}px"></i>'


def columna(html: str, giro: float = 0, clase: str = "") -> str:
    return f'<div class="exp-gira" style="transform:rotate({giro}deg)"><div class="exp-columna {clase}">{html}</div></div>'


# ---------------------------------------------------------------------------------------------------------- los tratamientos


def hora(o: Toma, srcs: list, van: dict) -> None:
    """El reloj corre y se para en la hora."""
    h, mi = reloj_de(o.d["hora"])
    cx, cy, r = (540, 460, 250) if o.v else (500, 462, 330)
    manos = [o.c.uid("mano") for _ in range(2)]
    ticks = "".join(f'<path class="{"exp-tick-gordo" if k % 5 == 0 else "exp-tick"}" transform="rotate({k * 6} {cx} {cy})" '
                    f'd="M{cx} {cy - r + 16}v{34 if k % 5 == 0 else 15}"/>' for k in range(60))
    fin_m, fin_h = mi * 6, (h % 12) * 30 + mi / 2
    # Lo que falta para la hora, en el borde: se cierra a la vez que las manecillas.
    arco = o.c.uid("arco")
    capa = o.dibuja(f'<circle class="exp-esfera" cx="{cx}" cy="{cy}" r="{r}"/>{ticks}'
             f'<circle class="exp-arco" id="{arco}" cx="{cx}" cy="{cy}" r="{r + 16}" pathLength="1" transform="rotate(-90 {cx} {cy})"/>'
             f'<path class="exp-mano-h" id="{manos[0]}" d="M{cx} {cy + 34}V{cy - r * 0.52:.0f}"/>'
             f'<path class="exp-mano-m" id="{manos[1]}" d="M{cx} {cy + 44}V{cy - r * 0.8:.0f}"/><circle class="exp-eje" cx="{cx}" cy="{cy}" r="15"/>', 2)
    para = min(1.5, o.dura * 0.42)
    for i, fin, vueltas in ((manos[0], fin_h, 50), (manos[1], fin_m, 600)):
        o.a_(f"#{i}", f'rotation:{fin - vueltas},svgOrigin:"{cx} {cy}"', f"rotation:{fin}", 0, para, "power2.out")
    o.traza(arco, 0, para, "power2.out")
    ancho = 840 if o.v else 860
    piezas = [o.el("", o.d["dia"], 50, ancho, 1)] if o.d.get("dia") else []
    piezas.append(o.el("exp-gran-hora", str(o.d["hora"]), 230 if o.v else 260, ancho, 1, "titulo"))
    piezas.append(o.el("", o.d["que"], 60, ancho, 3))
    o.capa(columna("".join(p[0] for p in piezas), clase="" if o.v else "exp-medio"), 3, (120, 745, ancho, 540) if o.v else (930, 60, ancho, 800))
    if o.v:
        o.c.css.append(f"#{o.c.els[-1]['id']} .exp-columna{{align-items:center;text-align:center}}")
    o.sale_([p[1] for p in piezas], 0.12)
    o.respira(f"#{capa} svg", 1.025)


def mapa(o: Toma, srcs: list, van: dict) -> None:
    """La hoja del mapa, con las paradas en el orden en que pasaron y a qué hora."""
    d, paradas = o.d, o.d["paradas"]
    x, y, w, h = hoja = (60, 200, 960, 1090) if o.v else (96, 50, 1728, 830)
    arriba = 170 if d.get("titulo") else 30
    zona = (150, arriba + 90, w - 300, h - arriba - 260) if o.v else (260, arriba + 40, w - 520, h - arriba - 160)
    calle = "x" in paradas[0]
    obstaculos: list[tuple] = [(0, h - 84, 480, 84)]
    calles_letras = []
    if calle:
        m = Calles(zona)
        fondo = "".join(f'<path class="exp-agua" d="{camino([m.punto(p) for p in a])}Z"/>' for a in d.get("agua") or [])
        vias = [(c, [m.punto(p) for p in c["puntos"]]) for c in d.get("calles") or []]
        for clase in ("exp-borde-calle", "exp-calle"):
            fondo += "".join(f'<path class="{clase}{" exp-ancha" if c.get("ancha") else ""}" d="{camino(ps)}"/>' for c, ps in vias)
        for c, ps in vias:
            if c.get("nombre") and (sitio := _al_lado(ps, [m.punto(p) for p in paradas], w, h, arriba, mide(c["nombre"], 40, aspecto.FUENTES[o.epoca["texto"]][2]) + 40)):
                calles_letras.append((c["nombre"], *sitio))
    else:
        m = Paises(paradas, w, h, zona)
        fondo = f'<rect class="exp-agua" width="{w}" height="{h}"/><path class="exp-tierra" d="{m.tierra}"/>'
    ps = [m.punto(p) for p in paradas]
    con_ruta = d.get("ruta", True) and len(ps) > 1
    cada = min(1.1, (o.dura - o.llega - 0.7) / max(1, len(ps) - 1))
    llegan = [o.llega + n * cada for n in range(len(ps))]
    ruta = ""
    for n, (a, b) in enumerate(zip(ps, ps[1:]) if con_ruta else ()):
        i, segura = o.c.uid("r"), paradas[n + 1].get("seguro", True)
        ruta += (f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{w}" height="{h}"><path class="exp-mascara" id="{i}" pathLength="1" d="{tramo(a, b)}"/></mask>'
                 f'<path class="exp-ruta{"" if segura else " exp-duda"}" mask="url(#{i}-m)" d="{tramo(a, b)}"/>')
        o.traza(i, llegan[n] + 0.15, cada)
    marcas = [o.c.uid("p") for _ in ps]
    pines = "".join(f'<g id="{i}"><circle class="exp-halo" cx="{a:.0f}" cy="{b:.0f}" r="34"/><circle class="exp-pin{"" if p.get("seguro", True) else " exp-pin-duda"}" cx="{a:.0f}" cy="{b:.0f}" r="17"/></g>'
                    for i, (a, b), p in zip(marcas, ps, paradas))
    pliegues = "".join(f'<path class="exp-pliegue" d="M{w * f:.0f} 0V{h}"/>' for f in ((0.5,) if o.v else (0.25, 0.5, 0.75))) + f'<path class="exp-pliegue" d="M0 {h * 0.5:.0f}H{w}"/>'
    capa = o.capa(f'<div class="exp-hoja-mapa"><svg viewBox="0 0 {w} {h}">{fondo}{pliegues}{ruta}{pines}</svg></div>', 2, hoja, "adorno")
    for i, (a, b), t in zip(marcas, ps, llegan):
        o.a_(f"#{i}", f'scale:0,svgOrigin:"{a:.0f} {b:.0f}"', "scale:1", t, 0.4, "back.out(2)")
    for nombre, cx, cy, ang, largo in calles_letras:
        html, _, _ = o.el("exp-calle-letra", nombre, 40, largo, 1)
        s = abs(math.sin(math.radians(ang))) * largo + 50
        c_ = abs(math.cos(math.radians(ang))) * largo + 50
        obstaculos.append((cx - c_ / 2, cy - s / 2, c_, s))
        o.capa(f'<div class="exp-gira exp-centro" style="transform:rotate({ang:.1f}deg)">{html}</div>', 3, (x + cx - largo / 2, y + cy - 28, largo, 56), "texto")
    # Un nombre no pisa otro, ni un pin, ni la ruta de los demás si puede evitarlo.
    puntos = [(a - 40, b - 40, 80, 80) for a, b in ps]
    sobre_ruta = [(a[0] + (b[0] - a[0]) * f - 8, a[1] + (b[1] - a[1]) * f - 8, 16, 16) for a, b in (zip(ps, ps[1:]) if con_ruta else ())
                  for f in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9)]
    for n, (p, (a, b)) in enumerate(zip(paradas, ps)):
        tam = 46
        cuanto = max(mide(t, tam, aspecto.FUENTES[f][2]) for t, f in ((p["nombre"], o.epoca["texto"]), (str(p.get("hora") or ""), aspecto.MAQUINA)))
        lw, lh = min(520, cuanto + 44), 68 + (60 if p.get("hora") else 0)
        sitios = [(a + 40, b - lh / 2), (a - 40 - lw, b - lh / 2), (a - lw / 2, b - 46 - lh), (a - lw / 2, b + 46), (a + 30, b + 36), (a - 30 - lw, b + 36),
                  (a + 30, b - 36 - lh), (a - 30 - lw, b - 36 - lh)]
        choca = lambda s: sum(_pisa((*s, lw, lh), q) for q in [*obstaculos, *[q for j, q in enumerate(puntos) if j != n]]) + 0.15 * sum(_pisa((*s, lw, lh), q) for q in sobre_ruta) + 4 * (
            s[0] < 24 or s[0] + lw > w - 24 or s[1] < arriba - 10 or s[1] + lh > h - 14)
        sx, sy = min(sitios, key=choca)
        sx, sy = max(24, min(w - 24 - lw, sx)), max(arriba - 10, min(h - 14 - lh, sy))
        obstaculos.append((sx, sy, lw, lh))
        html, i1, _ = o.el("exp-parada", p["nombre"], tam, lw - 36, 1)
        ids = [i1]
        if p.get("hora"):
            suya, i2, _ = o.el("exp-parada-hora", str(p["hora"]), tam, lw - 36, 1, "maquina")
            html, ids = suya + html, [i2, i1]
        lado = "flex-start" if sx > a else "flex-end" if sx + lw < a else "center"
        o.capa(f'<div class="exp-columna exp-medio" style="align-items:{lado}">{html}</div>', 4, (x + sx, y + sy, lw, lh))
        o.sale_(ids, llegan[n] + 0.08, 0.06, 14)
    if d.get("titulo"):
        html, i, _ = o.el("exp-tinta", d["titulo"], 76, w - 120, 1, "titulo")
        o.capa(f'<div class="exp-columna exp-medio exp-cabecera">{html}</div>', 4, (x, y, w, 136))
        o.sale_([i], 0.1)
    letreros = [o.r["croquis"]] if calle else []
    if any(not p.get("seguro", True) for p in paradas):
        letreros.append("- - " + o.r["sin_confirmar"])
    if letreros:
        o.capa(f'<div class="exp-fila">{"".join(o.el("exp-leyenda", t, 40, 460, 1)[0] for t in letreros)}</div>', 4, (x + 24, y + h - 74, w - 48, 60), "texto")
    o.respira(f"#{capa} svg", 1.0)


def _pisa(a: tuple, b: tuple) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def _al_lado(ps: list, paradas: list, w: float, h: float, arriba: float, largo: float) -> tuple | None:
    """Dónde va el nombre de una calle: sobre su tramo más largo dentro de la hoja, si cabe."""
    mejor = None
    for (ax, ay), (bx, by) in zip(ps, ps[1:]):
        n = max(2, round(math.hypot(bx - ax, by - ay) / 12))
        dentro = [(ax + (bx - ax) * t / n, ay + (by - ay) * t / n) for t in range(n + 1)]
        dentro = [p for p in dentro if 50 < p[0] < w - 50 and arriba + 20 < p[1] < h - 110]
        if len(dentro) > 1 and (mide_ := math.dist(dentro[0], dentro[-1])) >= largo and (not mejor or mide_ > mejor[0]):
            # A lo largo del tramo, donde quede más lejos de las paradas.
            p, q = dentro[0], dentro[-1]
            en = lambda f: (p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f)
            borde = largo / 2 / mide_
            f = max((borde + (1 - 2 * borde) * j / 8 for j in range(9)), key=lambda f: min(math.dist(en(f), s) for s in paradas))
            ang = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
            mejor = (mide_, *en(f), ang - 180 if ang > 90 else ang + 180 if ang <= -90 else ang, largo)
    return mejor[1:] if mejor else None


def recorte(o: Toma, srcs: list, van: dict) -> None:
    d, marca = o.d, o.d["marca"]
    w, tope = (900, 1080) if o.v else (1240, 820)
    dentro, im = w - 130, o.c.uid("m")
    en_titular = bool(d.get("titular")) and marca in d["titular"]
    f = 1.0
    while True:
        medio = o.el("exp-medio-prensa", d["medio"], 60, dentro, 1, "prensa")
        fecha = o.el("", d["fecha"], 40, dentro, 1, "prensa")
        bloques, alto = medio[0] + fecha[0], medio[2] + fecha[2]
        for k, tam, caben in (("titular", 92, 5), ("texto", 50, 11)):
            if d.get(k):
                tam_ = max(MINIMA, round(tam * f))
                n = max(1, min(99, renglones(d[k], aspecto.PRENSA, tam_, dentro)))
                p = o.el(f"exp-{k}", d[k], tam_, dentro, n, "prensa", marcado(d[k], marca if (k == "titular") == en_titular else None, "exp-pluma", im))
                bloques, alto = bloques + p[0], alto + p[2]
        pie = o.el("exp-pie", o.r["compuesto"], 40, dentro, 1, "prensa")
        alto += pie[2] + 200
        if alto <= tope or f <= 0.45:
            break
        f -= 0.05
    x0, y0, zw, zh = o.zona
    sitio = (x0 + (zw - w) / 2 + (0 if o.v else (60 if o.k % 2 else -60)), y0 + max(0, (zh - alto) / 2), w, min(alto, tope + 60))
    giro = o.giro()
    papel(o, sitio, 2, giro, "exp-periodico", "abajo arriba", detras=True)
    capa = o.capa(columna(bloques + pie[0], giro, "exp-prensa"), 3, sitio)
    o.a_(f"#{im}", 'backgroundSize:"0% 0.12em"', 'backgroundSize:"100% 0.12em"', max(o.llega + 0.2, o.dura * 0.3), min(1.3, o.dura * 0.35), "power1.inOut")
    o.respira(f"#{capa} .exp-columna", 1.0)


def cronologia(o: Toma, srcs: list, van: dict) -> None:
    d, hitos, hueco = o.d, o.d["hitos"], o.d.get("hueco")
    filas = [("hito", h) for h in hitos]
    if hueco:
        filas.insert(hueco["tras"], ("hueco", hueco))
    x, y, w, h = o.zona
    if d.get("titulo"):
        html, i, _ = o.el("", d["titulo"], 78, w if not o.v else 840, 2 if o.v else 1, "titulo")
        o.capa(f'<div class="exp-columna">{html}</div>', 4, (x, y, w, 180 if o.v else 110), "texto")
        o.sale_([i], 0.08)
    cada = min(0.9, (o.dura - o.llega - 0.6) / len(filas))
    linea, eje = "", o.c.uid("l")
    if o.v:
        ini, paso, ex = y + (190 if d.get("titulo") else 10), 0.0, 130
        paso = (y + h - ini) / len(filas)
        for n, (que, f) in enumerate(filas):
            cy, t, i = ini + paso * n + 44, o.llega + n * cada, o.c.uid("n")
            if que == "hueco":
                linea += f'<rect class="exp-hueco" id="{i}" x="{ex - 26}" y="{cy - 40:.0f}" width="52" height="{paso - 8:.0f}"/>'
                html, it, _ = o.el("exp-nadie", f["texto"], 56, 740, 2)
                o.capa(f'<div class="exp-columna exp-medio">{html}</div>', 4, (200, cy - 40, 780, paso - 8), "texto")
                o.sale_([it], t)
            else:
                linea += f'<circle class="exp-nodo" id="{i}" cx="{ex}" cy="{cy:.0f}" r="22"/>'
                cuando, i1, _ = o.el("exp-cuando", f["cuando"], 60, 740, 1, "titulo")
                suyo, i2, _ = o.el("", f["que"], 48, 740, 2)
                o.capa(f'<div class="exp-columna">{cuando}{suyo}</div>', 4, (200, cy - 40, 780, paso))
                o.sale_([i1, i2], t, 0.08)
            o.a_(f"#{i}", f'scale:0,svgOrigin:"{ex} {cy:.0f}"', "scale:1", t, 0.35, "back.out(2)")
        trazo = f"M{ex} {ini + 10:.0f}V{ini + paso * (len(filas) - 1) + 44:.0f}"
    else:
        ey, paso = 470, w / len(filas)
        for n, (que, f) in enumerate(filas):
            cx, t, i, ancho = x + paso * n + 30, o.llega + n * cada, o.c.uid("n"), paso - 36
            if que == "hueco":
                linea += f'<rect class="exp-hueco" id="{i}" x="{cx - 24:.0f}" y="{ey - 30}" width="{paso - 14:.0f}" height="60"/>'
                html, it, _ = o.el("exp-nadie", f["texto"], 50, ancho, 4)
                o.capa(f'<div class="exp-columna">{html}</div>', 4, (cx - 22, ey + 60, ancho, 330), "texto")
                o.sale_([it], t)
                o.a_(f"#{i}", f'scaleX:0,svgOrigin:"{cx - 24:.0f} {ey}"', "scaleX:1", t, 0.5)
            else:
                linea += f'<circle class="exp-nodo" id="{i}" cx="{cx:.0f}" cy="{ey}" r="22"/>'
                cuando, i1, _ = o.el("exp-cuando", f["cuando"], 74, ancho, 2, "titulo")
                o.capa(f'<div class="exp-columna exp-abajo">{cuando}</div>', 4, (cx - 22, ey - 210, ancho, 170), "texto")
                suyo, i2, _ = o.el("", f["que"], 48, ancho, 5)
                o.capa(f'<div class="exp-columna">{suyo}</div>', 4, (cx - 22, ey + 60, ancho, 330), "texto")
                o.sale_([i1, i2], t, 0.08)
                o.a_(f"#{i}", f'scale:0,svgOrigin:"{cx:.0f} {ey}"', "scale:1", t, 0.35, "back.out(2)")
        trazo = f"M{x} {ey}H{x + paso * (len(filas) - 1) + 30:.0f}"
    o.dibuja(f'<path class="exp-linea" id="{eje}" pathLength="1" d="{trazo}"/>{linea}', 2)
    o.traza(eje, 0.1, max(0.5, o.llega + cada * (len(filas) - 1)))


# El tablero: dos columnas en vertical y cuatro en horizontal, en su propio mundo.
CARTA = (420, 378)


def _sitios(piezas: list[dict], v: bool) -> dict[str, tuple[float, float, float]]:
    """El centro de cada pieza en el mundo del tablero, y su giro. No depende de cuándo entra: una vez puesta no se mueve."""
    columnas, xs, paso = (2, (302, 778), 432) if v else (4, (270, 730, 1190, 1650), 428)
    fuera = {}
    for n, p in enumerate(piezas):
        azar = random.Random(str(p["id"]))
        fuera[p["id"]] = (xs[n % columnas] + azar.uniform(-12, 12), 189 + paso * (n // columnas) + azar.uniform(-8, 8), azar.uniform(-1, 1))
    return fuera


def tablero(o: Toma, srcs: list, van: dict) -> None:
    tab, entran, estan = van["tablero"], o.d["tablero"], van["puestas"]
    sitios, piezas, personas = _sitios(tab["piezas"], o.v), {p["id"]: p for p in tab["piezas"]}, van["personas"]
    cw, ch = CARTA
    estan_antes = set(estan)
    estan += entran
    cada = min(0.7, (o.dura - o.llega - 0.8) / len(entran))
    cartas, letras, llegan = "", "", {}
    for i in [p["id"] for p in tab["piezas"] if p["id"] in estan]:
        p = piezas[i]
        cx, cy, g = sitios[i]
        persona = personas.get(p.get("persona")) if "persona" in p else None
        nombre, _, _ = o.el("exp-tinta", persona["nombre"] if persona else p["nombre"], 46, cw - 44, 2)
        nota = p.get("nota") or (o.r[persona["estado"]] if persona else None)
        nota = o.el("exp-nota", nota, 40, cw - 44, 2, "maquina")[0] if nota else ""
        ic, il = o.c.uid("carta"), o.c.uid("carta")
        giro = round(g * o.epoca["gira"], 2)
        sitio = f"left:{cx - cw / 2:.0f}px;top:{cy - ch / 2:.0f}px;width:{cw}px;height:{ch}px;transform:rotate({giro}deg)"
        cartas += (f'<div class="exp-carta exp-carta-papel" id="{ic}" style="{sitio}">'
                   f'{prende(o, cw)}{dibujo(p.get("dibujo") or ("persona" if persona else p["tipo"]), "exp-carta-dibujo")}</div>')
        letras += f'<div class="exp-carta exp-carta-letras" id="{il}" style="{sitio}">{nombre}{nota}</div>'
        if i in entran:
            llegan[i] = o.llega + entran.index(i) * cada
            for suya in (ic, il):
                o.cae(suya, llegan[i], giro)
    hilos = ""
    for a, b, *duda in tab.get("hilos") or []:
        if a not in estan or b not in estan:
            continue
        (ax, ay, _), (bx, by, _) = sitios[a], sitios[b]
        ay, by = ay - ch / 2 + 16, by - ch / 2 + 16
        # Entre dos de la misma columna, por fuera: recto pasaría por encima de los nombres.
        lado = (-1 if (ax + bx) / 2 < o.ancho / 2 else 1) * cw * 1.02 if abs(ax - bx) < cw / 2 else 0
        d = f"M{ax:.0f} {ay:.0f}Q{(ax + bx) / 2 + lado:.0f} {(ay + by) / 2 + 40:.0f} {bx:.0f} {by:.0f}"
        i = o.c.uid("h")
        clase = "exp-hilo exp-duda" if duda else "exp-hilo"
        hilos += (f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="-50" y="-50" width="2100" height="3000"><path class="exp-mascara" id="{i}" pathLength="1" d="{d}"/></mask>'
                  f'<g mask="url(#{i}-m)"><path class="exp-hilo-sombra" transform="translate(5 9)" d="{d}"/><path class="{clase}" d="{d}"/>'
                  f'<circle class="exp-nudo" cx="{ax:.0f}" cy="{ay:.0f}" r="{0 if duda else 9}"/></g>')
        if not {a, b} <= estan_antes:
            o.traza(i, max(llegan.get(a, 0), llegan.get(b, 0)) + 0.3, 0.6)
    # La cámara: del tablero entero a lo que acaba de entrar. Quieta queda a su tamaño, que es el que se lee.
    x, y, w, h = o.zona
    todas = [sitios[i] for i in estan]
    suyas = [sitios[i] for i in entran]
    alto_mundo = max(s[1] for s in todas) + ch / 2
    foco = max(h / 2, min(max(h / 2, alto_mundo - h / 2), sum(s[1] for s in suyas) / len(suyas)))
    if alto_mundo <= h:
        foco = alto_mundo / 2 if not o.v else min(h / 2, alto_mundo / 2 + 60)
    baja = y + h / 2 - foco
    lejos = min(1.0, h / alto_mundo) if estan_antes else 1.0
    medio = f"{o.ancho / 2:.0f}px"
    # Los papeles, los hilos encima y las letras sobre los hilos: así ninguno tapa un nombre.
    pisos = [o.c.uid("mundo") for _ in range(3)]
    for n, (i, html, pieza) in enumerate(zip(pisos, (cartas, f'<svg viewBox="0 0 {o.ancho} {o.alto}">{hilos}</svg>', letras), ("adorno", "adorno", "tarjeta"))):
        o.capa(f'<div class="exp-mundo" id="{i}">{html}</div>', 2 + n, None, pieza)
        o.a_(f"#{i}", f'scale:{lejos:.3f},y:{y if lejos < 1 else van["mira"] if van["mira"] is not None else baja:.0f},transformOrigin:"{medio} 0px"',
             f"scale:1,y:{baja:.0f}", 0.15 if lejos < 1 else 0, max(0.6, min(1.1, o.dura * 0.3)), "power2.inOut")
    van["mira"] = baja


def documento(o: Toma, srcs: list, van: dict) -> None:
    """El documento, página por página: la hoja de encima se pasa y la frase queda resaltada en la suya."""
    d, paginas, im = o.d, o.d["paginas"], o.c.uid("m")
    w, h = (900, 1080) if o.v else (1180, 820)
    x0, y0, zw, zh = o.zona
    sitio = (x0 + (zw - w) / 2, y0, w, h)
    dentro, giro = w - 140, o.giro(0.4)
    papel(o, sitio, 2, giro, "", detras=True, pin=False)
    con_marca = next(k for k, p in enumerate(paginas) if d["marca"] in p)
    cada = o.dura / len(paginas)
    html = ""
    for k in range(len(paginas) - 1, -1, -1):
        texto = paginas[k]
        organo = o.el("", d["organo"], 42, dentro, 1, "maquina")
        cabeza = organo[0] + (o.el("", d["fecha"], 40, dentro, 1, "maquina")[0] if d.get("fecha") else "")
        titulo = o.el("exp-doc-titulo", d["titulo"], 58, dentro, 2, "maquina") if k == 0 else ("", "", 0)
        pie = o.el("exp-pie", o.r["pagina"].format(k + 1, len(paginas)) if len(paginas) > 1 else o.r["compuesto"], 40, dentro, 1, "maquina")
        cabe, tam = h - 330 - titulo[2], 66
        medida = texto.replace(RESERVADO, "mmmmmmmm")
        while tam > MINIMA and renglones(medida, aspecto.MAQUINA, tam, dentro) * tam * 1.5 > cabe:
            tam -= 2
        suyo = o.el("exp-parrafo", texto, tam, dentro, max(1, min(12, renglones(medida, aspecto.MAQUINA, tam, dentro))), "maquina",
                    marcado(texto, d["marca"] if k == con_marca else None, "exp-resalta", im))
        ip = o.c.uid("pag")
        html += (f'<div class="exp-pagina exp-tinta" id="{ip}" style="z-index:{len(paginas) - k}"><div class="exp-cabeza">{cabeza}</div>{titulo[0]}{suyo[0]}'
                 f'<div class="exp-al-pie">{pie[0]}</div></div>')
        if k < len(paginas) - 1:
            o.a_(f"#{ip}", 'rotationY:0,transformOrigin:"0% 50%"', "rotationY:-180", cada * (k + 1) - 0.3, 0.7, "power2.inOut")
    o.capa(f'<div class="exp-gira exp-libro" style="transform:rotate({giro}deg)">{html}{prende(o, w)}</div>', 3, sitio)
    o.a_(f"#{im}", 'backgroundSize:"0% 100%"', 'backgroundSize:"100% 100%"', cada * con_marca + max(0.55, min(cada * 0.35, 1.4)), min(0.9, cada * 0.4), "power1.inOut")


def plano(o: Toma, srcs: list, van: dict) -> None:
    d, salas, marcas = o.d, o.d["salas"], o.d["marcas"]
    x, y, w, h = hoja = (60, 200, 960, 1090) if o.v else (96, 50, 1728, 830)
    papel(o, hoja, 2, 0)
    zona = ZONA_PLANTA["vertical" if o.v else "horizontal"]
    if o.v:
        zona = (zona[0] + 30, zona[1] + 20, zona[2], zona[3])
    p_ = Planta(salas, zona)
    muros = ""
    traza = min(1.2, o.dura * 0.3)
    for n, s in enumerate(salas):
        a, b = p_.punto(s)
        i = o.c.uid("s")
        muros += f'<path class="exp-muro" id="{i}" pathLength="1" d="M{a:.0f} {b:.0f}h{s["ancho"] * p_.k:.0f}v{s["alto"] * p_.k:.0f}h{-s["ancho"] * p_.k:.0f}z"/>'
        o.traza(i, o.llega * 0.6 + 0.1 * n, traza)
    for p in d.get("puertas") or []:
        a, b = p_.punto(p)
        largo = 0.9 * p_.k / 2
        muros += f'<path class="exp-puerta" d="M{a - (largo if p["pared"] == "horizontal" else 0):.0f} {b - (largo if p["pared"] == "vertical" else 0):.0f}{"h" if p["pared"] == "horizontal" else "v"}{2 * largo:.0f}"/>'
    t = o.llega + traza * 0.7
    if d.get("recorrido"):
        i, ruta = o.c.uid("r"), camino([p_.punto(p) for p in d["recorrido"]])
        muros += (f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{w}" height="{h}"><path class="exp-mascara" id="{i}" pathLength="1" d="{ruta}"/></mask>'
                  f'<path class="exp-ruta" mask="url(#{i}-m)" d="{ruta}"/>')
        o.traza(i, t, max(0.8, o.dura * 0.4))
    cada = min(0.9, (o.dura - t - 0.5) / len(marcas))
    ids = [o.c.uid("p") for _ in marcas]
    puntos = [p_.punto(p) for p in marcas]
    muros += "".join(f'<circle class="exp-pin" id="{i}" cx="{a:.0f}" cy="{b:.0f}" r="31"/>' for i, (a, b) in zip(ids, puntos))
    o.capa(f'<svg viewBox="0 0 {w} {h}">{muros}</svg>', 3, hoja, "adorno")
    for s in salas:
        a, b = p_.punto(s)
        sw, sh = s["ancho"] * p_.k, s["alto"] * p_.k
        html, i, _ = o.el("exp-sala exp-tinta", s["nombre"], 42, sw - 16, max(1, int((sh - 10) / 52)))
        # El nombre va arriba en su sala: en medio pueden caer las marcas.
        o.capa(f'<div class="exp-columna exp-ejes">{html}</div>', 4, (x + a + 8, y + b + 12, sw - 16, sh - 16), "texto")
        o.sale_([i], o.llega + 0.3, y=0)
    lx, ly, lw = (60, 745, w - 120) if o.v else (1090, 230, w - 1150)
    lugar, il, _ = o.el("exp-tinta", d["lugar"], 66 if o.v else 72, lw, 1 if o.v else 2, "titulo")
    o.capa(f'<div class="exp-columna{"" if o.v else " exp-abajo"}">{lugar}</div>', 4, (x + lx, y + (638 if o.v else 50), lw, 96 if o.v else 160), "texto")
    o.sale_([il], 0.12)
    alto_fila = min(124, (h - ly - 90) / len(marcas))
    for n, (p, i, (a, b)) in enumerate(zip(marcas, ids, puntos)):
        num, i1, _ = o.el("exp-numero", str(n + 1), 42, 62, 1)
        o.capa(f'<div class="exp-gira exp-centro">{num}</div>', 5, (x + a - 31, y + b - 31, 62, 62), "texto")
        otro, i2, _ = o.el("exp-numero exp-bola", str(n + 1), 42, 62, 1)
        que, i3, _ = o.el("exp-tinta", p["que"], 46, lw - 90, 1 if alto_fila < 116 else 2)
        o.capa(f'<div class="exp-fila exp-arriba">{otro}{que}</div>', 5, (x + lx, y + ly + alto_fila * n, lw, alto_fila))
        o.a_(f"#{i}", f'scale:0,svgOrigin:"{a:.0f} {b:.0f}"', "scale:1", t + n * cada, 0.35, "back.out(2)")
        o.sale_([i1, i2, i3], t + n * cada + 0.05, 0.03, 10)
    o.capa(f'<div class="exp-fila">{o.el("exp-leyenda", o.r["croquis"], 40, 460, 1)[0]}</div>', 4, (x + 24, y + h - 74, 480, 60), "texto")


def testimonios(o: Toma, srcs: list, van: dict) -> None:
    """Lo que dijo cada uno, frente a frente: la segunda voz entra cuando la primera ya se leyó."""
    lista, personas = o.d["testimonios"], van["personas"]
    dos = len(lista) == 2
    x, y, w, h = o.zona
    if o.v:
        ancho, alto = 800 if dos else 900, 525 if dos else 820
        sitios = [(x, y, ancho, alto), (x + w - ancho, y + h - alto, ancho, alto)] if dos else [(x, y + 100, ancho, alto)]
    else:
        ancho, alto = 840 if dos else 1300, 720
        sitios = [(x, y + 20, ancho, alto), (x + w - ancho, y + 80, ancho, alto)] if dos else [(x + (w - ancho) / 2, y + 50, ancho, alto)]
    for n, (t, s) in enumerate(zip(lista, sitios)):
        p, dentro, im = personas[t["persona"]], ancho - 110, o.c.uid("m")
        ent = o.llega * 0.4 + n * o.dura * 0.42
        giro = o.giro(0.5)
        hoja = papel(o, s, 2 + n * 2, giro)
        ondas = [abs(math.sin(j * 0.9) * math.sin(j * 0.23 + n)) * 0.75 + 0.25 * o.azar.random() + 0.1 for j in range(46)]
        paso = dentro / len(ondas)
        barras = "".join(f"M{j * paso + 4:.1f} {45 - 40 * v:.1f}V{45 + 40 * v:.1f}" for j, v in enumerate(ondas))
        suena = o.c.uid("abre")
        onda = o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)"><svg class="exp-onda" viewBox="0 0 {dentro} 90" style="left:55px;top:{alto - 120}px;width:{dentro}px;height:90px">'
                      f'<path d="{barras}"/><clipPath id="{suena}-c"><rect id="{suena}" width="{dentro}" height="90"/></clipPath><path class="exp-suena" clip-path="url(#{suena}-c)" d="{barras}"/></svg></div>', 3 + n * 2, s, "adorno")
        nombre = o.el("exp-tinta", p["nombre"], 56, dentro - 130, 1, "titulo")
        quien = o.el("", t.get("cuando") or p["papel"], 40, dentro - 130, 1, "maquina")
        cabe = alto - 330
        tam = 66
        while tam > MINIMA and renglones(f"«{t['dice']}»", o.epoca["texto"], tam, dentro) * tam * 1.24 > cabe:
            tam -= 2
        comillas = ("«", "»") if van["idioma"] == "es" else ("“", "”")
        # Las comillas van dentro del texto: al editarlo se ven y se pueden quitar.
        dice = o.el("exp-dice", f"{comillas[0]}{t['dice']}{comillas[1]}", tam, dentro, max(1, renglones(f"«{t['dice']}»", o.epoca["texto"], tam, dentro)),
                    dentro=marcado(f"{comillas[0]}{t['dice']}{comillas[1]}", t.get("marca"), "exp-resalta", im))
        letras = o.capa(columna(f'<div class="exp-fila exp-quien">{dibujo("persona")}<div>{nombre[0]}{quien[0]}</div></div>{dice[0]}', giro, "exp-tinta exp-testigo"), 3 + n * 2, s)
        if n:
            for c in (hoja, onda, letras):
                o.a_(f"#{c} .exp-gira", f"y:{o.alto * 0.25:.0f},opacity:0", "y:0,opacity:1", ent, 0.5)
        if t.get("marca"):
            o.a_(f"#{im}", 'backgroundSize:"0% 100%"', 'backgroundSize:"100% 100%"', ent + 0.7, 0.6, "power1.inOut")
        queda = (o.dura * 0.42 if dos and not n else o.dura - ent - 0.2)
        o.a_(f"#{suena}", f'scaleX:0,svgOrigin:"0 0"', "scaleX:1", ent + 0.2, max(0.6, queda), "none")


def teoria(o: Toma, srcs: list, van: dict) -> None:
    d = o.d
    x, y, w, h = o.zona
    chapa = o.chapa(o.r["teoria"].format(van["teoria"], van["teorias"]))
    que = o.el("", d["que"], 92, 860 if o.v else w, 3 if o.v else 2, "titulo")
    alto_t = 74 + que[2] + 26
    o.capa(columna(chapa[0] + que[0]), 4, (x, y, w, alto_t))
    o.sale_([chapa[1], que[1]], 0.06, 0.1)
    libre = h - alto_t - 30
    if o.v:
        sitios = [(x, y + alto_t + 24 + n * (libre / 2 + 8), w, libre / 2 - 10) for n in range(2)]
    else:
        sitios = [(x + n * (w / 2 + 14), y + alto_t + 30, w / 2 - 14, libre) for n in range(2)]
    todos = len(d["favor"]) + len(d["contra"])
    cada, van_ = min(0.95, (o.dura - o.llega - 0.7) / todos), 0
    for n, (k, s) in enumerate(zip(("favor", "contra"), sitios)):
        dentro, giro = s[2] - 110, o.giro(0.45)
        papel(o, s, 2, giro, "exp-contra" if n else "")
        titulo = o.el("exp-lado", o.r[k], 52, dentro, 1, "titulo")
        tam = 50
        alto = lambda: sum(renglones(t, o.epoca["texto"], tam, dentro - 70) * tam * 1.24 + 14 for t in d[k])
        while tam > MINIMA and alto() > s[3] - titulo[2] - 90:
            tam -= 2
        signo = '<svg class="exp-signo" viewBox="0 0 40 40"><path d="{}"/></svg>'.format("M9 9L31 31M31 9L9 31" if n else "M6 21L16 31 34 9")
        items, ids = "", []
        for t in d[k]:
            i = o.c.uid("i")
            items += f'<div class="exp-fila exp-item" id="{i}">{signo}{o.el("exp-tinta", t, tam, dentro - 70, 3)[0]}</div>'
            ids.append(i)
        o.capa(columna(titulo[0] + items, giro, "exp-lista"), 3, s)
        for i in ids:
            o.sale_([i], o.llega + van_ * cada, y=16)
            van_ += 1


def sello(o: Toma, estado: str) -> tuple[str, str]:
    """El estado de una persona ante la justicia: su palabra y su forma, iguales en todo el video."""
    html, i, _ = o.el(f"exp-sello exp-sello-{re.sub(r'[^a-z]', '', estado)}", o.r[estado], 54, 620, 1, "maquina")
    return html, i


def ficha(o: Toma, srcs: list, van: dict) -> None:
    p = van["personas"][o.d["ficha"]]
    x, y, w, h = o.zona
    s = (x, y + 90, w, 880) if o.v else (x + 214, y + 70, 1300, 660)
    giro = o.giro(0.7)
    papel(o, s, 2, giro, detras=True)
    fw, fh = (330, 400) if o.v else (400, 500)
    fx, fy = 60, 70
    marco = f'<div class="exp-retrato" style="left:{fx}px;top:{fy}px;width:{fw}px;height:{fh}px">{{}}</div>'
    if srcs:
        img = f'<img{marca_de(o.huecos[0])} src="{esc(srcs[0])}" style="{FILTRO}">'
        o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)">{marco.format(img)}</div>', 3, s, "material", o.huecos[0])
    else:
        o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)">{marco.format(dibujo("persona"))}</div>', 3, s, "adorno")
    al_lado = s[2] - fx - fw - 110
    nombre = o.el("exp-tinta", p["nombre"], 84, al_lado, 3, "titulo")
    papel_ = o.el("exp-tinta", p["papel"], 50, al_lado, 4 if o.v else 3)
    estampa, ie = sello(o, p["estado"])
    que = o.el("exp-tinta", o.d["que"], 50, s[2] - 120 if o.v else al_lado, 3) if o.d.get("que") else None
    lado = f'<div class="exp-junto" style="left:{fx + fw + 50}px;top:{fy}px;width:{al_lado}px;{"" if o.v else "bottom:50px"}">{nombre[0]}{papel_[0]}{que[0] if que and not o.v else ""}</div>'
    abajo = f'<div class="exp-junto" style="left:{fx}px;top:{fy + fh + 170}px;width:{s[2] - 120}px">{que[0]}</div>' if que and o.v else ""
    # En horizontal el sello va al pie de la columna, junto al retrato; en vertical, bajo él.
    pone = f"left:{fx}px;top:{fy + fh + 44}px" if o.v else f"left:{fx + fw + 50}px;bottom:56px"
    o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)">{lado}{abajo}<div class="exp-junto" style="{pone}">{estampa}</div></div>', 4, s)
    o.sale_([nombre[1], papel_[1], *([que[1]] if que else [])], o.llega * 0.8)
    o.a_(f"#{ie}", "scale:1.7,rotation:-9,opacity:0", "scale:1,rotation:-3,opacity:1", max(0.9, o.dura * 0.38), 0.26, "power4.in")


def prueba(o: Toma, srcs: list, van: dict) -> None:
    """La cosa, en su bolsa, y su etiqueta atada."""
    d = o.d
    x, y, w, h = o.zona
    b = (x + 110, y, 680, 640) if o.v else (x + 40, y + 20, 720, 780)
    e = (x, y + 690, w, 390) if o.v else (x + 880, y + 150, 848, 520)
    giro = o.giro(1.2)
    bolsa = (f'<div class="exp-gira" style="transform:rotate({giro}deg)"><div class="exp-bolsa"><i></i>{{}}</div></div>')
    if srcs:
        img = f'<img{marca_de(o.huecos[0])} src="{esc(srcs[0])}" style="{FILTRO}">'
        capa = o.capa(bolsa.format(f'<div class="exp-cosa exp-foto">{img}</div>'), 3, b, "material", o.huecos[0])
    else:
        capa = o.capa(bolsa.format(f'<div class="exp-cosa">{dibujo(d["dibujo"])}</div>'), 3, b, "adorno")
    o.a_(f"#{capa} .exp-cosa", "scale:0.86", "scale:1.04", 0, o.sale - o.t0, "none")
    hilo = o.c.uid("h")
    if o.v:
        cuerda = f"M{x + 450} {y + 60}C{x + 860} {y + 240} {x + 850} {y + 560} {x + 800} {y + 742}"
    else:
        cuerda = f"M{x + 400} {y + 70}C{x + 700} {y - 30} {x + 860} {y + 60} {x + 936} {y + 206}"
    papel(o, e, 4, 0, "exp-etiqueta", pin=False)
    ax, ay = map(float, cuerda.split()[-2:])
    o.dibuja(f'<circle class="exp-ojal" cx="{ax}" cy="{ay}" r="17"/><path class="exp-cordel" id="{hilo}" pathLength="1" d="{cuerda}"/>', 5)
    o.traza(hilo, o.llega * 0.6, 0.6)
    dentro = e[2] - 130
    chapa = o.chapa(o.r["prueba"], "exp-tinta-chapa")
    nombre = o.el("exp-tinta", d["nombre"], 80, dentro, 1 if o.v else 2, "titulo")
    que = o.el("exp-tinta", d["que"], 50, dentro, 3 if o.v else 4)
    o.capa(columna(chapa[0] + nombre[0] + que[0], 0, "exp-etiqueta-letras"), 6, e)
    o.sale_([chapa[1], nombre[1], que[1]], o.llega)


FILTRO = "filter:saturate(0.78) contrast(1.06)"


def rotulo(o: Toma, x: float, y: float, w: float, h: float, abajo: bool = True) -> None:
    """La fecha y el lugar de una imagen en su etiqueta, o que solo ilustra."""
    d = o.d
    if d.get("ilustra"):
        html, i, _ = o.chapa(o.r["ilustra"], "exp-etiqueta-foto")
        ids = [i]
    else:
        fecha, i1, _ = o.el("exp-tinta", d["fecha"], 62, w - 80, 1, "titulo")
        lugar, i2, _ = o.el("exp-tinta", d["lugar"], 46, w - 80, 2)
        html, ids = f'<div class="exp-etiqueta-foto">{fecha}{lugar}</div>', [i1, i2]
    o.capa(f'<div class="exp-columna{" exp-abajo" if abajo else ""}">{html}</div>', 6, (x, y, w, h))
    o.sale_(ids, o.llega, 0.1, 18)


def foto(o: Toma, srcs: list, van: dict) -> None:
    d, hueco = o.d, o.huecos[0]
    forma = d.get("forma") or o.epoca["fotos"][van["fotos"] % 3]
    fx, fy = d.get("foco") or (0.5, 0.45)
    i = o.c.uid("img")
    img = lambda id_, mas="": (f'<img id="{id_}"{marca_de(hueco)} src="{esc(srcs[0])}" style="object-position:{fx * 100:.0f}% {fy * 100:.0f}%;'
                               f'transform-origin:{fx * 100:.0f}% {fy * 100:.0f}%;{FILTRO}{mas}">')
    if forma == "plena":
        o.capa(f'<div class="exp-lleno">{img(i)}<div class="exp-velo"></div></div>', 3, None, "material", hueco)
        acerca = van["fotos"] % 2 == 0
        o.a_(f"#{i}", f"scale:{1.04 if acerca else 1.16}", f"scale:{1.16 if acerca else 1.04}", 0, o.sale - o.t0, "none")
        rotulo(o, 80, 900, 840, 390) if o.v else rotulo(o, 96, 480, 900, 390)
        return
    prop = van["proporcion"](srcs[0])
    zw, zh = (900, 900) if o.v else (1160, 800)
    aw, ah = (zw, zw / prop) if zw / prop <= zh else (zh * prop, zh)
    x = (o.ancho - aw) / 2 if o.v else 96 + (1160 - aw) / 2 + (0 if van["fotos"] % 2 else 568)
    y = 210 + (zh - ah) / 2 if o.v else 60 + (zh - ah) / 2
    sitio, giro = (x, y, aw, ah), o.giro(1.1) if forma == "mesa" else 0
    o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)"><div class="exp-copia"><div>{img(i)}</div></div>{prende(o, aw)}</div>', 3, sitio, "material", hueco)
    o.a_(f"#{i}", "scale:1.02", "scale:1.1" if forma == "mesa" else "scale:1.02", 0, o.sale - o.t0, "none")
    if forma == "lupa":
        # El cristal enseña la misma foto más grande; su imagen corre al revés que él para que coincidan.
        r, z = (190, 2.0) if o.v else (180, 2.0)
        w_, h_ = aw - 36, ah - 36
        lente, dentro = o.c.uid("lupa"), o.c.uid("img")
        capa = o.capa(f'<div class="exp-lupa" id="{lente}" style="width:{2 * r}px;height:{2 * r}px;left:{18 - r}px;top:{18 - r}px"><div>'
                      f'{img(dentro, f";width:{w_ * z:.0f}px;height:{h_ * z:.0f}px;max-width:none")}</div></div>', 4, sitio, "material", hueco)
        del capa
        sale_de = (0.86 if fx < 0.5 else 0.14, 0.88)
        fin = (min(max(fx, 0.12), 0.88), min(max(fy, 0.12), 0.88))
        for id_, k, mas in ((lente, 1.0, 0), (dentro, -z, r)):
            o.a_(f"#{id_}", *(f"x:{w_ * p[0] * k + mas:.0f},y:{h_ * p[1] * k + mas:.0f}" for p in (sale_de, fin)), o.llega * 0.7, max(1.0, o.dura * 0.5), "power2.inOut")
    if o.v:
        rotulo(o, x + 30, min(1080, y + ah - 24), 800, 210, False)
    else:
        rotulo(o, 1290 if van["fotos"] % 2 else 96, 300, 540, 400)


def clip(o: Toma, srcs: list, van: dict) -> None:
    vid = o.c.video(o.t0, o.sale, srcs[0], float(o.d.get("desde") or 0), o.z + 3, velocidad=float(o.d.get("velocidad") or 1),
                    filtro=FILTRO.split(":", 1)[1], style="inset:0", hueco=o.huecos[0])
    o.viaja(vid)
    o.capa('<div class="exp-velo"></div>', 4, None, "adorno")
    o.a_(f"#{vid} .exp-clip", "scale:1", "scale:1.06", 0, o.sale - o.t0, "none")
    rotulo(o, 80, 900, 840, 390) if o.v else rotulo(o, 96, 480, 900, 390)


def capitulo(o: Toma, srcs: list, van: dict) -> None:
    """La carpeta del capítulo: su pestaña, su título y lo que se investiga en él."""
    x, y, w, h = o.zona
    s = (x - 20, y + 130, w + 40, 850) if o.v else (x + 150, y + 90, 1430, 700)
    cw, ch = s[2], s[3]
    o.dibuja(f'<path class="exp-sombra" transform="translate(12 20)" d="M0 84H60L90 0H500L530 84H{cw}V{ch}H0Z"/>'
             f'<path class="exp-carpeta" d="M0 84H60L90 0H500L530 84H{cw}V{ch}H0Z"/><path class="exp-pliegue" d="M0 116H{cw}"/>', 2, "", s)
    n = o.el("exp-sobre", o.r["capitulo"].format(van["capitulo"]), 50, 380, 1, "maquina")
    o.capa(f'<div class="exp-gira exp-centro">{n[0]}</div>', 3, (s[0] + 96, s[1] + 8, 400, 74), "texto")
    titulo = o.el("exp-sobre", o.d["capitulo"], 150, cw - 160, 3 if o.v else 2, "titulo")
    pregunta = o.el("exp-sobre", o.d["pregunta"], 62, cw - 160, 4 if o.v else 2)
    o.capa(columna(titulo[0] + '<i class="exp-raya"></i>' + pregunta[0], 0, "exp-medio"), 3, (s[0] + 80, s[1] + 130, cw - 160, ch - 170))
    o.sale_([titulo[1], pregunta[1]], o.llega * 0.6, 0.35)


def preguntas(o: Toma, srcs: list, van: dict) -> None:
    """Lo que sigue abierto, y ahí se acaba: cada pregunta en su papel, cuando toca."""
    lista = o.d["preguntas"]
    x, y, w, h = o.zona
    chapa = o.chapa(o.r["abierto"], "exp-viva", 48)
    o.capa(columna(chapa[0]), 4, (x, y, w, 90), "texto")
    o.sale_([chapa[1]], 0.05)
    libre, sueltas = h - 110, len(lista)
    alto = min(420 if sueltas > 1 else 640, libre / sueltas - 26)
    cada = max(0.5, (o.dura - o.llega - 1.0) / sueltas)
    for n, q in enumerate(lista):
        s = (x + (0 if o.v else (n % 2) * 130), y + 110 + n * (alto + 26) + (libre - sueltas * (alto + 26)) / 2, w - (0 if o.v else 130), alto)
        giro = o.giro(0.55)
        hoja = papel(o, s, 2, giro, "", "abajo")
        tam = 96 if sueltas == 1 else 76
        while tam > MINIMA and renglones(q.upper() if o.epoca["mayus"] else q, o.epoca["titulo"], tam, s[2] - 120) * tam * o.epoca["alto"] > alto - 70:
            tam -= 2
        letras = o.capa(columna(o.el("exp-tinta", q, tam, s[2] - 120, 5, "titulo")[0], giro, "exp-medio exp-aire"), 3, s)
        if n:
            for c in (hoja, letras):
                o.a_(f"#{c} .exp-gira", f"y:60,opacity:0,rotation:{giro * 3}", f"y:0,opacity:1,rotation:{giro}", o.llega + n * cada, 0.45, "back.out(1.3)")


DIBUJA = {f.__name__: f for f in (hora, mapa, recorte, cronologia, tablero, documento, plano, testimonios, teoria, ficha, prueba, foto, clip, capitulo, preguntas)}
NOMBRES = {"hora": "Hora", "mapa": "Mapa", "recorte": "Recorte", "cronologia": "Cronología", "tablero": "Tablero", "documento": "Documento",
           "plano": "Plano", "testimonios": "Testimonios", "teoria": "Teoría", "ficha": "Ficha", "prueba": "Prueba", "foto": "Foto", "clip": "Clip",
           "capitulo": "Capítulo", "preguntas": "Preguntas"}


# ---------------------------------------------------------------------------------------------------- los subtítulos y el sonido


def estilo_de_subtitulos(a: dict) -> dict:
    """El estilo que mide `grupos_de_lineas` (subtitulos.py): la letra de los textos de este caso."""
    return {"palabras": 5, "archivo": aspecto.FUENTES[aspecto.EPOCAS[a["epoca"]]["texto"]][0], "tam_v": 0.054, "tam_h": 0.03}


def limpia(texto: str) -> str:
    return re.sub(r"[{}\\]", "", texto).strip().rstrip(".,;:")


def se_lee(momentos_t: list[dict], ini: float, dicho: str) -> bool:
    """Si lo que se dice ya está escrito en grande: una pregunta del cierre."""
    m = next((m for m in momentos_t if m["t0"] - CUADRO <= ini < m["t1"]), None)
    return bool(m and "preguntas" in m and any(contiene(q, dicho) for q in m["preguntas"]))


def subtitulos(c: Comp, a: dict, lineas: list, formato: str, momentos_t: list[dict]) -> None:
    ancho, _ = FORMATOS[formato]
    v, e = formato == "vertical", estilo_de_subtitulos(a)
    tam = round(ancho * e["tam_v" if v else "tam_h"])
    em = aspecto.FUENTES[aspecto.EPOCAS[a["epoca"]]["texto"]][1]
    for g in lineas:
        palabras = [(i, f, limpia(t)) for i, f, t in g if limpia(t)]
        if not palabras or palabras[-1][1] - palabras[0][0] < CUADRO or se_lee(momentos_t, palabras[0][0], " ".join(t for _, _, t in palabras)):
            continue
        partes = []
        for ini, fin, t in palabras:
            w = c.uid("w")
            partes.append(f'<span class="w" id="{w}">{esc(t)}</span>')
            c.at(f'tl.set("#{w}",{{className:"w on"}},{fr(ini):.4f});')
            c.at(f'tl.set("#{w}",{{className:"w"}},{fr(fin):.4f});')
        c.clip(palabras[0][0], palabras[-1][1],
               f'<div class="exp-pie-video" style="bottom:{500 if v else 56}px"><div class="exp-subtitulo" style="font-size:{tam}px"{caja(ancho - 220, tam, em)}>{" ".join(partes)}</div></div>',
               90000, pieza="subtitulo", style="inset:0")


# Lo que suena con cada tratamiento: (cuánto después de entrar, efecto, volumen).
SUENA = {
    "hora": ((0.0, "clicktrain_2", 0.12), (1.45, "impact_1", 0.12)),
    "recorte": ((1.2, "tick_1", 0.08),),
    "documento": ((0.25, "clicktrain_1", 0.09),),
    "cronologia": ((0.2, "clicktrain_3", 0.08),),
    "plano": ((0.2, "tick_1", 0.08),),
    "ficha": ((0.3, "clicktrain_4", 0.08),),
    "teoria": ((0.0, "subtone_1", 0.10),),
    "capitulo": ((0.0, "impact_1", 0.18), (0.0, "subtone_1", 0.12)),
    "preguntas": ((0.0, "subtone_1", 0.16), (0.0, "impact_1", 0.14)),
}


def cues_de(momentos_t: list[dict]) -> list[tuple[float, str, float]]:
    """Los efectos del caso, en (segundo, nombre, volumen). Los usan la mezcla y las pistas del Editor."""
    cues = [(0.0, "riser_1", 0.10)]
    for k, m in enumerate(momentos_t):
        t, t0, dura = tratamiento_de(m), m["t0"], m["t1"] - m["t0"]
        d = partes_de(m)
        if k:
            cues.append((t0, "swish_1", 0.07))
        cues += [(t0 + s, nombre, g) for s, nombre, g in SUENA.get(t, ()) if s < dura]
        if t == "mapa":
            cues += [(t0 + 0.35 + min(1.1, dura / len(d["paradas"])) * n, "tick_1", 0.09) for n in range(len(d["paradas"]))]
        elif t == "tablero":
            cues += [(t0 + 0.4 + 0.6 * n, "tick_1", 0.11) for n in range(len(d["tablero"]))]
        elif t == "ficha":
            cues.append((t0 + max(0.9, dura * 0.38) + 0.2, "impact_1", 0.12))
        elif t == "documento":
            cues += [(t0 + dura / len(d["paginas"]) * n - 0.2, "swish_1", 0.09) for n in range(1, len(d["paginas"]))]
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


def proporcion(proyecto: Path, src: str) -> float:
    """Ancho entre alto de una imagen de public/, entre 0,66 y 1,7; sin Pillow, 4:3."""
    try:
        from PIL import Image

        with Image.open(proyecto / "public" / src) as im:
            return max(0.66, min(1.7, im.width / im.height))
    except (ImportError, OSError):
        return 4 / 3


def mesa(c: Comp, a: dict, momentos_t: list[dict], formato: str) -> None:
    """La superficie donde pasa todo, que corre con la cámara, y la luz de la lámpara y el grano, que no."""
    ancho, alto = FORMATOS[formato]
    margen = (ancho + LOSA, alto + LOSA)
    c.clip(0, c.dur, f'<div class="exp-mesa exp-mesa-{aspecto.EPOCAS[a["epoca"]]["mesa"]}" id="mesa" style="left:{-margen[0]}px;top:{-margen[1]}px;'
           f'width:{ancho + 2 * margen[0]}px;height:{alto + 2 * margen[1]}px"></div>', 1, pieza="adorno", style="inset:0")
    va = [0, 0]
    for k, m in enumerate(momentos_t[1:], 1):
        paso = [RUMBO[(k - 1) % len(RUMBO)][e] * (ancho, alto)[e] for e in (0, 1)]
        # La losa se repite: basta con lo que sobra de cada vuelta entera.
        de = [v % LOSA if p >= 0 else v % LOSA - LOSA for v, p in zip(va, paso)]
        c.at(f'tl.fromTo("#mesa",{{x:{-de[0]},y:{-de[1]}}},{{x:{-de[0] - paso[0]},y:{-de[1] - paso[1]},duration:{PASO:.4f},ease:"{VIAJE}"{",immediateRender:false" if k > 1 else ""}}},{fr(m["t0"]):.4f});')
        va = [v + p for v, p in zip(va, paso)]
    c.clip(0, c.dur, '<div class="exp-luz"></div><div class="exp-grano"></div>', 80000, pieza="adorno", style="inset:0")


def armar(momentos_t: list[dict], archivos: list[list], proyecto: Path, formato: str, datos: dict, total: float,
          subs: list | None = None, sonido: dict | None = None) -> dict:
    """La edición entera: `src/edicion.json`. `archivos[k]` son los del momento k, en el orden de `archivos_de`."""
    proyecto, a, personas = Path(proyecto).resolve(), datos["aspecto"], datos.get("personas") or {}
    ancho, alto = FORMATOS[formato]
    # `editables`: la plantilla funde lo que el Editor cambia en las letras y los subtítulos (`public/edicion.json`).
    c = Comp(max([m["t1"] for m in momentos_t] + [total]), ancho, alto, cid="exp", editables=True)
    c.css.append(aspecto.css(a))
    idioma = datos.get("idioma", "es")
    van = {"fotos": 0, "capitulo": 0, "teoria": 0, "teorias": sum("teoria" in m for m in momentos_t), "personas": personas, "idioma": idioma,
           "tablero": datos.get("tablero") or {"piezas": []}, "puestas": [], "mira": None, "proporcion": lambda s: proporcion(proyecto, s)}
    materiales = [[material_public(proyecto, f, k, j) for j, f in enumerate(archivos[k] if k < len(archivos) else [])]
                  for k in range(len(momentos_t))]
    con, c.huecos = con_huecos(proyecto, [{**m, "material": archivos_de(m, personas)} for m in momentos_t],
                               lambda m: m.get("palabra") or 0, es_local, archivos)
    mesa(c, a, momentos_t, formato)
    for k, m in enumerate(momentos_t):
        t, ultimo = tratamiento_de(m), k + 1 == len(momentos_t)
        van["capitulo"] += t == "capitulo"
        van["teoria"] += t == "teoria"
        c.escena(f"{k + 1} · {NOMBRES[t]}", m["t0"], m["t1"])
        o = Toma(c, a, formato, k, m, c.dur if ultimo else min(c.dur, m["t1"] + PASO), ultimo, [i.get("hueco") for i in con[k]], LETREROS[idioma])
        DIBUJA[t](o, materiales[k], van)
        van["fotos"] += t == "foto"
    subtitulos(c, a, subs or [], formato, momentos_t)
    # Comp.write escribe relativo a la raíz del proyecto.
    antes = Path.cwd()
    os.chdir(proyecto)
    try:
        c.write("src/edicion.json", tokens="public/assets/expediente/expediente.css", audio="sonido.wav", title=datos.get("titulo") or "Expediente", sonido=sonido)
    finally:
        os.chdir(antes)
    return {"capas": c.els, "videos": c.vids}
