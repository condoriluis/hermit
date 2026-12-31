"""expediente.py — de los momentos de un caso, ya con sus segundos, a la edición entera (`src/edicion.json`).

Todo pasa sobre una sola mesa. Cada momento tiene en ella su sitio para todo el video (`camara.py`): sus papeles caen ahí cuando toca y
ahí se quedan. Lo que se mueve es la cámara, que va de uno a otro, se acerca al detalle que se nombra (`Toma.mira`) y, antes de las
preguntas, se aleja a verlo todo. El agente dice qué se ve en cada palabra; aquí se decide dónde va cada cosa en cada formato, cómo llega y
qué suena. Lo mismo de entrada da siempre el mismo video.

    armar(momentos_t, archivos, proyecto, formato, datos, total, subs, sonido)   →  src/edicion.json
    poner_entradas(momentos_t, habla, datos)      cuándo entra cada cosa: en la palabra que la nombra. Antes que las otras dos
    cues_de(momentos_t)                                                                  →  los efectos, con su segundo

Cada momento son capas del contrato (`video-base/scripts/comp.py`): los papeles y los dibujos, que son adornos; las fotos y los
clips, cada uno su material; y las letras, siempre en capas editables con la caja donde caben (`data-caja`). Las de la
mesa llevan la clase `exp-m` y la plantilla las mueve juntas con la cámara (`#mundo`); duran hasta la última vez que entran en cuadro. El
tablero es uno solo: cada vez que se vuelve a él, suma lo nuevo.
"""
import copy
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
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import maquetas  # noqa: E402
import texturas  # noqa: E402
from bancos import es_local  # noqa: E402
from objetos import cordon, cosa  # noqa: E402
from retratos import silueta  # noqa: E402
from camara import Camara, acomodar, corre, encuadre, une  # noqa: E402
from comp import FPS, Comp, esc, fr  # noqa: E402
from declaracion import caja, con_huecos, marca_de  # noqa: E402
from dibujos import dibujo  # noqa: E402
from hechos import contiene  # noqa: E402
from mapas import ZONA_PLANTA, Calles, Paises, Planta, camino, tramo  # noqa: E402
import medidas  # noqa: E402
from medidas import mide, parte  # noqa: E402
from momentos import palabras_de  # noqa: E402
from revisar import FORMATOS, PARTES, RESERVADO, archivos_de, partes_de, reloj_de, tratamiento_de  # noqa: E402
from subtitulos import palabras_vistas  # noqa: E402

CUADRO = 1 / FPS
# Lo que tarda la cámara en estar casi quieta sobre lo que toca.
PASO = 15 * CUADRO
# La letra más chica de un cuadro, en px.
MINIMA = 40
ALTURA = {"titulo": None, "texto": 1.24}
# A qué tamaño están sobre la mesa las hojas que llenan el cuadro: la cámara se acerca hasta que lo hacen.
HOJA = 0.8
HOJAS = ("mapa", "plano", "documento", "clip", "capitulo", "cronologia", "foto")
# Lo que está entre la mesa y la cámara corre más que ella.
CERCA_DE_LA_CAMARA = 1.3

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


# Palabras largas que no nombran nada.
VACIAS = set("para como este esta esto entre donde sobre desde cuando hasta había tenía estaba estaban habían desde alguien nadie with from that this there where when about were been have".split())


def reparto(n: int, desde: float, dura: float) -> list[float]:
    """`n` entradas seguidas, a paso parejo, que dejan leer la última."""
    paso = max(0.12, min(1.0, (dura - desde - 0.9) / max(1, n - 1)))
    return [desde + k * paso for k in range(n)]


def _cosas(m: dict, datos: dict) -> list[str]:
    """Lo que entra de a poco en un momento, cada cosa con las palabras que la nombran, en el orden en que se dibuja."""
    t, d, personas = tratamiento_de(m), partes_de(m), datos.get("personas") or {}
    quien = lambda i: " ".join(str((personas.get(i) or {}).get(k) or "") for k in ("nombre", "papel"))
    if t == "mapa":
        return [f"{p['nombre']} {p.get('hora') or ''}" for p in d["paradas"]]
    if t == "cronologia":
        filas = [f"{h['cuando']} {h['que']}" for h in d["hitos"]]
        if d.get("hueco"):
            filas.insert(d["hueco"]["tras"], d["hueco"]["texto"])
        return filas
    if t == "tablero":
        piezas = {p["id"]: p for p in datos["tablero"]["piezas"]}
        return [quien(piezas[i]["persona"]) if "persona" in piezas[i] else f"{piezas[i]['nombre']} {piezas[i].get('nota') or ''}" for i in d["tablero"]]
    if t == "plano":
        return [p["que"] for p in d["marcas"]]
    if t == "testimonios":
        return [f"{quien(x['persona'])} {x.get('marca') or ''}" for x in d["testimonios"]]
    if t == "teoria":
        return [x["que"] for x in (*d["favor"], *d["contra"])]
    if t == "documento":
        return [f"{p if k or len(d['paginas']) == 1 else ''} página {k + 1}" for k, p in enumerate(d["paginas"])]
    return list(d["preguntas"]) if t == "preguntas" else []


def poner_entradas(momentos_t: list[dict], habla: list[tuple[float, float, str]], datos: dict) -> None:
    """`entra` en cada momento: los segundos, desde que empieza, en que llega cada una de sus cosas. Es cuando la voz la nombra;
    una que nadie nombra entra repartida entre sus vecinas. `habla`: (inicio, fin, palabra) de la transcripción."""
    raiz = lambda texto: {w[:5] for w in palabras_de(texto) if (len(w) > 3 and w not in VACIAS) or (len(w) > 1 and w[0].isdigit())}
    for k, m in enumerate(momentos_t):
        t, cosas, dura = tratamiento_de(m), _cosas(m, datos), m["t1"] - m["t0"]
        if not cosas:
            continue
        desde, tope = PASO * 0.7 if k else 0.1, max(0.3, dura - 0.9)
        suena = [(ini - m["t0"], {w[:5] for w in palabras_de(p)}, " ".join(palabras_de(p))) for ini, _, p in habla if m["t0"] - 0.05 <= ini < m["t1"]]
        # Lo que va en fila entra en su orden; un testigo, una razón o una pieza, cuando se nombra.
        en_fila = t in ("mapa", "cronologia", "documento", "preguntas")
        dicho: list[float | None] = []
        for cosa in cosas:
            va = max([x for x in dicho if x is not None], default=-1.0) if en_fila else -1.0
            if t == "preguntas":  # se dice tal cual: se busca por como empieza
                empieza = palabras_de(cosa)[:2]
                hallada = next((a[0] for a, b in zip(suena, suena[1:]) if a[0] > va and [a[2], b[2]] == empieza), None)
            else:
                claves = raiz(cosa)
                hallada = next((ini for ini, ws, _ in suena if ini > va and ws & claves), None)
            dicho.append(hallada)
        fuera, parejo = [], reparto(len(cosas), desde, dura)
        for n, x in enumerate(dicho):
            if x is None and t == "tablero":  # lo que ya se sabía se pone de una vez, para lo que sí se nombra
                x = desde + 0.1 + 0.25 * sum(y is None for y in dicho[:n])
            elif x is None:
                despues = next((y for y in dicho[n + 1:] if y is not None), None)
                x = parejo[n] if not n else fuera[-1] + 0.8 if despues is None else (fuera[-1] + max(despues, fuera[-1])) / 2
            x = min(tope, max(desde, x - 0.1))
            fuera.append(max(x, fuera[-1] + 0.3) if n and en_fila else x)
        if t in ("tablero", "testimonios"):  # el cuadro no espera vacío
            fuera[fuera.index(min(fuera))] = desde
        elif en_fila:
            fuera[0] = desde
        elif t == "teoria":  # cada papel se llena de arriba abajo, sin dejar huecos
            f = len(partes_de(m)["favor"])
            fuera = sorted(fuera[:f]) + sorted(fuera[f:])
        # Dos cosas nunca caen en el mismo cuadro.
        for n in sorted(range(len(fuera)), key=lambda j: fuera[j])[1:]:
            while any(abs(fuera[n] - y) < 0.2 for j, y in enumerate(fuera) if j != n):
                fuera[n] += 0.1
        m["entra"] = [round(x, 3) for x in fuera]
        if t == "preguntas":  # y cuándo se dice cada palabra suya, si se dice tal cual
            dichas = [a[2] for a in suena]
            m["dicho"] = []
            for q in cosas:
                suyas = ["".join(palabras_de(w)) for w in q.split()]
                j = next((j for j in range(len(dichas) - len(suyas) + 1) if dichas[j:j + len(suyas)] == suyas), None)
                m["dicho"].append(None if j is None else [round(max(desde, a[0] - 0.05), 3) for a in suena[j:j + len(suyas)]])


class Toma:
    """Un momento mientras se arma: su tramo, su altura en la pila y lo que se repite en todos los tratamientos."""

    def __init__(self, c: Comp, a: dict, formato: str, k: int, m: dict, huecos: list, rotulos: dict,
                 sitio: tuple[float, float] = (0, 0), escala: float = 1):
        self.c, self.k, self.m, self.d, self.r = c, k, m, partes_de(m), rotulos
        self.a, self.epoca = a, aspecto.EPOCAS[a["epoca"]]
        self.ancho, self.alto = FORMATOS[formato]
        self.v = formato == "vertical"
        self.t0, self.t1, self.sale = fr(m["t0"]), fr(m["t1"]), min(c.dur, fr(m["t1"] + PASO))
        self.dura = self.t1 - self.t0
        # Los segundos que tarda en caer lo que se pone ahora: un papel que no se lee aún no está en la mesa.
        self.tarda = 0.0
        self.z = 10 + k * 10
        # Dónde empieza en la mesa el cuadro en que se dibuja este momento, y a qué tamaño está ahí.
        self.sitio, self.escala = sitio, escala
        self.cajas, self.capas, self.focos = [], [], []
        self.huecos = huecos or [None]
        self.azar = random.Random(f"{k}-{m.get('palabra')}")
        # Dónde se pone lo de este momento: lejos de los bordes, de los subtítulos y de lo que la red tapa.
        self.zona = (90, 200, 900, 1080) if self.v else (96, 54, 1728, 820)

    @property
    def llega(self) -> float:
        """Cuándo se empieza a contar: con la cámara ya casi quieta."""
        return PASO * 0.7 if self.k else 0.1

    def entran(self, n: int) -> list[float]:
        """Cuándo entra cada una de las `n` cosas del momento: en la palabra que la nombra (`poner_entradas`)."""
        suyas = self.m.get("entra") or []
        return suyas if len(suyas) == n else reparto(n, self.llega, self.dura)

    # ---- las letras

    def el(self, clase: str, texto: str, tam: int, ancho: float, caben: int = 1, letra: str = "texto", dentro: str | None = None,
           estilo: str = "") -> tuple[str, str, int]:
        """Un texto con su caja: (su HTML, su id, lo que mide de alto)."""
        fuente = self.epoca[letra]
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
        return self.el(f"exp-chapa {clase}", texto, tam, ancho, 1)

    def giro(self, k: float = 1) -> float:
        return round(self.azar.uniform(0.35, 1) * self.azar.choice((-1, 1)) * self.epoca["gira"] * k, 2)

    # ---- las capas

    def capa(self, html: str, z: int, sitio: tuple | None = None, pieza: str = "tarjeta", hueco: str | None = None, suelta: bool = False) -> str:
        """Una capa en su `sitio` (x, y, ancho, alto) del cuadro de este momento, puesta en la mesa. Cae con las demás y ahí se queda.
        `suelta`: no cuenta para saber cuánto ocupa el momento."""
        x, y, w, h = sitio or (0, 0, self.ancho, self.alto)
        if not suelta:
            self.cajas.append((x, y, w, h))
        k = self.escala
        if k != 1:
            html = f'<div class="exp-escala" style="width:{w:.0f}px;height:{h:.0f}px;transform:scale({k})">{html}</div>'
        en = self.en_la_mesa((x, y, w, h))
        capa = self.c.clip(self.t0 + self.tarda, self.c.dur, html, self.z + z, pieza=pieza, cls=f"{self.c.capa} exp-m", hueco=hueco,
                           style="left:{:.0f}px;top:{:.0f}px;width:{:.0f}px;height:{:.0f}px".format(*en))
        self.capas.append((self.c.els[-1], en))
        if self.k or self.tarda:
            self.cae_en_la_mesa(capa, (x, y))
        return capa

    def cae_en_la_mesa(self, capa: str, esquina: tuple) -> None:
        """Las capas de un momento caen a la vez y como una sola cosa: con el centro de su cuadro de eje."""
        k = self.escala
        self.c.at(f'tl.fromTo("#{capa}",{{scale:1.09,opacity:0,transformOrigin:"{(self.ancho / 2 - esquina[0]) * k:.0f}px {(self.alto * 0.42 - esquina[1]) * k:.0f}px"}},'
                  f'{{scale:1,opacity:1,duration:{min(0.36, self.dura):.4f},ease:"power2.out"}},{self.t0 + self.tarda:.4f});')

    def en_la_mesa(self, caja: tuple) -> tuple:
        k = self.escala
        return self.sitio[0] + caja[0] * k, self.sitio[1] + caja[1] * k, caja[2] * k, caja[3] * k

    def mira(self, t: float, caja: tuple | None = None, mas: float = 1.7, menos: float = 0.2, donde: tuple | None = None) -> None:
        """La cámara va a `caja` (de este cuadro) en ese segundo del momento, o al momento entero."""
        self.focos.append((t, caja, mas, menos, donde))

    def vistas(self) -> list[tuple[float, tuple]]:
        """Desde dónde se mira en cada segundo. Entre una vista y la siguiente hay tiempo de leer."""
        formato, k = (self.ancho, self.alto), self.escala
        focos = sorted(self.focos if any(f[0] <= 0 for f in self.focos) else [(0, None, 1, 1, None), *self.focos], key=lambda f: f[0])
        fuera: list = []
        for t, caja, mas, menos, donde in focos:
            if fuera and (t - fuera[-1][0] < 1.15 or self.dura - t < 1.1):
                continue
            va = encuadre(self.en_la_mesa(caja), donde or self.zona, formato, menos / k, mas / k) if caja else (
                *self.en_la_mesa((self.ancho / 2, self.alto / 2, 0, 0))[:2], 1 / k)
            fuera.append((t, va))
        return [(self.t0 + t, v) for t, v in fuera]

    def dibuja(self, svg: str, z: int, clase: str = "", dentro: tuple | None = None, suelta: bool = False) -> str:
        """Un dibujo a todo el cuadro, o del tamaño de su hoja."""
        w, h = dentro[2:] if dentro else (self.ancho, self.alto)
        return self.capa(f'<svg class="{clase}" viewBox="0 0 {w:.0f} {h:.0f}">{svg}</svg>', z, dentro, "adorno", suelta=suelta)

    # ---- el movimiento

    def a_(self, sel: str, desde: str, hasta: str, t: float, dura: float, curva: str = "power3.out") -> None:
        t = min(t, max(0.0, self.dura - 0.4))
        dura = max(CUADRO, min(dura, self.sale - self.t0 - t))
        self.c.at(f'tl.fromTo("{sel}",{{{desde}}},{{{hasta},duration:{dura:.4f},ease:"{curva}"}},{self.t0 + t:.4f});')

    def mueve(self, sel: str, pasos: list[tuple[float, float]], que: str = "y", mas: str = "") -> None:
        """`que` de `sel`, de un valor al siguiente en cada segundo de `pasos`: [(0, 0), (1.2, 14), …]."""
        for n, ((_, de), (t, a)) in enumerate(zip(pasos, pasos[1:])):
            dura = min(0.55, max(CUADRO, (pasos[n + 2][0] if n + 2 < len(pasos) else self.sale - self.t0) - t))
            self.c.at(f'tl.fromTo("{sel}",{{{que}:{de:.2f}{mas}}},{{{que}:{a:.2f},duration:{dura:.4f},ease:"back.out(1.6)"{",immediateRender:false" if n else ""}}},{self.t0 + t:.4f});')

    def sale_(self, ids: list[str], t: float, paso: float = 0.14, y: int = 26) -> None:
        for n, i in enumerate(ids):
            if not self.k and t < 0.3:  # el primer cuadro del video ya dice de qué va: su letra no espera
                continue
            self.a_(f"#{i}", f"y:{y},opacity:0", "y:0,opacity:1", t + n * paso, 0.45)

    def traza(self, i: str, t: float, dura: float, curva: str = "power1.inOut") -> None:
        self.a_(f"#{i}", "strokeDashoffset:1.02", "strokeDashoffset:0", t, dura, curva)

    def cae(self, i: str, t: float, gira: float = 0) -> None:
        self.a_(f"#{i}", f"scale:1.22,rotation:{gira * 2.4},opacity:0", f"scale:1,rotation:{gira},opacity:1", t, 0.42, "back.out(1.3)")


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
    """Una hoja sobre la mesa: su sombra de contacto, su grano, un doblez y una punta que se levanta. Las letras van en otra capa, con
    el mismo giro."""
    w, h = sitio[2:]
    corta = f"clip-path:path('{rasgado(w, h, o.azar, lados)}')" if lados else ""
    otra = f'<div class="exp-otra" style="transform:rotate({-giro * 2 - 1.2:.1f}deg);{corta}"></div>' if detras else ""
    dobla = f'<i class="exp-doblez-{o.azar.choice("abc")}"></i>' if min(w, h) > 420 else ""
    punta = f'<i class="exp-punta exp-punta-{o.azar.choice(("izq", "der"))}"></i>' if not lados else ""
    return o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)">{otra}<i class="exp-sombra"></i>'
                  f'<div class="exp-papel {clase}" style="{corta}"><i class="exp-fibra"></i>{dobla}{punta}</div>{prende(o, w) if pin else ""}</div>', z, sitio, "adorno")


def hoja(o: Toma, clase: str = "") -> str:
    """La hoja de un momento que llena el cuadro: con su borde y su sombra, que se ven al alejarse."""
    return papel(o, (0, 0, o.ancho, o.alto), 1, 0, clase, pin=False)


def donde_dice(texto: str, algo: str, fuente: str, tam: float, ancho: float, alto: float) -> tuple[float, float, float, float]:
    """La caja de `algo` dentro de `texto` ya partido en renglones de `alto`."""
    nombre, n = aspecto.FUENTES[fuente][2], texto.find(algo)
    van, lineas, cuenta = parte(texto, ancho, tam, nombre), [], 0
    for k, linea in enumerate(van):
        a, z = max(n, cuenta), min(n + len(algo), cuenta + len(linea))
        if a < z:
            lineas.append((k, mide(linea[:a - cuenta], tam, nombre), mide(linea[:z - cuenta], tam, nombre)))
        cuenta += len(linea) + 1
    if not lineas:
        return 0, 0, ancho, alto
    if len(lineas) > 1:  # de varios renglones, el ancho entero: ninguno a medias
        return 0, lineas[0][0] * alto, ancho, (lineas[-1][0] - lineas[0][0] + 1) * alto
    x0 = lineas[0][1]
    return x0, lineas[0][0] * alto, max(q[2] for q in lineas) - x0, (lineas[-1][0] - lineas[0][0] + 1) * alto


def su_renglon(texto: str, algo: str, fuente: str, tam: float, ancho: float, alto: float) -> tuple[float, float, float, float]:
    """La caja del renglón que dice `algo`, entero, con el de arriba: lo que hace falta para entenderlo."""
    van, n = parte(texto, ancho, tam, aspecto.FUENTES[fuente][2]), texto.find(algo)
    k, cuenta = 0, 0
    while k < len(van) - 1 and cuenta + len(van[k]) < n:
        cuenta += len(van[k]) + 1
        k += 1
    dos = van[max(0, k - 1):k + 1]
    return 0, max(0, k - 1) * alto, max(mide(q, tam, aspecto.FUENTES[fuente][2]) for q in dos), len(dos) * alto


def con_aire(caja: tuple, dx: float, dy: float, aire: float = 60) -> tuple:
    """`caja` corrida y con algo de aire alrededor."""
    return caja[0] + dx - aire, caja[1] + dy - aire, caja[2] + 2 * aire, caja[3] + 2 * aire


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
    r, m = (235, 44) if o.v else (300, 48)
    lado = 2 * (r + m)
    cx = cy = lado / 2
    caja = ((o.ancho - lado) / 2, 190, lado, lado) if o.v else (130, 464 - lado / 2, lado, lado)
    manos = [o.c.uid("mano") for _ in range(2)]
    fin_m, fin_h = mi * 6, (h % 12) * 30 + mi / 2
    # Lo que falta para la hora, en el borde: se cierra a la vez que las manecillas.
    arco = o.c.uid("arco")
    _esfera(o, caja, manos, r, f'<circle class="exp-arco" id="{arco}" cx="{cx}" cy="{cy}" r="{r + 14}" pathLength="1" transform="rotate(-90 {cx} {cy})"/>')
    para = min(1.5, o.dura * 0.42)
    for i, fin, vueltas in ((manos[0], fin_h, 50), (manos[1], fin_m, 600)):
        o.a_(f"#{i}", f'rotation:{fin - vueltas},svgOrigin:"{cx} {cy}"', f"rotation:{fin}", 0, para, "power2.out")
    o.traza(arco, 0, para, "power2.out")
    nota = (110, 770, 860, 480) if o.v else (900, 150, 880, 630)
    giro, ancho = o.giro(0.6), nota[2] - 120
    o.tarda = fr(max(1.2, para)) if o.k and o.dura - max(1.2, para) > 1.1 else 0
    papel(o, nota, 1, giro)
    piezas = [o.el("exp-tinta", o.d["dia"], 48, ancho, 1)] if o.d.get("dia") else []
    piezas.append(o.el("exp-gran-hora", str(o.d["hora"]), 200 if o.v else 250, ancho, 1, "titulo"))
    piezas.append(o.el("exp-tinta", o.d["que"], 56, ancho, 2 if o.v else 3))
    o.capa(columna("".join(p[0] for p in piezas), giro, "exp-medio exp-ejes" if o.v else "exp-medio exp-aire"), 2, nota)
    o.tarda = 0
    o.sale_([p[1] for p in piezas], max(1.2, para) + 0.1 if o.k else 0.12)
    if o.k:  # primero el reloj corriendo; luego, qué pasó a esa hora
        o.mira(0, caja, 1.6)
        o.mira(max(1.2, para))


def mapa(o: Toma, srcs: list, van: dict) -> None:
    """La hoja del mapa, con las paradas en el orden en que pasaron y a qué hora."""
    d, paradas = o.d, o.d["paradas"]
    # El mapa llena el cuadro; las letras, solo de `izq` a `der` y de `arriba` a `abajo`.
    w, h = o.ancho, o.alto
    izq, der, abajo = (70, w - 70, 1290) if o.v else (96, w - 96, 880)
    arriba = (340 if o.v else 190) if d.get("titulo") else (200 if o.v else 60)
    zona = (210, arriba + 90, w - 420, abajo - arriba - 260) if o.v else (330, arriba + 50, w - 660, abajo - arriba - 180)
    calle = "x" in paradas[0]
    obstaculos: list[tuple] = [(izq, abajo - 70, 480, 70)]
    calles_letras = []
    if calle:
        m = Calles(zona)
        fondo = "".join(f'<path class="exp-agua" d="{camino([m.punto(p) for p in a])}Z"/>' for a in d.get("agua") or [])
        vias = [(c, [m.punto(p) for p in c["puntos"]]) for c in d.get("calles") or []]
        for clase in ("exp-borde-calle", "exp-calle"):
            fondo += "".join(f'<path class="{clase}{" exp-ancha" if c.get("ancha") else ""}" d="{camino(ps)}"/>' for c, ps in vias)
        for c, ps in vias:
            if c.get("nombre") and (sitio := _al_lado(ps, [m.punto(p) for p in paradas], w, abajo, arriba, mide(c["nombre"], 40, aspecto.FUENTES[o.epoca["texto"]][2]) + 40)):
                calles_letras.append((c["nombre"], *sitio))
    else:
        m = Paises(paradas, w, h, zona)
        fondo = f'<rect class="exp-agua" width="{w}" height="{h}"/><path class="exp-tierra" d="{m.tierra}"/>'
    ps = [m.punto(p) for p in paradas]
    con_ruta = d.get("ruta", True) and len(ps) > 1
    llegan = o.entran(len(ps))
    ruta = ""
    for n, (a, b) in enumerate(zip(ps, ps[1:]) if con_ruta else ()):
        i, segura = o.c.uid("r"), paradas[n + 1].get("seguro", True)
        ruta += (f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{w}" height="{h}"><path class="exp-mascara" id="{i}" pathLength="1" d="{tramo(a, b)}"/></mask>'
                 f'<path class="exp-ruta{"" if segura else " exp-duda"}" mask="url(#{i}-m)" d="{tramo(a, b)}"/>')
        o.traza(i, llegan[n] + 0.15, max(0.3, llegan[n + 1] - llegan[n] - 0.1))
    marcas = [o.c.uid("p") for _ in ps]
    pines = "".join(f'<g id="{i}"><circle class="exp-halo" cx="{a:.0f}" cy="{b:.0f}" r="34"/><circle class="exp-pin{"" if p.get("seguro", True) else " exp-pin-duda"}" cx="{a:.0f}" cy="{b:.0f}" r="17"/></g>'
                    for i, (a, b), p in zip(marcas, ps, paradas))
    pliegues = "".join(f'<path class="exp-pliegue" d="M{w * f:.0f} 0V{h}"/>' for f in ((0.5,) if o.v else (0.25, 0.5, 0.75))) + f'<path class="exp-pliegue" d="M0 {h * 0.5:.0f}H{w}"/>'
    hoja(o)
    o.capa(f'<div class="exp-hoja-mapa"><svg viewBox="0 0 {w} {h}">{fondo}{pliegues}{ruta}{pines}</svg><i class="exp-fibra"></i></div>', 2, None, "adorno")
    if len(ps) > 1:  # la cámara sigue la ruta hasta donde se acaba
        entera = une([(a - 300, b - 150, 600, 300) for a, b in ps])
        acerca = max(1.4, llegan[-1] - 0.5)
        o.mira(acerca, entera, 1.4, 1.1)
    for i, (a, b), t in zip(marcas, ps, llegan):
        o.a_(f"#{i}", f'scale:0,svgOrigin:"{a:.0f} {b:.0f}"', "scale:1", t, 0.4, "back.out(2)")
    for nombre, cx, cy, ang, largo in calles_letras:
        html, _, _ = o.el("exp-calle-letra", nombre, 40, largo, 1)
        s = abs(math.sin(math.radians(ang))) * largo + 50
        c_ = abs(math.cos(math.radians(ang))) * largo + 50
        obstaculos.append((cx - c_ / 2, cy - s / 2, c_, s))
        o.capa(f'<div class="exp-gira exp-centro" style="transform:rotate({ang:.1f}deg)">{html}</div>', 3, (cx - largo / 2, cy - 28, largo, 56), "texto")
    # Un nombre no pisa otro, ni un pin, ni la ruta de los demás si puede evitarlo.
    puntos = [(a - 40, b - 40, 80, 80) for a, b in ps]
    sobre_ruta = [(a[0] + (b[0] - a[0]) * f - 8, a[1] + (b[1] - a[1]) * f - 8, 16, 16) for a, b in (zip(ps, ps[1:]) if con_ruta else ())
                  for f in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9)]
    for n, (p, (a, b)) in enumerate(zip(paradas, ps)):
        tam = 46
        cuanto = max(mide(t, tam, aspecto.FUENTES[f][2]) for t, f in ((p["nombre"], o.epoca["texto"]), (str(p.get("hora") or ""), o.epoca["texto"])))
        lw, lh = min(520, cuanto + 44), 68 + (60 if p.get("hora") else 0)
        sitios = [(a + 40, b - lh / 2), (a - 40 - lw, b - lh / 2), (a - lw / 2, b - 46 - lh), (a - lw / 2, b + 46), (a + 30, b + 36), (a - 30 - lw, b + 36),
                  (a + 30, b - 36 - lh), (a - 30 - lw, b - 36 - lh)]
        choca = lambda s: sum(_pisa((*s, lw, lh), q) for q in [*obstaculos, *[q for j, q in enumerate(puntos) if j != n]]) + 0.15 * sum(_pisa((*s, lw, lh), q) for q in sobre_ruta) + 4 * (
            s[0] < izq or s[0] + lw > der or s[1] < arriba - 10 or s[1] + lh > abajo - 14)
        sx, sy = min(sitios, key=choca)
        sx, sy = max(izq, min(der - lw, sx)), max(arriba - 10, min(abajo - 14 - lh, sy))
        obstaculos.append((sx, sy, lw, lh))
        html, i1, _ = o.el("exp-parada", p["nombre"], tam, lw - 36, 1)
        ids = [i1]
        if p.get("hora"):
            suya, i2, _ = o.el("exp-parada-hora", str(p["hora"]), tam, lw - 36, 1)
            html, ids = suya + html, [i2, i1]
        lado = "flex-start" if sx > a else "flex-end" if sx + lw < a else "center"
        o.capa(f'<div class="exp-columna exp-medio" style="align-items:{lado}">{html}</div>', 4, (sx, sy, lw, lh))
        o.sale_(ids, llegan[n] + 0.08, 0.06, 14)
    if d.get("titulo"):
        html, i, _ = o.el("exp-tinta exp-cabecera", d["titulo"], 76, der - izq - 80, 1, "titulo")
        o.capa(f'<div class="exp-columna exp-medio">{html}</div>', 4, (izq, 180 if o.v else 50, der - izq, 130))
        o.sale_([i], 0.1)
        if len(ps) > 1 and o.dura - acerca > 1.1:  # al acercarse no se queda a medio cortar
            o.a_(f"#{o.capas[-1][0]['id']} .exp-columna", "opacity:1", "opacity:0", acerca, 0.3, "none")
    letreros = [o.r["croquis"]] if calle else []
    if any(not p.get("seguro", True) for p in paradas):
        letreros.append("- - " + o.r["sin_confirmar"])
    if letreros:
        o.capa(f'<div class="exp-fila">{"".join(o.el("exp-leyenda", t, 40, 460, 1)[0] for t in letreros)}</div>', 4, (izq, abajo - 64, der - izq, 60), "texto")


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
        medio = o.el("exp-medio-prensa", d["medio"], 60, dentro, 1, "titulo")
        fecha = o.el("", d["fecha"], 40, dentro, 1)
        bloques, alto = medio[0] + fecha[0], medio[2] + fecha[2] + 22
        for k, tam, caben in (("titular", 92, 5), ("texto", 50, 11)):
            if d.get(k):
                tam_ = max(MINIMA, round(tam * f))
                letra = "titulo" if k == "titular" else "texto"
                n = max(1, min(99, renglones(d[k].upper() if letra == "titulo" and o.epoca["mayus"] else d[k], o.epoca[letra], tam_, dentro)))
                p = o.el(f"exp-{k}", d[k], tam_, dentro * 0.97, n, letra, marcado(d[k], marca if (k == "titular") == en_titular else None, "exp-pluma", im))
                bloques, alto = bloques + p[0], alto + p[2]
        pie = o.el("exp-pie", o.r["compuesto"], 40, dentro, 1)
        alto += pie[2] + 200
        if alto <= tope or f <= 0.45:
            break
        f -= 0.05
    x0, y0, zw, zh = o.zona
    sitio = (x0 + (zw - w) / 2 + (0 if o.v else (60 if o.k % 2 else -60)), y0 + max(0, (zh - alto) / 2), w, min(alto, tope + 60))
    giro = o.giro()
    # Dónde queda la frase subrayada: la cámara se le acerca cuando se subraya.
    k_, letra_ = ("titular", "titulo") if en_titular else ("texto", "texto")
    tam_m = max(MINIMA, round((92 if en_titular else 50) * f))
    alto_r = tam_m * (o.epoca["alto"] if en_titular else ALTURA["texto"])
    arriba_ = 62 + medio[2] + fecha[2] + 49
    if not en_titular and d.get("titular"):
        tt = max(MINIMA, round(92 * f))
        arriba_ += renglones(d["titular"].upper() if o.epoca["mayus"] else d["titular"], o.epoca["titulo"], tt, dentro) * tt * o.epoca["alto"] + 22
    dicho_ = d[k_].upper() if en_titular and o.epoca["mayus"] else d[k_]
    suya = donde_dice(dicho_, marca.upper() if en_titular and o.epoca["mayus"] else marca, o.epoca[letra_], tam_m, dentro * 0.97, alto_r)
    subraya = max(o.llega + 0.2, o.dura * 0.3)
    o.mira(subraya - 0.25, con_aire(suya, sitio[0] + 65, sitio[1] + arriba_), 1.7, 1.12)
    papel(o, sitio, 2, giro, "exp-periodico", "abajo arriba", detras=True)
    o.capa(columna(bloques + pie[0], giro, "exp-prensa"), 3, sitio)
    o.a_(f"#{im}", 'backgroundSize:"0% 0.12em"', 'backgroundSize:"100% 0.12em"', subraya, min(1.3, o.dura * 0.35), "power1.inOut")


def _esfera(o: Toma, caja: tuple, manos: list[str], r: float, delante: str = "", z: int = 2) -> None:
    """Un reloj de bulto. Sus manecillas parten de las doce: `manos` son sus ids, la de las horas y la de los minutos."""
    cx = cy = caja[2] / 2
    k = r / 235
    ticks = "".join(f'<path class="{"exp-tick-gordo" if j % 5 == 0 else "exp-tick"}" transform="rotate({j * 6} {cx} {cy})" '
                    f'd="M{cx} {cy - r + 16 * k:.0f}v{(34 if j % 5 == 0 else 15) * k:.0f}"/>' for j in range(60))
    o.capa('<div class="exp-reloj"><i class="exp-fibra"></i></div>', z, caja, "adorno")
    o.dibuja(f'{ticks}{delante}<path class="exp-mano-h" id="{manos[0]}" d="M{cx} {cy + 34 * k:.0f}V{cy - r * 0.52:.0f}"/>'
             f'<path class="exp-mano-m" id="{manos[1]}" d="M{cx} {cy + 44 * k:.0f}V{cy - r * 0.8:.0f}"/><circle class="exp-eje" cx="{cx}" cy="{cy}" r="15"/>', z + 1, "", caja)
    o.capa('<div class="exp-cristal"></div>', z + 2, caja, "adorno")


def cronologia(o: Toma, srcs: list, van: dict) -> None:
    """Las horas de un caso, puestas a lo largo de su camino y de noche: una luz se enciende en cada una, alguien o algo avanza de una a
    otra y el reloj corre con ello. En el rato que nadie explica, la luz se apaga y se le pierde de vista."""
    d, hitos, hueco, cual = o.d, o.d["hitos"], o.d.get("hueco"), o.d.get("camino") or "hilo"
    filas = [("hito", h) for h in hitos]
    if hueco:
        filas.insert(hueco["tras"], ("hueco", hueco))
    n_, llegan, W, H = len(filas), o.entran(len(filas)), o.ancho, o.alto
    horas = [reloj_de(h["cuando"]) for h in hitos]
    corre_ = all(horas)
    eje = 236 if o.v else 432
    # Con lo que se acerca la cámara, la última etiqueta no llega al subtítulo ni ninguna al borde.
    ini, fin = ((430 if d.get("titulo") else 210), 1272) if o.v else (96, W - 120)
    ancha = 626
    paso = (fin - ini) / n_
    # Dónde está cada cosa a lo largo del camino.
    pos = [ini + paso * k + (min(paso / 2, 96) if o.v else 90) for k in range(n_)]
    en = lambda q: (eje, q) if o.v else (q, eje)
    papel(o, (0, 0, W, H), 1, 0, "exp-noche", pin=False)
    ig = o.c.uid("luz")
    luces = [o.c.uid("n") for _ in filas]
    oscuro = o.c.uid("sin")
    donde_hueco = hueco["tras"] if hueco else None
    faroles = ""
    for k, i in enumerate(luces):
        (cx, cy), lado = en(pos[k]), 74
        fx, fy = (cx + lado, cy) if o.v else (cx, cy + lado)
        faroles += (f'<circle class="exp-n-sombra" cx="{fx + 6:.0f}" cy="{fy + 9:.0f}" r="17"/><circle class="exp-n-farol" cx="{fx:.0f}" cy="{fy:.0f}" r="17"/>'
                    f'<g id="{i}"><circle cx="{cx:.0f}" cy="{cy:.0f}" r="250" fill="url(#{ig})"/><circle class="exp-n-bombilla" cx="{fx:.0f}" cy="{fy:.0f}" r="11"/></g>')
    defs = f'<defs><radialGradient id="{ig}"><stop class="exp-n-luz" offset="0" stop-opacity="0.72"/><stop class="exp-n-luz" offset="0.42" stop-opacity="0.26"/><stop class="exp-n-luz" offset="1" stop-opacity="0"/></radialGradient></defs>'
    o.dibuja(f'{defs}{maquetas.noche(cual, o.azar, W, H, eje, pos, o.v)}{faroles}', 2, "exp-recorta", (0, 0, W, H))
    for k, i in enumerate(luces):
        if k != donde_hueco:
            o.a_(f"#{i}", "opacity:0.12", "opacity:1", llegan[k], 0.3, "power2.out")
            continue
        # La única encendida desde el principio: parpadea y se apaga.
        t = llegan[k]
        o.a_(f"#{i}", "opacity:0.8", "opacity:0.8", 0, CUADRO, "none")
        for j, (de, a) in enumerate(((0.8, 0.15), (0.15, 0.7), (0.7, 0.0))):
            o.c.at(f'tl.fromTo("#{i}",{{opacity:{de}}},{{opacity:{a},duration:0.0667,ease:"none",immediateRender:false}},{o.t0 + min(t + j * 0.14, o.dura - 0.2):.4f});')
        a, b = pos[k] - paso * 0.42, pos[k] + paso * 0.42
        que = f'<rect class="exp-n-nada" x="{-40 if o.v else a:.0f}" y="{a if o.v else -40:.0f}" width="{W + 80 if o.v else b - a:.0f}" height="{b - a if o.v else H + 80:.0f}"/>'
        o.dibuja(f'<filter id="{oscuro}-f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="30"/></filter><g id="{oscuro}" filter="url(#{oscuro}-f)">{que}</g>', 5, "exp-recorta", (0, 0, W, H))
        o.a_(f"#{oscuro}", "opacity:0", "opacity:1", t + 0.2, 0.5, "none")
    # Quien va por el camino. En una calle se le pierde en el hueco y ya no se le ve; un tren sigue, a oscuras.
    lado, i, im = {"calle": 224, "via": 230}.get(cual, 170), o.c.uid("va"), o.c.uid("va")
    quien = {"calle": maquetas.figura, "via": maquetas.tren}.get(cual)
    gira = -90 if cual == "via" and not o.v else 0
    x0, y0 = en(pos[0])
    o.capa(f'<div id="{i}" class="exp-llena"><div id="{im}" class="exp-llena" style="transform:rotate({gira}deg)">{quien(o.c.uid("cosa")) if quien else """<i class="exp-charco"></i>"""}</div></div>', 4,
           (x0 - lado / 2, y0 - lado / 2 - (50 if cual == "calle" else 0), lado, lado), "adorno", suelta=True)
    paradas = [(0.0, -paso * 0.8)] + [(llegan[k], pos[k] - pos[0]) for k in range(n_)]
    if cual == "calle" and hueco:
        paradas = paradas[:donde_hueco + 2]
        o.a_(f"#{im}", "opacity:1", "opacity:0", llegan[donde_hueco] - 0.1, 0.7, "none")
    elif hueco:
        o.a_(f"#{im}", "opacity:1", "opacity:0.3", llegan[donde_hueco] - 0.1, 0.5, "none")
        if o.dura - llegan[donde_hueco + 1] > 0.5:
            o.c.at(f'tl.fromTo("#{im}",{{opacity:0.3}},{{opacity:1,duration:0.4000,ease:"none",immediateRender:false}},{o.t0 + llegan[donde_hueco + 1] - 0.2:.4f});')
    for j, ((ta, a), (tb, b)) in enumerate(zip(paradas, paradas[1:])):
        o.c.at(f'tl.fromTo("#{i}",{{{"y" if o.v else "x"}:{a:.1f}}},{{{"y" if o.v else "x"}:{b:.1f},duration:{max(CUADRO, tb - ta):.4f},ease:"sine.inOut"{",immediateRender:false" if j else ""}}},{o.t0 + ta:.4f});')
    if corre_:  # el reloj, con su hora de verdad en cada una
        r = 168 if o.v else 124
        lado = 2 * (r + (40 if o.v else 30))
        caja_ = (590 - lado / 2, 1660 - lado / 2, lado, lado) if o.v else (W - 60 - lado, 26, lado, lado)
        manos = [o.c.uid("mano") for _ in range(2)]
        _esfera(o, caja_, manos, r, z=6)
        minutos = [horas[0][0] * 60 + horas[0][1]]
        for h_, m_ in horas[1:]:
            v_ = h_ * 60 + m_
            while v_ < minutos[-1]:
                v_ += 1440 if h_ * 60 + m_ + 1440 >= minutos[-1] else 2880
            minutos.append(v_)
        suyos = [t for t, (que, _) in zip(llegan, filas) if que == "hito"]
        giros = [(0.0, minutos[0] - 30), *zip(suyos, minutos)]
        for mano, grados in zip(manos, (0.5, 6)):
            for j, ((ta, a), (tb, b)) in enumerate(zip(giros, giros[1:])):
                o.c.at(f'tl.fromTo("#{mano}",{{rotation:{a * grados:.1f},svgOrigin:"{lado / 2} {lado / 2}"}},{{rotation:{b * grados:.1f},duration:{max(CUADRO, tb - ta):.4f},ease:"sine.inOut"{",immediateRender:false" if j else ""}}},{o.t0 + ta:.4f});')
    if d.get("titulo"):
        html, it, _ = o.el("exp-tinta exp-cabecera", d["titulo"], 78, 780 if o.v else 1240, 2 if o.v else 1, "titulo")
        o.capa(f'<div class="exp-columna">{html}</div>', 7, (90, 200, 860, 210) if o.v else (96, 54, 1300, 130), "texto")
        o.sale_([it], 0.08)
    # Cada hora, en su etiqueta, atada a su sitio.
    apretada = o.v and paso < 190
    # La hora, del mismo tamaño en todas: el de la que menos cabe.
    cabe_hora = lambda h: (ancha if o.v else min(560, paso - 44)) - 56 - (130 if h.get("dibujo") else 0)
    tam_hora = min(letra_que_cabe(h["cuando"].upper() if o.epoca["mayus"] else h["cuando"], o.epoca["titulo"], 64 if o.v else 92, cabe_hora(h), 1) for h in hitos)
    for k, ((que, f), t) in enumerate(zip(filas, llegan)):
        ax, ay = en(pos[k])
        cosa_ = f.get("dibujo") if que == "hito" and not apretada else None
        ancho = ancha if o.v else min(560, paso - 44)
        libre = ancho - 56 - (130 if cosa_ and o.v else 0)
        if que == "hueco":
            texto, i1, alto_ = o.el("exp-nadie", f["texto"], 60, libre, 2 if o.v else 3)
            ids, dentro = [i1], texto
        elif apretada:
            a, i1, h1 = o.el("exp-cuando", f["cuando"], 54, 210, 2, "titulo")
            b, i2, h2 = o.el("exp-tinta", f["que"], 44, libre - 230, 3)
            ids, dentro, alto_ = [i1, i2], f'<div class="exp-fila"><div class="exp-plazo">{a}</div>{b}</div>', max(h1, h2)
        else:
            a, i1, h1 = o.el("exp-cuando", f["cuando"], tam_hora, libre - (130 if cosa_ and not o.v else 0), 1, "titulo")
            b, i2, h2 = o.el("exp-tinta", f["que"], 46 if o.v else 54, libre, 2 if o.v else 4)
            ids, dentro, alto_ = [i1, i2], a + b, h1 + h2
        alto_ = min(alto_ + 34, paso - 18) if o.v else alto_ + 34
        sitio = (364, ay - alto_ / 2, ancho, alto_) if o.v else (ax - 50, 566, ancho, alto_)
        cable = f"M{ax + 76:.0f} {ay:.0f}H{sitio[0] + 10}" if o.v else f"M{ax:.0f} {ay + 76:.0f}V{sitio[1] + 10}"
        ic = o.c.uid("eti")
        o.dibuja(f'<g id="{ic}-h"><path class="exp-hilo-sombra" transform="translate(4 8)" d="{cable}"/><path class="exp-hilo" d="{cable}"/></g>', 5, suelta=True)
        o.a_(f"#{ic}-h", "opacity:0", "opacity:1", t, 0.12, "none")
        o.capa(f'<div class="exp-etiqueta{" exp-etiqueta-nada" if que == "hueco" else "" if o.v else " exp-encima"}" id="{ic}"><div class="exp-pegada">{dentro}</div>{cosa(cosa_, o.c.uid("cosa")) if cosa_ else ""}</div>', 6, sitio)
        o.a_(f"#{ic}", f'{"x" if o.v else "y"}:40,opacity:0', f'{"x" if o.v else "y"}:0,opacity:1', t, 0.35)
        o.sale_(ids, t + 0.08, 0.08, 12)


# El tablero: dos columnas en vertical y cuatro en horizontal, en su propio mundo.
CARTA = (400, 378)


def _sitios(piezas: list[dict], v: bool) -> dict[str, tuple[float, float, float]]:
    """El centro de cada pieza en el mundo del tablero, y su giro. No depende de cuándo entra: una vez puesta no se mueve."""
    columnas, xs, paso = (2, (302, 778), 432) if v else (4, (300, 740, 1180, 1620), 428)
    fuera = {}
    for n, p in enumerate(piezas):
        azar = random.Random(str(p["id"]))
        fuera[p["id"]] = (xs[n % columnas] + azar.uniform(-12, 12), 189 + paso * (n // columnas) + azar.uniform(-8, 8), azar.uniform(-1, 1))
    return fuera


def _hilo(a: tuple, b: tuple) -> str:
    """De un alfiler a otro sin pasar sobre ningún nombre: por la franja de arriba de los papeles y las calles que hay entre ellos."""
    cw, ch = CARTA
    if a[0] > b[0]:
        a, b = b, a
    (ax, ay), (bx, by) = ((s[0], s[1] - ch / 2 + 16) for s in (a, b))
    if abs(ay - by) < ch / 2:  # la misma fila
        return f"M{ax:.0f} {ay:.0f}Q{(ax + bx) / 2:.0f} {(ay + by) / 2 + 44:.0f} {bx:.0f} {by:.0f}"
    lado = 1 if bx - ax > cw / 2 else -1 if ax < CARTA[0] else 1
    calle = ax + lado * (cw / 2 + 22)
    baja = 1 if by > ay else -1
    return (f"M{ax:.0f} {ay:.0f}Q{calle:.0f} {ay + 6:.0f} {calle:.0f} {ay + baja * 120:.0f}L{calle:.0f} {by - baja * 120:.0f}"
            f"Q{calle:.0f} {by + 6:.0f} {bx:.0f} {by:.0f}")


def caja_del_tablero(piezas: list[dict], v: bool) -> tuple[float, float, float, float]:
    """Lo que ocupa cuando están todas: su sitio en la mesa se guarda desde el principio."""
    return une([(x - CARTA[0] / 2, y - CARTA[1] / 2, *CARTA) for x, y, _ in _sitios(piezas, v).values()])


def _seña_de(o: Toma, p: dict) -> str:
    """Lo que identifica una pieza: la cosa que es o, si no lo es, el signo de su tipo."""
    return f'<div class="exp-pieza exp-de-carta">{cosa(p["dibujo"], o.c.uid("cosa"))}</div>' if p.get("dibujo") else dibujo(p["tipo"], "exp-carta-dibujo")


def tablero(o: Toma, srcs: list, van: dict) -> None:
    """El corcho del caso. Cada pieza es una capa, papel y letras juntos, y cada hilo otra: están desde que entran. Primero se ve de
    cerca la que se nombra y después, todas."""
    tab, entran, estan = van["tablero"], o.d["tablero"], van["puestas"]
    sitios, piezas, personas = _sitios(tab["piezas"], o.v), {p["id"]: p for p in tab["piezas"]}, van["personas"]
    cw, ch = CARTA
    estan += entran
    en = lambda i: (sitios[i][0] - cw / 2, sitios[i][1] - ch / 2, cw, ch)
    llegan = dict(zip(entran, o.entran(len(entran))))
    for i in entran:
        p, (cx, cy, g) = piezas[i], sitios[i]
        persona = personas.get(p.get("persona")) if "persona" in p else None
        nombre, _, _ = o.el("exp-tinta", persona["nombre"] if persona else p["nombre"], 46, cw - 44, 2)
        # De una persona, siempre su estado y, si lo tiene, en qué quedó.
        notas = [p.get("nota") or o.r[persona["estado"]], persona.get("desenlace")] if persona else [p.get("nota")]
        nota = "".join(o.el("exp-nota", q, 40, cw - 44, 2)[0] for q in notas if q)
        ic, giro = o.c.uid("carta"), round(g * o.epoca["gira"], 2)
        o.capa(f'<div class="exp-carta" id="{ic}" style="transform:rotate({giro}deg)"><i class="exp-fibra"></i>{prende(o, cw)}'
               f'{la_cara(o, van, p["persona"], "exp-carta-foto") if persona and not p.get("dibujo") else _seña_de(o, p)}{nombre}{nota}</div>', 2, en(i))
        o.cae(ic, llegan[i], giro)
    lejos = caja_del_tablero(tab["piezas"], o.v)
    for a, b, *duda in tab.get("hilos") or []:
        if a not in estan or b not in estan or not {a, b} & set(entran):
            continue
        i, d = o.c.uid("h"), _hilo(sitios[a], sitios[b])
        o.capa(f'<svg viewBox="0 0 {lejos[2] + 80:.0f} {lejos[3] + 80:.0f}"><g transform="translate({40 - lejos[0]:.0f} {40 - lejos[1]:.0f})">'
               f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="-50" y="-50" width="2100" height="3000"><path class="exp-mascara" id="{i}" pathLength="1" d="{d}"/></mask>'
               f'<g mask="url(#{i}-m)"><path class="exp-hilo-sombra" transform="translate(5 11)" d="{d}"/><path class="exp-hilo{" exp-duda" if duda else ""}" d="{d}"/>'
               f'{"" if duda else f"""<path class="exp-hebra" d="{d}"/>"""}</g></g></svg>',
               4, (lejos[0] - 40, lejos[1] - 40, lejos[2] + 80, lejos[3] + 80), "adorno")
        o.traza(i, max(llegan.get(a, 0), llegan.get(b, 0)) + 0.3, 0.6)
    todas, orden = une([en(i) for i in estan]), sorted(entran, key=lambda i: llegan[i])
    if len(entran) == 1:
        o.mira(0, en(orden[0]), 2.1)
    elif len(entran) < 4 and llegan[orden[-1]] > 1.6:
        o.mira(0, une([en(i) for i in orden[:-1]]), 1.45)
    if o.focos:
        o.mira(max(1.7, llegan[orden[-1]] + 0.2, o.dura * 0.48), todas, 1.35)
    else:
        o.mira(0, todas, 1.35)


def documento(o: Toma, srcs: list, van: dict) -> None:
    """El documento, página por página y a cuadro lleno: la hoja de encima se pasa y la frase queda resaltada en la suya."""
    d, paginas, im = o.d, o.d["paginas"], o.c.uid("m")
    arriba, lado, abajo = (200, 110, o.alto - 1290) if o.v else (64, 250, o.alto - 880)
    dentro, alto = o.ancho - 2 * lado, o.alto - arriba - abajo
    con_marca = next(k for k, p in enumerate(paginas) if d["marca"] in p)
    pasa = o.entran(len(paginas))
    html, lee_ = "", {}
    for k in range(len(paginas) - 1, -1, -1):
        texto = paginas[k]
        organo = o.el("", d["organo"], 46, dentro, 1)
        cabeza = organo[0] + (o.el("", d["fecha"], 40, dentro, 1)[0] if d.get("fecha") else "")
        titulo = o.el("exp-doc-titulo", d["titulo"], 84, dentro, 2, "titulo") if k == 0 else ("", "", 0)
        pie = o.el("exp-pie", o.r["pagina"].format(k + 1, len(paginas)) if len(paginas) > 1 else o.r["compuesto"], 40, dentro, 1)
        cabe, tam = alto - 230 - titulo[2], 84
        medida = texto.replace(RESERVADO, "0000000")
        while tam > MINIMA and renglones(medida, o.epoca["texto"], tam, dentro * 0.97) * tam * 1.42 > cabe:
            tam -= 2
        cabeza_h = 46 * 1.24 + (40 * 1.24 if d.get("fecha") else 0) + 46 + (titulo[2] + 26 if k == 0 else 0)
        lee_[k] = (arriba + cabeza_h, tam * 1.42, renglones(medida, o.epoca["texto"], tam, dentro * 0.97))
        if k == con_marca:
            # Lo tachado, si está en esta página; si no, la frase que se resalta.
            busca = RESERVADO if RESERVADO in texto else d["marca"]
            caja_m = (su_renglon if busca == RESERVADO else donde_dice)(medida, busca.replace(RESERVADO, "0000000"), o.epoca["texto"], tam, dentro * 0.97, tam * 1.42)
            linea, subraya = tam * 1.42, donde_dice(medida, d["marca"].replace(RESERVADO, "0000000"), o.epoca["texto"], tam, dentro * 0.97, tam * 1.42)
            foco, tacha = con_aire(caja_m, lado, arriba + cabeza_h, 90), busca == RESERVADO
        suyo = o.el("exp-parrafo", medida, tam, dentro * 0.97, max(1, min(12, renglones(medida, o.epoca["texto"], tam, dentro * 0.97))), "texto",
                    marcado(texto, d["marca"] if k == con_marca else None, "exp-resalta", im))
        ip = o.c.uid("pag")
        html += (f'<div class="exp-pagina exp-tinta" id="{ip}" style="z-index:{len(paginas) - k};padding:{arriba}px {lado}px {abajo}px"><i class="exp-fibra"></i><i class="exp-doblez-b"></i><div class="exp-cabeza">{cabeza}</div>{titulo[0]}{suyo[0]}'
                 f'<div class="exp-al-pie">{pie[0]}</div></div>')
        if k < len(paginas) - 1:
            o.a_(f"#{ip}", 'rotationY:0,transformOrigin:"0% 50%"', "rotationY:-180", pasa[k + 1] - 0.3, 0.7, "power2.inOut")
    hoja(o)
    o.capa(f'<div class="exp-gira exp-libro">{html}</div>', 3)
    desde = pasa[con_marca] + (0.7 if con_marca else 0.6)
    o.a_(f"#{im}", 'backgroundSize:"0% 100%"', 'backgroundSize:"100% 100%"', desde, max(0.4, min(1.0, o.dura - desde - 0.6)), "power1.inOut")
    # El lápiz que la resalta va por delante, renglón a renglón.
    il, tarda, van_ = o.c.uid("lapiz"), max(0.4, min(1.0, o.dura - desde - 0.6)), max(1, round(subraya[3] / linea))
    lx_, ly_ = lado + subraya[0], arriba + cabeza_h + subraya[1] + linea * 0.9
    o.capa(f'<div class="exp-lapiz" id="{il}">{_trasto("lapiz", 280, 60, 0)}</div>', 4, (lx_, ly_, 560, 120), "adorno", suelta=True)
    primero = max(0.0, desde - 0.25)
    for k in range(con_marca):  # y las páginas de antes las va siguiendo, hasta que se pasan
        (y_, l_, cuantas), t = lee_[k], pasa[k] + (0.5 if k else 0.3)
        cada = (pasa[k + 1] - 0.4 - t) / cuantas
        if cada < 0.25:
            continue
        primero = min(primero, t)
        for j in range(cuantas):
            o.c.at(f'tl.fromTo("#{il}",{{x:{lado - lx_:.0f},y:{y_ + l_ * (j + 0.9) - ly_:.0f}}},{{x:{lado - lx_ + dentro * 0.86:.0f},y:{y_ + l_ * (j + 0.9) - ly_:.0f},duration:{cada:.4f},ease:"none",immediateRender:false}},{o.t0 + t + j * cada:.4f});')
    o.a_(f"#{il}", "opacity:0", "opacity:1", primero, 0.15, "none")
    for j in range(van_):
        o.c.at(f'tl.fromTo("#{il}",{{x:0,y:{j * linea:.0f}}},{{x:{subraya[2]:.0f},y:{j * linea:.0f},duration:{tarda / van_:.4f},ease:"none"{",immediateRender:false" if j else ""}}},{o.t0 + desde + j * tarda / van_:.4f});')
    if o.dura - desde - tarda > 0.5:
        o.c.at(f'tl.fromTo("#{il}",{{x:{subraya[2]:.0f},y:{(van_ - 1) * linea:.0f}}},{{x:{subraya[2] + 90:.0f},y:{van_ * linea + 260:.0f},duration:0.5000,ease:"power2.out",immediateRender:false}},{o.t0 + desde + tarda:.4f});')
    acerca = max(desde + 1.0, o.dura * 0.58) if tacha else desde - 0.1
    o.mira(acerca, con_aire(foco, 0, 0, -60) if tacha else foco, 2.0 if tacha else 1.6, 1.1, (30, 330, o.ancho - 60, 760) if tacha and o.v else None)
    if tacha and o.dura - acerca > 1.1:  # de cerca solo hay luz en lo tachado: lo de los lados no se lee a medias
        i, (x, y, w, h) = o.c.uid("foco"), caja_m
        o.capa(f'<i class="exp-foco" id="{i}" style="--fx:{lado + x + w / 2:.0f}px;--fy:{arriba + cabeza_h + y + h / 2:.0f}px;--fw:{w * 0.5 + 330:.0f}px;--fh:{h * 0.5 + 190:.0f}px"></i>', 4, None, "adorno")
        o.a_(f"#{i}", "opacity:0", "opacity:1", acerca + 0.1, 0.6, "none")
        o.c.at(f'tl.fromTo("#{i}",{{opacity:1}},{{opacity:0,duration:0.5000,ease:"none",immediateRender:false}},{o.t1:.4f});')


def plano(o: Toma, srcs: list, van: dict) -> None:
    """El lugar visto desde arriba, construido: suelo, muros y muebles. Las salas se encienden una a una y lo que se nombra se queda con
    su luz."""
    d, salas, marcas = o.d, o.d["salas"], o.d["marcas"]
    papel(o, (0, 0, o.ancho, o.alto), 1, 0, "exp-noche", pin=False)
    rejilla = "".join(f"M{j * 60} 0V{o.alto}" for j in range(o.ancho // 60 + 1)) + "".join(f"M0 {j * 60}H{o.ancho}" for j in range(o.alto // 60 + 1))
    o.dibuja(f'<path class="exp-cuadricula exp-n-cuadricula" d="{rejilla}"/>', 2)
    p_ = Planta(salas, ZONA_PLANTA["vertical" if o.v else "horizontal"])
    llegan = [max(0.5, x) for x in o.entran(len(marcas))]
    luces, ids, ig = [o.c.uid("s") for _ in salas], [o.c.uid("p") for _ in marcas], o.c.uid("planta")
    puntos = [p_.punto(p) for p in marcas]
    dentro = maquetas.planta(p_, d, ig, luces)
    for n, i in enumerate(luces):
        o.a_(f"#{i}", "opacity:0.86", "opacity:0", 0.15 + 0.22 * n, 0.3, "power2.out")
    if d.get("recorrido"):
        i, ruta = o.c.uid("r"), camino([p_.punto(p) for p in d["recorrido"]])
        dentro += (f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{o.ancho}" height="{o.alto}"><path class="exp-mascara" id="{i}" pathLength="1" d="{ruta}"/></mask>'
                   f'<path class="exp-ruta" mask="url(#{i}-m)" d="{ruta}"/>')
        o.traza(i, o.llega + 0.6, max(0.8, o.dura * 0.4))
    r = max(110, 1.35 * p_.k)
    dentro += "".join(f'<g id="{i}"><circle cx="{a:.0f}" cy="{b:.0f}" r="{r:.0f}" fill="url(#{ig}-foco)"/><circle class="exp-n-aro" cx="{a:.0f}" cy="{b:.0f}" r="50"/><circle class="exp-pin" cx="{a:.0f}" cy="{b:.0f}" r="33"/></g>'
                      for i, (a, b) in zip(ids, puntos))
    o.dibuja(dentro, 3)
    for s in salas:
        (a, b), sw = p_.punto(s), s["ancho"] * p_.k
        html, i, _ = o.el("exp-leyenda", s["nombre"], 46, sw - 58, 1)
        # El nombre va arriba en su sala: en medio pueden caer las marcas.
        o.capa(f'<div class="exp-columna exp-ejes">{html}</div>', 4, (a + 8, b + 24, sw - 16, 64), "texto")
        o.sale_([i], 0.3, y=0)
    lx, ly, lw = (90, 960, 900) if o.v else (1210, 236, 620)
    lugar, il, _ = o.el("exp-tinta exp-cabecera", d["lugar"], 78 if o.v else 72, lw - 60, 1 if o.v else 2, "titulo")
    o.capa(f'<div class="exp-columna">{lugar}</div>', 4, (90, 200, 900, 120) if o.v else (lx, 56, lw, 170), "texto")
    # Primero la planta entera, de cerca; al nombrar algo se va a su sala, y después se leen todas juntas.
    esquinas = [p_.punto(q) for s in salas for q in ((s["x"], s["y"]), (s["x"] + s["ancho"], s["y"] + s["alto"]))]
    ax, ay = min(q[0] for q in esquinas), min(q[1] for q in esquinas)
    planta = (ax - 40, ay - 40, max(q[0] for q in esquinas) - ax + 80, max(q[1] for q in esquinas) - ay + 80)
    lee = max(1.3, min(llegan[-1] + 0.5, o.dura * 0.6))
    if o.dura - lee > 1.1:
        o.mira(0, planta, 1.4, 1.0)
        if not o.v and llegan[0] > 1.2 and lee - llegan[0] > 1.2:
            a, b = puntos[0]
            o.mira(llegan[0] - 0.1, (a - 260, b - 220, 520, 440), 1.8, 1.0)
        o.mira(lee)
    else:
        lee = 0
    o.sale_([il], 0.1 if o.v else lee)
    n_ = len(marcas)
    fila = min(150, 350 / n_) if o.v else min(210, 600 / n_)
    cosas = [m.get("dibujo") for m in marcas]
    for n, (p, i, (a, b)) in enumerate(zip(marcas, ids, puntos)):
        num, i1, _ = o.el("exp-numero", str(n + 1), 46, 66, 1)
        o.capa(f'<div class="exp-gira exp-centro">{num}</div>', 5, (a - 33, b - 33, 66, 66), "texto")
        o.a_(f"#{i}", f'scale:0,svgOrigin:"{a:.0f} {b:.0f}"', "scale:1", llegan[n], 0.45, "back.out(1.8)")
        o.sale_([i1], llegan[n] + 0.05, y=10)
        # En vertical esperan a que la cámara llegue: de cerca, la última caería sobre el subtítulo.
        t = max(lee + 0.3 if o.v and lee else lee * 0.8, llegan[n]) + 0.1 * n
        otro, i2, _ = o.el("exp-numero exp-bola", str(n + 1), 42, 62, 1)
        suyo = cosas[n] if not o.v and fila > 150 else None
        que, i3, _ = o.el("exp-tinta", p["que"], 50, lw - 170 - (150 if suyo else 0), 1 if fila < 118 else 3 if suyo else 2)
        ic = o.c.uid("eti")
        o.capa(f'<div class="exp-etiqueta exp-en-fila" id="{ic}">{otro}<div class="exp-pegada">{que}</div>{cosa(suyo, o.c.uid("cosa")) if suyo else ""}</div>', 5, (lx, ly + fila * n, lw, fila - 14))
        o.a_(f"#{ic}", "y:30,opacity:0", "y:0,opacity:1", t, 0.35)
        o.sale_([i2, i3], t + 0.05, 0.03, 10)
    if o.v and any(cosas):  # abajo, donde ya no va letra: lo que se halló, de cerca
        hay = [(n, q) for n, q in enumerate(cosas) if q][:3]
        lado = min(400, 960 / len(hay) - 20)
        for j, (n, q) in enumerate(hay):
            ic = o.c.uid("de")
            o.capa(f'<div class="exp-llena" id="{ic}">{cosa(q, o.c.uid("cosa"))}</div>', 5, (540 + (j - (len(hay) - 1) / 2) * (lado + 70) - lado / 2, 1660 - lado / 2, lado, lado), "adorno")
            # Está ahí desde el principio, a oscuras; al nombrarla se le enciende la luz.
            o.a_(f"#{ic}", f"scale:0.86,rotation:{(-16, 14, -12)[j]},opacity:0.2", f"scale:1,rotation:{(-7, 5, -4)[j]},opacity:1", llegan[n], 0.45, "back.out(1.6)")
    pie, ip, _ = o.el("exp-leyenda", o.r["croquis"], 40, 460, 1)
    o.capa(f'<div class="exp-fila">{pie}</div>', 4, (90, 878, 480, 60) if o.v else (96, 838, 480, 60), "texto")
    o.sale_([ip], lee + 0.2)


def retrato(o: Toma, van: dict, quien: str, chica: bool = False) -> str:
    """Quien no tiene foto con permiso: su silueta, siempre la misma en todo el video."""
    return silueta(van["personas"][quien], o.a["epoca"], list(van["personas"]).index(quien), o.c.uid("cara"), chica)


def la_cara(o: Toma, van: dict, quien: str, clase: str = "") -> str:
    """La silueta de alguien, en la foto de carné que va junto a su nombre."""
    return f'<div class="exp-carne {clase}">{retrato(o, van, quien, True)}</div>'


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
    llegan = o.entran(len(lista))
    if dos and llegan[1] > 1.5:  # primero uno, luego el otro y, si da tiempo, los dos
        for n, s in enumerate(sitios):
            o.mira(llegan[n] - 0.2 if n else 0, s, 1.32 if o.v else 1.45)
        o.mira(max(llegan[1] + 2.2, o.dura * 0.72))
    for n, (t, s) in enumerate(zip(lista, sitios)):
        p, dentro, im = personas[t["persona"]], ancho - 110, o.c.uid("m")
        ent = llegan[n]
        giro = o.giro(0.5)
        papel(o, s, 2 + n * 2, giro)
        ondas = [abs(math.sin(j * 0.9) * math.sin(j * 0.23 + n)) * 0.75 + 0.25 * o.azar.random() + 0.1 for j in range(46)]
        paso = dentro / len(ondas)
        barras = "".join(f"M{j * paso + 4:.1f} {45 - 40 * v:.1f}V{45 + 40 * v:.1f}" for j, v in enumerate(ondas))
        suena = o.c.uid("abre")
        o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)"><svg class="exp-onda" viewBox="0 0 {dentro} 90" style="left:55px;top:{alto - 120}px;width:{dentro}px;height:90px">'
                      f'<path d="{barras}"/><clipPath id="{suena}-c"><rect id="{suena}" width="{dentro}" height="90"/></clipPath><path class="exp-suena" clip-path="url(#{suena}-c)" d="{barras}"/></svg></div>', 3 + n * 2, s, "adorno")
        nombre = o.el("exp-tinta", p["nombre"], 56, dentro - 130, 1, "titulo")
        quien = o.el("", t.get("cuando") or p["papel"], 40, dentro - 130, 1)
        cabe = alto - 330
        tam = 66
        while tam > MINIMA and renglones(f"«{t['dice']}»", o.epoca["texto"], tam, dentro) * tam * 1.24 > cabe:
            tam -= 2
        comillas = ("«", "»") if van["idioma"] == "es" else ("“", "”")
        # Las comillas van dentro del texto: al editarlo se ven y se pueden quitar.
        dice = o.el("exp-dice", f"{comillas[0]}{t['dice']}{comillas[1]}", tam, dentro, max(1, renglones(f"«{t['dice']}»", o.epoca["texto"], tam, dentro)),
                    dentro=marcado(f"{comillas[0]}{t['dice']}{comillas[1]}", t.get("marca"), "exp-resalta", im))
        o.capa(columna(f'<div class="exp-fila exp-quien">{la_cara(o, van, t["persona"])}<div>{nombre[0]}{quien[0]}</div></div>{dice[0]}', giro, "exp-tinta exp-testigo"), 3 + n * 2, s)
        # Los dos papeles están desde el principio, frente a frente; lo que dijo cada uno se lee cuando le toca.
        o.sale_([dice[1]], ent + (0.1 if n else 0))
        if t.get("marca"):
            o.a_(f"#{im}", 'backgroundSize:"0% 100%"', 'backgroundSize:"100% 100%"', ent + 0.7, 0.6, "power1.inOut")
        queda = (llegan[1] - ent - 0.3 if dos and not n else o.dura - ent - 0.2)
        o.a_(f"#{suena}", f'scaleX:0,svgOrigin:"0 0"', "scaleX:1", ent + 0.2, max(0.6, queda), "none")


def teoria(o: Toma, srcs: list, van: dict) -> None:
    """Una explicación contada con sus cosas: la ficha de la teoría y, atadas a ella, las que la sostienen. A las que la contradicen, el
    hilo se les corta."""
    d, (x, y, w, h) = o.d, o.zona
    favor, contra = d["favor"], d["contra"]
    llegan, filas = o.entran(len(favor) + len(contra)), max(len(favor), len(contra))
    if o.v:  # arriba lo que la sostiene, en medio la teoría y abajo lo que la tumba
        alto = 292
        ficha_ = (x + 20, y - 4 + alto + 88, w - 40, 264)
        ancho_de = lambda de: 640 if de == 1 else 436
        sitio_de = lambda lado, n, de: (x + (w - ancho_de(de)) / 2 if de == 1 else x + n * (w - 436), y - 4 + lado * (alto + 2 * 88 + 264), ancho_de(de), alto)
    else:
        ficha_, alto = (x + 589, y + 130, 550, 560), min(370, (h - 70) / filas - 26)
        ancho_de = lambda de: 500
        sitio_de = lambda lado, n, de: ((x, x + w - 500)[lado], y + 70 + (h - 70 - de * (alto + 26)) / 2 + n * (alto + 26), 500, alto)
    giro = o.giro(0.5)
    papel(o, ficha_, 4, giro)
    dentro = ficha_[2] - 110
    ic = o.c.uid("de")
    if o.v:  # la cosa que la distingue, a lo grande en la mesa: abajo no va letra
        o.capa(f'<div class="exp-llena" id="{ic}">{cosa(d["dibujo"], o.c.uid("cosa"))}</div>', 5, (310, 1436, 460, 460), "adorno")
        o.a_(f"#{ic}", f"scale:1.12,rotation:{giro * 5 - 5:.1f}", f"scale:1,rotation:{giro * 5:.1f}", 0, o.dura, "power2.out")
    chapa = o.chapa(o.r["teoria"].format(van["teoria"], van["teorias"]))
    tq, aq = 76, dentro
    while tq > MINIMA and renglones(d["que"].upper() if o.epoca["mayus"] else d["que"], o.epoca["titulo"], tq, aq) * tq * o.epoca["alto"] > (128 if o.v else 220):
        tq -= 2
    raya = o.c.uid("raya")
    que = o.el("exp-tinta", d["que"], tq, aq, 4, "titulo", f'<span class="exp-pluma" id="{raya}">{esc(d["que"])}</span>')
    # Hasta que llega la primera razón, la pluma subraya la teoría: si no, eran dos segundos de una ficha sola.
    o.a_(f"#{raya}", 'backgroundSize:"0% 0.12em"', 'backgroundSize:"100% 0.12em"', 0.75, max(0.6, min(llegan) - 0.75), "power1.inOut")
    seña = f'<div class="exp-seña">{cosa(d["dibujo"], o.c.uid("cosa"))}</div>'
    letras = f"{'' if o.v else seña}{chapa[0]}{que[0]}"
    o.capa(columna(letras, giro, "exp-medio exp-de-teoria" + ("" if o.v else " exp-ejes")), 5, ficha_)
    o.sale_([chapa[1], que[1]], 0.06, 0.1)
    if o.v:
        o.mira(0, (90, 480, 900, 1420), 1.2, donde=(60, 300, 960, 1560))
    else:
        o.mira(0, ficha_, 1.25)
    o.mira(max(1.15, min(llegan) - 0.35))
    centro = lambda s: (s[0] + s[2] / 2, s[1] + s[3] / 2)
    va = 0
    for lado, (k, lista) in enumerate((("favor", favor), ("contra", contra))):
        primero = min(llegan[va:va + len(lista)])
        s0, ancho = sitio_de(lado, 0, len(lista)), ancho_de(len(lista))
        # En vertical va pegado a la ficha, a un lado: los hilos salen de su centro.
        arriba_ = s0[1] - 62 if not o.v else ficha_[1] + ficha_[3] + 14 if lado else ficha_[1] - 70
        donde_ = (x, 300) if o.v else (s0[0], ancho)
        letrero = o.chapa(o.r[k], "exp-contra" if lado else "", 44, ancho)
        o.capa(f'<div class="exp-columna{"" if o.v else " exp-ejes"}">{letrero[0]}</div>', 6, (donde_[0], arriba_, donde_[1], 56), "texto")
        o.sale_([letrero[1]], max(0.0, primero - 0.2))
        for n, hay in enumerate(lista):
            s, t = sitio_de(lado, n, len(lista)), llegan[va]
            va += 1
            g, ic, bajo = o.giro(0.8), o.c.uid("carta"), alto < 262 or ancho > 600
            justa = o.v and not bajo
            # Entre 40 y 48 px, lo que quede para la letra; el dibujo se queda con lo demás.
            tam, cabe = 48, (ancho - (60 if o.v or not lado else 92) - (230 if bajo else 0), alto - (40 if bajo else 172 if justa else 214))
            while tam > MINIMA and renglones(hay["que"], o.epoca["texto"], tam, cabe[0]) * tam * 1.24 > cabe[1]:
                tam -= 2
            n_r = renglones(hay["que"], o.epoca["texto"], tam, cabe[0])
            grande = 236 if bajo else round(max(104, min(236, alto - n_r * tam * 1.24 + (4 if justa else -24))))
            letra = o.el("exp-tinta", hay["que"], tam, cabe[0], max(1, min(5, renglones(hay["que"], o.epoca["texto"], tam, cabe[0]))))
            o.capa(f'<div class="exp-carta{" exp-tumbada" if bajo else " exp-justa" if justa else ""}{" exp-en-contra" if lado else ""}" id="{ic}" style="transform:rotate({g}deg)"><i class="exp-fibra"></i>'
                   f'{prende(o, ancho) if lado or not o.v else ""}<div class="exp-pieza" style="width:{grande}px;height:{grande}px">{cosa(hay["dibujo"], o.c.uid("cosa"))}</div>{letra[0]}</div>', 3, s)
            o.cae(ic, t, g)
            # De la ficha de la teoría al borde de la cosa que le toca.
            if o.v:
                ax, ay = ficha_[0] + ficha_[2] / 2 + (n - (len(lista) - 1) / 2) * 90, ficha_[1] + (ficha_[3] - 16 if lado else 16)
                bx, by = s[0] + ancho / 2, s[1] + (14 if lado else alto - 14)
                va_por = lambda f, ax=ax, ay=ay, bx=bx, by=by: (ax + (bx - ax) * f, ay + (by - ay) * f ** 1.7)
            else:
                ax, bx = ficha_[0] + (20 if not lado else ficha_[2] - 20), (s[0] + ancho - 24 if not lado else s[0] + 16)
                ay, by = ficha_[1] + ficha_[3] / 2, s[1] + alto * 0.4
                va_por = lambda f, ax=ax, ay=ay, bx=bx, by=by: (ax + (bx - ax) * f, ay + (by - ay) * f + 46 * math.sin(math.pi * f))
            hilo = lambda a, b: camino([va_por(a + (b - a) * j / 10) for j in range(11)])
            i = o.c.uid("h")
            if lado:  # llega atada, tira y, al decir que no cuadra, el hilo se parte: cada cabo queda colgando de su chinche
                corta, largo = t + 0.62, 74 if o.v else 128
                o.dibuja(f'<g id="{i}"><path class="exp-hilo-sombra" transform="translate(5 9)" d="{hilo(0, 1)}"/><path class="exp-hilo" d="{hilo(0, 1)}"/><path class="exp-hebra" d="{hilo(0, 1)}"/></g>', 6, suelta=True)
                o.a_(f"#{i}", "opacity:0", "opacity:1", t + 0.08, 0.12, "none")
                o.a_(f"#{i} .exp-hilo", "strokeWidth:8", "strokeWidth:5", t + 0.3, corta - t - 0.3, "power2.in")
                o.c.at(f'tl.fromTo("#{i}",{{opacity:1}},{{opacity:0,duration:{CUADRO:.4f},ease:"none",immediateRender:false}},{o.t0 + min(corta, o.dura - 0.4):.4f});')
                cabos = [(ax, ay, bx - ax, by - ay, 1 if n % 2 else -1), (bx, by, ax - bx, ay - by, 1)]
                for q, (px, py, dx, dy, cae_a) in enumerate(cabos):
                    j = o.c.uid("cabo")
                    if o.v and q:  # el de la prueba cae a un lado, por encima de su tarjeta y sin tapar el dibujo
                        d_, (fx, fy) = f"M{px:.0f} {py:.0f}c28 -20 66 -16 76 16", (px + 76, py + 16)
                    elif q:  # y en horizontal, por fuera de su borde
                        d_, (fx, fy) = f"M{px:.0f} {py:.0f}c-26 {largo * 0.2:.0f} -34 {largo * 0.6:.0f} -30 {largo}", (px - 30, py + largo)
                    else:
                        d_, (fx, fy) = f"M{px:.0f} {py:.0f}c{cae_a * 10} {largo * 0.35:.0f} {-cae_a * 12} {largo * 0.7:.0f} {cae_a * 6} {largo}", (px + cae_a * 6, py + largo)
                    flecos = "".join(f"M{fx:.0f} {fy:.0f}q{e * 3} 9 {e * 8} {15 + abs(3 - abs(e))}" for e in (-2, -1, 0, 1, 2))
                    desde = max(-80, min(80, math.degrees(math.atan2(-dx, dy)))) if dy > 0 else (80 if dx < 0 else -80)
                    o.dibuja(f'<g id="{j}"><path class="exp-hilo-sombra" transform="translate(7 11)" d="{d_}"/><path class="exp-hilo" d="{d_}"/><path class="exp-hebra" d="{d_}"/><path class="exp-fleco" d="{flecos}"/></g>'
                             f'<g id="{j}-p"><circle class="exp-chinche-sombra" cx="{px + 5:.0f}" cy="{py + 8:.0f}" r="15"/><circle class="exp-chinche" cx="{px:.0f}" cy="{py:.0f}" r="15"/><circle class="exp-chinche-luz" cx="{px - 5:.0f}" cy="{py - 5:.0f}" r="4.500"/></g>', 7, suelta=True)
                    o.a_(f"#{j}-p", "opacity:0", "opacity:1", t, 0.12, "none")
                    o.a_(f"#{j}", "opacity:0", "opacity:1", corta, CUADRO, "none")
                    o.a_(f"#{j}", f'rotation:{desde:.0f},svgOrigin:"{px:.0f} {py:.0f}"', "rotation:0", corta, 0.9, "elastic.out(1,0.45)")
            else:
                o.dibuja(f'<mask id="{i}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{o.ancho}" height="{o.alto}"><path class="exp-mascara" id="{i}" pathLength="1" d="{hilo(0, 1)}"/></mask>'
                         f'<g mask="url(#{i}-m)"><path class="exp-hilo-sombra" transform="translate(5 11)" d="{hilo(0, 1)}"/><path class="exp-hilo" d="{hilo(0, 1)}"/><path class="exp-hebra" d="{hilo(0, 1)}"/></g>', 6, suelta=True)
                o.traza(i, t + 0.1, 0.4)


def sello(o: Toma, estado: str) -> tuple[str, str]:
    """El estado de una persona ante la justicia: su palabra y su forma, iguales en todo el video."""
    html, i, _ = o.el(f"exp-sello exp-sello-{re.sub(r'[^a-z]', '', estado)}", o.r[estado], 54, 620, 1)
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
        o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)">{marco.format(retrato(o, van, o.d["ficha"]))}</div>', 3, s, "adorno")
    al_lado = s[2] - fx - fw - 110
    nombre = o.el("exp-tinta", p["nombre"], 84, al_lado, 3, "titulo")
    papel_ = o.el("exp-tinta", p["papel"], 50, al_lado, 4 if o.v else 3)
    queda = o.el("exp-nota", p["desenlace"], 46, 620, 1) if p.get("desenlace") else None
    estampa, ie = sello(o, p["estado"])
    que = o.el("exp-tinta", o.d["que"], 50, s[2] - 120 if o.v else al_lado, 3) if o.d.get("que") else None
    lado = f'<div class="exp-junto" style="left:{fx + fw + 50}px;top:{fy}px;width:{al_lado}px;{"" if o.v else "bottom:50px"}">{nombre[0]}{papel_[0]}{que[0] if que and not o.v else ""}</div>'
    abajo = f'<div class="exp-junto" style="left:{fx}px;top:{fy + fh + (170 if not queda else 366)}px;width:{s[2] - 120}px">{que[0]}</div>' if que and o.v else ""
    # En horizontal el sello va al pie de la columna, junto al retrato; en vertical, bajo él.
    pone = f"left:{fx}px;top:{fy + fh + 44}px" if o.v else f"left:{fx + fw + 50}px;bottom:56px"
    o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)">{lado}{abajo}<div class="exp-junto" style="{pone}">{estampa}</div></div>', 4, s)
    o.sale_([nombre[1], papel_[1], *([que[1]] if que else [])], o.llega * 0.8)
    if queda:  # en qué quedó, junto a su sello
        o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)"><div class="exp-junto" style="{f"left:{fx}px;top:{fy + fh + 300}px" if o.v else f"left:{fx + fw + 50}px;bottom:-10px"}">{queda[0]}</div></div>', 5, s)
        o.sale_([queda[1]], max(0.9, o.dura * 0.38) + 0.2)
    sy = s[1] + (fy + fh + 20 if o.v else s[3] - 190)
    o.mira(max(1.5, o.dura * 0.38 - 0.3), (s[0] - 10, sy - 210, s[2] + 20, 700) if o.v else s, 1.5, 1.1)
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
        capa = o.capa(bolsa.format(f'<div class="exp-cosa">{cosa(d["dibujo"], o.c.uid("bulto"))}</div>'), 3, b, "adorno")
    o.a_(f"#{capa} .exp-cosa", "scale:0.86", "scale:1.04", 0, o.sale - o.t0, "none")
    hilo = o.c.uid("h")
    if o.v:
        cuerda = f"M{x + 450} {y + 60}C{x + 860} {y + 240} {x + 850} {y + 560} {x + 800} {y + 742}"
    else:
        cuerda = f"M{x + 400} {y + 70}C{x + 700} {y - 30} {x + 860} {y + 60} {x + 936} {y + 206}"
    lee = o.llega
    if o.dura > 2.6:  # la cosa, de cerca; luego, qué es
        lee = max(1.2, o.dura * 0.36)
        o.mira(0, (b[0] + 60, b[1] + 100, b[2] - 120, b[3] - 140), 1.75)
        o.mira(lee)
        if d.get("dibujo") == "telefono" and not srcs:  # su cable baja por la mesa y sale del cuadro
            cable = cordon(b[0] + b[2] * 0.5, b[1] + b[3] - 60, 150 if o.v else -560, 1250 if o.v else 420)
            fin = (b[0] + b[2] * 0.5 + (150 if o.v else -560), b[1] + b[3] - 60 + (1250 if o.v else 420))
            o.dibuja(f'<path class="exp-cable-sombra" transform="translate(9 15)" d="{cable}"/><path class="exp-cable" d="{cable}"/><path class="exp-cable-luz" transform="translate(-2 -3)" d="{cable}"/>'
                     f'<rect class="exp-clavija" x="{fin[0] - 21:.0f}" y="{fin[1] - 8:.0f}" width="42" height="58" rx="9"/><path class="exp-clavija-patas" d="M{fin[0] - 9:.0f} {fin[1] + 50:.0f}v20M{fin[0] + 9:.0f} {fin[1] + 50:.0f}v20"/>', 1, suelta=True)
        o.tarda = fr(lee)
    papel(o, e, 4, 0, "exp-etiqueta", pin=False)
    ax, ay = map(float, cuerda.split()[-2:])
    o.dibuja(f'<circle class="exp-ojal" cx="{ax}" cy="{ay}" r="17"/><path class="exp-cordel" id="{hilo}" pathLength="1" d="{cuerda}"/>', 5, suelta=True)
    o.traza(hilo, o.tarda + o.llega * 0.6, 0.6)
    dentro = e[2] - 130
    chapa = o.chapa(o.r["prueba"], "exp-tinta-chapa")
    nombre = o.el("exp-tinta", d["nombre"], 80, dentro, 1 if o.v else 2, "titulo")
    que = o.el("exp-tinta", d["que"], 50, dentro, 3 if o.v else 4)
    o.capa(columna(chapa[0] + nombre[0] + que[0], 0, "exp-etiqueta-letras"), 6, e)
    o.tarda = 0
    o.sale_([chapa[1], nombre[1], que[1]], max(0.31, lee + 0.1))


FILTRO = "filter:saturate(0.8) contrast(1.05) brightness(1.1)"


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
    if forma != "mesa":
        papel(o, (-26, -26, o.ancho + 52, o.alto + 52), 1, 0, "exp-copia-papel", pin=False)
        o.capa(f'<div class="exp-lleno">{img(i)}<div class="exp-velo"></div></div>', 3, None, "material", hueco)
        if forma == "plena":
            if o.dura > 2.4 and van["fotos"] % 2 == 0:  # de lo que importa a todo el sitio
                o.mira(0, (o.ancho * fx - 380, o.alto * fy - 380, 760, 760), 1.42, 1.1)
                o.mira(max(1.15, o.dura * 0.42))
            acerca = van["fotos"] % 2 == 0
            o.a_(f"#{i}", f"scale:{1.02 if acerca else 1.12}", f"scale:{1.12 if acerca else 1.02}", 0, o.sale - o.t0, "none")
        else:
            # El cristal enseña la misma foto más grande; su imagen corre al revés que él para que coincidan.
            r, z = 230, 1.9
            lente, dentro = o.c.uid("lupa"), o.c.uid("img")
            o.capa(f'<div class="exp-lupa" id="{lente}" style="width:{2 * r}px;height:{2 * r}px;left:{-r}px;top:{-r}px"><div>'
                   f'{img(dentro, f";width:{o.ancho * z:.0f}px;height:{o.alto * z:.0f}px;max-width:none")}</div><i class="exp-mango"></i></div>', 4, None, "material", hueco)
            sale_de = (0.86 if fx < 0.5 else 0.14, 0.3)
            fin = (min(max(fx, 0.2), 0.8), min(max(fy, 0.36), 0.56) if o.v else min(max(fy, 0.24), 0.62))
            o.mira(max(1.3, o.dura * 0.5), (o.ancho * fin[0] - 330, o.alto * fin[1] - 330, 660, 660), 1.5, 1.05)
            for id_, k, mas in ((lente, 1.0, 0), (dentro, -z, r)):
                o.a_(f"#{id_}", *(f"x:{o.ancho * p[0] * k + mas:.0f},y:{o.alto * p[1] * k + mas:.0f}" for p in (sale_de, fin)), o.llega * 0.7, max(1.0, o.dura * 0.5), "power2.inOut")
        lado = 96 if fx >= 0.5 or forma == "plena" else 924
        if o.v:  # con la lupa, arriba: el cristal necesita el centro
            rotulo(o, 80, 900 if forma == "plena" else 190, 840, 390, forma == "plena")
        else:
            rotulo(o, lado, 480, 900, 390)
        return
    prop = van["proporcion"](srcs[0])
    zw, zh = (900, 900) if o.v else (1160, 800)
    aw, ah = (zw, zw / prop) if zw / prop <= zh else (zh * prop, zh)
    x = (o.ancho - aw) / 2 if o.v else 96 + (1160 - aw) / 2 + (0 if van["fotos"] % 2 else 568)
    y = 210 + (zh - ah) / 2 if o.v else 60 + (zh - ah) / 2
    sitio, giro = (x, y, aw, ah), o.giro(1.1)
    o.capa(f'<div class="exp-gira" style="transform:rotate({giro}deg)"><div class="exp-copia"><div>{img(i)}</div></div>{prende(o, aw)}</div>', 3, sitio, "material", hueco)
    o.a_(f"#{i}", "scale:1.02", "scale:1.1", 0, o.sale - o.t0, "none")
    if o.v:
        rotulo(o, x + 30, min(1080, y + ah - 24), 800, 210, False)
    else:
        rotulo(o, 1290 if van["fotos"] % 2 else 96, 300, 540, 400)


def clip(o: Toma, srcs: list, van: dict) -> None:
    """Un clip corre sobre su hoja. Cuando la cámara se va, en la mesa queda la hoja, con su rótulo."""
    papel(o, (-26, -26, o.ancho + 52, o.alto + 52), 1, 0, "exp-copia-papel", pin=False)
    o.capa(f'<div class="exp-de-tapa exp-reverso">{dibujo("cinta")}</div>', 2, ((o.ancho - 420) / 2, (o.alto - 420) / 2 - 80, 420, 420), "adorno")
    x, y, w, h = o.en_la_mesa((0, 0, o.ancho, o.alto))
    vid = o.c.video(o.t0, o.sale, srcs[0], float(o.d.get("desde") or 0), o.z + 3, velocidad=float(o.d.get("velocidad") or 1),
                    filtro=FILTRO.split(":", 1)[1], style=f"left:{x:.0f}px;top:{y:.0f}px;width:{w:.0f}px;height:{h:.0f}px", hueco=o.huecos[0])
    o.c.vids[-1]["cls"] += " exp-m"
    if o.k:
        o.cae_en_la_mesa(vid, (0, 0))
    if o.sale < o.c.dur:
        o.c.at(f'tl.fromTo("#{vid} .exp-clip",{{opacity:1}},{{opacity:0,duration:0.3000,ease:"none",immediateRender:false}},{o.sale - 0.3:.4f});')
    rotulo(o, 80, 900, 840, 390) if o.v else rotulo(o, 96, 480, 900, 390)


def capitulo(o: Toma, srcs: list, van: dict) -> None:
    """La tapa de la carpeta del capítulo, a cuadro lleno: su número, su título, su dibujo y lo que se investiga en él."""
    W, H = o.ancho, o.alto
    lomo = 0 if o.v else 150
    papel(o, (90, -74, 520, 200), 1, 0, "exp-carpeta", pin=False)  # la pestaña
    papel(o, (0, 0, W, H), 2, 0, "exp-carpeta", pin=False)
    o.dibuja(f'<rect class="exp-lomo" width="{W}" height="120"/><path class="exp-pliegue" d="M0 134H{W}"/>' if o.v else
             f'<rect class="exp-lomo" width="{lomo}" height="{H}"/><path class="exp-pliegue" d="M{lomo + 14} 0V{H}"/>', 2)
    x, y, w, h = (100, 130, 880, 1070) if o.v else (lomo + 110, 90, 1100 if o.d.get("dibujo") else 1500, 780)
    n = o.el("exp-sobre", o.r["capitulo"].format(van["capitulo"]), 54, w, 1)
    titulo = o.el("exp-sobre", o.d["capitulo"], 170 if o.v else 180, w, 2 if o.v else 3, "titulo")
    pregunta = o.el("exp-sobre", o.d["pregunta"], 62, w, 4 if o.v else 3)
    if o.d.get("dibujo"):
        i = o.c.uid("disco")
        o.capa(f'<div class="exp-de-tapa" id="{i}"><div class="exp-llena" id="{i}-b">{cosa(o.d["dibujo"], o.c.uid("cosa"))}</div></div>', 3, (100, 140, 360, 360) if o.v else (1310, 180, 540, 540), "adorno")
        o.a_(f"#{i}", "scale:0.7,rotation:-10,opacity:0", "scale:1,rotation:0,opacity:1", o.llega * 0.5, 0.6, "back.out(1.5)")
        o.a_(f"#{i}-b", "rotation:-5,scale:0.96", "rotation:4,scale:1.06", 0, o.dura + PASO, "none")
    # La luz de la lámpara cruza la tapa mientras se lee.
    i = o.c.uid("brillo")
    o.capa(f'<i class="exp-brillo" id="{i}"></i>', 3, (0, 0, W, H), "adorno")
    o.a_(f"#{i}", "xPercent:-70", "xPercent:70", 0, o.dura + PASO, "none")
    o.capa(columna(n[0] + titulo[0] + '<i class="exp-raya"></i>' + pregunta[0], 0, "exp-abajo" if o.v else "exp-medio"), 4, (x, y, w, h))
    o.sale_([n[1], titulo[1]], o.llega * 0.5, 0.2)
    o.sale_([pregunta[1]], max(0.9, o.dura * 0.3))


def preguntas(o: Toma, srcs: list, van: dict) -> None:
    """Lo que sigue abierto, y ahí se acaba: cada pregunta en su papel, cuando toca."""
    lista = o.d["preguntas"]
    x, y, w, h = o.zona
    chapa = o.chapa(o.r["abierto"], "exp-viva", 48)
    o.capa(columna(chapa[0]), 4, (x, y, w, 90), "texto")
    o.sale_([chapa[1]], 0.05)
    libre, sueltas = h - 110, len(lista)
    alto = min(420 if sueltas > 1 else 640, libre / sueltas - 26)
    llegan = o.entran(sueltas)
    for n, q in enumerate(lista):
        s = (x + (0 if o.v else (n % 2) * 130), y + 110 + n * (alto + 26) + (libre - sueltas * (alto + 26)) / 2, w - (0 if o.v else 130), alto)
        giro = o.giro(0.55)
        hoja = papel(o, s, 2, giro, "", "abajo")
        tam = 96 if sueltas == 1 else 76
        while tam > MINIMA and renglones(q.upper() if o.epoca["mayus"] else q, o.epoca["titulo"], tam, s[2] - 120) * tam * o.epoca["alto"] > alto - 70:
            tam -= 2
        # Se escribe con la voz: cada palabra, cuando se dice. Al acabar, la pluma la subraya.
        suyas, raya = [(o.c.uid("w"), w) for w in q.split()], o.c.uid("raya")
        dentro = f'<span class="exp-pluma" id="{raya}">' + " ".join(f'<span id="{i}">{esc(w)}</span>' for i, w in suyas) + "</span>"
        letras = o.capa(columna(o.el("exp-tinta", q, tam, s[2] - 120, 5, "titulo", dentro)[0], giro, "exp-medio exp-aire"), 3, s)
        cuando = (o.m.get("dicho") or [None] * sueltas)[n] or [llegan[n] + 0.36 * k for k in range(len(suyas))]
        for (i, _), t in zip(suyas, cuando):
            o.a_(f"#{i}", "opacity:0", "opacity:1", t, 0.18, "none")
        o.a_(f"#{raya}", 'backgroundSize:"0% 0.12em"', 'backgroundSize:"100% 0.12em"', cuando[-1] + 0.4, max(0.3, min(0.9, o.dura - cuando[-1] - 0.6)), "power1.inOut")
        # Las que hay están siempre en medio: cada una que entra empuja a las de antes hacia arriba.
        sube = lambda j: (sueltas - 1 - j) * (alto + 26) / 2
        camino_ = [(0.0, sube(n) + (90 if n else 0)), *([(llegan[n], sube(n))] if n else []), *((llegan[j], sube(j)) for j in range(n + 1, sueltas))]
        for c in (hoja, letras):
            if len(camino_) > 1:
                o.mueve(f"#{c} .exp-gira", camino_)
            if n:
                o.a_(f"#{c} .exp-gira", "opacity:0", "opacity:1", llegan[n], 0.35)


def mesa(o: Toma, srcs: list, van: dict) -> None:
    """La cámara se levanta y se ve todo lo que se ha puesto: no trae nada nuevo."""
    van["entera"].append(o.k)


DIBUJA = {f.__name__: f for f in (hora, mapa, recorte, cronologia, tablero, documento, plano, testimonios, teoria, ficha, prueba, foto, clip, capitulo, mesa, preguntas)}
NOMBRES = {"hora": "Hora", "mapa": "Mapa", "recorte": "Recorte", "cronologia": "Cronología", "tablero": "Tablero", "documento": "Documento",
           "plano": "Plano", "testimonios": "Testimonios", "teoria": "Teoría", "ficha": "Ficha", "prueba": "Prueba", "foto": "Foto", "clip": "Clip",
           "capitulo": "Capítulo", "mesa": "La mesa", "preguntas": "Preguntas"}


# ---------------------------------------------------------------------------------------------------- los subtítulos y el sonido


def estilo_de_subtitulos(a: dict) -> dict:
    """El estilo que mide `grupos_de_lineas` (subtitulos.py): la letra de los textos de este caso."""
    return {"palabras": 5, "archivo": aspecto.FUENTES[aspecto.EPOCAS[a["epoca"]]["texto"]][0], "tam_v": 0.054, "tam_h": 0.03, "lados": 110, "punto": False}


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
        palabras = palabras_vistas(g, punto=False)
        if palabras[-1][1] - palabras[0][0] < CUADRO or se_lee(momentos_t, palabras[0][0], " ".join(t for _, _, t in palabras)):
            continue
        partes = []
        for ini, fin, t in palabras:
            w = c.uid("w")
            partes.append(f'<span class="w" id="{w}">{esc(t)}</span>')
            c.at(f'tl.set("#{w}",{{className:"w on"}},{fr(ini):.4f});')
            c.at(f'tl.set("#{w}",{{className:"w"}},{fr(fin):.4f});')
        c.clip(palabras[0][0], palabras[-1][1],
               f'<div class="exp-pie-video" style="bottom:{500 if v else 56}px"><div class="exp-subtitulo" style="font-size:{tam}px"{caja(ancho - 2 * e["lados"], tam, em)}>{" ".join(partes)}</div></div>',
               90000, pieza="subtitulo", style="inset:0")


# Lo que suena con cada tratamiento: (cuánto después de entrar, efecto, volumen). Solo donde se mueve algo.
SUENA = {
    "hora": ((0.0, "clicktrain_2", 0.12), (1.45, "impact_1", 0.12)),
    "recorte": ((0.0, "swish_1", 0.07), (1.2, "clicktrain_1", 0.06)),
    "documento": ((0.0, "swish_1", 0.10),),
    "cronologia": ((0.2, "clicktrain_3", 0.08),),
    "plano": ((0.2, "clicktrain_3", 0.06),),
    "ficha": ((0.1, "clicktrain_4", 0.07),),
    "teoria": ((0.0, "subtone_1", 0.10),),
    "capitulo": ((0.0, "impact_1", 0.18), (0.0, "subtone_1", 0.12)),
    "mesa": ((0.0, "swish_1", 0.12), (0.3, "subtone_1", 0.14)),
    "preguntas": ((0.0, "subtone_1", 0.16), (0.0, "impact_1", 0.14)),
}
# Y con cada cosa que entra en su palabra.
ENTRA = {"mapa": ("tick_1", 0.10), "tablero": ("clicktrain_1", 0.08), "plano": ("tick_1", 0.10), "cronologia": ("tick_1", 0.08), "teoria": ("tick_1", 0.09)}


def cues_de(momentos_t: list[dict]) -> list[tuple[float, str, float]]:
    """Los efectos del caso, en (segundo, nombre, volumen). Los usan la mezcla y las pistas del Editor."""
    cues = [(0.0, "riser_1", 0.10)]
    for m in momentos_t:
        t, t0, dura = tratamiento_de(m), m["t0"], m["t1"] - m["t0"]
        cues += [(t0 + s, nombre, g) for s, nombre, g in SUENA.get(t, ()) if s < dura]
        suyas = m.get("entra") or []
        if t in ENTRA:
            cues += [(t0 + s + 0.05, *ENTRA[t]) for s in suyas]
        elif t == "ficha":
            cues.append((t0 + max(0.9, dura * 0.38) + 0.2, "impact_1", 0.12))
        elif t in ("documento", "preguntas"):
            cues += [(t0 + s - (0.2 if t == "documento" else 0), "swish_1", 0.09) for s in suyas[1:]]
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
    """Ancho entre alto de una imagen de public/, entre 0,66 y 1,7; si no se puede leer, 4:3."""
    return max(0.66, min(1.7, medidas.proporcion(proyecto / "public" / src) or 4 / 3))


def zonas_de(momentos_t: list[dict]) -> list[int]:
    """En qué zona de la mesa pasa cada momento: una por capítulo o, si el caso no los lleva, una por parte."""
    if any("capitulo" in m for m in momentos_t):
        fuera, va = [], 0
        for k, m in enumerate(momentos_t):
            cierra = k and m.get("parte") == PARTES[3] and momentos_t[k - 1].get("parte") != PARTES[3]
            va += "capitulo" in m or bool(cierra)
            fuera.append(va)
        return fuera
    return [PARTES.index(m["parte"]) if m.get("parte") in PARTES else 0 for m in momentos_t]


# Lo que ya había sobre la mesa: del color de la mesa, para que no le quite el ojo a nada. (ancho, alto, dibujo)
_reglado = "".join(f"M{20 + j * 24} 0v{52 if j % 5 == 0 else 28}" for j in range(31))
_huecos = "".join(f"M{24 + j * 160} 44h136v102h-136z" for j in range(5)) + "".join(f"M{16 + j * 40} 12h20v16h-20zM{16 + j * 40} 162h20v16h-20z" for j in range(20))
TRASTOS = {
    "taza": (400, 400, '<circle class="exp-tr-2" cx="200" cy="200" r="168"/><circle class="exp-tr-3" cx="200" cy="200" r="138"/><circle class="exp-tr-fina" cx="200" cy="200" r="150"/>'),
    "lapiz": (560, 120, '<path class="exp-tr-2" d="M0 60L70 30H560V90H70Z"/><path class="exp-tr" d="M0 60L26 49V71ZM500 30H560V90H500Z"/><path class="exp-tr-fina" d="M70 50H500M70 70H500"/>'),
    "regla": (760, 120, f'<path class="exp-tr-2" d="M0 0H760V120H0Z"/><path class="exp-tr-fina" d="{_reglado}"/>'),
    "negativos": (820, 190, f'<path class="exp-tr-3" d="M0 0H820V190H0Z"/><path class="exp-tr-2" d="{_huecos}"/>'),
    "lente": (470, 470, '<path class="exp-tr-2" transform="rotate(45 260 260)" d="M262 238h240v44h-240z"/><circle class="exp-tr-raya" cx="160" cy="160" r="140"/>'),
    "clips": (420, 330, '<path class="exp-tr-raya exp-tr-media" d="M40 150V60a34 34 0 0 1 68 0V170a50 50 0 0 1-100 0V60M230 210l80-60a30 30 0 0 1 36 48L240 280a46 46 0 0 1-56-74l90-68"/>'),
}
CHICOS = ("lapiz", "clips", "regla", "taza", "negativos", "lente")


def _debajo(azar: random.Random, caja: tuple) -> str:
    """En el sitio de un momento, antes de que llegue: una carpeta, un sobre o unas hojas boca abajo, que después quedan debajo."""
    x, y, w, h = caja
    clase = azar.choice(("carpeta", "sobre", "hojas", "carpeta", "hojas"))
    aw, ah = min(w * 0.86, h * 1.5), min(h * 0.84, w * 1.4)
    # Una carpeta tiene su forma: ni una tira ni un cuadrado perfecto.
    aw, ah = min(aw, ah * 1.55), min(ah, aw * 1.45)
    px, py = x + (w - aw) * azar.uniform(0.2, 0.8), y + (h - ah) * azar.uniform(0.2, 0.8)
    giro = azar.uniform(-7, 7)
    otra = f'<div class="exp-vieja exp-vieja-hojas" style="left:{px + 26:.0f}px;top:{py - 22:.0f}px;width:{aw:.0f}px;height:{ah:.0f}px;transform:rotate({giro + azar.uniform(3, 8):.1f}deg)"></div>'
    return (otra if clase != "sobre" else "") + (f'<div class="exp-vieja exp-vieja-{clase}" style="left:{px:.0f}px;top:{py:.0f}px;width:{aw:.0f}px;height:{ah:.0f}px;transform:rotate({giro:.1f}deg)">'
                                                 '<i class="exp-fibra"></i></div>')


def _trasto(que: str, x: float, y: float, giro: float, escala: float = 1, clase: str = "") -> str:
    w, h, d = TRASTOS[que]
    return (f'<svg class="exp-trasto {clase}" viewBox="0 0 {w} {h}" style="left:{x - w * escala / 2:.0f}px;top:{y - h * escala / 2:.0f}px;width:{w * escala:.0f}px;height:{h * escala:.0f}px;'
            f'transform:rotate({giro:.0f}deg)">{d}</svg>')


def superficie(c: Comp, cajas: list[tuple], formato: tuple[int, int]) -> None:
    """La mesa, con lo que ya había en ella: carpetas y hojas donde van a caer los papeles, y cosas alrededor."""
    azar = random.Random(len(cajas))
    x, y, w, h = todo = une(cajas)
    mx, my = 1700 + formato[0], 1700 + formato[1]
    pone = lambda html, z: c.clip(0, c.dur, html, z, pieza="adorno", cls=f"{c.capa} exp-m", style=f"left:{x - mx:.0f}px;top:{y - my:.0f}px;width:{w + 2 * mx:.0f}px;height:{h + 2 * my:.0f}px")
    pone('<div class="exp-mesa"></div>', 1)
    en = lambda s: (s[0] - x + mx, s[1] - y + my, s[2], s[3])
    # Alrededor de lo del caso, una vuelta más de papeles: la mesa no se acaba donde se acaba el video.
    paso_x, paso_y = 980, 1060
    vuelta = [(x + j * paso_x + azar.uniform(-90, 90), y + i * paso_y + azar.uniform(-90, 90), 820, 900)
              for j in range(-1, int(w // paso_x) + 2) for i in range(-1, int(h // paso_y) + 2)]
    fuera = [v for v in vuelta if not any(v[0] < q[0] + q[2] and q[0] < v[0] + v[2] and v[1] < q[1] + q[3] and q[1] < v[1] + v[3] for q in cajas)]
    papeles = "".join(_debajo(azar, en(q)) for q in [*fuera, *cajas])
    chicos = ""
    for n, q in enumerate([*cajas, *fuera]):  # en las calles que quedan entre dos papeles, y asomando por debajo
        a, b, aw, ah = en(q)
        px, py = (a + aw * azar.uniform(0.1, 0.9), b + ah + 10) if n % 3 else (a - 20, b + ah * azar.uniform(0.2, 0.8))
        chicos += _trasto(CHICOS[n % len(CHICOS)], px, py, azar.uniform(-70, 70), azar.uniform(0.8, 1.05))
    pone(papeles + chicos, 2)
    return todo


def hilo_del_caso(c: Comp, momentos_t: list[dict], sitios: list) -> None:
    """El hilo que va de cada pieza a la siguiente, por debajo de los papeles: sale del cuadro y lleva la vista a lo que viene."""
    va = [(k, s) for k, s in enumerate(sitios) if s]
    for (_, a), (k, b) in zip(va, va[1:]):
        # De un punto alto de un papel a uno alto del siguiente, con lo que cuelga.
        ax, ay, bx, by = a[0] + a[2] / 2, a[1] + a[3] * 0.34, b[0] + b[2] / 2, b[1] + b[3] * 0.34
        x, y = min(ax, bx) - 90, min(ay, by) - 90
        w, h, i = abs(ax - bx) + 180, abs(ay - by) + 320, c.uid("h")
        d = f"M{ax - x:.0f} {ay - y:.0f}Q{(ax + bx) / 2 - x + (by - ay) * 0.08:.0f} {(ay + by) / 2 - y + 120:.0f} {bx - x:.0f} {by - y:.0f}"
        c.clip(momentos_t[k]["t0"], c.dur, f'<svg viewBox="0 0 {w:.0f} {h:.0f}"><mask id="{i}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="{w:.0f}" height="{h:.0f}">'
               f'<path class="exp-mascara" id="{i}" pathLength="1" d="{d}"/></mask><g mask="url(#{i}-m)"><path class="exp-hilo-sombra" transform="translate(4 9)" d="{d}"/>'
               f'<path class="exp-hilo" d="{d}"/><path class="exp-hebra" d="{d}"/></g></svg>', 5, pieza="adorno", cls=f"{c.capa} exp-m",
               style=f"left:{x:.0f}px;top:{y:.0f}px;width:{w:.0f}px;height:{h:.0f}px")
        c.at(f'tl.fromTo("#{i}",{{strokeDashoffset:1.02}},{{strokeDashoffset:0,duration:0.7000,ease:"power2.inOut"}},{fr(momentos_t[k]["t0"]):.4f});')


def luz(c: Comp, a: dict, momentos_t: list[dict], zonas: list[int], tramos: list, van: dict) -> None:
    """La lámpara de la época, que alumbra lo que se mira y deja lo demás a oscuras. Cambia de lado con la zona, se cierra cuando la cámara
    se acerca y se abre cuando se aleja a ver la mesa entera."""
    clase = aspecto.EPOCAS[a["epoca"]]["luz"]
    cortes = [k for k in range(len(zonas)) if not k or zonas[k] != zonas[k - 1]]
    for n, k in enumerate(cortes):
        desde = fr(momentos_t[k]["t0"]) if n else 0
        hasta = min(c.dur, fr(momentos_t[cortes[n + 1]]["t0"]) + PASO) if n + 1 < len(cortes) else c.dur
        capa = c.clip(desde, hasta, f'<div class="exp-luz exp-luz-{clase} exp-lado-{zonas[k] % 4}"></div>', 79990 + n, pieza="adorno", style="inset:0")
        if n:
            c.at(f'tl.fromTo("#{capa}",{{opacity:0}},{{opacity:1,duration:{PASO:.4f},ease:"none"}},{desde:.4f});')
        if hasta < c.dur:
            c.at(f'tl.fromTo("#{capa}",{{opacity:1}},{{opacity:0,duration:{PASO:.4f},ease:"none",immediateRender:false}},{hasta - PASO:.4f});')
    # Cuánto se cierra en cada tramo: 0 con la mesa entera, 1 en un detalle.
    cierra = c.clip(0, c.dur, '<div class="exp-penumbra"></div>', 79980, pieza="adorno", style="inset:0")
    fuerza = lambda v: round(max(0.0, min(1.0, (v[2] - 0.45) / 1.5)), 3)
    antes = None
    for desde, hasta, de, va, _ in tramos:
        f = fuerza(va)
        if antes is None or abs(f - antes) > 0.04:
            ini = fuerza(de) if antes is None else antes
            c.at(f'tl.fromTo("#{cierra}",{{opacity:{ini}}},{{opacity:{f},duration:{max(CUADRO, hasta - desde):.4f},ease:"sine.inOut"{"" if antes is None else ",immediateRender:false"}}},{desde:.4f});')
            antes = f
    c.clip(0, c.dur, '<div class="exp-grano"></div>', 80010, pieza="adorno", style="inset:0")


def por_delante(c: Comp, k: int, m: dict, desde: float, vista: tuple, formato: tuple[int, int], tope: float) -> None:
    """Algo que está más cerca de la cámara que la mesa, desenfocado en una esquina: al moverse corre más y se nota la distancia."""
    v, (w, h) = formato[1] > formato[0], formato
    esquinas = ((0.02, 0.97), (0.99, 0.94)) if v else ((-0.01, 1.0), (1.01, 0.99))
    sx, sy = esquinas[k % 2]
    f, z = CERCA_DE_LA_CAMARA, vista[2]
    cx, cy, _ = corre(vista, formato, f)
    que = ("taza", "lente", "lapiz", "regla")[(k // 2) % 4]
    px, py, lado = (sx * w - cx) / z, (sy * h - cy) / z, 700
    giro = -28 if k % 2 else 24
    t0, t1 = fr(desde), min(tope, fr(m["t1"] + 0.5))
    capa = c.clip(t0, t1, _trasto(que, lado / 2, lado / 2, giro, 1.25 / z, "exp-borroso"), 5, pieza="adorno", cls=f"{c.capa} exp-c",
                  style=f"left:{px - lado / 2:.0f}px;top:{py - lado / 2:.0f}px;width:{lado}px;height:{lado}px")
    c.at(f'tl.fromTo("#{capa}",{{opacity:0}},{{opacity:1,duration:0.4000,ease:"none"}},{t0:.4f});')
    if t1 < c.dur:
        c.at(f'tl.fromTo("#{capa}",{{opacity:1}},{{opacity:0,duration:0.4000,ease:"none",immediateRender:false}},{t1 - 0.4:.4f});')


def armar(momentos_t: list[dict], archivos: list[list], proyecto: Path, formato: str, datos: dict, total: float,
          subs: list | None = None, sonido: dict | None = None) -> dict:
    """La edición entera: `src/edicion.json`. `archivos[k]` son los del momento k, en el orden de `archivos_de`."""
    proyecto, a, personas = Path(proyecto).resolve(), datos["aspecto"], datos.get("personas") or {}
    ancho, alto = FORMATOS[formato]
    # `editables`: la plantilla funde lo que el Editor cambia en las letras y los subtítulos (`public/edicion.json`).
    c = Comp(max([m["t1"] for m in momentos_t] + [total]), ancho, alto, cid="exp", editables=True)
    c.css.append(aspecto.css(a))
    epoca, color = aspecto.EPOCAS[a["epoca"]], aspecto.COLORES[a["color"]]
    texturas.poner(proyecto / "public" / "assets" / "expediente", epoca["mesa"], color["mesa"], color["letra"])
    idioma = datos.get("idioma", "es")
    van = {"fotos": 0, "capitulo": 0, "teoria": 0, "teorias": sum("teoria" in m for m in momentos_t), "personas": personas, "idioma": idioma,
           "tablero": datos.get("tablero") or {"piezas": []}, "puestas": [], "entera": [], "proporcion": lambda s: proporcion(proyecto, s)}
    materiales = [[material_public(proyecto, f, k, j) for j, f in enumerate(archivos[k] if k < len(archivos) else [])]
                  for k in range(len(momentos_t))]
    con, c.huecos = con_huecos(proyecto, [{**m, "material": archivos_de(m, personas)} for m in momentos_t],
                               lambda m: m.get("palabra") or 0, es_local, archivos)
    zonas, orden = zonas_de(momentos_t), [tratamiento_de(m) for m in momentos_t]
    v, medida = formato == "vertical", (ancho, alto)

    def todos(c: Comp, sitios: list | None) -> list[Toma]:
        """Cada momento, dibujado en su sitio; sin `sitios`, en el aire: para saber cuánto ocupa."""
        suyo, tomas = copy.deepcopy(van), []
        for k, (m, t) in enumerate(zip(momentos_t, orden)):
            suyo["capitulo"] += t == "capitulo"
            suyo["teoria"] += t == "teoria"
            o = Toma(c, a, formato, k, m, [i.get("hueco") for i in con[k]], LETREROS[idioma], sitios[k] if sitios else (0, 0),
                     HOJA if t in HOJAS and not (t == "foto" and (m.get("forma") or epoca["fotos"][suyo["fotos"] % 3]) == "mesa") else 1)
            DIBUJA[t](o, materiales[k], suyo)
            suyo["fotos"] += t == "foto"
            tomas.append(o)
        return tomas

    # Primero, cuánto ocupa cada uno; después, dónde va; y entonces se dibuja.
    prueba_ = todos(Comp(c.dur, ancho, alto, cid="exp"), None)
    cajas, primero = [], True
    for o, t in zip(prueba_, orden):
        caja_ = None
        if t == "tablero":
            caja_, primero = (caja_del_tablero(van["tablero"]["piezas"], v) if primero else None), False
        elif t != "mesa":
            x, y, w, h = une(o.cajas)
            caja_ = (x * o.escala, y * o.escala, w * o.escala, h * o.escala)
        cajas.append(caja_)
    # Entera se ve por encima de los subtítulos: que ninguna letra le caiga a un papel.
    libre = (36, 40, ancho - 72, 1235) if v else (40, 24, ancho - 80, 850)
    van_a = acomodar(cajas, zonas if "capitulo" in orden else [0] * len(orden), libre[2:], random.Random(datos.get("titulo") or ""))
    corcho = next((k for k, t in enumerate(orden) if t == "tablero"), None)
    sitios = []
    for k, (q, s) in enumerate(zip(cajas, van_a)):
        if orden[k] == "tablero":  # siempre el mismo
            q, s = cajas[corcho], van_a[corcho]
        sitios.append((s[0] - q[0], s[1] - q[1]) if s else (0, 0))
    en_la_mesa = [(s[0], s[1], q[2], q[3]) if s else None for q, s in zip(cajas, van_a)]
    superficie(c, [q for q in en_la_mesa if q], medida)
    tomas = todos(c, sitios)
    hilo_del_caso(c, momentos_t, en_la_mesa)

    cam, llegadas = Camara(medida, CUADRO), []
    for k, o in enumerate(tomas):
        if orden[k] == "mesa":
            hay = une([q for q in en_la_mesa[:k] if q])
            va = [(o.t0, encuadre(hay, libre, medida, 0.12, 0.9))]
        else:
            va = o.vistas()
        llegadas.append(va[0][1])
        for t, vista in va:
            cam.ir(t, vista)
        c.escena(f"{k + 1} · {NOMBRES[orden[k]]}", momentos_t[k]["t0"], momentos_t[k]["t1"])
        if orden[k] not in (*HOJAS, "mesa", "tablero") and k % 2 == 0:
            por_delante(c, k, momentos_t[k], va[-1][0] + 0.3, va[-1][1], medida, c.dur)
    tramos = cam.cierra(c.dur)
    for i, lejos in (("mundo", 1), ("cerca", CERCA_DE_LA_CAMARA)):
        for n, (desde, hasta, de, va, curva) in enumerate(tramos):
            p, q = corre(de, medida, lejos), corre(va, medida, lejos)
            c.at(f'tl.fromTo("#{i}",{{x:{p[0]:.2f},y:{p[1]:.2f},scale:{p[2]:.5f}}},{{x:{q[0]:.2f},y:{q[1]:.2f},scale:{q[2]:.5f},duration:{hasta - desde:.4f},'
                 f'ease:"{curva}"{",immediateRender:false" if n else ""}}},{desde:.4f});')
    # Cada capa dura hasta la última vez que entra en cuadro: lo que ya no se va a ver no se monta.
    for o in tomas:
        for capa, donde in o.capas:
            capa["f1"] = max(capa["f0"] + 1, round(cam.ultima_vez(donde, o.t1) * FPS))
    luz(c, a, momentos_t, zonas, tramos, van)
    subtitulos(c, a, subs or [], formato, momentos_t)
    # Comp.write escribe relativo a la raíz del proyecto.
    antes = Path.cwd()
    os.chdir(proyecto)
    try:
        c.write("src/edicion.json", tokens="public/assets/expediente/expediente.css", audio="sonido.wav", title=datos.get("titulo") or "Expediente", sonido=sonido)
    finally:
        os.chdir(antes)
    return {"capas": c.els, "videos": c.vids, "camara": cam.tramos, "sitios": en_la_mesa,
            "donde": {capa["id"]: donde for o in tomas for capa, donde in o.capas}}
