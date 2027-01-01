"""
Los dibujos de una historia en cómic (COMIC.md): la lista de los que pide `momentos.json`, y pedirlos.

    python -I -B -X utf8 <skill>/scripts/dibujos.py --en <carpeta>                     la lista, sin pedir nada
    … dibujos.py --en <carpeta> --pide [<nombre>…] [--imagenes chatgpt|gemini|"<modelo de Flow>"]
    … dibujos.py --en <carpeta> --otra <nombre> [--corrige "<qué salió mal, en inglés>"] [--imagenes …]

La lista queda en `fuentes/dibujos/pedidos.json`, en el orden en que se piden: `{"nombre", "formato", "referencias", "pedido",
"listo"}`. Cada dibujo queda en `fuentes/dibujos/<nombre>.jpg` (o .png, .webp); uno del usuario se copia ahí con ese nombre.

`--pide` los pide a Hermit de uno en uno, con lo que el usuario eligió en la línea `Imágenes:` del mensaje (se apunta: basta
decirlo una vez; sin ella, Nano Banana en Flow). Tarda cerca de un minuto por dibujo: va de fondo. El que ya está no se pide
otra vez, así que si se corta se lanza igual y sigue donde quedó. La primera vez hace solo las hojas de los personajes y
para: todos los demás salen de ellas, y hay que mirarlas antes.

`--otra` repite uno que salió mal, hasta dos veces; el de antes queda en `fuentes/dibujos/antes/`. Las imágenes de Google no
gastan créditos; con ChatGPT, cada una gasta de la cuota de su plan.
"""
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))
import portada_ia as ia  # noqa: E402
import revisar  # noqa: E402
from comic_dibujos import CARPETA, Dibujos  # noqa: E402
from disco import guardar_json  # noqa: E402
from momentos import con_imagenes  # noqa: E402

# Lo que se usa si el usuario no eligió con qué.
DE_SIEMPRE = "Nano Banana 2.1"
REPETIR = 2


class Para(Exception):
    """Ningún dibujo va a poder salir ahora: no se siguen pidiendo."""


def pedidos(d: Dibujos) -> list[dict]:
    return [{"nombre": n, "formato": d.formato_de(n), "referencias": d.referencias(n), "pedido": d.prompt(n), "listo": bool(d.archivo(n))} for n in d.orden()]


def firma(pedido: str) -> str:
    return hashlib.sha1(pedido.encode()).hexdigest()[:16]


def sin_magenta(archivo: Path) -> bool:
    """Si el borde del dibujo no es el magenta liso que se pidió: recortado, quedaría con su fondo."""
    import numpy as np
    from PIL import Image
    with Image.open(archivo) as im:
        a = np.asarray(im.convert("RGB").resize((96, 96))).astype(int)
    borde = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    return float(((borde[:, 0] > 150) & (borde[:, 2] > 150) & (borde[:, 1] < 110)).mean()) < .25


class Taller:
    def __init__(self, proyecto: Path, d: Dibujos, con: str):
        self.proyecto, self.d, self.con = proyecto, d, con
        self.casa = proyecto / CARPETA
        self.apunte = self.casa / "hechos.json"
        try:
            self.hechos = json.loads(self.apunte.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.hechos = {}

    def lista(self, refs: bool) -> None:
        """Lo que haría fallar a todos se dice antes de pedir el primero."""
        if self.con != ia.CHATGPT:
            ia.cuenta_lista(self.con, refs)

    def uno(self, nombre: str, corrige: str = "") -> Path:
        """Pide un dibujo y lo deja en su sitio. `Para` si ya no tiene caso seguir con los demás; `ia.Falla` si es solo este."""
        pedido = self.d.prompt(nombre) + (f" Fix this from the previous attempt: {corrige.strip().rstrip('.')}." if corrige.strip() else "")
        refs = [f for r in self.d.referencias(nombre)[:4] if (f := self.d.archivo(r))]
        formato = self.d.formato_de(nombre)
        if self.con == ia.CHATGPT:
            crudo, _ = ia.con_chatgpt(pedido, refs, formato == "16:9", self.casa)
            final = self.casa / f"{nombre}.png"
            shutil.copyfile(crudo, final)
        else:
            # Con `_` delante la galería no lo enseña hasta que esté.
            crudo = self.casa / f"_{nombre}.jpg"
            try:
                t = ia.generar(self.con, pedido, refs, formato, crudo, f"{self.proyecto.name}/{nombre}")
            except ia.Falla as e:
                raise Para(str(e))
            estado = t.get("estado")
            if estado == "esperando":
                raise Para((t.get("aviso") or "Ninguna cuenta de Google puede ahora.") + " El pedido sigue en la fila de Hermit: no lo repitas con otro nombre.")
            if estado in ("en-fila", "generando"):
                raise Para("se está tardando más de lo normal; el pedido sigue en la fila de Hermit")
            if estado != "lista" or not crudo.exists():
                raise ia.Falla(t.get("error") or t.get("aviso") or "no llegó el archivo")
            final = self.casa / f"{nombre}.jpg"
            os.replace(crudo, final)
            Path(f"{crudo}.huella").unlink(missing_ok=True)
        suyo = self.hechos.get(nombre, {})
        self.hechos[nombre] = {**suyo, "firma": firma(self.d.prompt(nombre)), "con": self.con}
        guardar_json(self.apunte, self.hechos)
        return final

    def repite(self, nombre: str, corrige: str) -> None:
        veces = self.hechos.get(nombre, {}).get("repetido", 0)
        if veces >= REPETIR:
            raise ia.Falla(f"ya se repitió {veces} veces y no sale: cambia lo que se ve en ese plano (su `que`, o un dibujo con otro nombre)")
        viejo = self.d.archivo(nombre)
        guardado = None
        if viejo:
            guardado = self.casa / "antes" / f"{nombre}-{veces + 1}{viejo.suffix}"
            guardado.parent.mkdir(exist_ok=True)
            os.replace(viejo, guardado)
        try:
            self.uno(nombre, corrige)
        except BaseException:
            if guardado and not self.d.archivo(nombre):
                os.replace(guardado, viejo)
            raise
        self.hechos[nombre]["repetido"] = veces + 1
        guardar_json(self.apunte, self.hechos)

    def cambiados(self) -> list[str]:
        """Los que ya están, pero su pedido cambió después."""
        return [n for n, h in self.hechos.items() if n in self.d.dibujos and self.d.archivo(n) and h.get("firma") not in (None, firma(self.d.prompt(n)))]


def que_hacer(por: str, con: str) -> str:
    """El fallo, y lo que se le dice al usuario."""
    if "no contesta Hermit" in por:
        return f"{por}. Los dibujos se piden por Hermit: que esté abierto, y lanza esto otra vez."
    if "no hay cuenta de Google" in por or "sesión" in por:
        return (f"{por}. Dile al usuario que conecte su cuenta ahí, o que elija otra cosa en el menú «Imágenes»"
                + ("" if con == ia.CHATGPT else " (con ChatGPT, `--imagenes chatgpt`, cada dibujo gasta de la cuota de su plan: pregúntale antes)") + ".")
    return por


def mirar(taller: Taller, hechos: list[str]) -> None:
    for n in hechos:
        f = taller.d.archivo(n)
        if f and taller.d.recorta(n) and sin_magenta(f):
            print(f"  ⚠ {n} no viene sobre magenta liso: repítelo con --otra {n} --corrige \"the background must be flat pure magenta #FF00FF\"")
    print(f"Ahora MIRA {'el dibujo' if len(hechos) == 1 else 'cada dibujo'}, en {taller.casa}: letras, algo que no era de la época, manos o caras rotas, otra cara u "
          "otra ropa que su hoja, o algo cortado. El que salió mal, con --otra y --corrige; los buenos, con sus `puntos` en dibujos.json (COMIC.md).")


def pedir(taller: Taller, lista: list[dict], solo: list[str]) -> int:
    d = taller.d
    faltan = [p["nombre"] for p in lista if not p["listo"] and (not solo or p["nombre"] in solo)]
    if not faltan:
        print("✓ no falta ninguno de esos dibujos")
        return 0
    hojas = {r for p in d.personajes.values() if (r := p.get("referencia"))}
    primero = [n for n in faltan if n in hojas]
    turno = primero or faltan
    taller.lista(any(d.referencias(n) for n in faltan))
    hechos, fallaron, seguidos = [], [], 0
    for k, n in enumerate(turno):
        if sin := [r for r in d.referencias(n) if not d.archivo(r)]:
            print(f"  ✗ {n}: falta la hoja de su personaje ({', '.join(sin)}): pídela primero")
            fallaron.append(n)
            continue
        print(f"  {k + 1} de {len(turno)} · {n}…", flush=True)
        try:
            taller.uno(n)
            hechos.append(n)
            seguidos = 0
        except Para as e:
            print(f"✗ Aquí se paró: {que_hacer(str(e), taller.con)}\n  Quedan {len(faltan) - len(hechos)}. Con lo mismo sigue donde quedó; lo hecho no se repite.")
            return 1
        except ia.Falla as e:
            print(f"  ✗ {n}: {que_hacer(str(e), taller.con)}")
            fallaron.append(n)
            seguidos += 1
            if seguidos > 1 or (taller.con == ia.CHATGPT and not hechos):
                print("✗ Aquí se paró: fallan seguidos. Dile al usuario lo que dice arriba; con lo mismo sigue donde quedó.")
                return 1
    if hechos:
        print(f"✓ {len(hechos)} {'dibujo hecho' if len(hechos) == 1 else 'dibujos hechos'}")
        mirar(taller, hechos)
        if primero and len(faltan) > len(primero):
            print(f"Son las hojas de los personajes: los otros {len(faltan) - len(primero)} dibujos las llevan de referencia. Cuando estén bien, lanza --pide otra vez.")
    return 1 if fallaron else 0


def opciones(args: list[str]) -> dict:
    fuera: dict = {"pide": None, "otra": "", "corrige": "", "imagenes": None, "en": ""}
    k = 0
    while k < len(args):
        a = args[k]
        if a == "--pide":
            fuera["pide"] = []
            while k + 1 < len(args) and not args[k + 1].startswith("--"):
                k += 1
                fuera["pide"].append(args[k])
        elif a in ("--en", "--otra", "--corrige", "--imagenes") and k + 1 < len(args):
            k += 1
            fuera[a[2:]] = args[k]
        else:
            sys.exit(__doc__)
        k += 1
    if not fuera["en"] or (fuera["corrige"] and not fuera["otra"]):
        sys.exit(__doc__)
    return fuera


def main() -> None:
    op = opciones(sys.argv[1:])
    proyecto = Path(op["en"]).resolve()
    leido, errores = revisar.revisar(proyecto)
    if leido and any((proyecto / CARPETA).glob("*.*g")):
        # Con dibujos ya hechos, uno que no quedó donde se pensaba no impide pedir los demás ni repetirlo.
        medidas = [e for e in errores if e.startswith(("plano ", "el dibujo "))]
        errores = [e for e in errores if e not in medidas]
        for e in medidas:
            print(f"· Por arreglar: {e}")
    if errores:
        sys.exit("✗ Primero la historia, que los dibujos salen de ella:\n  " + "\n  ".join(errores))
    if leido["datos"].get("aspecto") != "comic":
        sys.exit('✗ Esta historia no lleva `"aspecto": "comic"`: no se dibuja.')
    d = Dibujos(proyecto, leido["formato"])
    (proyecto / CARPETA).mkdir(parents=True, exist_ok=True)
    lista = pedidos(d)
    guardar_json(proyecto / CARPETA / "pedidos.json", lista)
    if nadie := [n for n in [*(op["pide"] or []), op["otra"]] if n and n not in {p["nombre"] for p in lista}]:
        sys.exit(f"✗ No hay un dibujo {', '.join(nadie)} que pedir en dibujos.json.")

    con = con_imagenes(proyecto, op["imagenes"]) or DE_SIEMPRE
    taller = Taller(proyecto, d, con)
    salida = 0
    try:
        if op["otra"]:
            taller.lista(bool(d.referencias(op["otra"])))
            print(f"  {op['otra']}, otra vez…", flush=True)
            taller.repite(op["otra"], op["corrige"])
            print("✓ repetido")
            mirar(taller, [op["otra"]])
            if dependen := [n for n in d.orden() if op["otra"] in d.referencias(n) and d.archivo(n)]:
                print(f"Estos se hicieron con la hoja de antes: {', '.join(dependen)}. Mira si su personaje sigue siendo el mismo.")
        elif op["pide"] is not None:
            salida = pedir(taller, lista, op["pide"])
    except (Para, ia.Falla) as e:
        sys.exit(f"✗ {que_hacer(str(e), con)}")
    finally:
        guardar_json(proyecto / CARPETA / "pedidos.json", pedidos(d))

    lista = pedidos(d)
    faltan = [p for p in lista if not p["listo"]]
    if op["pide"] is None and not op["otra"]:
        for p in faltan:
            print(f"  {p['nombre']} ({p['formato']}" + (f", con {', '.join(p['referencias'])} de referencia" if p["referencias"] else "") + ")")
    if cambio := taller.cambiados():
        print(f"· Cambió lo que se pide de {', '.join(cambio)} después de dibujarlo: si ya no sirve, repítelo con --otra.")
    print(f"{'✓' if not faltan else '·'} {len(lista) - len(faltan)} de {len(lista)} dibujos listos; los pedidos, en {proyecto / CARPETA / 'pedidos.json'}")
    sys.exit(salida)


if __name__ == "__main__":
    main()
