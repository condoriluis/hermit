import assert from 'node:assert/strict'
import test from 'node:test'
import { es as chat } from './textos/chat/es.ts'
import { es as composer } from './textos/composer/es.ts'
import { es as comunidad } from './textos/comunidad/es.ts'
import { es as editor } from './textos/editor/es.ts'
import { es as flow } from './textos/flow/es.ts'
import { es as galerias } from './textos/galerias/es.ts'
import { es as imagenes } from './textos/imagenes/es.ts'
import { es as marco } from './textos/marco/es.ts'
import { es as opciones } from './textos/opciones/es.ts'
import { es as redes } from './textos/redes/es.ts'
import { es as voz } from './textos/voz/es.ts'
import { es as youtube } from './textos/youtube/es.ts'

/** El español que lee la persona (issue 601): el uno en singular, un solo punto y frases enteras. */

type Caso = [dicha: string, esperada: string]
const comparar = (casos: Caso[]) =>
  assert.deepEqual(
    casos.map(([dicha]) => dicha),
    casos.map(([, esperada]) => esperada)
  )

test('en el chat y el compositor, uno va en singular', () => {
  comparar([
    [chat.cambios(1), '1 cambio'],
    [chat.cambios(2), '2 cambios'],
    [chat.creditos(1), '1 crédito'],
    [chat.creditos(0), '0 créditos'],
    [chat.lesQuedaron('Listo', 1), 'Listo. Les quedó 1 crédito a tus cuentas'],
    [chat.lesQuedaron('Listo', 40), 'Listo. Les quedaron 40 créditos a tus cuentas'],
    [chat.vozDeEscenas(1), 'la voz de 1 escena'],
    [chat.vozDeEscenas(3), 'la voz de 3 escenas'],
    [chat.escenas(1), '1 escena'],
    [chat.escenas(3), '3 escenas'],
    [chat.subagentes(1), '1 subagente'],
    [chat.subagentes(3), '3 subagentes'],
    [composer.gasto.creditos(1), '1 crédito'],
    [composer.gasto.creditos(24), '24 créditos'],
    [composer.gasto.creditosDeFlow(1), '1 crédito de Flow'],
    [composer.gasto.creditosDeFlow(24), '24 créditos de Flow'],
    [composer.gasto.tokensLeidos('1'), '1 token leído'],
    [composer.gasto.tokensLeidos('1.2k'), '1.2k tokens leídos'],
    [composer.gasto.tokensEscritos('1'), '1 token escrito'],
    [composer.gasto.tokensEscritos('12'), '12 tokens escritos'],
    [composer.flow.creditos(1), '1 crédito'],
    [composer.flow.creditos(12), '12 créditos'],
    [composer.flow.alMenos(1), 'Al menos 1 crédito'],
    [composer.flow.alMenos(12), 'Al menos 12 créditos'],
    [composer.flow.quedan(1), 'Queda 1 crédito'],
    [composer.flow.quedan(12), 'Quedan 12 créditos'],
    [composer.flow.masCuentas(1), 'Y 1 cuenta más, en Opciones → Google Flow.'],
    [composer.flow.masCuentas(2), 'Y 2 cuentas más, en Opciones → Google Flow.']
  ])
})

test('en Comunidad, el Editor y Google Flow, uno va en singular', () => {
  comparar([
    [comunidad.miembros(1), '<n/> miembro'],
    [comunidad.miembros(20), '<n/> miembros'],
    [comunidad.activos(1), '<n/> activo hoy'],
    [comunidad.activos(0), '<n/> activos hoy'],
    [editor.clips(1), '1 clip'],
    [editor.clips(4), '4 clips'],
    [editor.lineas(1), '1 línea'],
    [editor.lineas(4), '4 líneas'],
    [
      flow.permisoTexto(1),
      'Un video quiere generar un clip de 8 s con <modelo/>. Cuesta 1 crédito y se descuenta de tus cuentas de Google Flow. No se genera nada hasta que lo autorices.'
    ],
    [
      flow.permisoTexto(10),
      'Un video quiere generar un clip de 8 s con <modelo/>. Cuesta 10 créditos y se descuentan de tus cuentas de Google Flow. No se genera nada hasta que lo autorices.'
    ],
    [flow.permisoTodos(1), 'Permitir los clips de este video por 30 min (hasta 1 crédito)'],
    [flow.permisoTodos(80), 'Permitir los clips de este video por 30 min (hasta 80 créditos)'],
    [flow.gasto('1 video', 1, ''), '1 video (1 crédito)'],
    [flow.gasto('2 videos', 20, '3 imágenes'), '2 videos (20 créditos) · 3 imágenes'],
    [flow.minimo(1), 'mínimo 1 crédito'],
    [flow.minimo(50), 'mínimo 50 créditos'],
    [flow.creditos(1), '1 crédito'],
    [flow.creditos(50), '50 créditos'],
    [flow.verOtras(1), 'Ver la otra cuenta'],
    [flow.verOtras(3), 'Ver las otras 3 cuentas'],
    [flow.resumen(1, 1, false, 0), 'Veo y Nano Banana con una cuenta · queda 1 crédito'],
    [flow.resumen(2, 90, false, 1), 'Veo y Nano Banana con 2 cuentas · quedan 90 créditos · generando 1'],
    [flow.resumen(2, 1, true, 0), 'Veo y Nano Banana con 2 cuentas · al menos 1 crédito'],
    [flow.resumen(2, 90, true, 0), 'Veo y Nano Banana con 2 cuentas · al menos 90 créditos'],
    [flow.resumen(2, 0, true, 0), 'Veo y Nano Banana con 2 cuentas · créditos por leer']
  ])
})

test('en el marco y Opciones, uno va en singular', () => {
  const quieto = (n: number) => marco.aviso.loteQuieto(n, 0, 0)
  const { avance, cabecera, lote } = marco
  comparar([
    [quieto(1), 'Ya no trabaja ninguno: 1 terminó o te espera.'],
    [quieto(2), 'Ya no trabaja ninguno: los 2 terminaron o te esperan.'],
    [lote.ayuda('Lote', 1, 0, 0), 'Lote: 1 terminó o espera tu respuesta · 0 trabajando · 0 en espera'],
    [lote.ayuda('Lote', 2, 1, 0), 'Lote: 2 terminaron o esperan tu respuesta · 1 trabajando · 0 en espera'],
    [avance.terminadoAyuda(1), 'Terminado: su etapa está hecha'],
    [avance.terminadoAyuda(5), 'Terminado: sus 5 etapas están hechas'],
    [avance.va('Guion', 'Voz', 0, 1), 'Guion: va en «Voz» · 0 de 1 etapa'],
    [avance.va('Guion', 'Voz', 1, 5), 'Guion: va en «Voz» · 1 de 5 etapas'],
    [avance.esperaDeTi('Guion', 'Voz', 0, 1), 'Guion: espera de ti en «Voz» · 0 de 1 etapa'],
    [avance.esperaDeTi('Guion', 'Voz', 1, 5), 'Guion: espera de ti en «Voz» · 1 de 5 etapas'],
    [cabecera.creditos(1), '1<palabra> crédito</palabra>'],
    [cabecera.creditos(1240), '1240<palabra> créditos</palabra>'],
    [cabecera.creditosNombre(1, 1), 'Google Flow: 1 crédito en 1 cuenta. Abrir opciones'],
    [cabecera.creditosNombre(20, 2), 'Google Flow: 20 créditos en 2 cuentas. Abrir opciones'],
    [opciones.equipo.hilos(1), '1 hilo'],
    [opciones.equipo.hilos(16), '16 hilos'],
    [opciones.equipo.horas(1), 'cerca de 1 h'],
    [opciones.equipo.horas(2), 'unas 2 h'],
    [opciones.equipo.horasYMinutos(1, 10), 'cerca de 1 h 10 min'],
    [opciones.equipo.horasYMinutos(2, 10), 'unas 2 h 10 min'],
    [
      opciones.radar.alVolver(1),
      'Se quita la que tienes ahora y vuelven las de IA y tecnología con que viene Hermit. Lo que ya leyó se queda en el radar.'
    ],
    [
      opciones.radar.alVolver(8),
      'Se quitan las 8 que tienes ahora y vuelven las de IA y tecnología con que viene Hermit. Lo que ya leyeron se queda en el radar.'
    ]
  ])
})

test('en Redes, Voz y YouTube, uno va en singular', () => {
  comparar([
    [redes.hoySalieron(1, 3), 'hoy salió 1 de 3;'],
    [redes.hoySalieron(2, 3), 'hoy salieron 2 de 3;'],
    [redes.hoySalieron(1, 1), 'hoy ya salió;'],
    [redes.hoySalieron(3, 3), 'hoy ya salieron los 3;'],
    [
      redes.sinHuecos(1, false, '3 ene', '4 ene, 10:00'),
      '1 video al día hasta el <b>3 ene</b>. El siguiente sale el 4 ene, 10:00.'
    ],
    [
      redes.sinHuecos(1, true, '3 ene', '4 ene, 10:00'),
      '1 post al día hasta el <b>3 ene</b>. El siguiente sale el 4 ene, 10:00.'
    ],
    [
      redes.sinHuecos(3, false, '3 ene', '4 ene, 10:00'),
      '3 videos al día hasta el <b>3 ene</b>. El siguiente sale el 4 ene, 10:00.'
    ],
    [redes.quedaronSinTexto(1), '1 quedó sin texto: escríbelo a mano.'],
    [redes.quedaronSinTexto(2), '2 quedaron sin texto: escríbelos a mano.'],
    [voz.usos(1, '1'), '1 uso'],
    [voz.usos(2_300_000, '2.3 M'), '2.3 M usos'],
    [voz.leeEnVozAlta(1), 'Lee en voz alta, natural, sin ruido de fondo. 1 s más.'],
    [voz.leeEnVozAlta(12), 'Lee en voz alta, natural, sin ruido de fondo. Unos 12 s más.'],
    [voz.studioListo(1, 0), 'Gemini 3.8 Flash TTS · 1 voz en el menú Voz'],
    [voz.studioListo(30, 0), 'Gemini 3.8 Flash TTS · 30 voces en el menú Voz'],
    [voz.enElMenu(1, 1), '1 voz en el menú Voz, una tuya'],
    [voz.enElMenu(9, 0), '9 voces en el menú Voz'],
    [voz.cuantasDePago(1), '1 pide plan de pago'],
    [voz.cuantasDePago(4), '4 piden plan de pago'],
    [youtube.salieronHoy(1, 3), 'hoy salió 1 de 3;'],
    [youtube.salieronHoy(2, 3), 'hoy salieron 2 de 3;'],
    [youtube.salieronHoy(1, 1), 'hoy ya salió;'],
    [youtube.porSubir(1), '1 pendiente de subir.'],
    [youtube.porSubir(3), '3 pendientes de subir.'],
    [youtube.lote(0, 1, false), 'Horizontales · 0 por revisar · 1 programado'],
    [youtube.lote(1, 3, false), 'Horizontales · 1 por revisar · 3 programados'],
    [youtube.encolados(1), '1 video en cola. Hermit lo sube y YouTube lo publica a su hora.'],
    [youtube.encolados(2), '2 videos en cola. Hermit los sube de uno en uno y YouTube los publica a su hora.'],
    [youtube.vistas(1), '1 vista'],
    [youtube.vistas(20), '20 vistas'],
    [youtube.sobreMediana('2.0', 1), '2.0× la mediana de 1 video de su canal'],
    [youtube.sobreMediana('2.0', 9), '2.0× la mediana de 9 videos de su canal']
  ])
})

test('una hora o un motivo que ya acaba en punto no lleva dos', () => {
  comparar([
    [
      imagenes.pausadaHasta('02:05 p. m.'),
      'Flow pausó la generación. Puedes volver a probar después de las 02:05 p. m.'
    ],
    [imagenes.pausadaHasta('14:05'), 'Flow pausó la generación. Puedes volver a probar después de las 14:05.'],
    [flow.leido('02:05 a.m.'), 'Leído a las 02:05 a.m.'],
    [flow.leido('02:05'), 'Leído a las 02:05.'],
    [
      youtube.analisisDel('3/1/2026, 2:05 p. m.'),
      'Análisis del 3/1/2026, 2:05 p. m. Se leen extractos de subtítulos cuando existen; no se ven completos los videos de referencia.'
    ],
    [
      redes.tokenSinRenovar('Instagram no contestó.'),
      'Instagram no contestó. Se vuelve a intentar sola; si sigue fallando, genera otro token y pégalo con «Cambiar de cuenta».'
    ],
    [
      redes.tokenCaducaPor('3 de enero', 'Instagram no contestó.'),
      'El token caduca el 3 de enero (Instagram no contestó). Genera otro y pégalo con «Cambiar de cuenta».'
    ],
    [galerias.videos.quedan(1, 'Un agente trabaja ahí.'), 'Uno no se borró: Un agente trabaja ahí.'],
    [galerias.videos.quedan(2, 'algo falló'), '2 no se borraron: algo falló.'],
    [youtube.noEliminados(1, 'Está en uso.'), '1 no se pudo eliminar: Está en uso.'],
    [youtube.noEliminado('Está en uso.'), 'No se eliminó: Está en uso. Puedes reintentarlo.']
  ])
})

test('sin motivo, lo que no se borró vale en Windows, Mac y Linux', () => {
  comparar([
    [galerias.videos.quedanSinMotivo, 'un agente trabaja en su carpeta, o tu sistema no lo dejó mover'],
    [
      youtube.noEliminados(1, undefined),
      '1 no se pudo eliminar: sigue pendiente, en uso o tu sistema no lo dejó mover.'
    ],
    [
      youtube.noEliminados(2, undefined),
      '2 no se pudieron eliminar: siguen pendientes, en uso o tu sistema no los dejó mover.'
    ],
    [
      youtube.noEliminado(undefined),
      'No se eliminó: el archivo sigue en uso o tu sistema no lo dejó mover. Puedes reintentarlo.'
    ]
  ])
})
