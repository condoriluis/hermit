import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { conSuyos, sitio, suyosDe } from '../skills/historia-real/plantilla/src/comic-suyos.ts'
import { cambiarMaterial } from '../shared/recortes-acciones.ts'
import { proyecto, RAIZ, sinPillow, SKILL } from './historia-comic-de-prueba.ts'
import { rutaPython } from './medios.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes/declaracion.ts'

/*
 * El aspecto cómic en el Editor: cada letra y cada línea de subtítulos es una capa que se edita, y cada dibujo, una fila que se
 * cambia por la imagen del usuario en todos los planos donde sale.
 */

const SUYA = { src: 'tuyo/medio-0123456789abcdef.png', tipo: 'foto', nombre: 'mi tía.png', x: 0.5, y: 1, zoom: 1 }

/** El proyecto de prueba con sus dibujos (manchas de color) y su `src/edicion.json`, como lo deja `hacer.py`. */
function montado() {
  const dir = proyecto((h) => {
    h.dibujos['rio-fondo'].nombre = 'Río Lento'
    h.momentos[0].letras = [{ tipo: 'onomatopeya', texto: '¡PLAF!', cuando: 'balsa', en: [0.5, 0.75] }]
  })
  const programa = `
import sys
from pathlib import Path
sys.path[:0] = ${JSON.stringify([join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')])}

from PIL import Image, ImageDraw
import comic_video, revisar
P = Path(sys.argv[1])
(P / "fuentes" / "dibujos").mkdir()
for n, fondo in (("rio-fondo", "#225566"), ("pueblo-fondo", "#886633"), ("elena", "#ff00ff")):
    im = Image.new("RGB", (768, 1344), fondo)
    ImageDraw.Draw(im).rectangle((200, 150, 560, 1343), fill="#aa3322")
    im.save(P / "fuentes" / "dibujos" / f"{n}.png")
(P / "public" / "assets" / "historia").mkdir(parents=True)
(P / "src").mkdir()
(P / "public" / "assets" / "historia" / "comic.css").write_text("", encoding="utf-8")
leido, errores = revisar.revisar(P)
assert not errores, errores
from momentos import anclar, palabras_de
texto = " ".join(p["texto"] for p in leido["partes"])
dichas = comic_video.parejas(texto)
entran, _ = anclar(leido["datos"]["momentos"], [" ".join(palabras_de(w)) for _, _, w in dichas], "el guion")
d = comic_video.leer(P, leido["datos"], texto, [0, *entran[1:]], leido["formato"])
assert not d.errores, d.errores
d.doc["medidas"] = d.dib.medidas
comic_video.edicion(P, d, "La balsa", "La balsa", d.total, None)`
  execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, dir], { encoding: 'utf8' })
  return dir
}

test('cómic: el Editor edita cada letra y cada subtítulo, y cambia un dibujo en todos sus planos', {
  skip: sinPillow
}, () => {
  const dir = montado()
  try {
    const d = leerDeclaracion(dir)
    assert.ok(d)
    assert.ok(d.textos.some((t) => t.editable && /PLAF/.test(t.texto)))
    assert.ok(d.subtitulos.length > 5 && d.subtitulos.every((s) => s.editable))
    const suyas = d.textos.filter((t) => t.capa === 'material')
    assert.deepEqual([...new Set(suyas.map((t) => t.texto))].sort(), ['Elena', 'Pueblo fondo', 'Río Lento'])
    const elena = suyas.filter((t) => t.texto === 'Elena')
    assert.equal(elena.length, 5, 'una fila por plano')
    assert.equal(new Set(elena.map((t) => t.hueco)).size, 1, 'un solo hueco: cambia en todos')
    assert.ok(elena.every((t) => t.soloFoto))

    // Lo que hace el Editor al poner la imagen y guardar, y lo que después lee la plantilla.
    mkdirSync(join(dir, 'public', 'tuyo'))
    writeFileSync(join(dir, 'public', SUYA.src), 'x')
    const con = cambiarMaterial({ textos: d.textos } as never, elena[0].hueco ?? '', SUYA as never) as {
      textos: unknown
    }
    assert.equal(guardarCapasDelEstilo(dir, con.textos, d.subtitulos), true)
    const lee = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
    const suyos = suyosDe(lee('src/edicion.json').huecos, lee('public/edicion.json'))
    assert.deepEqual([...suyos], [['elena', { src: SUYA.src, x: 0.5, y: 1, zoom: 1, lleno: false }]])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cómic: con el dibujo cambiado se van sus piezas y articulaciones, y cabe en su sitio', () => {
  const capa = (tex: string) => ({ tex, x: 0, y: 0, d: 5, huesos: [{}] })
  const pagina = { vinetas: [{ escena: { cam: {}, capas: [capa('nave'), capa('nave--helice'), capa('fondo')] } }] }
  const suyo = { src: 'tuyo/a.png', x: 0.5, y: 1, zoom: 1, lleno: false }
  const de = (suyos: Map<string, typeof suyo>) => conSuyos(pagina, suyos)
  assert.equal(de(new Map()), pagina)
  const { capas } = de(new Map([['nave', suyo]])).vinetas[0].escena
  assert.deepEqual(
    capas.map((c) => [c.tex, !!c.huesos]),
    [
      ['nave', false],
      ['fondo', true]
    ]
  )
  // Una recortada cabe entera, con los pies en su sitio; un fondo llena el cuadro.
  assert.deepEqual(sitio(suyo, 100, 100, 100, 200), [0, 100, 100, 100])
  assert.deepEqual(sitio({ ...suyo, lleno: true }, 100, 100, 100, 200), [-50, 0, 200, 200])
})
