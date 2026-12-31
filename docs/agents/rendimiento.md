# Rendimiento de Hermit

Mide antes de cambiar y después de cambiar, en la app compilada: la de desarrollo corre Vite y tsx, y sus tiempos no dicen
nada de lo que recibe la gente. Varias ideas razonables de abajo no sirvieron: por eso están apuntadas.

## Cómo medir

- **Arranque:** `npm run compilar -- --sin-instalador` y luego
  `node scripts/medir-arranque.mjs dist/instalador/win-unpacked 5 <carpeta de hilos>`. Corre en otro puerto, en su carpeta,
  con los hilos copiados y sin nada que retome un agente. Para comparar dos versiones: copia cada `win-unpacked` a su
  carpeta, dales los mismos hilos y alterna (base, nueva, nueva, base…) varias rondas. Una a la vez: dos mediciones
  juntas se ensucian entre sí. En Mac y Linux, la carpeta es la de su ejecutable.
- **Linux desde Windows:** Docker con `node:24`, `xvfb` y `ffmpeg` (sin él fallan tres tests). Ahí el puerto de depuración
  de Electron acepta la conexión y no contesta: en vez de `medir-arranque`, añade a `index.html` una marca que avise por
  HTTP al montarse. Límites reales: `--cpus`, `--memory`, y `--device-read-bps`/`--device-read-iops` al crear el contenedor
  (escribir `io.max` desde dentro da error). En frío: `echo 3 > /proc/sys/vm/drop_caches` antes de cada arranque.
- **Dónde se va el tiempo del servidor:** `node --cpu-prof` sobre `app/server/index.mjs`, con un `--require` que llame a
  `process.exit` al ver «Hermit en». Lo que bloquea es lo que no suelta el hilo; suma por función, no por paquete.
- **Si se congela después de arrancar:** pregúntale al servidor cada 50 ms y apunta lo que pase de 100 ms. Para saber quién
  fue, envuelve `ChildProcess.prototype.spawn` y los `*Sync` de `fs` y `child_process` (con `syncBuiltinESMExports`) en un
  gancho al principio de `app/server/index.mjs`, y mide un `setInterval` de 10 ms. Electron no deja pasar `NODE_OPTIONS`.
- **Fluidez y calor de la interfaz:** Edge con `headless: true`, `--use-angle=d3d11 --ignore-gpu-blocklist` para usar la GPU
  real, `Performance.getMetrics` para el hilo principal y `SystemInfo.getProcessInfo` para la CPU de todos los procesos.
- **Una computadora lenta:** `Emulation.setCPUThrottlingRate` (4× y 6×). No simula un disco lento ni poca memoria.
- `percentCPUUsage` de Electron se reparte entre todos los núcleos: 3 % con 12 núcleos es un tercio de uno.
- Windows no pinta una ventana tapada: el primer pintado puede no llegar. Usa cuándo se monta `#root`.
- **El Editor:** `npm run medir-editor` hace un proyecto de 20 clips con FFmpeg, monta la API del Editor
  (`server/recortes.ts`) en otro proceso y da una tabla con lo que tarda cada petición y cuánto se detuvo el servidor.
  `server/recortes-servidor.test.ts` lo guarda sin reloj, que con la máquina ocupada pasaba de 50 ms con el código bien:
  falla con un programa síncrono, con más de 4 lanzados sin soltar el hilo o con 50 ms de CPU del hilo sin soltarse
  (`vigilarProgramas` y `crearLazo`). Lanzar veinte programas de golpe lo detenía 130–320 ms en Linux, casi todo
  esperando a que arranquen, no en CPU: van de pocos en pocos (`fila` de `server/medios.ts`).
  Las tiras de fotogramas salen de un índice por fuente (`server/tiras.ts`), hecho una vez en segundo plano por una sola
  cola de dos FFmpeg; un recorte solo elige otros cuadros y sus hojas se sirven con caché `immutable`.
  Al final mide los proxies de la vista previa (`server/proxies.ts`): cuánto tardan en hacerse y cuánto tarda buscar
  un cuadro en la fuente y en su proxy.
- **«Exportar MP4» del Editor de clips (Spec 21):** `npm run medir-exportar` hace proyectos de clips de 30 s, 1, 2, 5 y
  10 min con FFmpeg en una carpeta temporal (clips de 8 s como los de Veo, una voz con `flite`, unas transiciones y
  subtítulos con estilo) y exporta cada uno por la API del Editor tres veces: en frío, tras cambiar solo el color de los
  subtítulos y sin cambiar nada. `-- 30s 2m` mide solo esos largos; `--conservar` deja la carpeta. Saca una tabla por
  largo y por paso. Los pasos los apunta `unir.py` (`HERMIT_ETAPA: <paso>|<s>[|<detalle>]` en `revision/rearmar.log`)
  y el servidor los deja en `etapas` de `revision/rearmar.json`: también en cada export de verdad. Sin el Python de Hermit
  (en Mac y Linux) Whisper se simula y la tabla lo dice; el render de Remotion baja su Chrome Headless Shell de
  remotion.media la primera vez, y si no puede los subtítulos salen con ASS (la fila dice cuál se usó).
- **Los datos en disco (Spec 7):** `npm run medir-datos` mide los hilos, las colas de las redes y de YouTube, Ideas,
  `buscaEnHistorial` sobre los historiales y lo que `fsync` le sumaría a cada guardado. Con `-- <carpeta>` mide otra
  Hermit: la carpeta que lleva `data/` dentro. No escribe en los datos (su archivo de prueba va a la carpeta temporal del
  sistema, y lo borra) y solo dice cuentas, tamaños y tiempos: su salida se puede pegar en una issue. Con Hermit quieto.
- **Cuánto tarda un video y en qué:** `npm run medir-videos -- --estilo <skill> --fases`, de las transcripciones de Claude
  y de Codex, de esta copia y de la app instalada. El plan para bajarlo: `docs/plan-videos-rapidos.md`.

## Lo que ya se hizo (31 de octubre, Windows, 42 hilos reales)

| Qué                                        | Antes                  | Después       |
| ------------------------------------------ | ---------------------- | ------------- |
| Hermit.exe hasta el servidor listo         | 1.230 ms               | 651 ms        |
| Hermit.exe hasta la interfaz montada       | 1.470 ms               | 867 ms        |
| Hermit.exe hasta tener los datos           | 1.765 ms               | 964 ms        |
| El servidor solo                           | 890 ms                 | 520 ms        |
| Lo que baja el hilo mayor (13,1 MB)        | 9,71 MB                | 1,12 MB       |
| Abrirlo, en una máquina 4× más lenta       | 300 ms                 | 105 ms        |
| Memoria tras abrirlo                       | 15,4 MB                | 5,9 MB        |
| MCP del navegador en un hilo que no lo usa | 662 ms, 114 MB         | 281 ms, 49 MB |
| Página oculta con timers                   | 36 % de un núcleo      | 0,6 %         |
| La misma, con el agente conectado          | 1,36 s de CPU en 2,5 s | 0,06 s        |
| Rutas de `/api` al recargar                | 160 ms                 | 10 ms         |
| Parón del servidor al abrir                | 625 ms                 | 94 ms         |

- Estrenar una versión (`prepararSkills`, electron/main.ts) mira los 1.504 archivos de las skills, y en Windows el
  antivirus revisa cada uno recién instalado al abrirlo. Leídos de uno en uno en el proceso de la ventana, la 0.8.0 se
  quedaba medio minuto en «no responde». Simulado con 8 ms por archivo, el parón más largo: 12,9 s al instalar de cero y
  37,5 s al actualizar; de ocho en ocho y sin detener el hilo, 16 ms (#830). Falta medirlo en Windows.
- Lanzar un programa suele detener de 150 a 300 ms a quien lo lanza, aunque sea asíncrono, sobre todo la primera vez de cada
  uno: lo demás del tiempo son 5 ms. No depende de la consola, del entorno ni de la carpeta; no se sabe si es el antivirus.
  Por eso `reg` va en un `Worker` (`server/registro.ts`), y los agentes, uno por uno y después de la interfaz (`pedirModelos`).
- Lo que corra en un `Worker` no use tuberías si el servidor puede lanzar algo a la vez: el programa nuevo hereda la tubería, y
  `spawnSync` caduca con `status` 0 aunque ya acabara. Le pasó a `reg`: tardaba 5 s y el id de la computadora salía otro.
- Con todos los núcleos ocupados, `reg` tarda 1,3 s de mediana (0,3 s libre), igual antes y después de estos cambios, y a veces
  llegó a caducar a los 5 s: por eso su tope es de 15 s. Un test con tiempos córrelo así antes de subirlo: tres de estos
  pasaban solo en esta máquina, de 12 núcleos. Mejor contar lo que pasó (vueltas, programas lanzados) que medir milisegundos.
- `/api/cards/:id/cambios` leía 370 archivos en cada vista de una card, y todo lo demás esperaba. Ahora va sin detener el
  servidor, y lo que no cambió no se relee (`cambiosDe`). Si varias rutas tardan lo mismo a la vez, busca qué las detiene.
- Importar `playwright-core` costaba casi 400 ms de cada arranque: se carga al usarlo (`server/playwright.ts`). No importes
  nada pesado arriba de un módulo del servidor: todos se evalúan al abrir Hermit.
- El 76 % de lo que se bajaba al abrir un hilo eran salidas de herramientas, que solo se ven al abrir su fila: se piden
  entonces (`sinSalidasLargas`). Lo que sigue trabajando va entero.
- Con Playwright a demanda (`server/navegador-mcp.mjs`), el hilo que sí usa el navegador paga 1,1 s la primera vez.
- Estar conectado no es usar la página: despierta mientras dura una operación y 5 s más (`electron/actividad-navegador.ts`).
- Un chat quieto suelta su proceso a los 30 minutos y un cliente con más de 8 MiB sin leer se desconecta y relee el historial.
  No hay medida de la RAM que ahorra lo primero.
- Lo que queda antes del servidor (unos 350 ms) es Electron y Node.
- Liberar lo que ya nadie usa (1 de noviembre; probado con simulaciones, sin medida de RAM ni CPU en la app real):
  `opencode serve` se cierra a un minuto de quedarse sin hilos ni consultas, también cuando solo se abrió para listar
  modelos; los motores y los `fs.watch` de carpetas, a los cinco minutos; las ondas de audio van a un máximo de 32 archivos
  en bytes, con FFmpeg de uno en uno. Una página a la vista también descansa con Hermit minimizada o escondida.
- Para comparar: la memoria y la CPU de todo el árbol de procesos al abrir, tras acabar varios hilos y diez minutos después,
  con las mismas cuentas, videos y pestañas. Los bytes de una compilación no sustituyen esa medida.
- El módulo de Rust (`crates/hermit-native`, ADR 0016) saca la onda de un audio de 0,2 s en 1 ms y ya no abre un FFmpeg por
  archivo; lanzar un programa cuesta 150–300 ms (arriba), que era lo que pagaba la primera onda de cada audio. También deja
  de recorrer la máquina entera para leer la memoria: refresca solo la RAM. Falta medirlo en la app compilada, con y sin
  el `.node`, en los tres sistemas.

En Linux (Docker, xvfb, 42 hilos reales, hasta la interfaz montada):

| Equipo                                       | Antes    | Después  |
| -------------------------------------------- | -------- | -------- |
| 12 núcleos, 7,7 GB                           | 668 ms   | 458 ms   |
| 2 núcleos, 4 GB                              | 700 ms   | 498 ms   |
| 2 núcleos, 4 GB, en frío                     | 1.252 ms | 1.051 ms |
| 2 núcleos, 4 GB, en frío, 50 MB/s y 120 IOPS | 25–39 s  | 25–38 s  |

- En frío con un disco tan lento, lo ganado no se nota: las dos versiones varían de 25 a 39 s, con arranques sueltos de
  100 a 170 s. Node vacío ya tarda 4,8 s y el servidor solo unos 10 s; lo demás es Electron con Chromium.

Lo que el agente abre en una página: Codex solo usaba el navegador de Hermit 1 de 6 veces (curl o `cua_repl`, igual antes de
estos cambios); con `USA_EL_NAVEGADOR`, 6 de 6. La prueba es una página cuyo código pone JavaScript, con cada dirección distinta.

## La vista previa de los estilos de motor (Spec 14.D, diciembre, Linux sin GPU, copia de desarrollo)

Medido con Playwright en la app real, un explicativo de 10 s: mover «Tamaño» del Inspector hasta que el subtítulo cambia
en el marco que se ve.

| Qué                                               | Antes               | Después          |
| ------------------------------------------------- | ------------------- | ---------------- |
| Inspector → se ve (mediana de 10)                 | 2.134 ms            | 355 ms           |
| Lo mismo, con el 3D quieto (`frameloop="demand"`) | 474 ms              | 13 ms            |
| Recarga por un cambio en `public/`                | 4,7–5,7 s · 10,2 MB | 2,5–4,3 s · 0 MB |
| Guardar el código sin cambiar lo que se arma      | 4,7–5,1 s, recarga  | sin recarga      |

- La edición a mano va por mensaje a la página (`motor-pagina.jsx`), sin guardar ni recargar; el script va por su huella
  y se guarda en el navegador. Lo que queda sin GPU es el 3D: `ThreeCanvas` dibuja sin parar en la previa
  (`frameloop: 'always'`), 120 ms por cuadro en software, y el mensaje espera a que acabe.
- En Linux, `fs.watch` recursivo de Node deja de avisar de un archivo en cuanto se reemplaza (como escribe `guardar()`):
  `edicion.json` tiene su propio vigilante de `public/`. El resto del motor sigue con el recursivo.

## «Exportar MP4» del Editor de clips (Spec 21.A, diciembre, Linux, 4 núcleos Xeon a 2,3 GHz, sin GPU)

La base antes de acelerar nada, con `npm run medir-exportar` en la copia de desarrollo. Sin el Python de Hermit en esa
máquina: la fila de Whisper es simulada (sacar el WAV de cada clip y lanzar el proceso, no transcribir). Remotion corrió
con un Chrome Headless Shell local, porque remotion.media no estaba al alcance. Lo que tarda «Exportar», hasta listo:

| Largo  | Clips | En frío | Tras cambiar un color | Sin cambios |
| ------ | ----: | ------: | --------------------: | ----------: |
| 30 s   |     6 |    91 s |                  90 s |        87 s |
| 1 min  |    12 |   206 s |                 162 s |       167 s |
| 2 min  |    24 |   324 s |                 332 s |       370 s |
| 5 min  |    60 |   716 s |                 822 s |       827 s |
| 10 min |   120 | 1.468 s |               1.413 s |     1.475 s |

Cada paso, en frío:

| Paso                           |   30 s |  1 min |  2 min |  5 min | 10 min |
| ------------------------------ | -----: | -----: | -----: | -----: | -----: |
| Whisper (simulado)             |  1,3 s |  2,4 s |  5,2 s | 11,5 s | 26,5 s |
| Preparar montaje               |  1,0 s |  1,8 s |  4,3 s |  9,6 s | 18,7 s |
| Montaje (`unir()`, crf 16)     |  9,8 s | 14,2 s | 24,8 s | 52,2 s |  129 s |
| Master de audio                |  1,4 s |  2,5 s |  5,4 s | 12,8 s | 25,1 s |
| Subtítulos y textos (Remotion) | 59,8 s |  138 s |  230 s |  511 s |  980 s |
| Codificación final             | 17,0 s | 47,1 s | 54,6 s |  119 s |  288 s |

- Nada se reutiliza: cambiar solo un color, o no cambiar nada, tarda lo mismo que en frío (la diferencia es ruido).
- La capa de Remotion (subtítulos a ProRes 4444 con alfa) es dos tercios del total en todos los largos: unos 1,6–2,3 s
  por segundo de video. Después, la codificación final (17–23 %) y el montaje (7–11 %). Exportar cuesta de 2,4 a 3,4
  veces lo que dura el video.
- Whisper de verdad no se midió aquí. Es un proceso por clip: sin NVIDIA, cada uno vuelve a cargar Parakeet (4 s según
  `parakeet.py`), así que en un proyecto de 60 clips solo cargar ya serían unos 4 minutos. Falta medirlo en una
  máquina con el Python de Hermit.
- Con otros programas ocupando la CPU, los tiempos suben hasta el doble: el script dice la carga tras cada export.
- **Medido sobre un proyecto congelado** (#126): el montaje de estos proyectos se paraba en el segundo borde sin
  transición (en el de 30 s, a los 10,5 s) y el resto era un cuadro quieto. Montaje y codificación salen más baratos de
  lo que son. Las cifras sin congelar están en «El montaje ya no se congela».

## La capa de subtítulos y textos (Spec 21.B, diciembre, la misma máquina)

`skills/video-base/overlays/render.mjs` ya no dibuja cada cuadro ni codifica a ProRes:

- **Caché:** `clave.mjs` hace un hash de las props (claves en orden), el código de `overlays/` (src/, `render.mjs`,
  `clave.mjs`, `package.json` y su lock), las fuentes que carga `estilos.css` y la versión de Remotion instalada. La
  clave va en `revision/overlays.mov.clave`, escrita solo cuando el render acaba bien. Misma clave, nada que hacer.
  `unir.py --sin-cache` la salta.
- **Cada estado una vez:** `src/estado.mjs` dice qué se ve en un cuadro (subtítulo, palabras activas, opacidad y
  transformación de cada texto) y `Video.tsx` dibuja solo desde eso. Remotion dibuja a PNG solo el primer cuadro de cada
  estado distinto (`renderFrames` con `frames`): 358 de 3.611 en el proyecto de 2 min con karaoke.
- **Armar sin pérdida:** FFmpeg repite cada PNG los cuadros que dura (lista `concat` con `option framerate`: sin ella,
  la imagen entra a 25 cuadros por segundo y un cambio de cada seis caía un cuadro tarde) y lo codifica a QuickTime
  Animation (`qtrle`, ARGB sin pérdida), en tantos pedazos como núcleos, que se juntan sin recodificar.

La capa sola, el proyecto de 2 min (3.611 cuadros), carga de 3 a 4 por otro agente:

| Cómo                                                         | Dibujar |  Armar |     Total | Tamaño |
| ------------------------------------------------------------ | ------: | -----: | --------: | -----: |
| Antes: cada cuadro, ProRes 4444 (`renderMedia`)              |         |        | 218–287 s | 488 MB |
| Cada estado una vez, ProRes 4444 con el FFmpeg del sistema   |         |        |     221 s | 488 MB |
| Cada estado una vez, `qtrle`, concurrencia por defecto (2)   |  17,5 s | 11,5 s |    29,1 s |  68 MB |
| Igual, concurrencia 4                                        |  11,1 s | 10,9 s |    22,2 s |  68 MB |
| Igual, concurrencia 1                                        |  32,2 s | 11,2 s |    43,5 s |  68 MB |
| Igual, PNG en `.mov` en vez de `qtrle`                       |  17,2 s | 25,6 s |    42,9 s | 106 MB |
| Concurrencia 4, `qtrle` en 4 pedazos a la vez (lo que quedó) |  12,2 s |  5,9 s |    18,3 s |  68 MB |

- Lo caro era codificar ProRes 4444 de 1080×1920 (unos 190 s de los 220), no Chrome. Dibujar menos cuadros sin cambiar
  de códec no ganó nada.
- Empaquetar con webpack son 1,7 s: no vale una caché del paquete.
- La concurrencia es la de los núcleos, con tope de 8 (memoria: una pestaña de Chrome por hilo). Más de 4 no se midió.
- Decodificar la capa en la codificación final: 1,1 s con `qtrle`, 17 s con ProRes. Por eso baja también ese paso.

«Exportar» entero con `npm run medir-exportar` (Whisper simulado; otro agente corría tests a la vez, carga de 4 a 10;
sobre el proyecto congelado de #126, como 21.A):

| Largo  | En frío, antes | En frío, ahora | Tras cambiar un color, antes | Ahora | Sin cambios, antes | Ahora |
| ------ | -------------: | -------------: | ---------------------------: | ----: | -----------------: | ----: |
| 30 s   |           91 s |           36 s |                         90 s |  35 s |               87 s |  41 s |
| 1 min  |          206 s |           62 s |                        162 s |  71 s |              167 s |  44 s |
| 2 min  |      324–391 s |          102 s |                    332–381 s | 107 s |          338–370 s |  94 s |
| 5 min  |          716 s |          234 s |                        822 s | 259 s |              827 s | 244 s |
| 10 min |        1.468 s |          545 s |                      1.413 s | 528 s |            1.475 s | 429 s |

Solo el paso «Subtítulos y textos»:

| Largo  | Antes (21.A) | Tras cambiar un color | Sin cambios |
| ------ | -----------: | --------------------: | ----------: |
| 30 s   |       59,8 s |                 7,0 s |      0,04 s |
| 1 min  |        138 s |                11,5 s |      0,04 s |
| 2 min  |    230–287 s |                17,3 s |      0,04 s |
| 5 min  |        511 s |                32,0 s |      0,05 s |
| 10 min |        980 s |                63,8 s |      0,05 s |

- «Antes» de 2 min es el de 21.A y el que medí en esta fase con la rama base; los demás, los de 21.A.
- **El MP4 es el mismo:** el de 2 min de la rama base y el de esta, tras las tres exportaciones, comparados cuadro a
  cuadro (`psnr` de FFmpeg, 3.611 cuadros): el peor cuadro 47,4 dB, mediana 57 dB (umbral: 40 dB en todos). El audio
  es idéntico (mismo MD5 del flujo y del PCM). La capa sola, sobre gris: 40,4 dB el peor cuadro contra la de ProRes
  (lo que pierde ProRes), e idéntica cuadro a cuadro si las dos se codifican a ProRes, también con textos `fade`, `pop`
  y `slide`. Un cuadro corrido daría unos 18 dB: así se vio el fallo de los 25 cuadros por segundo.
- El desfase de un cuadro del overlay en el MP4 (`crudo.mkv` con base de tiempo 1/1000, auditoría 22.A) sigue igual:
  está en los dos MP4 comparados y esta fase no toca cómo se superpone.
- Lo que queda caro es la codificación final y el montaje (21.C).

## Sin cambios no se hace nada, y el video se codifica una vez (Spec 21.C, diciembre, la misma máquina)

- **El export entero se reutiliza:** `clave_exportar` de `unir.py` hace un hash de los argumentos (preset, formato,
  salida), cada clip, `recortes.json` (recortes, textos, subtítulos y su estilo) y los audios que nombra (música y
  extras), `voces/` (líneas TTS y voces; sus WAV salen de voz y texto), `dialogos/`, las portadas, los scripts de
  video-base, los procesos de Hermit (Whisper), las fuentes, el encoder medido en `equipo.json` y la clave del código de
  la capa (`claveOverlays` de 21.B con props vacías: las props salen de lo demás). Lo de menos de 1 MB entra por su
  contenido; clips, audios e imágenes, por tamaño y fecha. Va en `revision/exportar.clave` con el tamaño y la fecha del
  MP4: se borra antes de exportar y se escribe al acabar bien. Misma clave y el MP4 sin tocar: listo al momento. Si la
  capa cayó a ASS porque Remotion falló, no se escribe. `--sin-cache` lo rehace todo.
- **Una sola codificación:** un FFmpeg monta y pasa los cuadros sin pérdida (Ut Video en Matroska, `yuv420p`) por una
  tubería a otro, que pone la capa encima y codifica (`montar_y_codificar`). El audio del montaje sale a WAV, se
  masteriza y se junta con el video sin recodificarlo. Antes, el montaje iba a `crudo.mkv` con libx264 CRF 16
  (`yuv444p`, preset medium) y se volvía a codificar.
- **Por Matroska y no en un solo grafo:** su base de tiempo de 1/1000 decide qué cuadro de la capa cae sobre cada cuadro
  del video (el desfase T2 de la auditoría 22.A). Con todo en un grafo, aun con `settb=1/1000`, la capa cambia de
  cuadro en otros sitios: 11 dB contra el MP4 de antes. Arreglar T2 es otra fase.
- **Encoder de hardware:** `encoder_video(calidad, codec, tasa)` da el que midió `equipo.cjs`, también con los presets
  de tasa (antes solo «auto»), con la misma meta (CRF 18 o tasa, tope y búfer). `encoder_abre` lo prueba con un cuadro
  antes de empezar; si no abre, libx264/libx265. Aquí no hay GPU: solo se probó la vuelta a software.
- `duracion()` y `con_audio()` guardan su respuesta: cada clip pasa por ffprobe una vez por export.

**Ojo con los proyectos de prueba:** con este FFmpeg (6.1.1), el video montado de `npm run medir-exportar` se queda
quieto pronto: en el de 30 s trae 315 cuadros de 911 (10,5 s) y la salida repite el último bajo la capa. No se buscó la
causa. Pasa igual antes y después de esta fase, así que comparar vale, pero codificar un cuadro
quieto sale casi gratis. Por eso hay también medidas «reales»: clips con grano (`--ruido`) y sin transiciones, que no se
congelan. (La causa estaba en `unir.py` y la sufrían también los proyectos de verdad: «El montaje ya no se congela».)

«Exportar» entero con `npm run medir-exportar` (Whisper simulado). Antes: la rama base medida el mismo día de 30 s a
2 min (carga 4,6–7,3) y las cifras de 21.B en 5 y 10 min (carga 4–10). Ahora, carga 2,6–7,6:

| Largo  | En frío, antes | Ahora | Tras cambiar un color, antes | Ahora | Sin cambios, antes |  Ahora |
| ------ | -------------: | ----: | ---------------------------: | ----: | -----------------: | -----: |
| 30 s   |           46 s |  31 s |                         35 s |  27 s |               26 s | 0,10 s |
| 1 min  |           57 s |  50 s |                         54 s |  48 s |               44 s | 0,12 s |
| 2 min  |           92 s | 105 s |                         95 s | 101 s |               75 s | 0,10 s |
| 5 min  |          234 s | 231 s |                        259 s | 225 s |              244 s | 0,11 s |
| 10 min |          545 s | 457 s |                        528 s | 406 s |              429 s | 0,11 s |

- 2 min, base y nueva alternadas con un color distinto cada vez: 113 y 102 s antes, 101 y 87 s ahora (carga 2–6).
- **Con video que se mueve** (grano, sin transiciones), tras cambiar un color: 30 s, de 222 s (montaje 141 + final 71)
  a 79 s (montaje y codificación 70); 2 min, de 776 s (324 + 419) a 466 s (424). Con otro agente cargando la máquina
  (carga de 7 a 26): sirven para la proporción, no para el tiempo.
- La meta de 21.C para 2 min, un color en 66 s o menos, no se alcanza aquí: quedan unos 100 s. La capa de Remotion
  tarda 16–21 s, Whisper simulado 5 s, el master 5 s y juntar el audio 4 s. «Montaje y codificación» se lleva 56–70 s.
  De eso, poner la capa encima son unos 20 s en un hilo (pasar la capa ARGB a `yuva420p` y mezclar), y el resto es
  montar y codificar. Con un encoder de hardware baja la parte de codificar.

El montaje y la codificación final solos, 2 min (los comandos de `unir.py` sacados de un export, sin Whisper ni capa):

| Cómo                                               | Patrón (se congela) | Con grano |  Disco | Cuadros contra antes |
| -------------------------------------------------- | ------------------: | --------: | -----: | -------------------- |
| Antes: libx264 CRF 16 a `crudo.mkv` y codificar    |              56,4 s |     159 s |      — | —                    |
| Todo en un grafo, con `settb=1/1000`               |                     |           |      0 | 11 dB: descartado    |
| Ut Video `yuv420p` a archivo y codificar           |              54,6 s |     101 s | 215 MB | ≥ 46 dB              |
| libx264 sin pérdida (`-qp 0`, ultrafast) a archivo |                59 s |           | 124 MB | ≥ 46 dB              |
| Ut Video `yuv420p` por tubería (lo que quedó)      |         58,1–59,0 s |     105 s |      0 | ≥ 46 dB              |

- La tubería y el archivo tardan lo mismo; el archivo de Ut Video con grano ya ocupa 461 MB en 2 min, y unos 2,3 GB en
  10. Se quedó la tubería, que no escribe nada.
- Con la capa en `yuv444p` (como salía de libx264) mezclar tardaba 20–23 s; en `yuv420p`, 12–15 s.
- **El MP4 es el mismo**, comparado contra la rama base en el mismo proyecto. El peor cuadro (`psnr` de FFmpeg, todos los
  cuadros) da 46,0 dB en 2 min con Remotion y 45,9 dB en 30 s con ASS. Con HEVC, `--bitrate media` y 24 fps, 44,9 dB;
  en `--post`, 46,0 dB; con grano en 30 s, 41,3 dB. El umbral es 40 dB en todos. El audio es idéntico (MD5 del flujo
  AAC y del PCM) y coinciden la duración, los cuadros, el códec, la etiqueta `hvc1` y los colores BT.709.
- **`--sin-cache`**, 30 s: rehace la capa y el video (31 s) y da un MP4 idéntico byte a byte al de la caché. El export
  siguiente, sin cambios, tarda 0,1 s.

## El montaje ya no se congela (#126, diciembre, la misma máquina)

**La causa, en `unir.py`** (en la rama de 21.C): con alguna transición elegida, el montaje es una cadena de `xfade`
(línea 507, `offset={off:.3f}`), y los bordes sin transición pasan con `CORTE_SUTIL = 0.02` (líneas 85 y 1372). La
imagen de cada pieza eran los cuadros de su recorte (`trim=start={a}:end={b}`, línea 398), y su audio dura justo el
recorte. Pero xfade solapa cuadros enteros, al menos uno, y esos 20 ms son 0,6 de cuadro: en cada borde la imagen se
quedaba algo más atrás del audio. FFmpeg redondea `offset` al cuadro más cercano, y cuando ese cuadro caía después del
último del video unido, el fundido no empezaba nunca. Entonces xfade (`forward_frame` de `vf_xfade.c`, de 6.1 a 8.0;
lo arregla la rama principal de FFmpeg) pasa la pieza siguiente con los tiempos desde 0. FFmpeg tira esos cuadros
que van hacia atrás, y el montaje acaba ahí. En el proyecto de 30 s, el segundo borde: lo unido tiene 315 cuadros
(0–314), y `offset=10.493` cae en el cuadro 314,79 → 315, uno después del último:

```
[v0][v1]xfade=transition=fade:duration=0.020:offset=5.313[xv1]     v0: 160 cuadros, v1: 156 → xv1: 315
[xv1][v2]xfade=transition=fade:duration=0.020:offset=10.493[xv2]    empieza en 315: no hay → xv2 = xv1, y v2 desde 0
```

Encima, la capa de Remotion dura 0,2 s más que el video, y `overlay=0:0` (línea 563) repetía el último cuadro del
montaje bajo ella hasta que acababa: 911 cuadros, 596 de ellos quietos. En todo export con capa, los últimos 4–7
cuadros salían repetidos.

**Quién lo sufría:** todo proyecto con alguna transición y al menos dos bordes sin ella. Con clips de cuadros enteros a
30 fps (el corte de `unir.py` cae en un cuadro), se paraba siempre en el segundo borde sin transición. Con recortes del
Editor en cualquier milésima, o clips a 24 o 60 cuadros, antes o después. En 40 proyectos al azar (3 a 7 clips a 24,
25, 29,97, 30 y 60 cuadros, recortes, tijera, velocidad, reversa, congelados y transiciones) se congelaron 33 antes y
ninguno ahora. Sin ninguna transición el montaje es un `concat` y no le pasaba.

**El arreglo:**

- Cada pieza empieza en el cuadro donde empieza su audio (`arranque`, el `offset` de su xfade, ya en cuadros) y da
  los cuadros que su lugar pide, hasta el último de su fundido con la siguiente. Si su recorte no llega, sigue con los
  cuadros que vienen después en su clip, y si el clip se acaba, su último cuadro se queda los que falten (uno o dos).
  Cada borde se mide desde el tiempo de la salida, así que ninguno arrastra el error del anterior. En los 40 proyectos,
  el video acaba a 1,2 cuadros o menos del audio.
- Cada tramo se corta ya en la rejilla de la salida (`fps` antes de `trim`). Así su número de cuadros se sabe antes
  de montar, también con clips a 24 o 60 cuadros. En un clip a la tasa de la salida son los mismos cuadros que antes.
- `overlay=0:0:shortest=1`: el video acaba con su montaje, no con la capa.
- `npm run medir-exportar` dice los cuadros de cada MP4 y falla si no son los que pide su audio.

«Exportar» entero, ahora sin congelar, con `npm run medir-exportar` (Whisper simulado). «Antes» es la rama de 21.C
medida el mismo día, una tras otra, sobre el proyecto que se congelaba. Con otros agentes en la máquina (carga entre
4 y 15), así que vale la proporción, no el segundo:

| Proyecto     | En frío, antes |     Ahora | Tras cambiar un color, antes |     Ahora | Sin cambios, antes |       Ahora |
| ------------ | -------------: | --------: | ---------------------------: | --------: | -----------------: | ----------: |
| 30 s         |           26 s |   31–50 s |                         28 s |   32–33 s |             0,11 s | 0,10–0,14 s |
| 2 min        |           83 s | 108–119 s |                         85 s | 124–131 s |             0,10 s | 0,10–0,13 s |
| 30 s, grano  |           50 s |     109 s |                         51 s |     100 s |             0,10 s |      0,10 s |
| 2 min, grano |          127 s |     352 s |                        133 s |     363 s |             0,12 s |      0,11 s |

- Antes, el video de los cuatro se quedaba quieto en el segundo borde sin transición, a unos 10 s; ahora tiene los
  cuadros de su audio (905 en 30 s, 3.605 en 2 min) y ninguno quieto. Los dos números de «ahora» son dos tandas.

Solo «Montaje y codificación», en frío:

| Proyecto     | Antes (congelado) |       Ahora |
| ------------ | ----------------: | ----------: |
| 30 s         |            16,4 s | 20,1–34,7 s |
| 2 min        |            52,7 s | 76,0–85,0 s |
| 30 s, grano  |            39,8 s |      98,4 s |
| 2 min, grano |            96,9 s |       317 s |

- Las cifras de 21.A, 21.B y 21.C sobre el patrón de prueba se quedan cortas: con grano, montar y codificar 2 min
  cuesta 3,3 veces lo que parecía. La capa de Remotion, Whisper, el master y «Sin cambios» no cambian.
- La meta de 21.C (2 min, un color, en 66 s) queda más lejos: unos 120 s con el patrón y unos 360 s con grano, casi
  todo montar y codificar. Es lo que tiene que bajar el encoder de hardware.

**Lo de 21.C sigue igual** (contra el pipeline de antes de 21.C, en proyectos que no se congelaban; todos con Remotion):

| Proyecto (30 s)                                                            | Peor cuadro | Mediana | Audio     | Contra la rama de 21.C         |
| -------------------------------------------------------------------------- | ----------: | ------: | --------- | ------------------------------ |
| Sin transiciones (`concat`)                                                |    45,66 dB | 46,8 dB | mismo MD5 | 921 cuadros: 4 repetidos menos |
| Todos los bordes con transición                                            |    40,51 dB | 46,7 dB | mismo MD5 | 859 cuadros: 6 repetidos menos |
| El de `medir-exportar`, hasta donde se congelaba el de antes (310 cuadros) |     45,8 dB | 46,8 dB | mismo MD5 | 905 cuadros, sin congelar      |

- El audio (MD5 del flujo AAC y del PCM) es el mismo en los tres: el arreglo solo toca la imagen.
- Con la capa en ASS (sin `overlay`) y sin congelar, el MP4 es idéntico byte a byte al de la rama de 21.C.
- `--sin-cache` dos veces da el mismo MP4 byte a byte.

## Exportar rehace solo lo que cambió (Spec 21.D, diciembre, la misma máquina)

**Lo que cuesta cada paso**, antes de cambiar nada (30 s con el patrón, los comandos de `unir.py` sacados de un export,
uno por uno):

| Paso                                                        | Tiempo |
| ----------------------------------------------------------- | -----: |
| Solo el audio del montaje                                   |  0,5 s |
| Montar las piezas (decodificar y filtrar), sin transiciones |  2,9 s |
| El montaje entero, con los fundidos                         |  3,5 s |
| Lo mismo, por la tubería de Ut Video y con la capa encima   | 13,1 s |
| Todo, codificando con libx264                               | 25,5 s |
| Solo codificar (lo compuesto sin pérdida → libx264)         | 16,4 s |

Montar cuesta poco; lo caro es poner la capa (unos 10 s en un hilo: pasar la capa ARGB a `yuva420p` y mezclar) y
codificar. Guardar las piezas montadas sin pérdida casi no ahorraría: lo que vale la pena guardar es el video ya
compuesto y codificado, por tramos. Con grano, montar y codificar 2 min es de 4 a 7 veces más (la tabla de #126).

**El diseño:**

- **Un tramo por pieza.** Va de donde acaba el fundido de entrada de la pieza a donde acaba el de salida (`tramos`); si
  un fundido la cubre entera, va con la anterior. Cada tramo se monta (su pieza y, para el fundido, la cabeza de la
  siguiente), lleva su parte de la capa y se codifica solo, desde un cuadro clave. Los tramos y el audio se juntan sin
  recodificar (`concat` de FFmpeg, `-c copy`, 0,4 s en 2 min).
- **La clave de un tramo** (`clave_tramo`) lleva todo lo que decide sus bytes: el grafo de sus piezas y fundidos contado
  desde el tramo (fuente, recorte, velocidad, efectos, congelado, reversa, la transición con sus vecinas y los cuadros
  de #126), la huella de cada entrada, los paquetes de la capa que le tocan (desde el cuadro clave anterior) y dónde cae
  en el reparto de la base 1/1000 (el desfase T2 se queda como estaba), el codificador con todos sus argumentos, la
  versión de FFmpeg y los scripts de `video-base`. Un tramo que solo se corrió de lugar es el mismo.
- **El audio va aparte** (`hacer_audio`: AAC en la caché; clave, su grafo, sus entradas, el master y la tasa): cambiar la
  música no toca el video, y cambiar la imagen no toca el audio. Para que dure lo mismo que antes, se monta con imágenes
  vacías de 16×16 de los mismos cuadros (el `concat` de FFmpeg rellena el audio hasta su video): el MD5 del PCM es el
  mismo que con el video de verdad.
- **Lo que oyó Whisper** de cada clip, también (`whisper.json`: por el clip, sus procesos, sus modelos y su Python).
- **Siempre los mismos bytes:** libx264 da otros con otro número de hilos, y con su lookahead en otro hilo el mismo tramo
  salía a veces distinto. Va con `-threads` fijo (los núcleos) y `sync-lookahead=0`. Dos tramos a la vez con 4 núcleos o
  más; los largos primero.
- **Sin basura:** todo va en `revision/cache/` del proyecto, con un índice (tamaño y SHA-256 de cada archivo). Al acabar
  bien un export se borra lo que no usó, y queda solo lo del último: ocupa lo que el MP4 (95 MB en 2 min) más el audio
  (0,6 MB). Un archivo dañado, a medias o que falta, o un índice ilegible, se rehace. Un tramo que no sale con sus
  cuadros es un error y no se guarda. `--sin-cache` lo rehace todo y da el mismo MP4, byte a byte.
- Sin transiciones, cada pieza empieza ahora en el cuadro de su audio, como ya pasaba con ellas (#126). Contra la rama
  base, en 30 s con recortes: los mismos 879 cuadros, el mismo MD5 del audio y 47,1 dB el peor cuadro.

**Lo que no se reutiliza, y por qué.** Un recorte corre lo que viene después, y casi nunca en cuadros enteros: las piezas
de después redondean distinto y dan un cuadro más o uno menos (#126 las ancla a su audio), y las palabras de los
subtítulos automáticos ya no caen sobre el mismo cuadro de la imagen. Esos tramos son otro video, y se rehacen. Sin capa,
un recorte de 0,35 s en la pieza 12 de 24 rehízo 9 tramos: del 11 al 23, menos los que redondearon igual. Cambiar el
estilo de los subtítulos los rehace todos.

`npm run medir-exportar -- <largo> [--ruido] --cambios [--equivalencia]` exporta en frío y luego tras cada cambio, uno
sobre otro. La rama base y la nueva se corrieron una tras otra, con otro agente en la máquina (carga de 7 a 26): vale la
proporción, no el segundo. 2 min con grano, sin `--equivalencia` (con ella no cabía en el tiempo). Antes → ahora, y
cuántas veces más rápido:

| Cambio                      |      30 s, patrón |        30 s, grano |      2 min, patrón |       2 min, grano |
| --------------------------- | ----------------: | -----------------: | -----------------: | -----------------: |
| En frío                     |  35 → 42 s (0,8×) | 123 → 127 s (1,0×) | 162 → 152 s (1,1×) | 922 → 653 s (1,4×) |
| Un recorte (clip del medio) |  38 → 37 s (1,0×) |  87 → 154 s (0,6×) | 163 → 115 s (1,4×) | 656 → 475 s (1,4×) |
| Una transición              | 29 → 7,3 s (3,9×) |   79 → 19 s (4,1×) |   141 → 12 s (11×) |   525 → 28 s (19×) |
| El estilo de los subtítulos |  48 → 36 s (1,3×) | 110 → 151 s (0,7×) | 213 → 155 s (1,4×) | 621 → 717 s (0,9×) |
| Un texto                    |  38 → 20 s (2,0×) |   96 → 28 s (3,4×) |  205 → 34 s (6,0×) |   510 → 51 s (10×) |
| El volumen de la música     | 40 → 4,9 s (8,3×) |   92 → 4,6 s (20×) |   229 → 19 s (12×) |   532 → 22 s (24×) |
| Sin cambios                 |     0,12 → 1,4 s* |      0,13 → 2,2 s* |      0,15 → 5,6 s* |      0,17 → 0,14 s |

- **Lo que se rehace en cada uno** (2 min): la transición, los dos tramos de su fundido (7 s de montaje); el texto, que va
  de 1 a 4 s, el primero (7 s); la música, solo el audio (13 s: montarlo 3 s, el master 4 s y el AAC 5 s, lo mismo que
  antes). El recorte del clip 12 rehace la capa (21 s) y los tramos de ahí al final (77 s de 112). El estilo, la capa y
  todos los tramos.
- **\* «Sin cambios»** sigue saliendo de `exportar.clave` (21.C) en 0,1 s, como en 2 min con grano. Los tres con
  asterisco se midieron con `--equivalencia`: el export limpio del paso anterior lleva otros argumentos, y el siguiente
  recorre la caché entera sin rehacer nada (2 min: Whisper de la caché 1,4 s, preparar el montaje 2,9 s, verificar los
  24 tramos y juntar 1 s).
- **Los que salen más lentos** (el frío en 30 s, el recorte y el estilo con grano en 30 s, el estilo con grano en 2
  min) rehacen todo o casi, y casi todos se midieron con más carga que su par de antes (14–16 contra 7–8). El estilo en
  2 min con el patrón, una tras otra con carga 10: 162 s antes y 154 s ahora. Alternando la base y la nueva sobre el
  mismo proyecto con grano (30 s), todo de nuevo (`--sin-cache`): 116 y 160 s antes, 111 y 112 s ahora; de CPU, 311 y
  284 s antes, 282 y 276 s ahora. Rehacer todo cuesta lo mismo que antes.

**Las metas.**

- **El estilo de los subtítulos en 2 min no puede bajar de 66 s con un encoder por software en esta máquina, ni con la
  máquina sola.** El estilo cambia la capa en todos los cuadros: no queda tramo que reutilizar, y los 3.605 cuadros
  se vuelven a componer y codificar. Solo codificarlos con libx264 (CRF 18, preset medium, 1080×1920) con los 4
  núcleos va a unos 55 cuadros por segundo con el patrón (los 905 de 30 s en 16,4 s, medido aparte): 65 s para 2 min, y
  con grano de 4 a 7 veces más. Encima hay que dibujar la capa (Remotion, 22 s, en los mismos núcleos) y ponerla sobre
  el video (unos 10 s cada 30 s, en un hilo). Aun con todo a la vez y nada más en la máquina, son más de 87 s. Medido:
  128 s de montaje y codificación con el patrón y 685 s con grano. Para bajar de 66 s hace falta un encoder de
  hardware (aquí no hay GPU) o menos calidad (otro preset o CRF), y eso cambia el video.
- **Un recorte, proporcional a lo que corre:** rehace el tramo del clip y los de después que cambian (todos con
  subtítulos automáticos). Sin cambiar cómo caen los subtítulos y las piezas en la rejilla de cuadros, no se puede
  reutilizar lo de después sin dar otro video.
- **Lo demás, sí:** una transición, un texto, la música o nada rehacen solo su parte.

**Mismo video que un export limpio** (`--equivalencia`: cada paso se exporta de nuevo con `--sin-cache` y se compara):

| Proyecto      | Pasos | Cuadros                | Peor PSNR | Audio (MD5 del PCM) | El MP4           |
| ------------- | ----: | ---------------------- | --------- | ------------------- | ---------------- |
| 30 s, patrón  |     7 | 905 y 897, iguales     | idénticos | el mismo            | el mismo archivo |
| 30 s, grano   |     7 | 905 y 897, iguales     | idénticos | el mismo            | el mismo archivo |
| 2 min, patrón |     7 | 3.605 y 3.598, iguales | idénticos | el mismo            | el mismo archivo |

- `--sin-cache` dos veces seguidas («Sin cambios») da el mismo archivo en los tres.
- Contra la rama base (lo de antes de 21.D), con el mismo proyecto: 46,1 dB el peor cuadro en 30 s con el patrón y 42,3
  dB con grano, los mismos cuadros y el mismo MD5 del audio. Los tramos se codifican por separado, así que el MP4 no es
  el mismo archivo que el de antes.
- Los tests de `server/unir-cache.test.ts` comparan cada export con caché con el limpio, byte a byte.

**Revisión de 21.D: lo que parecía más lento y el tramo que se rehízo sin razón.**

- Las tres filas que salían más lentas se midieron otra vez, alternando la base y la nueva sobre el mismo proyecto, dos
  veces cada una. Antes de cada export se esperó a que la carga de 1 minuto bajara de 5 (se apunta la de ese momento).
  Otros agentes volvían a cargar la máquina durante el export, así que el reloj varía mucho; el tiempo de CPU (de todos
  los procesos del export) es lo que compara:

| Fila (30 s)       | Antes: carga, reloj, CPU                 | Ahora: carga, reloj, CPU                 |
| ----------------- | ---------------------------------------- | ---------------------------------------- |
| En frío, patrón   | 4,4 · 110 s · 112 s; 4,7 · 133 s · 115 s | 5,0 · 115 s · 114 s; 4,7 · 117 s · 116 s |
| Un recorte, grano | 4,8 · 359 s · 358 s; 5,0 · 347 s · 347 s | 4,8 · 315 s · 297 s; 5,0 · 315 s · 316 s |
| El estilo, grano  | 4,6 · 377 s · 376 s; 4,8 · 380 s · 354 s | 4,9 · 360 s · 365 s; 4,6 · 365 s · 364 s |

- Una tanda anterior, con la máquina algo más libre (carga 3–12): en frío 43 y 47 s antes, 46 y 46 s ahora (CPU
  102–105 contra 106–108 s); el recorte con grano, 133 y 134 s antes, 111 y 107 s ahora; el estilo con grano, 120 y
  129 s antes, 111 y 130 s ahora.
- **No había regresión:** el recorte con grano es más rápido (rehace 5 de 6 tramos), el estilo cuesta lo mismo, y en
  frío con el patrón la CPU sube un 1–3 % (dos FFmpeg por tramo y el audio en un paso aparte). Ese paso de audio (3 s en
  30 s, 12 s en 2 min) iba antes del video; ahora va a la vez.
- **El tramo que se rehízo sin razón** (24 de 24 tras volver a exportar sin cambios) era del arnés de la medida, no de
  la clave: aquel `unir.py` directo corrió con `HERMIT_PROCESOS` de otro proyecto, y su Whisper simulado no tenía el
  guion de esos clips. Otra transcripción da otros cortes y otro video: la clave cambió con razón. Se reproduce así
  (30 s): con sus procesos, 0 de 6; con los de otro proyecto, 6 de 6 y el audio; con los suyos otra vez, 6 de 6 (la
  caché de Whisper guarda solo lo del último export); y luego, 0.
- **Ahora cada tramo que se rehace dice por qué:** el índice de la caché guarda su lugar y la huella de cada parte de su
  clave, y al rehacerlo se escribe `Tramo 4 de 6 (cuadros …): se hace; cambió: grafo` (solo los nombres de las partes:
  `ffmpeg`, `scripts`, `grafo`, `entradas`, `cuadros`, `capa`, `composicion`, `codificar`), `nuevo` si en ese lugar no
  había, o que el guardado estaba dañado; el audio, igual. En el caso de arriba dice `cambió: grafo, cuadros, capa`.
- Tres tandas de `medir-exportar` seguidas al momento de `unir.py` directo, con los argumentos del servidor y con
  `--en`, con y sin `exportar.clave`, y tras cambiar una transición: 0 de 6 cada vez, y la transición rehízo solo su
  tramo (`cambió: grafo`).

## El hardware en todo el export, el avance y «Cancelar» (Spec 21.E, diciembre, la misma máquina)

Esta máquina no tiene GPU. Lo de abajo prueba los argumentos, la caché y la vuelta a software; lo que tarda un export con
un encoder de hardware está **pendiente de medir en hardware** (el comando, al final).

**Cada codificación de «Exportar MP4»** (`unir.py` y lo que lanza):

| Paso                                        | Dónde                             | Encoder                                      | En 21.E                                                          |
| ------------------------------------------- | --------------------------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| Montar la imagen de cada tramo              | `hacer_tramo` (el FFmpeg que lee) | Ut Video, sin pérdida, por una tubería       | Se queda: no se guarda ni se ve; razón en `SOFTWARE_A_PROPOSITO` |
| Poner la capa y codificar cada tramo        | `hacer_tramo` (el que escribe)    | `encoder_video` (hardware si ganó y abre)    | Ya estaba; si falla a mitad, todo el video por software          |
| La capa de subtítulos y textos              | `overlays/render.mjs`             | QuickTime Animation (ARGB sin pérdida)       | Se queda: hace falta alfa sin pérdida                            |
| El audio                                    | `hacer_audio`                     | PCM, master y AAC                            | Es audio                                                         |
| Juntar los tramos y el audio                | `juntar`                          | `-c copy`, nada se codifica                  | Antes de juntar, `un_encoder`: nunca tramos de dos encoders      |
| La portada, con libx264 por calidad         | `portada.mjs`                     | libx264, un cuadro con los ajustes del video | Se queda (razón en la lista); ahora sobre el MP4 nuevo           |
| La portada, con hardware, HEVC o una tasa   | `hacer_portada`                   | `encoder_video`, un tramo de un cuadro       | Nuevo: antes `portada.mjs` recodificaba el video entero          |
| Si el encoder abre                          | `encoder_abre` de `hermit.py`     | El de hardware, un cuadro a ninguna parte    | Ahora en `encoder_para`, que usan `unir.py` y `subtitulos.py`    |
| Los subtítulos de los estilos sin plantilla | `subtitulos.py`                   | `encoder_para`                               | Antes `encoder_video` sin vuelta a software si no abría          |

- **Nada del export se codificaba por software a mano** salvo lo de la lista, que lleva su razón en
  `SOFTWARE_A_PROPOSITO` de `unir.py`. `server/unir-cache.test.ts` falla si un script del export escribe otro encoder a
  mano, y corre `unir.py` con un FFmpeg de hardware de mentira (envuelve `subprocess.Popen`, apunta cada orden y cambia
  el encoder de hardware por libx264) para ver que cada FFmpeg que codifica video usa el medido.
- **La portada con hardware, HEVC o una tasa.** `portada.mjs` pegaba la portada sin recodificar solo a un video de
  libx264 por calidad (busca sus ajustes en el archivo). A cualquier otro lo recodificaba entero con `encoderArgs(16)`:
  una segunda compresión, otra codificación de todo el video y, con HEVC («Liviano»), un MP4 en H.264. Ahora, en el
  export, la portada es un tramo de un cuadro con el mismo encoder y los mismos ajustes, delante de los demás; el audio
  se corre un cuadro y el MP4 lleva la marca de `portada.mjs`. `portada.mjs` solo (fuera del export) pega también la
  portada a un HEVC de libx265 sin recodificarlo (su crf y el preset con las mismas cabeceras; x265 solo escribe dónde
  va el color si se le dice, así que se prueba sin y con), y si no puede lo recodifica en HEVC, nunca en H.264.
- **NVENC por calidad** lleva `-b:v 0` junto a `-cq`, en H.264 y en HEVC: NVENC trae una tasa por defecto (2M) que,
  sin él, topaba la calidad. Arreglado y comprobado en los argumentos; Quick Sync (ICQ, `-global_quality`),
  VideoToolbox (`-q:v`) y Media Foundation (`quality`) no usan tasa si no se les da. `equipo.cjs` (la medida del encoder, y lo que usa `portada.mjs` al recodificar fuera del export) usa los mismos argumentos: un test los compara con los de `hermit.py`.
- **Quick Sync** toma NV12, no yuv420p: con `-pix_fmt yuv420p`, FFmpeg avisaba y elegía NV12 solo. Ahora se pide NV12
  (los mismos 4:2:0 de 8 bits): el video es el mismo. Lo vio el test que compara los argumentos de cada encoder con lo
  que dice `ffmpeg -h encoder=…` (opciones, valores y rangos, formatos de píxel); aquí están NVENC y Quick Sync, no
  VideoToolbox ni Media Foundation (se revisa la forma de sus argumentos).
- **Las garantías de la caché, con hardware:** el encoder y sus argumentos van en la clave de cada tramo (`codificar`), y
  la clave del export entero lleva el encoder medido. Si el de hardware falla a mitad del video, lo hecho con él no se
  junta con lo de software: el video entero va por software (y lo de hardware lo borra `limpiar`). `un_encoder` se
  niega a juntar tramos con otro `codificar` en el índice. Si el encoder de hardware da los mismos bytes dos veces (para
  que un export limpio sea igual a uno con caché) está pendiente de medir en hardware.

**Decodificar o filtrar con la GPU: no.** En los 6 clips de la medida de abajo (720×1280, 5 s, CPU de
FFmpeg): decodificar es el 3 % (2,2 s), escalar, color y formato el 2 % (1,5 s) y codificar con libx264 el 94 % (61,7
s de 65,4). Decodificar en la GPU y subir los cuadros a la CPU para la capa costaría copias de ida y vuelta por un 5 %
como mucho, y su video no sería el mismo byte a byte que el de hoy: no se añade. Lo que pesa es codificar, y eso ya va
por hardware si la computadora lo tiene.

**El avance:**

- El porcentaje solo sube, en `unir.py` (`_emitir_progreso`), en el servidor y en el Editor.
- Componer y codificar cuenta cuadros: los de los tramos de la caché, hechos desde el principio; los demás, según los
  codifica FFmpeg (`-progress`, unas dos veces por segundo: solo informa). Antes la barra quedaba en 30 % hasta acabar el
  primer tramo, aunque 23 de 24 salieran de la caché.
- **Lo que falta** (`HERMIT_RESTA`, `restan` en `rearmar.json`): los cuadros que faltan a la velocidad medida
  componiendo y codificando, lo que más tarda. No se dice hasta llevar 2 s y el 5 % de esos cuadros (`resta`), ni antes
  de esa etapa (Whisper, la capa): ahí no hay velocidad que medir. Al acabarla se quita.

**«Cancelar»** (`POST /api/recortes/cancelar`): el export corre en su propio grupo de procesos (`detached` fuera de
Windows). Cancelar manda SIGTERM al grupo entero (`final.py` o `unir.py`, sus FFmpeg y Node, y el Chrome de Remotion se
cierra solo) y SIGKILL a los 3 s si algo sigue (un FFmpeg bloqueado en su tubería no atiende el SIGTERM); en Windows,
`taskkill /T /F`. Nada espera en el hilo del servidor. El estado queda «interrumpido» con `cancelado` cuando
acaba el programa principal; lo que quede de su grupo se corta igual a los 3 s (#822).

- **El MP4 de antes no se toca:** `unir.py` escribe `_<nombre>.mp4`, le pone la portada ahí y solo al final lo pone en
  su lugar. Lo que deja un export cortado empieza por `_` (las galerías no lo enseñan) y el siguiente lo borra.
- **La caché sigue valiendo y se aprovecha:** el índice se escribe al guardar cada tramo, así el export siguiente
  reutiliza lo que ya estaba hecho antes de cancelar. Un archivo a medias nunca entra en el índice.
- Un export que queda solo: el export corre en su propio grupo de procesos, así que si el servidor se cae a mitad, sigue
  hasta acabar (antes también seguían sus FFmpeg). Nadie lo vigila: `rearmar.json` queda en «corriendo» hasta que el
  servidor vuelve y lo da por «interrumpido», aunque el MP4 sí se termine y reemplace al de antes.

**Sin encoder de hardware, el MP4 es el mismo.** El mismo proyecto con el `unir.py` de la rama base y el nuevo,
`--sin-cache` y sin `equipo.json` (6 s en modo post: tres clips con grano, una transición, un recorte, un color y
portada):

| Variante                       | Base y nueva                         |
| ------------------------------ | ------------------------------------ |
| Por calidad (CRF), con portada | El mismo archivo                     |
| HEVC, sin portada              | El mismo archivo                     |
| 24 fps, con portada            | El mismo archivo                     |
| Tasa media (`--bitrate media`) | Distinto, igual que base contra base |
| HEVC o una tasa, con portada   | Distinto a propósito: ver la portada |

Con una tasa fija, libx264 con varios hilos no da los mismos bytes dos veces: la base contra sí misma da otro archivo
en cada export (PSNR mínima por cuadro 47,9 dB base contra base; 47,5 dB base contra nueva). No es de este cambio.

**Tiempos sin hardware** (30 s en modo post: 6 clips con grano, dos transiciones y un color; `--sin-cache` y luego un
color cambiado; base y nueva alternadas, carga < 5, 4 núcleos; reloj y CPU de todos los procesos del export):

| Export        | Base (CPU)      | Nueva (CPU)     |
| ------------- | --------------- | --------------- |
| En frío       | 29,5 s · 83,7 s | 30,1 s · 84,2 s |
| En frío       | 23,3 s · 83,9 s | 28,7 s · 84,9 s |
| Tras un color | 12,4 s · 30,8 s | 10,7 s · 31,1 s |
| Tras un color | 10,6 s · 31,3 s | 11,0 s · 31,8 s |

El CPU queda dentro del ruido (±1 %) y el MP4 es el mismo en las cuatro. `-progress` (lo que lee el avance) no cuesta:
3 pares de un tramo con y sin él, 10,1–10,7 s de CPU cada uno. Antes, con otros agentes en la máquina (carga 5–19), el
reloj iba de 101 a 139 s en frío para los dos: esa medida no sirve para comparar.

**Lo que solo puede medir el dueño** (pendiente de medir en hardware). En una computadora con GPU, con la copia de
desarrollo:

```sh
node -e "require('./skills/video-base/scripts/equipo.cjs').medirEncoder().then((e) => console.log(e))"
npm run medir-exportar -- 2m
```

- El primero mide el encoder y lo deja en `equipo.json` (lo mismo que hace la app sola la primera vez); debe decir
  `h264_nvenc`, `h264_qsv`, `h264_videotoolbox` o `h264_mf`. Si dice `libx264`, el hardware no ganó por 15 % y el
  export irá por software.
- `medir-exportar` dice en su cabecera el encoder que usa y, al final, la fila de 2 min «Tras cambiar un color» (el
  estilo de los subtítulos) contra la meta: **66 s o menos** (5 veces menos que los 332 s de 21.A). Con la máquina sola,
  y Whisper y la capa de Remotion de verdad.
- También vale comparar el MP4 con uno por software: `--cambios --equivalencia` compara cada export con uno limpio.

## Buscar un hilo por su historial (Spec 7.D, diciembre, Linux, 4 núcleos, Node 22)

`buscaEnHistorial` (`server/sessions.ts`) busca los bytes de la ruta en los del archivo, sin convertir antes cada historial
en texto. Sigue siendo síncrona: lo que tarda es lo que el servidor no atiende. Con datos inventados, 5.000 hilos, 40 de
ellos con 10 MB de historial (406 MB en total), sin encontrar nada (lo peor: se leen todos), y los archivos ya en la caché
del sistema. Mediana de 5, en dos rondas alternadas:

| Qué se busca                                                   | Antes      | Después    |
| -------------------------------------------------------------- | ---------- | ---------- |
| Una ruta en sus 3 formas                                       | 849–859 ms | 310–327 ms |
| Una ruta de Windows, que llega repetida (2 formas distintas)   | 854–879 ms | 255–263 ms |
| Solo el nombre de la carpeta (la segunda vuelta de `recortes`) | 716–780 ms | 125–127 ms |

- Leer por trozos de 256 KB en vez del archivo entero ganaba un 8 % más: no vale el código.

Lo demás, con los mismos datos y `npm run medir-datos` (medianas). Son la vara para decidir SQLite, junto a los números
de una Hermit de verdad, abajo:

| Qué                                                         | Tiempo            |
| ----------------------------------------------------------- | ----------------- |
| Cargar las 5.000 fichas                                     | 20 ms             |
| Listarlas en orden                                          | 0,75 ms           |
| `redes.json` de 2.000 entradas (901 KB): leer · convertir   | 1,7 ms · 1,3 ms   |
| `data/redes/youtube.json` de 500 (228 KB): leer · convertir | 0,44 ms · 0,36 ms |
| `data/youtube.json` de 300 (145 KB): leer · convertir       | 0,29 ms · 0,23 ms |
| Guardar una ficha (493 B), sin y con `fsync`                | 0,08 ms · 0,18 ms |
| Guardar 901 KB, sin y con `fsync`                           | 0,95 ms · 1,2 ms  |

- El `fsync` de esta máquina virtual no dice lo que cuesta en un disco de verdad: abajo, en la computadora del usuario.

En una Hermit de verdad, la instalada del usuario (29 de diciembre, Windows 11, i5-12400, Node 22.23.2), con
`npm run medir-datos` (medianas):

| Qué                                           | Tiempo            |
| --------------------------------------------- | ----------------- |
| Cargar las fichas de sus 8 hilos              | 0,78 ms           |
| Buscar en 9,5 MB de historiales               | 7,46 ms           |
| Leer · convertir la cola de redes, de 25      | 0,29 ms · 0,03 ms |
| Guardar esa cola (18,3 KB), sin y con `fsync` | 0,82 ms · 2,93 ms |
| Guardar una ficha (457 B), sin y con `fsync`  | 0,65 ms · 4,94 ms |

**SQLite no entra** (decisión del dueño, Spec 7, #6): no ganaría nada que se note, y pasar los hilos y las colas de la
gente a otro formato tiene su riesgo. `guardar()` sigue sin `fsync`: ya escribe a un temporal y reemplaza. Si los datos de
alguien se vuelven lentos, el mismo script dice dónde.

## Lo que escribe el agente no dibuja el Editor (Spec 20.K, diciembre, Linux, 4 núcleos, sin GPU)

Cada trozo de texto (hasta 20 por segundo) dibujaba `Estudio`, `Editor` y `LineaDeTiempo` una vez. Con 60 clips, 6 audios
y 120 subtítulos, el hilo principal por trozo (`TaskDuration`, media de 100 trozos), en tres pasadas:

| Vista     | React         | Antes                 | Después               |
| --------- | ------------- | --------------------- | --------------------- |
| Editor    | compilado     | 5,2 · 5,5 · 5,9 ms    | 2,2 · 2,2 · 2,1 ms    |
| Exportado | compilado     | 5,0 · 5,1 · 5,1 ms    | 4,4 · 4,3 · 4,0 ms    |
| Editor    | de desarrollo | 29,2 · 27,9 · 27,3 ms | 9,5 · 9,4 · 9,2 ms    |
| Exportado | de desarrollo | 16,8 · 15,1 · 17,9 ms | 11,5 · 11,5 · 11,4 ms |

- `Estudio` no lee los eventos: los lee quien los pinta (`BotonDelChat`, `FaseCentro`). De ellos solo necesita el archivo
  que ya entregaste, y para eso está `useDeEventos` (`eventos.ts`), que dibuja cuando cambia lo que se saca de ellos.
- El Editor va en `memo` (`EditorDelVideo`), y sirve mientras todo lo que recibe sea lo mismo de antes: medir el contexto, que llega varias
  veces por turno, tampoco lo dibuja. Una prop nueva que se cree en cada dibujo lo deshace.
- Lo que queda es el chat, que es lo que cambia. `web/src/estudio-renders.test.ts` lo guarda contando dibujos.

## Las galerías abren con la última lista (Spec 17.F, diciembre)

`web/src/piezas-lista.ts` guarda fuera de React la última respuesta de `GET /api/piezas`, una sola para todas las
galerías: volver a una la dibuja en el acto y la nueva la reemplaza al llegar.

200 videos, 1.000 imágenes, 100 artículos y 100 presentaciones inventados; Linux, Chromium sin GPU, la interfaz con React
de producción servida por Vite, sin red. De cambiar de página a la primera tarjeta pintada; medianas de 3 primeras visitas
y 15 siguientes, alternando las dos versiones en la misma sesión:

| Galería            | Primera, antes |  Ahora | Siguientes, antes |            Ahora |
| ------------------ | -------------: | -----: | ----------------: | ---------------: |
| Mis videos         |         108 ms | 121 ms |            138 ms |            35 ms |
| Mis imágenes       |         125 ms | 153 ms |            160 ms | 66 ms (máx. 117) |
| Mis artículos      |          97 ms |  99 ms |            140 ms |            28 ms |
| Mis presentaciones |          93 ms |  99 ms |            123 ms |            22 ms |

- **Borrado fuera de la página:** la primera tarjeta, de 118 a 13 ms; la lista ya corregida, de 118 a 128 ms (3 medidas).
- **Borrado desde la página:** de que contesta el servidor a que la tarjeta sale, de 403 a 14 ms.
- Los pedidos van numerados: una respuesta tardía no quita la de un pedido posterior. Tras un cambio propio del que no se
  sabe qué borró («Deshacer», «Eliminar los que ya se programaron»), otra galería no enseña la lista vieja: espera.
- `enNavegador` (una red está subiendo) no se recuerda: abriría el navegador de una subida que ya acabó.

## Buscar en la barra lateral (Spec 17.E, diciembre, Linux, 4 núcleos, sin GPU)

La interfaz compilada en Chromium sin ventana, con un servidor simulado y los datos de la auditoría: 1.000 hilos, 550 filas
a la vista y unos 13.000 elementos. Mediana de 5, en dos rondas alternadas; de la tecla al cuadro que la enseña:

| Qué                                         | 1×, antes | 1×, ahora |  4×, antes |  4×, ahora |
| ------------------------------------------- | --------: | --------: | ---------: | ---------: |
| La primera letra (la que está en los 1.000) |  82–86 ms |  13–14 ms | 408–444 ms |      48 ms |
| Las siguientes                              |     12 ms |     15 ms |   52–56 ms |   55–58 ms |
| Borrar lo buscado                           |  64–65 ms |  22–23 ms | 287–322 ms |   63–65 ms |
| La peor de cuatro letras, una cada 60 ms    |  82–89 ms |  19–21 ms | 429–441 ms |   47–49 ms |
| La lista nueva, tras la primera letra       |  82–86 ms | 97–128 ms | 408–444 ms | 475–491 ms |

- La lista va detrás de lo escrito (`useDeferredValue` en `App.tsx`): llega algo después que antes, pero la letra ya no la
  espera, y otra letra la interrumpe. Todas las filas siguen en la página, y con ellas Mayús, las carpetas, el teclado, el
  desplazamiento y la búsqueda del navegador.
- Con la lista a medio dibujar, `App` ya se calculó con la búsqueda nueva y lo que se ve es lo de antes: lo que hacen las
  filas se cambia al ponerlas en la página (`useLayoutEffect`), no al calcular.
- A 4× queda el momento de poner la lista en la página: la letra que cae justo ahí tarda hasta unos 110 ms.
- Probado y no puesto: `content-visibility: auto` en las filas. A 4× baja la tarea más larga de 239 a 128 ms, pero las
  letras tardan lo mismo.

## Las portadas de las galerías, en pequeño (Spec 17.C, diciembre, Linux, 4 núcleos, sin GPU)

«Mis videos», «Mis artículos» y «Mis presentaciones» piden la portada con `&previa` (`server/miniaturas.ts`): WebP de
768 px de alto. En grande va la original. Interfaz y servidor compilados, sin red, 90 tarjetas con portadas PNG inventadas
de unos 2 MB, ventana de 1440×900 a 1×; medianas de 3 rondas alternadas, bajando de principio a fin:

| Galería        | Bajado, antes | Ahora  | Cuadros de más de 50 ms, antes | Ahora | CPU del servidor, 1.ª visita, antes | Ahora  |
| -------------- | ------------- | ------ | ------------------------------ | ----- | ----------------------------------- | ------ |
| Videos         | 224 MB        | 1,5 MB | 16 de 233                      | 0     | 0,7 s                               | 14,6 s |
| Artículos      | 147 MB        | 3,3 MB | 0 de 588                       | 0     | 0,4 s                               | 17,8 s |
| Presentaciones | 223 MB        | 3,5 MB | 3 de 235                       | 0     | 0,5 s                               | 20,0 s |

- La primera visita hace las miniaturas, de tres en tres: unos 0,2 s de CPU cada una, una sola vez, y lo que se ve al
  abrir tarda de 0,7 a 1,0 s en vez de 0,3 a 0,4. Desde la segunda, 0,3 s, y el servidor gasta menos que antes (0,2 s).
- La tarjeta más alta mide 380 px: a 640 px la portada se agrandaba a 2× en ventanas de más de 890 px de alto. A 760, una
  9:16 daba 427,5 px de ancho, se redondeaba a 428 y Chromium corría el recorte 1 px; a 768 da 432 justos.
- La ventana de bienvenida tapa la galería en una copia nueva: al medir, pon `bienvenida` en `localStorage`.

## La línea de tiempo del Editor, tras partirlo (Spec 14.E y 14.F, diciembre, Linux, 4 núcleos, sin GPU)

Build de producción en Chromium sin ventana a 1440×900, con ratón y teclado de verdad. Proyecto inventado de 60 clips, 10
audios, 18 textos y 90 líneas de subtítulos, con los proxies hechos. Medianas de 2 a 6
rondas. A 4× sin GPU casi todo es pintar: sirve para comparar, no dice cómo va un portátil lento.

| Gesto                        | Cuadros/s, normal | Cuadros/s, CPU 4× más lenta |
| ---------------------------- | ----------------: | --------------------------: |
| Reproducir                   |                60 |                          34 |
| Arrastrar el cabezal         |                60 |                          40 |
| Reordenar un clip            |                60 |                          54 |
| Mover un audio               |                60 |                          16 |
| Recortar                     |                58 |                          27 |
| Deslizador de velocidad      |                50 |                          13 |
| Escribir en el Inspector     |                60 |                          41 |
| Acercar y alejar con el zoom |                42 |                           8 |

- Del arrastre del cabezal al cuadro pintado: 50 ms de mediana, 83 de p95 y 100 el peor, en 50 saltos.
- **La onda de un audio desaparecía al acercar el zoom** (#545, ya corregido). `OndaClip` hacía un lienzo tan ancho como el
  clip, y Chromium no dibuja uno de más de 65.535 píxeles de pantalla: la pista quedaba en una franja blanca. Con el zoom a
  tope le pasaba a todo audio de más de 68 s (34 s en una pantalla al doble). Además pedía la onda otra vez cada vez que el
  clip volvía a verse.
- Ahora la onda va en lienzos de 1.200 px como mucho, solo los que tocan lo visible, y se guarda una vez por página
  (`web/src/ondas.ts`). 24 pasos de Ctrl+rueda en el Editor entero, con React de producción, 60 clips y 10 audios; mediana y
  extremos de 5 o 6 rondas alternadas en la misma sesión:

  | Qué                           |              Antes |              Ahora |
  | ----------------------------- | -----------------: | -----------------: |
  | Cuadros/s                     | 54,3 (51,9 a 55,3) | 53,7 (51,3 a 55,5) |
  | Cuadros/s, a densidad 2       | 53,5 (50,6 a 54,1) | 54,4 (49,6 a 56,9) |
  | Cuadros/s, CPU 4× más lenta   | 11,2 (11,1 a 12,0) | 11,7 (11,3 a 12,2) |
  | Script de los 24 pasos        | 395 ms (362 a 436) | 346 ms (332 a 353) |
  | Ondas pedidas en los 24 pasos |    251 (245 a 251) |                  0 |
  | Lienzos, densidad 1 y 2       |      4,8 y 14,9 MB |       2,0 y 6,6 MB |

  El zoom va igual de fluido, no más: lo que se gana es que la onda se ve siempre y no se vuelve a pedir.
- La URL de una onda no dice la versión del archivo. El Editor la vuelve a pedir (`revisarOndas`) cuando pudo cambiar: al
  empezar o acabar un turno del agente, al leer otra vez el proyecto, al deshacer un turno y al volver a la ventana. Quien
  reemplace un audio por otro camino tiene que llamarla.
- A densidades fraccionarias (Windows al 125 o 150 %) Chromium dibuja los lienzos chicos corridos medio píxel, algo borrosos.
  Ya pasaba a poco zoom; ahora pasa a cualquiera, porque ninguno es enorme.
- El servidor no se detuvo más de 17 ms en 3 vueltas de `npm run medir-editor`, y la tira tras un recorte tardó 5 ms.
- Nada de esto pide Rust: lo lento del Editor es estilo, composición y pintura del navegador.

## Lo que ya se mide solo

- **Cuánto tarda cada etapa de un video** (`server/telemetria.ts`): no se instrumenta nada — sale de los `hechaEn` del
  panel de etapas (nacimiento del primer archivo de cada etapa) y del `createdAt` del hilo, en `tiemposDe`
  (`shared/etapas.ts`). Cada episodio terminado aporta una muestra por etapa a `equipo.json` (`etapas`, media móvil con
  `n`), deduplicada por carpeta y marca en `etapas_hechos` (tope 500). Se ve en Opciones → Tu equipo (una fila por
  estilo) y en el estudio, junto al estado de cada etapa (`dura` del `Avance`). Mide tiempo de reloj, esperas del
  usuario incluidas; no toca renders ni calidad.
- **Un solo render por episodio** (`skills/video-base/scripts/candado.py`): `out/.render.lock` atómico
  (`O_CREAT|O_EXCL`, pid + hora); un render cortado se sana solo al ver el pid muerto, y `soltar` solo quita el propio.
  Los `final.py`/`terminar.py` de los estilos lo toman y lo sueltan en `finally`.

## Recursos de los agentes (`server/recursos.ts`)

- **Hilos por agente**: `turno` llama a `fijarHilos(n)` con cuántos agentes trabajan; pone `OMP/MKL/OPENBLAS/
  NUMEXPR/VECLIB_NUM_THREADS` en `process.env` (las que el usuario ya definió no se tocan) y los procesos que nazcan
  —el CLI del agente y, por herencia, su Python, FFmpeg y Remotion— las heredan. Con uno solo tiene todos los núcleos;
  con varios se reparten (`hilosPara`, piso de 2). No toca calidad: son hilos de cálculo, no píxeles.
- **Concurrencia por tipo** (`Sessions.repartir`): `CABEN` ahora cuenta solo videos; un chat que trabaja ya no le quita
  el sitio a un render. Los pendientes que no son video tienen su propio tope (`TOPE_OTROS`, para que una reanudación
  masiva tras reiniciar no levante todos los procesos a la vez).
- **Vigilante de memoria** (`vigilar`, cada 15 s): mide la RAM libre y, con el módulo nativo (`procesos()` de Rust,
  sysinfo — igual en Windows, Linux y macOS), la memoria de cada árbol de agente (los CLI son hijos del servidor;
  `arbolesDe` suma descendientes). Zonas: `aviso` < 2 GB, `critico` < 1 GB. En `critico`, `repartir` no arranca videos
  nuevos ni agentes con la máquina ocupada: la cola espera, nada se interrumpe. Se ve en Opciones → Tu equipo.
- **Prioridad baja**: solo en Windows y solo en `critico`, los procesos raíz de los agentes bajan a prioridad inferior
  y vuelven a la normal al salir (`prioridad()` del módulo nativo, `SetPriorityClass` reversible). En Linux y macOS no
  se aplica: el `nice` no se puede devolver sin privilegios — un proceso hecho lento se quedaría lento — así que ahí el
  vigilante solo avisa y frena trabajo nuevo.
- Sin módulo nativo (copia sin compilar) todo sigue: el vigilante mide solo la RAM libre del sistema.

## Lo que se midió y no vale la pena

- Partir el JS de la interfaz con `lazy()`: se monta en 25 ms, y en 90 ms con la CPU 6× más lenta, ya en caché. En frío, unos
  100–300 ms, solo la primera vez tras actualizar.
- La caché de compilación de Node en Playwright MCP: no ganó nada (1.087 ms sin ella, 1.233 con ella).
- Quitar `start.mjs`: el doble Node añade menos de lo que varía una medida.
- El `MutationObserver` del panel del navegador: 3 µs por cuadro.
- Copiar la lista de eventos y `buildTimeline` por lote: 0,44 ms en el hilo mayor. Paginar el historial: quitar las salidas
  ya lo deja en 1 MB.
- `writeSync` de los registros: 0,005 ms de mediana, 2 ms como máximo en este disco. T3 Code lo hace asíncrono por los
  discos lentos; aquí no se ha medido uno.
- Frenar páginas con solo animación o video: Chromium ya las detiene al esconderlas.
- Una fila de memoria para los renders (rama `t3/7d02d58e`): evita caídas con varios videos a la vez, pero 2 de 30 s tardan
  un 48 % más y su reserva con `os.freemem()` puede rechazar el render: en Mac esa cifra no cuenta la caché y se queda baja.
  Si se retoma, al vencer debe dejar pasar, como `turnoNavegador` (ADR 0011), no fallar.
- Limitar lo que devuelve el navegador al agente: la mediana es de 0,5 a 1,4 KB.
- Dar props estables a las pistas del Editor: un 24–35 % menos de script al reordenar o mover un audio, que ya iban a 60
  cuadros/s. Recortar, el deslizador y escribir no van más fluidos (3 rondas alternadas, 60 clips).
- Cambiar por un número de versión la comparación que dice si hay cambios sin guardar (`claveSnapshot`): cuesta cerca de
  1,2 ms por tecla con 60 clips, y durante un arrastre no se hace.

## Sin explicar

- La primera recarga tras abrir la app tardó varias veces de 2 a 11 s, con y sin estos cambios. El servidor no fue: en 40 s
  de preguntarle cada 50 ms, nunca pasó de 100 ms. Solo se vio al recargar por CDP. Al buscarlo no se repitió: 20
  recargas, por `Page.reload` y `location.reload`, con y sin el depurador, y la peor tardó 1,24 s.
- Por qué lanzar un programa detiene al que lo lanza, ver arriba.
- Una vez, Grok dijo que el MCP navegador «sigue conectándose» durante 30 s. No se repitió en 6 arranques con registro.
