"""planos.py — cada tratamiento de un anuncio: qué se ve, dónde y en qué momento entra cada cosa.

`PLANOS[ve](r, p)` dibuja el plano `p` en el rodaje `r` (`rodaje.py`). `p` trae sus segundos (`t0`, `t1`), sus fotos ya medidas
(`fotos`), y cada parte suya, el segundo en que se nombra (`t`). El producto manda: un texto va a su lado, encima o detrás,
nunca solo sobre un fondo liso.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa anuncio.py
import aparato  # noqa: E402
import fijos  # noqa: E402
from iconos import icono  # noqa: E402
from rodaje import TITULAR, Rodaje, esc, marca_de  # noqa: E402

# Desde qué forma (ancho por alto) un producto es ancho: la lista y el precio van encima y no al lado.
ANCHO = 0.85
# El plató de cada dirección que deja limpio el lado de los textos.
AL_LADO = {"premium": 0, "tienda": 1, "app": 0, "testimonio": 1, "lanzamiento": 0}


def tomas(r: Rodaje, t0: float, t1: float) -> list[tuple[float, float]]:
    """Un plano largo, en tomas de lo que aguanta esta dirección, cortadas en el pulso de la música."""
    aguanta = r.d["plano"]
    n = max(1, math.ceil((t1 - t0) / aguanta - 0.12))
    cortes = [t0, *(r.pulso(t0 + (t1 - t0) * k / n) for k in range(1, n)), t1]
    return [(a, b) for a, b in zip(cortes, cortes[1:]) if b - a > 0.4]


def _razon(f: dict) -> float:
    x0, y0, x1, y1 = f["cuerpo"] if f["recortada"] else (0, 0, 1, 1)
    return f["razon"] * (x1 - x0) / (y1 - y0)


def _titular(r: Rodaje, p: dict, **mas) -> tuple | None:
    """El titular del plano en su sitio y, debajo, su frase de apoyo."""
    if not p.get("titular"):
        return None
    v, h, _ = TITULAR[r.nombre]
    x, y, w, a = r.s["titulo"]
    apoyo = p.get("apoyo")
    if p.get("portada"):  # se lee en una miniatura: más grande y con más aire
        v, h, a, w = v * 1.2, h * 1.3, a + (90 if r.V else 120), w + (0 if r.V else 60)
    if r.nombre == "app" and r.V:
        a = 200  # los subtítulos van justo debajo
    caja = r.escribe(p["titular"], (x, y, w, a - (74 if apoyo else 0)), v if r.V else h, p["t0"] + .12, renglones=4 if p.get("portada") else 3 if not r.V else 2 if r.nombre == "app" else 3,
                     resalta=p.get("resalta", ""), ya=p["n"] == 0, medio=not r.V and not mas.get("arriba"), **{k: w for k, w in mas.items() if k != "arriba"})
    if apoyo:
        r.escribe(apoyo, (x, caja[1] + caja[3] + 16, w, 110), 46 if r.V else 44, p["t0"] + .45, renglones=2, letra=r.texto, entra="sube", pieza="texto", centro=r.V and TITULAR[r.nombre][2],
                  clase="an-apoyo", ya=p["n"] == 0)
    return caja


def _mueve(r: Rodaje, cams: list[str], a: float, b: float, j: int, pisa: tuple, fuerza: float = 1.0) -> None:
    """La cámara de una toma: siempre va a algún lado, y no siempre al mismo."""
    eje = (pisa[0], pisa[1] - 300)
    k = {"premium": .055, "tienda": .06, "app": .04, "testimonio": .045, "lanzamiento": .08}[r.nombre] * fuerza
    de, hasta = [((1.0, 0, 0), (1 + k, 0, 0)), ((1 + k, 14, 0), (1 + k * .4, -14, 0)), ((1 + k * .3, 0, 12), (1 + k * 1.2, 0, -10))][j % 3]
    r.camara(cams, eje, de, hasta, a, b - a + .8, "none" if r.nombre not in ("tienda", "lanzamiento") else "power2.out")


def _en_plato(r: Rodaje, p: dict, a: float, b: float, j: int, pisa=None, mide=None, luz=True, **mas) -> tuple:
    """El producto en su plató durante una toma."""
    f = p["fotos"]["producto"]
    pisa, mide = pisa or r.s["pisa"], mide or r.s["mide"]
    if p.get("portada") and r.V:  # su titular va más grande
        mide = (mide[0], mide[1] * .94)
    alto = min(mide[1], mide[0] / _razon(f))
    escala = max(alto, mide[0] * .62)  # el podio de una cosa ancha es para ella
    fondo = r.fondo(r.plato(p["sitio"] + j, pisa, escala, True), t0=a, t1=b)
    cam, caja = r.producto_en(f, pisa, mide, t0=a, t1=b, luz=a + .35 if luz else None, **mas)
    caen = r.caen(p["fotos"]["cae"], caja, a, b, p["n"] == 0) if "cae" in p["fotos"] and j == 0 else []
    if p.get("aire"):
        r.aire(p["aire"], caja, a, b)
    _mueve(r, [fondo, cam, *caen], a, b, p["n"] + j, pisa)
    return caja


def _macro(r: Rodaje, p: dict, f: dict, foco, abarca: float, a: float, b: float, j: int) -> None:
    fondo = r.fondo(r.plato(p["sitio"] + j), borroso=26, crece=1.5, t0=a, t1=b) if f["recortada"] else None
    cam = r.macro(f, foco, abarca, t0=a, t1=b, luz=a + .2)
    de, hasta = [((1.10, 26, -18), (1.0, -14, 10)), ((1.0, -24, 20), (1.09, 18, -12))][(p["n"] + j) % 2]
    r.camara([cam, *([fondo] if fondo else [])], r.s["macro"], de, hasta, a, b - a + .8, "sine.out" if r.nombre in ("tienda", "lanzamiento") else "none")


# ---------- Los planos ----------

def producto(r: Rodaje, p: dict) -> None:
    ts = tomas(r, p["t0"], p["t1"]) if p.get("enciende") is None else [(p["t0"], p["t1"])]  # lo que se enciende no se corta
    for j, (a, b) in enumerate(ts):
        ini, fin = (None if j == 0 else a), (None if j == len(ts) - 1 else b)
        if j % 2 == 0:
            f = {"silueta": p["enciende"]} if p.get("enciende") is not None and j == 0 else {}
            _en_plato(r, p, ini if ini is not None else p["t0"], fin if fin is not None else p["t1"], j, **f)
            if f:
                r.suena(p["enciende"], "impact_1", .42)
        else:
            f = p["fotos"]["producto"]
            _macro(r, p, f, f["focos"][(j // 2) % len(f["focos"])], .95, a, b, j)
            r.velo(t0=a, t1=b)
        if j and r.nombre in ("tienda", "lanzamiento"):
            r.suena(a, "click_3", .22)
    _titular(r, p)


def detalle(r: Rodaje, p: dict) -> None:
    f = p["fotos"]["detalle"]
    suyo = p.get("foco") or f["focos"][p["n"] % len(f["focos"])]
    focos = suyo if isinstance(suyo[0], (list, tuple)) else [suyo, *f["focos"]]  # varios suyos: uno por toma
    for j, (a, b) in enumerate(tomas(r, p["t0"], p["t1"])):
        _macro(r, p, f, focos[j % len(focos)], float(p.get("abarca") or .9) * (1 if j % 2 == 0 else .7 if r.V or f["razon"] > 1 else .85), a, b, j)
        if p.get("aire"):
            x, y = r.s["macro"]
            r.aire(p["aire"], (x - r.W * .5, y - 500, r.W, 1000) if r.V else (x - 480, y - 420, 960, 840), a, b)
    r.velo()
    if r.nombre in ("premium", "testimonio"):
        r.suena(p["t0"] + .3, "destello", .12)
    _titular(r, p)


def escena(r: Rodaje, p: dict) -> None:
    x = p["fotos"]["escena"]
    if x.get("clip"):
        cid = r.clip(x["src"], p.get("clip_de") or {}, 1, x.get("hueco"))
        r.camara([cid], (r.W / 2, r.H / 2), (1.0, 0, 0), (1.05, 0, 0), p["t0"], p["t1"] - p["t0"] + .8)
    else:
        focos = [p.get("foco") or x["foco"], *x["focos"]]
        for j, (a, b) in enumerate(tomas(r, p["t0"], p["t1"])):
            cam = r.macro(x, focos[j % len(focos)], 1.0 if j % 2 == 0 else .62, t0=a, t1=b, en=(r.W / 2, r.H / 2))
            _mueve(r, [cam], a, b, p["n"] + j, (r.W / 2, r.H / 2 + 300), 1.4)
    r.velo("ambos")
    _titular(r, p)


def letras(r: Rodaje, p: dict) -> None:
    """Una idea en letras enormes, detrás del producto, que apenas las roza: el nombre se lee entero."""
    pisa = (r.W / 2, 1385) if r.V else (r.W / 2, 1000)
    mide = (720, 850 if r.nombre == "lanzamiento" else 900) if r.V else (1000, 600)
    f = p["fotos"]["producto"]
    # En horizontal el aro del plató premium cruzaría las letras.
    fondo = r.fondo(r.plato(AL_LADO["premium"] if r.nombre == "premium" and not r.V else 1 if r.nombre == "premium" else p["sitio"], pisa, mide[1], True))
    hueco = (50, 170, r.W - 100, 800) if r.V else (80, 50, r.W - 160, 370)
    v = {"premium": .72, "app": .8, "testimonio": .74}.get(r.nombre, 1.0)
    cid = r.escribe(p["texto"], hueco, (430 if r.V else 520) * v, p["t0"] + .05, renglones=3 if r.V else 1, centro=True, z=3, ya=p["n"] == 0, clase="an-detras", medio=not r.V)
    cam, _ = r.producto_en(f, pisa, mide, luz=p["t0"] + .4)
    r.camara([fondo], (pisa[0], pisa[1] - 300), (1.0, 0, 0), (1.05, 0, 0), p["t0"], p["t1"] - p["t0"] + .8)
    r.camara([cam], (pisa[0], pisa[1]), (1.0, 0, 0), (1.10, 0, 0), p["t0"], p["t1"] - p["t0"] + .8, "power2.out" if r.nombre == "lanzamiento" else "none")
    return cid


def _al_lado(r: Rodaje, p: dict, papel: str = "producto") -> tuple[tuple, tuple]:
    """El producto a un costado, y el hueco que deja: (x, y, ancho, alto)."""
    ancho = _razon(p["fotos"][papel]) > ANCHO
    if r.V and ancho:
        pisa, mide, hueco = (540, 1385), (900, 460), (110, 500, 860, 420)
        if r.nombre == "app":
            pisa, mide, hueco = (540, 1600), (820, 600), (110, 520, 860, 460)
    elif r.V:
        pisa, mide, hueco = r.s["lado"], (470, 900), (530, 560, 470, 780)
    else:
        pisa, mide, hueco = r.s["lado"], r.s["mide"], (120, 400, 860, 480)
    p["sitio"] = AL_LADO[r.nombre]
    r.de_lado += 1
    if r.de_lado % 2 == 0:  # uno de cada dos, más cerca y cortado por el borde: el mismo encuadre dos veces no se nota como corte
        k, (dx, dy) = (1.15, (0, 130)) if r.V and ancho else (1.16, (-60, 200)) if r.V else (1.32, (170, 170))
        pisa, mide = (pisa[0] + dx, pisa[1] + dy), (mide[0] * k, mide[1] * k)
    _en_plato(r, p, p["t0"], p["t1"], 0, pisa, mide)
    return pisa, hueco


def beneficios(r: Rodaje, p: dict) -> None:
    if "pantalla" in p["fotos"]:
        aparato.quieto(r, p, p["fotos"]["pantalla"])
        hueco = (90, 900, 900, 520) if r.V else (120, 400, 820, 480)
    else:
        _, hueco = _al_lado(r, p)
    _titular(r, p, arriba=True) if r.V else _arriba(r, p)
    x, y, w, h = hueco
    n = len(p["lista"])
    paso = min(h / n, 190 if r.V else 160)
    y += (h - paso * n) / 2 if r.V else 0
    lado = 60 if r.V else 68
    for k, b in enumerate(p["lista"]):
        px, filas = r.texto.entra(b["texto"], w - lado - 74, 52 if r.V else 56, 2)
        cid = r.capa(f'<div class="an-ficha" style="left:{x:.0f}px;top:{y + k * paso:.0f}px;width:{w:.0f}px;min-height:{paso - 22:.0f}px"><b class="an-signo">{icono(b.get("icono"), lado) or icono("hecho", lado)}</b>'
                     f'<span class="an-dice" style="font-size:{px}px" data-caja="{w - lado - 74:.0f} {px} {r.texto.em:g} 2">{"<br>".join(map(esc, filas))}</span></div>', 20 + k, "tarjeta", t0=b["t"])
        r.aparece(cid, b["t"], "derecha" if r.V else "izquierda", .45)
        r.suena(b["t"], "pop", .22)


def _arriba(r: Rodaje, p: dict, sube: int = 0) -> tuple | None:
    """En horizontal, el titular arriba de su columna, con lo suyo debajo. `sube`, si lo suyo es alto."""
    if not p.get("titular"):
        return None
    return r.escribe(p["titular"], (120, 110 - sube, 860, 260), 116 if r.nombre != "lanzamiento" else 140, p["t0"] + .12, renglones=2, resalta=p.get("resalta", ""), centro=False, abajo=True)


def precio(r: Rodaje, p: dict) -> None:
    pisa, hueco = _al_lado(r, p)
    _titular(r, p) if r.V else _arriba(r, p, 50)
    x, y, w, h = hueco
    dice = p["t_precio"]
    t = min(dice, max(p["t0"] + .3, dice - 1.0)) if p.get("antes") else dice  # la etiqueta llega con el precio de antes, un segundo antes que el de ahora: no espera vacía
    w = min(w, 620)
    h = min(h, 440 if r.V else 400)
    y += 60 if r.V and hueco[3] > 700 else 0 if r.V else -50  # en horizontal, los dos suben: sin tocar los subtítulos
    letra = r.titulo
    px = min(letra.entra(p["precio"], w - 90, 230, 1)[0], 230)
    antes = f'<span class="an-antes" data-caja="{w - 90:.0f} 50 {r.texto.em:g} 1">{esc(p["antes"])}<i id="{(raya := r.uid("raya"))}"></i></span>' if p.get("antes") else ""
    cuando = "\n".join(filter(None, [fijos.hasta(p["hasta"], r.lengua) if p.get("hasta") else "", p.get("condiciones", "")]))
    cp, filas = r.texto.entra(cuando, w - 80, 38, 3) if cuando else (0, [])
    cid = r.capa(f'<div class="an-precio" style="left:{x:.0f}px;top:{y:.0f}px;width:{w:.0f}px"><u></u>{antes}'
                 f'<span class="an-cuanto" id="{(ahora := r.uid("ahora"))}" style="font-family:var(--an-titulo);font-size:{px}px" data-caja="{w - 90:.0f} {px} {letra.em:g} 1">{esc(p["precio"])}</span>'
                 + (f'<span class="an-cuando" style="font-size:{cp}px" data-caja="{w - 80:.0f} {cp} {r.texto.em:g} 3">{"<br>".join(map(esc, filas))}</span>' if filas else "") + "</div>", 22, "tarjeta", t0=t)
    if r.nombre == "tienda":
        r.c.css.append(f"#{cid}{{transform-origin:{x + w / 2:.0f}px {y - 40:.0f}px}}")
        r.va(cid, {"rotation": -26, "y": -500, "opacity": 0}, {"rotation": -4, "y": 0, "opacity": 1}, t, .42, "back.out(1.4)")
        r.va(cid, {"rotation": -4}, {"rotation": 2}, t + .5, 1.1, "sine.inOut")
        r.va(cid, {"rotation": 2}, {"rotation": -2}, t + 1.6, 1.5, "sine.inOut")
    else:
        r.aparece(cid, t, "grande" if r.nombre == "lanzamiento" else "abajo", .45)
    r.suena(t, "aire" if p.get("antes") else "sello", .34)
    if antes:
        dice = max(dice, t + .5)
        r.va(raya, {"scaleX": 0}, {"scaleX": 1}, dice - .1, .22, "power2.inOut", True)
        r.va(ahora, {"opacity": 0, "scale": .5}, {"opacity": 1, "scale": 1}, dice, .34, "back.out(1.9)" if r.nombre in ("tienda", "app") else "power3.out", True)
        r.suena(dice, "impact_1" if r.nombre == "lanzamiento" else "pop", .34)
    if p.get("rebaja"):
        a = 210 if r.V else 200
        bx, by = (x + w - a * .56, y + 90) if not r.V else (min(x + w - a * .5, 1010 - a), y - a * (.56 if r.nombre != "app" else .1))
        puntas = " ".join(f"{50 + rr * math.cos(k * math.pi / 14):.1f},{50 + rr * math.sin(k * math.pi / 14):.1f}" for k in range(28) for rr in ((49,) if k % 2 else (42,)))
        bid = r.uid("sello")
        r.capa(f'<div class="an-rebaja" id="{bid}" style="left:{bx:.0f}px;top:{by:.0f}px;width:{a}px;height:{a}px"><svg viewBox="0 0 100 100"><polygon points="{puntas}"/></svg>'
               f'<span style="font-size:{r.texto.entra(p["rebaja"], a * .72, 74, 1)[0]}px" data-caja="{a * .8:.0f} 74 {r.texto.em:g} 1">{esc(p["rebaja"])}</span></div>', 24, "oferta", t0=dice + .45)
        r.va(bid, {"scale": 0, "rotation": -50}, {"scale": 1, "rotation": 10}, dice + .45, .4, "back.out(2)")
        r.suena(dice + .45, "sello", .3)


def cifra(r: Rodaje, p: dict) -> None:
    pisa, hueco = _al_lado(r, p)
    _titular(r, p) if r.V else _arriba(r, p)
    x, y, w, h = hueco
    t = p["t_cifra"]
    ancha = r.V and _razon(p["fotos"]["producto"]) > ANCHO  # va encima del producto: entra en menos alto
    px = r.titulo.entra(p["cifra"], w - 20, 230 if ancha else 330, 1)[0]
    y0 = y + (0 if ancha else 90 if r.V else 0 if p.get("titular") else -190)
    r.escribe(p["cifra"], (x, y0, w, px * 1.1), px, t, renglones=1, centro=False, color="letra" if r.nombre == "lanzamiento" else "acento", entra="golpea" if r.nombre in ("tienda", "lanzamiento") else "revela", t1=None)
    r.suena(t, "impact_1" if r.nombre == "lanzamiento" else "sello", .32)
    y1 = y0 + px * r.titulo.alto + 26
    if p.get("parte"):  # cuánto es de su total: una barra que se llena, con su total a la vista
        bid = r.uid("bar")
        r.capa(f'<div class="an-barra" style="left:{x:.0f}px;top:{y1:.0f}px;width:{w - 20:.0f}px"><i id="{bid}" style="width:{p["parte"] * 100:.1f}%"></i></div>', 19, "progreso")
        r.va(bid, {"scaleX": 0}, {"scaleX": 1}, t + .15, .9, "power3.out", True)
        y1 += 50
    caja = r.escribe(p["que"], (x, y1, w, 220), 54 if r.V else 62, t + .25, renglones=3, letra=r.texto, centro=False, entra="sube", pieza="texto")
    if p.get("fuente"):
        r.escribe(f'{fijos.dice("fuente", r.lengua)}: {p["fuente"]}', (x, caja[1] + caja[3] + 26, w, 120), 38 if r.V else 42, t + .5, renglones=2, letra=r.texto, centro=False, entra="sube", pieza="texto", clase="an-apoyo")


def antes_despues(r: Rodaje, p: dict) -> None:
    a, b = p["fotos"]["antes"], p["fotos"]["despues"]
    t = p["t_despues"]
    foco = p.get("foco") or a["foco"]
    ca = r.macro(a, foco, 1.0, z=2, en=(r.W / 2, r.H / 2))
    cb = r.macro(b, foco, 1.0, z=4, en=(r.W / 2, r.H / 2))
    capa = r.capas[-1]
    r.c.css.append(f"#{capa}{{clip-path:inset(0 0 0 calc(100% - var(--an-c)*1%))}}")
    r.va(capa, {"--an-c": 0}, {"--an-c": 100}, t, .9, "power2.inOut")
    for c in (ca, cb):
        r.camara([c], (r.W / 2, r.H / 2), (1.0, 0, 0), (1.06, 0, 0), p["t0"], p["t1"] - p["t0"] + .8)
    filo = r.uid("filo")
    r.capa(f'<div id="{filo}" class="an-filo"></div>', 6, "adorno", t0=t, t1=t + .95)
    r.va(filo, {"x": r.W}, {"x": -20}, t, .9, "power2.inOut")
    r.suena(t, "aire", .4)
    r.velo()
    _titular(r, p)
    y = r.H - 640 if r.V else r.H - 300
    for cual, ini, fin in (("antes", p["t0"] + .1, t + .45), ("despues", t + .45, None)):
        cid = r.capa(f'<div class="an-rotulo" style="left:{r.s["titulo"][0]}px;top:{y}px" data-caja="600 56 {r.texto.em:g} 1">{esc(p.get(f"rotulo_{cual}") or fijos.dice(cual, r.lengua))}</div>', 20, "texto", t0=ini, t1=fin)
        if ini > 0.2:
            r.aparece(cid, ini, "izquierda", .35)


def testimonio(r: Rodaje, p: dict) -> None:
    f = p["fotos"].get("persona")
    q = p["quien"]
    van = tomas(r, p["t0"], p["t1"])  # una cita larga cambia de encuadre: el texto se queda
    if f and r.V:
        for j, (a, b) in enumerate(van):
            _mueve(r, [r.macro(f, p.get("foco") or f["foco"], (1.0, .72)[j % 2], en=(540, 560), t0=a, t1=b)], a, b, j, (540, 860), 1.3)
        hueco, tam = (100, 1010, 880, 340), 74
        r.capa('<div class="an-papel" style="left:50px;top:940px;width:980px;height:980px"></div>', 16, "adorno")
        quien = (100, 1390)
    elif f:
        for j, (a, b) in enumerate(van):
            _mueve(r, [r.macro(f, p.get("foco") or f["foco"], (1.0, .72)[j % 2], en=(1400, 460), t0=a, t1=b)], a, b, j, (1400, 800), 1.3)
        r.velo(fuerza=.97)
        hueco, tam = (120, 210, 820, 520), 84
        quien = (120, 800)
    else:
        suya = p["fotos"]["producto"]
        for j, (a, b) in enumerate(van):
            if j % 2 and suya["recortada"]:
                _macro(r, p, suya, suya["focos"][j // 2 % len(suya["focos"])], .95, a, b, j)
            else:
                _en_plato(r, p, a, b, 0, *(((690, 1840), (1000, 1160)) if r.V else ((1420, 1230), (900, 1120))))  # cerca: se sale por abajo
        r.velo(fuerza=.94)
        hueco, tam = ((90, 250, 900, 470), 82) if r.V else ((120, 240, 860, 500), 84)
        quien = (90, 1425) if r.V else (120, 800)
    x, y, w, h = hueco
    r.capa(f'<div class="an-comilla" style="left:{x - 6}px;top:{y - (118 if r.V else 126)}px">“</div>', 18, "adorno")
    r.escribe(p["cita"], (x, y, w, h), tam, p["t0"] + .2, renglones=6, centro=False, entra="dice", dichas=p.get("t_dichas"), pieza="texto", ya=p["n"] == 0 and not p.get("t_dichas"))
    r.tapados.append((p["t0"], p["t1"]))
    linea = " · ".join(filter(None, [q.get("que"), fijos.dice("pagado", r.lengua) if p.get("pagado") else ""]))
    cid = r.capa(f'<div class="an-quien" style="left:{quien[0]}px;top:{quien[1]}px"><i></i><span style="font-size:48px" data-caja="820 48 {r.texto.em:g} 1">{esc(q["nombre"])}</span>'
                 f'<small style="font-size:36px" data-caja="820 36 {r.texto.em:g} 1">{esc(linea)}</small></div>', 22, "tarjeta")
    if p["n"]:
        r.aparece(cid, p["t0"] + .3, "izquierda", .5)


def pantalla(r: Rodaje, p: dict) -> None:
    aparato.recorre(r, p)
    _titular(r, p, arriba=True) if r.V else _titular(r, p)


def cierre(r: Rodaje, p: dict) -> None:
    """La firma: la marca, lo que promete y una sola cosa que hacer. El producto sigue ahí."""
    t, m = p["t0"], r.marca
    f = p["fotos"].get("producto") or p["fotos"].get("pantalla")
    otros = p["fotos"].get("otros") or []
    if r.nombre == "lanzamiento" and not r.V:
        p["sitio"] = AL_LADO[r.nombre]
    if "producto" in p["fotos"]:
        # En vertical acaba antes: la llamada y la dirección van debajo, y por encima de los textos de la red.
        pisa = (540, r.s["cta"] - 25) if r.V else (1430, 940)
        mide = (900, 640) if r.V else (760, 760)
        alto = min(mide[1], mide[0] / _razon(f))
        fondo = r.fondo(r.plato(p["sitio"], pisa, max(alto, mide[0] * .62), True))
        cams = [fondo]
        ancho = alto * _razon(f)
        for k, o in enumerate(otros[:2]):
            lado = -1 if k == 0 else 1
            c, _ = r.producto_en(o, (pisa[0] + lado * ancho * 1.02, pisa[1] - alto * .035), (mide[0], alto * .86), z=5)
            cams.append(c)
        c, _ = r.producto_en(f, pisa, (mide[0], alto), luz=t + .8)
        r.camara([*cams, c], (pisa[0], pisa[1] - 200), (1.08, 0, 0), (1.0, 0, 0), t, 2.0, "power3.out")
        r.va([*cams, c], {"scale": 1.0}, {"scale": 1.03}, t + 2.0, max(.5, p["t1"] - t - 2.0), "none")  # la firma respira hasta el final
    elif f:
        p["sitio"] = AL_LADO[r.nombre]
        aparato.quieto(r, p, f)
    else:
        r.fondo(r.plato(p["sitio"]))
    if (r.nombre == "testimonio" and not r.V) or r.nombre == "lanzamiento":
        r.velo(fuerza=.95 if r.nombre == "lanzamiento" else .8)
    x, _, w, _ = r.s["titulo"]
    centro = r.V
    y = 110 if r.V else 130
    # El logo, entero y en su color: sobre una placa solo si en ese fondo no se vería.
    logo = p.get("logo")
    if logo:
        lh = 200 if r.V else 230
        lw = min(620 if r.V else 560, logo["razon"] * lh)
        lh = min(lh, lw / logo["razon"])
        lw = lh * logo["razon"]
        aire = 34 if logo["placa"] else 0
        lx = (r.W - lw) / 2 if centro else x + aire
        cid = r.capa(f'<div class="an-logo{" an-placa" if logo["placa"] else ""}" style="left:{lx - aire:.0f}px;top:{y:.0f}px;padding:{aire}px;'
                     f'{"background:" + logo["placa"] + ";" if logo["placa"] else ""}"><img src="{esc(logo["src"])}" style="width:{lw:.0f}px;height:{lh:.0f}px"></div>', 24, "logo")
        y += lh + 2 * aire + 34
    else:
        cid = r.uid("nada")
        caja = r.escribe(m.get("nombre", ""), (x, y, w, 230), 170, t + .1, renglones=1, centro=centro, pieza="nombre")
        y += caja[3] + 30
    if logo:
        r.aparece(cid, t + .1, "chica" if r.nombre in ("tienda", "lanzamiento") else "quieta", .5)
    r.suena(t + .1, {"premium": "destello", "app": "pop", "testimonio": "destello"}.get(r.nombre, "impact_1"), .30)
    if m.get("eslogan"):
        tam = {"premium": 84, "tienda": 72, "app": 70, "testimonio": 80, "lanzamiento": 104}[r.nombre]
        caja = r.escribe(m["eslogan"], (x, y, w, 250 if r.V else 270), tam, t + .5, renglones=2 if r.V else 3, centro=centro, pieza="eslogan")
        y += caja[3] + 26
    if p.get("fecha"):
        caja = r.escribe(p["fecha"], (x, y, w, 90), 60, t + .8, renglones=1, letra=r.texto, centro=centro, color="acento", pieza="texto")
        y += caja[3] + 20
    en = p.get("t_cta") or t + 1.0
    yc = r.s["cta"] if r.V else max(y + 16, 640)
    if m.get("cta"):
        cp = r.texto.entra(m["cta"], w - 140, 64, 1)[0]
        brillo = r.uid("br")
        cid = r.capa(f'<div class="an-cta" style="{f"left:0;width:{r.W}px;text-align:center" if centro else f"left:{x}px"};top:{yc:.0f}px"><span style="font-size:{cp}px" data-caja="{w - 140} {cp} {r.texto.em:g} 1">'
                     f'<i id="{brillo}"></i>{esc(m["cta"])}</span></div>', 26, "cta", t0=en)
        r.aparece(cid, en, "chica" if r.nombre in ("tienda", "lanzamiento") else "abajo", .45)
        r.va(brillo, {"xPercent": 0}, {"xPercent": 620}, en + .55, .8, "power2.inOut")
        r.suena(en, "toque", .34)
        yc += cp * 1.25 + 62
    if m.get("sitio"):
        yc = r.en_placa(m["sitio"], yc, 56, en + .3, "sitio")
    if p.get("aviso"):
        r.en_placa(p["aviso"], max(yc + 8, 1455) if r.V else r.H - 96, 34, en + .2)
    r.tapados.append((t, p["t1"]))


PLANOS = {"producto": producto, "detalle": detalle, "pantalla": pantalla, "antes_despues": antes_despues, "beneficios": beneficios, "testimonio": testimonio,
          "precio": precio, "cifra": cifra, "escena": escena, "letras": letras, "cierre": cierre}
__all__ = ["PLANOS", "marca_de", "tomas"]
