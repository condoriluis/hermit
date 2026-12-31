// Las máscaras de los efectos encima del video (Spec 15.K1) para el export: `unir.py` las pide y FFmpeg las pone.
//
//   node efectos.mjs plan    < {fps, efectos: [{tipo, params, local, dur, cuadros}]}
//   node efectos.mjs pintar  < {fps, ancho, alto, receta}
//
// `plan` da la receta de cada efecto (null si no lo conoce): qué cuadros hay que dibujar, sin los que se repiten. `pintar`
// los dibuja con `mascaraDeEfecto` (`fx/src/mascaras.mjs`, la misma de la vista previa) y los da en crudo, en gris de 8
// bits, por la salida. `local` es el segundo del efecto en su primer cuadro y `cuadros`, los que se ve.

import { readFileSync } from 'node:fs'
import {
  colorDeEfecto,
  mascaraDeEfecto,
  PARAMS_EFECTO,
  paramsPropios,
  ritmoDeEfecto
} from '../fx/src/mascaras.mjs'

const pedido = JSON.parse(readFileSync(0, 'utf8'))

/** La receta lleva solo lo que cambia los píxeles: dos efectos con la misma comparten sus máscaras. */
function receta({ tipo, params: crudos, local, dur, cuadros }, fps) {
  if (!Object.hasOwn(PARAMS_EFECTO, tipo)) return null
  const params = paramsPropios(tipo, crudos)
  const { cambia, repite } = ritmoDeEfecto(tipo, params)
  const siempre = cambia === Number.POSITIVE_INFINITY
  // Hasta el primer cuadro que ya no cambia, él incluido; en un ciclo, los de una vuelta.
  const distintos = repite ? Math.round(cambia * fps) : cambia ? Math.ceil((cambia - local) * fps - 1e-4) + 1 : 1
  return {
    tipo,
    params,
    color: colorDeEfecto(tipo, params),
    local: cambia ? Number(local.toFixed(6)) : 0,
    dur: siempre ? dur : 0,
    cuadros: repite ? distintos : Math.min(cuadros, distintos),
    repite
  }
}

/** Escribe en la salida y espera a que quepa: `mascara` se vuelve a usar en el cuadro siguiente. */
const escribir = (mascara) =>
  new Promise((listo, mal) => process.stdout.write(mascara, (error) => (error ? mal(error) : listo())))

if (process.argv[2] === 'plan') {
  console.log(JSON.stringify(pedido.efectos.map((e) => receta(e, pedido.fps))))
} else {
  const { fps, ancho, alto, receta: r } = pedido
  const mascara = new Uint8Array(ancho * alto)
  for (let k = 0; k < r.cuadros; k++)
    await escribir(mascaraDeEfecto(r.tipo, r.params, r.local + k / fps, r.dur, ancho, alto, mascara))
}
