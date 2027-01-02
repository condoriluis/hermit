// Los pasos del aspecto «truco», leídos con las mismas cuentas que los dibujan (`truco/src/escenario/revisa.ts`): lo corre
// `truco.py` con `node --experimental-strip-types`. Lee el doc en JSON del archivo que le den y escribe por la salida
// estándar qué falla, cuándo entra cada rótulo y qué suena.
import { readFileSync } from 'node:fs'
import { escritura, resumen } from '../truco/src/escenario/revisa.ts'

const [archivo, modo] = process.argv.slice(2)
const doc = JSON.parse(readFileSync(archivo, 'utf8'))
process.stdout.write(JSON.stringify(modo === 'escritura' ? { fallos: escritura(doc) } : resumen(doc)))
