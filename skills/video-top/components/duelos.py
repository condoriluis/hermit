"""duelos.py — un duelo, que es una historia: cómo empieza (`duelo`) y cómo se decide (`gana`).

Ninguno de los dos se cuenta igual dos veces en el mismo top. Al abrir, sus fotos llenan el cuadro y se parten de otra manera
en cada duelo. Al decidirse, los dos están dibujados a la misma escala y la cámara sigue al que llega más lejos: uno pasa al
otro, uno sale de detrás del otro y, en el último, la cámara lo acompaña hasta que se acaba, se aleja para verlo entero y queda
su foto. Si lo que se mide no es un largo ni un alto (`criterio.eje`), corren sus fotos, cada una tan larga como su valor.
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa puestos.py
sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
from comp import fr  # noqa: E402
from cuerpo import Taller  # noqa: E402
from formas import dibujada  # noqa: E402
from ranking import numero, valor_de  # noqa: E402

# En vertical, donde empieza lo que va al pie: entre los subtítulos y la franja de los botones.
PIE = 1460

CUADRO = 1 / 30


# ------------------------------------------------------------------------------------------------------------------ cómo empieza


def duelo(o, srcs: list, extra: dict) -> None:
    """Dos frente a frente, a todo el cuadro. Cuál gana no se sabe todavía: aquí no hay números."""
    o.suelo()
    n, ultimo = extra["duelo"]
    como = "cara" if ultimo else ("partido", "llega")[n % 2]
    quedan = list(zip(srcs, extra["huecos"]))
    entran = o.compas([o.tabla[x]["nombre"] for x in o.m["duelo"]], 0.2, 0.3, suena=False)
    W, H = o.ancho, o.alto
    # Cada foto: su corte (de 0 a 1), de dónde entra y el sitio de su nombre; y dónde se tocan las dos.
    if o.v:
        corte, de, nom, junta, foco = {
            "partido": (([(0, 0), (1, 0), (1, 0.36), (0, 0.44)], [(0, 0.44), (1, 0.36), (1, 1), (0, 1)]), ("x", "x"), ((80, 540, 920, 130), (80, PIE + 15, 920, 130)), (540, 770), (0.5, 0.4)),
            "llega": (([(0, 0), (1, 0), (1, 1), (0, 1)], [(0, 0.5), (1, 0.44), (1, 1), (0, 1)]), ("", "y"), ((80, 330, 920, 130), (80, PIE + 15, 920, 130)), (540, 905), (0.5, 0.4)),
            "cara": (([(0, 0), (0.54, 0), (0.46, 1), (0, 1)], [(0.54, 0), (1, 0), (1, 1), (0.46, 1)]), ("y", "y"), ((60, 330, 640, 130), (380, PIE + 15, 640, 130)), (540, 800), (0.5, 0.4)),
        }[como]
    else:
        corte, de, nom, junta, foco = {
            "partido": (([(0, 0), (0.55, 0), (0.45, 1), (0, 1)], [(0.55, 0), (1, 0), (1, 1), (0.45, 1)]), ("x", "x"), ((100, 700, 740, 170), (1080, 700, 740, 170)), (960, 440), (0.5, 0.5)),
            "llega": (([(0, 0), (1, 0), (1, 1), (0, 1)], [(0.36, 0), (1, 0), (1, 1), (0.7, 1)]), ("", "x"), ((100, 700, 820, 170), (1080, 90, 740, 170)), (990, 420), (0.5, 0.5)),
            "cara": (([(0, 0), (1, 0), (1, 0.46), (0, 0.54)], [(0, 0.54), (1, 0.46), (1, 1), (0, 1)]), ("x", "x"), ((100, 300, 1100, 150), (720, 720, 1100, 150)), (960, 540), (0.5, 0.42)),
        }[como]
    arcade = o.nombre_mundo == "arcade"
    for j, p in enumerate(o.tabla[x] for x in o.m["duelo"]):
        src, hueco = quedan.pop(0) if p.get("foto") else (None, None)
        i, poli = o.c.uid("mitad"), ",".join(f"{a * 100:.1f}% {b * 100:.1f}%" for a, b in corte[j])
        # Su mitad de la foto se centra en su mitad del cuadro.
        xs, ys = [a for a, _ in corte[j]], [b for _, b in corte[j]]
        x0, x1, y0, y1 = min(xs) * W, max(xs) * W, min(ys) * H, max(ys) * H
        if o.v and como == "llega":
            # Lo que importa queda lejos del filo y encima del subtítulo; lo que sobra de la foto lo tapa el corte.
            y0 = -250 if j == 0 else y0 - 155
        sitio = f"position:absolute;left:{x0:.0f}px;top:{y0:.0f}px;width:{x1 - x0:.0f}px;height:{y1 - y0:.0f}px"
        if src:
            suyo = (o.encuadre(p, src, x1 - x0, y1 - y0, (0.5, foco[1]))[0], foco[1]) if o.v else foco
            img, im = o.imagen(src, suyo, hueco)
            dentro = f'<div class="pst-media-foto" style="{sitio}">{img}</div>'
            o.camara(f"#{im}", *((1.05, 1.18) if j else (1.18, 1.06)), x=(-1) ** j * 24)
        else:
            w, h = x1 - x0, y1 - y0
            dentro = f'<div class="pst-media-foto pst-media-sola" style="{sitio}">{o.svg(o.figura(dibujada(p), w * 0.14, h * 0.14, w * 0.72, h * 0.6, "pst-dos" if j else "pst-uno"), w, h)}</div>'
        o.capa(f'<div class="pst-mitad" id="{i}" style="clip-path:polygon({poli})">{dentro}</div>',
                      1 + j, "material" if src else "adorno", hueco=hueco)
        if de[j]:
            lejos = (-1 if j == 0 else 1) * (W if de[j] == "x" else H)
            o.a_(f"#{i}", f"{de[j]}:{lejos:.0f}", f"{de[j]}:0", o.entra * 0.4 + (0.35 if como == "llega" else 0), 0.55, "steps(7)" if arcade else "expo.out")
        # El nombre, en su placa: se lee sobre cualquier foto, y la foto no necesita velo.
        html, it = o.el(f"pst-nombre pst-lado-{j}", p["nombre"], {"cartel": 128, "plano": 136, "arcade": 70}.get(o.nombre_mundo, 104 if o.v else 88), nom[j][2] - 60, 1 if o.v or como == "cara" or len(p["nombre"]) <= 16 else 2,
                        titulo=True, minima=52)
        o.bloque(html, nom[j], 6, "puesto", alinea="flex-end" if j and (not o.v or como == "cara") else "flex-start", justo="flex-end", clase="pst-en-duelo")
        o.salen([it], entran[j])
    # El filo que los separa.
    borde = [q for q in corte[1] if q in corte[0]] or corte[1][:2] if como != "llega" else (corte[1][:2] if o.v else [corte[1][0], corte[1][3]])
    filo = o.c.uid("filo")
    (ax, ay), (bx, by) = borde[0], borde[1]
    o.capa(f'<div class="pst-dibujo">{o.svg(f"""<path class="pst-junta-duelo" id="{filo}" pathLength="1" d="M{ax * W:.0f} {ay * H:.0f}L{bx * W:.0f} {by * H:.0f}"/>""", W, H)}</div>', 3)
    o.traza(filo, 0.45 if como == "llega" else 0.25, 0.4)
    o.marcador(True)
    contra, i = o.el("pst-contra", o.fijos["contra"], 64, 320, 1, titulo=True)
    o.bloque(contra, (junta[0] - 170, junta[1] - 60, 340, 120), 7, "texto", alinea="center", justo="center")
    o.a_(f"#{i}", "scale:2.2,opacity:0", "scale:1,opacity:1", o.entra + min(entran) + 0.45, 0.26, "power4.in")
    o.suena(min(entran) + 0.65, "golpe", 0.45)


# ---------------------------------------------------------------------------------------------------------------- cómo se decide


def _fondo(o, extra: dict, n: int, t: float | None = None, caja=None, claro: bool = False, arriba: float = 0) -> str:
    """El lugar de uno de los dos, lejos y desenfocado; con `t`, aparece ahí. `claro`: la foto como es, sin velo;
    `arriba`: además, nítida en lo alto del cuadro, hasta ahí."""
    src, hueco = extra["lugares"].get(n, (None, None))
    if not src:
        return ""
    img, i = o.imagen(src, (0.5, 0.5), hueco)
    capa = o.capa(f'<div class="pst-lugar pst-lejos{" pst-de-triunfo" if claro else ""}{" pst-de-pie" if o.v else ""}">{img}<div class="pst-velo-lugar"></div></div>', 0, "material", caja, hueco)
    o.camara(f"#{i}", 1.04 if claro else 1.1, 1.14 if claro else 1.2, x=18)
    if arriba:
        # En vertical, lo que sobra de alto es de la foto: nítida arriba, y se pierde en el suelo donde está el dibujo.
        img, i = o.imagen(src, _bajo_las_marcas(o, o.tabla[n], src, arriba), hueco)
        foto = o.capa(f'<div class="pst-lugar pst-asoma">{img}</div>', 1, "material", (0, 0, o.ancho, arriba), hueco)
        o.camara(f"#{i}", 1.02, 1.1, x=10)
        if t is not None:
            o.a_(f"#{foto} .pst-lugar", "opacity:0", "opacity:1", t, 0.35, "power1.inOut")
    if t is not None:
        o.a_(f"#{capa} .pst-lugar", "opacity:0", "opacity:1", t, 0.5 if not claro else 0.35, "power1.inOut")
    return capa


def _bajo_las_marcas(o, p: dict, src: str, alto: float) -> tuple[float, float]:
    """El encuadre de la foto de lo alto: baja todo lo que puede sin perder lo suyo, para que las marcas caigan en el cielo."""
    x = o.encuadre(p, src, o.ancho, alto, (0.5, 0.5))[0]
    total = max(alto, o.ancho / o.proporcion(src))
    sobra = total - alto
    if sobra < 1:
        return x, 0.0
    corre = p["foco"][1] * total - alto * 0.55 if p.get("foco") else sobra / 2 - alto * 0.16
    return x, max(0.0, min(1.0, corre / sobra))


def _tapa(o, t: Taller, x: float, w: float, alto: float) -> tuple[str, str]:
    """Una ventana que se abre de izquierda a derecha: (su clip, el id de su rectángulo)."""
    c, r = o.c.uid("cp"), o.c.uid("abre")
    t.dentro.append(f'<clipPath id="{c}"><rect id="{r}" x="{x:.0f}" y="{-alto:.0f}" width="{w:.0f}" height="{2 * alto:.0f}"/></clipPath>')
    return c, r


def _regla(k: float, valor: float, x0: float, y: float) -> str:
    """Una regla a escala, a tramos claros y oscuros."""
    paso = next(p for p in sorted(m * 10 ** e for e in range(-3, 9) for m in (1, 2, 5)) if valor / p <= 14)
    n = int(valor / paso) + 1
    return "".join(f'<rect class="{"pst-tramo-a" if j % 2 else "pst-tramo-b"}" x="{x0 + paso * k * j:.1f}" y="{y:.0f}" width="{min(paso, valor - paso * j) * k:.1f}" height="12"/>'
                   for j in range(n) if valor > paso * j)


def _material(p: dict, gano: bool) -> str:
    return p.get("material") or ("acento" if gano else "otro")


def _placas(o, par: list[dict], sitios: list, gana: int) -> None:
    """El nombre de cada uno, desde el principio, y su valor, cuando se dice."""
    for p, t, (x, y, w, h) in zip(par, o.dicen, sitios):
        nom, i1 = o.el("pst-nombre", p["nombre"], {"cartel": 104, "plano": 110, "arcade": 56}.get(o.nombre_mundo, 80), w * (0.62 if not o.v else 0.6), 1, titulo=True, minima=48)
        val, i2 = o.el("pst-valor", valor_de(o.datos, p), {"cartel": 104, "plano": 110}.get(o.nombre_mundo, 88), w * 0.36, 1, titulo=o.nombre_mundo in ("cartel", "plano"), minima=56)
        o.bloque(nom + val, (x, y, w, h), 6, "puesto", alinea="baseline", justo="flex-start", clase="pst-resultado pst-en-fila" + (" pst-gano" if p["puesto"] == gana else ""))
        o.salen([i1], 0.02)
        o.salen([i2], t + 0.05, y=0)


def _sello(o, t: float, caja, alinea: str = "flex-end") -> None:
    es_menor = o.datos["criterio"].get("orden") == "menor" and not o.datos["criterio"].get("fecha")
    html, i = o.el("pst-sello-gana", o.fijos["gana_menor" if es_menor else "gana"], 84, 460, 1, titulo=True)
    o.bloque(html, caja, 7, "texto", alinea=alinea, justo="center")
    o.a_(f"#{i}", "scale:2.4,rotation:-10,opacity:0", "scale:1,rotation:-4,opacity:1", o.entra + t, 0.24, "power4.in")
    o.suena(t - 0.8, "riser_1", 0.16)
    o.suena(t + 0.2, "golpe", 0.6)


def gana(o, srcs: list, extra: dict) -> None:
    """El resultado, a escala: se ve quién llega más lejos antes de que lo diga el sello."""
    par = [o.tabla[x] for x in o.suyos]
    # Cada uno corre cuando se dice su valor, y al final, quién gana.
    corren = o.compas([valor_de(o.datos, p) for p in par], 0.1, min(1.2, o.dura * 0.25), suena=False)
    # El primero ya se dibuja al nombrarlo: su valor llega después.
    o.dicen = list(corren)
    corren[0] = max(0.1, min(corren[0], o.dicho(par[0]["nombre"], corren[0])))
    ultima = max(0.4, o.dura - o.entra - 0.7)
    sella = max(o.dicho(["gana", "wins"], max(corren) + 1.6), min(max(corren) + 1.2, ultima))
    n, ultimo = extra["duelo"]
    if ultimo:  # que se vea entero antes de la foto, aunque la voz ya lo haya dicho
        sella = max(sella, min(max(corren) + 3.2, o.dura - o.entra - 1.5))
    o.suelo()
    chico, grande = sorted(par, key=lambda p: p["valor"])
    eje = o.datos["criterio"].get("eje")
    if eje == "largo":
        (_hasta_el_final if ultimo else (_la_par, _por_detras)[n % 2])(o, extra, par, chico, grande, corren, sella)
    elif eje == "alto":
        _de_pie(o, extra, par, chico, grande, corren, sella)
    else:
        _tiras(o, extra, par, chico, grande, corren, sella)
    if ultimo:
        _se_queda(o, extra, sella)
    o.marcador(True)


def _se_queda(o, extra: dict, sella: float) -> None:
    """El último duelo acaba en la foto del que gana, a todo el cuadro, con su valor."""
    p = o.tabla[o.m["gana"]]
    # La foto espera a que se vea entero lo que ganó, pero le queda tiempo de mirarla.
    t = min(o.entra + sella + 0.15, o.dura - 1.3)
    if not extra["lugares"].get(p["puesto"]) or t < o.entra + 0.8:
        return _sello(o, sella, (80, 1180, 920, 120) if o.v else (1300, 760, 520, 130))
    z = o.z
    o.z += 6  # por encima de lo demás del momento, y por debajo del nombre, del sello y de lo que pasa después: lleva dos capas
    _fondo(o, extra, p["puesto"], t, claro=not o.v, arriba=960 if o.v else 0)
    o.z = z
    nom, i1 = o.el("pst-nombre", p["nombre"], {"arcade": 74}.get(o.nombre_mundo, 116), 840 if o.v else 1200, 1, titulo=True, minima=52)
    val, i2 = o.el("pst-valor", valor_de(o.datos, p), {"cartel": 300, "plano": 310, "arcade": 170}.get(o.nombre_mundo, 230), 840 if o.v else 1200, 1, titulo=True, minima=90)
    o.bloque(nom + val, (80, 880, 920, 390) if o.v else (100, 480, 1300, 420), 7, "puesto", justo="flex-end", clase="pst-resultado pst-gano pst-triunfo")
    o.salen([i1, i2], t - o.entra + 0.1, 0.12)
    o.suena(t - o.entra - 0.6, "riser_1", 0.2)
    o.suena(t - o.entra + 0.1, "golpe", 0.6)
    _sello(o, t - o.entra + 0.45, (560, 180, 440, 130) if o.v else (1300, 130, 520, 140))


def _cota(o, x0: float, x1: float, y: float, i: str) -> str:
    return f'<path class="pst-cota pst-de-mas" id="{i}" pathLength="1" d="M{x0:.0f} {y:.0f}H{x1:.0f}M{x0:.0f} {y - 22:.0f}v44M{x1:.0f} {y - 22:.0f}v44"/>'


def _de_mas(o, chico: dict, grande: dict, x0: float, x1: float, y: float, t: float) -> None:
    """Cuánto le saca: la diferencia, sobre su tramo."""
    u = o.datos["criterio"].get("unidad") or ""
    html, i = o.el("pst-medida pst-ventaja", f"+{numero(round(grande['valor'] - chico['valor'], 2))} {u}".strip(), 84, 420, 1)
    x = min(max((x0 + x1) / 2 - 210, 40), o.ancho - 460)
    o.bloque(html, (x, y, 420, 110), 6, "texto", alinea="center", justo="center", clase="pst-rotulos")
    o.salen([i], t, y=20)


def _la_par(o, extra: dict, par, chico, grande, corren, sella) -> None:
    """Cada uno en su mitad, en su lugar, y salen de la misma orilla: el corto se para, y el otro pasa la raya y sigue."""
    W, H = o.ancho, o.alto
    mitad = 700 if o.v else 480
    x0, largo = (36, 1008) if o.v else (100, 1720)
    # Lo que queda para el dibujo debajo de su nombre: el más alto de los dos manda en la escala de ambos.
    pisos = (610, 550) if o.v else (420, 460)
    hueco = (230, 380) if o.v else (225, 330)
    k = min([largo / grande["valor"], *(h * dibujada(p).ancho / dibujada(p).alto / p["valor"] for p, h in zip(par, hueco))])
    x0 += (largo - grande["valor"] * k) / 2
    fin = x0 + chico["valor"] * k
    llega = o.entra + max(corren) + 1.25
    # En vertical empieza de cerca, en la orilla, hasta que el corto llena el ancho; y se aleja con el largo.
    cerca = max(1.0, min(1.7, largo / (chico["valor"] * k) * 0.97)) if o.v else 1.0
    placas = [(80, y, 920, 120) for y in (225, 725)] if o.v else [(100, 104, 1100, 100), (100, mitad + 14, 1100, 110)]
    pie_de_placa = [y + h + 12 for _, y, _, h in placas]
    for j, p in enumerate(par):
        y0, alto_ = mitad * j, (H - mitad) if j else mitad
        _fondo(o, extra, p["puesto"], caja=(0, y0, W, alto_))
        t, piso = Taller(o.c.uid, o.datos["aspecto"]), pisos[j]
        f, w = dibujada(p), p["valor"] * k
        alto, i = w * f.alto / f.ancho, o.c.uid("dib")
        cp, abre = _tapa(o, t, x0 - 60, w + 90, H)
        dib = f'<path class="pst-piso" d="M0 {piso:.0f}H{W}"/><g clip-path="url(#{cp})">{t.pieza(f, (x0, piso - alto, w, alto), _material(p, p is grande), i)}{_regla(k, p["valor"], x0, piso + 14)}</g>'
        ic, raya = o.c.uid("cota"), o.c.uid("raya")
        if p is grande:
            dib += _cota(o, fin, x0 + w, piso - alto - 28, ic)
        # Donde se acabó el corto, en las dos mitades.
        # No sube hasta los renglones de los nombres, ni de cerca.
        techo = piso - (piso - (pie_de_placa[j] - y0)) / cerca
        dib += f'<path class="pst-fin" id="{raya}" d="M{fin:.0f} {max(techo, piso - alto - 30):.0f}V{piso if j else mitad:.0f}"/>'
        o.a_(f"#{raya}", "opacity:0", "opacity:0.8", o.entra + corren[par.index(chico)] + 0.8, 0.2, "none")
        if cerca > 1:
            cam = o.c.uid("cam")
            dib = f'<g id="{cam}">{dib}</g>'
            o.a_(f"#{cam}", f'scale:{cerca:.3f},svgOrigin:"{x0:.0f} {piso}"', "scale:1", llega - 1.0, 0.9, "steps(10)" if o.nombre_mundo == "arcade" else "power2.inOut")
        o.pinta(t, dib, (0, y0, W, alto_), 2)
        o.a_(f"#{abre}", f'scaleX:0.02,svgOrigin:"{x0 - 60:.0f} 0"', "scaleX:1", o.entra + corren[j], 0.9 if p is chico else 1.25, "steps(12)" if o.nombre_mundo == "arcade" else "power2.inOut")
        o.suena(corren[j], "swish_1", 0.16)
        if p is grande:
            o.traza(ic, llega - o.entra, 0.3)
            _de_mas(o, chico, grande, fin, x0 + w, y0 + piso - alto - 28 - 112 * (1 if o.v else 1.05), llega - o.entra)
        else:  # el que pierde se queda atrás
            o.a_(f"#{i}", "opacity:1", "opacity:0.45", o.entra + sella, 0.4, "none")
    _placas(o, par, placas, grande["puesto"])
    linea = o.c.uid("linea")
    o.capa(f'<div class="pst-dibujo">{o.svg(f"""<path class="pst-junta-duelo" id="{linea}" pathLength="1" d="M0 {mitad:.0f}H{W}"/>""", W, H)}</div>', 3)
    o.traza(linea, 0, 0.5)
    arriba = o.m["gana"] == par[0]["puesto"]
    _sello(o, sella, (620, 520 if arriba else 1140, 420, 110) if o.v else (1380, 250 if arriba else mitad + 280, 440, 130))


def _por_detras(o, extra: dict, par, chico, grande, corren, sella) -> None:
    """El que venía ganando está solo y llena el cuadro; el otro sale de detrás, más largo, y el primero se hunde."""
    W, H = o.ancho, o.alto
    x0, largo = (60, 960) if o.v else (90, 1740)
    piso = 1150 if o.v else 760
    primero, segundo = par
    k = largo / grande["valor"]
    lejos = grande["valor"] / primero["valor"] * 0.96
    alta = 640 if o.v else 0
    _fondo(o, extra, primero["puesto"], arriba=alta)
    _fondo(o, extra, grande["puesto"], o.entra + sella, arriba=alta)
    t, cam = Taller(o.c.uid, o.datos["aspecto"]), o.c.uid("cam")
    partes = {}
    for p, dy in ((segundo, 0), (primero, 46)):
        f, w, i = dibujada(p), p["valor"] * k, o.c.uid("dib")
        alto = w * f.alto / f.ancho
        dib = t.pieza(f, (x0, piso + dy - alto, w, alto), _material(p, p is grande), i)
        if p is segundo:
            cp, abre = _tapa(o, t, x0 - 60, w + 120, H)
            dib = f'<g clip-path="url(#{cp})">{dib}</g>'
            o.a_(f"#{abre}", f'scaleX:0.02,svgOrigin:"{x0 - 60} 0"', "scaleX:1", o.entra + corren[1] + 0.3, 1.2, "steps(12)" if o.nombre_mundo == "arcade" else "power2.inOut")
        partes[p["puesto"]] = (dib, i, alto)
    ic = o.c.uid("cota")
    y_cota = piso - partes[grande["puesto"]][2] - 40
    dib = (f'<g id="{cam}">{partes[segundo["puesto"]][0]}<path class="pst-piso" d="M{-W} {piso}H{3 * W}"/>{partes[primero["puesto"]][0]}{_regla(k, grande["valor"], x0, piso + 74)}'
           f'{_cota(o, x0 + chico["valor"] * k, x0 + grande["valor"] * k, y_cota, ic)}</g>')
    o.pinta(t, dib, (0, 0, W, H), 2)
    _, i1, alto1 = partes[primero["puesto"]]
    o.a_(f"#{i1}", f"y:{alto1 * 0.5:.0f},opacity:0", "y:0,opacity:1", o.entra * 0.5, 0.5)
    aleja = o.entra + max(0.0, corren[1] - 0.35)
    # En vertical, si hay tiempo, empieza de cerca sobre sus pilares y se abre hasta verlo de orilla a orilla.
    pilares = o.v and corren[1] > corren[0] + 1.6
    o.a_(f"#{cam}", f'scale:{lejos:.3f},svgOrigin:"{x0} {piso}"', "scale:1" + (",immediateRender:false" if pilares else ""), aleja, 1.1, "steps(10)" if o.nombre_mundo == "arcade" else "power3.inOut")
    if pilares:
        o.c.at(f'tl.fromTo("#{cam}",{{scale:{lejos * 1.9:.3f},svgOrigin:"{x0} {piso}"}},{{scale:{lejos:.3f},duration:{corren[0] + 1.1 - 0.2:.4f},ease:"{"steps(12)" if o.nombre_mundo == "arcade" else "power2.inOut"}"}},{fr(o.t0 + o.entra + 0.2):.4f});')
    o.suena(corren[1] - 0.1, "riser_1", 0.12)
    o.traza(ic, corren[1] + 1.35, 0.35)
    _de_mas(o, chico, grande, x0 + chico["valor"] * k, x0 + grande["valor"] * k, y_cota - (106 if o.v else 130), corren[1] + 1.35)
    # El que pierde se va para abajo, con su peso.
    _, ip, altop = partes[chico["puesto"]]
    o.c.at(f'tl.fromTo("#{ip}",{{y:0,rotation:0,opacity:1,svgOrigin:"{x0} {piso}"}},{{y:{altop * 0.8 + 90:.0f},rotation:5,opacity:0,duration:0.8,ease:"power2.in",immediateRender:false}},{fr(o.t0 + o.entra + sella + 0.05):.4f});')
    y = 590 if o.v else 130
    _placas(o, par, [(x0 + 20 if o.v else 100, y, 920, 120), (x0 + 20 if o.v else 100, y + 108, 920, 120)] if o.v else [(100, y, 1000, 120), (100, y + 125, 1000, 120)], grande["puesto"])
    _sello(o, sella, (560, 180, 440, 120) if o.v else (1300, 130, 520, 140))


def _hasta_el_final(o, extra: dict, par, chico, grande, corren, sella) -> None:
    """La cámara va con la punta del largo: pasa por donde se acabó el otro, sigue hasta su final y se aleja para verlo entero."""
    W, H = o.ancho, o.alto
    x0, largo = (60, 960) if o.v else (90, 1740)
    piso = 1070 if o.v else 640
    k = largo / grande["valor"]
    f = {p["puesto"]: dibujada(p) for p in par}
    w = {p["puesto"]: p["valor"] * k for p in par}
    alto = {n: w[n] * f[n].alto / f[n].ancho for n in w}
    # De cerca, el corto llena el cuadro; ahí el suelo baja, para que quepa lo alto.
    lejos = min(largo / w[chico["puesto"]] * 0.97, 560 / max(alto.values())) if not o.v else largo / w[chico["puesto"]] * 0.97
    _fondo(o, extra, chico["puesto"], arriba=640 if o.v else 0)
    t, cam = Taller(o.c.uid, o.datos["aspecto"]), o.c.uid("cam")
    baja = 190 if o.v else 210
    dib, y_chico = "", piso + baja
    ids = {}
    for p in (grande, chico):
        n = p["puesto"]
        ids[n] = o.c.uid("dib")
        y = y_chico if p is chico else piso
        pieza = t.pieza(f[n], (x0, y - alto[n], w[n], alto[n]), _material(p, p is grande), ids[n])
        cp, abre = _tapa(o, t, x0 - 60, w[n] + 120, 2 * H)
        pieza = f'<g clip-path="url(#{cp})">{pieza}</g>'
        if p is chico:
            # Los dos en el mismo suelo; al salir el largo, el corto se hunde del todo, y vuelve a su renglón cuando se ven enteros.
            ids["baja"] = o.c.uid("baja")
            pieza = f'<g id="{ids["baja"]}">{pieza}{_regla(k, p["valor"], x0, y + 16)}</g>'
        dib += pieza
        ids[f"{n}-abre"] = abre
    fin = x0 + w[chico["puesto"]]
    # La raya llega a lo alto del largo, sin subir a los renglones de los nombres: ni de cerca ni entero.
    y, suelo = 640 if o.v else 96, 1220 if o.v else 820
    pie = y + (234 if o.v else 120) + 12
    techo = max(piso - alto[grande["puesto"]] - 70, pie, piso - (suelo - pie) / lejos)
    marca = f'<path class="pst-fin" d="M{fin:.0f} {y_chico + 30:.0f}V{techo:.0f}"/>'
    dib = f'<g id="{cam}">{marca}{dib}{_regla(k, grande["valor"], x0, piso + 16)}</g>'
    o.pinta(t, dib, (0, 0, W, H), 2)
    tc, tg = (corren[par.index(p)] for p in (chico, grande))
    pasos = "steps(14)" if o.nombre_mundo == "arcade" else None
    o.a_("#" + ids[str(chico["puesto"]) + "-abre"], f'scaleX:0.02,svgOrigin:"{x0 - 60} 0"', "scaleX:1", o.entra + tc, 0.9, pasos or "power2.inOut")
    # La punta corre con la cámara detrás; después, todo entero.
    corre = max(1.0, min(2.6, sella - tg - 1.1))
    o.a_(f'#{ids["baja"]}', f"y:{-baja},opacity:1", f"y:{H / lejos:.0f},opacity:0", o.entra + tg - 0.1, 0.5, pasos or "power2.in")
    o.a_("#" + ids[str(grande["puesto"]) + "-abre"], f'scaleX:0.02,svgOrigin:"{x0 - 60} 0"', "scaleX:1", o.entra + tg, corre, pasos or "power1.inOut")
    punta = x0 + w[grande["puesto"]]
    # Con el cuadro acercado `lejos` veces, cuánto hay que correrlo para que la punta se vea.
    ve = lambda x, z: min(0.0, W * 0.86 - x * z)
    b, oy = ve(punta, lejos), suelo - piso * lejos
    ini, fin_t = o.t0 + o.entra + tg + corre * 0.22, corre * 0.78
    o.c.at(f'tl.fromTo("#{cam}",{{scale:{lejos:.3f},x:0,y:{oy:.0f},svgOrigin:"0 0"}},{{scale:{lejos:.3f},x:{b:.0f},y:{oy:.0f},duration:{fin_t:.4f},ease:"{pasos or "power1.inOut"}"}},{fr(ini):.4f});')
    o.c.at(f'tl.fromTo("#{cam}",{{scale:{lejos:.3f},x:{b:.0f},y:{oy:.0f}}},{{scale:1,x:0,y:0,duration:0.9,ease:"{pasos or "power3.inOut"}",immediateRender:false}},{fr(ini + fin_t + 0.1):.4f});')
    o.c.at(f'tl.fromTo("#{ids["baja"]}",{{y:60,opacity:0}},{{y:0,opacity:0.8,duration:0.5,ease:"power2.out",immediateRender:false}},{fr(ini + fin_t + 0.45):.4f});')
    o.suena(tc, "swish_1", 0.16)
    o.suena(tg, "riser_1", 0.22)
    _placas(o, par, [(80, y, 920, 120), (80, y + 114, 920, 120)] if o.v else [(100, y, 840, 120), (980, y, 840, 120)], grande["puesto"])


def _de_pie(o, extra: dict, par, chico, grande, corren, sella) -> None:
    """Dos cosas altas: el primero llena el cuadro de arriba abajo; el otro crece a su lado y la cámara sube con él."""
    W, H = o.ancho, o.alto
    piso, techo = (1240, 330) if o.v else (900, 150)
    k = (piso - techo) / grande["valor"]
    lejos = grande["valor"] / par[0]["valor"] * 0.94
    _fondo(o, extra, par[0]["puesto"])
    _fondo(o, extra, grande["puesto"], o.entra + sella)
    t, cam = Taller(o.c.uid, o.datos["aspecto"]), o.c.uid("cam")
    centros = (300, 780) if o.v else (760, 1240)
    dib, ids = "", {}
    for p, cx, t_ in zip(par, centros, corren):
        f, n = dibujada(p), p["puesto"]
        alto = p["valor"] * k
        w = min(alto * f.ancho / f.alto, 440)
        ids[n] = o.c.uid("dib")
        dib += t.contorno(f, (cx - w / 2, piso - alto, w, alto)) + t.pieza(f, (cx - w / 2, piso - alto, w, alto), _material(p, p is grande), ids[n])
        o.a_(f"#{ids[n]}", f'scaleY:0.03,svgOrigin:"{cx} {piso}"', "scaleY:1", o.entra + t_, 1.0, "steps(10)" if o.nombre_mundo == "arcade" else "power3.inOut")
        o.suena(t_, "swish_1", 0.16)
    y = piso - chico["valor"] * k
    ic = o.c.uid("cota")
    xg = centros[par.index(grande)] + (-1 if par.index(grande) else 1) * 210
    dib += f'<path class="pst-fin" d="M{-W} {y:.0f}H{2 * W}"/><path class="pst-piso" d="M{-W} {piso}H{2 * W}"/><path class="pst-cota pst-de-mas" id="{ic}" pathLength="1" d="M{xg} {y:.0f}V{techo}M{xg - 22} {techo}h44"/>'
    o.pinta(t, f'<g id="{cam}">{dib}</g>', (0, 0, W, H), 2)
    aleja = o.entra + corren[1] + 0.2
    o.a_(f"#{cam}", f'scale:{lejos:.3f},svgOrigin:"{centros[0]} {piso}"', "scale:1", aleja, 1.0, "steps(10)" if o.nombre_mundo == "arcade" else "power3.inOut")
    o.traza(ic, aleja + 1.0 - o.entra, 0.35)
    if o.v:
        _placas(o, par, [(80, 190, 920, 110), (80, 300, 920, 110)], grande["puesto"])
    else:
        _placas(o, par, [(100, 330, 560, 300), (1330, 330, 500, 300)], grande["puesto"])
    if not extra["duelo"][1]:
        _sello(o, sella, (560, 1170, 440, 120) if o.v else (1300, 700, 520, 140))


def _tiras(o, extra: dict, par, chico, grande, corren, sella) -> None:
    """Lo que no se mide con una regla (años, votos, kilos): la foto de cada uno, tan larga como su valor, corre desde la orilla."""
    W, H = o.ancho, o.alto
    mitad = 700 if o.v else H / 2
    tope = max(p["valor"] for p in par) or 1
    for j, p in enumerate(par):
        y0, h = mitad * j, (mitad if j == 0 or not o.v else 640)
        w = max(W * 0.06, (W - 60) * p["valor"] / tope)
        src, hueco = extra["lugares"].get(p["puesto"], (None, None))
        if src:
            img, i = o.imagen(src, (0.5, 0.5), hueco)
            dentro = f'<div class="pst-tira-foto" style="width:{w:.0f}px"><div class="pst-media-foto" style="position:absolute;left:0;top:0;width:{W}px;height:{h:.0f}px">{img}</div><div class="pst-velo-tira"></div></div>'
            o.camara(f"#{i}", 1.04, 1.12)
        else:
            dentro = f'<div class="pst-tira-foto {"pst-tira-uno" if p is grande else "pst-tira-dos"}" style="width:{w:.0f}px"></div>'
        capa = o.capa(dentro, 1, "material" if src else "adorno", (0, y0, W, h), hueco)
        o.a_(f"#{capa} .pst-tira-foto", 'clipPath:"inset(0% 100% 0% 0%)"', 'clipPath:"inset(0% 0% 0% 0%)"', o.entra + corren[j], max(0.5, 1.2 * w / W), "steps(12)" if o.nombre_mundo == "arcade" else "power2.inOut")
        o.suena(corren[j], "swish_1", 0.16)
        if p is chico and p is not grande:
            o.a_(f"#{capa} .pst-tira-foto", "opacity:1", "opacity:0.5", o.entra + sella, 0.4, "none")
    y_nom = (330, 1050) if o.v else (mitad - 170, H - 330)
    _placas(o, par, [(80 if o.v else 100, y, 920 if o.v else 1300, 130) for y in y_nom], o.m["gana"])
    if not extra["duelo"][1]:
        n = [p["puesto"] for p in par].index(o.m["gana"])
        _sello(o, sella, (560, 470 + 560 * n, 440, 120) if o.v else (1380, (mitad if n else 0) + 150, 440, 140))
