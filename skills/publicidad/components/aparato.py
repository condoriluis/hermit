"""aparato.py — un teléfono o una ventana con cuerpo, que enseña las pantallas del cliente: se inclina, se acerca a lo que se
nombra, alguien lo toca y pasa a la siguiente.

El cuerpo es una capa y cada pantalla otra, encima y con la misma cámara: así cada una se cambia desde el Editor. Es un aparato
de nadie: sin marca, sin botones de tienda y sin barra de estado inventada.
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa planos.py
from rodaje import Rodaje, esc, marca_de  # noqa: E402

# Las poses de una pantalla a otra: giro de lado, de arriba, y tamaño.
POSES = ((-17, 7, 1.0), (13, 4, 1.05), (-8, 6, 1.0), (16, 5, 1.04))
FONDO_DE_CANTO = 4  # cuántas láminas hacen el grueso


def medidas(r: Rodaje, aparato: str) -> tuple[float, float, float, float, float]:
    """x, y del centro, ancho y alto de la pantalla, y su esquina."""
    if aparato == "navegador":
        return (540, 1010, 940, 640, 22) if r.V else (1380, 560, 960, 620, 22)
    return (540, 1130, 600, 1270, 74) if r.V else (1420, 556, 446, 940, 58)


def _marco(r: Rodaje, aparato: str) -> str:
    _, _, w, h, e = medidas(r, aparato)
    borde = 0 if aparato == "navegador" else 15
    canto = "".join(f'<i style="transform:translateZ({-6 * k}px);border-radius:{e + borde}px" class="an-canto{" an-canto-luz" if k in (1, FONDO_DE_CANTO) else ""}"></i>' for k in range(FONDO_DE_CANTO, 0, -1))
    barra = f'<div class="an-ventana"><b></b><b></b><b></b><span>{esc(r.marca.get("sitio") or "")}</span></div>' if aparato == "navegador" else ""
    return (f'<div class="an-cuerpo" style="left:{-borde}px;top:{-borde - (56 if barra else 0)}px;width:{w + 2 * borde}px;height:{h + 2 * borde + (56 if barra else 0)}px;border-radius:{e + borde}px">{canto}'
            f'<i class="an-frente" style="border-radius:{e + borde}px"></i>{barra}</div>')


def _tercera(r: Rodaje, aparato: str, dentro: str, i: str) -> str:
    x, y, w, h, _ = medidas(r, aparato)
    return f'<div class="an-escena3d"><div class="an-tel" id="{i}" style="left:{x - w / 2:.0f}px;top:{y - h / 2:.0f}px;width:{w}px;height:{h}px">{dentro}</div></div>'


def _pantalla(r: Rodaje, aparato: str, f: dict, i: str) -> str:
    _, _, w, h, e = medidas(r, aparato)
    alto = max(h, w / f["razon"])
    m = marca_de(f.get("hueco"))
    radio = f"{e}px" if aparato != "navegador" else f"0 0 {e}px {e}px"
    lleno = "height:100%;object-fit:cover" if w / f["razon"] < h else f"height:{alto:.0f}px"
    return (f'<div class="an-pantalla" style="border-radius:{radio}"><img id="{i}"{m} src="{esc(f["src"])}" style="width:100%;{lleno}">'
            f'<i class="an-vidrio"></i></div>')


def _pose(r: Rodaje, aparato: str, k: int, acerca=None) -> dict:
    ry, rx, s = POSES[k % len(POSES)]
    x = y = 0.0
    if acerca:
        cx, cy, w, h, _ = medidas(r, aparato)
        s = float(acerca[2]) if len(acerca) > 2 else 1.7
        va = (580, 1060) if r.V else (1330, 560)
        x, y = va[0] - cx - (acerca[0] - .5) * w * s, va[1] - cy - (acerca[1] - .5) * h * s
        if not r.V and aparato == "telefono":  # en horizontal no se mete bajo el titular
            x = max(x, 1000 + w * s / 2 - cx)
        ry, rx = ry * .45, rx * .5
    return {"rotationY": ry, "rotationX": rx, "scale": round(s, 3), "x": round(x, 1), "y": round(y, 1)}


def _corre(r: Rodaje, ids: list[str], pasos: list[tuple[float, dict]], fin: float) -> None:
    """La cámara por sus poses: llega a cada una con un gesto y, hasta la siguiente, sigue moviéndose apenas."""
    suave = lambda p, g: {**p, "rotationY": round(p["rotationY"] + g, 2), "scale": round(p["scale"] * 1.025, 3)}
    va = pasos[0][1]
    r.va(ids, va, va, 0.0, .001, transformPerspective=2300)
    for k, (t, pose) in enumerate(pasos):
        hasta = pasos[k + 1][0] if k + 1 < len(pasos) else fin
        llega = t
        if k:
            dura = min(.8, (hasta - t) * .6)
            r.va(ids, va, pose, t, dura, "power3.inOut")
            llega = t + dura
        ya = suave(pose, 5 if k % 2 == 0 else -5)
        r.va(ids, pose, ya, llega, max(.05, hasta - llega), "none")
        va = ya


def recorre(r: Rodaje, p: dict) -> None:
    aparato = p.get("aparato") or "telefono"
    r.fondo(r.plato(p["sitio"]))
    tel, ids = r.uid("tel"), []
    r.capa(_tercera(r, aparato, f'<div class="an-cae"></div>{_marco(r, aparato)}', tel), 6, "adorno")
    ids.append(tel)
    pasos = []
    lista = p["pantallas"]
    _, _, w, h, _ = medidas(r, aparato)
    for k, s in enumerate(lista):
        a, b = s["t"] if k else p["t0"], lista[k + 1]["t"] if k + 1 < len(lista) else p["t1"]
        f = p["fotos"]["pantallas"][k]
        i, img = r.uid("tel"), r.uid("pan")
        r.capa(_tercera(r, aparato, _pantalla(r, aparato, f, img), i), 7 + k, "material", f.get("hueco"), t0=a)
        ids.append(i)
        misma = k and f["src"] == p["fotos"]["pantallas"][k - 1]["src"]  # la misma pantalla otra vez: solo se mueve la cámara
        if k and not misma:
            r.va(img, {"yPercent": 26, "opacity": 0}, {"yPercent": 0, "opacity": 1}, a, .34, "power3.out")
        if s.get("desliza") and w / f["razon"] > h:
            r.va(img, {"y": 0}, {"y": -round((w / f["razon"] - h) * float(s["desliza"]))}, a + .5, max(.6, b - a - 1.1), "power2.inOut")
        ya = misma and s.get("acerca")
        pasos.append((a + (.12 if k and not ya else 0), _pose(r, aparato, p["n"] + k, ya or None)))
        if s.get("acerca") and not ya and b - a > 1.1:
            pasos.append((a + min(.9, (b - a) * .35), _pose(r, aparato, p["n"] + k, s["acerca"])))
        if s.get("toca"):
            en = b - .34 if k + 1 < len(lista) else a + (b - a) * .62
            j, dedo, onda = r.uid("tel"), r.uid("dedo"), r.uid("onda")
            x, y = s["toca"]
            r.capa(_tercera(r, aparato, f'<div class="an-dedo" id="{dedo}" style="left:{x * 100:.1f}%;top:{y * 100:.1f}%"></div><div class="an-onda" id="{onda}" style="left:{x * 100:.1f}%;top:{y * 100:.1f}%"></div>', j),
                   16, "adorno", t0=max(a, en - .75), t1=min(b + .3, p["t1"]))
            ids.append(j)
            r.va(dedo, {"x": 130, "y": 190, "opacity": 0}, {"x": 0, "y": 0, "opacity": 1}, en - .75, .55, "power3.out")
            r.va(dedo, {"scale": 1}, {"scale": .72}, en - .16, .14, "power2.in")
            r.va(dedo, {"scale": .72}, {"scale": 1}, en, .2, "power2.out")
            r.va(onda, {"scale": .2, "opacity": .85}, {"scale": 2.3, "opacity": 0}, en, .55, "power2.out")
            r.suena(en, "toque", .5)
    _corre(r, ids, pasos, p["t1"] + .5)
    if r.V:
        _bajo_el_titular(r, p, pasos, h)


def _bajo_el_titular(r: Rodaje, p: dict, pasos: list[tuple[float, dict]], alto: float) -> None:
    """Al acercarse a lo de abajo, la pantalla sube hasta el titular: mientras está ahí, se deshace antes de llegar a él."""
    cy = medidas(r, p.get("aparato") or "telefono")[1]
    sube = [cy + pose["y"] - alto * pose["scale"] / 2 < 330 for _, pose in pasos]
    f, i = r.t["fondo"], r.uid("velo")
    if not any(sube):
        return
    r.capa(f'<div class="an-todo" id="{i}" style="opacity:0;background:linear-gradient(to bottom,{f} 0%,{f} 23%,{f}00 33%)"></div>', 14, "velo")
    antes = False
    for (t, _), va in zip(pasos, sube):
        if va != antes:
            r.va(i, {"opacity": int(antes)}, {"opacity": int(va)}, t + (.1 if va else .25), .4, "sine.inOut")
        antes = va


def quieto(r: Rodaje, p: dict, f: dict) -> None:
    """El aparato de fondo de una lista o de la firma: una pantalla, girando apenas."""
    aparato = p.get("aparato") or "telefono"
    r.fondo(r.plato(p["sitio"]))
    a, b = r.uid("tel"), r.uid("tel")
    r.capa(_tercera(r, aparato, f'<div class="an-cae"></div>{_marco(r, aparato)}', a), 6, "adorno")
    r.capa(_tercera(r, aparato, _pantalla(r, aparato, f, r.uid("pan")), b), 7, "material", f.get("hueco"))
    pose = _pose(r, aparato, p["n"])
    if p["ve"] == "cierre" and r.V:
        pose = {**pose, "scale": .52 if aparato == "telefono" else .85, "y": -300 if aparato == "telefono" else -200}  # encima de la llamada
    _corre(r, [a, b], [(p["t0"], pose)], p["t1"] + .5)
