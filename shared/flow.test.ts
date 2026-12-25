import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  A_LA_VEZ,
  creditosDe,
  descansoNuevo,
  descansoVids,
  elegirCuenta,
  esFalloDeNavegador,
  esRechazoDeContenido,
  esVids,
  FALLO_LECTURA,
  espacioEntrePedidos,
  gastoDeRechazo,
  IMAGEN_CHATGPT,
  imagenPosible,
  INGREDIENTES_VIDS,
  lineaClips,
  lineaImagenes,
  MODELO_VIDS,
  MODELOS_VIDEO,
  motivoDeDescanso,
  motivoDeVids,
  notaPagina,
  OPCIONES_CLIPS,
  precioClip,
  RECHAZOS_PARA_BLOQUEAR,
  RECUERDA_RECHAZO,
  saldoDe,
  saldoDeRpc,
  saldoVigente,
  SEGUNDOS_VIDS,
  tipoDeArchivo,
  type UsoCuenta
} from './flow.ts'
import { ponerIdioma } from './idioma.ts'

test('cada pedido va a la cuenta libre que lleva más sin generar', () => {
  const cuentas: UsoCuenta[] = [
    { correo: 'a', ocupada: false, usada: 300 },
    { correo: 'b', ocupada: false, usada: 100 },
    { correo: 'c', ocupada: true, usada: 0 }
  ]
  assert.equal(elegirCuenta(cuentas, 'video', 1000), 'b')
  // La que ya lo probó y no pudo, no otra vez.
  assert.equal(elegirCuenta(cuentas, 'video', 1000, ['b']), 'a')
  // Solo queda la ocupada: espera su turno.
  assert.equal(elegirCuenta(cuentas, 'video', 1000, ['a', 'b']), 'esperar')
  assert.equal(elegirCuenta(cuentas, 'video', 1000, ['a', 'b', 'c']), 'ninguna')
})

test('elegirCuenta da prioridad a la cuenta preferida si está libre y disponible', () => {
  const cuentas: UsoCuenta[] = [
    { correo: 'a', ocupada: false, usada: 100 },
    { correo: 'b', ocupada: false, usada: 200 },
    { correo: 'c', ocupada: false, usada: 300 }
  ]
  // Aunque 'c' tenga más 'usada', si es preferida se elige directamente
  assert.equal(elegirCuenta(cuentas, 'video', 1000, [], 'c'), 'c')
  // Si la preferida está ocupada, espera a que se desocupe
  const conOcupada: UsoCuenta[] = [
    { correo: 'a', ocupada: false, usada: 100 },
    { correo: 'c', ocupada: true, usada: 300 }
  ]
  assert.equal(elegirCuenta(conOcupada, 'video', 1000, [], 'c'), 'esperar')
  // Si la preferida ya falló en este pedido (probadas), rota a la siguiente cuenta libre
  assert.equal(elegirCuenta(cuentas, 'video', 1000, ['c'], 'c'), 'a')
})

test('sin créditos una cuenta descansa de videos pero sigue con imágenes, y vuelve al acabar su descanso', () => {
  const cuentas: UsoCuenta[] = [
    { correo: 'a', ocupada: false, usada: 0, descansa: { hasta: 5000, motivo: 'creditos' } }
  ]
  assert.equal(elegirCuenta(cuentas, 'video', 1000), 'ninguna')
  assert.equal(elegirCuenta(cuentas, 'imagen', 1000), 'a')
  assert.equal(elegirCuenta(cuentas, 'video', 5000), 'a')
  const frenada: UsoCuenta[] = [{ correo: 'a', ocupada: false, usada: 0, descansa: { hasta: 5000, motivo: 'frenada' } }]
  assert.equal(elegirCuenta(frenada, 'imagen', 1000), 'ninguna')
})

test('el motivo del descanso sale del saldo medido y de la sesión; lo demás es un fallo de la página', () => {
  // Sin sesión y sin saldo leído: la página falló antes de enviar el pedido — minutos, no una frenada de Google.
  assert.equal(motivoDeDescanso('video', false, null), 'navegador')
  assert.equal(motivoDeDescanso('imagen', false, null), 'navegador')
  // Con el saldo ya leído, si no le llega para el video más barato sí descansa por créditos (las imágenes siguen).
  assert.equal(motivoDeDescanso('video', false, { creditos: 0, piso: false }), 'creditos')
  assert.equal(motivoDeDescanso('video', false, { creditos: 5, piso: false }), 'creditos')
  assert.equal(motivoDeDescanso('video', false, { creditos: 7, piso: false }), 'creditos')
  assert.equal(motivoDeDescanso('video', false, { creditos: 8, piso: false }), 'navegador')
  assert.equal(motivoDeDescanso('video', false, { creditos: 40, piso: false }), 'navegador')
  // Un `piso` es una estimación («al menos esto»), no una lectura: no manda a esperar la recarga.
  assert.equal(motivoDeDescanso('video', false, { creditos: 0, piso: true }), 'navegador')
  // Las imágenes no gastan: con el saldo bajo tampoco es motivo de créditos.
  assert.equal(motivoDeDescanso('imagen', false, { creditos: 0, piso: false }), 'navegador')
  // Si Flow acabó en la de entrar, se perdió la sesión: ese es el motivo, por encima de cualquier otro.
  assert.equal(motivoDeDescanso('video', true, { creditos: 0, piso: false }), 'sesion')
  assert.equal(motivoDeDescanso('imagen', true, null), 'sesion')
})

test('el costo se lee del panel de Flow en cualquier idioma', () => {
  assert.equal(creditosDe('Veo 3.1 - Lite\nx1\nx2\nLa generación usará 10 créditos'), 10)
  assert.equal(creditosDe('x1\nThis generation will use 100 credits'), 100)
  assert.equal(creditosDe('La generación usará 0 créditos'), 0)
  // En el español de España, Flow los llama puntos.
  assert.equal(creditosDe('Veo 3.1 - Lite\nx1\nx4\nLa generación consumirá 10 puntos'), 10)
})

test('sin costo escrito no hay número: así no se genera a ciegas', () => {
  assert.equal(creditosDe('Veo 3.1 - Lite\nx1\nx2'), null)
  assert.equal(creditosDe('Créditos de Google Flow'), null)
})

test('las imágenes usan lo elegido si está conectado y, si no, lo que haya', () => {
  const ambos = { chatgpt: true, google: true }
  assert.equal(imagenPosible('Nano Banana Pro', ambos), 'Nano Banana Pro')
  assert.equal(imagenPosible(IMAGEN_CHATGPT, ambos), IMAGEN_CHATGPT)
  assert.equal(imagenPosible('', ambos), IMAGEN_CHATGPT)
  assert.equal(imagenPosible(IMAGEN_CHATGPT, { chatgpt: false, google: true }), 'Nano Banana 2.1')
  assert.equal(imagenPosible('Nano Banana Pro', { chatgpt: true, google: false }), IMAGEN_CHATGPT)
  assert.equal(imagenPosible('', { chatgpt: false, google: false }), '')
})

test('la línea Imágenes dice con qué generar y sin elección no sale', () => {
  assert.match(
    lineaImagenes('Nano Banana Pro'),
    /^Imágenes: genéralas en Google Flow con Nano Banana Pro, no con ChatGPT/
  )
  assert.match(lineaImagenes(IMAGEN_CHATGPT), /^Imágenes: con ChatGPT/)
  assert.equal(lineaImagenes(''), '')
})

test('lo que baja se reconoce por sus bytes, no por el nombre', () => {
  assert.equal(tipoDeArchivo(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])), 'imagen')
  assert.equal(tipoDeArchivo(Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70])), 'video')
  assert.equal(tipoDeArchivo(new TextEncoder().encode('<!doctype html>')), null)
})

test('lo que le queda a una cuenta se lee de su menú, con la hora en que se renueva', () => {
  const ahora = new Date(2026, 10, 3, 15, 0).getTime()
  const latino = saldoDe(
    'Agencia DK\nCambiar de cuenta\nmovie_filter_auto\n20 créditos de Google Flow\nLos créditos se actualizan todos los días a la(s) 12:02 p.m.\nActualizar',
    ahora
  )
  assert.deepEqual(latino, { creditos: 20, renueva: new Date(2026, 10, 4, 12, 2).getTime() })
  const espana = saldoDe(
    'movie_filter_auto\n50 puntos de Google Flow\nLos puntos se actualizan a diario a las 17:11\nActualizar',
    ahora
  )
  assert.deepEqual(espana, { creditos: 50, renueva: new Date(2026, 10, 3, 17, 11).getTime() })
  assert.equal(
    saldoDe('1,000 credits\nYour credits refresh daily at 12:30 AM', ahora)?.renueva,
    new Date(2026, 10, 4, 0, 30).getTime()
  )
  // En inglés, Flow escribe el producto entre el número y «credits» («50 Google Flow credits»).
  assert.deepEqual(
    saldoDe('movie_filter_auto\n50 Google Flow credits\nCredits refresh daily at 12:54 PM\nActualizar', ahora),
    { creditos: 50, renueva: new Date(2026, 10, 4, 12, 54).getTime() }
  )
  // En portugués y francés, las mismas estructuras con sus palabras.
  assert.deepEqual(
    saldoDe('movie_filter_auto\n50 créditos do Google Flow\nOs créditos são atualizados diariamente às 18:30', ahora),
    { creditos: 50, renueva: new Date(2026, 10, 3, 18, 30).getTime() }
  )
  assert.deepEqual(saldoDe('movie_filter_auto\n50 crédits Google Flow\nLes crédits sont renouvelés à 20 h 15', ahora), {
    creditos: 50,
    renueva: new Date(2026, 10, 3, 20, 15).getTime()
  })
  assert.deepEqual(saldoDe('1.000 créditos de Google Flow\nSe renuevan el 5 de diciembre', ahora), { creditos: 1000 })
  // Sin gastar aún, Flow dice la hora de ahora: no es cuándo se renuevan.
  assert.deepEqual(saldoDe('50 puntos de Google Flow\nLos puntos se actualizan a diario a las 15:00', ahora), {
    creditos: 50
  })
  assert.equal(saldoDe('Créditos de Google Flow', ahora), null)
  // «12 videos · 50 credits» no es un saldo: su número es de videos.
  assert.deepEqual(
    saldoDe('movie_filter_auto\n12 videos · 50 credits\nLos créditos se actualizan a diario a las 18:00', ahora),
    { creditos: 50, renueva: new Date(2026, 10, 3, 18, 0).getTime() }
  )
})

test('una cuenta con más que los 50 de cada día suma sus créditos de IA, que Flow gasta cuando se acaban los de Flow', () => {
  const ahora = new Date(2026, 10, 3, 15, 0).getTime()
  const manana = new Date(2026, 10, 4, 12, 2).getTime()
  const deIA = '120 créditos de IA\nSe usan cuando te quedas sin créditos de Google Flow'
  // Gratis, con créditos de IA comprados: los dos renglones. Los de cada día se renuevan; los de IA, no.
  assert.deepEqual(
    saldoDe(
      `movie_filter_auto\n50 créditos de Google Flow\nLos créditos se actualizan todos los días a la(s) 12:02 p.m.\n${deIA}`,
      ahora
    ),
    { creditos: 170, renueva: manana }
  )
  // Sin los de cada día, sigue pudiendo con los de IA.
  assert.deepEqual(
    saldoDe(
      `movie_filter_auto\n0 créditos de Google Flow\nLos créditos se actualizan todos los días a la(s) 12:02 p.m.\n${deIA}`,
      ahora
    ),
    { creditos: 120, renueva: manana }
  )
  // Los miles van con coma, punto o espacio según el idioma.
  assert.deepEqual(saldoDe(`movie_filter_auto\n1,000 créditos de Google Flow\n${deIA}`, ahora), { creditos: 1120 })
  assert.deepEqual(saldoDe('12.500 puntos de IA', ahora), { creditos: 12500 })
  assert.deepEqual(saldoDe('1 000 crédits Google Flow\n1 crédit d’IA', ahora), { creditos: 1001 })
  // En inglés la palabra no va pegada al número.
  const ingles = saldoDe(
    "movie_filter_auto\n50 Google Flow credits\nCredits refresh daily at 12:02 PM\n1,200 AI credits\nUsed when you're out of Google Flow credits",
    ahora
  )
  assert.deepEqual(ingles, { creditos: 1250, renueva: manana })
  assert.deepEqual(saldoDe('25,000 AI credits', ahora), { creditos: 25000 })
})

test('una cuenta de pago dice cuándo vuelven los de su plan, no cuándo vuelve a tener: los 50 de cada día le llegan antes', () => {
  const ahora = new Date(2026, 10, 27, 0, 29).getTime()
  const el24 = new Date(2026, 11, 24, 15, 55).getTime()
  // Leído de una cuenta Plus (50 al día y 200 al mes, en un solo número), en el español de España.
  const plus = 'movie_filter_auto\n238 puntos de Google Flow\nSe restablece el 24 dic a las 15:55'
  assert.deepEqual(saldoDe(plus, ahora), { creditos: 238, delMes: el24 })
  // Sin `renueva`, sin créditos descansa lo de siempre y vuelve a probar: no espera a su fecha.
  assert.equal(
    descansoNuevo('creditos', ahora, undefined, saldoDe(plus, ahora)?.renueva).hasta,
    ahora + 3 * 60 * 60_000
  )
  // En los demás idiomas, como lo escribe Flow en cada uno.
  assert.deepEqual(
    saldoDe('238 créditos de Google Flow\nSe restablece el 24 dic a la(s) 3:55 p.m.\n120 créditos de IA', ahora),
    { creditos: 358, delMes: el24 }
  )
  assert.deepEqual(saldoDe('238 Google Flow credits\nResets Dec 24 at 3:55 PM', ahora), { creditos: 238, delMes: el24 })
  assert.deepEqual(saldoDe('238 créditos do Google Flow\nRedefinição do limite de uso: 24 de dez., 15:55', ahora), {
    creditos: 238,
    delMes: el24
  })
  assert.deepEqual(saldoDe('238 crédits Google Flow\nRéinitialisation le 24 déc. à 15:55', ahora), {
    creditos: 238,
    delMes: el24
  })
  // El día entero («4 dic» no es el 24), y en enero ya es el año que viene.
  assert.equal(
    saldoDe('9 puntos de Google Flow\nSe restablece el 4 dic a las 9:05', ahora)?.delMes,
    new Date(2026, 11, 4, 9, 5).getTime()
  )
  assert.equal(
    saldoDe('9 puntos de Google Flow\nSe restablece el 24 ene a las 15:55', new Date(2026, 11, 28).getTime())?.delMes,
    new Date(2027, 0, 24, 15, 55).getTime()
  )
  // Una fecha que ya pasó (la página se quedó vieja) no dice cuándo.
  assert.deepEqual(saldoDe('9 puntos de Google Flow\nSe restablece el 27 nov a las 0:10', ahora), { creditos: 9 })
})

test('el saldo también viene en la llamada nzlxg que Flow hace al cargar, sin mirar el menú', () => {
  const ahora = new Date(2026, 10, 28, 12, 0).getTime()
  // El cuerpo real de la respuesta (batchexecute): `)]}'`, su largo y el sobre con el JSON dentro de un string.
  const cuerpo = `)}]'\n\n145\n[["wrb.fr","nzlxg","[50,3,8,1,null,50,[1795909022,824772000]]",null,null,null,"generic"],["di",239],["af.httprm",239,"2895899698145943141",41]]\n25\n[["e",4,null,null,181]]`
  assert.deepEqual(saldoDeRpc(cuerpo, ahora), { creditos: 50, renueva: 1795909022824 })
  // Sin el RPC o con otro contenido: null, y quien llama cae al menú.
  assert.equal(saldoDeRpc(')]}\'\n\n[["wrb.fr","otro","[1]",null,null,null,"generic"]]', ahora), null)
  assert.equal(saldoDeRpc('', ahora), null)
  // Una renovación ya pasada no se reporta: el saldo vale hasta la próxima lectura.
  const pasado = `[["wrb.fr","nzlxg","[50,3,8,1,null,50,[1000,0]]",null,null,null,"generic"]]`
  assert.deepEqual(saldoDeRpc(pasado, ahora), { creditos: 50 })
})

test('pasada la hora de renovación el saldo no vale: cuenta su piso (lo más que se le vio), nunca cero', () => {
  const ahora = 1_000_000
  // Sin leer: nada que contar.
  assert.equal(saldoVigente(undefined, ahora), null)
  // Leído y aún sin renovar: el número tal cual.
  assert.deepEqual(saldoVigente({ creditos: 30, renueva: ahora + 60_000, maximo: 50 }, ahora), {
    creditos: 30,
    piso: false
  })
  assert.deepEqual(saldoVigente({ creditos: 30, maximo: 50 }, ahora), { creditos: 30, piso: false })
  // Ya renovada: Flow repuso y no acumula, así que no puede quedar por debajo de lo más que se le vio.
  assert.deepEqual(saldoVigente({ creditos: 0, renueva: ahora - 1, maximo: 50 }, ahora), { creditos: 50, piso: true })
  assert.deepEqual(saldoVigente({ creditos: 20, renueva: ahora, maximo: 50 }, ahora), { creditos: 50, piso: true })
  // Sin habérsele visto más que lo que dice ahora, ese es su piso.
  assert.deepEqual(saldoVigente({ creditos: 20, renueva: ahora - 1 }, ahora), { creditos: 20, piso: true })
})

test('el ritmo deja aire entre pedidos y va de uno en uno tras una frenada', () => {
  assert.equal(A_LA_VEZ, 2)
  assert.equal(espacioEntrePedidos(false, 0), 15_000)
  assert.equal(espacioEntrePedidos(false, 1), 30_000)
  assert.equal(espacioEntrePedidos(true, 0), 60_000)
})

test('una frenada seguida descansa el doble, hasta 8 h; sin créditos, hasta su renovación', () => {
  const ahora = 1_000_000
  const primera = descansoNuevo('frenada', ahora)
  assert.deepEqual(primera, { hasta: ahora + 30 * 60_000, motivo: 'frenada', veces: 1 })
  const segunda = descansoNuevo('frenada', ahora + 60 * 60_000, primera)
  assert.deepEqual(segunda, { hasta: ahora + 60 * 60_000 + 60 * 60_000, motivo: 'frenada', veces: 2 })
  // Pasado su recuerdo, vuelve a contar desde uno.
  assert.equal(descansoNuevo('frenada', ahora + 10 * 60 * 60_000, segunda).veces, 1)
  // Sin créditos, hasta que se renueven si se sabe cuándo.
  assert.deepEqual(descansoNuevo('creditos', ahora, undefined, ahora + 5 * 60 * 60_000), {
    hasta: ahora + 5 * 60 * 60_000,
    motivo: 'creditos'
  })
})

test('el descanso guarda lo que dijo Flow, para enseñarlo sin afirmarlo a ciegas', () => {
  const ahora = 1_000_000
  assert.equal(
    descansoNuevo('frenada', ahora, undefined, undefined, 'Notamos actividad inusual').dicho,
    'Notamos actividad inusual'
  )
  // Sin mensaje no se inventa nada, y uno enorme no engorda el archivo.
  assert.equal(descansoNuevo('frenada', ahora).dicho, undefined)
  assert.equal(descansoNuevo('navegador', ahora, undefined, undefined, 'x'.repeat(500)).dicho?.length, 300)
})

test('un fallo de la página no se confunde con una frenada de Google', () => {
  assert.ok(esFalloDeNavegador('locator.click: Timeout 10000ms exceeded.'))
  assert.ok(esFalloDeNavegador('page.goto: net::ERR_CONNECTION_REFUSED at https://labs.google/fx/tools/flow'))
  assert.ok(esFalloDeNavegador('Target page, context or browser has been closed'))
  assert.ok(esFalloDeNavegador('Execution context was destroyed, most likely because of a navigation'))
  assert.ok(esFalloDeNavegador('Protocol error (Target.activateTarget): Target closed'))
  assert.ok(esFalloDeNavegador('locator.waitFor: TimeoutError: waiting for locator(...)'))
  assert.ok(!esFalloDeNavegador('Flow no empezó a generar: notamos actividad inusual'))
  assert.ok(!esFalloDeNavegador('No se pudo generar el audio. Prueba con otra imagen.'))
  assert.ok(!esFalloDeNavegador('Flow dijo que cuesta 600 créditos y el tope es 100.'))
})

test('un rechazo por contenido no es de la cuenta: no gasta y se deja tras tres', () => {
  // Sin gastar y sin frenada: es de lo que se le pide (derechos, política), y no se pasa a otra cuenta.
  assert.ok(esRechazoDeContenido(false, 0))
  // Con frenada, si gastó, o si no se supo: eso no es del clip, lo decide la cuenta o el usuario.
  assert.ok(!esRechazoDeContenido(true, 0))
  assert.ok(!esRechazoDeContenido(false, 10))
  assert.ok(!esRechazoDeContenido(false, null))
  assert.equal(RECHAZOS_PARA_BLOQUEAR, 3)
  assert.equal(RECUERDA_RECHAZO, 6 * 60 * 60_000)
})

test('un fallo técnico de la generación no es un rechazo por contenido', async () => {
  const { esFalloTecnico } = await import('./flow.ts')
  // Los de Veo que no pudo producir: audio, vídeo, imagen.
  assert.ok(esFalloTecnico('Flow no lo generó: No se pudo generar el audio. Prueba con otra imagen.'))
  assert.ok(esFalloTecnico('Flow no lo generó: No se pudo generar el vídeo.'))
  assert.ok(esFalloTecnico("Flow no lo generó: Couldn't generate the video."))
  // Una política de contenido habla de políticas o contenido, no de «no se pudo generar».
  assert.ok(!esFalloTecnico('Flow no lo generó: Este contenido infringe nuestras políticas.'))
  assert.ok(!esFalloTecnico('Flow rechazó el pedido: solicitud no permitida por derechos de autor'))
  assert.ok(!esFalloTecnico('locator.click: Timeout 10000ms exceeded.'))
})

test('por qué no se leyó un saldo y lo que cuesta un clip se dicen en el idioma de ahora', (t) => {
  t.after(() => ponerIdioma('es-419'))
  assert.equal(FALLO_LECTURA.flow, 'Flow no mostró los créditos')
  ponerIdioma('en')
  assert.equal(FALLO_LECTURA.flow, 'Flow didn’t show the credits')
  assert.equal(precioClip(OPCIONES_CLIPS['Veo 3.1 - Lite']), '10 credits')
  // Lo que lee el agente no cambia: la línea del primer mensaje y la nota de la página.
  assert.match(lineaClips('Veo 3.1 - Lite'), /^Clips: genéralos en Google Flow con Veo 3\.1 - Lite, 10 créditos/)
  const nav = { motivo: 'navegador' as const }
  assert.match(notaPagina([nav, nav]), /^ Todas fallaron en la página de Flow/)
})

test('un fallo del navegador descansa unos minutos y no escala como una frenada', () => {
  const ahora = 1_000_000
  assert.deepEqual(descansoNuevo('navegador', ahora), { hasta: ahora + 5 * 60_000, motivo: 'navegador' })
  // Repetido sigue siendo el tiempo fijo, no el doble.
  assert.deepEqual(descansoNuevo('navegador', ahora + 60_000), {
    hasta: ahora + 60_000 + 5 * 60_000,
    motivo: 'navegador'
  })
})

test('lo que gastó un rechazo se mide con el saldo de antes y el de después', () => {
  assert.equal(gastoDeRechazo({ creditos: 30 }, { creditos: 24 }), 6)
  assert.equal(gastoDeRechazo({ creditos: 30 }, { creditos: 30 }), 0)
  // Subió: se renovó en medio, no se sabe.
  assert.equal(gastoDeRechazo({ creditos: 30 }, { creditos: 50 }), null)
  assert.equal(gastoDeRechazo(null, { creditos: 24 }), null)
})

test('la espera tras una lectura fallida crece al doble y topa', async () => {
  const { esperaDeLectura, LECTURA_ESPERA, LECTURA_ESPERA_MAX } = await import('./flow.ts')
  assert.equal(esperaDeLectura(1), LECTURA_ESPERA)
  assert.equal(esperaDeLectura(2), LECTURA_ESPERA * 2)
  assert.equal(esperaDeLectura(3), LECTURA_ESPERA * 4)
  assert.equal(esperaDeLectura(50), LECTURA_ESPERA_MAX)
  assert.equal(esperaDeLectura(0), LECTURA_ESPERA)
})

test('cada fallo de lectura tiene su texto para el usuario', async () => {
  assert.deepEqual(Object.keys(FALLO_LECTURA).sort(), ['flow', 'navegador', 'sesion'])
})

test('la línea Clips dice el modelo, la resolución y lo que cuesta; sin elección no sale', () => {
  assert.match(
    lineaClips('Omni 1.2 Flash · 720p'),
    /^Clips: genéralos en Google Flow con Omni 1\.2 Flash en 720p, 24 créditos cada uno/
  )
  assert.match(
    lineaClips('Veo 3.1 - Lite'),
    /^Clips: genéralos en Google Flow con Veo 3\.1 - Lite, 10 créditos cada uno/
  )
  assert.equal(lineaClips(''), '')
})

test('AVISO_FRENADA detecta actividad inusual, uso inusual y rate limits de Google Flow', async () => {
  const { AVISO_FRENADA } = await import('./flow.ts')
  assert.ok(AVISO_FRENADA.test('Notamos actividad inusual en tu cuenta'))
  assert.ok(AVISO_FRENADA.test('Uso inusual detectado'))
  assert.ok(AVISO_FRENADA.test('We noticed unusual activity'))
  assert.ok(AVISO_FRENADA.test('Has enviado demasiadas solicitudes'))
  assert.ok(AVISO_FRENADA.test('Too many requests, try again later'))
  assert.ok(AVISO_FRENADA.test('Requesting generations too quickly'))
  assert.ok(AVISO_FRENADA.test('Rate limit exceeded'))
  assert.ok(!AVISO_FRENADA.test('El video se generó correctamente'))
})

test('la nota de página solo sale cuando todas las cuentas descansan por el navegador', () => {
  const nav = { motivo: 'navegador' as const }
  const frenada = { motivo: 'frenada' as const }
  const creditos = { motivo: 'creditos' as const }
  // Varias cuentas y todas por la página: se dice que el problema es Flow, no las cuentas.
  assert.match(notaPagina([nav, nav, nav]), /Flow haya cambiado su interfaz/)
  // Una sola cuenta: puede ser su navegador, no se afirma.
  assert.equal(notaPagina([nav]), '')
  // Si alguna descansó por otra causa (frenada, créditos), la lista ya lo explica.
  assert.equal(notaPagina([nav, frenada]), '')
  assert.equal(notaPagina([nav, creditos]), '')
  assert.equal(notaPagina([]), '')
})

test('Google Vids es un modelo de video más: va en el menú Clips sin créditos ni tope, y su línea lo dice', () => {
  assert.ok(MODELOS_VIDEO.includes(MODELO_VIDS) && esVids(MODELO_VIDS))
  assert.ok(!esVids('Veo 3.1 - Lite'))
  assert.match(lineaClips(MODELO_VIDS), /^Clips: genéralos en Google Vids .*modelo "Google Vids · Omni"/)
  assert.doesNotMatch(lineaClips(MODELO_VIDS), /tope/)
  assert.equal(precioClip(OPCIONES_CLIPS[MODELO_VIDS]), 'cupo de Vids, sin créditos')
  assert.equal(precioClip(OPCIONES_CLIPS['Veo 3.1 - Lite']), '10 créditos')
  assert.deepEqual(SEGUNDOS_VIDS, { min: 3, max: 15, porDefecto: 8 })
  assert.equal(INGREDIENTES_VIDS, 3)
})

test('el aviso de Vids dice si se acabó su cupo del mes o si pide esperar un minuto', () => {
  // Los textos de su página (23 de noviembre de 2026), en español y en inglés.
  assert.equal(motivoDeVids('Has alcanzado el límite de vídeos que puedes generar en Vids.'), 'creditos')
  assert.equal(motivoDeVids("You've reached your limit for videos you can generate in Vids."), 'creditos')
  assert.equal(
    motivoDeVids(
      'Has alcanzado un límite provisional de generación de vídeos. Espera un minuto y vuelve a intentarlo.'
    ),
    'frenada'
  )
  assert.equal(motivoDeVids('You reached a temporary video generation limit. Wait a minute and try again.'), 'frenada')
  assert.equal(motivoDeVids('No se ha podido generar el vídeo. Inténtalo de nuevo.'), null)
})

test('sin cupo de Vids la cuenta descansa de Vids hasta el día 1; su frenada, dos minutos', () => {
  const ahora = Date.UTC(2026, 10, 23, 18)
  assert.deepEqual(descansoVids('creditos', ahora), { hasta: Date.UTC(2026, 11, 1, 8), motivo: 'creditos' })
  // En diciembre pasa al año siguiente.
  assert.equal(descansoVids('creditos', Date.UTC(2026, 11, 31)).hasta, Date.UTC(2027, 0, 1, 8))
  assert.deepEqual(descansoVids('frenada', ahora), { hasta: ahora + 2 * 60_000, motivo: 'frenada' })
})
