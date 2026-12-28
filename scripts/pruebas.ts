// Una parte de las pruebas de `npm test`, para que el CI las reparta entre varias máquinas: `npm run pruebas -- 1/2`.
// Cada archivo cae en una parte y solo en una. Los que más tardan van primero, para que ninguno se quede corriendo solo
// al final, y repartidos por lo que tardan: `--test-shard` los reparte por orden alfabético y deja una parte con el
// doble de trabajo. Con `npm test`, en tu computadora, corren todas como siempre.
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { pathToFileURL } from 'node:url'

const REPO = join(import.meta.dirname, '..')

/**
 * Los segundos que tardan los archivos más lentos en la máquina más lenta (macos-15-intel, diciembre de 2026). Es solo
 * para repartir: un archivo que no está aquí cuenta `RESTO`, y corre igual.
 */
const SEGUNDOS: Record<string, number> = {
  'server/unir-montaje.test.ts': 1050,
  'server/top-puestos.test.ts': 580,
  'server/mapas-animados-revision.test.ts': 420,
  'server/audio-del-maestro.test.ts': 410,
  'server/mapas-animados.test.ts': 360,
  'server/clips-propio.test.ts': 275,
  'server/expediente-crimen.test.ts': 265,
  'server/unir-cache.test.ts': 240,
  'server/clips-editables.test.ts': 215,
  'server/historia-real.test.ts': 200,
  'web/src/estudio-renders.test.ts': 165,
  'server/politica.test.ts': 145,
  'web/src/deshacer-turno.test.ts': 140,
  'web/src/ventana-pequena.test.ts': 130,
  'server/datos-animados.test.ts': 125,
  'web/src/sonido-reves.test.ts': 125,
  'server/explicativo-capas.test.ts': 120,
  'server/por-dentro.test.ts': 115,
  'server/unir-ffmpeg7.test.ts': 110,
  'web/src/chat-accesible.test.ts': 105,
  'server/novela-28j.test.ts': 105,
  'server/stickman-unicos.test.ts': 100,
  'web/src/mandar.test.ts': 90,
  'server/exportar-cancelar.test.ts': 80,
  'server/monetizar.test.ts': 70,
  'server/skills-base.test.ts': 60
}
const RESTO = 6

/** Los archivos de prueba de `npm test`: los mismos patrones, leídos de `package.json`. */
export function archivosDePrueba(): string[] {
  const orden: string = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).scripts.test
  const patrones = orden.split(' --test ')[1].split(' ')
  return patrones.flatMap((p) => globSync(p, { cwd: REPO })).map((a) => a.replaceAll('\\', '/'))
}

/** Los archivos en `partes` grupos que tardan parecido, cada uno del más lento al más rápido. */
export function repartir(archivos: string[], partes: number): string[][] {
  const tarda = (a: string) => SEGUNDOS[a] ?? RESTO
  const grupos = Array.from({ length: partes }, () => ({ suma: 0, archivos: [] as string[] }))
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
  run({ files, cwd: REPO, concurrency: true, execArgv: ['--import', 'tsx'] })
    .on('test:summary', (r) => {
      // El de cada archivo trae `file`; el de todos, no.
      if (!r.file) process.exitCode = r.success ? 0 : 1
    })
    .compose(spec)
    .pipe(process.stdout)
}
