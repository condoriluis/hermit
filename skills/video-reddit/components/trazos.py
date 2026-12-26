"""trazos.py — las piezas con que se dibuja el mundo de una Historia narrada: formas de SVG con su luz y su sombra."""


def n(x: float) -> str:
    return f"{x:.1f}".rstrip("0").rstrip(".") if "." in f"{x:.1f}" else f"{x:.0f}"


def rect(x, y, w, h, color, r=0, op=None, extra=""):
    return (f'<rect x="{n(x)}" y="{n(y)}" width="{n(w)}" height="{n(h)}"' + (f' rx="{n(r)}"' if r else "") + f' fill="{color}"'
            + (f' opacity="{op}"' if op is not None else "") + f"{extra}/>")


def poli(puntos, color, op=None, extra=""):
    return (f'<polygon points="{" ".join(f"{n(x)},{n(y)}" for x, y in puntos)}" fill="{color}"' + (f' opacity="{op}"' if op is not None else "")
            + f"{extra}/>")


def circ(x, y, r, color, op=None, extra=""):
    return f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{color}"' + (f' opacity="{op}"' if op is not None else "") + f"{extra}/>"


def elip(x, y, rx, ry, color, op=None):
    return f'<ellipse cx="{n(x)}" cy="{n(y)}" rx="{n(rx)}" ry="{n(ry)}" fill="{color}"' + (f' opacity="{op}"' if op is not None else "") + "/>"


def forma(d, color, op=None, extra=""):
    return f'<path d="{d}" fill="{color}"' + (f' opacity="{op}"' if op is not None else "") + f"{extra}/>"


def linea(d, color, ancho, op=None, extra=""):
    return (f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{n(ancho)}" stroke-linecap="round" stroke-linejoin="round"'
            + (f' opacity="{op}"' if op is not None else "") + f"{extra}/>")


def grad(id, a, b, vertical=True, oa=1, ob=1):
    fin = 'x2="0" y2="1"' if vertical else 'x2="1" y2="0"'
    return (f'<linearGradient id="{id}" x1="0" y1="0" {fin}><stop offset="0" stop-color="{a}" stop-opacity="{oa}"/>'
            f'<stop offset="1" stop-color="{b}" stop-opacity="{ob}"/></linearGradient>')


def halo(id, color, fuerza=0.75):
    return (f'<radialGradient id="{id}"><stop offset="0" stop-color="{color}" stop-opacity="{fuerza}"/>'
            f'<stop offset=".45" stop-color="{color}" stop-opacity="{round(fuerza * 0.32, 3)}"/>'
            f'<stop offset="1" stop-color="{color}" stop-opacity="0"/></radialGradient>')


def grupo(dentro, id="", mover="", clase=""):
    return (f'<g{f" id={chr(34)}{id}{chr(34)}" if id else ""}{f" class={chr(34)}{clase}{chr(34)}" if clase else ""}'
            f'{f" transform={chr(34)}{mover}{chr(34)}" if mover else ""}>{dentro}</g>')


def svg(dentro, w, h, defs="", clase="nr-svg"):
    return (f'<svg class="{clase}" viewBox="0 0 {n(w)} {n(h)}" width="{n(w)}" height="{n(h)}" xmlns="http://www.w3.org/2000/svg">'
            + (f"<defs>{defs}</defs>" if defs else "") + f"{dentro}</svg>")
