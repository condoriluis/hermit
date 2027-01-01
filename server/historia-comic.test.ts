import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { type Historia, type Plano, proyecto, RAIZ, sinPillow, SKILL } from './historia-comic-de-prueba.ts'
import { rutaPython } from './medios.ts'

/*
 * El aspecto cómic de «Historia real»: los planos salen de datos, lo que se vería mal para en `--revisa` antes de pedir un
 * dibujo, y solo se dibuja a quien se puede. La historia es inventada; no se pide ninguna imagen.
 */

function revisa(cambia: (h: Historia) => void = () => {}, formato = 'vertical') {
  const dir = proyecto(cambia, formato)
  try {
    const programa = `
import json, sys
from pathlib import Path
sys.path[:0] = ${JSON.stringify([join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')])}
import revisar, comic_video
P = Path(sys.argv[1])
leido, errores = revisar.revisar(P)
fuera = {"errores": errores, "avisos": leido["avisos"]}
if not errores:
    texto = " ".join(p["texto"] for p in leido["partes"])
    from momentos import anclar, palabras_de
    dichas = comic_video.parejas(texto)
    entran, _ = anclar(leido["datos"]["momentos"], [" ".join(palabras_de(w)) for _, _, w in dichas], "el guion")
    d = comic_video.leer(P, leido["datos"], texto, [0, *entran[1:]], leido["formato"])
    fuera |= {"doc": d.doc, "dichas": dichas, "pedido": d.dib.prompt("elena"), "orden": d.dib.orden(), "pedidos": {n: d.dib.prompt(n) for n in d.dib.orden()}, "referencias": {n: d.dib.referencias(n) for n in d.dib.orden()}, "sonidos": d.sonidos, "clips": d.clips, "z": d.vista(d.doc["planos"][-1]["camara"], d.f0)["z"]}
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

test('cómic: el nombre que lee el usuario se pide, y nunca viaja en el pedido de un dibujo', {
  skip: sinPillow
}, () => {
  const { errores, avisos, pedidos } = revisa((h) => {
    h.personajes.elena.nombre = 'Elena Albor'
    h.dibujos.elena.nombre = 'Elena con su remo'
    h.dibujos['rio-fondo'].nombre = 'Río Lento'
  })
  assert.deepEqual(errores, [])
  assert.match(avisos.find((a: string) => /sin `nombre`/.test(a)) ?? '', /: pueblo-fondo$/)
  for (const p of Object.values(pedidos)) assert.doesNotMatch(String(p), /Elena|Albor|remo\b|Río|Lento/)
  para((h) => {
    h.personajes.elena.nombre = 'Elena Albor'
    h.dibujos.elena.que = 'Portrait of Elena Albor from the front, holding a wooden oar'
  }, /el nombre de «Elena Albor» está en lo que se pide/)
  para((h) => {
    h.dibujos.elena.nombre = ''
  }, /«elena»: `nombre` es cómo lo lee/)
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

test('cómic: lo que vuela no tapa la cara ni el cuadro: el estilo elige por dónde, y lo que no cabe se dice', {
  skip: sinPillow
}, () => {
  const vuela = (mas: Plano) => (h: Historia) => {
    h.momentos[3].efectos = [{ tipo: 'salta', cuando: 'agua', en: [0.5, 0.6], que: ['ladrillo'], cuantas: 8, ...mas }]
  }
  const { errores, doc } = revisa(vuela({}))
  assert.deepEqual(errores, [])
  const salto = doc.planos[3].efectos.find((e: Plano) => e.tipo === 'salta')
  assert.equal(salto.tope, 324, 'sin tope, una pieza que llega al lente tapa medio cuadro')
  para(vuela({ tamano: 5 }), /plano 4 .*taparía la escena/)
  para(vuela({ cuantas: 90, tamano: 3 }), /plano 4 .*tapa la cara o casi todo/)
})

test('cómic: un acercamiento se pide como su propio dibujo, con el entero de referencia', { skip: sinPillow }, () => {
  const deCerca = (h: Historia) => {
    h.momentos[3].capas = [{ dibujo: 'elena', alto: 2.4, reacciona: { cuando: 'barriles', como: 'asiente' } }]
  }
  const { errores } = revisa(deCerca)
  const dice = errores.find((e: string) => /plano 4 .*la cara se vería blanda/.test(e))
  // Lo que dice se puede pegar tal cual en dibujos.json.
  const [, nombre, suyo] = /"(elena-cara)": (\{.*\})/.exec(dice) ?? []
  const r = revisa((h) => {
    h.dibujos[nombre] = { ...JSON.parse(suyo), que: 'She clenches her teeth, wet hair across her forehead' }
    h.momentos[3].capas = [{ dibujo: nombre, reacciona: { cuando: 'barriles', como: 'asiente' } }]
  })
  assert.deepEqual(r.errores, [])
  assert.match(r.pedidos['elena-cara'], /Close-up of what the reference image shows/)
  assert.deepEqual(r.referencias['elena-cara'], ['elena'])
  assert.equal(r.orden.at(-1), 'elena-cara')
  para((h) => {
    h.dibujos.cara = { cerca: 'nadie', que: 'The face of the woman looking at the river' }
  }, /«cara»: `cerca` es el nombre/)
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

test('cómic: una cuenta con decimales acaba en su número, no redondeada', { skip: sinPillow }, () => {
  const { errores, doc } = revisa((h) => {
    h.momentos[1].letras = [{ tipo: 'cuenta', a: 1.5, cuando: 'puente', hecho: 'H1' }]
  })
  // El 1.5 no está en la investigación: para el video y lo dice entero.
  assert.ok(
    errores.some((e: string) => e.includes('«1.5»')),
    errores.join('\n')
  )
  assert.equal(doc, undefined)
})

test('cómic: un número corre menos de medio segundo y se planta en su palabra; un reloj corre lo que dure', {
  skip: sinPillow
}, () => {
  const corre = (como: string, tope: number) => {
    const { errores, clips } = revisa((h) => {
      h.momentos[1].letras = [{ tipo: 'cuenta', a: 1931, como, cuando: 'puente', llega: 'medicinas', hecho: 'H1' }]
    })
    assert.deepEqual(errores, [])
    const html = clips.map((c: { html?: string }) => c.html ?? '').join('')
    const [, , f0, f1] = (html.match(/data-cuenta="([^"]+)"/)?.[1] ?? '').split(' ').map(Number)
    const largo = f1 - f0
    assert.ok(como === 'numero' ? largo > 0 && largo <= tope : largo > 12 && largo < tope, `${como}: ${largo} cuadros`)
  }
  corre('numero', 12)
  corre('reloj', 300)
})

test('cómic: un `corte` de la cámara está hecho desde su primer cuadro', { skip: sinPillow }, () => {
  const z = (va: object[]) =>
    revisa((h) => {
      h.momentos[4].camara = { idea: 'quieta', va }
    }).z
  const ya = z([{ cuando: 0, tarda: 0.01, como: 'corte', acerca: 1.5 }])
  assert.ok(ya > z([]) + 1, `se ve un cuadro de antes: ${ya}`)
})
