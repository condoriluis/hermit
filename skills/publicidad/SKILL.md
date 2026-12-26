---
name: publicidad
description: Hace un anuncio de cualquier producto, tienda, app o servicio, vertical (TikTok, Reels, Shorts) u horizontal (YouTube), en una de cinco direcciones que no se parecen (premium, tienda con oferta, demostración de una app, testimonio y lanzamiento), con el producto en su plató, su logo y sus colores, la música compuesta para lo que dura y cada precio, cifra o promesa comparada con su fuente. Úsala cuando pidan un anuncio, una publicidad, un comercial o un video para una marca, un producto o una empresa.
---

# Publicidad

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Antes de empezar lee su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md), [`MATERIAL.md`](../video-base/MATERIAL.md) y
[`PORTADA.md`](../video-base/PORTADA.md); si vas a generar imágenes o clips, [`FLOW.md`](../video-base/FLOW.md).

Cuando te pidan un cambio en un anuncio ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md). Si su `publicidad.json` lleva
`escenas`, es de antes: cámbialo como está ([`ANTES.md`](ANTES.md)).

## La esencia

- **El producto es el héroe.** Está en cada plano, entero o tan cerca que se ve de qué está hecho. Un texto acompaña a lo que se ve; nunca va
  solo sobre un color.
- **Una idea por plano.** Si un plano dice dos cosas, son dos planos.
- **Los dos primeros segundos se entienden sin sonido:** el producto, la pantalla o la persona, y un titular de ocho palabras o menos.
- **Acaba en la marca y una sola cosa que hacer.** Una, no tres.
- **Nada se afirma sin su fuente.** Un anuncio corto y verdadero vale más que uno lleno de «el mejor».

## La dirección

`direccion` decide la letra, el plató, la luz, el ritmo, cómo se pasa de un plano a otro, la música y la firma. La marca pone sus colores y su
logo encima. Elígela por lo que se vende y por qué, no por gusto; si dos anuncios seguidos de la misma carpeta van en la misma, `--revisa` avisa.

| `direccion`   | Para                                          | Cómo es                                                                                  | Lleva                              |
| ------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------- |
| `premium`     | un objeto que se desea: perfume, reloj, café  | plató oscuro, una luz que recorre el producto y barre de un plano a otro, planos largos  | dos `detalle` o más                |
| `tienda`      | una oferta, una rebaja, un precio             | el color de la marca a todo cuadro, latigazos, etiqueta y sello; rápida                  | `precio`                           |
| `app`         | una app, una web, un programa                 | plató claro, el teléfono o el navegador que se toca, se acerca y pasa de pantalla        | `pantalla`                         |
| `testimonio`  | algo que se compra porque alguien lo cuenta   | luz de ventana, la cita palabra a palabra, fundidos, cuerda pulsada                      | `testimonio`                       |
| `lanzamiento` | algo que aún no se había visto                | silueta que se enciende, letras enormes detrás del producto, persianas, un silencio antes de la marca | abre con el producto; `letras` |

## Lo que no se negocia

- **Cada afirmación sale de un hecho** de `fuentes/investigacion.md`: un precio, un porcentaje, una fecha, una medida, «el número uno», «el
  mejor», «gratis», «garantizado», «la mitad», «últimas unidades». `--revisa` compara con él lo que se dice y lo que se lee, y para. Lo que no
  tenga fuente se quita o se pregunta; no se escribe un hecho para que pase.
- **La oferta cuadra.** `precio`, `antes` y `rebaja` tienen que dar la misma cuenta, y `hasta` no puede haber pasado.
- **Un testimonio es de verdad y dice de quién es:** su cita, tal cual, en una línea `- Cita:`; su nombre en el hecho; su permiso (`permiso`:
  cómo y cuándo lo dio). Si se le pagó o se le regaló el producto, `"pagado": true`, y sale escrito. Sin una persona real no hay testimonio:
  elige otra dirección. Nunca se escribe una opinión por alguien, ni se pone la cara de quien no la dio.
- **El logo es el oficial**, un archivo del usuario o de su web: entero, en su color, sin nada encima. Nunca se redibuja ni se genera.
- **Las cifras del guion van en cifras** («24 horas», no «veinticuatro horas»): escritas con letras, el script no las ve.
- **Derechos:** cada imagen del proyecto, con su dueño en la investigación; lo de bancos trae su licencia a `FUENTES.md`. Nadie real sin su permiso.
- No prometas al usuario cuántas vistas, ventas o ingresos dará.
- El proyecto va en `<nombre>` (la ruta completa de la línea `Carpeta:` del mensaje, tal cual). Sin ella, `publicidad-<tema>`.

## Formato y duración

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. El horizontal no es el vertical recortado: el producto va a
un lado y lo escrito al otro. `portada.png` se dibuja sola con el producto y lo primero que se lee: en vertical es el primer cuadro del video; en
horizontal, la miniatura (1280×720). Para que diga otra cosa, `"portada": {"titular": "…", "resalta": "…"}`; si dejas tu propio `portada.png`, se queda.

Con la línea `Duración:`, `"dura"` lleva lo que pidió: un número de segundos o `[15, 20]`. `--revisa` lo comprueba con las palabras del guion y,
luego, con la voz. Sin ella, de 12 a 45 s en vertical y de 12 a 60 en horizontal. Con `Duración: 65 a 90 s`, `"monetizar": true`
([`DURACION.md`](../video-base/DURACION.md)).

## Pasos

0. **Proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]` (el `--vertical` sale de la línea `Formato:`).
1. **Marca.** `marca.json` con lo que dio el usuario o está en su web oficial:

       {"nombre": "…", "eslogan": "…", "cta": "Elige la tuya", "sitio": "marca.com", "color": "#1f6b3f", "color2": "#f0a11e",
        "fondo": "#12301e", "logo": "marca/logo.png", "letra": "marca/suya.ttf"}

   `nombre`, `eslogan`, `cta` y `color` no faltan. `color2`, `fondo` y `letra` (la tipografía de la marca, si la manda) son opcionales. Si falta el
   logo, pídelo en un solo mensaje con lo demás que falte; sin él, la firma lleva el nombre en letras.
2. **Fotos.** De lo que haya salen los planos. Lo mejor es una foto grande del producto **recortada, en PNG transparente**: se pone en el plató con
   su sombra y su luz. Una con su fondo va como una lámina. De una app o una web, capturas limpias, sin datos de nadie. Pídelas al usuario; un
   producto real no se genera con IA, porque no saldría el suyo. Pide también la foto que **prueba** lo que promete: helada y con gotas, abierta, por
   dentro, con lo que le cabe. Lo que se ve convence más que el titular; si no la hay, el titular no lo da por visto.
3. **Investigación.** `fuentes/investigacion.md`, un apartado por hecho:

       ## H1 · La oferta
       - Dato: Hasta el 31 de enero de 2027 cuesta 19 euros en vez de 38 euros, un 50 % menos.
       - Fuente: Condiciones de la oferta, 2 ene 2027 — https://…

       ## H2 · Marta Quiroga
       - Dato: Marta Quiroga, jardinera, la usa desde hace 8 meses.
       - Cita: «A las cinco de la tarde todavía suena el hielo.»
       - Fuente: Entrevista, 4 feb 2026 — https://…

       - Imagen: material/botella.png — foto del cliente, cedida para esta campaña

4. **Guion.** `guion.md`: solo lo que se dice, unas 2,7 palabras por segundo. Frases cortas. Con `Serie:`, sigue su archivo
   ([`SERIES.md`](../video-base/SERIES.md)).
5. **Los planos.** `publicidad.json` ([abajo](#publicidadjson)). Luego `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`:
   lo dice todo antes de pedir la voz.
6. **Voz.** Con `generar_voz` si el mensaje trae una voz; sin la línea `Voz:`, con la automática, sin detener el turno. Con `Voz: la manda el usuario`,
   entrégale el guion y espera su audio. Va en `fuentes/voz/`.
7. **Render.** El mismo `hacer.py` sin `--revisa`, de fondo. Deja `out/publicidad-<nombre>.mp4`, `portada.png` y `revision/hoja.png`.
8. **Míralo.** La hoja entera y, de cerca, la firma: que el producto se vea bien recortado, que nada tape lo que importa y que el texto se lea
   pequeño. Un `foco` mal puesto en un `detalle` es lo que más se corrige.

La música la compone el script para ese anuncio: su tempo cae en los cortes, crece hasta la firma y acaba ahí. Si el usuario trae la suya, va en
`public/musica.mp3` y se usa esa. Con `"sonido": "ambos"` suena más alta bajo la voz. Con `"sonido": "musica"` no hay voz ni guion: cada plano lleva
`t`, el segundo en que entra, en lugar de `palabra`.

En el Editor se cambian los textos, los subtítulos y cada foto, y «Renderizar» (`scripts/final.py`) lo dibuja otra vez con esos cambios.

## publicidad.json

    {"direccion": "tienda", "titulo": "La Nevalta a mitad de precio", "dura": [12, 20], "idioma": "es",
     "producto": {"foto": "material/botella.png", "focos": [[0.5, 0.12], [0.5, 0.63]]},
     "planos": [
       {"ve": "producto", "palabra": "La botella", "titular": "A mitad de precio", "resalta": "mitad", "hecho": "H1"},
       {"ve": "precio", "palabra": "Antes 38", "entra": "Ahora", "precio": "19 €", "antes": "38 €", "rebaja": "-50 %", "hasta": "2027-01-31", "hecho": "H1"},
       {"ve": "beneficios", "palabra": "24 horas", "titular": "Fría, y sin gotas", "hecho": ["H2", "H3"],
        "lista": [{"texto": "24 horas fría", "icono": "frio"}, {"texto": "Tapa que no gotea", "icono": "gota", "palabra": "Tapa"}]},
       {"ve": "cierre", "palabra": "Solo hasta", "entra": "Pídela", "fecha": "Hasta el 31 de enero", "hecho": "H1"}]}

`producto.focos` son los sitios que merecen un primer plano, de 0 a 1 en el producto; sin ellos los busca el script. `producto.aparato` es
`telefono` o `navegador`. `idioma` es el de las palabras que pone el estilo («Hasta el…», «Fuente»): `es` o `en`. `aviso`, una línea legal en la firma.
`corrige`, lo que la transcripción oyó mal: `{"nevada": "Nevalta"}`.

Todos los planos llevan `ve` y `palabra`: de una a tres palabras del guion donde entra (y `vez` si se dicen más de una). Casi todos, `titular` (hasta 44
letras), con una palabra que `resalta`, y a veces `apoyo`, una línea debajo. `entra` es la palabra en que aparece lo importante de ese plano: el
precio, la cifra, el después, el botón. `sitio` (0, 1, 2) elige otro rincón del plató.

| `ve`            | Qué se ve                                               | Lo suyo                                                                                                  |
| --------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `producto`      | el producto en su plató, entero y de cerca              | `foto` si no es la de siempre; `cae`, lo que le cae dentro (hielo, granos: una foto recortada); `aire`. Con `entra`, es una silueta hasta esa palabra |
| `detalle`       | un primer plano a todo cuadro                           | `foco` [x, y], o varios (uno por toma), `abarca` (cuántos anchos del producto caben: 0.4 muy cerca, 1.2 casi entero), `foto`, `aire` |
| `pantalla`      | la app o la web en su aparato, usándose                 | `pantallas`: de 1 a 4 `{"foto", "palabra", "toca": [x, y], "acerca": [x, y, escala], "desliza"}`; repite la `foto` con otra `acerca` y la cámara va de una parte a otra |
| `antes_despues` | lo de antes y, con `entra`, lo de después               | `foto_antes`, `foto_despues`, la misma toma, y su `hecho`                                                 |
| `beneficios`    | el producto y una lista que entra con la voz            | `lista`: de 2 a 4 `{"texto", "icono", "palabra"}`                                                         |
| `testimonio`    | la cita, encendiéndose palabra a palabra, y de quién es | `cita`, `quien` `{"nombre", "que"}`, `permiso`, `hecho`, `foto` de esa persona, `pagado`                  |
| `precio`        | la etiqueta, con el de antes tachado y el sello         | `precio`, `antes`, `rebaja`, `hasta` (2027-01-31), `condiciones`, `hecho`                                 |
| `cifra`         | un número enorme junto al producto                      | `cifra`, `que`, `fuente`, `hecho`; `parte` (0 a 1, o `true` si es un %) dibuja su barra                   |
| `escena`        | el producto en uso, a todo cuadro                       | `foto` o `clip` (con `desde` y `velocidad`): del usuario, de un banco o generado, sin el producto dentro  |
| `letras`        | una palabra enorme detrás del producto                  | `texto`: el nombre, una idea                                                                              |
| `cierre`        | la marca, su eslogan y su botón                         | `entra` (el botón), `otros` (otras dos fotos), `pantalla` en una app, `fecha`                             |

`aire` es `frio`, la niebla que baja por algo helado, o `vapor`, el de algo caliente.

Los iconos: `gota`, `reloj`, `frio`, `calor`, `hoja`, `escudo`, `envio`, `candado`, `corazon`, `dinero`, `rayo`, `peso`, `casa`, `hecho`, `caja`, `mapa`,
`calendario`, `persona`, `herramienta`.

`--revisa` para también si hay menos de cuatro tratamientos distintos (tres en `tienda` y `testimonio`), si uno sale dos veces seguidas (dos
`pantalla` o dos `detalle` valen si enseñan otra cosa) o si acaba sin `cierre`. El orden es tuyo: no repitas siempre «producto, beneficios, precio».
