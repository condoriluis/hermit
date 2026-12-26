"""revisa_relato.py — lo que falla de una historia con su mundo, dicho de una vez y sin red, ni voz, ni render.

    errores = forma(datos, proyecto, ancho, alto)            # escenas.json: claves, sitios, gente y textos que caben
    errores += ritmo(plan, version)                          # con los tiempos: estimados del guion o los de la voz
    avisos = parecidos(datos)                                # lo que mira variedad.py
"""
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI))
sys.path.append(str(AQUI.parent.parent / "video-base" / "scripts"))
import cosas  # noqa: E402
import escenas as antes  # noqa: E402
import gente  # noqa: E402
import paleta  # noqa: E402
import relato  # noqa: E402
import sitios  # noqa: E402
from capitulos import capitulos_mal  # noqa: E402
from declaracion import EM  # noqa: E402
from momentos import palabras_de  # noqa: E402
from bancos import revisar_item  # noqa: E402
from variedad import pocos  # noqa: E402

ORIGENES = ("usuario", "hilo", "ficcion")
DE_ARRIBA = {"mundo", "formato", "version", "dura", "monetizar", "origen", "tono", "portada_titulo", "gancho", "cierre", "musica", "aspecto_fijo", "escenas", "post"}
DE_TODAS = {"palabra", "vez", "trato", "desde", "en", "luz", "mira", "plano", "como", "planos", "quien", "rotulo", "sobre", "puerta", "tren", "hora", "luces", "suena", "tiempo"}
PROPIAS = {"lugar": {"material"}, "persona": {"material"}, "mensaje": {"con", "mensajes", "papel"}, "objeto": {"dibujo", "manos", "material"},
           "cifra": {"cifra", "arriba", "pie", "forma"}, "giro": {"frase"}, "capitulo": {"titulo"}, "recuerdo": set(), "paso": {"a"}, "llamada": set()}
CON_PUERTA, CON_TREN, CON_RELOJ, CON_LAMPARA = ("recibidor", "deposito", "hospital"), ("estacion",), ("deposito", "estacion"), ("comedor", "cocina", "salon", "deposito", "escalera", "dormitorio", "oficina", "cafe")
SUENA = ("telefono", "puerta", "timbre", "trueno", "tren", "golpe", "pasos")
MINIMO = {"corta": 5, "larga": 7}  # tratamientos distintos
SITIOS_MINIMO = {"corta": 3, "larga": 7}  # lugares distintos
GIROS = {"corta": (1, 2), "larga": (2, 4)}
QUIETO = 6.5  # lo más que aguanta la imagen sin nada nuevo


def lista(que) -> str:
    return ", ".join(que)


def _personajes(datos: dict, errores: list[str]) -> dict:
    mundo = datos.get("mundo")
    suyos = mundo.get("personajes") if isinstance(mundo, dict) else None
    if not isinstance(suyos, dict) or not suyos or set(mundo) - {"personajes", "vistas"}:
        errores.append('`mundo` es {"personajes": {"Nombre": {"pelo", "color_pelo", "prenda", "color", "piel", "talla"}}}: quién sale, con su aspecto para todo el video')
        return {}
    vistas = mundo.get("vistas") or {}
    if not isinstance(vistas, dict) or set(vistas) - set(sitios.CON_VISTA) or set(vistas.values()) - set(sitios.VISTAS):
        errores.append(f'`mundo.vistas` es lo que se ve por la ventana de un lugar, {{"cafe": "mar"}}: {lista(sitios.VISTAS)}, en {lista(sitios.CON_VISTA)}')
    ejes = {"pelo": gente.PELOS, "color_pelo": gente.COLOR_PELO, "prenda": gente.PRENDAS, "color": gente.COLORES, "pantalon": gente.COLORES, "piel": gente.PIELES, "talla": gente.TALLAS}
    buenos = {}
    for nombre, q in suyos.items():
        if not isinstance(q, dict):
            errores.append(f"personaje «{nombre}»: no es un objeto")
            continue
        if sobran := set(q) - set(ejes) - {"lentes", "barba"}:
            errores.append(f"personaje «{nombre}»: clave(s) que no van: {lista(sorted(sobran))}")
        for eje, hay in ejes.items():
            if q.get(eje) is not None and q[eje] not in list(hay):
                errores.append(f"personaje «{nombre}»: `{eje}` es {lista(hay)}, no «{q[eje]}»")
        for eje in ("prenda", "color"):
            if not q.get(eje):
                errores.append(f"personaje «{nombre}»: falta `{eje}`: por la ropa se le reconoce")
        buenos[nombre] = q
    vistos: dict = {}
    for nombre, q in buenos.items():
        firma = tuple(q.get(e) for e in ("pelo", "color_pelo", "prenda", "color", "talla"))
        if firma in vistos:
            errores.append(f"«{vistos[firma]}» y «{nombre}» se ven iguales: cámbiale a uno la ropa o el pelo")
        vistos[firma] = nombre
    return buenos


CARAS = {"corta": 2, "larga": 3}  # las veces que se ve una cara de cerca, como poco


def forma(datos: dict, proyecto: Path, ancho: int, alto: int, con_post: bool = False) -> list[str]:
    """Todo lo que falla en `escenas.json`, sin sus tiempos."""
    errores: list[str] = []
    if datos.get("origen") not in ORIGENES:
        errores.append('`origen` dice de dónde sale la historia: "usuario" (te la contó), "hilo" (un hilo real que te pasó) o "ficcion"')
    tono = datos.get("tono")
    if not isinstance(tono, str) or tono not in antes.VESTIDO:
        errores.append(f"`tono` es uno de {lista(antes.VESTIDO)}: el que le va a esta historia")
        tono = "noche"
    if sobran := set(datos) - DE_ARRIBA:
        errores.append(f"clave(s) que no van en escenas.json: {lista(sorted(sobran))}")
    if datos.get("version") not in (None, "corta", "larga"):
        errores.append('`version` es "corta" (65 a 90 s) o "larga" (8 a 12 min, con capítulos)')
    if not isinstance(datos.get("musica", True), bool):
        errores.append("`musica` es false (sin música) o se quita")
    m = relato.Medidas(ancho, alto, tono)
    titulo = datos.get("portada_titulo")
    if not isinstance(titulo, str) or not 1 < len(titulo.split()) <= 5:
        errores.append("`portada_titulo` lleva de 2 a 5 palabras: la promesa de la historia (PORTADA.md)")

    def cabe(que: str, clave: str, texto, medida: tuple, fuente: str = "") -> None:
        if texto and antes.letra_de(texto, medida[1], medida[0], EM[fuente or m.fuente], medida[2]) is None:
            errores.append(f"{que}: `{clave}` no cabe («{texto[:40]}»): acórtalo o usa palabras más cortas")

    def texto(e: dict, clave: str, que: str, tope: int, falta: str = "") -> str:
        return antes._texto(e, clave, que, tope, errores, falta)

    cabe("escenas.json", "gancho", texto(datos, "gancho", "escenas.json", 70) or (titulo if isinstance(titulo, str) else ""), m.gancho)
    cierre = texto(datos, "cierre", "escenas.json", 60)
    cabe("escenas.json", "cierre", cierre, (m.frase[0], m.frase[1] * .82, m.frase[2]))
    personajes = _personajes(datos, errores)
    todas = datos.get("escenas")
    if not isinstance(todas, list) or not todas:
        return [*errores, "no tiene escenas: una lista `escenas`, cada una con `palabra`, `trato` y lo suyo"]

    caras = sum(p.get("plano") == "rostro" for e in todas if isinstance(e, dict) for p in (e, *(x for x in e.get("planos") or [] if isinstance(x, dict))))
    if caras < (pide := CARAS["larga" if datos.get("version") == "larga" else "corta"]):
        errores.append(f'hay {caras} caras de cerca y van {pide} o más: `"plano": "rostro"` y la `cara` que pone, cuando alguien calla, descubre algo o decide')
    en = luz = None
    presentes: set = set()
    caps = 0
    for k, e in enumerate(todas):
        que = f"escena {k + 1}"
        if not isinstance(e, dict):
            errores.append(f"{que}: no es un objeto")
            continue
        if not str(e.get("palabra") or "").strip():
            errores.append(f"{que}: falta `palabra`, las palabras del guion donde entra")
        trato = e.get("trato")
        if not isinstance(trato, str) or trato not in relato.TRATOS:
            errores.append(f"{que}: `trato` «{trato}» no existe: va {lista(relato.TRATOS)}")
            continue
        que = f"escena {k + 1} ({trato})"
        if sobran := set(e) - DE_TODAS - PROPIAS[trato]:
            errores.append(f"{que}: clave(s) que no van: {lista(sorted(sobran))}")
        if e.get("en") is not None and e["en"] not in sitios.SITIOS:
            errores.append(f"{que}: `en` «{e['en']}» no existe: hay {lista(sitios.SITIOS)}")
            continue
        for clave in ("luz", "a"):
            if e.get(clave) is not None and e[clave] not in paleta.LUCES:
                errores.append(f"{que}: `{clave}` es {lista(paleta.LUCES)}")
        cambia = (e.get("en") or en, e.get("a") or e.get("luz") or luz) != (en, luz)
        en, luz = e.get("en") or en, e.get("a") or e.get("luz") or luz
        if en is None:
            errores.append(f"{que}: falta `en`, el lugar donde pasa (y la `luz`): {lista(sitios.SITIOS)}")
            continue
        anclas, puestos, _ = sitios.puntos(en)
        # Quién hay y qué hace.
        if (cambia and trato != "paso") or trato in ("recuerdo", "llamada"):
            presentes = set()
        dicen = e.get("quien")
        if dicen is not None and not isinstance(dicen, list):
            errores.append(f"{que}: `quien` es una lista: [{{\"es\": \"Nombre\", \"donde\": \"centro\"}}]")
            dicen = []
        usados: set = set()
        for q in relato.quienes({"quien": [x for x in dicen or [] if isinstance(x, (str, dict))]}) or []:
            nombre = q.get("es")
            if nombre not in personajes:
                errores.append(f"{que}: «{nombre}» no está en `mundo.personajes`" + (f" (hay {lista(personajes)})" if personajes else ""))
                continue
            if sobran := set(q) - {"es", "donde", "junto", "hace", "mira", "lleva", "entra", "cara"} - ({"en", "luz"} if trato == "llamada" else set()):
                errores.append(f"{que}: «{nombre}» lleva clave(s) que no van: {lista(sorted(sobran))}")
            suyos = sitios.puntos(q["en"])[1] if trato == "llamada" and q.get("en") in sitios.SITIOS else puestos
            if trato == "llamada" and q.get("en") is not None and q["en"] not in sitios.SITIOS:
                errores.append(f"{que}: `en` «{q['en']}» no existe: hay {lista(sitios.SITIOS)}")
            if q.get("donde") is not None and q["donde"] not in suyos:
                errores.append(f"{que}: en {q.get('en') or en} no hay un sitio «{q['donde']}»: hay {lista(suyos)}")
            elif q.get("donde") and q["donde"] in usados and trato != "llamada":
                errores.append(f"{que}: dos personajes en «{q['donde']}»: uno taparía al otro")
            usados.add(q.get("donde"))
            if q.get("junto") is not None and (q["junto"] == nombre or q["junto"] not in {o.get("es") for o in dicen if isinstance(o, dict) and not o.get("junto")}):
                errores.append(f"{que}: «{nombre}» va `junto` a alguien que también esté en `quien`, con su `donde`")
            if q.get("hace") not in (None, gente.ESPALDAS, *gente.POSES):
                errores.append(f"{que}: `hace` es {lista([*gente.POSES, gente.ESPALDAS])}, no «{q['hace']}»")
            if q.get("lleva") not in (None, *cosas.LLEVA):
                errores.append(f"{que}: `lleva` es {lista(cosas.LLEVA)}, no «{q['lleva']}»")
            if q.get("cara") not in (None, *gente.GESTOS):
                errores.append(f"{que}: `cara` es {lista(gente.GESTOS)}, no «{q['cara']}»")
            for clave in ("mira", "entra"):
                if q.get(clave) not in (None, "izquierda", "derecha"):
                    errores.append(f"{que}: el `{clave}` de «{nombre}» es izquierda o derecha")
            donde = q.get("donde")
            if donde in suyos and suyos[donde][3] == "sentado" and q.get("hace") in gente.POSES and q["hace"] not in gente.SENTADAS:
                errores.append(f"{que}: «{donde}» es un asiento: `hace` ahí es {lista(gente.SENTADAS)}")
        if dicen is not None:
            presentes = {q.get("es") for q in relato.quienes({"quien": [x for x in dicen if isinstance(x, (str, dict))]})}
        if trato == "persona" and not presentes and not e.get("material"):
            errores.append(f"{que}: no hay nadie: dilo en `quien`")
        if trato == "llamada" and (not isinstance(dicen, list) or len(dicen) != 2 or not all(isinstance(q, dict) and q.get("en") for q in dicen)):
            errores.append(f"{que}: lleva en `quien` a los dos que hablan, cada uno con su `en`")
        # Lo que mira la cámara.
        for donde, p in [(que, e), *((f"{que} plano {j + 1}", p) for j, p in enumerate(e.get("planos") or []) if isinstance(p, dict))]:
            if p.get("mira") is not None and p["mira"] not in presentes and p["mira"] not in anclas:
                errores.append(f"{donde}: `mira` «{p['mira']}» no está en escena: puede ser quien esté ({lista(sorted(presentes)) or 'nadie'}) o {lista(anclas)}")
            if p.get("plano") not in (None, *relato.PLANOS):
                errores.append(f"{donde}: `plano` es {lista(relato.PLANOS)}")
            if p.get("desde") not in (None, "detras", *presentes):
                errores.append(f"{donde}: `desde` es detras (entre lo que hay delante) o quien mira por encima de su hombro, que esté en escena ({lista(sorted(presentes)) or 'nadie'})")
            elif p.get("desde") and p["desde"] == (p.get("mira") or e.get("mira")):
                errores.append(f"{donde}: `desde` y `mira` son «{p['desde']}»: se mira a otro o algo del lugar")
            if p.get("como") not in (None, "corte", "viaje"):
                errores.append(f"{donde}: `como` es corte o viaje")
        for j, p in enumerate(e.get("planos") or []):
            if not isinstance(p, dict) or not str(p.get("palabra") or "").strip():
                errores.append(f"{que} plano {j + 1}: lleva la `palabra` donde entra")
            elif sobran := set(p) - {"palabra", "vez", "mira", "plano", "como", "desde"}:
                errores.append(f"{que} plano {j + 1}: clave(s) que no van: {lista(sorted(sobran))}")
        # Lo que pasa en el lugar.
        for clave, hay, sitios_ in (("puerta", ("abre", "cierra"), CON_PUERTA), ("tren", relato.TREN, CON_TREN), ("luces", ("apaga", "enciende"), CON_LAMPARA)):
            if e.get(clave) is not None:
                if e[clave] not in hay:
                    errores.append(f"{que}: `{clave}` es {' o '.join(hay)}")
                if en not in sitios_:
                    errores.append(f"{que}: en {en} no hay nada que hacer con `{clave}`: solo en {lista(sitios_)}")
        if e.get("hora") is not None and (en not in CON_RELOJ or not relato.hora_de(e["hora"])):
            errores.append(f"{que}: `hora` es la del reloj del lugar, «22:14», y solo lo hay en {lista(CON_RELOJ)}")
        if e.get("tiempo") not in (None, "lluvia", "claro"):
            errores.append(f"{que}: `tiempo` es lluvia o claro")
        if e.get("suena") not in (None, *SUENA):
            errores.append(f"{que}: `suena` es {lista(SUENA)}")
        if e.get("sobre") is not None:
            if not isinstance(e["sobre"], list) or len(e["sobre"]) > 3 or any(x not in cosas.COSAS for x in e["sobre"]):
                errores.append(f"{que}: `sobre` es una lista de hasta tres cosas: {lista(cosas.COSAS)}")
        rotulo = texto(e, "rotulo", que, 44)
        cabe(que, "rotulo", rotulo, m.rotulo)
        if rotulo and trato in ("mensaje", "cifra", "giro", "capitulo"):
            errores.append(f"{que}: ya lleva su texto: el `rotulo` va en la escena de antes o en la de después")
        # Lo propio de cada trato.
        material = e.get("material")
        if material is not None:
            if not isinstance(material, list) or not 1 <= len(material) <= 4:
                errores.append(f"{que}: `material` es una lista de 1 a 4 (fotos o clips)")
                material = []
            for j, item in enumerate(material):
                cual = f"{que} material {j + 1}"
                if not isinstance(item, dict):
                    errores.append(f"{cual}: no es un objeto")
                    continue
                revisar_item(proyecto, cual, item, errores, extra={"foco", "origen"})
                ref = str(item.get("foto") or item.get("clip") or "")
                if ref and not ref.startswith(("mixkit:", "archive:", "commons:", "nasa:", "yt:", "http")) and item.get("origen") not in ("usuario", "ia"):
                    errores.append(f'{cual}: un archivo del proyecto dice su `origen`: "usuario" (es suyo) o "ia" (ilustración que generaste)')
                if (foco := item.get("foco")) is not None and not (isinstance(foco, list) and len(foco) == 2 and all(isinstance(x, (int, float)) and 0 <= x <= 1 for x in foco)):
                    errores.append(f"{cual}: `foco` es [x, y] de 0 a 1: dónde está lo que importa")
            if e.get("dibujo") is not None:
                errores.append(f"{que}: `material` o `dibujo`, no los dos")
        elif trato == "objeto" and e.get("dibujo") not in cosas.COSAS:
            errores.append(f"{que}: lleva `material` o un `dibujo` de {lista(cosas.COSAS)}")
        if e.get("manos") is not None:
            if e["manos"] not in personajes:
                errores.append(f"{que}: `manos` es de quién son, uno de `mundo.personajes`")
            if e.get("dibujo") not in cosas.DE_MANO:
                errores.append(f"{que}: en las manos solo caben {lista(cosas.DE_MANO)}")
        if trato == "mensaje":
            globos = e.get("mensajes")
            if not isinstance(globos, list) or not 1 <= len(globos) <= 6 or not all(isinstance(g, dict) for g in globos):
                errores.append(f"{que}: `mensajes` es una lista de 1 a 6, cada uno con `de` (\"yo\" u \"otro\") y `texto`")
            elif e.get("papel"):
                if len(globos) != 1:
                    errores.append(f"{que}: una nota en `papel` lleva un solo mensaje")
                cabe(que, "texto", texto(globos[0], "texto", que, 90, "falta `texto`"), m.nota)
            else:
                cabe(que, "con", texto(e, "con", que, 26, "falta `con`, el nombre de quien escribe en el chat"), (m.tel[0] - 210 * m.u, 42 * m.u, 1), m.voz)
                van = len(errores)
                for j, g in enumerate(globos):
                    if g.get("de") not in ("yo", "otro"):
                        errores.append(f"{que} mensaje {j + 1}: `de` es \"yo\" (de quien es el teléfono) u \"otro\"")
                    cabe(f"{que} mensaje {j + 1}", "texto", texto(g, "texto", f"{que} mensaje {j + 1}", 90, "falta `texto`"), m.globo, m.voz)
                if len(errores) == van and m.alto_chat(globos) > m.tel[2] - m.tel[1]:
                    errores.append(f"{que}: los mensajes no caben en el teléfono: quita uno, acórtalos o parte el chat en dos escenas")
        elif trato == "cifra":
            fo = antes.forma_de(e)
            if e.get("forma") is not None and e["forma"] not in antes.FORMAS:
                errores.append(f"{que}: `forma` es {lista(antes.FORMAS)}")
            t = texto(e, "cifra", que, 12, "falta `cifra`: la fecha, la hora, la suma o el número")
            if t and m.cifra(t, fo)[1] < 72 * m.u:
                errores.append(f"{que}: `cifra` es muy larga para verse grande («{t}»): deja el número y pasa lo demás a `pie`")
            cabe(que, "arriba", texto(e, "arriba", que, 24), (560 * m.u, (62 if fo in ("calendario", "numero") else 46) * m.u, 1), m.voz if fo in ("reloj", "recibo") else "")
            cabe(que, "pie", texto(e, "pie", que, 70), (m.pie[0] if m.v else 760 * m.u, m.pie[1], 3))
            if fo == "calendario" and not e.get("arriba"):
                errores.append(f"{que}: el calendario lleva `arriba`: el mes o el día de la semana")
            if fo == "reloj" and t and not relato.hora_de(t):
                errores.append(f"{que}: el reloj lleva una hora: «22:14»")
        elif trato == "giro":
            cabe(que, "frase", texto(e, "frase", que, 60, "falta `frase`: lo que cambia la historia, en pocas palabras"), m.frase)
        elif trato == "capitulo":
            caps += 1
            cabe(que, "titulo", texto(e, "titulo", que, 34, "falta `titulo`, el nombre del capítulo"), m.titulo)
        elif trato == "paso":
            if not e.get("a"):
                errores.append(f"{que}: lleva `a`, la luz a la que se llega: {lista(paleta.LUCES)}")
            if k == 0 or e.get("en"):
                errores.append(f"{que}: el paso del tiempo es en el mismo sitio que la escena de antes: sin `en`, y nunca la primera")
    if errores:
        return errores
    if con_post and todas[0]["trato"] not in ("lugar", "persona"):
        errores.append("escena 1: con la tarjeta del hilo encima, abre un lugar o una persona")
    return errores + _conjunto(datos, todas, caps)


def _conjunto(datos: dict, todas: list[dict], caps: int) -> list[str]:
    """Lo que se mira de la historia entera: que varíe, que gire y que no sea un libro."""
    errores = []
    version = datos.get("version") or "corta"
    tratos = [e["trato"] for e in todas]
    errores += pocos([t for t in tratos if t != "capitulo"], MINIMO[version], f"la versión {version}")
    lugares = {e["en"] for e in todas if e.get("en")} | {q["en"] for e in todas for q in (relato.quienes(e) or []) if q.get("en")}
    if len(lugares) < SITIOS_MINIMO[version]:
        errores.append(f"la historia pasa en {len(lugares)} sitio(s) ({lista(sorted(lugares))}): la versión {version} pide {SITIOS_MINIMO[version]} o más")
    for k in range(len(todas) - 1):
        a, b = tratos[k], tratos[k + 1]
        if a in relato.DE_LEER and b in relato.DE_LEER:
            errores.append(f"escenas {k + 1} y {k + 2}: «{a}» y «{b}» seguidas son dos pantallas para leer: pon en medio a alguien, un lugar o un objeto")
    for k in range(len(todas) - 1):
        a, b = todas[k], todas[k + 1]
        if a["trato"] == b["trato"] == "objeto" and a.get("dibujo") == b.get("dibujo") and a.get("dibujo"):
            errores.append(f"escenas {k + 1} y {k + 2}: el mismo objeto dos veces seguidas: cambia una")
    giros = [k for k, t in enumerate(tratos) if t == "giro"]
    menos, mas = GIROS[version]
    if not menos <= len(giros) <= mas:
        errores.append(f"tiene {len(giros)} giro(s): la versión {version} lleva de {menos} a {mas}, escenas con `trato` «giro» y su `frase`, donde la historia cambia")
    for a, b in zip(giros, giros[1:]):
        if "capitulo" not in tratos[a:b]:
            errores.append(f"escenas {a + 1} y {b + 1}: dos giros en el mismo capítulo se quitan fuerza: deja uno")
    if giros and giros[0] == 0:
        errores.append("escena 1: el giro no abre la historia: empieza por su escena más fuerte y déjalo para cuando cambie todo")
    if tratos[0] in ("paso", "recuerdo", "capitulo"):
        errores.append(f"escena 1: «{tratos[0]}» no abre un video: empieza con alguien, un lugar, un objeto, una hora, un mensaje o una llamada")
    if version == "larga" and caps < 3:
        errores.append(f"la versión larga va por capítulos: hay {caps} y lleva de 4 a 8, escenas con `trato` «capitulo» y su `titulo`")
    if version == "corta" and caps:
        errores.append('los capítulos son de la versión larga: quita el `trato` «capitulo» o pon `"version": "larga"`')
    gente_ = {q["es"] for e in todas for q in relato.quienes(e) or []} | {e["manos"] for e in todas if e.get("manos")}
    if sobran := set(datos["mundo"]["personajes"]) - gente_:
        errores.append(f"no salen en ninguna escena: {lista(sorted(sobran))}")
    return errores


def ritmo(plan, version: str, estimado: bool = True) -> list[str]:
    """Con los segundos puestos: que nada se quede quieto, que nada pase sin verse, y el giro y los capítulos en su sitio."""
    errores, aprox = [], "unos " if estimado else ""
    margen = 1.0 if estimado else 1.25
    for k, e in enumerate(plan.escenas):
        dura = e["t1"] - e["t0"]
        que = f"escena {k + 1} ({e['trato']}, «{e['palabra']}»)"
        if dura < 0.75 / margen:
            errores.append(f"{que}: dura {aprox}{dura:.1f} s y no se llega a ver: únela con la de al lado")
        tope = {"cifra": 6.5, "giro": 6.5, "objeto": 7.5}.get(e["trato"])
        if tope and dura > tope * margen:
            errores.append(f"{que}: lo mismo en pantalla {aprox}{dura:.0f} s; el tope es {tope:g}: pártela con lo que se cuenta después")
        if e["trato"] == "mensaje":
            marcas = [e["t0"], *(g["t"] for g in e["mensajes"]), e["t1"]]
            if (cada := max(b - a for a, b in zip(marcas, marcas[1:]))) > 7 * margen:
                errores.append(f"{que}: el teléfono se queda {aprox}{cada:.0f} s sin un mensaje nuevo: pártela")
        if e["trato"] == "paso" and dura < relato.PASA / margen:
            errores.append(f"{que}: la luz tarda {relato.PASA:g} s en cambiar y la escena dura {aprox}{dura:.1f}: alárgala o cámbiala por un corte")
    marcas = [t for t in plan.cambios() if t < plan.total]
    for a, b in zip(marcas, [*marcas[1:], plan.total]):
        e = max((x for x in plan.escenas if x["t0"] <= a + 1e-6), key=lambda x: x["t0"], default=plan.escenas[0])
        if b - a > QUIETO * margen and e["trato"] not in ("cifra", "giro", "objeto", "mensaje"):
            errores.append(f"en el segundo {a:.0f} (escena «{e['palabra']}») no cambia nada durante {aprox}{b - a:.0f} s: dale un `planos` o algo que hacer a quien está")
    por_sitio: dict = {}
    for t in plan.tramos:
        por_sitio[t.en] = por_sitio.get(t.en, 0) + t.t1 - t.t0
    tope = 0.62 if version == "corta" else 0.5
    for en, s in por_sitio.items():
        if s > plan.total * tope:
            errores.append(f"«{en}» se ve {aprox}{s:.0f} de {plan.total:.0f} s: lleva la historia a más sitios")
    giros = [e["t0"] / plan.total for e in plan.escenas if e["trato"] == "giro"]
    desde = 0.25 if version == "corta" else 0.2
    if giros and not (desde <= giros[0] <= 0.95):
        errores.append(f"el giro cae en el {giros[0]:.0%} de la historia: va cuando ya se sabe qué está en juego y antes del final")
    if version == "larga":
        if giros and giros[-1] < 0.6:
            errores.append(f"el último giro cae en el {giros[-1]:.0%}: la historia sube hasta cerca del final, no se queda sin sorpresas a la mitad")
        inicios = [e["t0"] for e in plan.escenas if e["trato"] == "capitulo"]
        if inicios and inicios[0] > 100 * margen:
            errores.append(f"el primer capítulo entra en el segundo {inicios[0]:.0f}: el arranque va de 15 a 100 s")
        errores += capitulos_mal(inicios, plan.total, "estimados" if estimado else "medidos", (45, 130))
    return errores


# ------------------------------------------------------------------ que no se parezca a otro

ABRE = {"persona": "accion", "lugar": "lugar", "objeto": "detalle", "cifra": "hora", "mensaje": "mensaje", "llamada": "llamada"}
EJES = {"tono": list(antes.VESTIDO), "abre": list(dict.fromkeys(ABRE.values()))}


def huella(datos: dict) -> dict:
    """Cómo es una historia para variedad.py: su tono con la forma de abrir, y sus tratamientos seguidos. Vale también para las de antes."""
    todas = datos["escenas"]
    return {"aspecto": {"tono": datos.get("tono"), "abre": ABRE.get(todas[0].get("trato"), "lugar")}, "orden": [e.get("trato") for e in todas]}


def descripcion(datos: dict, capitulos: str = "") -> str:
    """El texto para la descripción: qué es, de dónde sale, y los capítulos de la larga."""
    origen = {"ficcion": "Historia de ficción: los personajes, los lugares y los hechos son inventados.",
              "usuario": "Historia contada con permiso de quien la vivió. Los personajes están dibujados.",
              "hilo": "Historia contada a partir de una publicación real, con nuestras palabras." + (f" El hilo: {datos['post']['enlace']}" if (datos.get("post") or {}).get("enlace") else "")}
    gancho = str(datos.get("gancho") or datos["portada_titulo"]).strip()
    return "\n\n".join(x for x in (gancho, origen[datos["origen"]], capitulos.strip()) if x) + "\n"


def palabras(texto: str) -> int:
    return len(palabras_de(texto))
