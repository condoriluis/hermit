# Estilos de subtítulos y animaciones de texto (auditoría, Spec 22.A)

Revisión de las 8 plantillas de subtítulos (`PLANTILLAS_SUB`) y de las 4 animaciones de texto (`AnimacionTexto`) del Editor
de clips, en los tres sitios que las dibujan, sobre `desarrollo` (`725191c`). Las referencias `archivo:línea` son de ese
commit. No cambia código: dice qué está bien, qué se arregla y qué se reemplaza, y propone el juego final de 8 estilos y 6
animaciones para las fases 22.B y 22.C (#82).

## Cómo se midió

- **Proyecto de prueba:** 2 clips de 5 s a 720×1280 (fondo liso `#9aa0a6`, un gris claro donde un trazo débil se nota),
  exportados a 1080×1920 a 30 fps. Cuatro subtítulos con sus palabras: «¿Qué pasó aquí?», «¡Año 2025, señal única!», una
  línea larga de 11 palabras («Mañana empezamos la campaña más ambiciosa del año con 1.500 niños») y «Sí». Cuatro textos
  (`titulo`, `etiqueta`, `pill`, `minimal`) de 1,0 a 3,0 s con cada animación, y una vez sin el campo `animacion`. Los
  subtítulos van escritos en `recortes.json` (Whisper no está en esta máquina).
- **Los tres renderers, en los mismos cuadros** (subtítulos: 1,20 · 3,20 · 6,00 · 8,50 s; textos: 1,03 · 1,10 · 1,20 · 1,50
  · 2,93 s):
  1. **Vista previa:** la app corriendo (servidor y Vite de esta copia, en otro puerto y con carpetas propias), el hilo
     abierto en «Editor», Chromium con Playwright. Se va al segundo con un clic en la regla de la línea de tiempo (las
     flechas solo avanzan un cuadro: ver «Lo que no se pudo comprobar») y se captura `.monitor-capas` con la escala de
     pantalla que lo deja en 1080×1920 px. El monitor medía 765,6 px de alto (escala 0,40) y, en una segunda pasada,
     646 px (escala 0,34). Se escondió solo el ícono de play del monitor en pausa.
  2. **Overlay de Remotion:** `renderStill` del mismo proyecto `skills/video-base/overlays` con las mismas props que arma
     `unir.py` (`overlays.json`), compuesto sobre el mismo fondo.
  3. **ASS de respaldo:** `ass()` de `unir.py` con los mismos datos, quemado con el filtro `subtitles` de FFmpeg (libass) y
     `fontsdir` de `video-base/assets/fonts`, como lo hace el export.
- **Que los cuadros sueltos son el MP4:** se exportó el proyecto dos veces con `unir.py` (plantilla `karaoke` y textos
  `pop`): una por Remotion y otra forzando el respaldo ASS. Diferencia media absoluta (MAD, 0-255 por canal, todo el
  cuadro) entre cuadro suelto y MP4: ASS 0,36–0,50; Remotion 1,36–1,42 (el fondo sale 2 niveles más oscuro por la
  conversión de color) en los cuadros cuyo tiempo cae en un milisegundo entero. En los demás el MP4 va un cuadro tarde
  (2,7 y 3,5; ver T2).
- **La medida de cada comparación:** MAD dentro de la caja que une el texto de los tres renderers («MAD de zona»). El
  piso, entre un cuadro suelto y su propio MP4, es de 1,0 a 4,8 en esa zona. Además, el ancho y el alto de la caja del
  texto, y el área de trazo (píxeles < 60), de relleno blanco (> 235) y de acento.

## Hallazgos que afectan a todas

| #   | Qué pasa                                                                                                                                                                                                                                                                                                                                                                    | Evidencia                                                                                                                                                                                                                                             | Dónde                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| T1  | **El ASS dibuja la letra más chica y desalinea la palabra activa.** libass toma `Fontsize` como el alto ascendente + descendente, no como el tamaño CSS: Inter queda al 82,6 % (Anton al 66 %, Caveat al 79 %). La posición de la palabra activa se mide con PIL al tamaño CSS, así que cae corrida y deja huecos o se monta sobre la siguiente.                            | «¿Qué pasó aquí?» mide 713 px en la previa, 732 en Remotion y 630 en ASS. Relleno blanco −35 % (9.095 contra 14.101 px). En las 8 capturas lado a lado la palabra activa del ASS queda fuera de su sitio. Anton en ASS sale a dos tercios del tamaño. | `unir.py:694` (`ImageFont.truetype(..., letra)`), `unir.py:720-721` (los `Style:` con `letra`)           |
| T2  | **El overlay de Remotion sale un cuadro tarde** en 2 de cada 3 cuadros: `crudo.mkv` tiene base de tiempo 1/1000 y el `overlay` de FFmpeg toma el cuadro del overlay con tiempo ≤ al del video; 31/30 s se guarda como 1,033 y elige el cuadro 30.                                                                                                                           | MP4 cuadro 31 contra cuadro suelto 30: 1,33; contra el 31: 3,63. Cuadro 88: contra 87, 1,45; contra 88, 5,09. Los cuadros en ms enteros (36, 45, 96, 180, 255) no se corren.                                                                          | `unir.py:1417` (`[0:v][1:v]overlay=0:0`), base de tiempo de `crudo.mkv`                                  |
| T3  | **La vista previa cambia con el tamaño del monitor.** El trazo, la sombra, el padding, los radios y el desplazamiento de `slide` son px de pantalla fijos, y la letra se redondea a px enteros; Remotion los fija como si el monitor midiera siempre 0,4 (`ESCALA_REF`).                                                                                                    | Trazo (px oscuros) a escala 0,40: 13.456; a 0,34: 16.955 (+26 %); Remotion: 14.756. La línea larga sale en 4 renglones a 0,40 y en 5 a 0,34 y en Remotion. MAD de zona previa↔Remotion «¿Qué pasó aquí?»: 47,9 a 0,40 y 25,8 a 0,34.                  | `Recortes.css:270`, `:277`, `:301`; `RecortesClip.tsx:1356-1359`, `:1391`; `overlays/src/Video.tsx:22`   |
| T4  | **Las fuentes no son las mismas en los tres.** En la previa, 11 de las 17 solo llegan del servicio de fuentes en línea (sin internet caen a otra); Remotion solo conoce 6 (`FAMILIAS`) y las otras 11 salen en Inter; el ASS tiene las 17 pero con T1.                                                                                                                      | Captura «fuentes»: con Permanent Marker y Caveat la previa y el ASS las dibujan y Remotion pone Inter.                                                                                                                                                | `web/index.html:12`, `overlays/src/Video.tsx:6-13`, `overlays/src/estilos.css:15-26`                     |
| T5  | **La previa y Remotion no miden igual el mismo texto:** con la misma letra (80 px de video) Remotion sale 2-3 % más ancho a escala 0,40 y 1 % más angosto a 0,34, y eso cambia dónde se parte la línea. No se aisló la causa (redondeo del avance de cada letra a 32 px de CSS frente al `zoom` de Remotion, o la Inter del servicio de fuentes en línea que carga la app). | Anchos de «¿Qué pasó aquí?»: 713 (previa 0,40), 738 (previa 0,34), 732 (Remotion). Alto de la línea larga: 366, 470 y 471 px.                                                                                                                         | `overlays/src/Video.tsx:82` (`zoom`), `web/index.html:12`                                                |
| T6  | **Dos nombres de la interfaz son una persona y una marca** (los de `karaoke` y de la 7.ª plantilla).                                                                                                                                                                                                                                                                        | —                                                                                                                                                                                                                                                     | `shared/recortes.ts:73`, `:75`                                                                           |
| T7  | **Sin límite de renglones ni zona segura.** Un subtítulo largo ocupa 4-5 renglones (366-483 px, hasta el 25 % del alto) y baja hasta el 88 % del cuadro, donde las apps verticales ponen sus botones y su texto.                                                                                                                                                            | Caja de la línea larga: de y = 1.215 a 1.700 en Remotion.                                                                                                                                                                                             | `Recortes.css:260-271` (sin límite ni reparto), `unir.py:735-775`                                        |
| T8  | **El control de tamaño miente:** muestra 74 cuando no hay tamaño guardado, y el que se usa es 81 (7,5 % del ancho). Y el tamaño de los textos va atado al de los subtítulos (× 0,9) en los tres renderers.                                                                                                                                                                  | —                                                                                                                                                                                                                                                     | `Editor.tsx:2368`, `:2374`; `RecortesClip.tsx:1279-1281`; `overlays/src/Video.tsx:73,108`; `unir.py:721` |
| T9  | **La palabra activa del karaoke empuja la línea:** su `padding` de 5 px cambia el ancho y toda la línea se corre al pasar de una palabra a otra.                                                                                                                                                                                                                            | Borde izquierdo de «¿Qué pasó aquí?» en Remotion: x = 147, 163 y 163 con la palabra 1, 2 y 3 activas (en `clasico` no se mueve: 173).                                                                                                                 | `Recortes.css:275-281`                                                                                   |

### T3, arreglado (#91)

La previa maqueta la capa como Remotion: un lienzo de `ancho/K × alto/K` px ampliado con `zoom: K` a px de video, con la
letra redondeada igual, y un solo `transform` la lleva al monitor (`web/src/overlay-previa.ts`). El monitor se mide por
dentro del borde con el `ResizeObserver`; antes se leía su rectángulo en pantalla, que en los 0,4 s de la animación de
entrada mide el 97 %, y la letra se quedaba un 3 % más chica hasta cambiar el tamaño de la ventana.

Medido con el mismo proyecto contra el cuadro suelto de Remotion, con el monitor a 0,30 · 0,34 · 0,40 · 0,50 y la
captura a 1080 px de ancho: MAD de zona de 0,0 a 4,0 en las 8 plantillas (antes, 4,7 a 43,7) y de 0,4 a 2,7 en las 4
animaciones (antes, 3,0 a 21,0), y los mismos renglones en todos los cuadros (antes, a 0,50, «Pill de prueba» partía
distinto). A una escala que no deja la capa en un px entero de la pantalla, el borde de las letras y de las cajas sale
con antialias donde Remotion lo ajusta al px: es la diferencia que queda (menos de 1 px de video).

22.B1 (#209) quitó `ESCALA_REF`: la previa y Remotion maquetan en px de video (ver abajo).

### T1, T2 y T5, arreglados (#209)

Una sola tabla de medidas en px de video y `em`: `MEDIDAS_SUB` de `shared/subtitulos.ts` (letra por omisión, sus pasos
de 2,5 px, la de los textos, posición, margen, interlineado, espaciado de cada plantilla y el recorrido de `slide`). La
previa la lee de ahí; Remotion (`overlays/src/estado.mjs`) y `unir.py` corren lejos de `shared/` y llevan su copia, que
`server/subtitulos-renderers.test.ts` compara con ella.

- **T5:** Remotion dibuja el cuadro entero en px de video, sin `zoom`, y la previa igual (`capaPrevia` con zoom 1);
  `estilos.css` y `Recortes.css` tienen las mismas reglas, en px de video (el test las compara). La letra sigue en pasos
  de 2,5 px, como se exportó siempre: los cuadros sueltos de Remotion de antes y de ahora son iguales píxel a píxel
  (32 de 32 de subtítulos; en textos, 18 de 20, y los 2 de `slide` difieren en menos de 0,05 px de recorrido).
- **T1:** el ASS da a libass `letra × (usWinAscent + usWinDescent) / unitsPerEm`, leído del TTF que se quema
  (`tamano_ass`), y la palabra activa va en acento dentro de su línea (libass la maqueta; antes se dibujaba aparte en la
  posición que medía PIL). `karaoke` sigue con su caja encima.
- **T2:** el video y la capa vuelven a la base de 1/fps antes de `overlay`: cada cuadro lleva el suyo (antes, 20 de 60
  cuadros llevaban el anterior: 1, 4, 7…).

Medido sobre `spec/22-subtitulos` (`a35d103`, ya con #91 y #103) y después, con el proyecto de esta auditoría: cuadros
sueltos de Remotion, la capa de la previa (`capaPrevia`, las hojas de la web y el DOM de `RecortesClip.tsx`) en un
monitor a escala 0,4 capturado a 1080×1920, y el ASS quemado con libass. «¿Qué pasó aquí?» en `clasico`, ancho de la
tinta: 713 / 732 / 630 en la auditoría (previa antes de #91); 733 / 733 / 631 antes de #209; 733 / 733 / 760 después
(el ASS lleva un trazo de 0,12 × letra, más grueso que el del CSS: es de su estilo). Sin el trazo, el relleno blanco:

| Plantilla | Relleno del ASS, 1,20 s (Remotion) | MAD previa ↔ Remotion (máx.) | MAD ASS ↔ Remotion (media) |
| --------- | ---------------------------------- | ---------------------------- | -------------------------- |
| clasico   | 604 → 733 (724)                    | 0,34 → 0,33                  | 69,5 → 54,1                |
| impacto   | 604 → 733 (724)                    | 0,34 → 0,32                  | 71,4 → 56,9                |
| caja      | 604 → 733 (724)                    | 0,23 → 0,23                  | 83,8 → 65,6                |
| minimal   | 534 → 649 (650)                    | 0,30 → 0,30                  | 43,7 → 17,9                |
| karaoke   | 634 → 781 (745)                    | 0,13 → 0,13                  | 57,7 → 51,2                |
| neon      | 604 → 732 (725)                    | 0,30 → 0,31                  | 36,5 → 32,9                |
| la 7.ª    | 547 → 644 (648)                    | 0,35 → 0,35                  | 111,7 → 101,3              |
| contorno  | 604 → 739 (732)                    | 0,33 → 0,30                  | 74,1 → 37,5                |

Lo que queda del ASS es de cada estilo (22.B2): el trazo, la caja y la sombra no son los del CSS, `karaoke` escala la
línea al 104 %, y el CSS dibuja Inter a 850 (variable) donde el ASS quema la ExtraBold (800): la línea larga se parte
en otro sitio (4 renglones en el ASS, 5 en la previa y en Remotion).

## Las 8 plantillas

MAD de zona a 1,20 s («¿Qué pasó aquí?») y a 6,00 s (línea larga), previa a escala 0,40. El piso es 1-5.

| Plantilla (nombre en el Editor)    | Cómo se ve                                                                                    | Previa ↔ Remotion | Previa ↔ ASS  | Defectos propios                                                                                                                                                                                                                                                                                     | Veredicto                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------- | ----------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `clasico` (Clásico)                | Mayúsculas blancas, contorno negro fino y sombra suave; palabra activa en amarillo.           | 47,9 / 81,3       | 74,1 / 61,1   | Contorno de 1,5 px de pantalla (≈ 3,75 px de video): fino para un fondo claro. En ASS el contorno es 0,12 × letra (≈ 10 px): el área de trazo es el doble (26.383 contra 14.756 px) y se ve otro estilo. T1-T5, T7.                                                                                  | **Arreglar:** trazo en `em`, el mismo en los tres.                                    |
| `impacto` (Impacto)                | Igual que Clásico.                                                                            | 47,1 / 81,3       | 75,5 / 62,9   | **No tiene CSS propio:** en la previa y en Remotion da exactamente los mismos píxeles que Clásico (mismas áreas: 13.456 / 12.764 / 6.632). Solo el ASS le pone un contorno algo más grueso (`unir.py:645-646`).                                                                                      | **Reemplazar** (se funde con Clásico; su hueco va a un estilo nuevo).                 |
| `caja` (Caja)                      | Mayúsculas sobre una caja oscura redondeada por renglón.                                      | 41,7 / 105,0      | 76,0 / 58,9   | La caja es el fondo de un `span` en línea: al partirse, cada renglón pierde el padding y el radio del lado del corte. En ASS la caja es cuadrada (`BorderStyle=3`, `unir.py:640`) y la palabra activa se corre (T1).                                                                                 | **Arreglar:** caja por renglón con padding y radio en los dos lados, la misma en ASS. |
| `minimal` (Minimal)                | Minúsculas blancas sin contorno, sombra suave.                                                | 25,3 / 22,2       | 48,2 / 33,3   | Sin contorno ni fondo, blanco sobre gris claro tiene un contraste de 2,6:1: ilegible sobre cielo o pared. El ASS le pone sombra dura y algo de trazo (1.932 px oscuros contra 0).                                                                                                                    | **Arreglar:** añadir una banda o sombra que asegure el contraste.                     |
| `karaoke` (nombre de persona)      | Mayúsculas gruesas; la palabra que suena va en una caja amarilla redondeada con texto oscuro. | 41,9 / 82,3       | 68,6 / 87,5   | Nombre de persona (T6). La caja empuja la línea (T9). En ASS la caja se dibuja corrida respecto de la palabra y más ancha (`unir.py:823`: `wpx × 1,06 + letra × 0,36`), y la palabra activa sale al 102 % en vez del 106 %.                                                                          | **Arreglar** y renombrar.                                                             |
| `neon` (Neón)                      | Mayúsculas blancas con halo blanco; la palabra activa con halo del acento.                    | 12,6 / 45,6       | 36,8 / 32,0   | En ASS todo el texto lleva el contorno del acento (`outline_col`, `unir.py:639`) y `\blur4` (`:664`, `:834`): el área amarilla es 3 veces la de la previa (22.413 contra 7.687 px) y la palabra activa queda borrosa e ilegible. El halo blanco sobre fondo claro no separa el texto.                | **Arreglar:** halo del acento solo donde va y un trazo oscuro fino debajo.            |
| 7.ª, la tarjeta (`recortes.ts:75`) | Frase en minúsculas dentro de una tarjeta oscura redondeada; palabra activa en amarillo.      | 29,4 / 36,3       | 106,6 / 115,5 | Su nombre es una marca (T6), y su id también. En ASS la tarjeta es casi transparente: el alfa `&HDD` deja un 13 % de opacidad (`unir.py:639`, `:658`), 0 px oscuros contra 65.192; además se ven bandas por renglón y la palabra activa se monta sobre la siguiente. Es la peor diferencia de las 8. | **Reemplazar** por una tarjeta propia (ver «Bloque»).                                 |
| `contorno` (Cómic 3D)              | Mayúsculas con contorno y sombra dura desplazada.                                             | 47,8 / 91,7       | 79,1 / 65,3   | La sombra son 4 copias en px fijos (2-5 px de pantalla, `Recortes.css:301`): a escala 0,40 el «3D» apenas se nota. En ASS el trazo es 0,18 × letra y la sombra 0,16 × letra (≈ 15 y 13 px): mucho más pesado (36.688 px oscuros contra 23.965).                                                      | **Arreglar:** volumen en `em`, igual en los tres.                                     |

Lo que todas comparten y está bien: las tildes, la ñ y los signos ¿? ¡! salen en los tres renderers con Inter, Anton,
Permanent Marker y Caveat (las fuentes probadas); el salto de línea por palabras (sin cortar palabras); el centrado en
`posicionY`.

## Las 4 animaciones de texto

Hoy solo las usan los textos encima del video; los subtítulos no tienen ninguna. MAD de zona previa ↔ Remotion y previa ↔
ASS en los cinco cuadros (1,03 · 1,10 · 1,20 · 1,50 · 2,93 s). La previa se capturó entre 2 y 7 ms más tarde que el cuadro
pedido, por el clic en la regla.

| Animación   | Qué hace hoy                                                                | Previa ↔ Remotion  | Previa ↔ ASS      | Defectos                                                                                                                                                            | Veredicto                                                |
| ----------- | --------------------------------------------------------------------------- | ------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `ninguna`   | Aparece y se va de golpe.                                                   | 5,7 en los cinco   | 49,0 en los cinco | Bien en tiempo. La diferencia con el ASS es de forma, no de animación (ver abajo).                                                                                  | **Mantener.**                                            |
| `fade`      | Opacidad 0→1 en 0,22 s y 1→0 en los últimos 0,22 s, lineal.                 | 2,2–5,7            | 19,8–49,0         | Coincide en los tres (`\fad(220,220)`). Lineal: se nota mecánico.                                                                                                   | **Arreglar:** curva de salida suave y duración editable. |
| `pop`       | Escala 0,75→1 en 0,16 s y opacidad en 0,12 s; sale con fundido de 0,12 s.   | 2,7–5,7            | 16,4–49,0         | El ASS empieza en 0,70 (`unir.py:866-867`), no en 0,75. Lineal, sin rebote: no «salta».                                                                             | **Arreglar:** rebote leve con curva, igual en los tres.  |
| `slide`     | Sube 18 px en 0,22 s con fundido de 0,12 s.                                 | 3,8–6,8            | 18,3–49,4         | 18 px **de pantalla**: 45 px de video en Remotion, 45 en la previa a escala 0,40 y 54 a 0,34; el ASS sube 40 px (`unir.py:868-869`). Lineal.                        | **Arreglar:** recorrido en `em`, con curva.              |
| (sin campo) | Lo que pasa con un texto escrito a mano en `recortes.json` sin `animacion`. | 31,9 / 23,6 / 17,5 | —                 | La previa y el ASS hacen `pop` (`shared/recortes.ts:697-700`, `unir.py:859`) y Remotion no anima nada (`overlays/src/Video.tsx:90-99`): el MP4 no es lo que se vio. | **Arreglar:** el mismo valor por omisión en los tres.    |

Lo que la previa y Remotion dibujan igual y el ASS no, en los cuatro textos (captura «txt-ninguna»):

- **Ancho:** `.monitor-texto` va con `left: 50%` y `translate(-50%)`, y el navegador lo deja crecer solo hasta la mitad
  del cuadro: todos parten a 540 px (el 50 %), aunque `max-width` diga 86 % (`Recortes.css:246-255`). «¡Nuevo capítulo!»
  sale en dos renglones donde cabría en uno. El ASS no parte.
- **Plantillas:** el tamaño de cada plantilla en el CSS (`Recortes.css:256-259`) no cuenta, porque la previa y Remotion lo
  pisan con el mismo tamaño en línea; solo cambian el peso, la sombra y el fondo. En el ASS `etiqueta` no lleva caja,
  `pill` es un contorno negro de 23 px en vez de una píldora con borde fino, y `titulo` lleva contorno en vez de sombra
  (`unir.py:870-874`).

## Propuesta: 8 estilos y 6 animaciones

Antes de añadir, lo que se quita: `impacto` (repite a `clasico`) y la 7.ª, la tarjeta (se reemplaza). Quedan 6
plantillas arregladas y 2 nuevas. Los colores son de `web/src/tokens.css`; las fuentes, de `FUENTES_TEXTO`. Ningún nombre de
marca ni de persona. Los ids viejos siguen abriendo: `impacto` → `nitido`, la 7.ª → `bloque`, `karaoke` → `marcador`.

### Lo que todo estilo tiene y se edita

Todas las medidas en **px de video o en `em`**, nunca en px de pantalla, para que el monitor sea solo una escala del MP4
(quita T3), y la misma tabla de medidas en los tres renderers (el ASS compensa el tamaño de cada fuente: quita T1). Los
campos nuevos son opcionales: un proyecto que ya existe abre y exporta como hoy.

| Parámetro                     | Rango                                   | Por omisión                                   |
| ----------------------------- | --------------------------------------- | --------------------------------------------- |
| Fuente                        | las 17 de `FUENTES_TEXTO`, en los tres  | la del estilo                                 |
| Tamaño                        | 40-120 px de video                      | 7,5 % del ancho (81 en vertical)              |
| Posición vertical             | 0,10-0,80 del alto                      | 0,76 (aviso si entra en la franja de botones) |
| Mayúsculas                    | sí / no                                 | la del estilo                                 |
| Máximo de renglones           | 1-3, con reparto parejo entre renglones | 2 en lo nuevo; sin límite en lo viejo         |
| Color del texto               | color                                   | `--media-blanco` `#fff`                       |
| Color de la palabra activa    | color                                   | `--warn` `#fbbf24`                            |
| Trazo                         | 0-0,15 em, color                        | la del estilo                                 |
| Sombra                        | 0-1 (opacidad), desplazamiento en em    | la del estilo                                 |
| Fondo                         | color y opacidad 0-1, radio en em       | la del estilo                                 |
| Espaciado de letras           | −0,02-0,10 em                           | 0                                             |
| Animación de entrada y salida | una de las 6, duración 0,1-0,6 s        | la del estilo                                 |

### Los 8 estilos

| Estilo                | Sale de              | Cómo se ve                                                                                                            | Valores propios                                                                                                       |
| --------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Nítido**            | `clasico`, `impacto` | Mayúsculas en Inter 850, relleno claro, trazo oscuro parejo y sombra corta; la palabra activa cambia de color.        | Trazo 0,08 em `--media-bg`; sombra 0,04 em al 60 % (`--shadow-fuerte`); acento `--warn`.                              |
| **Placa**             | `caja`               | Cada renglón en su placa oscura con esquinas redondas y el mismo margen a los dos lados.                              | Fondo `--scrim-fuerte` al 92 %; radio 0,18 em; margen 0,35 × 0,12 em; sin trazo.                                      |
| **Susurro**           | `minimal`            | Minúsculas finas, sin trazo, con una banda difusa detrás que asegura el contraste.                                    | Inter 700; banda `--scrim-suave` (35 %) con bordes difusos; sombra 0,03 em.                                           |
| **Marcador**          | `karaoke`            | Mayúsculas gruesas; la palabra que suena va en una píldora de color con letra oscura. La línea no se mueve.           | Inter 900; píldora `--accent` `#2dd4bf` (o `--warn`), letra `--bg` `#0b0e11`; margen reservado en todas las palabras. |
| **Halo**              | `neon`               | Relleno claro con trazo oscuro fino; solo la palabra activa brilla con el color del acento.                           | Trazo 0,04 em; halo 0,25 em del acento al 70 %; acento `--accent`.                                                    |
| **Relieve**           | `contorno`           | Letra redonda y gruesa con trazo ancho y una sombra dura desplazada que le da volumen.                                | Lilita One o Archivo Black; trazo 0,10 em; sombra dura 0,06 em abajo a la derecha, `--media-bg`.                      |
| **Bloque** (nuevo)    | reemplaza la 7.ª     | Frase en minúsculas dentro de una sola tarjeta redondeada que abarca todos los renglones; la palabra activa en color. | Figtree 800; tarjeta `--panel` `#12161b` al 90 %, radio 0,30 em; acento `--accent`.                                   |
| **Una a una** (nuevo) | —                    | Una sola palabra grande en el centro, la que suena, que entra con un fundido. Para ritmo rápido.                      | Anton o Bebas Neue; tamaño 1,6 × el base; trazo 0,06 em; animación «Fundido» por palabra.                             |

### Las 6 animaciones (para subtítulos y textos)

Cada una con entrada y salida, duración editable (0,1-0,6 s) y curva; los recorridos en `em`. Más «Ninguna», que sigue
siendo la opción de apagado y no cuenta entre las seis. En el ASS cada una tiene su par (`\fad`, `\t` con aceleración,
`\move`, eventos por palabra o por letra), dibujado con la misma curva por tramos.

| Animación                       | Sale de | Qué hace                                                                                          | Parámetros                                        |
| ------------------------------- | ------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Fundido**                     | `fade`  | Opacidad 0→1 y 1→0.                                                                               | Duración (0,2 s), curva de salida suave.          |
| **Pop**                         | `pop`   | Escala 0,80→1,06→1 con un rebote corto y opacidad en el primer tercio.                            | Duración (0,18 s), fuerza del rebote (0-0,15).    |
| **Subir**                       | `slide` | Entra desde 0,5 em más abajo (o arriba) con fundido; sale al revés.                               | Duración (0,22 s), dirección, recorrido en em.    |
| **Zoom suave** (nueva)          | —       | Escala 1,15→1 con fundido: entra de cerca y se asienta.                                           | Duración (0,25 s), escala de partida (1,05-1,30). |
| **Palabra a palabra** (nueva)   | —       | Cada palabra aparece a su tiempo subiendo 0,3 em con fundido; las demás esperan ocultas.          | Duración por palabra (0,12 s), recorrido en em.   |
| **Máquina de escribir** (nueva) | —       | Las letras aparecen una a una a lo largo de la frase (en textos) o de la palabra (en subtítulos). | Letras por segundo (15-40), cursor sí/no.         |

## Lo que se arregla antes de añadir (para 22.B)

1. Una sola tabla de medidas para los tres renderers, en px de video y `em` (T3, T5); Remotion sin `ESCALA_REF`.
   **Hecho (#209):** `MEDIDAS_SUB`; la previa y Remotion, en px de video y píxel a píxel como antes (ver «T1, T2 y T5,
   arreglados»).
2. El ASS con el tamaño compensado por fuente y medido igual (T1); la palabra activa en su sitio. **Hecho (#209):** el
   relleno de «¿Qué pasó aquí?» mide 733 px contra 724 en Remotion (antes 604), y la palabra activa va en su línea.
3. El overlay de Remotion alineado al cuadro del video (T2). **Hecho (#209):** 0 de 60 cuadros corridos (antes 20).
4. Las 17 fuentes, locales, en los tres (T4): la previa sin el servicio de fuentes en línea, Remotion con las 17.
   **Hecho (#103):** la copia única es `skills/video-base/assets/fonts` (viaja con la skill a la Hermit instalada; la
   interfaz armada la recibe por Vite). La previa y el overlay declaran las 17 con el mismo archivo y peso, y la
   JetBrains Mono fina, que solo usa la interfaz, va con ella (`web/src/fuentes`, #447). Medido con «¿Qué pasó aquí?» clásico a escala 0,4, con y sin
   red (iguales píxel a píxel), ya con #91: MAD de zona 3,1-5,2 tal cual y 1,5-3,2 con el texto alineado; queda un
   desfase vertical de medio px de video, igual en las 17 (sitio, no la fuente).
5. El mismo valor por omisión de la animación en los tres; los textos sin el límite del 50 % del ancho; su tamaño propio,
   no el de los subtítulos (T8). **Hecho (#210):** la animación de un texto que no dice la suya es `MEDIDAS_SUB.animacion`
   (`pop`): la previa la pone al normalizar y `unir.py` se la pasa a Remotion (`props_overlays`; antes no animaba nada)
   y al ASS. Un texto nuevo lleva su `tamano` en px de video (`tamanoTextoNuevo`, 72,5 en vertical: el de antes con la
   letra de omisión), que no cambia con el de los subtítulos, y llega al 86 % del ancho (`textosAncho`; antes, el 50 %
   que dejaba `left: 50%`). Los textos sin `tamano` (los de antes) siguen con el 90 % de la letra de los subtítulos y
   su ancho de siempre.
6. Máximo de renglones y aviso de la franja de botones (T7); el control de tamaño con el valor real. **Hecho (#210):**
   `subEstilo.renglones` (1-3; los primeros subtítulos de un proyecto nacen con 2, y un proyecto que ya los tenía sin
   él sigue sin límite). Un subtítulo más largo se parte en páginas que se suceden en el tiempo, cada una con sus
   renglones parejos. Páginas y renglones se miden con los avances reales de cada fuente, leídos de sus TTF
   (`video-base/assets/fonts/anchos.json`, que hace `scripts/anchos_fuentes.py`; Inter por el peso de cada plantilla),
   menos el relleno de la caja o de la palabra activa (`reservaRenglon`), no con la fuente cargada: la previa
   (`paginarSubtitulos`), Remotion y el ASS (`paginar_subtitulos` de `unir.py`) dibujan los mismos, con un salto
   explícito por renglón. Ningún renglón pasa del ancho de la caja: una palabra más ancha se parte en trozos pegados
   (`fichas`). Si cambias una fuente, corre el script: un test compara la tabla con los TTF. El Editor avisa en
   vertical si el borde de abajo de la caja pasa del 84 % del alto (`franjaBotones`). El control de tamaño muestra la
   letra que sale en el MP4 (80 en vertical a 1080, el 7,5 % del ancho a pasos de 2,5), en pasos de 2,5.
   `server/subtitulos.test.ts` lo compara con `unir.py`, y comprueba que un proyecto de antes se guarda igual byte a
   byte y da el mismo ASS.
7. Una prueba por estilo y por animación que compare los tres renderers con una tolerancia escrita (la de esta auditoría:
   MAD de zona ≤ 5 contra el cuadro suelto de Remotion). **Hecho para los estilos (#209):**
   `server/subtitulos-renderers.test.ts` exige la previa ≤ 5 (0,01-0,33) y el ancho del relleno del ASS a ±2 %; la
   MAD del ASS se mide y queda pendiente, con su motivo, hasta 22.B2. Sin las dependencias de Remotion o sin Chromium
   se salta y lo dice; no instala nada. Las animaciones, con las suyas (22.C).

## 22.C1: los 8 estilos, hechos (#213)

Los 8 estilos de la propuesta reemplazan a las plantillas. Cada uno es una fila de `MEDIDAS_SUB.estilos`
(`shared/subtitulos.ts`, con su copia en `estado.mjs` y en `unir.py`), en `em` de la letra y con los colores de
`tokens.css`:

| Id          | Nombre    | Fuente y letras             | Trazo · sombra (em) | Fondo                          | Palabra que suena     |
| ----------- | --------- | --------------------------- | ------------------- | ------------------------------ | --------------------- |
| `nitido`    | Nítido    | Inter 800, MAYÚSCULAS       | 0,08 · 0,6 a 0,04   | —                              | color `--warn`        |
| `placa`     | Placa     | Inter 800, MAYÚSCULAS       | — · —               | placa por renglón, `--bg` 92 % | color `--warn`        |
| `susurro`   | Susurro   | Inter 700, como se escribió | — · 0,6 a 0,03      | banda difusa, `--bg` 35 %      | color `--warn`        |
| `marcador`  | Marcador  | Inter 900, MAYÚSCULAS       | 0,08 · 0,6 a 0,04   | —                              | píldora `--warn`      |
| `halo`      | Halo      | Inter 800, MAYÚSCULAS       | 0,04 · 0,6 a 0,04   | —                              | `--accent` con halo   |
| `relieve`   | Relieve   | Lilita One, MAYÚSCULAS      | 0,10 · 1 a 0,06     | —                              | color `--warn`        |
| `bloque`    | Bloque    | Figtree, como se escribió   | — · —               | tarjeta, `--panel` 90 %        | color `--accent`      |
| `una-a-una` | Una a una | Anton, MAYÚSCULAS, 1,6×     | 0,06 · 0,6 a 0,04   | —                              | sola, la última dicha |

- **Se edita:** color, color de la palabra, trazo y su color, sombra y su distancia, fondo y su color, esquinas,
  espaciado y mayúsculas. Cada medida tiene su rango en `MEDIDAS_SUB.rangos` y `normalizarEstiloSubtitulo` la deja
  dentro. Sin esos campos, el proyecto dibuja su estilo tal cual. Al cambiar de estilo, el Editor quita lo que se
  cambió del anterior.
- **Los ids de antes** (`IDS_VIEJOS`) se guardan tal cual y abren con su estilo: `clasico` e `impacto` → Nítido,
  `caja` → Placa, `minimal` → Susurro, `karaoke` → Marcador, `neon` → Halo, la 7.ª → Bloque, `contorno` → Relieve. Un
  id que no se conoce abre con Nítido.
- **Un solo estilo resuelto:** `estiloSub` en TS y `estilo_sub` en Python, comparados en `server/subtitulos.test.ts`.
  `unir.py` se lo pasa a Remotion (`props.estilo`), y la previa y Remotion lo dibujan con el mismo `cssSub`
  (`estado.mjs`).

### Cómo dibuja cada sitio lo mismo

- **Capas:** el CSS pone el fondo y el texto en dos capas, en la misma celda de la rejilla, y el ASS en las capas 0 y 1.
  El fondo se dibuja con la letra transparente, para que las dos capas partan igual.
- **El trazo** es un anillo de `text-shadow` (16 copias al radio y 8 a la mitad): es redondo, como el `\bord` de
  libass. `-webkit-text-stroke` se come media letra y deja picos.
- **La sombra** es un `drop-shadow` por capa, el `\shad` de libass. Sobre un fondo traslúcido lleva su opacidad, porque
  el `\4a` de libass no la lleva.
- **Inter** se dibuja con sus caras estáticas (`Inter Sub`: Bold, ExtraBold y Black), los mismos archivos que quema el
  ASS. Va con `font-synthesis: none`, y el ASS no engorda las letras salvo en Inter.
- **El ASS pide cada fuente por su nombre completo** (`nombre_ass`). Por familia, libass pide peso 400. Figtree-Bold
  se llama «Figtree Light», y libass tomaba otra fuente.
- **Placa y banda:** su margen lateral no va de `padding` en el renglón, porque el navegador corría de lado los renglones
  partidos con él. Lo reserva la caja, y lo pintan dos sombras del fondo. En el ASS, la placa, la banda, la tarjeta y la
  píldora son dibujos (`\p1`) del ancho medido y del alto del fondo de un `span`.
- **El ajuste entre letras:** `unir.py` quema con el filtro `ass`, con el maquetado completo y `Kerning: yes`. El
  filtro `subtitles` maquetaba sin kerning, y «PASÓ» salía 8 px más ancho. Un cambio de color corta el ajuste en libass y
  en el navegador no: la etiqueta que cierra la palabra marcada va tras el espacio que la sigue, porque «, » se ajusta en
  Inter. Con espaciado, ninguno de los dos ajusta (`font-kerning: none`).
- **Sin Pillow** (no está en el CI, y la app instalada lo pide solo para las skills que lo usan), el ASS mide con la
  tabla de anchos de las páginas (`ancho_em`), no con el TTF cargado: dibuja los mismos renglones, la placa, la banda,
  la tarjeta y la píldora en su sitio. La tabla no lleva el ajuste entre pares de letras, así que cada fondo sale un
  poco más ancho que su texto (hasta un 2 % en las mayúsculas de Inter, y la píldora de una palabra hasta un 4 %); la
  MAD de zona contra el ASS con Pillow no pasa de 2,04 (Placa a 1,20 s). Sin máximo de renglones, donde el ASS parte
  como el navegador, una línea justa puede bajar su última palabra al renglón siguiente («un proyecto de antes…» fija
  los dos casos). Los tests que comparan el ASS con las páginas corren con Pillow y con un `PIL` que no se deja
  importar.
- **La altura:** libass centra el alto de `usWinAscent + usWinDescent`, y el navegador el de la fuente
  (`metricas_ass`). En Anton, la letra del ASS caía 0,11 em más abajo.
- **El difuminado:** `\blur b` de libass es una gaussiana de desviación 0,84·b (`BLUR_LIBASS`).

### Las medidas (vertical 1080×1920, Chromium 1243, FFmpeg 6.1 con libass 0.17)

MAD de zona contra el cuadro suelto de Remotion en los cuadros de la auditoría, con el ASS de antes (la plantilla vieja
de cada estilo) y el de ahora:

| Estilo    | Previa (máx.) | ASS antes (media) | ASS ahora: 1,20 · 3,20 · 6,00 · 8,50 s | Relleno a 1,20 s (ASS / Remotion) |
| --------- | ------------- | ----------------- | -------------------------------------- | --------------------------------- |
| Nítido    | 0,02          | 54,1              | 2,94 · 2,36 · 3,60 · 3,31              | 710 / 710                         |
| Placa     | 0,27          | 65,6              | 1,87 · 1,57 · 1,76 · 1,69              | 710 / 710                         |
| Susurro   | 0,27          | 17,9              | 2,70 · 2,63 · 2,58 · 2,53              | 638 / 638                         |
| Marcador  | 0,02          | 51,2              | 3,83 · 2,47 · 2,51 · 4,02              | 764 / 762                         |
| Halo      | 0,16          | 32,9              | 2,87 · 2,40 · 3,72 · 3,84              | 710 / 710                         |
| Relieve   | 0,01          | 37,5              | 3,76 · 3,81 · 3,25 · 3,92              | 643 / 643                         |
| Bloque    | 0,29          | 101,3             | 2,43 · 2,53 · 2,11 · 1,88              | 596 / 597                         |
| Una a una | 0,03          | —                 | 2,17 · 2,66 · **5,19** · 2,62          | 236 / 236                         |

`server/subtitulos-renderers.test.ts` lo mide en cada corrida. Lo único que pasa de 5 es Una a una a 6,00 s: es
«CAMPAÑA» a 1,6 veces la letra, y cada letra cae hasta medio px corrida entre libass (que la pone a 1/8 de px) y Chrome.
Queda medido y dicho (`ASS_PENDIENTE`), sin exigirse.

### Lo que cambia al exportar un proyecto de antes

Abre con su estilo y el archivo no cambia. Al exportar:

- el trazo y la sombra van en `em` de la letra, redondos y del mismo grueso en los tres sitios;
- Inter sale en su cara estática (800, 700 o 900), no en la variable a 850;
- el acento por omisión es el del estilo (`--warn` o `--accent`), no #ffe600;
- Relieve sale en Lilita One, Bloque en Figtree y Una a una en Anton;
- Susurro lleva su banda;
- la palabra de Marcador va en una píldora, sin escalar la línea al 104 %;
- el halo cae solo en la palabra que suena;
- la placa de Placa es un dibujo redondeado del color de la paleta, sin la caja cuadrada de 11 px;
- ninguna fuente sale engordada;
- la 7.ª plantilla de antes es la tarjeta de Bloque.

`server/subtitulos.test.ts` («un proyecto de antes…») fija ese ASS.

## 22.C2: las 6 animaciones, hechas (#216)

Fundido (`fade`), Pop (`pop`), Subir (`slide`), Zoom suave (`zoom`), Palabra a palabra (`palabras`) y Máquina de
escribir (`maquina`), más Ninguna, para los subtítulos y los textos. Cada una entra y sale; su duración (0,1–0,6 s), su
curva (suave, lineal o pausada) y lo suyo se editan en el Inspector (`ControlesAnimacion` de `Editor.tsx`): el rebote de
Pop (0–0,15), la dirección y el recorrido de Subir (en `em`), la escala de partida de Zoom suave (1,05–1,30), el tiempo
entre palabras y el recorrido de Palabra a palabra, y las letras por segundo (15–40) y el cursor de Máquina de escribir.

- **Una tabla:** lo que vale cada una por omisión y sus rangos están en `MEDIDAS_SUB.animaciones` y `rangosAnim`, con su
  copia en `estado.mjs` y en `unir.py`; `server/subtitulos-renderers.test.ts` las compara.
- **Una cuenta:** `estadoAnim` (`estado.mjs`) da la pose de cada momento a la previa y a Remotion; `estado_anim` de
  `unir.py` es la misma, y `server/subtitulos.test.ts` las compara a cada centésima. La curva se parte en 6 tramos rectos
  a centésimas de segundo (y el pico de Pop): el CSS interpola entre ellos y el ASS pone un evento por tramo con `\t`
  lineal, `\move` y el alfa de cada color.
- **En el CSS**, con animación, cada capa de un subtítulo se funde por su cuenta y la sombra va en su propia capa
  (`capaAnimada`): libass funde letra, trazo y sombra por separado, y la sombra se ve a través de la letra que se funde.
- **En el ASS**, `\pos` y `\move` van en píxeles enteros, como los subtítulos quietos.
- **Máquina de escribir** recorre la frase en los textos y la palabra en los subtítulos; lo que aún no se escribió ocupa
  su sitio, oculto, y el cursor no ocupa nada.
- **Lo de antes:** un texto con `fade`, `pop` o `slide` y sin `anim` es uno de antes y sigue con sus números. Los
  subtítulos animan si el proyecto lo pide; si no, toman la de su estilo: Ninguna en todos salvo Una a una, que lleva
  Fundido en cada palabra. Un proyecto de antes se guarda igual byte a byte y su ASS no cambia (`server/subtitulos.test.ts`).

Medido en Nítido («¿Qué pasó aquí?», de 0,5 a 2,5 s), MAD de zona contra el cuadro suelto de Remotion, en un cuadro de la
entrada, uno del medio y uno de la salida:

| Animación           | Previa             | ASS                |
| ------------------- | ------------------ | ------------------ |
| Fundido             | 0,05 · 0,02 · 0,06 | 2,20 · 2,75 · 2,47 |
| Pop                 | 0,02 · 0,02 · 0,02 | 4,27 · 2,75 · 4,30 |
| Subir               | 0,13 · 0,02 · 0,13 | 3,95 · 2,75 · 2,56 |
| Zoom suave          | 0,12 · 0,02 · 0,12 | 2,69 · 2,75 · 2,77 |
| Palabra a palabra   | 0,13 · 0,02 · 0,06 | 4,27 · 2,65 · 2,47 |
| Máquina de escribir | 0,03 · 0,02 · 0,17 | 2,17 · 2,65 · 1,64 |
| Una a una (Fundido) | 0,01 · 0,02 · 0,02 | 1,40 · 2,18 · 3,27 |

Una a una se mide con su animación por omisión, Fundido en cada palabra («PASÓ» entra a 1,115 s y «AQUÍ?» sale a 2,50
s: cuadros 35, 45 y 73).

**Diferencia conocida del ASS:** Una a una con Pop elegido a mano sale en el ASS algo distinta de Remotion: 5,14 al
entrar «PASÓ» y 7,68 al salir «AQUÍ?» (2,18 quieta). La pose es la misma en los dos (escala 1,042 en el cuadro 73, la
caja de la letra a menos de 1 px), pero libass y Chrome dibujan distinto una letra tan grande (Anton a 1,6×) con su trazo
mientras se escala; ni corriendo el sitio, el trazo, la sombra o la escala (con `\fs` en vez de `\fscx`) baja de 5,39.
No entra en el barrido.

Los textos se miden contra Remotion directo, en la entrada, el medio y la salida de cada animación: ver #219, abajo.

## #219: los textos encima del video, iguales en el ASS

Las 4 plantillas de texto (Título, Etiqueta, Pill y Minimal) salen de una tabla, `MEDIDAS_SUB.plantillasTexto`
(`shared/subtitulos.ts`, con su copia en `estado.mjs` y en `unir.py`): el peso, el espaciado, la sombra, el relleno, el
radio, el fondo y el borde, en px de video y con los colores de la paleta (`--scrim`, `--shadow`, `--shadow-fuerte` y
`--line-fuerte`). `cssTexto` (`estado.mjs`) da el CSS a Remotion y a la previa (`cssTextoPrevia`), y `unir.py` dibuja lo
mismo con libass.

- **La letra:** Inter va en su cara estática (Minimal a 700, las demás a 800), sin engordar ninguna fuente
  (`font-synthesis: none`). Con espaciado (Título, −0,01 em), sin ajuste entre pares de letras, como libass con `\fsp`;
  sin él, libass lo ajusta, como el navegador.
- **La caja:** el relleno y el borde van dentro de su ancho (`border-box`); en el ASS, un dibujo redondeado con el borde
  por fuera del relleno. El texto parte sus renglones como el navegador (`caja_texto`), al 86 % del cuadro o, en un texto
  de antes, hasta el borde derecho.
- **La sombra difusa** es un evento aparte bajo la letra, con `\blur` (la desviación del CSS entre `BLUR_LIBASS`).
- **La línea de base:** Chrome redondea el ascendente y el descendente a px enteros (y sube el descendente si el redondeo
  lo recortaba) y asienta la letra en un px entero; un relleno con fracción de px la baja esa fracción. `bases_texto` lo
  cuenta, y el ASS pone su renglón ahí, con sus centésimas.
- **Al fundirse,** la opacidad va en cada color (`tintaTexto`), no en el grupo: libass funde cada capa por su cuenta y la
  sombra se ve a través de la letra, y así la previa y Remotion también.
- **Sin Pillow,** el ASS mide con la tabla de anchos y el ajuste entre pares de cada fuente (`ajustes.json`, que
  escribe `anchos_fuentes.py` del GPOS o de la tabla `kern` del mismo TTF), como Pillow. Las páginas de los subtítulos
  siguen midiendo solo con los avances: en la previa no cambia ninguna página ni ningún renglón. Marcador sin Pillow
  pasa de 5,12 a 3,83 a 1,20 s (de 2,51 a 2,47 a 3,20 s, de 2,77 a 2,51 a 6,00 s y 4,02 a 8,50 s): lo mismo que con
  Pillow.

Medido con «¡Nuevo capítulo!» (tamaño 72,5, de 1 a 3 s), MAD de zona contra el cuadro suelto de Remotion en los cuadros
32, 60 y 88 (entrada, medio y salida). El ASS sale igual con Pillow y sin él (a 0,02):

| Texto                    | Previa             | ASS antes              | ASS ahora          |
| ------------------------ | ------------------ | ---------------------- | ------------------ |
| Título                   | 0,27 · 0,27 · 0,27 | 63,43 · 63,43 · 63,43  | 1,54 · 1,54 · 1,54 |
| Título, Fundido          | 0,30 · 0,27 · 0,30 | 44,61 · 63,43 · 45,20  | 1,18 · 1,54 · 1,27 |
| Título, Pop              | 0,27 · 0,27 · 0,27 | 63,58 · 63,43 · 64,02  | 1,97 · 1,54 · 1,75 |
| Título, Subir            | 0,33 · 0,27 · 0,32 | 41,83 · 63,43 · 42,84  | 2,23 · 1,54 · 2,80 |
| Título, Zoom suave       | 0,35 · 0,27 · 0,35 | 38,02 · 63,43 · 38,31  | 1,59 · 1,54 · 2,06 |
| Título, Palabra a pal.   | 0,39 · 0,27 · 0,30 | 65,16 · 63,23 · 45,06  | 1,71 · 1,51 · 1,27 |
| Título, Máquina          | 0,24 · 0,27 · 0,32 | 80,98 · 63,23 · 21,97  | 1,37 · 1,54 · 0,86 |
| Etiqueta                 | 0,13 · 0,13 · 0,13 | 66,78 · 66,78 · 66,78  | 2,13 · 2,13 · 2,13 |
| Etiqueta, Fundido        | 0,22 · 0,13 · 0,22 | 46,90 · 66,78 · 47,34  | 1,25 · 2,13 · 1,58 |
| Etiqueta, Pop            | 0,14 · 0,13 · 0,14 | 65,84 · 66,78 · 65,35  | 3,50 · 2,13 · 3,03 |
| Etiqueta, Subir          | 0,15 · 0,13 · 0,15 | 43,73 · 66,78 · 44,68  | 2,30 · 2,13 · 2,17 |
| Etiqueta, Zoom suave     | 0,16 · 0,13 · 0,16 | 38,06 · 66,78 · 39,13  | 3,15 · 2,13 · 2,83 |
| Etiqueta, Palabra a pal. | 0,06 · 0,13 · 0,21 | 92,71 · 66,78 · 47,34  | 1,86 · 2,42 · 1,58 |
| Etiqueta, Máquina        | 0,04 · 0,13 · 0,30 | 100,12 · 66,78 · 22,65 | 1,70 · 2,13 · 0,71 |
| Pill                     | 0,22 · 0,22 · 0,22 | 70,48 · 70,48 · 70,48  | 2,53 · 2,53 · 2,53 |
| Pill, Fundido            | 0,25 · 0,22 · 0,25 | 49,72 · 70,48 · 50,29  | 1,78 · 2,53 · 1,85 |
| Pill, Pop                | 0,22 · 0,22 · 0,22 | 70,25 · 70,48 · 70,24  | 3,36 · 2,53 · 3,19 |
| Pill, Subir              | 0,25 · 0,22 · 0,25 | 46,40 · 70,48 · 47,53  | 2,19 · 2,53 · 1,86 |
| Pill, Zoom suave         | 0,25 · 0,22 · 0,25 | 41,90 · 70,48 · 42,11  | 2,52 · 2,53 · 2,48 |
| Pill, Palabra a pal.     | 0,13 · 0,22 · 0,25 | 30,88 · 70,51 · 50,29  | 2,05 · 2,68 · 1,85 |
| Pill, Máquina            | 0,06 · 0,22 · 0,25 | 20,19 · 70,48 · 24,06  | 1,85 · 2,53 · 1,03 |
| Minimal                  | 0,21 · 0,21 · 0,21 | 22,75 · 22,75 · 22,75  | 2,04 · 2,04 · 2,04 |
| Minimal, Fundido         | 0,25 · 0,21 · 0,25 | 16,15 · 22,75 · 16,33  | 1,57 · 2,04 · 1,76 |
| Minimal, Pop             | 0,22 · 0,21 · 0,22 | 23,50 · 22,75 · 23,90  | 1,36 · 2,04 · 1,43 |
| Minimal, Subir           | 0,27 · 0,21 · 0,27 | 15,53 · 22,75 · 15,52  | 2,00 · 2,04 · 2,77 |
| Minimal, Zoom suave      | 0,31 · 0,21 · 0,31 | 14,52 · 22,75 · 14,36  | 1,85 · 2,04 · 1,66 |
| Minimal, Palabra a pal.  | 0,36 · 0,21 · 0,25 | 24,69 · 22,75 · 16,33  | 2,52 · 1,98 · 1,76 |
| Minimal, Máquina         | 0,20 · 0,21 · 0,26 | 33,76 · 22,75 · 8,05   | 3,02 · 2,04 · 1,00 |
| Pill de dos renglones    | 0,23 (cuadro 60)   | 76,56                  | 3,45               |
| De antes: Título, fade   | 0,35 · 0,25 · 0,35 | 21,19 · 67,63 · 21,47  | 0,87 · 1,85 · 0,89 |
| De antes: Etiqueta, pop  | 0,19 · 0,13 · 0,19 | 53,30 · 69,60 · 39,56  | 1,22 · 1,96 · 1,60 |
| De antes: Pill, slide    | 0,25 · 0,22 · 0,25 | 46,79 · 73,79 · 42,08  | 2,04 · 2,72 · 1,67 |
| Etiqueta en Anton, 1,2×  | 0,00 · 0,00 · 0,00 | 47,86 · 47,86 · 47,86  | 4,58 · 4,58 · 4,58 |

**El ancho de cada letra en libass:** libass toma el avance de cada letra de FreeType con la fuente a 256 px de alto
(`usWinAscent + usWinDescent`), en px enteros, y lo escala; el navegador usa el avance exacto. En Inter casi no se nota,
pero en Anton el renglón del ASS salía ~0,5 % más ancho (la etiqueta en Anton quedaba en 5,30). `ancho_libass_em` cuenta
ese redondeo y el ASS estrecha o ensancha cada renglón con `\fscx` lo que difiere del navegador: con «N N» a 300 px
el redondeo da lo que mide libass a 0,05 px en Anton, Lilita One, Bebas Neue, Archivo Black e Inter. Una letra con
hinting propio puede quedar a una unidad (en «capítulo», a 120 px, cuenta 0,7 px de los 1,7 que suma libass).

### Lo que cambia al exportar un texto de antes

El archivo no cambia (`server/subtitulos.test.ts`, «un proyecto de antes con textos de cada plantilla…»). Al exportar sin
Remotion, cada texto sale como ya se ve en la previa y en Remotion. Antes, libass le ponía a todos un contorno negro de 8
px (a Pill y a un texto con fondo, un contorno grueso de ese color; a Minimal, nada) y partía los renglones a su manera.
Ahora:

- su plantilla: la caja oscura y redondeada de Etiqueta, el borde de Pill, la sombra difusa de cada una, sin contorno;
- Inter en su cara estática (800, o 700 en Minimal);
- sus renglones, partidos como en la previa (en un texto de antes, hasta el borde derecho del cuadro);
- su fondo propio, si lo tiene, en la caja;
- `fade`, `pop` y `slide` con los números de la previa: Pop crece desde 0,75 (antes, desde 0,7);
- sin Pillow, los subtítulos parten sus renglones con el ajuste entre pares de letras, como con Pillow (antes, «ESTA»
  bajaba de renglón en el ejemplo de la auditoría).

## Lo que no se pudo comprobar

- **Windows y Mac:** todo se midió en Linux (Chromium 1243 de Playwright, libass de FFmpeg 6.1). El ancho de las letras en
  el navegador (T5) puede cambiar con el sistema.
- **La causa exacta de T5:** se midió la diferencia, pero no se aisló entre el redondeo del avance a 32 px de CSS y la Inter
  del servicio de fuentes en línea que carga la app.
- **Sin internet:** probado después de #103, con el servicio de fuentes bloqueado: la previa sale igual píxel a píxel.
- **Los tiempos de palabra reales:** sin Whisper, las palabras llevan tiempos proporcionales a sus letras; el resaltado se
  revisó contra esos tiempos, no contra la voz.
- **Las flechas del Editor** avanzan solo un cuadro desde donde estaba el reloj, aunque se pulsen varias veces seguidas;
  no se investigó (no es de esta auditoría).
- **Los controles `cajaColor` y `colores`:** solo los usan los estilos que declara una skill (subtítulos propios), no las 8
  plantillas; no se probaron.
- **El horizontal y el cuadrado:** solo se probó 1080×1920.

Las imágenes lado a lado (previa, Remotion y ASS por plantilla, por animación y de fuentes) quedaron fuera del repo, con el
agente principal.
