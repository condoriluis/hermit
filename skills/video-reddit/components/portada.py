"""portada.py — la portada de una Historia narrada, dibujada con lo suyo (PORTADA.md de video-base).

No es un cuadro del video con letras encima: es la imagen que abre la historia (o la de su giro) compuesta otra vez para
la portada, con la letra, los colores y los bloques de su tono. El título va arriba (en horizontal, a la izquierda) y lo
que se ve, debajo (a la derecha): ninguno tapa al otro. `pagina` devuelve el HTML; `scripts/pagina.mjs` lo hace imagen.
"""
import itertools
import math
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI))
sys.path.append(str(AQUI.parent.parent / "video-base" / "scripts"))
import dibujos  # noqa: E402
import escenas as de_escenas  # noqa: E402
from comp import esc  # noqa: E402
from declaracion import EM  # noqa: E402

CON_IMAGEN = ("persona", "objeto", "lugar")
MEDIDAS = {"vertical": (1080, 1920), "horizontal": (1280, 720)}
# Dónde va el título: x, y, ancho y alto. Lo demás de la caja de PORTADA.md (300 a 1350 de alto, 120 a 860 de ancho) es
# para la imagen; en horizontal, no más del 45 % del ancho y nada en el 5 % de los bordes.
TITULO = {"vertical": (120, 310, 740, 440), "horizontal": (64, 90, 560, 540)}
RELLENO = 0.22  # el de cada bloque del título a los lados, en em


def elegir(escenas: list[dict]) -> int:
    """La escena de la portada: el gancho si enseña algo; si no, el giro con su foto o lo que se ve justo después."""
    giro = next((k for k, e in enumerate(escenas) if e["trato"] == "giro"), len(escenas) - 1)
    for k in (0, giro, *range(giro + 1, len(escenas)), *range(giro)):
        if escenas[k]["trato"] in CON_IMAGEN or (escenas[k]["trato"] == "giro" and escenas[k].get("material")):
            return k
    return 0


def renglones(titulo: str, tono: str, formato: str) -> tuple[list[str], int]:
    """El título partido en uno a tres renglones, grande y sin una palabra suelta en medio, y su letra en px."""
    _, _, an, al = TITULO[formato]
    palabras, em = titulo.split(), EM[de_escenas.VESTIDO[tono]["letra"][2]]
    mejor, nota = ([titulo], 0), 0.0
    for n in range(1, min(3, len(palabras)) + 1):
        for cortes in itertools.combinations(range(1, len(palabras)), n - 1):
            puntos = (0, *cortes, len(palabras))
            lineas = [" ".join(palabras[a:b]) for a, b in zip(puntos, puntos[1:])]
            letra = math.floor(min(an / (em * max(map(len, lineas)) + 2 * RELLENO), al / (n * 1.3), 200))
            # Entre dos tamaños parecidos gana el que deja los renglones más parejos.
            pareja = letra * (min(map(len, lineas)) / max(map(len, lineas))) ** 0.35
            if pareja > nota:
                mejor, nota = (lineas, letra), pareja
    return mejor


def imagen(e: dict, foto: Path | None, tono: str, formato: str, semilla: int, k: int) -> str:
    """Lo que se ve: la escena elegida, corrida a donde el título no llega."""
    w, h = MEDIDAS[formato]
    v = formato == "vertical"
    fondo = f'<div class="hn-fondo t-{tono}"></div>'
    if e["trato"] == "objeto":
        lado = 560 if v else 520
        x, y = (490 - lado / 2, 785) if v else (w - lado - 76, 96)
        lugar = f"left:{x:.0f}px;top:{y:.0f}px;width:{lado}px;height:{lado}px"
        if foto:
            return f'{fondo}<div class="hn-marco t-{tono}" style="{lugar}"><div class="hn-cam"{_foco(e)}><img src="{foto.as_uri()}"></div></div>'
        return f'{fondo}<div class="hn-objeto" style="{lugar}">{dibujos.objeto(e["dibujo"], tono)}</div>'
    if foto:
        return f'<div class="hn-cam"{_foco(e)}><img src="{foto.as_uri()}"></div>'
    # Se dibuja a la medida del video y se corre: en vertical, a la izquierda (a la derecha van los botones) y abajo.
    W, H = (w, h) if v else (1920, 1080)
    sitio = dibujos.lugar(e["dibujo"], W, H, tono, semilla + k, "l")
    quien, corre = "", ""
    if e["trato"] == "persona":
        pose = e.get("pose") or "espaldas"
        quien = dibujos.personas(de_escenas.vestidas(e), pose, W, H, tono)
        # En horizontal la persona pasa a la derecha, a contraluz de lo que haya en el lugar.
        corre = ("translate(0,-50px) scale(.82)" if pose == "pie" else "none") if v else f"translate({W * 0.42:.0f}px,0)"
    if quien and not v:
        sitio = f'<div style="position:absolute;inset:0;transform-origin:0 80%;transform:scale(1.15)">{sitio}</div>'
    marco = "translate(-50px,64px) scale(1.12)" if v else f"scale({w / W:.4f})"
    origen = "50% 50%" if v else "0 0"
    return (f'<div style="position:absolute;width:{W}px;height:{H}px;transform-origin:{origen};transform:{marco}">{sitio}'
            f'<div style="position:absolute;inset:0;transform-origin:50% 73.6%;transform:{corre or "none"}">{quien}</div></div>')


def _foco(e: dict) -> str:
    foco = (e.get("material") or [{}])[0].get("foco")
    return f' style="--hn-foco:{foco[0] * 100:.0f}% {foco[1] * 100:.0f}%"' if foco else ""


def pagina(datos: dict, k: int, foto: Path | None, formato: str, letras: Path) -> str:
    """El HTML de la portada: la escena `k` de `datos`, con su primera foto (o un cuadro de su clip) si la tiene."""
    w, h = MEDIDAS[formato]
    x, y, an, al = TITULO[formato]
    tono = datos["tono"]
    lineas, letra = renglones(str(datos["portada_titulo"]).strip(), tono, formato)
    # El último renglón, donde cae la promesa, va en el color de la historia.
    clases = [""] * (len(lineas) - 1) + [' class="fuerte"']
    bloques = "".join(f"<div><span{c}>{esc(t)}</span></div>" for c, t in zip(clases, lineas))
    css = de_escenas.css_del_tono(tono) + (AQUI.parent / "assets" / "escenas.css").read_text(encoding="utf-8")
    css = css.replace('url("fonts/', f'url("{letras.resolve().as_uri()}/')
    # Con la letra ya cargada, el título llena su sitio de verdad: `renglones` solo lo estima por carácter.
    llena = ("document.fonts.ready.then(()=>{const t=document.querySelector('.hn-titular'),b=[...t.children],an=Math.max(...b.map(x=>x.offsetWidth)),"
             f"al=b.reduce((s,x)=>s+x.offsetHeight,0);t.style.fontSize=Math.floor({letra}*Math.min({an}/an,{al}/al,1.3))+'px'}})")
    return (f'<!doctype html><meta charset="utf-8"><style>*{{margin:0;box-sizing:border-box}}body{{width:{w}px;height:{h}px;overflow:hidden;position:relative}}\n{css}</style>'
            f'<body>{imagen(datos["escenas"][k], foto, tono, formato, de_escenas.semilla_de(datos), k)}'
            f'<div class="hn-titular t-{tono}" style="left:{x}px;top:{y}px;height:{al}px;font-size:{letra}px;--hn-lado:{RELLENO}em">{bloques}</div><script>{llena}</script></body>')
