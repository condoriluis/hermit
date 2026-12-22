/**
 * Guardia de archivos: un PR solo cambia las rutas que la sección **Files** de la issue que cierra (`Closes #N`) lista.
 * Una ruta que termina en `/` cubre todo lo que hay debajo. Así dos agentes que trabajan en paralelo no se pisan: cada
 * uno toca solo lo que su issue reservó.
 *
 * La corre `.github/workflows/archivos.yml` con `node` (sin `npm ci`: Node quita los tipos solo). Lee el PR del evento
 * de GitHub (`GITHUB_EVENT_PATH`) y pide la issue y los archivos cambiados a la API con el `GITHUB_TOKEN` del job.
 *
 * Sin `Closes #N`:
 * - Si la rama del PR es `desarrollo` o `spec/...` del mismo repo, pasa: es el PR que integra una spec o una versión, y
 *   cada uno de sus cambios ya pasó la guardia en su propio PR.
 * - Cualquier otro PR falla: toda rama de trabajo nace de una issue (los commits de formato van en el PR de su issue).
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Los números de issue que el cuerpo del PR cierra con las palabras de GitHub (`Closes #12`, `fixes #3`…). */
export function issuesQueCierra(cuerpo: string): number[] {
  const numeros = [...cuerpo.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi)].map((m) =>
    Number(m[1])
  )
  return [...new Set(numeros)]
}

/**
 * Las rutas de la sección **Files** de una issue: desde su título (`## Files` o `**Files**`) hasta el título siguiente.
 * Una ruta por línea; se toleran viñetas, comillas invertidas, bloques de código y comentarios HTML.
 */
export function archivosDelIssue(cuerpo: string): string[] {
  const lineas = cuerpo.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)
  const inicio = lineas.findIndex((l) => /^\s*(?:#{1,6}\s*Files|\*\*Files:?\*\*:?)\s*$/i.test(l))
  if (inicio < 0) return []
  const rutas: string[] = []
  for (const linea of lineas.slice(inicio + 1)) {
    if (/^\s*(?:#{1,6}\s|\*\*[^*]+\*\*:?\s*$)/.test(linea)) break
    // Las vallas de un bloque de código y el «_No response_» que deja un campo vacío del formulario no son rutas.
    if (/^\s*```|^\s*_No response_\s*$/.test(linea)) continue
    const ruta = linea
      .trim()
      .replace(/^[-*+]\s+/, '')
      .replace(/`/g, '')
      .replace(/^\.\//, '')
      .trim()
    if (ruta) rutas.push(ruta)
  }
  return rutas
}

/** Las rutas cambiadas que ninguna entrada de la lista cubre (igual, o debajo de una entrada que termina en `/`). */
export function fueraDeLista(cambiadas: string[], lista: string[]): string[] {
  const cubierta = (ruta: string) => lista.some((e) => ruta === e || (e.endsWith('/') && ruta.startsWith(e)))
  return [...new Set(cambiadas)].filter((r) => !cubierta(r)).sort()
}

/** Si el PR se salta la guardia porque integra una spec o `desarrollo` (ver la cabecera). */
export function esIntegracion(rama: string, mismoRepo: boolean): boolean {
  return mismoRepo && (rama === 'desarrollo' || rama.startsWith('spec/'))
}

interface Evento {
  pull_request: {
    number: number
    body: string | null
    head: { ref: string; repo: { full_name: string } | null }
  }
}

async function api<T>(ruta: string): Promise<T> {
  const r = await fetch(`https://api.github.com/${ruta}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'x-github-api-version': '2022-11-28'
    }
  })
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} a ${ruta}`)
  return (await r.json()) as T
}

async function principal(): Promise<number> {
  const repo = process.env.GITHUB_REPOSITORY ?? ''
  const pr = (JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? '', 'utf8')) as Evento).pull_request
  const rama = pr.head.ref
  if (esIntegracion(rama, pr.head.repo?.full_name === repo)) {
    console.log(`La rama ${rama} integra trabajo ya revisado por issue: la guardia no aplica.`)
    return 0
  }
  const numeros = issuesQueCierra(pr.body ?? '')
  if (!numeros.length) {
    console.log('::error::El PR no dice qué issue cierra. Añade «Closes #N» a su descripción.')
    return 1
  }
  const lista: string[] = []
  for (const n of numeros) {
    const issue = await api<{ body: string | null; pull_request?: unknown }>(`repos/${repo}/issues/${n}`)
    const rutas = issue.pull_request ? [] : archivosDelIssue(issue.body ?? '')
    if (!rutas.length) {
      console.log(`::error::La issue #${n} no tiene sección Files: lista ahí cada ruta que el trabajo toca.`)
      return 1
    }
    lista.push(...rutas)
  }
  const cambiadas: string[] = []
  for (let pagina = 1; ; pagina++) {
    const lote = await api<{ filename: string; previous_filename?: string }[]>(
      `repos/${repo}/pulls/${pr.number}/files?per_page=100&page=${pagina}`
    )
    for (const f of lote) cambiadas.push(f.filename, ...(f.previous_filename ? [f.previous_filename] : []))
    if (lote.length < 100) break
  }
  const fuera = fueraDeLista(cambiadas, lista)
  const issues = numeros.map((n) => `#${n}`).join(', ')
  if (fuera.length) {
    for (const r of fuera) console.log(`::error file=${r}::${r} no está en la sección Files de ${issues}.`)
    console.log('Quita esos cambios del PR o, si la issue de verdad los necesita, añádelos a su sección Files.')
    return 1
  }
  console.log(`Los ${new Set(cambiadas).size} archivos cambiados están en la sección Files de ${issues}.`)
  return 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal().then(
    (codigo) => process.exit(codigo),
    (e: unknown) => {
      console.log(`::error::${e instanceof Error ? e.message : String(e)}`)
      process.exit(1)
    }
  )
}
