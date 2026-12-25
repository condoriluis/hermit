# Edición manual unificada (`public/edicion.json`, canal V8)

El contrato con el que el usuario retoca un video desde el Editor **sin agente**: un solo botón
«Exportar MP4», previa en vivo dentro del propio Editor y subtítulos editables palabra a palabra.
Implementado y verificado en **video-explicativo**; es el patrón que replica cada estilo del motor.

Documentos relacionados: la declaración del motor (`src/edicion.json`) está en
`docs/agents/editor-declaracion.md`; el editor de clips (frutinovela) en `docs/agents/editor-clips.md`.

## Los dos `edicion.json` (no confundir)

| Ruta                             | Qué es                                                                                    | Quién escribe                                       | Quién lee                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------- |
| `<proyecto>/src/edicion.json`    | Declaración del motor: escenas, pistas de sonido, textos, subtítulos medidos              | `declarar.py`/`escribir.mjs`/`hacer.py` de la skill | `leerDeclaracion()` en `server/recortes.ts` → carriles del Editor |
| `<proyecto>/public/edicion.json` | **Edición a mano del usuario** (V8): estilo y contenido de subtítulos, entrada de escenas | El Editor (`POST /api/sessions/<id>/edicion`)       | La plantilla Remotion durante el render y la previa en vivo       |

`public/` entra en el bundle del render (`staticFile`), así que la plantilla la lee igual al
renderizar que en la previa — el MP4 sale con la edición sin pasos extra.

## El contrato de `public/edicion.json`

```jsonc
{
  "subtitulos": {
    "tamano": 74,              // px, 20–200
    "color": "#rrggbb",        // color del texto
    "fuente": "anton",         // id del registro global shared/fuentes.ts
    "desplazaX": 0,            // px, −600…600
    "desplazaY": 0,
    "cajaColor": "#2f80ed",    // color de la caja de la palabra marcada
    "frases": [                // si está, REEMPLAZA a las medidas por la voz
      { "palabras": [ { "t": "cebolla", "s": 0.19, "e": 0.53, "clave": true, "caja": true, "icono": null } ] }
    ]
  },
  "escenas": {
    "<id-de-escena>": { "entrada": "desenfoque" | "destello" | "fundido" }
  }
}
```

- Lo que no se declara queda como el estilo lo trae; un video sin el archivo (los de antes) renderiza
  igual que siempre.
- `edicionValida()` en `server/edicion-manual.ts` valida y descarta lo que no reconoce (colores `#rrggbb`,
  fuente del registro, tiempos `s<e`, topes de frases/palabras).
- `capas` (los textos cambiados) y `material` (las fotos y los clips cambiados) solo los escribe el guardado del Editor:
  este POST deja los del disco. Su formato está en [`editor-declaracion.md`](editor-declaracion.md).
- `frases` solo reemplaza el contenido de los subtítulos; la sincronía de escenas y el resto del
  video siguen yendo por la voz real (`voz.json`/`momento.json`).
- Marcas por palabra: `clave` (negrita), `caja` (palabra con caja de selección), `icono` (glifo o
  imagen de `public/`). Cada estilo las interpreta a su manera o las ignora.

## Piezas del sistema

### Servidor

- `POST /api/sessions/<id>/edicion` (`server/etapas.ts`): valida con `edicionValida`, escribe
  `public/edicion.json` atómico (`guardar()`) y avisa `evento: 'timeline'` para que el Editor
  refresque la línea.
- `GET /api/sessions/<id>/archivo?ruta=public/edicion.json`: el Editor la lee una vez y la mantiene.
- `server/recortes.ts`: en modo `post`, fusiona `subtitulos.frases` de `public/edicion.json` con la
  declaración para que la línea y el inspector muestren el contenido efectivo.

### Editor (`web/`)

- `EdicionSubtitulos` (inspector de la pieza «Subtítulos»): tamaño, color, fuente (las del registro
  con `familia`), posición X/Y y color de caja. Escribe `subtitulos.*` en `edicion.json`.
- `SubtitulosPropiosEditor`: contenido palabra a palabra — texto, tiempos `s`/`e`, marcas
  clave/caja/icono, añadir/quitar/duplicar líneas, import/export `.srt`. Escribe `subtitulos.frases`.
- Solo aparece cuando la declaración marca `estiloSubtitulos` (`subtitulosPropios`): el estilo tiene
  subtítulos propios dentro del render, no una capa quemable por `unir.py`.
- `EdicionEscena`: entrada de cada escena del motor (`escenas.<id>.entrada`), cuando la plantilla
  publica `__hermitEscenas` con id.

### Previa en vivo dentro del Editor

Para proyectos `post` con motor Remotion (`m.motor`), el monitor del Editor **es la composición
en vivo**: `MonitorRecortes` monta el mismo iframe/marcos/`postMessage` de `useMonitor`
(`ir`/`play`/`pausa`/`velocidad`/`silencio`/`bucle`), registrado en `m.elems`, y lo conduce con el
`m.reloj` compartido — playhead, clics en la línea, atajos y barra de progreso funcionan igual que
con un `<video>`.

- El selector de vistas queda `Editor | Exportado` (la vista «Motor» sería la misma).
- Audio: el sonido del iframe solo suena si el clip trae audio propio; si no, lo dan las pistas
  declaradas (`dec-voz`, `dec-musica`, `dec-sfx-*`) por el pipeline normal — igual que el export.
- Las ediciones de `public/edicion.json` se ven al instante porque la plantilla las **vigila**
  (`vigilarEdicion`, ver abajo); el motor rehace la versión y el marco nuevo reemplaza sin parpadeo.
- Límite conocido: ediciones de clip sobre el MP4 (recorte, transición, crop, color, keyframes) no se
  ven en la previa — la composición no las conoce; se aplican al exportar.

### Un solo «Exportar MP4»

`lanzarRearme` en `server/recortes/exportar.ts`:

1. Si el proyecto es `post`, su skill tiene `scripts/final.py` y `src/` o `public/` quedaron más
   nuevos que el MP4 de `out/` (`renderViejo`), corre primero `final.py` — re-dibuja la composición
   leyendo `public/edicion.json`.
2. Después `unir.py --post` siempre: rearma con audio declarado, textos, preset de exportación
   (resolución/fps/bitrate/codec) y portada. Las copias `maestro-*` se arman **después** del render
   y re-stat el origen, para no servir píxeles viejos.
3. Progreso unificado: «Renderizando video» (0–65 %) → «Armando el video» (65–100 %).

Si nada cambió en la composición, solo corre el paso 2 (rearme rápido: cambiar la resolución no
gasta un render).

### La plantilla (patrón por estilo)

Cada plantilla del motor que quiera el canal V8 necesita:

1. `src/edicion.ts` con `leerEdicion()` (`fetch(staticFile("edicion.json"))`, `{}` si no está),
   `vigilarEdicion(setEdicion)` (relee cada ~1,5 s y avisa solo si cambió la firma JSON) y un
   `EdicionContexto`/`useEdicion`.
2. La raíz (`Video.tsx` o similar) lee una vez al montar, corre `vigilarEdicion` y envuelve la
   composición en el provider.
3. Cada pieza editable consume `useEdicion()`: aplica `tamano`, `color`, `fuente`, `desplazaX/Y`,
   `cajaColor` y `frases` (que reemplaza a las frases medidas).
4. `fuente` se resuelve contra el registro global `shared/fuentes.ts`: la plantilla carga las
   familias con `@remotion/google-fonts` y expone un mapa `id → fontFamily` (ver `tema.ts` del
   explicativo). Estilos con fuentes propias en `public/fonts` (p. ej. stickman) pueden resolver el
   mismo mapa con `FontFace` local — la clave es que el id del registro termine en la familia CSS
   correcta.
5. `scripts/final.py` para que «Exportar MP4» re-renderice (ver `skills/video-explicativo/scripts/final.py`
   y `video-base/scripts/remate.py`).
6. La declaración (`src/edicion.json` del proyecto) debe traer `subtitulos[]` y
   `estiloSubtitulos` para que el Editor ofrezca el editor de subtítulos propios.

### Fuentes globales (`shared/fuentes.ts`)

Registro único de las 17 familias de los 13 estilos: `{id, nombre, familia, ass}`. `familia` es el
nombre CSS que carga una plantilla Remotion; `ass` el `.ttf` que `unir.py` quema con libass (deben
existir en `video-base/assets/fonts`). El Editor filtra por `familia` para el selector de la
plantilla; los estilos que queman por ASS usan el id directo.

## Estado por estilo

| Estilo                    | `vigilarEdicion` + provider                              | Editor subtítulos propios      | `final.py`             | Previa viva en Editor |
| ------------------------- | -------------------------------------------------------- | ------------------------------ | ---------------------- | --------------------- |
| video-explicativo         | Sí                                                       | Sí (frases + estilo + escenas) | Sí                     | Sí (verificado)       |
| video-documental          | Pendiente                                                | Pendiente                      | Sí (`terminar.py`)     | Pendiente             |
| video-crimen              | Pendiente                                                | Pendiente                      | Sí (`remate.py`)       | Pendiente             |
| video-top                 | Pendiente                                                | Pendiente                      | Sí (`remate.py`)       | Pendiente             |
| video-politica            | Pendiente                                                | Pendiente                      | Sí (`remate.py`)       | Pendiente             |
| video-reddit              | Pendiente                                                | Pendiente                      | Sí (`remate.py`)       | Pendiente             |
| publicidad                | Pendiente                                                | Pendiente                      | Sí (`remate.py`)       | Pendiente             |
| video-el-diff             | Pendiente                                                | Pendiente                      | Sí (propio)            | Pendiente             |
| reel-collage              | Pendiente                                                | Pendiente                      | Sí (propio)            | Pendiente             |
| video-propio              | Sí (`capas` y entradas)                                  | No (sus líneas, por `capas`)   | Sí (`terminar.py`)     | Pendiente             |
| video-stickman            | Sí                                                       | Sí                             | Sí (`final.py` propio) | Sí                    |
| frutinovela / video-clips | No aplica (modo `clips`: subtítulos son capa del Editor) | —                              | —                      | Ya era viva           |

«Pendiente» = la infraestructura del Editor ya aplica (un solo botón, previa viva si hay motor);
lo que falta es que cada plantilla lea `public/edicion.json` y su `final.py` exista, estilo por
estilo, sin tocar los proyectos ya hechos salvo copia de los archivos de la plantilla.

## Verificación

- `npm run typecheck` y `npm test` tras tocar `web/`/`shared/`/`server/`.
- `npm run comprobar-skills` tras tocar `skills/`.
- Manual: cambiar fuente/color/caja en el inspector → ver el cambio en la previa del Editor sin
  exportar → «Exportar MP4» → el MP4 sale con el cambio (y el monitor se actualiza solo).
