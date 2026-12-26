"""anuncio.py — del `publicidad.json` con `planos` a la edición entera: mide las fotos, pone cada plano en el segundo en que se
nombra, corta en el pulso de la música, pasa de uno al siguiente y escribe los subtítulos.

Cada tratamiento está en `planos.py`; lo que comparten, en `rodaje.py`; cómo es cada dirección, en `aspecto.py`.
"""
import os
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los scripts
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import aspecto  # noqa: E402
from bancos import es_local  # noqa: E402
from declaracion import con_huecos  # noqa: E402
from director import material_public  # noqa: E402
from letra import UNEN  # noqa: E402
from momentos import palabras_de, tiempos_de_escenas  # noqa: E402
from planos import PLANOS  # noqa: E402
from rodaje import SUBS, Rodaje, esc, fr  # noqa: E402
from subtitulos import grupos_de_lineas, linea, palabras_tiempo  # noqa: E402

COLA = 2.0  # lo que se queda la firma tras la última palabra
IMAN = 0.18  # hasta cuánto se corre un corte para caer en el pulso
SKILL = Path(__file__).resolve().parent.parent
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"


# ---------- Las fotos ----------

def ficha(archivo: Path) -> dict:
    """Lo que hay que saber de una foto: su forma, si viene recortada, dónde está el cuerpo y qué partes tienen más que ver."""
    with Image.open(archivo) as im:
        razon = im.width / im.height
        im = im.convert("RGBA")
        im.thumbnail((480, 480))
        a = np.asarray(im, np.float32) / 255
    alfa = a[..., 3]
    recortada = float((alfa < .1).mean()) > .03
    x0, y0, x1, y1 = 0.0, 0.0, 1.0, 1.0
    if recortada:
        filas, cols = np.where((alfa > .5).any(1))[0], np.where((alfa > .5).any(0))[0]
        if len(filas) and len(cols):
            x0, x1, y0, y1 = cols[0] / a.shape[1], (cols[-1] + 1) / a.shape[1], filas[0] / a.shape[0], (filas[-1] + 1) / a.shape[0]
    return {"razon": razon, "recortada": recortada, "cuerpo": (x0, y0, x1, y1), "focos": _focos(a, (x0, y0, x1, y1)), "foco": (.5, .5)}


def _focos(a: np.ndarray, cuerpo) -> list[tuple[float, float]]:
    """Los tres sitios del cuerpo con más detalle, separados entre sí (de 0 a 1 dentro de él)."""
    h, w = a.shape[:2]
    x0, y0, x1, y1 = (round(v * n) for v, n in zip(cuerpo, (w, h, w, h)))
    g = (a[y0:y1, x0:x1, :3] * a[y0:y1, x0:x1, 3:]).mean(2)
    if min(g.shape) < 12:
        return [(.5, .3), (.5, .7), (.5, .5)]
    v = np.zeros_like(g)
    v[1:-1, 1:-1] = np.abs(g[1:-1, 2:] - g[1:-1, :-2]) + np.abs(g[2:, 1:-1] - g[:-2, 1:-1])
    n, puntos = 9, []
    for i in range(1, n - 1):
        for j in range(1, n - 1):
            y, x = (i + .5) / n, (j + .5) / n
            ry, rx = max(2, g.shape[0] // 9), max(2, g.shape[1] // 9)
            cy, cx = round(y * g.shape[0]), round(x * g.shape[1])
            puntos.append((float(v[max(0, cy - ry):cy + ry, max(0, cx - rx):cx + rx].mean()) * (1.15 if j == n // 2 else 1), x, y))
    fuera: list[tuple[float, float]] = []
    for _, x, y in sorted(puntos, reverse=True):
        if all(abs(x - q) + abs(y - s) > .28 for q, s in fuera):
            fuera.append((round(x, 3), round(y, 3)))
        if len(fuera) == 3:
            break
    return fuera or [(.5, .5)]


def ficha_del_logo(archivo: Path, fondo: str) -> dict:
    """El logo va entero y en su color; `placa` es el color que se le pone detrás si sobre `fondo` no se vería."""
    with Image.open(archivo) as im:
        razon = im.width / im.height
        im = im.convert("RGBA")
        im.thumbnail((240, 240))
        a = np.asarray(im, np.float32)
    dentro = a[a[..., 3] > 128][:, :3]
    if not len(dentro) or float((a[..., 3] < 25).mean()) < .02:  # sin transparencia: su propio fondo es la placa
        return {"razon": razon, "placa": "#" + "".join(f"{round(v):02x}" for v in a[0, 0, :3])}
    colores = ["#" + "".join(f"{round(v):02x}" for v in c) for c in dentro[:: max(1, len(dentro) // 400)]]
    sobre = lambda f: sum(aspecto.contraste(c, f) < 1.9 for c in colores) / len(colores)
    if sobre(fondo) < .12:
        return {"razon": razon, "placa": None}
    return {"razon": razon, "placa": min(("#ffffff", "#121316"), key=sobre)}


def fotos_de(datos: dict, p: dict) -> list[tuple[str, dict]]:
    """Lo que enseña un plano: (su papel, `{"foto"|"clip": …}`), en orden."""
    ve, suyo = p["ve"], (datos.get("producto") or {}).get("foto")
    una = lambda papel, ref: [(papel, {"foto": ref})] if ref else []
    if ve == "antes_despues":
        return una("antes", p.get("foto_antes")) + una("despues", p.get("foto_despues"))
    if ve == "pantalla":
        return [x for s in p.get("pantallas") or [] for x in una("pantallas", s.get("foto"))]
    if ve == "escena":
        return [("escena", {"clip": p["clip"], **{k: p[k] for k in ("desde", "velocidad") if k in p}})] if p.get("clip") else una("escena", p.get("foto"))
    if ve == "testimonio":
        return una("persona", p.get("foto")) or una("producto", suyo)
    if ve == "detalle":
        return una("detalle", p.get("foto") or suyo)
    if p.get("pantalla"):
        return una("pantalla", p["pantalla"])
    return una("producto", p.get("foto") or suyo) + [x for o in (p.get("otros") or [])[:2] for x in una("otros", o)]


# ---------- Los tiempos ----------

def puntos(planos: list[dict]) -> list[dict]:
    """Todo lo que espera a la voz, en el orden en que se dice: cada plano y, dentro, lo que entra con su propia palabra."""
    fuera = []
    for k, p in enumerate(planos):
        cosas = [(None, p)]
        if p.get("entra") is not None:
            cosas.append(("entra", {"palabra": p["entra"]} if isinstance(p["entra"], str) else {"t": p["entra"]}))
        cosas += [((clave, j), x) for clave in ("lista", "pantallas") for j, x in enumerate(p.get(clave) or []) if x.get("palabra") or x.get("t") is not None]
        for de, x in cosas:
            fuera.append({**{c: x[c] for c in ("palabra", "vez", "t") if x.get(c) is not None}, "de": (k, de)})
    return fuera


def _dichas(segmentos: list[dict]) -> list[tuple[float, float, str]]:
    """Cada palabra que se dice, llana y con su tramo."""
    return [(a, b, q) for a, b, w in palabras_tiempo(segmentos, 0.0) for q in palabras_de(w)]


def _tramo(texto: str, dichas: list, a: float, b: float) -> list[tuple[float, float]] | None:
    """Cuándo se dice cada palabra de `texto`, si se dice seguido entre `a` y `b`."""
    busca = [palabras_de(w) for w in texto.split()]
    llano = [q for w in busca for q in w]
    van = [k for k, d in enumerate(dichas) if a - .3 <= d[0] < b]
    for k in van:
        if [d[2] for d in dichas[k:k + len(llano)]] == llano and llano:
            fuera = []
            for w in busca:
                fuera.append((dichas[min(k, len(dichas) - 1)][0], dichas[min(k + max(1, len(w)) - 1, len(dichas) - 1)][1]))
                k += len(w)
            return fuera
    return None


def compas(cortes: list[float], pulso: tuple[float, float]) -> tuple[float, float]:
    """El tempo (golpes por minuto) y el segundo del primer golpe con que más cortes caen en la música."""
    cortes = [c for c in cortes if c > .4]
    mejor = (1e9, sum(pulso) / 2, 0.0)
    for diez in range(round(pulso[0] * 10), round(pulso[1] * 10) + 1, 2):
        paso = 600 / diez
        for f in range(12):
            fase = paso * f / 12
            lejos = sum(min(abs((c - fase) / paso - round((c - fase) / paso)) * paso, IMAN * 1.5) ** 2 for c in cortes)
            if lejos < mejor[0] - 1e-9:
                mejor = (lejos, diez / 10, fase)
    return mejor[1], mejor[2]


def cronometrar(datos: dict, segmentos: list[dict], total: float) -> tuple[list[dict], tuple[float, float]]:
    """Los planos con sus segundos (`t0` es el corte, ya en el pulso) y el compás de la música."""
    ps = [{**p, "lista": [dict(x) for x in p["lista"]]} if p.get("lista") else {**p, "pantallas": [dict(x) for x in p["pantallas"]]} if p.get("pantallas") else dict(p)
          for p in datos["planos"]]
    pts = puntos(ps)
    if segmentos:
        tiempos = [x["t0"] for x in tiempos_de_escenas(pts, segmentos, total, de="publicidad.json")]
    else:
        tiempos = [float(x.get("t") or 0) for x in pts]
    d = aspecto.DIRECCIONES[datos["direccion"]]
    dura = d["pasa"][1]
    dicho = {x["de"]: t for x, t in zip(pts, tiempos)}
    antes = lambda k: 0.0 if k == 0 else max(0.4, dicho[(k, None)] - (dura * .5 if segmentos else 0))
    tempo, fase = compas([antes(k) for k in range(len(ps))], d["pulso"])
    medio = 30 / tempo

    def al_pulso(t: float) -> float:
        q = fase + round((t - fase) / medio) * medio
        return q if abs(q - t) <= IMAN and q > 0 else t

    cortes = [0.0]
    for k in range(1, len(ps)):
        cortes.append(fr(max(cortes[-1] + .5, al_pulso(antes(k)))))
    for k, p in enumerate(ps):
        fin = cortes[k + 1] if k + 1 < len(ps) else total
        p.update(n=k, t0=cortes[k], corte=fin, t1=min(total, fin + dura) if k + 1 < len(ps) else total)
        largo = fin - p["t0"]
        if (k, "entra") in dicho:
            p["t_entra"] = max(p["t0"], dicho[(k, "entra")] - .08)
        for clave, desde in (("lista", .30), ("pantallas", 0.0)):
            cosas = p.get(clave) or []
            for j, x in enumerate(cosas):  # lo que no se nombra se reparte en lo que queda del plano; lo primero, enseguida
                x["t"] = max(p["t0"], dicho[(k, (clave, j))] - .1) if (k, (clave, j)) in dicho else p["t0"] + (largo * (desde + (.8 - desde) * j / len(cosas)) if j else min(desde, largo * .2))
    return ps, (tempo, fase)


# ---------- El montaje ----------

def piezas(proyecto: Path, datos: dict) -> None:
    """`anuncio.css` y las dos letras de la dirección, en `public/assets/pub/`."""
    casa = Path(proyecto) / "public" / "assets" / "pub"
    (casa / "fonts").mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL / "assets" / "anuncio.css", casa)
    d = aspecto.DIRECCIONES[datos["direccion"]]
    for f in (d["titulo"], d["texto"]):
        archivo = aspecto.FUENTES[f][0]
        if not (casa / "fonts" / archivo).exists():
            shutil.copy2(FUENTES / archivo, casa / "fonts")


def _estilo(r: Rodaje) -> list[str]:
    """Los colores y las dos letras de este anuncio, en variables."""
    t = r.t
    propia = r.marca.get("letra")
    if propia:
        destino = r.proyecto / "public" / "assets" / "pub" / "fonts" / f"marca{Path(propia).suffix.lower()}"
        shutil.copy2(r.proyecto / propia, destino)
    placa, sobre = {"premium": (t["fondo"], t["letra"]), "tienda": ("#ffffff", "#17171b"), "app": ("#ffffff", t["letra"]),
                    "testimonio": (t["fondo"], t["letra"]), "lanzamiento": (t["fondo"], "#ffffff")}[r.nombre]
    v = {"ojo": "50% 60%" if r.V else "75% 54%", "fondo": t["fondo"], "letra": t["letra"], "acento": t["acento"], "marca": t["marca"], "tinta": t["tinta"], "placa": placa, "sobre-placa": sobre,
         "claro": t.get("podio", t["letra"]), "precio": aspecto.legible(t["marca"], "#ffffff"), "luz": aspecto.mezcla("#ffffff", t["marca"], .07), "titulo": '"Pub Titulo",serif', "texto": '"Pub Texto",sans-serif',
         "revelado": {"premium": "contrast(1.08) saturate(.88) brightness(.92)", "tienda": "contrast(1.06) saturate(1.14)", "app": "contrast(1.02)",
                      "testimonio": "contrast(1.02) saturate(.96) sepia(.08)", "lanzamiento": "contrast(1.14) saturate(.92)"}[r.nombre]}
    cara = lambda n, a: f'@font-face{{font-family:"{n}";src:url("fonts/{a}");font-display:block}}'
    return [cara("Pub Titulo", f"marca{Path(propia).suffix.lower()}" if propia else aspecto.FUENTES[r.d["titulo"]][0]), cara("Pub Texto", aspecto.FUENTES[r.d["texto"]][0]),
            ":root{" + ";".join(f"--an-{k}:{x}" for k, x in v.items()) + "}"]


def _con_fotos(r: Rodaje, datos: dict, ps: list[dict], archivos: list[list]) -> dict:
    """Cada plano con sus fotos medidas y su hueco del Editor. Devuelve los huecos de la declaración."""
    pares = [fotos_de(datos, p) for p in ps]
    items, huecos = con_huecos(r.proyecto, [{**p, "material": [i for _, i in g]} for p, g in zip(ps, pares)], lambda p: p.get("palabra") or p.get("t") or p["ve"], es_local, archivos)
    vistas: dict[str, dict] = {}
    for k, (p, g) in enumerate(zip(ps, pares)):
        p["fotos"] = {}
        for j, ((papel, _), item, archivo) in enumerate(zip(g, items[k], archivos[k])):
            archivo = str(archivo)
            if archivo not in vistas:
                vistas[archivo] = {"src": material_public(r.proyecto, archivo, k, j)} | ({"clip": True, "foco": (.5, .5), "focos": [(.5, .5)]} if "clip" in item else ficha(r.proyecto / archivo))
            f = {**vistas[archivo], "hueco": item.get("hueco")}
            propios = (datos.get("producto") or {}).get("focos")
            if papel in ("producto", "detalle") and propios and not p.get("foto"):
                f["focos"] = [tuple(x) for x in propios]
            if papel in ("otros", "pantallas"):
                p["fotos"].setdefault(papel, []).append(f)
            else:
                p["fotos"][papel] = f
        if p["ve"] == "escena" and "clip" in g[0][1]:
            p["clip_de"] = items[k][0]
    return huecos


def _subtitulos(r: Rodaje, segmentos: list[dict], cortes: list[float]) -> None:
    """Cada línea sobre su placa, en su sitio; ninguna donde lo que se dice ya está escrito en grande, ni en el plano que sigue."""
    px = SUBS[r.nombre][0 if r.V else 1]
    ancho = 1000 if r.V else 980
    estilo = {"palabras": {"tienda": 4, "lanzamiento": 4}.get(r.nombre, 6), "archivo": aspecto.FUENTES[r.d["texto"]][0], "tam_v": px / ancho, "tam_h": px / ancho}
    lineas = [[(a, b, w) for a, b, w in g if linea(w)] for g in grupos_de_lineas(palabras_tiempo(segmentos, 0.0), estilo, ancho, r.H)]
    for a, b in zip(lineas, lineas[1:]):  # un renglón no se corta en «a» ni en «de»
        while len(a) > 2 and a[-1][2].lower() in UNEN and b and b[0][0] - a[-1][1] < .3 and r.texto.ancho(" ".join(x[2] for x in [a[-1], *b]), px) < ancho - 120:
            b.insert(0, a.pop())
    lineas = [g for g in lineas if g and sum(any(a <= (x + y) / 2 < b for a, b in r.tapados) for x, y, _ in g) < len(g) * .6]
    x, y = r.s["subs"]
    if r.nombre == "app" and r.V:
        y = 384
    for k, g in enumerate(lineas):
        fin = min(g[-1][1] + .25, lineas[k + 1][0][0] if k + 1 < len(lineas) else 1e9, r.c.dur, *(max(c, g[-1][1]) for c in cortes if c > g[0][0]))
        ps = []
        for a, b, w in g:
            i = r.uid("s")
            ps.append(f'<span class="w" id="{i}">{esc(w)}</span>')
            r.c.at(f'tl.set("#{i}",{{className:"w on"}},{fr(a):.4f});')
            r.c.at(f'tl.set("#{i}",{{className:"w"}},{fr(max(b, a + .04)):.4f});')
        donde = f"left:0;width:{r.W}px;text-align:center" if r.V else f"left:{x}px"
        r.c.clip(g[0][0], fin, f'<div class="an-sub" style="{donde};top:{y}px;font-size:{px}px"><span data-caja="{ancho - 120} {px} {r.texto.em:g} 1">{" ".join(ps)}</span></div>', 9000, cls=r.cls, pieza="subtitulo")


def montar(datos: dict, marca: dict, archivos: list[list], proyecto: Path, formato: str, total: float, segmentos: list[dict]) -> tuple[Rodaje, tuple[float, float]]:
    """La edición entera, sin escribir. Devuelve el rodaje (`r.c`, `r.cues`) y el compás en que cae."""
    proyecto = Path(proyecto)
    piezas(proyecto, datos)
    ps, (tempo, fase) = cronometrar(datos, segmentos, total)
    r = Rodaje(proyecto, formato, datos["direccion"], marca, datos.get("producto") or {}, total)
    r.lengua = datos.get("idioma") or "es"
    medio = 30 / tempo
    r.pulso = lambda t: fr(fase + round((t - fase) / medio) * medio)
    r.c.css += _estilo(r)
    r.c.huecos = _con_fotos(r, datos, ps, archivos)
    dichas = _dichas(segmentos)
    dura = r.d["pasa"][1]
    antes: list[tuple[str, float, float]] = []
    for k, p in enumerate(ps):
        r.c.escena(f'{k + 1}. {p.get("titular") or p.get("texto") or p.get("cita") or p["ve"].replace("_", " y ").capitalize()}'[:60], p["t0"], p["corte"])
        p["sitio"] = int(p.get("sitio", k))
        p.setdefault("aparato", (datos.get("producto") or {}).get("aparato"))
        largo = p["corte"] - p["t0"]
        t = p.get("t_entra")
        p["t_precio"] = p["t_cifra"] = t if t is not None else p["t0"] + min(.5, largo * .25)
        p["t_despues"] = t if t is not None else p["t0"] + largo * .42
        p["t_cta"] = t
        p["enciende"] = t if p["ve"] == "producto" else None
        if p["ve"] == "cierre":
            if marca.get("logo"):
                p["logo"] = {"src": material_public(proyecto, marca["logo"], 98, 0), **ficha_del_logo(proyecto / marca["logo"], r.t["fondo"])}
            p["aviso"] = datos.get("aviso")
        if p["ve"] == "testimonio":
            suyas = _tramo(p["cita"], dichas, p["t0"], p["corte"])
            p["t_dichas"] = [a for a, _ in suyas] if suyas else None
        if p["ve"] == "cifra" and p.get("parte") is True:
            p["parte"] = float(p["cifra"].replace("%", "").replace(",", ".").strip()) / 100
        r.empieza(k, p["t0"], p["t1"])
        PLANOS[p["ve"]](r, p)
        for texto in (p.get("titular"), p.get("texto")):  # lo que se dice y ya está escrito en grande
            suyas = _tramo(texto, dichas, p["t0"], p["corte"]) if texto else None
            if suyas:
                r.tapados.append((suyas[0][0] - .05, suyas[-1][1] + .05))
        if k:
            t0 = p["t0"]
            r.pasa([i for i, a, b in antes if a < t0 + dura and b > t0], [i for i in r.capas if r.tramos[i][0] < t0 + dura], t0, k)
        antes = [(i, *r.tramos[i]) for i in r.capas]
    if segmentos:
        _subtitulos(r, segmentos, [p["t0"] for p in ps[1:]])
    return r, (tempo, fase)


def guardar(proyecto: Path, r: Rodaje, datos: dict, sonido: dict | None, en: str = "src/edicion.json") -> None:
    antes = Path.cwd()
    os.chdir(proyecto)  # `Comp.write` va por rutas de la raíz del proyecto
    try:
        r.c.write(en, tokens="public/assets/pub/anuncio.css", audio="sonido.wav" if sonido else None, title=str(datos.get("titulo") or r.marca.get("nombre") or "Publicidad"), sonido=sonido)
    finally:
        os.chdir(antes)


# ---------- La portada ----------

def titulo_de_portada(datos: dict, marca: dict) -> dict:
    """Lo que pone la portada: su propio `portada` o, sin él, lo primero que se lee en el anuncio."""
    suyo = datos.get("portada") or {}
    uno = next((p for p in datos["planos"] if p.get("titular") or p.get("texto")), {})
    return {"titular": suyo.get("titular") or uno.get("titular") or uno.get("texto") or marca.get("nombre", ""),
            "resalta": suyo.get("resalta") or ("" if suyo.get("titular") else uno.get("resalta", ""))}


def plano_de_portada(datos: dict, marca: dict) -> dict:
    """El plano que se dibuja: el producto en su plató; sin foto del producto, la persona o lo primero que se vea."""
    p = {"t": 0, "portada": True, **titulo_de_portada(datos, marca)}
    if (datos.get("producto") or {}).get("foto"):
        return {**p, "ve": "producto"}
    planos = datos["planos"]
    if foto := next((x["foto"] for x in planos if x.get("foto")), None):
        return {**p, "ve": "escena", "foto": foto}
    if foto := next((s["foto"] for x in planos for s in x.get("pantallas") or []), None):
        return {**p, "ve": "pantalla", "pantallas": [{"foto": foto}]}
    return {**p, "ve": "escena", "foto": next(x[k] for x in planos for k in ("foto_despues", "pantalla") if x.get(k))}


def armar_portada(proyecto: Path, formato: str, datos: dict, marca: dict, archivos: list) -> None:
    """La edición de un solo cuadro, con todo ya en su sitio, en `src/portada.ts`: la composición «Portada»."""
    proyecto = Path(proyecto)
    suyos = {**datos, "planos": [plano_de_portada(datos, marca)]}
    r, _ = montar(suyos, marca, [archivos], proyecto, formato, 1.9, [])  # más corto que la toma más corta: el producto entero
    r.c.huecos = {}
    tmp = "src/_portada.json"
    guardar(proyecto, r, datos, None, tmp)
    edicion = (proyecto / tmp).read_text(encoding="utf-8").strip()
    (proyecto / tmp).unlink()
    (proyecto / "src" / "portada.ts").write_text("/** La portada de este anuncio. La escribe `hacer.py`. */\nexport const portada: unknown = " + edicion + ";\n", encoding="utf-8", newline="\n")
