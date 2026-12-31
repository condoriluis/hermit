# Redes: trabajar con la cola de TikTok, Instagram, Facebook y YouTube Shorts

Cómo funciona está en la cabecera de `server/redes/index.ts` y en los ADR 0002 (TikTok por su página) y 0003 (Instagram
por la nube). Esto es lo que un hilo necesita para mirarla o moverla sin escribir scripts nuevos.

## La forma del video decide el destino

`forma()` (ffprobe, una vez por archivo y versión) clasifica cada video: **vertical** va a todos los destinos;
**cuadrado** (1:1, ±2 %) solo a **Facebook** — su feed lo lucra y Meta lo acepta (16:9↔9:16 según su error 1363040),
mientras en TikTok e Instagram se vería con bandas o recortado; **horizontal** no entra en las redes (es para el
YouTube de videos largos, otro flujo). Los cuadrados elegibles van en `marcas.cuadradas`, y la interfaz ofrece a cada
video solo los destinos que su forma admite (`elegiblesDe` en `web/src/Redes.tsx`); el servidor lo vuelve a filtrar
en `/api/redes/programar`. Sin Facebook conectado, un cuadrado ni se ofrece.

## Facebook (`server/redes/facebook.ts`)

- Destinos `facebook:<id-de-página>`: cada página que administra el usuario de Meta es un destino con su cola y su ritmo,
  igual que las cuentas de TikTok. Viven en `datos.facebook.paginas` de `redes.json` y se sincronizan de la nube en cada
  `GET /api/redes`.
- La conexión es OAuth con la app de Meta del usuario (`FACEBOOK_APP_ID`/`FACEBOOK_APP_SECRET`, en Opciones → Redes →
  Facebook → «Tu app de Meta»): `conectarFacebook` abre `localhost:4815` un rato, canjea el código y entrega los tokens
  de página a la nube (`PUT /fb/token` del Worker). El retorno `http://localhost:4815/` es el único que hay que registrar
  en la app.
- El Worker (`nube/src/index.ts`, rutas `/fb/…`) publica en `/{page-id}/videos` con `file_url` a su hora; no hay margen
  de procesamiento como Instagram. `mueve` y `enLaNube` como Instagram.
- «Quitar cuenta» en una página la borra de la nube y descarta lo programado suyo; para volver, «Reconectar».

## Publicaciones de Facebook (sin video)

En `server/redes/publicaciones-facebook.ts`; los comentarios de las páginas, en `comentarios-facebook.ts`.

- La card `facebook-posts` («Publicación para Facebook») convierte un tema en post de texto, foto o enlace y lo deja como
  borrador: la skill escribe `publicacion.md`/`.json`, genera `portada.png` y corre `scripts/lista.mjs`, que sube la
  imagen y guarda el borrador en «Mis publicaciones» (si ya lo había, lo actualiza). Ahí la persona elige las páginas y lo
  programa. `scripts/programar.mjs` pone el post en la cola de verdad: solo se corre si el dueño pide con esas palabras
  que lo programes.
- La cola vive en el Worker (`fb/posts/` en R2): `PUT/GET/DELETE /fb/posts/<ref>` y `PUT /fb/fotos/<ref>` (imagen
  cruda, hasta 8 MB). El cron la suelta a su hora: `/{page}/feed` para texto y enlace, `/{page}/photos` para foto.
  `GET /fb/posts` arma la lista con los metadatos de R2, sin bajar un objeto por publicación; lo de antes de ese cambio,
  que solo tenía `cuando`/`estado`, se lee una vez.
- Un post nunca sale dos veces. Su `ref` sale del borrador y de la página (`refDe`), no del azar, y la nube no guarda ni
  publica dos con la misma: reintentar, tras un fallo o un reinicio, solo programa en las páginas que faltan. Antes de
  mandar se lee la nube (si no contesta, no se manda nada), y si se pierde una respuesta, también, para saber si quedó.
  `POST /api/redes/facebook/programar` lleva en `borrador` el id del post; si alguna página no quedó, contesta 502 con
  `posts` (las que sí), `pendientes` y la frase de la pantalla en `error`. Lo que Facebook rechazó no se reenvía solo:
  hay que quitarlo antes. Un post suelto (`/api/redes/facebook/posts`) es el mismo si coinciden página, hora y contenido.
- El `publicacion.json` del hilo lleva arriba el último post (`ref`, `pagina`, `cuando`) y, con más de una página, el de
  cada una en `posts`. Los de antes, con uno solo, valen igual.
- La foto se queda en el disco (`data/redes/fotos`) hasta programar, y cada post sube su propia copia, con una `ref` que
  sale de la suya (`copiaDe`): reintentar pisa la misma. El Worker la borra cuando ese post sale o se quita (lo que
  Facebook rechazó la conserva hasta quitarlo), y no sabe borrar una foto sin su post. Por eso, si la foto subió y su
  post no, y nadie reintenta, queda esa copia: como mucho una por borrador y página. Lo programado antes compartía una
  foto entre sus páginas, y la primera que sale o se quita la borra para todas: al reintentar, si otra ya salió, Hermit
  la vuelve a subir. La foto de un borrador de antes, que ya estaba en la nube, se la queda su primer post. Si la foto
  no está ni en el disco ni en la nube, hay que elegirla otra vez.
- Hermit las proxya en `/api/redes/facebook/posts` (GET/POST/borrar, este último con POST {}) y
  `/api/redes/facebook/fotos` (POST con el archivo crudo, que solo la guarda en el disco). La copia de cada post también
  se guarda ahí, así la tarjeta no espera a la nube y la imagen sigue viéndose después de publicarse; `?mini` sirve su
  recorte 4:3 en WebP (`&mini` en `/api/piezas/archivo` para una portada), no la foto entera en un cuadro de 300 px.

## YouTube Shorts (`server/redes/youtube.ts`)

- Las verticales de «Mis videos» también salen por YouTube: el mismo canal OAuth de los videos largos (Opciones →
  Redes → YouTube), destino `youtube`, sin cuenta propia. Es el único destino de la cola que sube por API en vez de
  navegador o nube.
- `programar` sube el video con `subirYoutube` (reanudable, una `SubidaYoutube` por `ref` en
  `data/redes/youtube.json`) y lo deja privado con `publishAt` (`programarShort`, sin miniatura: YouTube saca la
  portada del video y un vertical ≤ 3 min se clasifica Short solo). Título: la primera línea del texto; descripción:
  texto + hashtags. `estados` pregunta `videos?part=status` cada minuto; `quitar` borra el video del canal.
- La API de YouTube tiene cupo (~10 000 unidades/día, 1 600 por video ≈ 6 subidas): `horizonteDias: 0.5` solo sube lo
  que sale en las próximas ~12 h, y lo ya subido (`tiene`) entra siempre porque `reacomodar` solo cambia su `publishAt`,
  sin volver a subirlo ni gastar cupo. El ritmo de Shorts no pasa de `SUBIDAS_POR_DIA` por día.
- Sin el permiso de programación del canal o con la sesión caída, `programar` lanza `SinSesion`: la cola espera y
  sigue sola al reconectar (la fila avisa con `renovacion`). Los videos largos de YouTube son otro flujo
  (`server/youtube.ts` + `/api/youtube`), con su propio calendario y ritmo.

## Antes de programar

- Se publica lo de **El Diff**. Los de `video-explicativo` llevan el cierre de su propio canal: pregunta antes de
  programar uno en las cuentas del usuario.
- «Súbelos todos» se refiere a los de El Diff. Antes de encolar varios, enseña la lista (estilo y carpeta) y espera el sí.
- «Borrar los que ya subí» se refiere a los archivos del disco (a la Papelera), no a las publicaciones. Si no está claro,
  pregunta en una línea.

## Mirar y mover

`npm run redes` enseña la cola de cada destino (la red y, si la admite, su cuenta: `tiktok:c2`), de hoy en adelante, y lo
que falló, con la `ref` de cada una. Las órdenes están en la cabecera de `scripts/redes.ts`: `nube` (lo que espera en el
Worker de Instagram), `quitar`, `reintentar` y `deshacer`. Lo que cambia algo va por la API de Hermit, que también lo
quita de la red.

- TikTok admite varias cuentas (Instagram, una): cada una es un destino con su sesión de navegador, su cola y su ritmo.
  Se añaden y quitan en Opciones → Redes; al programar, cada video elige a qué destinos va (`borrador.destinos`, llaves
  `'instagram'`, `'tiktok:principal'`, `'tiktok:c2'`; sin ella, a todos los conectados). El ritmo de cada uno se cambia en
  «Mis videos» → Ritmo de publicación (`/api/redes/ritmo?d=<llave>`; `reacomodar` igual, con `{d}`).
- Mover una ya programada es `quitar` y volver a programarla: la API no cambia la hora de una publicación.
- Programar es `POST /api/redes/borradores` (los textos que escribe Claude) y después `POST /api/redes/programar`, con la
  `cardId` y las rutas. Cada una cae en el siguiente hueco libre del ritmo de su destino (el de la cuenta si tiene, si
  no, `ritmo` en `data/redes/redes.json`).
- El ritmo lo elige el usuario en «Mis videos» → Ritmo de publicación (`/api/redes/ritmo`, uno por destino con `?d=`;
  el de los videos largos de YouTube, `/api/youtube/ritmo`). Cambiarlo no mueve lo ya programado: eso es
  `POST /api/redes/reacomodar`, que solo se hace si el usuario lo pide. Mueve lo de la cola, lo de Instagram (otra vez
  a la nube con su `ref`, sin subir el video) y lo de YouTube (cambia el `publishAt` del video ya subido); lo que ya
  está en TikTok se queda a su hora.
- Las imágenes también se publican: «Pasar a video» en «Mis imágenes» (o `POST /api/piezas/video`) las vuelve
  `<nombre>-video.mp4` junto a ellas —6 s, acercamiento suave, `server/video-de-imagen.ts`— y ese mp4 es una pieza de
  video de la card `imagenes`: aparece en «Mis videos», con sus marcas y el mismo «Revisar y programar» (el texto lo
  escribe el agente leyendo el `encargo.md` y el `lista.json` de su carpeta). Si la imagen se regenera, el video viejo no
  cuenta hasta volver a pasarlo; si la imagen se borra, el video queda como pieza propia.
- Una hora fuera del ritmo (p. ej. hoy a las 17:00) no tiene API: `quitar` la que aún está en `cola`, parar el servidor,
  poner en `data/redes/redes.json` su `estado: "cola"` y su `cuando`, y arrancarlo otra vez; la sube con esa hora.
- La API está en `http://127.0.0.1:$PORT`. El puerto de la copia en que trabajas está en `$PORT`, y no siempre es 4848.
  La app instalada (la de venta) no trae redes: la cola vive en el Hermit del repo, que se arranca con
  `PORT=4849 node --import tsx server/index.ts` si la instalada ya ocupa el 4848.
- Los finales de El Diff pesan cerca de 1 GB. Varios a Instagram a la vez, o junto con una subida a TikTok, saturan la
  conexión y la nube responde «No llegué a la nube de Hermit: fetch failed»: reintenta de uno en uno (unos 11 minutos
  cada uno; 25 de octubre).

## Dónde mirar cuando algo falla

- `data/redes/redes.json`: cada publicación, con su `estado` y su `error`.
- `data/redes/fallos/*.png`: la captura de la página de TikTok en el momento del fallo. Cuando TikTok cambia su página,
  se rompen los selectores de `server/redes/tiktok.ts`: empieza por la captura. TikTok alterna dos páginas de fecha y
  hora, y `ponerHora` usa la que le toque: `ponerEnCampos` (`14:30` y `2026-10-30`) o `ponerEnMenus` (`13:00` y
  `23 oct 2026`).
- Con la ventana de Hermit abierta, TikTok va en la página `redes` del navegador integrado, con su perfil
  (`persist:redes`), sin otra ventana: «Conectar» en Opciones → Redes la enseña ahí para iniciar sesión. Cada cuenta
  adicional es otra página, `redes:<id>` (`persist:redes-<id>`), con su sesión y su cola. Sin la ventana, cada cuenta va
  en un Edge con su perfil (`data/redes/perfil` la principal, `data/redes/perfiles/<id>` las demás), cada uno con el
  puerto CDP que elige (`DevToolsActivePort` en su perfil). Las sesiones son aparte: la de una no vale en la otra.
  `POST /api/redes/tiktok/conectar` abre la página de iniciar sesión en el que toque (`{cuenta}` dice cuál; sin ella, la
  primera). `POST /api/redes/<red>/abrir` (`{cuenta}`) abre la página de gestión de la red en el navegador de esa cuenta
  —la que declara `ModuloRed.abrir`, en TikTok, TikTok Studio (`/tiktokstudio/content`)—: para corregir a mano lo
  programado. En la app se ve en su panel (`redes:<id>`); en Edge, en su ventana. En la app, Google
  rechaza su inicio de sesión («el navegador no es seguro»): si la página va a `accounts.google.com`, Hermit la devuelve
  al login, abre Edge con ese perfil para ese paso y, al ver la cuenta ahí, pasa las cookies de la red a la app y cierra
  Edge (`conGoogle` y `pasarDeEdge`). TikTok Studio pone «¿Salir del sitio?», que la app no contesta y que cancela
  cada navegación: antes de mover la página va `sinAviso` (la ventana ya lo ignora sola). Su tour de novedades
  (`.react-joyride__overlay`) tapa la página la primera vez en un perfil y con cada novedad: lo cierra `cerrarTour`.
  Lo que sube se ve en Mis videos, a la derecha (`enNavegador`); en Opciones, solo mientras inicias sesión.
- La nube de quien usa la app que se vende está en su cuenta de Cloudflare, y Hermit la monta y la pone al día con su
  token (`server/redes/cloudflare.ts`, cambio del 2026-10-24 en el ADR 0003).
- La nube lee `HERMIT_NUBE` y `HERMIT_NUBE_SECRETO` de las variables del usuario, igual que el servidor
  (`leer()` de `server/opciones.ts`). Se despliega con `npm run nube -- deploy`. Borra de R2 cada video al publicarlo;
  lo que aún espera puede no tener otra copia, así que «limpiar la nube» nunca toca lo pendiente.
