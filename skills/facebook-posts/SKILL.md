---
name: facebook-posts
description: Convierte un tema en una publicación de Facebook —texto con imagen generada por IA, o texto con enlace— y la deja como borrador en la galería «Mis publicaciones» de Hermit, donde se programa eligiendo las páginas (cada una cae en el siguiente hueco de su ritmo de posts) y se ve su estado real (programada, publicada o fallida). Úsala cuando pidan un post de Facebook, una publicación para una página, o contenido para Facebook sin video.
---

# Publicaciones de Facebook

Esta skill convierte lo que se pide (un tema, una idea, una noticia, un producto) en una **publicación de Facebook sin
video**: texto con una imagen generada por IA, o texto con un enlace. Queda como **borrador en «Mis publicaciones»** —
igual que un video espera en «Mis videos»— hasta que alguien la programe ahí eligiendo las páginas: cada una la suelta
en el siguiente hueco libre de su ritmo de posts, y sale a su hora aunque Hermit esté apagado.

No es un video ni un artículo: es el post que se publica tal cual en el feed de la página. Tú escribes el borrador; la
programación la decide la persona en la galería, no el hilo.

## Lo que necesitas antes de empezar

Facebook tiene que estar conectado: **Opciones → Redes → Facebook**. Si no lo está, la publicación no puede salir —
avisa y explica cómo conectarla (entrar con Facebook en esa misma pantalla trae las páginas). Las páginas conectadas se
ven en `GET /api/redes` (la red `facebook`, sus `cuentas` son las páginas: `id` y `nombre`).

## La línea `Imágenes:` y el `Formato:`

El usuario elige en Hermit con qué se generan las imágenes (el menú «Imágenes» del compositor). Lo elegido llega en el
primer mensaje y manda sobre lo que diga esta skill:

- `Imágenes: genéralas en Google Flow con <modelo> …`: con el MCP `flow` y su `generar_imagen`. El cómo, en
  [video-base/FLOW.md](../video-base/FLOW.md).
- `Imágenes: con ChatGPT …`: con Codex y su `image_gen`, como en [video-base/PORTADA.md](../video-base/PORTADA.md).
- `Imágenes: genéralas con Gemini …`: con el MCP `flow` pasando `motor: "gemini"` en `generar_imagen`.
- Sin la línea: con lo que esté conectado (Google Flow si hay cuenta de Google; si no, ChatGPT).

Las imágenes no gastan créditos. No pidas permiso de gasto por ellas.

- `Carpeta:`: la ruta completa de la carpeta del hilo, la raíz donde van los archivos. Guárdalos ahí.
- `Formato:` elige la proporción de la imagen. `Formato: horizontal` es **16:9**; las demás son `1:1` (por defecto, la
  que mejor se ve en el feed), `4:3`, `3:4` y `9:16`. Si no viene, usa `1:1`. Nunca recortes una de otro formato.

## Cómo trabajas

1. **Encargo** (`encargo.md`, fase Idea). Deja en la raíz de la carpeta lo que pediste: el tema. La página y la hora
   no las eliges tú: quien la programe en «Mis publicaciones» decide a qué páginas va y cada una cae en el siguiente
   hueco libre de su ritmo de posts. Si el usuario nombró una página o una hora como contexto, anótalas en `encargo.md`,
   pero el borrador no las lleva.
2. **Publicación** (`publicacion.md` y `publicacion.json`, fase Guion). Antes de escribir, **investiga**: busca en la web
   (WebSearch/WebFetch o el navegador) qué se mueve ahora en el nicho de la página y sobre el tema — datos concretos,
   noticias recientes, preguntas que hace la gente— y escribe el post apoyándote en eso, nunca en generalidades ni
   cifras inventadas. Después escribe el post:
   - `publicacion.md`: el texto tal cual se publicará, limpio, con sus saltos de línea. Es lo que se lee en el monitor.
   - `publicacion.json`: los datos, en una línea de JSON válido:
     ```json
     { "titulo": "…", "texto": "…", "link": "https://…", "tipo": "foto" }
     ```
     - `tipo`: `"foto"` (con imagen), `"enlace"` (con `link`) o `"texto"` (solo texto).
     - `texto`: el mismo de `publicacion.md`, en una línea (sin saltos: usa `\n` si hacen falta).
     - `titulo`: corto, para la galería («Black Friday en tu tienda»).
   - **El texto del post** — DEBES SEGUIR ESTRICTAMENTE ESTAS REGLAS (un post = una idea; si el tema tiene varias,
     escribe sobre la más fuerte, no sobre todas):
     1. **Gancho en la PRIMERA línea sola** (~120 caracteres máximo): el feed de Facebook corta el post tras ~40
        palabras con «…Ver más», así que la primera línea debe frenar el scroll por sí misma — una pregunta que
        despierte curiosidad, un dato que sorprenda o una situación que cualquiera reconozca, siempre específica
        al tema investigado. Nunca genérico («5 tips que no sabías», «qué pasaría si…»).
        - ❌ PROHIBIDO: «¿Y si tu próximo video empezara con una instrucción…?» (genérico, no engancha)
        - ✅ OBLIGATORIO: «Casi nadie te dice esto, pero editar video con IA es 10x más rápido si usas el prompt correcto.»
     2. **Cuerpo escaneable en móvil, formato de líneas** (no párrafos): 2-3 líneas de contexto mínimo y luego
        3-4 viñetas con emoji (✅ 🚀 💡 ⚡ 📌), una idea distinta por viñeta, cada línea de máximo ~90 caracteres.
        Una sola idea por línea y UN solo salto de línea entre líneas (nunca líneas en blanco dobles). Cero relleno:
        si una frase no aporta, se elimina. Prioriza la historia o el dato concreto sobre la enumeración de
        herramientas.
        - ❌ PROHIBIDO: «Remotion arma escenas… Python organiza… Whisper transcribe…» (lista de herramientas)
        - ✅ OBLIGATORIO: «Ayer me pasé 2 horas editando un video que podría haber hecho en 15 minutos si hubiera sabido el prompt correcto.»
     3. **Cierre**: una pregunta abierta que pida comentario («¿Qué te pasa más con X?», «¿Tú editas a mano o ya
        le dictas a una IA?»). El engagement es lo que el algoritmo premia; la venta directa en el post la castiga
        Meta — si hay que llevar a algo, que sea suave («te lo explico en…», «guárdalo para cuando…»), nunca
        «compra aquí».
     4. **Hashtags**: 3–5 en la última línea, mezclando 1-2 populares y 2-3 específicos del tema — nada de marcas
        ni herramientas que no estén mencionadas en el texto.
     5. **Largo total: 400–700 caracteres.** Si te pasas, recorta el cuerpo antes que el gancho; si te falta, no
        inventes relleno.
     - **Tono humano**: frases de largo variable, sin muletillas de IA («en el dinámico mundo de», «no solo… sino
       también», «revolucionario», «en resumen», «eleva tu…»). Nada de métricas inventadas, promesas de ingresos
       ni clickbait («no vas a creer», «gana $1000 al día»). Escribe como le hablarías a un amigo.
     - **Para evitar restricciones de Meta**: el texto debe parecer escrito por una persona, no generado en masa.
       Evita estructuras idénticas en cada post (mismo gancho, mismas viñetas), hashtags genéricos sin relación
       con el contenido y enlaces a productos no mencionados.
     - **Cero cebo de engagement**: nada de «comparte», «etiqueta a», «dale like si…», «comenta +1» ni variantes —
       Meta lo clasifica como bait y baja el alcance o marca la página. Una pregunta abierta que invite a comentar
       por voluntad propia sí vale; ordenar que lo hagan, no.
3. **Imagen** (`portada.png`, fase Guion), solo si `tipo` es `"foto"`. Genérala con el motor de la línea `Imágenes:` y
   el `Formato:` que toque, y deja el `.png` en la raíz (si el motor da `.jpg`, pásalo a `.png` con
   `ffmpeg -nostdin -v error -y -i origen.jpg portada.png`). Un post de Facebook con imagen rinde más que solo texto:
   si el tema lo permite, prefiere `"foto"`.
   - **Texto en imagen:** máximo una frase corta y clara; nunca 3–4 frases juntas.
   - **Míralas siempre.** Si salió mal (letras rotas, encuadre cortado), pídela otra vez corrigiendo el prompt.
   - **Guarda el prompt** que usaste para generar la imagen en `imagen-prompt.md`: solo el prompt, una línea, sin explicaciones.
4. **Dejarla lista** (fase Entrega). Corre:

   ```text
   node <skill>/scripts/lista.mjs --en <carpeta>
   ```

   Sube la imagen si la hay y deja el post como **borrador en «Mis publicaciones»**, con el título y el texto de
   `publicacion.json`, y escribe `lista.json` con su `id`. Si responde error, corrige lo que diga y vuelve a correrlo.
   **No dejes dos veces el mismo post**: el script actualiza el borrador de este mismo hilo, así que iterar no crea
   copias — pero si ya hay `lista.json` y el usuario no pidió cambios, no lo repitas.
5. **Cierre.** Resume en una línea: el título del post y que quedó como borrador en «Mis publicaciones», listo para
   programar eligiendo páginas. Si el usuario pide cambios (otro texto, otra imagen, otro enlace), corrige
   `publicacion.md`, `publicacion.json` y, si toca, `portada.png`, y vuelve a correr `lista.mjs`: el borrador se
   actualiza solo.

## Cambios después de dejarla lista

Si el usuario pide otro texto, otra imagen u otro enlace sobre un borrador ya hecho:

- Corrige `publicacion.md`, `publicacion.json` y, si toca, `portada.png`.
- Vuelve a correr `lista.mjs`: el mismo hilo actualiza su borrador en «Mis publicaciones» (no se duplica).
- Si el borrador ya se programó, lo que está en la cola de la nube se cambia desde «Mis publicaciones» (su ✕ la quita
  y se vuelve a programar), no desde el hilo.
