# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2027-01-02.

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
- La licencia es la Apache 2.0 a secas, también dentro de los instaladores (#794).
- Voz en inglés (#796): se transcribe y se mide cada palabra con su propio modelo, y se elige en Opciones y en el dictado
  (ADR 0007).
- Los estilos de video se revisaron mirando los videos terminados y se corrigieron (#797, #798, #802): subtítulos que se
  leen sobre cualquier fondo, planos que no se paran, y portadas con un solo título. Lo de cada uno está en su PR.
- La voz de AI Studio se descarga otra vez (#804, PR #805), probado con voces reales en la computadora del dueño. La gente
  de Stickman se dibuja de nuevo, con el aspecto `comic` como medida de calidad (#806, PR #807).
- «Historia real», «Datos animados», «Mapas animados» y «Por dentro» son para todos: el dueño aprobó un video terminado de
  cada uno, con voz real (30 de diciembre). Lo que esos videos enseñaron ya está corregido (#808, PR #810).
- El instalador en la computadora del dueño: de la 0.7.8 a la 0.8.0, y de una 0.8.0 a otra, sin perder sus datos. Entre dos
  con el mismo número no llegaban las skills; ahora cada compilación pone las suyas (#811, PR #812).
- La 0.8.0 como cliente nuevo, en español y en inglés (31 de diciembre): empaquetada en Linux y con la casa vacía. Abre en
  el idioma del sistema, sin textos mezclados ni cards del creador. En Windows no se probó como cliente nuevo: su copia
  leería las variables del usuario (`HKCU\Environment`), con las llaves del dueño. Hace falta otra cuenta de Windows.
- Las últimas pruebas en la computadora del dueño (31 de diciembre), todas bien: volver a exportar tras un cambio, 34 s
  (meta: 66); exportar un proyecto real; y cerrar Hermit a media exportación, que avisa, no deja procesos y no estropea
  nada. Enseñaron que en Windows el MP4 no decía sus colores (#816).
- Opciones → Tu equipo enseña solo los estilos de ahora, en palabras simples (#814, PR #813).
- El color al exportar en Windows (#816), el pico de sonido tras el AAC (#352) y los últimos detalles de la interfaz, con la
  onda de un video en mono, que salía a la mitad (#825, PR #826).
- La 0.8.0 está publicada (31 de diciembre): `main` en `a068edde` (PR #821) y `venta`, creada desde ahí, con los cuatro
  instaladores. Ya la tienen todos.
- La 0.8.1 está publicada (#830, PR #831): en Windows, la 0.8.0 se quedaba medio minuto en «no responde» la primera vez que
  se abría. `main` y `venta` están en `d3f755c0` (PR #832), con la etiqueta `v0.8.1`.
  El dueño la liberó: ya la tienen todos.
- Cuatro aspectos nuevos, ya en `desarrollo`: «mundo» en Datos animados (#837), «cómic» en Historia real (#836), «gigante»
  en Por dentro (#841) y «truco» en Video explicativo (#842, PR #844).
- Los cuatro se probaron con una voz real en la computadora del dueño, que vio los videos y los dio por buenos. Los ocho
  fallos que salieron están corregidos (#847, PR #848).
- Los videos ya no llevan avisos en pantalla (#833), y las etapas se leen como escenas, tablas y fichas (#835).
- El Worker `hermit-licencias` lleva el código de la 0.8.0 y su migración `0015_idioma.sql`. `hermit-redes` no se despliega
  a mano: en la cuenta del dueño también lo sube la propia app (`server/redes/cloudflare.ts`).
- La etiqueta `v0.8.0` está sobre `a068edde`.
- Qué specs están hechas y cuáles no: #15.

## En marcha

La 0.9.0: los cuatro aspectos y sus arreglos están en `desarrollo`; la versión, los cambios y la guía de «Novedades», en
`version/0.9.0`. Los cuatro videos, rehechos en la computadora del dueño con los arreglos, le gustaron (2 de enero). Falta fusionar la
versión, llevarla a `main` y publicarla, cada paso con su permiso; primero, 7 días para quien apoya. Con la 0.9.0 instalada, los videos con voz
real se copian a su Hermit, cada uno con su hilo (`/api/recortes/hilo`): lo pidió el dueño. También falta medir allí cuánto
tarda el primer arranque de la 0.8.1. De las specs solo queda la 16 (#17), aplazada.

## El inglés es de la app

Decisión del dueño (31 de diciembre): los estilos de video se quedan en español y ninguna card de video ofrece otro idioma.
Lo que había preparado para una pieza en inglés sigue en el código (#632, #633, #635, #796), sin probar con un video.

## Espera al dueño

- Probar Ideas en su computadora: buscar un nicho, investigar un canal vertical con Shorts y pedir ideas. Hasta ahora solo
  se probó con respuestas simuladas.
- Probar la Spec 25 con un agente y servicios reales, y renderizar un Stickman desde el Editor.
- Decir qué voces de la prueba le suenan profesionales: con eso se escribe el plan de un motor de voz opcional.
- Renderizar «Stickman» en un Windows de verdad: #784 se probó en Linux, con un disco que no distingue mayúsculas. «Datos
  animados» ya se hizo así.
- Los ejemplos del repo de «Mapas animados» y «Por dentro» llevan datos leídos solo en extractos: se comprueban antes de
  publicarlos.
- Spec 16 (#17), la firma de Windows: aplazada por el dueño (29 de diciembre) hasta tener más comunidad. La licencia ya
  está; sin firma, Windows avisa al instalar. Lo que hace falta para retomarla está en la issue.
- El Diff: la escena del diagrama queda casi quieta. Moverla es tocar su `plantilla/`, que solo cambia con su permiso.
- Hablar en inglés con un agente real: gasta de su plan y se le avisa antes.

## Sigue

1. Publicar la 0.9.0 (`docs/agents/publicacion.md`), comprobar `/version` sin llave en los cuatro sistemas, y fusionar la
   página de venta en su repo (PR #1, en borrador), con la fecha de `TERMINOS` de ese día.
2. La etiqueta `v0.9.0`, que crea el dueño sobre `main`.
3. El plan de las voces opcionales, cuando el dueño diga cuáles le suenan profesionales.

El secreto `HERMIT_TUYO` no se usa, por decisión del dueño: `compilar` solo avisa. Antes de cancelar una comprobación
repetida del mismo commit: sus rojos bloquean la fusión en `main` aunque la otra haya pasado.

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
