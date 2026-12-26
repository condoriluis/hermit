"""dibujo.py — el video largo de cada proyecto de prueba de «Clips»: gente dibujada que habla, con la boca al ritmo de una
voz hecha de armónicos. Nadie es una persona real y lo que cuentan es inventado. Pide NumPy y Pillow.
"""
import json
import math
import re
import subprocess
import wave
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H, FPS, TASA = 1920, 1080, 30, 48000
VOCALES = {"a": (780, 1300, 2500), "e": (480, 1900, 2550), "i": (300, 2250, 2950), "o": (500, 900, 2450), "u": (330, 800, 2300)}
SIN_TILDE = str.maketrans("áéíóúü", "aeiouu")


# ---------- La voz ----------

def _silaba(vocal: str, tono: tuple[float, float], dura: float, voz: float, azar) -> np.ndarray:
    n = int(dura * TASA)
    t = np.arange(n) / TASA
    f0 = np.linspace(*tono, n) * (1 + 0.006 * np.sin(2 * np.pi * 5.3 * t))
    fase = 2 * np.pi * np.cumsum(f0) / TASA
    onda, medio = np.zeros(n), sum(tono) / 2
    for h in range(1, int(4600 / medio) + 1):
        f = medio * h
        peso = sum(a / (1 + ((f - c * voz) / b) ** 2) for c, b, a in zip(VOCALES[vocal], (90, 130, 190), (1, 0.55, 0.25)))
        onda += (peso + 0.02) / h ** 0.55 * np.sin(h * fase)
    ataque = np.minimum(1, t / 0.022) * np.minimum(1, (dura - t) / 0.05)
    # Una consonante delante: un soplo corto.
    m = int(0.028 * TASA)
    soplo = np.diff(azar.standard_normal(m + 1)) * np.hanning(m) * 0.06
    onda = onda * ataque
    onda[:m] += soplo
    return onda


def hablar(texto: str, tono: float, voz: float, semilla: int, ritmo: float = 4.9) -> np.ndarray:
    """Una frase: una sílaba por vocal, con la entonación que baja al final, o sube si pregunta."""
    azar = np.random.default_rng(semilla)
    ps, trozos = texto.split(), []
    total = sum(max(1, len(re.findall(r"[aeiou]+", p.lower().translate(SIN_TILDE)))) for p in ps)
    k = 0
    for p in ps:
        silabas = re.findall(r"[aeiou]+", p.lower().translate(SIN_TILDE)) or ["e"]
        for j, s in enumerate(silabas):
            u = k / max(total - 1, 1)
            cae = 1.12 - 0.26 * u + (0.34 * max(0, u - 0.75) * 4 if "?" in texto else 0)
            fuerza = 1.05 if j == max(0, len(silabas) - 2) else 0.9
            a = tono * cae * fuerza * azar.uniform(0.97, 1.03)
            dura = azar.uniform(0.85, 1.15) / ritmo * (1.35 if k == total - 1 else 1)
            trozos.append(_silaba(s[0], (a, a * 0.95), dura, voz, azar) * fuerza)
            k += 1
        trozos.append(np.zeros(int(TASA * (0.16 if p[-1] in ",;:" else 0.012))))
    return np.concatenate(trozos)


def musica(archivo: Path) -> None:
    """Una cama suave de cuatro acordes, 24 s, para oír cómo queda bajo las voces."""
    t = np.arange(6 * TASA) / TASA
    sube = np.minimum(1, np.minimum(t / 1.2, (6 - t) / 1.2))
    acorde = lambda fs: sum(np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t + 0.6) for f in fs) * sube
    pulso = sum(np.where(t >= k * 0.75, np.sin(2 * np.pi * 880 / 2 ** (k % 4 / 4) * (t - k * 0.75)) * np.exp(-6 * np.maximum(t - k * 0.75, 0)), 0) for k in range(8))
    escribir_wav(archivo, np.concatenate([acorde(fs) + 0.5 * pulso for fs in ((196, 247, 294), (165, 196, 247), (131, 196, 330), (147, 220, 294))]))


def escribir_wav(archivo: Path, onda: np.ndarray) -> None:
    onda = onda / max(1e-6, np.abs(onda).max()) * 0.6
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(TASA)
        w.writeframes((onda * 32000).astype("<i2").tobytes())


# ---------- La gente ----------

@dataclass(frozen=True)
class Persona:
    x: float  # el centro de la cabeza
    y: float
    talla: float  # el alto de la cabeza, en px
    piel: str
    pelo: str
    corte: str  # corto, largo, mono
    ropa: str
    tono: float
    voz: float = 1.0
    gafas: bool = False
    barba: bool = False
    mira: float = 0.0  # hacia dónde: -1, izquierda; 1, derecha
    delantal: str = ""


def rgb(h: str, luz: float = 1.0) -> tuple[int, int, int]:
    return tuple(int(min(255, int(h[i:i + 2], 16) * luz)) for i in (1, 3, 5))


def _suave(lienzo: Image.Image, forma, color, difuso: float) -> None:
    """Una luz o una sombra sin orilla."""
    capa = Image.new("L", lienzo.size, 0)
    forma(ImageDraw.Draw(capa))
    capa = capa.filter(ImageFilter.GaussianBlur(difuso))
    capa = Image.composite(capa, Image.new("L", lienzo.size, 0), lienzo.getchannel("A"))
    lienzo.paste(Image.new("RGBA", lienzo.size, (*color, 255)), (0, 0), capa.point(lambda v: v // 2))


def cabeza(p: Persona, boca: int, ojos: int) -> Image.Image:
    """La cabeza en un cuadro de 2x2 veces su talla, con la boca de 0 (cerrada) a 5 y los ojos abiertos (1) o no."""
    e = 2
    T = p.talla * e
    im = Image.new("RGBA", (int(T * 2), int(T * 2)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy, m = T, T, p.mira * T * 0.06
    piel, pelo = rgb(p.piel), rgb(p.pelo)
    a, b = T * 0.37, T * 0.5
    if p.corte == "largo":
        d.rounded_rectangle((cx - a * 1.24, cy - b * 0.95, cx + a * 1.24, cy + b * 1.35), a * 0.9, fill=rgb(p.pelo, 0.8))
    if p.corte == "mono":
        d.ellipse((cx - a * 0.5, cy - b * 1.55, cx + a * 0.5, cy - b * 0.75), fill=rgb(p.pelo, 0.85))
    for s in (-1, 1):
        d.ellipse((cx + s * a * 0.98 - T * 0.06, cy - T * 0.06, cx + s * a * 0.98 + T * 0.06, cy + T * 0.1), fill=rgb(p.piel, 0.88))
    d.rounded_rectangle((cx - a, cy - b, cx + a, cy + b), a * 0.92, fill=piel)
    _suave(im, lambda q: q.ellipse((cx + a * 0.25, cy - b, cx + a * 1.7, cy + b * 1.1), fill=130), rgb(p.piel, 0.55), T * 0.09)
    _suave(im, lambda q: q.ellipse((cx - a * 0.9, cy - b * 0.5, cx - a * 0.1, cy + b * 0.35), fill=90), rgb(p.piel, 1.25), T * 0.1)
    for s in (-1, 1):
        _suave(im, lambda q, s=s: q.ellipse((cx + s * a * 0.55 - T * 0.09 + m, cy + T * 0.08, cx + s * a * 0.55 + T * 0.09 + m, cy + T * 0.22), fill=80),
               (214, 96, 84), T * 0.03)
    d = ImageDraw.Draw(im)
    if p.barba:
        d.rounded_rectangle((cx - a * 0.98, cy + T * 0.1, cx + a * 0.98, cy + b * 1.02), a * 0.8, fill=rgb(p.pelo, 0.95))
        d.rounded_rectangle((cx - a * 0.78, cy - T * 0.1, cx + a * 0.78, cy + T * 0.2), a * 0.4, fill=piel)
    # El pelo, con su raya.
    if p.corte == "corto":
        d.pieslice((cx - a * 1.08, cy - b * 1.16, cx + a * 1.08, cy + b * 0.5), 180, 360, fill=pelo)
        d.ellipse((cx - a * 0.86, cy - b * 0.62, cx + a * 0.98, cy + b * 0.1), fill=piel)
    else:
        d.pieslice((cx - a * 1.12, cy - b * 1.18, cx + a * 1.12, cy + b * 0.7), 180, 360, fill=pelo)
        d.polygon([(cx - a * 0.98, cy + b * 0.02), (cx - a * 0.2, cy - b * 0.72), (cx + a * 0.98, cy + b * 0.02), (cx + a * 0.8, cy + b * 0.12), (cx - a * 0.8, cy + b * 0.12)], fill=piel)
    # Ojos, cejas y nariz.
    for s in (-1, 1):
        x, y = cx + s * T * 0.155 + m, cy - T * 0.02
        if ojos:
            d.ellipse((x - T * 0.062, y - T * 0.044, x + T * 0.062, y + T * 0.044), fill=(250, 248, 244))
            d.ellipse((x - T * 0.034 + m * 0.35, y - T * 0.036, x + T * 0.034 + m * 0.35, y + T * 0.036), fill=(48, 34, 28))
            d.ellipse((x - T * 0.004 + m * 0.35, y - T * 0.026, x + T * 0.014 + m * 0.35, y - T * 0.008), fill=(255, 255, 255))
        d.arc((x - T * 0.07, y - T * 0.055, x + T * 0.07, y + T * 0.06), 190 if ojos else 20, 350 if ojos else 160, fill=rgb(p.pelo, 0.6), width=int(T * 0.014))
        d.arc((x - T * 0.085, y - T * 0.13, x + T * 0.085, y - T * 0.02), 205, 335, fill=rgb(p.pelo, 0.75), width=int(T * 0.024))
        if p.gafas:
            d.rounded_rectangle((x - T * 0.115, y - T * 0.085, x + T * 0.115, y + T * 0.085), T * 0.05, outline=(38, 40, 46), width=int(T * 0.016))
    if p.gafas:
        d.line((cx + m - T * 0.042, cy - T * 0.03, cx + m + T * 0.042, cy - T * 0.03), fill=(38, 40, 46), width=int(T * 0.016))
    d.arc((cx + m * 1.4 - T * 0.05, cy + T * 0.02, cx + m * 1.4 + T * 0.05, cy + T * 0.13), 20, 160, fill=rgb(p.piel, 0.68), width=int(T * 0.016))
    # La boca.
    x, y, w, h = cx + m * 1.2, cy + T * 0.265, T * (0.105 + 0.008 * boca), T * 0.026 * boca
    if boca:
        d.rounded_rectangle((x - w, y - h * 0.6, x + w, y + h), max(h * 0.75, 2), fill=(92, 28, 30))
        if boca > 1:
            d.rounded_rectangle((x - w * 0.72, y - h * 0.6, x + w * 0.72, y - h * 0.6 + T * 0.022), T * 0.008, fill=(250, 246, 240))
        if boca > 2:
            d.ellipse((x - w * 0.55, y + h * 0.35, x + w * 0.55, y + h * 1.05), fill=(206, 92, 92))
    else:
        d.arc((x - w, y - T * 0.05, x + w, y + T * 0.03), 25, 155, fill=(140, 62, 56), width=int(T * 0.018))
    return im.resize((int(p.talla * 2), int(p.talla * 2)), Image.LANCZOS)


def cuerpo(p: Persona) -> Image.Image:
    """Los hombros y el pecho, de la barbilla para abajo."""
    T = p.talla
    im = Image.new("RGBA", (int(T * 3.2), int(T * 3.4)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = T * 1.6
    d.rounded_rectangle((cx - T * 0.17, 0, cx + T * 0.17, T * 0.6), T * 0.1, fill=rgb(p.piel, 0.8))
    d.rounded_rectangle((cx - T * 0.98, T * 0.27, cx + T * 0.98, T * 5), T * 0.42, fill=rgb(p.ropa))
    d.polygon([(cx - T * 0.27, T * 0.25), (cx + T * 0.27, T * 0.25), (cx, T * 0.68)], fill=rgb(p.piel, 0.84))
    d.line([(cx - T * 0.29, T * 0.25), (cx, T * 0.7), (cx + T * 0.29, T * 0.25)], fill=rgb(p.ropa, 1.3), width=int(T * 0.06), joint="curve")
    if p.delantal:
        d.rounded_rectangle((cx - T * 0.56, T * 0.95, cx + T * 0.56, T * 5), T * 0.08, fill=rgb(p.delantal))
        for s in (-1, 1):
            d.line([(cx + s * T * 0.5, T * 1.0), (cx + s * T * 0.36, T * 0.3)], fill=rgb(p.delantal), width=int(T * 0.09))
    _suave(im, lambda q: q.rectangle((cx + T * 0.35, 0, cx + T * 1.6, T * 3.4), fill=120), rgb(p.ropa, 0.45), T * 0.25)
    _suave(im, lambda q: q.ellipse((cx - T * 1.0, T * 0.2, cx - T * 0.3, T * 1.3), fill=70), rgb(p.ropa, 1.6), T * 0.2)
    return im


def mano(p: Persona) -> Image.Image:
    T = p.talla
    im = Image.new("RGBA", (int(T * 1.0), int(T * 1.6)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = T * 0.5
    d.rounded_rectangle((c - T * 0.17, T * 0.42, c + T * 0.17, T * 1.7), T * 0.14, fill=rgb(p.ropa, 0.92))
    d.rounded_rectangle((c - T * 0.13, T * 0.18, c + T * 0.13, T * 0.52), T * 0.1, fill=rgb(p.piel, 0.96))
    for k, a in enumerate((0.05, 0.0, 0.03, 0.09)):
        x = c - T * 0.12 + k * T * 0.066
        d.rounded_rectangle((x, T * a, x + T * 0.055, T * 0.32), T * 0.026, fill=rgb(p.piel, 0.96 - 0.03 * (k % 2)))
    d.rounded_rectangle((c + T * 0.09, T * 0.2, c + T * 0.21, T * 0.28), T * 0.04, fill=rgb(p.piel, 0.9))
    return im


# ---------- Los sitios ----------

def _degradado(a: str, b: str) -> Image.Image:
    u = np.linspace(0, 1, H)[:, None, None]
    y = np.array(rgb(a)) * (1 - u) + np.array(rgb(b)) * u
    return Image.fromarray(np.broadcast_to(y, (H, W, 3)).astype("uint8")).convert("RGBA")


def _luz(im: Image.Image, x: float, y: float, r: float, color: str, fuerza: int) -> None:
    capa = Image.new("L", (W // 4, H // 4), 0)
    ImageDraw.Draw(capa).ellipse(((x - r) / 4, (y - r) / 4, (x + r) / 4, (y + r) / 4), fill=fuerza)
    im.paste(Image.new("RGBA", im.size, (*rgb(color), 255)), (0, 0), capa.filter(ImageFilter.GaussianBlur(r / 9)).resize((W, H)))


def biblioteca() -> tuple[Image.Image, Image.Image]:
    """El barco de los libros: estantes, dos ojos de buey con mar y la mesa con sus micrófonos."""
    azar = np.random.default_rng(4)
    im = _degradado("#5b3d2a", "#2c1c16")
    d = ImageDraw.Draw(im)
    colores = ["#b5482f", "#d9a441", "#2f6f73", "#7c8f4a", "#e0d2b4", "#3d4f7a", "#8d3b52", "#c77b3b"]
    for f in range(4):
        y = 40 + f * 205
        d.rectangle((0, y + 168, W, y + 186), fill=rgb("#3a2418"))
        x = 10
        while x < W:
            w, h = int(azar.integers(20, 46)), int(azar.integers(105, 160))
            c = rgb(colores[azar.integers(len(colores))], 0.62)
            d.rectangle((x, y + 168 - h, x + w, y + 168), fill=c)
            d.rectangle((x + 4, y + 168 - h + 16, x + w - 4, y + 168 - h + 22), fill=rgb("#e8d9b8", 0.7))
            x += w + (3 if azar.random() < 0.9 else 60)
    for cx in (960, 1790, 130):
        d.ellipse((cx - 168, 190, cx + 168, 526), fill=rgb("#8a5a34"))
        d.ellipse((cx - 140, 218, cx + 140, 498), fill=rgb("#a9d3dd"))
        d.chord((cx - 140, 218, cx + 140, 498), 8, 172, fill=rgb("#3b7f93"))
    im = im.filter(ImageFilter.GaussianBlur(7))
    _luz(im, 960, 330, 620, "#ffd9a0", 96)
    mesa = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(mesa)
    d.rounded_rectangle((-60, 905, W + 60, H + 60), 40, fill=rgb("#7a4a2c"))
    d.rectangle((0, 905, W, 917), fill=rgb("#a86c43"))
    for x, s in ((330, 1), (1590, -1)):
        d.line([(x - s * 130, 925), (x - s * 110, 830), (x - s * 20, 790)], fill=(30, 32, 36), width=12, joint="curve")
        d.rounded_rectangle((x - 34, 748, x + 34, 846), 32, fill=(44, 47, 54))
        d.rectangle((x - 34, 800, x + 34, 808), fill=rgb("#d9a441"))
    d.rounded_rectangle((880, 872, 1040, 906), 6, fill=rgb("#b5482f"))
    d.rounded_rectangle((894, 842, 1030, 874), 6, fill=rgb("#2f6f73"))
    return im, mesa


def horno() -> tuple[Image.Image, Image.Image]:
    """Una panadería: azulejo, el horno encendido, panes en su tabla y la masa delante."""
    im = _degradado("#dfe6df", "#a9b8b0")
    d = ImageDraw.Draw(im)
    for y in range(0, 640, 80):
        for x in range(-80, W, 160):
            q = x + (80 if (y // 80) % 2 else 0)
            d.rounded_rectangle((q + 3, y + 3, q + 157, y + 77), 8, fill=rgb("#cfdad3", 0.96 + 0.05 * ((x // 160 + y // 80) % 3)))
    d.rounded_rectangle((1240, 210, 1840, 800), 40, fill=rgb("#8c4a33"))
    d.pieslice((1330, 330, 1750, 900), 180, 360, fill=(38, 18, 12))
    d.rectangle((1330, 614, 1750, 700), fill=(38, 18, 12))
    for k in range(7):
        x = 1390 + k * 50
        d.polygon([(x, 690), (x + 25, 540 + (k % 3) * 34), (x + 52, 690)], fill=rgb("#ff9a3c" if k % 2 else "#ffcf5a"))
    d.rectangle((60, 420, 760, 446), fill=rgb("#7a5133"))
    for k in range(5):
        d.ellipse((80 + k * 134, 340, 200 + k * 134, 424), fill=rgb("#c98a47", 0.9 + 0.04 * (k % 3)))
        d.arc((104 + k * 134, 352, 176 + k * 134, 410), 200, 340, fill=rgb("#f0d2a0"), width=6)
    im = im.filter(ImageFilter.GaussianBlur(6))
    _luz(im, 1540, 600, 520, "#ffb347", 90)
    mesa = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(mesa)
    d.rectangle((0, 940, W, H), fill=rgb("#b98a5c"))
    d.rectangle((0, 940, W, 950), fill=rgb("#dcb287"))
    d.ellipse((1080, 850, 1440, 1000), fill=rgb("#efdfc2"))
    d.ellipse((1120, 858, 1330, 930), fill=rgb("#f8eed9"))
    d.rounded_rectangle((420, 800, 600, 990), 26, fill=(214, 232, 234, 150))
    d.rounded_rectangle((430, 880, 590, 984), 20, fill=rgb("#e6d3ad"))
    d.rounded_rectangle((412, 782, 608, 816), 12, fill=rgb("#b5482f"))
    return im, mesa


SITIOS = {"biblioteca": biblioteca, "horno": horno}


# ---------- El video ----------

def _tanda(args: tuple) -> bytes:
    sitio, gente, abre, desde, hasta, salida = args
    fondo, mesa = SITIOS[sitio]()
    cuerpos = [cuerpo(p) for p in gente]
    manos = [mano(p) for p in gente]
    caras = [{(b, o): cabeza(p, b, o) for b in range(6) for o in (0, 1)} for p in gente]
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-threads", "1", str(salida)], stdin=subprocess.PIPE)
    for f in range(desde, hasta):
        im = fondo.copy()
        t = f / FPS
        for k, q in enumerate(gente):
            habla = abre[k][f]
            # Quien habla se mueve más; quien escucha asiente despacio.
            vivo = 0.35 + 0.65 * min(1, max(abre[k][max(0, f - 12):f + 12]) * 2)
            dx = math.sin(t * 1.3 + k * 2) * 7 * vivo
            dy = math.sin(t * 2.7 + k) * 5 * vivo + (math.sin(t * 5.1) * 3 * habla)
            x, y = q.x + dx, q.y + dy
            im.alpha_composite(cuerpos[k], (int(q.x - cuerpos[k].width / 2 + dx * 0.3), int(q.y + q.talla * 0.4)))
            parpadea = (f + k * 37) % 104 < 4
            c = caras[k][(min(5, round(habla * 5.4)), 0 if parpadea else 1)].rotate(math.sin(t * 1.1 + k * 3) * 2.6 * vivo, Image.BICUBIC)
            im.alpha_composite(c, (int(x - q.talla), int(y - q.talla)))
            if vivo > 0.5:
                for s in (-1, 1):
                    m = manos[k].rotate(s * -16 + math.sin(t * 3.1 + s) * 13 * vivo, Image.BICUBIC, expand=True)
                    im.alpha_composite(m, (int(q.x + s * q.talla * 0.86 - m.width / 2), int(q.y + q.talla * (1.42 - 0.3 * vivo) + math.sin(t * 3.7 + s * 1.4) * 22 * vivo)))
        im.alpha_composite(mesa)
        p.stdin.write(im.convert("RGB").tobytes())
    p.stdin.close()
    if p.wait():
        raise SystemExit("ffmpeg no pudo con un trozo")
    return b""


def video(salida: Path, sitio: str, gente: list[Persona], guion: list[tuple[int, str, float]]) -> list[dict]:
    """El video entero, de un `guion` de (quién, qué dice, cuánto calla después). Devuelve lo que oiría un transcriptor."""
    onda, segmentos, voces = [np.zeros(int(0.8 * TASA))], [], [[] for _ in gente]
    for n, (quien, texto, calla) in enumerate(guion):
        a = sum(map(len, onda))
        frase = hablar(texto, gente[quien].tono, gente[quien].voz, n + 11)
        onda += [frase, np.zeros(int(calla * TASA))]
        segmentos.append({"start": round(a / TASA, 2), "end": round((a + len(frase)) / TASA, 2), "text": texto, "quien": quien})
        voces[quien].append((a, frase))
    todo = np.concatenate([*onda, np.zeros(int(9 * TASA))])
    n = int(len(todo) / TASA * FPS)
    # Cuánto abre la boca cada quien en cada cuadro: lo fuerte que suena.
    abre = []
    for suyas in voces:
        pista = np.zeros(len(todo))
        for a, frase in suyas:
            pista[a:a + len(frase)] = frase
        paso = TASA // FPS
        rms = np.sqrt((pista[:n * paso].reshape(n, paso) ** 2).mean(1))
        abre.append(np.clip(rms / max(np.percentile(rms[rms > 0], 92) if (rms > 0).any() else 1, 1e-6), 0, 1).tolist())
    # El sitio también suena: un murmullo bajo.
    azar = np.random.default_rng(1)
    aire = np.convolve(azar.standard_normal(len(todo)), np.ones(160) / 160, "same") * 0.05
    escribir_wav(salida.with_suffix(".wav"), todo / np.abs(todo).max() + aire)
    trozo = -(-n // 4)
    partes = [salida.with_name(f"_{k}.mp4") for k in range(4)]
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(_tanda, [(sitio, gente, abre, k * trozo, min(n, (k + 1) * trozo), str(partes[k])) for k in range(4)]))
    # Dónde está cada cara, como lo dejaría el detector de video-base: aquí se sabe porque se dibujó.
    cajas = [{"x": q.x - q.talla * 0.4, "y": q.y - q.talla * 0.45, "w": q.talla * 0.8, "h": q.talla * 0.95} for q in gente]
    largo = n / FPS
    salida.with_suffix(".caras.json").write_text(json.dumps({"ancho": W, "alto": H, "rango": [0, largo], "muestras": [
        {"t": round(k / 3, 3), "caras": cajas} for k in range(int(largo * 3))]}))
    lista = salida.with_name("_lista.txt")
    lista.write_text("".join(f"file '{p.name}'\n" for p in partes))
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-f", "concat", "-i", str(lista), "-i", str(salida.with_suffix(".wav")), "-map", "0:v", "-map", "1:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(salida)], check=True)
    for p in (*partes, lista):
        p.unlink()
    return segmentos


if __name__ == "__main__":
    import sys

    from poner import PROYECTOS

    x = PROYECTOS[sys.argv[1]]
    fondo, mesa = SITIOS[x["sitio"]]()
    for k, q in enumerate(x["gente"]):
        fondo.alpha_composite(cuerpo(q), (int(q.x - q.talla * 1.6), int(q.y + q.talla * 0.4)))
        fondo.alpha_composite(cabeza(q, 3 * (1 - k), 1), (int(q.x - q.talla), int(q.y - q.talla)))
    fondo.alpha_composite(mesa)
    fondo.convert("RGB").save(sys.argv[2])
