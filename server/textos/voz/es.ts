export const es = {
  // Los de `fallo` (voz/apis.ts) los puede leer el agente, siempre en español: en inglés solo los lee la persona.
  // voz/apis.ts
  sinWav: 'Fish Audio no devolvió un WAV de 16 bits.',
  sinGrabacion: 'Ya no está la grabación de esa voz tuya en esta computadora: vuelve a clonarla en el menú Voz.',
  planSinClonar:
    'Tu plan gratis de ElevenLabs no deja clonar voces. Clónala en Fish Audio, o sube de plan en ElevenLabs.',
  soloTuyas: 'Solo se quitan desde aquí las voces tuyas guardadas en esta computadora.',
  formatosDistintos: (motor: string) => `${motor} devolvió trozos con formatos distintos.`,
  planSinBiblioteca:
    'Tu plan gratis de ElevenLabs no deja usar por API las voces de su biblioteca: usa una de las de ElevenLabs, una tuya, o sube de plan. Mientras, pide la voz al usuario.',
  sinPermiso: (motor: string, dicho: string) =>
    `A la llave de ${motor} le falta permiso${dicho ? `: ${dicho}` : '.'} Dale los de Text to Speech y Voices, o crea otra.`,
  llaveMala: (motor: string, dicho: string) =>
    `${motor} no aceptó la llave${dicho ? `: ${dicho}` : '.'} Revísala en Opciones → Voz.`,
  sinSaldo: (dicho: string) =>
    `Fish Audio no tiene saldo para esta llave${dicho ? `: ${dicho}` : '.'} Lo gratis de S2.1 Pro era hasta el 30 de noviembre de 2026; después se paga en fish.audio. Mientras, pide la voz al usuario.`,
  sinCreditos: (dicho: string) =>
    `ElevenLabs se quedó sin créditos este mes, o tu plan no deja hacer esto${dicho ? `: ${dicho}` : '.'} Mientras, pide la voz al usuario.`,
  sinEsaVoz: (motor: string, dicho: string) =>
    `${motor} no tiene esa voz${dicho ? `: ${dicho}` : '.'} Mira las que hay con la herramienta voces.`,
  saturado: (motor: string, dicho: string) =>
    `${motor} está saturado o llegaste a su límite${dicho ? `: ${dicho}` : '.'} Prueba en un rato.`,
  respondio: (motor: string, estado: number, dicho: string) =>
    `${motor} respondió ${estado}${dicho ? `: ${dicho}` : '.'}`,
  // voz/index.ts
  bienvenida:
    'AI Studio te pide aceptar sus términos la primera vez. Pulsa «Conectar con Google» (Opciones → Voz) y acéptalos en la ventana que se abre: se cierra sola al terminar.',
  noAbrio: (navegador: string) => `${navegador} no abrió.`,
  edgeSinRespuesta: 'Edge no respondió al comando.',
  edgeCerrado: 'Edge se cerró.',
  sinSesion: 'AI Studio ya no tiene tu sesión de Google. Conecta tu cuenta otra vez (Opciones → Voz).',
  noEstaEnStudio: (voz: string, puesta: string) =>
    `AI Studio no tiene la voz «${voz}» (quedó «${puesta}»). Mira las que hay con la herramienta voces.`,
  noEntraste: (navegador: string) => `No entraste con Google en ${navegador}. Vuelve a intentarlo.`,
  sesionSinGuardar: (navegador: string) => `${navegador} no guardó la sesión de Google. Vuelve a intentarlo.`,
  studioNoAbrio: 'AI Studio no abrió con tu cuenta de Google.',
  noGenero: (estado: number, avisos: string) =>
    `AI Studio no generó la voz (${estado}${avisos ? `: ${avisos}` : ''}). Si es la cuota del día, pide la voz al usuario.`,
  cortada: (corte: string) =>
    `AI Studio cortó la voz a medias (${corte}). Vuelve a pedirla una vez; si se repite, pide la voz al usuario.`,
  sinAudio: (avisos: string) => `AI Studio no dio el audio${avisos ? `: ${avisos}` : ''}.`,
  noBajo: 'El WAV de AI Studio no bajó.',
  // voz/index.ts: lo que solo lee la persona
  ocupado: 'Hermit está generando una voz. Espera a que termine.',
  sinCuenta: 'Sin cuenta de Google conectada.',
  pideFrase: 'Escribe una frase y elige una voz.',
  sinConectar: 'Esa voz aún no está conectada.',
  limiteDeHoy:
    'AI Studio llegó al límite de hoy con tu cuenta. Oye su muestra (sin tu frase) o prueba una voz de otro motor.',
  sigueGenerando: 'Sigue generándose: vuelve a pulsar en un momento.',
  pruebaPerdida: 'Ya no está: vuelve a probarla.',
  faltaVoz: 'Falta la voz.',
  faltaGrabacion: 'Elige una grabación de tu voz.',
  grabacionGrande: 'La grabación pesa más de 25 MB: con un minuto basta.'
}
