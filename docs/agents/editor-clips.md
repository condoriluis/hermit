# Editor de clips (frutinovela / videos con `clips`)

Estado real y plan. Revisado en código sobre `desarrollo` (`2b3f468`) contra la auditoría de Spec 15 (#59, comentario en #14). Vale para las cards con `clips: true` (`frutinovela`, `devnovela`), que se arman con `skills/video-base/scripts/unir.py`. No inventar funciones: lo que no esté aquí marcado como hecho, no existe. Las referencias `archivo:línea` son de ese commit.

## Estado actual (base)

- Card de clips: `cards.json` (`frutinovela` y `devnovela`, `clips: true`, salida `out/<estilo>-*.mp4`).
- UI hilo: `web/src/Estudio.tsx` monta `web/src/Editor.tsx` en fase Video; `LineaDeTiempo.tsx` muestra regla, escenas/piezas/audio, cabezal, zoom, scrub con sonido, rango con Shift.
- Modo clips: `Editor.tsx` usa `useRecortes()` (`web/src/RecortesClip.tsx`) cuando `GET /api/recortes` devuelve clips. Modo edición: monitor preview (`MonitorRecortes`) + timeline con recorte.
- Alto de la línea de tiempo (issue 133): un divisor entre el monitor y la línea (su borde de arriba) se arrastra para cambiar el alto; doble clic vuelve al automático, y se recuerda en `localStorage` (`hermit-linea-tiempo`). Sin tocarlo, la línea mide lo que sus filas hasta dejarle al monitor 280 px (la imagen y la barra de transporte entera); ella no baja de la regla, Texto, Video y una fila más. Las cuentas están en `web/src/linea-tiempo-alto.ts`. Si las filas no caben, las pistas se desplazan de arriba abajo dentro de la línea (Shift+rueda, o la rueda sobre los nombres); la regla y las filas Texto y Video se quedan fijas arriba (`position: sticky`) y los nombres de cada pista acompañan a su fila. Arrastrando junto al borde de abajo, o justo bajo las filas fijas, las pistas se desplazan solas (`pasoEnBorde`), igual al soltar un medio del panel que al llevar un audio a otra fila. Cada pista de audio tiene su alto (issue 140): el borde de abajo de su nombre se arrastra entre 44 y 120 px, empieza en 56 y un doble clic la devuelve ahí; se recuerda por fila (`'voz'` o su carril) en `localStorage` (`hermit-pistas-audio`), con las cuentas en `linea-tiempo-alto.ts` (`conAltoDePista`, `leerAltosPistas`). Es una preferencia de la vista, como el divisor: no entra en deshacer. Con la primera pista al máximo, una ventana de 1100×700 aún deja al monitor sus 280 px.
- Reproducción del monitor: `web/src/reproduccion-clips.ts` (sin React, probado en `reproduccion-clips.test.ts`). Dos `<video>` se relevan; el que suena va delante (`apilar`, `z-index` dentro de `.monitor`, que aísla sus capas) y el que sale se retira (`retirar`) en el mismo cuadro del corte o del final de la transición. Delante no puede decidirlo el orden de la página: así se congelaba la imagen (#45). Cada unión llega a su hora, como en `unir.py`: el corte en el cuadro de pantalla más cercano al final del tramo y la transición `tr` antes, sin que los desvíos de un relevo se sumen al siguiente (`deuda`); si alguna unión lleva transición, las demás pasan con un `fade` de `CORTE_SUTIL` (`programaDe`), y los fundidos pintan con los pesos de xfade (`pesos`), con blanco debajo en `fadewhite` (#49). Lo que xfade pinta píxel a píxel va por el lienzo de cada video (`Entorno.lienzo`, `pintarLienzo` en `RecortesClip.tsx`), un `<canvas>` que copia su imagen: `pixelize`, el mosaico de `bloquePixelize` (cada cuadro con el color de su centro); `dissolve`, lo que entra en los píxeles exportados que ya pasaron, vistos como el navegador reduce el MP4 al monitor (`MascaraDisolver`, armada antes de la unión) (#67). En `slide*` los dos se corren enteros y pegados (`translate`); en `circle*` y `radial`, el de encima se ve por una `mask-image` con el borde suave de xfade (`mascaraBorde`): un `radial-gradient` en medias diagonales o un `conic-gradient` que gira, con la rampa `smoothstep` en tramos rectos (#70). Así las 12 transiciones de `unir.py` se ven como en el MP4; la máscara sigue los keyframes del clip, que en el MP4 no la mueven.
- Fuentes de la vista previa (Spec 14): proxies ligeros por clip (`server/proxies.ts`, solo para la vista previa; el export usa la fuente) y tiras de fotogramas armadas con un índice de miniaturas por fuente (`server/tiras.ts`, `web/src/TiraClip.tsx`).
- Modo post (estilos de motor): la previa del monitor es la composición Remotion en vivo (el mismo iframe/marcos/postMessage de `useMonitor`, en `MonitorRecortes` con `motor={m}`); los cambios de `public/edicion.json` se ven al instante y la opción «Motor» del selector se oculta (sería la misma vista). El audio del iframe solo suena si el clip trae audio propio; si no, lo dan las pistas como en el export. En `clips` nada cambia: la previa sigue siendo el montaje de videos.
- Backend: `server/recortes.ts` (`GET/POST /api/recortes`, `/estado`, `/tiras`, `/proxies`, `/rearmar`, `/hilo`, `/timeline`, `/acciones`, y las del panel Medios: `/sonidos`, `/sonido`, `/medio`, `/importar`). Guarda atómico con `guardar()`. `unir.py` aplica `desde/hasta/quita/cortes/transicion` y lo demás de `recortes.json`, recorte por voz (Whisper), subtítulos, TTS por personaje, master de audio, xfade y portada.
- Panel Medios (15.G): `web/src/PanelMedios.tsx`, a la izquierda del monitor (el hueco `medios` de `MonitorRecortes`). Pestañas Proyecto (los audios de `audiosDe` e «Importar», cuerpo crudo a `POST /api/recortes/importar` con el tope de `subirPista`: un audio queda en la lista; un video o una foto entra en el cabezal, 15.I), Imágenes («Mis imágenes», `GET /api/piezas` como `ElegirImagen.tsx`; al añadirla, `POST /api/recortes/medio {origen: 'imagen', id: <ruta>}` la copia por contenido a `imagenes/medio-<sha>.<ext>`, 15.I), Música (la biblioteca, con la lista de `web/src/ListaMusica.tsx` que comparte Opciones), Sonidos (el catálogo de `server/biblioteca-medios.ts`, de solo lectura), Texto (las 4 plantillas y «Subtítulos automáticos») y Transiciones (las 12, soltadas en una unión, con «+» en la unión elegida o en todas). Cada medio se arrastra a la línea (indicador y snap, tipo `application/x-hermit-medio`) o entra con «+» en el cabezal. Plegado, ancho y pestaña se recuerdan en `localStorage` (`hermit-panel-medios`); con la ventana estrecha empieza plegado. Reemplaza el cajón del inspector, el botón «+ Añadir música o audio» y la subida en base64 (`POST /api/recortes/audio`, que ya no existe).
- Copias al proyecto: lo de Música y Sonidos se copia a `audio/medio-<sha256>.<ext>` con `POST /api/recortes/medio` (una copia por contenido; añadir dos veces el mismo usa la misma) y el audio guarda `src` relativo, así el proyecto se mueve entero. Al abrir el proyecto (`GET /api/recortes?…&abrir=1`, la primera carga del Editor, nunca con un rearme en curso) `limpiarCopias` borra las copias que ya no nombra ningún `audios[].src` de `recortes.json`; nunca clips, la música del agente ni lo importado (otro nombre), y nada si `recortes.json` no se lee. La pestaña Proyecto muestra cada copia con el nombre de su audio y esconde las que nadie usa.
- Audio al insertarse: entra entero, sin cortarlo al largo del video (`audioAlInsertar` en `shared/recortes.ts`, el mismo para el panel Medios y `addMedia`); lo que pasa del final se ve sombreado en la línea y no se exporta, porque `unir.py` mezcla los extras con `amix duration=first`. Para que no se corte de golpe, un audio con `fin` que pasa del final se apaga en `FUNDIDO_AL_FINAL` (1,5 s, o el 90 % de lo que suena si entra más tarde) y acaba con el video: el `afade` de `unir.py` y `gananciaAlFinal` en la previa (15.L, decisión 9). Lo que acaba antes no cambia, ni su grafo. La previa hace lo mismo (`sonidoExtra` en `reproduccion-clips.ts`, la única regla de ganancia de `RecortesClip.tsx`): fundidos cortos de 0,02 s, tope de 0,9 × duración y el ducking de `factorDucking` (ver «Ducking» en F2). La música y lo del proyecto entran con `AUDIO_INSERTADO`: al 35 %, ducking de 65 % y fundidos de 0,02 s; los sonidos, al 100 % sin ducking. El inspector de Audio trae «Duración» (1:00, 45 o 12.5, con el largo del archivo de tope) y los bordes se arrastran con snap. La onda se dibuja en todo audio con `OndaClip` (`/api/recortes/onda` resuelve también los `src` relativos). Su color es el de su nivel, como en un medidor de picos (`web/src/onda-color.ts`, issue 137): cada columna se lee en dBFS después del volumen y los fundidos, amarilla (`--warn`) hasta −12 dBFS, naranja (mezcla de `--warn` y `--bad`) hasta −3 y roja (`--bad`) desde ahí; lo mismo en la fila del audio de los clips, el fantasma al arrastrar y la fila de mezcla (`Ondas`). Los colores salen de `--onda-normal`, `--onda-fuerte` y `--onda-pico` (`LineaDeTiempo.css`) y el lienzo los lee una vez; un tramo de columnas del mismo color va con un solo `fillStyle`, así que dibujar cuesta lo mismo que con un color. La onda llena casi todo el alto del audio, bajo la franja de su nombre (`--franja-nombre`), anclada abajo (issue 140): el pico es la raíz de la amplitud, sin signo, y reflejarlo la dejaría a la mitad de alto; `cajaDeOnda` da su caja y `altoDePico` el alto de cada columna, en la escala raíz del servidor, con 0 dBFS en el borde de arriba de la caja. La banda de color sigue saliendo del nivel, no del alto dibujado. La línea de volumen y las manijas de fundido van encima; las rampas de fundido se dibujan dentro de la caja. La fila de mezcla sigue la misma regla en cada carril, sin franja.
- Límites de fondo: 1 pista efectiva de clips (lineal: borrar o mover un clip cierra el hueco solo); la previa no es el render final (sin master, sin limpieza de ruido, color por CSS). Lo que falta para un video recién hecho por el agente está en «Lo que falta» abajo.

## Objetivo

Editor de clips: manual y con agente, profesional, limpio, seguro, fluido. Misma fuente de verdad para UI y agente; render final no destructivo por `unir.py`/ffmpeg. Regla del dueño: todo lo que muestra el video final se edita desde el Editor (subtítulos, portada, voz, música, transiciones…).

- UI/UX de un editor de video profesional:
  - Centro: Monitor + Inspector lateral contextual (propiedades de Clip, Audio o Unión; nunca una barra aplastada encima de las pistas).
  - Abajo: Línea de tiempo multipista con cabecera izquierda por pista (Mute/Ocultar/Bloquear), barra superior de edición (Split, Separar audio, Eliminar, Undo/Redo, Snap, Atajos, Zoom) y controles directos en la pista Audio (línea de volumen arrastrable arriba/abajo + manijas de Fade In/Out).
  - Derecha del estudio: Chat del agente (colapsable), que opera el mismo motor mediante acciones estructuradas (F6).

## Modelo (fuente de verdad)

Archivo del proyecto: `recortes.json` (compat v1) evolucionado a v2 versionado (`shared/recortes.ts`: `normalizarRecortes`, `serializarRecortes`).

- v1 (soportado): `{ "esc-01": { "desde", "hasta", "transicion", "quita": [[a,b]], "cortes": [{t,transicion}] } }`
- v2 (actual): `version: 2` + datos por clip, orden y pistas. Campos opcionales y compatibles:
  - clip: `desde`, `hasta`, `quita`, `cortes`, `transicion`, `volumen` (0-2), `silencio`, `fadeIn`, `fadeOut`, `audioSeparado` (bool), `audioOffset`, velocidad/reversa/congelar, `crop`, `color`, `keyframes`.
  - fuentes declaradas (15.H): `fuentes: [{id, ruta, tipo: 'video' | 'imagen', nombre?}]`, videos e imágenes del proyecto en la pista principal, detrás de los descubiertos (`clips/esc-NN.mp4` o los MP4 del estilo); sus ajustes van en `clips[id]`. `ruta` es relativa a la carpeta del proyecto (`rutaDeFuente`: nada absoluto ni con `..`); el `id` nunca es `esc-NN` (la voz TTS va por el nombre del archivo) ni repite otro (`normalizarFuentes`, `idDeFuenteNueva`: `video-1`, `imagen-1`…). `nombre` es opcional: el que enseña la pestaña Proyecto, que el Editor guarda al poner una foto de «Mis imágenes» (su copia se llama por su contenido); `unir.py` no lo usa y a una fuente que no lo trae no se le pone. Una imagen dura su `hasta`, sin tope de fuente (`topeDeFuente`); entra con `SEGUNDOS_VIDEO.porDefecto` de `shared/imagen-video.ts`, y un video con su largo entero, así el corte automático no lo toca (`hastaAlInsertar`). Sin la clave, el proyecto es de antes y se abre, guarda y exporta igual, byte a byte; con ella, aunque vacía, se abre sin clips (el proyecto vacío).
  - global: `orden` (ids), `audios` (`id`, `nombre`, `src`, `inicio`, `fin`, `en`, `volumen`, `silencio`, `fadeIn`, `fadeOut`, `ducking`, `origenClip`, `velocidad`), `textos`, `subtitulos` (cada línea con su `ancla` opcional, 15.E: ver F4), `subEstilo`, `formato`, `exportar`, `pistaVideo`, `pistaAudio`.
  - Solo de la UI (`unir.py` no los lee): `audioPistas`, `audios[].carril`, `*.bloqueada`. El silencio por carril funciona porque la UI también pone `silencio` en cada pieza (`Editor.tsx:1261-1270`, según la auditoría).
- Fuera de `recortes.json`: `voces/*.json` (TTS; el Editor los lee y los edita desde la 15.D, con deshacer y `guardar()`), `revision/esc-NN-voz.mp4` (fuente del audio separado, 15.C, y de la previa, 15.D) con su manifiesto `revision/esc-NN-voz.json` (lo que suena en ese MP4, línea por línea), `revision/transcripcion-clips.json` (lo que oyó Whisper en cada clip, de donde salen los subtítulos automáticos, 15.E), y, que el Editor no lee, `revision/transcripcion.json` (caché de otros estilos), `dialogos/esc-NN.txt`, `portada.png`, y la bandera `--forzar` de `unir.py`, que aún no tiene campo (15.F). Lo demás que decide el agente al armar el video (dónde acaba cada clip, sin subtítulos, el largo total) va en `recortes.json` desde la 15.A (`NOVELA.md`, paso 7).
- El proyecto vacío (15.H): `POST /api/recortes/nuevo {cardId, nombre?, formato?}` → `{id, proyecto}` crea, para una card que produce video, el hilo y su carpeta (la de cualquier pieza, `carpetaDePieza` de `server/carpeta-de-pieza.ts`: las palabras de su nombre o `video-MMDD-HHMM`) sin mandarle nada al agente, con `recortes.json` = `{version: 2, clips: {}, fuentes: [], subtitulos: [], formato}`: sin subtítulos automáticos hasta que los pidan. `unir.py` lo exporta con un fondo negro del `formato` y silencio hasta el final de lo último que suena o se ve, y los audios encima. La card «Video manual» (`cards.json`, sin skill) pide en su diálogo (`DialogoManual` de `web/src/AppNuevo.tsx`) solo el nombre y la forma —vertical, horizontal o cuadrado, la última recordada— y abre su hilo con el Editor vacío (15.I).
- Armar a mano (15.I): un proyecto que declara `fuentes` abre el Editor aunque no tenga clips. Vacío, toda la línea es donde se sueltan videos, fotos o música («Arrastra aquí…», con «Importar»), y el panel Medios abre en Proyecto. Lo que se suelta de la computadora va a `POST /api/recortes/importar`: un video a `videos/` y una foto a `imagenes/` (ffprobe dice si son de verdad y da el tamaño y los cuadros de un video: `MedioImportado`), un audio a `audio/`. Un video o una foto entra en el cabezal (`insertarEnLinea` en `reproduccion-clips.ts`): parte el clip de debajo, entra en medio y su segunda mitad es una copia (`fuente`) con lo que quedaba; en una unión no parte nada. Se declara con `fuenteAlInsertar` (los mismos id y `hasta` que `addMedia`; `addMedia` pone en una unión o al final, sin partir). El primer video da la forma, la resolución de su lado corto y los cuadros del export más cercanos (`formatoAlInsertar`); con solo fotos manda la forma elegida, y todo se cambia después en «Exportar». Las fuentes declaradas van en la foto del deshacer (`SnapshotConFuentes` en `RecortesClip.tsx`) y la línea las mide con `fuentesDelDoc`, como el servidor tras un lote. En la vista previa una foto es un tramo quieto con el reloj, como un congelado, y se ve en la capa `<img>` de su video (`Entorno.imagen`, `ponerFuente`), con `object-fit: cover` como la recorta el export. La pestaña Proyecto lista los videos y fotos declarados (`mediosDelProyecto`, uno por archivo) y de ahí se vuelven a poner aunque se borre su clip. En la línea una foto se ve repetida en su bloque, sin enlace de audio, y el inspector le quita Velocidad, Reversa, Congelar y todo lo del audio (`controlesDeClip`). Un clip partido o duplicado y su audio, enlazado o separado, llevan el mismo nombre en sus filas («video-1 copia»: `nombreDeClip`, `nombreDeAudio`). Con la línea vacía «Exportar» queda apagado (`lineaVacia`). La tira de un video recién puesto se pide de nuevo cuando su fuente se guarda: antes el servidor no lo conoce.
- Export de las fuentes declaradas (15.H, `unir.py`): una imagen es su cuadro quieto (la cadena de congelar, `tpad=stop_mode=clone`) del largo de su `hasta`, con silencio, y `duracion()` no le pregunta a ffprobe; su archivo entra en `clave_exportar` como el de un clip. Whisper solo corre donde hace falta: el corte automático de un clip sin `hasta`, los subtítulos automáticos (sin `subtitulos` en `recortes.json`) o la puerta del guion (`dialogos/`); nunca en una imagen.
- Reglas: validar nombres contra clips reales, rangos dentro de duración, guardar atómico, nunca tocar media fuente; render siempre regenerable.

## Fases

Estado para el modo clips (`frutinovela`, `devnovela`). «Completa» quiere decir que se cumple de punta a punta en un video recién hecho por el agente; «parcial», que la UI existe pero algo no llega al export o al revés.

### F0 Contrato y compat (completa)

- [x] Documento de plan/estado.
- [x] Tipos/utilidades compartidas para normalizar v1/v2 (`shared/recortes.ts`).
- [x] Server valida/normaliza con el modelo compartido.
- [x] Web usa el mismo modelo (sin cambiar comportamiento).
- [x] Tests de lógica pura (rangos/cortes/posiciones).

### F1 Timeline pro (completa)

- [x] Reducer de estado (`editorClipsReducer` en `shared/editor-clips.ts`), selección clara, autosave con indicador (`RecortesClip.tsx:325`).
- [x] Undo/redo visible (`LineaDeTiempo.tsx:439-450`).
- [x] Snap a segundos/frames/playhead (`snapTiempo`), atajos visibles (`LineaDeTiempo.tsx:550-603`).
- [x] Virtualización ligera de filmstrips/bloques y menos renders (`LineaDeTiempo.tsx:423`, `TiraClip.tsx`).

### F2 Audio e Inspector (parcial)

- [x] Inspector lateral contextual junto al monitor (Clip / Audio / Unión).
- [x] En la fila Audio: línea de volumen arrastrable (0–200 %), manijas de Fade In/Out y Mute en la cabecera.
- [x] Audio enlazado por defecto (15.C, decisión 7 del dueño), como en un editor profesional. El audio de cada clip se dibuja con los mismos tramos que daría separarlo (`piezasDeAudio` en `shared/recortes.ts`: uno por tramo, en su segundo de salida y a la velocidad del clip; un congelado no suena; con `audioOffset`, el tramo de fuente corrido como en `unir.py`, y el clip lo guarda separado, así enlazar lo devuelve) y va con su clip: se mueve, recorta y borra con él, y un clic en él elige su bloque, que se ve elegido junto con su audio. Separado, cada pista se elige, mueve, recorta y borra sola. El bloque y su audio llevan el estado con un icono de trazo (`enlazado` / `desenlazado` en `Iconos.tsx`). Todo pasa por `rec.mutar`, así que Ctrl+Z deshace cada paso.
- [x] **Separar audio**, un solo camino (`shared/recortes-acciones.ts`): el botón de la barra, el inspector y el menú del clic derecho sobre el bloque o su audio («Separar audio» / «Enlazar audio», `alternarAudioDe` en `Editor.tsx`), el corte y «Quitar» a un lado en la fila de audio (`cortarAudioEnEdicion`, `recortarAudioEnEdicion`), el arrastre del volumen o los fundidos de un audio enlazado (`parchearAudioEnEdicion`) y la acción `detachAudio` del agente pasan por `separarAudioEnEdicion`: una pista por tramo que suena (respeta `quita` y `cortes`), cada una en su segundo de salida y con la `velocidad` de su clip (a 2× dura la mitad; un segundo de línea son dos de fuente al cortarla o recortarla), y el clip mudo (`silencio`, `volumen: 0`). «Enlazar audio» (`enlazarAudioEnEdicion`) quita todas las pistas separadas del clip y lo deja como antes: suena con el volumen de sus pistas si separarlo lo había dejado en 0. Borrar una pista separada (`quitarAudiosEnEdicion`) no le devuelve el sonido al clip; si era la última, el clip queda enlazado y mudo, y «Activar audio» lo vuelve a oír.
- [x] Escena con voz generada: el GET de `/api/recortes` trae en el clip `voz` (`revision/esc-NN-voz.mp4`, relativa) cuando `unir.py` la usa (`voces/personajes.json`, `voces/esc-NN.json` y el MP4 ya armado; `conVoz` en `server/recortes.ts`). Separar su audio da esa voz, no el audio del clip; una copia (`fuente`) no, como en `unir.py`, que solo la pone en la escena misma. En el export (`mudo_c` de `unir.py`), un clip con `audioSeparado` calla siempre, también una escena TTS y aunque «Activar audio» le haya devuelto el volumen, como en la previa: la voz no se dobla ni se pierde. Enlazarla de nuevo exporta la escena como antes de separarla, con los mismos grafos.
- [x] El export suena como la previa (15.C, mitad de `unir.py`). Cada pista separada se exporta en su segundo y con lo que dura a su `velocidad` (`velocidad_de`: el tramo de fuente y luego `atempo`, como el clip; a 2× dura la mitad), y el tramo del que salió calla en su sitio, también a 2× (un clip mudo con velocidad ya no deja el audio de su `concat` sin conectar, que hacía fallar el export). Una pista con `origenClip` se limpia de ruido (`LIMPIAR`, como cuando sonaba enlazada; nada en `--post`, donde el clip tampoco se limpia), y la música y los sonidos no. El export de un audio solo (`audio_de_uno`, 15.L) lleva lo mismo. Sin pistas separadas, el MP4 sale igual: los mismos grafos y la misma clave (`server/unir-montaje.test.ts`). No se separa en reversa: una pista separada de un clip en reversa suena hacia adelante.
- **Ducking**, una regla (`shared/recortes.ts`), la de la previa (`sonidoExtra` y `MonitorRecortes`) y la que sigue el export. La voz suena en `rangosDeVoz`: `[S, S + d]` de cada bloque cuyo clip suena enlazado (sin `silencio`, sin `audioSeparado`, `volumen` > 0,001, sin congelar y que no sea una imagen, que calla como en `unir.py`) y `[en, en + (fin - inicio) / velocidad]` de cada pista con `origenClip` sin `silencio` y con volumen; nada con la pista de audio silenciada; se descartan los de 0,05 s o menos. `vozEn(t)` es `a <= t <= b` en alguno. Cada audio multiplica su volumen por `factorDucking`: 1 si trae `origenClip` (la voz nunca baja, ni bajo su propio tramo), si su `ducking` (tope `DUCKING_MAX`, 0,95) es 0,01 o menos (los sonidos entran con 0) o si no suena voz; si no, `1 - ducking`. En `unir.py` es el `volume='if(between(t,a,b)+…, vol*factor, vol)'` de los extras, con `factor_ducking`, un port de `factorDucking` sin su redondeo, y los `voz_rangos` de `main`, los de `rangosDeVoz`: sin las piezas congeladas y con la velocidad de cada pista separada. `server/unir-montaje.test.ts` compara las dos funciones con las mismas entradas y mide la ganancia de cada audio del export frente a la de la previa.
- [x] Volumen, mute, fade in/out, ducking, `audioOffset` y split/mover/recortar/borrar en la pista de audio.
- [ ] `unir.py` y vista previa iguales: el ducking ya es una regla (arriba); el master a −14 LUFS y `LIMPIAR` no están en la previa ni tienen control.
- [x] Voz TTS (15.D): la fila «Voz», bajo Video (`web/src/PistaVoz.tsx`), pone cada línea de `voces/esc-NN.json` en su segundo de salida: `tiemposDeVoz` (`shared/recortes.ts`) es la regla de `voz_tts.py` (`tiempos`: la primera a `VOZ_INICIO` 0,3 s, cada una tras la anterior más `VOZ_ENTRE_LINEAS` 0,35 s, con el largo de cada WAV que guarda el manifiesto) y `lineasDeVoz` la lleva por los tramos de `piezasDeAudio`, así que va con su clip. El inspector cambia el texto, quién la dice y la voz del personaje (en todas sus escenas, y lo dice); las voces son las del elenco (`vocesDelElenco`). Una línea cuya voz o texto no es el del manifiesto dice «Sin regenerar» (`lineaVigente`). «Regenerar» (`POST /api/recortes/voz/regenerar`, `voz_tts.py linea <proyecto> <esc> <i>`) genera solo ese WAV, vuelve a armar el MP4 de la escena con lo demás tal como sonaba y da su progreso en `GET /api/recortes/voz/estado`; no se puede mientras se exporta (409). En la previa, una escena TTS enlazada suena con su MP4 de voz (`audiosDeVoz`) y no con su video, y una línea sin regenerar calla.
- [x] Voz TTS separada o enlazada, igual (15.D): con el audio separado, cada línea va con su pista separada (`lineasDeVoz` toma las pistas con su `origenClip`) aunque se mueva, y lo que calla una línea sin regenerar se corta en el segundo del MP4 de la voz, la misma regla para el audio enlazado (`audiosDeVoz`) y el separado (`audiosSinLineasMudas`). La onda del audio enlazado de una escena TTS es la de su voz (`fuenteDeAudio`), y al recorrer la línea suena esa voz (`vozAlRecorrer`; lo demás, como antes, calla). Regenerar una línea borra los WAV de la escena que ya no suenan, con su `.huella` (`_limpiar`).
- [ ] El corte automático de `unir.py` para escenas TTS se recalcula solo al exportar (la mitad de `unir.py`).

### F3 Edición video completa (completa)

- [x] Reordenar arrastrando el clip (`LineaDeTiempo.tsx`, gesto `arrastre`; #114): hasta 8 px es un clic (cabezal y marca de corte); pasado eso el gesto entero mueve el clip, sin recorrer, con la marca de la unión donde caerá (`soltarClip`), y el cabezal se queda donde se apretó. Soltarlo junto a sí mismo no cambia nada; Escape o un puntero perdido cancelan. Va por `reordenarClip` (`Editor.tsx`): cambia `orden`, se guarda como cualquier edición y se deshace con Ctrl+Z. Antes de #114 el arrastre lanzaba un error en cada movimiento y nunca reordenaba.
- [x] Borrar cerrando hueco (la pista es lineal), mover, multi-selección (Ctrl+clic), copiar/duplicar (Ctrl+D), bloqueo/ocultar de pista.
- [x] Velocidad/reverse/freeze, crop y reencuadre (`9:16` / `16:9` / `1:1`).
- [x] Keyframes básicos de zoom/posición/escala/opacidad.
- El audio enlazado se dibuja con la velocidad del clip (15.C, `piezasDeAudio`). Sin verificar: que el color y los filtros por CSS se vean igual que el `eq` de ffmpeg.

### F4 Texto/subtítulos/transiciones (completa)

- [x] Textos encima con plantillas y estilo; exportan por el mismo overlay de Remotion (`unir.py:1370-1386`).
- [x] Las 12 transiciones de `unir.py` expuestas con duración (`shared/recortes.ts:280-309`) y vistas como en el MP4.
- [x] Una sola pista de subtítulos (15.E): la del Editor es la que quema `unir.py`. Sin `subtitulos` en `recortes.json`, los dos la sacan de lo que se dice en cada clip, en sus segundos: lo que oyó Whisper (`revision/transcripcion-clips.json`, `{<clip>: {huella, segmentos}}`, que escriben `unir.py` y «Auto», y que el servidor usa solo si la huella es la del clip de ahora) y, en una escena TTS, su guion (`segmentosDeVoz`). Las líneas son de 3 palabras como mucho (`subtitulosDeClips` / `subtitulos_de_clips`, con la misma prueba de paridad). El GET y `timeline_leer` la traen con `subtitulosAuto`; el primer guardado la deja en `recortes.json` (`subtitulosAGuardar`, aunque quede vacía), y desde ahí esa es la verdad.
- [x] Anclados al clip (15.E): cada línea guarda `ancla: {clip, palabras}` con sus palabras en segundos de la fuente; `proyectarSubtitulos` (`proyectar_subtitulos` en `unir.py`) la pone en el montaje de ahora: recortar, quitar, mover, duplicar o acelerar el clip la mueve, y pierde las palabras que quedan fuera (sin ninguna, se va). Una línea sin `ancla` (los proyectos de antes) va donde dice y se exporta igual, byte a byte; el Editor la ancla en el primer cambio de montaje (`subtitulosTrasEdicion`) y ancla donde quedó la que la persona cambia (`anclarSubtitulo`).
- [x] «Auto» (15.E) da la pista en tiempo de salida sobre el montaje guardado (el Editor guarda antes lo pendiente): solo transcribe los clips que no están en `revision/transcripcion-clips.json` con su huella, cada uno por su lado (`subtitular.py --fuentes [{id, ruta}]`), y las escenas TTS van con su guion. No toca `revision/transcripcion.json` (#60).
- [x] Editar palabra por palabra, importar/exportar `.srt` y estilo (plantilla, colores, acento, tamaño, Y), cuando ya hay una lista.

### F5 Color/efectos/exportación (completa)

- [x] Filtros y ajustes de color con intensidad y keyframes (previa por CSS, aproximada).
- [x] Keyframes de escala, giro, posición y opacidad en el export como en la previa (`imagen()` de `unir.py`): `perspective` lleva las cuatro esquinas a tamaño fijo y `eq` funde a negro, solo en los clips que los mueven (#262).
- [x] Export preset (`9:16` / `16:9` / `1:1`, resolución, fps/bitrate/códec) con progreso real.
- [ ] «Rearmar» repite solo lo guardado: `lanzarRearme` pasa el preset (`server/recortes.ts:617-651`) y `unir.py` lee `recortes.json`. Desde la 15.A el agente guarda ahí lo que antes eran `--hasta` (`hasta` del clip), `--sin-recortar` (`hasta` = su duración) y `--sin-subtitulos` (`subtitulos: []`); y el largo total (`--duracion`) se traduce una vez al `hasta` del último clip, quitando con `delete` los clips que sobran enteros, sin campo aparte (decisión 4a del dueño; `NOVELA.md`, paso 7). Falta `--forzar` (15.F): un proyecto que necesitó `--forzar` se detiene otra vez en el control del guion al rearmar. El corte automático se lee con un decimal (`unir.py:247`, `finAutoDe` en `server/recortes.ts:282-295`).
- [ ] La portada no está en el Editor: `unir.py:1432-1440` la vuelve a poner como primer cuadro y el export dura un cuadro más que la línea de tiempo.
- [x] Solo el audio (15.L, decisión 8): «Exportar» tiene «Video MP4» y «Solo audio» (WAV sin pérdida o M4A, el AAC del
      MP4, con su calidad), y el inspector de un audio, «Exportar este audio». Pide `POST /api/recortes/rearmar
  {…, soloAudio: 'wav' | 'm4a', audioId?}` y `unir.py --solo-audio <ext> [--audio-id <id>]` deja el archivo junto al MP4
      (`salidaDeAudio`): la mezcla entera en `out/<estilo>-<nombre>.<ext>`, con el grafo y el master del MP4 (−14 LUFS,
      −1 dBTP; en `--post`, sin master, como el MP4), y en M4A el archivo mismo del audio del MP4, de la caché; un audio en
      `out/<estilo>-<nombre>-<id>.<ext>`, el grafo de la mezcla restringido a él (`audio_de_uno`: su recorte, su volumen,
      sus fundidos y su ducking, como suena) y sin master. Sin pista principal, la base es el silencio del proyecto vacío
      (15.H). Ni video, ni capa, ni portada, ni Whisper para subtítulos. El paso del grafo al archivo es uno (`mezclar`),
      el del MP4. Los argumentos entran en la clave, y su registro (`revision/exportar-audio.clave`) va aparte del del MP4:
      exportar el audio no le quita al MP4 su «Nada cambió». El estado trae `salidaAudio`, que se ve en el transporte y en
      el aviso. El último formato se recuerda en este equipo (`localStorage`, `hermit-export-audio`). Un archivo mono entra
      a la mezcla en estéreo con 3 dB menos por canal, igual en el MP4. Sin MP3 hasta probarlo en los tres sistemas.

### F6 Agente por acciones (parcial)

- [x] API tipada: `GET /api/recortes/timeline`, `POST /api/recortes/acciones`, `GET /api/recortes/estado` (`server/recortes.ts:831-840`). Los alias cortos (`/timeline`, `/timeline/acciones`, `/estado`) que también acepta `server/recortes.ts` nunca llegan: `server/index.ts` solo despacha a las rutas lo que empieza por `/api/`.
- [x] Acciones idempotentes y auditadas (`revision/acciones.jsonl`): `split`, `trim`, `move`, `delete`, `duplicate`, `reorder`, `detachAudio`, `setVolume`, `setFade`, `setTransition`, `setSpeed`, `addText`, `setKeyframes`, `render` (`shared/recortes-acciones.ts:156-170`; con `{soloAudio, audioId?}` exporta solo el audio, 15.L), `setCover` (15.B.1), `setVoiceLine` y `regenVoiceLine` (15.D: cambian el texto o quién dice una línea, y regeneran solo esa; `timeline_leer` trae `lineasVoz`), y `addMedia` (15.H).
- [x] `addMedia {medio: 'video' | 'imagen' | 'audio', ruta, indice?, en?, duracion?}` (15.H; `medio` y no `tipo`, que es el de la acción). Un video o una imagen entra como fuente declarada en `indice`, en la unión que empieza en el segundo `en` o al final; un audio, en su fila desde `en` con lo de la música del Editor (`audioAlInsertar`: entero, con `AUDIO_INSERTADO`, 35 %, ducking 65 % y fundidos de 0,02 s). El servidor comprueba que el archivo está dentro del proyecto (una ruta absoluta de dentro pasa a relativa), lo mide (`largos`) y devuelve el `id` nuevo en `resultados[].id`. `trim`, `move`, `delete` y `duplicate` van con ese id; `delete` de una fuente declarada la quita con sus copias, aunque sea la última. `timeline_leer` trae `fuentes`.
- [x] La UI refresca por evento (`recortes` / `timeline`, `App.tsx:140`).
- [x] `setSubtitles {subtitulos: [{texto, inicio, fin}]}` pone la pista entera en segundos de salida y ancla cada línea al clip que tiene debajo; `[]` es «sin subtítulos». `setSubtitleStyle {estilo}` cambia solo lo pedido del estilo y niega un valor que no vale (15.E).
- [ ] Ninguna acción para color/crop.
- [x] El MCP `editor` (`server/editor/mcp.mjs`) da al agente `timeline_leer`, `timeline_estado` y `timeline_acciones` (las 20 acciones); `mcpEditor` (`server/editor/index.ts`) lo monta en cada hilo. Hasta la 15.A pedía los alias cortos y cada herramienta devolvía `{}` (recibía la página de la interfaz); ahora va por `/api/recortes/`. Sus descripciones dicen qué hace cada herramienta, los campos de cada acción y cuándo usarlas (15.A).
- [x] La skill lo usa: `NOVELA.md` (paso 7) manda guardar cada decisión de montaje con estas acciones o en su campo de `recortes.json`, y deja las banderas de `unir.py` para pruebas de una vez (15.A).

## Lo que falta (Spec 15, #14)

Las fases del corte revisado de la auditoría en #14, una área cada una:

- **15.A** (hecha) El agente edita el proyecto, no banderas: `NOVELA.md` paso 7, el MCP `editor` descrito y `detachAudio` como la interfaz.
- **15.B.1** (hecha) Portada en el Editor. En la cabecera de la fila Video, a la derecha del nombre, va su miniatura
  (`web/src/PortadaClip.tsx`): «Portada», o «Miniatura» en horizontal; sin ella, «Añadir portada». Va en la cabecera y no
  en el tiempo, así que la regla, los imanes, los recortes y el cabezal no cambian. Un clic o Enter abre su diálogo
  (`web/src/EditorPortada.tsx`): la vista a su proporción con la zona segura de `PORTADA.md`, «Importar imagen» y «Pedir
  al agente que la rehaga» (`/api/sessions/:id/send`, apagado mientras trabaja). El servidor (`server/recortes.ts`) la
  busca en el orden de `unir.py` (`RUTAS_PORTADA`, con el nombre del MP4 que deja el export) y escribe en ese archivo:
  la imagen escalada y recortada con los filtros de `PORTADA.md` a 1080×1920 (1280×720 en horizontal), con FFmpeg de
  entrada a salida y de una en una (`fila(1)`). La de antes va a la Papelera (`aLaPapelera`) y sus bytes quedan en
  memoria para «Deshacer» (el aviso de abajo, `POST /api/recortes/portada/deshacer`), solo si nadie la cambió después.
  El GET trae `portada` (`existe`, `url` con `v=` y `vertical`). El agente la cambia con `setCover {archivo}`, una
  imagen dentro del proyecto. El export no cambia: `unir.py` la vuelve a pegar como primer cuadro en vertical.
- **15.B.2** (hecho el cuadro; falta «Mis imágenes») La portada desde un cuadro del video con su título editable. El
  diálogo tiene dos pestañas, «Actual» y «Cuadro del video». En la segunda, una barra recorre la línea de tiempo
  editada (← → un cuadro, Shift un segundo) y el servidor saca ese cuadro del clip que queda bajo el cabezal
  (`cuadroEn`, que sigue orden, `desde`, velocidad, congelado y reversa; `GET /api/recortes/portada/cuadro?t=`, con
  FFmpeg fuera del bucle de eventos, `fila(2)`). Encima va el título: texto, palabras resaltadas, tamaño (o «Auto»),
  altura dentro de la zona del título (arrastrando o con su barra), contorno y sombra, con la letra y el color del
  estilo; «Restablecer» vuelve a lo que propuso el agente. La vista previa y el export dibujan la misma página:
  `skills/video-base/scripts/portada_html.mjs` (pura, sin Node), que el diálogo pone en un iframe y
  `portada_sin_ia.mjs` captura con Chrome. Los ajustes viven en `portada.json` junto a la portada (`GET
  /api/recortes/portada/ajustes`); «Aplicar» (`POST /api/recortes/portada/aplicar`) corre el script con esas banderas y
  reemplaza la portada por el camino de la 15.B.1: la de antes a la Papelera, su `portada.json` en memoria y «Deshacer»
  devuelve las dos. En horizontal es igual a 1280×720, con el título en la mitad izquierda. La miniatura de la pista y el
  diálogo siguen el formato de salida del Editor al momento (`portadaDelFormato`), y abrirlo guarda antes lo pendiente.
- **15.C** (hecha) Audio enlazado por defecto, un solo camino para separarlo (con la velocidad), la voz TTS como audio separado, selección con y sin enlace y una regla de ducking, en la previa y en el export de `unir.py` (ver F2).
- **15.D** (hecha) Pista de voz TTS: líneas de `voces/*.json`, editar y regenerar una (ver F2).
- **15.E** (hecha) Pista de subtítulos: los que quema `unir.py`, de una sola fuente y anclados al clip, con «Auto» en tiempo de salida y `setSubtitles`/`setSubtitleStyle` (ver F4 y F6).
- **15.F** Lo que falta del rearme: forma guardada para `--forzar` y el corte automático exacto.
- **15.G** Panel Medios: biblioteca, sonidos, texto y transiciones junto al monitor (ver «Estado actual»).
- **15.H** (hecha) Fuentes declaradas, imágenes en la pista principal, el proyecto vacío y `addMedia` (ver «Modelo» y F6): modelo, servidor, export y agente, sin interfaz (15.I).
- **15.I** (hecha) Armar a mano: la card «Video manual», el proyecto vacío como zona de soltar, la pestaña Imágenes,
  importar videos y fotos e insertar en el cabezal (ver «Armar a mano»).
- **15.L** (hecha) Exportar solo el audio, la mezcla entera o un audio, en WAV o M4A, y los audios de un editor
  profesional: entran enteros, con fundidos cortos, y se apagan con el final del video (ver F5 y «Audio al insertarse»).
- **15.M** (hecha la mitad del servidor y de «El Diff») Exportar en modo post sin perder nada (ver «Exportar en modo
  post»). Falta en `unir.py` que el export no salga un cuadro más corto cuando cambia una portada marcada (15.N).

## Exportar en modo post

Lo que cuida el export de un estilo en modo `post` (Spec 15.M, issue 165; auditoría de estilos en #164).

- **Varios MP4 terminados: no se exporta** (decisión D3 c). El export de `post` arma un solo video con todas las
  fuentes y lo escribe sobre la primera, así que en una carpeta con varios MP4 (`out/` o `out/redes/`, uno por clip
  en «Clips») los uniría y borraría el primero. `exportNegado` (`shared/recortes-acciones.ts`) da el motivo, contando
  los MP4 de `mp4DeOut`. El GET lo trae en `exportNegado`, y el Editor apaga «Exportar MP4» con ese mensaje. `POST
  /api/recortes/rearmar` y un lote de acciones con `render` contestan 409 con el mismo texto, antes de copiar o aplicar
  nada. Abrirlo y editarlo sí. Que cada clip sea su propio proyecto es la decisión D3 (a), una fase posterior.
- **`HERMIT_RENDER=editor`.** Cuando el export corre el `final.py` del estilo, porque `src/` o `public/` son más nuevos
  que el MP4, se lo corre con esa variable. Significa que la persona pidió este render desde el Editor, con sus cambios
  (`recortes.json`, `public/edicion.json`). Un `final.py` que solo rehace un final ya hecho si se lo piden lo toma como
  ese pedido, y no abre ventanas del sistema: el Editor sigue con `unir.py`. Fuera del Editor la variable no está.
  «El Diff» la lee en vez de exigir `--otra-vez`. Otro estilo que la necesite la lee igual: el valor es `editor` y
  ningún otro.
- **La portada horneada va marcada.** Un `final.py` que pega la portada como primer cuadro escribe la marca de
  `portada.mjs` (`comment=hermit-portada` en los metadatos). Así el export la cambia en vez de sumar otra. «El Diff» lo
  hace en `unir_tramos` y vuelve a unir un final vertical de antes que no la tenga.
- **Sin restos.** Cuando el export sale bien, el servidor borra `revision/crudo.mkv` y las copias
  `revision/maestro-NN.mp4` que el `maestro.json` nuevo no nombra (`limpiarRestosPost`). Las que nombra se quedan: son
  el video sin editar del que el Editor vuelve a partir, y sin ellas el siguiente export aplicaría otra vez los recortes
  y la portada sobre el MP4 ya exportado. No borra nada más, ni nada fuera de `revision/`.

## Sin verificar

- Todo lo de la auditoría que necesita Whisper o la UI en el navegador: el ASS de respaldo frente al overlay de Remotion, si `overlays/node_modules` viaja en la app empaquetada, y el color por CSS frente a ffmpeg.
- `devnovela`: la auditoría cubre los dos estilos por `unir.py`, pero la prueba de la API se hizo con `frutinovela`.

## Criterios de seguridad

- Guardado atómico (`server/disco.ts:guardar`), validación estricta.
- Sin rutas fuera del proyecto; solo proyectos con clips.
- No rearmar mientras hay agente trabajando o rearme en curso.
- Cambios no destructivos; media fuente intacta.
- Render final separado de preview.
