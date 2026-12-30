/**
 * La app de escritorio de Hermit, con Electron. En la que se vende (`npm run compilar`) es Hermit.exe: levanta el servidor
 * con su propio Node (`node\node.exe app\scripts\start.mjs`) y lo enseña en su ventana; al cerrarla se cierra todo, sin
 * quedarse de fondo. También pone las versiones nuevas: electron-updater pregunta al cobro de Hermit y baja
 * solo lo que cambió. En el repo, `npm start` levanta el servidor y abre esta misma ventana con `HERMIT_VENTANA`, su
 * dirección: entonces solo se pone la ventana.
 *
 * En Windows todo va junto a Hermit.exe, como hasta la 0.2: `app\` (el servidor, la interfaz, y tus videos y tus hilos en
 * `app\trabajo` y `app\data`) y `node\`. Al actualizar, el instalador cambia lo demás y deja eso (scripts/instalador.nsh).
 * En Mac y Linux la app no se puede escribir (un .app firmado, un AppImage): el servidor viaja en resources/hermit y pasa a
 * `DATOS` al estrenar cada versión, junto a tus videos y tus hilos (`prepararApp`); Node se queda en resources/node.
 * Lo de fuera (enlaces, el pago, autorizar cuentas) se abre en el navegador de cada quien; lo que abre el agente, en el de
 * cada hilo, dentro de esta ventana (navegador.ts). Lo compila scripts/electron.mjs.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mensaje } from '../shared/errores.ts'
import { createHash } from 'node:crypto'
import {
  cpSync,
  createWriteStream,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  type WriteStream
} from 'node:fs'
import { cp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  powerMonitor,
  screen,
  session,
  shell,
  type MessageBoxOptions,
  type WebContents
} from 'electron'
import { autoUpdater, CancellationToken } from 'electron-updater'
import { guardar } from '../server/disco.ts'
import { yaSeUsaba } from '../server/idioma.ts'
import { anclada, anclar } from './barra.ts'
import { cerrarServidorDe, crearCierre, LIMITES, trabajosDe } from './cierre.ts'
import { opcionesClicDerecho, opcionesMenu } from './clic-derecho.ts'
import { archivos, huella, huellas, nombreCopia, quitarViejos, respaldar } from '../server/originales.ts'
import { MODELOS_VIEJOS } from './modelos-viejos.ts'
import { iniciarNavegador, ventanaDelNavegador } from './navegador.ts'
import { soloHermit, soloHermitResponde, urlDeHermit } from './remitente.ts'
import { seguirIdioma, textos } from './textos.ts'
import { alCambiarIdioma, idioma } from '../shared/idioma.ts'
import type { ActualizacionHermit, RespuestaCierre } from '../shared/types.ts'

/** En el repo: la dirección del servidor que ya levantó `npm start`. */
const SOLO_VENTANA = process.env.HERMIT_VENTANA
const URL_HERMIT = urlDeHermit()
const WINDOWS = process.platform === 'win32'
const MAC = process.platform === 'darwin'
/** El sistema ante el cobro (`?so=`): la de Mac con Apple Silicon tiene su propia última versión. */
const SO = MAC ? (process.arch === 'arm64' ? 'mac-arm64' : 'mac') : WINDOWS ? 'windows' : 'linux'
/** Fuera de Windows, dónde viven Hermit y lo tuyo: la app no se puede escribir. */
const DATOS = MAC
  ? join(homedir(), 'Library', 'Application Support', 'Hermit')
  : join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'hermit')
/** La carpeta de Hermit.exe. */
const RAIZ = dirname(process.execPath)
const APP = SOLO_VENTANA ? (process.env.HERMIT_APP ?? process.cwd()) : WINDOWS ? join(RAIZ, 'app') : DATOS
/** Si ya se usaba Hermit, por el idioma: se mira aquí, antes de que `setPath` y lo demás creen algo en `data/`. */
const USADA = yaSeUsaba(APP)
/** El cobro de Hermit: de ahí bajan el instalador y las actualizaciones. */
const COBRO = process.env.HERMIT_COBRO ?? 'https://hermit-licencias.myhermit.workers.dev'
/**
 * En Mac, electron-updater solo pone la versión nueva en una app firmada por Apple (scripts/compilar.mjs). Sin firma,
 * «Actualizar» abre en el navegador la descarga de la nueva, que se instala encima.
 */
declare const __MAC_FIRMADA__: boolean
const A_MANO = MAC && !__MAC_FIRMADA__
/**
 * Qué Hermit se estrenó aquí por última vez (`prepararApp`, `prepararSkills`). Lleva cuándo se compiló y no solo la
 * versión: entre dos con el mismo número (una de prueba y la publicada) también cambian las skills.
 */
declare const __COMPILACION__: string
const ESTRENO = `${app.getVersion()} ${__COMPILACION__}`
const MARCA_ESTRENO = join(APP, 'data', 'skills.txt')
const estrenada = () => existsSync(MARCA_ESTRENO) && readFileSync(MARCA_ESTRENO, 'utf8') === ESTRENO
const REGISTRO = join(APP, 'data', 'hermit.log')
/** Dónde se dejó la ventana. */
const LUGAR = join(APP, 'data', 'ventana.json')
/** Existe si marcaste «No volver a mostrar» en el aviso al cerrar. */
const SIN_AVISO = join(APP, 'data', 'sin-aviso-al-cerrar.json')
/** --bg de web/src/styles.css: el fondo mientras carga y el de la barra de título. */
const FONDO = '#0b0e11'
/** Cada cuánto se pregunta si hay versión nueva. */
const CADA = 6 * 3600_000
/**
 * Entre pregunta y pregunta, cada cuánto se mira solo cuál es la última (`/ultima` del cobro, en caché): si cambió,
 * salió una nueva, y se pregunta ya.
 */
const VISTAZO = 5 * 60_000
/**
 * Si la descarga pasa este tiempo sin avanzar, está muerta: al irse el internet, la de Electron no siempre falla, se
 * queda esperando para siempre. Se corta y empieza otra.
 */
const ATORADA = 30_000
/** Tras un fallo, cuánto se espera para volver a intentar; sin internet, se espera a que vuelva. */
const REINTENTO = 5000
/** Fallos seguidos con internet y sin avanzar nada antes de decirlo y dejar el botón otra vez. */
const INTENTOS = 5

let ventana: BrowserWindow | undefined
let servidor: ChildProcess | undefined
let registro: WriteStream | undefined
/** El servidor ya dijo «Hermit en …»: la ventana puede cargar la interfaz. */
let listo = !!SOLO_VENTANA
/** Hermit ya sale: que el servidor se pare no es una caída. */
let saliendo = false
/** Sale para poner la versión nueva: el instalador la cierra a su ritmo. */
let instalando = false
/** Ya se guardó dónde estaba la ventana: escondida, no se sabe si estaba maximizada. */
let escondida = false
let actualizacion: ActualizacionHermit = { actual: app.getVersion(), ...(A_MANO && { aMano: true }) }
/** La descarga en curso: cancelarla la da por muerta. */
let bajada: CancellationToken | undefined
let avanzo = 0
let fallos = 0
/** Por qué no se pudo bajar la última vez: la frase se arma al darla, en el idioma de ahora. */
let noBajo: string | undefined
/** La primera pregunta por la versión nueva: la interfaz la espera, o no la vería hasta su siguiente vuelta. */
let primera: Promise<unknown> = Promise.resolve()
/** Se cumple cuando el servidor ya escucha (`marcarListo`): antes no da la clave con que se pregunta por lo nuevo. */
let avisarListo = () => {}
const servidorListo = new Promise<void>((ok) => (avisarListo = ok))

// Su propio nombre ante Windows: la ventana se junta con el acceso anclado y los avisos salen a nombre de Hermit.
app.setAppUserModelId(SOLO_VENTANA ? 'Hermit.Dev' : 'Hermit.App')
app.setPath('userData', join(APP, 'data', 'ventana'))
nativeTheme.themeSource = 'dark'

if (!app.requestSingleInstanceLock()) app.quit()
else {
  mudarPerfil()
  // Ctrl+Mayús+I (y F12) abren la consola del navegador en que se apoya Hermit. En la que se le instala al cliente no hay
  // menú que la ofrezca (`opcionesMenu`) y por aquí queda cerrada del todo: es un programa, no un navegador. En el repo
  // siguen funcionando, para trabajar.
  app.on('web-contents-created', (_e, wc) => {
    if (!app.isPackaged) return
    wc.on('before-input-event', (e, t) => {
      if (
        t.type === 'keyDown' &&
        (t.key === 'F12' || ((t.control || t.meta) && t.shift && t.key.toLowerCase() === 'i'))
      )
        e.preventDefault()
    })
  })
  app.on('second-instance', () => abrir())
  app.on('activate', () => abrir())
  // Cerrar la ventana cierra Hermit entera, también en Mac: el servidor y lo que lanzó se detienen (`before-quit`).
  app.on('window-all-closed', () => app.quit())
  // Cmd+Q y «Salir» del Dock llegan aquí sin pasar por la X: preguntan lo mismo (cierre.ts).
  app.on('before-quit', (e) => {
    if (ventana && !cierre.pedir()) return e.preventDefault()
    saliendo = true
    session.defaultSession.flushStorageData()
    detener()
    // Si algo no se cierra, no deja a Hermit (ni al apagado del equipo) esperando para siempre.
    if (!instalando) setTimeout(() => app.exit(0), LIMITES.ventana)
  })
  ipcMain.on(
    'traer',
    soloHermit(() => ventana && traer(ventana))
  )
  ipcMain.handle(
    'actualizacion',
    soloHermitResponde(async () => {
      await primera
      return estadoActualizacion()
    })
  )
  ipcMain.handle(
    'actualizar',
    soloHermitResponde(() => {
      if (A_MANO) fuera(`${COBRO}/descargar?so=${SO}&visto`)
      else if (actualizacion.avance === 1) void cierre.ponerYa()
      else if (actualizacion.nueva && actualizacion.avance === undefined) {
        actualizacion = { ...actualizacion, avance: 0 }
        noBajo = undefined
        fallos = 0
        bajar()
      }
      return estadoActualizacion()
    })
  )
  ipcMain.handle(
    'anclada',
    soloHermitResponde(() => anclada())
  )
  ipcMain.handle(
    'anclar',
    soloHermitResponde(() => anclar())
  )
  // Los controles de ventana del header (la barra de título va oculta: `titleBarStyle`). En Mac no se usan: quedan los
  // semáforos nativos.
  ipcMain.on(
    'ventana:minimizar',
    soloHermit((e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
  )
  ipcMain.on(
    'ventana:alternar',
    soloHermit((e) => {
      const w = BrowserWindow.fromWebContents(e.sender)
      if (w?.isMaximized()) w.unmaximize()
      else w?.maximize()
    })
  )
  ipcMain.on(
    'ventana:cerrar',
    soloHermit((e) => BrowserWindow.fromWebContents(e.sender)?.close())
  )
  ipcMain.handle(
    'ventana:estado',
    soloHermitResponde((e) => BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false)
  )
  void app.whenReady().then(iniciar)
}

async function iniciar() {
  // Lo primero que se guarda. `getLocale` solo se sabe con la app lista.
  seguirIdioma(APP, { usada: USADA, sistema: app.getLocale() })
  permisos()
  const ponerMenu = () =>
    Menu.setApplicationMenu(Menu.buildFromTemplate(opcionesMenu({ mac: MAC, consola: !app.isPackaged })))
  ponerMenu()
  alCambiarIdioma(ponerMenu)
  fichaDelMenu()
  iniciarNavegador(APP)
  abrir()
  if (SOLO_VENTANA) return
  // El equipo se apaga (Mac y Linux; en Windows, abrir()) o el sistema manda terminar: ni se pregunta ni se le hace esperar.
  powerMonitor.on('shutdown', () => cierre.apagar())
  if (!WINDOWS) for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(s, () => cierre.forzar())
  mkdirSync(join(APP, 'data'), { recursive: true })
  registro = createWriteStream(REGISTRO)
  process.on('uncaughtException', (e) => anotar(e.stack ?? e.message))
  try {
    if (!WINDOWS) await prepararApp()
    await prepararSkills()
  } catch (e) {
    anotar(`No se pudo poner esta versión de Hermit: ${mensaje(e)}`)
  }
  arrancar()
  actualizaciones()
}

/**
 * En Linux el AppImage no se instala: sin ficha en el menú solo aparece por su nombre y sin icono. Se escribe una en
 * `~/.local/share/applications` apuntando al AppImage y a su icono copiado a `DATOS` (la ruta del montaje cambia en cada
 * apertura). Se repite en cada arranque: si mueves el AppImage, la ficha lo sigue encontrando. Fuera del AppImage no hace nada.
 */
function fichaDelMenu() {
  if (process.platform !== 'linux' || !process.env.APPIMAGE) return
  try {
    const icono = join(DATOS, 'icono.png')
    const original = join(process.resourcesPath, 'icon.png')
    if (existsSync(original) && (!existsSync(icono) || statSync(original).mtimeMs > statSync(icono).mtimeMs))
      cpSync(original, icono)
    const dir = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'applications')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, 'hermit.desktop'),
      [
        '[Desktop Entry]',
        'Type=Application',
        'Name=Hermit',
        // Lo lee el escritorio, en el idioma de la computadora: sin uno suyo toma el primero.
        'Comment=Your local AI studio',
        'Comment[es]=Tu estudio local de inteligencia artificial',
        `Exec="${process.env.APPIMAGE}" %U`,
        `Icon=${icono}`,
        'Terminal=false',
        'Categories=AudioVideo;Audio;',
        'StartupWMClass=Hermit',
        ''
      ].join('\n')
    )
    spawnSync('update-desktop-database', [dir], { stdio: 'ignore' })
  } catch {
    // Sin ficha el AppImage sigue funcionando igual.
  }
}

/** La ventana, o al frente si ya está. Se enseña en cuanto se pide y carga la interfaz cuando el servidor contesta. */
function abrir() {
  if (ventana) return traer(ventana)
  const { maximizada, ...medidas } = lugar()
  const v = new BrowserWindow({
    ...medidas,
    // Por debajo de esto el compositor y las galerías no caben; los cortes de CSS siguen para el zoom alto.
    minWidth: 900,
    minHeight: 600,
    title: 'Hermit',
    show: false,
    // Sin barra de título: el header de la app lleva sus botones (en Mac quedan los semáforos, arriba a la izquierda).
    titleBarStyle: 'hidden',
    backgroundColor: FONDO,
    // En Windows 11, la barra de título y el borde del color de Hermit (Electron los vuelve a pintar al enfocarla). En
    // Windows 10 solo se oscurecen.
    accentColor: FONDO,
    // La compilada lleva el logo en Hermit.exe y en Hermit.app; en el repo es electron.exe, con el suyo. Linux lo pide siempre.
    icon:
      MAC || (WINDOWS && app.isPackaged)
        ? undefined
        : app.isPackaged
          ? join(process.resourcesPath, 'icon.png')
          : join(APP, 'assets', WINDOWS ? 'icon.ico' : 'icon.png'),
    // Sin consola en la que se le instala al cliente: es un programa, no un navegador. En el repo sigue, para trabajar.
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      devTools: !app.isPackaged,
      autoplayPolicy: 'no-user-gesture-required'
    }
  })
  ventana = v
  v.setMenuBarVisibility(false)
  enlaces(v.webContents)
  ventanaDelNavegador(v)
  v.webContents.on('context-menu', (_e, p) => {
    const opciones = opcionesClicDerecho(v.webContents, p)
    if (opciones.length) Menu.buildFromTemplate(opciones).popup({ window: v })
  })
  // Si la interfaz se cae, se recarga. Si se cae una y otra vez, recargarla sin parar solo calentaba la máquina: tras la
  // tercera en un minuto se avisa, y Ctrl+R la vuelve a cargar.
  let caidas: number[] = []
  v.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return
    caidas = [...caidas.filter((t) => Date.now() - t < 60_000), Date.now()]
    if (caidas.length <= 3) v.reload()
    else if (caidas.length === 4) dialog.showErrorBox('Hermit', textos('electron').ventanaCaida)
  })
  v.on('close', (e) => {
    if (!cierre.pedir()) return e.preventDefault()
    if (!escondida) guardarLugar(v)
    // Una página colgada no se cierra sola: se quita la ventana.
    setTimeout(() => v.isDestroyed() || v.destroy(), LIMITES.ventana)
  })
  // Windows se apaga o se cierra la sesión: primero lo pregunta a todas las apps, y luego termina sin cerrar la ventana.
  v.on('query-session-end', () => cierre.apagar())
  v.on('session-end', () => {
    saliendo = true
    guardarLugar(v)
    session.defaultSession.flushStorageData()
  })
  v.on('closed', () => (ventana = undefined))
  // Para que el botón de maximizar del header pinte el icono que toca.
  v.on('maximize', () => v.webContents.send('ventana:estado', true))
  v.on('unmaximize', () => v.webContents.send('ventana:estado', false))
  if (maximizada) v.maximize()
  v.show()
  if (listo) void v.loadURL(URL_HERMIT)
}

/** Cómo se cierra Hermit: las decisiones, en cierre.ts; aquí, lo que cada una le hace a la ventana y al servidor. */
const cierre = crearCierre({
  // Si el servidor no es de esta ventana (el repo, o Hermit ya abierta de otra forma), cerrarla no detiene nada.
  conServidor: () => !!servidor,
  conPagina() {
    const wc = ventana?.isDestroyed() ? undefined : ventana?.webContents
    return listo && !!wc && !wc.isCrashed() && propia(wc.getURL())
  },
  sinAviso: () => existsSync(SIN_AVISO),
  callar() {
    try {
      guardar(SIN_AVISO, '{}')
    } catch {
      // Se vuelve a avisar la próxima vez.
    }
  },
  trabajos: () => trabajosDe(URL_HERMIT),
  preguntar(p) {
    // Minimizada, no se vería la pregunta.
    if (p && ventana) traer(ventana)
    ventana?.webContents.send('ventana:preguntar', p)
  },
  async preguntarSistema(p) {
    const opciones: MessageBoxOptions = {
      type: p.casilla ? 'question' : 'warning',
      title: 'Hermit',
      message: p.titulo,
      detail: [p.texto, ...(p.lista ?? []).map((x) => `• ${x}`)].join('\n'),
      buttons: [p.si, p.no],
      // Enter no corta un trabajo.
      defaultId: p.casilla ? 0 : 1,
      cancelId: 1,
      // Botones normales: si no, Windows los pinta como enlaces grandes con flecha.
      noLink: true,
      ...(p.casilla && { checkboxLabel: textos('electron').noVolverAMostrar })
    }
    if (ventana) traer(ventana)
    const r = await (ventana ? dialog.showMessageBox(ventana, opciones) : dialog.showMessageBox(opciones))
    return { si: r.response === 0, sinAviso: r.checkboxChecked }
  },
  guardar: (id) => ventana?.webContents.send('ventana:guardar', id),
  cerrarServidor: () => cerrarServidorDe(URL_HERMIT),
  cortar: (colgado) => detener(colgado ? 'SIGKILL' : 'SIGTERM'),
  esconder() {
    if (!ventana) return
    guardarLugar(ventana)
    escondida = true
    ventana.hide()
  },
  salir(aLaFuerza) {
    if (aLaFuerza) ventana?.destroy()
    app.quit()
  },
  instalar() {
    instalando = true
    // En silencio: el instalador de Windows es ahora un asistente (scripts/compilar.mjs), y sin esto lo abriría en cada
    // actualización. Aquí la actualización sigue sola, como siempre.
    autoUpdater.quitAndInstall(true, true)
  },
  esperar: (espera) => (actualizacion = { ...actualizacion, espera })
})

/** Lo que contesta la página: que ya enseña la pregunta, lo que se eligió, o lo que no pudo guardar. */
ipcMain.on(
  'ventana:responder',
  soloHermit((_e, r: RespuestaCierre) => {
    if ('vista' in r) cierre.vista(r.id)
    else if ('faltan' in r) cierre.guardado(r.id, r.faltan)
    else cierre.responder(r.id, r)
  })
)

/** Lo que se le dice a la interfaz de la versión nueva. */
const estadoActualizacion = (): ActualizacionHermit =>
  noBajo === undefined ? actualizacion : { ...actualizacion, error: textos('electron').noSeBajo(noBajo) }

/** Al frente, como estaba antes de minimizarla. */
function traer(v: BrowserWindow) {
  if (v.isMinimized()) v.restore()
  v.show()
  v.focus()
}

/** Dónde se dejó la ventana; la primera vez, o en una pantalla que ya no está, centrada. */
function lugar(): { x?: number; y?: number; width: number; height: number; maximizada?: boolean } {
  try {
    const l = JSON.parse(readFileSync(LUGAR, 'utf8'))
    const visible = screen
      .getAllDisplays()
      .some(
        ({ workArea: a }) => l.x < a.x + a.width && l.x + l.width > a.x && l.y < a.y + a.height && l.y + l.height > a.y
      )
    if (visible) return l
  } catch {
    // La primera vez.
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  return { width: Math.round((width * 4) / 5), height: Math.round((height * 5) / 6) }
}

function guardarLugar(v: BrowserWindow) {
  const { x, y, width, height } = v.getNormalBounds()
  try {
    guardar(LUGAR, JSON.stringify({ x, y, width, height, maximizada: v.isMaximized() }))
  } catch {
    // Se abrirá centrada.
  }
}

const propia = (url: string) => url === URL_HERMIT || url.startsWith(`${URL_HERMIT}/`)

/** En el navegador predeterminado. Solo http y https: nada de rutas ni programas. */
function fuera(url: string) {
  try {
    const u = new URL(url)
    if (u.protocol === 'http:' || u.protocol === 'https:') void shell.openExternal(u.href)
  } catch {
    // No era una dirección.
  }
}

/**
 * Lo de fuera, al navegador: un enlace que abre otra pestaña, `window.open` o uno que cambiaría esta página. Lo que abre
 * una pestaña vacía en el clic y le pone la dirección después (el pago, autorizar Codex o YouTube) recibe una ventana
 * oculta que manda esa dirección al navegador y se cierra.
 */
function enlaces(wc: WebContents) {
  wc.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { show: false } }
    fuera(url)
    return { action: 'deny' }
  })
  wc.on('did-create-window', (hija) => {
    hija.webContents.on('will-navigate', (e, url) => {
      e.preventDefault()
      fuera(url)
      hija.close()
    })
    setTimeout(() => hija.isDestroyed() || hija.close(), 10 * 60_000)
  })
  wc.on('will-navigate', (e, url) => {
    if (propia(url)) return
    e.preventDefault()
    fuera(url)
  })
}

/** Lo que pide la interfaz (avisos, portapapeles, micrófono) se da sin preguntar: es Hermit. A nadie más. */
function permisos() {
  session.defaultSession.setPermissionRequestHandler((_wc, _permiso, responder, d) =>
    responder(propia(d.requestingUrl))
  )
  session.defaultSession.setPermissionCheckHandler((_wc, _permiso, origen) => propia(origen))
}

/**
 * Fuera de Windows, el servidor y la interfaz de esta versión (resources/hermit) pasan a `DATOS` al estrenarla: cada cosa
 * reemplaza a la de antes, y lo tuyo (data, trabajo, skills) se queda. Los enlaces de node_modules/.bin van tal cual:
 * resueltos, apuntarían dentro de la app, que en un AppImage cambia de sitio cada vez que se abre.
 */
async function prepararApp() {
  if (estrenada()) return
  const de = join(process.resourcesPath, 'hermit')
  for (const cosa of readdirSync(de)) {
    rmSync(join(APP, cosa), { recursive: true, force: true })
    await cp(join(de, cosa), join(APP, cosa), { recursive: true, verbatimSymlinks: true })
  }
  // La copia hereda la marca de «bajado de internet» del .dmg, y macOS revisaría uno a uno los programas de los paquetes
  // (Claude Code, Codex) al lanzarlos: ya se revisó Hermit al abrirla.
  if (MAC) spawnSync('xattr', ['-dr', 'com.apple.quarantine', join(APP, 'node_modules')])
}

/**
 * Las skills viajan en resources\skills y se ponen en app\skills al estrenar cada versión, como hacía el instalador de
 * antes: lo que cada skill guarda de los tuyos (las huellas, el banco de temas, la biblioteca 3D) se queda. Los modelos
 * 3D del dueño de Hermit que traían las versiones de antes (la moneda incluida) se van, menos los que cambiaste
 * (`MODELOS_VIEJOS`). Lo que cambiaste en las skills se pisa, pero antes se copia a `data/skills-tuyas`
 * (`respaldarCambios`). Lo que la versión de antes traía y esta ya no se va, si no lo cambiaste (`quitarViejos`).
 */
async function prepararSkills() {
  if (estrenada()) return
  const antes = originalesDeAntes()
  respaldarCambios(antes)
  await cp(join(process.resourcesPath, 'skills'), join(APP, 'skills'), { recursive: true })
  // Lo que la versión de antes traía y esta ya no, si sigue como llegó: si no, se quedaría para siempre.
  quitarViejos(antes, join(process.resourcesPath, 'skills'), join(APP, 'skills'))
  guardar(join(APP, 'data', 'skills-originales.json'), JSON.stringify(huellas(join(process.resourcesPath, 'skills'))))
  // Las skills de las versiones de antes llevaban una bitácora que ya no se usa.
  for (const s of readdirSync(join(APP, 'skills'))) rmSync(join(APP, 'skills', s, 'BITACORA.md'), { force: true })
  const modelos = join(APP, 'skills', 'modelos-3d', 'modelos')
  for (const [id, huellas] of Object.entries(MODELOS_VIEJOS)) {
    try {
      const fuente = readFileSync(join(modelos, id, `${id}.tsx`), 'utf8').replaceAll('\r\n', '\n')
      if (huellas.includes(createHash('sha256').update(fuente).digest('hex').slice(0, 16)))
        rmSync(join(modelos, id), { recursive: true, force: true })
    } catch {
      // No está: nunca llegó o ya se fue.
    }
  }
  writeFileSync(MARCA_ESTRENO, ESTRENO)
}

/** Las huellas de las skills como las trajo la versión de antes (`data/skills-originales.json`); vacía si es de antes de la lista. */
function originalesDeAntes(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(join(APP, 'data', 'skills-originales.json'), 'utf8'))
  } catch {
    return {}
  }
}

/**
 * Antes de poner las skills de esta versión, lo que cambiaste en las de antes y que esta pisaría se copia a
 * `data/skills-tuyas/<fecha> antes de la <versión>`. Es tuyo lo que no es como lo trajo su versión (`antes`); viniendo
 * de una sin esa lista, todo lo que esta pisaría con otra cosa, que puede ser tuyo. Si la copia falla, no se pisa nada
 * (`prepararSkills` lo vuelve a intentar al abrir otra vez).
 */
function respaldarCambios(antes: Record<string, string>) {
  const nuevas = join(process.resourcesPath, 'skills')
  const cambios = archivos(nuevas).flatMap((r) => {
    const f = join(APP, 'skills', r)
    if (!existsSync(f)) return []
    const h = huella(f)
    return h === huella(join(nuevas, r)) || h === antes[r]
      ? []
      : [{ skill: r.split('/')[0], archivo: r.slice(r.indexOf('/') + 1) }]
  })
  respaldar(
    cambios,
    (s) => join(APP, 'skills', s),
    join(APP, 'data', 'skills-tuyas', nombreCopia(`antes de la ${app.getVersion()}`))
  )
}

/**
 * Hasta la 0.2.5 la ventana era WebView2, con su perfil en este mismo sitio: lo que guardó la interfaz (los borradores, lo
 * que elegiste) pasa al de Electron. Antes de abrirlo, que después ya no se puede.
 */
function mudarPerfil() {
  const perfil = app.getPath('userData')
  const viejo = join(perfil, 'EBWebView')
  if (!existsSync(viejo)) return
  const guardado = join(viejo, 'Default', 'Local Storage')
  try {
    if (existsSync(guardado) && !existsSync(join(perfil, 'Local Storage')))
      cpSync(guardado, join(perfil, 'Local Storage'), { recursive: true })
    rmSync(viejo, { recursive: true, force: true })
    rmSync(join(APP, 'data', 'ventana.txt'), { force: true })
  } catch {
    // Es comodidad: sin ella, la interfaz empieza de cero.
  }
}

/** El servidor, sin consola. Lo que dice queda en app\data\hermit.log. */
function arrancar() {
  const node = WINDOWS ? join(RAIZ, 'node', 'node.exe') : join(process.resourcesPath, 'node', 'bin', 'node')
  // La ventana la pone este proceso, no start.mjs. Fuera de Windows, en su propio grupo, para cerrarlo con lo que lanzó.
  // Con las skills como las trae esta versión, para «Volver a la original» (server/originales.ts).
  // Y con el idioma que se decidió al abrir, por si no se pudo guardar (server/idioma.ts).
  const env = {
    ...process.env,
    HERMIT_SKILLS_ORIGINALES: join(process.resourcesPath, 'skills'),
    HERMIT_IDIOMA: idioma()
  }
  const noArranco = (e: unknown) => {
    dialog.showErrorBox('Hermit', textos('electron').noAbrio(mensaje(e)))
    salir()
  }
  let s: ChildProcess
  try {
    s = spawn(node, ['scripts/start.mjs', '--no-open'], {
      cwd: APP,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32'
    })
  } catch (e) {
    // Sin memoria, o si un antivirus lo para, `spawn` no avisa con `error`: falla ahí mismo.
    return noArranco(e)
  }
  servidor = s
  s.stdout!.on('data', escribir)
  s.stderr!.on('data', escribir)
  s.on('error', noArranco)
  s.on('exit', termino)
}

function escribir(d: Buffer) {
  registro?.write(d)
  // Lo que escribe el servidor al quedar escuchando (server/index.ts).
  if (!listo && String(d).includes('Hermit en ')) marcarListo()
}

function marcarListo() {
  listo = true
  avisarListo()
  void ventana?.loadURL(URL_HERMIT)
}

/**
 * start.mjs terminó solo. Con 0, Hermit ya corría (abierta de otra forma): queda su ventana, y al cerrarla se sale. Si no,
 * el servidor se cayó tres veces seguidas.
 */
function termino(codigo: number | null) {
  // Fuera de Windows su grupo sigue mientras quede alguien dentro (un agente, un render): se corta también.
  if (WINDOWS) servidor = undefined
  else detener()
  if (saliendo || cierre.cerrando()) return
  if (codigo === 0) {
    marcarListo()
    if (!ventana) app.quit()
    return
  }
  const t = textos('electron')
  // 76: el puerto está tomado por otra aplicación (server/index.ts lo dice en el registro).
  if (codigo === 76) {
    dialog.showMessageBoxSync({
      type: 'warning',
      title: 'Hermit',
      message: t.puertoOcupado(process.env.PORT ?? '4848'),
      detail: t.puertoOcupadoAyuda
    })
    salir()
    return
  }
  dialog.showMessageBoxSync({
    type: 'warning',
    title: 'Hermit',
    message: t.seCerro,
    detail: t.seCerroAyuda(REGISTRO)
  })
  salir()
}

/**
 * El servidor y lo que lanzó (start.mjs, los agentes, el radar…). Se corta cuando el servidor ya contestó que cerró en
 * orden, pero antes de que salga: en Windows, `taskkill /T` busca a los hijos desde su padre, y sin él vivo un render
 * quedaría suelto. En Mac y Linux da igual quién salga antes: el grupo dura mientras quede alguien dentro. Los exports
 * tienen su propio grupo, y los para el servidor al cerrar (`cerrar` de `server/index.ts`).
 */
function detener(senal: NodeJS.Signals = 'SIGTERM') {
  const pid = servidor?.pid
  servidor = undefined
  if (!pid) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
  else {
    try {
      process.kill(-pid, senal)
    } catch {
      // Ya había salido.
    }
  }
}

/** Sin nada que preguntar: el servidor no arrancó o se cayó del todo. */
function salir() {
  cierre.forzar()
}

/**
 * Baja la versión nueva. Si se cae (sin internet, o atorada y cortada), vuelve a empezar sola en cuanto hay internet: no
 * hace falta pulsar otra vez «Actualizar». Solo tras varios fallos seguidos con internet lo dice y deja el botón.
 */
function bajar() {
  const t = (bajada = new CancellationToken())
  avanzo = Date.now()
  autoUpdater.downloadUpdate(t).catch((e: Error) => {
    if (bajada !== t) return
    const enLinea = net.isOnline()
    if (enLinea && !t.cancelled && ++fallos >= INTENTOS) {
      bajada = undefined
      actualizacion = { ...actualizacion, avance: undefined, sinRed: undefined }
      noBajo = e.message
      return
    }
    actualizacion = { ...actualizacion, avance: 0, sinRed: !enLinea || undefined }
    const otra = () => (net.isOnline() ? bajar() : setTimeout(otra, REINTENTO))
    setTimeout(otra, REINTENTO)
  })
}

/**
 * El instalador de la versión puesta (installer.exe, que deja ahí el instalador) es de donde salen los pedazos que no
 * cambian. Hay limpiadores de Windows (el Sensor de almacenamiento, los antivirus) que lo borran, y sin él se baja el
 * instalador entero: cientos de MB en vez de unos pocos. Se guarda un enlace duro en app\data, que no ocupa más disco,
 * y desde ahí se repone. En Mac y Linux los pedazos salen de la app misma, que nadie limpia.
 */
function guardarInstalador(cache: string) {
  const puesto = join(cache, 'installer.exe')
  const datos = join(APP, 'data')
  const copia = `instalador-${app.getVersion()}.exe`
  const mismo = (a: string, b: string) => statSync(a, { bigint: true }).ino === statSync(b, { bigint: true }).ino
  try {
    if (existsSync(puesto)) {
      if (!existsSync(join(datos, copia)) || !mismo(puesto, join(datos, copia))) {
        rmSync(join(datos, copia), { force: true })
        linkSync(puesto, join(datos, copia))
      }
    } else if (existsSync(join(datos, copia))) {
      linkSync(join(datos, copia), puesto)
      anotar('El instalador de esta versión no estaba: se repuso')
    }
    for (const f of readdirSync(datos))
      if (/^instalador-.+\.exe$/.test(f) && f !== copia) rmSync(join(datos, f), { force: true })
  } catch (e) {
    anotar(`No se pudo guardar el instalador de esta versión: ${mensaje(e)}`)
  }
}

function anotar(texto: unknown) {
  registro?.write(`[hermit] ${texto}\n`)
}

/**
 * Las versiones nuevas, del cobro de Hermit (`/actualizaciones`, lo que sube `npm run publicar`). Al abrir y cada 6 horas
 * pregunta, y antes si el vistazo de cada 5 minutos ve que cambió la última (la que el creador libera en un live llega
 * así); «Actualizar» (web/src/Actualizar.tsx) la baja: solo los pedazos del instalador que cambiaron desde esta
 * versión. Luego, sin nada trabajando (cierre.ts), cierra Hermit, el instalador la pone y la vuelve a abrir.
 */
function actualizaciones() {
  // La versión que se bajó la última vez ya está puesta: su instalador sobra. El de esta versión se queda aparte
  // (installer.exe), que es de donde salen los pedazos que no cambian.
  const cache = WINDOWS && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'hermit-updater') : undefined
  try {
    if (cache) rmSync(join(cache, 'pending'), { recursive: true, force: true })
  } catch {
    // Aún lo usa el instalador, que acaba de abrir esta versión: se quita la próxima vez.
  }
  if (cache) guardarInstalador(cache)
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = { info: anotar, warn: anotar, error: anotar }
  autoUpdater.on('update-available', (i) => {
    // Lo que trae, en un renglón (novedad.txt al compilarla).
    const notas = typeof i.releaseNotes === 'string' ? i.releaseNotes : i.releaseNotes?.[0]?.note
    actualizacion = { ...actualizacion, nueva: i.version, novedad: notas?.split('\n')[0].trim() || undefined }
  })
  autoUpdater.on('download-progress', (p) => {
    avanzo = Date.now()
    fallos = 0
    actualizacion = { ...actualizacion, avance: Math.min(0.99, p.percent / 100), sinRed: undefined }
  })
  autoUpdater.on('update-downloaded', () => {
    bajada = undefined
    actualizacion = { ...actualizacion, avance: 1 }
    // Nunca corta un trabajo por su cuenta: si algo sigue, espera a que acabe o a «Poner ahora».
    void cierre.lista()
  })
  // Sin internet al preguntar: se vuelve a preguntar en la próxima vuelta. Al bajar, los fallos los ve bajar().
  autoUpdater.on('error', (e) => bajada && anotar(`La descarga falló: ${e.message}`))
  setInterval(() => {
    if (!bajada || bajada.cancelled || Date.now() - avanzo < ATORADA) return
    anotar('La descarga no avanza: se empieza otra')
    bajada.cancel()
  }, REINTENTO)
  const revisar = async () => {
    // Quien apoya recibe lo nuevo antes: el cobro lo reconoce por su clave y esta computadora, que da el servidor. Al
    // abrir Hermit, se espera a que arranque: sin la clave, la versión de quien apoya le llegaba 6 horas después. Si no
    // arranca en 2 minutos, se pregunta igual: una versión nueva puede ser el arreglo.
    await Promise.race([servidorListo, new Promise((ok) => setTimeout(ok, 120_000))])
    const c = (await fetch(`${URL_HERMIT}/api/licencia/credencial`)
      .then((r) => r.json())
      .catch(() => ({}))) as { clave?: string; equipo?: string }
    autoUpdater.requestHeaders = c.clave && c.equipo ? { 'x-hermit-clave': c.clave, 'x-hermit-equipo': c.equipo } : null
    await autoUpdater.checkForUpdates().catch(() => {})
  }
  primera = revisar()
  setInterval(revisar, CADA)
  // La primera vez solo se anota cómo está: la pregunta de al abrir ya la ve.
  let vista: string | undefined
  const vistazo = async () => {
    const ahora = await fetch(`${COBRO}/ultima?so=${SO}`)
      .then((r) => (r.ok ? r.text() : undefined))
      .catch(() => undefined)
    if (!ahora) return
    if (vista !== undefined && ahora !== vista && !bajada) void revisar()
    vista = ahora
  }
  void vistazo()
  setInterval(vistazo, VISTAZO)
}
