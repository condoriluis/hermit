"""director.py — las escenas de `escenas.json`, con sus tiempos, como la composición que dibuja la plantilla (`Collage.tsx`).

    armar(escenas_t, proyecto, formato, datos, total, subs, pistas)     # src/edicion.json y public/material/collage/
    cues_de(escenas_t, datos, formato)                                  # los efectos: (segundo, nombre, volumen)

Cada escena es una `Toma`: su lugar en hojas de papel (`lugares.py`), sus figuras recortadas y su acción (`actos.py`), vistas por
una cámara que cambia de plano. Lo que está más lejos se mueve menos. Las figuras van a 15 cuadros por segundo, como papel movido
a mano, y la cámara a 30. Encima, lo de la estructura (`ESTRUCTURAS`): su manera de pasar de un paso al otro y su marcador.
"""
import hashlib
import json
import math
import os
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))  # al final: esto lo importa hacer.py
sys.path.append(str(Path(__file__).resolve().parent))
import actos  # noqa: E402
import aspecto  # noqa: E402
import lugares  # noqa: E402
import papel  # noqa: E402
from catalogo import ASSETS, BICHOS, ESTRUCTURAS, FORMATOS, MIDE, PERSONAS, de_quien, delante_de, poses_del_usuario  # noqa: E402
from comp import FPS, Comp, esc, fr  # noqa: E402
from declaracion import caja, con_huecos, marca_de  # noqa: E402
from subtitulos import palabras_vistas  # noqa: E402

FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"
CUADRO = 1 / FPS
K = 1.4  # a cuánto más de su tamaño se imprime cada pieza: los planos cerrados la amplían
VENTANA = 0.70  # lo que ocupa alguien de pie en el alto de su imagen (`taller/esculpir.mjs`); pisa en PISA
PISA = 0.905
# Dónde está la mano en cada pose, de 0 a 1 de su imagen.
MANOS = {"sostiene": (0.70, 0.415), "lanza": (0.77, 0.375), "senala": (0.78, 0.415), "carga": (0.62, 0.255), "empuja": (0.77, 0.44), "corre": (0.68, 0.435),
         "explica": (0.67, 0.445), "victoria": (0.63, 0.26)}
# Por dónde se agarra una cosa y cuánto hay que girarla para que apunte arriba.
AGARRE = {"escoba": (0.84, 0.22, 165), "mazo": (0.88, 0.14, 128), "sarten": (0.90, 0.32, 82), "martillo": (0.85, 0.82, 12), "paraguas": (0.72, 0.9, 12),
          "lupa": (0.15, 0.85, -35), "megafono": (0.28, 0.6, 0), "silla": (0.3, 0.55, 0)}
# Las palabras fijas en pantalla, en los dos idiomas: las únicas que no escribe el agente.
PALABRAS = {
    "es": {"intento": "INTENTO", "asalto": "ASALTO", "prueba": "PRUEBA", "paso": "PASO", "de": "DE", "pum": ("¡PUM!", "¡ZAS!", "¡CRAC!", "¡TOMA!")},
    "en": {"intento": "ATTEMPT", "asalto": "ROUND", "prueba": "EXHIBIT", "paso": "STEP", "de": "OF", "pum": ("WHAM!", "POW!", "CRACK!", "BAM!")},
}
DURA_PASO = {"sube": 0.5, "rasga": 0.62, "archivo": 0.62, "pagina": 0.56, "corte": 0.0}
POCO_A_POCO = 15  # los cuadros por segundo de las figuras


class Arte:
    """Las piezas impresas de un video, en `public/material/collage/`: cada una se imprime una vez y se guarda por lo que es."""

    def __init__(self, proyecto: Path, datos: dict):
        self.proyecto, self.p = Path(proyecto), aspecto.PAPELES[datos["aspecto"]["papel"]]
        self.tinta = {**self.p["tinta"], "celda": 6.2 * K}
        self.casa = self.proyecto / "public" / "material" / "collage"
        self.casa.mkdir(parents=True, exist_ok=True)
        self.usadas: set[str] = set()
        self.suyas = poses_del_usuario(self.proyecto)

    def _guarda(self, clave: tuple, hace, q: int = 90) -> tuple[str, int, int]:
        firma = hashlib.sha1(json.dumps([*map(str, clave), self.tinta, VERSION], sort_keys=True).encode()).hexdigest()[:14]
        f = self.casa / f"{firma}.webp"
        self.usadas.add(f.name)
        if not f.exists():
            im = hace()
            tmp = f.with_suffix(".tmp")
            im.save(tmp, "WEBP", quality=q, method=2)
            os.replace(tmp, f)
        with Image.open(f) as im:
            return f"material/collage/{f.name}", im.width, im.height

    def pieza(self, archivo: Path, alto: float, voltea: bool = False, recorta: bool = True) -> dict:
        """Una figura impresa y su sombra. `alto`: el de la figura en pantalla; la imagen lleva `AIRE` alrededor."""
        px = max(24, round(alto * K))
        semilla = int(hashlib.sha1(archivo.stem.encode()).hexdigest()[:6], 16) % 9973

        def hace():
            im = Image.open(archivo).convert("RGBA")
            if voltea:
                im = im.transpose(Image.FLIP_LEFT_RIGHT)
            return papel.imprimir(im, px, self.tinta, semilla, filo=max(4.0, min(11.0, 4 + px / 90)), recorta=recorta)

        firma = (archivo.parent.name, archivo.name, archivo.stat().st_size, px, voltea, recorta)
        src, w, h = self._guarda(("pieza", *firma), hace)
        sombra, _, _ = self._guarda(("sombra", *firma), lambda: papel.sombra_de(Image.open(self.proyecto / "public" / src)))
        return {"src": src, "sombra": sombra, "w": w / K, "h": h / K, "aire": papel.AIRE / K}

    def cosa(self, nombre: str, alto: float, voltea: bool = False) -> dict:
        return self.pieza(ASSETS / "objetos" / f"{nombre}.webp", alto, voltea)

    def dibujo(self, clave: tuple, hace) -> dict:
        src, w, h = self._guarda(("dibujo", *clave), hace, 92)
        sombra, _, _ = self._guarda(("sombra-dibujo", *clave), lambda: papel.sombra_de(Image.open(self.proyecto / "public" / src).convert("RGBA")))
        return {"src": src, "sombra": sombra, "w": w / K, "h": h / K}

    def hoja(self, clave: tuple, im) -> str:
        return self._guarda(("hoja", *clave), im, 86)[0]

    def limpiar(self) -> None:
        for f in self.casa.iterdir():
            if f.name not in self.usadas:
                f.unlink(missing_ok=True)


VERSION = 4  # sube cuando `papel.py` imprime distinto: lo guardado se rehace


def _estrella(px: int, color: str, borde: str, semilla: int) -> Image.Image:
    """El estallido de un golpe: dos estrellas de papel, una sobre otra."""
    r = random.Random(semilla)
    im = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for radio, c, gira in ((0.49, borde, 0.1), (0.45, color, 0.0)):
        n = 13
        pts = []
        for i in range(2 * n):
            a = math.pi * i / n + gira
            q = radio * px * (r.uniform(0.86, 1.0) if i % 2 == 0 else r.uniform(0.60, 0.68))
            pts.append((px / 2 + math.cos(a) * q, px / 2 + math.sin(a) * q))
        d.polygon(pts, fill=c)
    a = np.asarray(im, np.float32).copy()
    a[..., :3] += (papel.nube(px, px, 3, semilla) * 8)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def _grunido(px: int, claro: str, oscuro: str, acento: str, i: int, voltea: bool) -> Image.Image:
    """Lo que se gritan: un globo de papel con garabatos, sin letras."""
    r = random.Random(i + 5)
    h = round(px * 0.72)
    im = Image.new("RGBA", (px * 2, h * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    W, H = im.size
    d.ellipse((W * 0.03, H * 0.03, W * 0.97, H * 0.78), fill=claro)
    d.polygon([(W * 0.62, H * 0.70), (W * 0.80, H * 0.66), (W * 0.86, H * 0.98)], fill=claro)
    g = round(px * 0.045)
    for n in range(3):
        cx, cy, s = W * (0.25 + 0.25 * n), H * 0.41, px * 0.17
        que = (n + i) % 4
        c = acento if (n + i) % 3 == 0 else oscuro
        if que == 0:
            pts = [(cx + math.cos(t * 0.5) * s * (1 - t / 34), cy + math.sin(t * 0.5) * s * (1 - t / 34)) for t in range(32)]
            d.line(pts, fill=c, width=g, joint="curve")
        elif que == 1:
            d.line([(cx + s * 0.35, cy - s * 1.1), (cx - s * 0.45, cy + s * 0.1), (cx + s * 0.3, cy), (cx - s * 0.35, cy + s * 1.1)], fill=c, width=round(g * 1.3), joint="curve")
        elif que == 2:
            for a in range(4):
                q = a * math.pi / 4 + r.uniform(-0.1, 0.1)
                d.line([(cx - math.cos(q) * s, cy - math.sin(q) * s), (cx + math.cos(q) * s, cy + math.sin(q) * s)], fill=c, width=g)
        else:
            for a in (-0.35, 0.35):
                d.line([(cx + a * s + s * 0.15, cy - s), (cx + a * s - s * 0.15, cy + s)], fill=c, width=g)
                d.line([(cx - s * 0.85, cy + a * s), (cx + s * 0.85, cy + a * s)], fill=c, width=g)
    im = im.resize((px, h), Image.LANCZOS)
    return im.transpose(Image.FLIP_LEFT_RIGHT) if voltea else im


def _flecha(px: int, color: str) -> Image.Image:
    im = Image.new("RGBA", (px * 2, px * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    W, H = im.size
    pts = [(W * (0.75 - 0.45 * math.sin(t * 1.5)), H * (0.06 + 0.72 * t)) for t in [i / 24 for i in range(25)]]
    d.line(pts, fill=color, width=round(px * 0.2), joint="curve")
    x, y = pts[-1]
    d.polygon([(x - px * 0.42, y - px * 0.05), (x + px * 0.46, y - px * 0.16), (x + px * 0.08, y + px * 0.55)], fill=color)
    return im.resize((px, round(px * 1.5)), Image.LANCZOS)


def _bala(px: int) -> Image.Image:
    y, x = np.mgrid[0:px, 0:px].astype(np.float32) / px * 2 - 1
    r = np.hypot(x, y)
    z = np.sqrt(np.clip(1 - r * r, 0, 1))
    luz = np.clip(-x * 0.45 - y * 0.6 + z * 0.55, 0, 1) * 0.6 + 0.16
    a = np.clip((0.93 - r) * px / 2, 0, 1)
    c = np.stack([luz * 200, luz * 205, luz * 225, a * 255], -1)
    return Image.fromarray(np.clip(c, 0, 255).astype(np.uint8), "RGBA")


def _mide_texto(fuente: str, tam: float, texto: str) -> float:
    return ImageFont.truetype(str(FUENTES / aspecto.FUENTES[fuente][0]), 200).getlength(texto) * tam / 200


def _parte(texto: str, renglones: int) -> list[str]:
    """Un letrero en hasta `renglones` líneas parecidas de largo, sin dejar suelta una palabra chica al final."""
    if "\n" in texto:
        return texto.split("\n")
    ws = texto.split()
    if renglones < 2 or len(ws) < 2:
        return [texto]
    if renglones == 2 or len(ws) == 2:
        return min(([" ".join(ws[:i]), " ".join(ws[i:])] for i in range(1, len(ws))),
                   key=lambda p: max(map(len, p)) + (3 if len(p[0].split()[-1]) <= 3 else 0))
    return min(([" ".join(ws[:i]), " ".join(ws[i:j]), " ".join(ws[j:])] for i in range(1, len(ws) - 1) for j in range(i + 1, len(ws))), key=lambda p: max(map(len, p)))


class Fig:
    """Algo que se mueve: guarda dónde va (`p`) para que cada movimiento salga de donde acabó el anterior."""

    def __init__(self, o, id: str, objeto: bool, w: float, h: float):
        self.o, self.id, self.objeto, self.w, self.h = o, id, objeto, w, h
        self.p = {"x": 0.0, "y": 0.0, "rotation": 0.0, "scaleX": 1.0, "scaleY": 1.0}
        self.inicio: dict = {}
        self.poses: list[tuple[float, str]] = []
        self.imgs: dict[str, str] = {}
        self.mira = 1
        self.sitio: tuple[float, float] | None = None  # su esquina en el cuadro, sin mover; None, algo que va dentro de otro
        self.hondo = 1.0
        self.andado: list[tuple[float, float, dict]] = []  # cada movimiento: cuándo, cuánto dura y de dónde a dónde

    def donde(self, t: float) -> tuple[float, float]:
        """Cuánto se ha corrido en `t`."""
        va = {"x": self.inicio.get("x", self.p["x"]), "y": self.inicio.get("y", self.p["y"])}
        for t0, dur, de_a in self.andado:
            for k, (de, a) in de_a.items():
                if t >= t0:
                    va[k] = de + (a - de) * min(1.0, (t - t0) / dur)
        return va["x"], va["y"]

    def _mueve(self, t: float, dur: float, ease: str, pasos: bool, props: dict) -> None:
        t, dur = max(self.o.t0, fr(t)), max(CUADRO, fr(dur))
        for k in props:
            self.inicio.setdefault(k, self.p[k])
        n = round(dur * POCO_A_POCO)
        if pasos and n >= 2:
            ease = self.o.d.a_pasos(ease, n)
        de = ",".join(f"{k}:{self.p[k]:.2f}" for k in props)
        a = ",".join(f"{k}:{v:.2f}" for k, v in props.items())
        self.o.c.at(f'tl.fromTo("#{self.id}",{{{de}}},{{{a},duration:{dur:.4f},ease:"{ease}",immediateRender:false}},{t:.4f});')
        self.andado.append((t, dur, {k: (self.p[k], props[k]) for k in ("x", "y") if k in props}))
        self.p.update(props)

    def a(self, t, dur, ease="power2.out", **props):
        """Se mueve a pasos, como papel."""
        self._mueve(t, dur, ease, True, props)

    def desliza(self, t, dur, ease="none", **props):
        """Se mueve de corrido: lo que sigue la cámara."""
        self._mueve(t, dur, ease, False, props)

    def pose(self, t, nombre):
        self.poses = [q for q in self.poses if q[0] < t] + [(t, nombre)]

    def gira(self, t, dur, de, a):
        self.p["rotation"] = self.base + de
        self.a(t, dur, "sine.inOut", rotation=self.base + a)

    base = 0.0

    def va(self, t, dur, ease, x, y, giro):
        self.a(t, dur, ease, x=x, y=y, rotation=self.base + giro)

    def rebota(self, t):
        self.a(t, 0.07, "power2.out", scaleY=0.8, scaleX=1.1)
        self.a(t + 0.07, 0.4, "elastic.out(1,.4)", scaleY=1, scaleX=1)

    def nervioso(self, t0, t1):
        t, s = t0, 1
        while t < t1 - 0.14:
            self.a(t, 0.14, "power1.inOut", rotation=4.5 * s, y=-self.o.u * 0.018 * (1 + s))
            t, s = t + 0.14, -s
        self.a(t, 0.1, "power1.out", rotation=0, y=0)

    def tiembla(self, t0, t1):
        t, s, x = fr(t0), 1, self.p["x"]
        while t < t1 - 2 * CUADRO:
            self.desliza(t, 2 * CUADRO, "none", x=x + 7 * s)
            t, s = t + 2 * CUADRO, -s
        self.desliza(t, CUADRO, "none", x=x)

    def lleva(self, que, pose, giro=0, crece=1.0, z=0, desde=None, hasta=None, base=None):
        """Algo en su mano: se mueve con el cuerpo. Vuelve como otra figura, con su propio giro."""
        o, gx, gy = self.o, *(AGARRE.get(que, (0.5, 0.82, 0))[:2])
        art = o.d.arte.cosa(que, MIDE[que] * crece * o.u, self.mira < 0)
        mx, my = MANOS.get(base or pose, (0.68, 0.43)) if not self.objeto else (0.92, 0.3)
        if self.mira < 0:
            mx, gx = 1 - mx, 1 - gx
        id = o.c.uid("m")
        ax, ay = art["aire"] + gx * (art["w"] - 2 * art["aire"]), art["aire"] + gy * (art["h"] - 2 * art["aire"])
        t0, t1 = max(o.t0, desde or o.t0), min(o.sale, hasta or o.sale)
        self.dentro.append(f'<div class="col-pos" id="{id}" style="left:{mx * self.w - ax:.1f}px;top:{my * self.h - ay:.1f}px;width:{art["w"]:.1f}px;height:{art["h"]:.1f}px;'
                           f'transform-origin:{ax:.1f}px {ay:.1f}px{";visibility:hidden" if t0 > o.t0 + CUADRO else ""}">{o.imagen(art)}</div>')
        if t0 > o.t0 + CUADRO:
            o.c.at(f'tl.set("#{id}",{{visibility:"visible"}},{fr(t0):.4f});')
        if t1 < o.sale - CUADRO:
            o.c.at(f'tl.set("#{id}",{{visibility:"hidden"}},{fr(t1):.4f});')
        f = Fig(o, id, True, art["w"], art["h"])
        f.base = AGARRE.get(que, (0, 0, 0))[2] * (1 if self.mira > 0 else -1)
        f.p["rotation"] = f.base + giro
        f.inicio["rotation"] = f.p["rotation"]
        o.figs.append(f)
        return f


class Toma:
    """Una escena: su lugar, su cámara y lo que `actos.py` le pide."""

    def __init__(self, d, k: int, e: dict, sale: float, z: int):
        self.d, self.c, self.k, self.e, self.z = d, d.c, k, e, z
        self.t0, self.t1, self.sale = fr(e["t0"]), fr(e["t1"]), fr(sale)
        f = FORMATOS[d.formato]
        self.v, self.A, self.H, self.u, self.piso = d.formato == "vertical", f["ancho"], f["alto"], f["talla"], f["suelo"]
        g = e.get("tg")
        self.g = fr(min(max(g if g is not None else self.t0 + (self.t1 - self.t0) * 0.45, self.t0 + min(0.65, (self.t1 - self.t0) * 0.4)), self.t1 - min(0.6, (self.t1 - self.t0) * 0.35)))
        self.capas: list[tuple[str, float]] = []   # (id de la cámara de una capa, su hondo)
        self.fondos: list[tuple[str, float]] = []  # las que corren cuando el lugar se mueve
        self.planos: list[dict] = []
        self.figs: list[Fig] = []
        self.pendientes: list = []
        self.estallidos: list = []  # las palabras de los golpes: se colocan cuando ya se sabe qué enseña cada plano
        self.escrito: list[tuple[float, float, float, float]] = []  # lo que ya ocupan el letrero y el marcador
        self.corre = False

    # ---- piezas
    def es_cosa(self, quien: str) -> bool:
        return de_quien(self.d.datos, quien) not in (*PERSONAS, "mio")

    def imagen(self, art: dict, extra: str = "", id: str = "", alza: float = 1.0) -> str:
        """Una pieza y su sombra debajo, corrida hacia donde no da la luz."""
        s = f' id="{id}"' if id else ""
        return (f'<div class="col-img"{s}{extra}><img class="col-sombra" src="{art["sombra"]}" style="left:{9 * alza:.0f}px;top:{13 * alza:.0f}px">'
                f'<img src="{art["src"]}"></div>')

    def capa(self, html: str, z: int, hondo: float | None, t0=None, t1=None, pieza="material", hueco=None) -> str:
        """Una capa de la escena. `hondo`: qué tanto la mueve la cámara; None, nada (un letrero)."""
        t0, t1 = max(self.t0, fr(t0 if t0 is not None else self.t0)), min(self.sale, fr(t1 if t1 is not None else self.sale))
        if t1 - t0 < CUADRO:
            t1 = t0 + CUADRO
        if hondo is None:
            dentro = html
        else:
            cam = self.c.uid("k")
            self.capas.append((cam, hondo))
            dentro = f'<div class="col-cam" id="{cam}">{html}</div>'
        self.c.clip(t0, t1, f'<div class="col-tr tr{self.k}">{dentro}</div>', self.z + z, cls=f"col-layer es{self.k}", pieza=pieza, style="inset:0", hueco=hueco)
        return cam if hondo is not None else ""

    def _pon(self, art, x, y, z, t0, t1, mira, centro, objeto, hondo=1.0, vivo=True) -> Fig:
        id = self.c.uid("f")
        fig = Fig(self, id, objeto, art["w"], art["h"])
        fig.mira, fig.dentro = mira, []
        cx = self.A / 2 + x * self.u
        top = self.piso - y * self.u - (art["h"] / 2 if centro else art["h"] - art["aire"])
        fig.sitio, fig.hondo = (cx - art["w"] / 2, top), hondo
        self.figs.append(fig)
        clase = f' class="col-img col-vivo v{self.c.n % 3}"' if vivo else ' class="col-img"'
        self.pendientes.append(lambda: self.capa(
            f'<div class="col-pos" id="{id}" style="left:{cx - art["w"] / 2:.1f}px;top:{top:.1f}px;width:{art["w"]:.1f}px;height:{art["h"]:.1f}px;'
            f'transform-origin:50% {"50%" if centro else "96%"}"><div{clase}>{self.imagen(art)}{"".join(fig.dentro)}</div></div>', 300 + z, hondo, t0, t1))
        return fig

    def cosa(self, que, x=0.0, y=0.0, alto=1.0, mide=None, z=30, mira=1, t0=None, t1=None, centro=False) -> Fig:
        """Una cosa de la biblioteca. `alto` multiplica lo que mide; `mide` lo dice en personas."""
        art = self.d.arte.cosa(que, (mide or MIDE[que] * alto) * self.u, mira < 0)
        return self._pon(art, x, y, z, t0, t1, mira, centro, True)

    def bala(self, x, y, t0) -> Fig:
        px = round(self.u * 0.2 * K)
        art = {**self.d.arte.dibujo(("bala", px), lambda: papel.imprimir(_bala(px), px, self.d.arte.tinta, 3, 7)), "aire": papel.AIRE / K}
        return self._pon(art, x, y, 44, t0, None, 1, True, True)

    def figura(self, quien, poses, x=0.0, y=0.0, alto=1.0, z=20, mira=1) -> Fig:
        """Alguien del elenco de pie: una persona con sus poses, o una cosa que hace de alguien."""
        q = de_quien(self.d.datos, quien)
        if self.es_cosa(quien):
            f = self.cosa(q, x, y, alto * (1.18 if self.v else 1.3), z=z, mira=mira)
            return f
        alto_px = self.u * alto / VENTANA
        id = self.c.uid("f")
        fig = Fig(self, id, False, alto_px * 0.88, alto_px)
        fig.mira, fig.dentro, fig.poses = mira, [], [(t, n) for n, t in poses]
        fig.sitio = (self.A / 2 + x * self.u - fig.w / 2, self.piso - y * self.u - fig.h * PISA)
        self.figs.append(fig)

        def cierra():
            ps = sorted((max(self.t0, fr(t)), n) for t, n in fig.poses if t < self.sale)
            distintas = list(dict.fromkeys(n for _, n in ps))
            html = ""
            for n in distintas:
                art = self.d.arte.pieza(self.d.archivo_de_pose(q, n), alto_px, mira < 0, recorta=False)
                fig.imgs[n] = self.c.uid("i")
                a = art["aire"]
                oculta = "" if n == ps[0][1] else ";visibility:hidden"
                html += self.imagen(art, f' style="inset:{-a:.1f}px{oculta}"', fig.imgs[n])
            for (_, antes), (t, n) in zip(ps, ps[1:]):
                if n != antes:
                    self.c.at(f'tl.set("#{fig.imgs[antes]}",{{visibility:"hidden"}},{t:.4f});')
                    self.c.at(f'tl.set("#{fig.imgs[n]}",{{visibility:"visible"}},{t:.4f});')
            self.capa(f'<div class="col-pos" id="{id}" style="left:{self.A / 2 + x * self.u - fig.w / 2:.1f}px;top:{self.piso - y * self.u - fig.h * PISA:.1f}px;'
                      f'width:{fig.w:.1f}px;height:{fig.h:.1f}px;transform-origin:50% 90%"><div class="col-img col-vivo v{self.c.n % 3}">{html}{"".join(fig.dentro)}</div></div>', 300 + z, 1.0)
        self.pendientes.append(cierra)
        return fig

    def busto(self, quien, x=0.0) -> Fig:
        """Quien cuenta, de cerca detrás de su mesa: la boca va con las palabras."""
        q = de_quien(self.d.datos, quien)
        if self.es_cosa(quien):
            f = self.cosa(q, x, 0.10, 2.5 if self.v else 2.2, z=24)
            for ini, fin, _ in self.d.palabras_en(self.t0, self.t1):
                f.a(ini, 0.07, "power2.out", scaleY=1.05, scaleX=0.98)
                f.a(ini + 0.08, 0.07, "power2.in", scaleY=1, scaleX=1)
            self.mostrador()
            return f
        alto = 1480 if self.v else 1010
        abajo = self.H - (150 if self.v else -40)
        id = self.c.uid("f")
        fig = Fig(self, id, False, alto * 1.1 / 1.2, alto)
        fig.mira, fig.dentro = 1, []
        self.figs.append(fig)
        ids, html = {}, ""
        for g in ("cerrada", "media", "abierta", "parpado"):
            art = self.d.arte.pieza(self.d.archivo_de_pose(q, f"busto-{g}"), alto, recorta=False)
            ids[g] = self.c.uid("i")
            html += self.imagen(art, f' style="inset:{-art["aire"]:.1f}px{"" if g == "cerrada" else ";visibility:hidden"}"', ids[g])
        cambios, t = [(self.t0, "cerrada")], self.t0
        for n, (ini, fin, w) in enumerate(self.d.palabras_en(self.t0, self.t1)):
            t = max(self.t0, fr(ini))
            j = 0
            while t < fin - 0.03:
                cambios.append((t, ("abierta", "media")[(j + n) % 2]))
                t, j = fr(t + 0.1), j + 1
            cambios.append((fr(fin), "cerrada" if n % 5 else "parpado"))
        antes = "cerrada"
        for t, g in sorted(cambios, key=lambda q: q[0]):
            if g != antes and self.t0 < t < self.sale:
                self.c.at(f'tl.set("#{ids[antes]}",{{visibility:"hidden"}},{t:.4f});')
                self.c.at(f'tl.set("#{ids[g]}",{{visibility:"visible"}},{t:.4f});')
                antes = g
        self.pendientes.append(lambda: self.capa(
            f'<div class="col-pos" id="{id}" style="left:{self.A / 2 + x * self.u - fig.w / 2:.1f}px;top:{abajo - alto:.1f}px;width:{fig.w:.1f}px;height:{alto}px;transform-origin:50% 100%">'
            f'<div class="col-img col-vivo v1">{html}</div></div>', 324, 1.0))
        self.mostrador()
        # Un gesto cada poco, con la frase: nadie habla quieto.
        t, s = self.t0 + 0.3, 1
        while t < self.t1 - 0.6:
            if abs(t - self.g) > 0.5:
                fig.a(t, 0.3, "sine.inOut", y=-9 * (1 + s) / 2, rotation=1.4 * s)
            t, s = t + 0.7, -s
        return fig

    def mostrador(self) -> None:
        """La mesa de quien habla: una hoja rasgada delante, hasta el borde de abajo."""
        p, W, H = self.d.arte.p, self.A + 2 * 170, self.H - (1560 if self.v else 905) + 120
        color = p["suelos"][(self.k + 1) % len(p["suelos"])]
        src = self.d.arte.hoja(("mostrador", W, H, color), lambda: papel.rasgar(papel.hoja(W, H, color, "kraft" if p["hoja"] == "kraft" else "fibra", 77), arriba=34, semilla=78))
        self.capa(f'<img class="col-hoja" src="{src}" style="left:-170px;top:{1560 if self.v else 905}px;width:{W}px;height:{H}px">', 420, 1.12)

    def en_mano(self, que, t, x, y, alto, desde="der", gira=None, foto=None, tope=None) -> Fig:
        """Una mano entra con algo y lo sostiene delante de la cámara."""
        hueco = None
        if foto:
            src, hueco = self.d.fotos[foto]
            h = alto * self.u
            w = h * min(1.3, max(0.7, self.d.proporcion(src)))
            cuerpo = (f'<div class="col-foto" style="width:{w:.0f}px;height:{h:.0f}px"><img{marca_de(hueco)} src="{src}"></div>')
        else:
            art = self.d.arte.cosa(que, alto * self.u)
            w, h = art["w"], art["h"]
            limite = self.A * (tope or (0.72 if self.v else 0.42))
            if w > limite:
                art = self.d.arte.cosa(que, alto * self.u * limite / w)
                w, h = art["w"], art["h"]
            cuerpo = self.imagen(art, alza=1.8)
        mano = self.d.arte.cosa("mano", self.u * (1.05 if self.v else 1.15))
        id = self.c.uid("f")
        fig = Fig(self, id, True, w, h)
        fig.dentro = []
        cx, cy = self.A / 2 + x * self.u, self.piso - y * self.u
        fig.p.update(x=self.A * 0.75, y=self.H * 0.30, rotation=24)
        self.figs.append(fig)
        # La punta del pulgar de `mano.webp` queda sobre el borde de lo que sostiene.
        px, py = w * 0.86 - mano["w"] * 0.16, h * 0.66 - mano["h"] * 0.16
        self.capa(f'<div class="col-pos" id="{id}" style="left:{cx - w / 2:.1f}px;top:{cy - h / 2:.1f}px;width:{w:.1f}px;height:{h:.1f}px;transform-origin:120% 160%">{cuerpo}'
                  f'<div class="col-pos" style="left:{px:.1f}px;top:{py:.1f}px;width:{mano["w"]:.1f}px;height:{mano["h"]:.1f}px">{self.imagen(mano, alza=1.6)}</div></div>', 450, 1.0,
                  t0=t - 0.05, hueco=hueco)
        fig.a(t, 0.34, "back.out(1.3)", x=0, y=0, rotation=0)
        self.suena(t, "papel", 0.30)
        s, q = 1, t + 0.5
        while q < self.t1 - 0.3:
            fig.a(q, 0.4, "sine.inOut", rotation=1.6 * s, y=-6 * s)
            q, s = q + 0.4, -s
        return fig

    # ---- efectos
    def polvo(self, t, x, y, chico=False) -> None:
        for i in range(2 if chico else 4):
            f = self.cosa("nube", x=x + (i - 1.2) * 0.07, y=y + 0.03 * (i % 2), alto=(0.32 if chico else 0.62) + 0.12 * (i % 3), z=46, t0=t, t1=t + 0.5, centro=True)
            f.p.update(scaleX=0.3, scaleY=0.3)
            f.a(t, 0.2, "power2.out", scaleX=1, scaleY=1, x=(i - 1.2) * self.u * 0.08, y=-self.u * 0.05 * (1 + i % 2))
            f.a(t + 0.22, 0.24, "power1.in", scaleX=0.02, scaleY=0.02, y=-self.u * 0.12)

    def humo(self, t, x, y, k=1.0, sube=True) -> None:
        f = self.cosa("nube", x=x, y=y, alto=1.1 * k, z=47, t0=t, t1=t + 1.0, centro=True)
        f.p.update(scaleX=0.2, scaleY=0.2, rotation=k * 90 % 40 - 20)
        f.a(t, 0.22, "power3.out", scaleX=1.1, scaleY=1.1)
        f.a(t + 0.24, 0.6, "power1.in", scaleX=0.03, scaleY=0.03, y=-self.u * (0.35 if sube else 0.05), x=(k - 0.9) * self.u * 0.4)

    def trozos(self, t, x, y, n=10, z=48) -> None:
        """Papel que salta: pedazos con su peso."""
        p = self.d.arte.p
        r = random.Random(self.k * 31 + round(t * 30))
        colores = (p["tinta"]["acento"], p["claro"], p["fondos"][(self.k + 1) % len(p["fondos"])], p["oscuro"])
        html, ids = "", []
        for i in range(n):
            id, s = self.c.uid("t"), r.uniform(0.035, 0.075) * self.u
            pts = " ".join(f"{r.uniform(*a):.0f}% {r.uniform(*b):.0f}%," for a, b in (((0, 25), (0, 20)), ((70, 100), (0, 30)), ((75, 100), (65, 100)), ((5, 35), (75, 100)))).rstrip(",")
            ids.append((id, r))
            html += (f'<div class="col-pos" id="{id}" style="left:{self.A / 2 + x * self.u:.0f}px;top:{self.piso - y * self.u:.0f}px;width:{s:.0f}px;height:{s * r.uniform(0.7, 1.4):.0f}px">'
                     f'<div class="col-trozo" style="clip-path:polygon({pts});background:{colores[i % 4]}"></div></div>')
        dur = 0.9
        for id, _ in ids:
            a, v = r.uniform(-2.7, -0.45), r.uniform(0.45, 0.95) * self.u
            n_ = round(dur * POCO_A_POCO)
            e1, e2, e3 = self.d.a_pasos("power1.out", 6), self.d.a_pasos("power2.in", 8), self.d.a_pasos("none", n_)
            sube = -math.sin(a) * v
            self.c.at(f'tl.fromTo("#{id}",{{x:0,rotation:0}},{{x:{math.cos(a) * v:.0f},rotation:{r.uniform(-500, 500):.0f},duration:{dur},ease:"{e3}",immediateRender:false}},{fr(t):.4f});')
            self.c.at(f'tl.fromTo("#{id}",{{y:0}},{{y:{-sube:.0f},duration:0.4,ease:"{e1}",immediateRender:false}},{fr(t):.4f});')
            self.c.at(f'tl.fromTo("#{id}",{{y:{-sube:.0f}}},{{y:{self.u * 0.9:.0f},duration:0.5,ease:"{e2}",immediateRender:false}},{fr(t + 0.4):.4f});')
        self.capa(html, 300 + z, 1.0, t, t + dur, pieza="adorno")

    def confeti(self, t) -> None:
        for i in range(4):
            self.trozos(t + 0.12 * i, -0.45 + 0.3 * i, 1.35 + 0.1 * (i % 2), 12, 49)
        self.suena(t, "confeti", 0.4)

    def golpe(self, t, x, y, fuerza=1.0, pum=False) -> None:
        """El golpe de la escena: tiembla el cuadro, suena y, con `pum`, estalla una estrella de papel con su palabra."""
        self.tiembla(t, fuerza)
        for i, (f, _) in enumerate(self.d.tras_golpe if fuerza >= 0.7 else []):  # lo de delante salta con él
            f.a(t + 0.03 * i, 0.12, "power2.out", y=-self.u * 0.09 * min(1.5, fuerza), rotation=(-7, 8)[i % 2])
            f.a(t + 0.12 + 0.03 * i, 0.13, "power2.in", y=0, rotation=(3, -4)[i % 2])
            f.a(t + 0.27 + 0.03 * i, 0.3, "elastic.out(1,.4)", rotation=0)
        self.suena(t, "golpe" if fuerza >= 0.9 else "golpecito", min(0.75, 0.38 * fuerza + 0.12))
        if not pum:
            return
        self.d.golpes += 1
        palabras = PALABRAS[self.d.idioma]["pum"]
        texto = palabras[self.d.golpes % len(palabras)]
        self.estallidos.append(lambda: self._estalla(t, x, y, texto))

    def _estalla(self, t, x, y, texto) -> None:
        """La palabra del golpe en su estrella. Va pegada al cuadro y no al lugar: la cámara corta a un plano cerrado antes de que se lea,
        y se la llevaba fuera."""
        p, px = self.d.arte.p, round(self.u * 0.9 * K)
        color, fin = p["tinta"]["acento"], min(self.t1, t + 0.85)
        art = self.d.arte.dibujo(("estrella", px, color, self.k % 3), lambda: _estrella(px, color, p["claro"], self.k % 3))
        fuente = aspecto.LETRAS[self.d.a["letra"]]["titulo"]
        cx, cy, escala = self._sitio_libre(t, fin, self._en_pantalla(self.A / 2 + x * self.u, self.piso - (y + 0.4) * self.u, t)[:2], art["w"], art["h"])
        w, h = art["w"] * escala, art["h"] * escala
        ancho = w * 0.52  # lo rojo de lado a lado: los signos son del color del borde
        tam = min(self.u * 0.27 * escala, ancho / max(0.1, _mide_texto(fuente, 1, texto.upper())))
        id = self.c.uid("f")
        self.capa(f'<div class="col-pos col-pum" id="{id}" style="left:{cx - w / 2:.1f}px;top:{cy - h / 2:.1f}px;width:{w:.1f}px;height:{h:.1f}px">{self.imagen(art)}'
                  f'<div class="col-pum-letra" style="font-size:{tam:.0f}px"{caja(ancho, tam, aspecto.FUENTES[fuente][1])}>{esc(texto)}</div></div>', 690, None, t, fin, pieza="texto")
        f = Fig(self, id, True, 1, 1)
        self.figs.append(f)
        f.p.update(scaleX=0.2, scaleY=0.2, rotation=-24)
        f.a(t, 0.14, "back.out(2)", scaleX=1, scaleY=1, rotation=-8)
        f.a(t + 0.16, 0.45, "none", rotation=-4)
        f.a(t + 0.66, 0.14, "power2.in", scaleX=0.05, scaleY=0.05, rotation=30)

    def _en_pantalla(self, x: float, y: float, t: float, hondo: float = 1.0) -> tuple[float, float, float]:
        """Dónde cae en `t` un punto de la escena, y a qué escala: la cámara de `_camara`."""
        i = max([0, *(i for i, q in enumerate(self.tomas) if q["t"] <= t + 1e-6)])
        q, fin = self.tomas[i], self.tomas[i + 1]["t"] if i + 1 < len(self.tomas) else self.sale
        k = min(1.0, max(0.0, (t - q["t"]) / max(CUADRO, fin - q["t"])))
        tx, ty, s = (a + (b - a) * k for a, b in zip(self._corrida(q, q["z"], hondo), self._corrida(q, q["hasta"], hondo)))
        return self.A / 2 + tx + (x - self.A / 2) * s, self.H / 2 + ty + (y - self.H / 2) * s, s

    def _sitio_libre(self, t, fin, cerca, w, h) -> tuple[float, float, float]:
        """El centro y la escala de una estrella o un globo de `w` por `h`: entero dentro del cuadro y encima de los subtítulos, donde
        menos tapa, en todos los planos que pasan mientras se lee. Sobre todo las caras y lo ya escrito; y, a igualdad, cerca de lo suyo."""
        paso = 24
        ys, xs = np.mgrid[paso / 2:self.H:paso, paso / 2:self.A:paso]
        pesa = np.zeros(xs.shape)

        def tapa(x0, y0, x1, y1, cuanto):
            dentro = (xs >= x0) & (xs <= x1) & (ys >= y0) & (ys <= y1)
            if dentro.any():
                pesa[dentro] += cuanto / dentro.sum()

        instantes = [t + (fin - t) * k / 8 for k in range(9)]
        for ti in instantes:
            for f in self.figs:
                if f.sitio is None or f.hondo > 1.2:
                    continue
                dx, dy = f.donde(ti)
                x0, y0, s = self._en_pantalla(f.sitio[0] + dx, f.sitio[1] + dy, ti, f.hondo)
                fw, fh = f.w * s, f.h * s
                tapa(x0 + fw * 0.2, y0 + fh * 0.2, x0 + fw * 0.8, y0 + fh * 0.9, 1 / len(instantes))
                cara = (0.33, 0.18, 0.67, 0.44) if not f.objeto else (0.2, 0.1, 0.8, 0.6)
                tapa(x0 + fw * cara[0], y0 + fh * cara[1], x0 + fw * cara[2], y0 + fh * cara[3], 5 / len(instantes))
        for q in self.escrito:
            tapa(*q, 30)
        arriba, abajo = (200, 1335) if self.v else (30, 935)
        mejor = None
        for escala in (1.0, 0.85, 0.7):
            rx, ry = w * escala / 2, h * escala / 2
            for cy in np.arange(arriba + ry, max(arriba + ry, abajo - ry) + 1, paso):
                for cx in np.arange(30 + rx, self.A - 30 - rx + 1, paso):
                    tapado = pesa[((xs - cx) / rx) ** 2 + ((ys - cy) / ry) ** 2 <= 0.81].sum()
                    cuesta = tapado + 1.2 * math.hypot(cx - cerca[0], cy - cerca[1]) / self.H + 1.5 * (1 - escala)
                    if mejor is None or cuesta < mejor[0]:
                        mejor = (cuesta, float(cx), float(cy), escala)
        return mejor[1:]

    def tiembla(self, t, fuerza) -> None:
        a = 13 * fuerza
        pasos = [(a, -a * 0.6), (-a * 0.8, a * 0.5), (a * 0.5, a * 0.3), (-a * 0.3, -a * 0.2), (0, 0)]
        for i, (x, y) in enumerate(pasos):
            s = 1 + (0.022 * fuerza if i < 4 else 0)
            self.c.at(f'tl.set(".es{self.k}",{{x:{x:.1f},y:{y:.1f},scale:{s:.4f}}},{fr(t + i * 2 * CUADRO):.4f});')

    def sombra_que_crece(self, t0, t1, x, ancho) -> None:
        id, w = self.c.uid("f"), ancho * self.u * 1.5
        self.capa(f'<div class="col-pos" id="{id}" style="left:{self.A / 2 + x * self.u - w / 2:.0f}px;top:{self.piso - w * 0.11:.0f}px;width:{w:.0f}px;height:{w * 0.22:.0f}px">'
                  '<div class="col-mancha"></div></div>', 260, 1.0, t0, t1 + 0.1, pieza="adorno")
        f = Fig(self, id, True, 1, 1)
        self.figs.append(f)
        f.p.update(scaleX=0.1, scaleY=0.1)
        f.a(t0, t1 - t0, "power2.in", scaleX=1, scaleY=1)

    def grunido(self, t0, t1, quien: Fig, i) -> None:
        """El globo con lo que se gritan, junto a la cara de `quien`."""
        self.suena(t0, "murmullo", 0.24)
        self.estallidos.append(lambda: self._grita(t0, t1, quien, i))

    def _grita(self, t0, t1, quien: Fig, i) -> None:
        """Pegado al cuadro, como la palabra del golpe. Dura lo que su plano, y sin quien grita a la vista no hay globo."""
        cortes = [t0, *(q["t"] for q in self.tomas if t0 < q["t"] < t1), t1]
        a, b = max(zip(cortes, cortes[1:]), key=lambda x: x[1] - x[0])
        dx, dy = quien.donde(a + 0.2)
        px_, py = (quien.sitio[k] + d for k, d in ((0, dx), (1, dy)))
        cx, cy, s = self._en_pantalla(px_ + quien.w * (0.5 if not quien.objeto else 0.3 if quien.mira < 0 else 0.7), py + quien.h * 0.3, a + 0.2)
        if b - a < 0.3 or not 0 < cx < self.A or not 0 < cy < self.H:
            return
        p, px = self.d.arte.p, round(self.u * 0.42 * K)
        lado = 1 if cx < self.A / 2 else -1
        art = lambda voltea: self.d.arte.dibujo(("grunido", px, i % 4, voltea), lambda: _grunido(px, p["claro"], p["oscuro"], p["tinta"]["acento"], i, voltea))
        w, h = art(True)["w"], art(True)["h"]
        gx, gy, escala = self._sitio_libre(a, b, (cx + lado * w * 0.5, cy - quien.h * s * 0.14 - h / 2), w, h)
        voltea = gx > cx  # el rabo del globo, hacia quien grita
        w, h, id = w * escala, h * escala, self.c.uid("f")
        self.capa(f'<div class="col-pos col-globo" id="{id}" style="left:{gx - w / 2:.1f}px;top:{gy - h / 2:.1f}px;width:{w:.1f}px;height:{h:.1f}px">{self.imagen(art(voltea))}</div>', 690, None, a, b)
        f = Fig(self, id, True, 1, 1)
        self.figs.append(f)
        f.p.update(scaleX=0.2, scaleY=0.2)
        f.a(a, 0.14, "back.out(2.2)", scaleX=1, scaleY=1, rotation=-4 if voltea else 4)

    def flecha(self, t0, t1, x, y, abajo=True) -> None:
        px, c = round(self.u * 0.15 * K), self.d.arte.p["tinta"]["acento"]
        art = self.d.arte.dibujo(("flecha", px, c), lambda: _flecha(px, c))
        f = self._pon({**art, "aire": 0}, x, y, 55, t0, t1, 1, True, True)
        f.p.update(scaleY=0.1)
        f.a(t0, 0.18, "power2.out", scaleY=1)

    def cifra(self, texto, t0, tg, x, y) -> None:
        """Una cifra en tarjetas que caen juntas, con su palabra: a medias se leería mal."""
        fuente = aspecto.LETRAS[self.d.a["letra"]]["titulo"]
        p = self.d.arte.p
        libre = self.A * (0.74 if self.v else 0.42)
        ancho = min(self.u * 0.30, libre / max(1, len(texto)))
        alto = ancho * 1.42
        izq = self.A / 2 + x * self.u - ancho * len(texto) / 2
        izq = min(max(izq, self.A * 0.09), self.A * (0.85 if self.v else 0.95) - ancho * len(texto))
        html, tam = "", ancho * 0.98
        for i, d in enumerate(texto):
            id, chico = self.c.uid("f"), d in ".,$% "
            t = tg - 0.2 + 0.03 * i
            html += (f'<div class="col-pos" id="{id}" style="left:{izq + i * ancho:.0f}px;top:{self.piso - y * self.u - alto / 2:.0f}px;width:{ancho * 0.95:.0f}px;height:{alto:.0f}px">'
                     f'<div class="col-ficha" style="transform:rotate({(-3, 2, -1, 3)[i % 4]}deg);background:{p["claro"] if (i + self.k) % 2 or chico else p["tinta"]["acento"]};'
                     f'color:{p["oscuro"] if (i + self.k) % 2 or chico else p["claro"]};font-size:{tam:.0f}px"{caja(ancho * 0.9, tam, aspecto.FUENTES[fuente][1])}>{esc(d)}</div></div>')
            f = Fig(self, id, True, 1, 1)
            self.figs.append(f)
            f.p.update(y=-self.H, rotation=30)
            f.a(max(self.t0, t), 0.2, "power2.in", y=0, rotation=0)
            f.a(max(self.t0, t) + 0.2, 0.25, "elastic.out(1,.4)", rotation=0.01)
            f.a(max(self.t0, t) + 0.5, 0.12, "power2.out", scaleX=1.07, scaleY=1.07)
            f.a(max(self.t0, t) + 0.62, 0.2, "power2.inOut", scaleX=1, scaleY=1)
        self.suena(tg, "golpe", 0.4)
        self.capa(html, 480, 1.0, pieza="texto")

    def sello(self, texto, t, x, y) -> None:
        """La mano baja con el sello, golpea y deja la palabra en tinta."""
        fuente = aspecto.LETRAS[self.d.a["letra"]]["titulo"]
        texto = texto.upper()
        ancho = self.A * (0.80 if self.v else 0.46)
        tam = min(self.u * 0.34, ancho * 0.88 / max(0.1, _mide_texto(fuente, 1, texto)))
        cx, cy = self.A / 2 + x * self.u, self.piso - y * self.u
        id = self.c.uid("f")
        self.capa(f'<div class="col-pos col-sello-sitio" id="{id}" style="left:{cx - ancho / 2:.0f}px;top:{cy - tam * 0.8:.0f}px;width:{ancho:.0f}px;height:{tam * 1.6:.0f}px">'
                  f'<div class="col-sello" style="font-size:{tam:.0f}px"{caja(ancho * 0.88, tam, aspecto.FUENTES[fuente][1])}>{esc(texto)}</div></div>', 470, 1.0, t + 0.06, pieza="texto")
        f = Fig(self, id, True, 1, 1)
        self.figs.append(f)
        f.p["rotation"] = -9
        f.a(t + 0.07, 0.1, "power2.out", rotation=-9.01)
        art = self.d.arte.cosa("palma", self.u * 1.35)
        m = self._pon(art, x + 0.05, y - 0.62, 180, t - 0.4, t + 0.75, 1, False, True, vivo=False)
        m.p.update(x=self.A * 0.45, y=self.H * 0.7, rotation=26)
        m.a(t - 0.36, 0.2, "power2.out", x=self.A * 0.05, y=-self.H * 0.08, rotation=8)
        m.a(t - 0.1, 0.1, "power3.in", x=0, y=0, rotation=0)
        m.a(t + 0.2, 0.4, "power2.in", x=self.A * 0.5, y=self.H * 0.75, rotation=22)
        self.suena(t, "sello", 0.65)

    def corre_fondo(self) -> None:
        self.corre = True

    def suena(self, t, nombre, g) -> None:
        if self.t0 - 0.1 <= t < self.t1:
            self.d.cues.append((max(0.0, t), nombre, g))

    # ---- la cámara
    def plano(self, t, zoom, foco, hasta=None, min_antes=0.5) -> None:
        """Un plano desde `t`: `foco` en personas (desde el centro, desde el suelo) y su zoom, que se acerca hasta `hasta`."""
        t = max(self.t0, fr(t))
        if self.planos and (t - self.planos[-1]["t"] < min_antes or t > self.t1 - 0.45):
            return
        hasta = hasta or zoom * 1.05
        if self.v:
            # Los pies no caen detrás de los subtítulos: el piso queda por encima de ellos, o el plano ya corta por la cintura.
            suelo = 780 + foco[1] * zoom * self.u
            if 1330 < suelo < 1640:
                hasta, zoom = hasta / zoom * min(zoom, 1.45), min(zoom, 1.45)
                foco = (foco[0], 540 / (zoom * self.u))
        self.planos.append({"t": t, "z": zoom, "hasta": hasta, "foco": foco})

    def _encuadre(self, foco, z) -> tuple[float, float]:
        yt = 780 if self.v else 470
        cx, cy = foco[0] * self.u, self.piso - foco[1] * self.u - self.H / 2 - (yt - self.H / 2) / z
        k = min(1.0, max(0.0, (z - 1) / 0.28))
        s = 1 + (z - 1) * 0.85
        topex = (lugares.AIRE * self.A * 0.9 + (1 - 1 / s) * self.A / 2) / 0.9
        topey = (self.H * lugares.AIRE * 0.55 + (1 - 1 / s) * self.H / 2) / 0.95
        return max(-topex, min(topex, cx)) * k, max(-topey, min(topey, cy)) * k

    def _corrida(self, p: dict, z: float, hondo: float) -> tuple[float, float, float]:
        """Lo que la cámara corre y agranda una capa a su `hondo`, con el zoom `z` del plano `p`."""
        # Lo de delante crece y se corre menos de lo que le toca: si no, un plano cerrado sería una taza enorme.
        g, sube = (0.5, 0.45) if hondo > 1.2 else (hondo if hondo > 0.3 else hondo * 0.9, hondo)
        cx, cy = self._encuadre(p["foco"], z)
        s = 1 + (z - 1) * g
        return -cx * min(hondo, 0.55 if hondo > 1.2 else hondo) * s, -cy * sube * s, s

    def _planos(self) -> None:
        # Nada se queda quieto más de 3,4 s: un plano largo se parte en dos tamaños.
        ps = sorted(self.planos, key=lambda p: p["t"]) or [{"t": self.t0, "z": 1.0, "hasta": 1.06, "foco": (0, 0.5)}]
        ps[0]["t"] = self.t0
        k = 0
        while k < len(ps):
            fin = ps[k + 1]["t"] if k + 1 < len(ps) else self.t1
            if fin - ps[k]["t"] > 3.4:
                p = ps[k]
                z = p["z"] * 1.36 if p["z"] < 1.5 else max(1.0, p["z"] * 0.66)
                ps.insert(k + 1, {"t": fr(p["t"] + (fin - p["t"]) * 0.52), "z": z, "hasta": z * 1.05, "foco": p["foco"]})
            k += 1
        self.tomas = ps

    def _camara(self) -> None:
        ps = self.tomas
        for id, hondo in self.capas:
            for i, p in enumerate(ps):
                fin = ps[i + 1]["t"] if i + 1 < len(ps) else self.sale
                de, a = (list(self._corrida(p, z, hondo)) for z in (p["z"], p["hasta"]))
                if self.corre and (id, hondo) in self.fondos:
                    total = self.sale - self.t0
                    for par, t in ((de, p["t"]), (a, fin)):
                        par[0] += (0.5 - (t - self.t0) / total) * self.A * 0.34 * min(hondo, 0.85)
                self.c.at(f'tl.fromTo("#{id}",{{x:{de[0]:.2f},y:{de[1]:.2f},scale:{de[2]:.4f}}},{{x:{a[0]:.2f},y:{a[1]:.2f},scale:{a[2]:.4f},duration:{max(CUADRO, fin - p["t"]):.4f},'
                          f'ease:"none",immediateRender:false}},{p["t"]:.4f});')
        self.cortes = [p["t"] for p in ps]

    # ---- el lugar
    def lugar(self) -> None:
        d, nombre = self.d, self.e["lugar"]
        if nombre not in d.sitios:
            d.sitios[nombre] = (len(d.sitios), None)
        n, hecho = d.sitios[nombre]
        p, semilla = d.arte.p, 100 + n * 57
        if hecho is None:
            hojas, piezas = lugares.capas_de(nombre, n, d.formato, p, semilla)
            hecho = ([{**h, "src": d.arte.hoja((nombre, n, d.formato, i, d.a["papel"]), h["hace"])} for i, h in enumerate(hojas)], piezas)
            d.sitios[nombre] = (n, hecho)
        hojas, piezas = hecho
        for i, h in enumerate(hojas):
            sombra = ' col-hoja-sombra' if h.get("sombra") else ""
            cam = self.capa(f'<img class="col-hoja{sombra}" src="{h["src"]}" style="left:{h["x"]}px;top:{h["y"]}px;width:{h["w"]}px;height:{h["h"]}px">',
                            {"suelo": 200, "orilla": 498}.get(h["nombre"], (0, 20, 30, 40)[min(i, 3)]), h["hondo"])
            self.fondos.append((cam, h["hondo"]))
        for q in piezas:
            # El mueble que estorba a lo que pasa se queda fuera de su escena.
            if q["objeto"] in (self.e.get("que"), de_quien(d.datos, self.e.get("a", "")), de_quien(d.datos, self.e.get("quien", ""))):
                continue
            art = d.arte.cosa(q["objeto"], q["alto"] * self.u, False)
            x, y = self.A / 2 + q["x"] * self.u - art["w"] / 2, self.piso - q["y"] * self.u - art["h"] + art["aire"]
            z = 210 if q["hondo"] > 0.5 else 100
            if q["objeto"] == "nube" and q["hondo"] > 0.5:
                z = 150
            cam = self.capa(f'<div class="col-pos" style="left:{x:.1f}px;top:{y:.1f}px;width:{art["w"]:.1f}px;height:{art["h"]:.1f}px">{self.imagen(art)}</div>', z, q["hondo"])
            self.fondos.append((cam, q["hondo"]))
        self._delante()

    def _delante(self) -> None:
        """Lo que asoma delante de la cámara. Cambia con el sitio, salta con el golpe y a veces se le sube el bicho de la historia."""
        d, e = self.d, self.e
        actuan = {de_quien(d.datos, e.get(q, "")) for q in ("quien", "a", "que")}
        if d.frente[0] != e["lugar"] or actuan & set(d.frente[1]):
            d.frente = (e["lugar"], delante_de(e["lugar"], d.vistas, actuan))
        figs = []
        for n, lado in zip(d.frente[1], (-1, 1)):
            q = lugares.sitio_delante(n, lado, d.formato)
            art = d.arte.cosa(n, q["alto"] * self.u, lado > 0 and n in ("mazo", "lupa", "taza"))
            f = self._pon(art, q["x"], q["y"], 200, None, None, 1, False, True, hondo=q["hondo"], vivo=False)
            figs.append((f, q))
        d.tras_golpe = figs
        bicho = next((b for b in reversed(d.bichos) if b not in actuan), None)
        if bicho and self.t1 - self.g > 0.8 and self.k - d.subido > 2:
            d.subido = self.k
            f, q = figs[1]
            alto = 0.17 if self.v else 0.21
            b = self._pon(d.arte.cosa(bicho, alto * self.u, True), q["x"] + (0.08 if self.v else 0.04), q["y"] + q["alto"] * 0.93, 201, self.g, None, -1, False, True, hondo=q["hondo"])
            b.p.update(x=self.u * 0.5, y=-self.u * 0.5, rotation=20)
            b.a(self.g + 0.1, 0.34, "power2.out", x=0, y=0, rotation=0)
            b.a(self.g + 0.44, 0.07, "power2.out", scaleY=0.8)
            b.a(self.g + 0.51, 0.2, "back.out(3)", scaleY=1)
            f.rebota(self.g + 0.44)
            self.suena(self.g + 0.42, "golpecito", 0.2)
        d.bichos += [b for b in sorted(actuan) if b in BICHOS]

    # ---- los letreros
    def letrero(self, texto, t, sitio=None) -> None:
        """Una palabra grande en su papel: `tira`, `cinta` o `cartel`, según el papel del video."""
        d, p = self.d, self.d.arte.p
        forma, fondo, _ = p["letrero"]
        fuente = aspecto.LETRAS[d.a["letra"]]["titulo"]
        texto = texto.upper()
        ancho = self.A * (0.80 if self.v else 0.56)
        tope = 100 if self.v else 104
        grande = self.e.get("portada")  # el título de la portada: enorme, en las líneas que hagan falta
        if grande:
            ancho, tope = (690, 190) if self.v else (820, 230)
        mejor = None
        for n in (1, 2, 3) if grande else (1, 2) if self.v else (1,):
            ls = _parte(texto, n)
            tam = min(tope, ancho / max(_mide_texto(fuente, 1, x) for x in ls))
            if mejor is None or tam > mejor[0] * (1.1 if grande else 1.25):
                mejor = (tam, ls)
        tam, ls = mejor
        w = max(_mide_texto(fuente, tam, x) for x in ls) + tam * (1.0 if forma != "cinta" else 0.7)
        h = tam * (1.08 * len(ls) + 0.52)
        W, HH = round(w * K), round(h * K)

        def hace():
            if forma == "tira":
                return papel.rasgar(papel.hoja(W, HH, fondo, "fibra", 7), arriba=15, abajo=15, izq=12, der=12, semilla=round(W) % 97)
            if forma == "cinta":
                a = papel.hoja(W, HH, fondo, "fibra", 7)
                y = np.arange(HH, dtype=np.float32)[:, None, None]
                a = np.clip(a * (1.10 - 0.22 * y / HH), 0, 255)
                a[:max(2, round(3 * K))] = np.clip(a[:max(2, round(3 * K))] * 1.18, 0, 255)
                im = Image.fromarray(np.dstack([a, np.full((HH, W), 255.0)]).astype(np.uint8), "RGBA")
                m = Image.new("L", (W, HH), 0)
                ImageDraw.Draw(m).rounded_rectangle((0, 0, W - 1, HH - 1), round(9 * K), fill=255)
                im.putalpha(m)
                return im
            lienzo = Image.new("RGBA", (W, HH), (0, 0, 0, 0))
            m = round(6 * K)
            r = random.Random(W)
            pol = [(m + r.uniform(-m, m), m + r.uniform(-m, m)), (W - m + r.uniform(-m, m), m + r.uniform(-m, m)), (W - m + r.uniform(-m, m), HH - m + r.uniform(-m, m)), (m + r.uniform(-m, m), HH - m + r.uniform(-m, m))]
            corte = Image.new("L", (W, HH), 0)
            ImageDraw.Draw(corte).polygon(pol, fill=255)
            lienzo.paste(Image.fromarray(papel.hoja(W, HH, fondo, "fibra", 9).astype(np.uint8)), (0, 0), corte)
            return lienzo
        art = d.arte.dibujo(("letrero", forma, fondo, W, HH), hace)
        cx = self.A * (0.47 if self.v else 0.5)
        top = 228 if self.v else 66
        if grande:  # dentro de lo que enseña la cuadrícula del perfil
            cx, top = (490, 300) if self.v else (520, self.H * 0.46 - h / 2)
        self.escrito.append((cx - w / 2, top, cx + w / 2, top + h))
        id = self.c.uid("f")
        giro = (-2.2, 1.6, -1.2)[self.k % 3] if forma != "cinta" else (-1.4, 1.0)[self.k % 2]
        cinta = d.arte.hoja(("cinta", p["cinta"]), lambda: papel.cinta(round(130 * K), round(42 * K), p["cinta"], 5))
        pegada = "" if forma == "cinta" else (f'<img class="col-cinta" src="{cinta}" style="left:-34px;top:-16px;transform:rotate(-38deg)"><img class="col-cinta" src="{cinta}" style="right:-34px;top:-14px;transform:rotate(36deg)">')
        self.capa(f'<div class="col-pos" id="{id}" style="left:{cx - w / 2:.1f}px;top:{top}px;width:{w:.1f}px;height:{h:.1f}px">{self.imagen(art)}'
                  f'<div class="col-letrero" style="font-size:{tam:.1f}px"{caja(w - tam * 0.6, tam, aspecto.FUENTES[fuente][1], len(ls))}>{"<br>".join(esc(x) for x in ls)}</div>{pegada}</div>',
                  800, None, t, pieza="texto")
        f = Fig(self, id, True, 1, 1)
        self.figs.append(f)
        f.p.update(scaleX=1.5, scaleY=1.5, rotation=giro - 9, y=-40)
        f.a(t, 0.16, "power3.in", scaleX=1, scaleY=1, rotation=giro, y=0)
        f.a(t + 0.17, 0.1, "power2.out", rotation=giro + 1.2)
        f.a(t + 0.28, 0.14, "power2.out", rotation=giro)
        self.suena(t + 0.12, "cinta" if forma != "cinta" else "tic", 0.30)

    def cerrar(self) -> None:
        for hace in self.pendientes:
            hace()
        self._planos()
        for hace in self.estallidos:
            hace()
        for f in self.figs:
            if f.inicio or any(f.p[k] != v for k, v in (("x", 0), ("y", 0), ("rotation", 0), ("scaleX", 1), ("scaleY", 1))):
                ini = {k: f.inicio.get(k, f.p[k]) for k in f.p}
                self.c.at(f'tl.set("#{f.id}",{{{",".join(f"{k}:{v:.2f}" for k, v in ini.items())}}},0);')
        self._camara()


class Director:
    def __init__(self, c: Comp, arte: Arte, datos: dict, formato: str, palabras: list, fotos: dict, proporcion):
        self.c, self.arte, self.datos, self.formato, self.a = c, arte, datos, formato, datos["aspecto"]
        self.idioma = datos.get("idioma", "es")
        self.palabras, self.fotos, self.proporcion = palabras, fotos, proporcion
        self.cues: list[tuple[float, str, float]] = []
        self.eases: dict[tuple[str, int], str] = {}
        self.sitios: dict = {}
        self.golpes = -1
        self.frente: tuple[str, list[str]] = ("", [])  # el sitio y lo que asoma delante en él
        self.vistas: dict[str, int] = {}
        self.bichos: list[str] = []
        self.subido = -9
        self.tras_golpe: list = []

    def a_pasos(self, ease: str, n: int) -> str:
        clave = (ease, n)
        if clave not in self.eases:
            self.eases[clave] = f"paso{len(self.eases)}"
            self.c.pre.append(f'gsap.registerEase("{self.eases[clave]}",(function(){{var f=gsap.parseEase("{ease}");return function(t){{return t>=1?1:f(Math.floor(t*{n}+1e-4)/{n})}}}})());')
        return self.eases[clave]

    def palabras_en(self, t0, t1) -> list:
        return [(max(t0, i), min(t1, f), w) for i, f, w in self.palabras if f > t0 and i < t1]

    def archivo_de_pose(self, quien: str, pose: str) -> Path:
        """El recorte de una pose. Del usuario, si puso los suyos: si le falta esa, la que más se le parece."""
        if quien == "mio":
            for p in (pose, *PARECIDAS.get(pose, ()), "parado"):
                if p in self.arte.suyas:
                    return self.arte.suyas[p]
            return next(iter(self.arte.suyas.values()))
        return ASSETS / "personas" / quien / f"{pose}.webp"

    # ---- cómo se pasa de una escena a la otra
    def pasar(self, o: Toma, como: str, rotulo: str) -> None:
        c, t, k, A, H, v = self.c, o.t0, o.k, o.A, o.H, o.v
        n = DURA_PASO[como]
        p = self.arte.p
        if como == "sube":
            # El siguiente peldaño baja desde arriba y empuja al de antes: la cámara sube.
            e = "power3.inOut"
            c.at(f'tl.fromTo(".tr{k}",{{y:{-H}}},{{y:0,duration:{n},ease:"{e}",immediateRender:true}},{t:.4f});')
            c.at(f'tl.fromTo(".tr{k - 1}",{{y:0}},{{y:{H},duration:{n},ease:"{e}",immediateRender:false}},{t:.4f});')
            color = p["tinta"]["acento"]
            src = self.arte.hoja(("peldano", A, color), lambda: papel.rasgar(papel.hoja(A + 80, 150, color, "fibra", 61), arriba=24, abajo=24, semilla=62))
            c.clip(t, t + n, f'<div class="col-tr tr{k}"><img class="col-hoja" src="{src}" style="left:-40px;top:{H - 70}px;width:{A + 80}px;height:150px"></div>', o.z + 700, cls="col-layer", pieza="adorno", style="inset:0")
            self.cues += [(t, "soplo", 0.34), (t + n * 0.75, "golpecito", 0.3)]
        elif como == "rasga":
            # Dos hojas cierran el cuadro como un telón, chocan y se abren sobre lo que sigue.
            medio = t + n * 0.42
            ids = []
            for s, color in ((-1, p["tinta"]["acento"]), (1, p["oscuro"])):
                W = round(A * 0.62)
                src = self.arte.hoja(("telon", W, H, color, s), lambda s=s, color=color, W=W: papel.rasgar(papel.hoja(W, H + 80, color, "fibra", 63 + s), izq=0 if s < 0 else 60, der=60 if s < 0 else 0, semilla=64 + s))
                id = c.uid("f")
                ids.append((id, s))
                x = 0 if s < 0 else A - W
                c.clip(t - n * 0.42, t + n, f'<div class="col-pos" id="{id}" style="left:{x}px;top:-40px;width:{W}px;height:{H + 80}px"><img class="col-hoja col-hoja-sombra" src="{src}" style="inset:0;width:100%;height:100%"></div>',
                       60000 + (s > 0), cls="col-layer", pieza="adorno", style="inset:0")
                fuera = s * W * 1.15
                c.at(f'tl.fromTo("#{id}",{{x:{fuera:.0f}}},{{x:0,duration:{n * 0.40:.4f},ease:"power3.in",immediateRender:true}},{t - n * 0.42:.4f});')
                c.at(f'tl.fromTo("#{id}",{{x:0}},{{x:{fuera:.0f},duration:{n * 0.45:.4f},ease:"power3.in",immediateRender:false}},{medio + 0.04:.4f});')
            if rotulo:
                fuente = aspecto.LETRAS[self.a["letra"]]["titulo"]
                tam = min(230 if v else 200, A * 0.72 / _mide_texto(fuente, 1, rotulo))
                id = c.uid("f")
                c.clip(t - 0.06, medio + 0.12, f'<div class="col-asalto" id="{id}" style="font-size:{tam:.0f}px"{caja(A * 0.74, tam, aspecto.FUENTES[fuente][1])}>{esc(rotulo)}</div>', 60010, cls="col-layer", pieza="texto", style="inset:0")
                c.at(f'tl.fromTo("#{id}",{{scale:1.7,rotation:-7}},{{scale:1,rotation:-3,duration:.12,ease:"power3.in"}},{t - 0.06:.4f});')
            self.cues += [(t - n * 0.42, "soplo", 0.3), (t - 0.02, "golpe", 0.5), (medio + 0.04, "rasga", 0.4)]
        elif como == "archivo":
            # Una mano pone sobre la mesa la foto de lo que sigue, y la cámara entra en ella.
            s0, giro = (0.46, -7) if v else (0.5, -6)
            marco = c.uid("f")
            borde = 46
            c.clip(t, t + n, f'<div class="col-tr tr{k}" style="overflow:visible"><div class="col-marco" id="{marco}" style="inset:{-borde}px"></div></div>', o.z - 5, cls="col-layer", pieza="adorno", style="inset:0")
            c.at(f'tl.fromTo(".tr{k}",{{scale:{s0 * 1.5},rotation:{giro - 16},x:{A * 0.9:.0f},y:{H * 0.42:.0f}}},{{scale:{s0},rotation:{giro},x:0,y:{-H * 0.03:.0f},duration:.2,ease:"power3.out",immediateRender:true}},{t:.4f});')
            c.at(f'tl.fromTo(".tr{k}",{{scale:{s0},rotation:{giro},x:0,y:{-H * 0.03:.0f}}},{{scale:1,rotation:0,x:0,y:0,duration:{n - 0.3:.4f},ease:"power3.inOut",immediateRender:false}},{t + 0.3:.4f});')
            art = self.arte.cosa("palma", o.u * 1.25)
            id = c.uid("f")
            c.clip(t, t + n * 0.8, f'<div class="col-pos" id="{id}" style="left:{A * 0.56:.0f}px;top:{H * 0.50:.0f}px;width:{art["w"]:.0f}px;height:{art["h"]:.0f}px">{o.imagen(art, alza=2)}</div>', 60020, cls="col-layer", pieza="adorno", style="inset:0")
            c.at(f'tl.fromTo("#{id}",{{x:{A * 0.9:.0f},y:{H * 0.42:.0f},rotation:-20}},{{x:0,y:0,rotation:-14,duration:.2,ease:"power3.out",immediateRender:true}},{t:.4f});')
            c.at(f'tl.fromTo("#{id}",{{x:0,y:0,rotation:-14}},{{x:{A * 0.6:.0f},y:{H * 0.7:.0f},rotation:10,duration:.2,ease:"power2.in",immediateRender:false}},{t + 0.27:.4f});')
            self.cues += [(t, "papel", 0.4), (t + 0.18, "golpecito", 0.5), (t + 0.34, "soplo", 0.22)]
        elif como == "pagina":
            # La mano se lleva la hoja de antes y debajo ya está la siguiente.
            c.at(f'tl.fromTo(".tr{k - 1}",{{x:0,y:0,rotation:0}},{{x:{-A * 1.25:.0f},y:{H * 0.05:.0f},rotation:-15,duration:{n},ease:"power2.in",immediateRender:false}},{t:.4f});')
            canto = c.uid("f")
            c.clip(t, t + n, f'<div class="col-tr tr{k - 1}" style="overflow:visible"><div class="col-marco" id="{canto}" style="inset:-6px"></div></div>', o.z_antes - 5, cls="col-layer", pieza="adorno", style="inset:0")
            art = self.arte.cosa("mano", o.u * 1.2)
            id = c.uid("f")
            c.clip(t - 0.3, t + n, f'<div class="col-pos" id="{id}" style="left:{A * 0.80:.0f}px;top:{H * 0.50:.0f}px;width:{art["w"]:.0f}px;height:{art["h"]:.0f}px">{o.imagen(art, alza=2)}</div>', 60020, cls="col-layer", pieza="adorno", style="inset:0")
            c.at(f'tl.fromTo("#{id}",{{x:{A * 0.5:.0f},y:{H * 0.3:.0f}}},{{x:0,y:0,duration:.26,ease:"power2.out",immediateRender:true}},{t - 0.3:.4f});')
            c.at(f'tl.fromTo("#{id}",{{x:0,y:0,rotation:0}},{{x:{-A * 1.35:.0f},y:{H * 0.22:.0f},rotation:-15,duration:{n},ease:"power2.in",immediateRender:false}},{t:.4f});')
            self.cues += [(t, "papel", 0.45), (t + 0.12, "soplo", 0.26)]

    # ---- el marcador de la estructura
    def marcador(self, o: Toma, est: str, van: dict) -> None:
        """Lo que la estructura lleva contado: los intentos gastados, los puntos, la prueba que toca o el paso."""
        c, p, A, v = self.c, self.arte.p, o.A, o.v
        w = PALABRAS[self.idioma]
        fuente = aspecto.LETRAS[self.a["letra"]]["titulo"]
        # Solo donde se tacha uno nuevo y sin un letrero que diga ya lo mismo.
        if est == "escalada" and van["usadas"] and van["estrena"] and not o.e.get("letrero"):
            # Lo que ya no sirvió, tachado con cinta: la fila crece.
            lado = 150 if v else 116
            usadas = van["usadas"][-5:]
            fuera = max(o.t0 + 1.25, min([o.t0 + 1.45] + [q["t"] - 0.3 for q in o.planos if q["t"] > o.t0 + 0.5 and q["z"] > 1.2]))
            for i, q in enumerate(usadas):
                art = self.arte.cosa(q, lado * 0.9)
                esc_ = min(1.0, lado * 0.92 / art["w"])
                id = c.uid("f")
                x = (86 if v else 70) + i * (lado + 14)
                y = 228 if v else 60
                nueva = i == len(usadas) - 1 and van["estrena"]
                o.capa(f'<div class="col-pos" id="{id}" style="left:{x}px;top:{y}px;width:{lado}px;height:{lado}px"><div class="col-gastada" style="transform:rotate({(-4, 3, -2, 5, -3)[i % 5]}deg)">'
                       f'<img src="{art["src"]}" style="width:{art["w"] * esc_:.0f}px"></div><i class="col-tacha"></i><i class="col-tacha col-tacha-b"></i></div>', 790 + i, None, pieza="adorno")
                f = Fig(o, id, True, 1, 1)
                o.figs.append(f)
                if nueva:
                    f.p.update(scaleX=2.2, scaleY=2.2, rotation=-30, y=60)
                    f.a(o.t0 + 0.5, 0.2, "power3.in", scaleX=1, scaleY=1, rotation=0, y=0)
                    o.suena(o.t0 + 0.68, "cinta", 0.26)
                f.a(fuera + 0.03 * i, 0.24, "power2.in", rotation=-20, y=-440)  # se va antes de que un plano cerrado le tape la cara a alguien
        elif est == "duelo":
            for s, quien in ((-1, "yo"), (1, "rival")):
                n = van["puntos"][quien]
                gana = van["gana"] == quien
                q = de_quien(self.datos, quien)
                lado = 150 if v else 140
                x = (90 if v else 70) if s < 0 else A - (170 if v else 70) - lado
                y = 238 if v else 56
                o.escrito.append((x, y, x + lado, y + lado * 1.62))
                art = (self.arte.pieza(self.archivo_de_pose(q, "busto-cerrada"), lado * 1.25, s > 0, recorta=False) if not o.es_cosa(quien) else self.arte.cosa(q, lado * 0.62, s > 0))
                k = min(1.0, lado * 0.95 / art["w"])
                id = c.uid("f")
                color = p["tinta"]["acento"] if s < 0 else p["oscuro"]
                antes, despues = c.uid("i"), c.uid("i")
                num = lambda i, x_, oculto: f'<b id="{i}"{" style=visibility:hidden" if oculto else ""}>{x_}</b>'
                o.capa(f'<div class="col-pos col-tanto" id="{id}" style="left:{x}px;top:{y}px;width:{lado}px;height:{lado * 1.62:.0f}px;--c:{color};font-size:{lado * 0.60:.0f}px;transform:rotate({s * 2}deg)">'
                       f'<div class="col-tanto-cara" style="height:{lado * 0.86:.0f}px"><img src="{art["src"]}" style="width:{art["w"] * k:.0f}px"></div>{num(antes, n - (1 if gana else 0), False)}{num(despues, n, True) if gana else ""}</div>', 795, None, pieza="tarjeta")
                if gana:
                    c.at(f'tl.set("#{antes}",{{visibility:"hidden",position:"absolute"}},{o.g + 0.3:.4f});')
                    c.at(f'tl.set("#{despues}",{{visibility:"visible"}},{o.g + 0.3:.4f});')
                    f = Fig(o, id, True, 1, 1)
                    o.figs.append(f)
                    f.p["rotation"] = s * 2
                    f.a(o.g + 0.3, 0.08, "power2.out", scaleX=1.25, scaleY=1.25)
                    f.a(o.g + 0.38, 0.4, "elastic.out(1,.4)", scaleX=1, scaleY=1)
                    o.suena(o.g + 0.3, "campana", 0.3)
        elif est in ("juicio", "instructivo", "escalada") and van["n"] and van["estrena"]:
            texto = {"juicio": f'{w["prueba"]} {chr(64 + van["n"])}', "instructivo": f'{w["paso"]} {van["n"]} {w["de"]} {van["total"]}', "escalada": f'{w["intento"]} {van["n"]}'}[est]
            tam = 62 if v else 56
            ancho = _mide_texto(fuente, tam, texto) + tam * 1.9
            id = c.uid("f")
            x, y = (84 if v else 74), (250 if v else 62)
            if o.e.get("letrero") and v:
                y = 480
            if o.g < o.t0 + 1.9:  # después ya se fue
                o.escrito.append((x, y, x + ancho, y + tam * 1.62))
            o.capa(f'<div class="col-pos col-etiqueta" id="{id}" style="left:{x}px;top:{y}px;width:{ancho:.0f}px;height:{tam * 1.62:.0f}px;font-size:{tam}px"><u></u>'
                   f'<span{caja(ancho - tam * 1.5, tam, aspecto.FUENTES[fuente][1])}>{esc(texto)}</span></div>', 795, None, o.t0 + (0.45 if est != "instructivo" else 0.1), pieza="texto")
            f = Fig(o, id, True, 1, 1)
            o.figs.append(f)
            f.p.update(rotation=-60, y=-60)
            f.a(o.t0 + 0.46, 0.24, "back.out(1.6)", rotation=3, y=0)
            f.a(o.t0 + 0.72, 0.4, "elastic.out(1,.4)", rotation=-2)
            # Ya se leyó: se va antes de que el plano se acerque y tape a nadie.
            f.a(o.t0 + 1.7, 0.26, "power2.in", rotation=-24, y=-420 if v else -240)


# Con los recortes del usuario: si le falta una pose, las que más se le parecen, en orden. Al final van los nombres que tenían
# las bibliotecas de antes (`explicando`, `sorprendido`…), que siguen valiendo.
PARECIDAS = {
    "corre": ("camina", "correr", "empuja", "lanza"), "corre2": ("corre", "correr", "camina", "empuja"), "senala": ("explica", "explicando", "sostiene", "heroe"),
    "explica": ("explicando", "senala", "brazos"), "brazos": ("heroe", "explica", "explicando"), "sorpresa": ("sorprendido", "enojado", "explica"),
    "patea": ("patada", "lanza", "empuja"), "empuja": ("lanza", "aventar", "senala"), "carga": ("cargar", "sostiene", "victoria"), "lanza": ("aventar", "empuja", "senala"),
    "sostiene": ("senala", "explica", "explicando"), "agachado": ("sostiene",), "vuela": ("sorpresa", "sorprendido", "victoria"), "victoria": ("heroe", "explica", "carga"),
    "busto-cerrada": ("busto", "hablando", "cara"), "busto-media": ("busto-abierta", "busto", "hablando", "cara"), "busto-abierta": ("busto-media", "busto", "hablando", "cara"),
    "busto-parpado": ("busto-cerrada", "busto", "hablando", "cara"),
}


def estilo_de_subtitulos(a: dict) -> dict:
    """La letra de los subtítulos, como la pide `grupos_de_lineas` de subtitulos.py."""
    return {"archivo": aspecto.FUENTES[aspecto.LETRAS[a["letra"]]["texto"]][0], "tam_v": 0.056, "tam_h": 0.0315, "lados": 90, "palabras": 4}


def subtitulos(d: Director, lineas: list, ancho: int) -> None:
    """Cada línea en su tira de papel, bajo los pies: la palabra que se dice, en el acento."""
    c, p, v = d.c, d.arte.p, d.formato == "vertical"
    e = estilo_de_subtitulos(d.a)
    tam = round(ancho * e["tam_v" if v else "tam_h"])
    fuente = aspecto.LETRAS[d.a["letra"]]["texto"]
    fondo = p["sub"][0]
    tiras = [d.arte.dibujo(("tira", n, fondo), lambda n=n: papel.rasgar(papel.hoja(1100, 150, fondo, "fibra", 80 + n), arriba=12, abajo=12, izq=14, der=14, semilla=81 + n * 7)) for n in range(3)]
    for n, g in enumerate(lineas):
        ps = palabras_vistas(g)
        if ps[-1][1] - ps[0][0] < CUADRO:
            continue
        fin = ps[-1][1]
        if n + 1 < len(lineas) and lineas[n + 1]:  # la tira no parpadea entre una línea y otra
            sigue = lineas[n + 1][0][0]
            fin = sigue if sigue - fin < 0.35 else fin
        partes = []
        for ini, acaba, t in ps:
            w = c.uid("w")
            partes.append(f'<span class="w" id="{w}">{esc(t)}</span>')
            c.at(f'tl.set("#{w}",{{className:"w on"}},{fr(ini):.4f});')
            c.at(f'tl.set("#{w}",{{className:"w"}},{fr(acaba):.4f});')
        largo = _mide_texto(fuente, tam, " ".join(t for *_, t in ps)) + tam * 1.1
        art = tiras[n % 3]
        abajo = 1920 - 1452 if v else 44
        c.clip(ps[0][0], fin, f'<div class="col-sub" style="bottom:{abajo}px;width:{largo:.0f}px;height:{tam * 1.72:.0f}px;font-size:{tam}px;margin-left:{-largo / 2 - (24 if v else 0):.0f}px;transform:rotate({(-0.8, 0.6, -0.3)[n % 3]}deg)">'
               f'<img class="col-sombra" src="{art["sombra"]}"><img src="{art["src"]}"><p{caja(ancho - 2 * e["lados"], tam, aspecto.FUENTES[fuente][1])}>{" ".join(partes)}</p></div>', 90000, pieza="subtitulo", style="inset:0", cls="col-layer")


def _pasos(escenas: list[dict], est: str) -> list[str]:
    """Cómo entra cada escena: con la de la estructura en cada `marca`, y con el telón en cada `situacion`."""
    return ["corte" if k == 0 else "rasga" if e.get("situacion") else ESTRUCTURAS[est]["pasa"] if e.get("marca") else "corte" for k, e in enumerate(escenas)]


def fotos_de(e: dict) -> list[dict]:
    return [{"foto": e["foto"]}] if e.get("foto") else []


def armar(escenas_t: list[dict], proyecto: Path, formato: str, datos: dict, total: float, subs: list, palabras: list, archivos: list[list] | None = None,
          sonido: dict | None = None, escribe: bool = True) -> dict:
    """La edición entera, en `src/edicion.json`. Devuelve los efectos (`cues`) y los cortes de plano."""
    proyecto = Path(proyecto).resolve()
    f = FORMATOS[formato]
    est = datos["estructura"]
    c = Comp(max([e["t1"] for e in escenas_t] + [total]), f["ancho"], f["alto"], cid="col", editables=True)
    c.css.append(aspecto.css(datos["aspecto"]))
    arte = Arte(proyecto, datos)
    con, c.huecos = con_huecos(proyecto, [{**e, "material": fotos_de(e)} for e in escenas_t], lambda e: e.get("palabra") or e.get("t0") or 0, lambda ref: True, archivos or [])
    fotos = {}
    for k, e in enumerate(escenas_t):
        for item, archivo in zip(con[k], (archivos or [])[k] if k < len(archivos or []) else []):
            fotos[item["foto"]] = (Path(archivo).resolve().relative_to((proyecto / "public").resolve()).as_posix(), item.get("hueco"))

    def proporcion(src):
        with Image.open(proyecto / "public" / src) as im:
            return im.width / im.height
    d = Director(c, arte, datos, formato, palabras, fotos, proporcion)
    pasos = _pasos(escenas_t, est)
    bases = [40000]
    for como in pasos[1:]:
        bases.append(bases[-1] + (-1000 if como == "pagina" else 1000))
    piso = min(bases)
    bases = [1000 + (b - piso) for b in bases]
    van = {"n": 0, "total": sum(1 for e in escenas_t if e.get("marca")), "usadas": [], "puntos": {"yo": 0, "rival": 0}, "gana": None, "estrena": False}
    cortes, previa = [], None
    for k, e in enumerate(escenas_t):
        sigue = DURA_PASO[pasos[k + 1]] if k + 1 < len(escenas_t) else 0
        if k + 1 < len(escenas_t) and pasos[k + 1] == "rasga":
            sigue = 0.02
        o = Toma(d, k, e, e["t1"] + sigue if k + 1 < len(escenas_t) else c.dur, bases[k])
        o.z_antes = bases[k - 1] if k else 0
        c.escena(f"{k + 1} · {e['accion']}", o.t0, o.t1)
        if e.get("situacion"):
            van.update(n=0, usadas=[], puntos={"yo": 0, "rival": 0})
        van["estrena"] = bool(e.get("marca"))
        if e.get("marca"):
            van["n"] += 1
            if est == "escalada" and previa and not e.get("situacion"):
                van["usadas"] = [*van["usadas"], previa]
            previa = e.get("que")
        van["gana"] = e.get("punto")
        if van["gana"]:
            van["puntos"][van["gana"]] += 1
        o.lugar()
        (actos.portada if e.get("portada") else actos.HACE[e["accion"]])(o)
        w = PALABRAS[d.idioma][ESTRUCTURAS[est]["cuenta"]]
        d.pasar(o, pasos[k], f"{w} {van['n']}" if est == "duelo" and e.get("marca") else "")
        if est != "duelo" or k or e.get("marca"):
            d.marcador(o, est, van)
        if e.get("letrero") and e["accion"] != "sella":
            o.letrero(e["letrero"], o.t0 + 0.05 if k == 0 else max(o.t0 + DURA_PASO[pasos[k]], o.g - 0.12))
        o.cerrar()
        cortes += o.cortes
    subtitulos(d, subs, f["ancho"])
    cues = sorted({(round(t, 3), n, round(g, 3)) for t, n, g in d.cues if 0 <= t < total})
    if escribe:
        arte.limpiar()
        antes = Path.cwd()
        os.chdir(proyecto)
        try:
            c.write("src/edicion.json", tokens="public/assets/collage/tokens.css", audio="sonido.wav", title=datos.get("titulo") or "Collage", sonido=sonido)
        finally:
            os.chdir(antes)
    return {"cues": cues, "cortes": sorted(cortes), "capas": c.els}


__all__ = ["armar", "de_quien", "estilo_de_subtitulos", "fotos_de", "poses_del_usuario"]
