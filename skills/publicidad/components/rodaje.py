"""rodaje.py — lo que comparten todos los planos de un anuncio: sus capas, dónde va cada cosa en cada formato, la cámara, los
textos y sus entradas, el producto con su sombra y su luz, y el paso de un plano al siguiente.

Un plano (`planos.py`) pide lo que necesita y no sabe de cuadros ni de cortes. Los tiempos van en segundos del video.
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los demás
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import aspecto  # noqa: E402
import decorados  # noqa: E402
from comp import Comp, esc, fr  # noqa: E402
from declaracion import marca_de  # noqa: E402
from letra import Letra  # noqa: E402

# Dónde va cada cosa. `titulo`: x, y, ancho y alto del hueco de los textos. `pisa`: el píxel donde el producto toca su base, y
# lo más que mide. `lado`: dónde queda el producto si a su lado va una lista. `subs`: la línea de los subtítulos.
SITIOS = {
    "vertical": {"titulo": (90, 150, 900, 340), "pisa": (540, 1385), "mide": (800, 880), "subs": (540, 1430), "cta": 1205,
                 "lado": (280, 1385), "lista": (520, 560, 480, 800), "macro": (540, 1080)},
    "horizontal": {"titulo": (120, 150, 860, 560), "pisa": (1420, 915), "mide": (820, 760), "subs": (120, 915), "cta": 800,
                   "lado": (1420, 915), "lista": (120, 380, 820, 520), "macro": (1430, 540)},
}
# Los titulares de cada dirección: cuánto miden en vertical y en horizontal, y si van centrados en vertical.
TITULAR = {"premium": (136, 144, True), "tienda": (138, 140, True), "app": (104, 124, False), "testimonio": (112, 124, False), "lanzamiento": (210, 210, True)}
# Los subtítulos: letra en vertical y en horizontal, nunca menos de 56 para que se lean en un teléfono. Y lo más ancho que va su placa:
# en vertical deja libre la columna de botones de la red.
SUBS = {"premium": (56, 56), "tienda": (60, 58), "app": (56, 56), "testimonio": (56, 56), "lanzamiento": (62, 60)}
ANCHO_DE_SUBS = {"vertical": 860, "horizontal": 910}
# Lo que aún no se dice, o ya se dijo, va un poco más apagado que la palabra que suena: poco, que se lea la línea entera.
SUBS_TENUE = 0.8


class Rodaje:
    def __init__(self, proyecto: Path, formato: str, direccion: str, marca: dict, producto: dict, total: float, uid=None):
        self.proyecto, self.formato, self.nombre, self.marca, self.producto = Path(proyecto), formato, direccion, marca, producto
        self.d, self.t = aspecto.DIRECCIONES[direccion], aspecto.tonos(direccion, marca)
        self.W, self.H = (1080, 1920) if formato == "vertical" else (1920, 1080)
        self.V, self.s = formato == "vertical", SITIOS[formato]
        if self.V and direccion == "app":  # los subtítulos van arriba: el producto tiene todo el suelo
            self.s = {**self.s, "pisa": (540, 1490), "mide": (900, 960)}
        if self.V and direccion == "lanzamiento":  # el titular va más grande: el producto le deja sitio
            self.s = {**self.s, "mide": (780, 800)}
        self.c = Comp(total, self.W, self.H, editables=True, cid="pub")
        propia = str(self.proyecto / marca["letra"]) if marca.get("letra") else None
        f = lambda n: aspecto.FUENTES[n][1:]
        self.titulo = Letra(f(self.d["titulo"]), self.d["junta"], self.d["alto"], self.d["mayus"], propia)
        self.texto = Letra(f(self.d["texto"]), 0.0, 1.22)
        self.cues: list[tuple[float, str, float]] = []
        self.tapados: list[tuple[float, float]] = []  # tramos sin subtítulos: lo que se dice ya está escrito en grande
        self.plano = -1
        self.de_lado = 0  # cuántos planos van con el producto a un lado
        self.capas: list[str] = []
        self.tramos: dict[str, tuple[float, float]] = {}
        self.letreros: set[str] = set()  # lo que se lee: se va antes de que entre el siguiente
        self.cls = f"pub-layer an-es-{direccion}"
        self.lengua, self.pulso = "es", fr

    # ---------- Las capas ----------

    def empieza(self, k: int, t0: float, t1: float) -> None:
        """El plano `k`: sus capas van de `t0` a `t1`, y por encima de las del anterior."""
        self.plano, self.t0, self.t1, self.capas = k, t0, t1, []

    def capa(self, html: str, z: int, pieza: str, hueco: str | None = None, t0: float | None = None, t1: float | None = None) -> str:
        a, b = self.t0 if t0 is None else t0, self.t1 if t1 is None else t1
        cid = self.c.clip(a, b, html, self.plano * 40 + z, cls=self.cls, pieza=pieza, hueco=hueco)
        self.capas.append(cid)
        self.tramos[cid] = (a, b)
        if z >= 15:
            self.letreros.add(cid)
        return cid

    def clip(self, src: str, item: dict, z: int, hueco: str | None = None) -> str:
        cid = self.c.video(self.t0, self.t1, src, float(item.get("desde") or 0), self.plano * 40 + z, velocidad=float(item.get("velocidad") or 1),
                           style="filter:var(--an-revelado)", pieza="material", hueco=hueco)
        self.capas.append(cid)
        self.tramos[cid] = (self.t0, self.t1)
        return cid

    def uid(self, p: str = "a") -> str:
        return self.c.uid(p)

    def va(self, ids, de: dict | None, a: dict, t: float, dura: float, curva: str = "power2.out", espera: bool = False, **mas) -> None:
        """Una animación. Sin `de`, parte de donde esté. `espera`: hasta entonces se queda como en `de`."""
        sel = ",".join(f"#{i}" for i in ([ids] if isinstance(ids, str) else ids))
        pon = lambda d: ",".join(f'{chr(34) + k + chr(34) if "-" in k else k}:{v if isinstance(v, (int, float)) else chr(34) + str(v) + chr(34)}' for k, v in d.items())
        fin = pon({**a, "duration": round(max(0.001, dura), 4), "ease": curva, **mas})
        t = max(0.0, t)
        if espera and t > 0:
            self.c.at(f'tl.set("{sel}",{{{pon(de)}}},0);')
        self.c.at(f'tl.fromTo("{sel}",{{{pon(de)}}},{{{fin},immediateRender:false}},{t:.4f});' if de is not None else f'tl.to("{sel}",{{{fin}}},{t:.4f});')

    def suena(self, t: float, cual: str, volumen: float) -> None:
        self.cues.append((max(0.0, t), cual, volumen))

    # ---------- El plató ----------

    def plato(self, sitio: int, pisa: tuple[float, float] | None = None, escala: float | None = None, pie: bool = False) -> str:
        """La imagen del plató con su base en `pisa`, para un producto de `escala` píxeles de alto. `pie`: se apoya en ella."""
        return decorados.decorado(self.proyecto, self.nombre, sitio, self.t, self.W, self.H, pisa or self.s["pisa"], escala or self.s["mide"][1], pie)

    def fondo(self, src: str, z: int = 1, borroso: int = 0, t0=None, t1=None, crece: float = 1.0) -> str:
        """El plató a todo cuadro. Devuelve el id de lo que mueve la cámara."""
        cam = self.uid("cam")
        filtro = f";filter:blur({borroso}px)" if borroso else ""
        self.capa(f'<div class="an-cam" id="{cam}"><img src="{esc(src)}" style="transform:scale({crece}){filtro}"></div>', z, "fondo", t0=t0, t1=t1)
        return cam

    def camara(self, ids: list[str], eje: tuple[float, float], de: tuple, a: tuple, t: float, dura: float, curva: str = "none") -> None:
        """La cámara: de una pose (escala, x, y) a otra, alrededor de `eje` (en píxeles)."""
        for i in ids:
            self.c.css.append(f"#{i}{{transform-origin:{eje[0]:.0f}px {eje[1]:.0f}px}}")
        pose = lambda p: {"scale": p[0], "x": p[1], "y": p[2]}
        self.va(ids, pose(de), pose(a), t, dura, curva)

    # ---------- El producto ----------

    def _hueco_de(self, foto: dict) -> tuple[str, str | None]:
        return esc(foto["src"]), foto.get("hueco")

    def producto_en(self, foto: dict, pisa: tuple[float, float], mide: tuple[float, float], z: int = 6, t0=None, t1=None, luz: float | None = None,
                    silueta: float | None = None, giro: float = 0.0) -> tuple[str, tuple[float, float, float, float]]:
        """
        El producto de pie en `pisa`, con su sombra, su reflejo y la luz que lo recorre desde el segundo `luz`. Una foto con su
        propio fondo va como una lámina con cuerpo. `silueta`: el segundo en que se enciende; antes solo se ve su contorno.
        Devuelve el id de su cámara y la caja donde quedó (x, y, ancho, alto).
        """
        src, hueco = self._hueco_de(foto)
        cam, m = self.uid("cam"), marca_de(hueco)
        x0, y0, x1, y1 = foto["cuerpo"] if foto["recortada"] else (0, 0, 1, 1)
        razon = foto["razon"] * (x1 - x0) / (y1 - y0)  # el ancho por el alto de lo que se ve
        if not foto["recortada"]:
            razon = min(max(razon, 0.62), 1.5)
        alto = min(mide[1], mide[0] / razon)
        ancho = alto * razon
        caja = (pisa[0] - ancho / 2, pisa[1] - alto, ancho, alto)
        if foto["recortada"]:
            W, H = ancho / (x1 - x0), alto / (y1 - y0)
            en = f"left:{caja[0] - x0 * W:.1f}px;top:{caja[1] - y0 * H:.1f}px;width:{W:.1f}px;height:{H:.1f}px"
            brillo = self.uid("luz")
            oscura = self.nombre in ("premium", "lanzamiento")
            pie = f"{(y1) * 100:.2f}%"
            mancha, sube = min(ancho * .26, 80), foto.get("sube", 0) * alto
            partes = [f'<div class="an-pisa" style="left:{pisa[0] - ancho * .62:.0f}px;top:{pisa[1] - mancha * .575 - sube * 1.15:.0f}px;width:{ancho * 1.24:.0f}px;height:{mancha + sube * 1.5:.0f}px"></div>']
            if self.nombre != "app":
                partes.append(f'<img class="an-sombra"{m} src="{src}" style="{en};transform-origin:50% {pie}">')
            if self.nombre == "premium":
                partes.append(f'<img class="an-reflejo"{m} src="{src}" style="{en};transform-origin:50% {pie}">')
            cuerpo = self.uid("pro")
            partes.append(f'<img id="{cuerpo}"{m} class="an-pro" src="{src}" style="{en}">')
            partes.append(f'<img class="an-luz{" an-de-noche" if oscura else ""}" id="{brillo}"{m} src="{src}" style="{en}">')
            if silueta is not None:
                self.va(cuerpo, {"filter": "brightness(0.03) contrast(1.0)"}, {"filter": "brightness(1.0) contrast(1.0)"}, silueta, 0.28, "power3.in")
                self.c.css.append(f"#{cuerpo}{{filter:brightness(0.03)}}")
        else:
            brillo = self.uid("luz")
            partes = [f'<div class="an-pisa" style="left:{pisa[0] - ancho * .56:.0f}px;top:{pisa[1] - 26:.0f}px;width:{ancho * 1.12:.0f}px;height:60px"></div>',
                      f'<div class="an-lamina" style="left:{caja[0]:.0f}px;top:{caja[1]:.0f}px;width:{ancho:.0f}px;height:{alto:.0f}px;transform:perspective(2200px) rotateY({-9 + giro}deg)">'
                      f'<img{m} src="{src}" style="object-position:{foto["foco"][0] * 100:.0f}% {foto["foco"][1] * 100:.0f}%"><i id="{brillo}" class="an-barrido"></i></div>']
        self.capa(f'<div class="an-cam" id="{cam}">{"".join(partes)}</div>', z, "material", hueco, t0, t1)
        if luz is not None:
            dura = 1.5 if self.nombre in ("premium", "testimonio") else 0.75
            self.va(brillo, {"--an-l": -30}, {"--an-l": 130}, luz, dura, "sine.inOut")
        return cam, caja

    def aire(self, como: str, caja: tuple[float, float, float, float], t0: float, t1: float) -> None:
        """Aire `frio` que cae por el producto y corre por su base, o `vapor` que sale de arriba: dos nubes que no van juntas."""
        src, (x, y, w, h) = decorados.vaho(self.proyecto), caja
        ancho = max(w * 2.6, h * .95)
        if como == "vapor":
            nubes = [(4, w * 1.5, h * .62, y - h * .52, -90, .50, 26), (8, w * 1.9, h * .74, y - h * .56, -130, .38, -34)]
        else:
            nubes = [(4, ancho * 1.25, h * .44, y + h * .70, 14, .85, 90), (8, ancho, h * .30, y + h * .86, 10, .9, -120)]
        for k, (z, an, al, arriba, sube, cuanto, corre) in enumerate(nubes):
            i = self.uid("aire")
            gira = "transform:scaleX(-1);" if k else ""
            self.capa(f'<div class="an-aire" id="{i}" style="left:{x + w / 2 - an / 2:.0f}px;top:{arriba:.0f}px;width:{an:.0f}px;height:{al:.0f}px"><img src="{src}" style="{gira}"></div>', z, "adorno", t0=t0, t1=t1)
            self.va(i, {"x": -corre / 2, "y": 0, "opacity": cuanto}, {"x": corre / 2, "y": sube, "opacity": cuanto * .8}, t0, t1 - t0 + .6, "none")

    def caen(self, foto: dict, caja: tuple[float, float, float, float], t0: float, t1: float, ya: bool = False) -> list[str]:
        """Lo que cae dentro del producto (hielo, granos, pétalos): cada pieza pasa por detrás de su borde y ahí se queda."""
        x, y, w, h = caja
        src, hueco = self._hueco_de(foto)
        lado = w * .24
        cams = []
        for k in range(4):
            en = t0 + (-.24 if ya else .15) + k * .40
            if en + .5 > t1 - .3:
                break
            cam, i = self.uid("cam"), self.uid("cae")
            px = x + w / 2 + (-.16, .13, -.05, .17)[k] * w - lado / 2
            self.capa(f'<div class="an-cam" id="{cam}"><img{marca_de(hueco)} class="an-cae1" id="{i}" src="{src}" style="left:{px:.0f}px;top:{y + h * .05:.0f}px;width:{lado:.0f}px;height:{lado / foto["razon"]:.0f}px"></div>', 5, "material", hueco, max(t0, en), t1)
            cams.append(cam)
            gira = (-150, 120, -90, 170)[k]
            de = {"y": -(y + h * .05 + lado), "rotation": gira}
            if en < t0:  # ya venía cayendo: el primer cuadro lo pilla en el aire
                de = {"y": de["y"] * .55, "rotation": gira * .6}
            self.va(i, de, {"y": 0, "rotation": 0}, max(t0, en), en + .46 - max(t0, en), "power1.in")
            self.va(i, {"y": 0}, {"y": -h * .022}, en + .46, .12, "power2.out")
            self.va(i, {"y": -h * .022}, {"y": 0}, en + .58, .14, "power2.in")
            self.suena(en + .44, "hielo", .34)
        return cams

    def macro(self, foto: dict, foco: tuple[float, float], abarca: float, z: int = 5, t0=None, t1=None, luz: float | None = None, en=None) -> str:
        """Un detalle a todo cuadro: `foco` (de 0 a 1 en la foto) cae en su sitio y el ancho del cuadro abarca `abarca` anchos del producto."""
        src, hueco = self._hueco_de(foto)
        cam, m, brillo = self.uid("cam"), marca_de(hueco), self.uid("luz")
        x0, y0, x1, y1 = foto["cuerpo"] if foto["recortada"] else (0, 0, 1, 1)
        hacia = en or self.s["macro"]
        if foto["recortada"]:
            de_lado = foco[0] if abarca < .8 else .5 + (foco[0] - .5) * .3  # visto casi entero, va al centro
            fx, fy = x0 + (x1 - x0) * de_lado, y0 + (y1 - y0) * foco[1]
            ancho_v = (self.W if self.V else self.W * 0.52) / abarca
            W = ancho_v / (x1 - x0)
        else:
            fx, fy = foco
            W = max(self.W, self.H * foto["razon"]) / max(0.3, min(1.0, abarca))
        H = W / foto["razon"]
        x, y = hacia[0] - fx * W, hacia[1] - fy * H
        if foto["recortada"] and not self.V and foto["razon"] > 1:  # algo ancho no se mete bajo la columna del texto
            x = max(x, 700 - x0 * W)
        if not foto["recortada"]:  # llena el cuadro: sin bordes a la vista, con aire para la cámara
            x, y = min(-40, max(self.W + 40 - W, x)), min(-40, max(self.H + 40 - H, y))
        en_px = f"left:{x:.0f}px;top:{y:.0f}px;width:{W:.0f}px;height:{H:.0f}px"
        clase = "an-pro" if foto["recortada"] else "an-pro an-llena"
        self.capa(f'<div class="an-cam" id="{cam}"><img{m} class="{clase}" src="{src}" style="{en_px}">'
                  f'<img class="an-luz{" an-de-noche" if self.nombre in ("premium", "lanzamiento") else ""}" id="{brillo}"{m} src="{src}" style="{en_px}"></div>', z, "material", hueco, t0, t1)
        if luz is not None:
            self.va(brillo, {"--an-l": -30}, {"--an-l": 130}, luz, 1.7 if self.nombre == "premium" else 0.9, "sine.inOut")
        return cam

    def velo(self, hacia: str = "arriba", fuerza: float = 0.86, z: int = 14, t0=None, t1=None) -> None:
        """Lo que deja leer un texto sobre una imagen: el color del fondo, que se deshace antes de llegar al centro."""
        f = self.t["fondo"]
        tono = lambda a: f"{f}{round(a * 255):02x}"
        giro, hasta = ("to bottom", 40) if self.V else ("to right", 66)
        capas = [f"linear-gradient({giro},{tono(fuerza)} 0%,{tono(fuerza * .82)} {hasta * .55:.0f}%,{tono(0)} {hasta}%)"]
        if hacia == "ambos" and self.V:
            capas.append(f"linear-gradient(to top,{tono(fuerza * .9)} 0%,{tono(fuerza * .5)} 22%,{tono(0)} 40%)")
        self.capa(f'<div class="an-todo" style="background:{",".join(capas)}"></div>', z, "velo", t0=t0, t1=t1)

    # ---------- Los textos ----------

    def escribe(self, texto: str, hueco: tuple[float, float, float, float], tam: float, t: float, *, renglones: int = 3, centro: bool | None = None, letra: Letra | None = None,
                color: str = "letra", resalta: str = "", entra: str | None = None, z: int = 20, pieza: str = "titular", abajo: bool = False, medio: bool = False,
                ya: bool = False, dichas: list[float] | None = None, clase: str = "", t1: float | None = None) -> tuple[float, float, float, float]:
        """
        Un texto en su hueco (x, y, ancho, alto), partido con sentido y a la letra más grande que entra. `ya`: está puesto desde
        el primer cuadro. `dichas`: en qué segundo entra cada palabra. Devuelve la caja que ocupa de verdad.
        """
        L = letra or self.titulo
        centro = (self.V and TITULAR[self.nombre][2]) if centro is None else centro
        x, y, ancho, alto = hueco
        px, filas = L.entra(texto, ancho, tam, renglones, alto)
        ocupa = len(filas) * px * L.alto
        if abajo:
            y += alto - ocupa
        elif medio:
            y += (alto - ocupa) / 2
        fuertes = {_llano(w) for w in resalta.split()}
        ids, html = [], []
        for f in filas:
            ps = []
            for w in f.split():
                i = self.uid("w")
                ids.append(i)
                ps.append(f'<span class="an-w{" an-fuerte" if _llano(w) in fuertes else ""}" id="{i}">{esc(w.upper() if L.mayus else w)}</span>')
            html.append(" ".join(ps))
        fam = "var(--an-titulo)" if L is self.titulo else "var(--an-texto)"
        ancha = max(L.ancho(f, px) for f in filas)
        self.capa(f'<div class="an-letra {clase}" style="left:{x:.0f}px;top:{y:.0f}px;width:{ancho:.0f}px;font-family:{fam};font-size:{px}px;line-height:{L.alto};'
                  f'letter-spacing:{L.junta}em;text-align:{"center" if centro else "left"};color:var(--an-{color})" '
                  f'data-caja="{ancho:.0f} {px} {L.em:g} {len(filas)}">{"<br>".join(html)}</div>', z, pieza, t1=t1)
        if not ya:
            self._entra(ids, entra or self.d["entra"], t, dichas)
        return (x + (ancho - ancha) / 2 if centro else x, y, ancha, ocupa)

    def _entra(self, ids: list[str], como: str, t: float, dichas: list[float] | None) -> None:
        n = max(1, len(ids))
        for k, i in enumerate(ids):
            if dichas and self.plano == 0 and k < len(dichas) and dichas[k] < .8:
                continue  # lo primero que se dice ya está encendido en el primer cuadro
            en = dichas[k] if dichas and k < len(dichas) else t + k * min({"revela": .075, "salta": .05, "sube": .04, "dice": .07, "golpea": .055}[como], .7 / n)
            if como == "revela":
                self.va(i, {"opacity": 0, "y": "0.3em", "filter": "blur(12px)"}, {"opacity": 1, "y": "0em", "filter": "blur(0px)"}, en, .85, "power3.out", True)
            elif como == "salta":
                self.va(i, {"opacity": 0, "scale": .5, "y": "0.4em"}, {"opacity": 1, "scale": 1, "y": "0em"}, en, .36, "back.out(2.1)", True)
            elif como == "sube":
                self.va(i, {"opacity": 0, "y": "0.7em"}, {"opacity": 1, "y": "0em"}, en, .5, "power3.out", True)
            elif como == "dice":
                self.va(i, {"opacity": aspecto.tenue(self.t["letra"], self.t["fondo"]) if dichas else 0, "y": "0em" if dichas else "0.12em"}, {"opacity": 1, "y": "0em"}, en, .34, "power2.out", True)
            else:
                self.va(i, {"opacity": 0, "scaleY": 0, "y": "0.5em"}, {"opacity": 1, "scaleY": 1, "y": "0em"}, en, .24, "power4.out", True)

    def en_placa(self, texto: str, y: float, tam: int, t: float, pieza: str = "texto", centro: bool | None = None, renglones: int = 1) -> float:
        """Un texto chico sobre su placa, para que se lea en cualquier fondo. Devuelve dónde termina."""
        centro = self.V if centro is None else centro
        ancho = self.s["titulo"][2] - 40
        px, filas = self.texto.entra(texto, ancho, tam, renglones)
        donde = f"left:0;width:{self.W}px;text-align:center" if centro else f"left:{self.s['titulo'][0]}px"
        cid = self.capa(f'<div class="an-sub an-chico" style="{donde};top:{y:.0f}px;font-size:{px}px"><span data-caja="{ancho} {px} {self.texto.em:g} {renglones}">{"<br>".join(map(esc, filas))}</span></div>', 27, pieza, t0=t)
        self.aparece(cid, t, "quieta", .4)
        return y + len(filas) * px * 1.2 + 20

    def aparece(self, cid, t: float, desde: str = "abajo", dura: float = .5, curva: str | None = None) -> None:
        """Una pieza entera (una tarjeta, un sello, el logo) que llega a su sitio."""
        de = {"abajo": {"opacity": 0, "y": 60}, "izquierda": {"opacity": 0, "x": -80}, "derecha": {"opacity": 0, "x": 80}, "chica": {"opacity": 0, "scale": .6},
              "grande": {"opacity": 0, "scale": 1.5}, "quieta": {"opacity": 0}}[desde]
        a = {k: {"opacity": 1, "scale": 1}.get(k, 0) for k in de}
        self.va(f"{cid}>*", de, a, t, dura, curva or ("back.out(1.7)" if self.nombre == "tienda" else "power3.out"), True)

    # ---------- De un plano al siguiente ----------

    def pasa(self, salen: list[str], entran: list[str], t: float, k: int) -> None:
        """El paso al plano `k`: de `t` a `t` + lo que dura el de esta dirección."""
        como, dura = self.d["pasa"]
        se_leen = [i for i in salen if i in self.letreros]
        if como in ("funde", "vuelo") and se_leen:
            self.va(se_leen, {"opacity": 1}, {"opacity": 0}, t - .12, .2, "power1.in")
        if como == "luz":
            self.va(entran, {"--an-m": 0}, {"--an-m": 125}, t, dura, "sine.inOut")
            self.c.css += [f"#{i}{{-webkit-mask-image:var(--an-raya);mask-image:var(--an-raya)}}" for i in entran]
            raya = self.uid("raya")
            self.c.clip(t, t + dura, f'<div id="{raya}" class="an-raya"></div>', self.plano * 40 + 39, cls=self.cls, pieza="flash")
            self.va(raya, {"--an-m": 0}, {"--an-m": 125}, t, dura, "sine.inOut")
            self.suena(t - .05, "aire", .30)
        elif como == "latigo":
            eje, lado = ("x", self.W) if k % 3 else ("y", self.H)
            de = 1 if k % 2 else -1
            self.va(entran, {eje: de * lado}, {eje: 0}, t, dura, "power3.inOut")
            self.va(salen, {eje: 0}, {eje: -de * lado}, t, dura, "power3.inOut")
            for ids in (entran, salen):
                self.va(ids, {"filter": "blur(0px)"}, {"filter": "blur(16px)"}, t, dura / 2, "sine.in")
                self.va(ids, {"filter": "blur(16px)"}, {"filter": "blur(0px)"}, t + dura / 2, dura / 2, "sine.out")
            self.suena(t, "latigo", .42)
        elif como == "vuelo":
            self.va(entran, {"scale": 1.16}, {"scale": 1}, t, dura, "power3.out")
            self.c.css += [f"#{i}{{-webkit-mask-image:var(--an-iris);mask-image:var(--an-iris)}}" for i in entran]
            self.va(entran, {"--an-i": 0}, {"--an-i": 104}, t, dura, "power2.inOut")
            self.va(salen, {"scale": 1}, {"scale": 1.4}, t, dura, "power2.in")
            self.suena(t, "vuelo", .26)
        elif como == "funde":
            self.va(entran, {"opacity": 0, "filter": "blur(8px)"}, {"opacity": 1, "filter": "blur(0px)"}, t, dura, "sine.inOut")
        else:
            self.c.css += [f"#{i}{{-webkit-mask-image:var(--an-persiana);mask-image:var(--an-persiana)}}" for i in entran]
            self.va(entran, {"--an-p": 0}, {"--an-p": 20.4}, t, dura, "power2.inOut")
            self.suena(t, "golpe_seco", .34)


def _llano(w: str) -> str:
    return "".join(c for c in w.lower() if c.isalnum())


__all__ = ["Rodaje", "TITULAR", "SUBS", "SUBS_TENUE", "ANCHO_DE_SUBS", "esc", "fr", "marca_de"]
