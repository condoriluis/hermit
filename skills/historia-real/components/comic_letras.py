"""comic_letras.py — las letras del aspecto cómic, como capas del Editor: onomatopeyas, fechas, relojes, contadores, rótulos, frases y la
cartela de los subtítulos. Cada una dice en sus atributos qué hace (`data-llega`, `data-cuenta`…): lo mueve `Comic.tsx`.

`hacer(d, tipo, t, f0, f1)` devuelve `{"tipo", "html", "pieza", "caja", "dice", "pasa"}`: `caja` es lo que ocupa (para que no tape una cara),
`dice`, lo que pone en pantalla que es un dato, y `pasa`, los cuadros en que hace algo.
"""
import math
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa hacer.py
from comp import esc  # noqa: E402
from medidas import llena, mide  # noqa: E402
from momentos import palabras_de  # noqa: E402
from subtitulos import palabras_vistas  # noqa: E402


class Falla(Exception):
    pass


LETRA, EM = "lilita", .5
TINTA, CREMA, ROJO, MOSTAZA = "#17121f", "#fff0d0", "#e4372b", "#ffc531"
COLORES = {"crema": CREMA, "rojo": ROJO, "mostaza": MOSTAZA, "azul": "#2f7f9e", "tinta": TINTA}
# Dónde empieza la cartela de los subtítulos, de 0 a 1 del alto: fuera de lo que tapan las redes.
SUB = {"vertical": .685, "horizontal": .83}
SUB_TAM = {"vertical": 74, "horizontal": 62}
TIPOS = {
    "onomatopeya": {"texto", "en", "tamano", "gira", "color", "estallido", "tiembla", "sube"},
    "fecha": {"texto", "arriba", "en", "hecho"},
    "rotulo": {"texto", "en", "sigue", "hecho", "color"},
    "reloj": {"minutos", "vuelta", "en", "hecho"},
    "cuenta": {"de", "a", "como", "unidad", "en", "tamano", "llega", "estallido", "hecho"},
    "frase": {"texto", "en", "tamano", "destaca", "siempre", "gira", "hecho"},
    "aro": {"en", "ancho", "alto", "gira"},
}


def caja_attr(ancho: float, tam: float, renglones: int = 1) -> str:
    return f' data-caja="{round(ancho)} {round(tam)} {EM:g} {renglones}"'


def sombra(tam: float, color: str) -> str:
    return ",".join(f"{q}px {q * 1.15:.1f}px 0 {color}" for q in range(1, round(tam / 11) + 1))


def letra(texto: str, tam: float, color: str = CREMA, fondo: str = TINTA, mas: str = "", attr: str = "") -> str:
    """Letra gruesa con contorno de tinta y su espesor hacia abajo a la derecha."""
    return (f'<span class="cmc-letra" style="font-size:{round(tam)}px;color:{color};-webkit-text-stroke:{tam * .17:.1f}px {TINTA};text-shadow:{sombra(tam, fondo)};{mas}"{attr}>'
            f"{texto}</span>")


def azar(i: float, s: float = 0) -> float:
    x = math.sin(i * 127.1 + s * 311.7) * 43758.5453
    return x - math.floor(x)


def estallido(x: float, y: float, rx: float, ry: float) -> str:
    """El pico de detrás de un golpe: tres dibujos que se turnan, para que vibre como hecho a mano."""
    def puntas(e: float, m: float, sem: int) -> str:
        p = []
        for i in range(30):
            a, q = i / 30 * 2 * math.pi, e * (.7 + m if i % 2 else .94 + azar(i, sem) * .32)
            p.append(f"{'L' if i else 'M'}{math.cos(a) * q * rx:.0f} {math.sin(a) * q * ry:.0f}")
        return "".join(p) + "z"
    uno = lambda s: (f'<g><path d="{puntas(1, 0, s)}" transform="translate(14 18)" fill="{TINTA}"/><path d="{puntas(1, 0, s)}" fill="{ROJO}" stroke="{TINTA}" stroke-width="13"/>'
                     f'<path d="{puntas(.8, .04, s)}" fill="{MOSTAZA}" stroke="{TINTA}" stroke-width="7"/></g>')
    return f'<svg class="cmc-svg" style="left:{x:.0f}px;top:{y:.0f}px" stroke-linejoin="round" data-cambia="1">{uno(1)}{uno(2)}{uno(3)}</svg>'


def puesta(x: float, y: float, dentro: str, llega: str, sale: str = "", mas: str = "") -> str:
    """Algo centrado en un punto, que llega y se va como dice."""
    return f'<div class="cmc-puesta" style="left:{x:.0f}px;top:{y:.0f}px" data-llega="{llega}"{f" data-sale={chr(34)}{sale}{chr(34)}" if sale else ""}{mas}>{dentro}</div>'


def _cabe(texto: str, tam: float, ancho: float) -> float:
    return min(tam, tam * ancho / max(1, mide(texto, tam, LETRA) * 1.08))


def _caja(x, y, w, h) -> list[float]:
    return [x - w / 2, y - h / 2, x + w / 2, y + h / 2]


def hacer(d, tipo: str, t: dict, f0: int, f1: int) -> dict:
    return {"tipo": tipo, "pieza": "texto", **{"onomatopeya": _onomatopeya, "fecha": _fecha, "rotulo": _rotulo, "reloj": _reloj, "cuenta": _cuenta,
                                               "frase": _frase, "aro": _aro}[tipo](d, t, f0, f1)}


def _base(d) -> float:
    """El lado corto del cuadro: las letras miden igual en los dos formatos."""
    return min(d.W, d.H)


def _texto(t: dict, tope: int) -> str:
    v = t.get("texto")
    if not isinstance(v, str) or not v.strip():
        raise Falla(f"`{t['tipo']}` lleva su `texto`")
    if len(v) > tope:
        raise Falla(f"«{v}» tiene {len(v)} letras y en `{t['tipo']}` caben {tope}")
    return v.strip()


def _onomatopeya(d, t, f0, f1) -> dict:
    texto = _texto(t, 12)
    x, y = d.px(t.get("en", [.5, .24]))
    boom = t.get("estallido", True)
    tam = _cabe(texto, t.get("tamano", .2) * _base(d), _base(d) * (.68 if boom else .86))
    ancho = mide(texto, tam, LETRA)
    color = COLORES[d._uno(t.get("color", "crema" if boom else "mostaza"), COLORES, "`color`")]
    dentro = (estallido(0, 0, max(ancho * .68, tam * 1.3), max(tam * 1.15, ancho * .42)) if boom else "") + letra(esc(texto), tam, color, ROJO if boom or color == MOSTAZA else TINTA, attr=caja_attr(_base(d) * .86, tam))
    mas = ' data-tiembla="1"' if t.get("tiembla") else ""
    como = "sube" if t.get("sube") else "rebota"
    return {"html": puesta(x, y, dentro, f"{como} 0 8 {t.get('gira', -7)}", "sube" if not t.get("sube") else "", mas), "caja": _caja(x, y, ancho * (1.25 if boom else 1), tam * (1.9 if boom else 1.2))}


def _fecha(d, t, f0, f1) -> dict:
    texto, arriba = _texto(t, 14), str(t.get("arriba", ""))
    b = _base(d)
    x, y = d.px(t.get("en", [.29, .165] if d.formato == "vertical" else [.17, .16]))
    t1, t2 = _cabe(texto, .092 * b, .5 * b), _cabe(arriba or " ", .062 * b, .5 * b)
    w, h = max(mide(texto, t1, LETRA), mide(arriba, t2, LETRA)) + .1 * b, t1 * 1.1 + (t2 * 1.15 if arriba else 0) + .035 * b
    placa = (f'<svg class="cmc-svg" stroke-linejoin="round"><path d="M{-w / 2:.0f} {-h / 2:.0f}L{w / 2 + 6:.0f} {-h / 2 - 8:.0f}L{w / 2 - 2:.0f} {h / 2:.0f}L{-w / 2 + 7:.0f} {h / 2 - 6:.0f}z" '
             f'transform="translate(10 12)" fill="{TINTA}"/><path d="M{-w / 2:.0f} {-h / 2:.0f}L{w / 2 + 6:.0f} {-h / 2 - 8:.0f}L{w / 2 - 2:.0f} {h / 2:.0f}L{-w / 2 + 7:.0f} {h / 2 - 6:.0f}z" fill="{ROJO}" stroke="{TINTA}" stroke-width="10"/></svg>')
    dentro = placa + '<div class="cmc-pila">' + (f'<div style="font-size:{t2:.0f}px;color:{CREMA}"{caja_attr(.5 * b, t2)}>{esc(arriba)}</div>' if arriba else "") + f'<div style="font-size:{t1:.0f}px;color:{MOSTAZA}"{caja_attr(.5 * b, t1)}>{esc(texto)}</div></div>'
    return {"html": puesta(x, y, dentro, "lado 0 9 0", "lado"), "pieza": "tarjeta", "caja": _caja(x, y, w, h), "dice": [f"{arriba} {texto}".strip()]}


def _rotulo(d, t, f0, f1) -> dict:
    """Un nombre o un sitio en una tira de papel; con `sigue`, cuelga de un punto de una capa."""
    texto = _texto(t, 34)
    b = _base(d)
    tam = _cabe(texto, .058 * b, .8 * b)
    x, y = d.px(t.get("en", [0, -.08] if "sigue" in t else [.5, .13]))
    dentro = f'<div class="cmc-tira" style="font-size:{tam:.0f}px;background:{COLORES[t.get("color", "crema")]};color:{CREMA if t.get("color") in ("rojo", "azul", "tinta") else TINTA}"{caja_attr(.8 * b, tam)}>{esc(texto)}</div>'
    html, ancho = puesta(x, y, dentro, "rebota 0 8 -2", "nada"), mide(texto, tam, LETRA) + 60
    if "sigue" in t:
        p = d.punto(t["sigue"], "`sigue`")
        if isinstance(p, list):
            raise Falla("`sigue` es el punto de una capa: «bote.proa»")
        return {"html": f'<div data-sigue="{p["capa"]} {p["p"][0]} {p["p"][1]}">{html}</div>', "dice": [texto]}
    return {"html": html, "caja": _caja(x, y, ancho, tam * 1.5), "dice": [texto]}


def _reloj(d, t, f0, f1) -> dict:
    """Un reloj de bolsillo cuya aguja recorre `vuelta` (media son 30 minutos) y, al lado, cuánto es."""
    minutos = t.get("minutos")
    if not isinstance(minutos, (int, float)) or not 0 < minutos <= 999:
        raise Falla("`reloj` lleva `minutos`")
    b, v = _base(d), t.get("vuelta", min(1, minutos / 60))
    x, y = d.px(t.get("en", [.185, .208] if d.formato == "vertical" else [.12, .24]))
    r = .1185 * b
    marcas = "".join(f'<path d="M0 {-r * .76:.0f}V{-r * (.68 if i % 3 else .58):.0f}" transform="rotate({i * 30})" stroke="{TINTA}" stroke-width="{6 if i % 3 else 11}"/>' for i in range(12))
    svg = (f'<svg class="cmc-svg" stroke-linejoin="round" stroke-linecap="round" data-vuelta="{v} 3 27 {r * .78:.0f}"><circle cx="12" cy="16" r="{r:.0f}" fill="{TINTA}"/>'
           f'<rect x="-26" y="{-r - 46:.0f}" width="52" height="50" rx="10" fill="{MOSTAZA}" stroke="{TINTA}" stroke-width="10"/><circle r="{r:.0f}" fill="{MOSTAZA}" stroke="{TINTA}" stroke-width="13"/>'
           f'<circle r="{r * .82:.0f}" fill="{CREMA}" stroke="{TINTA}" stroke-width="8"/><path class="cmc-arco" fill="{ROJO}"/>{marcas}<path class="cmc-aguja" stroke="{TINTA}" stroke-width="14"/><circle r="17" fill="{TINTA}"/></svg>')
    tam = .155 * b
    lado = r * 1.25 + mide(f"{minutos:g}", tam, LETRA) / 2
    dentro = puesta(x, y, svg, "rebota 0 9 -7", "sube") + puesta(x + lado, y - tam * .32, letra(f"{minutos:g}", tam, MOSTAZA), "rebota 3 8 -5", "sube") + puesta(x + lado, y + tam * .46, letra("min", tam * .55), "rebota 7 8 -5", "sube")
    return {"html": dentro, "pieza": "adorno", "caja": [x - r, y - r - 50, x + lado * 1.6, y + r], "dice": [f"{minutos:g} minutos"], "pasa": [f0 + 15]}


CORRE = 12  # cuadros que corre un número: más, y se lee uno falso que parece el dato


def _cuenta(d, t, f0, f1) -> dict:
    """Un número que corre hasta su valor: `"como": "reloj"` son segundos en mm:ss; `llega`, la palabra en que se planta."""
    como = d._uno(t.get("como", "numero"), ("numero", "miles", "reloj"), "`como`")
    de, a = t.get("de", 0), t.get("a")
    if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (de, a)):
        raise Falla("`cuenta` lleva `a`, el número al que llega (y `de`, desde dónde)")
    b = _base(d)
    x, y = d.px(t.get("en", [.5, .18]))
    fin = d.cuando(t.get("llega"), min(f1 - 20, f0 + (36 if como == "reloj" else CORRE)))
    texto = f"{int(a) // 60:02d}:{int(a) % 60:02d}" if como == "reloj" else f"{round(a):,}" if a >= 10000 or como == "miles" else f"{a:.1f}" if a % 1 else f"{round(a)}"
    como = "decimal" if como == "numero" and a % 1 else como
    tam = _cabe(texto, t.get("tamano", .195) * b, .62 * b)
    ancho, late = mide(texto, tam, LETRA), fin - f0
    # El número ya es el suyo cuando salta el estallido, que entra tres cuadros antes de `llega`.
    sale = 0 if como == "reloj" else max(0, late - CORRE)
    boom = puesta(x, y, estallido(0, 0, ancho * .84, tam * 1.05), f"rebota {max(0, late - 3)} 8 0", "sube") if t.get("estallido", True) else ""
    unidad = puesta(x, y + tam * .78, letra(esc(t["unidad"]), _cabe(t["unidad"], tam * .42, .8 * b), MOSTAZA), f"rebota {max(0, late - 2)} 8 -2", "sube") if t.get("unidad") else ""
    numero = puesta(x, y, letra(texto, tam, CREMA, ROJO, attr=f' data-cuenta="{de} {a} {sale + 2} {late if como == "reloj" else max(sale + 3, late - 3)} {como}"'), f"rebota {sale} 7 -4", "sube", f' data-late="{late}"')
    d._suena("redoble", f0 + sale, .5)
    d._suena("campana", fin, .6)
    return {"html": boom + numero + unidad, "pieza": "adorno", "caja": _caja(x, y, ancho * 1.5, tam * 2), "dice": [f"{texto if como != 'reloj' else f'{int(a) // 60} {int(a) % 60}'} {t.get('unidad', '')}".strip()] if como != "reloj" else [], "pasa": [*range(f0 + sale, fin, 20), fin]}


def _frase(d, t, f0, f1) -> dict:
    """Lo que se dice, enorme y por renglones: cada palabra se enciende cuando se oye. `destaca` es el renglón en mostaza."""
    filas = t.get("texto")
    if not isinstance(filas, list) or not 1 <= len(filas) <= 4 or not all(isinstance(r, str) and r.strip() for r in filas):
        raise Falla('`frase` lleva `texto`, de 1 a 4 renglones: ["¿Tú lo habrías", "regalado?"]')
    b = _base(d)
    x, y = d.px(t.get("en", [.5, .17]))
    suyas = [(a, z, w) for a, z, w in d.palabras[d.entran[d.k]:d.entran[d.k + 1]]]
    dichas, todas = [" ".join(palabras_de(w)) for _, _, w in suyas], [w for r in filas for w in r.split()]
    pide = [" ".join(palabras_de(w)) for w in todas]
    i = next((i for i in range(len(dichas) - len(pide) + 1) if dichas[i:i + len(pide)] == pide), -1)
    if i < 0:
        raise Falla(f"`frase` lleva palabra por palabra lo que se dice en su plano: «{' '.join(w for _, _, w in suyas)}»")
    d.grandes.append((suyas[i][0], suyas[i + len(pide) - 1][1]))
    html, n, alto = "", i, 0.0
    destaca = t.get("destaca", max(range(len(filas)), key=lambda k: -len(filas[k])))
    medidas = [_cabe(r, t.get("tamano", 1) * (.15 if k == destaca else .1) * b, .9 * b) for k, r in enumerate(filas)]
    for k, (r, tam) in enumerate(zip(filas, medidas)):
        ws = []
        for w in r.split():
            a, z, _ = suyas[n]
            ws.append(f'<span class="w" id="w{d.k}-{n}" data-t="{max(0, round(a * 30) - f0)} {max(1, round(z * 30) - f0)}">{esc(w)}</span>')
            n += 1
        html += (f'<div class="cmc-letra" style="font-size:{tam:.0f}px;color:{MOSTAZA if k == destaca else CREMA};-webkit-text-stroke:{tam * .17:.1f}px {TINTA};text-shadow:{sombra(tam, TINTA)}"{caja_attr(.92 * b, tam)}>{" ".join(ws)}</div>')
        alto += tam * 1.08
    ancho = max(mide(r, tam, LETRA) for r, tam in zip(filas, medidas))
    return {"html": puesta(x, y, f'<div class="cmc-pila" data-frase="1"{" data-siempre=1" if t.get("siempre") else ""}>{html}</div>', f"fija 0 1 {t.get('gira', -3)}", "lado"),
            "caja": _caja(x, y, ancho, alto), "pasa": [round(a * 30) for a, _, _ in suyas[i:i + len(pide)]]}


def _aro(d, t, f0, f1) -> dict:
    """Una línea de tinta que rodea algo, por detrás y por delante."""
    p = d.punto(t.get("en"), "`en` de `aro`")
    if isinstance(p, list):
        raise Falla("`aro` rodea un punto de una capa: «fondo.faro»")
    b = _base(d)
    R, q = t.get("ancho", .157) * b, t.get("alto", .045) * b
    atras = (f"M{-R * .36:.0f} {-q * .95:.0f}A{R:.0f} {q:.0f} 0 0 0 {-R:.0f} 0", .5, .75), (f"M{R:.0f} 0A{R:.0f} {q:.0f} 0 0 0 {R * .36:.0f} {-q * .95:.0f}", .5, 1)
    arcos = [(f"M{-R:.0f} 0A{R:.0f} {q:.0f} 0 0 0 {R:.0f} 0", 0, .5), *atras]
    caminos = "".join(f'<path d="{c}" pathLength="1" stroke="{col}" stroke-width="{w}" data-traza="{a} {z} 2 28"/>' for c, a, z in arcos for col, w in ((TINTA, 22), (MOSTAZA, 11)))
    return {"html": f'<div data-sigue="{p["capa"]} {p["p"][0]} {p["p"][1]}"><svg class="cmc-svg" fill="none" stroke-linecap="round" style="transform:rotate({t.get("gira", -9)}deg)">{caminos}</svg></div>', "pieza": "adorno", "pasa": [f0 + 12, f0 + 24]}


def subtitulos(palabras: list, formato: str, W: int, H: int, total: float, grandes: list, plano_en) -> list[dict]:
    """La cartela del narrador, palabra a palabra. No repite lo que ya va en grande, y una línea no cruza de un plano a otro."""
    tam = SUB_TAM[formato]
    ancho = min(W, 1080) - 200
    fuera = []
    trozos: list[list] = []
    for p in palabras:
        if trozos and plano_en(trozos[-1][-1][0]) == plano_en(p[0]):
            trozos[-1].append(p)
        else:
            trozos.append([p])
    lineas = [g for tr in trozos for g in _lineas([p for p in palabras_vistas(tr)], tam, ancho)]
    lineas = [g for g in lineas if not any(a - .02 <= g[0][0] and g[-1][1] <= b + .05 for a, b in grandes)]
    for k, g in enumerate(lineas):
        f0 = max(0, round(g[0][0] * 30) - 2)
        tope = round(lineas[k + 1][0][0] * 30) - 2 if k + 1 < len(lineas) else round(total * 30)
        f1 = min(tope, max(f0 + 8, round(g[-1][1] * 30) + 12))
        ws = " ".join(f'<span class="w" id="s{k}-{j}" data-t="{round(a * 30) - f0} {round(b * 30) - f0}">{esc(w)}</span>' for j, (a, b, w) in enumerate(g))
        html = f'<div class="cmc-pie" style="top:{SUB[formato] * H:.0f}px"><div class="cmc-cartela" data-cartela="1" style="font-size:{tam}px"{caja_attr(ancho, tam)}>{ws}</div></div>'
        fuera.append({"tipo": "subtitulo", "pieza": "subtitulo", "html": html, "f0": f0, "f1": f1})
    return fuera


# Con qué no acaba una línea: lo que sigue le pertenece.
_ENGANCHA = set("el la los las un una unos unas lo le les se su sus mi tu me te nos al del de en con por para sin a y e o u que ni no si como más muy "
                "the an of in on at to for with and or his her its their he she it they was is not by from as".split())


# Un número dicho con palabras va entero en su línea.
_NUMEROS = re.compile(r"(mil|cien|ciento|uno?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|(dieci|veinti)\w+|(tre|cuare|cincue|sese|sete|oche|nove)(inta|nta)|\w+cientos|quinientos|millones|hundred|thousand)")


def _lineas(palabras: list, tam: float, ancho: float) -> list[list]:
    """Las palabras de un plano en líneas de una a cuatro que se leen de un golpe: corta donde hay un signo, y nunca deja un
    artículo ni una preposición colgando, ni parte un nombre propio."""
    n = len(palabras)
    limpia = [" ".join(palabras_de(w)) for _, _, w in palabras]
    mejor: list = [(0.0, 0)] + [(1e9, 0)] * n
    for i in range(n):
        for j in range(i + 1, min(n, i + 4) + 1):
            w = " ".join(t for _, _, t in palabras[i:j])
            if j > i + 1 and mide(w, tam, LETRA) > ancho:
                break
            c = {1: 3.2, 2: .6, 3: 0, 4: .7}[j - i] + max(0, len(w) - 20) * .35
            fin = palabras[j - 1][2]
            if fin[-1] in ".!?…:":
                c -= 2.5 if j < n else 0
            elif fin[-1] in ",;":
                c -= 1.5
            elif j < n:
                # Se corta bien tras un nombre propio entero: «Ana Pérez | cruzó el río».
                nombre = fin[:1].isupper() and not palabras[j][2][:1].isupper() and j > i + 1
                c += (.3 if nombre else 1) + 3 * (limpia[j - 1] in _ENGANCHA)
                c += 3 * bool(_NUMEROS.fullmatch(limpia[j - 1]) and _NUMEROS.fullmatch(limpia[j]))
                c += 3 * (fin.lstrip("¡¿«")[:1].isupper() and palabras[j][2][:1].isupper() and limpia[j - 1] not in _ENGANCHA and i < j)
            c += sum(4 for _, _, t in palabras[i:j - 1] if t[-1] in ".!?…:") + sum(1.5 for _, _, t in palabras[i:j - 1] if t[-1] in ",;")
            # Un silencio dentro de la línea la deja esperando en pantalla.
            c += sum(4 for a, b in zip(palabras[i:j - 1], palabras[i + 1:j]) if b[0] - a[1] > .45)
            # Lo que pasa en un suspiro no da tiempo a leerlo.
            c += max(0, .5 - (palabras[j - 1][1] - palabras[i][0])) * 5
            if mejor[i][0] + c < mejor[j][0]:
                mejor[j] = (mejor[i][0] + c, i)
    fuera, j = [], n
    while j:
        fuera.insert(0, palabras[mejor[j][1]:j])
        j = mejor[j][1]
    return fuera


def portada(titulo: str, W: int, H: int, cara: tuple[float, float] | None = None) -> str:
    """El título de la portada de respaldo, en la zona que se ve en la cuadrícula del perfil. `cara`: dónde está la del personaje."""
    v = H > W
    tam, renglones = llena(titulo.upper(), (.78 if v else .46) * W, round((.24 if v else .6) * H), 300, LETRA, 3)
    filas = "".join(f'<div>{letra(esc(r), tam, MOSTAZA if k == len(renglones) - 1 else CREMA, ROJO if k == len(renglones) - 1 else TINTA)}</div>' for k, r in enumerate(renglones))
    # Lejos de la cara, si en ese cuadro hay una: debajo de ella, o al otro lado.
    x, y = (.5, .55 if cara and .12 < cara[1] / H < .46 else .32) if v else (.72 if cara and cara[0] < W * .5 else .28, .5)
    return puesta(W * x, H * y, f'<div class="cmc-pila" style="transform:rotate(-4deg)">{filas}</div>', "fija 0 1 0")
