import type { Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

/** `9:09 PM`. */
const hora = (d: Date) => d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
/** `Wednesday, December 4`. */
const dia = (d: Date) => d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })

export const en: Textos<typeof es> = {
  cuenta: 'Account',
  cuentaConectada: 'Account connected',
  cambiarDeCuenta: 'Switch accounts',
  verUso: 'See your usage ↗',
  conectarCon: (agente) => `Connect with ${agente}`,
  conectando: 'Connecting…',
  abriendoNavegador: 'Opening the browser…',
  esperandoNavegador: 'Waiting for the browser…',
  esperandoVentana: 'Waiting for the window…',
  descargando: (agente, pesa) => `Downloading ${agente} (${pesa})…`,
  buscandoVersion: 'Checking version…',
  sinInstalar: 'Not installed',

  llave: {
    llave: 'Key',
    llaveDeApi: 'API key',
    llaveGuardada: (final) => `API key …${final}`,
    verGasto: 'See what you’re spending ↗',
    pagaCon: 'Pay with',
    comoPaga: 'How it’s paid for',
    suscripcion: 'Your subscription',
    cambiar: 'Change key',
    usar: 'Use an API key',
    anadir: 'Add key',
    quitar: 'Remove key',
    verSaldo: 'See your balance ↗',
    pega: 'Paste your API key',
    pegaDe: (marca) => `Paste your ${marca} key`,
    probando: 'Testing…',
    seCobra: (marca) =>
      `You pay for what you use on your <enlace>${marca}</enlace> account, not through your plan. It’s saved only in Hermit, on this computer.`,
    hilos: {
      claude: 'Threads working right now continue the way they started; the rest switch with their next message.',
      codex: 'Each Codex thread stays with what it started with, account or key; new ones use what you choose.'
    }
  },

  claude: {
    autoriza: 'Authorize Claude Code in the tab that opened. When you’re done, this updates by itself.',
    sinNavegador:
      'Browser didn’t open? Follow the instructions in the Claude Code window: it gives you the link and asks for the code right there.',
    conecta: 'Connect your Claude account',
    conectaAyuda:
      'Hermit works with your paid Claude plan (Pro or Max) or with an API key. You only authorize the account once, in the browser.',
    sinCuenta: 'No account: Hermit works with your paid Claude plan (Pro or Max) or with an API key',
    mirando: 'Checking the account…',
    sinVer: 'Couldn’t check the account'
  },

  codex: {
    gratis: 'Free with a quota',
    texto:
      'Hermit works with your ChatGPT account (the free plan has a limited quota) or with an API key, and uses it to make the images for your videos: covers and characters. You authorize the account in the browser.',
    abrir: '<enlace>Open the ChatGPT sign-in page ↗</enlace>. Come back here after authorizing.'
  },

  opencode: {
    gratis: 'Free with a cap',
    verSaldo: 'See your balance and usage ↗',
    otra: 'Connect another account',
    quitar: 'Remove this account',
    cambiarA: 'Switch to',
    texto:
      'Hermit works with your OpenCode account, which you can create for free on their site. Its free models cost you nothing; if you add credit, you can also use the paid ones. They can make more mistakes than Claude or ChatGPT, and they don’t make images (no covers or new characters).',
    confirma:
      'On the OpenCode page, sign in or create your free account and confirm the code <codigo/>. When you’re done, this updates by itself. <enlace>Open the OpenCode page ↗</enlace>',
    antes:
      '<b>Before you use it:</b> the free models are free for a limited time, sometimes get overloaded, and your free usage has a cap that OpenCode doesn’t publish. That cap belongs to your computer, not your account: switching accounts doesn’t reset it; once it runs out, it comes back on its own in a few hours. Some models (like Big Pickle) use what you send them to improve the model, and others keep it for a few days: don’t send them personal or private information. <enlace>What each model does with your data ↗</enlace>'
  },

  otros: {
    deepseek: {
      titulo: 'DeepSeek · with your API key',
      texto:
        'It works in Hermit’s own Claude Code, with DeepSeek’s models: skills, subagents, and the browser work the same as with Claude. You pay for what you use, from your DeepSeek account balance.',
      ayuda:
        'Create it at <enlace>platform.deepseek.com</enlace> and add credit. It’s saved only in Hermit, on this computer.'
    },
    grok: {
      titulo: 'Grok · xAI',
      gratis: 'Free with a quota',
      texto:
        'Hermit works with your Grok account. When you connect, a Grok window opens and takes you to the browser to authorize it.'
    },
    antigravity: {
      titulo: 'Antigravity · Google',
      gratis: 'Free with a weekly quota',
      texto:
        'Hermit works with your Google account in Antigravity, with its Gemini models. You authorize the account in the browser.',
      abreSolo: 'Opening Antigravity: Google’s page opens by itself when it’s ready'
    },
    gemini: {
      titulo: 'Gemini · with your API key',
      gratis: 'Free to try',
      texto:
        'It works with Gemini CLI and your AI Studio key, not with your Google account or plan, which Gemini CLI no longer accepts. The free key is enough to try it out; for real work, turn on billing for it.',
      ayuda: 'Create it at <enlace>aistudio.google.com</enlace>. It’s saved only in Hermit, on this computer.'
    },
    cursor: {
      titulo: 'Cursor',
      texto:
        'Hermit works with your Cursor account, which requires a paid plan for its agent. You authorize the account in the browser.'
    },
    muse: {
      titulo: 'Muse Code · Meta',
      texto:
        'Hermit works with your Meta account. When you connect, a Muse Code window opens and takes you through authorizing it.'
    },
    pi: {
      titulo: 'Pi',
      texto:
        'Pi works with the provider you connect in it: your Claude, ChatGPT, or Copilot plan, Gemini, or an API key (DeepSeek, OpenRouter…).',
      ayuda:
        'In the Pi window, choose your provider and follow its steps: it closes by itself when you’re done. Pi also uses any API keys in your user environment variables, but not the ones you saved in Hermit unless you choose that here.'
    },
    devin: {
      titulo: 'Devin · Cognition',
      texto:
        'Hermit works with your Devin account (the Cognition one: the same one you use to sign in to Devin or Windsurf). You authorize the account in the browser; if you’re already signed in there, it connects by itself.',
      ayuda:
        'Don’t close the browser tab until “Account connected” appears in Settings. If you close it sooner, the connection fails.'
    }
  },
  beta: 'Beta',
  betaAyuda:
    'It’s in beta: you can try it, but it may have bugs. If you run into one, report it in the Community, under Help.',
  cerrarSesion: 'Sign out',
  sigueLaVentana: (agente) =>
    `Follow the instructions in the ${agente} window. When you close it, this updates by itself.`,
  autoriza:
    'Authorize the account in the tab that opened. <b>Don’t close it</b> until “Account connected” appears here. When you’re done, this updates by itself. <enlace>Open the sign-in page ↗</enlace>',
  usaTusLlaves: (de, agente) =>
    `You have keys for ${de} in Hermit. ${agente} uses them, and you pay for whatever you use with those models.`,
  noVeTusLlaves: (de, agente) =>
    `You have keys for ${de} in Hermit. ${agente} can’t see them, so it never charges them unless you choose to.`,
  usarEn: (agente) => `Use them in ${agente}`,

  limites: {
    mirando: 'Checking your plan’s limits…',
    sinVer: 'Couldn’t check how much of your plan’s limits you’ve used.',
    porcentaje: (n) => `${n}%`,
    hoy: (d) => `Resets today at ${hora(d)}`,
    manana: (d) => `Resets tomorrow at ${hora(d)}`,
    dia: (d) => `Resets ${dia(d)}`,
    diaYMes: (d) => `Resets ${dia(d)}`
  }
}
