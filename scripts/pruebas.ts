// Una parte de las pruebas de `npm test`, para que el CI las reparta entre varias máquinas: `npm run pruebas -- 1/2`.
// Cada archivo cae en una parte y solo en una. Los que más tardan van primero, para que ninguno se quede corriendo solo
// al final, y repartidos por lo que tardan: `--test-shard` los reparte por orden alfabético y deja una parte con el
// doble de trabajo. Con `npm test`, en tu computadora, corren todas como siempre.
import { globSync, readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { pathToFileURL } from 'node:url'

const REPO = join(import.meta.dirname, '..')

/**
 * Lo que pesa cada archivo lento, en segundos medidos en Linux con cuatro núcleos (diciembre de 2026): los de procesador
 * o los de reloj, los que sean más. Por reloj solo, una parte juntaba todos los de FFmpeg, que usa varios núcleos, y se
 * estorbaban: en la Mac Intel tardaban el doble. Es solo para repartir: un archivo que no está aquí cuenta `RESTO`, y
 * corre igual.
 */
const SEGUNDOS: Record<string, number> = {
  'server/unir-montaje.test.ts': 517,
  'server/audio-del-maestro.test.ts': 181,
  'server/novela-28j.test.ts': 157,
  'server/unir-cache.test.ts': 152,
  'server/clips-propio.test.ts': 126,
  'server/unir-ffmpeg7.test.ts': 81,
  'server/top-puestos.test.ts': 79,
  'server/exportar-cancelar.test.ts': 76,
  'server/clips-editables.test.ts': 68,
  'server/mapas-animados.test.ts': 57,
  'server/recortes-servidor.test.ts': 56,
  'server/historia-real.test.ts': 53,
  'web/src/estudio-renders.test.ts': 50,
  'server/por-dentro.test.ts': 48,
  'server/expediente-crimen.test.ts': 48,
  'server/mapas-animados-revision.test.ts': 37,
  'web/src/deshacer-turno.test.ts': 34,
  'server/explicativo-capas.test.ts': 28,
  'server/recortes-rearmar.test.ts': 24,
  'server/stickman-unicos.test.ts': 19,
  'server/politica.test.ts': 19,
  'server/narrada-mundo.test.ts': 19,
  'web/src/ventana-pequena.test.ts': 19,
  'web/src/chat-accesible.test.ts': 17,
  'server/requisitos-paquetes.test.ts': 16,
  'web/src/mandar.test.ts': 15,
  'server/monetizar.test.ts': 14,
  'server/datos-animados.test.ts': 10,
  'server/mapas-animados-capas.test.ts': 9,
  'server/skills-base.test.ts': 9,
  'server/por-dentro-capas.test.ts': 8,
  'web/src/reproduccion-clips.test.ts': 8
}
const RESTO = 2
/** Lo que la parte 1 hace además de las pruebas (compilar la app, los scripts de las skills), en esos segundos. */
const DE_MAS = 120

/** Los archivos de prueba de `npm test`: los mismos patrones, leídos de `package.json`. */
export function archivosDePrueba(): string[] {
  const orden: string = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).scripts.test
  const patrones = orden.split(' --test ')[1].split(' ')
  return patrones.flatMap((p) => globSync(p, { cwd: REPO })).map((a) => a.replaceAll('\\', '/'))
}

/** Los archivos en `partes` grupos que tardan parecido, cada uno del más lento al más rápido. */
export function repartir(archivos: string[], partes: number): string[][] {
  const tarda = (a: string) => SEGUNDOS[a] ?? RESTO
  const grupos = Array.from({ length: partes }, (_, i) => ({
    suma: i ? 0 : DE_MAS,
    archivos: [] as string[]
  }))
  for (const a of [...archivos].sort((x, y) => tarda(y) - tarda(x) || (x < y ? -1 : 1))) {
    const g = grupos.reduce((menos, otro) => (otro.suma < menos.suma ? otro : menos))
    g.suma += tarda(a)
    g.archivos.push(a)
  }
  return grupos.map((g) => g.archivos)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [parte, partes] = (process.argv[2] ?? '').split('/').map(Number)
  if (!(Number.isInteger(partes) && Number.isInteger(parte) && parte >= 1 && parte <= partes)) {
    console.error('Uso: npm run pruebas -- <parte>/<partes>, por ejemplo 1/2')
    process.exit(1)
  }
  const files = repartir(archivosDePrueba(), partes)[parte - 1]
  if (!files.length) throw new Error('no hay archivos de prueba en esta parte')
  console.log(`Parte ${parte} de ${partes}: ${files.length} archivos`)
  // En rojo hasta que el resumen de todos diga que pasaron: si el corredor se cae antes, tampoco queda en verde.
  process.exitCode = 1
  // Como `node --test`, un núcleo menos de los que hay, pero nunca menos de tres archivos a la vez: la Mac de GitHub tiene
  // tres núcleos y con dos dejaba uno parado (quien reparte solo espera).
  const concurrency = Math.max(3, availableParallelism() - 1)
  run({ files, cwd: REPO, concurrency, execArgv: ['--import', 'tsx'] })
    .on('test:summary', (r) => {
      // El de cada archivo trae `file`; el de todos, no.
      if (!r.file) process.exitCode = r.success ? 0 : 1
    })
    .compose(spec)
    .pipe(process.stdout)
}
