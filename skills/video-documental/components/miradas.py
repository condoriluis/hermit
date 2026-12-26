"""miradas.py — dónde pasa el video: cuatro miradas para el mismo estilo, elegidas por el tema (`aspecto` en momentos.json).

Cada una es un lugar con sus cosas, su letra, su luz y su manera de moverse, y quien habla se recorta delante de él en la
frase estrella. Un proyecto de antes, sin `aspecto`, va con los dispositivos de siempre (`ev1_devices.py`) y no pasa por aquí:

    pantalla    la imagen a cuadro completo, a golpe de corte y de barrido, con la rejilla de tercios encima
    microfilm   la tira de película en su lector: cada imagen es el siguiente cuadro y la tira corre hasta él
    proyector   una sala a oscuras: la diapositiva cae en la pared, desenfocada, y la cámara se acerca
    luz         una mesa de luz vista desde arriba: placas con cuerpo y sombra, una regla y una lupa que va al detalle

Una `Camara` recorre un plano; cada foto, clip o dibujo es una capa aparte que se mueve con ella, así que en el Editor
cada una es la suya. `armar_mirada` de director.py decide qué se ve y cuándo; aquí se dibuja.
"""
import os
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # con -I la carpeta del archivo no está en sys.path
sys.path.append(str(Path(__file__).resolve().parents[2] / 'video-base' / 'scripts'))  # al final: hacer.py importa este
import declaracion  # noqa: E402
import ev1_devices as ev1  # noqa: E402
from ev1_devices import FPS, H, VERTICAL, W, esc, fr  # noqa: E402
from medidas import mide  # noqa: E402
import dibujos  # noqa: E402

MIRADAS = ('pantalla', 'microfilm', 'proyector', 'luz')
ASPECTOS = {'aspecto': MIRADAS}
PARA = {'pantalla': 'tecnología, empresas, lo que pasa hoy', 'microfilm': 'historia, política, casos',
        'proyector': 'gente, cultura, memoria', 'luz': 'ciencia, naturaleza, salud'}
ROJO = '#F2030A'
AQUI = Path(__file__).resolve().parents[1]
BASE_FUENTES = AQUI.parent / 'video-base' / 'assets' / 'fonts'

# Lo propio de cada mirada. `placa`: lo que mide una imagen; `centro`: en qué punto del cuadro queda la que se mira;
# `letra`: (familia, archivo, fuente de medidas.py, EM de declaracion.py), la grande y la de los subtítulos.
DE = {
    'pantalla': {
        'placa': (W, H), 'centro': (W // 2, H // 2),
        'grande': ('EV1 Anton', 'Anton-Regular.ttf', 'anton', 'Anton'),
        'texto': ('EV1 Inter', 'Inter-Bold.ttf', 'inter-700', 'Inter mixta'),
        'cap': ('EV1 Inter', 66 if VERTICAL else 56), 'mega': ('EV1 Anton', 'anton', 'Anton', 0.6),
        'looks': ('teal', 'natural', 'mono', 'natural', 'warm', 'natural'), 'camara': 'contrast(1.08) saturate(1.04)',
        'tema': {'fondo': '#07272e', 'tinta': '#f4fbfb', 'suave': 'rgba(210,240,244,.30)', 'acento': '#ff3b30'},
    },
    'microfilm': {
        'placa': (944, 1240) if VERTICAL else (1240, 930), 'centro': (W // 2, H // 2),
        'grande': ('EV1 Newsreader', 'Newsreader-Bold.ttf', 'newsreader', 'Newsreader mixta'),
        'texto': ('EV1 Courier', 'CourierPrime-Bold.ttf', 'courier', 'Courier Prime'),
        'cap': ('EV1 Newsreader', 78 if VERTICAL else 66), 'mega': ('EV1 Newsreader', 'newsreader', 'Bodoni Moda', 0.72),
        'looks': ('mono',), 'camara': 'grayscale(1) contrast(1.12) brightness(1.02)',
        'tema': {'fondo': '#17140d', 'tinta': '#f5e9cc', 'suave': 'rgba(245,233,204,.34)', 'acento': ROJO},
    },
    'proyector': {
        'placa': (980, 1120) if VERTICAL else (1320, 800), 'centro': (W // 2, 860 if VERTICAL else 470),
        'grande': ('EV1 Didone', None, 'bodoni', 'Bodoni Moda mixta'),
        'texto': ('EV1 Figtree', 'Figtree-Bold.ttf', 'figtree', 'Figtree'),
        'cap': ('EV1 Figtree', 68 if VERTICAL else 58), 'mega': ('EV1 Didone', 'bodoni', 'Bodoni Moda', 0.72),
        'looks': ('natural', 'natural', 'warm'), 'camara': 'saturate(.88) contrast(1.06) brightness(.97)',
        'tema': {'fondo': '#4a1622', 'tinta': '#fbeedb', 'suave': 'rgba(251,238,219,.36)', 'acento': '#ffb45e'},
    },
    'luz': {
        'placa': (900, 1125) if VERTICAL else (1240, 827), 'centro': (W // 2, 800) if VERTICAL else (706, 478),
        'grande': ('EV1 Archivo', 'ArchivoBlack-Regular.ttf', 'archivo', 'Archivo Black mixta'),
        'texto': ('EV1 Jet', 'JetBrainsMono-Bold.ttf', 'jbmono', 'JetBrains Mono'),
        'cap': ('EV1 Archivo', 60 if VERTICAL else 52), 'mega': ('EV1 Archivo', 'archivo', 'Archivo Black', 0.74),
        'looks': ('natural',), 'camara': 'saturate(.92) contrast(1.04)',
        'tema': {'fondo': '#fbfbf8', 'tinta': '#14181b', 'suave': 'rgba(20,24,27,.26)', 'acento': ROJO},
    },
}


def css_de(nombre):
    """Las letras y los materiales de la mirada, para `Comp.css`."""
    d = DE[nombre]
    caras = {f[0]: f[1] for f in (d['grande'], d['texto']) if f[1]}
    fuera = [f'@font-face{{font-family:"{fam}";src:url("fonts/{arch}") format("truetype");font-weight:100 900;font-display:block}}' for fam, arch in caras.items()]
    fam, tam = d['cap']
    fuera.append(f'.ev1-cap.mir{{font:700 {tam}px/1.2 "{fam}",sans-serif;letter-spacing:-.005em}}')
    if nombre == 'luz':
        fuera.append('.ev1-cap.mir{gap:0;row-gap:0;text-shadow:none;color:#14181b;align-items:center}'
                     '.ev1-cap.mir .w{background:#fdfdfb;padding:.10em .20em .13em;box-shadow:0 5px 14px rgba(20,30,38,.26)}')
    else:
        fuera.append('.ev1-cap.mir{gap:.27em;color:#fff7e6;text-shadow:0 0 3px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.85),0 0 26px rgba(0,0,0,.65)}')
    fuera.append(f'.ev1-cap.mir.quieta{{font-size:{round(tam * 1.65)}px;line-height:1.12}}')
    return fuera


def fuentes_de(nombre, publica):
    """Lo que la mirada necesita en `public/` del proyecto: sus letras, de la base, y la sala del proyector."""
    import shutil
    if nombre == 'proyector':
        shutil.copytree(AQUI / 'assets' / 'miradas', Path(publica) / 'assets' / 'miradas', dirs_exist_ok=True)
    destino = Path(publica) / 'assets' / 'ev1' / 'fonts'
    for f in (DE[nombre]['grande'], DE[nombre]['texto']):
        if f[1] and not (Path(destino) / f[1]).exists():
            Path(destino).mkdir(parents=True, exist_ok=True)
            shutil.copy(BASE_FUENTES / f[1], destino)


# ------------------------------------------------------------------ la cámara
class Camara:
    """Recorre el plano: en cada momento mira un punto (x, y) a una escala. Las capas que lleva se mueven con ella."""

    def __init__(self, c, estado):
        self.c, self.t, self.e = c, 0.0, estado
        self.tramos, self.cosas = [], []

    def hasta(self, t, estado=None, ease='none'):
        """De donde está a `estado` (o quieta), de su último segundo a `t`."""
        t = fr(t)
        if t <= self.t + 1e-6:
            if estado:
                self.e = estado
            return
        self.tramos.append((self.t, t, ease, self.e, estado or self.e))
        self.t, self.e = t, estado or self.e

    def lleva(self, id_, x, y, w, h, t0, t1, rot=0.0, prof=1.0):
        """La capa `id_` (de w × h, con su centro en (x, y) del plano), del segundo `t0` al `t1`. `prof`: 1, en el plano."""
        self.cosas.append((id_, x, y, w, h, fr(t0), fr(t1), rot, prof))

    @staticmethod
    def _en(estado, x, y, w, h, rot, prof):
        import math
        cx, cy, s = estado
        k = 1 + (s - 1) * prof
        a = math.radians(rot)
        # La esquina de arriba a la izquierda, girada con su centro.
        ex = x - (w / 2 * math.cos(a) - h / 2 * math.sin(a))
        ey = y - (w / 2 * math.sin(a) + h / 2 * math.cos(a))
        return (W / 2 + k * (ex - cx * prof), H / 2 + k * (ey - cy * prof), k)

    def cierra(self):
        """Escribe el movimiento de cada capa: un tramo de la línea de tiempo por tramo de la cámara que la alcanza."""
        for id_, x, y, w, h, t0, t1, rot, prof in self.cosas:
            suyos = [t for t in self.tramos if t[1] > t0 + 1e-6 and t[0] < t1 - 1e-6]
            de = suyos[0][3] if suyos else self.e
            p = self._en(de, x, y, w, h, rot, prof)
            self.c.pre.append(f'gsap.set("#{id_}",{{transformOrigin:"0 0",rotation:{rot:.3f},x:{p[0]:.2f},y:{p[1]:.2f},scale:{p[2]:.5f}}});')
            for a, b, ease, e0, e1 in suyos:
                q0, q1 = self._en(e0, x, y, w, h, rot, prof), self._en(e1, x, y, w, h, rot, prof)
                if max(abs(u - v) for u, v in zip(q0, q1)) < 1e-4:
                    self.c.at(f'tl.set("#{id_}",{{x:{q0[0]:.2f},y:{q0[1]:.2f},scale:{q0[2]:.5f}}},{a:.4f});')
                    continue
                self.c.at(f'tl.fromTo("#{id_}",{{x:{q0[0]:.2f},y:{q0[1]:.2f},scale:{q0[2]:.5f}}},{{x:{q1[0]:.2f},y:{q1[1]:.2f},scale:{q1[2]:.5f},'
                          f'duration:{b - a:.4f},ease:"{ease}",immediateRender:false}},{a:.4f});')


def _marco(w, h):
    return f'position:absolute;left:0;top:0;width:{w}px;height:{h}px'


# ------------------------------------------------------------------ las capas (cada una dice al Editor lo que es: PIEZA_DE)
def placa(c, t0, t1, src, w, h, z, hueco=None, encima='', estilo=''):
    """Una foto (o el primer cuadro de un clip) en su sitio del plano."""
    return c.clip(t0, t1, f'<img{declaracion.marca_de(hueco)} src="{src}" style="position:absolute;left:0;top:0;width:{w}px;height:{h}px;object-fit:cover">{encima}',
                  z, cls='', style=f'{_marco(w, h)};overflow:hidden;{estilo}', hueco=hueco)


def placa_clip(c, t0, t1, src, desde, w, h, z, hueco=None, estilo=''):
    """Un clip en su sitio del plano."""
    return c.video(t0, t1, src, max(0.0, desde), z, style=f'{_marco(w, h)};{estilo}', cls='clip', hueco=hueco)


def adorno(c, t0, t1, dentro, z, w=W, h=H, estilo=''):
    """Lo del lugar: la tira, la mesa, la sala, una sombra, un marco."""
    return c.clip(t0, t1, dentro, z, cls='', style=f'{_marco(w, h)};{estilo}')


def cabeza(ruta):
    """A qué altura del cuadro (0 a 1) empieza la cabeza en un recorte, para bajarlo y que la palabra asome por encima."""
    import subprocess
    import numpy as np
    r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', os.path.join('public', ruta), '-frames:v', '1', '-vf', 'alphaextract,scale=64:96',
                        '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True)
    if len(r.stdout) != 64 * 96:
        return 0.2
    hay = np.flatnonzero((np.frombuffer(r.stdout, np.uint8).reshape(96, 64) > 128).sum(1) >= 4)
    return float(hay[0] / 96) if len(hay) else 0.2


def persona(c, t0, t1, src, desde, z, filtro, escala=(1.0, 1.0), sombra=None, origen='50% 40%', baja=0):
    """Quien habla: su cámara a cuadro completo o su recorte (`baja`: cuántos px), con la sombra que deja detrás."""
    ids = []
    if sombra:
        v = c.video(t0, t1, src, desde, z - 1, style=f'left:{sombra[0]}px;top:{sombra[1] + baja}px;filter:brightness(0) blur({sombra[2]}px);opacity:{sombra[3]};transform-origin:{origen}')
        ids.append(v)
    ids.append(c.video(t0, t1, src, desde, z, style=f'top:{baja}px;filter:{filtro};transform-origin:{origen}'))
    for v in ids:
        c.pre.append(f'gsap.set("#{v}",{{scale:{escala[0]:.4f}}});')
        c.at(f'tl.fromTo("#{v}",{{scale:{escala[0]:.4f}}},{{scale:{escala[1]:.4f},duration:{fr(t1) - fr(t0):.4f},ease:"none",immediateRender:false}},{fr(t0):.4f});')
    return ids[-1]


def subtitulo_mirada(c, palabras, t_fin, y, z=60, quieta=False):
    """Una línea: cada palabra en su inicio, en su sitio desde el principio, con la letra de la mirada."""
    t0 = fr(palabras[0][1])
    ids = []
    for w, t in palabras:
        ids.append(c.uid('w'))
        c.at(f'tl.set("#{ids[-1]}",{{opacity:1}},{max(t0, fr(t)):.4f});')
    dentro = ''.join(f'<span id="{i}" class="w">{esc(w)}</span>' for i, (w, _) in zip(ids, palabras))
    c.clip(t0, t_fin, f'<div class="ev1-cap mir{" quieta" if quieta else ""}" style="top:calc({y} - 36px);">{dentro}</div>', z, cls='', style=ev1.FULL)
    return c.els[-1]['id']


def rotulo(c, t0, t1, texto, x, y, z, familia, fuente, em, tam, color, ancho, centro=True, estilo='', entra='sube', mayus=False):
    """La palabra grande de la mirada: un texto editable, con su caja. Se achica hasta caber en `ancho`."""
    texto = texto.upper() if mayus else texto
    pide = tam
    while tam > 40 and mide(texto, tam, fuente) > ancho:
        tam -= 2
    kid = c.uid('k')
    caja = declaracion.caja(ancho, max(pide, tam), em) if c.editables else ''
    lado = 'transform:translate(-50%,-50%);' if centro else 'transform:translateY(-50%);'
    dentro = (f'<div style="position:absolute;left:{x}px;top:{y}px;{lado}white-space:nowrap"><div id="{kid}" '
              f'style="font:700 {tam}px/1.04 \'{familia}\',serif;font-size:{tam}px;color:{color};white-space:nowrap;{estilo}"{caja}>{esc(texto)}</div></div>')
    c.clip(t0, t1, dentro, z, cls='', style=ev1.FULL)
    t = fr(t0)
    if entra == 'sube':
        c.at(f'tl.fromTo("#{kid}",{{opacity:0,y:{round(tam * .35)}}},{{opacity:1,y:0,duration:.26,ease:"power3.out",immediateRender:false}},{t:.4f});')
        c.pre.append(f'gsap.set("#{kid}",{{opacity:0}});')
    elif entra == 'enfoca':
        c.at(f'tl.fromTo("#{kid}",{{opacity:0,filter:"blur(16px)",scale:1.05}},{{opacity:1,filter:"blur(0px)",scale:1,duration:.3,ease:"power2.out",immediateRender:false}},{t:.4f});')
        c.pre.append(f'gsap.set("#{kid}",{{opacity:0}});')
    elif entra == 'cae':
        c.at(f'tl.fromTo("#{kid}",{{opacity:0,scale:1.22,rotation:-1.5}},{{opacity:1,scale:1,rotation:-1.5,duration:.16,ease:"power3.in",immediateRender:false}},{t:.4f});')
        c.pre.append(f'gsap.set("#{kid}",{{opacity:0,rotation:-1.5}});')
    return tam


for _que, _pieza in {'placa': 'material', 'placa_clip': 'material', 'persona': 'material', 'subtitulo_mirada': 'subtitulo', 'rotulo': 'texto'}.items():
    ev1.PIEZA_DE[_que] = _pieza


# ------------------------------------------------------------------ lo que se dibuja en cada placa
def calma(ruta):
    """Dónde hay menos que ver en una foto, arriba o abajo: ahí va la palabra grande. 0 a 1, desde arriba."""
    import cv2
    im = cv2.imread(os.path.join('public', ruta), cv2.IMREAD_GRAYSCALE)
    if im is None:
        return 0.16
    im = cv2.resize(im, (96, 128), interpolation=cv2.INTER_AREA)
    g = cv2.Laplacian(cv2.GaussianBlur(im, (3, 3), 0), cv2.CV_32F)
    ruido = lambda a, b: float(abs(g[int(128 * a):int(128 * b)]).mean())
    return 0.15 if ruido(0.05, 0.26) <= ruido(0.5, 0.71) * 1.25 else 0.6


class Lugar:
    """Lo común de las tres miradas: qué placa se mira, desde cuándo se ve y cómo se acerca la cámara."""
    nombre = ''
    UTIL = 1.0              # hasta dónde de la placa puede dibujar una lámina sin que la pise el subtítulo
    LLEGA = 0.42            # lo que tarda en llegar a la siguiente
    ANTES = 0.12            # cuánto antes de la palabra sale
    EASE = 'power3.inOut'
    SOMBRA = (46, 26, 22, .55)   # la que deja quien habla: x, y, desenfoque, cuánto

    def __init__(self, c, dur, idioma='es'):
        self.c, self.dur, self.idioma, d = c, dur, idioma, DE[self.nombre]
        self.w, self.h = d['placa']
        self.d, self.tema = d, d['tema']
        self.k = -1                      # la placa que se mira
        self.placas = []                 # [{x, y, rot, h (hecho), llega, sale, …}]
        self.t_llega = 0.0
        self.planos = []                 # los segundos en que la cámara va a un detalle: también cambia el plano
        self.quietas = []                # cada imagen, sin su clip: las que se ven de reojo antes de la primera y después de la última
        self.suenan = []                 # [(segundo, qué pasa)]: lo que suena, cuando la imagen se mueve
        c.css += css_de(self.nombre)
        self.cam = Camara(c, self.estado(self.sitio(0), 1.0))

    # -- el plano
    def sitio(self, k):
        """El centro y el giro de la placa k."""
        raise NotImplementedError

    def estado(self, sitio, s, punto=(0.5, 0.5), fija=0.0):
        """La cámara que deja el `punto` de una placa en su sitio del cuadro, a la escala `s`. Con `fija` 1, ese punto va al
        centro del cuadro; con 0, la placa se queda donde estaba."""
        x, y = sitio[0], sitio[1]
        cx, cy = self.d['centro']
        base = (x - (cx - W / 2) / s, y - (cy - H / 2) / s)
        ojo = (x + (punto[0] - 0.5) * self.w, y + (punto[1] - 0.5) * self.h)
        return (base[0] + (ojo[0] - base[0]) * fija, base[1] + (ojo[1] - base[1]) * fija, s)

    def a_la_vista(self, sitio, punto, s, fija):
        return self.estado(sitio, s, punto, fija)

    # -- una placa nueva
    def nueva(self, a, b, dibuja, foco=(0.5, 0.45), tipo='foto', detalle_t=None, hasta_s=None, corta=False):
        """La siguiente placa, de `a` a `b`. `dibuja(t0, t1, k)` la pone; la cámara llega, empuja y, en `detalle_t`, se acerca."""
        self.k += 1
        k, sitio = self.k, self.sitio(self.k)
        sale = max(self.cam.t, fr(a - (self.ANTES if a > 0 else 0)))
        llega = fr(sale + (self.LLEGA if a > 0 and not corta else 0))
        # Si el momento es muy corto, llega antes.
        llega = min(llega, fr(sale + max(3 / FPS, (b - sale) * 0.45))) if a > 0 else llega
        self.cam.hasta(sale)
        if llega > sale:
            self.cam.hasta(llega, self.estado(sitio, 1.0), self.EASE)
        else:
            self.cam.e = self.estado(sitio, 1.0)
        self.placas.append({'k': k, 'sitio': sitio, 'sale': sale, 'llega': llega, 'dibuja': dibuja, 'fin': b})
        self.t_llega = llega
        self.mira(llega, b, sitio, foco, tipo, detalle_t, hasta_s)
        return k

    def cabe(self, tipo, s):
        """Lo que se lee no se corta: a un dibujo, una hoja o una página, la cámara se acerca hasta que llena el ancho."""
        return min(s, max(1.04, W / self.w * 1.02)) if tipo in ('dibujo', 'hoja') else s

    def mira(self, a, b, sitio, foco, tipo, detalle_t, hasta_s):
        """Lo que hace la cámara mientras se mira: empuja despacio y, si dura, cambia de plano hacia lo que importa."""
        s1 = 1 + 0.045 * (b - a)
        fin = fr(b - self.ANTES)
        if detalle_t and a + 0.5 < detalle_t < fin - 0.5:
            s = self.cabe(tipo, hasta_s or (1.62 if tipo == 'foto' else 1.34))
            self.cam.hasta(detalle_t, self.estado(sitio, 1 + 0.045 * (detalle_t - a), foco, 0.0))
            corto = min(fr(detalle_t + 0.4), fin)
            self.cam.hasta(corto, self.estado(sitio, s, foco, 0.8), 'power3.inOut')
            self.planos.append(detalle_t)
            self.cam.hasta(fin, self.estado(sitio, s * (1 + 0.035 * (fin - corto)), foco, 0.8))
        elif fin > a:
            self.cam.hasta(fin, self.estado(sitio, s1, foco, 0.12))

    def rafaga(self, hs, a, b):
        """Muchas en poco tiempo: la cámara las pasa de largo y se queda en la última."""
        for h in hs:
            self.k += 1
            self.placas.append({'k': self.k, 'sitio': self.sitio(self.k), 'sale': a, 'llega': a, 'dibuja': self.imagen({**h, 'clip': None}), 'fin': b})
        self.cam.hasta(a)
        fin = fr(a + (b - a) * 0.78)
        self.cam.hasta(fin, self.estado(self.sitio(self.k), 1.0), 'power2.inOut')
        self.cam.hasta(b, self.estado(self.sitio(self.k), 1.03))
        self.placas[-1]['llega'] = self.t_llega = fin

    def tras_persona(self, a, b):
        """Detrás de quien habla recortado: el lugar sigue, más oscuro, para que se lea la palabra."""
        adorno(self.c, a, b, '', 14, estilo='background:rgba(8,8,9,.46)')

    def apaga(self, a, b):
        """El final: la luz del lugar se va y queda la sala a oscuras."""
        i = self.c.uid('ap')
        self.suenan.append((fr(a), 'apaga'))
        adorno(self.c, a, b, f'<div id="{i}" style="position:absolute;inset:0;background:#050506"></div>', 95)
        self.c.pre.append(f'gsap.set("#{i}",{{opacity:0}});')
        self.c.at(f'tl.to("#{i}",{{opacity:.9,duration:.12,ease:"none"}},{fr(a):.4f});tl.to("#{i}",{{opacity:1,duration:{max(.1, b - a - .2):.3f},ease:"none"}},{fr(a) + .13:.4f});')

    def suena(self):
        """Los golpes del lugar (banda.py), cada uno donde se mueve algo; dos casi a la vez no se pisan."""
        import banda
        import soundfile as sf
        van, antes = {}, -1.0
        Path('work/golpes').mkdir(parents=True, exist_ok=True)
        for t, que in sorted(self.suenan, key=lambda x: (x[0], x[1] != 'mega')):
            if t - antes < .11:
                continue
            k = van[que] = van.get(que, -1) + 1
            archivo = f'work/golpes/{que}-{self.nombre}-{k % 6}.wav'
            sf.write(archivo, banda.golpe(que, self.nombre, k), banda.SR)
            seguido = t - antes < .5
            self.c.cue(t - banda.ANTES.get((que, self.nombre), 0.0), archivo, round(banda.NIVEL[que] * (.2 if seguido else .26), 3))
            antes = t

    def termina(self):
        """Pone cada placa mientras puede verse (también de reojo, antes y después) y escribe el movimiento."""
        self.cam.hasta(self.dur)
        n = len(self.placas)
        for i, p in enumerate(self.placas):
            t0 = self.placas[i - 1]['sale'] if i else 0.0
            t1 = self.placas[i + 2]['llega'] if i + 2 < n else self.dur
            p['dibuja'](t0, max(t1, t0 + 1 / FPS), p)
        if n:
            # Antes de la primera y después de la última también hay tira, o mesa.
            self.vacia(0.0, self.placas[1]['llega'] if n > 1 else self.dur, {'k': -1, 'sitio': self.sitio(-1)})
            self.vacia(self.placas[-1]['sale'], self.dur, {'k': n, 'sitio': self.sitio(n)})
        self.cam.cierra()

    def pon(self, id_, p, t0, t1, dx=0.0, dy=0.0, w=None, h=None, rot=0.0, prof=1.0):
        """Una capa que va con la placa `p`, a (dx, dy) de su centro."""
        x, y, r = p['sitio']
        self.cam.lleva(id_, x + dx, y + dy, w or self.w, h or self.h, t0, t1, r + rot, prof)

    # -- qué lleva una placa
    def imagen(self, h, estilo='', encima=''):
        """El dibujo de una foto o un clip: la foto (o el primer cuadro del clip) mientras se ve de reojo, y el clip encima."""
        def dibuja(t0, t1, p):
            self.fondo_placa(t0, t1, p)
            self.pon(placa(self.c, t0, t1, h['lleno'], self.w, self.h, 4, h.get('hueco'), encima, self.borde() + estilo), p, t0, t1)
            if h.get('clip'):
                fin = min(t1, p.get('hasta', t1))
                self.pon(placa_clip(self.c, p['sale'], fin, h['clip'], h.get('de', 0.0), self.w, self.h, 5, h.get('hueco'), self.borde() + estilo), p, p['sale'], fin)
            self.encima_placa(t0, t1, p)
        if h.get('clip'):
            self.imagen({**h, 'clip': None}, estilo, encima)  # se apunta ella, sin el clip
        else:
            self.quietas.append(dibuja)
        return dibuja

    def dibujo(self, cosa, palabras, a, b):
        """Una lámina dibujada con lo que se dice (dibujos.py), en el material de la mirada."""
        html, js, pre = dibujos.lamina(self.c.uid, cosa, self.w, self.h, round(self.h * self.UTIL), self.tema, self.d, palabras, a, b, self.nombre)
        self.c.at(js)
        self.c.pre.append(pre)

        def dibuja(t0, t1, p):
            self.fondo_placa(t0, t1, p)
            self.pon(adorno(self.c, t0, t1, html, 4, self.w, self.h, 'overflow:hidden;' + self.borde()), p, t0, t1)
            self.encima_placa(t0, t1, p)
        return dibuja

    def hoja(self, hs, caen, a, b):
        """Varias cosas a la vez: llenan la placa por filas y cada una cae en su palabra."""
        filas = dibujos.filas(len(hs), VERTICAL)

        def dibuja(t0, t1, p):
            self.fondo_placa(t0, t1, p)
            hueco, n = 14, 0
            alto = (self.h - hueco * (len(filas) - 1)) / len(filas)
            for f, cuantas in enumerate(filas):
                ancho = (self.w - hueco * (cuantas - 1)) / cuantas
                for j in range(cuantas):
                    h, t = hs[n], caen[n]
                    ida = placa(self.c, max(t0, t), t1, h['lleno'], round(ancho), round(alto), 5 + n % 2, None, '', self.borde())
                    x = -self.w / 2 + j * (ancho + hueco) + ancho / 2
                    y = -self.h / 2 + f * (alto + hueco) + alto / 2
                    self.pon(ida, p, max(t0, t), t1, x, y, round(ancho), round(alto))
                    im = self.c.uid('im')
                    self.c.els[-1]['html'] = self.c.els[-1]['html'].replace('<img', f'<img id="{im}"', 1)
                    self.c.at(f'tl.fromTo("#{im}",{{scale:1.18,filter:"brightness(1.9)"}},{{scale:1.02,filter:"brightness(1)",duration:.3,ease:"power3.out",immediateRender:false}},{fr(t):.4f});')
                    n += 1
            self.encima_placa(t0, t1, p)
        return dibuja

    def pagina(self, h, mark_t, a, b):
        """La página de verdad, con lo que se dice resaltado como se resaltaría en este lugar."""
        ids = []

        def dibuja(t0, t1, p):
            self.fondo_placa(t0, t1, p)
            k = self.w / (h.get('ancho_px') or self.w)
            marcas = ''
            for n, (x, y, w, alto) in enumerate(h.get('marcas') or []):
                i = self.c.uid('mk')
                ids.append(i)
                marcas += self.marca(i, x * k, y * k, w * k, alto * k)
                t = fr((mark_t or a + 0.45) + 0.18 * n)
                self.c.pre.append(f'gsap.set("#{i}",{{scaleX:0}});')
                self.c.at(f'tl.fromTo("#{i}",{{scaleX:0}},{{scaleX:1,duration:.3,ease:"power2.inOut",immediateRender:false}},{t:.4f});')
            self.pon(placa(self.c, t0, t1, h['pagina'], self.w, self.h, 4, None, marcas, self.borde()), p, t0, t1)
            self.encima_placa(t0, t1, p)
        return dibuja

    def bajo_pagina(self, a, b):
        """El subtítulo nunca va encima de lo impreso en una página: desde ahí hacia abajo, la página se pierde en el lugar."""
        y = round(H * (float(self.sub_y('hoja').rstrip('%')) / 100 - (.066 if VERTICAL else .1)))
        tono = {'luz': '238,242,242', 'pantalla': '5,16,20'}.get(self.nombre, '17,13,9')
        adorno(self.c, a, b, f'<div style="position:absolute;left:0;top:{y}px;width:{W}px;height:{H - y}px;background:linear-gradient(180deg,rgba({tono},0),rgba({tono},.98) {round(H * .026)}px)"></div>', 34)

    def marca(self, i, x, y, w, h):
        return (f'<div id="{i}" style="position:absolute;left:{x - 8:.0f}px;top:{y + h - 3:.0f}px;width:{w + 16:.0f}px;height:9px;border-radius:6px;'
                f'background:{ROJO};transform-origin:0 50%"></div>')

    # -- lo que cambia en cada una
    def borde(self):
        return ''

    def fondo_placa(self, t0, t1, p):
        pass

    def encima_placa(self, t0, t1, p):
        pass

    def vacia(self, t0, t1, p):
        if self.quietas:
            self.quietas[min(3, len(self.quietas) - 1) if p['k'] < 0 else 0](t0, t1, p)
        else:
            self.fondo_placa(t0, t1, p)

    def lugar(self):
        pass

    def apagado(self, a, b):
        """«Nada», «nadie», un silencio: se va la luz del lugar, que se sigue adivinando."""
        adorno(self.c, a, b, '', 50, estilo='background:rgba(5,5,6,.93)')

    def acabado(self):
        """Lo último, sobre todo el video: lo que hace que la foto, el clip y tu cámara sean de la misma película."""

    def sub_y(self, suelo):
        return '50%'

    # -- la palabra grande y el capítulo, en el cuadro (no en el plano)
    def grande(self, texto, tipo, t, b, arriba):
        fam, _, fuente, em = self.d['grande']
        y = round(H * (0.205 if arriba else 0.60)) if VERTICAL else round(H * (0.2 if arriba else 0.66))
        ancho = round(W * 0.84) if VERTICAL else round(W * 0.56)
        tam = {'clave': 190, 'titulo': 150, 'choque': 230}[tipo]
        self.bajo_letra(t, b, y)
        rotulo(self.c, t, b, texto, *self.donde(y), 42, fam, fuente, em, tam, ROJO if tipo == 'choque' else self.tinta(), ancho, **self.manera(tipo))

    def donde(self, y):
        return self.d['centro'][0], y

    def tinta(self):
        return '#fff7e6'

    def manera(self, tipo):
        return {'estilo': 'text-shadow:0 3px 26px rgba(0,0,0,.75),0 1px 3px rgba(0,0,0,.6);letter-spacing:-.02em'}

    def bajo_letra(self, t, b, y):
        """La sombra que deja leer una palabra sobre la foto: baja desde el borde, o cruza sin que se vea dónde empieza."""
        i = self.c.uid('so')
        if y < H * .4:
            caja, tono = f'top:0;height:{round(y + H * .17)}px', 'rgba(6,6,7,.62) 0%,rgba(6,6,7,.52) 58%,rgba(6,6,7,0) 100%'
        else:
            caja, tono = f'top:{round(y - H * .24)}px;height:{round(H * .48)}px', 'rgba(6,6,7,0),rgba(6,6,7,.42) 34%,rgba(6,6,7,.42) 66%,rgba(6,6,7,0)'
        adorno(self.c, t, b, f'<div id="{i}" style="position:absolute;left:0;width:{W}px;{caja};background:linear-gradient(180deg,{tono})"></div>', 38)
        self.c.at(f'tl.fromTo("#{i}",{{opacity:0}},{{opacity:1,duration:.2,ease:"none",immediateRender:false}},{fr(t):.4f});')

    def capitulo(self, n, titulo, t, b):
        """El capítulo entra encima de su primera imagen, con su número: nunca una lámina de solo letras."""
        fam, _, fuente, em = self.d['grande']
        fin = min(b, t + 2.6)
        y = round(H * (0.215 if VERTICAL else 0.19))
        self.bajo_letra(t, fin, y)
        tam = rotulo(self.c, t, fin, titulo, *self.donde(y), 43, fam, fuente, em, 104, self.tinta(), round(W * (0.84 if VERTICAL else 0.6)), **self.manera('titulo'))
        f2 = self.d['texto']
        x, _ = self.donde(y)
        rotulo(self.c, t, fin, f'{dibujos.FIJOS["capitulo"][self.idioma]} {n}', x, y - round(tam * 1.0), 43, f2[0], f2[2], f2[3], 50, self.tinta(), 500, **self.manera('numero'))

    def roja(self, texto, t, b, y=None):
        """La palabra roja enorme, detrás de la cabeza: la marca del estilo, en la letra del lugar."""
        fam, fuente, em, _ = self.d['mega']
        y = y or round(H * (0.135 if VERTICAL else 0.19))
        tam = 620 if not VERTICAL else 470
        while mide(texto.upper(), tam, fuente) > W * 0.88:
            tam -= 4
        # Entera dentro del cuadro, también con una tilde encima de la mayúscula.
        alto = tam * (.62 if any(x in 'ÁÉÍÓÚÑÜ' for x in texto.upper()) else .40)
        y = max(y, round(alto + H * .035))
        rotulo(self.c, t, b, texto, W // 2, y, 20, fam, fuente, em, tam, ROJO, round(W * 0.88), mayus=True, entra='',
                     estilo='letter-spacing:-.03em;' + self.cuerpo_roja())
        return tam

    def cuerpo_roja(self):
        return 'text-shadow:0 14px 40px rgba(0,0,0,.45)'


class Pantalla(Lugar):
    """A cuadro completo: ni marco ni mesa. Dos cortes secos con un golpe de lente, y un barrido hacia la siguiente."""
    nombre = 'pantalla'
    UTIL = .74 if VERTICAL else .82
    LLEGA = 0.24
    ANTES = 0.06
    EASE = 'power4.inOut'

    def sitio(self, k):
        # Las imágenes van pegadas: la cámara corta de una a otra o la barre.
        return (k * W, 0.0, 0.0)

    def barre(self, k):
        return k % 3 == 2

    def estado(self, sitio, s, punto=(0.5, 0.5), fija=0.0):
        # La cámara nunca enseña más allá del borde de su imagen.
        x, y, s = super().estado(sitio, s, punto, fija)
        s = max(s, 1.0)
        mx, my = W / 2 * (1 - 1 / s), H / 2 * (1 - 1 / s)
        return (min(sitio[0] + mx, max(sitio[0] - mx, x)), min(sitio[1] + my, max(sitio[1] - my, y)), s)

    def nueva(self, a, b, dibuja, foco=(0.5, 0.45), tipo='foto', detalle_t=None, hasta_s=None, corta=False):
        return super().nueva(a, b, dibuja, foco, tipo, detalle_t, hasta_s, corta or not self.barre(self.k + 1))

    def mira(self, a, b, sitio, foco, tipo, detalle_t, hasta_s):
        if a > 0 and not self.barre(self.k) and b - a > .5:
            # El golpe de lente: entra cerca y se asienta en un cuarto de segundo.
            self.cam.e = self.estado(sitio, 1.0 if tipo == 'dibujo' else 1.16, foco, .4)
            self.cam.hasta(a + .24, self.estado(sitio, 1.0), 'power3.out')
            a = fr(a + .24)
        super().mira(a, b, sitio, foco, tipo, detalle_t, hasta_s)

    def lugar(self):
        adorno(self.c, 0, self.dur, '', 1, estilo='background:#050a0c')

    def fondo_placa(self, t0, t1, p):
        pass

    def vacia(self, t0, t1, p):
        pass

    def acabado(self):
        # La rejilla de tercios y las cuatro esquinas del visor: la marca de este aspecto.
        lineas = ''.join(f'<path d="M{W * k / 3:.0f} 0V{H}M0 {H * k / 3:.0f}H{W}"/>' for k in (1, 2))
        m, q = 40, 54
        esq = ''.join(f'<path d="M{x} {y + sy * q}V{y}H{x + sx * q}"/>' for x, sx in ((m, 1), (W - m, -1)) for y, sy in ((m, 1), (H - m, -1)))
        adorno(self.c, 0, self.dur, f'<svg width="{W}" height="{H}" fill="none" stroke="#e9fbff"><g stroke-width="1.5" opacity=".13">{lineas}</g><g stroke-width="4" opacity=".6">{esq}</g></svg>', 36)
        adorno(self.c, 0, self.dur, '', 83, estilo='background:radial-gradient(ellipse 86% 80% at 50% 46%,rgba(0,0,0,0) 56%,rgba(2,10,14,.5) 100%)')
        adorno(self.c, 0, self.dur, '', 35, estilo=f'background:linear-gradient(180deg,rgba(2,10,14,0) {"60%" if VERTICAL else "68%"},rgba(2,10,14,.66) {"77%" if VERTICAL else "90%"},rgba(2,10,14,.5) 100%)')

    def tinta(self):
        return '#f6fdff'

    def manera(self, tipo):
        return {'estilo': 'text-shadow:0 4px 0 rgba(0,0,0,.35),0 6px 30px rgba(0,0,0,.6);letter-spacing:.005em', 'mayus': tipo != 'numero', 'entra': 'cae' if tipo == 'choque' else 'sube'}

    def sub_y(self, suelo):
        return {'negro': '50%'}.get(suelo, '77.5%' if VERTICAL else '90%')


class Microfilm(Lugar):
    nombre = 'microfilm'
    UTIL = .81 if VERTICAL else .85
    EASE = 'back.inOut(1.25)'
    LLEGA = 0.40
    PASO = 1292 if VERTICAL else 1292

    def sitio(self, k):
        return (0.0, k * self.PASO, 0.0) if VERTICAL else (k * self.PASO, 0.0, 0.0)

    def lugar(self):
        # La mesa del lector, encendida: se ve por las perforaciones y entre cuadro y cuadro.
        adorno(self.c, 0, self.dur, '', 1, estilo='background:radial-gradient(ellipse 70% 60% at 50% 50%,#fff3d2,#d9bd84 60%,#7d6338)')

    def fondo_placa(self, t0, t1, p):
        """El trozo de tira de este cuadro: su base, sus perforaciones y las marcas del borde."""
        w, h = (W, self.PASO + 2) if VERTICAL else (self.PASO + 2, H)
        lado, paso = 68 if VERTICAL else 75, self.PASO / 8
        d = ''
        for k in range(8):
            q = (k + 0.5) * paso
            for orilla in (0, 1):
                x, y = ((W - 50 if orilla else 14), q - 30) if VERTICAL else (q - 30, (H - 53 if orilla else 15))
                a, b = (36, 60) if VERTICAL else (60, 38)
                d += f'M{x + 8} {y}h{a - 16}q8 0 8 8v{b - 16}q0 8 -8 8h{-(a - 16)}q-8 0 -8 -8v{-(b - 16)}q0 -8 8 -8z'
        base = (f'<svg width="{w}" height="{h}" style="position:absolute;left:0;top:0"><path fill-rule="evenodd" fill="#1b170f" d="M0 0H{w}V{h}H0Z{d}"/>'
                f'<path d="{d}" fill="none" stroke="#5a4a2c" stroke-width="2"/></svg>')
        n = p['k'] + 1
        f = self.d['texto'][0]
        if not VERTICAL:
            base += f'<div style="position:absolute;left:{w * .5 + 8:.0f}px;top:{H - lado + 14}px;font:700 34px/1 \'{f}\';color:#d8a94d">{n}</div>'
        i = adorno(self.c, t0, t1, base, 3, w, h)
        self.pon(i, p, t0, t1, w=w, h=h)

    def borde(self):
        return 'border-radius:16px;'

    def encima_placa(self, t0, t1, p):
        # La orilla del cuadro y las rayas del uso, que van con la película.
        import random
        r = random.Random(p['k'] * 7 + 3)
        rayas = ''.join(f'<div style="position:absolute;left:{r.uniform(3, 97):.1f}%;top:{r.uniform(0, 50):.0f}%;width:{r.choice((1, 2))}px;height:{r.uniform(20, 60):.0f}%;'
                        f'background:rgba(255,248,225,{r.uniform(.10, .28):.2f})"></div>' for _ in range(5))
        i = adorno(self.c, t0, t1, f'{rayas}<div style="position:absolute;inset:0;border-radius:16px;box-shadow:inset 0 0 0 3px rgba(20,16,8,.9),inset 0 0 90px rgba(10,8,3,.62)"></div>', 7, self.w, self.h, 'overflow:hidden;border-radius:16px;')
        self.pon(i, p, t0, t1)

    def marca(self, i, x, y, w, h):
        # Lápiz graso rojo sobre la película: un trazo que no es del todo recto.
        return (f'<div id="{i}" style="position:absolute;left:{x - 12:.0f}px;top:{y + h - 8:.0f}px;width:{w + 24:.0f}px;height:20px;transform-origin:0 50%">'
                f'<svg width="100%" height="20" viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 10Q22 4 46 9T100 8" fill="none" stroke="{ROJO}" stroke-width="9" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></div>')

    def acabado(self):
        adorno(self.c, 0, self.dur, '', 82, estilo='background:#f0dfb6;mix-blend-mode:multiply;opacity:.62')
        adorno(self.c, 0, self.dur, '', 83, estilo='background:radial-gradient(ellipse 78% 74% at 50% 48%,rgba(0,0,0,0) 52%,rgba(8,6,2,.62) 100%)')
        adorno(self.c, 0, self.dur, '', 37, estilo=f'background:linear-gradient(180deg,rgba(8,6,2,0) {"58%" if VERTICAL else "66%"},rgba(8,6,2,.62) {"76%" if VERTICAL else "90%"},rgba(8,6,2,.45) 100%)')

    def sub_y(self, suelo):
        return {'negro': '50%'}.get(suelo, '75.5%' if VERTICAL else '87%')


class Proyector(Lugar):
    nombre = 'proyector'
    LLEGA = 0.0
    ANTES = 0.10

    def sitio(self, k):
        return (0.0, 0.0, 0.0)

    def lugar(self):
        # La sala, dibujada una vez por formato (assets/miradas/): la pared, el suelo y las sillas, con la luz del aparato.
        w, h = (W, H)
        cx, cy = self.d['centro']
        i = adorno(self.c, 0, self.dur, f'<img src="assets/miradas/sala-{"v" if VERTICAL else "h"}.jpg" style="position:absolute;left:0;top:0;width:{w}px;height:{h}px">', 1, w, h)
        self.cam.lleva(i, W / 2 - cx, H / 2 - cy, w, h, 0, self.dur)
        j = adorno(self.c, 0, self.dur, f'<img src="assets/miradas/sillas-{"v" if VERTICAL else "h"}.webp" style="position:absolute;left:0;top:0;width:{w}px;height:{h}px">', 12, w, h)
        self.cam.lleva(j, W / 2 - cx, H / 2 - cy, w, h, 0, self.dur, prof=1.0)

    def nueva(self, a, b, dibuja, foco=(0.5, 0.45), tipo='foto', detalle_t=None, hasta_s=None, corta=False):
        k = super().nueva(a, b, dibuja, foco, tipo, detalle_t, hasta_s, corta)
        if a > 0:
            # El hueco oscuro entre una diapositiva y la otra.
            self.placas[-1]['sale'] = self.placas[-1]['llega']
        return k

    def mira(self, a, b, sitio, foco, tipo, detalle_t, hasta_s):
        # Cada diapositiva empieza más cerca o más lejos que la anterior: cambia el plano, no solo la imagen.
        de = 1.0 if tipo in ('dibujo', 'hoja') else (1.0, 1.2, 1.06, 1.3)[self.k % 4]
        fin = fr(b - self.ANTES)
        self.cam.e = self.estado(sitio, de, foco, 0.25 if de > 1.1 else 0)
        if detalle_t and a + 0.5 < detalle_t < fin - 0.5:
            s = self.cabe(tipo, max(hasta_s or 1.5, de + 0.25))
            self.cam.hasta(detalle_t, self.estado(sitio, de * (1 + 0.03 * (detalle_t - a)), foco, 0.25 if de > 1.1 else 0))
            corto = min(fr(detalle_t + 0.7), fin)
            self.cam.hasta(corto, self.estado(sitio, s, foco, 0.75), 'power2.inOut')
            self.planos.append(detalle_t)
            self.cam.hasta(fin, self.estado(sitio, s * (1 + 0.03 * (fin - corto)), foco, 0.75))
        elif fin > a:
            self.cam.hasta(fin, self.estado(sitio, de * (1 + 0.045 * (fin - a)), foco, 0.25 if de > 1.1 else 0.05))

    def termina(self):
        self.cam.hasta(self.dur)
        n = len(self.placas)
        for i, p in enumerate(self.placas):
            t0 = p['llega']
            t1 = self.placas[i + 1]['llega'] - (2 / FPS if i + 1 < n else 0) if i + 1 < n else self.dur
            p['dibuja'](t0, max(t1, t0 + 2 / FPS), p)
            if t1 < self.dur:
                # Entre una diapositiva y la siguiente, el aparato no echa luz.
                x, y, _ = p['sitio']
                self.cam.lleva(adorno(self.c, t1, t1 + 2 / FPS, '', 3, self.w + 20, self.h + 20, 'background:#1c1210;filter:blur(3px)'), x, y, self.w + 20, self.h + 20, t1, t1 + 2 / FPS)
        self.cam.cierra()

    def fondo_placa(self, t0, t1, p):
        p['hasta'] = t1
        p['van'] = len(self.cam.cosas)

    def borde(self):
        return 'border-radius:10px;mix-blend-mode:multiply;'

    def encima_placa(self, t0, t1, p):
        # Entra desenfocada y un pelo caída, y se asienta: todas las capas de la placa a la vez.
        suyas = [x[0] for x in self.cam.cosas[p['van']:]] if t0 > 0 else []  # la primera ya está enfocada: el video no abre borroso
        for i in suyas:
            self.c.pre.append(f'gsap.set("#{i}",{{filter:"blur(14px) brightness(1.5)"}});')
            self.c.at(f'tl.fromTo("#{i}",{{filter:"blur(14px) brightness(1.5)"}},{{filter:"blur(0px) brightness(1.12)",duration:.34,ease:"power2.out",immediateRender:false}},{fr(t0):.4f});')

    def acabado(self):
        adorno(self.c, 0, self.dur, '', 83, estilo='background:radial-gradient(ellipse 80% 76% at 50% 46%,rgba(0,0,0,0) 50%,rgba(10,4,6,.6) 100%)')
        adorno(self.c, 0, self.dur, '', 82, estilo='background:#ffe3c2;mix-blend-mode:multiply;opacity:.5')
        adorno(self.c, 0, self.dur, '', 37, estilo=f'background:linear-gradient(180deg,rgba(14,6,8,0) {"66%" if VERTICAL else "74%"},rgba(14,6,8,.66) {"80%" if VERTICAL else "93%"},rgba(14,6,8,.5) 100%)')

    def manera(self, tipo):
        return {'estilo': 'text-shadow:0 0 34px rgba(255,214,160,.45),0 3px 22px rgba(0,0,0,.8);letter-spacing:-.02em', 'entra': 'enfoca'}

    def sub_y(self, suelo):
        return {'negro': '50%'}.get(suelo, '78.5%' if VERTICAL else '90.5%')


class Luz(Lugar):
    nombre = 'luz'
    LLEGA = 0.55
    ANTES = 0.16
    EASE = 'power3.inOut'

    def sitio(self, k):
        if VERTICAL:
            return ((-34.0, 30.0, -14.0)[k % 3], k * 1346.0, (-1.1, 0.8, 0.35)[k % 3])
        return (k * 1352.0, (0.0, 26.0, -18.0)[k % 3], (-0.7, 0.9, 0.3)[k % 3])

    def lugar(self):
        adorno(self.c, 0, self.dur, '', 1, estilo='background:radial-gradient(ellipse 80% 70% at 50% 45%,#ffffff,#e7ecec 62%,#b9c4c6)')

    def fondo_placa(self, t0, t1, p):
        """El trozo de mesa de esta placa: la cuadrícula del cristal, la regla y la sombra de la placa."""
        w, h = (W + 700, 1350) if VERTICAL else (1356, H + 500)
        reja = ('background-image:linear-gradient(90deg,rgba(40,70,80,.13) 1.5px,transparent 1.5px),linear-gradient(rgba(40,70,80,.13) 1.5px,transparent 1.5px);'
                'background-size:113px 113px')
        i = adorno(self.c, t0, t1, '', 2, w, h, reja)
        x, y, _ = p['sitio']
        self.cam.lleva(i, 0 if VERTICAL else x, y if VERTICAL else 0, w, h, t0, t1)
        # La regla de acero, junto a la placa.
        largo, grueso = 980, 78
        raya = ''.join(f'<path d="M{k * 14 + 12} 0V{34 if k % 10 == 0 else 24 if k % 5 == 0 else 15}" stroke="#20282c" stroke-width="{3 if k % 10 == 0 else 2}"/>' for k in range(69))
        num = ''.join(f'<text x="{k * 140 + 18}" y="62" font-family="EV1 Jet" font-size="26" font-weight="700" fill="#20282c">{k}</text>' for k in range(7))
        regla = adorno(self.c, t0, t1, f'<svg width="{largo}" height="{grueso}">{raya}{num}</svg>', 3, largo, grueso,
                       'background:linear-gradient(180deg,#eef1f1,#bcc6c8 45%,#dfe5e5 60%,#a7b2b5);border-radius:3px;box-shadow:0 10px 18px rgba(20,34,40,.35)')
        if VERTICAL:
            lado = 1 if p['k'] % 2 else -1
            self.cam.lleva(regla, lado * (W / 2 - 14), y + 120, largo, grueso, t0, t1, 90 if lado < 0 else -90)
        else:
            self.cam.lleva(regla, x - 60 + 90 * (p['k'] % 3), -(H / 2 + 6) + 62, largo, grueso, t0, t1, 0)
        s = adorno(self.c, t0, t1, '', 3, self.w + 44, self.h + 44, 'background:#101416;border-radius:10px;box-shadow:0 3px 5px rgba(16,28,34,.5),0 26px 46px rgba(16,28,34,.42)')
        self.pon(s, p, t0, t1, w=self.w + 44, h=self.h + 44)

    def encima_placa(self, t0, t1, p):
        # El brillo del acetato y la muesca de la placa.
        i = adorno(self.c, t0, t1, '<div style="position:absolute;inset:0;background:linear-gradient(118deg,rgba(255,255,255,.20),rgba(255,255,255,0) 26%,rgba(255,255,255,0) 70%,rgba(255,255,255,.10))"></div>', 7, self.w, self.h)
        self.pon(i, p, t0, t1)

    def lupa(self, h, a, b, foco, z=2.3):
        """La lupa llega desde fuera, se para en lo que importa y lo que se ve dentro es de verdad ese trozo, más grande."""
        p = self.placas[-1]
        r = 250 if VERTICAL else 235
        fx, fy = foco[0] * self.w, foco[1] * self.h
        de = (fx + (520 if foco[0] < .55 else -520), fy + 620)
        lid, iid = self.c.uid('lu'), self.c.uid('li')
        self.planos.append(a)
        dentro = (f'<div style="position:absolute;inset:0;border-radius:50%;overflow:hidden;background:#111"><img id="{iid}" src="{h["lleno"]}" style="position:absolute;left:0;top:0;'
                  f'width:{self.w * z:.0f}px;height:{self.h * z:.0f}px;object-fit:cover"></div>'
                  '<div style="position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 16px #15191b,inset 0 0 0 19px #5b676b,inset 0 18px 46px 10px rgba(0,0,0,.42);'
                  'background:radial-gradient(circle at 32% 24%,rgba(255,255,255,.42),rgba(255,255,255,0) 34%)"></div>')
        capa = adorno(self.c, a, b, f'<div id="{lid}" style="position:absolute;inset:0;border-radius:50%;box-shadow:0 30px 60px rgba(14,24,30,.5)">{dentro}</div>', 9, 2 * r, 2 * r)
        self.pon(capa, p, a, b, fx - self.w / 2, fy - self.h / 2, 2 * r, 2 * r)
        va = f'duration:.6,ease:"power3.out",immediateRender:false}},{fr(a):.4f});'
        self.c.at(f'tl.fromTo("#{lid}",{{x:{de[0] - fx:.0f},y:{de[1] - fy:.0f}}},{{x:0,y:0,{va}')
        self.c.at(f'tl.fromTo("#{iid}",{{x:{r - z * de[0]:.1f},y:{r - z * de[1]:.1f}}},{{x:{r - z * fx:.1f},y:{r - z * fy:.1f},{va}')
        self.c.pre.append(f'gsap.set("#{lid}",{{x:{de[0] - fx:.0f},y:{de[1] - fy:.0f}}});')

    def bajo_letra(self, t, b, y):
        pass

    def tras_persona(self, a, b):
        adorno(self.c, a, b, '', 14, estilo='background:rgba(250,252,251,.58)')

    def tinta(self):
        return '#14181b'

    def donde(self, y):
        return (W // 2 if VERTICAL else self.d['centro'][0] + 150), y

    def manera(self, tipo):
        # Una etiqueta de papel, con su sombra: la palabra se lee sobre cualquier foto.
        rojo = tipo == 'choque'
        return {'entra': 'cae' if tipo != 'numero' else 'sube', 'estilo': f'background:{ROJO if rojo else "#fdfdfb"};{"color:#fff;" if rojo else ""}padding:.10em .22em .14em;'
                'box-shadow:0 4px 6px rgba(16,28,34,.35),0 22px 40px rgba(16,28,34,.34);letter-spacing:-.02em'}

    def apagado(self, a, b):
        adorno(self.c, a, b, '', 50, estilo='background:rgba(9,14,17,.92)')

    def acabado(self):
        adorno(self.c, 0, self.dur, '', 83, estilo='background:radial-gradient(ellipse 85% 80% at 50% 46%,rgba(0,0,0,0) 62%,rgba(18,34,40,.30) 100%)')

    def cuerpo_roja(self):
        return 'text-shadow:0 5px 6px rgba(60,0,2,.35),0 24px 44px rgba(16,28,34,.35)'

    def sub_y(self, suelo):
        return {'negro': '50%'}.get(suelo, '77.5%' if VERTICAL else '90.5%')


LUGARES = {'pantalla': Pantalla, 'microfilm': Microfilm, 'proyector': Proyector, 'luz': Luz}
