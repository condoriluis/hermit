// Las versiones que lleva la app que se vende: las mismas del package-lock.json del repo, también las que traen los
// paquetes de los paquetes. `npm install` sin lock las pedía al registro al compilar, y la app podía salir con una
// versión recién publicada que nadie probó. Lo usa scripts/compilar.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Lo que se usa de cada entrada de `packages`; lo demás (`resolved`, `integrity`…) se copia tal cual. */
export type Entrada = {
  version?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
  [campo: string]: unknown
}
export type Lock = { lockfileVersion: number; packages: Record<string, Entrada> }

/** Dónde está `nombre` para quien vive en `desde`: en su node_modules o en el de más arriba, como lo busca Node. */
function buscar(packages: Lock['packages'], desde: string, nombre: string): string | undefined {
  for (let carpeta = desde; ; carpeta = carpeta.slice(0, Math.max(0, carpeta.lastIndexOf('/node_modules/')))) {
    const ruta = `${carpeta && `${carpeta}/`}node_modules/${nombre}`
    if (packages[ruta]) return ruta
    if (!carpeta) return undefined
  }
}

/**
 * El package.json y el package-lock.json de una app con solo `paquetes`, y lo que ellos piden, en las versiones y las
 * carpetas del `lock` del repo: `npm ci` los instala y comprueba su `integrity`. Un opcional queda marcado como tal,
 * para que `--omit=optional` lo deje fuera. Si falta uno que hace falta, lanza un error.
 */
export function lockDeLaApp<P extends { name: string; version: string }>(lock: Lock, paquetes: string[], app: P) {
  const necesarios = new Set<string>()
  const opcionales = new Set<string>()
  const recorrer = (vistos: Set<string>, desde: string, nombre: string, hacenFalta: boolean) => {
    const ruta = buscar(lock.packages, desde, nombre)
    if (!ruta) {
      if (!hacenFalta) return
      const quien = desde ? `, que pide ${desde.split('node_modules/').at(-1)},` : ''
      throw new Error(
        `Falta ${nombre}${quien} en package-lock.json: la app saldría con una versión sin probar. Corre npm install y sube el package-lock.json.`
      )
    }
    if (necesarios.has(ruta) || vistos.has(ruta)) return
    vistos.add(ruta)
    const e = lock.packages[ruta]
    const libre = (n: string) => !!e.optionalDependencies?.[n] || !!e.peerDependenciesMeta?.[n]?.optional
    for (const n of Object.keys({ ...e.dependencies, ...e.peerDependencies }))
      if (!libre(n)) recorrer(vistos, ruta, n, hacenFalta)
    for (const n of Object.keys(e.optionalDependencies ?? {})) recorrer(opcionales, ruta, n, false)
  }
  for (const p of paquetes) recorrer(necesarios, '', p, true)

  const dependencies = Object.fromEntries(paquetes.map((p) => [p, lock.packages[`node_modules/${p}`].version ?? '']))
  const packages: Lock['packages'] = { '': { name: app.name, version: app.version, dependencies } }
  for (const ruta of [...new Set([...necesarios, ...opcionales])].sort()) {
    // Las marcas del repo no valen aquí: lo que allí es de desarrollo puede ser lo que la app lleva.
    const { dev, optional, devOptional, peer, ...entrada } = lock.packages[ruta]
    packages[ruta] = necesarios.has(ruta) ? entrada : { ...entrada, optional: true }
  }
  return {
    paquete: { ...app, dependencies },
    lock: { name: app.name, version: app.version, lockfileVersion: lock.lockfileVersion, requires: true, packages }
  }
}

/** Las carpetas de paquetes que hay en `raiz`/node_modules, las de dentro también, como las nombra el lock. */
function instalados(raiz: string, dentro = ''): string[] {
  const base = `${dentro}node_modules`
  if (!existsSync(join(raiz, base))) return []
  return readdirSync(join(raiz, base))
    .filter((n) => !n.startsWith('.'))
    .flatMap((n) => (n.startsWith('@') ? readdirSync(join(raiz, base, n)).map((m) => `${n}/${m}`) : [n]))
    .flatMap((n) => [`${base}/${n}`, ...instalados(raiz, `${base}/${n}/`)])
}

/** Lo instalado en `raiz` que no es lo del `lock`, en un renglón cada uno; vacío si todo coincide. */
export function distintosDelLock(raiz: string, lock: Lock): string[] {
  return instalados(raiz).flatMap((ruta) => {
    const { version } = JSON.parse(readFileSync(join(raiz, ruta, 'package.json'), 'utf8'))
    const esperada = lock.packages[ruta]?.version
    return version === esperada ? [] : [`${ruta}: ${version} (en package-lock.json, ${esperada ?? 'no está'})`]
  })
}
