"""La tabla de anchos de letra de los subtítulos (Spec 22.B2): `assets/fonts/anchos.json`.

Con un máximo de renglones, los subtítulos se parten en páginas y renglones medidos con esta tabla, la misma en los
tres sitios que los dibujan: la previa y la tabla de `shared/subtitulos.ts` (`paginarSubtitulos`) y `unir.py`
(`paginar_subtitulos`), que la lleva a Remotion y al ASS. Por eso salen las mismas páginas en los tres.

Cada fuente lleva el avance de cada carácter de `CARACTERES`, en `em`, leído de su TTF (`cmap` y `hmtx`), y `otro`: el
más ancho de todos, para lo que no está en la lista. Inter va por peso, cada uno con la cara estática que dibujan la
previa, Remotion y el ASS (Bold 700, ExtraBold 800, Black 900). Si una entrada lleva varios archivos, se toma el más
ancho de ellos letra por letra. Solo usa la biblioteca estándar.

Escribe también `assets/fonts/ajustes.json`, el ajuste entre pares de letras (kerning) de cada fuente, el que suman el
navegador y libass: sin Pillow, `unir.py` mide con él la píldora de Marcador y la caja de un texto (#219). Va aparte
porque la previa importa `anchos.json` y no lo usa. Sale de la función `kern` de la tabla GPOS (sus búsquedas de pares,
de tipo 2, o de tipo 9 que las envuelve), y si no la tiene, de la tabla `kern` de antes. Va agrupado: cada
`[izquierda, derechas, ajuste]` es la letra de la izquierda, las de la derecha que llevan ese ajuste tras ella y el
ajuste en `em`. Las páginas de los subtítulos miden solo con los avances.

    python anchos_fuentes.py             escribe assets/fonts/anchos.json y assets/fonts/ajustes.json
    python anchos_fuentes.py --salida -  imprime anchos.json (el test lo compara con el del repo)
    python anchos_fuentes.py --ajustes - imprime ajustes.json (ídem)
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
# por peso (`inter-<peso>`), con la estática de ese peso.
ARCHIVOS: dict[str, str | tuple[str, ...]] = {
    "inter-700": "Inter-Bold.ttf",
    "inter-800": "Inter-ExtraBold.ttf",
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


def _u16(d: bytes, o: int) -> int:
    return struct.unpack(">H", d[o : o + 2])[0]


def _cobertura(d: bytes, o: int) -> set[int]:
    """Los glifos de una tabla de cobertura (formato 1: la lista; 2: los tramos)."""
    if _u16(d, o) == 1:
        return {_u16(d, o + 4 + 2 * k) for k in range(_u16(d, o + 2))}
    out: set[int] = set()
    for k in range(_u16(d, o + 2)):
        a, b = struct.unpack(">HH", d[o + 4 + 6 * k : o + 8 + 6 * k])
        out.update(range(a, b + 1))
    return out


def _cobertura_indices(d: bytes, o: int) -> dict[int, int]:
    """Cada glifo de una tabla de cobertura con su lugar en ella."""
    if _u16(d, o) == 1:
        return {_u16(d, o + 4 + 2 * k): k for k in range(_u16(d, o + 2))}
    out: dict[int, int] = {}
    for k in range(_u16(d, o + 2)):
        a, b, i = struct.unpack(">HHH", d[o + 4 + 6 * k : o + 10 + 6 * k])
        for g in range(a, b + 1):
            out[g] = i + g - a
    return out


def _clases(d: bytes, o: int) -> dict[int, int]:
    """La clase de cada glifo de una tabla de clases (los que no están son de la clase 0)."""
    out: dict[int, int] = {}
    if _u16(d, o) == 1:
        ini = _u16(d, o + 2)
        for k in range(_u16(d, o + 4)):
            out[ini + k] = _u16(d, o + 6 + 2 * k)
        return out
    for k in range(_u16(d, o + 2)):
        a, b, c = struct.unpack(">HHH", d[o + 4 + 6 * k : o + 10 + 6 * k])
        for g in range(a, b + 1):
            out[g] = c
    return out


def _valor(d: bytes, o: int, formato: int) -> tuple[int, int]:
    """El avance de más (`XAdvance`) de un ValueRecord del formato `formato` y lo que mide el registro, en bytes."""
    avance, p = 0, o
    for bit in range(8):
        if formato & (1 << bit):
            if bit == 2:
                avance = struct.unpack(">h", d[p : p + 2])[0]
            p += 2
    return avance, p - o


def _pares_gpos(d: bytes, glifos: set[int]) -> dict[tuple[int, int], int]:
    """El ajuste de cada par de `glifos` en la función `kern` de la tabla GPOS, para el alfabeto latino (o el de por
    omisión), como lo suma HarfBuzz: las búsquedas se suman; en una, cuenta la primera subtabla que cubre el par."""
    scripts, funciones, busquedas = _u16(d, 4), _u16(d, 6), _u16(d, 8)
    escritura = {}
    for k in range(_u16(d, scripts)):
        etiqueta = d[scripts + 2 + 6 * k : scripts + 6 + 6 * k].decode("latin-1")
        escritura[etiqueta] = scripts + _u16(d, scripts + 6 + 6 * k)
    sitio = escritura.get("latn", escritura.get("DFLT"))
    if sitio is None or not _u16(d, sitio):
        return {}
    idioma = sitio + _u16(d, sitio)
    indices = []
    for k in range(_u16(d, idioma + 4)):
        f = _u16(d, idioma + 6 + 2 * k)
        if d[funciones + 2 + 6 * f : funciones + 6 + 6 * f] == b"kern":
            funcion = funciones + _u16(d, funciones + 6 + 6 * f)
            indices += [_u16(d, funcion + 4 + 2 * j) for j in range(_u16(d, funcion + 2))]
    pares: dict[tuple[int, int], int] = {}
    for b in sorted(set(indices)):
        busqueda = busquedas + _u16(d, busquedas + 2 + 2 * b)
        tipo = _u16(d, busqueda)
        subtablas = [busqueda + _u16(d, busqueda + 6 + 2 * k) for k in range(_u16(d, busqueda + 4))]
        if tipo == 9:
            # Una extensión: la subtabla de verdad está más lejos (desplazamiento de 32 bits).
            subtablas = [s + struct.unpack(">I", d[s + 4 : s + 8])[0] for s in subtablas if _u16(d, s + 2) == 2]
            tipo = 2
        if tipo != 2:
            continue
        hechos: set[tuple[int, int]] = set()
        for s in subtablas:
            formato, vf1, vf2 = _u16(d, s), _u16(d, s + 4), _u16(d, s + 6)
            if formato == 1:
                # Un conjunto de pares por cada glifo de la izquierda.
                for g1, i in _cobertura_indices(d, s + _u16(d, s + 2)).items():
                    if g1 not in glifos:
                        continue
                    conjunto = s + _u16(d, s + 10 + 2 * i)
                    p = conjunto + 2
                    for _ in range(_u16(d, conjunto)):
                        g2 = _u16(d, p)
                        x1, l1 = _valor(d, p + 2, vf1)
                        x2, l2 = _valor(d, p + 2 + l1, vf2)
                        p += 2 + l1 + l2
                        if g2 in glifos and (g1, g2) not in hechos:
                            hechos.add((g1, g2))
                            pares[(g1, g2)] = pares.get((g1, g2), 0) + x1 + x2
            elif formato == 2:
                # Por clases: la de la izquierda y la de la derecha dan el ajuste; cubierta la izquierda, el par cuenta.
                c1, c2 = _clases(d, s + _u16(d, s + 8)), _clases(d, s + _u16(d, s + 10))
                n1, n2 = _u16(d, s + 12), _u16(d, s + 14)
                l1, l2 = _valor(d, 0, vf1)[1], _valor(d, 0, vf2)[1]
                for g1 in _cobertura(d, s + _u16(d, s + 2)) & glifos:
                    k1 = c1.get(g1, 0)
                    for g2 in glifos:
                        k2 = c2.get(g2, 0)
                        if (g1, g2) in hechos or k1 >= n1 or k2 >= n2:
                            continue
                        hechos.add((g1, g2))
                        r = s + 16 + (k1 * n2 + k2) * (l1 + l2)
                        pares[(g1, g2)] = pares.get((g1, g2), 0) + _valor(d, r, vf1)[0] + _valor(d, r + l1, vf2)[0]
    return pares


def _pares_kern(d: bytes, glifos: set[int]) -> dict[tuple[int, int], int]:
    """El ajuste de cada par de `glifos` en la tabla `kern` de antes (sus subtablas horizontales de formato 0)."""
    pares: dict[tuple[int, int], int] = {}
    p = 4
    for _ in range(_u16(d, 2)):
        largo, cobertura = _u16(d, p + 2), _u16(d, p + 4)
        if cobertura >> 8 == 0 and cobertura & 1:
            for k in range(_u16(d, p + 6)):
                g1, g2, v = struct.unpack(">HHh", d[p + 14 + 6 * k : p + 20 + 6 * k])
                if g1 in glifos and g2 in glifos:
                    pares[(g1, g2)] = pares.get((g1, g2), 0) + v
        p += largo
    return pares


def anchos_de(ttf: Path) -> dict:
    """Los avances de `CARACTERES` en `em` (None si la fuente no lo tiene), `otro`, el más ancho, y el ajuste de cada
    par de letras que lo tiene (`(izquierda, derecha)`, en `em`)."""
    t = _tablas(ttf.read_bytes())
    upm = struct.unpack(">H", t["head"][18:20])[0]
    n_metricas = struct.unpack(">H", t["hhea"][34:36])[0]
    hmtx = t["hmtx"]

    def avance(glifo: int) -> int:
        i = min(glifo, n_metricas - 1)
        return struct.unpack(">H", hmtx[4 * i : 4 * i + 2])[0]

    mapa = _cmap(t["cmap"])
    anchos = [round(avance(mapa[ord(c)]) / upm, 4) if ord(c) in mapa else None for c in CARACTERES]
    letra = {mapa[ord(c)]: c for c in CARACTERES if ord(c) in mapa}
    glifos = set(letra)
    pares = _pares_gpos(t["GPOS"], glifos) if "GPOS" in t else {}
    if not pares and "kern" in t:
        pares = _pares_kern(t["kern"], glifos)
    ajustes = {(letra[a], letra[b]): round(v / upm, 4) for (a, b), v in pares.items() if round(v / upm, 4)}
    return {"otro": max(a for a in anchos if a is not None), "anchos": anchos, "ajustes": ajustes}


def _agrupar(ajustes: dict[tuple[str, str], float]) -> list:
    """Los ajustes como `[izquierda, derechas, ajuste]`, en el orden de `CARACTERES`."""
    orden = {c: i for i, c in enumerate(CARACTERES)}
    grupos: dict[tuple[str, float], list[str]] = {}
    for (a, b), v in ajustes.items():
        grupos.setdefault((a, v), []).append(b)
    return [
        [a, "".join(sorted(bs, key=orden.__getitem__)), v]
        for (a, v), bs in sorted(grupos.items(), key=lambda g: (orden[g[0][0]], g[0][1]))
    ]


def _fuente(archivos: str | tuple[str, ...]) -> tuple[dict, list]:
    """Una fuente de las tablas: de varios archivos, el avance más ancho de cada letra y el ajuste mayor de cada par."""
    lista = (archivos,) if isinstance(archivos, str) else archivos
    medidas = [anchos_de(FUENTES_DIR / a) for a in lista]
    anchos = [
        None if any(m["anchos"][i] is None for m in medidas) else max(m["anchos"][i] for m in medidas)
        for i in range(len(CARACTERES))
    ]
    pares = {par for m in medidas for par in m["ajustes"]}
    ajustes = {par: max(m["ajustes"].get(par, 0) for m in medidas) for par in pares}
    avances = {"archivo": " + ".join(lista), "otro": max(a for a in anchos if a is not None), "anchos": anchos}
    return avances, _agrupar({par: v for par, v in ajustes.items() if v})


def tablas() -> tuple[dict, dict]:
    """`anchos.json` (los avances) y `ajustes.json` (el kerning), de una sola lectura de los TTF."""
    fuentes = {clave: _fuente(archivos) for clave, archivos in ARCHIVOS.items()}
    anchos = {"caracteres": CARACTERES, "fuentes": {clave: f[0] for clave, f in fuentes.items()}}
    return anchos, {"fuentes": {clave: f[1] for clave, f in fuentes.items()}}


def _json(t: dict) -> str:
    return json.dumps(t, ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    anchos, ajustes = tablas()
    salidas = {"--salida": anchos, "--ajustes": ajustes}
    if len(sys.argv) == 3 and sys.argv[1] in salidas and sys.argv[2] == "-":
        # En bytes UTF-8 y con `\n`, como el archivo: la salida de texto de Windows cambiaría cada `\n` por `\r\n`.
        sys.stdout.flush()
        sys.stdout.buffer.write(_json(salidas[sys.argv[1]]).encode("utf-8"))
        sys.stdout.buffer.flush()
    else:
        (FUENTES_DIR / "anchos.json").write_text(_json(anchos), encoding="utf-8", newline="\n")
        (FUENTES_DIR / "ajustes.json").write_text(_json(ajustes), encoding="utf-8", newline="\n")
