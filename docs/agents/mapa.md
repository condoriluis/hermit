# Mapa de Hermit

Cada módulo explica lo suyo en su comentario de cabecera, y los campos de una card están en `Card`
(`shared/tipos/cards.ts`). Los tipos que comparten el servidor y la interfaz viven por dominio en `shared/tipos/`, y
`shared/types.ts` solo los reexporta: un tipo nuevo va en el archivo de su dominio.
Este es el mapa:

- `server/index.ts`: un solo servidor Node (en `$PORT`; 4848 en la app instalada) con la API en `/api/*`, el WebSocket en `/ws` y Vite como
  middleware para la interfaz.
  Los cuerpos se leen con `server/http.ts`, que cuenta los bytes mientras llegan: `cuerpo(req, esquema, { max })` (JSON
  comprobado con zod; 1 MB por defecto), `bytes(req, { max })` y `guardarCuerpo(req, destino, { max })` (a disco, sin
  dejar el archivo a medias). Lo que pasa del tope lanza `ErrorHttp(413)`; un JSON mal escrito o con otra forma,
  `ErrorHttp(400)` con el campo. La ruta no los atrapa: `responderError` los contesta con su estado y lo demás sigue en
  500. No hay otra forma de leer un cuerpo: un test (`server/http.test.ts`) para la que va sin esquema, sin tope o a mano.
- El HTML que hizo un agente no corre como Hermit: `server/origen.ts` decide quién pide (`peticionDeConfianza`) y con qué
  CSP sale (`cspAjena`; `nosniff` va en todo, `puerta`). Una página o un SVG del hilo se ve sin scripts. Lo que necesita
  correr (el motor, `vivo/`, el visor 3D) va en su propia dirección, `<hilo>.localhost` (`shared/aparte.ts`), que solo lee
  lo suyo. Los tipos de archivo, en `TYPES` (`server/servir.ts`). Lo prueba un Chromium en `server/aislado.test.ts`.
- Los idiomas: `shared/idioma.ts` (el de ahora), `server/idioma.ts` (con cuál empieza, lo guarda y lo pone en la página),
  `web/src/idioma.tsx` (`useTextos`, `rico`) y los diccionarios por área en `textos/`. Antes de escribir un texto que lee
  la persona, `docs/agents/idiomas.md`: uno escrito en el código no pasa `scripts/textos.test.ts`.
- `server/servir.ts`: manda un archivo del disco, por tramos, con su tipo, su huella y su 304. Todo lo que manda archivos pasa
  por ahí.
- `server/claude.ts`: Claude con `@anthropic-ai/claude-agent-sdk`, en streaming; la sesión sigue viva entre turnos y
  carga las skills y el CLAUDE.md del usuario. Lo traduce todo a `AgentEvent`, lo único que conoce la interfaz; otro
  proveedor sería otro adaptador que cumpla `AgentRun` (`server/agent.ts`).
- `server/codex.ts`: adaptador de Codex; usa `server/codex-rpc.ts` y traduce sus mensajes al mismo `AgentEvent`. Su
  costo es a precio de la API, con la tabla que `server/precios.ts` baja de LiteLLM con cada versión de Codex.
- `server/opencode.ts`: adaptador de OpenCode 2, la versión gratis (con la cuenta de OpenCode de cada quien, que se crea
  gratis y se conecta en `server/cuenta-opencode.ts`; primero sus modelos gratis de Zen y luego los de pago), hecho
  como el de T3 Code: un solo `opencode serve` para todos los hilos, con sus datos en `data/opencode`; cada hilo es una
  sesión en su carpeta, con las instrucciones de Hermit y su navegador (un MCP que solo él puede usar). Se prueba con un
  turno grabado (`opencode.grabacion.json`). Cada `conexion` se devuelve con `soltarConexion`: un minuto sin hilos ni
  consultas cierra el servidor, y un inicio de sesión lo conserva hasta autorizarse, cancelarse o vencer. ADR 0009 y 0010.
- `server/agentes.ts`: el programa de cada agente no viene en el instalador: se baja al elegirlo (bienvenida, Opciones o
  el primer mensaje de un hilo suyo, `conAgente`) a `%APPDATA%\hermit\piezas\agentes`. En el repo, Claude Code, Codex y
  OpenCode ya están en node_modules. Un proveedor nuevo es una entrada más en `AGENTES` y en `PROVEEDORES`
  (`shared/providers.ts`). «Actualizar los agentes», arriba a la derecha del hilo nuevo (`AvisoAgentes`), baja la versión
  más nueva de npm de Claude Code, Codex y OpenCode a `<agente>/versiones/<versión>` (`AL_DIA`); se usa siempre la más
  nueva, la de la app o la bajada.
- Los demás agentes, como en T3 Code (ADR 0012), cada uno con su cuenta y su catálogo en `server/proveedores.ts` y su fila
  en Opciones (`CuentaAgente`): DeepSeek es Claude Code con la API de DeepSeek (`server/deepseek.ts`); Grok,
  Antigravity y Gemini CLI hablan ACP (`server/acp.ts`, `grok.ts`, `antigravity.ts`, `gemini.ts`; Antigravity, un proceso para todos sus hilos; Gemini, con llave de API, ADR 0013); Cursor corre su SDK en un puente aparte
  (`cursor.ts`, `cursor-puente.mjs`); Muse Code, su MSP (`muse.ts`); Pi, su RPC con una extensión que le pasa los MCP de
  Hermit (`pi.ts`). Lo que comparten (las instrucciones, la skill por su ruta, los MCP del hilo) está en
  `server/instrucciones.ts`; el JSON-RPC por líneas, en `server/rpc-lineas.ts`.
- `server/sessions.ts`: cada hilo es `data/sessions/<id>.json` (qué es) y `<id>.jsonl` (lo que pasó). Retoma la sesión
  del proveedor tras reiniciar, reparte los lotes según la máquina y cierra el proceso de un video del lote al acabar.
  Un chat de Claude, DeepSeek, Codex u OpenCode con su sesión guardada suelta el proceso a la media hora; los demás
  agentes lo conservan hasta comprobar que retoman. `npm run hilo -- <id>` (`scripts/hilo.mjs`) resume un hilo desde esos archivos.
  Una sesión de Antigravity que se desborda o se calla no se recupera, ni retomándola: el turno acaba con `relevo` y el hilo
  sigue en otra, con el resumen que Hermit saca de su historial (`relevar`, `server/relevo.ts`). `/compact` hace lo mismo.
  Lo elegido en los selectores va como datos en `encargo` del hilo (`shared/encargo.ts`): con él el servidor escribe las
  líneas del primer mensaje (`Formato:`, `Voz:`…) y las repite una vez, en un bloque `<hermit>`, si la sesión del agente las
  pierde (un relevo, un `/compact` o un resumen que el agente avisa). Lo que se cambia en el hilo (`web/src/Encargo.tsx`,
  `cambiarEncargo`) va igual, una vez, con el siguiente mensaje: nunca abre un turno.
- `server/cambios-turno.ts`: qué archivos cambiaron en la carpeta del hilo durante un turno, por dos fotos hechas en un
  hilo de Node aparte (5.000 archivos y 200 ms como mucho; si no, no hay lista). Va en el evento `cambios`, detrás de su
  `turn_end`, que no la espera (cómo acabó un hilo se lee del `turn_end`, no del último evento). No dice quién:
  `compartida` si otro hilo trabajaba ahí, `hermit` si Hermit escribió o pudo escribir (la lista `escribiendo` de
  `server/index.ts`, y lo que guarda el Editor) y `fondo` si algo sigue.
- `server/deshacer-turno.ts`: «Deshacer» el último turno de un hilo, y «Rehacer»
  (`POST /api/sessions/:id/deshacer-turno`). Solo si el turno cambió nada más que la edición del video (`recortes.json`,
  `public/edicion.json`, `src/edicion.json`) y sigue como la dejó; si no, se niega y dice por qué (`MOTIVOS`). Vive en
  memoria. Lo que guarda la persona en esos archivos se apunta con `guardoPersona`: una ruta nueva que los escriba por
  ella tiene que llamarlo.
- Un mensaje a mitad del turno: cada adaptador dice cuándo lo lee su agente (`entrega`, obligatorio en `Adaptador`,
  `server/agent.ts`), `sessions.ts` lo guarda en el evento `user` y el chat lo enseña debajo (`MensajeUsuario.tsx`) hasta que
  lo lee o acaba el turno (`marcas`). Si no se sabe, `enviado`. Lo que Hermit guarda en cola (ACP) avisa con `leido` al salir
  de ella. Las teclas del campo (Enter, Escape dos veces, ↑) se deciden en `web/src/composer-teclas.ts`.
- Copiar, editar y mandar otra vez un mensaje (`MensajeUsuario.tsx`). Editar y ↑ usan la misma función (`traer`, en
  `Composer.tsx`): el mensaje vuelve al campo y sale como uno nuevo, y lo que se escribía queda en `Draft.aparte`, con
  «Recuperarlo». Mandar otra vez es `mandar.ts` con `queda`. `sinCarpeta` quita del primer mensaje la línea que le puso
  Hermit. `ir-al-final.ts`: con el chat subido, nada mueve la vista; solo baja lo que se manda desde esa ventana (`oirEnvios`).
- Lo que el usuario tiene delante al escribir desde el estudio (`shared/contexto-estudio.ts`): la interfaz lo manda como
  datos en `estudio` (`/send`), el evento `user` lo guarda aparte de `text`, que nunca cambia, y `sessions.ts` escribe con
  ellos el bloque `<estudio>` que solo lee el agente, delante del mensaje. Lo que Hermit escribe por su cuenta en un video
  lleva solo la carpeta (`deHermit`). Las rutas de las imágenes se ponen ahí una vez (`conRutas`), no en cada adaptador.
- Lo que aguanta la máquina (ADR 0011): el aviso antes de pasar de dos videos a la vez (`shared/limites.ts`,
  `web/src/AvisoVideos.tsx`), el tope de subagentes de Claude (`server/tope-agentes.ts`), el de navegadores (`turnoNavegador` en `video-base/scripts/chrome.mjs`),
  Whisper cargado mientras trabaja un video (`server/voz-viva.ts`) y la fila de la GPU, con la voz primero (`hermit.py`).
- El módulo nativo de Rust (`crates/hermit-native`, `server/native.ts`, ADR 0016): calcula las ondas de audio en el pool
  de hilos de libuv, sin abrir un FFmpeg por audio, y lee núcleos y memoria sin recorrer la máquina en cada consulta.
  `server/gobernador.ts` es su cara en Node (`hardware`, `ramLibreBytes`, `estadoRecursos`): de ahí salen `CABEN` y el
  aviso de RAM. Se compila con `npm run build-native` (lo hace `npm run compilar`) y el `.node` no se versiona; sin él,
  las ondas y la memoria siguen por FFmpeg y `os.freemem`.
- `cards.json`: las cards. `skill` es la carpeta en `SKILLS` (`server/skills.ts`): en la app que se vende,
  `~/.claude/skills`, enlazada también en `~/.codex/skills` y `~/.agents/skills` (`enlazarSkillsCodex`), para que Claude y
  Codex lean los mismos archivos; en el repo, `skills/` (su Claude usa su propia configuración, `data/claude`, y no toca la
  de la Hermit instalada). Los scripts de las skills la reciben en `HERMIT_SKILLS`. `cwd`, donde trabaja (`{app}` es la
  carpeta de Hermit; sin él, `<trabajo>/<id>`, de `carpetaTrabajo` en `server/trabajo.ts`: fuera del repo en desarrollo).
  `produce` declara qué produce la card (`video`, `articulo`, `imagen`, `presentacion`, `publicacion`; sin él es una herramienta), y es lo que miran la
  galería, «Mis videos», las redes y el formato (`esDeVideo`). `idiomas`, en cuáles hace sus piezas (sin él, solo español):
  el elegido va en `idioma` del hilo y en la línea `Idioma:` que pone el servidor (`skills/video-base/IDIOMA.md`). `etapas` es el avance, leído de los archivos del hilo
  (`server/etapas.ts`) con los globs `listo`. Los videos terminados son los de la etapa «Video» (los `_*` son a medias);
  `server/reglas-repo.test.ts` comprueba que ningún glob cuente un borrador. Los estilos que cada quien hace con la card
  «Nuevo estilo» (skill `crear-estilo`) van en `data/tus-cards.json` y `skills/<id>`, que ninguna actualización toca. Son
  las únicas que la venta deja borrar (`tuya`); la skill sale a `data/skills-tuyas` (`guardarSkillTuya`).
- Lo que hace único y cierto a un video de cualquier estilo está en `skills/video-base/scripts`, y lo llama su `hacer.py`:
  los datos contra su fuente (`hechos.py`), los tratamientos, el aspecto y los videos vecinos (`variedad.py`), la versión
  larga y sus capítulos (`capitulos.py`), de 65 a 90 s (`monetizar.py`), la voz y su mezcla (`narracion.py`), un guion por
  partes fijas (`guion.py`) y el final de un `hacer.py` (`entrega.py`). Sus tests: `server/base-estilos.test.ts`.
- `elencos` de una card (`shared/elencos.ts`): el mismo estilo con personajes de distinta clase, a elegir en el compositor
  (línea `Elenco:` del mensaje, `<skill>/elencos/<id>.md`). «Novela» (`novela-clips`) tiene tres. Un elenco con `card` trabaja
  con esa otra card (`frutinovela`, `devnovela`), que sigue entera, con su id, su carpeta y sus videos, pero no sale en las
  listas: en ellas la representa la principal (`deInicio`, `principalDe`), y su galería, sus redes y su cuenta de hilos van
  juntas (`familiaDe`). Un elenco nuevo es otro archivo y otra línea en `cards.json`; `card`, solo si ya había una.
- Lo que el estudio ve en vivo: `server/claude.ts` saca los borradores de lo que escribe el agente (Write y los heredocs
  de Bash), el WebSocket los lleva a `web/src/App.tsx` y `Etapas.tsx` los dibuja.
- Un archivo de datos de una etapa (`momentos.json`, `datos.json`…) nunca se enseña crudo: `web/src/legible.ts` lo cuenta
  como escenas, tablas y fichas con las palabras de `textos/legible`, y calla lo que no conoce. Una etapa nueva que enseñe
  un `.json` pide su ejemplo en `legible-de-prueba.ts` (lo exige `legible.test.ts`).
- El estudio de video (`web/src/Estudio.tsx`): toda card cuyas etapas tengan `fase` se ve igual, con las cinco fases
  arriba, la elegida al centro, la línea de tiempo abajo y el chat a la derecha. En la fase Video (`Editor.tsx`), el motor
  en vivo (`server/motor.ts`, ADR 0005) reproduce sin renderizar cualquier proyecto de Remotion y se rehace solo con cada
  cambio; un clic en el cuadro, una escena, un tramo o lo elegido en el Editor va con el mensaje como datos
  (`Referencia.tsx` lo enseña encima del campo). Todo mensaje sale por `mandar.ts`: guarda lo editado sin guardar, lee lo
  que hay delante (`contexto-estudio.ts`, fuera de React: solo se lee al mandar) y quita la referencia cuando ya salió.
  En la vista Editor el chat se abre encima, sin cambiarle el ancho (`modoDelChat`, `estudio-reparto.ts`): cerrado al
  principio, con su propia memoria, y se pasa al otro lado o se estrecha para llegar a lo que tapa. Las teclas son de lo
  último que se tocó: con el chat, ninguna es del Editor (`tecladoEnElChat`, `contexto-estudio.ts`). El separador también
  se mueve con las flechas, Inicio y Fin (`anchoConTecla`, `estudio-reparto.ts`), y con el foco en él las teclas son suyas.
  Los motores y los vigilantes de carpetas se liberan tras cinco minutos sin uso; los hilos a la vista conservan ambos, y
  los que trabajan, sus vigilantes. Las ondas de audio se calculan de una en una y se guardan en bytes, 32 archivos como máximo.
  Una etapa con `espera` bloquea los turnos nuevos hasta que su archivo está (`esperaDe`/`traeArchivo` en
  `server/etapas.ts`); el compositor lo dice y la zona de la etapa o «generar la voz» son las salidas.
  `server/etapas.ts` lee el avance, vigila las carpetas, arma el monitor y lanza el render sin agente (`etapasApi`). Lo que
  vale de una edición a mano lo decide `server/edicion-manual.ts`.
- La carpeta del video: un hilo de video nace con su carpeta nombrada por Hermit, y el mensaje lleva la línea
  `Carpeta: <nombre>`, que leen las skills. Con `lote`, varios enlaces pueden ser un video cada uno
  (`lote-MMDD-HHMM-NN`, ver `skills/video-base/LOTE.md`). Cambiar la carpeta desde el estudio usa una que ya existe.
  Cuál es la de un hilo (`folderOf`) y qué archivos suyos ya cuentan, en `server/carpetas.ts`: lo comparten el avance y las
  galerías.
  Dónde escribe Hermit sin agente (renders, exports, subtítulos) lo dice una sola lista, `escribiendo` de
  `server/index.ts`: lo que borra archivos de un video pregunta con `seEscribe` (`server/carpetas.ts`) antes de hacerlo.
  Un estilo de video hace vertical y horizontal salvo que su card diga menos en `formatos` (Stickman, solo vertical; las
  presentaciones, solo horizontal): el compositor ofrece esos (`formatosDe`, `shared/encargo.ts`), y el primer mensaje lleva
  la línea `Formato:` (`skills/video-base/FORMATO.md`). Uno pedido que la card no hace se dice en la pantalla y en esa línea.
- `musica`: sin elegir va sin música, o con la del estilo en la card con `musicaDeSerie` (Stickman). «Sin música» se dice
  siempre en la línea `Música:` (`lineaMusica`, `shared/voz.ts`).
- `modelos` (`web/src/Modelos.tsx`): en «Optimizado», el modelo y el esfuerzo medidos para el hilo y sus subagentes
  (los de los subagentes van en la línea `Subagentes:`). La excepción es el `guionista` del explicativo
  (`server/claude.ts`), que va en Opus. Una card sin medir
  usa lo último que eligió el usuario a mano. En «Avanzado» se elige cada uno.
- Las galerías: `Piezas.tsx` pide todas las piezas terminadas (`GET /api/piezas`) y cada una enseña las de su tipo
  (`deTipo`): «Mis videos» (`MisVideos.tsx`), «Mis imágenes» (`MisImagenes.tsx`), «Mis artículos» (`MisArticulos.tsx`)
  y «Mis presentaciones» (`MisPresentaciones.tsx`), «Mis publicaciones» (`MisPublicaciones.tsx`, los posts de Facebook de la card `facebook-posts`), una por cada `produce`. El estante de inicio (`Carteles` en
  `AppEstante.tsx`) enseña un grupo a la vez en una fila de pestañas por su `produce` (`GRUPOS`: Videos, Artículos, Imágenes,
  Presentaciones, Publicaciones y, sin `produce`, Herramientas; los grupos vacíos no se dibujan y el último elegido se recuerda).
  Al elegir un estilo, sus videos terminados ocupan el sitio de las cards (`/api/cards/<id>/videos`). En el servidor,
  `server/piezas.ts` lista cada tipo (`piezasDe`) y contesta esas rutas (`piezasApi`).
  Cada card de video enseña la imagen de su estilo (`muestra` de `cards.json`, `web/public/estilos/`, 896×1200 y menos de
  150 KB: lo mira `server/reglas-repo.test.ts`); encima, al pasar el ratón o con el teclado, rueda su video más nuevo o, si
  no hay, sale qué hace. El título tapa el cuarto de abajo de la imagen. Sin `muestra`, o si no carga, de fondo va su video
  más nuevo; en la de imágenes, su última imagen, y en la de artículos, presentaciones y publicaciones, la portada del
  último (`server/previas.ts`).
- «Usar en video» (la biblioteca de Imágenes, `UsarEnVideo.tsx`): copia una imagen del estudio o de un chat a un video del
  Editor (`/api/recortes/enviadas*`, `server/recortes/usar-en-video.ts`); sale en Medios › Imágenes, «De este video».
- Los videos de clips (los estilos con `clips`, como las novelas): en la pestaña Video del hilo, la línea de tiempo
  muestra cada `clips/esc-NN.mp4` en el tiempo de salida y se recorta a mano (`web/src/RecortesClip.tsx`, el
  monitor; `recortes-datos.ts`, lo que se lee; `guardado.ts`, la edición de cada video y su guardado, fuera de React:
  sigue al cerrar el Editor, y antes de cerrarse Hermit se guarda lo último (`guardarAlCerrar`); `ExportarClips.tsx`,
  el export; `PildoraGuardado.tsx`; y el modo `editar` de `LineaDeTiempo.tsx`): bordes arrastrables (`desde`/`hasta`) y transición por unión en `recortes.json`;
  «Rearmar» corre `unir.py` en segundo plano (`server/recortes.ts`, `/api/recortes*`, por `?sesion=` o `?ruta=`), que
  rehace subtítulos, TTS y portada con los tiempos nuevos. La portada del Editor: `server/recortes/portada.ts`;
  a su lado, lo que declara el estilo (`declaracion.ts`), la voz, lo oído y la pista de subtítulos (`voz.ts`), los
  archivos de la carpeta: escenas, MP4 terminados, su copia sin editar y las fuentes declaradas (`fuentes.ts`), y el
  documento que se abre con ellos y la marca de lo guardado (`proyecto.ts`). El export: qué se le pide a `unir.py` y los
  restos que se quitan (`plan.ts`), lanzarlo, su avance, su registro y cancelarlo (`exportar.ts`), y regenerar una línea
  de voz, que no va a la vez (`regenerar.ts`). `server/recortes.ts` es la puerta: arma las partes y decide en qué orden
  se miran las rutas, que están por grupos en `rutas-….ts` (`portada`, `voz`, `medios`, `hilo`, `subtitulos`, `lecturas`,
  `acciones` y `guardar`). De qué proyecto habla una petición, en `peticion.ts`; los medios de su carpeta, en `medios.ts`;
  y el reparto, una vez, de lo editado antes de que cada MP4 tuviera su proyecto, en `repartir.ts`.
- `server/redes/` y `web/src/Redes.tsx`: los verticales terminados se programan al ritmo que eliges en «Mis videos» (`web/src/Ritmos.tsx`, las cuentas en `shared/ritmo.ts`; YouTube lleva el suyo).
  Lo que sabe hacer cada red es `ModuloRed` (`modulo.ts`); `index.ts` las reúne.
  Los posts y los comentarios de Facebook tienen su archivo: `publicaciones-facebook.ts` y `comentarios-facebook.ts`.
  También los textos que propone un agente (`textos.ts`) y lo que libera el disco de lo que ya salió (`limpieza.ts`).
  TikTok va por su página (ADR 0002), en la página `redes` del navegador integrado, con su propio perfil (sin la ventana
  de Hermit, en un Edge con `data/redes/perfil`);
  Instagram, por la nube (`nube/`, un Worker de Cloudflare con R2 y un cron, ADR 0003), que publica con la computadora
  apagada. La nube se despliega con `npm run nube -- deploy`, no con «Reiniciar backend». Cuando todo un video quedó
  programado, se borra lo regenerable de su carpeta (`out/partes`, `_bundle_rev`), salvo que en su estilo trabaje un
  agente o Hermit sin él (`escribiendo`). Para mirar o mover la cola: `docs/agents/redes.md`.
- `server/voz/` y `web/src/Voz.tsx`: la voz de los videos con Google AI Studio (Gemini 3.8 Flash TTS), en la cuenta de
  Google de cada quien (Opciones → Voz). La genera el servidor en la página `voz` del navegador integrado, con su propio
  perfil; los agentes la piden con el MCP `voz` (`mcp.mjs`), y el menú «Voz» del compositor manda la línea `Voz:` que
  siguen las skills (`skills/video-base/VOZ.md`). ADR 0011.
- `server/flow/` y `web/src/Flow.tsx`: imágenes (Nano Banana) y videos (Veo) de Google Flow, con la cuenta de la voz (en
  su Edge y su turno, `voz().google`) y las que se agregan en Opciones (`cuentas.ts`, cada una en su Edge), hasta tres a la
  vez. `elegirCuenta` y los descansos están en `shared/flow.ts`. `pagina.ts` maneja la página, por sus iconos: texto,
  referencias («Ingredientes») o fotogramas. Los agentes piden con el MCP `flow` (`mcp.mjs`, `skills/video-base/FLOW.md`).
  Lee el costo antes de generar y no pasa del tope. Antes del primer video de un hilo el pedido queda `pendiente` hasta
  que el usuario autorice el gasto en Hermit (`AvisoFlow`); puede autorizar todos los clips del video por 30 min o 200
  créditos. «Ayudar a mejorar Flow» se apaga para todos y se cambia en Opciones → Google Flow. El menú «Imágenes» del compositor manda la línea `Imágenes:` (ChatGPT o un modelo de Flow). ADR 0014 y 0015.
  El estudio de Imágenes (`/api/flow/estudio…`) está en `server/flow/estudio.ts` (sus archivos, su cola y las imágenes de
  un chat), `rutas-estudio.ts` (la galería y los pedidos) y `rutas-imagen.ts` (música, video, subir, borrar y deshacer,
  renombrar y ver); `index.ts` lo arma y le presta su fila (`pedir`, `retirar`). Una imagen que espera ahí a sus cuentas
  no retiene a las demás, se puede cancelar y no impide reiniciar; al arrancar, `apartarHuerfanas`
  (`server/papelera-imagenes.ts`) recoge los datos de los pedidos que nunca tuvieron imagen.
- Cerrar Hermit y poner una versión nueva: las decisiones están en `electron/cierre.ts`, sin Electron (qué se pregunta, los
  límites de cada espera y el orden); `main.ts` les da la ventana y `web/src/CerrarHermit.tsx` enseña la pregunta y guarda
  lo último. Lo que trabaja sale de `trabajos()` en `server/index.ts` (`/api/ocupado`), la misma lista que frena «Reiniciar
  backend»: algo nuevo que tarde se anota ahí. `/api/cerrar` cierra los agentes y deja el servidor quieto hasta que la
  ventana lo corta con lo que lanzó.
- El navegador de cada hilo (`electron/navegador.ts`, el globo de `web/src/Navegador.tsx`): el Playwright MCP del agente
  (`server/navegador-agente.ts`, lanzado a demanda por `server/navegador-mcp.mjs`) entra en él por CDP. Sin ventana, un Chrome con `data/navegador`; en lotes, uno limpio.
  Sus capturas y los logs de consola quedan en `data/navegador-capturas/`. Copia lo mejor del de T3 Code (`C:\dev\t3code`):
  pestañas (el agente solo usa la primera), tamaños fijos (`navegador-medidas.ts`) y bordes que se arrastran. T3 usa
  `<webview>` y Hermit una vista nativa: el tamaño fijo es `enableDeviceEmulation`, y por eso el relevo reescala los clics.
  Google no deja iniciar sesión dentro de la app: ese paso se da en Edge (Chrome en Mac) y la sesión pasa a sus páginas (`electron/google.ts`).
- `server/ideas/` y `web/src/Ideas.tsx`: Ideas, qué video hacer: largo en YouTube, o vertical en TikTok, Instagram y
  Shorts (`formato: 'vertical'`), en `trabajo/ideas/<id>/`. Investigar mide cada video contra su canal (outlier: 3× o más),
  transcribe lo dicho (`transcribir.ts`) y agrupa temas con vectores locales (`vectores.ts`), con lo común en
  `contexto.ts`; en vertical busca con cuentas desechables (`data/investigacion/perfil`, nunca las que publican) y mide Instagram con la API de Meta;
  los Shorts (`shorts.ts`) no piden cuenta, y la investigación sale solo de ellos si faltan las otras redes.
  «Buscar un nicho» (`nichos.ts`, `web/src/IdeasNichos.tsx`) mide varios con el mismo motor, por encima (`Ligera`), en
  `trabajo/ideas/_nichos/`: el agente propone, las cifras salen solo de lo leído, y elegir uno crea su canal.
  «Proponer» abre `ideas-youtube` o `ideas-vertical` (con
  `mcp.ts`); «Hacer con…», un borrador de un estilo con la línea `Idea: <canal>/<idea>`.
  En la app que se vende solo la abre la copia del creador, por su llave de publicar (`server/permisos.ts`,
  capacidad `ideas`); la página Clips (`clips`, con `/api/en-vivo`) y las cards `soloCreador` (`privadas`) igual.
- `server/radar/`: buscador propio de noticias tech, cada 5 minutos (`POST /api/radar/buscar`).
- `licencias/src/`, el Worker del cobro: `index.ts` es solo la entrada (`fetch` y `scheduled`); `rutas.ts`, la tabla de
  rutas; `licencias.ts`, las cuentas, los planes y la clave; `paypal.ts`, el cobro y sus avisos; `correo.ts`, los
  correos; `paginas.ts`, las páginas sueltas; `descargas.ts`, instaladores y actualizaciones; `comun.ts`, la base
  (`Env`, `json`, `Rechazo`…). Nadie importa `index.ts`.
- La comunidad (`web/src/Comunidad.tsx`, `server/comunidad.ts`): un feed como el de Skool que vive en el Worker del cobro
  (`licencias/src/comunidad.ts`); cada quien entra con su cuenta gratis (o la clave de su apoyo) y tú, como creador, con la llave de `publicar.txt`.
  Publicar una mejora (la ven todos): `POST /api/mejoras {texto}`. Un anuncio a nombre del creador, en su tono:
  `docs/agents/anuncios.md`.
- `server/modelos3d.ts` y `web/src/Modelos3D.tsx`: «Modelos 3D» enseña la biblioteca `skills/modelos-3d` que usan los
  agentes (la de `SKILLS`), que llenan los videos (solo se mira). Empieza vacía; la moneda de la plantilla
  va en `modelos-3d/plantilla`, sin enseñarse.
- `server/originales.ts` y `web/src/TusCambios.tsx`: en la app que se vende, «Con tus cambios (N)» bajo la card dice qué
  archivos de su skill (y de video-base) ya no son como los trae la versión, y vuelve a la original, entera o uno a uno.
  Lo que se pisa, también al actualizar (`prepararSkills`), se copia antes a `data/skills-tuyas`.
- `server/requisitos.ts`: lo que las skills necesitan fuera de Hermit. Cada card pide solo los paquetes de su skill
  (`PAQUETES` dice cuáles), siempre ya compilados; si tu Python de Windows no los tiene (uno recién salido), baja el suyo. Instala automáticamente el Python de Hermit en `%APPDATA%\youtube\piezas\python`,
  sus paquetes y los modelos; elige CUDA y Whisper si hay una NVIDIA que lo aguante (`aguantaCuda`) y, si no, CPU y
  Parakeet (`MotorVoz`, ADR 0007). Una instalación interrumpida se puede reanudar. Si hay varios, Hermit y `hermit.py`
  usan el mismo (`elegirPython`).
- `server/equipo.ts` y `web/src/Equipo.tsx`: Opciones → Tu equipo. Qué eligió Hermit para esta computadora y cuánto
  tarda aquí la voz y el render, de lo que midió (`equipo.json`, junto a los modelos). Si puede ir más rápido (Parakeet
  sin NVIDIA), el hilo nuevo lo ofrece arriba.
- `server/espacio.ts` y `web/src/Espacio.tsx`: Opciones → Espacio en disco. Lo que dejan los videos y no hace falta
  (temporales de Remotion, pedazos de render, `node_modules` repetidos, cachés viejas); lo seguro lo borra solo cada
  6 horas si nada trabaja, y nunca lo de una carpeta en uso. Las skills evitan dejarlo con `espacio.py` y `remotion.cjs`
  de video-base.
- `python/procesos/`: lo que las skills corren con el Python de Hermit (transcribir la voz o un video ajeno), lanzado por
  `proceso()` de `hermit.py` o `comun.py`. Con NVIDIA transcribe Whisper, ya cargado en `video-base/scripts/voz_viva.py`
  (ADR 0008); sin ella, Parakeet y `alineador.py` (`parakeet.py` dice cuál y por qué). Con `idioma: "en"` va en inglés, con
  su alineador, que `transcribir.py` baja la primera vez (`alineador()` de `hermit.py` da las dos opciones).
- `server/cuenta.ts`, `server/version.ts` y `server/opciones.ts`: la cuenta de Claude, la versión de Claude y de Codex
  (la que trae Hermit: se ponen al día al subirlas en package.json y publicar) y las credenciales de YouTube e Instagram (en las variables de entorno del usuario).
  `server/acceso.ts`: si Claude y Codex pagan con la suscripción o con una llave de API (Opciones → Agentes), guardada en
  `data/agentes.json`.
- `web/src`: React. `api.ts` habla con el servidor; `eventos.ts` guarda los eventos fuera de `App`, `items.ts` los junta
  en bloques (`toolSummary` dice cada herramienta en español) y `Timeline.tsx` los dibuja; `PasoActual.tsx` dice al final
  qué hace el agente ahora (`paso-actual.ts`) y lleva el reloj; `FilaHerramienta.tsx` es la fila de una herramienta (lo
  pedido, en qué falló y lo que produjo salen de `fila-herramienta.ts`); `FinDeTurno.tsx` dice bajo cada turno qué cambió en
  la carpeta (`fin-de-turno.ts`, del evento `cambios`) y lleva a donde se ve: las etapas y la Entrega las sabe `Estudio.tsx`;
  las escenas y cómo abrir el Editor, `ponerEditor` de `contexto-estudio.ts`. La del último turno, y ninguna otra, lleva
  «Deshacer» o, si no se puede, «Pedir que lo deshaga», que lo escribe en el campo sin mandarlo (`deshacer-turno.ts`). `Composer.tsx` es el campo de texto. `borradores.ts` guarda lo escrito sin
  mandar, también fuera de `App`, y `AppBorradores.tsx` lo pinta. `senales.ts` son los avisos entre
  pantallas, cada uno con lo que lleva (`emitir`, `escuchar`): un test impide `dispatchEvent` con nombres propios fuera de
  ahí, salvo en los archivos que aún no se han pasado. Todos los colores salen de `tokens.css`;
  `npm run comprobar-colores` impide colores sueltos (salvo los logos de `Logos.tsx` y `Opciones.css`).
  El chat se usa entero con el teclado y sin verlo (`chat-accesible.test.ts`): todo control lleva `aria-label` (el globo de
  ayuda se lleva el `title`), la conversación es un `log` callado y lo que pasa lo dice `AvisoDelAgente` (`Timeline.tsx`),
  dos veces por turno; lo ampliado es `Ampliada` (`Images.tsx`), y `useFocoSeguro` (`Composer.tsx`) recoge el foco de lo que se va.
