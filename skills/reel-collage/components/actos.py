"""actos.py — lo que pasa en cada escena del collage: la acción que se ve mientras se dice su frase.

Cada una es una función `accion(o)` con su `Toma` (`director.py`): pone las figuras, las mueve y elige los planos. `o.g` es el
segundo del golpe (el de la palabra `golpe` de la escena): ahí cae lo que la frase cuenta. `ACCIONES` dice qué pide cada una.
"""
import math

# Lo que pide cada acción y lo que además admite. `quien` y `a` son del elenco; `que` y `partes`, de la biblioteca.
ACCIONES = {
    "entra": {"pide": ("quien",), "otros": ("que",)},
    "persigue": {"pide": ("quien", "a"), "otros": ("que",)},
    "golpea": {"pide": ("quien", "a", "que"), "otros": ("resultado",)},
    "lanza": {"pide": ("quien", "a", "que"), "otros": ("resultado",)},
    "patea": {"pide": ("quien", "que"), "otros": ("a", "resultado")},
    "dispara": {"pide": ("quien", "a", "que"), "otros": ("resultado",)},
    "aplasta": {"pide": ("quien", "a", "que"), "otros": ("resultado",)},
    "vuela": {"pide": ("quien", "que"), "otros": ("a",)},
    "cae": {"pide": ("quien",), "otros": ("que",)},
    "habla": {"pide": ("quien",), "otros": ("que",)},
    "discute": {"pide": ("quien", "a"), "otros": ("que",)},
    "muestra": {"pide": ("que",), "otros": ("quien", "foto")},
    "crece": {"pide": ("quien", "que"), "otros": ("cuantos",)},
    "cuenta": {"pide": ("quien", "valor"), "otros": ("que",)},
    "arma": {"pide": ("partes",), "otros": ("quien",)},
    "sella": {"pide": ("a", "letrero"), "otros": ("quien",)},
    "celebra": {"pide": ("quien",), "otros": ("que", "a")},
}
# Cómo le va al de enfrente: en una escalada casi siempre gana él, y por eso hace falta algo más grande.
RESULTADOS = ("esquiva", "vuela", "aplastado", "igual")
# Cuánta fuerza trae cada cosa: en una escalada, lo que se usa contra el otro no puede ir a menos.
FUERZA = {
    "lupa": 1, "taza": 1, "recibo": 1, "telefono": 1, "escoba": 2, "paraguas": 2, "sarten": 3, "platos": 3, "martillo": 3, "campana": 3, "megafono": 3,
    "silla": 4, "mazo": 4, "ventilador": 4, "caja": 4, "trampolin": 5, "escalera": 5, "yunque": 6, "refri": 6, "sofa": 6, "canon": 7, "piano": 7,
    "globo": 7, "cohete": 8, "casa": 9, "edificio": 9,
}


def _responde(o, el, t, como, hacia=1, z=0):
    """Lo que le pasa al de enfrente cuando le llega el golpe."""
    if como == "esquiva":
        el.a(t - 0.16, 0.2, "power3.out", y=-o.u * 0.34, rotation=-26 * hacia)
        el.a(t + 0.08, 0.22, "power2.in", y=0, rotation=0)
        el.a(t + 0.30, 0.08, "power2.out", scaleY=0.84, scaleX=1.12)
        el.a(t + 0.38, 0.16, "back.out(3)", scaleY=1, scaleX=1)
    elif como == "vuela":
        el.pose(t, "vuela")
        el.a(t, 0.75, "power1.out", x=el.p["x"] + hacia * o.A * 0.62, y=-o.H * 0.72, rotation=hacia * 560)
    elif como == "aplastado":
        el.a(t, 0.07, "power3.out", scaleY=0.2, scaleX=1.55)
        if t + 0.9 < o.t1:
            el.a(t + 0.62, 0.26, "back.out(2.6)", scaleY=1, scaleX=1)
    else:
        el.pose(t, "sorpresa")
        el.a(t, 0.08, "power3.out", rotation=9 * hacia, x=el.p["x"] + hacia * o.u * 0.07)
        el.a(t + 0.1, 0.4, "elastic.out(1,.4)", rotation=0)


def _final(o, defecto="esquiva"):
    return o.e.get("resultado", defecto)


def entra(o):
    q = o.e["quien"]
    yo = o.figura(q, [("corre", o.t0), ("corre2", o.t0 + 0.13), ("corre", o.t0 + 0.26), ("corre2", o.t0 + 0.39), ("brazos", o.t0 + 0.52)], x=0, alto=1.08)
    yo.p["x"] = -o.A * 0.8
    yo.a(o.t0, 0.5, "power2.out", x=0)
    yo.a(o.t0 + 0.5, 0.1, "power2.out", rotation=7)
    yo.a(o.t0 + 0.6, 0.35, "elastic.out(1,.4)", rotation=0)
    o.polvo(o.t0 + 0.45, 0.12, 0.05)
    yo.pose(max(o.g, o.t0 + 1.0), "explica")
    if o.e.get("que"):
        c = o.cosa(o.e["que"], x=0.62 if not o.v else 0.40, alto=1.35, mira=-1)
        c.p["y"] = -o.H
        c.a(o.g - 0.25, 0.25, "power3.in", y=0)
        c.rebota(o.g)
        o.golpe(o.g, x=0.4, y=0.05, fuerza=0.6)
    o.plano(o.t0, 1.0, (0, 0.55), hasta=1.06)
    if yo.objeto and not o.v:
        o.plano(o.g, 1.4, (0.02, 0.40), hasta=1.48, min_antes=0.9)
    else:
        o.plano(o.g, 1.9, (0.02, 0.30 if yo.objeto else 0.80), hasta=2.05, min_antes=0.9)


def persigue(o):
    n = max(2, int((o.t1 - o.t0) / 0.13))
    pasos = [("corre" if i % 2 == 0 else "corre2", o.t0 + i * 0.13) for i in range(n + 6)]
    d = 0.36 if o.v else 0.78
    yo = o.figura(o.e["quien"], pasos, x=-d, z=20)
    el = o.figura(o.e["a"], pasos[1:], x=d * 0.95, z=30, mira=1)
    if o.e.get("que"):
        yo.lleva(o.e["que"], "corre", giro=48)
    for f, amp, fase in ((yo, 0.045, 0.0), (el, 0.09, 0.12)):
        t = o.t0 + fase
        while t < o.t1:
            f.a(t, 0.12, "power2.out", y=-o.u * amp, rotation=-4)
            f.a(t + 0.12, 0.12, "power2.in", y=0, rotation=3)
            t += 0.25
    # La carrera: el lugar corre hacia atrás y ellos se acercan y se alejan.
    yo.desliza(o.t0, o.g - o.t0, "sine.inOut", x=o.u * 0.16)
    yo.desliza(o.g, max(0.3, o.t1 - o.g), "sine.in", x=-o.u * 0.2)
    el.desliza(o.t0, o.g - o.t0, "sine.inOut", x=-o.u * 0.02)
    el.desliza(o.g, max(0.3, o.t1 - o.g), "power2.in", x=o.u * 0.30)
    o.corre_fondo()
    t = o.t0 + 0.1
    while t < o.t1 - 0.3:
        o.polvo(t, -d - 0.12, 0.02, chico=True)
        t += 0.42
    o.plano(o.t0, 1.0, (0, 0.5), hasta=1.05)
    o.plano(o.g, 1.75, (d * 0.98, 0.32), hasta=1.9, min_antes=1.0)
    if o.t1 - o.g > 2.0:
        o.plano(o.g + 1.1, 1.12, (0, 0.5), hasta=1.2)


def golpea(o):
    L = 0.50 if o.v else 0.86
    yo = o.figura(o.e["quien"], [("sostiene", o.t0), ("carga", o.g - 0.55), ("lanza", o.g - 0.07)], x=-L * 0.62, z=20, alto=0.84 if o.e.get("letrero") else 1)
    el = o.figura(o.e["a"], [("parado", o.t0), ("sorpresa", o.g - 0.35)], x=L * 0.58, z=30, mira=-1)
    que = yo.lleva(o.e["que"], "carga", giro=-35, crece=1.35, z=40, desde=o.g - 0.55)
    antes = yo.lleva(o.e["que"], "sostiene", giro=10, crece=1.15, z=40, hasta=o.g - 0.55)
    antes.gira(o.t0, max(0.2, o.g - 0.6 - o.t0), 10, -8)
    if o.g - o.t0 > 1.0:
        yo.p["x"] = -o.u * 0.55
        yo.a(o.t0, min(0.7, o.g - 0.7 - o.t0), "power1.out", x=0)
        el.nervioso(o.t0 + 0.2, o.g - 0.4)
    yo.a(o.g - 0.55, 0.3, "power2.out", x=-o.u * 0.06, rotation=-7)
    que.gira(o.g - 0.5, 0.28, -35, -75)
    yo.a(o.g - 0.14, 0.14, "power3.in", x=o.u * 0.16, rotation=9)
    que.va(o.g - 0.14, 0.14, "power3.in", x=o.u * 0.47, y=o.u * 0.60, giro=62)
    como = _final(o)
    _responde(o, el, o.g, como)
    o.golpe(o.g, x=L * 0.5 + 0.03, y=0.16, fuerza=1.0, pum=True)
    yo.pose(o.g + 0.5, "sorpresa" if como == "esquiva" else "victoria")
    yo.a(o.g + 0.4, 0.3, "back.out(2)", x=0, rotation=0)
    que.va(o.g + 0.4, 0.25, "power2.in", x=o.u * 0.4, y=o.u * 1.6, giro=140)
    o.plano(o.t0, 1.0 if o.v else 1.06, (0, 0.52), hasta=1.05 if o.v else 1.12)
    if not o.e.get("letrero"):  # con letrero no se acerca: le taparía la cara
        o.plano(o.g - 0.62, 1.12 if o.v else 1.32, (0.02, 0.5), hasta=1.16 if o.v else 1.38, min_antes=0.9)
    o.plano(o.g + 0.42, 2.0, (L * 0.5, 0.26) if como != "vuela" else (-L * 0.62, 0.8), hasta=2.12, min_antes=0.35)
    if o.t1 - o.g > 2.1:
        o.plano(o.g + 1.45, 1.5, (-L * 0.55, 0.72), hasta=1.6)


def lanza(o):
    L = 0.62 if o.v else 1.0
    yo = o.figura(o.e["quien"], [("sostiene", o.t0), ("carga", o.g - 0.75), ("lanza", o.g - 0.38)], x=-L * 0.6, z=20)
    el = o.figura(o.e["a"], [("brazos", o.t0), ("sorpresa", o.g - 0.3)], x=L * 0.58, z=30, mira=-1)
    antes = yo.lleva(o.e["que"], "sostiene", giro=8, crece=1.1, z=40, hasta=o.g - 0.38)
    antes.va(o.g - 0.75, 0.14, "power2.out", x=-o.u * 0.2, y=-o.u * 0.34, giro=-60)
    yo.a(o.g - 0.75, 0.22, "power2.out", rotation=-9, x=-o.u * 0.06)
    yo.a(o.g - 0.42, 0.12, "power3.in", rotation=8, x=o.u * 0.1)
    como = _final(o)
    b = o.cosa(o.e["que"], x=-L * 0.6 + 0.34, y=0.82, alto=1.1, z=45, t0=o.g - 0.38, centro=True)
    dx = o.u * (L * 1.18 - 0.36)
    b.desliza(o.g - 0.38, 0.38, "none", x=dx)
    b.a(o.g - 0.38, 0.17, "power2.out", y=-o.u * 0.30, rotation=200)
    b.a(o.g - 0.21, 0.21, "power2.in", y=o.u * 0.60, rotation=430)
    b.a(o.g, 0.5, "power1.in", y=o.u * 1.1, rotation=640)
    b.desliza(o.g, 0.5, "none", x=dx + o.u * 0.3)
    _responde(o, el, o.g, como)
    o.golpe(o.g, x=L * 0.58, y=0.2, fuerza=0.8, pum=True)
    o.trozos(o.g, L * 0.58, 0.2)
    yo.pose(o.g + 0.45, "sorpresa" if como == "esquiva" else "victoria")
    yo.a(o.g + 0.4, 0.3, "back.out(2)", x=0, rotation=0)
    o.plano(o.t0, 1.7, (-L * 0.52, 0.76), hasta=1.8)
    o.plano(o.g - 0.8, 1.0, (0, 0.52), hasta=1.06, min_antes=0.7)
    o.plano(o.g + 0.4, 1.95, (L * 0.56, 0.28), hasta=2.1, min_antes=0.35)
    if o.t1 - o.g > 2.0:
        o.plano(o.g + 1.4, 1.35, (-L * 0.5, 0.7), hasta=1.45)


def patea(o):
    L = 0.62 if o.v else 0.95
    yo = o.figura(o.e["quien"], [("corre", o.t0), ("corre2", o.t0 + 0.14), ("empuja", o.g - 0.45), ("patea", o.g - 0.06)], x=-L * 0.55, z=20)
    yo.p["x"] = -o.u * 0.7
    yo.a(o.t0, max(0.25, min(0.5, o.g - 0.45 - o.t0)), "power1.out", x=0)
    yo.a(o.g - 0.45, 0.3, "power2.out", rotation=-10, x=-o.u * 0.08)
    yo.a(o.g - 0.12, 0.12, "power3.in", rotation=-3, x=o.u * 0.05)
    b = o.cosa(o.e["que"], x=-L * 0.55 + 0.62, alto=1.25, z=40)
    b.nervioso(o.t0, o.g - 0.1)
    b.desliza(o.g, 0.62, "power1.out", x=o.A * 0.95)
    b.a(o.g, 0.62, "power1.out", y=-o.u * 1.0, rotation=640)
    if o.e.get("a"):
        el = o.figura(o.e["a"], [("parado", o.t0), ("sorpresa", o.g)], x=L * 0.85, z=30, mira=-1)
        _responde(o, el, o.g + 0.2, _final(o))
    o.golpe(o.g, x=-L * 0.55 + 0.52, y=0.42, fuerza=1.0, pum=True)
    yo.a(o.g + 0.4, 0.3, "back.out(2)", rotation=0, x=0)
    yo.pose(o.g + 0.6, "brazos")
    o.plano(o.t0, 1.0, (0, 0.5), hasta=1.05)
    o.plano(o.g - 0.45, 1.5, (-L * 0.2, 0.42), hasta=1.58, min_antes=0.7)
    o.plano(o.g + 0.6, 1.85, (-L * 0.55, 0.78), hasta=1.98, min_antes=0.5)


def dispara(o):
    L = 0.62 if o.v else 1.0
    cx = -0.06 if o.v else -L * 0.42
    c = o.cosa(o.e["que"], x=cx, alto=0.92 if o.v else 1.25, z=30)
    yo = o.figura(o.e["quien"], [("empuja", o.t0), ("agachado", o.g - 0.7)], x=-L * 1.02 if not o.v else -0.43, z=20, alto=0.92 if o.v else 1)
    c.p["x"], yo.p["x"] = -o.u * 0.8, -o.u * 0.8
    d = max(0.3, min(0.9, o.g - 0.75 - o.t0))
    c.a(o.t0, d, "power1.out", x=0)
    yo.a(o.t0, d, "power1.out", x=0)
    el = o.figura(o.e["a"], [("explica", o.t0), ("sorpresa", o.g - 0.3)], x=L * 0.78 if not o.v else 0.47, z=25, mira=-1)
    el.nervioso(o.t0, o.g - 0.3)
    c.a(o.g - 0.4, 0.36, "power2.in", scaleX=0.86, scaleY=1.1)
    c.a(o.g, 0.08, "power4.out", scaleX=1.12, scaleY=0.92, x=-o.u * 0.2, rotation=-5)
    c.a(o.g + 0.12, 0.5, "elastic.out(1,.4)", scaleX=1, scaleY=1, x=-o.u * 0.06, rotation=0)
    for i in range(4):
        o.humo(o.g + 0.03 * i, cx + 0.42 + 0.09 * i, 0.50 + 0.05 * (i % 2), 0.7 + 0.2 * i)
    b = o.bala(x=cx + 0.38, y=0.50, t0=o.g)
    b.desliza(o.g, 0.2, "none", x=o.u * (L * 1.2 - 0.46))
    b.a(o.g, 0.2, "none", y=o.u * 0.30)
    b.a(o.g + 0.2, 0.5, "power2.out", y=-o.u * 0.9)
    _responde(o, el, o.g + 0.2, _final(o, "vuela"))
    o.golpe(o.g, x=cx + 0.44, y=0.52, fuerza=1.4, pum=True)
    yo.pose(o.g + 0.8, "sorpresa")
    o.plano(o.t0, 1.0, (0, 0.5), hasta=1.05)
    o.plano(o.g - 0.55, 1.6 if not o.v else 2.3, (-L * 0.45, 0.40) if not o.v else (-0.36, 0.58), hasta=1.72 if not o.v else 2.5, min_antes=0.8)
    o.plano(o.g + 0.02, 1.0, (0, 0.55), hasta=1.05, min_antes=0.3)
    o.plano(o.g + 1.1, 1.8, (-L * 0.8, 0.62), hasta=1.95, min_antes=0.6)


def aplasta(o):
    L = 0.6 if o.v else 0.9
    yo = o.figura(o.e["quien"], [("senala", o.t0), ("carga", o.g - 0.5), ("sorpresa", o.g)], x=-L * 0.62, z=20)
    el = o.figura(o.e["a"], [("brazos", o.t0), ("sorpresa", o.g - 0.4)], x=L * 0.52, z=30, mira=-1)
    el.nervioso(o.t0 + 0.3, o.g - 0.4)
    o.sombra_que_crece(o.t0 + 0.2, o.g, L * 0.52, 0.46)
    b = o.cosa(o.e["que"], x=L * 0.52, alto=1.3, z=45)
    b.p["y"] = -o.H * 1.05
    b.a(max(o.t0, o.g - 0.30), 0.30, "power3.in", y=0, rotation=4)
    como = _final(o, "aplastado")
    if como == "esquiva":
        el.a(o.g - 0.18, 0.16, "power3.out", x=o.u * (-0.42 if o.v else -0.5), y=-o.u * 0.12)
        el.a(o.g - 0.02, 0.12, "power2.in", y=0)
    else:
        _responde(o, el, o.g, "aplastado")
    b.rebota(o.g)
    o.golpe(o.g, x=L * 0.52, y=0.08, fuerza=1.6, pum=True, z=370)
    o.polvo(o.g, L * 0.52 - 0.3, 0.03)
    o.polvo(o.g, L * 0.52 + 0.3, 0.03)
    yo.a(o.g, 0.12, "power2.out", y=-o.u * 0.16)
    yo.a(o.g + 0.12, 0.14, "power2.in", y=0)
    o.plano(o.t0, 2.2, (-L * 0.58, 0.84), hasta=2.35)
    o.plano(o.g - 0.75, 1.0, (0, 0.6), hasta=1.04, min_antes=0.7)
    o.plano(o.g + 0.5, 1.75, (L * 0.5 if como != "esquiva" else 0, 0.34), hasta=1.9, min_antes=0.4)


def vuela(o):
    """Alguien sale por los aires: rebotado, o montado en algo que despega (y al que antes se sube de un salto)."""
    q = o.e["que"]
    salto = q == "trampolin"
    bx = 0 if salto else (0.06 if o.v else -0.05)
    b = o.cosa(q, x=bx, alto=1.15 if not salto else 1.3, z=22 if not salto else 15)
    yo = o.figura(o.e["quien"], [("vuela" if salto else "corre", o.t0), ("vuela", o.g)], x=bx, z=26, alto=1 if not salto else 0.9 if o.v else 0.68)
    if salto:
        yo.p["y"] = -o.u * 0.24
        b.a(o.g - 0.2, 0.18, "power2.in", scaleY=0.7)
        b.a(o.g, 0.5, "elastic.out(1.2,.3)", scaleY=1)
        # Mientras llega el bueno, dos rebotes de calentamiento.
        # Empieza ya en el aire y solo se agacha al tocar la lona.
        t, alto = o.t0, 0.46 if o.v else 0.34
        while True:
            ultimo = t > o.g - 1.35
            baja = o.g - 0.2 if ultimo else t + 0.5
            yo.a(t, max(0.2, baja - 0.24 - t), "power2.out", y=-o.u * alto, rotation=7)
            yo.a(baja - 0.22, 0.2, "power2.in", y=-o.u * 0.18, rotation=-4)
            yo.pose(baja - 0.05, "agachado")
            if ultimo:
                break
            b.a(baja - 0.02, 0.07, "power2.out", scaleY=0.75)
            b.a(baja + 0.05, 0.2, "back.out(3)", scaleY=1)
            o.suena(baja - 0.02, "golpecito", 0.2)
            yo.pose(baja + 0.12, "vuela")
            t = baja + 0.12
    else:
        # Camina hasta la nave, se mete por la ventanilla y desde ahí se despide.
        dentro = max(o.t0 + 0.7, min(o.g - 0.9, o.t0 + (o.g - o.t0) * 0.55))
        yo.p["x"] = -o.u * 0.62
        yo.a(o.t0, dentro - o.t0 - 0.05, "none", x=-o.u * 0.34)
        chico, ventana = min(0.9, b.h * 0.15 / yo.h), -b.h * 0.585
        yo.a(dentro, 0.18, "power2.out", x=-o.u * 0.16, y=ventana - o.u * 0.16, rotation=-20, scaleX=chico * 1.5, scaleY=chico * 1.5)
        yo.a(dentro + 0.18, 0.14, "power2.in", x=b.w * 0.05, y=ventana, rotation=0, scaleX=chico, scaleY=chico)
        o.suena(dentro, "soplo", 0.3)
        o.suena(dentro + 0.3, "golpecito", 0.3)
        b.a(dentro + 0.3, 0.08, "power2.out", rotation=3)
        b.a(dentro + 0.38, 0.4, "elastic.out(1,.4)", rotation=0)
        t = dentro + 0.6
        while t < o.g - 0.3:
            yo.a(t, 0.14, "sine.inOut", rotation=10)
            yo.a(t + 0.14, 0.14, "sine.inOut", rotation=-8)
            t += 0.3
        b.tiembla(max(o.t0, o.g - 0.8), o.g)
        for i in range(6):
            o.humo(o.g - 0.25 + i * 0.07, bx + (i % 3 - 1) * 0.16, 0.04, 0.8 + 0.15 * i, sube=False)
        b.a(o.g, 0.9, "power2.in", y=-o.H * 1.35, rotation=6)
    if salto:  # arriba se queda un momento, saludando, y baja
        yo.pose(o.g, "vuela")
        yo.a(o.g, 0.34, "power2.out", y=-o.u * (0.62 if o.v else 0.5), rotation=-8)
        t, s = o.g + 0.36, 1
        while t < min(o.t1, o.g + 1.5):
            yo.a(t, 0.2, "sine.inOut", rotation=9 * s, y=-o.u * ((0.62 if o.v else 0.5) + 0.03 * s))
            t, s = t + 0.22, -s
        yo.a(t, 0.4, "power2.in", y=-o.u * 0.24, rotation=0)
    else:
        yo.a(o.g, 0.9, "power2.in", y=yo.p["y"] - o.H * 1.35, rotation=6)
    lx = 0.40 if o.v else 0.95
    if o.e.get("a"):
        el = o.figura(o.e["a"], [("explica", o.t0), ("senala", o.g)], x=lx, z=30, mira=-1)
        el.nervioso(o.g + 0.2, o.t1)
    o.golpe(o.g, x=0, y=0.05, fuerza=1.1)
    o.plano(o.t0, 1.0, (0, 0.6), hasta=1.06)
    if o.g - o.t0 > 1.9:
        o.plano(o.t0 + (o.g - o.t0) * 0.62, 1.42 if salto else 1.95, (bx, 0.5 if salto else 0.74), hasta=1.5 if salto else 2.05)
    o.plano(o.g - 0.12, 1.0, (0, 0.6), hasta=1.0, min_antes=0.7)
    if salto:
        o.plano(o.g + 0.36, 1.7 if o.v else 1.45, (bx, 1.36 if o.v else 1.0), hasta=1.85 if o.v else 1.55, min_antes=0.4)
    if o.e.get("a"):
        o.plano(o.g + (1.6 if salto else 0.95), 1.9, (lx, 0.80 if not el.objeto else 0.30), hasta=2.05, min_antes=0.4)


def cae(o):
    """Baja del cielo: de golpe o, si trae algo que lo frene, meciéndose y muy digno."""
    flota = o.e.get("que") in ("paraguas", "globo")
    yo = o.figura(o.e["quien"], [("celebra" if flota else "vuela", o.t0), ("agachado", o.g)], x=0, z=26)
    if flota:
        c = o.cosa(o.e["que"], x=0.02, y=0.30 if yo.objeto else 0.86, alto=1.0, z=25)
        sube = 0.62 if o.v else 0.5
        for f in (yo, c):
            f.p["x"], f.p["y"], f.p["rotation"] = -o.u * 0.24, -o.H * sube, -9
            tramos = max(2, round((o.g - o.t0) / 0.7))
            for i in range(tramos):
                d = (o.g - o.t0) / tramos
                lado, queda = 1 if i % 2 == 0 else -1, 1 - (i + 1) / tramos
                f.a(o.t0 + i * d, d, "sine.inOut", x=o.u * 0.24 * lado * min(1, queda * 2), y=-o.H * sube * queda, rotation=9 * lado * (1 if queda else 0))
        o.suena(o.t0 + 0.1, "soplo", 0.24)
        # Se lo lleva el viento: en el suelo quedaría cortado al acercarse el plano.
        c.a(o.g + 0.2, 0.5, "power2.in", x=o.u * 0.5, y=-o.H * 1.1, rotation=58)
        o.suena(o.g + 0.2, "soplo", 0.2)
    else:
        # Cuelga un momento en el aire, se da cuenta y baja.
        arriba = -o.H * (0.22 if o.v else 0.09)
        yo.p["y"], yo.p["rotation"] = -o.H * 1.05, -14
        yo.a(o.t0, 0.3, "power2.out", y=arriba, rotation=8)
        t, lado = o.t0 + 0.32, -1
        while t < o.g - 0.45:
            yo.a(t, 0.16, "sine.inOut", rotation=8 * lado, y=arriba + o.u * 0.02 * lado)
            t, lado = t + 0.18, -lado
        yo.a(max(o.t0 + 0.3, o.g - 0.26), 0.26, "power3.in", y=0, rotation=0)
    yo.a(o.g, 0.07, "power2.out", scaleY=0.8 if flota else 0.6, scaleX=1.1 if flota else 1.25)
    yo.a(o.g + 0.08, 0.4, "elastic.out(1,.4)", scaleY=1, scaleX=1)
    if o.e.get("que") and not flota:
        c = o.cosa(o.e["que"], x=0.36 if o.v else 0.7, alto=1.2, z=30)
        c.a(o.g, 0.2, "power2.out", y=-o.u * 0.3, rotation=25)
        c.a(o.g + 0.2, 0.2, "power2.in", y=0, rotation=95)
        o.trozos(o.g + 0.36, 0.36 if o.v else 0.7, 0.05)
    o.sombra_que_crece(o.t0, o.g, 0, 0.5)
    o.golpe(o.g, x=0 if flota else 0.34 if o.v else 0.42, y=0.06 if flota else 0.2, fuerza=0.8 if flota else 1.5, pum=not flota)
    for s in (-1, 1):
        o.polvo(o.g, s * 0.3, 0.02)
    yo.pose(o.g + 0.9, "explica")
    o.plano(o.t0, 1.0, (0, 0.6), hasta=1.05)
    o.plano(o.g + (0.75 if flota else 0.5), 1.8, (0, 0.30 if yo.objeto else 0.78), hasta=1.95, min_antes=0.4)


def habla(o):
    q, con = o.e["quien"], o.e.get("que")
    x = 0 if not con else (-0.2 if o.v else -0.45)
    yo = o.busto(q, x=x)
    if con:
        # Lo que cuenta entra en la mano de quien arma el collage, al decirlo.
        o.en_mano(con, o.g, x=0.34 if o.v else 0.72, y=0.80 if o.v else 0.62, alto=0.5 if o.v else 0.85, desde="der", tope=0.40 if o.v else 0.42)
    yo.a(o.g - 0.1, 0.12, "power2.out", rotation=-3)
    yo.a(o.g + 0.1, 0.3, "back.out(3)", rotation=1.5)
    o.plano(o.t0, 1.0, (0, 0.62), hasta=1.05)
    if con:  # con algo en la mano, el plano se abre al entrar: de cerca se saldría
        o.plano(o.g - 0.03, 1.0, (0, 0.66), hasta=1.05, min_antes=0.9)
    else:
        o.plano(o.g + (0.9 if con else 0), 1.28 if o.v else 1.35, (x * 0.7, 0.70), hasta=1.36, min_antes=0.9)
    if o.t1 - o.g > 3.2:
        o.plano(o.g + 2.4, 1.0, (0, 0.62), hasta=1.06)


def discute(o):
    L = 0.60 if o.v else 0.8
    t, turno, planes = o.t0, 0, []
    yo_p, el_p = [], []
    while t < o.t1:
        yo_p.append(("senala" if turno % 2 == 0 else "brazos", t))
        el_p.append(("brazos" if turno % 2 == 0 else "senala", t))
        planes.append(t)
        t += 0.85
        turno += 1
    yo = o.figura(o.e["quien"], yo_p, x=-L * 0.55, z=20)
    el = o.figura(o.e["a"], el_p, x=L * 0.55, z=30, mira=-1)
    for i, t in enumerate(planes):
        quien, s = (yo, 1) if i % 2 == 0 else (el, -1)
        quien.a(t, 0.1, "power3.out", x=s * o.u * 0.09, rotation=s * 5)
        quien.a(t + 0.12, 0.35, "back.out(2)", x=0, rotation=0)
        o.grunido(t + 0.05, min(o.t1, t + 0.8), x=-s * L * (0.42 if o.v else 0.5), y=1.18 if not (quien.objeto) else 0.72, i=i, mira=s)
    if o.e.get("que"):
        c = o.cosa(o.e["que"], x=0, y=0.62, alto=1.2, z=40, centro=True)
        c.nervioso(o.t0, o.t1)
    o.plano(o.t0, 1.0, (0, 0.6), hasta=1.05)
    lados = [(-L * 0.5, 0.80 if not yo.objeto else 0.35), (L * 0.5, 0.80 if not el.objeto else 0.3)]
    if o.g > o.t0 + 1.9 and not yo.objeto:  # los ojos, de muy cerca
        o.plano(o.t0 + (o.g - o.t0) * 0.52, 3.1, (-L * 0.55, 0.885), hasta=3.3)
    if o.g > o.t0 + 0.9:
        o.plano(o.g, 1.8, lados[1], hasta=1.92)
    if o.t1 - o.g > 1.9:
        o.plano(o.g + 1.0, 1.8, lados[0], hasta=1.92)


def muestra(o):
    grande = 1.0 if o.v else 0.92
    if o.e.get("quien"):
        o.figura(o.e["quien"], [("parado", o.t0), ("senala", o.g)], x=-0.30 if o.v else -0.95, z=15, alto=0.95)
    x = 0.12 if o.v and o.e.get("quien") else (0.0 if o.v else 0.35)
    o.en_mano(o.e["que"], o.t0 + 0.12, x=x, y=0.92 if o.v else 0.62, alto=0.72 * grande, desde="der", gira=o.g, foto=o.e.get("foto"))
    o.plano(o.t0, 1.0, (0, 0.62), hasta=1.06)
    o.plano(o.g, 1.5, (x, 0.88 if o.v else 0.62), hasta=1.62, min_antes=1.0)


def crece(o):
    """Uno, dos, veinte: se amontonan alrededor hasta taparlo."""
    n = max(4, min(26, int(o.e.get("cuantos", 14))))
    yo = o.figura(o.e["quien"], [("sostiene", o.t0), ("sorpresa", o.g)], x=0, z=20)
    t1 = min(o.t1 - 0.25, o.g + 0.9)
    ancho = 0.52 if o.v else 1.25
    for i in range(n):
        f = i / max(1, n - 1)
        t = o.t0 + 0.15 + (t1 - o.t0 - 0.4) * (f ** 0.62)
        fila = i // (4 if o.v else 7)
        en = i % (4 if o.v else 7)
        x = ((en + 0.5 * (fila % 2)) / (3 if o.v else 6) - 0.5) * 2 * ancho + math.sin(i * 7.3) * 0.05
        c = o.cosa(o.e["que"], x=x, y=0.015 + fila * 0.15, alto=0.95 + 0.15 * math.sin(i * 3.1), z=30 + i if fila < 2 else 12 + fila, mira=1 if i % 2 else -1)
        c.p["y"], c.p["rotation"] = -o.H, math.sin(i * 5.0) * 40
        c.a(t, 0.26, "power2.in", y=0, rotation=math.sin(i * 5.0) * 14)
        c.a(t + 0.26, 0.07, "power2.out", scaleY=0.82)
        c.a(t + 0.33, 0.14, "back.out(3)", scaleY=1)
        o.suena(t + 0.24, "papel" if i % 2 else "golpecito", 0.10 + 0.10 * f)
    o.tiembla(o.g, 0.8)
    if o.e.get("marca"):  # la etiqueta del paso está arriba: primero el sitio entero y, cuando se va, de cerca
        o.plano(o.t0, 1.0, (0, 0.6), hasta=1.05)
        o.plano(max(o.g, o.t0 + 2.0), 1.3, (0, 0.55), hasta=1.36, min_antes=0.7)
    else:
        o.plano(o.t0, 1.36, (0, 0.46), hasta=1.44)
        o.plano(min(o.g, o.t0 + 1.4), 1.0, (0, 0.55), hasta=1.08, min_antes=0.7)


def cuenta(o):
    """Una cifra en tarjetas que caen con su palabra, y a quien le toca, del susto."""
    yo = o.figura(o.e["quien"], [("brazos", o.t0), ("sorpresa", o.g)], x=0 if o.v else -0.78, z=20, alto=0.86 if o.v else 0.95)
    # Espera impaciente y, cuando cae la cifra, da un salto.
    t, s, cama = o.t0 + 0.25, 1, o.e.get("que") == "cama"
    if cama:  # o duerme, y la cifra lo levanta
        c = o.cosa("cama", x=-0.05, alto=1.45, z=15)
        yo.pose(o.t0, "parado")
        yo.pose(o.g, "sorpresa")
        yo.p.update(x=o.u * (0.52 if o.v else 1.3), y=-o.u * 0.46, rotation=-88)
        c.a(o.g, 0.07, "power2.out", scaleY=0.9)
        c.a(o.g + 0.07, 0.4, "elastic.out(1,.4)", scaleY=1)
        yo.a(o.g - 0.16, 0.16, "power2.out", x=0, y=-o.u * 0.3, rotation=0)
    while t < o.g - 0.3:
        yo.a(t, 0.18, "sine.inOut", **({"scaleX": 1 + 0.03 * (1 + s)} if cama else {"rotation": 3 * s}))
        t, s = t + 0.32, -s
    yo.a(o.g, 0.13, "power2.out", y=-o.u * (0.3 if cama else 0.13), rotation=0, scaleX=1)
    yo.a(o.g + 0.13, 0.13, "power2.in", y=0)
    yo.nervioso(o.g + 0.4, min(o.t1, o.g + 1.4))
    o.cifra(str(o.e["valor"]), o.t0 + 0.15, o.g, x=0 if o.v else 0.42, y=1.33 if o.v else 0.72)
    if o.e.get("que") and not cama:
        c = o.cosa(o.e["que"], x=0.38 if o.v else 0.42, alto=1.35 if o.v else 1.05, z=30, mira=-1)
        c.p["x"] = o.A
        c.a(o.t0 + 0.1, 0.4, "back.out(1.4)", x=0)
        c.nervioso(o.g, o.t1)
    o.golpe(o.g, x=0.2, y=1.2, fuerza=0.7)
    if o.g - o.t0 > 1.5:  # primero de cerca, esperando; el sitio entero, cuando cae
        o.plano(o.t0, 1.9, (-0.1, 0.5) if cama else (0 if o.v else -0.6, 0.70 if not yo.objeto else 0.26), hasta=2.05)
        o.plano(o.g - 0.3, 1.0, (0, 0.62), hasta=1.03)
    else:
        o.plano(o.t0, 1.0, (0, 0.62), hasta=1.05)
    if o.g - o.t0 <= 1.5:
        o.plano(o.g + 0.35, 1.12 if o.v else 1.2, (0, 0.72 if o.v else 0.62), hasta=1.17 if o.v else 1.26, min_antes=0.9)
    if o.t1 - o.g > 1.8:
        z = 2.3 if not o.v else 2.0 if yo.objeto else 2.9
        o.plano(o.g + 1.1, z, (0 if o.v else -0.92, 0.72 if not yo.objeto else 0.26), hasta=z * 1.07, min_antes=0.7)


def arma(o):
    """Las partes llegan en la mano, una a una, y encajan: arriba separadas, y al golpe se juntan."""
    ps = o.e["partes"]
    n = len(ps)
    paso = min(0.75, max(0.3, (o.g - o.t0 - 0.2) / n))
    if o.e.get("quien"):
        o.figura(o.e["quien"], [("senala", o.t0), ("explica", o.g)], x=-1.15, z=15) if not o.v else None
    alto = (1.35 if o.v else 1.05) / n
    for i, q in enumerate(ps):
        y = (0.12 if o.v else 0.06) + alto * (i + 0.5) * 1.02
        x = 0.10 * math.sin(i * 2.6) + (0 if o.v else 0.15)
        c = o.cosa(q, x=x, y=y, mide=alto * 1.10, z=25 + i, centro=True)
        c.p["x"], c.p["rotation"] = (1 if i % 2 == 0 else -1) * o.A * 0.9, 25 * (1 if i % 2 else -1)
        t = o.t0 + 0.08 + i * paso
        c.a(t, 0.3, "back.out(1.3)", x=0, rotation=4 * math.sin(i * 2.0))
        o.suena(t + 0.1, "papel", 0.22)
        o.suena(t + 0.26, "golpecito", 0.24)
        c.a(o.g - 0.12, 0.12, "power3.in", y=o.u * (y - (0.12 if o.v else 0.06) - alto * 0.5) * 0.30, rotation=0)
        c.a(o.g, 0.3, "elastic.out(1,.4)", scaleX=1.0)
        if i:
            o.flecha(t + 0.2, o.g - 0.1, x + 0.30 * (1 if i % 2 == 0 else -1), y - alto * 0.5, abajo=True)
    o.golpe(o.g, x=0, y=0.6, fuerza=0.8)
    o.plano(o.t0, 1.0, (0, 0.62), hasta=1.05)
    o.plano(o.g - 0.02, 1.32, (0, 0.52), hasta=1.42, min_antes=0.9)


def sella(o):
    al = 0 if o.v or not o.e.get("quien") else 0.24  # a su izquierda, quien lo señala
    el = o.figura(o.e["a"], [("brazos", o.t0), ("sorpresa", o.g)], x=al, z=20, alto=1.0 if not o.es_cosa(o.e["a"]) else 1.7 if o.v else 1.5, mira=-1)
    el.nervioso(o.t0, o.g - 0.1)
    o.sello(o.e["letrero"], o.g, x=al, y=0.62 if o.v else 0.55)
    el.a(o.g, 0.07, "power2.out", scaleY=0.86, scaleX=1.08)
    el.a(o.g + 0.08, 0.4, "elastic.out(1,.4)", scaleY=1, scaleX=1)
    if o.e.get("quien") and not o.v:
        o.figura(o.e["quien"], [("senala", o.t0), ("victoria", o.g)], x=-1.0, z=18)
    o.golpe(o.g, x=0, y=0.6, fuerza=1.4)
    if al:
        o.plano(o.t0, 1.12, (-0.12, 0.56), hasta=1.2)
    else:
        o.plano(o.t0, 1.3, (0, 0.5), hasta=1.42)
    o.plano(o.g - 0.3, 1.0, (0, 0.6), hasta=1.0, min_antes=0.7)
    o.plano(o.g + 0.9, 1.08 if o.v else 1.4, (al, 0.58), hasta=1.14 if o.v else 1.48, min_antes=0.5)


def celebra(o):
    yo = o.figura(o.e["quien"], [("parado", o.t0), ("victoria", o.g)], x=0 if o.v or not o.e.get("a") else -0.35, z=26, alto=1.05)
    t = o.g
    while t < o.t1 - 0.2:
        yo.a(t, 0.16, "power2.out", y=-o.u * 0.12)
        yo.a(t + 0.16, 0.15, "power2.in", y=0)
        t += 0.42
    if o.e.get("que"):
        c = o.cosa(o.e["que"], x=0.02 if o.v else -0.1, y=1.28 if o.v else 1.19, alto=1.0 if o.v else 0.74, z=30, centro=True)
        c.p["y"] = -o.H * 0.8
        c.a(o.g - 0.3, 0.3, "back.out(1.6)", y=0)
        c.nervioso(o.g + 0.2, o.t1)
    if o.e.get("a"):
        el = o.figura(o.e["a"], [("brazos", o.t0), ("sorpresa", o.g)], x=0.42 if o.v else 0.75, z=32, mira=-1)
        el.nervioso(o.g, o.t1)
    o.confeti(o.g)
    o.golpe(o.g, x=0, y=0.9, fuerza=0.6)
    o.plano(o.t0, 1.3 if o.v else 1.14, (0.14 if o.e.get("a") and o.v else 0, 0.5 if o.v else 0.56), hasta=1.36 if o.v else 1.2)
    o.plano(o.g, 1.0, (0, 0.6), hasta=1.07, min_antes=0.6)


def portada(o):
    """La portada: los dos, quietos y completos, debajo del título (en horizontal, a su derecha). No es una acción del guion."""
    x = -0.24 if o.v else 0.30
    que = o.e.get("que")
    yo = o.figura("yo", [("sostiene" if que else "sorpresa", o.t0)], x=x, z=20, alto=0.86 if o.v else 1.15)
    if que:
        yo.lleva(que, "sostiene", giro=10, crece=1.0 if o.v else 1.2, z=40)
    if (o.d.datos.get("elenco") or {}).get("rival"):
        o.figura("rival", [("brazos", o.t0)], x=0.34 if o.v else 1.02, z=30, alto=1.05 if o.v else 1.2, mira=-1)
    o.plano(o.t0, 1.0, (0, 0.6), hasta=1.0)


HACE = {n: globals()[n] for n in ACCIONES}
