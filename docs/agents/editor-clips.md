# Editor de clips (frutinovela / videos con `clips`)

Estado real (revisado en código) y plan de implementación. No inventar funciones: lo que no esté aquí marcado como hecho, no existe.

## Estado actual (base)

- Card de clips: `cards.json` (`frutinovela`, `clips: true`, salida `out/<estilo>-*.mp4`).
- UI hilo: `web/src/Estudio.tsx` monta `web/src/Editor.tsx` en fase Video; `LineaDeTiempo.tsx` muestra regla, escenas/piezas/audio, cabezal, zoom, scrub con sonido, rango con Shift.
- Modo clips: `Editor.tsx` usa `useRecortes()` (`web/src/RecortesClip.tsx`) cuando `GET /api/recortes` devuelve clips. Modo edición: monitor preview (`MonitorRecortes`) + timeline con recorte.
- Reproducción del monitor: `web/src/reproduccion-clips.ts` (sin React, probado en `reproduccion-clips.test.ts`). Dos `<video>` se relevan; el que suena va delante (`apilar`, `z-index` dentro de `.monitor`, que aísla sus capas) y el que sale se retira (`retirar`) en el mismo cuadro del corte o del final de la transición. Delante no puede decidirlo el orden de la página: así se congelaba la imagen (#45). Cada unión llega a su hora, como en `unir.py`: el corte en el cuadro de pantalla más cercano al final del tramo y la transición `tr` antes, sin que los desvíos de un relevo se sumen al siguiente (`deuda`); si alguna unión lleva transición, las demás pasan con un `fade` de `CORTE_SUTIL` (`programaDe`), y los fundidos pintan con los pesos de xfade (`pesos`), con blanco debajo en `fadewhite` (#49). Lo que xfade pinta píxel a píxel va por el lienzo de cada video (`Entorno.lienzo`, `pintarLienzo` en `RecortesClip.tsx`), un `<canvas>` que copia su imagen: `pixelize`, el mosaico de `bloquePixelize` (cada cuadro con el color de su centro); `dissolve`, lo que entra en los píxeles exportados que ya pasaron, vistos como el navegador reduce el MP4 al monitor (`MascaraDisolver`, armada antes de la unión) (#67). En `slide*` los dos se corren enteros y pegados (`translate`); en `circle*` y `radial`, el de encima se ve por una `mask-image` con el borde suave de xfade (`mascaraBorde`): un `radial-gradient` en medias diagonales o un `conic-gradient` que gira, con la rampa `smoothstep` en tramos rectos (#70). Así las 12 transiciones de `unir.py` se ven como en el MP4; la máscara sigue los keyframes del clip, que en el MP4 no la mueven.
- Modo post (estilos de motor): la previa del monitor es la composición Remotion en vivo (el mismo iframe/marcos/postMessage de `useMonitor`, en `MonitorRecortes` con `motor={m}`); los cambios de `public/edicion.json` se ven al instante y la opción «Motor» del selector se oculta (sería la misma vista). El audio del iframe solo suena si el clip trae audio propio; si no, lo dan las pistas como en el export. En `clips` nada cambia: la previa sigue siendo el montaje de videos.
- Edición manual ya existente: trim por bordes, corte (split) por marca, quitar tramo izq/der, borrar bloque, cortes internos con `Juntar`, transición por unión (5 opciones UI), undo/redo por teclado, tira de fotogramas armada con un índice de miniaturas por fuente (`server/tiras.ts`, `web/src/TiraClip.tsx`), guardar `recortes.json`, rearmar con `skills/video-base/scripts/unir.py`.
- Backend: `server/recortes.ts` (`GET/POST /api/recortes`, `/estado`, `/tiras`, `/rearmar`, `/hilo`). Guarda atómico con `guardar()`. `unir.py` aplica `desde/hasta/quita/cortes/transicion`, recorte por voz (Whisper), subtítulos, TTS por personaje, master de audio, xfade.
- Limitación actual: 1 pista efectiva de clips (lineal), sin pistas de audio separadas, sin separar audio, sin volumen/fades por clip, sin reorder drag&drop, sin inspector completo, sin acciones estructuradas para agente, preview web no igual a render final.

## Objetivo

Editor tipo CapCut para clips: manual y con agente, profesional, limpio, seguro, fluido. Misma fuente de verdad para UI y agente; render final no destructivo por `unir.py`/ffmpeg.

- UI/UX tipo CapCut:
  - Centro: Monitor + Inspector lateral contextual (propiedades de Clip, Audio o Unión; nunca una barra aplastada encima de las pistas).
  - Abajo: Línea de tiempo multipista con cabecera izquierda por pista (Mute/Ocultar/Bloquear), barra superior de edición (Split, Separar audio, Eliminar, Undo/Redo, Snap, Atajos, Zoom) y controles directos en la pista Audio (línea de volumen arrastrable arriba/abajo + manijas de Fade In/Out).
  - Derecha del estudio: Chat del agente (colapsable), que opera el mismo motor mediante acciones estructuradas (F6).

## Modelo (fuente de verdad)

Archivo del proyecto: `recortes.json` (compat v1) evolucionado a v2 versionado.

- v1 (actual, soportado): `{ "esc-01": { "desde", "hasta", "transicion", "quita": [[a,b]], "cortes": [{t,transicion}] } }`
- v2 (objetivo): `version: 2` + datos por clip, orden y pistas. Campos nuevos opcionales y compatibles:
  - clip: `desde`, `hasta`, `quita`, `cortes`, `transicion`, `volumen` (0-2), `silencio`, `fadeIn`, `fadeOut`, `audioSeparado` (bool), `audioOffset`.
  - global: `orden` (ids), `audios` (`id`, `nombre`, `src`, `inicio`, `fin`, `en`, `volumen`, `silencio`, `fadeIn`, `fadeOut`, `ducking`, `origenClip`).
  - siguientes fases: pistas de texto/subtítulos, transformaciones/keyframes, velocidad y color.
- Reglas: validar nombres contra clips reales, rangos dentro de duración, guardar atómico, nunca tocar media fuente; render siempre regenerable.

## Fases

### F0 Contrato y compat (completa)

- [x] Documento de plan/estado.
- [x] Tipos/utilidades compartidas para normalizar v1/v2 (`shared/recortes.ts`).
- [x] Server valida/normaliza con el modelo compartido.
- [x] Web usa el mismo modelo (sin cambiar comportamiento).
- [x] Tests de lógica pura (rangos/cortes/posiciones).

### F1 Timeline pro (completa)

- [x] Reducer de estado, selección clara, autosave con indicador.
- [x] Undo/redo visible.
- [x] Snap a segundos/frames/playhead, atajos visibles.
- [x] Virtualización ligera de filmstrips/bloques y menos renders.

### F2 Audio e Inspector tipo CapCut (completa)

- [x] Inspector lateral contextual junto al monitor (Clip / Audio / Unión) quitando la fila de controles dentro de la línea de tiempo.
- [x] En la fila Audio: línea horizontal de volumen arrastrable arriba/abajo sobre la onda (0–200% con tooltip en vivo), manijas visuales de Fade In/Out y botón Mute en la cabecera izquierda de la pista.
- [x] Pistas: video enlazado + audio separado + música/audios del proyecto o importados.
- [x] **Separar/desprender audio** por clip (acción UI/agente), enlazar/desenlazar.
- [x] Volumen, mute, fade in/out, ducking (atenuar música bajo voz), `audioOffset` y split/mover/recortar/borrar directo en pista de audio.
- [x] `unir.py` y vista previa (`MonitorRecortes`) respetan volumen, fades, audio separado, ducking y mezcla real.

### F3 Edición video completa (completa)

- [x] Reordenar drag&drop, ripple delete/cerrar hueco, mover, multi-selección, copiar/duplicar, bloqueo/ocultar de pista.
- [x] Velocidad/reverse/freeze, crop y reencuadre (`9:16` / `16:9` / `1:1`).
- [x] Keyframes básicos de zoom/posición/escala/opacidad.

### F4 Texto/subtítulos/transiciones (completa)

- [x] Subtítulos editables palabra por palabra desde transcripción, importar/exportar `.srt`, overlay texto con plantillas/estilo.
- [x] Todas las transiciones de `unir.py` expuestas con duración configurable.

### F5 Color/efectos/exportación (completa)

- [x] Filtros y ajustes visuales/color básicos con intensidad y keyframes.
- [x] Export preset (`9:16` / `16:9` / `1:1`, resolución, fps/bitrate/MP4) con progreso real.

### F6 Agente por acciones (completa)

- [x] API/MCP tipada: `GET /timeline`, `POST /timeline/acciones`, `GET /estado`.
- [x] Acciones idempotentes y auditadas (`revision/acciones.jsonl`): `split`, `trim`, `move`, `delete`, `duplicate`, `reorder`, `detachAudio`, `setVolume`, `setFade`, `setTransition`, `setSpeed`, `addText`, `setKeyframes`, `render`.
- [x] UI refresca por evento; agente usa acciones, no edición ciega de JSON.

## Criterios de seguridad

- Guardado atómico (`server/disco.ts:guardar`), validación estricta.
- Sin rutas fuera del proyecto; solo proyectos con clips.
- No rearmar mientras hay agente trabajando o rearme en curso.
- Cambios no destructivos; media fuente intacta.
- Render final separado de preview.
