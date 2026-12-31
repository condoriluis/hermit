import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema, navegadorBajado } from '../chromium.ts'
import {
  abierto as navegadorAbierto,
  deLaApp,
  navegador as navegadorDeRedes,
  pestana,
  sinAviso
} from '../redes/navegador.ts'
import { sacarRoomId } from './enlaces.ts'

/**
 * El `roomId` del live de TikTok leído con un Chromium real: el WAF de TikTok sirve a yt-dlp una página de
 * verificación («Please wait…») aunque el directo emita, y el navegador la resuelve solo. La página tarda
 * unos segundos en recargar ya con los datos; se espera ~25 s. Sin navegador no hay plan B: `null`.
 */
export async function roomIdTikTok(url: string): Promise<string | null> {
  const exe = chromiumDelSistema(true) ?? navegadorBajado()
  if (!exe) return null
  let b: Browser | undefined
  try {
    const { chromium } = await import('playwright-core')
    b = await chromium.launch({ executablePath: exe, headless: true, args: ['--mute-audio'] })
    const page = await b.newPage()
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {})
    const limite = Date.now() + 25_000
    while (Date.now() < limite) {
      const id = sacarRoomId(await page.content().catch(() => ''))
      if (id) return id
      await new Promise((r) => setTimeout(r, 1500))
    }
  } catch {
    // Sin navegador o sin página: el fallo de yt-dlp se reporta como siempre.
  } finally {
    await b?.close().catch(() => {})
  }
  return null
}

/**
 * ¿Hay sesión de Facebook en el navegador de las redes? (`c_user` es la marca de entrar.) Sin el
 * navegador abierto no se abre uno solo por mirar: las cookies viven en su perfil y hay que leerlas
 * con él andando.
 */
export async function sesionFacebook(app: string): Promise<boolean> {
  try {
    if (!(await navegadorAbierto(app, 'principal'))) return false
    const ctx = await navegadorDeRedes(app)
    const cs = await ctx.cookies()
    return cs.some((c) => c.name === 'c_user' && c.domain.replace(/^\./, '').endsWith('facebook.com'))
  } catch {
    return false
  }
}

/**
 * Las cookies de facebook.com del navegador de las redes (donde vive la sesión del usuario, igual que
 * las de TikTok o Instagram) en formato Netscape, para el `--cookies` de yt-dlp. Devuelve la ruta del
 * archivo temporal —quien lo pide lo borra— o null si no hay sesión.
 */
export async function cookiesFacebookArchivo(app: string): Promise<string | null> {
  try {
    if (!(await sesionFacebook(app))) return null
    const ctx = await navegadorDeRedes(app)
    const cs = (await ctx.cookies()).filter((c) => c.domain.replace(/^\./, '').endsWith('facebook.com'))
    const lineas = [
      '# Netscape HTTP Cookie File',
      ...cs.map((c) =>
        [
          c.domain,
          c.domain.startsWith('.') ? 'TRUE' : 'FALSE',
          c.path || '/',
          c.secure ? 'TRUE' : 'FALSE',
          c.expires > 0 ? String(Math.floor(c.expires)) : '0',
          c.name,
          c.value
        ].join('\t')
      )
    ]
    const archivo = join(tmpdir(), `hermit-facebook-${randomUUID()}.txt`)
    writeFileSync(archivo, lineas.join('\n') + '\n', { mode: 0o600 })
    return archivo
  } catch {
    return null
  }
}

/**
 * Facebook pide sesión para todo: se abre su página en el navegador de las redes para que el usuario
 * entre una vez (la sesión queda en el perfil, como la de TikTok). En la app es su pestaña `redes`;
 * sin la ventana, el Edge del perfil de redes. Devuelve si el navegador es el de la app.
 */
export async function mostrarLoginFacebook(app: string): Promise<boolean> {
  try {
    const ctx = await navegadorDeRedes(app, 'https://www.facebook.com/')
    const entrar = async (p: Page) => {
      if (!p.url().includes('facebook.com'))
        await sinAviso(p)
          .then(() => p.goto('https://www.facebook.com/', { waitUntil: 'commit' }))
          .catch(() => {})
    }
    if (deLaApp()) {
      await entrar(await pestana(ctx))
    } else if (!ctx.pages().some((p) => p.url().includes('facebook.com'))) {
      // Recién abierto ya viene en Facebook; si no, en blanco se reutiliza y si todas tienen algo
      // (una sesión de otra red en curso), pestaña nueva.
      const pagina = ctx.pages().find((p) => p.url() === 'about:blank') ?? (await ctx.newPage())
      await entrar(pagina)
    }
    return deLaApp()
  } catch {
    // Sin navegador no hay dónde mostrar el login: el error de abajo lo dice igual.
    return false
  }
}
