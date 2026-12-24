import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs, {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

// Los JSON que escriben los scripts de Node de las skills: enteros o nada, con `guardar` de disco.mjs (video-base) o,
// donde video-base no está al lado, con sus mismas líneas. Los scripts que publican corren contra un servidor falso de
// esta misma computadora: nunca tocan la nube ni una cuenta.
const SKILLS = join(import.meta.dirname, '..', 'skills')
const DISCO = join(SKILLS, 'video-base', 'scripts', 'disco.mjs')

/** Los que ya escriben bien sin `guardar`, y por qué. */
const EXCEPCIONES: Record<string, string> = {
  'modelos-3d/scripts/visor.mjs': 'escribe en una carpeta aparte, que después reemplaza entera a la de antes',
  'video-base/scripts/equipo.cjs': 'temporal y reemplazo propios; es .cjs, y si no puede escribir lo deja pasar',
  'video-el-diff/scripts/leer.mjs': 'temporal y reemplazo propios',
  'video-stickman/ejemplo/tools/revisar.mjs': 'un ejemplo que se lee y no se copia a ningún proyecto'
}

/** Los argumentos de la llamada que abre su paréntesis en `desde`, separados por sus comas. */
function argumentos(codigo: string, desde: number): string[] {
  const partes = ['']
  const pila: string[] = []
  const cierre: Record<string, string> = { '(': ')', '[': ']', '{': '}' }
  for (let i = desde + 1; i < codigo.length; i++) {
    const c = codigo[i]
    const dentro = pila.at(-1)
    let trozo = c
    if (dentro === '"' || dentro === "'" || dentro === '`') {
      if (c === '\\') trozo += codigo[++i]
      else if (c === dentro) pila.pop()
      else if (dentro === '`' && c === '$' && codigo[i + 1] === '{') {
        trozo += codigo[++i]
        pila.push('}')
      }
    } else if (c === '"' || c === "'" || c === '`') pila.push(c)
    else if (cierre[c]) pila.push(cierre[c])
    else if (c === dentro) pila.pop()
    else if (c === ')' && !pila.length) return partes.map((p) => p.trim())
    else if (c === ',' && !pila.length) {
      partes.push('')
      continue
    }
    partes[partes.length - 1] += trozo
  }
  throw new Error(`No se pudo leer la llamada: ${codigo.slice(desde - 20, desde + 60)}`)
}

/** Las líneas de un script que escriben un JSON directo: por lo que escriben (`JSON.stringify`) o por su nombre. */
function directas(codigo: string): number[] {
  // Un nombre suelto vale por lo que se le dio al declararlo en este mismo archivo.
  const valor = (texto: string) =>
    [
      texto,
      ...[...texto.matchAll(/(?<![.\w$])[a-zA-Z_$][\w$]*/g)].flatMap(([nombre]) =>
        [...codigo.matchAll(new RegExp(`\\b(?:const|let|var) ${nombre.replaceAll('$', '\\$')} = (.+)`, 'g'))].map(
          (m) => m[1]
        )
      )
    ] as string[]
  return [...codigo.matchAll(/\b(?:writeFile|appendFile)(?:Sync)?\s*\(|\bcreateWriteStream\s*\(/g)]
    .filter((m) => {
      const [ruta, datos = ''] = argumentos(codigo, m.index + m[0].length - 1)
      return (
        valor(ruta).some((v) => /\.json(\.tmp)?['"`]/.test(v)) ||
        (/^[\w$]+$/.test(datos) ? valor(datos) : [datos]).some((v) => /^\(*JSON\.stringify\(/.test(v))
      )
    })
    .map((m) => codigo.slice(0, m.index).split('\n').length)
}

test('ningún script de Node de una skill escribe un JSON directo', () => {
  const scripts = globSync('**/*.{mjs,cjs}', { cwd: SKILLS, exclude: ['**/node_modules/**', '**/.cache/**'] })
  assert.ok(scripts.length > 40, `solo se vieron ${scripts.length} scripts`)
  const hallados = scripts
    .map((s) => ({ ruta: s.replaceAll('\\', '/'), lineas: directas(readFileSync(join(SKILLS, s), 'utf8')) }))
    .filter((s) => s.lineas.length)
  assert.deepEqual(
    hallados.filter((s) => !EXCEPCIONES[s.ruta]).map((s) => `${s.ruta}:${s.lineas}`),
    []
  )
  // Una excepción que ya no escribe directo sobra en la lista (o el lector dejó de verla).
  assert.deepEqual(hallados.map((s) => s.ruta).sort(), Object.keys(EXCEPCIONES).sort())
})

test('el lector ve un JSON por lo que se escribe o por su nombre, y no confunde lo demás', () => {
  const codigo = [
    "writeFileSync(join(en, 'a.json'), texto)",
    'fs.writeFileSync(salida, JSON.stringify(x, null, 1))',
    "const destino = join(en, 'b.json')",
    'await writeFile(destino, algo)',
    'const cuerpo = JSON.stringify(x)',
    'writeFileSync(salida, cuerpo)',
    `createWriteStream(\`\${uno(dos, "),")}.json\`)`,
    'writeFileSync(salida, conTexto(png, CLAVE, JSON.stringify(datos)))',
    "writeFileSync(join(en, 'nota.md'), texto)",
    "guardar(join(en, 'c.json'), JSON.stringify(x))"
  ].join('\n')
  assert.deepEqual(directas(codigo), [1, 2, 4, 6, 7])
})

type Guardar = { guardar: (archivo: string, texto: string | Uint8Array) => void }

/** Una carpeta con `datos.json` ya escrito, y `guardar` de disco.mjs. */
async function conDisco(prueba: (guardar: Guardar['guardar'], archivo: string, carpeta: string) => void) {
  const { guardar } = (await import(pathToFileURL(DISCO).href)) as Guardar
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-disco-'))
  const archivo = join(carpeta, 'datos.json')
  writeFileSync(archivo, '{"antes":true}')
  try {
    prueba(guardar, archivo, carpeta)
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
}

/** Corre `cuerpo` con otras funciones de `node:fs`, también para quien las importó por su nombre. */
function conFs(otras: Partial<typeof fs>, cuerpo: () => void) {
  const antes = Object.fromEntries(Object.keys(otras).map((k) => [k, fs[k as keyof typeof fs]]))
  Object.assign(fs, otras)
  syncBuiltinESMExports()
  try {
    cuerpo()
  } finally {
    Object.assign(fs, antes)
    syncBuiltinESMExports()
  }
}

const falla = (codigo: string) => Object.assign(new Error(codigo), { code: codigo })
const ocupado = () => {
  throw falla('EPERM')
}
const { writeFileSync: escribirDeVerdad } = fs
/** Un disco que se llena: deja la mitad de lo que se le pidió escribir y falla. */
const lleno = ((archivo: string, texto: string) => {
  escribirDeVerdad(archivo, texto.slice(0, texto.length / 2))
  throw falla('ENOSPC')
}) as typeof writeFileSync

test('disco.mjs escribe el texto tal cual y no deja el temporal', () =>
  conDisco((guardar, archivo, carpeta) => {
    guardar(archivo, '{"título":"ñ"}\n')
    guardar(join(carpeta, 'nuevo.json'), Buffer.from('[1]'))
    assert.equal(readFileSync(archivo, 'utf8'), '{"título":"ñ"}\n')
    assert.equal(readFileSync(join(carpeta, 'nuevo.json'), 'utf8'), '[1]')
    assert.deepEqual(readdirSync(carpeta).sort(), ['datos.json', 'nuevo.json'])
  }))

test('disco.mjs deja el archivo de antes si la escritura se corta', () =>
  conDisco((guardar, archivo, carpeta) => {
    conFs({ writeFileSync: lleno }, () => assert.throws(() => guardar(archivo, '{"b":2}'), { code: 'ENOSPC' }))
    assert.equal(readFileSync(archivo, 'utf8'), '{"antes":true}')
    assert.deepEqual(readdirSync(carpeta), ['datos.json'])
  }))

test('disco.mjs escribe directo si Windows no deja reemplazar el archivo, como guardar() del servidor', () =>
  conDisco((guardar, archivo, carpeta) => {
    conFs({ renameSync: ocupado }, () => guardar(archivo, '{"b":2}'))
    assert.equal(readFileSync(archivo, 'utf8'), '{"b":2}')
    assert.deepEqual(readdirSync(carpeta), ['datos.json'])
  }))

test('disco.mjs avisa y no deja el temporal si tampoco puede escribir directo', () =>
  conDisco((guardar, _archivo, carpeta) => {
    mkdirSync(join(carpeta, 'ocupada.json'))
    assert.throws(() => guardar(join(carpeta, 'ocupada.json'), '{}'))
    assert.deepEqual(readdirSync(carpeta).sort(), ['datos.json', 'ocupada.json'])
  }))

test('disco.mjs no crea la carpeta que falta', () =>
  conDisco((guardar, _archivo, carpeta) => {
    assert.throws(() => guardar(join(carpeta, 'borrada', 'a.json'), '{}'), { code: 'ENOENT' })
    assert.equal(existsSync(join(carpeta, 'borrada')), false)
  }))

/** Se carga antes del script: el disco se llena a mitad del primer JSON, también en su temporal. */
const CORTE = `
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const { writeFileSync } = fs
fs.writeFileSync = (archivo, texto, ...mas) => {
  if (!/\\.json(\\.tmp)?$/.test(String(archivo))) return writeFileSync(archivo, texto, ...mas)
  writeFileSync(archivo, String(texto).slice(0, String(texto).length / 2))
  throw new Error('disco lleno')
}
syncBuiltinESMExports()
`

/**
 * Las skills como quedan en la app instalada: cada una en `app/skills`, y enlazada una por una donde las busca el agente.
 * `correr` lanza un script por su enlace, con el disco lleno si `corte`, y devuelve su código de salida y lo que dijo.
 */
async function instalada(
  responder: Record<string, unknown>,
  prueba: (
    carpeta: string,
    correr: (script: string, args: string[], corte?: boolean) => Promise<{ codigo: number | null; dijo: string }>
  ) => Promise<void>
) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-instalada-'))
  const servidor = createServer((req, res) => {
    req.resume().on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(responder))
    })
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  try {
    const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
    const agente = join(raiz, 'agente', 'skills')
    const proyecto = join(raiz, 'proyecto')
    mkdirSync(agente, { recursive: true })
    mkdirSync(proyecto)
    for (const s of ['video-base', 'facebook-posts', 'articulo-blog']) {
      cpSync(join(SKILLS, s, 'scripts'), join(raiz, 'app', 'skills', s, 'scripts'), { recursive: true })
      symlinkSync(join(raiz, 'app', 'skills', s), join(agente, s), 'junction')
    }
    const corte = join(raiz, 'corte.mjs')
    writeFileSync(corte, CORTE)
    const config = join(raiz, 'articulos.json')
    writeFileSync(config, JSON.stringify({ apiUrl: url, apiKey: 'falsa' }))
    // Sin las variables de esta computadora que apuntarían a un blog o a una nube de verdad.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([k]) => !/^(ARTICULOS|CLOUDINARY|HERMIT)_/i.test(k))
    )
    await prueba(
      proyecto,
      (script, args, conCorte = false) =>
        new Promise((listo, mal) => {
          const p = spawn(
            process.execPath,
            [...(conCorte ? ['--import', pathToFileURL(corte).href] : []), join(agente, script), ...args],
            { cwd: proyecto, env: { ...env, HERMIT_URL: url, ARTICULOS_CONFIG: config } }
          )
          let dijo = ''
          p.stdout.on('data', (d) => (dijo += d))
          p.stderr.on('data', (d) => (dijo += d))
          p.on('error', mal).on('close', (codigo) => listo({ codigo, dijo }))
        })
    )
  } finally {
    servidor.close()
    rmSync(raiz, { recursive: true, force: true })
  }
}

// Cada script que publica: lo que lee, lo que le contesta el servidor falso y lo que escribe, byte por byte.
const PUBLICAN = [
  {
    script: 'facebook-posts/scripts/programar.mjs',
    args: (en: string) => ['--en', en],
    lee: ['publicacion.json', { texto: 'Hola', pagina: 'p1', cuando: '2030-01-01T10:00:00.000Z' }],
    responde: { ref: 'r1' },
    escribe: {
      'programada.json':
        '{\n  "ref": "r1",\n  "tipo": "texto",\n  "pagina": "p1",\n  "cuando": "2030-01-01T10:00:00.000Z"\n}',
      'publicacion.json':
        '{\n  "texto": "Hola",\n  "pagina": "p1",\n  "cuando": "2030-01-01T10:00:00.000Z",\n  "ref": "r1"\n}'
    }
  },
  {
    script: 'facebook-posts/scripts/lista.mjs',
    args: (en: string) => ['--en', en],
    lee: ['publicacion.json', { texto: 'Hola' }],
    responde: { borrador: { id: 'b1', titulo: 'Título' } },
    escribe: { 'lista.json': '{\n  "ok": true,\n  "id": "b1",\n  "borrador": "Título"\n}' }
  },
  {
    script: 'articulo-blog/scripts/publicar.mjs',
    args: (en: string) => [en],
    lee: ['articulo.json', { title: 'T', content: '<p>C</p>' }],
    responde: { success: true, id: 7, slug: 't' },
    // Lleva la hora y la dirección del servidor: se mira su forma.
    escribe: { 'publicado.json': /^\{\n {2}"id": 7,\n {2}"slug": "t",\n[\s\S]*\n {2}"fecha": "[^"]+"\n\}\n$/ }
  }
] as const

for (const { script, args, lee, responde, escribe } of PUBLICAN) {
  test(`${script} corre instalado, y un corte deja los JSON de antes`, () =>
    instalada(responde, async (carpeta, correr) => {
      const [entrada, datos] = lee
      writeFileSync(join(carpeta, entrada), JSON.stringify(datos))
      const antes: Record<string, string> = {}
      for (const nombre of Object.keys(escribe)) {
        if (nombre !== entrada) writeFileSync(join(carpeta, nombre), '{"antes":true}')
        antes[nombre] = readFileSync(join(carpeta, nombre), 'utf8')
      }
      const cortado = await correr(script, args(carpeta), true)
      assert.equal(cortado.codigo, 1, cortado.dijo)
      assert.match(cortado.dijo, /disco lleno/)
      for (const [nombre, texto] of Object.entries(antes))
        assert.equal(readFileSync(join(carpeta, nombre), 'utf8'), texto, nombre)

      const bien = await correr(script, args(carpeta))
      assert.equal(bien.codigo, 0, bien.dijo)
      for (const [nombre, esperado] of Object.entries(escribe)) {
        const texto = readFileSync(join(carpeta, nombre), 'utf8')
        if (typeof esperado === 'string') assert.equal(texto, esperado, nombre)
        else assert.match(texto, esperado, nombre)
      }
      assert.deepEqual(
        readdirSync(carpeta).filter((f) => f.endsWith('.tmp')),
        []
      )
    }))
}

test('revisar.mjs de Stickman corre solo en un proyecto, y un corte no deja fotogramas.json a medias', async () => {
  const proyecto = mkdtempSync(join(tmpdir(), 'hermit-revisar-'))
  try {
    mkdirSync(join(proyecto, 'tools'))
    cpSync(join(SKILLS, 'video-stickman', 'plantilla', 'tools', 'revisar.mjs'), join(proyecto, 'tools', 'revisar.mjs'))
    // Remotion, de mentira: un cuadro y una fila del revisor, sin navegador ni nada que instalar.
    for (const [paquete, codigo] of [
      ['bundler', "export const bundle = async () => 'paquete-falso'"],
      [
        'renderer',
        `export const selectComposition = async () => ({ fps: 30, durationInFrames: 3 })
export const renderFrames = async ({ onBrowserLog }) => onBrowserLog({ text: 'REVISION {"t":0,"avisos":[]}' })`
      ]
    ]) {
      const carpeta = join(proyecto, 'node_modules', '@remotion', paquete)
      mkdirSync(carpeta, { recursive: true })
      writeFileSync(join(carpeta, 'package.json'), '{"type":"module","exports":"./index.js"}')
      writeFileSync(join(carpeta, 'index.js'), codigo)
    }
    writeFileSync(join(proyecto, 'corte.mjs'), CORTE)
    const correr = (...antes: string[]) =>
      new Promise<number | null>((listo, mal) => {
        spawn(process.execPath, [...antes, join('tools', 'revisar.mjs')], { cwd: proyecto, stdio: 'ignore' })
          .on('error', mal)
          .on('close', listo)
      })
    const revision = join(proyecto, 'revision')
    assert.equal(await correr('--import', './corte.mjs'), 1)
    assert.deepEqual(readdirSync(revision).sort(), ['fotos', 'informe.txt'])
    assert.equal(await correr(), 0)
    assert.equal(readFileSync(join(revision, 'fotogramas.json'), 'utf8'), '[{"t":0,"avisos":[]}]')
    assert.deepEqual(readdirSync(revision).sort(), ['fotogramas.json', 'fotos', 'hoja.html', 'informe.txt'])
  } finally {
    rmSync(proyecto, { recursive: true, force: true })
  }
})
