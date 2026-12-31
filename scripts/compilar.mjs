// Compila Hermit para venderla. `npm run compilar` arma en dist/Hermit la app que se instala en otra computadora y la
// mete en su instalador, en dist/instalador: Hermit-Setup-<versión>.exe en Windows, Hermit-<versión>-mac-x64.dmg (y su
// .zip, con el que se actualiza) en Mac y Hermit-<versión>-linux-x86_64.AppImage en Linux. Cada sistema se compila en el
// suyo: lleva su Node y los paquetes de ese sistema (en GitHub, .github/workflows/venta.yml). Es una app de Electron
// (electron/main.ts) y la empaqueta electron-builder; junto al instalador deja lo que usan las actualizaciones, sus mapas
// de bloques (.blockmap) y latest.yml (latest-mac.yml, latest-linux.yml), y `npm run publicar` lo sube. Con
// `--sin-instalador` la deja lista para abrir, sin instalar, en dist/instalador. Lleva su propio Node, la interfaz y el
// servidor ya armados, y solo las skills de sus
// cards. No lleva lo que solo sirve aquí: tus datos (`data/`, `trabajo/`, y tus huellas, tus poses y tus modelos 3D en
// las skills). Lo que se esconde en el código depende de `VENTA` (`shared/venta.ts`); Ideas viaja pero solo la abre
// la copia del creador (`server/permisos.ts`).
import { execFileSync, execSync } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build as esbuild } from 'esbuild'
import { build as vite } from 'vite'
import { Arch, build as empaquetar, Platform } from 'electron-builder'
import { armarVentana } from './electron.mjs'
import { distintosDelLock, lockDeLaApp } from './lock-de-la-app.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(REPO, 'dist')
const SALIDA = join(DIST, 'Hermit')
const APP = join(SALIDA, 'app')
/** La ventana (main.cjs y preload.cjs), que electron-builder empaqueta como la app de Electron, y ayudante.exe. */
const VENTANA = join(DIST, 'ventana')
const ICONO = join(REPO, 'assets', 'icon.ico')
/** El de Mac y Linux, de web/public/icon.svg a 1024 px. */
const ICONO_PNG = join(REPO, 'assets', 'icon.png')
/** La franja del asistente de Windows (164×314, BMP): el cangrejo sobre el fondo de la app. */
const FRANJA = join(REPO, 'assets', 'instalador.bmp')
const WINDOWS = process.platform === 'win32'
const MAC = process.platform === 'darwin'
// GitHub pasa vacío un secreto que no existe, y electron-builder tomaría ese vacío por un certificado.
for (const v of [
  'CSC_LINK',
  'CSC_KEY_PASSWORD',
  'WIN_CSC_LINK',
  'WIN_CSC_KEY_PASSWORD',
  'APPLE_ID',
  'APPLE_APP_SPECIFIC_PASSWORD',
  'APPLE_TEAM_ID'
])
  if (!process.env[v]) delete process.env[v]
/** El de Windows (WIN_CSC_LINK) y el de Apple (CSC_LINK) son distintos, y electron-builder usaría cualquiera de los dos en
 * cualquier sistema: aquí queda solo el de este (docs/adr/0017). */
const FIRMA = MAC ? ['CSC_LINK', 'CSC_KEY_PASSWORD'] : WINDOWS ? ['WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD'] : []
for (const v of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD'])
  if (!FIRMA.includes(v)) delete process.env[v]
/** Con el certificado de Apple (CSC_LINK, ver docs/adr/0006), la de Mac va firmada y notarizada, y se actualiza sola. */
const MAC_FIRMADA = MAC && !!process.env.CSC_LINK
/** El cobro de Hermit (`licencias/`): de ahí bajan el instalador y las actualizaciones. */
const COBRO = 'https://hermit-licencias.myhermit.workers.dev'
const VERSION = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).version
const SIN_INSTALADOR = process.argv.includes('--sin-instalador')
/** Lo que trae esta versión, en un renglón (`novedad.txt`): va en latest.yml y la app lo enseña sobre «Actualizar». */
const NOVEDAD = readFileSync(join(REPO, 'novedad.txt'), 'utf8').split(/\r?\n/)[0].trim()

/** Además de las de cada card: la base de los videos, las guías de lo que no es video y la biblioteca de modelos 3D. */
const SKILLS_BASE = ['video-base', 'guias', 'modelos-3d']
/** Las de Ideas: viajan para que la copia del creador las use (`server/permisos.ts`); a los demás no les sirven de nada. */
const SKILLS_CREADOR = ['ideas-youtube', 'ideas-vertical']
/**
 * Los paquetes que el servidor carga o lanza. Lo demás ya va dentro de server/index.mjs o de la interfaz. De los agentes
 * van solo su SDK y su lanzador: su programa (cientos de MB cada uno) se baja al elegirlo (`server/agentes.ts`).
 */
const PAQUETES = [
  '@anthropic-ai/claude-agent-sdk',
  '@openai/codex',
  '@opencode/client',
  '@playwright/mcp',
  'playwright-core',
  'ws',
  'zod'
]
/** Lo que no se copia de las skills ni de los procesos de Python. */
const BASURA = new Set(['__pycache__', 'node_modules', '.git', '.cache'])
/**
 * Lo tuyo dentro de las skills, que se llena solo con los videos de cada cliente: tus huellas, tus poses y el banco de
 * temas de las series, que cada estilo guarda en su `series/banco`.
 */
const TUYO = [
  'video-explicativo/huellas/registro.jsonl',
  'video-explicativo/huellas/hojas',
  'reel-collage/personaje'
].map((r) => join(REPO, 'skills', r))
const esBanco = (ruta) => basename(ruta) === 'banco' && basename(dirname(ruta)) === 'series'
/**
 * Tus modelos 3D también son tuyos: cada cliente empieza con la biblioteca vacía y hace los suyos. La moneda que trae de
 * protagonista la plantilla del explicativo va aparte (`modelos-3d/plantilla`), sin enseñarse. Los que llevaban las
 * versiones de antes los quita la app al actualizarse (electron/modelos-viejos.ts).
 */
const MODELOS = join(REPO, 'skills', 'modelos-3d', 'modelos')
const limpio = (ruta) =>
  !BASURA.has(basename(ruta)) && !TUYO.includes(ruta) && !esBanco(ruta) && dirname(ruta) !== MODELOS

// Ideas sí viaja en la app: solo la abre la copia del creador, por su llave de publicar (`server/permisos.ts`).

const paso = (texto) => console.log(`\n· ${texto}`)
// Compilada desde un hilo de Hermit, heredaría el `development` de su Vite, y React saldría en modo desarrollo.
process.env.NODE_ENV = 'production'

paso('Comprobando los tipos')
execSync('npm run typecheck', { cwd: REPO, stdio: 'inherit' })

paso('Compilando el módulo nativo')
execFileSync(process.execPath, [join(REPO, 'scripts', 'build-native.mjs')], { cwd: REPO, stdio: 'inherit' })

try {
  rmSync(SALIDA, { recursive: true, force: true })
} catch (error) {
  throw new Error(`No se pudo borrar ${SALIDA}: cierra la Hermit compilada si está abierta. (${error.message})`)
}
mkdirSync(APP, { recursive: true })

paso('Armando la interfaz')
await vite({
  root: join(REPO, 'web'),
  configFile: false,
  mode: 'production',
  logLevel: 'warn',
  plugins: [react()],
  define: { __VENTA__: 'true' },
  build: { outDir: join(APP, 'web'), emptyOutDir: true, chunkSizeWarningLimit: 4000 }
})

paso('Armando el servidor')
// El Worker de `nube/`, que la app monta en la cuenta de Cloudflare de cada quien (`server/redes/cloudflare.ts`).
const nube = await esbuild({
  entryPoints: [join(REPO, 'nube', 'src', 'index.ts')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  write: false,
  logLevel: 'warning'
})
const { metafile } = await esbuild({
  entryPoints: {
    'server/index': join(REPO, 'server', 'index.ts'),
    'server/radar/rastrear': join(REPO, 'server', 'radar', 'rastrear.ts')
  },
  outdir: APP,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  define: { __VENTA__: 'true', __NUBE__: JSON.stringify(nube.outputFiles[0].text) },
  minifySyntax: true,
  metafile: true,
  logLevel: 'warning'
})
// Un paquete que el servidor importa y no va en `PAQUETES` faltaría en la otra computadora.
const paquete = (ruta) =>
  ruta
    .split('/')
    .slice(0, ruta.startsWith('@') ? 2 : 1)
    .join('/')
const faltan = new Set(
  Object.values(metafile.outputs)
    .flatMap((o) => o.imports)
    .filter((i) => i.external && !i.path.startsWith('node:') && !PAQUETES.includes(paquete(i.path)))
    .map((i) => i.path)
)
if (faltan.size)
  throw new Error(`El servidor importa paquetes que no van en la app: ${[...faltan].join(', ')}. Añádelos a PAQUETES.`)
// La página del motor en vivo no va dentro del servidor: la arma cada proyecto de video con sus propios paquetes.
cpSync(join(REPO, 'server', 'motor-pagina.jsx'), join(APP, 'server', 'motor-pagina.jsx'))
// Los MCP de la voz y de Flow los lanza cada agente con el Node de Hermit: van tal cual, sin paquetes. El bucle que
// comparten (`server/mcp.mjs`) va con ellos: sin él, los dos MCP no arrancarían en la app compilada.
cpSync(join(REPO, 'server', 'mcp.mjs'), join(APP, 'server', 'mcp.mjs'))
cpSync(join(REPO, 'server', 'voz', 'mcp.mjs'), join(APP, 'server', 'voz', 'mcp.mjs'))
cpSync(join(REPO, 'server', 'flow', 'mcp.mjs'), join(APP, 'server', 'flow', 'mcp.mjs'))
cpSync(join(REPO, 'server', 'editor', 'mcp.mjs'), join(APP, 'server', 'editor', 'mcp.mjs'))
// El que lanza Playwright MCP a demanda, igual.
cpSync(join(REPO, 'server', 'navegador-mcp.mjs'), join(APP, 'server', 'navegador-mcp.mjs'))
// El puente con el SDK de Cursor: server/cursor.ts lo copia junto al SDK que se baja y lo corre con el Node de Hermit.
cpSync(join(REPO, 'server', 'cursor-puente.mjs'), join(APP, 'server', 'cursor-puente.mjs'))
// El módulo nativo no se puede meter en el bundle: va como archivo, junto al servidor.
mkdirSync(join(APP, 'server', 'native'), { recursive: true })
cpSync(join(REPO, 'server', 'native', 'hermit_native.node'), join(APP, 'server', 'native', 'hermit_native.node'))

paso('Instalando los paquetes')
const LOCK = JSON.parse(readFileSync(join(REPO, 'package-lock.json'), 'utf8'))
/** Instala en `carpeta` esos paquetes, y los que ellos piden, en las versiones del package-lock.json del repo. */
function instalar(carpeta, paquetes, datos, opciones = '') {
  const { paquete, lock } = lockDeLaApp(LOCK, paquetes, datos)
  writeFileSync(join(carpeta, 'package.json'), `${JSON.stringify(paquete, null, 2)}\n`)
  writeFileSync(join(carpeta, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`)
  execSync(`npm ci --omit=dev ${opciones} --no-audit --no-fund --prefer-offline`, { cwd: carpeta, stdio: 'inherit' })
  const distintos = distintosDelLock(carpeta, LOCK)
  if (distintos.length) throw new Error(`La app no lleva las versiones de package-lock.json:\n${distintos.join('\n')}`)
}
// Sin los opcionales: son los programas de Claude y Codex para cada sistema, que se bajan al elegirlos.
instalar(APP, PAQUETES, { name: 'hermit', version: VERSION, private: true, type: 'module' }, '--omit=optional')
// Lo que corre es el .js: los tipos, las fuentes y sus mapas son la mitad de node_modules.
for (const f of readdirSync(join(APP, 'node_modules'), { recursive: true, withFileTypes: true }))
  if (f.isFile() && /\.([cm]?ts|map)$/.test(f.name)) rmSync(join(f.parentPath, f.name))

// Las skills van aparte, en resources: la app las pone en app\skills al estrenar cada versión sin pisar lo que llevan de
// tus videos (`prepararSkills` en electron/main.ts).
paso('Copiando las cards, sus skills y los procesos de Python')
const cards = JSON.parse(readFileSync(join(REPO, 'cards.json'), 'utf8'))
cpSync(join(REPO, 'cards.json'), join(APP, 'cards.json'))
const skills = [...new Set([...SKILLS_BASE, ...SKILLS_CREADOR, ...cards.flatMap((c) => (c.skill ? [c.skill] : []))])]
for (const s of skills) cpSync(join(REPO, 'skills', s), join(SALIDA, 'skills', s), { recursive: true, filter: limpio })
cpSync(join(REPO, 'python', 'procesos'), join(APP, 'python', 'procesos'), { recursive: true, filter: limpio })
cpSync(join(REPO, 'scripts', 'start.mjs'), join(APP, 'scripts', 'start.mjs'))

// Lo que se vende no lleva nada tuyo ni React en modo desarrollo: antes se buscaba a mano y siempre quedaba algo.
paso('Revisando lo que se vende')
// Las palabras que delatan al dueño (su usuario, sus cuentas) no van en el código: son HERMIT_TUYO, una expresión
// regular en sus variables y en los secretos del repo. Sin ella, esta parte no se revisa.
const TUYO_EN_TEXTO = process.env.HERMIT_TUYO ? new RegExp(process.env.HERMIT_TUYO, 'i') : null
if (!TUYO_EN_TEXTO) console.warn('Sin HERMIT_TUYO: no reviso si lo que se vende lleva algo tuyo.')
const REACT_DEV = /react-dom-client\.development|react\.development/
const hallazgos = [APP, join(SALIDA, 'skills')].flatMap((raiz) =>
  readdirSync(raiz, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !join(f.parentPath, f.name).slice(raiz.length).split(/[\\/]/).includes('node_modules'))
    .flatMap((f) => {
      const ruta = join(f.parentPath, f.name)
      const texto = readFileSync(ruta, 'latin1')
      const tuyo = TUYO_EN_TEXTO?.exec(texto)
      return [
        ...(tuyo ? [`${ruta.slice(DIST.length + 1)}: «${tuyo[0]}»`] : []),
        ...(REACT_DEV.test(texto) ? [`${ruta.slice(DIST.length + 1)}: React en modo desarrollo`] : [])
      ]
    })
)
if (hallazgos.length) throw new Error(`Lo que se vende lleva algo que no debe:\n${hallazgos.join('\n')}`)

paso('Copiando Node')
if (WINDOWS) {
  const NODE = dirname(process.execPath)
  for (const f of ['node.exe', 'npm', 'npm.cmd', 'npm.ps1', 'npx', 'npx.cmd', 'npx.ps1'])
    cpSync(join(NODE, f), join(SALIDA, 'node', f))
  cpSync(join(NODE, 'node_modules', 'npm'), join(SALIDA, 'node', 'node_modules', 'npm'), { recursive: true })
} else {
  // Como lo instala nodejs.org: bin/node y lib/node_modules/npm. Allí npm y npx son enlaces; aquí, dos guiones, que un
  // enlace no llega igual al empaquetado.
  const NODE = dirname(dirname(process.execPath))
  cpSync(process.execPath, join(SALIDA, 'node', 'bin', 'node'))
  cpSync(join(NODE, 'lib', 'node_modules', 'npm'), join(SALIDA, 'node', 'lib', 'node_modules', 'npm'), {
    recursive: true
  })
  for (const [f, cli] of [
    ['npm', 'npm-cli.js'],
    ['npx', 'npx-cli.js']
  ])
    writeFileSync(
      join(SALIDA, 'node', 'bin', f),
      `#!/bin/sh\nd="$(dirname "$0")"\nexec "$d/node" "$d/../lib/node_modules/npm/bin/${cli}" "$@"\n`,
      { mode: 0o755 }
    )
}

paso('Armando la ventana')
rmSync(VENTANA, { recursive: true, force: true })
await armarVentana(VENTANA, { macFirmada: MAC_FIRMADA, venta: true, compilacion: new Date().toISOString() })
if (WINDOWS) {
  // ayudante.exe, que ancla Hermit a la barra de tareas en los Windows de antes y la desancla al desinstalarla
  // (electron/barra.ts): C# con el csc de .NET Framework 4, que trae Windows.
  const AYUDANTE = join(REPO, 'scripts', 'ayudante')
  execFileSync(
    join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    [
      '-nologo',
      '-target:winexe',
      '-platform:x64',
      `-win32icon:${ICONO}`,
      `-out:${join(VENTANA, 'ayudante.exe')}`,
      ...readdirSync(AYUDANTE).map((f) => join(AYUDANTE, f))
    ],
    { stdio: 'inherit' }
  )
}
// Su nombre (`hermit`) es la carpeta donde se instala: %LOCALAPPDATA%\Programs\Hermit. La descripción es el
// nombre que enseña Windows (el Administrador de tareas). En Windows lleva koffi, con el que Hermit.exe le pide anclarla.
// Linux pide además una página de la app.
const ventana = {
  name: 'hermit',
  productName: 'Hermit',
  version: VERSION,
  description: 'Hermit',
  author: 'luchodev',
  homepage: 'https://github.com/condoriluis/Hermit-app',
  // En Linux, el nombre con que el escritorio junta la ventana con su icono.
  desktopName: 'hermit.desktop',
  main: 'main.cjs'
}
instalar(VENTANA, WINDOWS ? ['koffi'] : [], ventana)

/**
 * Lo que va fuera de app.asar. En Windows, junto a Hermit.exe, como hasta la 0.2: tus videos y tus hilos se quedan en app
 * (scripts/instalador.nsh). En Mac y Linux, en resources: la app lo copia a tu carpeta al estrenar cada versión
 * (`prepararApp` en electron/main.ts). electron-builder nunca copia la carpeta node_modules de lo que copia: va aparte.
 */
const fuera = WINDOWS
  ? [
      { from: APP, to: 'app' },
      { from: join(APP, 'node_modules'), to: 'app/node_modules' },
      { from: join(SALIDA, 'node'), to: 'node' },
      { from: join(SALIDA, 'node', 'node_modules'), to: 'node/node_modules' }
    ]
  : [
      { from: APP, to: 'hermit' },
      { from: join(APP, 'node_modules'), to: 'hermit/node_modules' },
      { from: join(SALIDA, 'node'), to: 'node' },
      { from: join(SALIDA, 'node', 'lib', 'node_modules'), to: 'node/lib/node_modules' }
    ]
/** La licencia y los avisos, que van con cada copia de Hermit (docs/adr/0019). */
const LICENCIAS = [
  { from: join(REPO, 'LICENSE'), to: 'LICENSE' },
  { from: join(REPO, 'NOTICE'), to: 'NOTICE' }
]
/** Hermit.exe es siempre la app: ni un Node (ELECTRON_RUN_AS_NODE) ni otro código fuera de su app.asar. */
const FUSIBLES = {
  runAsNode: false,
  enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false,
  onlyLoadAppFromAsar: true
}

/**
 * Ubuntu 24.04 (y los que le siguen) no deja a un programa cualquiera crear el espacio aislado de Chromium, y un AppImage
 * no puede traer el otro (chrome-sandbox con setuid): Hermit no abriría. Ahí, y solo ahí, sale sin él: el ejecutable pasa a
 * hermit.bin y en su lugar queda un guion que lo mira antes de abrirlo. Los fusibles se ponen aquí, antes de cambiarle el
 * nombre: electron-builder los pondría después, en el guion.
 */
async function linuxSinAislamiento(ctx) {
  if (ctx.electronPlatformName !== 'linux') return
  await ctx.packager.addElectronFuses(ctx, await ctx.packager.generateFuseConfig(FUSIBLES))
  const exe = join(ctx.appOutDir, ctx.packager.executableName)
  renameSync(exe, `${exe}.bin`)
  const guion = [
    '#!/bin/sh',
    'd="$(dirname "$(readlink -f "$0")")"',
    'if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = "1" ]; then',
    `  exec "$d/${basename(exe)}.bin" --no-sandbox "$@"`,
    'fi',
    `exec "$d/${basename(exe)}.bin" "$@"`
  ]
  writeFileSync(exe, `${guion.join('\n')}\n`, { mode: 0o755 })
}

/**
 * Por qué Hermit pide el micrófono en Mac, en el idioma de la computadora: macOS lo lee de `InfoPlist.strings` en la
 * carpeta de cada idioma (`es.lproj`) y, si no lo encuentra, del Info.plist (`extendInfo`).
 */
const MICROFONO = { es: 'Hermit graba tu voz para los videos.', en: 'Hermit records your voice for your videos.' }
const idiomasMac = Object.entries({ es: MICROFONO.es, es_419: MICROFONO.es, en: MICROFONO.en }).map(
  ([idioma, texto]) => {
    const carpeta = join(SALIDA, 'idiomas-mac', `${idioma}.lproj`)
    if (MAC) {
      mkdirSync(carpeta, { recursive: true })
      writeFileSync(join(carpeta, 'InfoPlist.strings'), `NSMicrophoneUsageDescription = ${JSON.stringify(texto)};\n`)
    }
    return { from: carpeta, to: `${idioma}.lproj` }
  }
)

const ARCH = process.arch === 'arm64' ? Arch.arm64 : Arch.x64
const objetivo = WINDOWS
  ? Platform.WINDOWS.createTarget(SIN_INSTALADOR ? 'dir' : 'nsis', Arch.x64)
  : MAC
    ? Platform.MAC.createTarget(SIN_INSTALADOR ? 'dir' : ['dmg', 'zip'], ARCH)
    : Platform.LINUX.createTarget(SIN_INSTALADOR ? 'dir' : 'AppImage', ARCH)

paso(SIN_INSTALADOR ? 'Empaquetando' : 'Armando el instalador')
const hechos = await empaquetar({
  // Desde la ventana y no desde el repo: si no, electron-builder metería en app.asar los paquetes del repo.
  projectDir: VENTANA,
  targets: objetivo,
  publish: 'never',
  config: {
    // El id ante el sistema operativo
    appId: 'Hermit.App',
    electronVersion: JSON.parse(readFileSync(join(REPO, 'node_modules', 'electron', 'package.json'), 'utf8')).version,
    productName: 'Hermit',
    copyright: 'luchodev',
    directories: { app: VENTANA, output: join(DIST, 'instalador') },
    files: ['**/*', '!ayudante.exe'],
    extraFiles: WINDOWS ? fuera : [],
    extraResources: [
      ...(WINDOWS ? [] : fuera),
      ...(MAC ? idiomasMac : []),
      ...LICENCIAS,
      { from: join(SALIDA, 'skills'), to: 'skills' },
      ...(WINDOWS
        ? [{ from: join(VENTANA, 'ayudante.exe'), to: 'ayudante.exe' }]
        : [{ from: ICONO_PNG, to: 'icon.png' }])
    ],
    // Con el certificado de Windows en WIN_CSC_LINK (docs/adr/0017), electron-builder firma el .exe y el instalador sin
    // más config: deja de salir «editor desconocido» y Windows Defender no lo señala como un troyano. Sin certificado,
    // sale sin firma, como siempre.
    win: { icon: ICONO },
    nsis: {
      // Asistente, como el de VS Code: bienvenida, dónde se instala, accesos y «Ejecutar Hermit». Antes instalaba de un
      // tirón, sin mostrar nada. Las actualizaciones siguen en silencio (electron/main.ts, quitAndInstall).
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      perMachine: false,
      runAfterFinish: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: 'Hermit',
      uninstallDisplayName: 'Hermit',
      artifactName: 'Hermit-Setup-${version}.${ext}',
      installerIcon: ICONO,
      uninstallerIcon: ICONO,
      installerSidebar: FRANJA,
      include: join(REPO, 'scripts', 'instalador.nsh'),
      // En el idioma de Windows: español para cualquier español, e inglés, que va primero, para los demás. Lo que
      // pregunta al desinstalar, en los dos, en instalador.nsh.
      installerLanguages: ['en_US', 'es_ES'],
      language: '3082'
    },
    mac: {
      icon: ICONO_PNG,
      category: 'public.app-category.video',
      artifactName: 'Hermit-${version}-mac-${arch}.${ext}',
      // Sin certificado, firma ad hoc: sin ninguna, macOS dice que Hermit «está dañada». Con ella, se
      // abre una vez desde Configuración → Privacidad y seguridad → «Abrir de todos modos».
      identity: MAC_FIRMADA ? undefined : '-',
      hardenedRuntime: MAC_FIRMADA,
      notarize: MAC_FIRMADA,
      entitlements: join(REPO, 'scripts', 'mac.entitlements'),
      entitlementsInherit: join(REPO, 'scripts', 'mac.entitlements'),
      // La voz se graba en la interfaz: sin esto, macOS ni siquiera pregunta por el micrófono.
      extendInfo: { NSMicrophoneUsageDescription: MICROFONO.es }
    },
    dmg: { artifactName: 'Hermit-${version}-mac-${arch}.${ext}' },
    linux: {
      icon: ICONO_PNG,
      category: 'AudioVideo',
      synopsis: 'Hermit: tu estudio local de inteligencia artificial.',
      artifactName: 'Hermit-${version}-linux-${arch}.${ext}',
      syncDesktopName: true
    },
    // La app va en español y en inglés: de los 55 idiomas de Chromium no hace falta ninguno más.
    electronLanguages: ['es', 'es-419', 'en-US'],
    afterPack: linuxSinAislamiento,
    // Las actualizaciones (electron-updater): el cobro sirve un pedazo por petición, no varios. La de Mac con Apple
    // Silicon sale en otra máquina y lee su propio latest-arm64-mac.yml; el canal va aquí y no en electron/main.ts, que
    // le dejaría instalar una versión más vieja.
    publish: [
      {
        provider: 'generic',
        url: `${COBRO}/actualizaciones`,
        useMultipleRangeRequest: false,
        ...(MAC && ARCH === Arch.arm64 ? { channel: 'latest-arm64' } : {})
      }
    ],
    releaseInfo: { releaseNotes: NOVEDAD },
    // Los de Linux, en linuxSinAislamiento.
    electronFuses: WINDOWS || MAC ? FUSIBLES : undefined,
    npmRebuild: false
  }
})
console.log(`\nListo:\n${hechos.filter((f) => !/\.(blockmap|yml)$/.test(f)).join('\n') || join(DIST, 'instalador')}`)
