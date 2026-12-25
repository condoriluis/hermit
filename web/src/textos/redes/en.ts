import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  lista: (nombres) => new Intl.ListFormat('en').format(nombres),
  mirando: 'Checking…',
  conectar: 'Connect',
  quitarCuenta: 'Remove account',
  cuentasDe: (n) => `${n} ${plural(n, 'account', 'accounts')} · each with its own sign-in, queue, and schedule.`,
  primeraCuenta: 'Connect your first account.',
  anadirCuenta: 'Add account',
  cuentas: (n) => `${n} ${plural(n, 'account', 'accounts')}`,
  plegar: 'Collapse',
  verCuentas: 'Show accounts',
  tokenCaduca: (dia) => `The token expires on ${dia}. Generate a new one and paste it with “Switch accounts”.`,
  tokenCaducaPor: (dia, causa) =>
    `The token expires on ${dia} (${causa.replace(/\.$/, '')}). Generate a new one and paste it with “Switch accounts”.`,
  tokenSinRenovar: (causa) =>
    `${causa}. Hermit will try again on its own. If it keeps failing, generate a new token and paste it with “Switch accounts”.`,
  abrir: (pagina) => `Open ${pagina}`,
  cambiarCanal: 'Switch channels',
  conectarCanal: 'Connect channel',
  verPerfil: 'View profile ↗',
  cambiarCuenta: 'Switch accounts',
  sinEntrar: (red) => `${red} (not signed in)`,
  salenYDonde: (horas) => `Videos go out at ${horas.join(', ')}. Change this in “My videos” → Publishing schedule.`,
  entraConGoogle: 'Sign in with Google in the Edge window…',
  entraEnNavegador: 'Sign in in the browser…',
  entraEnEdge: 'Sign in in the Edge window…',
  abriendo: 'Opening…',
  cuenta: 'Account',
  conectarOtraVez: 'Reconnect',
  googleAyuda:
    'Google doesn’t allow signing in from an app. When you finish in Edge, the window closes and Hermit picks up the session on its own.',
  qrAyuda: (red) =>
    `The fastest way: “Use QR code” with the ${red} app on your phone. If you sign in with Google, Edge opens for that step.`,
  seCerro: 'You were signed out. Connect it again and whatever is in its queue will continue on its own.',
  seCerroDe: (cuenta) =>
    `You were signed out of ${cuenta}. Connect it again and whatever is in its queue will continue on its own.`,
  sinArchivo:
    'The file is no longer on the disk, but the video has already been uploaded. You can retry it or remove it here.',
  quitarTitulo: (cuenta, red) => `Remove the ${red} account ${cuenta}?`,
  quitarAyuda:
    'Its sign-in is deleted and its queue is cleared. Whatever was already published stays in the history. To use it again, add it and sign in.',
  appOtra:
    '<b>Another account · Your Instagram app.</b> You publish with your own Meta app: no Meta review, and your posts are public, because the app is yours.',
  appPaso:
    '<b>Step 2 of 2 · Your Instagram app.</b> You publish with your own Meta app: no Meta review, and your posts are public, because the app is yours.',
  appProfesional:
    'Your Instagram account has to be professional: in Instagram, go to Settings → Account type and tools → Switch to professional account (creator or business). It’s free.',
  appCrear:
    'Go to <meta/>, sign in with your Facebook account, and create an app (for example, “Hermit”) with the use case “Manage messaging & content on Instagram”, without a business portfolio.',
  appCuenta:
    'In that use case, open “API setup with Instagram login” → “Generate access tokens” → “Add account”, and sign in to Instagram. If it asks for a role: under App roles, add your account as an Instagram tester and accept the invitation in Instagram (Settings → Apps and websites).',
  appToken:
    'Click “Generate token”, copy it, and paste it here. Hermit tests it right away and renews it every day on its own, so it doesn’t expire.',
  pegaInstagram: 'Paste the Instagram token',
  probando: 'Testing…',
  nubePaso:
    '<b>Step 1 of 2 · Your cloud.</b> Instagram doesn’t schedule posts or accept the file: it downloads the video from a public address when it’s time. That address is your cloud, in your own Cloudflare account. It publishes even when your computer is off, and each video is deleted once it’s out.',
  nubeCuenta: 'Create a free account on <cloudflare/> and confirm your email.',
  nubeR2:
    'Turn on <r2/>, where the videos wait. It asks for a card, but doesn’t charge until you go over 10 GB, and Hermit deletes each video once it’s published.',
  nubeToken:
    'Open <enlace>this link</enlace>, which already has the permissions set. Scroll down to “Continue”, click “Create Token”, and copy it.',
  nubePegar: 'Paste it here. Hermit sets up your cloud in under a minute and keeps it up to date with each version.',
  pegaCloudflare: 'Paste the Cloudflare token',
  montando: 'Setting up…',
  montar: 'Set up my cloud',
  mirandoRedes: 'Checking your social media…',
  sinRedes: 'To schedule these videos on TikTok or Instagram, connect your account in ⚙ Settings → Social media.',
  programarFaltan: (n) => `Schedule the remaining ones (${n})`,
  noFalta: 'Nothing left to schedule',
  hashtagsFijos: 'Default hashtags',
  anadir: 'Add…',
  versionNueva: 'New version, not scheduled',
  versionNuevaAyuda:
    'This file changed after it was scheduled, and the earlier version is still up. If you want this one too, use “Schedule the remaining ones”.',
  sinProgramar: 'Not scheduled',
  listoAyuda: 'Done: it’s on all your social media',
  faltaEn: (red) => `Not on ${red} yet`,
  descartarAyuda: (red) => `Discard: it won’t go to ${red}, and “Schedule the remaining ones” won’t suggest it again`,
  subiendoA: (red) => `Uploading to ${red}…`,
  enCola: (red) => `${red}, queued`,
  enColaPara: (red, cuando) => `${red}, queued · ${cuando}`,
  falloEn: (red) => `Failed on ${red}`,
  verCaptura: 'View',
  verCapturaAyuda: 'What the page showed when it failed',
  reintentarAyuda: (error) => `${error}\nTry again`,
  descartadoEn: (red) => `Discarded on ${red}`,
  descartadoAyuda: (red) => `You discarded it: it won’t go to ${red}.`,
  deshacerAyuda: (red) => `Puts it back on the list for ${red}, so “Schedule the remaining ones” includes it`,
  salioEl: (cuando) => `Published ${cuando}`,
  saleEl: (cuando) => `Goes out ${cuando}`,
  publicadoEn: (red) => `${red} · published`,
  programadoEn: (red, cuando) => `${red} · ${cuando}`,
  estados: {
    fallaron: (n) => `${n} failed`,
    faltan: (n) => `${n} remaining`,
    enCola: (n) => `${n} queued`,
    listos: (n) => `${n} done`
  },
  todoProgramado: (n, donde, ultimo) =>
    `<b>Everything is scheduled.</b> ${plural(n, 'The video is', `All ${n} videos are`)} on ${donde}. The last one goes out ${ultimo}.`,
  todoSalio: (n, donde) =>
    `<b>Everything is scheduled.</b> ${plural(n, 'The video is on', `All ${n} videos are on`)} ${donde}, and already published.`,
  videos: 'Videos ·',
  verTodos: 'Show all',
  verEstos: 'Show only these',
  colaSola: 'Hermit uploads the queued ones on its own.',
  revisar: (n) => `Review and schedule (${n})`,
  revisarAyuda: 'Choose which ones go now. Each one takes the next open slot',
  hoy: 'today',
  horaSalio: (hora) => `${hora} · published`,
  horaProgramado: (hora) => `${hora} · scheduled`,
  diaAyuda: (dia, n, porDia, posts) => `${dia}: ${n} of ${porDia} ${posts ? 'posts' : 'videos'}`,
  dePosts: (red) => `${red} · posts`,
  hoySalieron: (salieron, n) =>
    salieron === n
      ? `${plural(n, 'today’s is out', `all ${n} of today’s are out`)};`
      : `${salieron} of today’s ${n} ${plural(salieron, 'is', 'are')} out;`,
  nadaProgramado: (cuando, posts) => `nothing scheduled. The next ${posts ? 'post' : 'video'} goes out ${cuando}.`,
  sinHuecos: (porDia, posts, dia, cuando) =>
    `${porDia} ${posts ? plural(porDia, 'post', 'posts') : plural(porDia, 'video', 'videos')} a day through <b>${dia}</b>. The next one goes out ${cuando}.`,
  primerHueco: (cuando, posts, dia) =>
    `first open slot <hueco>${cuando}</hueco>, where the next one goes. There are ${posts ? 'posts' : 'videos'} through ${dia}.`,
  tandaBien: 'Social media: everything scheduled ✓',
  tandaAcabo: 'Social media: scheduling finished',
  tandaTodos: (n, redes) => `${plural(n, 'The video is', `All ${n} videos are`)} scheduled on ${redes}. All good.`,
  tandaAlgunos: (n, redes) => `${n} ${plural(n, 'video', 'videos')} now on ${redes}.`,
  tandaFallaron: (n) => `${n} failed: click “Retry” in “My videos”.`,
  tandaEsperan: (n) =>
    plural(
      n,
      '1 is still queued: it goes out on its own once its date is close enough to schedule, or when you reconnect the account.',
      `${n} are still queued: they go out on their own once their date is close enough to schedule, or when you reconnect the account.`
    ),
  enPausa: 'Social media paused: redes.json is damaged',
  sesionCerrada: (red) => `${red}: signed out`,
  sesionCerradaAyuda: 'Connect it again in Settings → Social media. Whatever is in its queue will continue on its own.',
  fallaron: (n, estilo) => `${n} failed on social media · ${estilo}`,
  fallaronAyuda: (estilo) => `See what failed and “Retry” in the ${estilo} videos`,
  fallaronSinArchivo: (n) => `${n} failed on social media · no file`,
  fallaronSinArchivoAyuda:
    'The file is no longer on the disk, but the video has already been uploaded. See what failed, “Retry”, and the ✕ in Settings → Social media',
  programarEn: (redes) => `Schedule on ${redes}`,
  escribiendoTextos: (listos, n) => `The agent is writing the captions… ${listos} of ${n}.`,
  quedaronSinTexto: (n) => `${n} ${plural(n, 'has', 'have')} no caption: write ${plural(n, 'it', 'them')} yourself.`,
  programarAyuda:
    'Choose which videos to upload now. The ones you don’t select keep waiting. For each video, you choose which accounts it goes to, and it takes the next open slot in their calendar. If it’s already going somewhere else, it keeps the same caption.',
  fijosPuestos: 'The style’s default hashtags are already added.',
  marcados: (n, total) => `${n} of ${total} selected`,
  escribiendo: 'Writing…',
  marcalo: 'Select it and the agent writes its caption.',
  noSeEscribio: (causa) => `The caption couldn’t be written automatically (${causa}). Write it yourself:`,
  sinTexto: 'This video has no caption: write it yourself.',
  textoDelVideo: 'The video’s caption',
  anadirHashtag: 'Add hashtag…',
  vaA: 'Goes to:',
  quitarDestino: 'Remove this destination',
  anadirDestino: 'Add this destination',
  sinDestino: 'No destination: this one won’t be scheduled.',
  programando: 'Scheduling…',
  programar: (n) => `Schedule ${n}`,

  ritmo: {
    conecta: 'Connect TikTok, Instagram, or YouTube in Settings → Social media to choose how often videos go out.',
    ahora: (resumen) => `· now ${resumen}`,
    campos: (porDia, cadaDias, posts) =>
      `<porDia/>${posts ? plural(porDia, 'post', 'posts') : plural(porDia, 'video', 'videos')} every<cadaDias/>${plural(cadaDias, 'day', 'days')}${
        cadaDias > 1 ? ', starting<inicio/>' : ''
      }, ${plural(porDia, 'at', 'the first at')}<desde/>${porDia > 1 ? 'and one every<cadaMin/>min' : ''}`,
    porDia: 'Per day',
    cadaDias: 'Days between posts',
    primerDia: 'First day',
    horaPrimero: 'Time of the first one',
    minutos: 'Minutes between videos',
    salen: (horas) =>
      `They go out at ${new Intl.ListFormat('en').format(horas)}. This applies to what you schedule from now on. Whatever is already scheduled doesn’t change until you say so.`,
    cambian: (n) =>
      `${plural(n, '1 post that hasn’t gone out is', `${n} posts that haven’t gone out are`)} on a different schedule, or leave gaps.`,
    pasar: 'Move to the new schedule',
    fijas: (n) =>
      `${plural(n, '1 is already on TikTok and keeps its time', `${n} are already on TikTok and keep their times`)}: TikTok doesn’t let Hermit change it. The ones still in the queue do move.`,
    movidas: (n) => plural(n, 'Done: 1 post has a new time.', `Done: ${n} posts have new times.`),
    pasarTitulo: (red) => `Move ${red} to the new schedule`,
    pasarAyuda: (n, resumen) =>
      `${plural(n, 'The post that hasn’t gone out gets a new time. It takes', `The ${n} posts that haven’t gone out get new times. In the same order, they take`)} the slots of “${resumen}”, starting with the first open one.`,
    noSeRepite: 'Whatever is already uploaded isn’t uploaded again: only its time changes.',
    fijasQuedan: (n) =>
      plural(n, 'The one already on TikTok stays as it is.', `The ${n} already on TikTok stay as they are.`)
  },

  pasar: {
    accion: 'Turn into video',
    renderizando: 'Rendering…',
    anterior: 'Previous motion',
    anteriorDe: (imagen) => `Previous motion for ${imagen}`,
    siguiente: 'Next motion',
    siguienteDe: (imagen) => `Next motion for ${imagen}`,
    autoAyuda: 'Automatic: chosen by its name',
    auto: 'Auto',
    detener: 'Stop the preview',
    escuchar: (pista, segundos) => `Listen to “${pista}” (${segundos} s)`,
    musicaDe: (imagen) => `Music for ${imagen}`,
    pista: 'Music track',
    pistaAyuda: 'This video’s music track',
    yMas: (n) => `and ${n} more…`,
    loteAyuda: 'Each image moves in its own way: it’s its own video. Use ‹ › to change the motion of just one.',
    movimientoTodas: 'Motion for all',
    movimiento: 'Motion',
    automatico: 'Automatic',
    automaticoAyuda: 'Each image chooses its own based on its name',
    todosCon: (movimiento) => `All with “${movimiento}”`,
    automaticoLote:
      '“Automatic” lets each image choose its own. Use ‹ › on a mini video to give that image a different one.',
    duracion: 'Duration',
    duracionAyuda: 'Video duration in seconds',
    duraLoMismo: 'The video lasts as long as you choose. The music, if any, lasts the same.',
    volumen: 'Volume',
    volumenAyuda: 'Music volume',
    musicaDeFondo: 'Background music',
    conMusica: 'With music',
    sinMusica: 'No music',
    repartir: 'Shuffle tracks',
    alAzar: 'Random',
    escucharMusica: 'Listen to the music',
    seGenera: 'The music is generated for that image and duration. The first time may take a few seconds.',
    biblioteca:
      'The tracks come from `data/musica/` and are copyright-free. You can add or remove files there. Each one plays the exact part used in the video.',
    categorias: {
      Enérgica: 'Energetic',
      'De fondo': 'Background',
      Neutra: 'Neutral',
      Cinemática: 'Cinematic',
      General: 'General'
    }
  }
}
