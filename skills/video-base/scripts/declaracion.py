"""declaracion.py — escribir `src/edicion.json` en la forma que el Editor entiende (el contrato de las capas).

El contrato está en `docs/agents/editor-declaracion.md` («El contrato de las capas»): cada capa de la composición es
de un **tipo** (`texto`, `tarjeta`, `subtitulo`, `material` o `adorno`), y su `pieza` es el tipo o uno de los nombres
de la tabla de abajo, que es la misma del documento y de `PIEZAS_DECLARADAS` en `shared/recortes.ts` (un test las
compara). Una pieza que no está en la tabla no se escribe: falla aquí, no en el Editor.

Estas funciones arman cada capa con las claves y el orden que escribe `Comp` (`comp.py`), y `escribir` deja el JSON
de una vez (temporal y reemplazo), porque el motor en vivo relee el archivo en cuanto cambia.

    import declaracion as d
    d.texto("c1", 0, 45, "<div>Hola</div>", pieza="titular", z=10)
    d.material("v2", 30, 96, src="clips/a.mp4", desde=15)
    d.escribir("src/edicion.json", doc)
"""
import hashlib
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from disco import guardar_json  # noqa: E402

TIPOS = ("texto", "tarjeta", "subtitulo", "material", "adorno")

# Cada nombre de pieza que escribe algún estilo, con su tipo. Los plurales son nombres viejos: se leen siempre, y
# `nombre_de_pieza()` los escribe en singular.
PIEZAS = {
    "texto": "texto", "textos": "texto", "puesto": "texto", "titular": "texto", "eslogan": "texto",
    "cta": "texto", "nombre": "texto", "sitio": "texto", "oferta": "texto", "marca": "texto",
    "tarjeta": "tarjeta",
    "subtitulo": "subtitulo", "subtitulos": "subtitulo",
    "material": "material", "fondo": "material", "logo": "material",
    "adorno": "adorno", "capa": "adorno", "flash": "adorno", "ghost": "adorno", "glow": "adorno",
    "velo": "adorno", "vignette": "adorno", "progreso": "adorno", "subrayado": "adorno",
}
RENOMBRES = {"textos": "texto", "subtitulos": "subtitulo"}

# Los tipos que el Editor deja editar (sus palabras y su tramo, Spec 15.P). Una capa lo dice con `editable: true`, y
# solo la escribe así el estilo cuyo render lee lo cambiado (`public/edicion.json` → `capas`): si no, el cambio se
# vería en el Editor y no en el video.
EDITABLES = ("texto", "tarjeta", "subtitulo")


def tipo_de(pieza):
    """El tipo del contrato de un nombre de pieza, o None si no está en la tabla."""
    return PIEZAS.get(pieza) if isinstance(pieza, str) else None


def nombre_de_pieza(nombre):
    """El nombre que se escribe: el mismo, o el singular de un plural viejo. Falla si no está en la tabla."""
    if tipo_de(nombre) is None:
        raise ValueError(f"pieza «{nombre}» fuera del contrato: usa un tipo ({', '.join(TIPOS)}) o un nombre de la "
                         "tabla de docs/agents/editor-declaracion.md (y súmalo ahí, aquí y en shared/recortes.ts)")
    return RENOMBRES.get(nombre, nombre)


def _de_tipo(nombre, tipo):
    p = nombre_de_pieza(nombre)
    if PIEZAS[p] != tipo:
        raise ValueError(f"la pieza «{nombre}» es de tipo {PIEZAS[p]}, no {tipo}")
    return p


def capa(id, f0, f1, html, *, pieza, z=0, cls="", style="", editable=False, hueco=None):
    """Una capa de HTML visible del cuadro `f0` al `f1`: el tipo sale de su `pieza`. `editable` la marca como editable
    en el Editor (solo un tipo de `EDITABLES`, y solo si el render del estilo lee `capas`); sin ella, no lleva la clave.
    `hueco`: el de la foto que el Editor puede cambiar (`huecos`), que lleva también su `<img>` (`marca_de`)."""
    p = nombre_de_pieza(pieza)
    c = {"id": id, "f0": int(f0), "f1": int(f1), "z": z, "cls": cls, "style": style, "html": html, "pieza": p}
    if editable:
        if PIEZAS[p] not in EDITABLES:
            raise ValueError(f"una capa de tipo {PIEZAS[p]} no es editable")
        c["editable"] = True
    if hueco:
        if PIEZAS[p] != "material" or marca_de(hueco) not in html:
            raise ValueError(f"el hueco {hueco} va en una capa de material, con su marca en el <img>")
        c["hueco"] = hueco
    return c


def texto(id, f0, f1, html, *, pieza="texto", **kw):
    """Un texto encima del video (título, rótulo, eslogan, CTA, el puesto de un ranking): su texto es el del HTML."""
    return capa(id, f0, f1, html, pieza=_de_tipo(pieza, "texto"), **kw)


def tarjeta(id, f0, f1, html, *, pieza="tarjeta", **kw):
    """Un bloque con su caja y uno o varios textos (la tarjeta del expediente, la de un post)."""
    return capa(id, f0, f1, html, pieza=_de_tipo(pieza, "tarjeta"), **kw)


def subtitulo(id, f0, f1, html, *, pieza="subtitulo", **kw):
    """Una línea de subtítulos que dibuja la composición."""
    return capa(id, f0, f1, html, pieza=_de_tipo(pieza, "subtitulo"), **kw)


def adorno(id, f0, f1, html, *, pieza="adorno", **kw):
    """Lo que no tiene texto ni archivo que cambiar: un destello, un velo, una viñeta, una barra."""
    return capa(id, f0, f1, html, pieza=_de_tipo(pieza, "adorno"), **kw)


def material(id, f0, f1, *, html=None, src=None, desde=0, velocidad=None, filtro=None, pieza="material", z=1,
             cls="", style="", hueco=None):
    """Una imagen o un clip. Con `html`, una capa (la imagen va en su `<img src>`); con `src`, un video de `videos[]`
    (relativo a public/, con su cuadro de entrada `desde`, su `velocidad` y su `filtro` CSS). `hueco`: el suyo, si el
    Editor puede cambiarlo; un clip en varias tomas lleva el mismo en todas."""
    p = _de_tipo(pieza, "material")
    if (html is None) == (src is None):
        raise ValueError("un material lleva html (imagen) o src (clip), uno de los dos")
    if html is not None:
        return capa(id, f0, f1, html, pieza=p, z=z, cls=cls, style=style, hueco=hueco)
    return {"id": id, "f0": int(f0), "f1": int(f1), "z": z, "cls": cls, "style": style, "src": src,
            "desde": int(desde), "velocidad": velocidad if velocidad and velocidad != 1 else None,
            "filtro": filtro or None, "pieza": p, **({"hueco": hueco} if hueco else {})}


def marca_de(hueco):
    """El atributo del `<img>` de un hueco, para escribirlo justo tras `<img`; vacío si no lo hay."""
    return f' data-hueco="{hueco}"' if hueco else ""


def _corta(*partes, n):
    h = hashlib.sha1()
    for p in partes:
        h.update(p if isinstance(p, bytes) else str(p).encode("utf-8"))
        h.update(b"\0")
    return h.hexdigest()[:n]


def huecos(usos):
    """
    Los huecos de un video: cada foto y cada clip que el Editor deja cambiar (`public/edicion.json` → `material`). `usos`
    son sus apariciones, en orden: {"tipo": "foto" | "clip", "ref", "lugar", "fuente", "archivo"}. Devuelve el id de cada
    uso y lo que va en `huecos` de la declaración.

    El id es `<archivo>-<momento>`: de qué archivo es (su `ref` y, de uno del proyecto, `archivo`, lo que trae dentro) y
    dónde va (`lugar`: la palabra o el segundo que ancla su escena). Así un cambio del usuario sigue en su sitio aunque el
    agente ponga o quite otras escenas, y no cae en una foto que el agente cambió después. Si el mismo archivo va dos veces
    en el mismo momento no se sabe cuál es cuál: su id cuenta también cuántas son, y si eso cambia el del usuario no se
    aplica a ninguna.
    """
    bases = []
    for u in usos:
        dentro = b""
        if u.get("archivo"):
            h = hashlib.sha1()
            with open(u["archivo"], "rb") as f:
                while bloque := f.read(1 << 20):
                    h.update(bloque)
            dentro = h.digest()
        bases.append(f"{_corta(u['tipo'], u['ref'], dentro, n=8)}-{_corta(u['lugar'], n=6)}")
    ids, doc = [], {}
    for k, (u, base) in enumerate(zip(usos, bases)):
        total = bases.count(base)
        ids.append(base if total == 1 else f"{base}-{bases[:k + 1].count(base)}x{total}")
        doc[ids[-1]] = {"tipo": u["tipo"], "ref": str(u["ref"]), "fuente": u["fuente"]}
    return ids, doc


def con_huecos(proyecto, escenas, lugar, es_local, archivos):
    """
    El `material` de cada escena con el `hueco` de cada cosa, y los `huecos` de la declaración: `({k: [items]}, huecos)`.
    Sin una plantilla que los lea (`src/material.ts`) no hay ninguno, y el Editor los enseña de solo lectura. `lugar(e)` es
    el ancla de una escena; `archivos[k]`, sus archivos; la `fuente` es su fila de `FUENTES.md` (`traer_items`).
    """
    suyos = {k: [dict(i) for i in e.get("material") or []] for k, e in enumerate(escenas)}
    if not (Path(proyecto) / "src" / "material.ts").exists():
        return suyos, {}
    usos, items = [], []
    for k, e in enumerate(escenas):
        for j, (item, archivo) in enumerate(zip(suyos[k], archivos[k] if k < len(archivos) else [])):
            tipo = "clip" if "clip" in item else "foto"
            ref = str(item[tipo]).strip()
            usos.append({"tipo": tipo, "ref": ref, "lugar": lugar(e), "fuente": f"e{k + 1}-{j + 1}",
                         "archivo": Path(proyecto) / archivo if es_local(ref) else None})
            items.append(item)
    ids, doc = huecos(usos)
    for item, id in zip(items, ids):
        item["hueco"] = id
    return suyos, doc


# Lo que ocupa cada carácter, en em, con la fuente de cada estilo: un poco más que el promedio de una frase en
# mayúsculas medida con Pillow, con el espaciado entre letras del estilo. Lo usan la caja de cada texto editable
# (`caja`) y la plantilla al volver a medir un texto cambiado (`tamQueCabe` de `plantilla/src/edicion.ts`).
EM = {
    "Anton": 0.48,  # Publicidad y el top (el fantasma del top usa la misma)
    "Bebas Neue": 0.44,  # la píldora del CTA de Publicidad
    "Courier Prime": 0.6,  # Misterio y Crimen: monoespaciada, exacta
    "Archivo Black": 0.74,  # Política, con su espaciado de 0,02 em
    "Inter": 0.64,  # el `sub` de Publicidad, en mayúsculas
    "Inter ancha": 0.78,  # la marca de agua de Publicidad: mayúsculas con 0,14 em entre letras
    "Inter minúsculas": 0.66,  # el sitio de Publicidad: minúsculas con 0,12 em entre letras
    "Inter mixta": 0.56,  # la tarjeta de las historias narradas: mayúsculas y minúsculas
    "Varela Round": 0.66,  # el karaoke de las historias narradas, en mayúsculas
    "Varela Round mixta": 0.58,  # los rótulos de la Historia narrada: mayúsculas y minúsculas
    "Playfair Display negrita": 0.55,  # ídem: la Bold derecha
    "JetBrains Mono": 0.6,  # la hora de la Historia narrada: monoespaciada, exacta
    "Varela Round ancha": 1.1,  # el antetítulo de las tarjetas de «Video con tu material»: con 0,42 em entre letras
    "Sistema sans": 0.54,  # el reel de comedia: la sans del sistema en minúsculas, normal y negrita (0,45 a 0,51 con Pillow)
    # «Documental»: los anchos con que su director ya hacía caber la palabra grande (`fit_size` de `ev1_devices.py`,
    # que los lee de aquí), y el de sus subtítulos con el hueco de 0,42 em entre palabras.
    "Arimo": 0.56,  # la palabra clave, con −0,035 em
    "Playfair Display": 0.5,  # el título en cursiva y los subtítulos en cursiva
    "Bodoni Moda": 0.74,  # la palabra de choque, en mayúsculas
    "Inter Black": 0.68,  # la palabra enorme detrás de quien habla, en mayúsculas con −0,045 em
    "Inter Black ancha": 0.72,  # las palabras de marcador, en mayúsculas con −0,02 em
    "Inter SemiBold": 0.58,  # los subtítulos, en minúsculas y mayúsculas
    # «Datos animados» y «Historia real»: sus titulares y sus subtítulos, en mayúsculas y minúsculas.
    "Archivo mixta": 0.52,
    "Newsreader mixta": 0.51,
    "Archivo Black mixta": 0.6,
    # «Historia real», sus demás letras, también en mayúsculas y minúsculas.
    "Figtree": 0.51,
    "Bodoni Moda mixta": 0.55,
    "Lilita One": 0.52,  # el aspecto «truco» de los explicativos, en mayúsculas y minúsculas
}


def caja(ancho, tam, fuente, renglones=1):
    """El atributo `data-caja` del elemento que lleva un texto editable: dónde lo dejó caber el director. `ancho` es el
    ancho en px en que cabe, `tam` la letra del estilo en px (la más grande que puede tener, antes de que el director la
    achicara), `fuente` una de `EM`, y `renglones` cuántos parte el estilo por su cuenta (1 en un `nowrap` o en un
    texto que va en una línea por diseño). Si el Editor cambia el texto, la plantilla vuelve a medir su letra en esta
    caja (docs/agents/editor-declaracion.md, «La caja de un texto»). No se ve, y la huella de la capa no la lee."""
    return f' data-caja="{round(ancho)} {round(tam)} {EM[fuente]:g} {max(1, int(renglones))}"'


def subtitulo_medido(id, palabras):
    """Una línea de `subtitulos[]`, medida palabra a palabra: `palabras` son (texto, inicio, fin) en segundos."""
    ps = [{"t": str(t).strip(), "s": round(s, 2), "e": round(e, 2)} for t, s, e in palabras if str(t).strip()]
    if not ps:
        raise ValueError("una línea de subtítulos sin palabras")
    return {"id": id, "inicio": ps[0]["s"], "fin": ps[-1]["e"], "texto": " ".join(p["t"] for p in ps),
            "palabras": ps}


def escribir(ruta, doc):
    """El JSON de una vez, como todos (`guardar_json` de disco.py): si algo falla a medias, el de antes queda entero."""
    guardar_json(ruta, doc, indent=None, salto=False)
