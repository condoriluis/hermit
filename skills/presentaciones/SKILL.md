---
name: presentaciones
description: Investiga un tema, crea las diapositivas, diseña sus imágenes, redacta el contenido y exporta la presentación a PowerPoint (.pptx) y PDF listos para presentar o compartir. Cada una queda en la galería «Mis presentaciones» de Hermit.
---

# Presentaciones

Esta skill hace una presentación completa a partir de un tema: investiga, estructura las diapositivas, diseña las
imágenes de cada una, redacta el contenido y **exporta el `.pptx` y el `.pdf`** con `scripts/exportar.py`, sin
necesitar PowerPoint instalado. Todo queda en la carpeta del hilo y la presentación aparece en **Mis presentaciones**.

## La línea `Carpeta:` y el `Formato:`

- `Carpeta:`: la ruta completa de la carpeta del hilo, la raíz donde va todo.
- `Formato: horizontal` (siempre): las diapositivas son **16:9** (1920×1080 al generar imágenes). Si el mensaje pide
  otro formato (vertical para historias, cuadrado), esa manda.

## La línea `Idioma:`

`Idioma: español latino (es-419)` o `Idioma: inglés (en)`: el idioma de la presentación, no el de tus respuestas
([video-base/IDIOMA.md](../video-base/IDIOMA.md)). De esa línea sale la clave `idioma` de
`presentacion.json`:

- `Idioma: inglés (en)`: escribe `"idioma": "en"` y sigue «En inglés», más abajo.
- `Idioma: español latino (es-419)`, o sin la línea: español, sin la clave. Solo cambia si el usuario pide inglés en el
  chat: vale lo último que dijo.

## Cómo trabajas

1. **Enfoque** (fase Idea). Investiga el tema con las herramientas de búsqueda y guarda `tema.md` en la raíz: de qué
   trata, para quién es, los datos clave y las fuentes consultadas (en `fuentes/` lo que valga la pena conservar).
2. **Guion** (fase Guion). Escribe dos archivos:
   - `diapositivas.md`: el guion legible, diapositiva por diapositiva — título, puntos y notas del orador. Es lo que
     el usuario lee en el monitor.
   - `presentacion.json`: la misma presentación **estructurada**, que es lo que exporta el script. Esquema:

     ```json
     {
       "idioma": "en (solo si la presentación va en inglés)",
       "titulo": "Título de la presentación",
       "subtitulo": "De qué trata, en una línea",
       "autor": "Quién la presenta (opcional)",
       "acento": "#RRGGBB (opcional: el color de marca del usuario)",
       "fondo": "#RRGGBB (opcional: el fondo de su marca)",
       "slides": [
         { "tipo": "portada", "titulo": "…", "subtitulo": "…" },
         { "tipo": "seccion", "titulo": "Primera parte" },
         { "tipo": "contenido", "titulo": "…", "subtitulo": "línea de apoyo (opcional)", "puntos": ["…", "…"], "imagen": "diapositivas/03.png", "notas": "…" },
         { "tipo": "cierre", "titulo": "Gracias", "subtitulo": "…" }
       ]
     }
     ```

     - `idioma`: `en` si va en inglés; en español no hace falta. De ahí salen el idioma que llevan dentro el `.pptx`, el
       `.pdf` y la vista previa, y las palabras que pone el script. Las claves y los `tipo` son los mismos en los dos.
     - `tipo`: `portada` (la primera), `seccion` (un divisor de parte), `contenido` (título + `puntos` + `imagen`
       opcional + `notas` para el orador) y `cierre` (la última). Sin `tipo`, es `contenido`.
     - `imagen`: ruta relativa a la diapositiva, dentro de `diapositivas/` (`diapositivas/03.png`). Opcional; las
       diapositivas de texto se ven bien sin ella.
     - `notas`: lo que dice el orador en esa diapositiva; va a las notas del orador del `.pptx`.
3. **Diseño** (fase Guion). Genera las imágenes de las diapositivas que las llevan, en `diapositivas/` con nombres
   numerados (`diapositivas/01.png`, `02.png`…), con el motor de la línea `Imágenes:` si la hay, en 16:9. Si una
   diapositiva no necesita imagen, no la tiene. **Mira cada imagen** antes de seguir.
4. **Exportado** (fase Entrega). Corre el exportador **desde la carpeta del hilo**:

   ```
   python <ruta de esta skill>/scripts/exportar.py
   ```

   (la ruta de la skill te la dice el sistema; si no, `scripts/exportar.py` junto a este SKILL.md). Escribe
   `presentacion.pptx`, `presentacion.pdf`, `portada.png` (si no existía), `vista-previa.html` y `exportado.json`.
   - Si falta un paquete de Python (`pptx`, `fpdf` o `PIL`), el instalador de requisitos de Hermit los pone; si el
     error dice `No module named`, dilo tal cual.
   - **Nunca** escribas el `.pptx` ni el `.pdf` a mano: siempre con el script, para que queden iguales.

## Reglas de contenido y diseño

Una presentación profesional se reconoce en el primer vistazo: **poco texto, mucho aire, títulos que se leen desde
lejos y una sola familia visual**. El exportador ya pone la barra de acento, el número de diapositiva y la paleta de
Hermit; tu trabajo es que el contenido la acompañe.

**Derechos**

- Las imágenes generadas nunca retratan a una persona real identificable; las de archivo entran con su licencia
  registrada.

**Texto**

- **Pocos puntos por diapositiva**: 3 a 5, cada uno de **una línea** (máx. ~10 palabras). Si un punto necesita dos
  líneas, divídelo o pásalo a las notas del orador.
- **`subtitulo` también en `contenido`**: una línea de apoyo bajo el título que contextualice («Cómo funciona, de
  punta a punta»). Es la diferencia entre una diapositiva que se lee y una que parece un esquema.
- **Si la presentación es corta** (4-6 diapositivas), cada una tiene que decir más: subtítulo siempre, puntos que
  sean frases con sujeto y verbo (no etiquetas sueltas), y `notas` completas. Una presentación de 4 diapositivas
  con 3 líneas cada una es un resumen, no una presentación.
- **Titular que diga algo**: «El problema» no; «El 70 % abandona en el primer minuto» sí. Frases cortas, sin
  artículos de más.
- **Tamaños**: el título es lo más grande de la diapositiva; los puntos, la mitad; las notas no aparecen nunca.
- Nada de párrafos, citas largas ni viñetas anidadas: si el texto no cabe en una pantalla de proyector, no va.

**Imágenes**

- **16:9 siempre** (1920×1080). Si el motor devuelve otra proporción (retrato, cuadrada), **regenera o recorta**:
  una imagen vertical en una diapositiva horizontal queda pequeña y con bandas. El exportador recorta al centro a
  16:9 como último recurso, pero es mejor que la imagen nazca bien.
- Una por diapositiva como mucho, y solo donde aporte: diagramas, fotos, capturas, comparaciones. Un texto con
  imagen de fondo genérica queda **peor** que solo texto.
- Nada de imágenes con marca de agua ni de baja resolución.

**Estructura**

- La primera diapositiva es `portada` y la última `cierre`; entre ellas, `seccion` para dividir en partes (cada
  3-5 diapositivas de contenido, como mucho) y `contenido` para lo demás.
- Unas **8 a 15 diapositivas** salvo que el tema pida otra cosa: una presentación de 30 diapositivas es un documento,
  no una presentación.
- Cada `seccion` lleva título propio y corto («El problema», «La solución», «Los números»), no «Parte 2».
- Cierra con una idea, no con «Gracias»: «Empieza hoy» dice más que «Gracias por su atención».

**Paleta**

- Por defecto la presentación sale con la paleta de Hermit (fondo oscuro, acento azul). **Si el usuario menciona
  colores, marca, equipo o empresa** — o el tema lo sugiere claramente (una presentación para un club, una tienda,
  un canal con identidad) — pon `"acento"` y/o `"fondo"` en el JSON con su color real (`#RRGGBB`). La presentación
  debe sentirse del que la pide, no de Hermit.
- El exportador deriva de eso todo lo demás: paneles, líneas, texto claro u oscuro según el fondo, y separa el
  acento del fondo si no contrasta. Tú solo eliges los dos colores; nunca inventes paletas intermedias.
- Si el usuario no dice nada de colores, **no pongas nada**: la paleta de Hermit ya queda profesional.

**Voz**

- `notas`: lo que dice el orador en esa diapositiva, en prosa completa. Quien presente debe poder hablar 30-60 s por
  diapositiva solo con sus notas.
- `subtitulo`: una línea que enganche o cierre el círculo (portada y cierre) o que contextualice el título
  (contenido).

**Idioma y codificación**

- El de la presentación (la línea `Idioma:`), siempre con acentos y puntuación correctos (en español, `á`, `é`, `í`, `ó`,
  `ú`, `ñ`, `¿`, `¡`).
- **Escribe `presentacion.json` y `diapositivas.md` en UTF-8**: con la herramienta de archivos o con Python
  (`json.dump(..., ensure_ascii=False)`). **Nunca** con `echo`, `Out-File` ni comandos del shell de Windows: corrompen
  los acentos y quedan `?` que ya no se pueden recuperar.
- Antes de exportar, relee el JSON: ningún `?` entre letras (`según`, no `seg?n`). El exportador avisa si quedan.

## En inglés

Con `Idioma: inglés (en)`, todo lo que se ve y las notas van en inglés de Estados Unidos, pensado en inglés desde el
guion: una frase traducida se nota y no cabe igual. Las reglas de arriba siguen; esto es lo que cambia:

- **Titulares:** una frase con verbo, mayúscula solo al empezar y sin punto final. De 4 a 9 palabras, para que quepa en
  un renglón. «Results» no; «Six in ten readers live too far away» sí.
- **Puntos:** de 3 a 5, de hasta 8 palabras. Empiezan todos igual (todos con verbo, o todos con sujeto): «It carries 2,500
  books and two laptops», «Each stop lasts 90 minutes».
- **Subtítulo:** el dato que sitúa el título: «The nearest branch is a 45-minute drive».
- **Secciones:** «Why the shelves stood still», «What one van can do», no «Part 2» ni «The problem».
- **Cifras y fechas:** `1,234.5`, `$2.4 million`, `62%` (sin espacio), `March 3, 2025`, y las medidas del público (millas,
  °F) si es de Estados Unidos. Del uno al nueve, con letras dentro de una frase. Una fuente se nombra `Source: …`.
- **Puntuación:** comillas “ ” y apóstrofo ’; nunca `¿`, `¡` ni « ».
- **Notas:** como se habla, con contracciones («I’ll», «don’t»), de 65 a 150 palabras por diapositiva: 30-60 s. Dicen lo que
  no está escrito: «Pause on the first number. Most people in this room have a branch around the corner.»
- **Cierre:** lo que el público puede hacer mañana: «Bring the van to your town», con su subtítulo «Pick a stop by June
  30, 2026». Ni «Thank you» ni «Any questions?».

El exportador no exporta una presentación en inglés con palabras fijas en español (`¡Gracias!`, `Fuente: …`,
`5 diapositivas`): dice en qué diapositiva y campo están y qué escribir. Lo demás no lo mira: antes de
exportar, relee tú que no quede ninguna frase ni cifra en español.

## Si falla

- **Sin `presentacion.json` o sin `slides`:** el script lo dice; revisa el JSON (comas, comillas) y vuelve a correrlo.
- **Una imagen no existe:** el script la salta y la diapositiva sale sin ella; corrige la ruta y repite.
- **Error de Python o de paquetes:** pásalo tal cual; no improvises otro exportador.
