import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, win32 } from 'node:path'
import type { Browser, Page } from 'playwright-core'
import { rutas } from './almacenamiento.ts'

/**
 * Chrome, Edge u otro Chromium del sistema, con un perfil de Hermit y CDP, donde se entra con Google (la voz y Flow,
 * `server/voz/`; las redes, `server/redes/navegador.ts`): Google no deja entrar dentro de una app, y Safari no se deja
 * manejar por CDP, así que sin uno de los dos la sesión no tiene cómo pasar a Hermit. Sin ventana, se abre con
 * `SIN_VENTANA` y sus páginas con `paginaNueva`, para que Google no lo vea como un robot.
 */

/** En Mac, Chrome y Edge también se instalan solo para tu usuario, en `~/Applications`. */
const enMac = (app: string, exe: string) =>
  ['/Applications', join(homedir(), 'Applications')].map((d) => join(d, `${app}.app`, 'Contents', 'MacOS', exe))
/** En Windows, en Archivos de programa o, instalado solo para tu usuario, en `%LOCALAPPDATA%`. */
const programas = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(
  (p): p is string => !!p
)
const enWindows = (...ruta: string[]) => programas.map((p) => join(p, ...ruta, 'Application'))
/** Los demás Chromium donde también se entra con Google: Chrome antes que Brave y Vivaldi. */
const CHROME =
  process.platform === 'win32'
    ? [
        ...enWindows('Google', 'Chrome').map((d) => join(d, 'chrome.exe')),
        ...enWindows('BraveSoftware', 'Brave-Browser').map((d) => join(d, 'brave.exe')),
        ...enWindows('Vivaldi').map((d) => join(d, 'vivaldi.exe'))
      ]
    : process.platform === 'darwin'
      ? enMac('Google Chrome', 'Google Chrome')
      : [
          '/opt/google/chrome/chrome',
          '/usr/bin/google-chrome',
          '/usr/bin/google-chrome-stable',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/snap/bin/chromium'
        ]
const EDGE =
  process.platform === 'win32'
    ? [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        ...enWindows('Microsoft', 'Edge').map((d) => join(d, 'msedge.exe'))
      ]
    : process.platform === 'darwin'
      ? enMac('Microsoft Edge', 'Microsoft Edge')
      : [
          '/opt/microsoft/msedge/msedge',
          '/usr/bin/microsoft-edge',
          '/usr/bin/microsoft-edge-stable',
          '/snap/bin/microsoft-edge'
        ]

/**
 * El primero que haya, Chrome antes que Edge si `chromePrimero`. En Windows, Edge sigue primero (ahí está la sesión de
 * quien ya entró) y, sin él, tu navegador predeterminado si es un Chromium: hay quien quitó Edge. Firefox no sirve: ya no
 * habla CDP, y sin eso la sesión no pasa a Hermit.
 */
export function chromiumDelSistema(chromePrimero: boolean): string | undefined {
  const otros = [...(process.platform === 'win32' ? [predeterminado()].filter((e): e is string => !!e) : []), ...CHROME]
  return (chromePrimero ? [...otros, ...EDGE] : [...EDGE, ...otros]).find((e) => existsSync(e))
}

/**
 * El Chrome for Testing que baja la pieza `navegador` de Herramientas, en `piezas/navegador`: el Chrome de Google para
 * automatización, sin admin, para el equipo sin Chrome ni Edge (un Linux pelado, una Mac nueva). La versión es la que
 * espera Playwright (`browserVersion` de su browsers.json), para que las herramientas `browser_*` lo manejen sin avisos.
 * Google no publica paquete para Linux ARM: ahí `cft` da `null` y la pieza se consigue a mano.
 */
export const CFT_VERSION = '156.0.8078.4'
const CFT_PLATAFORMA =
  process.platform === 'win32'
    ? 'win64'
    : process.platform === 'darwin'
      ? process.arch === 'arm64'
        ? 'mac-arm64'
        : 'mac-x64'
      : process.platform === 'linux' && process.arch === 'x64'
        ? 'linux64'
        : null
/** El ejecutable dentro del zip, relativo a `chrome-<plataforma>/`. */
const CFT_EXE =
  process.platform === 'darwin'
    ? join('Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing')
    : process.platform === 'win32'
      ? join('chrome-win64', 'chrome.exe')
      : join('chrome-linux64', 'chrome')

/** Lo que hace falta para bajar el Chrome for Testing; `null` si el sistema no tiene paquete (Linux ARM). */
export function cft(): { url: string; destino: string; exe: string } | null {
  if (!CFT_PLATAFORMA) return null
  const destino = join(rutas().piezas, 'navegador', CFT_VERSION)
  return {
    url: `https://storage.googleapis.com/chrome-for-testing-public/${CFT_VERSION}/${CFT_PLATAFORMA}/chrome-${CFT_PLATAFORMA}.zip`,
    destino,
    exe: join(destino, `chrome-${CFT_PLATAFORMA}`, CFT_EXE)
  }
}

/** El Chrome for Testing ya bajado por Herramientas, si está entero. */
export function navegadorBajado(): string | undefined {
  const exe = cft()?.exe
  return exe && existsSync(exe) ? exe : undefined
}

/** El mejor Chromium para entrar con Google: el del sistema y, si no hay, el que bajó la pieza `navegador`. */
export function chromiumParaGoogle(chromePrimero: boolean): string | undefined {
  return chromiumDelSistema(chromePrimero) ?? navegadorBajado()
}

/** El navegador predeterminado de Windows si es un Chromium, leído una vez del registro. */
let leido: string | null | undefined
function predeterminado(): string | null {
  if (leido !== undefined) return leido
  const reg = (...args: string[]) => {
    try {
      return execFileSync('reg', ['query', ...args], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 3000,
        stdio: ['ignore', 'pipe', 'ignore']
      })
    } catch {
      return ''
    }
  }
  // Windows 11 lo guarda en `UserChoiceLatest`; antes, y aún en muchos equipos, en `UserChoice`.
  const clave = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\'
  const progId = ['UserChoiceLatest', 'UserChoice']
    .map((k) => /ProgId\s+REG_SZ\s+(\S+)/.exec(reg(clave + k, '/v', 'ProgId'))?.[1])
    .find(Boolean)
  const comando = progId
    ? /REG_(?:EXPAND_)?SZ\s+(.+)/.exec(reg(`HKCR\\${progId}\\shell\\open\\command`, '/ve'))?.[1]
    : undefined
  return (leido = comando ? chromiumDeComando(comando) : null)
}

/** El programa de un comando del registro (`"C:\…\chrome.exe" --single-argument %1`), si es un Chromium que sirve. */
export function chromiumDeComando(comando: string): string | null {
  const m = /^\s*(?:"([^"]+)"|(\S+))/.exec(comando)
  const exe = m?.[1] ?? m?.[2]
  return exe && /^(chrome|msedge|brave|vivaldi|chromium)\.exe$/i.test(win32.basename(exe)) ? exe : null
}

/** Su nombre, para decirte dónde entrar. */
export function nombreDe(exe: string | undefined) {
  const n = win32.basename(exe ?? '').toLowerCase()
  return n.includes('edge') ? 'Edge' : n.includes('brave') ? 'Brave' : n.includes('vivaldi') ? 'Vivaldi' : 'Chrome'
}

/** Lo que se dice si no hay ninguno: en Mac casi siempre es que solo hay Safari, y en Windows, Firefox. */
export const SIN_CHROMIUM =
  process.platform === 'win32'
    ? 'Para entrar con Google hace falta Chrome, Edge o Brave: Firefox no deja pasar la sesión a Hermit. Instala Chrome desde google.com/chrome o bájalo desde Herramientas de Hermit, y vuelve a intentarlo.'
    : process.platform === 'darwin'
      ? 'Para entrar con Google hace falta Google Chrome (o Microsoft Edge): Safari no deja pasar la sesión a Hermit. Instálalo desde google.com/chrome o bájalo desde Herramientas de Hermit, y vuelve a intentarlo.'
      : 'No encontré Google Chrome ni Microsoft Edge: instala uno para entrar con Google, o bájalo desde Herramientas de Hermit.'

/**
 * Lo abre con `args`. Con `ventana`:
 * - En Mac va por `open`: lanzado directo desde Hermit, macOS no lo trae al frente y la ventana queda detrás. `-n`
 *   abre otro aunque ya tengas el tuyo abierto.
 * - En Windows usamos `cmd /c start "" <exe> <args>`: `spawn` con `detached` no crea ventana visible desde el
 *   proceso de Node; `cmd start` sí lo hace correctamente.
 *
 * Si no arranca, se avisa a `alFallar`. Quien espera a que el navegador responda no lo necesita: ya dice que no abrió.
 */
export function lanzarChromium(exe: string, args: string[], ventana: boolean, alFallar: (e: Error) => void = () => {}) {
  if (ventana && process.platform === 'win32') {
    // `start ""` requiere un título vacío como primer argumento; sin él interpreta el exe como título
    spawn('cmd.exe', ['/c', 'start', '', exe, ...args], { detached: true, stdio: 'ignore' })
      .on('error', alFallar)
      .unref()
  } else {
    const [cmd, ...resto] = comoLanzar(exe, args, ventana)
    spawn(cmd, resto, { detached: true, stdio: 'ignore' }).on('error', alFallar).unref()
  }
}

/**
 * Sin ventana, Chrome y Edge se delatan ante las páginas, y Google puede tomarlo por un robot: Flow rechazó clips por
 * «actividad inusual» a una cuenta gratis y sin VPN (4 de noviembre de 2026). Se veía en dos cosas, que se arreglan aquí:
 *
 * - Cada pedido decía `HeadlessChrome`. La página que abre `paginaNueva` se presenta como el mismo navegador con ventana:
 *   el texto sin `Headless` y las mismas marcas (`userAgentData`), también en sus workers y cabeceras. Las marcas se leen
 *   una vez por navegador, en una dirección local que no sale a la red (solo existen en un origen seguro).
 * - La pantalla medía 800×600, más chica que la ventana. Se abre con una pantalla de 1920×1080 (`SIN_VENTANA`), y una
 *   `vista` fija no la cambia.
 *
 * Si algo falla, la página sale como antes.
 */
export const PANTALLA = { ancho: 1920, alto: 1080 }
export const SIN_VENTANA = [
  '--headless=new',
  '--mute-audio',
  `--screen-info={${PANTALLA.ancho}x${PANTALLA.alto}}`,
  '--window-size=800,1100'
]

type Marca = { brand: string; version: string }
type Marcas = {
  brands?: Marca[]
  fullVersionList?: Marca[]
  platform: string
  platformVersion: string
  architecture: string
  model: string
  mobile: boolean
  bitness?: string
  wow64?: boolean
}
type Identidad = { userAgent: string; userAgentMetadata: Marcas }
const identidades = new WeakMap<Browser, Identidad>()
const LOCAL = 'http://127.0.0.1/hermit-identidad'

export async function paginaNueva(b: Browser, vista?: { ancho: number; alto: number }): Promise<Page> {
  const page = await b.contexts()[0].newPage()
  const cdp = await page.context().newCDPSession(page)
  // Como `setViewportSize`, que pondría la pantalla del tamaño de la vista.
  if (vista)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: vista.ancho,
      height: vista.alto,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: PANTALLA.ancho,
      screenHeight: PANTALLA.alto
    })
  try {
    let id = identidades.get(b)
    if (!id) {
      const { userAgent } = await cdp.send('Browser.getVersion')
      if (!/Headless/.test(userAgent)) return page
      await page.route(LOCAL, (r) => r.fulfill({ contentType: 'text/html', body: '' }))
      await page.goto(LOCAL)
      await page.unroute(LOCAL)
      const altos = ['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'wow64']
      const datos = await page.evaluate(
        (h) =>
          (
            navigator as unknown as { userAgentData: { getHighEntropyValues(h: string[]): Promise<Marcas> } }
          ).userAgentData.getHighEntropyValues(h),
        altos
      )
      id = { userAgent: userAgent.replace(/Headless(Chrome)/, '$1'), userAgentMetadata: datos }
      identidades.set(b, id)
    }
    await cdp.send('Emulation.setUserAgentOverride', id)
  } catch {
    // Sin identidad, como antes.
  }
  return page
}

/** El comando con que `lanzarChromium` lo abre. */
export const comoLanzar = (exe: string, args: string[], ventana: boolean, so = process.platform) =>
  ventana && so === 'darwin'
    ? ['open', '-n', '-a', exe.replace(/\/Contents\/MacOS\/[^/]+$/, ''), '--args', ...args]
    : [exe, ...args]

/**
 * Mata los procesos del navegador que usan este perfil (`--user-data-dir=`). Hace falta cuando uno quedó zombie —
 * el CDP murió pero el proceso sigue vivo—: un segundo Chromium con el mismo perfil se lo cede al que ya corre y se
 * va, y quien lo lanzó creería que el navegador no abre nunca. Windows busca la ruta en la línea de comandos de cada
 * proceso; en Mac y Linux, `pkill -f`.
 */
export function matarNavegador(perfil: string) {
  const marca = `--user-data-dir=${perfil}`
  try {
    if (process.platform === 'win32') {
      const p = perfil.replace(/'/g, "''")
      execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${p}') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
        ],
        { windowsHide: true, timeout: 15_000, stdio: 'ignore' }
      )
    } else {
      execFileSync('pkill', ['-f', marca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')], { timeout: 5000, stdio: 'ignore' })
    }
  } catch {
    // Sin procesos que matar, o pkill/Powershell sin permiso: no es motivo para fallar.
  }
}
