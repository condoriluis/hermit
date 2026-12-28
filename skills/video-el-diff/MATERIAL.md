# El material original

Lo junta `hacer.py` con lo que dice `momentos.json`: las capturas de cada cita, los logos, los recortes y el metraje, a la
vez y sin agente. Esto es qué enseñar por cada cosa que se menciona, de dónde sale un chiste y las recetas de lo que no es
una página normal. De quién es cada cosa y sus límites: [`SKILL.md`](SKILL.md#de-quién-es-cada-imagen).

## Qué enseñar

| Se menciona | Se ve |
|---|---|
| Una persona | Su recorte (`persona`), y la página que prueba quién es o lo que dijo |
| Una empresa o un producto | Su logo (`logo`), en su nombre |
| Un lanzamiento | El anuncio oficial: el blog, el release de GitHub o el post de la cuenta oficial, con su fecha |
| Un tuit | El post real: `fuentes` con la `url` del post, y su texto de `cita` |
| Un precio o una cifra | La página oficial donde se lee, con la cifra en `cita`, en `ovalo` o en `cajas` |
| Un repo | Su cabecera en GitHub (estrellas, licencia) |
| Un paper | Su página de arXiv |
| Algo que pasó en el video del tema | `"clip": "tema@<segundo>"` |
| «Muchos», «todos», «internet reaccionó» | De tres a cinco titulares o posts reales, uno por momento |
| Una promesa de la empresa | La promesa, y el documento de la propia empresa que la contradice |
| Cómo funciona algo | Un `diagrama` |

## De dónde sale un chiste

En este orden; se baja al siguiente solo si el anterior no lo cuenta. `python <skill>/scripts/metraje.py buscar "<idea>"`
los enseña así para una idea.

1. **Lo que la plantilla ya dibuja.** El `sello` en el veredicto, el `rotulo` con `tacha`, el óvalo en la palabra que se
   delata sola, el `diagrama` con `cambios`, el duelo y las tarjetas (`v`, [`ESCENAS.md`](ESCENAS.md)).
2. **La noticia misma.** La captura con la letra chica, la promesa junto al documento que la contradice, un trozo de su
   video con un rótulo encima.
3. **Los bancos con licencia** ([`MATERIAL.md`](../video-base/MATERIAL.md) de video-base): una oficina vacía, una impresora
   atascada, una película de archivo. La referencia va tal cual en la `url`.
4. **Lo de otros**, con sus límites, cuando nada de lo anterior sirve.

El mismo chiste, sin una película. La frase: «un consultor le preguntó a cada empleado qué hace exactamente ahí». Antes,
la escena de dos consultores de una comedia. Ahora, sobre la captura del comunicado:

```json
{ "palabra": "un consultor", "rotulo": { "texto": "¿Y TÚ QUÉ HACES AQUÍ?", "tacha": "ACOMPAÑAMIENTO" } },
{ "palabra": "qué hace", "v": { "tipo": "duelo",
    "izq": { "img": "emoji/cafe.png", "nombre": "El empleado", "color": "#35d07f", "filas": [ { "etiqueta": "Sabe qué hace", "valor": "sí" } ] },
    "der": { "img": "emoji/monoculo.png", "nombre": "El consultor", "color": "#ff3b30", "filas": [ { "etiqueta": "Sabe qué hace", "valor": "pregunta" } ] } } }
```

## Recetas

- **Lo que ya se leyó** está en `fuentes/textos/` (`indice.json` dice qué archivo es cada URL). La `cita` se copia de
  ahí, tal cual.
- **Post de X**: `leer.mjs` lo lee por FxTwitter (el post, su cita, su hilo y las respuestas con sus likes) y
  `capturar.mjs` lo captura a 380 px, del avatar a la barra de likes. Su video y sus fotos:
  `python <skill>/scripts/tuit.py <url> fuentes/material/tuits <nombre>`.
- **Post de Reddit**: sin sesión se lee su RSS, `https://www.reddit.com/r/<sub>/comments/<id>/.rss`, con una petición
  por minuto. El `.json` y Jina dan 403.
- **Datos de GitHub** (estrellas, fechas exactas de releases): `gh api repos/<owner>/<repo>`. La página enseña fechas
  relativas («3 days ago»).
- **Gráfica de estrellas**: `https://api.star-history.com/svg?repos=<owner>/<repo>&type=Date`, como `imagen`
  (`"origen": "noticia"`, con la `fuente` del repo).
- **El video del tema**: `python <skill>/scripts/fuente.py <url> fuentes/tema` lo baja y lo transcribe. Qué hay en
  pantalla en un tramo: `python <skill>/scripts/cuadros.py hoja fuentes/tema/video.mp4 <desde> <hasta> <paso> <png>`.
  El editor del video corta: comprueba el segundo antes de usarlo en `"clip": "tema@<segundo>"`.
- **Un clip**: `python <skill>/scripts/metraje.py lista` dice lo que ya hay en la carpeta del noticiero y de quién es;
  `metraje.py buscar "<qué>"`, los candidatos (en inglés y simple: «empty office», «printer jam»). En `clips` va con su
  `url`, `desde`, `hasta` y `origen`. Sin ver el video no se sabe el segundo: si no lo sabes, usa lo que dibuja la plantilla.
- **Una foto o una captura tuya que ya está en `public/`**: `"imagenes": {"<id>": {"archivo": "web/x.png", "origen": …}}`.
- **Los créditos**: `hacer.py` deja en `creditos.md` los de todo lo que sale (el video comentado, las páginas, el material
  con su licencia, lo de otros), listos para la descripción de la publicación, y lo que falte por decir.
- **Una app del usuario**: ábrela con Playwright `_electron` sobre una **copia** de sus datos, nunca sobre los reales,
  y sin pulsar nada que gaste IA. Sus capturas entran como `imagen`, con `"origen": "licencia", "licencia": "propia"`.

Lo que se baja para un episodio (recortes, logos, memes, metraje) se queda en la carpeta del noticiero, con su
autor y su licencia, y sirve al siguiente. Lo inventado para un chiste se nota inventado: ningún dato real se apoya en algo fabricado.
