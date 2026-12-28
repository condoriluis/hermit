"""dibujos.py — lo que se dibuja cuando no hay archivo que enseñar: solo con lo que se dice o con lo que trae su fuente.

Un momento de una mirada (miradas.py) puede llevar `"ve": "dibujo"` y, en `dibujo`, una sola de estas. Se dibuja en el
material de la mirada (el negativo de la película, la diapositiva, la lámina de la mesa) y se mueve con la voz:

    {"cuenta": 42, "de": "ruedas"}                       una marca por cada una: aparecen mientras se dice
    {"trayecto": 312, "de": "metros", "desde": "la plaza", "hasta": "la loma"}   un camino que se recorre
    {"barras": [["2020", 100], ["2026", 67]], "de": "%"}  de dos a cuatro cantidades, a escala
    {"fechas": ["1952", "1953"], "marca": "1952"}         una línea de tiempo con la fecha marcada
    {"frase": "…", "autor": "…"}                          una cita corta, con quién la dijo
    {"mapa": [lon, lat], "lugar": "…", "grados": 20}      dónde queda, en el mapa del mundo

`revisar` dice qué cifra no se dice en la grabación ni viene de una `fuente`: un dibujo nunca inventa un dato.
"""
import html as _html
import math
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / 'video-base' / 'scripts'))  # al final: esto lo importan los demás
from medidas import mide, parte  # noqa: E402
from numeros import iguales, numeros_de  # noqa: E402

TIPOS = ('cuenta', 'trayecto', 'barras', 'fechas', 'frase', 'mapa')
FPS = 30
# Lo que el estilo escribe por su cuenta, en los dos idiomas.
FIJOS = {'capitulo': {'es': 'Capítulo', 'en': 'Chapter'}}


def filas(n, vertical):
    """Cómo se reparten n cosas en la placa sin dejar huecos."""
    if vertical:
        return {1: [1], 2: [1, 1], 3: [1, 2], 4: [2, 2], 5: [1, 2, 2], 6: [2, 2, 2], 7: [1, 2, 2, 2], 8: [2, 2, 2, 2], 9: [3, 3, 3]}[max(1, min(n, 9))]
    return {1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [3, 3, 3]}[max(1, min(n, 9))]


def tipo_de(d):
    suyos = [t for t in TIPOS if t in d] if isinstance(d, dict) else []
    return suyos[0] if len(suyos) == 1 else None


def valores(d):
    t = tipo_de(d)
    if t in ('cuenta', 'trayecto'):
        return [d[t]]
    if t == 'barras':
        return [v for _, v in d['barras']]
    return []


def revisar(d, dicho, idioma='es'):
    """Los errores de un dibujo; `dicho`, lo que se dice en la grabación."""
    t = tipo_de(d)
    if not t:
        return [f"`dibujo` lleva una sola de {', '.join(TIPOS)}"]
    if t == 'barras' and not (isinstance(d[t], list) and 2 <= len(d[t]) <= 4 and all(isinstance(p, list) and len(p) == 2 and isinstance(p[1], (int, float)) for p in d[t])):
        return ['`barras` son de dos a cuatro parejas ["nombre", cantidad]']
    if t in ('cuenta', 'trayecto') and not (isinstance(d[t], (int, float)) and d[t] > 0):
        return [f'`{t}` es una cantidad mayor que cero']
    if t == 'cuenta' and (d[t] != int(d[t]) or d[t] > 400):
        return ['`cuenta` es un número entero, de 1 a 400: con más no se distingue una marca de otra']
    if t == 'fechas' and not (isinstance(d[t], list) and 2 <= len(d[t]) <= 6 and str(d.get('marca', d[t][0])) in [str(x) for x in d[t]]):
        return ['`fechas` son de dos a seis, en orden, y `marca` es una de ellas']
    if t == 'frase' and not (str(d[t]).strip() and d.get('autor') and len(str(d[t])) <= 140):
        return ['`frase` es una cita de hasta 140 letras, con su `autor`']
    if t == 'mapa' and not (isinstance(d[t], list) and len(d[t]) == 2 and abs(d[t][0]) <= 180 and abs(d[t][1]) <= 85 and d.get('lugar')):
        return ['`mapa` es [longitud, latitud], con el nombre en `lugar`']
    if d.get('fuente'):
        return []
    hay = numeros_de(dicho, 'en' if str(idioma).startswith('en') else 'es-419')
    return [f"el dibujo enseña {v:g} y no se dice en la grabación: pon su `fuente` (de dónde sale) o quítalo" for v in valores(d) if not any(iguales(float(v), n) for n in hay)]


esc = lambda s: _html.escape(str(s), quote=True)


def _cabe(texto, ancho, tam, fuente, renglones=1, minima=30):
    while tam > minima and (len(r := parte(texto, ancho, tam, fuente)) > renglones or max(mide(x, tam, fuente) for x in r) > ancho):
        tam -= 2
    return tam, parte(texto, ancho, tam, fuente)


def lamina(uid, d, w, entera, h, tema, de, palabras, a, b, mirada, idioma='es'):
    """(html, líneas de la línea de tiempo, preámbulo). La placa mide w × `entera`; se dibuja en w × h. Empieza ya dibujada a medias: nunca un cuadro vacío."""
    t = tipo_de(d)
    ids = {'uid': uid, 'w': w, 'h': h - (64 if d.get('fuente') else 0), 'tema': tema, 'g': de['grande'], 't': de['texto'], 'a': a, 'b': b, 'mirada': mirada, 'idioma': idioma, 'palabras': palabras}
    fondo = _fondo(tema, mirada)
    dentro, js, pre = {'cuenta': _cuenta, 'trayecto': _trayecto, 'barras': _barras, 'fechas': _fechas, 'frase': _frase, 'mapa': _mapa}[t](d, ids)
    pie = ''
    if d.get('fuente'):
        fam, _, fuente, _ = de['texto']
        tam, r = _cabe(str(d['fuente']), w - 120, 40, fuente, 1, 32)
        pie = _texto(60, h - 44, r[0], fam, tam, tema['tinta'], 'start', .8)
    # A cuadro completo no hay marco: el aire de los lados lo pone el dibujo.
    aire = .045 if mirada == 'pantalla' else 0
    vista = f'{-w * aire:.0f} {-entera * aire:.0f} {w * (1 + 2 * aire):.0f} {entera * (1 + 2 * aire):.0f}'
    return f'{fondo}<svg width="{w}" height="{entera}" viewBox="{vista}" style="position:absolute;left:0;top:0">{dentro}{pie}</svg>', '\n'.join(js), '\n'.join(pre)


def _fondo(tema, mirada):
    luz = {'microfilm': 'radial-gradient(ellipse 90% 80% at 50% 42%,#3a3322,#17140d 78%)',
           'proyector': 'radial-gradient(ellipse 90% 80% at 50% 42%,#7d2a37,#43121d 82%)',
           'luz': 'linear-gradient(160deg,#ffffff,#f1f3f0 70%,#e6eae7)',
           'pantalla': 'radial-gradient(ellipse 90% 70% at 50% 40%,#0f5a66,#07272e 78%)'}[mirada]
    grano = {'microfilm': 'repeating-linear-gradient(0deg,rgba(255,240,205,.035) 0 1px,transparent 1px 4px)',
             'proyector': 'repeating-linear-gradient(90deg,rgba(255,235,210,.03) 0 1px,transparent 1px 5px)',
             'luz': 'linear-gradient(90deg,rgba(40,90,100,.10) 1px,transparent 1px) 0 0/45px 45px,linear-gradient(rgba(40,90,100,.10) 1px,transparent 1px) 0 0/45px 45px',
             'pantalla': 'radial-gradient(rgba(190,240,245,.13) 1.6px,transparent 2px) 0 0/30px 30px'}[mirada]
    return f'<div style="position:absolute;inset:0;background:{grano},{luz}"></div>'


def _texto(x, y, texto, fam, tam, color, ancla='middle', op=1, id_=''):
    return (f'<text{f" id={chr(34)}{id_}{chr(34)}" if id_ else ""} x="{x:.0f}" y="{y:.0f}" font-family="{fam}" font-weight="700" font-size="{tam:.0f}" fill="{color}" '
            f'text-anchor="{ancla}" opacity="{op}">{esc(texto)}</text>')


# Donde los miles llevan punto y los decimales coma. En lo demás (Latinoamérica con «es» o «es-419», e inglés): 12,500 y 0.4.
PUNTO = ('es-es', 'es-ar', 'es-cl', 'es-co', 'es-uy', 'es-py', 'es-ec', 'es-bo', 'es-ve')


def llano(texto, idioma):
    """Las cifras de un texto, escritas como las lee `numeros.py`: «12.500,5» de España es «12,500.5»."""
    if str(idioma or '').lower() not in PUNTO:
        return texto
    return re.sub(r'\d[\d.,]*\d', lambda m: m[0].translate(str.maketrans('.,', ',.')), texto)


def lee(k, idioma='es'):
    """Una cantidad como se escribe en el idioma del guion: 12,500 y 0.4, o 12.500 y 0,4."""
    dice = f'{int(k):,}' if k == int(k) else f'{k:,g}' if abs(k) < 1e6 else f'{k:,.1f}'
    return dice.translate(str.maketrans('.,', ',.')) if str(idioma or '').lower() in PUNTO else dice


def _cuenta(d, o):
    """Una marca por cada una, en filas que llenan la placa; el número, debajo, grande."""
    n, w, h, tema = int(d['cuenta']), o['w'], o['h'], o['tema']
    alto = h * .60
    # Las columnas que dejan las marcas lo más cuadradas posible y la última fila llena si se puede.
    mejor = min(range(1, n + 1), key=lambda c: abs((w - 140) / c - alto / math.ceil(n / c)) + (0 if n % c == 0 else 14))
    cols, fil = mejor, math.ceil(n / mejor)
    px, py = (w - 140) / cols, alto / fil
    r = min(px, py) * .36
    dib, js, pre = [], [], []
    pasa = min(1.5, (o['b'] - o['a']) * .55) / n
    for k in range(n):
        x, y = 70 + px * (k % cols + .5), h * .07 + py * (k // cols + .5)
        i = o['uid']('m')
        if d.get('como') == 'dias':
            forma = f'<path d="M{x - r * .25:.1f} {y - r * .9:.1f}L{x + r * .2:.1f} {y + r * .9:.1f}" stroke="{tema["tinta"]}" stroke-width="{max(4, r * .24):.1f}" stroke-linecap="round"/>'
        else:
            forma = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="none" stroke="{tema["tinta"]}" stroke-width="{r * .26:.1f}"/>'
                     f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r * .22:.1f}" fill="{tema["acento"]}"/>')
        dib.append(f'<g id="{i}">{forma}</g>')
        if k > n * .15:
            pre.append(f'gsap.set("#{i}",{{opacity:.14}});')
            js.append(f'tl.to("#{i}",{{opacity:1,duration:.06,ease:"none"}},{o["a"] + .1 + k * pasa:.4f});')
    fam, _, fuente, _ = o['g']
    f2, _, fu2, _ = o['t']
    num = lee(n, o['idioma'])
    tam = h * .22
    ancho = mide(num, tam, fuente)
    x = 70
    pie = _texto(x, h * .895, num, fam, tam, tema['tinta'], 'start')
    if d.get('de'):
        t2, r2 = _cabe(str(d['de']), w - ancho - 170, 84, fu2, 1, 34)
        pie += _texto(x + ancho + 34, h * .895, r2[0], f2, t2, tema['acento'] if o['mirada'] != 'microfilm' else tema['tinta'], 'start')
    return ''.join(dib) + pie, js, pre


def _trayecto(d, o):
    """Un camino visto de lado, con sus marcas: algo lo recorre mientras se dice cuánto fue."""
    w, h, tema = o['w'], o['h'], o['tema']
    fam, _, fuente, _ = o['g']
    f2, _, fu2, _ = o['t']
    x0, x1, y = 90, w - 90, h * .70
    marca = ''.join(f'<path d="M{x0 + (x1 - x0) * k / 40:.1f} {y + 16:.0f}v{34 if k % 10 == 0 else 18}" stroke="{tema["tinta"]}" stroke-width="{5 if k % 10 == 0 else 3}" opacity=".75"/>' for k in range(41))
    linea, punto = o['uid']('l'), o['uid']('p')
    n = d['trayecto']
    num = lee(n, o['idioma'])
    tam, _ = _cabe(num, w - 180, h * .40, fuente, 1, 120)
    cuerpo = (f'<path d="M{x0} {y}H{x1}" stroke="{tema["suave"]}" stroke-width="16" stroke-linecap="round"/>'
              f'<path id="{linea}" d="M{x0} {y}H{x1}" stroke="{tema["acento"]}" stroke-width="16" stroke-linecap="round" stroke-dasharray="{x1 - x0}" stroke-dashoffset="{(x1 - x0) * .9:.0f}"/>{marca}'
              f'<g id="{punto}"><path d="M{x0 - 26} {y - 14}v-{h * .15:.0f}l26 -34l26 34v{h * .15:.0f}z" fill="{tema["tinta"]}"/><path d="M{x0 - 8} {y - 40}h16" stroke="{tema["acento"]}" stroke-width="10"/></g>')
    pie = _texto(x0 - 10, h * .33, num, fam, tam, tema['tinta'], 'start')
    if d.get('de'):
        pie += _texto(x0, h * .33 + 74, d['de'], f2, 62, tema['tinta'], 'start', .92)
    for lado, x, anc in (('desde', x0 - 20, 'start'), ('hasta', x1 + 20, 'end')):
        if d.get(lado):
            t2, r2 = _cabe(str(d[lado]), (w - 200) / 2, 48, fu2, 2, 30)
            pie += ''.join(_texto(x, y + 118 + i * t2 * 1.15, s, f2, t2, tema['tinta'], anc, .92) for i, s in enumerate(r2))
    va = max(.8, (o['b'] - o['a']) - .5)
    js = [f'tl.to("#{linea}",{{strokeDashoffset:0,duration:{va:.3f},ease:"power1.inOut"}},{o["a"] + .1:.4f});',
          f'tl.to("#{punto}",{{x:{x1 - x0},duration:{va:.3f},ease:"power1.inOut"}},{o["a"] + .1:.4f});']
    pre = [f'gsap.set("#{punto}",{{x:{(x1 - x0) * .1:.0f}}});']
    return cuerpo + pie, js, pre


def _barras(d, o):
    w, h, tema = o['w'], o['h'], o['tema']
    fam, _, fuente, _ = o['g']
    f2, _, fu2, _ = o['t']
    datos = d['barras']
    n, tope = len(datos), max(v for _, v in datos)
    ancho = (w - 140) / n
    base, alto = h * .84, h * .60
    fuera, js, pre = [f'<path d="M50 {base:.0f}H{w - 50}" stroke="{tema["tinta"]}" stroke-width="5"/>'], [], []
    for k, (nombre, v) in enumerate(datos):
        x, al = 70 + ancho * k, alto * v / tope
        i = o['uid']('b')
        color = tema['acento'] if k == n - 1 else tema['tinta']
        fuera.append(f'<rect id="{i}" x="{x + ancho * .1:.0f}" y="{base - al:.0f}" width="{ancho * .8:.0f}" height="{al:.0f}" fill="{color}" opacity="{1 if k == n - 1 else .82}"/>')
        t2, r2 = _cabe(str(nombre), ancho * .9, 56, fu2, 1, 28)
        fuera.append(_texto(x + ancho / 2, base + 70, r2[0], f2, t2, tema['tinta']))
        tam, r = _cabe(lee(v, o['idioma']) + str(d.get('de', '')), ancho * .86, 150, fuente, 1, 48)
        fuera.append(_texto(x + ancho / 2, base - al - 26, r[0], fam, tam, tema['tinta']))
        t = o['a'] + (0 if k == 0 else (o['b'] - o['a']) * .45 * k / (n - 1))
        pre.append(f'gsap.set("#{i}",{{scaleY:{.72 if k == 0 else .3},transformOrigin:"50% 100%"}});')
        js.append(f'tl.to("#{i}",{{scaleY:1,duration:.6,ease:"power3.out"}},{t + .02:.4f});')
    return ''.join(fuera), js, pre


def _fechas(d, o):
    w, h, tema = o['w'], o['h'], o['tema']
    fam, _, fuente, _ = o['g']
    f2, _, fu2, _ = o['t']
    fs = [str(x) for x in d['fechas']]
    m = fs.index(str(d.get('marca', fs[0])))
    tam, _ = _cabe(fs[m], w - 160, h * .46, fuente, 1, 120)
    y = h * .74
    x = lambda k: 110 + (w - 220) * k / (len(fs) - 1)
    cur, red = o['uid']('c'), o['uid']('r')
    fuera = [f'<path d="M40 {y:.0f}H{w - 40}" stroke="{tema["tinta"]}" stroke-width="6"/>']
    for k in range(41):
        fuera.append(f'<path d="M{40 + (w - 80) * k / 40:.0f} {y:.0f}v18" stroke="{tema["tinta"]}" stroke-width="3" opacity=".6"/>')
    for k, f in enumerate(fs):
        t2, r2 = _cabe(f, (w - 200) / len(fs) * 1.05, 52, fu2, 1, 26)
        fuera.append(f'<circle cx="{x(k):.0f}" cy="{y:.0f}" r="{13 if k != m else 18}" fill="{tema["tinta"]}"/>' + _texto(x(k), y + 84, r2[0], f2, t2, tema['tinta'], 'middle', 1 if k == m else .72))
    fuera.append(f'<circle id="{cur}" cx="{x(m):.0f}" cy="{y:.0f}" r="44" fill="none" stroke="{tema["acento"]}" stroke-width="11"/>')
    fuera.append(f'<g id="{red}">{_texto(w / 2, h * .50, fs[m], fam, tam, tema["tinta"])}</g>')
    va = x(0) - x(m) if m else x(len(fs) - 1) - x(0)
    return ''.join(fuera), [f'tl.to("#{cur}",{{x:0,duration:.7,ease:"power3.inOut"}},{o["a"] + .1:.4f});'], [f'gsap.set("#{cur}",{{x:{va:.0f}}});']


def _frase(d, o):
    """La cita, a buen tamaño y con sus comillas; cada palabra se aclara cuando le toca."""
    w, h, tema = o['w'], o['h'], o['tema']
    fam, _, fuente, _ = o['g']
    f2, _, fu2, _ = o['t']
    tam, lineas = _cabe(str(d['frase']), w - 170, h * .13, fuente, 6 if h > w else 4, 44)
    while len(lineas) * tam * 1.14 > h * .62 and tam > 44:
        tam -= 2
        lineas = parte(str(d['frase']), w - 170, tam, fuente)
    y0 = h * .5 - (len(lineas) - 1) * tam * .57 + tam * .22
    fuera, js, pre = [_texto(70, y0 - tam * .55, '“', fam, tam * 2.3, tema['acento'], 'start', .9)], [], []
    total = sum(len(x.split()) for x in lineas)
    paso, k = max(.04, (o['b'] - o['a'] - .7) / max(1, total)), 0
    for i, s in enumerate(lineas):
        trozos = []
        for p in s.split():
            j = o['uid']('q')
            trozos.append(f'<tspan id="{j}">{esc(p)}</tspan>')
            if k > 1:
                pre.append(f'gsap.set("#{j}",{{opacity:.3}});')
                js.append(f'tl.to("#{j}",{{opacity:1,duration:.12,ease:"none"}},{o["a"] + .1 + k * paso:.4f});')
            k += 1
        fuera.append(f'<text x="85" y="{y0 + i * tam * 1.14:.0f}" font-family="{fam}" font-weight="700" font-size="{tam}" fill="{tema["tinta"]}">{" ".join(trozos)}</text>')
    t2, r2 = _cabe('— ' + str(d['autor']), w - 170, 46, fu2, 1, 28)
    fuera.append(_texto(85, y0 + len(lineas) * tam * 1.14 + 40, r2[0], f2, t2, tema['tinta'], 'start', .9))
    return ''.join(fuera), js, pre


def _mapa(d, o):
    """El trozo del mapa del mundo alrededor del lugar, que se acerca hasta él."""
    from mundo import paises, seguido
    w, h, tema = o['w'], o['h'], o['tema']
    lon, lat = d['mapa']
    g = max(4.0, min(60.0, float(d.get('grados', 18))))
    k = min(w, h) / (2 * g)
    cos = max(.3, math.cos(math.radians(lat)))
    P = lambda x, y: (w / 2 + (x - lon) * k * cos, h * .46 - (y - lat) * k)
    trazos = []
    for p in paises():
        for poli in p.poligonos:
            pts = [P(*q) for q in seguido(poli[0])]
            if max(q[0] for q in pts) < -w * .5 or min(q[0] for q in pts) > w * 1.5 or max(q[1] for q in pts) < -h * .5 or min(q[1] for q in pts) > h * 1.5:
                continue
            trazos.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z')
    m, aro = o['uid']('g'), o['uid']('a')
    fam, _, fuente, _ = o['g']
    tam, r = _cabe(str(d['lugar']), w - 160, 130, fuente, 1, 52)
    cx, cy = w / 2, h * .46
    fuera = (f'<g id="{m}"><path d="{"".join(trazos)}" fill="{tema["suave"]}" stroke="{tema["tinta"]}" stroke-width="2.5" stroke-linejoin="round"/></g>'
             f'<circle cx="{cx}" cy="{cy}" r="16" fill="{tema["acento"]}"/><circle id="{aro}" cx="{cx}" cy="{cy}" r="60" fill="none" stroke="{tema["acento"]}" stroke-width="10"/>'
             f'<rect x="0" y="{h * .80:.0f}" width="{w}" height="{h * .20:.0f}" fill="{tema["fondo"]}" opacity=".86"/>{_texto(w / 2, h * .80 + tam * .98, r[0], fam, tam, tema["tinta"])}')
    js = [f'tl.fromTo("#{m}",{{scale:.8}},{{scale:1.06,duration:{o["b"] - o["a"]:.3f},ease:"power2.out",immediateRender:false}},{o["a"]:.4f});',
          f'tl.fromTo("#{aro}",{{scale:3}},{{scale:1,duration:.6,ease:"power3.out",immediateRender:false}},{o["a"]:.4f});']
    pre = [f'gsap.set("#{m}",{{scale:.8,transformOrigin:"0 0",svgOrigin:"{cx} {cy}"}});', f'gsap.set("#{aro}",{{scale:3,svgOrigin:"{cx} {cy}"}});']
    return fuera, js, pre
