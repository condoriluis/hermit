"""La tabla de anchos de letra de los subtítulos (Spec 22.B2): `assets/fonts/anchos.json`.

Con un máximo de renglones, los subtítulos se parten en páginas y renglones medidos con esta tabla, la misma en los
tres sitios que los dibujan: la previa y la tabla de `shared/subtitulos.ts` (`paginarSubtitulos`) y `unir.py`
(`paginar_subtitulos`), que la lleva a Remotion y al ASS. Por eso salen las mismas páginas en los tres.

Cada fuente lleva el avance de cada carácter de `CARACTERES`, en `em`, leído de su TTF (`cmap` y `hmtx`), y `otro`: el
más ancho de todos, para lo que no está en la lista. Inter, que la previa dibuja con la variable a 700, 750, 850 y 900
según la plantilla, se mide con las estáticas de los pesos que la rodean (Bold 700, ExtraBold 800, Black 900), el más
ancho de los dos letra por letra: la variable interpola entre ellos, así que el renglón nunca sale más ancho de lo
medido (no todas las letras crecen con el peso: el espacio, la F y la U se angostan). Solo usa la biblioteca estándar.

    python anchos_fuentes.py            escribe assets/fonts/anchos.json
    python anchos_fuentes.py --salida - lo imprime (el test lo compara con el del repo)
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

FUENTES_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"

# Lo que trae un subtítulo en español (y en las lenguas vecinas): el ASCII imprimible, las letras con tilde y los signos.
CARACTERES = (
    "".join(chr(c) for c in range(32, 127))
    + "¡¿«»ªº°·ÁÉÍÓÚÜÑáéíóúüñÀÂÃÄÇÈÊËÌÎÏÒÔÕÖÙÛàâãäçèêëìîïòôõöùûÿŒœ…–—‘’“”€"
)

# Cada id de `FUENTES_TEXTO` (shared/recortes.ts) con el archivo que dibujan la previa y Remotion (estilos.css). Inter va
# por peso (`inter-<peso>`), con las estáticas que rodean ese peso.
ARCHIVOS: dict[str, str | tuple[str, ...]] = {
    "inter-700": "Inter-Bold.ttf",
    "inter-750": ("Inter-Bold.ttf", "Inter-ExtraBold.ttf"),
    "inter-850": ("Inter-ExtraBold.ttf", "Inter-Black.ttf"),
    "inter-900": "Inter-Black.ttf",
    "anton": "Anton-Regular.ttf",
    "archivo": "ArchivoBlack-Regular.ttf",
    "bebas": "BebasNeue-Regular.ttf",
    "varela": "VarelaRound-Regular.ttf",
    "courier": "CourierPrime-Bold.ttf",
    "figtree": "Figtree-Bold.ttf",
    "jbmono": "JetBrainsMono-Bold.ttf",
    "marcador": "PermanentMarker-Regular.ttf",
    "lilita": "LilitaOne-Regular.ttf",
    "silkscreen": "Silkscreen-Regular.ttf",
    "newsreader": "Newsreader-Bold.ttf",
    "playfair": "PlayfairDisplay-Bold.ttf",
    "arimo": "Arimo-Bold.ttf",
    "bodoni": "BodoniModa-Bold.ttf",
    "caveat": "Caveat-Bold.ttf",
    "archivo-var": "Archivo-Bold.ttf",
}


def _tablas(datos: bytes) -> dict[str, bytes]:
    n = struct.unpack(">H", datos[4:6])[0]
    out = {}
    for k in range(n):
        tag, _suma, ini, largo = struct.unpack(">4sIII", datos[12 + 16 * k : 28 + 16 * k])
        out[tag.decode("latin-1")] = datos[ini : ini + largo]
    return out


def _cmap(t: bytes) -> dict[int, int]:
    """El mapa carácter → glifo de la subtabla Unicode (formato 12 si la hay, si no el 4)."""
    n = struct.unpack(">H", t[2:4])[0]
    subs = []
    for k in range(n):
        plat, enc, ini = struct.unpack(">HHI", t[4 + 8 * k : 12 + 8 * k])
        formato = struct.unpack(">H", t[ini : ini + 2])[0]
        if (plat, enc) in ((3, 10), (0, 4), (0, 6)) and formato == 12:
            subs.append((0, ini, formato))
        elif (plat, enc) in ((3, 1), (0, 3), (0, 1), (0, 0)) and formato == 4:
            subs.append((1, ini, formato))
    if not subs:
        raise ValueError("sin subtabla Unicode en cmap")
    _, ini, formato = min(subs)
    mapa: dict[int, int] = {}
    if formato == 12:
        grupos = struct.unpack(">I", t[ini + 12 : ini + 16])[0]
        for g in range(grupos):
            a, b, glifo = struct.unpack(">III", t[ini + 16 + 12 * g : ini + 28 + 12 * g])
            for c in range(a, b + 1):
                mapa[c] = glifo + c - a
        return mapa
    segs = struct.unpack(">H", t[ini + 6 : ini + 8])[0] // 2
    fin = ini + 14
    finales = struct.unpack(f">{segs}H", t[fin : fin + 2 * segs])
    inicios = struct.unpack(f">{segs}H", t[fin + 2 * segs + 2 : fin + 4 * segs + 2])
    deltas = struct.unpack(f">{segs}h", t[fin + 4 * segs + 2 : fin + 6 * segs + 2])
    pos_off = fin + 6 * segs + 2
    offsets = struct.unpack(f">{segs}H", t[pos_off : pos_off + 2 * segs])
    for s in range(segs):
        for c in range(inicios[s], finales[s] + 1):
            if c == 0xFFFF:
                continue
            if offsets[s] == 0:
                glifo = (c + deltas[s]) & 0xFFFF
            else:
                p = pos_off + 2 * s + offsets[s] + 2 * (c - inicios[s])
                glifo = struct.unpack(">H", t[p : p + 2])[0]
                if glifo:
                    glifo = (glifo + deltas[s]) & 0xFFFF
            if glifo:
                mapa[c] = glifo
    return mapa


def anchos_de(ttf: Path) -> dict:
    """Los avances de `CARACTERES` en `em` (None si la fuente no lo tiene) y `otro`, el más ancho."""
    t = _tablas(ttf.read_bytes())
    upm = struct.unpack(">H", t["head"][18:20])[0]
    n_metricas = struct.unpack(">H", t["hhea"][34:36])[0]
    hmtx = t["hmtx"]

    def avance(glifo: int) -> int:
        i = min(glifo, n_metricas - 1)
        return struct.unpack(">H", hmtx[4 * i : 4 * i + 2])[0]

    mapa = _cmap(t["cmap"])
    anchos = [round(avance(mapa[ord(c)]) / upm, 4) if ord(c) in mapa else None for c in CARACTERES]
    return {"otro": max(a for a in anchos if a is not None), "anchos": anchos}


def _fuente(archivos: str | tuple[str, ...]) -> dict:
    """Una fuente de la tabla: de varios archivos, el avance más ancho de cada letra."""
    lista = (archivos,) if isinstance(archivos, str) else archivos
    medidas = [anchos_de(FUENTES_DIR / a)["anchos"] for a in lista]
    anchos = [None if any(m[i] is None for m in medidas) else max(m[i] for m in medidas) for i in range(len(CARACTERES))]
    return {"archivo": " + ".join(lista), "otro": max(a for a in anchos if a is not None), "anchos": anchos}


def tabla() -> dict:
    return {"caracteres": CARACTERES, "fuentes": {clave: _fuente(archivos) for clave, archivos in ARCHIVOS.items()}}


def texto() -> str:
    return json.dumps(tabla(), ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    if sys.argv[1:] == ["--salida", "-"]:
        sys.stdout.write(texto())
    else:
        (FUENTES_DIR / "anchos.json").write_text(texto(), encoding="utf-8", newline="\n")
