# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-29.

## Hecho

- La app entera en español y en inglés (Spec 13, #12), con el instalador, los correos y las páginas de pago. Las pantallas
  que solo abre el creador siguen en español, por decisión del dueño.
- Presentaciones, explicativos y Stickman en inglés: textos, cifras y guía (#632, #633, #635). La portada con IA pide su
  título en el idioma del video (#642). Todo entró con el PR final de `spec/13-estilos-ingles`.
- En ese mismo PR, arreglos de fallos que había en español: cifras que cambiaban en los explicativos (#637), los tiempos y
  los subtítulos de Stickman (#639), y la entrega de un artículo (#644) y de una publicación de Facebook (#646), que no
  salía.
- El Diff: una cifra que corre acaba tal como se escribió (#654).
- Pocos estilos y profesionales para ganar en redes (Spec 24, #656): duración de 65 a 90 s, «Historia narrada» rehecha,
  «Novela» en lugar de Frutinovela y Devnovela, y dos estilos nuevos, «Historia real» y «Datos animados». Las fotos y los
  clips de un estilo se cambian desde el Editor. Exportar ya no se cuelga con FFmpeg 7, 8 ni 9 (#675).
- El hilo respeta y recuerda lo elegido en los selectores (Spec 25, #688, PR #701): se repite cuando la sesión del agente
  se cambia o se resume, las herramientas de voz, imágenes y clips lo siguen, y cada card ofrece solo lo que su estilo
  hace. Imágenes, publicaciones, artículos y presentaciones tienen su propia guía (`skills/guias/`). «Renderizar» de
  Stickman vuelve a funcionar, también con los shorts de antes.
- Ideas también para video corto (Spec 27, #705, PR #749): YouTube Shorts entre las redes de un canal vertical, la meta de
  ganar por vistas, y «Buscar un nicho», que compara varios con lo que midió. Sigue siendo solo del creador.
- Cada estilo de video hace piezas únicas y profesionales (Spec 28, #709, PR #773): los datos se comprueban con su fuente,
  avisa si un video se parece a los anteriores, y hay versión larga con capítulos donde su issue la pedía. Política, Crimen
  y Top son nuevos por dentro; Stickman lleva perro y gato, sin conejo, y también hace horizontal. Cada card enseña una
  imagen de su estilo. No se quitó ninguno.
- Exportar: un corte de FFmpeg en Windows ya no se da por bueno (#736) y cancelar no cierra otro programa (#737). La app
  lleva las versiones exactas de `package-lock.json` (#763), y minimizar, maximizar y cerrar funcionan (#769).
- Dos estilos nuevos, «Mapas animados» y «Por dentro» (Spec 26, #702, PR #785), en vertical y horizontal. Lo que repetían
  está en `video-base` (`guion.py`, `entrega.py`, los sonidos y las capas).
- Subtítulos con todos sus signos (#774), «Desenfoque» sin línea gris (#775) ni imagen reflejada en la previa (#783), y una
  exportación que ya no se queda sin fin si FFmpeg se cuelga (#760).
- La previa de «Datos animados» y «Stickman» no se armaba porque dos archivos se distinguían solo en las mayúsculas (#784);
  un test lo vigila en todo el repo. Los proyectos de antes se arreglan al rehacerlos o renderizarlos.
- Paquetes sin fallos de seguridad conocidos en lo que lleva la app (#789). Quedan los de compilar, que piden otra versión
  mayor, y los de las plantillas de video, que piden subir Remotion.
- La comprobación de los cuatro sistemas va en partes y baja de una hora a media (#788, `docs/agents/publicacion.md`).
- La última etiqueta es `v0.8.0-alpha.21`, sobre `0b84630`. Después solo entró #788.
- Qué specs están hechas y cuáles no: #15.

## En marcha

Nada: no hay ramas a medias. Quedan tres specs, y las tres esperan al dueño: 7 (#6), 13 (#12) y 16 (#17).

## Falta para ofrecer el inglés en esos tres estilos

Su card todavía no lo ofrece; de todas, solo «Imágenes con IA» lo hace. Para abrirlo en cada uno se añade
`"idiomas": ["es-419", "en"]` a su card en `cards.json`, después de esto:

- **Los tres:** que el dueño vea una pieza terminada en inglés.
- **Explicativos y Stickman:** además, la voz en inglés. Falta medir cuándo se dice cada palabra; el estudio está en #631.

## Espera al dueño

- Probar Ideas en su computadora: buscar un nicho, investigar un canal vertical con Shorts y pedir ideas. Hasta ahora solo
  se probó con respuestas simuladas.
- Probar la Spec 25 con un agente y servicios reales, y renderizar un Stickman desde el Editor.
- Decir qué voces de la prueba le suenan profesionales: con eso se escribe el plan de un motor de voz opcional.
- Para la voz en inglés: una grabación suya en inglés y el «sí» a descargar el alineador, de unos 360 MB. Con la grabación
  se mide primero si hace falta.
- Un video terminado de «Historia real», «Datos animados», «Mapas animados» y «Por dentro», con voz y material reales:
  hasta ahora se probaron con un tono en lugar de la voz. Con su «sí» a cada uno se quita `soloCreador` de su card. Algunos
  datos de los ejemplos de los dos últimos se leyeron solo en extractos: se comprueban antes de publicarlos.
- Renderizar «Datos animados» y «Stickman» en un Windows de verdad: #784 se probó en Linux, con un disco que no distingue
  mayúsculas.
- Spec 16 (#17), la licencia y la firma de Windows: falta aclarar las condiciones de SignPath.
- SQLite (Spec 7, #6): que corra `npm run medir-datos` en su computadora.
- Antes de una versión para clientes, en su computadora: instalar y abrir Hermit por primera vez en español y en inglés,
  hablar en inglés con un agente real, exportar un video real de cada tipo, medir `npm run medir-exportar -- 2m`
  (meta: 66 s o menos), y cerrar, apagar y actualizar Hermit con algo trabajando.

## Sigue

1. Actualizar Hermit en la computadora del dueño y hacer ahí las pruebas de arriba, cuando él diga.
2. Los primeros videos reales de los estilos de las specs 24, 26 y 28, y lo que salga de ellos.
3. Con la grabación y el «sí» del dueño, la voz en inglés; luego, abrir el inglés en cada estilo y cerrar #12.
4. Antes de desplegar el Worker de `licencias/`, aplicar su migración `0015_idioma.sql` (`docs/agents/publicacion.md`).
5. #352, un pico de sonido al exportar mezclas de golpes secos: decidir si vale la pena.

## Para quien pruebe

- El CI se salta casi todas las pruebas de página, en los cuatro sistemas, porque no encuentran navegador: antes de un PR
  final se corren a mano con `HERMIT_CHROME` puesto. En la Spec 28 una se quedó vieja y el CI no lo enseñó.
- El CI de un PR hacia `desarrollo` corre en 4 sistemas: Ubuntu, Windows y dos Mac. Un trabajo que no consigue máquina de
  Mac se vuelve a pedir solo; aún no se ha visto hacerlo en un caso real. Una prueba que falla de verdad no se repite: se
  arregla. Antes de fusionar se mira también `calidad` (formato). Un PR hacia una rama `spec/...` solo corre Ubuntu; los
  otros tres se piden a mano con `comprobar.yml` sobre su rama.
- Las pruebas con navegador esperan con `ESPERA` (`web/src/navegador-de-prueba.ts`), el único límite. No sirve para medir
  velocidad ni para probar que algo no aparece: eso lleva su propio tope.
- Windows no borra una carpeta hasta que su proceso acaba de salir (`rm` con reintentos), y mientras la borra
  `existsSync` ya dice que no está aunque su carpeta la liste: se espera a que no la liste. Y en Mac «seleccionar todo» es
  `ControlOrMeta+a`. En el Editor, se mide cuando acabó su animación de entrada.
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta, y el de Codex lo arranca Hermit solo si lo encuentra.
