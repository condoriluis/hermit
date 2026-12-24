# Editor de clips (frutinovela / videos con `clips`)

Estado real y plan. Revisado en código sobre `desarrollo` (`2b3f468`) contra la auditoría de Spec 15 (#59, comentario en #14). Vale para las cards con `clips: true` (`frutinovela`, `devnovela`), que se arman con `skills/video-base/scripts/unir.py`. No inventar funciones: lo que no esté aquí marcado como hecho, no existe. Las referencias `archivo:línea` son de ese commit.

## Estado actual (base)

- Card de clips: `cards.json` (`frutinovela` y `devnovela`, `clips: true`, salida `out/<estilo>-*.mp4`).
- UI hilo: `web/src/Estudio.tsx` monta `web/src/Editor.tsx` en fase Video; `LineaDeTiempo.tsx` muestra regla, escenas/piezas/audio, cabezal, zoom, scrub con sonido, rango con Shift.
- Modo clips: `Editor.tsx` usa `useRecortes()` (`web/src/RecortesClip.tsx`) cuando `GET /api/recortes` devuelve clips. Modo edición: monitor preview (`MonitorRecortes`) + timeline con recorte.
- Reproducción del monitor: `web/src/reproduccion-clips.ts` (sin React, probado en `reproduccion-clips.test.ts`). Dos `<video>` se relevan; el que suena va delante (`apilar`, `z-index` dentro de `.monitor`, que aísla sus capas) y el que sale se retira (`retirar`) en el mismo cuadro del corte o del final de la transición. Delante no puede decidirlo el orden de la página: así se congelaba la imagen (#45). Cada unión llega a su hora, como en `unir.py`: el corte en el cuadro de pantalla más cercano al final del tramo y la transición `tr` antes, sin que los desvíos de un relevo se sumen al siguiente (`deuda`); si alguna unión lleva transición, las demás pasan con un `fade` de `CORTE_SUTIL` (`programaDe`), y los fundidos pintan con los pesos de xfade (`pesos`), con blanco debajo en `fadewhite` (#49). Lo que xfade pinta píxel a píxel va por el lienzo de cada video (`Entorno.lienzo`, `pintarLienzo` en `RecortesClip.tsx`), un `<canvas>` que copia su imagen: `pixelize`, el mosaico de `bloquePixelize` (cada cuadro con el color de su centro); `dissolve`, lo que entra en los píxeles exportados que ya pasaron, vistos como el navegador reduce el MP4 al monitor (`MascaraDisolver`, armada antes de la unión) (#67). En `slide*` los dos se corren enteros y pegados (`translate`); en `circle*` y `radial`, el de encima se ve por una `mask-image` con el borde suave de xfade (`mascaraBorde`): un `radial-gradient` en medias diagonales o un `conic-gradient` que gira, con la rampa `smoothstep` en tramos rectos (#70). Así las 12 transiciones de `unir.py` se ven como en el MP4; la máscara sigue los keyframes del clip, que en el MP4 no la mueven.
- Fuentes de la vista previa (Spec 14): proxies ligeros por clip (`server/proxies.ts`, solo para la vista previa; el export usa la fuente) y tiras de fotogramas armadas con un índice de miniaturas por fuente (`server/tiras.ts`, `web/src/TiraClip.tsx`).
- Modo post (estilos de motor): la previa del monitor es la composición Remotion en vivo (el mismo iframe/marcos/postMessage de `useMonitor`, en `MonitorRecortes` con `motor={m}`); los cambios de `public/edicion.json` se ven al instante y la opción «Motor» del selector se oculta (sería la misma vista). El audio del iframe solo suena si el clip trae audio propio; si no, lo dan las pistas como en el export. En `clips` nada cambia: la previa sigue siendo el montaje de videos.
- Backend: `server/recortes.ts` (`GET/POST /api/recortes`, `/estado`, `/tiras`, `/proxies`, `/rearmar`, `/hilo`, `/timeline`, `/acciones`). Guarda atómico con `guardar()`. `unir.py` aplica `desde/hasta/quita/cortes/transicion` y lo demás de `recortes.json`, recorte por voz (Whisper), subtítulos, TTS por personaje, master de audio, xfade y portada.
- Límites de fondo: 1 pista efectiva de clips (lineal: borrar o mover un clip cierra el hueco solo); la previa no es el render final (sin master, sin limpieza de ruido, color por CSS). Lo que falta para un video recién hecho por el agente está en «Lo que falta» abajo.

## Objetivo

Editor tipo CapCut para clips: manual y con agente, profesional, limpio, seguro, fluido. Misma fuente de verdad para UI y agente; render final no destructivo por `unir.py`/ffmpeg. Regla del dueño: todo lo que muestra el video final se edita desde el Editor (subtítulos, portada, voz, música, transiciones…).

- UI/UX tipo CapCut:
  - Centro: Monitor + Inspector lateral contextual (propiedades de Clip, Audio o Unión; nunca una barra aplastada encima de las pistas).
  - Abajo: Línea de tiempo multipista con cabecera izquierda por pista (Mute/Ocultar/Bloquear), barra superior de edición (Split, Separar audio, Eliminar, Undo/Redo, Snap, Atajos, Zoom) y controles directos en la pista Audio (línea de volumen arrastrable arriba/abajo + manijas de Fade In/Out).
  - Derecha del estudio: Chat del agente (colapsable), que opera el mismo motor mediante acciones estructuradas (F6).

## Modelo (fuente de verdad)

Archivo del proyecto: `recortes.json` (compat v1) evolucionado a v2 versionado (`shared/recortes.ts`: `normalizarRecortes`, `serializarRecortes`).

- v1 (soportado): `{ "esc-01": { "desde", "hasta", "transicion", "quita": [[a,b]], "cortes": [{t,transicion}] } }`
- v2 (actual): `version: 2` + datos por clip, orden y pistas. Campos opcionales y compatibles:
  - clip: `desde`, `hasta`, `quita`, `cortes`, `transicion`, `volumen` (0-2), `silencio`, `fadeIn`, `fadeOut`, `audioSeparado` (bool), `audioOffset`, velocidad/reversa/congelar, `crop`, `color`, `keyframes`.
  - global: `orden` (ids), `audios` (`id`, `nombre`, `src`, `inicio`, `fin`, `en`, `volumen`, `silencio`, `fadeIn`, `fadeOut`, `ducking`, `origenClip`), `textos`, `subtitulos`, `subEstilo`, `formato`, `exportar`, `pistaVideo`, `pistaAudio`.
  - Solo de la UI (`unir.py` no los lee): `audioPistas`, `audios[].carril`, `*.bloqueada`. El silencio por carril funciona porque la UI también pone `silencio` en cada pieza (`Editor.tsx:1261-1270`, según la auditoría).
- Fuera de `recortes.json`, y que el Editor no lee: `voces/*.json` (TTS), `revision/esc-NN-voz.mp4`, `revision/transcripcion.json` (subtítulos automáticos), `dialogos/esc-NN.txt`, `portada.png`, y las banderas con que el agente corrió `unir.py`.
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

### F2 Audio e Inspector tipo CapCut (parcial)

- [x] Inspector lateral contextual junto al monitor (Clip / Audio / Unión).
- [x] En la fila Audio: línea de volumen arrastrable (0–200 %), manijas de Fade In/Out y Mute en la cabecera.
- [ ] Pistas: video enlazado + audio separado + música. La música y los audios importados sí; el audio del clip va enlazado por defecto y un clic en él elige el clip (`Editor.tsx:3499`).
- [ ] **Separar audio** existe (`LineaDeTiempo.tsx:509-510`, `Editor.tsx:1107-1171`) pero falla de cuatro modos: en escenas TTS suena la voz de Veo junto a la TTS (`Editor.tsx:1153` usa `clip.ruta`; `unir.py:1300` deja el clip audible si es TTS); el audio separado es un tramo continuo que ignora `quita` (`Editor.tsx:1147-1148`); la acción `detachAudio` del agente lo pone en `en: 0` (`shared/recortes-acciones.ts:484-493`); y pierde la limpieza de ruido (`unir.py:463` frente a los extras en `494-516`).
- [x] Volumen, mute, fade in/out, ducking, `audioOffset` y split/mover/recortar/borrar en la pista de audio.
- [ ] `unir.py` y vista previa iguales: no. La previa solo atenúa las pistas sin `origenClip` (`RecortesClip.tsx:692`) y `unir.py` todos los extras; el master a −14 LUFS (`unir.py:1354`) y `LIMPIAR` no están en la previa ni tienen control.
- [ ] Voz TTS: el Editor no lee `voces/*.json`; la previa y la onda suenan la voz de Veo y el export la TTS. La caché de WAV ya va por la voz y el texto de cada línea (`_wav_para`, `voz_tts.py:47-51,110`; #74): cambiar una línea o una voz la vuelve a generar.

### F3 Edición video completa (completa)

- [x] Reordenar arrastrando el clip (`LineaDeTiempo.tsx`, gesto `arrastre`; #114): hasta 8 px es un clic (cabezal y marca de corte); pasado eso el gesto entero mueve el clip, sin recorrer, con la marca de la unión donde caerá (`soltarClip`), y el cabezal se queda donde se apretó. Soltarlo junto a sí mismo no cambia nada; Escape o un puntero perdido cancelan. Va por `reordenarClip` (`Editor.tsx`): cambia `orden`, se guarda como cualquier edición y se deshace con Ctrl+Z. Antes de #114 el arrastre lanzaba un error en cada movimiento y nunca reordenaba.
- [x] Borrar cerrando hueco (la pista es lineal), mover, multi-selección (Ctrl+clic), copiar/duplicar (Ctrl+D), bloqueo/ocultar de pista.
- [x] Velocidad/reverse/freeze, crop y reencuadre (`9:16` / `16:9` / `1:1`).
- [x] Keyframes básicos de zoom/posición/escala/opacidad.
- Sin verificar: el bloque de audio enlazado se dibuja con la duración de la fuente y no entre la velocidad (auditoría, `Editor.tsx:1024-1036`); que el color y los filtros por CSS se vean igual que el `eq` de ffmpeg.

### F4 Texto/subtítulos/transiciones (parcial)

- [x] Textos encima con plantillas y estilo; exportan por el mismo overlay de Remotion (`unir.py:1370-1386`).
- [x] Las 12 transiciones de `unir.py` expuestas con duración (`shared/recortes.ts:280-309`) y vistas como en el MP4.
- [ ] Subtítulos de un video recién hecho: `unir.py` los saca de su transcripción cuando `recortes.json` no tiene `subtitulos` (`unir.py:1368-1369`), y el Editor solo lee `recortes.json` (`server/recortes.ts:1081`): no hay pista, ni texto en la previa, ni estilo.
- [ ] «Auto» no da los mismos subtítulos que el export: `subtitular.py:60-79` transcribe los clips crudos pegados (sin `desde`/`hasta`/`quita`, corte automático ni transiciones) y en escenas TTS la voz de Veo. Ya no pisa `revision/transcripcion.json` (#60).
- [ ] Una vez guardados, los subtítulos quedan en tiempo de salida: recortar un clip después no los mueve. Las palabras tienen tiempos proporcionales, no los de Whisper.
- [x] Editar palabra por palabra, importar/exportar `.srt` y estilo (plantilla, colores, acento, tamaño, Y), cuando ya hay una lista.

### F5 Color/efectos/exportación (completa)

- [x] Filtros y ajustes de color con intensidad y keyframes (previa por CSS, aproximada).
- [x] Keyframes de escala, giro, posición y opacidad en el export como en la previa (`imagen()` de `unir.py`): `perspective` lleva las cuatro esquinas a tamaño fijo y `eq` funde a negro, solo en los clips que los mueven (#262).
- [x] El export no corre los colores: cada tramo sale de Ut Video etiquetado BT.709 (`setparams` en `hacer_tramo`), como lo codifica el MP4, y la capa de subtítulos pasa de RGB a YUV con esa misma matriz. Sin etiqueta, Ut Video guarda BT.601 y FFmpeg 8 o más nuevo convertía de BT.601 a BT.709 al codificar (#283).
- [x] Export preset (`9:16` / `16:9` / `1:1`, resolución, fps/bitrate/códec) con progreso real.
- [ ] «Rearmar» no repite el montaje del agente: `lanzarRearme` solo pasa el preset (`server/recortes.ts:647-653`). Se pierden `--hasta`, `--sin-subtitulos`, `--forzar`, `--duracion` y `--sin-recortar`; un proyecto que necesitó `--forzar` falla al rearmar. El corte automático se lee con un decimal (`unir.py:247`, `server/recortes.ts:280-293`).
- [ ] La portada no está en el Editor: `unir.py:1432-1440` la vuelve a poner como primer cuadro y el export dura un cuadro más que la línea de tiempo.

### F6 Agente por acciones (parcial)

- [x] API tipada: `GET /timeline`, `POST /timeline/acciones`, `GET /estado` (`server/recortes.ts:829-837`).
- [x] Acciones idempotentes y auditadas (`revision/acciones.jsonl`): `split`, `trim`, `move`, `delete`, `duplicate`, `reorder`, `detachAudio`, `setVolume`, `setFade`, `setTransition`, `setSpeed`, `addText`, `setKeyframes`, `render` (`shared/recortes-acciones.ts:156-170`).
- [x] La UI refresca por evento (`recortes` / `timeline`, `App.tsx:140`).
- [ ] Ninguna acción para subtítulos, su estilo, color/crop, líneas de voz ni portada.
- [ ] El agente no usa las acciones: `server/mcp.mjs` no tiene herramienta de línea de tiempo y `NOVELA.md:212-218` le dice que edite `recortes.json` a mano.

## Lo que falta (Spec 15, #14)

Las fases del comentario de la auditoría en #14, una área cada una:

- **15.A** Guardar el montaje: el corte exacto por clip y las banderas de `unir.py` en el proyecto; «Rearmar» las repite.
- **15.B** Pista de subtítulos: los que quema `unir.py`, anclados al clip, con «Auto» en tiempo de salida y la hoja de estilo compartida con `overlays/`.
- **15.C** Separar audio: selección sin enlace y los cuatro fallos de F2.
- **15.D** Pista de voz TTS: líneas de `voces/*.json`, editar y regenerar una.
- **15.E** Portada en el Editor, con su cuadro de más.
- **15.F** Acabado de audio: master y limpieza visibles, una sola regla de ducking.
- **15.G** El agente: acciones de subtítulos, voz y portada, herramienta MCP o skill, y este documento al día.

## Sin verificar

- Todo lo de la auditoría que necesita Whisper o la UI en el navegador: el ASS de respaldo frente al overlay de Remotion, si `overlays/node_modules` viaja en la app empaquetada, el ancho del audio enlazado con velocidad y el color por CSS frente a ffmpeg.
- `devnovela`: la auditoría cubre los dos estilos por `unir.py`, pero la prueba de la API se hizo con `frutinovela`.

## Criterios de seguridad

- Guardado atómico (`server/disco.ts:guardar`), validación estricta.
- Sin rutas fuera del proyecto; solo proyectos con clips.
- No rearmar mientras hay agente trabajando o rearme en curso.
- Cambios no destructivos; media fuente intacta.
- Render final separado de preview.
