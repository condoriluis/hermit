"""comp.py — la composición de un estilo del motor declarativo como JSON para Remotion, sin que nadie escriba un
`build.py`.

Lo comparten los estilos cuyo director (`components/director.py`) escribe la composición entera en
`src/edicion.json`: `video-crimen`, `video-top`, `publicidad`, `video-politica` y el de historias narradas. El
director arma las capas (material, textos, tarjetas, subtítulos) y las entradas como una línea de tiempo de GSAP, y
`Comp.write` deja el JSON que dibuja la plantilla del estilo: capas con su tramo de cuadros, `tl.seek` por cuadro,
clips con `OffthreadVideo` en vivo y como `_cuadros/` en el render final.

Lo de cada estilo va en los argumentos: `cid` es el prefijo de sus clases (`<cid>-layer`, la capa por defecto), y
`tokens`, `audio` y `title` los da su director al escribir.

    from comp import Comp
    c = Comp(duracion_s, ancho, alto, cid="cri")
    c.clip(t0, t1, '<div class="cri-fill"><img …></div>', z=1)
    c.at('tl.fromTo("#x", …);')
    c.write('src/edicion.json', tokens='public/assets/crimen/tokens.css', audio='sonido.wav', title='Crimen')

El director lo halla como a los demás scripts de la base: pone `video-base/scripts` (junto a su skill) en
`sys.path`.

Cada capa se escribe con el ayudante del contrato (`declaracion.py`): su `pieza` dice su tipo para el Editor
(`texto`, `tarjeta`, `subtitulo`, `material` o `adorno`, o un nombre de la tabla de
`docs/agents/editor-declaracion.md`). Un nombre fuera de la tabla falla aquí, y los plurales viejos (`textos`,
`subtitulos`) salen en singular.

`editables=True` lo pasa el director de un estilo cuya plantilla lee lo que el Editor cambió en sus capas
(`public/edicion.json` → `capas`, Spec 15.P): sus textos, tarjetas y subtítulos salen con `editable: true`. Sin él,
como antes: el Editor las muestra de solo lectura. `hueco` en una capa de material (`declaracion.con_huecos`) deja que el
Editor cambie su foto o su clip; lo que hay de cada uno va en `Comp.huecos`.
"""
import html as _html
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
import declaracion  # noqa: E402

FPS = 30


def fr(t):            # snap seconds to the frame grid
    return round(t * FPS) / FPS


def dstr(t0, t1):     # clip duration floored so the renderer's ceil gives exactly the frame count
    n = round(t1 * FPS) - round(t0 * FPS)
    return f"{int(n / FPS * 1e4) / 1e4:.4f}"


def esc(s):
    return _html.escape(str(s), quote=True)


class Comp:
    def __init__(self, dur, ancho, alto, fps=FPS, *, cid, editables=False):
        self.dur, self.ancho, self.alto, self.fps, self.cid = fr(dur), ancho, alto, fps, cid
        self.editables = editables
        self.capa = f"{cid}-layer"
        self.els, self.vids, self.js, self.pre, self.css, self.escenas = [], [], [], [], [], []
        self.huecos = {}
        self.n = 0

    def uid(self, p="e"):
        self.n += 1
        return f"{p}{self.n}"

    def clip(self, t0, t1, inner, z, cls=None, style="", pieza="capa", hueco=None):
        """Una capa de HTML (texto, foto con paneo, tarjeta, subtítulo) visible entre t0 y t1."""
        cid = self.uid("c")
        editable = self.editables and declaracion.tipo_de(pieza) in declaracion.EDITABLES
        self.els.append(declaracion.capa(cid, round(t0 * self.fps), round(t1 * self.fps), inner, pieza=pieza, z=z,
                                         cls=cls or self.capa, style=style, editable=editable, hueco=hueco))
        return cid

    def video(self, t0, t1, src, media_start_s, z, velocidad=1.0, filtro="", style="", pieza="material",
              hueco=None):
        """Un clip de video: `src` relativo a public/, `media_start_s` el segundo de entrada, `velocidad` su
        cámara lenta/apuro (0.6 = lenta) y `filtro` un filtro CSS que se aplica solo al medio (el `look` de una escena
        de crimen; el grano y la viñeta del ambiente quedan fuera)."""
        vid = self.uid("v")
        self.vids.append(declaracion.material(vid, round(t0 * self.fps), round(t1 * self.fps), src=src,
                                              desde=round(media_start_s * self.fps), velocidad=velocidad,
                                              filtro=filtro, pieza=pieza, z=z, cls=self.capa, style=style, hueco=hueco))
        return vid

    def escena(self, nombre, t0, t1):
        """Una escena del video en el tiempo: una escena del estudio de Hermit (para saltar o citar)."""
        self.escenas.append({"nombre": nombre, "f0": round(t0 * self.fps), "f1": round(t1 * self.fps)})

    def at(self, line):
        self.js.append(line)

    def write(self, path="src/edicion.json", *, tokens, audio=None, title="", sonido=None):
        """La composición para Remotion. `tokens`: el CSS del estilo (falla si no está: sin él la composición sale
        sin estilo). `audio`: el sonido entero relativo a public/, con `?v=` de su fecha para que el monitor en vivo
        lo vuelva a pedir cuando cambia. `sonido`: las pistas por separado del monitor en vivo y la línea de tiempo
        (la voz, la música y cada efecto)."""
        archivo = Path("public") / audio if audio else None
        audio = f"{audio}?v={int(archivo.stat().st_mtime)}" if archivo and archivo.exists() else None
        doc = {"titulo": title, "fps": self.fps, "ancho": self.ancho, "alto": self.alto,
               "duracion": round(self.dur * self.fps),
               "css": Path(tokens).read_text(encoding="utf-8") + "\n" + "\n".join(self.css),
               "clips": self.els, "videos": self.vids, "pre": "\n".join(self.pre), "js": "\n".join(self.js),
               "escenas": sorted(self.escenas, key=lambda e: e["f0"]), "audio": audio}
        if sonido:
            doc["sonido"] = sonido
        if self.huecos:
            doc["huecos"] = self.huecos
        # Temporal y reemplazo: el motor en vivo relee el archivo en cuanto cambia y no debe verlo a medias.
        declaracion.escribir(path, doc)
