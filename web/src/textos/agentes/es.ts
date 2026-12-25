import { dos } from '../../../../shared/formato.ts'

/** «la 1:30», «las 21:09». */
const hora = (d: Date) => `${d.getHours() === 1 ? 'la' : 'las'} ${d.getHours()}:${dos(d.getMinutes())}`
/** «miércoles 14». */
const dia = (d: Date) => `${d.toLocaleDateString('es-419', { weekday: 'long' })} ${d.getDate()}`

export const es = {
  // OpcionesCuentas.tsx: lo que se repite
  cuenta: 'Cuenta',
  cuentaConectada: 'Cuenta conectada',
  cambiarDeCuenta: 'Cambiar de cuenta',
  verUso: 'Ver tu uso ↗',
  conectarCon: (agente: string) => `Conectar con ${agente}`,
  conectando: 'Conectando…',
  abriendoNavegador: 'Abriendo el navegador…',
  esperandoNavegador: 'Esperando al navegador…',
  esperandoVentana: 'Esperando a la ventana…',
  descargando: (agente: string, pesa: string) => `Descargando ${agente} (${pesa})…`,
  buscandoVersion: 'Buscando versión…',
  sinInstalar: 'No está instalado',

  // La llave de API (`useLlave`)
  llave: {
    llave: 'Llave',
    llaveDeApi: 'Llave de API',
    llaveGuardada: (final: string) => `Llave de API …${final}`,
    verGasto: 'Ver lo que gastas ↗',
    pagaCon: 'Paga con',
    comoPaga: 'Cómo paga',
    suscripcion: 'Tu suscripción',
    cambiar: 'Cambiar de llave',
    usar: 'Usar llave de API',
    anadir: 'Añadir llave',
    quitar: 'Quitar la llave',
    verSaldo: 'Ver tu saldo ↗',
    pega: 'Pega tu llave de API',
    pegaDe: (marca: string) => `Pega tu llave de ${marca}`,
    probando: 'Probando…',
    /** `<enlace>`: la página de la marca donde se sacan las llaves. */
    seCobra: (marca: string) =>
      `Se cobra por uso en tu cuenta de <enlace>${marca}</enlace>, no en tu plan. Se guarda solo en Hermit, en esta computadora.`,
    /** Qué pasa con los hilos al cambiar entre la cuenta y la llave. */
    hilos: {
      claude: 'Los hilos que trabajan ahora siguen como empezaron; los demás cambian con su siguiente mensaje.',
      codex: 'Cada hilo de Codex sigue con lo que empezó, cuenta o llave; los nuevos usan lo que elijas.'
    }
  },

  // Claude (`Agentes`, `AvisoClaude`, `Autorizando`)
  claude: {
    autoriza: 'Autoriza a Claude Code en la pestaña que se abrió. Al terminar, esto se actualiza solo.',
    sinNavegador:
      '¿No se abrió el navegador? Sigue lo que dice la ventana de Claude Code: ahí mismo te da el enlace y te pide el código.',
    conecta: 'Conecta tu cuenta de Claude',
    conectaAyuda:
      'Hermit trabaja con tu plan de pago de Claude (Pro o Max), o con una llave de API. La cuenta se autoriza una sola vez en el navegador.',
    sinCuenta: 'Sin cuenta: Hermit trabaja con tu plan de pago de Claude (Pro o Max) o con una llave de API',
    mirando: 'Mirando la cuenta…',
    sinVer: 'No se pudo ver la cuenta'
  },

  // ChatGPT (`CuentaCodex`)
  codex: {
    gratis: 'Gratis con cupo',
    texto:
      'Hermit trabaja con tu cuenta de ChatGPT — el plan gratis tiene cupo limitado — o con una llave de API, y con ella hace las imágenes de los videos: portadas y personajes. La cuenta se autoriza en el navegador.',
    abrir: '<enlace>Abrir inicio de sesión de ChatGPT ↗</enlace>. Vuelve aquí después de autorizar.'
  },

  // OpenCode (`CuentaOpenCode`)
  opencode: {
    gratis: 'Gratis con tope',
    verSaldo: 'Ver tu saldo y tu uso ↗',
    otra: 'Conectar otra cuenta',
    quitar: 'Quitar esta cuenta',
    cambiarA: 'Cambiar a',
    texto:
      'Hermit trabaja con tu cuenta de OpenCode, que se crea gratis en su página. Sus modelos gratis no te cobran nada; si le pones saldo, también puedes usar los de pago. Pueden equivocarse más que Claude o ChatGPT, y no hacen imágenes (portadas ni personajes nuevos).',
    confirma:
      'En la página de OpenCode, entra o crea tu cuenta gratis y confirma el código <codigo/>. Al terminar, esto se actualiza solo. <enlace>Abrir la página de OpenCode ↗</enlace>',
    antes:
      '<b>Antes de usarlo:</b> los modelos gratis lo son por tiempo limitado, a veces se saturan y tu uso gratis tiene un tope que OpenCode no publica. Ese tope es de tu computadora, no de tu cuenta: cambiar de cuenta no lo repone; al acabarse, vuelve solo en unas horas. Algunos (como Big Pickle) usan lo que les mandas para mejorar el modelo, y otros lo guardan unos días: no les mandes datos personales ni privados. <enlace>Qué hace cada modelo con tus datos ↗</enlace>'
  },

  // Los demás agentes (`CuentaAgente`), por su id
  otros: {
    deepseek: {
      titulo: 'DeepSeek · con tu llave de API',
      texto:
        'Trabaja en el mismo Claude Code de Hermit, con los modelos de DeepSeek: las skills, los subagentes y el navegador van igual que con Claude. Se cobra por uso, del saldo de tu cuenta de DeepSeek.',
      ayuda:
        'Créala en <enlace>platform.deepseek.com</enlace> y ponle saldo. Se guarda solo en Hermit, en esta computadora.'
    },
    grok: {
      titulo: 'Grok · xAI',
      gratis: 'Gratis con cupo',
      texto:
        'Hermit trabaja con tu cuenta de Grok. Al conectar se abre una ventana de Grok que te lleva a autorizarla en el navegador.'
    },
    antigravity: {
      titulo: 'Antigravity · Google',
      gratis: 'Gratis con cupo semanal',
      texto:
        'Hermit trabaja con tu cuenta de Google en Antigravity, con sus modelos de Gemini. La cuenta se autoriza en el navegador.',
      abreSolo: 'Abriendo Antigravity: al terminar se abre sola la página de Google'
    },
    gemini: {
      titulo: 'Gemini · con tu llave de API',
      gratis: 'Gratis para probar',
      texto:
        'Trabaja con Gemini CLI y tu llave de AI Studio: no con tu cuenta ni tu plan de Google, que Gemini CLI ya no acepta. La llave gratis alcanza para probar; para trabajar, actívale la facturación.',
      ayuda: 'Créala en <enlace>aistudio.google.com</enlace>. Se guarda solo en Hermit, en esta computadora.'
    },
    cursor: {
      titulo: 'Cursor',
      texto:
        'Hermit trabaja con tu cuenta de Cursor, que pide un plan de pago para su agente. La cuenta se autoriza en el navegador.'
    },
    muse: {
      titulo: 'Muse Code · Meta',
      texto:
        'Hermit trabaja con tu cuenta de Meta. Al conectar se abre una ventana de Muse Code que te lleva a autorizarla.'
    },
    pi: {
      titulo: 'Pi',
      texto:
        'Pi trabaja con el proveedor que conectes en él: tu plan de Claude, de ChatGPT o de Copilot, Gemini o una llave de API (DeepSeek, OpenRouter…).',
      ayuda:
        'En la ventana de Pi, elige tu proveedor y sigue sus pasos: se cierra sola al terminar. Pi también usa las llaves de API que tengas en las variables de tu usuario, pero no las que guardaste en Hermit, salvo que se lo elijas aquí.'
    },
    devin: {
      titulo: 'Devin · Cognition',
      texto:
        'Hermit trabaja con tu cuenta de Devin (la de Cognition: la misma con la que entras en Devin o en Windsurf). La cuenta se autoriza en el navegador; si ya tienes sesión ahí, entra sola.',
      ayuda:
        'No cierres la pestaña del navegador hasta que aparezca «Cuenta conectada» en Opciones. Si la cierras antes, la conexión falla.'
    }
  },
  beta: 'Beta',
  betaAyuda:
    'Está en beta: puedes probarlo, pero puede tener errores. Si te topas con uno, repórtalo en la Comunidad, en Ayuda.',
  cerrarSesion: 'Cerrar sesión',
  sigueLaVentana: (agente: string) => `Sigue lo que dice la ventana de ${agente}. Al cerrarla, esto se actualiza solo.`,
  autoriza:
    'Autoriza la cuenta en la pestaña que se abrió. <b>No la cierres</b> hasta que aparezca «Cuenta conectada» aquí. Al terminar, esto se actualiza solo. <enlace>Abrir la página de inicio de sesión ↗</enlace>',
  /** `de`: de quién son las llaves guardadas (`Claude, DeepSeek`). */
  usaTusLlaves: (de: string, agente: string) =>
    `Tienes en Hermit llaves de ${de}. ${agente} las usa, y lo que hagas con esos modelos se cobra por uso en ellas.`,
  noVeTusLlaves: (de: string, agente: string) =>
    `Tienes en Hermit llaves de ${de}. ${agente} no las ve: así no cobra en ellas sin que lo elijas.`,
  usarEn: (agente: string) => `Usarlas en ${agente}`,

  // Los límites del plan (`Limites`)
  limites: {
    mirando: 'Mirando los límites del plan…',
    sinVer: 'No se pudo ver cuánto llevas de los límites del plan.',
    porcentaje: (n: number) => `${n} %`,
    hoy: (d: Date) => `Se reinicia hoy a ${hora(d)}`,
    manana: (d: Date) => `Se reinicia mañana a ${hora(d)}`,
    /** Un día de este mes. */
    dia: (d: Date) => `Se reinicia el ${dia(d)}`,
    /** Uno de otro mes: sin él, «el viernes 4» parecía un día de este. */
    diaYMes: (d: Date) => `Se reinicia el ${dia(d)} de ${d.toLocaleDateString('es-419', { month: 'long' })}`
  }
}
