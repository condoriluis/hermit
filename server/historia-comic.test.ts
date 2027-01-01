import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * El aspecto cómic de «Historia real»: los planos salen de datos, lo que se vería mal para en `--revisa` antes de pedir un
 * dibujo, y solo se dibuja a quien se puede. La historia es inventada; no se pide ninguna imagen.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'historia-real')
const sinPillow = spawnSync(rutaPython(), ['-I', '-c', 'import PIL']).status === 0 ? false : 'sin Python con Pillow'

type Plano = Record<string, unknown>
type Historia = { momentos: Plano[]; dibujos: Record<string, Plano>; personajes: Record<string, Plano> }

const GUION = `## Gancho
Elena cruzó el río Lento en una balsa hecha con doce barriles viejos.

## Reto
El puente se había caído y nadie traía medicinas al pueblo de Albor.

## Choque
A media noche la corriente rompió una cuerda y la balsa empezó a girar.

## Vuelta
Ella saltó al agua, ató los barriles con su abrigo y siguió remando.

## Final
Llegó al amanecer con todas las cajas secas. ¿Tú habrías cruzado esa noche?
`
const INVESTIGACION = `## H1 · El cruce
- Dato: Elena Albor cruzó el río Lento en 1931 y murió en 1962.
- Estado: probado
- Fuente: Revista Onda, 3 mar 1931 — https://ejemplo.org/a
- Fuente: Diario Norte, 4 mar 1931 — https://ejemplo.org/b
`

/** Cinco planos sencillos: lo demás lo pone el estilo. */
function historia(): Historia {
  const plano = (palabra: string, tipo: string, fondo: string, gesto: string, otro: string): Plano => ({
    palabra,
    hecho: 'H1',
    plano: tipo,
    fondo,
    capas: [{ dibujo: 'elena', reacciona: { cuando: gesto, como: 'asiente' } }],
    golpes: [gesto, otro]
  })
  return {
    momentos: [
      plano('Elena cruzó', 'medio', 'rio-fondo', 'balsa', 'barriles'),
      plano('El puente', 'entero', 'pueblo-fondo', 'medicinas', 'caído'),
      plano('A media', 'medio', 'rio-fondo', 'cuerda', 'girar'),
      plano('Ella saltó', 'primer', 'rio-fondo', 'barriles', 'remando'),
      plano('Llegó al', 'entero', 'pueblo-fondo', 'cajas', 'cruzado')
    ],
    personajes: {
      elena: {
        es: 'A tall woman of about forty with a long black braid, a wide straw hat over her eyes, a red wool coat',
        murio: 1962,
        hecho: 'H1',
        referencia: 'elena'
      }
    },
    dibujos: {
      'rio-fondo': { que: 'A wide dark river at night between two wooded banks' },
      'pueblo-fondo': { que: 'A small mountain village with tin roofs beside a broken bridge' },
      elena: {
        que: 'The woman from the front, from the knees up, holding a wooden oar',
        personajes: ['elena'],
        puntos: { cara: [0.5, 0.2], cuello: [0.5, 0.3] }
      }
    }
  }
}

function revisa(cambia: (h: Historia) => void = () => {}, formato = 'vertical') {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-comic-'))
  try {
    const h = historia()
    cambia(h)
    mkdirSync(join(dir, 'fuentes'))
    writeFileSync(join(dir, 'guion.md'), GUION)
    writeFileSync(join(dir, 'fuentes', 'investigacion.md'), INVESTIGACION)
    writeFileSync(
      join(dir, 'momentos.json'),
      JSON.stringify({
        formato,
        dura: 25,
        titulo: 'La balsa',
        portada_titulo: 'La balsa',
        aspecto: 'comic',
        momentos: h.momentos
      })
    )
    writeFileSync(
      join(dir, 'dibujos.json'),
      JSON.stringify({ epoca: '1931', lugar: 'A village in the Andes', personajes: h.personajes, dibujos: h.dibujos })
    )
    const programa = `
import json, sys
from pathlib import Path
sys.path[:0] = ${JSON.stringify([join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')])}
import revisar, comic_video
P = Path(sys.argv[1])
leido, errores = revisar.revisar(P)
fuera = {"errores": errores}
if not errores:
    texto = " ".join(p["texto"] for p in leido["partes"])
    from momentos import anclar, palabras_de
    dichas = comic_video.parejas(texto)
    entran, _ = anclar(leido["datos"]["momentos"], [" ".join(palabras_de(w)) for _, _, w in dichas], "el guion")
    d = comic_video.leer(P, leido["datos"], texto, [0, *entran[1:]], leido["formato"])
    fuera |= {"doc": d.doc, "dichas": dichas, "pedido": d.dib.prompt("elena"), "sonidos": d.sonidos}
print(json.dumps(fuera))`
    const sale = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, dir], { encoding: 'utf8' })
    return JSON.parse(sale.trim().split(/\r?\n/).at(-1) ?? '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const para = (cambia: (h: Historia) => void, dice: RegExp) => {
  const { errores } = revisa(cambia)
  assert.ok(
    errores.some((e: string) => dice.test(e)),
    `no lo dice: ${dice}\n${errores.join('\n')}`
  )
}

test('cómic: una historia sencilla pasa en los dos formatos, y el estilo le pone cámara, paso y vida', {
  skip: sinPillow
}, () => {
  for (const formato of ['vertical', 'horizontal']) {
    const { errores, doc, dichas } = revisa(undefined, formato)
    assert.deepEqual(errores, [])
    assert.equal(doc.planos.length, 5)
    const camaras = doc.planos.map((p: Plano) => JSON.stringify((p.camara as Plano).a))
    const pasos = doc.planos.map((p: { entra: { tipo: string } }) => p.entra.tipo)
    for (let k = 1; k < 5; k++) {
      assert.notEqual(camaras[k], camaras[k - 1], 'dos planos seguidos con la misma cámara')
      assert.notEqual(pasos[k], pasos[k - 1], 'dos planos seguidos que entran igual')
    }
    for (const p of doc.planos) {
      assert.ok(p.efectos.length, 'un plano sin nada en el aire')
      assert.equal(p.capas[1].vive[0].tipo, 'respira')
      assert.equal(p.capas[1].articula.length, 1, 'la cabeza no se mueve')
    }
    // El golpe cae en su palabra.
    const balsa = dichas.find(([, , w]: [number, number, string]) => w === 'balsa')
    assert.equal(doc.planos[0].golpes[0].f, Math.round(balsa[0] * 30))
  }
})

test('cómic: lo que se vería mal para antes de pedir un dibujo', { skip: sinPillow }, () => {
  para((h) => {
    h.momentos[0].camara = 'acerca'
    h.momentos[1].camara = 'acerca'
  }, /plano 2 .*la cámara hace lo mismo/)
  para((h) => {
    delete h.momentos[0].golpes
    h.momentos[0].capas = ['elena']
  }, /plano 1 .*sin que pase nada nuevo/)
  para((h) => {
    h.momentos[1].capas = [{ dibujo: 'elena', alto: 0.15 }]
  }, /plano 2 .*el personaje mide/)
  para((h) => {
    h.momentos[0].capas = [{ dibujo: 'elena', alto: 9 }]
  }, /plano 1 .*un dibujo suyo/)
  para((h) => {
    h.momentos[3].letras = [{ tipo: 'onomatopeya', texto: '¡ZAS!', cuando: 'agua', en: [0.5, 0.42] }]
  }, /plano 4 .*tapa la cara/)
  para((h) => {
    h.momentos[0].golpes = ['montaña']
  }, /plano 1 .*`cuando` «montaña»/)
  para((h) => {
    h.momentos[1].letras = [{ tipo: 'fecha', texto: '1947', cuando: 'puente' }]
  }, /1947/)
})

test('cómic: una persona real solo se dibuja si ya murió, y nunca como un retrato', { skip: sinPillow }, () => {
  para((h) => delete h.personajes.elena.murio, /solo se dibuja si ya murió/)
  para((h) => {
    h.personajes.elena.murio = 1999
  }, /no dice que murió en 1999/)
  para((h) => {
    h.dibujos.elena.que = 'A photorealistic picture of the woman holding a wooden oar'
  }, /pide una foto/)
  const { pedido } = revisa()
  assert.doesNotMatch(pedido, /elena/i, 'el pedido lleva el nombre de una persona real')
  assert.match(pedido, /#FF00FF/)
  assert.match(pedido, /1931/)
  assert.match(pedido, /No text/)
})

test('cómic: la plantilla trae three, y en pantalla no va ningún aviso', () => {
  const lee = (f: string) => readFileSync(join(SKILL, f), 'utf8')
  const fija = JSON.parse(lee('plantilla/package-lock.json'))
  assert.ok(JSON.parse(lee('plantilla/package.json')).dependencies.three)
  assert.ok(fija.packages['node_modules/three'] && fija.packages[''].dependencies.three)
  for (const f of ['components/comic_letras.py', 'plantilla/src/Comic.tsx'])
    assert.doesNotMatch(lee(f), /ilustrativa|hech[ao] con IA|made with AI|recreaci[oó]n/i, f)
})
