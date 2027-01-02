# video-base

Lo que comparten los estilos de vídeo: el lote, los errores ya vistos y los scripts. No es una skill (no tiene
`SKILL.md` ni card): la leen y la usan las skills de cada estilo, que se quedan solo con lo suyo.
Es para videos: una imagen, una publicación, un artículo y una presentación siguen las guías de `guias/`, al lado, y de aquí
solo usan scripts.

- **La usan:** `reel-collage` y `video-explicativo` (sus scripts, `LOTE.md` y este archivo; `video-explicativo`, también
  las huellas), `video-documental` (el motor, `hermit.py`, `chrome.mjs`, el render, masterizar y comprobar), los estilos de clips de
  Flow —`novela-clips` y los que lleven `clips: true`— (`NOVELA.md`, `FLOW.md`, `hermit.py`, `sonido.py`, `unir.py`,
  la hoja, masterizar, comprobar y la portada), `video-crimen`, `video-top`, `publicidad`, `video-politica`, `historia-real`, `mapas-animados`, `por-dentro` y el de
  historias narradas (`subtitulos.py` y el motor declarativo, con su `comp.py`), los estilos que hace
  cada quien con `crear-estilo` y los procesos de Python de Hermit (`hermit.py`).
- **`video-el-diff`** se hace con el motor común ([`MOTOR.md`](MOTOR.md), `scripts/momentos.py`), pero su plantilla y
  su director son suyos: el usuario los afina a mano, y desde aquí no se les mueve nada. Además toma prestados
  `chrome.mjs`, `recorte.py`, `momentos.py`, `hermit.py`, la portada (`PORTADA.md`, `portada_sin_ia.mjs`) y
  `comprobar.mjs`, así que un cambio en ellos también le llega.

| Archivo | Qué es |
|---|---|
| [FORMATO.md](FORMATO.md) | Vertical u horizontal: un estilo hace los dos salvo que su card diga menos, y qué cambia de uno a otro (`Formato:` del mensaje) |
| [IDIOMA.md](IDIOMA.md) | En qué idioma va la pieza y qué lo sigue: guion, texto en pantalla, título, subtítulos, portada y cifras (`Idioma:` del mensaje, solo en las cards con más de uno) |
| [LOTE.md](LOTE.md) | Lo que cambia cuando el vídeo es uno de un lote; solo se lee si el mensaje trae `Lote:` |
| [PORTADA.md](PORTADA.md) | La portada que todo vídeo vertical lleva de primer fotograma, en el estilo de su vídeo, y la miniatura de YouTube del horizontal |
| [VOZ.md](VOZ.md) | La voz que el usuario elige al pedir el vídeo (`Voz:` del mensaje): mandarla él o generarla tú en AI Studio con el MCP `voz` |
| [FLOW.md](FLOW.md) | La línea `Imágenes:` (con ChatGPT o con Google Flow) y los clips de Flow, con lo que gastan |
| [SERIES.md](SERIES.md) | Las series (`series/`), formatos fijos del canal para todo estilo: Hermit las ofrece al crear un vídeo; solo se lee si el mensaje trae `Serie:` |
| [DURACION.md](DURACION.md) | La línea `Duración:`: en los estilos con `clips` se reparte entre clips de 8 s; en los demás es la del video terminado |
| [MOTOR.md](MOTOR.md) | El motor: un vídeo desde `momentos.json` (qué se ve en cada palabra) y un `hacer.py` que hace lo demás. El contrato que siguen el explicativo, el documental y El Diff, y con el que nace un estilo nuevo |
| [CONVERSAR.md](CONVERSAR.md) | Cómo atender un cambio que piden desde el estudio: el bloque `<estudio>`, cuándo preguntar, cómo contestar y qué no cambia el MCP `editor` en cada estilo |
| [MATERIAL.md](MATERIAL.md) | El material con licencia: los bancos (Mixkit, Commons, archive.org, NASA), las referencias, `buscar.py` y la regla de anotar fuente y licencia en todo estilo que use archivo |
| `scripts/` | Las herramientas (abajo) |

`<base>` es esta carpeta, `video-base`, junto a las skills de cada estilo.

## Errores ya vistos

Una regla por línea, con su porqué. Las de un solo estilo van en su skill; las que piden un cambio en un script, mejor
en el script.

### Windows, Python y FFmpeg

- El Python de Hermit se lanza siempre con `-E -s -B -X utf8` (`scripts/hermit.py` ya lo hace). Sin `-B` reescribe sus
  `.pyc`, Hermit cree que el entorno se dañó y vuelve a bajar 4 GB. yt-dlp va como módulo (`-m yt_dlp`): el `.exe` no
  arranca.
- Los parches de varias líneas van en un `.py` o con la herramienta de edición, no en un heredoc de bash. Y al escribir
  un archivo desde Python en Windows, `newline="\n"`: si no, lo pasa a CRLF y el diff sale entero.
- FFmpeg dentro de un ciclo de la shell, con `-nostdin` (se come la entrada del ciclo).
- En `drawtext`, la ruta de la fuente en Windows se escapa: `C\:/Windows/Fonts/arial.ttf`.
- H.264 en `yuv420p` pide ancho y alto pares.
- Remotion saca `yuvj420p` (rango completo) aunque se le pida `--pixel-format=yuv420p`; hay reproductores que lo ven
  lavado. Hace falta además `--color-space=bt709`. `comprobar.mjs` lo marca.
- `loudnorm` solo no limita el true peak: un episodio salió a +0,7 dBTP. `masterizar.mjs` limita con sobremuestreo.

### Los clips de Flow (Veo)

- Veo suelta sonidos que nadie pidió (risas, suspiros, murmullos) si el prompt los insinúa: la ficha de voz con
  palabras de actuación (`laughing`, `breathy`, `dramatic`), la acción descrita como sonido (`angrily`, `sighs`) o
  un cierre que no lo prohíbe. La regla está en `NOVELA.md` y `FLOW.md`: el audio es solo la línea dicha y el cierre
  del prompt lleva `no laughter, no sighs, no non-verbal sounds`.
- Veo le da la línea a quien mejor parece hablar en el primer cuadro, no a quien dice el guion: en una frutinovela, la
  línea de la piña la dijo la manzana (boca de él, 103 Hz) y el acta cambió de mano entre clips. Los nombres no le
  dicen nada. Un hablante por clip, nombrado por su aspecto y su sitio, delante y de frente; los demás `does not speak,
  keeps mouth closed`; y el cuadro se revisa antes de gastar (`NOVELA.md`, «Quién habla en el clip» y paso 5).

### El disco

- Un render deja gigas: un `bundle()` de Remotion copia `public/` entero a %TEMP% y no lo borra. Empaqueta con
  `remotion.cjs` (`empaquetar`), renderiza después de `comprobar_disco` (`espacio.py`) y no metas en `public/` lo que el
  video no usa (la grabación original va en `fuentes/`). Un video nuevo enlaza su `node_modules` (`enlazar_modulos`):
  nunca lo copies de otro, y no corras `npm install` dentro de un video, cambiaría el de todos. Si a un estilo le falta un
  paquete, va en el `package.json` y el `package-lock.json` de su plantilla.

### Lo que adjunta el usuario

- Cada imagen del mensaje trae su ruta en una línea `Imagen adjunta: <ruta>` (en `data\attachments` de Hermit). Si va en
  el video, cópiala a `public/` de la raíz del proyecto (la carpeta con su `package.json`, la de `Carpeta:`) y úsala con
  `staticFile('<nombre>')`: Remotion no sirve una ruta absoluta ni una de fuera de `public/`, y el primer render salía
  sin ella. No la busques por el disco ni la pidas otra vez.

### Chrome y la captura

- Nunca una ruta fija a Chrome con su versión: se rompe con la siguiente actualización. `chrome.mjs` lo busca solo, y
  `CHROME` lo fuerza.
- Espera a `document.fonts.ready` antes del primer fotograma, o el primero sale con la fuente de reserva.
- El agente de Chrome headless (`HeadlessChrome`) está bloqueado en x.com; Edge headless no baja de ~500 px de ancho.

### El turno

- No cierres el turno con el vídeo a medias. Si una comprobación falla (`medir.py`, `comprobar.mjs`), arregla lo que dice
  y vuelve a renderizar hasta que pase: un vídeo de Codex cerró su turno con un borrador que no pasaba la de movimiento
  y el usuario se quedó esperando. Hermit lee de las etapas de la card lo que falta y te pide que sigas, pero cada vuelta
  cuesta. Cierra solo con el vídeo y la portada hechos, o con una pregunta cuando necesites algo que solo puede darte el
  usuario (su voz, una foto, elegir).

### Revisar

- Hojas de contacto, no cuadros sueltos: un revisor que abrió 90 imágenes sueltas gastó la mitad de su costo en eso.
- Revisa cada momento cuando ya terminó de entrar (al 85–95 % de su tramo), no al 70 %: lo que aún se está dibujando
  parece un error y no lo es.
- El audio no lo oyes. Compruébalo por cifras (`masterizar.mjs`, `comprobar.mjs`) y, si hay voz,
  transcribiéndolo (`hermit.transcribir`). Dile al usuario qué no pudiste comprobar.

## Un estilo nuevo

Su skill dice lo suyo y usa de aquí lo que ya existe: si te ves copiando un párrafo o un script de otro estilo, va
aquí. Nace con su card en `cards.json` de Hermit, con sus `etapas`, cada una con su `fase` (`idea`, `guion`, `sonido`,
`video` o `entrega`: Idea · Guion · Sonido y voz · Video · Entrega, ver `FASES` en `shared/types.ts` de Hermit). `listo`
es el glob que la da por hecha y, si no dice otra cosa en `muestra`, lo que el panel enseña de ella. El video terminado
es el de la etapa «Video». Hace los dos formatos, vertical y horizontal ([FORMATO.md](FORMATO.md)): su plantilla
compone los dos y su skill dice, en su sección «Formato», cómo se acomoda en cada uno. Lleva su portada
([PORTADA.md](PORTADA.md)): su skill dice cómo se ve la suya, su `final.py` la vuelve a poner si ya existe (solo en
vertical) y su card tiene la etapa «Portada» (fase `entrega`).

Su `--revisa` comprueba lo que hace único y serio a un video, con lo de aquí: los datos contra su fuente (`hechos.py`), los
tratamientos y los videos vecinos (`variedad.py`), lo que dura (`monetizar.comprobar`) y, si tiene versión larga, sus
capítulos (`capitulos.py`). «Historia real» los usa todos: míralo como ejemplo.

## Los scripts

Todos dicen cómo se usan si los corres sin argumentos. Node sin dependencias y FFmpeg en el PATH.

### Cómo halla un script lo que importa

Primero su propia carpeta y al final `video-base/scripts`: si un estilo tiene un script con el nombre de uno de la base,
gana el suyo. Un `import` que toma el otro archivo no avisa: la prueba del documental tomaba el `sonido.py` de la base.

- **Un script que se corre** pone la base y después, si importa algo de su carpeta, la suya: la última que se pone es la
  primera que se mira. La suya hace falta porque con `python -I` no está.

  ```python
  sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
  sys.path.insert(0, str(Path(__file__).resolve().parent))
  ```

- **Un archivo que otros importan** (los de la base, un `comun.py`) la pone con `sys.path.append(…)`: con `insert` la
  dejaría delante de la carpeta de quien lo importa.
- **Dónde está la base:** desde la ruta del propio script si vive en `skills/`. Solo lo que se copia a un proyecto
  (`plantilla/`) va por `HERMIT_SKILLS`:
  `Path(os.environ.get("HERMIT_SKILLS") or Path.home() / ".claude" / "skills") / "video-base" / "scripts"`.

`server/skills-base.test.ts` sigue cada `import` y falla si no llega a su archivo, también con `-I`. Ahí están, con su
motivo, los scripts con una forma propia.

### Cuáles hay

| Script | Qué hace |
|---|---|
| `masterizar.mjs crudo.wav audio.wav` | −14 LUFS y true peak ≤ −1 dBTP, 48 kHz 24 bits; falla si no lo clava |
| `comprobar.mjs video.mp4 --duracion 10 --fps 30 --tamano 1080x1920` | Códec, tamaño, fps, fotogramas, audio, sonoridad, pico, faststart, negros, arranque vacío |
| `hoja.mjs video.mp4 hoja.png [--n 16 \| --cada 0.25 \| --t …] [--zonas] [--recomprimir 3M]` | Hoja de contacto con tiempos; zonas seguras; prueba de recompresión |
| `hoja.mjs carpeta hoja.png` | Hoja de una carpeta de imágenes |
| `portada.mjs video.mp4 portada.png` | Pone la portada como primer fotograma, en un segundo y sin recodificar el vídeo (si no puede, recodifica); otra vez, la cambia |
| `portada_sin_ia.mjs video.mp4 portada.png --titulo "…" [--horizontal]` | La portada sin cuenta de ChatGPT: un cuadro del vídeo y el título encima, en la zona que se ve; con `--horizontal`, la miniatura de YouTube (1280x720) |
| `portada_ia.py <con> <salida.png> --titulo … --estilo … --que … [--ref …] [--horizontal] [--idioma en]` | La portada generada con IA (Flow, Gemini o ChatGPT, lo que eligió el usuario en `Imágenes:`), con el título en español o en el `--idioma` de la pieza, pensada para correr de fondo mientras se hace la voz y el render; deja `<salida>.json` con su estado y lo que gastó |
| `musica.py --poner <video.mp4> [--pista <audio>] [--bajo 10]` | Le pone música bajo la voz a un video terminado, sin tocar la imagen (`-c:v copy`): la `--pista` que se le dé o, sin ella, una sintetizada del largo del video. La línea `Música:` del primer mensaje manda: `de fondo` a secas = elige una pista de la biblioteca de Hermit (su carpeta va en la línea) o quédate con la sintetizada; una pista concreta = su ruta va entre paréntesis en la línea; `ninguna` = el video va sin música. La biblioteca es `data/musica/` de la app, también en `$HERMIT_MUSICA`: si el usuario pide una pista por nombre en el chat, ahí está |
| `chrome.mjs` (librería) | Busca Chrome o Edge (o el de `CHROME`) y lo abre sin ventana: `abrirChrome({ ancho, alto })` |
| `disco.py`, `disco.mjs` (librerías) | Escribir un JSON entero o nada, en un temporal que luego toma el nombre bueno: `guardar_json(archivo, datos, indent=1, salto=True, ascii=False)` en Python (conserva los permisos del archivo que reemplaza) y `guardar(archivo, texto)` en Node. Todo script que escriba un JSON usa estas. `entera(archivo)`, en Python, dice si el que hay se puede leer |
| `hermit.py`, `fuente.py` | El Python de Hermit (el transcriptor, yt-dlp) y bajar y transcribir un vídeo. `proceso()` dice antes cuánto tardará la voz en este equipo y luego cuánto falta, cada 10 %. WhisperX va de uno en uno en toda la máquina (`turno_gpu`) y, con una NVIDIA, ya cargado (`voz_viva.py`, que se va tras 10 min sin uso): 6 min de voz salen en ~40 s en vez de cargar Whisper cada vez (de 36 s a 10 min con la máquina ocupada), y las descargas de YouTube también (`turno_youtube`): los vídeos de un lote esperan ahí su turno. `vectorizar` usa el modelo de vectores ya cargado (`vectores_vivo.py`, que se va tras 10 min sin uso): un texto nuevo tarda menos de un segundo en vez de ~18. Un video de YouTube que otro vídeo ya bajó se enlaza de su carpeta en vez de bajarlo. `cobertura(dicho, esperado)` compara lo transcrito de un clip con las líneas del guion (cuánto del guion se oyó y cuánto de lo oído era del guion): el `unir.py` de las novelas frena el montaje si una escena dijo otra cosa. `encoder_video(calidad)` da los argumentos del encoder de video medido en este equipo (equipo.json): el de hardware si ganó, o libx264 |
| `huellas.py buscar\|revisar\|cerrar <skill>` | Que ningún vídeo de un estilo salga igual a otro ya hecho: la huella de cada uno (lo que cuenta y cómo se ve, y su hoja de ocho cuadros) en `<skill>/huellas/`, comparada contra todas por el script, que solo dice lo que choca. Python del sistema con numpy y Pillow; los textos, con los vectores de Hermit |
| `banco.py ver\|tomar\|guardar <skill> <serie>` | El banco de historias de una serie, en `<skill>/series/banco/`: las candidatas ya leídas y comprobadas que no se usaron ([SERIES.md](SERIES.md)) |
| `espacio.py` (librería) | El disco: `enlazar_modulos` (un solo `node_modules` por plantilla, en %LOCALAPPDATA%/hermit-modulos, enlazado desde cada video: antes cada uno copiaba ~1 GB), `limpiar_temporales` (las `remotion-*` de %TEMP% que dejan los renders cortados) y `comprobar_disco` (para antes de renderizar sin espacio). Hermit hace lo mismo en Opciones → Espacio en disco |
| `equipo.cjs` (librería) | El render según este equipo: `tarjeta3D()` (avisa si Chrome dibuja el 3D por software), `cuantasPestanas(pide)` y `cuantosNavegadores()`, los que caben en la memoria libre para una escena en 3D; `estimado(cuadros)` y `falta(parte, desde)` para decir cuánto tardará, y `anotarRender()` del final, que Hermit enseña en Opciones → Tu equipo. `medirEncoder()` mide una vez qué encoder de video gana aquí (el de hardware —NVIDIA, Quick Sync, VideoToolbox, Media Foundation— si es ≥15 % más rápido que libx264) y lo deja en `equipo.json`; `encoderArgs(calidad)` da sus argumentos al exportar |
| `remotion.cjs` (librería) | `empaquetar(raiz)`: el `bundle()` de Remotion en una carpeta de %TEMP% que se borra al terminar (la de Remotion se quedaba, con una copia de `public/`). Si el proyecto no tiene `public/edicion.json`, en el paquete va una vacía: sin ella cada pestaña deja un 404. Todo script que empaquete usa este |
| `recorte.py foto.jpg salida.png [--borde]` | Quita el fondo con rembg (o respeta el alfa que traiga) y corta al contenido; con `--borde`, un borde blanco de tijera. También una carpeta entera |
| `dividir_contacto.py hoja.jpg salida/ n1 n2 n3 n4` | Parte una hoja de contacto 2×2 en cuatro imágenes cuadradas (los nombres van en el orden de los paneles). Para los sets que se piden a Flow en una sola llamada ([FLOW.md](FLOW.md)) |
| `sonido.py` (librería) | La limpieza del audio de los clips de Veo (`LIMPIAR`): quita el retumbe, baja el murmullo de fondo y cierra los huecos con una compuerta, sin tocar la voz. La usa el `unir.py` de las novelas (`NOVELA.md`) |
| `pistas.py` (librería) | Las pistas de audio dentro de la composición (el motor en vivo las oye y la línea de tiempo las muestra por separado): `a_public(src, nombre, proyecto)` pasa cada fuente a `public/sonido/<nombre>-<firma>.wav` en 48 kHz estéreo (sin rehacer lo que no cambió), `duracion_wav` mide un WAV y `firma` nombra por contenido. La usan los `hacer.py` que dejan el bloque `sonido` en su JSON de edición |
| `voz_tts.py` (librería) | Voces TTS por personaje en las escenas que lo piden (`voces/esc-NN.json` del proyecto, con el mapa en `voces/personajes.json`): cada línea suena con la voz fija de su personaje vía `/api/voz/generar` de Hermit, el clip conserva su video y `unir.py` monta el audio TTS y los subtítulos del guion. Las escenas sin archivo siguen con el audio de Veo |
| `comprobar_voz.py clips/esc-NN.mp4 dialogos/esc-NN.json` | ¿Veo le dio a cada línea la voz de su personaje? Transcribe el clip (Whisper del Python de Hermit), corta el audio de cada línea y mide su tono real contra la ficha de `dialogos/esc-NN.json`; nombra a cada uno con su `aspecto` (el del prompt): `OK` si cuadra, `FALLA` si sonó con otra voz (p. ej. voz de hombre donde la ficha pide femenina — la transcripción no lo detecta), `dudoso`/`sin medir` si no hay con qué comparar (también si la ficha no dice el género). Solo Python del sistema |
| `arbol_procesos.py` (librería) | Un proceso con todo lo que lanzó: cuánto procesador llevan entre todos y cerrarlos a la vez, sin tocar otros. Lo usa `vigilar` de `unir.py` para cortar un export parado, también si quien se para es el FFmpeg de `masterizar.mjs` o de `portada.mjs` |
| `cancelar.py` (librería) | Ctrl+C en cualquier script que importe `hermit.py`: un renglón sin traza, salida 130, todo lo que lanzó cerrado y el proyecto sin los temporales del render; lo hecho (`out/partes/`, la transcripción) se queda y la corrida que sigue lo usa. `aparte(p)`, para el proceso que ha de seguir vivo |
| `candado.py tomar\|soltar <episodio>` (librería) | Un solo render por episodio a la vez: `tomar` crea `out/.render.lock` con el pid y falla claro si otro render vivo lo tiene (uno cortado se sana solo); `soltar` lo quita solo si es tuyo. Los `final.py`/`terminar.py` de los estilos ya lo llaman; un script propio de render (un `render_video.py` de un estilo agent-driven) lo envuelve igual: `import candado` tras poner video-base en `sys.path`, `candado.tomar(proyecto)` antes de renderizar y `candado.soltar(proyecto)` en un `finally`. Dos renders a la vez se pisaban el `final.mp4` y gastaban el doble |
| `subtitulos.py video.mp4 salida.mp4 --voz voz.wav [--formato vertical\|horizontal] [--estilo minimal\|top\|archivo\|varela\|crimen\|propio] [--acento #RRGGBB] [--offset s] [--hasta s]` | Subtítulos karaoke palabra a palabra (ASS; solo la palabra que suena se pinta en `--acento` o en el del estilo) quemados sobre el vídeo. Los tiempos salen del Whisper sobre `--voz` (o del audio del vídeo); `--offset` los retrasa si el vídeo abre con una tarjeta sin voz y `--hasta` los corta antes del final (para tarjetas de cierre). Los estilos: `minimal` (Bebas Neue), `top` (Anton), `archivo` (Archivo Black), `varela` (Varela Round), `crimen` (Courier Prime), `propio` (Varela Round pequeño por encima de los títulos de escena, el de video-propio); `centro` (el minimal al centro) queda solo por cortes viejos. También librería: un estilo con subtítulos propios los parte con `grupos_de_lineas(palabras, estilo, ancho, alto)` y dibuja cada línea con `palabras_vistas(grupo)`, que deja a cada palabra sus signos («¿», «!», la coma) y solo quita la coma con que acaba la línea: así lo que se mide es lo que se pinta. Nunca limpia los signos por su cuenta |
| `detectar.py video.mp4 [--desde S] [--hasta S] [--fps 3] [--hoja salida.png]` | Detección de caras por muestras con YuNet (`assets/models/`, MIT): `<video>.caras.json` con la caja y score de cada cara cada 1/`--fps` s, y `--hoja` dibuja la rejilla para aprobarla. Primer paso del reencuadre inteligente de `video-clips`; ~60 ms por muestra y salta al tramo sin decodificar desde cero. Solo con el Python de Hermit (opencv-headless) |
| `encuadre.py video.mp4 --desde S --hasta S --ancho W --alto H [--ffmpeg]` | La trayectoria del reencuadre «persona» de `video-clips`: con las caras de `detectar.py` calcula la ventana de crop que sigue a quien habla (zona muerta, paneo de velocidad limitada) y su expresión `crop` para ffmpeg. Librería también (`trayectoria()`, `expresiones()`) |
| `assets/fonts/` | Las tipografías de los estilos y de los subtítulos y textos del Editor, en su copia única (licencias OFL y una Apache 2.0, en `assets/licenses/`). Las 17 de `FUENTES_TEXTO` (Inter, Anton, Archivo Black, Bebas Neue, Varela Round, Courier Prime, Figtree, JetBrains Mono, Permanent Marker, Lilita One, Silkscreen, Newsreader, Playfair Display, Arimo, Bodoni Moda, Caveat y Archivo) las dibujan de aquí los tres: la previa del Editor (`web/src/styles.css`, que Vite mete en la interfaz armada), el overlay de Remotion (`overlays/src/estilos.css`, por ruta dentro de la skill, así la Hermit instalada también las halla) y el ASS (`fontsdir` de ffmpeg). Un solo peso por fuente, el del archivo (Bold en Courier Prime, Figtree, JetBrains Mono, Newsreader, Playfair Display, Arimo, Bodoni Moda, Caveat y Archivo; Regular en las de un solo peso; Inter en SemiBold, Bold, ExtraBold y Black para el ASS); `variable/inter-latin.woff2` es la Inter variable de la previa y del overlay, en subcarpeta para que libass no la cargue. Las portadas usan las mismas vía `--fuente` de `portada_sin_ia.mjs`. Bebas Neue (minimal y clips), Courier Prime (crimen), Anton (top y El Diff), Varela Round (reddit), Archivo Black (política); el documental trae las suyas en `video-documental/assets/fonts`. `assets/sfx/golpe.wav` es el golpe seco de la cuenta regresiva del top (0,3 s, 48 kHz, sintetizado por `scripts/synth-golpe.py` con los helpers de `synth-sfx.py` del documental: sin regalías); los demás de `assets/sfx/` son los que comparten `mapas-animados` y `por-dentro` |
| `comp.py` (librería) | El `Comp` del motor declarativo, uno para los cinco estilos cuyo director escribe la composición entera en `src/edicion.json` (`video-crimen`, `video-top`, `publicidad`, `video-politica` y el de historias narradas): capas de HTML (`clip`), clips de video (`video`, con `filtro` para el `look` del crimen), escenas, la línea de GSAP (`at`) y `write`, atómico. Lo de cada estilo va en los argumentos: `cid` (el prefijo de sus clases, `<cid>-layer`) y los `tokens`, el `audio`, el `title` y el `sonido` al escribir. El director lo importa como a los demás scripts de aquí (`from comp import Comp`, con `video-base/scripts` en `sys.path`); un cambio aquí llega a los cinco, y `server/comp-motor.test.ts` fija lo que escribe. Cada capa sale por `declaracion.py`: su `pieza` es del contrato o falla |
| `declaracion.py` (librería) | El contrato de las capas de `src/edicion.json`, lo que el Editor muestra de cada estilo (`docs/agents/editor-declaracion.md`, «El contrato de las capas»): los tipos (`texto`, `tarjeta`, `subtitulo`, `material`, `adorno`), la tabla de nombres de `pieza` de los 13 estilos (`PIEZAS`), una función por tipo que arma la capa, `subtitulo_medido` para `subtitulos[]` y `escribir`, atómico. Todo estilo que declare capas las escribe con él |
| `monetizar.py <video.mp4 \| voz.wav>` | Con `Duración: 65 a 90 s` ([DURACION.md](DURACION.md)): mide el archivo terminado y sale con ✗ si no dura eso, con cuánto dura y qué cambiar. También librería: un `hacer.py` llama a `comprobar(proyecto, datos, vertical)` con lo de `--revisa` y, con `video=`, al final |
| `hechos.py` (librería) | Que nada se diga ni salga en pantalla sin su fuente: lee `fuentes/investigacion.md` (un `## H1 · …` por hecho, con `Dato`, `Cita`, `Estado`, `Viva` y `Fuente`; el formato, en su cabecera) y `revisar(proyecto, guion, pantalla)` compara con ella números, meses, citas, fuentes distintas y acusaciones, en español o en inglés, todo de una vez en `.errores`. El `nuevo.py` del estilo llama a `preparar(destino)`; en un proyecto de antes, sin esa marca, sale en un solo aviso y no para (con `exige=True`, para siempre). Un estilo con sus hechos en un archivo suyo (`mapa.json`) no los escribe dos veces: `revisar_datos` compara contra él, también las cifras con palabras |
| `variedad.py` (librería) | Que un video no salga igual a otro: `tratamientos(lista, minimo)` para si hay pocos distintos o uno dos veces seguidas; `aspecto_mal(aspecto, ejes)`, si no se eligió bien; y `avisos(proyecto, "momentos.json", huella, ejes)` dice, sin parar, si repite el aspecto (y cuáles están libres), el orden o el arranque de los seis últimos de su estilo en la misma carpeta; con `"aspecto_fijo": true` en el archivo de datos (lo pidió el usuario, o es una serie que lo conserva), del aspecto no dice nada. Para comparar con todos los hechos, por su texto y su imagen, `huellas.py` |
| `capitulos.py` (librería) | La versión corta y la larga: cuánto duran y cuántas palabras piden (`rango`, `palabras`, `guion_mal`, `voz_mal`), los capítulos (`capitulos_mal`), con sus medidas o las del estilo, y `escribir`, que deja `capitulos.txt` como lo pide YouTube y dice lo que no le valdría ([DURACION.md](DURACION.md)) |
| `narracion.py` (librería) | Para un `hacer.py` con voz: `la_voz(proyecto)`, la última de `fuentes/voz/`; `efectos(golpes, total, suyos)`, los sonidos por su nombre, del estilo o de `assets/sfx/`; y `sonar(proyecto, voz, cues, total)`, la mezcla masterizada en `public/sonido.wav` y el `sonido` de `edicion.json` |
| `guion.py` (librería) | Un `guion.md` con partes fijas (`leer_partes`), que abre con la pregunta (`abre_con_pregunta`) y dura lo suyo (`largo_mal`); en qué palabra entra cada momento (`donde_entra`) y sus tiempos sin voz todavía (`parejo`) |
| `pico_audio.py` (librería) | `pegar(mudo, sonido, final)`: el sonido masterizado a un video, sin recodificar la imagen y sin que el AAC pase de −1 dBTP (los golpes secos lo suben hasta 4 dB): lo mide y, solo si se pasa, masteriza más bajo. `revisar(video)`, para uno que ya trae su sonido. Todo estilo pega con él; el Editor (`unir.py`) usa su `bajar_pico` |
| `entrega.py` (librería) | Lo último de un `hacer.py` que dibuja su portada con la composición «Portada»: `con_sonido`, `portada`, `color_de` (el color del título, leído de la hoja del estilo), `comprobado` y `limpiar` |
| `segun_guion.py` (librería) | `corregir(segmentos, corrige, guion, idioma)`: lo que la transcripción oyó mal y, donde la voz dijo lo del guion, sus palabras y sus signos; si dijo otra cosa, queda la voz. De ahí salen los momentos y los subtítulos |
| `numeros.py` (librería) | `numeros_de(texto, idioma)`: las cifras de un texto, con dígitos o con palabras, en español o en inglés, y `iguales`, si un dato es esa cifra con su redondeo. `unidades(palabras, idioma)`, para comparar dos textos: «74» y «setenta y cuatro» son lo mismo. `con_punto(textos)`: los decimales del español, como van en la pantalla (1.3, no 1,3) |
| `medidas.py` (librería) | `cabe(texto, ancho, letra, fuente, renglones)`: con qué letra entra un texto en su hueco, sin navegador, con los anchos de `anchos.json`; `llena`, la letra más grande de un título en su caja. `proporcion(imagen)`: su ancho entre su alto |
| `momentos.py` (librería) | Lo común de los `hacer.py` del motor ([MOTOR.md](MOTOR.md)): anclar cada momento a su palabra, decir todos los ✗ de una vez, la transcripción de la voz con su caché (`segmentos_de`), los pasos con su segundo (`revision/tiempos.json`, `✓ listo`) y lo que mira quien juzga (`hoja`, `tiras`, `pares`) |
| `bancos.py` (librería) | Los bancos de material con licencia ([MATERIAL.md](MATERIAL.md)): `resolver` pasa de una referencia (`mixkit:`, `archive:`, `commons:`, `nasa:`, `yt:`, URL) a su descarga con `licencia` y `revisar`; `bajar_a` y `pedir` bajan sin repetir ni ahogarse en los 429. La usan el `material.py`/`buscar.py` del documental y cualquier estilo que junte archivo |
| `render.cjs <salida.mp4> --id=<composición>` | El render de un proyecto de Remotion con un solo Chrome, diciendo cuánto falta, y puesto en su sitio aunque el estudio tenga abierto el de antes. `--antes=<módulo>` prepara algo en el paquete antes de dibujar (el documental saca ahí los cuadros de sus clips: 6 veces más rápido) |
| `mundo.py` (librería) | El mapa del mundo de `assets/mapa/` ([LEEME](assets/mapa/LEEME.md)), en grados: `paises()` con su código ISO, su nombre en los dos idiomas y sus polígonos, `pais_de(lon, lat)` y `seguido(anillo)` para los que cruzan los 180 grados |
| `proyeccion.py` (librería) | Lo que pide un mapa por el que viaja una cámara, sobre los datos de `mundo.py`: `trazos()` (las costas y las fronteras, cada una una vez), `mercator(lat)`, `adelgaza(puntos, fino)` y `desenrolla(trazo, q)` |
| `partes.py` (librería) | El render de un vídeo largo, por partes de un minuto (`dibujar`): cada una con su Chrome y los cuadros de sus clips, que se van con ella, y al final se unen sin recomprimir. Comprueba que cada cuadro, en cada parte y en el vídeo unido, está en su instante, y si no, para y dice cuál. Si se corta, sigue en la que faltaba. Un vídeo corto se dibuja de una vez. `calidad` (también en `rematar`) son las opciones de `render.cjs` de un estilo que pesa de otra manera: las mismas en su `hacer.py` y en su `final.py` |
| `cuadros_render.cjs` | El `--antes` de `render.cjs` de un estilo nuevo del motor: saca a imágenes los cuadros de los clips de `src/edicion.json`; con `--frames`, solo los de ese tramo |
| `mezcla.py` (librería) | La voz, la música y los efectos en un WAV, por trozos de diez segundos: la memoria no crece con lo que dura el vídeo ni con cuántos efectos lleva. `volumen_de_musica` nivela cualquier pista bajo la voz y `ganancia` dice cuánto cede cada 50 ms, igual en la mezcla y en el monitor |
| `remate.py` (librería) | El video ya hecho, otra vez, con la edición a mano del Editor: lo llama el `final.py` de cada estilo, que es lo que corre el «Renderizar» de Hermit sin agente. Re-renderiza la composición (que lee `public/edicion.json` en vivo), le pega el `public/sonido.wav` que dejó `hacer.py`, lo comprueba y le devuelve la portada en vertical; la voz, el material y los tiempos no se rehacen. Un render por carpeta (`candado`), y el MP4 se pone en su sitio al final: el estudio suele tener abierto el de antes |
| `cambiados.py` (librería) | Las fotos y los clips que el usuario puso desde el Editor, antes de cada render (`al_dia`): para si falta un archivo, dice cuáles van y cuáles ya no, y deja `FUENTES.md` con lo que sale en pantalla |
| `con_material.cjs` (librería) | Para quien saca los cuadros de los clips (`cuadros_render.cjs`): los clips del video con los del usuario en su sitio (`clipsDe`), y el filtro con que el JPG de cada uno sale con el color del monitor (`filtroDe`) |
| `plantilla.py` (librería) | Un proyecto de antes, con la plantilla de ahora al volver a hacerlo (`al_dia`); la suya queda en `work/plantilla-antes/`. `comunes` pone en su `src/` lo de `capas/`, y `renombrar` separa dos archivos que solo se distinguían en las mayúsculas |
| `capas/` | Dibujar en Remotion lo que declara el director, para los estilos que pintan su mundo en un lienzo (`mapas-animados`, `por-dentro`): `edicion.ts` (lo que el usuario cambió de textos y tramos), `material.ts` (sus fotos y clips) y `capas.tsx` (las capas con sus entradas, el karaoke, la entrada de cada escena y las pistas del monitor). `nuevo.py` lo copia al `src/` del proyecto; un estilo nuevo lo usa en vez de llevar su copia |
| `fx/` | El kit de transiciones y efectos para cualquier plantilla Remotion (solo `react`+`remotion`, funciones puras del cuadro): 6 transiciones de escena con solape (`Empuje`, `Fundido`, `Zoom`, `Cortina`, `Iris`, `Giro`), 4 overlays de corte (`FlashCorte`, `GlitchCorte`, `ZoomCorte`, `BarridoCorte`) y 6 efectos (`Shake`, `ZoomPunch`, `Viñeta`, `Grano`, `LightLeak`, `Letterbox`). `fx/scripts/fx.py traer` lo copia a `src/fx/` del proyecto; su `LEEME.md` dice cómo se monta cada pieza y `prueba/` es la demo que lo ejercita todo |

## Cambiar la base

Un cambio aquí cambia todos los estilos que la usan. Pruébalo antes en un video de prueba de cada estilo que la usa.
