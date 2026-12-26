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
from declaracion import caja, con_huecos, marca_de  # noqa: E402
from hechos import numeros  # noqa: E402
from mapa import Mapa  # noqa: E402
from medidas import cabe, mide  # noqa: E402
from momentos import palabras_de  # noqa: E402
from revisar import CAUSAS, FORMATOS, archivos_de, hechos_de, textos_de, tratamiento_de, trozos  # noqa: E402
from subtitulos import grupos_de_lineas  # noqa: E402

CUADRO = 1 / FPS
# Lo que tarda el suelo de una escena en tapar a la anterior, y desde cuándo entra lo suyo.
PASA, ENTRA = 12 * CUADRO, 9 * CUADRO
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
               pieza: str = "tarjeta", centro: bool = False, abajo: bool = False) -> list[str]:
        """Unas letras en su sitio, una capa editable. Devuelve sus ids, para que entren."""
        html, ids, _ = self.pila(letras, w, h)
        justo = "center" if medio else "flex-end" if abajo else "flex-start"
        self.capa(f'<div class="po-columna {clase}" style="justify-content:{justo}{";align-items:center;text-align:center" if centro else ""}">{html}</div>',
                  z, pieza, x, y, w, h)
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
        if self.k:
            for c in capas:
                if c["z"] - self.z not in (0, 9):
                    c["f0"] = max(c["f0"], round((self.t0 + ENTRA) * FPS))
                    if c["z"] - self.z != 7 and c["pieza"] in ("adorno", "material"):
                        self.a_(f"#{c['id']}", "opacity:0", "opacity:1", ENTRA, 0.2, "none")
        if "foto" in self.e:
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

    def franja(self, tono: str = "fondo") -> tuple[float, float, float, float]:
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
        arriba = self.diseno["banda"] == "arriba"
        by = y if arriba else y + h - alto
        letra = self.diseno["texto"]
        t, _, _ = cabe(sello, w * 0.5, tam_sello, aspecto.FUENTES[letra][2], 1, MINIMA / tam_sello)
        ws = mide(sello, t, aspecto.FUENTES[letra][2]) * 1.03 + 44
        html = self.pila([("po-sello-letra", sello, tam_sello, 1)], ws, alto)[0]
        fuente = self.de_quien(hs, w - ws - 30)
        de = self.pila([("po-fuente", fuente, 40, 1)], w - ws - 30, alto)[0] if fuente else ""
        capa = self.capa(f'<div class="po-franja po-franja-{tono}{" po-acusa" if acusa else ""}{"" if fuente else " po-sola"}"><div class="po-sello">{html}</div>{de}</div>', 7, "tarjeta",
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
    """La hoja con quién la firma, su página y su fecha, y la frase subrayada a mano. Al lado o debajo, lo mismo en claro."""
    d = o.d
    o.suelo()
    x, y, w, h = o.franja()
    if srcs:
        return _original(o, srcs[0], (x, y, w, h))
    claro = d.get("claro")
    hoja = (x, y, w, h - (230 if claro else 0)) if o.v else (x, y, w - (620 if claro else 260), h)
    if not o.v and not claro:
        hoja = (x + 130, *hoja[1:])
    a, z = d["texto"].split(d["marca"], 1)
    im = o.c.uid("m")
    junto = lambda t, lado: " " if t[lado:lado + 1 or None].isspace() else ""
    dentro = ((f"<span>{esc(a.strip())}</span>{junto(a, -1)}" if a.strip() else "") + f'<span class="po-marca" id="{im}">{esc(d["marca"])}</span>'
              + (f"{junto(z, 0)}<span>{esc(z.strip())}</span>" if z.strip() else ""))
    borde = 104
    ficha = f"{d['pagina']} · {d['fecha']}"
    html, _, _ = o.pila([("po-emisor", d["emisor"], 50, 2), ("po-titulo-doc", d.get("titulo"), 42, 2, {"aire": 8}), ("po-ficha-doc", ficha, 42, 1, {"aire": 14, "borde": (0, 34)}),
                         ("po-texto-doc", d["texto"], 64 if o.v else 60, 9, {"titulo": o.a["diseno"] == "gaceta", "aire": 30, "alto": 1.34, "dentro": dentro}),
                         ("po-pie-doc", o.r["compuesto"], 40, 1, {"aire": 26})], hoja[2] - borde, hoja[3] - 90)
    ih = o.c.uid("hoja")
    o.capa(f'<div class="po-hoja" id="{ih}"><div class="po-columna po-en-papel">{html}</div></div>', 5, "tarjeta", *hoja)
    o.entran([ih])
    o.a_(f"#{im}", 'backgroundSize:"0% 0.14em"', 'backgroundSize:"100% 0.14em"', min(1.2, o.dura * 0.35), min(1.1, o.dura * 0.3), "power1.inOut")
    if claro:
        en = (x, hoja[1] + hoja[3] + 36, w, 194) if o.v else (hoja[0] + hoja[2] + 60, y, 560, h)
        ids = o.letras([("po-antetitulo", o.r["claro"], 42, 1, {"mayus": True}), ("po-claro", claro, 60 if o.v else 66, 2 if o.v else 7, {"titulo": True, "aire": 10})], *en, medio=not o.v)
        o.entran(ids, min(1.6, o.dura * 0.45))


def _original(o: Toma, src: str, sitio: tuple) -> None:
    """El documento de verdad, fotografiado: la cámara baja a su frase, que queda recuadrada, y se lee al lado."""
    d, (x, y, w, h) = o.d, sitio
    zx, zy, zw, zh = d["zona"]
    vent = (x, y, w, h - 420) if o.v else (x, y, w - 720, h)
    prop = o.van["proporcion"](src)
    papel = vent[2] / prop
    mx, my = zx + zw / 2, zy + zh / 2
    cerca = max(1.0, min(1.8, 0.94 / max(zw, 0.1)))
    # Dónde queda la hoja para que la frase caiga en el medio de la ventana sin enseñar lo de fuera del papel.
    sube = lambda s: min(0.0, max(vent[3] - papel * s, vent[3] / 2 - my * papel * s))
    lado = lambda s: min(0.0, max(vent[2] - vent[2] * s, vent[2] / 2 - mx * vent[2] * s))
    img, _ = o.imagen(src, (0.5, 0.5))
    hoja, marco, vista = o.c.uid("pagina"), o.c.uid("marco"), o.c.uid("marca")
    estilo = f"width:{vent[2]:.0f}px;height:{papel:.0f}px;transform-origin:0 0"
    o.capa(f'<div class="po-ventana"><div class="po-pagina" id="{hoja}" style="{estilo}">{img}</div></div>', 4, "material", *vent)
    o.capa(f'<div class="po-ventana po-sobre"><div class="po-pagina" id="{marco}" style="{estilo}"><i id="{vista}" style="left:{zx * 100:.1f}%;top:{zy * 100:.1f}%;'
           f'width:{zw * 100:.1f}%;height:{zh * 100:.1f}%"></i></div></div>', 5, "adorno", *vent)
    for i in (hoja, marco):
        o.a_(f"#{i}", f"x:0,y:{sube(1):.1f},scale:1", f"x:{lado(cerca):.1f},y:{sube(cerca):.1f},scale:{cerca:.3f}", 0.3, min(1.6, o.dura * 0.45), "power2.inOut")
    o.a_(f"#{vista}", "opacity:0", "opacity:1", min(1.1, o.dura * 0.35), 0.3, "none")
    letras = [("po-antetitulo", d["emisor"], 44, 2), ("po-cita", f"«{d['marca']}»", 58, 4 if o.v else 7, {"titulo": True, "aire": 14}),
              ("po-de", f"{d['pagina']} · {d['fecha']}", 42, 1, {"aire": 18}), ("po-de", d.get("claro"), 42, 2 if o.v else 3, {"aire": 10})]
    en = (x, vent[1] + vent[3] + 30, w, 390) if o.v else (vent[0] + vent[2] + 60, y, 660, h)
    o.entran(o.letras(letras, *en, medio=not o.v), min(0.8, o.dura * 0.3))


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
    """Quién decide, quién paga y, si se sabe, quién recibe: el dinero corre de uno a otro."""
    d = o.d
    o.suelo()
    x, y, w, h = o.cabecera(*o.franja())
    van = [k for k in ("decide", "paga", "recibe") if d.get(k)]
    n, aire = len(van), 64 if o.v else 90
    for j, k in enumerate(van):
        t = max(ENTRA, o.golpe(j, ENTRA + j * min(1.2, o.dura * 0.3)))
        largo = ((h if o.v else w) - aire * (n - 1)) / n
        s = (x, y + j * (largo + aire), w, largo) if o.v else (x + j * (largo + aire), y, largo, h)
        ficha = o.c.uid("ficha")
        o.espera(*s, t)
        o.capa(f'<div class="po-ficha po-{k}" id="{ficha}"></div>', 3, "adorno", *s)
        ids = o.letras([("po-antetitulo", o.r[k], 44, 1), ("po-actor", d[k]["quien"], 72, 2 if o.v else 4, {"titulo": True, "aire": 4}),
                        ("po-paso", d[k].get("que"), 46, 2 if o.v else 5, {"aire": 8})], s[0] + 44, s[1] + 18, s[2] - 88, s[3] - 36, medio=True, clase=f"po-en-{k}")
        o.entran([ficha, *ids], t, 0.08)
        if j:
            f = o.c.uid("f")
            cx, cy = (x + w / 2, s[1] - aire / 2) if o.v else (s[0] - aire / 2, y + h / 2)
            punta = "M-34 -14L0 18L34 -14" if o.v else "M-14 -34L18 0L-14 34"
            o.capa(f'<svg viewBox="-60 -60 120 120"><path class="po-flecha" id="{f}" d="{punta}"/></svg>', 5, "adorno", cx - 60, cy - 60, 120, 120)
            o.a_(f"#{f}", f"{'y' if o.v else 'x'}:-30,opacity:0", f"{'y' if o.v else 'x'}:0,opacity:1", max(0, t - 0.1), 0.35)


def promesa(o: Toma, srcs: list[str]) -> None:
    """Lo que se prometió, unidad por unidad, y lo que hay: las hechas se llenan y las que faltan se quedan vacías."""
    d = o.d
    o.suelo()
    x, y, w, h = o.franja()
    meta, logrado = d["meta"], d["logrado"]
    total = max(meta, logrado)
    texto = lambda clave, frase, n: [("po-antetitulo", o.r[clave], 44, 1), ("po-actor", f"{como_se_escribio(n, o)} {d['unidad']}", 104 if o.v else 96, 1 if o.v else 2, {"titulo": True}),
                                     ("po-paso", d[frase], 50, 2 if o.v else 3, {"aire": 6})]
    if o.v:
        parte = 300
        uno, dos, g = (x, y, w, parte), (x, y + h - parte, w, parte), (x, y + parte + 30, w, h - 2 * parte - 60)
    else:
        uno, dos, g = (x, y, 700, h / 2 - 20), (x, y + h / 2 + 20, 700, h / 2 - 20), (x + 790, y + 20, w - 790, h - 40)
    llena = min(1.3, o.dura * 0.35)
    o.entran(o.letras(texto("prometido", "promesa", meta), *uno, abajo=o.v))
    o.entran(o.letras(texto("hecho", "resultado", logrado), *dos, clase="po-en-hecho"), llena)
    gx, gy, gw, gh = g
    enteras = all(float(v).is_integer() for v in (meta, logrado)) and total <= CELDAS
    dibujo = ""
    if enteras:
        total = int(total)
        cabe_en = {c: min(gw / c, gh / -(-total // c)) for c in range(1, total + 1)}
        # Filas enteras si las celdas no salen mucho más chicas: una suelta en la última parece una de más.
        enteras_ = [c for c in cabe_en if total % c == 0 and cabe_en[c] >= 0.8 * max(cabe_en.values())]
        cols = max(enteras_ or cabe_en, key=cabe_en.get)
        lado = cabe_en[cols]
        ox, oy = gx + (gw - lado * cols) / 2, gy + (gh - lado * -(-total // cols)) / 2
        for n in range(total):
            a, b = ox + lado * (n % cols), oy + lado * (n // cols)
            m = lado * 0.09
            dibujo += f'<rect class="po-celda{"" if n < meta else " po-de-mas"}" x="{a + m:.1f}" y="{b + m:.1f}" width="{lado - 2 * m:.1f}" height="{lado - 2 * m:.1f}"/>'
            if n < logrado:
                i = o.c.uid("u")
                dibujo += f'<rect class="po-hecha" id="{i}" x="{a + m:.1f}" y="{b + m:.1f}" width="{lado - 2 * m:.1f}" height="{lado - 2 * m:.1f}"/>'
                o.a_(f"#{i}", f'scale:0,svgOrigin:"{a + lado / 2:.1f} {b + lado / 2:.1f}"', "scale:1", llena + 0.9 * n / max(1, logrado), 0.25, "back.out(1.8)")
    else:
        alto = min(130, gh * 0.6)
        b, i = gy + (gh - alto) / 2, o.c.uid("barra")
        dibujo = (f'<rect class="po-celda" x="{gx}" y="{b:.0f}" width="{gw * meta / total:.0f}" height="{alto:.0f}"/>'
                  f'<rect class="po-hecha" id="{i}" x="{gx}" y="{b:.0f}" width="{gw * logrado / total:.0f}" height="{alto:.0f}"/>'
                  f'<path class="po-tope" d="M{gx + gw * meta / total:.0f} {b - 22:.0f}V{b + alto + 22:.0f}"/>')
        o.crece(f"#{i}", "X", gx, b, llena, 0.9)
    o.capa(f'<svg viewBox="0 0 {o.ancho} {o.alto}">{dibujo}</svg>', 3)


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
    """Lo que respondió, o que no contestó, sobre un suelo del revés: es la única escena así, y no se confunde con las demás."""
    d = o.d
    o.suelo("reves")
    x, y, w, h = o.franja("reves")
    # Lo que la respalda y lo que dicen los datos de ella: uno debajo del otro en vertical, y lado a lado en horizontal.
    partes = [*([("cifra", d["cifra"])] if d.get("cifra") else []), *(("intento", p) for p in d.get("intentos") or []), *([("datos", d["datos"])] if d.get("datos") else [])]
    altos = [{"cifra": 200, "datos": 270 if len(partes) < 3 else 200, "intento": 150 if len(partes) < 3 else 118}[k] if o.v else 230 for k, _ in partes]
    abajo = (sum(altos) + 20 * (len(altos) - 1) if o.v else max(altos)) if partes else 0
    calla = d.get("sin_respuesta")
    ids = o.letras([("po-chapa po-chapa-reves", o.r["version"], 50, 1, {"borde": (48, 20)}), ("po-quien", d["quien"], 60, 2, {"titulo": True, "aire": 28}),
                    ("po-de", d["fecha"], 42, 1, {"aire": 2}), ("po-antetitulo", o.r["sin_respuesta"] if calla else None, 44, 1, {"aire": 30}),
                    ("po-cita", calla or f"«{d['texto']}»", 84 if o.v else 80, 7 if o.v else 4, {"titulo": True, "aire": 14 if calla else 28})],
                   x, y, w, h - abajo - (30 if partes else 0), medio=not o.v, clase="po-en-reves")
    o.entran(ids)
    o.se_enciende(ids[-1], "reves-")
    fx, fy = x, y + h - abajo
    if partes and (t := max(ENTRA, o.golpe(0, min(2.6, o.dura * 0.3)))) > ENTRA + 0.5:
        # Mientras solo está la respuesta, va al medio; sube a su sitio cuando entra lo que la respalda.
        o.a_(f"#{o.c.els[-1]['id']}", f"y:{abajo * 0.45:.0f}", "y:0", max(0, t - 0.25), 0.55, "power3.inOut")
    for j, ((k, p), alto) in enumerate(zip(partes, altos)):
        t = max(ENTRA, o.golpe(j, min(2.6, o.dura * (0.3 + 0.2 * j))))
        fw = w if o.v else (w - 30 * (len(partes) - 1)) / len(partes)
        ficha = o.c.uid("ficha")
        o.capa(f'<div class="po-ficha po-ficha-reves" id="{ficha}"></div>', 3, "adorno", fx, fy, fw, alto)
        if k == "cifra":
            grande = min(fw * 0.38, 400)
            ids = o.letras([("po-valor", p["valor"], 130, 1, {"titulo": True, "alto": 1.02})], fx + 40, fy + 14, grande - 40, alto - 28, medio=True, clase="po-en-reves")
            ids += o.letras([("po-antetitulo", o.r["su_cifra"], 40, 1), ("po-paso", p["que"], 48, 3, {"aire": 4})], fx + grande + 30, fy + 12, fw - grande - 60, alto - 24, medio=True,
                            clase="po-en-reves")
        elif k == "intento":
            # Lo que se le mandó: un sobre con su fecha.
            sobre = o.c.uid("sobre")
            o.capa(f'<svg viewBox="0 0 110 80" id="{sobre}"><path class="po-carta" d="M5 5H105V75H5ZM5 5L55 46L105 5"/></svg>', 5, "adorno", fx + 40, fy + alto / 2 - 40, 110, 80)
            ids = [sobre, *o.letras([("po-quien", p["fecha"], 54, 1, {"titulo": True}), ("po-paso", p["como"], 44, 1 if o.v else 2, {"aire": 2})], fx + 190, fy + 10, fw - 220, alto - 20, medio=True,
                                    clase="po-en-reves")]
        else:
            ids = o.letras([("po-antetitulo", o.r["datos"], 42, 1 if o.v or len(partes) < 3 else 2), ("po-paso", p["texto"], 50, 3, {"aire": 6})], fx + 40, fy + 14, fw - 80, alto - 28, medio=True, clase="po-en-reves")
        o.entran([ficha, *ids], t, 0.08)
        fx, fy = (fx, fy + alto + 20) if o.v else (fx + fw + 30, fy)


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

# Los de siempre: Archivo Black en mayúsculas, hasta tres palabras. Se miden en un cuadro algo más angosto, para que en
# vertical no lleguen a los botones de la derecha.
TAM_SUBS = {"vertical": 71, "horizontal": 62}
ANCHO_SUBS = {"vertical": 1000, "horizontal": 1600}
ABAJO_SUBS = {"vertical": 480, "horizontal": 54}
_CIFRA = re.compile(r"\d|^[$€£%]+$")


def lineas_de(palabras: list[tuple[float, float, str]], formato: str) -> list:
    ancho, alto = ANCHO_SUBS[formato], FORMATOS[formato][1]
    tam = TAM_SUBS[formato] / ancho
    estilo = {"palabras": 3 if formato == "vertical" else 5, "archivo": aspecto.FUENTES[aspecto.SUBTITULOS][0], "tam_v": tam, "tam_h": tam}
    lineas = grupos_de_lineas([(i, f, t.upper()) for i, f, t in palabras], estilo, ancho, alto)
    for antes, sola in zip(lineas, lineas[1:]):
        # Una palabra no se queda sola en su línea: se lleva la última de la de antes, si es la misma frase y caben.
        if len(sola) == 1 and len(antes) > 2 and sola[0][0] - antes[-1][1] < 0.2 and not re.search(r"[.,;:?!»]$", antes[-1][2]) \
                and len(antes[-1][2] + sola[0][2]) < sum(len(t) for _, _, t in antes):
            sola.insert(0, antes.pop())
    return lineas


def subtitulos(c: Comp, lineas: list, formato: str, detras: list[tuple[float, str]]) -> None:
    """`detras`: desde qué segundo hay qué detrás del subtítulo. Una línea que pasa de una escena a otra cambia con ella."""
    tam = TAM_SUBS[formato]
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
                         f'{caja(ANCHO_SUBS[formato] - 120, tam, aspecto.FUENTES[aspecto.SUBTITULOS][1].removesuffix(" mixta"))}>{partes}</div>', 90000, pieza="subtitulo", style="inset:0")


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
    subtitulos(c, subs, leido["formato"], detras)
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
